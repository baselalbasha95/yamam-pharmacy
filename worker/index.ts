// Cloudflare Worker in front of the static site. Only /api/* reaches this code; everything else is served from ./dist.
// /api/feedback        POST  a tester's note → GitHub issue (text and screenshot ENCRYPTED, because the repo is public)
// /api/feedback/media  PUT   ?note=<id>&i=<n>  one picture or video of a note, ENCRYPTED IN THE BROWSER with a random key that travels inside
//                            the note's own encrypted block; the body (base64 text) is streamed to feedback/<id>-<n>.bin, never read here.
// /api/feedback/reply  POST  {n, id, text, user}  the note's sender answers the developer's question: an ENCRYPTED comment on the issue
//                            (only with the note's own id, which only the sender's device knows); the issue is re-opened for the reviewer.
// /api/feedback/status GET   ?n=1,2  → state of those issues + the developer's reply, so the app can say "done, refresh"
// /api/feedback/list   GET   all notes of the site, decrypted (x-sync-key must be the site's key); "deleted" ones left out
// /api/feedback/close  POST  {n} a note deleted in the app → its issue is closed with the label "deleted" (site key only)
// /api/orders         POST  a customer's order from the customer page, ALREADY encrypted on the customer's phone with the pharmacy's
//                            public key (orderCrypto.ts) → GitHub issue labelled "order". This Worker never sees the content.
// /api/orders          GET   ?to=<key fingerprint>&since=<ISO> → that pharmacy's encrypted orders; only the app with the private key can read them
// /api/orders/file     GET   ?path=orders/<id>.bin → an encrypted prescription photo
// /api/orders/state   POST  { fp, token, id, state } the pharmacy marks an order received / ready / done / unavailable (label st-<state>);
//                            token = the store token (its hash is in stores/<fp>.json).   GET ?ids=a,b → { states: { a: 'ready', … } } for the customer page
// /api/store          PUT   the customer page card, published by the pharmacy app itself (storePublish.ts) → stores/<fp>.json on the
//                            feedback-assets branch. The first publish sets the owner (hash of a secret token); later ones must match it.
// /api/store          GET   ?p=<fp> → that pharmacy's card; without p → the pharmacy that published last (stores/latest.txt)
// /api/backup         PUT   ?fp=<12 hex>&d=<YYYY-MM-DD>  body = base64 of an ENCRYPTED backup (encrypted in the app with the pharmacy's
//                            backup key; header x-backup-token proves the writer). → backups/<fp>/<d>.bin on feedback-assets, last 14 kept.
// /api/backup         GET   ?fp=  → list of dates;   /api/backup/file?fp=&d= → the encrypted file (raw bytes)
// /api/collections/records/records…  cloud sync database (worker/syncdb.ts): one SQLite Durable Object per sync key,
//                            same API as the PocketBase server, so devices sync without a pharmacy PC.
// /api/store/ask      POST  { q, catalog, pharmacy, lang } a customer's question on the customer page, answered by Gemini from the
//                            catalog the page sends (public data). Needs the GEMINI_KEY secret; without it 503 and the page searches locally.
// /api/files          PUT ?id=  body = base64 of an ENCRYPTED original file (invoice, import sheet, price list; up to 10 MB), header x-sync-key
//                            must be the site's key → files/<12 hex of sha256(key)>/<id>.bin on feedback-assets. GET ?id= streams it back.
//                            Streamed through (FixedLengthStream / raw body), so the 10 ms CPU of the free plan is not spent on it.
// Secrets (Cloudflare → Settings → Variables): GITHUB_TOKEN (fine-grained, this repo: Issues + Contents read/write), FEEDBACK_KEY (base64, 32 bytes).
import { SyncDB } from './syncdb';
export { SyncDB };

