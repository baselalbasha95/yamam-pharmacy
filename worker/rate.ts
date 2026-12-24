// ---- the dollar ----
// GET /api/rate → { list: [{ source, kind: 'market' | 'official' | 'approx', rate (new liras for 1 USD), date }] }.
// LiraScope needs no key but allows 300 requests a month, so one answer is kept for 6 hours, in the site's Durable Object, for every device.
// Nothing about the pharmacy is sent. The answers are read loosely, because these sites change their format; a number that cannot be a rate,
// or an old one, is dropped. RATE_API (tests only) replaces the sites.
type RateRow = { source: string; kind: 'market' | 'official' | 'approx'; rate: number; date?: string };
export const RATE_SITES: { id: string; urls: string[]; read: (j: unknown) => RateRow[] }[] = [
  { id: 'LiraScope', urls: ['https://lirascope.syria-cloud.sy/api/v1/rates/latest?currencies=USD&lang=en'],
    read: (j) => { const x = ((j as { data?: unknown } | null)?.data ?? j) as Record<string, unknown> | null; return findRates({ marketRates: x?.marketRates, cbsRates: x?.cbsRates }).map((r) => ({ ...r, source: 'LiraScope' })); } },
  { id: 'currency-api', urls: ['https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json', 'https://latest.currency-api.pages.dev/v1/currencies/usd.json'],
    read: (j) => { const x = j as { date?: string; usd?: { syp?: number } }; return x.usd?.syp ? [{ source: 'currency-api', kind: 'approx', rate: Number(x.usd.syp), date: x.date }] : []; } },
];
/** Every { buy, sell } pair in the answer, with what is written around it: official or market. */
export function findRates(j: unknown): { kind: 'market' | 'official'; rate: number; date?: string }[] {
  const out: { kind: 'market' | 'official'; rate: number; date?: string }[] = [], num = (v: unknown) => { const n = typeof v === 'string' ? Number(v.replace(/,/g, '')) : v; return typeof n === 'number' && n > 0 && Number.isFinite(n) ? n : 0; };
  const walk = (o: unknown, path: string, date?: string, deep = 0) => {
    if (!o || typeof o !== 'object' || deep > 8) return;
    const e = Object.entries(o as Record<string, unknown>), has = (re: RegExp) => e.find(([k]) => re.test(k))?.[1];
    const when = has(/^(date|time|timestamp(_?utc)?|as_?of|.*(updated|fetched|created|captured|published).*)$/i), d = typeof when === 'string' ? when : typeof when === 'number' ? new Date(when > 1e12 ? when : when * 1000).toISOString() : date;
    const words = path + ' ' + e.filter(([k, v]) => typeof v === 'string' && !/note|description|disclaimer|url/i.test(k)).map(([, v]) => v).join(' ');
    const rate = Math.max(num(has(/^(sell|ask|selling)(_?(price|rate))?$/i)), num(has(/^(buy|bid|buying)(_?(price|rate))?$/i))) || num(has(/^(mid|rate|price|value)$/i)); // the higher one: sites do not agree on whose buying is meant
    if (rate && !/\b(EUR|TRY|SAR|AED|GBP)\b/.test(words)) out.push({ kind: /official|central|cbs|bank|رسمي|مركزي/i.test(words) ? 'official' : 'market', rate, date: d });
    for (const [k, v] of e) walk(v, path + ' ' + k, d, deep + 1);
  };
  walk(j, ''); return out;
}
/** Where the last answer is kept: the site's Durable Object. */
export interface RateStore { rateGet(): Promise<string>; rateSet(v: string): Promise<void> }
const FRESH = 6 * 36e5, RETRY = 36e5; // a failed try waits an hour, so a site that is down does not eat the monthly allowance
export async function rates(env: { RATE_API?: string }, store: RateStore): Promise<Response> {
  const out = (list: RateRow[]) => new Response(JSON.stringify({ list }), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  let kept: { tried: number; ok: boolean; list: RateRow[] } | null = null; try { kept = JSON.parse((await store.rateGet()) || 'null'); } catch { /* asked again */ }
  const good = (r: RateRow) => !r.date || Date.now() - Date.parse(r.date) < 4 * 864e5;
  if (kept && !env.RATE_API && Date.now() - kept.tried < (kept.ok ? FRESH : RETRY)) return out(kept.list.filter(good));
  const old = kept?.list || [];
  await store.rateSet(JSON.stringify({ tried: Date.now(), ok: false, list: old })); // first, so devices asking together make one request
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
    list.push({ source: r.source, kind: r.kind, rate: Math.round(rate * 100) / 100, date: new Date(Number.isFinite(t) ? t : Date.now()).toISOString() });
  }
  const ok = list.some((x) => x.kind === 'market');
  for (const r of old) if (good(r) && !list.some((x) => x.kind === r.kind)) list.push(r); // a site that is down now: its last answer, with its own date
  await store.rateSet(JSON.stringify({ tried: Date.now(), ok, list }));
  return out(list);
}
