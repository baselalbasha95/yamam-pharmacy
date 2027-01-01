import { useCalmQuery } from '../calmQuery';
import { crumbs, quickPaid, readAmount, roundMoney, typeAmount } from '../prices';
import { convNow, listHeld, slim, swapHeld, type Draft, type Held, type Left, type Line } from '../held';
import { createPortal } from 'react-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import type { ConvertMark } from '../convert';
import { flyToCart } from '../fx';
import { ItemPic } from '../components/ItemPic';
import { lookPack } from '../lookPacks';
import { takeCart } from '../cartQueue';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSavedOrder, useDragOrder } from '../components/Sortable';
import { invoiceTotals } from '../invoice';
import { db, uid, audit, commitSale, returnSale, currentShift, stockSplit, type Customer, type Item, type PayMethod, type Prescription, type Sale, type UsdRate } from '../db';
import { useSettings } from '../settings';
import { Help } from '../components/Help';
import { useNav } from '../App';
import { DollarModal } from './Dollar';
import { RxModal } from './Prescriptions';
import { Empty, Field, Icon, Modal, Money, PAY_METHODS, payLabel, AmountInput, LineQty, Qty, Skeleton, useOnce, PageTabs, MoreMenu } from '../components/ui';
import { fmtDate, fmtTime, fullName, matches, startOfDay, today, addDays, isTouch } from '../util';
import { aiChat, SAFETY_NOTE_AR } from '../ai';
import { BarcodeScanner } from '../components/Scanner';
import { useAuth } from '../auth';
import { bigJump, inApp, type Quotes } from '../dollar';
import { netOf } from '../net';
import { Groups, PinChips } from '../components/Pins';
import { dueRefills } from './Refills';
import { RequestModal } from './Shortages';
import { ItemInfoModal } from '../components/ItemInfo';
import { ControlledModal, rxCovers } from './RxExtras';
import { pushCart } from '../liveCart';
import { btAvailable, btPrint } from '../btPrint';
import { MicButton } from '../components/Voice';
import { waNumber, CustomerModal, cardCode } from './Customers';
import { SafetyBox, SubstitutesModal } from '../components/Safety';
import { checkInvoice, substitutesFor } from '../ingredients';
import { differ, lineQty, partLine, partPrice, partWord, qtyText, shownQty, splits } from '../parts';

interface RxLoad { rx: Prescription; lines: Line[]; left: Left }
/** Add lines to an invoice; the same medicine twice is one line with the quantities added. */
function addLines(c: Line[], more: Line[]) {
  const n = [...c];
  for (const l of more) { const i = n.findIndex((x) => x.item.id === l.item.id); if (i >= 0) n[i] = partLine(l.item, n[i].qty + l.qty, n[i].per || l.per); else n.push(l); }
  return n;
}

/** What the invoice remembers of a line sold by the strip. */
const partOf = (l: Line) => (l.per ? { k: shownQty(l), n: l.per, name: l.item.partName } : undefined);

/** The invoice being prepared survives moving to another page (and an app reload) until it is sold or emptied. */
const DRAFT = 'posDraft';
function readDraft(): Draft | null { try { const v = sessionStorage.getItem(DRAFT); return v ? JSON.parse(v) as Draft : null; } catch { return null; } }
function writeDraft(d: Draft) {
  try {
    if (!d.cart.length) { sessionStorage.removeItem(DRAFT); return; }
    sessionStorage.setItem(DRAFT, JSON.stringify(slim(d)));
  } catch { /* storage full or blocked: the invoice just is not kept */ }
}

/** Phones: while the cart's own pay button is on screen, hide the floating invoice bar (and feedback button) so they don't cover it. */
function useCartInView(on: boolean) {
  useEffect(() => {
    const el = document.getElementById('cart-end');
    if (!on || !el || !('IntersectionObserver' in window)) { document.body.classList.remove('cart-in'); return; }
    const io = new IntersectionObserver(([e]) => document.body.classList.toggle('cart-in', e.isIntersecting), { rootMargin: '0px 0px 160px 0px' });
    io.observe(el);
    return () => { io.disconnect(); document.body.classList.remove('cart-in'); };
  }, [on]);
}

/** Scroll down to the invoice (phone). A smooth scroll is sometimes cut short on phones (a flick still moving,
 *  the page re-rendering), so check after it and jump the rest of the way if it did not get there. (note #28) */
function goToCart() {
  const el = document.getElementById('cart-end'); if (!el) return;
  el.scrollIntoView({ block: 'end', behavior: 'smooth' });
  const check = (last: boolean) => {
    const r = el.getBoundingClientRect(), h = window.visualViewport?.height || window.innerHeight;
    if (r.bottom > h + 4 || r.bottom < 40) { el.scrollIntoView({ block: 'end' }); if (!last) setTimeout(() => check(true), 250); }
  };
  setTimeout(() => check(false), 650);
}

