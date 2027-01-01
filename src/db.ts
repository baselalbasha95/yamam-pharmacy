import Dexie, { type EntityTable } from 'dexie';
import { matchMedicine } from './match';
import { crumbs } from './prices';
import { differ, plainQty, snap, type PartName, type PartOf } from './parts';

// =====================================================================================
// Data model
//
// Sync-safe design (several devices can sell at the same time):
//  * Stock is never "set": every change is an insert-only row in `moves` (batchId, delta).
//    batches.qty is a CACHE = sum of its moves; recomputeCaches() rebuilds it after a sync.
//  * Customer / supplier balances work the same way through insert-only `ledger` rows.
//  * Every synced row carries updatedAt (ms) and _dirty (1 = not pushed yet). Hooks in
//    sync.ts set them automatically; pages never touch them.
// =====================================================================================

export type PayMethod = 'cash' | 'shamcash' | 'syriatel' | 'mtn' | 'card' | 'debt';
export type Role = 'owner' | 'admin' | 'pharmacist' | 'cashier'; // admin: Basel (the developer), sees everything like the owner

interface Synced { updatedAt?: number; _dirty?: number; /** this device only: what each edited field held before (sync.ts) */ _base?: Record<string, unknown> }

export interface Item extends Synced {
  id: string; name: string; nameEn?: string; generic?: string; company?: string; form?: string; strength?: string;
  barcode?: string; category?: string; price: number; officialPrice?: number; minStock: number; rx: boolean; notDrug?: boolean /* cosmetics, shampoo…: no active ingredient to check */; controlled?: boolean /* narcotic / controlled: sold only with a recorded prescription (doctor, patient, photo) */; shelf?: string; createdAt: number; docId?: string /* the file it was imported from */; priceDocId?: string /* the price list its official price came from */;
  parts?: number /* strips in a box: it is also sold by the strip (parts.ts) */; partName?: PartName; partRatio?: number; usd?: number /* its price in dollars: the lira price follows the rate (dollar.ts) */;
  image?: string;   // photo: small data URL (camera/file) or a web address from an imported list
  icon?: string;    // AI-made SVG icon (data URL), shown with an "AI" mark when there is no photo or it fails to load
}
export interface Batch extends Synced { id: string; itemId: string; qty: number /* cache */; expiry: string; cost: number; list?: number /* price on the invoice when some boxes were free: cost is then lower */; batchNo?: string; supplierId?: string; purchaseId?: string; createdAt: number; }
export interface Move extends Synced { id: string; at: number; batchId: string; itemId: string; delta: number; ref: string; userId?: string; }
export interface SaleLine { itemId: string; name: string; qty: number /* boxes */; price: number /* one box */; cost: number; part?: PartOf /* sold by the strip */; }
export interface Sale extends Synced { id: string; no: string; at: number; lines: SaleLine[]; discount: number; total: number; /** delivery fee included in total (not stock) */ fee?: number; paid: number; method: PayMethod; ref?: string; customerId?: string; prescriptionId?: string; returned?: boolean; returnedAt?: number; returnDevice?: string; note?: string; pointsUsed?: number; pointsEarned?: number; insurerId?: string; insurerShare?: number; userId?: string; device?: string; }
/** One line of the patient's medicine sheet: what is taken when (v0.37). The amounts are typed by the pharmacist. */
export interface MedPlan { itemId?: string; name: string; morning?: string; noon?: string; evening?: string; night?: string; food?: 'before' | 'after' | 'with'; note?: string; }
export interface Refill { itemId?: string; name: string; everyDays: number; last?: string /* YYYY-MM-DD last bought */; remindedAt?: string; }
export interface Customer extends Synced { id: string; name: string; phone?: string; notes?: string; allergies?: string; chronic?: string; balance: number /* cache: + = owes us */; points?: number /* cache: loyalty points */; discountPct?: number; debtLimit?: number /* asked before a sale on account goes over it */; care?: 'pregnant' | 'breastfeeding'; careUntil?: string /* YYYY-MM-DD: the note is to be reviewed after it */; refills?: Refill[]; meds?: MedPlan[] /* the medicine sheet */; createdAt: number; }
export interface Supplier extends Synced { id: string; name: string; phone?: string; rep?: string; notes?: string; abroad?: boolean /* brings medicines from outside Syria */; country?: string; leadDays?: number; payment?: string; balance: number /* cache: + = we owe */; createdAt: number; }
export interface Ledger extends Synced { id: string; at: number; partyId: string; party: 'customer' | 'supplier' | 'points' | 'insurer'; delta: number; ref: string; userId?: string; }
export interface Payment extends Synced { id: string; at: number; customerId?: string; supplierId?: string; insurerId?: string; amount: number; method: PayMethod; note?: string; userId?: string; device?: string; }
export interface Expense extends Synced { id: string; at: number; amount: number; reason: string; userId?: string; device: string; }
export interface Offer extends Synced { id: string; name: string; type: 'bxgy' | 'pct'; itemIds: string[]; category?: string; buy?: number; free?: number; pct?: number; active: boolean; from?: string; to?: string; createdAt: number; }
export interface Insurer extends Synced { id: string; name: string; phone?: string; coverPct: number; balance: number /* cache: + = they owe us */; notes?: string; createdAt: number; }
export interface CountLine { itemId: string; name: string; expected: number; counted: number; ok?: boolean; fixed?: boolean; at?: number /* these three: daily count only */ }
export interface StockCount extends Synced { id: string; at: number; userId?: string; status: 'open' | 'applied' | 'daily' /* today's five-minute list, id daily-YYYY-MM-DD */; lines: CountLine[]; appliedAt?: number; }
export interface Feedback extends Synced { id: string; at: number; userId?: string; device?: string; route: string; kind: 'problem' | 'idea' | 'question' | 'note'; text: string; image?: string; status: 'new' | 'sent' | 'deleted' /* deleted in the app, its issue still to be closed */;
  issue?: number; remote?: 'sent' | 'failed'; remoteState?: 'open' | 'working' | 'review' | 'done' | 'ask' /* the developer asked something: answer under the note */; reply?: string; seenDone?: boolean;
  /** the thread under the note: the developer's replies (from the server) and my own answers */ replies?: { at: number; text: string }[]; myReplies?: { at: number; text: string }[]; }
