// Invoices put aside while another customer is served (v0.40). This device only: they are not sales yet, so nothing of them syncs and stock is untouched.
import { db, uid, type Item, type PayMethod } from './db';
import type { ConvertMark } from './convert';
import type { PartLine } from './parts';

export type Line = PartLine<Item>; // qty in boxes; `per` = being sold by the strip (parts.ts)
/** Medicines of a prescription that did not go on the invoice: refused in the online order, or not linked to one of our items. */
export interface Left { refused: string[]; missing: string[] }
export interface Draft { cart: Line[]; customerId: string; discount: number; method: PayMethod; paidStr: string; ref: string; rxId?: string; rxAt?: number /* rx.updatedAt when it was loaded */; left?: Left; insurerId: string; usePoints: boolean; fee?: number; quick?: boolean /* paid by tapping a banknote: goes back to "exact" when the invoice grows */; convAt?: number /* the currency conversion its amounts belong to */ }
export interface Held { id: string; at: number; name?: string; total: number; /** all currency conversions until then, together */ conv: number; draft: Draft }

const KEY = 'held';
/** Pictures are not needed in a kept invoice: keep it small. */
export const slim = (d: Draft): Draft => ({ ...d, cart: d.cart.map((l) => ({ ...l, item: { ...l.item, image: undefined, icon: undefined } })) });
export async function listHeld(): Promise<Held[]> { return ((await db.settings.get(KEY))?.value as Held[] | undefined) || []; }
export async function convNow() { const m = (await db.shared.get('convert'))?.value as ConvertMark | null | undefined; return m?.done ? { at: m.at, all: m.total ?? m.factor } : { at: 0, all: 1 }; }
/** Put `aside` on the waiting list and take `takeId` off it, in one step, so no invoice is ever in neither place. */
export async function swapHeld(aside: { draft: Draft; total: number } | null, takeId?: string): Promise<Held | undefined> {
  const name = aside?.draft.customerId ? (await db.customers.get(aside.draft.customerId))?.name : undefined, conv = (await convNow()).all;
  return db.transaction('rw', db.settings, async () => {
    const all = await listHeld(), got = all.find((h) => h.id === takeId);
    if (takeId && !got) return undefined; // already taken in another window
    const rest = all.filter((h) => h.id !== takeId);
    if (aside) rest.push({ id: uid(), at: Date.now(), name, total: aside.total, conv, draft: slim(aside.draft) });
    await db.settings.put({ key: KEY, value: rest });
    return got;
  });
}