/** Room for the invoice beside the medicines (the same width as in styles.css). */
function useWide() {
  const [m] = useState(() => matchMedia('(min-width:940px)')), [on, setOn] = useState(m.matches);
  useEffect(() => { const f = () => setOn(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, [m]);
  return on;
}

type Tab = 'sell' | 'groups' | 'orders' | 'invoices';
const TABS: Tab[] = ['sell', 'groups', 'orders', 'invoices'];
/** Medicines or groups, whichever this device used last. */
const lastTab = (): Tab => { try { return localStorage.getItem('posTab') === 'groups' ? 'groups' : 'sell'; } catch { return 'sell'; } };

export default function POS() {
  const { L, s, money } = useSettings();
  const { param, go, me } = useNav();
  const [tab, setTabNow] = useState<Tab>(() => (TABS.includes(param as Tab) ? (param as Tab) : lastTab()));
  const setTab = (x: Tab) => { setTabNow(x); try { localStorage.setItem('posTab', x === 'groups' ? x : 'sell'); } catch { /* private mode */ } };
  const [q, setQ] = useState('');
  const [draft] = useState(readDraft);
  const [cart, setCart] = useState<Line[]>(draft?.cart || []);
  useCartInView(cart.length > 0);
  const [discount, setDiscount] = useState(draft?.discount || 0);
  const [customerId, setCustomerId] = useState(draft?.customerId || '');
  const [fee, setFee] = useState(draft?.fee || 0); // delivery fee of the order being dispensed
  const [method, setMethod] = useState<PayMethod>(draft?.method || 'cash');
  const [paidStr, setPaidStr] = useState(draft?.paidStr || '');
  const [ref, setRef] = useState(draft?.ref || '');
  const conv = useLiveQuery(async () => ((await db.shared.get('convert'))?.value as ConvertMark | null | undefined) ?? null, []); const [convAt, setConvAt] = useState(draft?.convAt); const [moved, setMoved] = useState(false);
  const [rxId, setRxId] = useState<string | undefined>(draft?.rxId); const [rxAt, setRxAt] = useState(draft?.rxAt);
  const [left, setLeft] = useState<Left | undefined>(draft?.left);
  const [asking, setAsking] = useState<RxLoad | null>(null); // a prescription to dispense while another invoice is in progress
  const [busy, once] = useOnce();
  const [newCust, setNewCust] = useState(false);
  const [receipt, setReceipt] = useState<Sale | null>(null);
  const [scan, setScan] = useState(false);
  const [info, setInfo] = useState<Item | null>(null);
  const [more, setMore] = useState<{ pay?: boolean; paid?: boolean; disc?: boolean; ins?: boolean; quick?: boolean }>({ quick: draft?.quick }); // the less used parts of the invoice, opened when asked for
  const [ctl, setCtl] = useState<{ rx?: Prescription } | null>(null); const [disp, setDisp] = useState(false);
  const [check, setCheck] = useState<string | null>(null);
  const [req, setReq] = useState(false);
  const inp = useRef<HTMLInputElement>(null);
  const { can } = useAuth();

  const loaded = useLiveQuery(() => db.items.toArray(), []), items = loaded || [];
  // `stock` = what can really be handed out: expired boxes are counted apart and never shown as available
  const split = useLiveQuery(() => stockSplit(), []);
  const usable = useMemo(() => split && new Map([...split].map(([id, x]) => [id, x.usable])), [split]);
  const stock = usable || new Map<string, number>(), expired = useMemo(() => new Map([...(split || [])].map(([id, x]) => [id, x.expired])), [split]);
  // nearest valid expiry per item (the batch FEFO sells first) and how much is in it: shown under each invoice line
  const nearest = useLiveQuery(async () => { const day = today(), m = new Map<string, { expiry: string; qty: number }>();
    for (const x of await db.batches.toArray()) { if (x.qty <= 0 || x.expiry < day || x.expiry >= '9999') continue; const o = m.get(x.itemId); if (!o || x.expiry < o.expiry) m.set(x.itemId, { expiry: x.expiry, qty: x.qty }); else if (x.expiry === o.expiry) o.qty += x.qty; }
    return m; }, []);
  const [subs, setSubs] = useState<{ item: Item; swap: boolean } | null>(null);
  const customers = useLiveQuery(() => db.customers.orderBy('name').toArray(), []) || [];
  const shift = useLiveQuery(() => currentShift().then((x) => x ?? null), []);

  // Load a prescription into the cart (from the Prescriptions page)
  useEffect(() => { if (param?.startsWith('sale:')) void db.sales.get(param.slice(5)).then((x) => x && setReceipt(x)); }, [param]); // the invoice the assistant just made
  useEffect(() => { let on = true; if (param?.startsWith('rx:')) void openRx(param.slice(3), draft, () => on); return () => { on = false; }; }, [param]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Put a prescription or an online order on the invoice. `cur` = what is on the invoice now. */
  async function openRx(id: string, cur: { cart: Line[]; rxId?: string; rxAt?: number } | null, still = () => true) {
    const rx = await db.prescriptions.get(id);
    if (!rx || rx.status === 'dispensed') return; // already sold: the page only opened again (another employee signed in)
    let lines: Line[] = []; const left: Left = { refused: [], missing: [] };
    for (const l of rx.lines) {
      const it = l.itemId ? await db.items.get(l.itemId) : undefined, name = it ? fullName(it) : l.name;
      if (l.refused) left.refused.push(name);
      else if (it) lines = addLines(lines, [partLine(it, l.qty || 1, !Number.isInteger(l.qty || 1))]);
      else if (name.trim()) left.missing.push(name);
    }
    const h = (await listHeld()).find((x) => x.draft.rxId === rx.id);
    if (!still()) return;
    if (h) { await resume(h); if (h.draft.rxAt !== rx.updatedAt) setAsking({ rx, lines, left }); return; } // it is already on an invoice put aside
    if (!cur?.cart.length) loadRx({ rx, lines, left }, false);
    else if (cur.rxId !== rx.id || cur.rxAt !== rx.updatedAt) setAsking({ rx, lines, left });
  }
  function loadRx({ rx, lines, left }: RxLoad, add: boolean) {
    if (!lines.length) { setLeft(left); setAsking(null); return; } // nothing to sell from it: the next sale must not be linked to it
    const f = rx.delivery && !rx.delivery.done ? rx.delivery.fee || 0 : 0; // home delivery: its fee goes on the invoice (editable)
    if (add) { setCart((c) => addLines(c, lines)); setFee((x) => x + f); setCustomerId((x) => x || rx.customerId || ''); }
    else { resetInvoice(); setCart(lines); setFee(f); setCustomerId(rx.customerId || ''); }
    setRxId(rx.id); setRxAt(rx.updatedAt); setLeft(left); setAsking(null);
  }

  const refHits = useLiveQuery(async () => (q.trim().length < 2 ? [] : (await db.drugref.toArray()).filter((r) => matches(q, r.name, r.nameAr, r.generic, r.barcode)).slice(0, 6)), [q]) || [];
  // the order of the medicines (Basel 2026-12-20): the pharmacist's own order (drag the cards), best sellers, or A–Z.
  // Both the choice and the order are shared, so every device of the pharmacy shows the same.
  const posOrder = useSavedOrder('posOrder');
  const sortMode = (useLiveQuery(async () => (await db.shared.get('posSort'))?.value as string | undefined, []) || (posOrder.has ? 'mine' : 'default')) as 'mine' | 'top' | 'az' | 'default';
  const setSortMode = (m: string) => db.shared.put({ key: 'posSort', value: m });
  const [arrange, setArrange] = useState(false), [all, setAll] = useState(false); // all: every medicine, not only the first ones
  const sold30 = useLiveQuery(async () => { const m = new Map<string, number>(); (await db.sales.where('at').above(Date.now() - 30 * 864e5).toArray()).forEach((x) => { if (!x.returned) x.lines.forEach((l) => m.set(l.itemId, (m.get(l.itemId) || 0) + l.qty)); }); return m; }, []);
  const sorted = useMemo(() => {
    if (sortMode === 'mine') { const by = new Map(items.map((i) => [i.id, i])); return posOrder.sort(items.map((i) => i.id)).map((id) => by.get(id)!); }
    if (sortMode === 'top') return items.slice().sort((a, b) => (sold30?.get(b.id) || 0) - (sold30?.get(a.id) || 0));
    if (sortMode === 'az') return items.slice().sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    return items;
  }, [items, sortMode, posOrder.order, sold30]); // eslint-disable-line react-hooks/exhaustive-deps
  const drag = useDragOrder('pos-items', sorted.map((i) => i.id), (ids) => { void posOrder.save(ids); void setSortMode('mine'); });
  const wide = useWide();
  const waiting = useLiveQuery(async () => (await db.prescriptions.where('status').equals('open').toArray()).filter((p) => p.webState !== 'unavailable').sort((a, b) => b.at - a.at), []) || [];
  const inCart = new Map(cart.map((l) => [l.item.id, shownQty(l)])); // how many are on the invoice, marked on the tile
  const results = useMemo(() => {
    if (arrange) { const by = new Map(items.map((i) => [i.id, i])); return drag.ids.map((id) => by.get(id)!).filter(Boolean); }
    return q ? sorted.filter((i) => matches(q, i.name, i.nameEn, i.generic, i.barcode, i.company)).slice(0, 24) : sorted.slice(0, all ? undefined : 18);
  }, [q, sorted, arrange, drag.ids, items, all]);
  const subCount = useMemo(() => { const m = new Map<string, number>(); if (usable && !arrange) for (const i of results) if ((usable.get(i.id) || 0) <= 0) m.set(i.id, substitutesFor(i, items, usable).length); return m; }, [results, items, usable, arrange]);
  const offers = useLiveQuery(() => db.offers.toArray(), []) || [];
  const insurers = useLiveQuery(() => db.insurers.orderBy('name').toArray(), []) || [];
  const [usePoints, setUsePoints] = useState(draft?.usePoints || false);
  const [insurerId, setInsurerId] = useState(draft?.insurerId || '');
  // a kept invoice: take the current item details and price (they may have changed meanwhile), drop deleted items
  useEffect(() => {
    if (!draft?.cart.length) return;
    db.items.bulkGet(draft.cart.map((l) => l.item.id)).then((got) => {
      const fresh = new Map(got.filter((x): x is Item => !!x).map((x) => [x.id, x]));
      setCart((c) => c.filter((l) => fresh.has(l.item.id)).map((l) => partLine(fresh.get(l.item.id)!, l.qty, l.per)));
    });
  }, [draft]);
  const now: Draft = { cart, customerId, discount, method, paidStr, ref, rxId, rxAt, left, insurerId, usePoints, fee, convAt, quick: more.quick };
  useEffect(() => { writeDraft(now); }, [cart, customerId, discount, method, paidStr, ref, rxId, rxAt, left, insurerId, usePoints, fee, convAt, more.quick]); // eslint-disable-line react-hooks/exhaustive-deps
  // All amounts were multiplied on another device while this invoice was open: bring it to the new unit, and follow the prices until it is
  // finished (the medicines can arrive after the mark).
  useEffect(() => {
    if (conv === undefined || (conv && !conv.done)) return;
    const at = conv?.at || 0; if (at === convAt) return;
    setConvAt(at); if (!cart.length || convAt === undefined || !conv) return;
    const f = conv.factor, k = (n: number) => roundMoney(n * f, s.currency.decimals);
    setDiscount(k); setFee(k); setPaidStr(''); setMoved(true);
  }, [conv]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!moved || !loaded) return; const now = new Map(loaded.map((i) => [i.id, i]));
    setCart((c) => (c.some((l) => now.has(l.item.id) && now.get(l.item.id)!.price !== l.item.price) ? c.map((l) => { const it = now.get(l.item.id); return it ? partLine(it, l.qty, l.per) : l; }) : c));
  }, [moved, loaded]);
  const cust = customers.find((x) => x.id === customerId);
  const safety = useMemo(() => checkInvoice(cart.map((l) => l.item), cust?.allergies), [cart, cust?.allergies]);
  const lo = s.loyalty, insurer = insurers.find((x) => x.id === insurerId);
  const { offerHits, offerDisc, custDisc, canRedeem, pointsDisc, pointsUsed, total, insurerShare, due } = invoiceTotals({ cart, offers, cust, discount, fee, usePoints, insurer, loyalty: lo, decimals: s.currency.decimals });
  // idea 13: the customer display shows this invoice as it is prepared
  useEffect(() => { pushCart(cart.length ? { lines: cart.map((l) => ({ name: fullName(l.item), qty: l.qty, price: l.price, part: partOf(l) })), discount: Math.max(0, cart.reduce((a, l) => a + l.qty * l.price, 0) + (fee > 0 ? fee : 0) - total), fee: fee > 0 ? fee : undefined, total, due, method, customer: cust?.name, at: Date.now() } : null); }, [cart, due, total, method, cust?.name]); // eslint-disable-line react-hooks/exhaustive-deps
  const typed = readAmount(paidStr);
  // she types what she sees: a difference smaller than what is shown is not a debt
  const paid = method === 'debt' ? 0 : paidStr === '' || (typed > 0 && Math.abs(typed - due) < 0.5 * 10 ** -s.currency.decimals) ? due : typed;
  const change = paid - due;
  const quick = quickPaid(due);
  // an amount tapped for the smaller total is not what was handed over for a bigger one
  useEffect(() => { if (more.quick && readAmount(paidStr) < due) setPaidStr(''); }, [due]); // eslint-disable-line react-hooks/exhaustive-deps

  // invoices waiting while another customer is served
  // the net price, for her eyes only: it hides again by itself (note #39)
  const [netOn, setNetOn] = useState(false), canNet = can('profit');
  useEffect(() => { if (!netOn) return; const t = setTimeout(() => setNetOn(false), 20_000); return () => clearTimeout(t); }, [netOn, cart]);
  const net = useLiveQuery(async () => (netOn && canNet ? netOf(cart.map((l) => ({ itemId: l.item.id, qty: l.qty }))) : null), [netOn, canNet, cart]);
  const held = useLiveQuery(() => listHeld(), []) || [];
  const hold = () => once(async () => { if (!cart.length) return; await swapHeld({ draft: now, total }); resetInvoice(); });
  const resume = (h: Held) => once(async () => {
    const got = (await listHeld()).find((x) => x.id === h.id); if (!got) return;
    const d = got.draft, c = await convNow(), f = c.all / (got.conv || 1), k = (n: number) => roundMoney(n * f, s.currency.decimals);
    const fresh = new Map((await db.items.bulkGet(d.cart.map((l) => l.item.id))).filter((x): x is Item => !!x).map((x) => [x.id, x]));
    const rx = d.rxId ? await db.prescriptions.get(d.rxId) : undefined, gone = !!d.rxId && rx?.status !== 'open';
    const next: Draft = { ...d, cart: d.cart.filter((l) => fresh.has(l.item.id)).map((l) => partLine(fresh.get(l.item.id)!, l.qty, l.per)), discount: f === 1 ? d.discount : k(d.discount), fee: f === 1 ? d.fee || 0 : k(d.fee || 0), paidStr: f === 1 ? d.paidStr : '', quick: f === 1 && d.quick, rxId: gone ? undefined : d.rxId, rxAt: gone ? undefined : d.rxAt, convAt: c.at };
    if (!(await swapHeld(cart.length ? { draft: now, total } : null, h.id))) return;
    resetInvoice(); writeDraft(next); // kept at once: off the waiting list, it must be somewhere even if she left the page
    setCart(next.cart); setCustomerId(next.customerId); setDiscount(next.discount); setFee(next.fee || 0); setMethod(next.method); setPaidStr(next.paidStr); setRef(next.ref); setMore({ quick: next.quick });
    setRxId(next.rxId); setRxAt(next.rxAt); setLeft(next.left); setInsurerId(next.insurerId); setUsePoints(next.usePoints); setConvAt(next.convAt); setMoved(f !== 1);
    if (gone) alert(L('انتبهي: وصفة هالفاتورة انصرفت أو انحذفت بهالوقت. تأكدي إنو الزبون ما أخد دواه من قبل.', 'Careful: this invoice\'s prescription was dispensed or deleted meanwhile. Make sure the customer has not already received the medicine.'));
  });

  // what this customer usually takes, and their last invoice
  const past = useCalmQuery(async () => {
    if (!customerId) return null;
    const l = (await db.sales.where('customerId').equals(customerId).toArray()).filter((x) => !x.returned).sort((a, b) => b.at - a.at), n = new Map<string, number>();
    for (const x of l.slice(0, 20)) for (const id of new Set(x.lines.map((y) => y.itemId))) n.set(id, (n.get(id) || 0) + 1);
    return { id: customerId, last: l[0], usual: [...n].filter((x) => x[1] > 1).sort((a, b) => b[1] - a[1]).slice(0, 3).map((x) => x[0]) };
  }, [customerId]);
  const mine = past?.id === customerId ? past : null, byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const usualNames = (mine?.usual.length ? mine.usual : mine?.last?.lines.slice(0, 3).map((l) => l.itemId) || []).map((id) => byId.get(id)?.name).filter(Boolean);
  const again = (mine?.last?.lines || []).filter((l) => byId.has(l.itemId) && !cart.some((x) => x.item.id === l.itemId));
  /** The medicines of the customer's last invoice, at today's prices; what is already on this one stays as it is. */
  function sameAsLast() {
    const gone = (mine?.last?.lines || []).filter((l) => !byId.has(l.itemId)).map((l) => l.name);
    setCart((c) => addLines(c, again.filter((l) => !c.some((x) => x.item.id === l.itemId)).map((l) => partLine(byId.get(l.itemId)!, l.qty, !!l.part))));
    if (gone.length) setLeft((x) => ({ refused: x?.refused || [], missing: [...new Set([...(x?.missing || []), ...gone])] }));
  }

  // details of a medicine: hold its card (or right click)
  const press = useRef<{ t?: number; hit?: boolean }>({});
  const pressOff = () => clearTimeout(press.current.t);
  const pressOn = (i: Item) => ({
    onPointerDown: (e: React.PointerEvent) => { press.current.hit = false; pressOff(); if (!e.button) press.current.t = window.setTimeout(() => { press.current.hit = true; setInfo(i); }, 550); },
    onPointerUp: pressOff, onPointerLeave: pressOff, onPointerCancel: pressOff,
    onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); pressOff(); if (!press.current.hit) { press.current.hit = true; setInfo(i); } },
  });

  /** One more: a box, or a strip when it was asked for or when this line is already being sold by the strip. */
  function add(it: Item, strip = false) {
    setCart((c) => { const n = splits(it), l = c.find((x) => x.item.id === it.id); return addLines(c, [n && (strip || l?.per) ? partLine(it, 1 / n, true) : partLine(it, 1)]); });
    setQ(''); if (!isTouch) inp.current?.focus();
  }
  /** A customer card scanned (idea 6): pick that customer instead of searching for an item. */
  function cardHit(code: string) { const k = code.trim().toUpperCase(); const c = /^C[A-Z0-9]{9}$/.test(k) ? customers.find((x) => cardCode(x.id) === k) : undefined; if (c) { setCustomerId(c.id); setQ(''); } return !!c; }
  function onEnter() {
    if (cardHit(q)) return;
    const exact = items.find((i) => i.barcode && i.barcode === q.trim());
    if (exact) return add(exact);
    if (results.length === 1) add(results[0]);
  }
  // items sent from the AI assistant ("بيعني حبتين بنادول")
  useEffect(() => {
    const drain = async () => {
      const q = takeCart(); if (!q.length) return;
      const got = await db.items.bulkGet(q.map((x) => x.itemId));
      const whole = q.flatMap((x, k) => (x.strip && got[k] && !splits(got[k]!) ? [fullName(got[k]!)] : [])); // asked for a strip of something sold only by the box: nothing is added
      if (whole.length) alert(L('ما انضاف للفاتورة، لأنو مش معرّف إنو بينباع بالظرف: ', 'Not added, because it is not set up to be sold by the strip: ') + whole.join(L('، ', ', ')));
      setCart((c) => addLines(c, q.flatMap((x, k) => { const it = got[k]; const n = it && x.strip ? splits(it) : 0; return it && (n || !x.strip) ? [n ? partLine(it, x.qty / n, true) : partLine(it, x.qty)] : []; })));
      setTimeout(() => document.getElementById('cart-end')?.scrollIntoView({ block: 'end' }), 120);
    };
    drain();
    window.addEventListener('cart-queue', drain);
    return () => window.removeEventListener('cart-queue', drain);
  }, []);
  /** Put the substitute in the invoice: instead of the missing medicine (same quantity), or as a new line. */
  function useSubstitute(it: Item) {
    if (!subs) return;
    if (!subs.swap) add(it);
    else setCart((c) => { const old = c.find((l) => l.item.id === subs.item.id); if (!old) return c; const rest = c.filter((l) => l !== old); return rest.some((l) => l.item.id === it.id) ? rest.map((l) => (l.item.id === it.id ? partLine(it, l.qty + old.qty, l.per || old.per) : l)) : c.map((l) => (l === old ? partLine(it, old.qty, old.per) : l)); });
    setSubs(null); setInfo(null);
  }
  /** `n` = the number shown on the line: strips when it is sold by the strip, else boxes. */
  const setQty = (id: string, n: number, per?: number) => setCart((c) => c.map((l) => (l.item.id === id ? partLine(l.item, per ? Math.max(1, n) / per : n, per) : l)));

  /** A clean page for the next customer: nothing of this invoice (insurer, points, discount…) may stay on the next one. */
  function resetInvoice() {
    try { sessionStorage.removeItem(DRAFT); } catch { /* private mode */ } // now, not at the next drawing: she may already be on another page
    setCart([]); setDiscount(0); setPaidStr(''); setRef(''); setRxId(undefined); setRxAt(undefined); setLeft(undefined); setFee(0); setMethod('cash'); setCustomerId(''); setInsurerId(''); setUsePoints(false); setCheck(null); setMoved(false); setMore({}); setNetOn(false);
  }
  const removeLine = (id: string) => { const rest = cart.filter((x) => x.item.id !== id); if (rest.length) setCart(rest); else resetInvoice(); };
  /** Drop the whole invoice in one go (asked first: it cannot be brought back). Nothing was saved yet, so stock is untouched. */
  function clearAll() {
    if (!confirm(L('إلغاء الفاتورة كلها؟ كل الأصناف اللي فيها بتنشال.', 'Cancel the whole invoice? Every item in it is removed.'))) return;
    resetInvoice();
  }

  // the assistant sold what stood on this invoice ("خلّصي الفاتورة"): the next customer starts clean
  useEffect(() => { const f = () => resetInvoice(); window.addEventListener('till-sold', f); return () => window.removeEventListener('till-sold', f); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const overRef = useRef('');
  const checkout = (ctlRx?: string) => once(() => sell(ctlRx)); // a second tap while the sale is being saved does nothing
  /** `ctlRx` = the prescription just recorded for the controlled drugs on this invoice. */
  async function sell(ctlRx?: string) {
    if (!cart.length) return;
    const now = (await db.shared.get('convert'))?.value as ConvertMark | null | undefined;
    if (now && !now.done && Date.now() - now.at < 3 * 60_000) { alert(L('عم تتحوّل كل المبالغ هلق على جهاز تاني. استني دقيقة وكمّلي.', 'All amounts are being converted on another device. Wait a minute, then continue.')); return; }
    if (!Number.isFinite(paid) || !Number.isFinite(total)) { alert(L('المبلغ المدفوع مش واضح، اكتبيه من جديد.', 'The paid amount is not clear, type it again.')); return; }
    if ((method === 'debt' || paid < due) && !customerId) { alert(L('لازم تختار زبون للبيع بالدين أو الدفع الجزئي', 'Choose a customer for a sale on account or a partial payment')); return; }
    // over the customer's debt limit: asked, never blocked. The balance is read now: another device may have sold to them.
    let over = ctlRx ? overRef.current : ''; // asked before the controlled-drug window opened
    if (!ctlRx && paid < due && customerId) {
      const c = await db.customers.get(customerId), after = (c?.balance || 0) + due - paid;
      if (c?.debtLimit && after > c.debtLimit + 0.005) {
        over = `${c.name}: ${money(after)} > ${money(c.debtLimit)}`;
        if (!confirm(`${c.name}: ${L('هالبيعة بتخلّي الدين فوق الحد.', 'this sale takes the debt over the limit.')}\n${L('الدين بعدها', 'Debt after it')}: ${money(after)}\n${L('الحد', 'Limit')}: ${money(c.debtLimit)}\n${L('بدك تكمّلي؟', 'Continue anyway?')}`)) return;
      }
    }
    overRef.current = over;
    if (rxId && !ctlRx && (await db.prescriptions.get(rxId))?.status !== 'open' && !confirm(L('انتبهي: هالوصفة انصرفت أو انحذفت من جهاز تاني بهالوقت، فممكن الزبون أخد دواه. بدك تبيعيها رغم هيك؟', 'Careful: this prescription was dispensed or deleted on another device meanwhile, so the customer may already have the medicine. Sell it anyway?'))) return;
    if (!ctlRx) {
      const st = await stockSplit();
      const old = cart.map((l) => ({ l, usable: Math.max(0, st.get(l.item.id)?.usable || 0), expired: st.get(l.item.id)?.expired || 0 })).filter((x) => x.expired > 0 && x.l.qty > x.usable && differ(x.l.qty, x.usable));
      if (old.length && !confirm(L('انتبهي: في أدوية منتهية الصلاحية بهالفاتورة:', 'Careful: this invoice has expired medicines:') + '\n' + old.map((x) => `• ${fullName(x.l.item)}: ${L('الكمية', 'quantity')} ${qtyText(x.l.qty, x.l.item, L)}، ${L('الصالح', 'valid')} ${qtyText(x.usable, x.l.item, L)}، ${L('المنتهي', 'expired')} ${qtyText(x.expired, x.l.item, L)}`).join('\n') + '\n' + L('بدك تبيعي المنتهي رغم هيك؟', 'Sell the expired ones anyway?'))) return;
      // idea 12: a controlled drug is sold only with a recorded prescription (doctor, patient, photo) that lists it
      const controlled = cart.filter((l) => l.item.controlled).map((l) => l.item);
      if (controlled.length) { const rx = rxId ? await db.prescriptions.get(rxId) : undefined; if (!rxCovers(rx, controlled)) { setCtl({ rx }); return; } }
    }
    const note = [...offerHits.map((d) => d.offer.name), custDisc ? `${L('خصم زبون', 'Customer discount')} ${cust?.discountPct}%` : '', pointsUsed ? `${L('نقاط', 'Points')} ${pointsUsed}` : ''].filter(Boolean).join(' · ') || undefined;
    const sale = await commitSale({ lines: cart.map((l) => ({ itemId: l.item.id, name: fullName(l.item), qty: l.qty, price: l.price, cost: 0, part: partOf(l) })), discount: Math.round((offerDisc + custDisc + discount + pointsDisc) * 100) / 100, total, fee: fee > 0 ? fee : undefined, paid: Math.min(paid, due), method, ref: ref || undefined, customerId: customerId || undefined, prescriptionId: ctlRx || rxId, note, pointsUsed: pointsUsed || undefined, insurerId: insurer?.id, insurerShare: insurerShare || undefined }, lo.enabled ? { earnPer: lo.earnPer } : undefined);
    if (ctlRx && rxId && ctlRx !== rxId) await db.prescriptions.update(rxId, { status: 'dispensed' }); // the controlled drug came on another paper: this one is dispensed too
    if (over) void audit('debt-limit', over);
    setReceipt(sale); resetInvoice(); window.dispatchEvent(new Event('till-sold')); // also a sell page opened again while this one was saving
  }

  // an AI answer belongs to the medicines and customer it was asked about: it goes away when they change (also if it arrives late)
  const basket = cart.map((l) => l.item.id).join('|') + '#' + customerId, basketRef = useRef(basket);
  useEffect(() => { basketRef.current = basket; setCheck(null); }, [basket]);
  async function aiCheck() {
    const asked = basket;
    const c = customers.find((x) => x.id === customerId);
    setCheck('…');
    try {
      const out = await aiChat(s.ai, `You are a clinical pharmacist assistant. Reply in ${s.lang === 'ar' ? 'Arabic' : 'the language with code ' + s.lang}. Be concise. Flag only real, clinically relevant issues: drug-drug interactions, duplicate therapy, allergy conflicts, contraindications with the listed chronic conditions or with pregnancy / breastfeeding when stated, and items that need a prescription. If nothing important, say so in one line. End with: "${SAFETY_NOTE_AR}"`,
        [{ role: 'user', text: JSON.stringify({ cart: cart.map((l) => ({ name: l.item.name, generic: l.item.generic, form: l.item.form, strength: l.item.strength, qty: l.qty, needsPrescription: l.item.rx })), patient: c ? { allergies: c.allergies, chronic: c.chronic, ...(c.care ? { state: c.care } : {}) } : null, hasPrescription: !!rxId }) }]);
      if (basketRef.current === asked) setCheck(out);
    } catch (e) { if (basketRef.current === asked) setCheck('⚠ ' + (e as Error).message); }
  }

  /** Hers today: one medicine for a customer whose time has come. Another customer's invoice is put aside first, so nobody's medicines are mixed. */
  const refill = (c: string, itemId: string) => once(async () => {
    const it = await db.items.get(itemId); if (!it) return;
    if (cart.length && customerId !== c) { await swapHeld({ draft: now, total }); resetInvoice(); setCart([partLine(it, 1)]); } else setCart((x) => addLines(x, [partLine(it, 1)]));
    setCustomerId(c); if (!wide) setTimeout(goToCart, 150);
  });
  const MAIN_PAY: PayMethod[] = ['cash', 'debt', 'shamcash'], morePay = more.pay || !MAIN_PAY.includes(method);
  const typedOwn = more.paid || (paidStr !== '' && !(method === 'cash' && quick.includes(typed)));
  function pay(m: PayMethod) { setMethod(m); if (paid >= due) setPaidStr(''); setMore({ ...more, paid: false, quick: false }); }
  const showDisc = can('discount') && (more.disc || discount > 0), showIns = insurers.length > 0 && (more.ins || !!insurerId);
  const heldTotal = (h: Held) => h.total * ((conv?.done ? conv.total ?? conv.factor : 1) / (h.conv || 1));
  const closed = shift === null && <button className="alert small pos-closed" onClick={() => go('cash')}>{L('الصندوق مسكّر على هالجهاز. افتحيه مشان ينحسب النقدي صح آخر النهار.', 'The cash drawer is closed on this device. Open it so cash adds up at closing.')} <b>{L('افتحي', 'Open')}</b></button>;
  return (
    <>
        <div className="pos">
          <div className="pos-left">
            <div className="pos-top"><PageTabs tour="pos-tabs" value={tab} onPick={(k) => { setTab(k); setArrange(false); }} tabs={[['sell', L('الأدوية', 'Medicines')], ['groups', L('المجموعات', 'Groups')], ['orders', L('الطلبات', 'Orders'), waiting.length], ['invoices', L('الفواتير', 'Invoices'), held.length]]} />{wide && <UsdChip />}{me}</div>
            {(tab === 'sell' || tab === 'groups') && <div className="sbar" data-tour="pos-search">
              <div className="find big"><Icon n="search" /><input ref={inp} autoFocus={!isTouch} className="in" placeholder={L('اسم الدوا أو الباركود…', 'Medicine name or barcode…')} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && onEnter()} aria-label={L('بحث', 'Search')} />{q && <button className="find-x" onClick={() => { setQ(''); inp.current?.focus(); }} aria-label={L('امسحي البحث', 'Clear the search')}><Icon n="x" /></button>}</div>
              <MicButton append={false} onText={setQ} />
              <button className="sq" onClick={() => setScan(true)} aria-label={L('مسح بالكاميرا', 'Scan with camera')}><Icon n="barcode" /></button>
              <MoreMenu tour="pos-more" className="sq" icon="sort" label={L('خيارات البيع', 'Selling options')}>
                  <label className="col small" data-tour="pos-sort" style={{ gap: 4 }}><span className="muted">{L('ترتيب الأدوية', 'Order of medicines')}</span>
                    <select className="in" value={sortMode} disabled={!can('items.edit') || arrange} onChange={(e) => setSortMode(e.target.value)}>
                      <option value="default">{L('متل ما انضافوا', 'As added')}</option>
                      <option value="mine">{L('ترتيبي (الأهم أول)', 'My order (most important first)')}</option>
                      <option value="top">{L('الأكثر مبيعاً', 'Best sellers')}</option>
                      <option value="az">{L('أبجدي', 'A–Z')}</option>
                    </select></label>
                  {can('items.edit') && <button data-tour="pos-arrange" onClick={() => { setQ(''); setTab('sell'); setArrange(!arrange); }}><Icon n="move" />{L('رتّبي بالسحب', 'Arrange by dragging')}</button>}
                  <button data-tour="pos-display" onClick={() => setDisp(true)}><Icon n="users" />{L('شاشة الزبون', 'Customer display')}</button>
              </MoreMenu>
            </div>}
            {(held.length > 0 || !wide) && tab !== 'invoices' && <div className="held">
              <div className="held-list" data-tour="pos-held">
                {held.length > 0 && <button className="hchip on" onClick={() => { if (cart.length) goToCart(); }}>{L('فاتورة هلق', 'This invoice')}</button>}
                {held.map((h) => <button key={h.id} className="hchip" data-held={h.id} disabled={busy} title={fmtTime(h.at)} aria-label={L('كمّلي فاتورة', 'Continue the invoice of') + ' ' + (h.name || L('زبون', 'Customer'))} onClick={() => resume(h)}><Icon n="pause" />{h.name || L('زبون', 'Customer')} · <Money v={heldTotal(h)} /></button>)}
              </div>{!wide && <UsdChip />}
            </div>}
            {closed}
            {tab === 'groups' && !q && <Groups items={items} stock={usable} canEdit={can('items.edit')} inCart={inCart} press={pressOn} onTap={(i, el) => { if (press.current.hit) { press.current.hit = false; return; } flyToCart(el); add(i); }}
              extra={(i) => <>{splits(i) > 0 && <button className="pin-part" onClick={(e) => { flyToCart(e.currentTarget); add(i, true); }}>+ {L(...partWord(i.partName))}</button>}{usable && (usable.get(i.id) || 0) <= 0 && substitutesFor(i, items, usable).length > 0 && <button className="pin-part" onClick={() => setSubs({ item: i, swap: false })}>{L('بديل', 'Substitute')}</button>}</>} />}
            {tab === 'orders' && <Orders list={waiting} customers={customers} days={Math.max(7, s.refillDaysBefore)} busy={busy} current={rxId} onPut={(id) => { void openRx(id, { cart, rxId, rxAt }).then(() => { if (!wide) setTimeout(goToCart, 150); }); }} onRefill={refill} />}
            {tab === 'invoices' && <>
              {held.length > 0 && <div className="card col" data-tour="pos-waiting" style={{ gap: 0 }}><h2>{L('ناطرين', 'Put aside')}</h2>
                {held.map((h) => <div key={h.id} className="ord"><div className="ord-t"><b>{h.name || L('زبون', 'Customer')} · <Money v={heldTotal(h)} /></b><small>{h.draft.cart.map((l) => l.item.name).join('، ')} · <span className="num">{fmtTime(h.at)}</span></small></div><button className="btn sm pri" disabled={busy} onClick={() => resume(h)}>{L('كمّليها', 'Continue')}</button></div>)}</div>}
              <History onShow={setReceipt} />
            </>}
            {(tab === 'sell' || (tab === 'groups' && !!q)) && <>
            {arrange && <div className="alert g small spread"><span>{L('امسكي بطاقة الدوا واسحبيها لمكانها (عالتلفون: كبسة مطوّلة شوي وبعدين اسحبي). الترتيب بيطلع على كل الأجهزة.', 'Hold a card and drag it to its place (on a phone: press for a moment, then drag). The order shows on every device.')}</span><button className="btn sm pri" data-tour="pos-arrange-done" onClick={() => setArrange(false)}>{L('خلصت الترتيب', 'Done')}</button></div>}
            <div className="results">
              {results.map((i) => { const st = stock.get(i.id) || 0, old = expired.get(i.id) || 0; return (
                <button key={i.id} data-in={inCart.get(i.id)} data-tone={lookPack(i).color} className={'prod' + (st <= 0 ? ' none' : '') + (arrange ? ' arr' : '') + (drag.dragging === i.id ? ' drag' : '')} data-sort-group="pos-items" data-sort-id={i.id} {...(arrange ? drag.handle(i.id, true) : { ...pressOn(i), onClick: (e: React.MouseEvent<HTMLButtonElement>) => { if (press.current.hit && e.detail) return; flyToCart(e.currentTarget); add(i); } })}>
                  <ItemPic item={i} size={42} />
                  <span className="prod-t"><b>{i.name}</b><span className="small muted">{i.strength || i.generic}</span></span>
                  <span className="spread"><Money v={i.price} /><span className={'pill ' + (st <= 0 ? 'r' : st <= i.minStock ? 'a' : 'g')} aria-label={L('متوفر', 'Stock')} title={L('متوفر', 'Stock')}><i className="st-w">{L('باقي', 'left')}</i><Qty v={st} i={i} /></span></span>
                  {splits(i) > 0 && !arrange && <span role="button" tabIndex={0} className="prod-sub prod-part" data-tour="pos-strip" onClick={(e) => { e.stopPropagation(); flyToCart(e.currentTarget); add(i, true); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); add(i, true); } }}>+ {L(...partWord(i.partName))} <Money v={partPrice(i)} /></span>}
                  {old > 0 && <span className="pill r" data-tour="pos-expired" style={{ gridColumn: '1 / -1', justifySelf: 'start', marginTop: 5 }}>{L('منتهي الصلاحية', 'Expired')} <Qty v={old} i={i} /></span>}
                  {(subCount.get(i.id) || 0) > 0 && <span role="button" tabIndex={0} className="prod-sub" data-tour="pos-substitute" onClick={(e) => { e.stopPropagation(); setSubs({ item: i, swap: false }); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); setSubs({ item: i, swap: false }); } }}>{L('في بديل عندك', 'Substitute in stock')} (<span className="num">{subCount.get(i.id)}</span>)</span>}
                </button>); })}
              {!results.length && <div style={{ gridColumn: '1 / -1' }}>{!loaded ? <Skeleton />
                : q.trim() ? <Empty>{L('ما في نتائج.', 'No results.')} <button className="btn sm" onClick={() => setReq(true)}>{L('سجّلو بدفتر النواقص', 'Add to shortages book')}</button></Empty>
                : !items.length && <Empty>{L('لسا ما في أدوية.', 'No medicines yet.')} {can('items.edit') && <button className="btn sm" onClick={() => go('items')}>{L('ضيفي أدويتك', 'Add your medicines')}</button>}</Empty>}</div>}
              {!results.length && refHits.length > 0 && <div className="card col" style={{ gridColumn: '1 / -1' }}>
                <b className="small">{L('موجود بدليل الأدوية (مش بأصنافك):', 'In the drug reference (not in your items):')}</b>
                {refHits.map((r) => <div key={r.id} className="spread small"><span>{r.nameAr || r.name} <span className="muted">{r.strength}</span></span><span className="row" style={{ gap: 6 }}><Money v={r.price} />{can('items.edit') && <button className="btn sm" disabled={busy} onClick={() => once(async () => { const id = uid(); await db.items.add({ id, name: r.nameAr || r.name, nameEn: r.nameAr ? r.name : undefined, strength: r.strength, form: r.form, barcode: r.barcode, company: r.company, generic: r.generic, price: r.price, officialPrice: r.price, minStock: 5, rx: false, createdAt: Date.now() }); const it = await db.items.get(id); if (it) add(it); })}>{L('أضف وبيع', 'Add & sell')}</button>}</span></div>)}
                <span className="small muted">{L('المخزون صفر لحد ما تستلم بضاعة.', 'Stock stays zero until you receive goods.')}</span>
              </div>}
            </div>
            {!q && !arrange && sorted.length > 18 && <button className="btn sm ghost" data-tour="pos-all" style={{ alignSelf: 'flex-start' }} aria-expanded={all} onClick={() => setAll(!all)}>{all ? L('خبّي الباقي', 'Show fewer') : <>{L('كل الأدوية', 'All medicines')} (<span className="num">{sorted.length}</span>)</>}</button>}
            </>}
          </div>

          {cart.length > 0 && <button className="btn pri cartbar" style={{ minHeight: 54 }} onClick={goToCart}><span>{L('الفاتورة', 'Invoice')} · <span className="num">{cart.reduce((a, l) => a + shownQty(l), 0)}</span></span><Money v={total} /></button>}
          <div id="cart" data-tour="pos-cart" data-cart-lines={cart.length} className="card inv">
            <div className="spread"><h2>{L('الفاتورة', 'Invoice')}<Help id="pos.cart" /></h2><span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>{rxId && <span className="pill g">{L('من وصفة', 'From prescription')}</span>}{cart.length > 0 && <>{canNet && <button className={'btn sm ghost' + (netOn ? ' net-on' : '')} data-tour="pos-net" aria-pressed={netOn} aria-label={L('سعر النت', 'Net price')} title={L('سعر النت (بلا ربح)', 'Net price (no profit)')} onClick={() => setNetOn(!netOn)}><Icon n="eye" /></button>}<button className="btn sm" data-tour="pos-hold" disabled={busy} onClick={hold}><Icon n="pause" />{L('علّقيها', 'Hold')}</button><button className="btn sm ghost danger" data-tour="pos-clear" disabled={busy} onClick={clearAll} aria-label={L('إلغاء الفاتورة', 'Cancel invoice')} title={L('إلغاء الفاتورة', 'Cancel invoice')}><Icon n="trash" /></button></>}</span></div>
            {moved && <div className="alert small" data-tour="pos-converted">{L('تحوّلت كل المبالغ على جهاز تاني، فتعدّلت أسعار هالفاتورة لحالها. راجعي المجموع قبل ما تكمّلي.', 'All amounts were converted on another device, so the prices on this invoice changed with them. Check the total before you continue.')}</div>}
            {!!left && left.refused.length + left.missing.length > 0 && <div className="alert small" data-tour="pos-left">
              {left.refused.length > 0 && <div>{L('ما انحط بالفاتورة لأنك رفضتيه بالطلب', 'Left out because you refused it in the order')}: <b>{left.refused.join('، ')}</b></div>}
              {left.missing.length > 0 && <div>{L('ما انحط لأنو مش مربوط بصنف عندك', 'Left out because it is not linked to one of your items')}: <b>{left.missing.join('، ')}</b></div>}
            </div>}
            <div className="cust" data-tour="pos-customer">
              <span className={'cust-av' + (cust ? ' on' : '')} aria-hidden="true">{cust ? cust.name.trim().charAt(0) : <Icon n="users" />}</span>
              <div className="cust-t"><select value={customerId} onChange={(e) => setCustomerId(e.target.value)} aria-label={L('الزبون', 'Customer')}><option value="">{L('زبون عابر', 'Walk-in')}</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
                <small>{!cust ? L('اكبسي لتختاري الزبون', 'Tap to choose the customer') : usualNames.length ? <>{mine?.usual.length ? L('بياخد عادةً', 'Usually takes') : L('آخر مرة أخد', 'Last time')}: {usualNames.join(L('، ', ', '))}</> : mine && !mine.last ? L('أول فاتورة إلو', 'Their first invoice') : ' '}</small></div>
              {!cust && <button type="button" className="btn sm" data-tour="pos-new-customer" onClick={() => setNewCust(true)} aria-label={L('زبون جديد', 'New customer')} title={L('زبون جديد', 'New customer')}><Icon n="plus" />{L('جديد', 'New')}</button>}
              {cust && again.length > 0 && <button type="button" className="btn sm soft" data-tour="pos-again" onClick={sameAsLast}>{L('متل المرة الماضية', 'Same as last time')}</button>}
            </div>
            {cust && (cust.allergies || cust.balance > 0) && <div className="alert small">{cust.allergies && <div>{L('تحسس', 'Allergies')}: {cust.allergies}</div>}{cust.balance > 0 && <div>{L('عليه دين سابق', 'Previous debt')}: {money(cust.balance)}{!!cust.debtLimit && <> · {L('الحد', 'limit')} {money(cust.debtLimit)}</>}</div>}</div>}
            {!cart.length && <Empty>{L('اختاري أصناف لتبلّشي', 'Pick items to start')}</Empty>}
            {cart.map((l) => { const st = stock.get(l.item.id) || 0, old = expired.get(l.item.id) || 0, n = shownQty(l); return (
              <div key={l.item.id} className="cart-line">
                <button className="cl-name" data-tour="pos-line-info" onClick={() => setInfo(byId.get(l.item.id) || l.item)} title={L('تفاصيل الدوا والباركود', 'Details and barcode')}><ItemPic item={byId.get(l.item.id) || l.item} size={32} /><span><b>{l.item.name}</b>{l.item.strength && !l.item.name.includes(l.item.strength) && <small>{l.item.strength}</small>}</span></button>
                <div className="qty">{n > 1 ? <button onClick={() => setQty(l.item.id, n - 1, l.per)} aria-label="-">−</button> : <button className="danger" onClick={() => removeLine(l.item.id)} aria-label={L('حذف', 'Remove')} title={L('حذف', 'Remove')}><Icon n="trash" /></button>}<AmountInput int blank={1} className="" value={n} onValue={(v) => setQty(l.item.id, v, l.per)} aria-label={L('الكمية', 'Quantity')} /><button onClick={() => setQty(l.item.id, n + 1, l.per)} aria-label="+">+</button></div>
                <b className="cl-sum"><Money v={l.price * l.qty} /></b>
                {netOn && net && <span className="cl-net small" data-net={l.item.id}>{L('النت', 'Net')} {net.has(l.item.id) ? <b><Money v={net.get(l.item.id)!} /></b> : L('بلا كلفة مسجّلة', 'no cost recorded')}{net.has(l.item.id) && l.qty !== 1 && !l.per && <> · {L('العلبة', 'a box')} <Money v={net.get(l.item.id)! / l.qty} /></>}</span>}
                {nearest?.get(l.item.id) && <span className="cl-exp small muted" data-tour="pos-line-expiry">{L('أقرب صلاحية', 'Nearest expiry')} <span className="num">{nearest.get(l.item.id)!.expiry}</span> · {L('فيها', 'in it')} <Qty v={nearest.get(l.item.id)!.qty} i={l.item} /></span>}
                {(l.per || splits(l.item) > 0 || old > 0 || (usable && l.qty > st + 1e-4) || (l.item.rx && !rxId)) && <div className="cl-more">
                  {splits(l.item) > 0 && <div className="seg seg-sm" data-tour="pos-unit" role="group" aria-label={L('بالعلبة أو بالظرف', 'By box or strip')}><button className={l.per ? '' : 'on'} aria-pressed={!l.per} onClick={() => l.per && setQty(l.item.id, n)}>{L('علبة', 'Box')}</button><button className={l.per ? 'on' : ''} aria-pressed={!!l.per} onClick={() => !l.per && setQty(l.item.id, n, splits(l.item))}>{L(...partWord(l.item.partName))}</button></div>}
                  {l.per && <span className="small muted" data-tour="pos-strip-line"><Qty v={l.qty} i={l.item} /> · {L(...partWord(l.item.partName))} <Money v={partPrice(l.item)} /></span>}
                  {old > 0 && <span className="pill r">{L('منتهي', 'Expired')} <Qty v={old} i={l.item} /> · {L('الصالح', 'valid')} <Qty v={Math.max(0, st)} i={l.item} /></span>}
                  {usable && l.qty > st + old + 1e-4 && <span className="pill r">{L('الكمية أكبر من المخزون', 'More than in stock')}</span>}
                  {usable && l.qty > (usable.get(l.item.id) || 0) + 1e-4 && substitutesFor(l.item, items, usable).length > 0 && <button className="btn sm" data-tour="pos-swap" onClick={() => setSubs({ item: l.item, swap: true })}>{L('شوفي البديل', 'See substitutes')}</button>}
                  {l.item.rx && !rxId && <span className="pill a">{L('يحتاج وصفة', 'Prescription item')}</span>}
                </div>}
              </div>); })}
            {cart.length > 0 && <>
              <SafetyBox safety={safety} customer={!!cust} allergies={cust?.allergies} care={cust} onFill={can('items.edit') ? () => go('items', 'nogeneric') : undefined} />
              <div className="pos-extras">
                {can('discount') && !showDisc && <button className="btn sm" data-tour="pos-discount" onClick={() => setMore({ ...more, disc: true })}><Icon n="plus" />{L('خصم', 'Discount')}</button>}
                {insurers.length > 0 && !showIns && <button className="btn sm" data-tour="pos-insurance" onClick={() => setMore({ ...more, ins: true })}><Icon n="plus" />{L('تأمين', 'Insurance')}</button>}
                <button className="btn sm" data-tour="pos-aicheck" onClick={aiCheck}><Icon n="spark" />{L('افحص التداخلات', 'Check interactions')}</button>
              </div>
              {check && <div className={'alert small ' + (check === '…' ? 'g' : '')} style={{ whiteSpace: 'pre-wrap', fontWeight: 500 }}>{check === '…' ? <span className="spin" /> : check}</div>}
              {(showDisc || showIns) && <div className="form" style={{ gridTemplateColumns: showDisc && showIns ? '1fr 1fr' : '1fr' }}>
                {showDisc && <Field label={L('الخصم', 'Discount')}><AmountInput value={discount} onValue={setDiscount} /></Field>}
                {showIns && <Field label={L('تأمين صحي', 'Insurance')}><select className="in" value={insurerId} onChange={(e) => setInsurerId(e.target.value)}><option value="">—</option>{insurers.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.coverPct}%)</option>)}</select></Field>}
              </div>}
              {offerHits.map((d) => <div key={d.itemId} className="spread small" style={{ color: 'var(--green)' }}><span>{L('عرض', 'Offer')}: {d.offer.name}</span><span>−<Money v={d.amount} /></span></div>)}
              {custDisc > 0 && <div className="spread small" style={{ color: 'var(--green)' }}><span>{L('خصم الزبون', 'Customer discount')} <span className="num">{cust?.discountPct}%</span></span><span>−<Money v={custDisc} /></span></div>}
              {canRedeem && <label className="check small"><input type="checkbox" checked={usePoints} onChange={(e) => setUsePoints(e.target.checked)} />{L('استعمل نقاط الولاء', 'Use loyalty points')} (<span className="num">{cust!.points}</span> = <Money v={(cust!.points || 0) * lo.pointValue} />)</label>}
              {pointsDisc > 0 && <div className="spread small" style={{ color: 'var(--green)' }}><span>{L('نقاط', 'Points')} <span className="num">{pointsUsed}</span></span><span>−<Money v={pointsDisc} /></span></div>}
              {(fee > 0 || rxId) && <div className="spread small" data-tour="pos-fee"><span className="muted">{L('أجرة التوصيل', 'Delivery fee')}</span><span className="row" style={{ gap: 6 }}><AmountInput dir="ltr" style={{ width: 100 }} placeholder="0" value={fee} onValue={(n) => setFee(Math.max(0, n))} />{fee > 0 && <button className="btn ghost sm" onClick={() => setFee(0)} aria-label={L('بلا أجرة', 'No fee')}>×</button>}</span></div>}
              <div className="pay-slab">
              <div className="spread"><span className="muted">{L('المجموع', 'Total')}</span><span className="total tick" key={total}><Money v={total} /></span></div>
              {netOn && net && <div className="spread small cl-net" data-net="all"><span>{L('النت كلو', 'Net of it all')}{cart.some((l) => !net.has(l.item.id)) && ` (${L('ما عدا اللي بلا كلفة', 'except those with no cost')})`}</span><b><Money v={[...net.values()].reduce((a, n) => a + n, 0)} /></b></div>}
              {insurerShare > 0 && <><div className="spread small"><span>{L('على التأمين', 'Insurance pays')} ({insurer!.name})</span><Money v={insurerShare} /></div><div className="spread"><b>{L('على المريض', 'Patient pays')}</b><b><Money v={due} /></b></div></>}
              <div className="pay-m" data-tour="pos-method" role="group" aria-label={L('طريقة الدفع', 'Payment')}>
                {[...MAIN_PAY, ...PAY_METHODS.filter((m) => morePay && !MAIN_PAY.includes(m))].map((m) => <button key={m} data-pay={m} className={method === m ? 'on' : ''} aria-pressed={method === m} onClick={() => pay(m)}>{payLabel(m, L)}</button>)}
                {!morePay && <button data-pay="more" onClick={() => setMore({ ...more, pay: true })}>{L('غيرو…', 'Other…')}</button>}
              </div>
              {(method === 'shamcash' || method === 'syriatel' || method === 'mtn') && s.walletQR?.[method] && <WalletQR src={s.walletQR[method]!} label={payLabel(method, L)} amount={due} />}
              {['shamcash', 'syriatel', 'mtn', 'card'].includes(method) && <Field label={L('رقم العملية', 'Transaction no.')}><input className="in" value={ref} onChange={(e) => setRef(e.target.value)} /></Field>}
              {method !== 'debt' && <>
                <div className="small muted">{L('قديش عطاكي؟', 'How much did they give?')}<Help id="pos.payment" /></div>
                <div className="pay-q" data-tour="pos-paid" role="group" aria-label={L('قديش عطاكي؟', 'How much did they give?')}>
                  <button className={paidStr === '' && !more.paid ? 'on' : ''} aria-pressed={paidStr === '' && !more.paid} onClick={() => { setPaidStr(''); setMore({ ...more, paid: false, quick: false }); }}>{L('بالزبط', 'Exact')}</button>
                  {method === 'cash' && quick.map((n) => <button key={n} className={typed === n && !more.paid ? 'on' : ''} aria-pressed={typed === n && !more.paid} onClick={() => { setPaidStr(String(n)); setMore({ ...more, paid: false, quick: true }); }}><span className="num">{n.toLocaleString('en-US')}</span></button>)}
                  <button data-paid="other" className={typedOwn ? 'on' : ''} aria-pressed={typedOwn} onClick={() => setMore({ ...more, paid: true, quick: false })}>{L('غيرو', 'Other')}</button>
                </div>
                {typedOwn && <Field label={L('المدفوع', 'Paid')}><input className="in" inputMode="decimal" autoFocus={more.paid} placeholder={String(due)} value={paidStr} onChange={(e) => { setPaidStr(typeAmount(e.target.value, paidStr)); setMore({ ...more, paid: true, quick: false }); }} /></Field>}
              </>}
              {lo.enabled && cust && <div className="small muted">{L('رح يكسب', 'Will earn')} <span className="num">{Math.floor(Math.min(paid, due) / lo.earnPer)}</span> {L('نقطة', 'points')} · {L('رصيده', 'balance')} <span className="num">{cust.points || 0}</span></div>}
              {safety.hits.some((h) => h.level === 'high') && <div className="small" style={{ color: 'var(--red)', fontWeight: 700 }}>{L('في تحذير عالفاتورة فوق: اقريه قبل ما تكمّلي.', 'There is a warning above: read it before you complete the sale.')}</div>}
              <div className="pos-end">{method !== 'debt' && paidStr !== '' && Math.abs(change) > 1e-9 && <div className={'pay-back' + (change < 0 ? ' debt' : '')} data-tour="pos-change"><span>{change > 0 ? L('رجّعيلو', 'Give back') : L('يُسجّل ديناً', 'Goes on account')}</span><strong><Money v={Math.abs(change)} /></strong></div>}<button className="btn pri" disabled={busy} onClick={() => checkout()}>{L('إتمام البيع', 'Complete sale')}</button></div>
              </div>
              <div id="cart-end" style={{ height: 1, scrollMarginBottom: 110 }} />
            </>}
          </div>
        </div>
      {disp && <Modal title={L('شاشة الزبون', 'Customer display')} onClose={() => setDisp(false)} footer={<><button className="btn" onClick={() => setDisp(false)}>{L('إغلاق', 'Close')}</button><button className="btn pri" onClick={() => { location.hash = '#display'; }}>{L('اعرض على هالجهاز', 'Show on this device')}</button></>}>
        <p style={{ margin: 0, lineHeight: 1.8 }}>{L('حطّي تابلت (أو تلفون قديم) عالطاولة ووجهو للزبون. فوتي عليه بحساب أي موظف، وافتحي هالشاشة منو (زر «اعرض على هالجهاز»). كل ما تضيفي دوا للفاتورة هون، بيطلع عندو مع السعر والمجموع، وQR المحفظة إذا اختاري الدفع بالمحفظة.', 'Put a tablet (or an old phone) on the counter facing the customer. Sign in on it with any staff account and open this screen there ("Show on this device"). Whatever you add to the invoice here appears there with prices, the total and the wallet QR when paying by wallet.')}</p>
        <span className="small muted">{L('بدها المزامنة السحابية ونت. للرجوع من شاشة الزبون اكبسي × بالزاوية.', 'Needs cloud sync and internet. To leave the display, tap × in the corner.')}</span>
      </Modal>}
      {ctl && <ControlledModal items={cart.filter((l) => l.item.controlled)} rx={ctl.rx} customerId={customerId || undefined} patient={cust?.name} onClose={() => setCtl(null)} onDone={(id) => { setCtl(null); if (!rxId) setRxId(id); return checkout(id); }} />}
      {asking && <Modal title={L('في فاتورة لسا ما خلصت', 'An invoice is still open')} onClose={() => setAsking(null)} footer={<>
        <button className="btn" onClick={() => setAsking(null)}>{L('خلّي الفاتورة متل ما هي', 'Keep the invoice as it is')}</button>
        <button className="btn" data-tour="pos-ask-hold" disabled={busy} onClick={() => once(async () => { await swapHeld({ draft: now, total }); resetInvoice(); loadRx(asking, false); })}><Icon n="pause" />{L('علّقي الفاتورة وافتحي الوصفة', 'Hold the invoice and open the prescription')}</button>
        <button className="btn danger" onClick={() => loadRx(asking, false)}>{L('ابدليها بالوصفة', 'Replace it with the prescription')}</button>
        {!rxId && <button className="btn pri" onClick={() => loadRx(asking, true)}>{L('ضيفي الوصفة عليها', 'Add the prescription to it')}</button>}</>}>
        <div className="col" style={{ gap: 8 }} data-tour="pos-ask-rx">
          <b>{L('بالفاتورة هلق', 'On the invoice now')}{cust ? ` (${cust.name})` : ''}:</b>
          {cart.map((l) => <span key={l.item.id} className="small"><LineQty l={{ qty: l.qty, part: partOf(l) }} /> × {fullName(l.item)}</span>)}
          <b>{L('بالوصفة', 'On the prescription')}{asking.rx.patient ? ` (${asking.rx.patient})` : ''}:</b>
          {asking.lines.map((l) => <span key={l.item.id} className="small"><LineQty l={{ qty: l.qty, part: partOf(l) }} /> × {fullName(l.item)}</span>)}
          <span className="small muted">{rxId ? L('هالفاتورة من وصفة، وكل فاتورة بتنربط بوصفة وحدة: خلّصيها أول وبعدين ارجعي اصرفي هي، أو ابدليها.', 'This invoice already comes from a prescription, and an invoice is linked to one only: finish it first and then dispense this one, or replace it.') : L('إذا خلّيتيها، الوصفة بتضل بانتظار الصرف. إذا ضفتي عليها، بتضل عالزبون المختار بالفاتورة.', 'If you keep it, the prescription stays waiting. If you add to it, the customer chosen on the invoice stays.')}</span>
        </div>
      </Modal>}
      {subs && usable && <SubstitutesModal item={subs.item} items={items} usable={usable} swap={subs.swap} allergies={cust?.allergies} onPick={useSubstitute} onClose={() => setSubs(null)} />}
      {info && <ItemInfoModal extra={can('items.edit') ? <PinChips item={info} /> : undefined} onSubs={usable && substitutesFor(info, items, usable).length > 0 ? () => { setSubs({ item: info, swap: false }); setInfo(null); } : undefined} item={info} stock={stock.get(info.id) || 0} expired={expired.get(info.id)} onClose={() => setInfo(null)} onAdd={() => { add(info); setInfo(null); }} on3D={() => go('shop', 'item:' + info.id)} />}
      {scan && <BarcodeScanner onClose={() => setScan(false)} onCode={(code) => { setScan(false); if (cardHit(code)) return; const it = items.find((i) => i.barcode === code); if (it) add(it); else setQ(code); }} />}
      {receipt && <Receipt sale={receipt} onClose={() => setReceipt(null)} />}
      {req && <RequestModal initialName={q} onClose={() => setReq(false)} />}
      {newCust && <CustomerModal c={null} onClose={() => setNewCust(false)} onSaved={setCustomerId} />}
    </>
  );
}