export interface DrugRef extends Synced { id: string; name: string; nameAr?: string; strength?: string; form?: string; barcode?: string; company?: string; generic?: string; price: number; pharmacistPrice?: number; source: string; updatedOn: string;  docId?: string;}
export interface Audit extends Synced { id: string; at: number; userId?: string; device: string; action: string; detail: string; }
export interface Request extends Synced { id: string; at: number; name: string; itemId?: string; customerName?: string; phone?: string; qty?: number; status: 'open' | 'arrived' | 'done'; arrivedAt?: number; userId?: string; }
export interface Shift extends Synced { id: string; device: string; userId?: string; openedAt: number; openingCash: number; closedAt?: number; closedBy?: string; counted?: number; expected?: number; notes?: string; }
export interface RxLine { name: string; dose?: string; qty?: number; itemId?: string; refused?: boolean; reason?: string; }
export interface Prescription extends Synced { id: string; at: number; customerId?: string; patient?: string; doctor?: string; lines: RxLine[]; image?: string; notes?: string; status: 'open' | 'dispensed'; userId?: string; phone?: string; source?: 'online'; webState?: 'received' | 'ready' | 'done' | 'unavailable'; webStateSent?: string; webReason?: string /* the pharmacy's answer, sent to the customer encrypted */; webKey?: string /* the customer's per-order secret, to encrypt that answer */; delivery?: { address: string; fee: number; area?: string; time?: string; done?: boolean } /* home delivery asked from the customer page (idea 8) */; }
export interface PurchaseLine { itemId: string; name: string; qty: number /* with the free ones */; cost: number /* of one box, the free ones counted in */; bonus?: number /* free boxes in qty */; list?: number /* the price written on the invoice, when there was a bonus */; expiry: string; batchNo?: string; }
export interface Purchase extends Synced { id: string; at: number; supplierId?: string; invoiceNo?: string; lines: PurchaseLine[]; total: number; paid: number; /** how `paid` was paid, and on which device: cash comes off that drawer. Older purchases have neither. */ method?: PayMethod; device?: string; image?: string; userId?: string; docId?: string /* the original invoice file (photo/PDF) */; }
/** Exchange with a supplier: what we gave (usually near expiry) and what came back (same item with a later date, or another item). */
export interface ExLine { itemId: string; name: string; qty: number; cost: number; expiry: string; batchId?: string; batchNo?: string; at?: number }
export interface Exchange extends Synced { id: string; at: number; supplierId: string; kind?: 'exchange' | 'return' /* return = goods back to the supplier for credit, closed at once */; purchaseId?: string /* the invoice it came from */; status: 'open' | 'closed'; out: ExLine[]; back: ExLine[]; note?: string; settled?: number /* difference put on the supplier balance at closing */; closedAt?: number; userId?: string; }
export interface Adjust extends Synced { id: string; at: number; itemId: string; batchId?: string; delta: number; reason: string; userId?: string;
  /** a disposal paper: the rows of one paper share `doc` and `docNo`; `cost` = of one box that day */ doc?: string; docNo?: string; cost?: number; note?: string; }
export interface User extends Synced { id: string; name: string; role: Role; pinHash: string; salt: string; gender?: 'f' | 'm' /* how the app speaks to this person (talk.ts) */; active: boolean; createdAt: number; }
export interface Shared extends Synced { key: string; value: unknown; } // settings shared by all devices
export interface Setting { key: string; value: unknown; }                 // this device only
/** An original file (invoice photo/PDF, import sheet, price list). Only this small record syncs; the file itself stays on the device
 *  that uploaded it (docfiles, local) and, encrypted, in the cloud (/api/files), and is fetched only when someone opens it. */
export interface Doc extends Synced { id: string; at: number; name: string; type: string; size: number; kind: 'purchase' | 'import' | 'prices' | 'other'; note?: string; remote?: boolean; userId?: string; }
/** One injection given in the shop's injection room (idea 14). */
export interface Injection extends Synced { id: string; at: number; customerId?: string; patient: string; itemId?: string; medicine: string; dose?: string; route: 'im' | 'iv' | 'sc' | 'other'; site?: string; prescriptionId?: string; doctor?: string; notes?: string; userId?: string; }
/** A fridge temperature reading in °C (v0.37). Added, never edited; the log shows who and when. */
export interface TempLog extends Synced { id: string; at: number; temp: number; note?: string; userId?: string; device?: string; }
/** A shelf photo and where each medicine stands on it: box = [top, left, bottom, right], 0–1000 of the picture (v0.37). */
export interface ShelfPic extends Synced { id: string; at: number; unit: string; image: string; boxes: { itemId: string; box: [number, number, number, number] }[]; userId?: string; }
export interface DocFile { id: string; data: Blob; }
export interface ChatAction { type: 'add_shortage' | 'add_to_cart' | 'record_payment' | 'send_feedback'; name: string; amount?: number; method?: PayMethod; text?: string; customerId?: string; itemId?: string; qty?: number; unit?: 'strip'; noStrip?: boolean /* asked for a strip of something sold only by the box */; customerName?: string; phone?: string; note?: string; status: 'pending' | 'done' | 'cancelled' | 'notfound'; }
/** Something the assistant got ready (aiActions.ts): shown as a card, done only after the person confirms it. */
export interface DoAction { act: string; args: Record<string, unknown>; title: string; rows: [string, string][]; warn?: string[]; status: 'pending' | 'running' | 'done' | 'cancelled'; note?: string; link?: string; go?: [string, string?]; at: number }
export interface ChatMsg { id: string; at: number; thread: string; role: 'user' | 'assistant'; text: string; actions?: ChatAction[]; dos?: DoAction[]; }
export interface Tombstone { id: string; table: string; key: string; at: number; }

export const db = new Dexie('pharmacy') as Dexie & {
  items: EntityTable<Item, 'id'>; batches: EntityTable<Batch, 'id'>; moves: EntityTable<Move, 'id'>;
  sales: EntityTable<Sale, 'id'>; customers: EntityTable<Customer, 'id'>; suppliers: EntityTable<Supplier, 'id'>;
  ledger: EntityTable<Ledger, 'id'>; payments: EntityTable<Payment, 'id'>; prescriptions: EntityTable<Prescription, 'id'>;
  purchases: EntityTable<Purchase, 'id'>; adjusts: EntityTable<Adjust, 'id'>; users: EntityTable<User, 'id'>;
  shared: EntityTable<Shared, 'key'>; settings: EntityTable<Setting, 'key'>; chats: EntityTable<ChatMsg, 'id'>;
  tombstones: EntityTable<Tombstone, 'id'>; expenses: EntityTable<Expense, 'id'>; shifts: EntityTable<Shift, 'id'>;
  audit: EntityTable<Audit, 'id'>; requests: EntityTable<Request, 'id'>;
  offers: EntityTable<Offer, 'id'>; insurers: EntityTable<Insurer, 'id'>; counts: EntityTable<StockCount, 'id'>;
  feedback: EntityTable<Feedback, 'id'>;
  drugref: EntityTable<DrugRef, 'id'>;
  exchanges: EntityTable<Exchange, 'id'>; docs: EntityTable<Doc, 'id'>; docfiles: EntityTable<DocFile, 'id'>; injections: EntityTable<Injection, 'id'>;
  temps: EntityTable<TempLog, 'id'>; shelfpics: EntityTable<ShelfPic, 'id'>;
};