interface Env { GH_API?: string /* tests only: a fake GitHub */; SYNC: DurableObjectNamespace<SyncDB>; ASSETS: { fetch: (r: Request) => Promise<Response> }; GITHUB_TOKEN?: string; FEEDBACK_KEY?: string; REPO?: string; GEMINI_KEY?: string /* optional: AI answers on the customer page */; GEMINI_MODEL?: string; GEMINI_API?: string /* tests only */ }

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
  const r = await fetch(`${env.GH_API || 'https://api.github.com'}/repos/${env.REPO}${path}`, { ...init, headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'yamam-pharmacy-feedback', 'content-type': 'application/json', ...(init.headers || {}) } });
  if (!r.ok && r.status !== 404) throw new Error(`GitHub ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r;
}

async function ensureAssetsBranch(env: Env) {
  if ((await gh(env, '/git/ref/heads/feedback-assets')).ok) return;
  const main = await (await gh(env, '/git/ref/heads/main')).json() as { object: { sha: string } };
  await gh(env, '/git/refs', { method: 'POST', body: JSON.stringify({ ref: 'refs/heads/feedback-assets', sha: main.object.sha }) });
}

const KIND: Record<string, string> = { problem: 'مشكلة', idea: 'اقتراح', question: 'مش واضح', note: 'ملاحظة' };

/** Notes come from an open page (no login), so the whole site shares a small hourly budget. */
const allow = (env: Env, name: string, max: number) => env.SYNC.get(env.SYNC.idFromName('site')).allow(name, max, 3600_000);

// Who may send design notes from the open /shop page: a short list of first names Basel gave (Arabic or Latin spelling). The repository is
// public, so the names are not written here: these are HMAC-SHA256(FEEDBACK_KEY, 'name:' + normalised name), first 16 hex. Not a password
// (anyone who knows a name can type it), only a filter against strangers. The pharmacy's own devices pass with their sync key instead.
const NOTE_NAMES = new Set(["007864a57fbd6e0e", "057e53baa0a3f100", "0e69b5f17cac0518", "15155c7afda5c333", "199d69798168e04a", "226d1451daecae2c", "2599389abfa23f32", "28d4c87a66296217", "2a24a98973c78e6c", "2b7c069d18e38957", "2d1122bffe8737a4", "31c4c3c8ba45cece", "3501739a6d6b6d16", "3728b7bfd77b956e", "427e56cbc2d833f1", "4578f72263b277c5", "4ddd3681a7e2911f", "5845da0db916c11d", "59e839b4de884908", "5ca731e1d2ee3358", "62ef3e5a7145f06c", "68bbe1ed6520f649", "71b22795a1261862", "730ebd6b3d0ef2d2", "761aa0c4b5a90202", "769fafa38618e62d", "7c2fa9023ea90cdc", "812191bde1e42d0b", "82d31c7c5c43f416", "8523a86ec8165c49", "85af5377cdc3d8ce", "88381ad423097024", "8c054d949ebb530d", "95d96b254877ed1d", "a09200cd9950f564", "a1754c408d4d5f1d", "ad93936377858771", "afea924d7803f2a8", "b7c69e2b6f641c2d", "bc50e0ff8bd77c79", "c728121453b55a5e", "d24a1b1ec362b064", "d488c530ac6a64d1", "d9ff73f5b51e7712", "e2083ef90d494436", "e220e5de337a9ee7", "e6ea8de2c82d55df", "e8420a807ea74f67", "f54abccd00897899", "f9b316c5a205e8fc", "fd3b8144ef6c26cb"]);
const normName = (s: string) => s.trim().toLowerCase().replace(/[\u064b-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[^a-z\u0621-\u064a ]/g, '').replace(/\s+/g, ' ').trim();
async function nameAllowed(env: Env, name: string) {
  if (!env.FEEDBACK_KEY) return false;
  const w = normName(name || '').split(' ').filter(Boolean); if (!w.length || w.join('').length > 60) return false;
  const key = await crypto.subtle.importKey('raw', unb64(env.FEEDBACK_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  for (const c of new Set([w.join(''), w[0], w.slice(0, 2).join('')])) { // whole name, first word, or first two words ("عبد ..." names)
    if (NOTE_NAMES.has(hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('name:' + c))).slice(0, 16))) return true;
  }
  return false;
}
/** A note with files or from the open page needs either the site's sync key (the pharmacy's own devices) or an allowed name. */
const maySend = async (env: Env, req: Request, name: string) => (await isSiteKey(env, req)) || (await nameAllowed(env, name));

/** One picture or video of a note. The browser encrypted it (AES-GCM, random key) and sends base64 text, which is streamed into the GitHub request. */
async function putNoteMedia(req: Request, url: URL, env: Env) {
  if (!env.GITHUB_TOKEN || !env.REPO) return json({ error: 'not configured' }, 503);
  if (req.headers.get('x-app') !== 'yamam') return json({ error: 'bad request' }, 400);
  const id = url.searchParams.get('note') || ''; const i = Number(url.searchParams.get('i'));
  if (!/^[\w-]{4,40}$/.test(id) || !(i >= 0 && i < 12)) return json({ error: 'bad file' }, 400);
  const len = Number(req.headers.get('content-length') || 0);
  if (!req.body || !len || len > 36_000_000) return json({ error: 'too big' }, 413);
  let who = ''; try { who = decodeURIComponent(url.searchParams.get('who') || ''); } catch { /* bad encoding */ }
  if (!(await maySend(env, req, who))) return json({ error: 'name' }, 403);
  if (!(await allow(env, 'fbmedia', 60))) return json({ error: 'too many' }, 429);
  await ensureAssetsBranch(env);
  const path = `feedback/${id}-${i}.bin`;
  if (await assetSha(env, path)) return json({ error: 'exists' }, 409); // a file of a note is written once
  const pre = new TextEncoder().encode('{"message":"feedback file [skip ci]","branch":"feedback-assets","content":"');
  const post = new TextEncoder().encode('"}');
  const { readable, writable } = new FixedLengthStream(pre.length + len + post.length);
  (async () => { const w = writable.getWriter(); await w.write(pre); w.releaseLock(); await req.body!.pipeTo(writable, { preventClose: true }); const w2 = writable.getWriter(); await w2.write(post); await w2.close(); })();
  const r = await gh(env, `/contents/${path}`, { method: 'PUT', body: readable });
  return r.ok ? json({ ok: true, path }) : json({ error: 'store ' + r.status }, 502);
}

/** A dictated design note, cleaned up by the AI before it is stored (Basel's wish, note #19): the reviewer gets both the words as
 *  sent (`text`) and this tidy version (`tidy`). Only with the GEMINI_KEY secret; any failure or a slow answer = no tidy version. */
async function tidyNote(env: Env, text: string): Promise<string> {
  if (!env.GEMINI_KEY || text.trim().length < 40) return '';
  try {
    const system = `The text is a note about the interior design or the app of a pharmacy in Syria, usually dictated by voice in Syrian Arabic, so it has no punctuation, repeated words and misheard words. Rewrite it in clear Syrian Arabic as a short list of separate requests, one per line starting with "- ". Keep every request and every detail (places, sizes, colours, left/right); add nothing, decide nothing, do not answer it. If a word looks misheard and you cannot tell what was meant, keep it as it is and put (؟) after it. Output only the list.`;
    const r = await fetch(`${env.GEMINI_API || 'https://generativelanguage.googleapis.com'}/v1beta/models/${env.GEMINI_MODEL || 'gemini-3.5-flash-lite'}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_KEY }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: text.slice(0, 6000) }] }], generationConfig: { maxOutputTokens: 900 } }) });
    if (!r.ok) return '';
    const j = await r.json() as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    return (j.candidates?.[0]?.content?.parts?.map((x) => x.text || '').join('') || '').trim().slice(0, 6000);
  } catch { return ''; }
}
async function createNote(req: Request, env: Env) {
  if (!env.GITHUB_TOKEN || !env.FEEDBACK_KEY || !env.REPO) return json({ error: 'not configured' }, 503);
  if (req.headers.get('x-app') !== 'yamam') return json({ error: 'bad request' }, 400);
  const f = await req.json() as { id: string; page: string; kind: string; text: string; image?: string; user?: string; role?: string; device?: string; build?: string; src?: string; style?: string; media?: { i: number; type: string; key: string; name?: string }[] };
  if (!f?.id || !/^[\w-]{4,40}$/.test(f.id) || (f.text || '').length > 6000 || (f.image || '').length > 1_500_000) return json({ error: 'bad note' }, 400);
  const media = (Array.isArray(f.media) ? f.media : []).slice(0, 12).filter((m) => m.i >= 0 && m.i < 12 && /^(image|video)\/[\w.+-]{1,40}$/.test(m.type || '') && /^[\w+/=-]{40,64}$/.test(m.key || ''))
    .map((m) => ({ path: `feedback/${f.id}-${Number(m.i)}.bin`, type: m.type, key: m.key, name: String(m.name || '').slice(0, 80) }));
  if ((f.style || '').length > 600 || (f.user || '').length > 80) return json({ error: 'bad note' }, 400);
  if ((f.src === 'public' || media.length || f.page === 'shop') && !(await maySend(env, req, f.user || ''))) return json({ error: 'name' }, 403);
  if (!(await allow(env, 'fbnote', 40))) return json({ error: 'too many' }, 429);
  const pub = f.src === 'public';
  let imagePath = '';
  if (f.image?.startsWith('data:image/')) {
    await ensureAssetsBranch(env);
    imagePath = `feedback/${f.id}.bin`;
    const enc = await encrypt(env, unb64(f.image.split(',')[1]));
    await gh(env, `/contents/${imagePath}`, { method: 'PUT', body: JSON.stringify({ message: `feedback image ${f.id} [skip ci]`, content: btoa(enc), branch: 'feedback-assets' }) });
  }
  const tidy = f.page === 'shop' ? await tidyNote(env, f.text || '') : '';
  const secret = await encrypt(env, new TextEncoder().encode(JSON.stringify({ id: f.id, text: f.text, tidy: tidy || undefined, user: f.user, role: pub ? 'public page (name not verified)' : f.role, device: f.device, imagePath, media, style: f.style || undefined, src: pub ? 'public' : undefined })));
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
  const r = await gh(env, '/issues', { method: 'POST', body: JSON.stringify({ title: `ملاحظة تجربة: ${KIND[f.kind] || f.kind} · ${f.page}`, body, labels: pub ? ['feedback', 'public'] : ['feedback'] }) });
  const issue = await r.json() as { number: number };
  return json({ issue: issue.number });
}

