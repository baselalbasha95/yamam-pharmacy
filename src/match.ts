// Which of my medicines is meant by a written name (prescription, supplier invoice, online order, shelf photo)?
// RULE: the wrong strength is worse than no match. When several items share the name and the strength does not settle it,
// the only one has another strength, or the paper has a word that is not in its name ("Extra", "Night"), nothing is linked and `options` lists what a person has to choose from.
import type { Item } from './db';
import { plain, dosesOf } from './ingredients.ts';

export type MatchItem = Pick<Item, 'id' | 'name'> & Partial<Pick<Item, 'nameEn' | 'strength' | 'generic' | 'barcode' | 'form' | 'company'>>;
export interface Match<T> { item?: T; /** the ones it could be, when a person has to choose */ options: T[] }

const words = (s?: string) => plain(s).replace(/[^a-zء-ي0-9.%]+/g, ' ').replace(/(\d)(?=[a-zء-ي])/g, '$1 ').replace(/\s+/g, ' ').trim(); // "5mg" = "5 mg"
/** The numbers written on their own ("500 mg"), not the one in "B12". */
const nums = (s?: string) => (plain(s).match(/(?<![a-zء-ي\d.])\d+(?:\.\d+)?/g) || []).map(Number);
const inside = (long: string, short: string) => short.length > 2 && (' ' + long + ' ').includes(' ' + short + ' ');

/** Words that say nothing about which product it is: units, forms, packs, small talk. Any other word that is not the item's own
 *  ("Extra", "Night", "Plus") may mean another product. */
const NOISE = new Set(words(`mg mcg ug g gm gr kg iu miu ml cc l cm % ملغ مغ ملغم ملجم مجم مكغ مكغم غ غم غرام جرام جم ميكروغرام مل ليتر سم وحدة وحدات دولية
  tab tabs tablet tablets cap caps capsule capsules cp cps syrup syr susp suspension solution drop drops cream crm ointment oint gel lotion shampoo spray amp amps ampoule ampoules ampule vial vials inj injection supp suppository suppositories sachet sachets effervescent eff film coated f c fc soft softgel softgels
  مضغوط مضغوطة مضغوطات مضغوطتين حب حبة حبات حبوب حبتين قرص اقراص كبسول كبسولة كبسولات شراب معلق محلول نقط نقطة قطرة قطرات كريم مرهم جل لوشن شامبو بخاخ امبولة امبولات امبول ابرة ابر ابرتين حقنة حقن فيال تحميلة تحاميل ظرف ظروف كيس اكياس فوار فوارة ملبس ملبسة سوفت
  box boxes pack packs strip strips bottle tube علبة علب علبتين باكيت شريط شرايط شريطين قنينة عبوة انبوب
  x n and the of for و من عدد دوا دواء حبتين بدي لو سمحت سمحتي`).split(' '));
const telling = (t: string, own: string) => { const o = new Set(own.split(' ')); return t.split(' ').some((w) => w && !/^[\d.]+%?$/.test(w) && w !== '.' && !NOISE.has(w) && !o.has(w)); };

/** Liquid, solid, cream…: '' when it is not written. */
const KINDS: [string, string[]][] = [['drops', ['drop', 'drops', 'نقط', 'نقطه', 'قطره', 'قطرات']], ['liquid', ['syrup', 'syr', 'susp', 'suspension', 'شراب', 'معلق']], ['solid', ['tab', 'tabs', 'tablet', 'tablets', 'cap', 'caps', 'capsule', 'capsules', 'softgel', 'softgels', 'مضغوط', 'مضغوطه', 'مضغوطات', 'حبه', 'حبات', 'حبوب', 'قرص', 'اقراص', 'كبسول', 'كبسوله', 'كبسولات']],
  ['skin', ['cream', 'crm', 'ointment', 'oint', 'lotion', 'كريم', 'مرهم', 'لوشن']], ['needle', ['amp', 'amps', 'ampoule', 'ampoules', 'ampule', 'vial', 'vials', 'inj', 'injection', 'امبوله', 'امبولات', 'امبول', 'ابره', 'ابر', 'حقنه', 'حقن', 'فيال']], ['supp', ['supp', 'suppository', 'suppositories', 'تحميله', 'تحاميل']]];