db.version(1).stores({
  items: 'id, name, generic, barcode, category', batches: 'id, itemId, expiry', sales: 'id, no, at, customerId',
  customers: 'id, name, phone', payments: 'id, at, customerId, supplierId', prescriptions: 'id, at, customerId, status',
  suppliers: 'id, name', purchases: 'id, at, supplierId', adjusts: 'id, at, itemId', settings: 'key', chats: 'id, at, thread',
});

db.version(2).stores({
  items: 'id, name, generic, barcode, category, _dirty',
  batches: 'id, itemId, expiry, _dirty',
  moves: 'id, at, batchId, itemId, _dirty',
  sales: 'id, no, at, customerId, userId, _dirty',
  customers: 'id, name, phone, _dirty',
  suppliers: 'id, name, _dirty',
  ledger: 'id, at, partyId, _dirty',
  payments: 'id, at, customerId, supplierId, _dirty',
  prescriptions: 'id, at, customerId, status, _dirty',
  purchases: 'id, at, supplierId, _dirty',
  adjusts: 'id, at, itemId, _dirty',
  users: 'id, name, _dirty',
  shared: 'key, _dirty',
  settings: 'key',
  chats: 'id, at, thread',
  tombstones: 'id, table',
}).upgrade(async (tx) => {
  // v1 -> v2: turn stored quantities and balances into opening moves / ledger rows; invoice numbers become strings.
  const now = Date.now();
  await tx.table('batches').toCollection().each((b: Batch) => { if (b.qty) tx.table('moves').add({ id: uid(), at: now, batchId: b.id, itemId: b.itemId, delta: b.qty, ref: 'opening', _dirty: 1, updatedAt: now }); });
  await tx.table('customers').toCollection().each((c: Customer) => { if (c.balance) tx.table('ledger').add({ id: uid(), at: now, partyId: c.id, party: 'customer', delta: c.balance, ref: 'opening', _dirty: 1, updatedAt: now }); });
  await tx.table('suppliers').toCollection().each((s: Supplier) => { if (s.balance) tx.table('ledger').add({ id: uid(), at: now, partyId: s.id, party: 'supplier', delta: s.balance, ref: 'opening', _dirty: 1, updatedAt: now }); });
  await tx.table('sales').toCollection().modify((s: Sale) => { s.no = String(s.no); });
  for (const t of ['items', 'batches', 'moves', 'sales', 'customers', 'suppliers', 'ledger', 'payments', 'prescriptions', 'purchases', 'adjusts', 'users', 'shared']) await tx.table(t).toCollection().modify((r: Synced) => { r._dirty = 1; r.updatedAt = r.updatedAt || now; });
});

db.version(3).stores({
  expenses: 'id, at, device, _dirty',
  shifts: 'id, device, openedAt, _dirty',
});
db.version(4).stores({
  audit: 'id, at, userId, action, _dirty',
  requests: 'id, at, itemId, status, _dirty',
});
db.version(5).stores({
  offers: 'id, active, _dirty',
  insurers: 'id, name, _dirty',
  counts: 'id, at, status, _dirty',
});
db.version(6).stores({ feedback: 'id, at, status, _dirty' });
db.version(7).stores({ drugref: 'id, name, barcode, source, _dirty' });
db.version(8).stores({ exchanges: 'id, at, supplierId, status, _dirty' });
db.version(9).stores({ docs: 'id, at, kind, _dirty', docfiles: 'id' });
db.version(10).stores({ injections: 'id, at, customerId, _dirty' });
// v11: also read everything from the server once more. A device still on the old version skips rows of tables it does not know
// yet and moves its pull position past them, so without this it would never get readings saved before its update.
db.version(11).stores({ temps: 'id, at, _dirty', shelfpics: 'id, at, unit, _dirty' }).upgrade((tx) => tx.table('settings').bulkDelete(['syncSince', 'syncSeen']));

/** Tables copied between devices. chats, settings and tombstones stay on the device. */
export const SYNC_TABLES = ['items', 'batches', 'moves', 'sales', 'customers', 'suppliers', 'ledger', 'payments', 'prescriptions', 'purchases', 'adjusts', 'users', 'shared', 'expenses', 'shifts', 'audit', 'requests', 'offers', 'insurers', 'counts', 'feedback', 'drugref', 'exchanges', 'docs', 'injections', 'temps', 'shelfpics'] as const;
export type SyncTable = (typeof SYNC_TABLES)[number];

export const uid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto && typeof crypto.randomUUID === 'function' && isSecureContext ? crypto.randomUUID() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12));

/** Read by the change-tracking hooks in sync.ts. */
export const hooks = { noTombstones: false };

// ---------- current user / device (set by auth.tsx and sync.ts) ----------
let currentUserId: string | undefined;
export const setCurrentUser = (id?: string) => { currentUserId = id; };
export const getCurrentUser = () => currentUserId;
export function deviceId() {
  try { let d = localStorage.getItem('deviceId'); if (!d) { d = 'D' + Math.random().toString(36).slice(2, 7).toUpperCase(); localStorage.setItem('deviceId', d); } return d; } catch { return 'D0'; }
}

/** Owner's activity log: who did what (price changes, deletions, returns, discounts, adjustments, cash differences…). */
/** Add a line to the shortages / order notebook (requests). Used by the Shortages page and by AI actions after the user confirms. */
export async function addShortage(r: { name: string; itemId?: string; qty?: number; customerName?: string; phone?: string }) {
  const name = r.name.trim();
  const itemId = r.itemId || matchMedicine(await db.items.toArray(), name).item?.id;
  await db.requests.add({ id: uid(), at: Date.now(), name, itemId, customerName: r.customerName, phone: r.phone, qty: r.qty || 1, status: 'open', userId: currentUserId });
  await audit('shortage', `${name} × ${r.qty || 1}`);
}

export async function audit(action: string, detail: string) {
  try { await db.audit.add({ id: uid(), at: Date.now(), userId: currentUserId, device: deviceId(), action, detail }); } catch { /* never block the real action */ }
}

/** Money and quantities must be real numbers: a NaN would silently lose a debt or break the drawer total. */
function finite(...ns: number[]) { if (!ns.every(Number.isFinite)) throw new Error('not a number'); }