/** Orders changed (a new one, or a state/answer): move the counter that open pages are watching. */
const ordersTick = (env: Env) => env.SYNC.get(env.SYNC.idFromName('site')).ordersVer(true).catch(() => 0);
async function createOrder(req: Request, env: Env) {
  if (!env.GITHUB_TOKEN || !env.REPO) return json({ error: 'not configured' }, 503);
  if (req.headers.get('x-app') !== 'yamam-store') return json({ error: 'bad request' }, 400);
  const o = await req.json() as { to: string; id: string; blob: string; image?: string };
  if (!/^[0-9a-f]{12}$/.test(o?.to || '') || !/^[\w-]{6,40}$/.test(o.id || '') || !o.blob || o.blob.length > 40_000 || (o.image || '').length > 2_000_000 || !/^[A-Za-z0-9+/=]+$/.test(o.blob + (o.image || ''))) return json({ error: 'bad order' }, 400);
  let file = '';
  if (o.image) {
    await ensureAssetsBranch(env);
    file = `orders/${o.id}.bin`;
    await gh(env, `/contents/${file}`, { method: 'PUT', body: JSON.stringify({ message: `order file ${o.id} [skip ci]`, content: btoa(o.image), branch: 'feedback-assets' }) });
  }
  const body = ['طلب زبون من صفحة الصيدلية. المحتوى مشفّر بمفتاح الصيدلية، وبيقراه تطبيقها بس.', '', '```order', o.blob, '```', `<!-- to:${o.to} id:${o.id}${file ? ' file:' + file : ''} -->`].join('\n');
  const r = await gh(env, '/issues', { method: 'POST', body: JSON.stringify({ title: 'طلب زبون (مشفّر)', body, labels: ['order'] }) });
  await ordersTick(env);
  return json({ ok: true, n: (await r.json() as { number: number }).number });
}

async function listOrders(url: URL, env: Env) {
  if (!env.GITHUB_TOKEN || !env.REPO) return json({ error: 'not configured' }, 503);
  const to = url.searchParams.get('to') || ''; if (!/^[0-9a-f]{12}$/.test(to)) return json({ error: 'bad key' }, 400);
  const since = url.searchParams.get('since') || '';
  const q = `/issues?labels=order&state=all&per_page=100&sort=created&direction=desc${/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(since) ? '&since=' + since : ''}`;
  const list = await (await gh(env, q)).json() as { number: number; body: string; created_at: string }[];
  const items = list.map((i) => {
    const m = /<!-- to:([0-9a-f]{12}) id:([\w-]+)(?: file:(\S+))? -->/.exec(i.body || ''); const b = /```order\n([\s\S]+?)\n```/.exec(i.body || '');
    return m && b && m[1] === to ? { n: i.number, id: m[2], file: m[3] || '', at: i.created_at, blob: b[1].trim() } : null;
  }).filter(Boolean);
  return json({ items });
}

async function orderFile(url: URL, env: Env) {
  const path = url.searchParams.get('path') || '';
  if (!/^orders\/[\w-]+\.bin$/.test(path) || !env.GITHUB_TOKEN) return json({ error: 'bad path' }, 400);
  const r = await gh(env, `/contents/${path}?ref=feedback-assets`, { headers: { accept: 'application/vnd.github.raw' } });
  if (!r.ok) return json({ error: 'missing' }, r.status === 404 ? 404 : 502); // 502 = the app asks again later
  return json({ blob: (await r.text()).trim() });
}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const fromUrl64 = (s: string) => unb64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
async function readAsset(env: Env, path: string): Promise<{ sha: string; text: string } | null> {
  const meta = await gh(env, `/contents/${path}?ref=feedback-assets`);
  if (!meta.ok) return null;
  const { sha } = await meta.json() as { sha: string };
  const raw = await gh(env, `/contents/${path}?ref=feedback-assets`, { headers: { accept: 'application/vnd.github.raw' } });
  return { sha, text: await raw.text() };
}
async function writeAsset(env: Env, path: string, text: string, sha?: string) {
  await gh(env, `/contents/${path}`, { method: 'PUT', body: JSON.stringify({ message: `${path} [skip ci]`, content: b64(new TextEncoder().encode(text)), branch: 'feedback-assets', ...(sha ? { sha } : {}) }) });
}

