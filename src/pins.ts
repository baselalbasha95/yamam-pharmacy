// Medicines pinned on the sell page, in groups (v0.43, notes #38 and #41). Shared: db.shared 'posPins', the same on every device.
import { useLiveQuery } from 'dexie-react-hooks';
import { aiChat, parseJSON } from './ai';
import { db, uid, type Item } from './db';
import { contentsOf } from './ingredients';
import { norm } from './util';

export interface PinGroup { id: string; name?: string /* typed; otherwise the built-in name */; pic: string /* public/looks/<pic>.webp */; ids: string[] }
export const QUICK = 'quick';
/** More than this does not fit on a phone screen without scrolling. */
export const FITS = 18;
const BUILT_IN: [string, string, string, string][] = [
  [QUICK, 'الأسرع', 'Fastest', 'box-teal'], ['pain', 'مسكنات', 'Painkillers', 'tabs-red'], ['cold', 'رشح وسعلة', 'Cold & cough', 'syrup-orange'],
  ['stomach', 'معدة', 'Stomach', 'sachet-teal'], ['kids', 'أطفال', 'Children', 'syrup-pink'], ['allergy', 'حساسية', 'Allergy', 'spray-blue'],
  ['vitamins', 'فيتامينات', 'Vitamins', 'fizz-orange'], ['skin', 'بشرة وشعر', 'Skin & hair', 'cream-violet'], ['eyes', 'عيون', 'Eyes', 'drops-blue'],
  // ready-made too, but only made when there are medicines for them (v0.45)
  ['antibiotic', 'مضادات حيوية', 'Antibiotics', 'caps-red'], ['bones', 'عظام ومفاصل', 'Bones & joints', 'tabs-blue'], ['heart', 'قلب وضغط وسكري', 'Heart, pressure, sugar', 'box-red'],
  ['urinary', 'كلى ومسالك', 'Kidneys & urinary', 'sachet-blue'], ['family', 'حمل وخصوبة', 'Pregnancy & fertility', 'caps-pink'], ['mind', 'نوم وذاكرة', 'Sleep & memory', 'caps-violet'],
  ['energy', 'طاقة ورشاقة', 'Energy & slimming', 'gel-orange'], ['lice', 'جرب وقمل', 'Lice & scabies', 'wash-teal'],
];
const FIRST = 9;
const fresh = (n = FIRST): PinGroup[] => BUILT_IN.slice(0, n).map(([id, , , pic]) => ({ id, pic, ids: [] }));
export function groupName(g: PinGroup, L: (ar: string, en: string) => string) { const b = BUILT_IN.find((x) => x[0] === g.id); return g.name || (b ? L(b[1], b[2]) : L('مجموعة', 'Group')); }
export const readPins = async () => ((await db.shared.get('posPins'))?.value as PinGroup[] | undefined) || fresh();
/** Change the groups in one step, on what is saved now. */
export const changePins = (f: (g: PinGroup[]) => PinGroup[]) => db.transaction('rw', db.shared, async () => { await db.shared.put({ key: 'posPins', value: f(await readPins()) }); });
export const pinItem = (itemId: string, groupId: string, on: boolean) => changePins((gs) => gs.map((g) => (g.id === groupId ? { ...g, ids: on ? [...g.ids.filter((x) => x !== itemId), itemId] : g.ids.filter((x) => x !== itemId) } : g)));
export const usePins = () => useLiveQuery(readPins, []);

/** Put a deleted group, or a medicine taken out of one, back where it was. */
export const putBack = (g: PinGroup, at: number) => changePins((gs) => (gs.some((x) => x.id === g.id) ? gs : [...gs.slice(0, at), g, ...gs.slice(at)]));
export const putItemBack = (groupId: string, itemId: string, at: number) => changePins((gs) => gs.map((g) => { if (g.id !== groupId) return g; const ids = g.ids.filter((x) => x !== itemId); ids.splice(at, 0, itemId); return { ...g, ids }; }));