/** Orders and prescriptions waiting, and the customers whose regular medicine is due: one tap puts it on the invoice. */
function Orders({ list, customers, days, busy, current, onPut, onRefill }: { list: Prescription[]; customers: Customer[]; days: number; busy: boolean; current?: string; onPut: (id: string) => void; onRefill: (customerId: string, itemId: string) => void }) {
  const { L } = useSettings(), due = dueRefills(customers, days), [show, setShow] = useState<Prescription | null>(null);
  return <>{show && <RxModal key={show.id} rx={show} onClose={() => setShow(null)} />}
    <div className="card col" data-tour="pos-orders" style={{ gap: 0 }}><h2>{L('طلبات ووصفات ناطرة', 'Waiting orders and prescriptions')}<Help id="pos.orders" /></h2>
      {list.map((p) => { const can = p.lines.some((l) => l.itemId && !l.refused); return <div key={p.id} className="ord" data-order={p.id}>
        <div className="ord-t"><b>{p.patient || customers.find((c) => c.id === p.customerId)?.name || L('بدون اسم', 'No name')} {p.source === 'online' && <span className="pill g">{L('أونلاين', 'Online')}</span>} {p.delivery && <span className="pill a">{L('توصيل', 'Delivery')}</span>}</b><small>{p.lines.map((l) => l.name).join('، ') || L('صورة وصفة', 'A prescription photo')} · <span className="num">{fmtDate(p.at)}</span></small></div>
        {p.id === current ? <span className="pill g">{L('بالفاتورة', 'On the invoice')}</span> : <><button className="btn sm" onClick={() => setShow(p)}>{L('افتحيه', 'Open')}</button>{can && <button className="btn sm pri" disabled={busy} onClick={() => onPut(p.id)}>{L('حطّيه بالفاتورة', 'Put on the invoice')}</button>}</>}
      </div>; })}
      {!list.length && <Empty>{L('ما في طلبات ناطرة.', 'Nothing is waiting.')}</Empty>}</div>
    <div className="card col" data-tour="pos-due" style={{ gap: 0 }}><h2>{L('موعد دواهن قرّب', 'Regular medicine due soon')}</h2>
      {due.map((d) => <div key={d.c.id + d.idx} className="ord"><div className="ord-t"><b>{d.c.name}</b><small>{d.r.name} · {d.inDays < 0 ? <>{L('خلص من', 'ran out')} <span className="num">{-d.inDays}</span> {L('يوم', 'days ago')}</> : d.inDays === 0 ? L('بيخلص اليوم', 'runs out today') : <>{L('بيخلص بعد', 'runs out in')} <span className="num">{d.inDays}</span> {L('يوم', 'days')}</>}</small></div>{d.r.itemId && <button className="btn sm pri" disabled={busy} onClick={() => onRefill(d.c.id, d.r.itemId!)}>{L('حطّيه بالفاتورة', 'Put on the invoice')}</button>}</div>)}
      {!due.length && <Empty>{L('ما في حدا موعدو قريب.', 'Nobody is due soon.')}</Empty>}</div>
  </>;
}