// ---------- low-level movers (always inside a transaction that includes their tables) ----------
// `qty`, `balance` and `points` are caches, written with the `__r` marker: they are rebuilt from moves/ledger on every device,
// so a sale must not mark the whole customer card (allergies…) as edited here.
async function move(batch: Batch, delta: number, ref: string) {
  finite(delta);
  // a correction of the daily count has a fixed id: two devices that make the same one write the same row, not two
  await db.moves.add({ id: ref.startsWith('adjust:daily-') ? `${ref}:${batch.id}` : uid(), at: Date.now(), batchId: batch.id, itemId: batch.itemId, delta, ref, userId: currentUserId });
  await db.batches.update(batch.id, { qty: snap((batch.qty || 0) + delta), __r: 1 } as Partial<Batch>);
}
async function ledgerAdd(party: Ledger['party'], partyId: string, delta: number, ref: string) {
  finite(delta); delta = crumbs(delta);
  if (!delta) return;
  await db.ledger.add({ id: uid(), at: Date.now(), partyId, party, delta, ref, userId: currentUserId });
  if (party === 'points') { const c = await db.customers.get(partyId); if (c) await db.customers.update(partyId, { points: (c.points || 0) + delta, __r: 1 } as Partial<Customer>); return; }
  const t = party === 'customer' ? db.customers : party === 'supplier' ? db.suppliers : db.insurers;
  const p = await (t as typeof db.customers).get(partyId);
  if (p) await (t as typeof db.customers).update(partyId, { balance: crumbs((p.balance || 0) + delta), __r: 1 } as Partial<Customer>);
}
/** Create a batch with its opening move. */
export async function addBatch(b: Omit<Batch, 'id' | 'createdAt' | 'qty'> & { qty: number }, ref: string) {
  const batch: Batch = { ...b, id: uid(), qty: 0, createdAt: Date.now() };
  await db.batches.add(batch);
  await move(batch, b.qty, ref);
  return batch;
}

// ---------- reads ----------
export async function stockMap(): Promise<Map<string, number>> {
  const m = new Map<string, number>();
  for (const b of await db.batches.toArray()) m.set(b.itemId, snap((m.get(b.itemId) || 0) + b.qty));
  return m;
}

export interface Stock { /** can be handed out: not expired */ usable: number; /** expired, still on the shelf */ expired: number }
/** Stock split into what can be sold and what has expired. Anything that says "available" to a person uses `usable`. */
export async function stockSplit(): Promise<Map<string, Stock>> {
  const day = localDay(), m = new Map<string, Stock>();
  for (const b of await db.batches.toArray()) { const s = m.get(b.itemId) || { usable: 0, expired: 0 }; if (b.expiry >= day || b.qty < 0) s.usable = snap(s.usable + b.qty); else s.expired = snap(s.expired + b.qty); m.set(b.itemId, s); }
  return m;
}
export async function usableMap(): Promise<Map<string, number>> { return new Map([...await stockSplit()].map(([id, s]) => [id, s.usable])); }

/** Rebuild batch quantities and balances from moves/ledger (after a sync pull, or to repair). */
export async function recomputeCaches() {
  await db.transaction('rw', [db.batches, db.moves, db.customers, db.suppliers, db.insurers, db.ledger], async () => {
    const q = new Map<string, number>();
    for (const m of await db.moves.toArray()) q.set(m.batchId, (q.get(m.batchId) || 0) + m.delta);
    const bal = new Map<string, number>(), pts = new Map<string, number>();
    for (const l of await db.ledger.toArray()) { const m = l.party === 'points' ? pts : bal; m.set(l.partyId, (m.get(l.partyId) || 0) + l.delta); }
    for (const c of await db.customers.toArray()) { const v = crumbs(pts.get(c.id) || 0); if (v !== (c.points || 0)) await db.customers.update(c.id, { points: v, __r: 1 } as Partial<Customer>); }
    for (const i of await db.insurers.toArray()) { const v = crumbs(bal.get(i.id) || 0); if (v !== i.balance) await db.insurers.update(i.id, { balance: v, __r: 1 } as Partial<Insurer>); }
    // caches are written with the "remote" marker so they don't count as local edits to push
    for (const b of await db.batches.toArray()) { const v = snap(q.get(b.id) || 0); if (v !== b.qty) await db.batches.update(b.id, { qty: v, __r: 1 } as Partial<Batch>); }
    for (const c of await db.customers.toArray()) { const v = crumbs(bal.get(c.id) || 0); if (v !== c.balance) await db.customers.update(c.id, { balance: v, __r: 1 } as Partial<Customer>); }
    for (const s of await db.suppliers.toArray()) { const v = crumbs(bal.get(s.id) || 0); if (v !== s.balance) await db.suppliers.update(s.id, { balance: v, __r: 1 } as Partial<Supplier>); }
  });
}

// ---------- business operations ----------
/** Take qty from batches, earliest expiry first (FEFO), skipping expired ones unless nothing else is left. Returns average unit cost. */
async function takeFEFO(itemId: string, qty: number, ref: string): Promise<number> {
  const today = localDay();
  const all = (await db.batches.where('itemId').equals(itemId).toArray()).sort((a, b) => a.expiry.localeCompare(b.expiry));
  const pos = all.filter((b) => b.qty > 0);
  const order = [...pos.filter((b) => b.expiry >= today), ...pos.filter((b) => b.expiry < today)];
  let left = qty, costSum = 0;
  for (const b of order) {
    if (left <= 1e-4) break;
    const take = differ(b.qty, left) ? Math.min(b.qty, left) : b.qty; // the last strip empties the box, whatever thirds add up to
    await move(b, -take, ref);
    costSum += take * b.cost; left -= take;
  }
  if (left > 1e-4) {
    // Sold more than recorded: take it from the latest batch (goes negative) so the gap shows in the count.
    const b = all[all.length - 1] || (await addBatch({ itemId, qty: 0, expiry: '9999-12-31', cost: 0, batchNo: 'NEG' }, ref));
    const fresh = (await db.batches.get(b.id))!;
    await move(fresh, -left, ref);
    costSum += left * fresh.cost;
  }
  return qty ? costSum / qty : 0;
}

/** Invoice numbers: per-device prefix + counter, so two offline devices never clash (e.g. "A-105"). */
async function nextSaleNo() {
  const key = 'saleCounter';
  const cur = Number((await db.settings.get(key))?.value || 0) + 1;
  await db.settings.put({ key, value: cur });
  const prefix = ((await db.settings.get('devicePrefix'))?.value as string) || deviceId().slice(1, 3);
  return `${prefix}-${cur}`;
}

