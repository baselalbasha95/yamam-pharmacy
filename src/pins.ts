// Medicines pinned on the sell page, in groups (v0.43, notes #38 and #41). Shared: db.shared 'posPins', the same on every device.
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';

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
