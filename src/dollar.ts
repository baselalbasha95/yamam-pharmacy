// Prices that follow the dollar (v0.39). A linked medicine remembers its price in dollars (`item.usd`); when the rate moves, the app
// proposes the new lira prices and the pharmacist decides. Nothing changes a price by itself.
// The rate: db.shared 'usd', in the same lira the app's prices are in (`old` = the lira before the two zeros were removed on 2026-01-01).
import { audit, db, getCurrentUser, type Item, type PriceUndo, type UsdRate } from './db';
import { priceStep } from './auto';

/** One answer of the Worker (/api/rate), always in new liras. `market` = what people pay; `approx` = an average that is neither the market nor the official rate. */
export interface Quote { source: string; kind: 'market' | 'official' | 'approx'; rate: number; date?: string }
export interface Quotes { at: number; list: Quote[] }

export const getRate = async () => (await db.shared.get('usd'))?.value as UsdRate | null | undefined;
export const inApp = (q: number, old: boolean) => Math.round(q * (old ? 100 : 1) * 100) / 100;
/** Which lira are the prices in? A medicine costs tens or hundreds of new liras, thousands of old ones. */
export async function guessOld() { const p = (await db.items.toArray()).map((i) => i.price).filter((x) => x > 0).sort((a, b) => a - b); return p.length > 0 && p[Math.floor(p.length / 2)] >= 1500; }
/** A rate far from the last one is not taken by itself. */
export const bigJump = (was: number | undefined, now: number) => !!was && Math.abs(now / was - 1) > 0.2;

export async function setRate(rate: number, p: Pick<UsdRate, 'source' | 'auto'> & { date?: string }) {
  if (!(rate > 0) || !Number.isFinite(rate)) return;
  const was = await getRate();
  await db.shared.put({ key: 'usd', value: { ...p, rate, old: was?.old ?? (await guessOld()), at: was?.rate === rate ? was.at : Date.now(), userId: p.source === 'manual' ? getCurrentUser() : undefined } satisfies UsdRate });
  if (p.source === 'manual' && was?.rate !== rate) void audit('usd', `${was?.rate ?? '—'} → ${rate}`);
}
/** The app's prices are in the other lira: the rate moves, and the dollar prices with it, so no price is proposed because of this. */
export async function setOld(old: boolean) {
  await db.transaction('rw', [db.shared, db.items], async () => {
    const u = (await db.shared.get('priceUndo'))?.value as PriceUndo | null | undefined;
    const r = await getRate(); if (!r || r.old === old) return;
    const f = old ? 100 : 0.01;
    await db.shared.put({ key: 'usd', value: { ...r, old, rate: Math.round(r.rate * f * 1e4) / 1e4 } });
    if (u) await db.shared.put({ key: 'priceUndo', value: { ...u, rows: u.rows.map((x) => (x.usd ? { ...x, usd: x.usd / f } : x)) } });
    for (const i of await db.items.filter((x) => !!x.usd).toArray()) await db.items.update(i.id, { usd: i.usd! / f });
  });
}

let asking: Promise<Quotes | null> | null = null;
/** Ask the Worker for the rate (it keeps the answer for an hour). The last answer stays on this device. */
export function askRate(): Promise<Quotes | null> {
  return asking ||= (async () => {
    try {
      const r = await fetch('./api/rate', { cache: 'no-store' }); if (!r.ok) return null;
      const j = await r.json() as { list?: Quote[] }, q = { at: Date.now(), list: (j.list || []).filter((x) => x.rate > 0) };
      if (q.list.length) await db.settings.put({ key: 'usdQuotes', value: q }); return q; // an empty answer does not hide the last good one
    } catch { return null; } finally { asking = null; }
  })();
}
/** Take the market rate by itself, when that is switched on and the number is believable. */
export async function autoRate(q: Quotes | null) {
  const m = q?.list.find((x) => x.kind === 'market'), was = await getRate(); if (!m || was?.auto === false) return false;
  if (!was && ((await db.settings.get('sync'))?.value as { enabled?: boolean } | undefined)?.enabled && !(await db.settings.get('syncSince'))) return false; // a new device: the pharmacy's own rate is still on its way
  const rate = inApp(m.rate, was?.old ?? (await guessOld()));
  if (was && (bigJump(was.rate, rate) || Math.abs(rate / was.rate - 1) < 0.001)) return false;
  await setRate(rate, { source: m.source, auto: true, date: m.date }); return true;
}
/** While the app is open: every three hours, unless she switched it off (the sell page shows the rate; note #40). Prices still wait for her. */
export function startRate(lira: () => boolean) {
  const run = async () => {
    if (!navigator.onLine || !lira() || !getCurrentUser()) return;
    const last = (await db.settings.get('usdQuotes'))?.value as Quotes | undefined; if (last && Date.now() - last.at < 3 * 36e5) return;
    if ((await getRate())?.auto !== false && await db.items.count()) await autoRate(await askRate()); // no medicines yet: which lira the prices are in is not known
  };
  setTimeout(() => void run(), 12_000); setInterval(() => void run(), 15 * 60_000);
}

export interface DollarChange { item: Item; now: number; above: boolean }
/** Price in lira for a dollar price, rounded like the other prices. */
export const liraOf = (usd: number, rate: number, dec: number) => { const v = usd * rate, step = priceStep(v, dec); return +(Math.max(step, Math.round(v / step) * step)).toFixed(6); };
/** Linked medicines whose price is more than 2% away from their dollar price. */
export function dollarChanges(items: Item[], rate: number, dec: number): DollarChange[] {
  return items.filter((i) => i.usd && i.usd > 0 && i.price > 0).map((item) => { const now = liraOf(item.usd!, rate, dec); return { item, now, above: !!item.officialPrice && now > item.officialPrice }; })
    .filter((x) => x.now !== x.item.price && Math.abs(x.item.usd! * rate / x.item.price - 1) >= 0.02);
}
/** Link (or unlink) medicines: today's price is right at today's rate. */
export async function linkDollar(ids: string[], on: boolean) {
  await db.transaction('rw', [db.shared, db.items], async () => {
    const r = await getRate(); if (on && !r) return;
    for (const i of await db.items.bulkGet(ids)) if (i && (on ? !i.usd && i.price > 0 : i.usd)) await db.items.update(i.id, { usd: on ? i.price / r!.rate : undefined });
  });
}