export async function commitSale(s: Omit<Sale, 'id' | 'no' | 'at' | 'userId' | 'device' | 'pointsEarned'>, loyalty?: { earnPer: number }): Promise<Sale> {
  finite(s.total, s.paid, s.discount, s.fee || 0, s.insurerShare || 0, ...s.lines.flatMap((l) => [l.qty, l.price]));
  return db.transaction('rw', [db.sales, db.batches, db.moves, db.customers, db.insurers, db.ledger, db.prescriptions, db.settings], async () => {
    const id = uid();
    const lines: SaleLine[] = [];
    for (const l of s.lines) lines.push({ ...l, cost: await takeFEFO(l.itemId, l.qty, 'sale:' + id) });
    const earned = loyalty && s.customerId && loyalty.earnPer > 0 ? Math.floor(s.paid / loyalty.earnPer) : 0;
    const sale: Sale = { ...s, lines, id, no: await nextSaleNo(), at: Date.now(), userId: currentUserId, device: deviceId(), pointsEarned: earned || undefined };
    await db.sales.add(sale);
    if (s.customerId && earned) await ledgerAdd('points', s.customerId, earned, 'sale:' + id);
    if (s.customerId && s.pointsUsed) await ledgerAdd('points', s.customerId, -s.pointsUsed, 'redeem:' + id);
    if (s.insurerId && s.insurerShare) await ledgerAdd('insurer', s.insurerId, s.insurerShare, 'sale:' + id);
    if (sale.customerId) {
      await ledgerAdd('customer', sale.customerId, sale.total - sale.paid - (sale.insurerShare || 0), 'sale:' + id);
      // chronic medicines: remember when the customer last bought each one
      const c = await db.customers.get(sale.customerId);
      if (c?.refills?.length) {
        const day = localDay();
        const ids = new Set(lines.map((l) => l.itemId));
        const refills = c.refills.map((r) => (r.itemId && ids.has(r.itemId) ? { ...r, last: day, remindedAt: undefined } : r));
        if (JSON.stringify(refills) !== JSON.stringify(c.refills)) await db.customers.update(c.id, { refills });
      }
    }
    if (sale.prescriptionId) await db.prescriptions.update(sale.prescriptionId, { status: 'dispensed' });
    return sale;
  }).then(async (sale) => { if (sale.discount > 0) await audit('discount', `#${sale.no} · ${sale.discount}`); return sale; });
}

export async function returnSale(id: string) {
  return db.transaction('rw', [db.sales, db.batches, db.moves, db.customers, db.insurers, db.ledger], async () => {
    const s = await db.sales.get(id);
    if (!s || s.returned) return;
    if (s.customerId && s.pointsEarned) await ledgerAdd('points', s.customerId, -s.pointsEarned, 'return:' + id);
    if (s.customerId && s.pointsUsed) await ledgerAdd('points', s.customerId, s.pointsUsed, 'return:' + id);
    if (s.insurerId && s.insurerShare) await ledgerAdd('insurer', s.insurerId, -s.insurerShare, 'return:' + id);
    const sold = new Map<string, SaleLine>();
    for (const l of s.lines) sold.set(l.itemId, { ...l, qty: l.qty + (sold.get(l.itemId)?.qty || 0) });
    for (const l of sold.values()) {
      // back into the very batches it was taken from (their expiry and cost), as recorded by the sale's own moves
      let rest = l.qty;
      for (const m of await db.moves.where('itemId').equals(l.itemId).filter((x) => x.ref === 'sale:' + id && x.delta < 0).toArray()) {
        const b = await db.batches.get(m.batchId);
        if (b) { await move(b, -m.delta, 'return:' + id); rest += m.delta; }
      }
      if (rest <= 1e-4) continue;
      // no record of the batch (or it was deleted): the batch with the latest expiry of that item, or a new batch
      const bs = (await db.batches.where('itemId').equals(l.itemId).toArray()).sort((a, b) => b.expiry.localeCompare(a.expiry));
      if (bs[0]) await move(bs[0], rest, 'return:' + id);
      else await addBatch({ itemId: l.itemId, qty: rest, cost: l.cost, expiry: '9999-12-31', batchNo: 'RET-' + s.no }, 'return:' + id);
    }
    if (s.customerId) await ledgerAdd('customer', s.customerId, -(s.total - s.paid - (s.insurerShare || 0)), 'return:' + id);
    await db.sales.update(id, { returned: true, returnedAt: Date.now(), returnDevice: deviceId() });
  }).then(async () => { const s = await db.sales.get(id); if (s) await audit('return', `#${s.no} · ${s.total} · ${s.lines.map((l) => (l.part ? `${l.part.k}/${l.part.n}` : l.qty) + '× ' + l.name).join('، ')}`.slice(0, 300)); });
}

export async function commitPurchase(p: Omit<Purchase, 'id' | 'at' | 'userId' | 'device'>) {
  finite(p.total, p.paid, ...p.lines.flatMap((l) => [l.qty, l.cost]));
  return db.transaction('rw', [db.purchases, db.batches, db.moves, db.suppliers, db.ledger, db.requests, db.items], async () => {
    const pur: Purchase = { ...p, id: uid(), at: Date.now(), userId: currentUserId, device: deviceId() };
    await db.purchases.add(pur);
    for (const l of p.lines) await addBatch({ itemId: l.itemId, qty: l.qty, cost: l.cost, ...(l.list ? { list: l.list } : {}), expiry: l.expiry, batchNo: l.batchNo, supplierId: p.supplierId, purchaseId: pur.id }, 'purchase:' + pur.id);
    if (p.supplierId) await ledgerAdd('supplier', p.supplierId, p.total - p.paid, 'purchase:' + pur.id);
    // shortages book: customer requests for these items have arrived
    const ids = new Set(p.lines.map((l) => l.itemId));
    const got = (await db.items.bulkGet([...ids])).filter((i) => !!i);
    const means = (name: string) => { const m = matchMedicine(got, name); return !!m.item || m.options.length > 1; }; // several strengths came and none was asked for: she looks
    for (const r of await db.requests.where('status').equals('open').toArray())
      if (r.itemId ? ids.has(r.itemId) : means(r.name)) await db.requests.update(r.id, { status: 'arrived', arrivedAt: Date.now() });
    return pur;
  });
}

export async function recordPayment(p: Omit<Payment, 'id' | 'at' | 'userId'>) {
  finite(p.amount);
  return db.transaction('rw', [db.payments, db.customers, db.suppliers, db.insurers, db.ledger], async () => {
    const id = uid();
    await db.payments.add({ ...p, id, at: Date.now(), userId: currentUserId, device: deviceId() });
    if (p.customerId) await ledgerAdd('customer', p.customerId, -p.amount, 'payment:' + id);
    if (p.supplierId) await ledgerAdd('supplier', p.supplierId, -p.amount, 'payment:' + id);
    if (p.insurerId) await ledgerAdd('insurer', p.insurerId, -p.amount, 'payment:' + id);
  });
}

/** `id` given = this very correction is made once, however often it is asked for. */
export async function adjustStock(itemId: string, delta: number, reason: string, id: string = uid()) {
  if (await db.adjusts.get(id)) return;
  audit('adjust', `${(await db.items.get(itemId))?.name || itemId}: ${delta > 0 ? '+' : ''}${plainQty(delta)} (${reason})`);
  return db.transaction('rw', [db.batches, db.moves, db.adjusts], async () => {
    if (await db.adjusts.get(id)) return;
    if (delta > 0) {
      const bs = (await db.batches.where('itemId').equals(itemId).toArray()).sort((a, b) => b.expiry.localeCompare(a.expiry));
      if (bs[0]) await move(bs[0], delta, 'adjust:' + id);
      else await addBatch({ itemId, qty: delta, expiry: '9999-12-31', cost: 0, batchNo: 'ADJ' }, 'adjust:' + id);
    } else if (delta < 0) await takeFEFO(itemId, -delta, 'adjust:' + id);
    await db.adjusts.add({ id, at: Date.now(), itemId, delta, reason, userId: currentUserId });
  });
}

