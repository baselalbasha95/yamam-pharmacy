// A small stand-in for the GitHub API (issues, comments, labels, files) for local tests, with pages of 100 and `since` like the real one:
//   node scripts/fake-github.mjs 9997      wrangler dev --var GH_API:http://127.0.0.1:9997 …
import http from 'http';
const files = new Map(), issues = []; let sha = 1;
http.createServer((q, r) => {
  let b = ''; q.setEncoding('utf8'); q.on('data', (d) => { b += d; }); q.on('end', () => {
    const u = new URL(q.url, 'http://x'), send = (c, o) => { r.writeHead(c, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
    let j = {}, m; try { j = JSON.parse(b || '{}'); } catch { /* not JSON */ }
    if ((m = /\/contents\/(.+)$/.exec(u.pathname))) {
      const k = decodeURIComponent(m[1]);
      if (q.method === 'PUT') { files.set(k, { content: j.content, sha: 's' + sha++ }); return send(201, { content: { sha: files.get(k).sha } }); }
      const f = files.get(k); if (!f) return send(404, { message: 'Not Found' });
      if ((q.headers.accept || '').includes('raw')) { r.writeHead(200); return r.end(Buffer.from(f.content, 'base64')); }
      return send(200, { ...f, path: k });
    }
    if ((m = /\/issues\/(\d+)(\/\w+)?(\/.+)?$/.exec(u.pathname))) {
      const i = issues[m[1] - 1]; if (!i) return send(404, {});
      if (m[2] === '/comments') { if (q.method === 'POST') { i._c.push({ body: j.body, created_at: new Date().toISOString() }); i.comments = i._c.length; } return send(200, i._c); }
      if (m[2] === '/labels') { if (q.method === 'POST') for (const n of j.labels) if (!i.labels.some((l) => l.name === n)) i.labels.push({ name: n }); if (q.method === 'DELETE') i.labels = i.labels.filter((x) => x.name !== decodeURIComponent(m[3].slice(1))); return send(200, i.labels); }
      if (q.method === 'PATCH') Object.assign(i, j, j.labels ? { labels: j.labels.map((name) => ({ name })) } : {}, { updated_at: new Date().toISOString() });
      return send(200, i);
    }
    if (/\/issues\/comments$/.test(u.pathname)) return send(200, []);
    if (/\/issues$/.test(u.pathname)) {
      if (q.method === 'POST') { const n = issues.length + 1, t = j.created_at || new Date().toISOString(); issues.push({ number: n, title: j.title, body: j.body, labels: (j.labels || []).map((name) => ({ name })), state: 'open', created_at: t, updated_at: t, comments: 0, _c: [] }); return send(201, issues[n - 1]); }
      const g = (k) => u.searchParams.get(k), L = (g('labels') || '').split(',').filter(Boolean), st = g('state') || 'open', per = Number(g('per_page')) || 30, at = ((Number(g('page')) || 1) - 1) * per;
      const o = issues.filter((i) => L.every((x) => i.labels.some((y) => y.name === x)) && (st === 'all' || i.state === st) && (!g('since') || i.updated_at >= g('since'))).sort((x, y) => (g('direction') === 'asc' ? 1 : -1) * (x.created_at.localeCompare(y.created_at) || x.number - y.number));
      return send(200, o.slice(at, at + per));
    }
    send(200, { object: { sha: 'a' } });
  });
}).listen(Number(process.argv[2]) || 9997);
