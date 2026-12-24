// The five-minute daily count (v0.39): about ten medicines a day, so the whole shop is checked little by little without closing for a count.
// Which ones: sold a lot, worth a lot, not counted for long, or with an odd stock. The day's list is one shared row, so every device sees the same.
import { adjustStock, audit, db, stockMap, type StockCount } from './db';
import { fullName, startOfDay, today } from './util';
import { differ } from './parts';

export const DAILY_N = 10;
export const dailyId = (day = today()) => 'daily-' + day;

export async function pickDaily(now = Date.now()): Promise<string[]> {
  const [items, batches, sales, counts, stock] = await Promise.all([db.items.toArray(), db.batches.toArray(), db.sales.where('at').above(now - 30 * 864e5).toArray(), db.counts.toArray(), stockMap()]);
  const sold = new Map<string, number>(), value = new Map<string, number>(), last = new Map<string, number>();
  for (const s of sales) if (!s.returned) for (const l of s.lines) sold.set(l.itemId, (sold.get(l.itemId) || 0) + 1);
  for (const b of batches) if (b.qty > 0) value.set(b.itemId, (value.get(b.itemId) || 0) + b.qty * b.cost);
  for (const c of counts) for (const l of c.lines) if (l.counted >= 0 && (c.status === 'applied' || l.ok)) last.set(l.itemId, Math.max(last.get(l.itemId) || 0, l.at || c.appliedAt || c.at));
  const ms = Math.max(1, ...sold.values()), mv = Math.max(1, ...value.values());
  const score = (id: string) => (sold.get(id) || 0) / ms + (value.get(id) || 0) / mv + Math.min(180, (now - (last.get(id) || 0)) / 864e5) / 120 + ((stock.get(id) || 0) < 0 ? 3 : 0);
  return items.filter((i) => ((stock.get(i.id) || 0) !== 0 || sold.has(i.id)) && now - (last.get(i.id) || 0) > 14 * 864e5)
    .sort((a, b) => score(b.id) - score(a.id) || a.id.localeCompare(b.id)).slice(0, DAILY_N).map((i) => i.id);
}
/** Today's list; made on first use. */
export async function startDaily(userId?: string): Promise<StockCount | undefined> {
  const id = dailyId(), have = await db.counts.get(id); if (have) return have;
  const ids = await pickDaily(); if (!ids.length) return undefined;
  const items = new Map((await db.items.bulkGet(ids)).flatMap((i) => (i ? [[i.id, i] as const] : [])));
  await db.transaction('rw', db.counts, async () => { if (!(await db.counts.get(id))) await db.counts.add({ id, at: Date.now(), userId, status: 'daily', lines: ids.map((x) => ({ itemId: x, name: fullName(items.get(x)!), expected: 0, counted: -1 })) }); });
  return db.counts.get(id);
}
/** What was found on the shelf. The stock is read at this moment, so sales during the count do not matter. Corrects nothing by itself. */
export async function countOne(id: string, itemId: string, counted: number) {
  const expected = (await stockMap()).get(itemId) || 0;
  await setLine(id, itemId, { counted, expected, ok: !differ(counted, expected), at: Date.now() });
}
/** Yes, the shelf is right: change the stock to what was counted. */
export async function correctOne(id: string, itemId: string) {
  const l = (await db.counts.get(id))?.lines.find((x) => x.itemId === itemId); if (!l || l.ok || l.counted < 0) return;
  // The id names this very correction, so a second tap, a crash in between or another device cannot make it twice.
  await adjustStock(itemId, l.counted - l.expected, 'count', `${id}-${itemId}-${l.at}`);
  await setLine(id, itemId, { ok: true, fixed: true });
}
export const againOne = (id: string, itemId: string) => setLine(id, itemId, { counted: -1, ok: false });
async function setLine(id: string, itemId: string, p: Partial<StockCount['lines'][number]>) {
  const done = await db.transaction('rw', db.counts, async () => {
    const c = await db.counts.get(id); if (!c) return false;
    const lines = c.lines.map((l) => (l.itemId === itemId ? { ...l, ...p } : l)), all = lines.every((l) => l.ok);
    await db.counts.update(id, { lines, ...(all ? { status: 'applied' as const, appliedAt: Date.now() } : {}) });
    return all && c.status !== 'applied' ? lines.filter((l) => l.fixed).length : false;
  });
  if (done !== false) void audit('count', `daily: ${done} differences`);
}
/** For the home page: how far today's list is. `total` 0 = nothing to count (new pharmacy, or everything counted lately). */
export async function dailyState() {
  const c = await db.counts.get(dailyId()); if (c) return { total: c.lines.length, done: c.lines.filter((l) => l.ok).length };
  if (Date.now() < startOfDay(today()) + 8 * 36e5) return { total: 0, done: 0 };
  return { total: (await pickDaily()).length, done: 0 };
}