// ---------- exchanges with suppliers ----------
const exValue = (ls: ExLine[]) => ls.reduce((a, l) => a + l.qty * l.cost, 0);
/** Give stock to a supplier: takes it out of the chosen batches now. kind 'exchange' waits for the replacement;
 *  kind 'return' is goods sent back for credit: closed at once and its value comes off what we owe the supplier. */
export async function sendExchange(supplierId: string, lines: { batchId: string; qty: number }[], note?: string, opts: { kind?: 'exchange' | 'return'; purchaseId?: string } = {}) {
  const kind = opts.kind || 'exchange';
  const ex = await db.transaction('rw', [db.exchanges, db.batches, db.moves, db.items, db.suppliers, db.ledger], async () => {
    const id = uid(); const out: ExLine[] = [];
    for (const l of lines) {
      const b = await db.batches.get(l.batchId); if (!b || l.qty <= 0) continue;
      const it = await db.items.get(b.itemId);
      await move(b, -l.qty, 'exch:' + id);
      out.push({ itemId: b.itemId, name: [it?.name, it?.strength].filter(Boolean).join(' '), qty: l.qty, cost: b.cost, expiry: b.expiry, batchId: b.id, batchNo: b.batchNo });
    }
    if (!out.length) throw new Error('nothing to send');
    const e: Exchange = { id, at: Date.now(), supplierId, kind, purchaseId: opts.purchaseId, status: kind === 'return' ? 'closed' : 'open', out, back: [], note: note || undefined, userId: currentUserId };
    if (kind === 'return') { const v = exValue(out); await ledgerAdd('supplier', supplierId, -v, 'return-sup:' + id); e.settled = -v; e.closedAt = e.at; }
    await db.exchanges.add(e);
    return e;
  });
  await audit(kind === 'return' ? 'supplier-return' : 'exchange-out', `${(await db.suppliers.get(supplierId))?.name || ''}: ${ex.out.map((l) => l.qty + '× ' + l.name).join('، ')}`);
  return ex;
}
/** What the supplier gave back (can happen in several deliveries). Each line becomes a new batch. `close` ends the exchange;
 *  `settle` then puts the value difference (at cost) on the supplier's balance. */
export async function receiveExchange(id: string, lines: Omit<ExLine, 'at' | 'batchId'>[], close: boolean, settle: boolean) {
  const ex = await db.transaction('rw', [db.exchanges, db.batches, db.moves, db.suppliers, db.ledger], async () => {
    const e = await db.exchanges.get(id); if (!e || e.status === 'closed') throw new Error('exchange is closed');
    const back = [...e.back];
    for (const l of lines) {
      if (l.qty <= 0 || !l.itemId) continue;
      const b = await addBatch({ itemId: l.itemId, qty: l.qty, cost: l.cost, expiry: l.expiry || '9999-12-31', batchNo: l.batchNo || undefined, supplierId: e.supplierId }, 'exch:' + id);
      back.push({ ...l, batchId: b.id, at: Date.now() });
    }
    const patch: Partial<Exchange> = { back };
    if (close) {
      patch.status = 'closed'; patch.closedAt = Date.now();
      const diff = exValue(e.out) - exValue(back); // > 0: we gave more than we got, so we owe them less
      if (settle && Math.abs(diff) > 0.005) { await ledgerAdd('supplier', e.supplierId, -diff, 'exch:' + id); patch.settled = -diff; }
    }
    await db.exchanges.update(id, patch);
    return { ...e, ...patch } as Exchange;
  });
  if (lines.length) await audit('exchange-in', `${(await db.suppliers.get(ex.supplierId))?.name || ''}: ${lines.map((l) => l.qty + '× ' + l.name).join('، ')}`);
  return ex;
}
export const exchangeValues = (e: Exchange) => ({ out: exValue(e.out), back: exValue(e.back) });

export type DisposeReason = 'expired' | 'broken' | 'damaged' | 'recall' | 'other';
export interface DisposeLine { batchId: string; qty: number; reason: DisposeReason }
/** A disposal paper: these boxes leave the stock for good. All of it or none of it; the same `doc` twice is written once. */
export async function commitDisposal(lines: DisposeLine[], note?: string, doc: string = uid()): Promise<string> {
  finite(...lines.map((l) => l.qty)); if (!lines.length || lines.some((l) => l.qty <= 0)) throw new Error('empty');
  const names: string[] = [];
  const fresh = await db.transaction('rw', [db.batches, db.moves, db.adjusts, db.items, db.settings], async () => {
    if (await db.adjusts.filter((a) => a.doc === doc).first()) return false;
    const n = Number((await db.settings.get('disposeCounter'))?.value || 0) + 1, at = Date.now();
    const docNo = `${((await db.settings.get('devicePrefix'))?.value as string) || deviceId().slice(1, 3)}-${n}`;
    await db.settings.put({ key: 'disposeCounter', value: n });
    for (const l of lines) {
      const b = await db.batches.get(l.batchId); // read again for every line: two lines can take from one batch
      if (!b || (l.qty > b.qty && differ(l.qty, b.qty))) throw new Error('stock');
      const id = uid(), qty = differ(l.qty, b.qty) ? l.qty : b.qty;
      await move(b, -qty, (l.reason === 'expired' ? 'expired:' : 'dispose:') + id);
      await db.adjusts.add({ id, at, itemId: b.itemId, batchId: b.id, delta: -qty, reason: l.reason, userId: currentUserId, doc, docNo, cost: b.cost, ...(note ? { note } : {}) });
      names.push(`${plainQty(qty)}× ${(await db.items.get(b.itemId))?.name || b.itemId}`);
    }
    return true;
  });
  if (fresh) await audit('dispose', names.join('، '));
  return doc;
}
/** Write off every expired unit of these items, on one paper. */
export async function disposeExpired(...itemIds: string[]) {
  const day = localDay(), old = (await db.batches.where('itemId').anyOf(itemIds).toArray()).filter((b) => b.qty > 0 && b.expiry < day);
  if (old.length) return commitDisposal(old.map((b) => ({ batchId: b.id, qty: b.qty, reason: 'expired' as const })));
}

/** Delete a customer/supplier/item and everything that only makes sense with it. */
export async function deleteItem(id: string) {
  audit('delete-item', (await db.items.get(id))?.name || id);
  await db.transaction('rw', [db.items, db.batches, db.moves], async () => {
    await db.moves.where('itemId').equals(id).delete();
    await db.batches.where('itemId').equals(id).delete();
    await db.items.delete(id);
  });
}