async function putStore(req: Request, env: Env) {
  if (!env.GITHUB_TOKEN || !env.REPO) return json({ error: 'not configured' }, 503);
  // one customer page per site (Basel): only devices of the site's pharmacy (holding its sync key) may publish it
  if (!(await env.SYNC.get(env.SYNC.idFromName('site')).isKey(req.headers.get('x-sync-key') || ''))) return json({ error: 'not the site pharmacy' }, 403);
  if (req.headers.get('x-app') !== 'yamam') return json({ error: 'bad request' }, 400);
  const text = await req.text(); if (text.length > 3_200_000) return json({ error: 'too big' }, 413);
  const b = JSON.parse(text) as { fp: string; pub: string; token: string; card: Record<string, unknown> };
  if (!/^[0-9a-f]{12}$/.test(b?.fp || '') || !/^[\w-]{60,120}$/.test(b.pub || '') || !/^[\w-]{20,80}$/.test(b.token || '') || typeof b.card !== 'object') return json({ error: 'bad store' }, 400);
  if (hex(await crypto.subtle.digest('SHA-256', fromUrl64(b.pub))).slice(0, 12) !== b.fp) return json({ error: 'key mismatch' }, 400);
  const auth = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(b.token)));
  await ensureAssetsBranch(env);
  const path = `stores/${b.fp}.json`;
  const old = await readAsset(env, path);
  if (old) { try { if ((JSON.parse(old.text) as { _auth?: string })._auth !== auth) return json({ error: 'not yours' }, 403); } catch { /* damaged: overwrite */ } }
  await writeAsset(env, path, JSON.stringify({ ...b.card, orderKey: b.pub, published: new Date().toISOString(), _auth: auth }), old?.sha);
  const latest = await readAsset(env, 'stores/latest.txt');
  if (latest?.text.trim() !== b.fp) await writeAsset(env, 'stores/latest.txt', b.fp, latest?.sha);
  return json({ ok: true, fp: b.fp });
}

