// Selling part of a box (v0.39): a strip, an ampoule, a sachet or a single piece. No imports, so it can be tested alone.
// Stock and cost stay in BOXES everywhere: one strip out of a box of three is 1/3 of a box. So old invoices, reports, costs and
// devices that are not updated yet go on adding up; only the way a quantity is shown and typed knows about strips.
export type PartName = 'strip' | 'ampoule' | 'sachet' | 'piece';
export const PART_NAMES: [PartName, string, string][] = [['strip', 'ظرف', 'strip'], ['ampoule', 'أمبولة', 'ampoule'], ['sachet', 'كيس', 'sachet'], ['piece', 'حبة', 'piece']];
/** How a medicine is split. `partRatio` = the typed strip price against its plain share of the box (1 = box price ÷ strips), so the strip
 *  price follows every change of the box price by itself. */
export interface Split { parts?: number; partName?: PartName; partRatio?: number }
/** What an invoice line remembers when it was sold by the strip: `k` strips of a box of `n`. `qty` on the line is still k ÷ n boxes. */
export interface PartOf { k: number; n: number; name?: PartName }

export const splits = (i: Split) => (i.parts && i.parts >= 2 ? Math.floor(i.parts) : 0);
export const partWord = (name?: PartName): [string, string] => { const p = PART_NAMES.find((x) => x[0] === name) || PART_NAMES[0]; return [p[1], p[2]]; };
/** Sums of thirds are never exactly whole: 1/3 + 1/3 + 1/3 must be 1, and nothing left must be 0. */
export const snap = (q: number) => { const r = Math.round(q), v = Math.abs(q - r) < 1e-4 ? r : Math.round(q * 1e6) / 1e6; return v === 0 ? 0 : v; };
/** Two quantities differ for real (not by a rounding crumb). */
export const differ = (a: number, b: number) => Math.abs(a - b) > 1e-4;
/** How many boxes to order for this need: a crumb above a whole number is not one more box. */
export const wholeUp = (q: number) => Math.ceil(q - 1e-4);

const cash = (v: number, box: number) => (v >= 100 && Number.isInteger(box) ? Math.round(v) : Math.max(0.01, Math.round(v * 100 * (1 + 1e-12)) / 100));
/** Price of one strip. */
export function partPrice(i: Split & { price: number }): number { const n = splits(i); return n && i.price > 0 ? cash((i.price / n) * (i.partRatio || 1), i.price) : 0; }
/** The ratio to keep for a typed strip price; undefined = the plain share. */
export function ratioFor(price: number, n: number, typed: number): number | undefined { if (!(price > 0) || !(n >= 2) || !(typed > 0) || typed === cash(price / n, price)) return undefined; return (typed * n) / price; }

/** An invoice line: `qty` in boxes, `price` for one box, so that qty × price is what is asked. `per` = it is being sold by the strip.
 *  Full boxes inside it cost the box price, and the rest never costs more than one more box. */
export interface PartLine<I> { item: I; qty: number; price: number; per?: number }
export function partLine<I extends Split & { price: number }>(item: I, qty: number, per?: number | boolean): PartLine<I> {
  const n = per ? splits(item) : 0;
  if (!n) return { item, qty: Math.max(1, wholeUp(qty)), price: item.price };
  const k = Math.max(1, Math.round(qty * n)), rest = k % n, amount = ((k - rest) / n) * item.price + Math.min(rest * partPrice(item), item.price);
  return { item, qty: k / n, price: (amount * n) / k, per: n };
}
/** The number she sees and types on a line: strips when sold by the strip, else boxes. */
export const shownQty = (l: { qty: number; per?: number }) => (l.per ? Math.round(l.qty * l.per) : l.qty);

/** A quantity of boxes as whole boxes and strips. `k` is missing when it does not fit whole strips (the split was changed later). */
export function boxesAnd(q: number, n: number): { neg: boolean; boxes: number; k?: number; loose?: number } {
  const v = snap(q), a = Math.abs(v), neg = v < 0;
  if (Number.isInteger(a)) return { neg, boxes: a };
  if (n) { const k = Math.round(a * n); if (Math.abs(a * n - k) < 0.02) return { neg, boxes: Math.floor(k / n), k: k % n || undefined }; }
  return { neg, boxes: 0, loose: Math.round(a * 100) / 100 };
}
type L = (ar: string, en: string) => string;
/** The same as text, for messages, files and logs: "2 و 1 ظرف". */
export function qtyText(q: number, i: Split | undefined, l: L): string {
  const x = boxesAnd(q, i ? splits(i) : 0), m = x.neg ? '-' : '';
  if (x.loose !== undefined) return m + x.loose;
  if (!x.k) return m + x.boxes;
  const w = `${x.k} ${l(...partWord(i?.partName))}`;
  return m + (x.boxes ? `${x.boxes} ${l('و', '+')} ${w}` : w);
}
/** A sold line: "2" boxes, or "4 ظرف" when it was sold by the strip. */
export const lineQty = (l: { qty: number; part?: PartOf }, t: L): string => (l.part ? `${l.part.k} ${t(...partWord(l.part.name))}` : String(snap(l.qty)));
/** For the AI and for CSV files: a plain number of boxes. */
export const plainQty = (q: number) => Math.round(q * 100) / 100;