function History({ onShow }: { onShow: (s: Sale) => void }) {
  const { L } = useSettings();
  const [day, setDay] = useState(today());
  const sales = useLiveQuery(() => db.sales.where('at').between(startOfDay(day), startOfDay(addDays(day, 1))).reverse().toArray(), [day]) || [];
  const live = sales.filter((x) => !x.returned);
  return (
    <div className="card col">
      <h2>{L('فواتير اليوم والمرتجعات', 'Invoices & returns')}<Help id="pos.history" /></h2>
      <div className="row" data-tour="pos-day"><Field label={L('اليوم', 'Day')}><input type="date" className="in" value={day} onChange={(e) => setDay(e.target.value)} /></Field>
        {sales.length > 0 && <span className="small muted"><span className="num">{live.length}</span> {L('فاتورة', 'invoices')} · {L('مبيع اليوم', 'Day total')} <Money v={live.reduce((a, x) => a + x.total, 0)} /></span>}</div>
      <div className="scroll"><table className="tbl stack"><thead><tr><th>#</th><th>{L('الوقت', 'Time')}</th><th>{L('الأصناف', 'Items')}</th><th>{L('المجموع', 'Total')}</th><th>{L('الدفع', 'Payment')}</th><th></th></tr></thead>
        <tbody>{sales.map((x) => (
          <tr key={x.id} className="click" onClick={() => onShow(x)}>
            <td data-l="#"><span className="num">{x.no}</span></td><td data-l={L('الوقت', 'Time')}><span className="num">{fmtTime(x.at)}</span></td>
            <td data-l={L('الأصناف', 'Items')}><div className="col" style={{ gap: 2 }}>{x.lines.map((l, i) => <span key={i} className="small">{l.name} × <LineQty l={l} /> · <Money v={l.part ? l.price * l.qty : l.price} /></span>)}</div></td><td data-l={L('المجموع', 'Total')}><Money v={x.total} /></td>
            <td data-l={L('الدفع', 'Payment')}>{payLabel(x.method, L)}</td><td>{x.returned && <span className="pill r">{L('مرتجع', 'Returned')}</span>}</td>
          </tr>))}</tbody></table></div>
      {!sales.length && <Empty>{L('ما في فواتير بهاليوم', 'No invoices on this day')}</Empty>}
    </div>
  );
}