async function getStore(url: URL, env: Env) {
  if (!env.GITHUB_TOKEN || !env.REPO) return json({ error: 'not configured' }, 503);
  let fp = url.searchParams.get('p') || '';
  if (!fp) fp = (await readAsset(env, 'stores/latest.txt'))?.text.trim() || '';
  if (!/^[0-9a-f]{12}$/.test(fp)) return json({ error: 'no store' }, 404);
  const f = await readAsset(env, `stores/${fp}.json`); if (!f) return json({ error: 'no store' }, 404);
  const card = JSON.parse(f.text) as Record<string, unknown>; delete card._auth;
  return new Response(JSON.stringify(card), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=60' } });
}

async function assetSha(env: Env, path: string): Promise<string | undefined> {
  const r = await gh(env, `/contents/${path}?ref=feedback-assets`);
  return r.ok ? ((await r.json()) as { sha: string }).sha : undefined;
}
async function putBackup(req: Request, url: URL, env: Env) {
  if (!env.GITHUB_TOKEN || !env.REPO) return json({ error: 'not configured' }, 503);
  const fp = url.searchParams.get('fp') || '', d = url.searchParams.get('d') || '', token = req.headers.get('x-backup-token') || '';
  if (!/^[0-9a-f]{12}$/.test(fp) || !/^\d{4}-\d\d-\d\d$/.test(d) || !/^[0-9a-f]{64}$/.test(token)) return json({ error: 'bad request' }, 400);
  const body = await req.text();
  if (!body || body.length > 30_000_000 || !/^[A-Za-z0-9+/=]+$/.test(body.slice(0, 200))) return json({ error: 'bad backup' }, 400);
  await ensureAssetsBranch(env);
  const auth = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
  const authPath = `backups/${fp}/auth.txt`;
  const old = await readAsset(env, authPath);
  if (old && old.text.trim() !== auth) return json({ error: 'not yours' }, 403);
  if (!old) await writeAsset(env, authPath, auth);
  const path = `backups/${fp}/${d}.bin`;
  const sha = await assetSha(env, path);
  // built by hand: the body is already base64, so no big JSON work (the free plan has little CPU time)
  const payload = '{"message":"backup ' + d + ' [skip ci]","branch":"feedback-assets","content":"' + body + '"' + (sha ? ',"sha":"' + sha + '"' : '') + '}';
  await gh(env, `/contents/${path}`, { method: 'PUT', body: payload });
  // keep the newest 14
  const list = await gh(env, `/contents/backups/${fp}?ref=feedback-assets`);
  if (list.ok) {
    const files = ((await list.json()) as { name: string; sha: string }[]).filter((f) => /^\d{4}-\d\d-\d\d\.bin$/.test(f.name)).sort((a, b) => b.name.localeCompare(a.name));
    for (const f of files.slice(14)) await gh(env, `/contents/backups/${fp}/${f.name}`, { method: 'DELETE', body: JSON.stringify({ message: 'old backup [skip ci]', sha: f.sha, branch: 'feedback-assets' }) });
  }
  return json({ ok: true });
}
async function listBackups(url: URL, env: Env) {
  const fp = url.searchParams.get('fp') || ''; if (!/^[0-9a-f]{12}$/.test(fp) || !env.GITHUB_TOKEN) return json({ error: 'bad request' }, 400);
  const r = await gh(env, `/contents/backups/${fp}?ref=feedback-assets`);
  if (!r.ok) return json({ dates: [] });
  const files = (await r.json()) as { name: string; size: number }[];
  return json({ dates: files.filter((f) => /\.bin$/.test(f.name)).map((f) => ({ d: f.name.slice(0, 10), size: f.size })).sort((a, b) => b.d.localeCompare(a.d)) });
}
async function backupFile(url: URL, env: Env) {
  const fp = url.searchParams.get('fp') || '', d = url.searchParams.get('d') || '';
  if (!/^[0-9a-f]{12}$/.test(fp) || !/^\d{4}-\d\d-\d\d$/.test(d) || !env.GITHUB_TOKEN) return json({ error: 'bad request' }, 400);
  const r = await gh(env, `/contents/backups/${fp}/${d}.bin?ref=feedback-assets`, { headers: { accept: 'application/vnd.github.raw' } });
  if (!r.ok) return json({ error: 'missing' }, 404);
  return new Response(r.body, { headers: { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' } });
}

const ORDER_STATES = ['received', 'ready', 'done', 'unavailable'];

async function filePath(req: Request, url: URL, env: Env) {
  const key = req.headers.get('x-sync-key') || ''; const id = url.searchParams.get('id') || '';
  if (key.length < 16 || !/^[\w-]{6,60}$/.test(id)) return null;
  const site = env.SYNC.get(env.SYNC.idFromName('site'));
  if (!(await site.isKey(key))) return null;
  return `files/${hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('files:' + key))).slice(0, 12)}/${id}.bin`;
}
async function putFile(req: Request, url: URL, env: Env) {
  if (!env.GITHUB_TOKEN || !env.REPO) return json({ error: 'not configured' }, 503);
  const path = await filePath(req, url, env); if (!path) return json({ error: 'not yours' }, 403);
  const len = Number(req.headers.get('content-length') || 0);
  if (!req.body || !len || len > 14_500_000) return json({ error: 'too big' }, 413);
  await ensureAssetsBranch(env);
  const sha = await assetSha(env, path);
  const pre = new TextEncoder().encode('{"message":"file [skip ci]","branch":"feedback-assets",' + (sha ? '"sha":"' + sha + '",' : '') + '"content":"');
  const post = new TextEncoder().encode('"}');
  const { readable, writable } = new FixedLengthStream(pre.length + len + post.length);
  (async () => { const w = writable.getWriter(); await w.write(pre); w.releaseLock(); await req.body!.pipeTo(writable, { preventClose: true }); const w2 = writable.getWriter(); await w2.write(post); await w2.close(); })();
  const r = await gh(env, `/contents/${path}`, { method: 'PUT', body: readable });
  return r.ok ? json({ ok: true }) : json({ error: 'store ' + r.status }, 502);
}
async function getFile(req: Request, url: URL, env: Env) {
  if (!env.GITHUB_TOKEN || !env.REPO) return json({ error: 'not configured' }, 503);
  const path = await filePath(req, url, env); if (!path) return json({ error: 'not yours' }, 403);
  const r = await gh(env, `/contents/${path}?ref=feedback-assets`, { headers: { accept: 'application/vnd.github.raw' } });
  if (!r.ok) return json({ error: 'missing' }, 404);
  return new Response(r.body, { headers: { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' } });
}

async function storeAsk(req: Request, env: Env) {
  if (!env.GEMINI_KEY) return json({ error: 'not configured' }, 503);
  const raw = await req.text(); if (raw.length > 60_000) return json({ error: 'too big' }, 413);
  const b = JSON.parse(raw) as { q?: string; catalog?: string; pharmacy?: string; lang?: string };
  const q = String(b.q || '').slice(0, 300).trim(); if (!q) return json({ error: 'empty' }, 400);
  const ar = b.lang !== 'en';
  const system = `You are the assistant on the public web page of the pharmacy "${String(b.pharmacy || '').slice(0, 80)}" in Syria. Reply ${ar ? 'in short, friendly Syrian Arabic' : 'in short, friendly English'} (max 4 sentences, no markdown).
Answer ONLY from the CATALOG below: whether a medicine is available, its price, and in-stock alternatives with the same active ingredient. If it is not in the catalog, say so and suggest asking the pharmacy. Never give doses, diagnoses or medical advice: say the pharmacist will advise when they come or on WhatsApp. If something needs a prescription (rx), say so. At the end, if relevant, list the matching catalog names on one last line exactly like: <<ITEMS ["name1","name2"]>>
CATALOG (name | active ingredient | price | stock | rx):
${String(b.catalog || '').slice(0, 50_000)}`;
  const model = env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const r = await fetch(`${env.GEMINI_API || 'https://generativelanguage.googleapis.com'}/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_KEY },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: q }] }], generationConfig: { maxOutputTokens: 400 } }) });
  if (!r.ok) return json({ error: 'ai ' + r.status }, 502);
  const j = await r.json() as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  return json({ text: j.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '' });
}
async function setOrderState(req: Request, env: Env) {
  if (!env.GITHUB_TOKEN || !env.REPO) return json({ error: 'not configured' }, 503);
  const b = await req.json() as { fp: string; token: string; id: string; state: string; reason?: string };
  if (b.reason && (b.reason.length > 6000 || !/^[A-Za-z0-9+/=]+$/.test(b.reason))) return json({ error: 'bad reason' }, 400);
  if (!/^[0-9a-f]{12}$/.test(b?.fp || '') || !/^[\w-]{20,80}$/.test(b.token || '') || !/^[\w-]{6,40}$/.test(b.id || '') || !ORDER_STATES.includes(b.state)) return json({ error: 'bad request' }, 400);
  const store = await readAsset(env, `stores/${b.fp}.json`);
  const auth = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(b.token)));
  if (!store || (JSON.parse(store.text) as { _auth?: string })._auth !== auth) return json({ error: 'not yours' }, 403);
  const list = await (await gh(env, '/issues?labels=order&state=all&per_page=100&sort=created&direction=desc')).json() as { number: number; body: string; labels: { name: string }[] }[];
  const is = list.find((i) => (i.body || '').includes(`<!-- to:${b.fp} id:${b.id}`));
  if (!is) return json({ error: 'missing' }, 404);
  // a second device that takes the order down later must not undo the answer
  if (b.state === 'received' && is.labels.some((l) => ['st-ready', 'st-done', 'st-unavailable'].includes(l.name))) return json({ ok: true });
  for (const l of is.labels.filter((l) => l.name.startsWith('st-') && l.name !== 'st-' + b.state)) await gh(env, `/issues/${is.number}/labels/${encodeURIComponent(l.name)}`, { method: 'DELETE' });
  await gh(env, `/issues/${is.number}/labels`, { method: 'POST', body: JSON.stringify({ labels: ['st-' + b.state] }) });
  if (b.reason) await gh(env, `/issues/${is.number}/comments`, { method: 'POST', body: JSON.stringify({ body: `<!-- reason:${b.reason} -->` }) }); // encrypted: only the customer's phone can read it
  if (b.state === 'done' || b.state === 'unavailable') await gh(env, `/issues/${is.number}`, { method: 'PATCH', body: JSON.stringify({ state: 'closed' }) });
  await ordersTick(env);
  return json({ ok: true });
}
async function orderStates(url: URL, env: Env) {
  if (!env.GITHUB_TOKEN || !env.REPO) return json({ error: 'not configured' }, 503);
  const ids = (url.searchParams.get('ids') || '').split(',').filter((x) => /^[\w-]{6,40}$/.test(x)).slice(0, 30);
  if (!ids.length) return json({ states: {} });
  const list = await (await gh(env, '/issues?labels=order&state=all&per_page=100&sort=created&direction=desc')).json() as { number: number; body: string; comments: number; labels: { name: string }[] }[];
  const states: Record<string, string> = {}; const reasons: Record<string, string> = {};
  for (const i of list) {
    const m = / id:([\w-]+)/.exec(i.body || ''); if (!m || !ids.includes(m[1])) continue;
    states[m[1]] = i.labels.find((l) => l.name.startsWith('st-'))?.name.slice(3) || 'sent';
    if (i.comments) {
      const cs = await (await gh(env, `/issues/${i.number}/comments?per_page=100`)).json() as { body: string }[];
      for (const c of cs) { const r = /<!-- reason:([A-Za-z0-9+/=]+) -->/.exec(c.body || ''); if (r) reasons[m[1]] = r[1]; }
    }
  }
  return new Response(JSON.stringify({ states, reasons }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
}

async function decrypt(env: Env, b64text: string) {
  const key = await crypto.subtle.importKey('raw', unb64(env.FEEDBACK_KEY!), 'AES-GCM', false, ['decrypt']);
  const blob = unb64(b64text);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: blob.subarray(0, 12) }, key, blob.subarray(12)));
}
const isSiteKey = (env: Env, req: Request) => env.SYNC.get(env.SYNC.idFromName('site')).isKey(req.headers.get('x-sync-key') || '');

/** All notes of the site (so a device that joined later still sees the old ones). Only for the site's own devices: they hold its sync key.
 *  Two GitHub calls in all (issues + recent comments) to stay under the free plan's limits. Notes deleted in the app (label "deleted") are left out. */
async function listNotes(req: Request, env: Env) {
  if (!env.GITHUB_TOKEN || !env.FEEDBACK_KEY || !env.REPO) return json({ error: 'not configured' }, 503);
  if (!(await isSiteKey(env, req))) return json({ error: 'not the site pharmacy' }, 403);
  const issues = await (await gh(env, '/issues?labels=feedback&state=all&per_page=100')).json() as { number: number; state: string; created_at: string; title: string; body: string; labels: { name: string }[] }[];
  const comments = await (await gh(env, '/issues/comments?sort=created&direction=desc&per_page=100')).json() as { issue_url: string; body: string }[];
  const replies = new Map<number, string>();
  for (const c of comments) { const n = Number(c.issue_url.split('/').pop()); if (!replies.has(n) && c.body.includes('<!-- reply -->')) replies.set(n, c.body.replace('<!-- reply -->', '').replace(/\n---\n_Generated by[\s\S]*$/, '').trim().slice(0, 600)); }
  const items = [];
  for (const is of issues) {
    const labels = is.labels.map((l) => l.name);
    if (labels.includes('deleted')) continue;
    const id = /<!-- fb:([\w-]+) -->/.exec(is.body || '')?.[1]; const enc = /```fb\n([\s\S]+?)\n```/.exec(is.body || '')?.[1];
    if (!id || !enc) continue;
    let note: { text?: string; user?: string; role?: string; device?: string } = {};
    try { note = JSON.parse(new TextDecoder().decode(await decrypt(env, enc.trim()))); } catch { continue; }
    const page = /الصفحة: `([^`]*)`/.exec(is.body)?.[1] || '';
    const kind = Object.entries(KIND).find(([, v]) => (is.body || '').startsWith(`**${v}**`))?.[0] || 'note';
    const state = labels.includes('done') || is.state === 'closed' ? 'done' : labels.includes('needs-review') ? 'review' : labels.includes('in-progress') ? 'working' : 'open';
    items.push({ n: is.number, id, at: Date.parse(is.created_at), page, kind, text: note.text || '', user: note.user || '', device: note.device || '', state, reply: replies.get(is.number) || '' });
  }
  return json({ items });
}

/** A note deleted in the app: close its issue and mark it "deleted" (GitHub cannot delete issues through the API). */
async function closeNote(req: Request, env: Env) {
  if (!env.GITHUB_TOKEN || !env.REPO) return json({ error: 'not configured' }, 503);
  if (!(await isSiteKey(env, req))) return json({ error: 'not the site pharmacy' }, 403);
  const { n } = await req.json() as { n: number };
  if (!(Number(n) > 0)) return json({ error: 'bad note' }, 400);
  const r = await gh(env, `/issues/${Number(n)}`); if (!r.ok) return json({ ok: true, missing: true });
  const is = await r.json() as { labels: { name: string }[] };
  if (!is.labels.some((l) => l.name === 'feedback')) return json({ error: 'not a note' }, 400);
  await gh(env, `/issues/${Number(n)}`, { method: 'PATCH', body: JSON.stringify({ state: 'closed', state_reason: 'not_planned', labels: [...is.labels.map((l) => l.name), 'deleted'] }) });
  return json({ ok: true });
}

/** The sender answers on their own note (like a comment under a post). Proof that it is the sender: the note's id, which is random,
 *  was made on their device and is not readable in the public issue (new notes keep it inside the encrypted block, older ones only
 *  in the path of an attached file). The answer is stored encrypted; labels that parked the note are taken off so the reviewer reads it. */
async function replyToNote(req: Request, env: Env) {
  if (!env.GITHUB_TOKEN || !env.FEEDBACK_KEY || !env.REPO) return json({ error: 'not configured' }, 503);
  if (req.headers.get('x-app') !== 'yamam') return json({ error: 'bad request' }, 400);
  const f = await req.json() as { n: number; id: string; text: string; user?: string };
  const n = Number(f?.n), text = String(f?.text || '').trim();
  if (!(n > 0) || !/^[\w-]{4,40}$/.test(f.id || '') || !text || text.length > 4000 || (f.user || '').length > 80) return json({ error: 'bad reply' }, 400);
  const r = await gh(env, `/issues/${n}`); if (!r.ok) return json({ error: 'missing' }, 404);
  const is = await r.json() as { state: string; body: string; labels: { name: string }[] };
  const labels = is.labels.map((l) => l.name); if (!labels.includes('feedback') || labels.includes('deleted')) return json({ error: 'missing' }, 404);
  let note: { id?: string; imagePath?: string; media?: { path: string }[]; src?: string } = {};
  try { note = JSON.parse(new TextDecoder().decode(await decrypt(env, (is.body.match(/```fb\n([\s\S]+?)\n```/) || [])[1] || ''))); } catch { return json({ error: 'missing' }, 404); }
  const mine = note.id === f.id || note.imagePath === `feedback/${f.id}.bin` || (note.media || []).some((m) => m.path.startsWith(`feedback/${f.id}-`));
  if (!mine) return json({ error: 'not yours' }, 403);
  if (note.src === 'public' && !(await maySend(env, req, f.user || ''))) return json({ error: 'name' }, 403);
  if (!(await allow(env, 'fbnote', 40))) return json({ error: 'too many' }, 429);
  const secret = await encrypt(env, new TextEncoder().encode(JSON.stringify({ text, user: f.user, at: Date.now() })));
  const c = await gh(env, `/issues/${n}/comments`, { method: 'POST', body: JSON.stringify({ body: ['<!-- user -->', 'رد من صاحب الملاحظة (مشفّر).', '', '```fb', secret, '```'].join('\n') }) });
  if (!c.ok) return json({ error: 'store ' + c.status }, 502);
  // back into the reviewer's queue: open, and without the labels that make the reviewer skip it
  const keep = labels.filter((l) => !['question', 'needs-review', 'done', 'in-progress'].includes(l)); if (!keep.includes('answered')) keep.push('answered');
  await gh(env, `/issues/${n}`, { method: 'PATCH', body: JSON.stringify({ state: 'open', labels: keep }) });
  return json({ ok: true });
}

async function status(url: URL, env: Env) {
  if (!env.GITHUB_TOKEN || !env.REPO) return json({ error: 'not configured' }, 503);
  const ns = (url.searchParams.get('n') || '').split(',').map(Number).filter((n) => n > 0).slice(0, 30);
  const out = await Promise.all(ns.map(async (n) => {
    const r = await gh(env, `/issues/${n}`); if (!r.ok) return { n, state: 'missing' };
    const is = await r.json() as { state: string; labels: { name: string }[]; comments: number };
    const labels = is.labels.map((l) => l.name);
    let reply = ''; const replies: { at: number; text: string }[] = [];
    if (is.comments) {
      const cs = await (await gh(env, `/issues/${n}/comments?per_page=60`)).json() as { body: string; created_at: string }[];
      // the developer's side of the thread (public, generic by rule); the sender's own answers are encrypted and stay on their device
      for (const c of cs) if (c.body.includes('<!-- reply -->')) replies.push({ at: Date.parse(c.created_at), text: c.body.replace('<!-- reply -->', '').replace(/\n---\n_Generated by[\s\S]*$/, '').trim().slice(0, 600) });
      reply = replies.length ? replies[replies.length - 1].text : '';
    }
    const state = labels.includes('done') || is.state === 'closed' ? 'done' : labels.includes('question') ? 'ask' : labels.includes('needs-review') ? 'review' : labels.includes('in-progress') ? 'working' : 'open';
    return { n, state, reply, replies };
  }));
  return json({ items: out });
}

// A Google Maps share link (maps.app.goo.gl/…) hides the coordinates behind a redirect, and a browser cannot read it (CORS).
// The customer page asks here for the point, so its map shows the exact place the pharmacy saved, not a name search.
// Only Google Maps hosts are followed (this must not become an open fetcher), at most 4 hops, and only "lat,lng" is returned.
const MAP_HOSTS = /^(maps\.app\.goo\.gl|goo\.gl|maps\.google\.[a-z.]+|(www\.)?google\.[a-z.]+)$/;
export function llFromUrl(u: string): string {
  let s = u; try { s = decodeURIComponent(u); } catch { /* keep raw */ }
  const m = s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || s.match(/[?&](?:q|query|ll|center|destination)=(?:loc:)?(-?\d+\.\d+),\s*(-?\d+\.\d+)/) || s.match(/\/(?:place|search)\/(-?\d+\.\d+),\+?(-?\d+\.\d+)/) || s.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (!m) return '';
  const la = +m[1]; const lo = +m[2];
  return Math.abs(la) <= 90 && Math.abs(lo) <= 180 ? la.toFixed(6) + ',' + lo.toFixed(6) : '';
}
async function mapLink(url: URL): Promise<Response> {
  let u = (url.searchParams.get('u') || '').slice(0, 600);
  for (let i = 0; i < 4; i++) {
    let p: URL; try { p = new URL(u); } catch { return json({ ll: '' }); }
    if (p.protocol !== 'https:' || !MAP_HOSTS.test(p.hostname)) return json({ ll: '' });
    const ll = llFromUrl(u); if (ll) return new Response(JSON.stringify({ ll }), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=86400' } });
    const r = await fetch(u, { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0' } });
    const next = r.headers.get('location'); if (!next) break;
    u = new URL(next, u).toString();
  }
  return json({ ll: '' });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    try {
      if (url.pathname === '/api/feedback' && req.method === 'POST') return await createNote(req, env);
      // the look of the 3D shop saved "for everybody": anyone reads it, saving needs the site pharmacy's key or an allowed name
      if (url.pathname === '/api/shop/style' && req.method === 'GET') { const v = await env.SYNC.get(env.SYNC.idFromName('site')).shopStyle(); return new Response(v || '{}', { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } }); }
      if (url.pathname === '/api/shop/style' && req.method === 'PUT') {
        if (req.headers.get('x-app') !== 'yamam') return json({ error: 'bad request' }, 400);
        const raw = await req.text(); if (raw.length > 1500) return json({ error: 'too big' }, 413);
        const b = JSON.parse(raw) as { style?: Record<string, unknown>; user?: string };
        const st = b?.style; if (!st || typeof st !== 'object' || Object.keys(st).length > 20 || Object.entries(st).some(([k, v]) => !/^\w{1,20}$/.test(k) || typeof v !== 'string' || !/^[\w-]{1,24}$/.test(v))) return json({ error: 'bad style' }, 400);
        if (!(await maySend(env, req, String(b.user || '')))) return json({ error: 'name' }, 403);
        if (!(await allow(env, 'shopstyle', 30))) return json({ error: 'too many' }, 429);
        const at = Date.now(); await env.SYNC.get(env.SYNC.idFromName('site')).setShopStyle(JSON.stringify({ style: st, at, by: String(b.user || '').trim().slice(0, 40) || undefined }));
        return json({ ok: true, at });
      }
      if (url.pathname === '/api/feedback/name' && req.method === 'POST') { const b = await req.json() as { name?: string }; return (await maySend(env, req, String(b?.name || ''))) ? json({ ok: true }) : json({ error: 'name' }, 403); }
      if (url.pathname === '/api/feedback/media' && req.method === 'PUT') return await putNoteMedia(req, url, env);
      if (url.pathname === '/api/feedback/reply' && req.method === 'POST') return await replyToNote(req, env);
      if (url.pathname === '/api/feedback/status' && req.method === 'GET') return await status(url, env);
      if (url.pathname === '/api/feedback/list' && req.method === 'GET') return await listNotes(req, env);
      if (url.pathname === '/api/feedback/close' && req.method === 'POST') return await closeNote(req, env);
      if (url.pathname.startsWith('/api/site')) { // the site's pharmacy: claim by the first owner device, sign-in for new devices
        const site = env.SYNC.get(env.SYNC.idFromName('site'));
        if (url.pathname === '/api/site' && req.method === 'GET') return json(await site.siteInfo());
        if (url.pathname === '/api/site/claim' && req.method === 'POST') { const key = await site.claim(req.headers.get('x-sync-key') || undefined); return key ? json({ key }) : json({ error: 'taken' }, 409); }
        if (url.pathname === '/api/site/login' && req.method === 'POST') { const b = await req.json() as { userId: string; pin: string }; const r = await site.login(String(b.userId || ''), String(b.pin || '')); return json(r, r.key ? 200 : r.error === 'locked' ? 429 : 403); }
        if (url.pathname === '/api/site/presence' && req.method === 'POST') {
          const b = await req.json().catch(() => ({})) as { id?: string; name?: string; role?: string; page?: string; away?: boolean };
          const cut = (v: unknown, n: number) => String(v || '').slice(0, n);
          const list = await site.presence(req.headers.get('x-sync-key') || '', b.id ? { id: cut(b.id, 24), name: cut(b.name, 40), role: cut(b.role, 16), page: cut(b.page, 24), away: !!b.away } : null);
          return list ? json({ list }) : json({ error: 'not the site pharmacy' }, 403);
        }
        if (url.pathname === '/api/site/cart' && (req.method === 'POST' || req.method === 'GET')) {
          const key = req.headers.get('x-sync-key') || '';
          let put: { dev: string; data: string | null } | undefined;
          if (req.method === 'POST') { const raw = await req.text(); if (raw.length > 40_000) return json({ error: 'too big' }, 413); const b = JSON.parse(raw || '{}') as { dev?: string; cart?: unknown }; put = { dev: String(b.dev || '').slice(0, 24), data: b.cart ? JSON.stringify(b.cart) : null }; }
          const r = await site.liveCart(key, put);
          return r.ok ? new Response(JSON.stringify({ cart: r.cart || null }), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } }) : json({ error: 'not the site pharmacy' }, 403);
        }
        if (url.pathname === '/api/site/mine' && req.method === 'POST') return json({ mine: await site.isKey(req.headers.get('x-sync-key') || '') });
        if (url.pathname === '/api/site/release' && req.method === 'POST') return json({ ok: await site.release(req.headers.get('x-sync-key') || '') });
        return json({ error: 'not found' }, 404);
      }
      if (url.pathname.startsWith('/api/collections/records/records')) {
        const key = req.headers.get('x-sync-key') || '';
        if (key.length < 16) return json({ message: 'A sync key of at least 16 characters is needed' }, 403);
        const name = 'k:' + hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))); // the key itself never leaves the request
        return await env.SYNC.get(env.SYNC.idFromName(name)).fetch(req);
      }
      if (url.pathname === '/api/backup' && req.method === 'PUT') return await putBackup(req, url, env);
      if (url.pathname === '/api/backup' && req.method === 'GET') return await listBackups(url, env);
      if (url.pathname === '/api/backup/file' && req.method === 'GET') return await backupFile(url, env);
      if (url.pathname === '/api/store' && req.method === 'PUT') return await putStore(req, env);
      if (url.pathname === '/api/store' && req.method === 'GET') return await getStore(url, env);
      if (url.pathname === '/api/files' && req.method === 'PUT') return await putFile(req, url, env);
      if (url.pathname === '/api/files' && req.method === 'GET') return await getFile(req, url, env);
      if (url.pathname === '/api/store/ask' && req.method === 'POST') return await storeAsk(req, env);
      if (url.pathname === '/api/maplink' && req.method === 'GET') return await mapLink(url);
      if (url.pathname === '/api/orders/ver' && req.method === 'GET') return new Response(JSON.stringify({ v: await env.SYNC.get(env.SYNC.idFromName('site')).ordersVer() }), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
      if (url.pathname === '/api/orders/state' && req.method === 'POST') return await setOrderState(req, env);
      if (url.pathname === '/api/orders/state' && req.method === 'GET') return await orderStates(url, env);
      if (url.pathname === '/api/orders' && req.method === 'POST') return await createOrder(req, env);
      if (url.pathname === '/api/orders' && req.method === 'GET') return await listOrders(url, env);
      if (url.pathname === '/api/orders/file' && req.method === 'GET') return await orderFile(url, env);
      if (url.pathname.startsWith('/api/')) return json({ error: 'not found' }, 404);
    } catch (e) { return json({ error: (e as Error).message }, 502); }
    return env.ASSETS.fetch(req);
  },
};
