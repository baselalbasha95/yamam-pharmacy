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
/** What was typed as an amount: Arabic digits, 1,000 as a thousand, 2,5 as two and a half. NaN when it is not a number. */
export function readAmount(v: string): number {
  const t = v.trim().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[−–]/g, '-').replace(/٬/g, ',').replace(/٫/g, '.').replace(/\s/g, '');
  return t === '' ? NaN : Number(/^-?[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.'));
}