export function Receipt({ sale, onClose }: { sale: Sale; onClose: () => void }) {
  const { L, s, money } = useSettings();
  const cust = useLiveQuery(() => (sale.customerId ? db.customers.get(sale.customerId) : undefined), [sale.customerId]);
  const seller = useLiveQuery(() => (sale.userId ? db.users.get(sale.userId) : undefined), [sale.userId]);
  const { can } = useAuth();
  const [phone, setPhone] = useState('');
  const owed = crumbs(sale.total - sale.paid - (sale.insurerShare || 0)); // the insurer's part is not the patient's debt
  function receiptText() {
    const lines = sale.lines.map((l) => `• ${l.name} × ${lineQty(l, L)} = ${money(l.qty * l.price)}`).join('\n');
    return `${s.pharmacyName}\n${L('فاتورة', 'Invoice')} #${sale.no} · ${fmtDate(sale.at)} ${fmtTime(sale.at)}\n${lines}${sale.discount ? `\n${L('خصم', 'Discount')}: ${money(sale.discount)}` : ''}${sale.fee ? `\n${L('أجرة التوصيل', 'Delivery fee')}: ${money(sale.fee)}` : ''}\n${L('المجموع', 'Total')}: ${money(sale.total)}\n${L('مدفوع', 'Paid')}: ${money(sale.paid)}${sale.insurerShare ? `\n${L('على التأمين', 'Insurance pays')}: ${money(sale.insurerShare)}` : ''}${owed > 0 ? `\n${L('على الحساب', 'On account')}: ${money(owed)}` : ''}\n${s.receiptFooter}`;
  }
  // idea 2: the Bluetooth thermal printer (inside the Android app)
  const [bt, setBt] = useState<'' | 'busy'>('');
  async function btGo() {
    const node = document.querySelector('.modal .print-area') as HTMLElement | null; if (!node) return;
    setBt('busy');
    try { await btPrint(node); } catch (e) { const m = (e as Error).message; if (!/cancel/i.test(m)) alert(L('ما زبطت الطباعة بالبلوتوث: ', 'Bluetooth printing failed: ') + m + '\n' + L('تأكدي إنو الطابعة شغّالة وقريبة، وجرّبي تختاريها من جديد من الإعدادات.', 'Check the printer is on and near, and try choosing it again in Settings.')); }
    setBt('');
  }
  async function doReturn() { if (confirm(L('متأكد بدك ترجع كل الفاتورة؟ الأصناف بترجع للمخزون.', 'Return the whole invoice? Items go back to stock.'))) { await returnSale(sale.id); onClose(); } }
  return (
    <Modal title={`${L('فاتورة', 'Invoice')} #${sale.no}`} onClose={onClose} footer={<>
      {!sale.returned && can('returns') && <button className="btn danger" onClick={doReturn}>{L('مرتجع', 'Return')}</button>}
      <button className="btn" onClick={() => window.print()}><Icon n="print" />{L('طباعة', 'Print')}</button>
      {btAvailable() && <button className="btn" data-tour="pos-btprint" disabled={bt === 'busy'} onClick={btGo}><Icon n="print" />{bt === 'busy' ? L('عم يطبع…', 'Printing…') : L('بلوتوث', 'Bluetooth')}</button>}
      <a className="btn" href={`https://wa.me/${waNumber(phone || cust?.phone || '')}?text=${encodeURIComponent(receiptText())}`} target="_blank" rel="noreferrer"><Icon n="whatsapp" />{L('واتساب', 'WhatsApp')}</a>
      <button className="btn pri" onClick={onClose}>{L('تم', 'Done')}</button></>}>
      {!cust?.phone && <input className="in" dir="ltr" inputMode="tel" placeholder={L('رقم الزبون لإرسال الفاتورة واتساب', 'Customer phone to send the receipt on WhatsApp')} value={phone} onChange={(e) => setPhone(e.target.value)} />}
      <div className="print-area col" style={{ gap: 6 }}>
        <div style={{ textAlign: 'center' }}><b style={{ fontSize: 18 }}>{s.pharmacyName}</b>{s.address && <div className="small">{s.address}</div>}{s.phone && <div className="small num">{s.phone}</div>}</div>
        <div className="spread small"><span className="num">{fmtDate(sale.at)} {fmtTime(sale.at)}</span><span>#<span className="num">{sale.no}</span></span></div>
        {cust && <div className="small">{L('الزبون', 'Customer')}: {cust.name}</div>}
        {seller && <div className="small">{L('البائع', 'Served by')}: {seller.name}</div>}
        <table className="tbl"><tbody>{sale.lines.map((l, i) => <tr key={i}><td>{l.name}</td><td><LineQty l={l} /></td><td style={{ textAlign: 'end' }}><Money v={l.qty * l.price} /></td></tr>)}</tbody></table>
        {sale.discount > 0 && <div className="spread"><span>{L('خصم', 'Discount')}</span><Money v={sale.discount} /></div>}
        {!!sale.fee && <div className="spread"><span>{L('أجرة التوصيل', 'Delivery fee')}</span><Money v={sale.fee} /></div>}
        <div className="spread" style={{ fontSize: 18, fontWeight: 800 }}><span>{L('المجموع', 'Total')}</span><Money v={sale.total} /></div>
        <div className="spread small"><span>{payLabel(sale.method, L)}{sale.ref ? ` · ${sale.ref}` : ''}</span><span>{L('مدفوع', 'Paid')} <Money v={sale.paid} /></span></div>
        {sale.note && <div className="small muted">{sale.note}</div>}
        {!!sale.insurerShare && <div className="spread small"><span>{L('على التأمين', 'Insurance pays')}</span><Money v={sale.insurerShare} /></div>}
        {owed > 0 && <div className="spread small"><span>{L('على الحساب', 'On account')}</span><Money v={owed} /></div>}
        {!!sale.pointsEarned && <div className="small">{L('كسبت', 'Points earned')}: <span className="num">{sale.pointsEarned}</span> {L('نقطة', 'points')}</div>}
        {sale.returned && <div className="pill r">{L('هذه الفاتورة مرتجعة', 'This invoice was returned')}</div>}
        {s.receiptFooter && <div style={{ textAlign: 'center' }} className="small">{s.receiptFooter}</div>}
      </div>
    </Modal>
  );
}

