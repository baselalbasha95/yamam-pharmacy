// The net price (note #39): what the boxes on an invoice line cost us, taken from the batches in the order selling takes them.
import { db } from './db';
import { today } from './util';

/** Item → cost of `qty` boxes; no entry when the cost of any of them was never recorded. */
export async function netOf(lines: { itemId: string; qty: number }[]): Promise<Map<string, number>> {
  const out = new Map<string, number>(), day = today();
  for (const { itemId, qty } of lines) {
    const all = (await db.batches.where('itemId').equals(itemId).toArray()).sort((a, b) => a.expiry.localeCompare(b.expiry)), pos = all.filter((b) => b.qty > 0);
    let left = qty, sum = 0, known = true;
    for (const b of [...pos.filter((x) => x.expiry >= day), ...pos.filter((x) => x.expiry < day)]) { if (left <= 1e-4) break; const n = Math.min(b.qty, left); if (!(b.cost > 0)) known = false; sum += n * b.cost; left -= n; }
    if (left > 1e-4) { const last = all.filter((b) => b.cost > 0).sort((a, b) => b.createdAt - a.createdAt)[0]; if (last) sum += left * last.cost; else known = false; } // none left: what it cost last time
    if (known) out.set(itemId, sum);
  }
  return out;
}