// ---------- offers ----------
/** Discount from active offers for a cart. bxgy: every (buy+free) units, `free` are free. pct: percentage off listed items or a category. */
export function offerDiscounts(lines: { itemId: string; qty: number; price: number; /** one full box, when the line's own price is an average with strips */ box?: number; category?: string }[], offers: Offer[], day: string) {
  const out: { offer: Offer; itemId: string; amount: number }[] = [];
  for (const o of offers) {
    if (!o.active || (o.from && day < o.from) || (o.to && day > o.to)) continue;
    for (const l of lines) {
      const hit = o.itemIds.includes(l.itemId) || (!!o.category && o.category === l.category);
      if (!hit) continue;
      let amount = 0;
      if (o.type === 'bxgy' && o.buy && o.free) amount = Math.floor(l.qty / (o.buy + o.free) + 1e-6) * o.free * (l.box ?? l.price);
      if (o.type === 'pct' && o.pct) amount = (l.qty * l.price * o.pct) / 100;
      if (amount > 0) out.push({ offer: o, itemId: l.itemId, amount: Math.round(amount * 100) / 100 });
    }
  }
  // one offer per line: keep the best
  const best = new Map<string, { offer: Offer; itemId: string; amount: number }>();
  for (const d of out) if (!best.has(d.itemId) || best.get(d.itemId)!.amount < d.amount) best.set(d.itemId, d);
  return [...best.values()];
}

/** Apply an official price list: rows already matched to items. */
export async function applyPriceList(rows: { itemId: string; official: number; setPrice: boolean }[], docId?: string) {
  await db.transaction('rw', [db.items, db.shared], async () => {
    for (const r of rows) if (await db.items.get(r.itemId)) await db.items.update(r.itemId, { ...(r.setPrice ? { officialPrice: r.official, ...(await repriced((await db.items.get(r.itemId))!, r.official)) } : { officialPrice: r.official }), ...(docId ? { priceDocId: docId } : {}) });
  });
  await audit('price-import', `${rows.length} items, ${rows.filter((r) => r.setPrice).length} prices changed`);
}

export interface PriceUndo { id: string; at: number; label: string; userId?: string; rows: { itemId: string; old: number; now: number; usd?: number /* the dollar price before */ }[] }
/** Shared row 'usd': liras for one dollar, in the lira the app's prices are in. */
export interface UsdRate { rate: number; at: number; source: string /* 'manual' or the name of the site */; date?: string; auto: boolean; old: boolean; userId?: string }
/** A new price given by a person: a medicine linked to the dollar takes its new dollar price from it. Inside a transaction on items and shared. */
async function repriced(it: Item, price: number): Promise<Partial<Pick<Item, 'price' | 'usd'>>> {
  const r = it.usd ? (await db.shared.get('usd'))?.value as UsdRate | null | undefined : undefined;
  return r?.rate ? { price, usd: price / r.rate } : { price };
}
export async function setItemPrice(id: string, price: number, why: string) {
  await db.transaction('rw', [db.items, db.shared, db.audit], async () => {
    const it = await db.items.get(id); if (!it) return;
    await db.items.update(id, await repriced(it, price)); await audit('price', why);
  });
}
/** Change the price of a chosen group at once. Items whose price changed since the preview was made are left alone.
 *  The old prices are kept (shared 'priceUndo', the last change only) so the whole change can be taken back. */
export async function bulkPrices(rows: { itemId: string; old: number; now: number }[], label: string, /** the dollar moved: the dollar price stays */ dollar = false): Promise<number> {
  const done: PriceUndo['rows'] = [];
  await db.transaction('rw', [db.items, db.shared], async () => {
    for (const r of rows) {
      const it = await db.items.get(r.itemId);
      if (!it || it.price !== r.old || r.old === r.now || !(r.now > 0)) continue;
      await db.items.update(r.itemId, dollar ? { price: r.now } : await repriced(it, r.now)); done.push(it.usd ? { ...r, usd: it.usd } : r);
    }
    if (done.length) await db.shared.put({ key: 'priceUndo', value: { id: uid(), at: Date.now(), label, userId: currentUserId, rows: done } satisfies PriceUndo });
  });
  if (done.length) await audit('price-bulk', `${label}: ${done.length}`);
  return done.length;
}
/** Take the last group change back. A price somebody changed afterwards stays as it is. */
export async function undoBulkPrices(): Promise<{ back: number; kept: number }> {
  let back = 0, kept = 0, label = '';
  await db.transaction('rw', [db.items, db.shared], async () => {
    const u = (await db.shared.get('priceUndo'))?.value as PriceUndo | undefined; if (!u) return;
    label = u.label;
    for (const r of u.rows) { const it = await db.items.get(r.itemId); if (it && it.price === r.now) { await db.items.update(r.itemId, { price: r.old, ...(it.usd && r.usd ? { usd: r.usd } : {}) }); back++; } else if (it) kept++; }
    await db.shared.put({ key: 'priceUndo', value: null }); // emptied, not deleted: a deletion waiting to sync could remove the next change's undo
  });
  if (back || kept) await audit('price-undo', `${label}: ${back}`);
  return { back, kept };
}

// ---------- drug reference (every price list ever imported) ----------
const refKey = (r: { barcode?: string; name: string; strength?: string }) => r.barcode ? 'b' + r.barcode : 'n' + normName(r.name + ' ' + (r.strength || '')).replace(/\s+/g, '_').slice(0, 90);
/** Save price-list rows into the drug reference (newer list wins for the same barcode / name+strength). */
export async function saveDrugRefs(rows: { name: string; nameAr?: string; strength?: string; form?: string; barcode?: string; company?: string; generic?: string; price: number; pharmacistPrice?: number }[], source: string, docId?: string) {
  const day = localDay();
  const out = new Map<string, DrugRef>();
  for (const r of rows) if (r.name && r.price) { const id = refKey(r); out.set(id, { ...r, id, source, updatedOn: day, docId }); }
  await db.drugref.bulkPut([...out.values()]);
  return out.size;
}

// ---------- stock count ----------
export async function applyCount(c: StockCount) {
  // counted = -1 means "not counted": those items are left alone
  const counted = c.lines.filter((l) => l.counted >= 0);
  const diffs = counted.filter((l) => differ(l.counted, l.expected));
  for (const l of diffs) await adjustStock(l.itemId, l.counted - l.expected, 'count');
  await db.counts.update(c.id, { status: 'applied', appliedAt: Date.now() });
  await audit('count', `${counted.length} items counted, ${diffs.length} differences`);
}

