// Which of my medicines is meant by a written name (prescription, supplier invoice, online order, shelf photo)?
// RULE: the wrong strength is worse than no match. When several items share the name and the strength does not settle it,
// or the only one has another strength, nothing is linked and `options` lists what a person has to choose from.
import type { Item } from './db';
import { plain, dosesOf } from './ingredients.ts';

export type MatchItem = Pick<Item, 'id' | 'name'> & Partial<Pick<Item, 'nameEn' | 'strength' | 'generic' | 'barcode' | 'form'>>;
export interface Match<T> { item?: T; /** the ones it could be, when a person has to choose */ options: T[] }

const words = (s?: string) => plain(s).replace(/[^a-zء-ي0-9.%]+/g, ' ').trim();
const nums = (s?: string) => (plain(s).match(/\d+(?:\.\d+)?/g) || []).map(Number);
const inside = (long: string, short: string) => short.length > 2 && (' ' + long + ' ').includes(' ' + short + ' ');

/** 'same' | 'other' | '' (cannot tell) */
function strengthFits(i: MatchItem, name: string, text: string, strength?: string): '' | 'same' | 'other' {
  const asked = strength || text.replace(name, ' ');
  const a = dosesOf({ name: '', strength: asked }), b = dosesOf({ name: '', strength: i.strength });
  if (a.length && b.length) { const f = (d: string[]) => d.map((v) => parseFloat(v)).sort((x, y) => x - y).join('+'); return f(a) === f(b) ? 'same' : 'other'; }
  const x = nums(asked), y = nums(i.strength);
  if (!x.length || !y.length) return '';
  return x.every((v) => y.includes(v)) || y.every((v) => x.includes(v)) ? 'same' : x.some((v) => y.includes(v)) ? '' : 'other';
}

export function matchMedicine<T extends MatchItem>(items: T[], written: string, o: { strength?: string; generic?: string; barcode?: string } = {}): Match<T> {
  const bc = (o.barcode || '').replace(/\D/g, '');
  if (bc) { const hit = items.find((i) => i.barcode === bc); if (hit) return { item: hit, options: [] }; }
  const text = words(written); if (!text) return { options: [] };
  const named = (i: T) => [i.name, i.nameEn].map(words).filter(Boolean);
  const full = items.filter((i) => i.strength && named(i).some((n) => n + ' ' + words(i.strength) === text));
  if (full.length === 1 && !o.strength) return { item: full[0], options: [] };
  // the longest name that fits wins: "Panadol Extra 500" is not "Panadol"
  const hits = items.map((i) => { const n = named(i).filter((x) => x === text || inside(text, x)).sort((x, y) => y.length - x.length)[0]; return n ? { i, n } : null; }).filter((x) => !!x);
  let pool = hits.filter((h) => h.n.length === Math.max(...hits.map((x) => x.n.length)));
  if (!pool.length) pool = items.flatMap((i) => { const n = named(i).find((x) => inside(x, text)); return n ? [{ i, n: text }] : []; }); // only part of the name was written
  if (pool.length) {
    const fit = pool.map((h) => ({ i: h.i, f: strengthFits(h.i, h.n, text, o.strength) })), same = fit.filter((x) => x.f === 'same');
    if (same.length === 1) return { item: same[0].i, options: [] };
    if (fit.length === 1 && fit[0].f === '') return { item: fit[0].i, options: [] };
    return { options: (same.length ? same : fit).map((x) => x.i) };
  }
  // the same ingredient is another product: offered, never linked by itself
  const g = words(o.generic);
  return { options: g ? items.filter((i) => words(i.generic) === g).slice(0, 8) : [] };
}
