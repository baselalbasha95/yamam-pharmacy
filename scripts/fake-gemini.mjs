// Stand-in for Gemini behind the Worker (customer page "ask the pharmacy"), for scripts/new-features-test.py:
//   node scripts/fake-gemini.mjs 9998     and     wrangler dev --var GEMINI_KEY:fake --var GEMINI_API:http://127.0.0.1:9998
// Answers with the first available medicine of the catalog; a question with the word LOCAL gets an error, so the page answers by itself.
import http from 'node:http';
http.createServer((q, r) => {
  let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => {
    if (b.includes('LOCAL')) { r.statusCode = 500; return r.end('{}'); }
    const m = b.match(/([^\\"|]{3,40}) \| [^|]*\| [^|]*\| in/), name = m ? m[1].replace(/^n/, '').trim() : '';
    r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: `FAKEAI <<ITEMS ${JSON.stringify([name])}>>` }] } }] }));
  });
}).listen(Number(process.argv[2] || 9998));
