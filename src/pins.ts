// Medicines pinned on the sell page, in groups (v0.43, notes #38 and #41). Shared: db.shared 'posPins', the same on every device.
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Item } from './db';
import { norm } from './util';

export interface PinGroup { id: string; name?: string /* typed; otherwise the built-in name */; pic: string /* public/looks/<pic>.webp */; ids: string[] }
export const QUICK = 'quick';
/** More than this does not fit on a phone screen without scrolling. */
export const FITS = 18;
const BUILT_IN: [string, string, string, string][] = [
  [QUICK, 'الأسرع', 'Fastest', 'box-teal'], ['pain', 'مسكنات', 'Painkillers', 'tabs-red'], ['cold', 'رشح وسعلة', 'Cold & cough', 'syrup-orange'],
  ['stomach', 'معدة', 'Stomach', 'sachet-teal'], ['kids', 'أطفال', 'Children', 'syrup-pink'], ['allergy', 'حساسية', 'Allergy', 'spray-blue'],
  ['vitamins', 'فيتامينات', 'Vitamins', 'fizz-orange'], ['skin', 'بشرة وشعر', 'Skin & hair', 'cream-violet'], ['eyes', 'عيون', 'Eyes', 'drops-blue'],
];
const fresh = (): PinGroup[] => BUILT_IN.map(([id, , , pic]) => ({ id, pic, ids: [] }));
export function groupName(g: PinGroup, L: (ar: string, en: string) => string) { const b = BUILT_IN.find((x) => x[0] === g.id); return g.name || (b ? L(b[1], b[2]) : L('مجموعة', 'Group')); }
export const readPins = async () => ((await db.shared.get('posPins'))?.value as PinGroup[] | undefined) || fresh();
/** Change the groups in one step, on what is saved now. */
export const changePins = (f: (g: PinGroup[]) => PinGroup[]) => db.transaction('rw', db.shared, async () => { await db.shared.put({ key: 'posPins', value: f(await readPins()) }); });
export const pinItem = (itemId: string, groupId: string, on: boolean) => changePins((gs) => gs.map((g) => (g.id === groupId ? { ...g, ids: on ? [...g.ids.filter((x) => x !== itemId), itemId] : g.ids.filter((x) => x !== itemId) } : g)));
export const usePins = () => useLiveQuery(readPins, []);

/** Put a deleted group, or a medicine taken out of one, back where it was. */
export const putBack = (g: PinGroup, at: number) => changePins((gs) => (gs.some((x) => x.id === g.id) ? gs : [...gs.slice(0, at), g, ...gs.slice(at)]));
export const putItemBack = (groupId: string, itemId: string, at: number) => changePins((gs) => gs.map((g) => { if (g.id !== groupId) return g; const ids = g.ids.filter((x) => x !== itemId); ids.splice(at, 0, itemId); return { ...g, ids }; }));

// "Suggest groups for me": what a medicine is for, read from its name, ingredient, category and form. The first line that fits wins.
const FOR: [string, RegExp][] = [
  ['eyes', /\beye|ophthal|عين|عيون/], ['kids', /اطفال|رضع|pediatric|paediatric|\bkid|\bbaby|\bchild|infant/],
  ['allergy', /cetirizin|loratadin|fexofenadin|chlorphen|allerg|حساسيه|تحسس/],
  ['cold', /cough|\bcold|\bflu\b|سعال|سعله|رشح|زكام|احتقان|بلغم|ambroxol|bromhexin|guaif|dextromethorphan|pseudoephed/],
  ['stomach', /prazole|antacid|معده|هضم|حموضه|اسهال|قولون|غازات|domperidon|loperamid|simethicon|metoclop|hyoscin|lactul/],
  ['pain', /paracetamol|acetaminophen|ibuprofen|diclofenac|ketoprofen|naproxen|mefenamic|meloxicam|مسكن|(?:^| )(?:الم|الام)(?: |$)|صداع|analges|\bpain/],
  ['vitamins', /vitamin|فيتامين|\bzinc|زنك|\biron\b|حديد|calcium|كالسيوم|omega|اوميغا|magnesium|مغنيزيوم/],
  ['skin', /cream|كريم|shampoo|شامبو|مرهم|\bhair|\bskin|بشره|شعر|\bsun|شمس|lotion|ointment|صابون/],
];
/** Fills the empty ready-made groups (at most 12 each) with what sells most; groups that have medicines are left as they are. */
export function suggestPins(gs: PinGroup[], items: Item[], sold: Map<string, number>): PinGroup[] {
  const best = [...items].sort((a, b) => (sold.get(b.id) || 0) - (sold.get(a.id) || 0)), by = new Map<string, string[]>();
  for (const i of best) { const t = norm([i.name, i.nameEn, i.generic, i.category, i.form].filter(Boolean).join(' ')), f = FOR.find(([, r]) => r.test(t)); if (f) by.set(f[0], [...(by.get(f[0]) || []), i.id]); }
  by.set(QUICK, best.filter((i) => sold.get(i.id)).map((i) => i.id));
  const all = [...gs, ...fresh().filter((b) => !gs.some((g) => g.id === b.id))];
  return all.map((g) => (g.ids.length ? g : { ...g, ids: (by.get(g.id) || []).slice(0, 12) })).filter((g) => g.ids.length || gs.some((x) => x.id === g.id));
}
