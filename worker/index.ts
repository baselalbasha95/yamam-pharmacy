// Cloudflare Worker in front of the static site. Only /api/* reaches this code; everything else is served from ./dist.
// /api/feedback        POST  a tester's note → GitHub issue (text and screenshot ENCRYPTED, because the repo is public)
// /api/feedback/status GET   ?n=1,2  → state of those issues + the developer's reply, so the app can say "done, refresh"
// Secrets (Cloudflare → Settings → Variables): GITHUB_TOKEN (fine-grained, this repo: Issues + Contents read/write), FEEDBACK_KEY (base64, 32 bytes).
interface Env { ASSETS: { fetch: (r: Request) => Promise<Response> }; GITHUB_TOKEN?: string; FEEDBACK_KEY?: string; REPO?: string }

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const b64 = (buf: ArrayBuffer | Uint8Array) => { const a = buf instanceof Uint8Array ? buf : new Uint8Array(buf); let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function encrypt(env: Env, data: Uint8Array) {
  const key = await crypto.subtle.importKey('raw', unb64(env.FEEDBACK_KEY!), 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
  return b64(out); // iv(12) + ciphertext+tag
}

async function gh(env: Env, path: string, init: RequestInit = {}) {
  const r = await fetch(`https://api.github.com/repos/${env.REPO}${path}`, { ...init, headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'yamam-pharmacy-feedback', 'content-type': 'application/json', ...(init.headers || {}) } });
  if (!r.ok && r.status !== 404) throw new Error(`GitHub ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r;
}

async function ensureAssetsBranch(env: Env) {
  if ((await gh(env, '/git/ref/heads/feedback-assets')).ok) return;
  const main = await (await gh(env, '/git/ref/heads/main')).json() as { object: { sha: string } };
  await gh(env, '/git/refs', { method: 'POST', body: JSON.stringify({ ref: 'refs/heads/feedback-assets', sha: main.object.sha }) });
}

const KIND: Record<string, string> = { problem: 'مشكلة', idea: 'اقتراح', question: 'مش واضح' };

async function createNote(req: Request, env: Env) {
  if (!env.GITHUB_TOKEN || !env.FEEDBACK_KEY || !env.REPO) return json({ error: 'not configured' }, 503);
  if (req.headers.get('x-app') !== 'yamam') return json({ error: 'bad request' }, 400);
  const f = await req.json() as { id: string; page: string; kind: string; text: string; image?: string; user?: string; role?: string; device?: string; build?: string };
  if (!f?.id || !/^[\w-]{4,40}$/.test(f.id) || (f.text || '').length > 6000 || (f.image || '').length > 1_500_000) return json({ error: 'bad note' }, 400);
  let imagePath = '';
  if (f.image?.startsWith('data:image/')) {
    await ensureAssetsBranch(env);
    imagePath = `feedback/${f.id}.bin`;
    const enc = await encrypt(env, unb64(f.image.split(',')[1]));
    await gh(env, `/contents/${imagePath}`, { method: 'PUT', body: JSON.stringify({ message: `feedback image ${f.id} [skip ci]`, content: btoa(enc), branch: 'feedback-assets' }) });
  }
  const secret = await encrypt(env, new TextEncoder().encode(JSON.stringify({ text: f.text, user: f.user, role: f.role, device: f.device, imagePath })));
  const body = [
    `**${KIND[f.kind] || f.kind}** · الصفحة: \`${f.page}\` · النسخة: \`${f.build || '?'}\``,
    '',
    'المحتوى مشفّر لأن الـ repository عام. بيفكّو المراجع الآلي بمفتاح FEEDBACK_KEY.',
    '',
    '```fb',
    secret,
    '```',
    `<!-- fb:${f.id} -->`,
  ].join('\n');
  const r = await gh(env, '/issues', { method: 'POST', body: JSON.stringify({ title: `ملاحظة تجربة: ${KIND[f.kind] || f.kind} · ${f.page}`, body, labels: ['feedback'] }) });
  const issue = await r.json() as { number: number };
  return json({ issue: issue.number });
}

async function status(url: URL, env: Env) {
  if (!env.GITHUB_TOKEN || !env.REPO) return json({ error: 'not configured' }, 503);
  const ns = (url.searchParams.get('n') || '').split(',').map(Number).filter((n) => n > 0).slice(0, 30);
  const out = await Promise.all(ns.map(async (n) => {
    const r = await gh(env, `/issues/${n}`); if (!r.ok) return { n, state: 'missing' };
    const is = await r.json() as { state: string; labels: { name: string }[]; comments: number };
    const labels = is.labels.map((l) => l.name);
    let reply = '';
    if (is.comments) {
      const cs = await (await gh(env, `/issues/${n}/comments?per_page=30`)).json() as { body: string }[];
      const last = cs.reverse().find((c) => c.body.includes('<!-- reply -->'));
      if (last) reply = last.body.replace('<!-- reply -->', '').trim().slice(0, 600);
    }
    const state = labels.includes('done') || is.state === 'closed' ? 'done' : labels.includes('needs-review') ? 'review' : labels.includes('in-progress') ? 'working' : 'open';
    return { n, state, reply };
  }));
  return json({ items: out });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    try {
      if (url.pathname === '/api/feedback' && req.method === 'POST') return await createNote(req, env);
      if (url.pathname === '/api/feedback/status' && req.method === 'GET') return await status(url, env);
      if (url.pathname.startsWith('/api/')) return json({ error: 'not found' }, 404);
    } catch (e) { return json({ error: (e as Error).message }, 502); }
    return env.ASSETS.fetch(req);
  },
};