/** The pharmacy's wallet QR at the till: small in the form, tap for full screen so the customer can scan it. */
function WalletQR({ src, label, amount }: { src: string; label: string; amount: number }) {
  const { L } = useSettings();
  const [big, setBig] = useState(false);
  return (
    <div className="col wide" style={{ gap: 6, alignItems: 'center' }} data-tour="pos-qr">
      <button type="button" onClick={() => setBig(true)} style={{ background: '#fff', border: '1px solid var(--line)', borderRadius: 12, padding: 6, cursor: 'zoom-in' }} aria-label={L('كبّر رمز الدفع', 'Enlarge the payment code')}><img src={src} alt="" style={{ width: 150, height: 150, objectFit: 'contain', display: 'block' }} /></button>
      <span className="small muted">{L('خلّي الزبون يمسح الرمز ويدفع', 'Let the customer scan and pay')} <Money v={amount} /> · {L('اكبسي لتكبّري', 'tap to enlarge')}</span>
      {big && createPortal(<div onClick={() => setBig(false)} style={{ position: 'fixed', inset: 0, zIndex: 9999, background: '#fff', display: 'grid', placeItems: 'center', padding: 20 }}>
        <div className="col" style={{ alignItems: 'center', gap: 12, color: '#111' }}><b style={{ fontSize: 22 }}>{label}</b><img src={src} alt="" style={{ width: 'min(86vw, 70vh)', height: 'min(86vw, 70vh)', objectFit: 'contain' }} /><b style={{ fontSize: 26 }}><Money v={amount} /></b><span>{L('اكبسي بأي مكان لتسكّري', 'Tap anywhere to close')}</span></div>
      </div>, document.body)}
    </div>
  );
}