const kindOf = (t: string) => { const w = new Set(t.split(' ')); const k = KINDS.filter(([, l]) => l.some((x) => w.has(x))).map(([x]) => x); return k.length === 1 ? k[0] : ''; };

/** "250mg/5ml" → amount, unit and volume; the unit is '?' for a number alone. */
const dose = (d: string) => { const [, v, u, ml] = /^([\d.e+-]+?)(mg|iu|%|\?)(?:\/([\d.]+)ml)?$/.exec(d) || [, d, '?']; return { v: parseFloat(v!), u, ml: ml ? Number(ml) : 0 }; };
/** The same amount; in a liquid the amount per ml. A liquid and a tablet with the same number are not the same. */
function sameDose(a: ReturnType<typeof dose>, b: ReturnType<typeof dose>) {
  const near = (x: number, y: number) => Math.abs(x - y) <= 1e-6 * Math.max(x, y);
  if (a.u !== '?' && b.u !== '?') { if (a.u !== b.u || !a.ml !== !b.ml) return false; if (a.ml) return near(a.v / a.ml, b.v / b.ml); }
  return near(a.v, b.v);
}

/** 'same' | 'other' | '' (cannot tell). The item's strength is often only in its name ("Concor 5"). */
function strengthFits(i: MatchItem, name: string, text: string, written: string, strength?: string): '' | 'same' | 'other' {
  const rest = (' ' + text + ' ').replace(new RegExp(`^ \\d{1,2} (?=${name.replace(/[.%]/g, '\\$&')} )`), ' ').replace(' ' + name + ' ', ' ').trim(), // "2 Panadol": a quantity
     asked = strength || rest;
  const k = kindOf(text + ' ' + words(strength)), own = kindOf(words([i.name, i.nameEn, i.form, i.strength].filter(Boolean).join(' ')));
  if (k && own && k !== own) return 'other';
  const read = (d: string[]) => d.map(dose).sort((x, y) => x.v - y.v);
  const said = strength ? [] : dosesOf({ name: written }); // as written: "100mg/5ml" keeps its volume
  const a = read(said.length ? said : dosesOf({ name: '', strength: asked })), b = read(dosesOf({ name: i.name, nameEn: i.nameEn, strength: i.strength }));
  if (a.length && b.length) return a.length === b.length && a.every((x, n) => sameDose(x, b[n])) ? 'same' : 'other';
  const x = nums(asked), y = [...nums(i.strength), ...nums(i.name), ...nums(i.nameEn)];
  if (!x.length || !y.length) return '';
  return x.every((v) => y.includes(v)) ? 'same' : x.some((v) => y.includes(v)) ? '' : 'other';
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
  if (!pool.length) pool = items.flatMap((i) => { const n = named(i).map((x) => x.split(' ').filter((w) => !/^[\d.]+%?$/.test(w) && !NOISE.has(w)).join(' ')).find((x) => inside(text, x)); return n ? [{ i, n }] : []; }); // "Concor 10" when I have "Concor 5"
  if (pool.length) {
    // a word of the paper that the item does not have, or of the item that the paper does not have: maybe another product, so a person looks
    const sure = (h: { i: T; n: string }) => { const own = words([h.i.name, h.i.nameEn, h.i.strength, h.i.form, h.i.generic, h.i.company].filter(Boolean).join(' ')); return !telling(text, own) && named(h.i).some((x) => !telling(x, text)); };
    const fit = pool.map((h) => ({ i: h.i, f: strengthFits(h.i, h.n, text, written, o.strength) })), same = fit.filter((x) => x.f === 'same');
    if (same.length === 1 && sure(pool.find((h) => h.i === same[0].i)!)) return { item: same[0].i, options: [] };
    if (fit.length === 1 && fit[0].f === '' && sure(pool[0])) return { item: fit[0].i, options: [] };
    return { options: (same.length ? same : fit).map((x) => x.i) };
  }
  // the same ingredient is another product: offered, never linked by itself
  const g = words(o.generic);
  return { options: g ? items.filter((i) => words(i.generic) === g).slice(0, 8) : [] };
}
