// ---- the dollar ----
// GET /api/rate → { list: [{ source, kind: 'market' | 'official' | 'approx', rate (new liras for 1 USD), date }] }. Kept for an hour.
// No key, nothing about the pharmacy is sent. The answers are read loosely, because these sites change their format; a number that cannot
// be a rate, or an old one, is dropped. RATE_API (tests only) replaces the sites.
type RateRow = { source: string; kind: 'market' | 'official' | 'approx'; rate: number; date?: string };
const RATE_SITES: { id: string; urls: string[]; read: (j: unknown) => RateRow[] }[] = [
  { id: 'SYPNow', urls: ['https://sypnow.com/api/v1/rates/latest?pair=USD_SYP'], read: (j) => findRates(j).map((r) => ({ ...r, source: 'SYPNow' })) },
  { id: 'currency-api', urls: ['https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json', 'https://latest.currency-api.pages.dev/v1/currencies/usd.json'],
    read: (j) => { const x = j as { date?: string; usd?: { syp?: number } }; return x.usd?.syp ? [{ source: 'currency-api', kind: 'approx', rate: Number(x.usd.syp), date: x.date }] : []; } },
];
/** Every { buy, sell } pair in the answer, with what is written around it: official or market. */
export function findRates(j: unknown): { kind: 'market' | 'official'; rate: number; date?: string }[] {
  const out: { kind: 'market' | 'official'; rate: number; date?: string }[] = [], num = (v: unknown) => { const n = typeof v === 'string' ? Number(v.replace(/,/g, '')) : v; return typeof n === 'number' && n > 0 && Number.isFinite(n) ? n : 0; };
  const walk = (o: unknown, path: string, date?: string, deep = 0) => {
    if (!o || typeof o !== 'object' || deep > 8) return;
    const e = Object.entries(o as Record<string, unknown>), has = (re: RegExp) => e.find(([k]) => re.test(k))?.[1];
    const when = has(/^(date|time|timestamp|as_?of|.*(updated|fetched|created|captured|published).*)$/i), d = typeof when === 'string' ? when : typeof when === 'number' ? new Date(when > 1e12 ? when : when * 1000).toISOString() : date;
    const words = path + ' ' + e.filter(([k, v]) => typeof v === 'string' && !/note|description|disclaimer|url/i.test(k)).map(([, v]) => v).join(' ');
    const rate = num(has(/^(sell|ask|selling)(_?(price|rate))?$/i)) || num(has(/^(mid|rate|price|value)$/i)) || num(has(/^(buy|bid|buying)(_?(price|rate))?$/i));
    if (rate && !/\b(EUR|TRY|SAR|AED|GBP)\b/.test(words)) out.push({ kind: /official|central|cbs|bank|رسمي|مركزي/i.test(words) ? 'official' : 'market', rate, date: d });
    for (const [k, v] of e) walk(v, path + ' ' + k, d, deep + 1);
  };
  walk(j, ''); return out;
}
export async function rates(env: { RATE_API?: string }): Promise<Response> {
  const key = new Request('https://rate.invalid/v1'), cache = (caches as unknown as { default: Cache }).default;
  if (!env.RATE_API) { const hit = await cache.match(key); if (hit) return new Response(hit.body, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } }); }
  const got = await Promise.all(RATE_SITES.map(async (s) => {
    for (const u of env.RATE_API ? [`${env.RATE_API}/${s.id}`] : s.urls) {
      try { const r = await fetch(u, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(6000) }); if (r.ok) { const l = s.read(await r.json()); if (l.length) return l; } } catch { /* the next one */ }
    }
    return [];
  }));
  const list: RateRow[] = [];
  for (const r of got.flat()) {
    const rate = r.rate > 1000 ? r.rate / 100 : r.rate, t = r.date ? Date.parse(r.date) : NaN; // above 1,000 it is the lira before the two zeros were removed
    if (rate < 40 || rate > 1000 || (Number.isFinite(t) && Date.now() - t > 4 * 864e5) || list.some((x) => x.kind === r.kind)) continue;
    list.push({ source: r.source, kind: r.kind, rate: Math.round(rate * 100) / 100, date: Number.isFinite(t) ? new Date(t).toISOString() : undefined });
  }
  const body = JSON.stringify({ list });
  if (!env.RATE_API) await cache.put(key, new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${list.some((x) => x.kind === 'market') ? 3600 : 900}` } }));
  return new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
