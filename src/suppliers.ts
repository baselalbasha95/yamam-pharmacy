// Who sells it cheapest (v0.39): the last cost of each medicine from each supplier, from the received invoices.
// The cost of a box counts the free boxes too: 10 + 2 free at 1000 is 833 a box, so offers with a bonus compare fairly.
import { db, type Purchase, type PurchaseLine } from './db';

export interface SupplierCost { supplierId: string; name: string; cost: number; at: number; bonus?: string /* "10+2" */ }
/** What one box really costs when `bonus` of the `qty` received were free. */
type Got = { qty: number; cost: number; bonus?: number };
export const paidBoxes = (l: Got) => l.qty - Math.min(Math.max(0, l.bonus || 0), Math.max(0, l.qty - 1));
export const realCost = (l: Got) => { const n = paidBoxes(l); return n < l.qty ? Math.round((n * l.cost / l.qty) * 1e4) / 1e4 : l.cost; };

/** Medicine → its suppliers, cheapest first (each with the last cost it sold at). */
export function costsBySupplier(purchases: Purchase[], names: Map<string, string>): Map<string, SupplierCost[]> {
  const m = new Map<string, Map<string, SupplierCost>>();
  const label = (l: PurchaseLine) => (l.bonus ? `${l.qty - l.bonus}+${l.bonus}` : undefined);
  for (const p of [...purchases].sort((a, b) => a.at - b.at)) {
    const name = p.supplierId && names.get(p.supplierId); if (!name) continue;
    for (const l of p.lines) if (l.cost > 0) { if (!m.has(l.itemId)) m.set(l.itemId, new Map()); m.get(l.itemId)!.set(p.supplierId!, { supplierId: p.supplierId!, name, cost: l.cost, at: p.at, bonus: label(l) }); }
  }
  return new Map([...m].map(([id, by]) => [id, [...by.values()].sort((a, b) => a.cost - b.cost || b.at - a.at)]));
}
export async function loadCosts() { const [ps, sups] = await Promise.all([db.purchases.toArray(), db.suppliers.toArray()]); return costsBySupplier(ps, new Map(sups.map((s) => [s.id, s.name]))); }
/** Someone else sold it clearly cheaper (more than 1%) than this cost. */
export const cheaperThan = (list: SupplierCost[] | undefined, supplierId: string, cost: number) => { const c = list?.find((x) => x.supplierId !== supplierId); return c && cost > 0 && c.cost < cost * 0.99 ? c : undefined; };
