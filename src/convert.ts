// Multiply every stored amount by one number (two zeros removed from the lira = ×0.01, or another currency), once, for all devices.
// Every amount is converted, past sales too: reports, returns and drawer totals add old and new rows together, so one unit for all.
// Stock, points and percentages are not amounts and stay. Rows become normal edits, so sync carries them to the other devices.
import { db, audit, deviceId, recomputeCaches, getCurrentUser, type ExLine, type PriceUndo, type UsdRate } from './db';
import { syncedNow } from './orders';
import { getConfig, pendingCount, syncNow } from './sync';
import { saveCopy } from './site';
import type { AppSettings } from './settings';

/** Shared row 'convert': which device converts, or the last conversion that was done. */
export interface ConvertMark { device: string; at: number; factor: number; /** all conversions together */ total?: number; userId?: string; done?: boolean }
export interface ConvertPreview { items: number; batches: number; refs: number; records: number; tiny: number; lastAt: number; sample?: { name: string; price: [number, number] };
  customers: [number, number]; suppliers: [number, number]; insurers: [number, number]; sales: [number, number] }

/** Amounts keep six decimals, so balances still add up to what the invoices say. */
const amount = (f: number) => <T extends number | undefined>(v: T): T => (typeof v === 'number' ? Math.round(v * f * 1e6) / 1e6 : v) as T;
/** Prices are what people pay: rounded to the currency's decimals, and never down to nothing. */
const price = (f: number, dec: number) => <T extends number | undefined>(v: T): T => (typeof v === 'number' && v ? Math.max(Math.round(v * f * 10 ** dec) / 10 ** dec, v > 0 ? 10 ** -dec : -Infinity) : v) as T;

export async function previewConvert(f: number, dec: number): Promise<ConvertPreview> {
  const [items, sales, ledger, last, batches, refs, ...rest] = await Promise.all([db.items.toArray(), db.sales.toArray(), db.ledger.toArray(), db.shared.get('convert'), db.batches.count(), db.drugref.count(),
    db.payments.count(), db.purchases.count(), db.expenses.count(), db.shifts.count(), db.exchanges.count()]);
  const pair = (v: number): [number, number] => [v, amount(f)(v)], owed = (party: string) => pair(ledger.reduce((a, l) => a + (l.party === party ? l.delta : 0), 0));
  const it = items.find((i) => i.price > 0);
  return { items: items.length, batches, refs, records: sales.length + rest.reduce((a, b) => a + b, 0), tiny: items.filter((i) => i.price > 0 && i.price * f < 10 ** -dec / 2).length, lastAt: (last?.value as ConvertMark | undefined)?.at || 0,
    sample: it && { name: it.name, price: [it.price, price(f, dec)(it.price)] }, customers: owed('customer'), suppliers: owed('supplier'), insurers: owed('insurer'), sales: pair(sales.reduce((a, x) => a + (x.returned ? 0 : x.total), 0)) };
}

const ERR: Record<string, [string, string]> = {
  offline: ['ما قدرنا نتصل بالسحابة. لازم يكون في نت والمزامنة شغّالة لنتأكد إنو كل الأجهزة على نفس الأرقام. ما تغيّر شي.', 'Could not reach the cloud. Internet and sync are needed to be sure every device has the same numbers. Nothing was changed.'],
  pending: ['لسا في تغييرات عم تتزامن. استني شوي وجرّبي من جديد. ما تغيّر شي.', 'Some changes are still syncing. Wait a moment and try again. Nothing was changed.'],
  other: ['في جهاز تاني عم يعمل التحويل أو عملو هلق. ما تغيّر شي من هون.', 'Another device is converting or has just done it. Nothing was changed from here.'],
  copy: ['ما انحفظت نسخة من البيانات، فما عملنا التحويل. ما تغيّر شي.', 'No copy of the data was saved, so nothing was converted. Nothing was changed.'],
  draft: ['في فاتورة عم تتجهّز بصفحة البيع على هالجهاز. خلّصيها أو الغيها أول.', 'An invoice is being prepared on the Sell page of this device. Finish or cancel it first.'],
};
export const convertError = (code: string): [string, string] => ERR[code] || ['ما انعمل التحويل، والبيانات ضلّت متل ما هي: ' + code, 'Not converted, your data is unchanged: ' + code];