// ---------- cash drawer ----------
const normName = (s: string) => (s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim();
const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export async function openShift(openingCash: number) {
  finite(openingCash);
  const s: Shift = { id: uid(), device: deviceId(), userId: currentUserId, openedAt: Date.now(), openingCash };
  await db.shifts.add(s);
  return s;
}
export async function currentShift() {
  return (await db.shifts.where('device').equals(deviceId()).toArray()).find((s) => !s.closedAt);
}
export async function addExpense(amount: number, reason: string) {
  finite(amount);
  await db.expenses.add({ id: uid(), at: Date.now(), amount, reason, userId: currentUserId, device: deviceId() });
}
export interface ShiftSummary { opening: number; cashSales: number; walletSales: Record<string, number>; debtSales: number; refunds: number; collections: number; supplierPaid: number; expenses: number; expected: number; count: number }
/** Cash that should be in this device's drawer: opening + cash sales + cash collections − cash refunds − cash paid out. */
export async function shiftSummary(s: Shift): Promise<ShiftSummary> {
  const end = s.closedAt || Date.now();
  const inRange = (t?: number) => !!t && t >= s.openedAt && t <= end;
  const [sales, pays, exps, buys, backs] = await Promise.all([
    db.sales.where('at').between(s.openedAt - 864e5 * 30, end, true, true).toArray(),
    db.payments.where('at').between(s.openedAt, end, true, true).toArray(),
    db.expenses.where('at').between(s.openedAt, end, true, true).toArray(),
    db.purchases.where('at').between(s.openedAt, end, true, true).toArray(),
    db.moves.where('at').between(s.openedAt, end, true, true).filter((m) => m.ref.startsWith('return:')).toArray(),
  ]);
  const mine = sales.filter((x) => x.device === s.device && inRange(x.at));
  const r: ShiftSummary = { opening: s.openingCash, cashSales: 0, walletSales: {}, debtSales: 0, refunds: 0, collections: 0, supplierPaid: 0, expenses: 0, expected: 0, count: mine.length };
  for (const x of mine) {
    if (x.method === 'cash') r.cashSales += x.paid;
    else if (x.method !== 'debt') r.walletSales[x.method] = (r.walletSales[x.method] || 0) + x.paid;
    r.debtSales += crumbs(x.total - x.paid - (x.insurerShare || 0));
  }
  // refunds paid back in cash from this drawer. The sale may be much older than the shift: the return's stock moves lead to it
  const seen = new Set(sales.map((x) => x.id));
  const older = await db.sales.bulkGet([...new Set(backs.map((m) => m.ref.slice(7)))].filter((id) => !seen.has(id)));
  for (const x of [...sales, ...older]) if (x?.returned && x.returnDevice === s.device && inRange(x.returnedAt) && x.method === 'cash') r.refunds += x.paid;
  for (const p of pays) if (p.device === s.device && p.method === 'cash') { if (p.customerId) r.collections += p.amount; if (p.supplierId) r.supplierPaid += p.amount; }
  // paid to the supplier from the drawer while receiving goods
  for (const p of buys) if (p.device === s.device && p.method === 'cash') r.supplierPaid += p.paid;
  for (const e of exps) if (e.device === s.device) r.expenses += e.amount;
  r.expected = r.opening + r.cashSales + r.collections - r.refunds - r.supplierPaid - r.expenses;
  return r;
}
export async function closeShift(s: Shift, counted: number, notes: string) {
  finite(counted);
  const sum = await shiftSummary(s);
  if (Math.abs(counted - sum.expected) >= 0.01) audit('cash-diff', `${s.device}: ${counted - sum.expected}${notes ? ' · ' + notes : ''}`);
  await db.shifts.update(s.id, { closedAt: Date.now(), closedBy: currentUserId, counted, expected: sum.expected, notes });
}

// ---------- backup ----------
const BACKUP_TABLES = [...SYNC_TABLES, 'settings', 'chats'] as const;
/** Belongs to this device or its link to the cloud, never to a backup file. */
const DEVICE_SETTINGS = ['sync', 'syncSince', 'syncSeen', 'joining', 'unlinked', 'devicePrefix', 'saleCounter', 'disposeCounter'];
export async function exportAll() {
  const out: Record<string, unknown[]> = {};
  for (const t of BACKUP_TABLES) out[t] = await db.table(t).toArray();
  out.settings = (out.settings as Setting[]).filter((x) => !['sync', 'syncSince', 'syncSeen', 'joining', 'unlinked', 'held'].includes(x.key)); // the sync key opens the whole pharmacy: not for a file
  return { app: 'pharmacy', version: 2, exportedAt: new Date().toISOString(), data: out };
}
/** Go back to a backup. The restored rows are new edits, so they win on every device. A row that is not in the file is
 *  deleted everywhere; a table the (older) file does not know stays as it is. */
export async function importAll(json: { version?: number; data: Record<string, unknown[]> }) {
  if ((json?.version || 1) < 2) throw new Error('Backup from version 1: open it in the old version first, or ask for a converter.');
  if (!Array.isArray(json.data?.items) || !Array.isArray(json.data?.users) || !json.data.users.some((u) => (u as User).active !== false && ['owner', 'admin'].includes((u as User).role))) throw new Error('not a pharmacy backup');
  await db.transaction('rw', [...BACKUP_TABLES, 'tombstones'].map((t) => db.table(t)), async () => {
    hooks.noTombstones = true;
    try {
      const at = Date.now();
      for (const t of SYNC_TABLES) {
        if (!Array.isArray(json.data[t])) continue;
        const table = db.table(t), pk = table.schema.primKey.keyPath as string;
        const rows = (json.data[t] as Record<string, unknown>[]).map((r) => { const { _base, _dirty, __r, ...x } = r; void _base; void _dirty; void __r; return x; });
        const ids = new Set(rows.map((r) => String(r[pk])));
        const gone = (await table.toCollection().primaryKeys()).map(String).filter((k) => !ids.has(k));
        await table.clear();
        if (rows.length) await table.bulkAdd(rows); // the hooks stamp them as edited now
        for (const k of gone) await db.tombstones.put({ id: `${t}:${k}`, table: t, key: k, at });
        for (const k of ids) await db.tombstones.delete(`${t}:${k}`);
      }
      if (Array.isArray(json.data.chats)) { await db.chats.clear(); await db.chats.bulkAdd(json.data.chats as ChatMsg[]); }
      // same invoice prefix as in the file: go on after the higher number, so no invoice number comes twice
      const fileSet = (json.data.settings || []) as Setting[], val = (k: string) => fileSet.find((x) => x.key === k)?.value;
      if (val('devicePrefix') && val('devicePrefix') === (await db.settings.get('devicePrefix'))?.value) for (const key of ['saleCounter', 'disposeCounter']) await db.settings.put({ key, value: Math.max(Number(val(key)) || 0, Number((await db.settings.get(key))?.value) || 0) });
      await db.settings.bulkPut(((json.data.settings || []) as Setting[]).filter((x) => !DEVICE_SETTINGS.includes(x.key)));
    } finally { hooks.noTombstones = false; }
  });
  await recomputeCaches();
}
export async function wipeData() {
  await db.transaction('rw', [...SYNC_TABLES.filter((t) => t !== 'users' && t !== 'shared'), 'chats', 'tombstones'].map((t) => db.table(t)), async () => {
    for (const t of SYNC_TABLES) if (t !== 'users' && t !== 'shared') await db.table(t).clear();
    await db.table('chats').clear();
  });
}