// What a medicine is for, read from its name, ingredient, category and form, on the device. The first line that fits wins.
const FOR: [string, RegExp][] = [
  ['eyes', /\beye|ophthal|عين|عيون|النظر/], ['lice', /جرب|قمل|scabi|permethrin|\blice\b/], ['kids', /اطفال|رضع|pediatric|paediatric|\bkid|\bbaby|\bchild|infant/],
  ['allergy', /cetirizin|loratadin|fexofenadin|chlorphen|allerg|حساسيه|تحسس/],
  ['cold', /cough|\bcold|\bflu\b|سعال|سعله|رشح|زكام|احتقان|بلغم|لبلاب|ambroxol|bromhexin|guaif|dextromethorphan|pseudoephed|acetylcystein|carbocistein/],
  ['antibiotic', /amoxicil|ampicil|clavulan|azithromyc|clarithromyc|erythromyc|\bcef|ciproflox|levoflox|metronidaz|doxycyc|مضاد حيوي|مضادات حيويه/],
  ['stomach', /prazole|antacid|معده|هضم|حموضه|اسهال|قولون|غازات|مغص|نفخه|ملين|امساك|بروبيوتيك|probiotic|domperidon|loperamid|simethicon|metoclop|hyoscin|lactul|senna|bisacodyl/],
  ['bones', /مفاصل|مفصل|عظام|\bjoint|glucosamin|chondroit|osteo|alendron/],
  ['pain', /paracetamol|acetaminophen|ibuprofen|diclofenac|ketoprofen|naproxen|mefenamic|meloxicam|مسكن|(?:^| )(?:الم|الام)(?: |$)|صداع|analges|\bpain/],
  ['heart', /القلب|ضغط الدم|سكري|بديل السكر|amlodip|[a-z]sartan|bisoprolol|atenolol|metoprolol|ramipril|captopril|enalapril|furosemid|(?:atorva|rosuva|simva|prava)statin|clopidogrel|aspirin|metformin|gliclazid|glimepirid|gliptin|gliflozin|insulin|diabet|cardio/],
  ['urinary', /حصيات|حصوات|حصي الكل|مسالك|بروستات|prostat|urinar|kidney|cranberr|tamsulosin/],
  ['family', /خصوبه|حوامل|الحمل|امومه|نسائي|فوليك اسيد|حمض الفوليك|pregnan|prenatal|fertil|^(?!.*(?:iron|حديد)).*folic/],
  ['energy', /ارجنين|ارجين|arginin|carnitin|كارنيتين|تنحيف|تخسيس|ginseng|slimming/],
  ['skin', /cream|كريم|shampoo|شامبو|سيروم|serum|مرهم|\bhair|\bskin|بشره|شعر|\bsun|شمس|lotion|ointment|صابون/],
  ['vitamins', /vitamin|فيتامين|كومبلكس|b.?complex|\bmulti|\bzinc|زنك|\biron\b|حديد|calcium|كالسيوم|omega|اوميغا|magnesium|مغنيزيوم/],
  ['mind', /منوم|للنوم|الارق|ذاكره|دماغ|الذكاء|melatonin|ginkgo|insomnia/],
];
const textOf = (i: Item) => norm([i.name, i.nameEn, i.generic, i.category, i.form, ...contentsOf(i).keys].filter(Boolean).join(' ')); // the keys: ingredients written in Arabic too
/** The ready-made group a medicine belongs to, or nothing when its data does not say. */
export const groupFor = (i: Item) => { const t = textOf(i); return FOR.find(([, r]) => r.test(t))?.[0]; };
/** Medicines in no group; the "fastest" one does not count, it says nothing about what they are for. */
export const ungrouped = (gs: PinGroup[], items: Item[]) => { const has = new Set(gs.filter((g) => g.id !== QUICK).flatMap((g) => g.ids)); return items.filter((i) => !has.has(i.id)); };
/** Makes the ready-made groups from the medicines that are in no group yet, best sellers first. Groups that have medicines are left as they are. */
export function suggestPins(gs: PinGroup[], items: Item[], sold: Map<string, number>): PinGroup[] {
  const best = [...items].sort((a, b) => (sold.get(b.id) || 0) - (sold.get(a.id) || 0)), by = new Map<string, string[]>();
  for (const i of ungrouped(gs, best)) { const f = groupFor(i); if (f) by.set(f, [...(by.get(f) || []), i.id]); }
  by.set(QUICK, best.filter((i) => sold.get(i.id)).map((i) => i.id).slice(0, 12));
  const all = [...gs, ...fresh(BUILT_IN.length).filter((b) => !gs.some((g) => g.id === b.id))];
  return all.map((g) => (g.ids.length ? g : { ...g, ids: by.get(g.id) || [] })).filter((g) => g.ids.length || gs.some((x) => x.id === g.id));
}
/** How often each medicine was sold in the last 30 days. */
export async function soldCounts() { const m = new Map<string, number>(); for (const s of await db.sales.where('at').above(Date.now() - 30 * 864e5).toArray()) if (!s.returned) for (const l of s.lines) m.set(l.itemId, (m.get(l.itemId) || 0) + 1); return m; }