const mark = async () => (await db.shared.get('convert'))?.value as ConvertMark | undefined;
/** `lastAt`: the last conversion she saw in the preview; a newer one means that somebody else was faster. */
export async function convertMoney(f: number, dec: number, lastAt: number) {
  if (!(f > 0) || !Number.isFinite(f) || f === 1) throw new Error('factor');
  if (sessionStorage.getItem('posDraft')) throw new Error('draft');
  const synced = !!(await getConfig()).enabled, before = await mark(), mine: ConvertMark = { device: deviceId(), at: Date.now(), factor: f, total: (before?.done ? before.total ?? before.factor : 1) * f, userId: getCurrentUser() };
  /** Everything here and there is the same, and nobody else is converting. */
  const ready = async (own: boolean) => {
    if (!(await syncedNow())) throw new Error('offline');
    if (await pendingCount() && (await syncedNow(), await pendingCount())) throw new Error('pending');
    const m = await mark();
    if (own ? m?.device !== mine.device || m.at !== mine.at : m && (m.done ? m.at !== lastAt : m.device !== mine.device && Date.now() - m.at < 3 * 60_000)) throw new Error('other');
  };
  await ready(false);
  if (!(await saveCopy('before-convert'))) throw new Error('copy');
  await ready(false); // the copy took its time; the next step must follow right after a look at the others
  // One device at a time: put our name in the shared row, give another device time to do the same, and see whose name stayed.
  await db.shared.put({ key: 'convert', value: mine });
  try {
    if (synced) { await ready(true); await new Promise((r) => setTimeout(r, 4000)); }
    await ready(true);
    await convertRows(f, dec, mine);
  } catch (e) {
    const m = await mark(); if (m && !m.done && m.device === mine.device && m.at === mine.at) await db.shared.put({ key: 'convert', value: before?.done ? before : null });
    throw e;
  }
  await audit('convert', `× ${f}`);
  await syncNow();
}

async function convertRows(f: number, dec: number, mine: ConvertMark) {
  const a = amount(f), p = price(f, dec), ex = (l: ExLine): ExLine => ({ ...l, cost: a(l.cost) });
  await db.transaction('rw', [db.items, db.drugref, db.batches, db.moves, db.sales, db.ledger, db.payments, db.purchases, db.expenses, db.shifts, db.exchanges, db.prescriptions, db.customers, db.suppliers, db.insurers, db.adjusts, db.shared], async () => {
    await db.items.toCollection().modify((x) => { x.price = p(x.price); if (x.officialPrice) x.officialPrice = p(x.officialPrice); });
    await db.drugref.toCollection().modify((x) => { x.price = p(x.price); if (x.pharmacistPrice) x.pharmacistPrice = p(x.pharmacistPrice); });
    await db.adjusts.toCollection().modify((x) => { if (x.cost) x.cost = a(x.cost); }); // disposal papers
    await db.batches.toCollection().modify((x) => { x.cost = a(x.cost); if (x.list) x.list = a(x.list); });
    await db.sales.toCollection().modify((x) => {
      x.lines = x.lines.map((l) => ({ ...l, price: a(l.price), cost: a(l.cost) })); x.discount = a(x.discount); x.total = a(x.total); x.paid = a(x.paid);
      if (x.fee) x.fee = a(x.fee); if (x.insurerShare) x.insurerShare = a(x.insurerShare);
    });
    await db.ledger.filter((x) => x.party !== 'points').modify((x) => { x.delta = a(x.delta); });
    await db.customers.filter((x) => !!x.debtLimit).modify((x) => { x.debtLimit = p(x.debtLimit); });
    await db.payments.toCollection().modify((x) => { x.amount = a(x.amount); });
    await db.purchases.toCollection().modify((x) => { x.lines = x.lines.map((l) => ({ ...l, cost: a(l.cost), ...(l.list ? { list: a(l.list) } : {}) })); x.total = a(x.total); x.paid = a(x.paid); });
    await db.expenses.toCollection().modify((x) => { x.amount = a(x.amount); });
    await db.shifts.toCollection().modify((x) => { x.openingCash = a(x.openingCash); if (x.counted) x.counted = a(x.counted); if (x.expected) x.expected = a(x.expected); });
    await db.exchanges.toCollection().modify((x) => { x.out = x.out.map(ex); x.back = x.back.map(ex); if (x.settled) x.settled = a(x.settled); });
    await db.prescriptions.filter((x) => !!x.delivery?.fee).modify((x) => { x.delivery = { ...x.delivery!, fee: p(x.delivery!.fee) }; });
    const app = (await db.shared.get('app'))?.value as Partial<AppSettings> | undefined;
    if (app) await db.shared.put({ key: 'app', value: { ...app,
      ...(app.loyalty ? { loyalty: { ...app.loyalty, earnPer: a(app.loyalty.earnPer), pointValue: a(app.loyalty.pointValue) } } : {}),
      ...(app.store?.deliveryFee ? { store: { ...app.store, deliveryFee: p(app.store.deliveryFee) } } : {}) } });
    const undo = (await db.shared.get('priceUndo'))?.value as PriceUndo | null | undefined;
    if (undo) await db.shared.put({ key: 'priceUndo', value: { ...undo, rows: undo.rows.map((r) => ({ ...r, old: p(r.old), now: p(r.now) })) } });
    const usd = (await db.shared.get('usd'))?.value as UsdRate | null | undefined; // the dollar price of a medicine is not in lira and stays
    if (usd) await db.shared.put({ key: 'usd', value: { ...usd, rate: a(usd.rate), old: f < 0.5 ? false : f > 2 ? true : usd.old } });
    await recomputeCaches();
    await db.shared.put({ key: 'convert', value: { ...mine, at: Date.now(), done: true } });
  });
}
