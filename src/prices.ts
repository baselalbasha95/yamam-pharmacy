// The arithmetic of a group price change (v0.37), kept apart from the window so it can be tested.
export interface PriceRule { kind: 'pct' | 'add'; value: number; round: number; /** never above the official price */ cap: boolean }
/** The new price, or null when the rule gives nothing usable. */
export function newPrice(old: number, official: number | undefined, r: PriceRule): number | null {
  if (!Number.isFinite(r.value)) return null;
  let p = r.kind === 'pct' ? old * (1 + r.value / 100) : old + r.value;
  if (p === old) return old;
  // Rounding must not undo or reverse the change (510 +2% is not 500), nor blow up a cheap item (33 is not 50): then a smaller step is used.
  const exact = Math.round(p * 100) / 100, up = p > old, step = r.round > 0 ? [1000, 500, 100, 50, 10, 5, 1].filter((x) => x <= r.round && p >= x * 10) : [];
  p = step.map((x) => Math.round(p / x) * x).find((v) => (up ? v > old : v < old)) ?? exact;
  if (r.cap && p > old && official != null && official > 0 && p > official) p = Math.max(old, official); // a price already above it stays as it is
  return p > 0 ? p : null;
}
/** Round to the decimals of the currency, and to at least two when amounts are small (after zeros were removed from the lira). */
export const roundMoney = (v: number, dec: number) => { const k = 10 ** Math.max(dec, 2); return Math.round(v * k * (1 + 1e-12)) / k; };
/** A first sell price for a new medicine, from its cost: +25%. */
export const firstPrice = (cost: number) => (cost > 0 ? (cost >= 100 ? Math.round(cost * 1.25) : Math.max(0.01, Math.round(cost * 125) / 100)) : 0);
/** What was typed as an amount: Arabic digits, 1,000 as a thousand, 2,5 as two and a half. NaN when it is not a number. */
export function readAmount(v: string): number {
  const t = v.trim().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[−–]/g, '-').replace(/٬/g, ',').replace(/٫/g, '.').replace(/\s/g, '');
  return t === '' ? NaN : Number(/^-?[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(t) || /^-?\d[\d,]*,[\d,]*,[\d,]*(\.\d*)?$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.'));
}
/** For a box while somebody types: Arabic digits become 0-9, currency words and letters are dropped, and a key that would
 *  make it unreadable changes nothing. So what stands in the box is always a number, or the beginning of one. */
export function typeAmount(next: string, prev: string): string {
  const t = next.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[−–]/g, '-').replace(/٬/g, ',').replace(/٫/g, '.').replace(/[^\d.,-]/g, '').replace(/(\d)[.,-]+$/, (m) => m.slice(0, 2));
  return t === '' || t === '-' || Number.isFinite(readAmount(t)) || /^-?[.,]$/.test(t) ? t : prev;
}
/** Notes a customer is likely to hand over for `due`: the next round amounts above it (2,550 → 2,600, 3,000, 5,000). */
export function quickPaid(due: number): number[] {
  if (!(due > 0)) return [];
  const base = Math.max(1, 10 ** (Math.floor(Math.log10(due) + 1e-9) - 1)), out: number[] = [];
  for (const k of [1, 5, 10, 50, 100]) { const v = Math.ceil(due / (base * k) - 1e-9) * base * k; if (v > due + 1e-9 && !out.includes(v)) out.push(v); }
  return out.slice(0, 3);
}

/** 100.4 − 80.32 − 20.08 is not exactly 0 in a computer: what is left is not a debt. */
export const crumbs = (n: number) => Math.round(n * 1e6) / 1e6 || 0;