/** The app's dollar rate, always in sight on the sell page (tap it to change it). */
function UsdChip() {
  const { L } = useSettings(), [open, setOpen] = useState(false); // its window opens here, over the sell page: she stays at her invoice
  const { can } = useAuth();
  const r = useLiveQuery(async () => ((await db.shared.get('usd'))?.value as UsdRate | null | undefined) ?? null, []);
  const quotes = useLiveQuery(async () => (await db.settings.get('usdQuotes'))?.value as Quotes | undefined, []);
  if (r === undefined) return null;
  const edit = can('items.edit');
  const win = open && <DollarModal onClose={() => setOpen(false)} />;
  if (!r || !(r.rate > 0)) return edit ? <><button className="hchip usd-chip" data-tour="pos-usd" onClick={() => setOpen(true)}>$ {L('حطّي سعر الدولار', 'Set the dollar rate')}</button>{win}</> : null;
  const when = r.date || fmtDate(r.at), m = quotes?.list.find((x) => x.kind === 'market'), far = r.auto && m && bigJump(r.rate, inApp(m.rate, !!r.old)) ? inApp(m.rate, !!r.old) : 0;
  if (far && edit) return <><button className="hchip" data-tour="pos-usd" onClick={() => setOpen(true)}>{L('الدولار تغيّر كتير، شوفيه', 'The dollar moved a lot, check it')}</button>{win}</>;
  return <><button className="hchip usd-chip" data-tour="pos-usd" disabled={!edit} title={L('آخر تحديث', 'Last updated') + ' ' + when} aria-label={L('سعر الدولار', 'Dollar rate')} onClick={() => edit && setOpen(true)}><span className="num">$1</span> = <Money v={r.rate} /></button>{win}</>;
}