/** Where a medicine goes: a group id, or `new:<name>` for a group that is not there yet. */
export type Moves = Map<string, string>;
/** Ready-made groups and hers, to choose from. */
export const choices = (gs: PinGroup[]) => [...gs.filter((g) => g.id !== QUICK), ...fresh(BUILT_IN.length).filter((b) => b.id !== QUICK && !gs.some((g) => g.id === b.id))];
export const groupOf = (gs: PinGroup[], itemId: string) => gs.find((g) => g.id !== QUICK && g.ids.includes(itemId))?.id;
export function movePins(gs: PinGroup[], moves: Moves): PinGroup[] {
  let out = gs; const ready = choices(gs), made = new Map<string, string>();
  for (const [item, to] of moves) {
    const was = groupOf(out, item); let id = to;
    if (to.startsWith('new:')) { const name = to.slice(4); id = made.get(name) || ''; if (!id) { id = uid(); made.set(name, id); out = [...out, { id, name, pic: 'box-blue', ids: [] }]; } }
    else if (!out.some((g) => g.id === to)) { const r = ready.find((g) => g.id === to); if (!r) continue; out = [...out, { ...r, ids: [] }]; }
    if (was === id) continue;
    out = out.map((g) => (g.id === was ? { ...g, ids: g.ids.filter((x) => x !== item) } : g.id === id ? { ...g, ids: [...g.ids, item] } : g));
  }
  return out;
}

const PROMPT = 'You sort the products of a Syrian pharmacy into the groups its pharmacist taps while selling (what the product is FOR, not its form). Input: the group names, then JSON lines {i, name, latin, text, form}. Return only JSON: {"rows": [{"i": number, "g": group name}]}. Use the given group names exactly as written. Only when at least 3 products fit none of them, use one new short Arabic name for those. Leave a row out when you do not know the product. Never guess.';
/** The AI's opinion on which group each medicine belongs to. Only names the app can use come back; she approves before anything changes. */
export async function askGroups(ai: Parameters<typeof aiChat>[0], gs: PinGroup[], items: Item[], L: (ar: string, en: string) => string, step: (n: number) => void): Promise<Moves> {
  const names = new Map(choices(gs).map((g) => [norm(groupName(g, L)), g.id])), made = new Map<string, string>(), out: Moves = new Map();
  for (let k = 0; k < items.length; k += 60) {
    step(k); const part = items.slice(k, k + 60);
    const list = [...choices(gs).map((g) => groupName(g, L)), ...made.values()];
    const r = parseJSON<{ rows?: { i: number; g?: string }[] }>(await aiChat(ai, PROMPT, [{ role: 'user', text: `Groups: ${list.join(' | ')}\n` + part.map((i, n) => JSON.stringify({ i: n, name: i.name, latin: i.nameEn, text: i.generic, form: i.form })).join('\n') }], { json: true }));
    for (const x of r.rows || []) {
      const it = part[x.i], g = typeof x.g === 'string' ? x.g.trim().slice(0, 24) : ''; if (!it || !g || norm(g) === norm(L('الأسرع', 'Fastest'))) continue;
      const id = names.get(norm(g)); if (!id && !made.has(norm(g))) made.set(norm(g), g);
      out.set(it.id, id || 'new:' + made.get(norm(g)));
    }
  }
  const n = new Map<string, number>(); for (const to of out.values()) n.set(to, (n.get(to) || 0) + 1);
  for (const [id, to] of out) if (to.startsWith('new:') && n.get(to)! < 2) out.delete(id); // a new group for one medicine is clutter
  return out;
}

/** Once per pharmacy (v0.45, asked for by Basel): the medicines sorted into groups without anybody asking. Groups she made stay as they are,
 *  and `was` lets the Groups page put everything back. Runs only when this device has what the others saved (see App.tsx). */
export async function sortOnce() {
  if (await db.shared.get('pinsSorted')) return false;
  const items = await db.items.toArray(); if (items.length < 30) return false; // a few medicines need no groups
  const sold = await soldCounts(); let n = 0;
  await db.transaction('rw', db.shared, async () => {
    if (await db.shared.get('pinsSorted')) return;
    const saved = (await db.shared.get('posPins'))?.value as PinGroup[] | undefined, was = saved || [];
    const now = suggestPins(was, items, sold), changed = JSON.stringify(now) !== JSON.stringify(was); n = changed ? 1 : 0;
    await db.shared.put({ key: 'pinsSorted', value: { at: Date.now(), ...(changed ? { was } : {}) } });
    if (changed) await db.shared.put({ key: 'posPins', value: now });
  });
  return n > 0;
}
