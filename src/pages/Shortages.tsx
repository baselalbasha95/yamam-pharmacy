// Shortages book: medicines customers asked for that weren't in stock.
// When a purchase brings that item in, db.commitPurchase marks the request "arrived" so we can call the customer.
import { matchMedicine } from '../match';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { db, uid, getCurrentUser, type Request } from '../db';
import { useSettings } from '../settings';
import { Help } from '../components/Help';
import { Empty, Field, Icon, Modal, AmountInput, useOnce } from '../components/ui';
import { fmtDate, fullName, isTouch } from '../util';
import { waNumber } from './Customers';
import { useNav } from '../App';
import { useAuth } from '../auth';

export function RequestModal({ initialName = '', onClose }: { initialName?: string; onClose: () => void }) {
  const { L } = useSettings();
  const items = useLiveQuery(() => db.items.orderBy('name').toArray(), []) || [];
  const [r, setR] = useState<Partial<Request>>({ name: initialName, qty: 1 }); const [busy, once] = useOnce();
  const set = (p: Partial<Request>) => setR({ ...r, ...p });
  async function save() {
    if (!r.name?.trim()) return;
    await db.requests.add({ id: uid(), at: Date.now(), name: r.name.trim(), itemId: r.itemId || matchMedicine(items, r.name).item?.id, customerName: r.customerName, phone: r.phone, qty: r.qty || 1, status: 'open', userId: getCurrentUser() });
    onClose();
  }
  return (
    <Modal title={L('تسجيل دوا ناقص', 'Record a missing medicine')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{L('إلغاء', 'Cancel')}</button><button className="btn pri" onClick={() => once(save)} disabled={busy || !r.name?.trim()}>{L('سجّل', 'Save')}</button></>}>
      <div className="form">
        <Field label={L('الدوا المطلوب', 'Medicine asked for')}><input className="in" value={r.name || ''} onChange={(e) => set({ name: e.target.value })} autoFocus={!isTouch} /></Field>
        <Field label={L('إذا موجود بالأصناف (مخلص)', 'If it is in the catalogue (out of stock)')}><select className="in" value={r.itemId || ''} onChange={(e) => { const it = items.find((x) => x.id === e.target.value); set({ itemId: e.target.value || undefined, name: it ? fullName(it) : r.name }); }}><option value="">—</option>{items.map((it) => <option key={it.id} value={it.id}>{it.name} {it.strength}</option>)}</select></Field>
        <Field label={L('اسم الزبون', 'Customer name')}><input className="in" value={r.customerName || ''} onChange={(e) => set({ customerName: e.target.value })} /></Field>
        <Field label={L('رقمه', 'Phone')}><input className="in" dir="ltr" inputMode="tel" value={r.phone || ''} onChange={(e) => set({ phone: e.target.value })} /></Field>
        <Field label={L('الكمية', 'Qty')}><AmountInput int blank={1} value={r.qty || 1} onValue={(n) => set({ qty: n || 1 })} /></Field>
      </div>
    </Modal>
  );
}

export default function ShortagesTab() {
  const { L, s } = useSettings();
  const { go } = useNav(); const { can } = useAuth();
  const [st, setSt] = useState<Request['status']>('arrived');
  const [add, setAdd] = useState(false);
  const loaded = useLiveQuery(() => db.requests.orderBy('at').reverse().toArray(), []);
  const all = loaded || [];
  // open on "waiting" when nothing has arrived, so new requests are visible straight away
  const [picked, setPicked] = useState(false);
  useEffect(() => { if (loaded && !picked) { setPicked(true); if (!loaded.some((r) => r.status === 'arrived') && loaded.some((r) => r.status === 'open')) setSt('open'); } }, [loaded, picked]);
  const list = all.filter((r) => r.status === st);
  const n = (k: Request['status']) => all.filter((r) => r.status === k).length;
  // most requested missing medicines (helps decide what to order)
  const top = Object.entries(all.filter((r) => r.status === 'open').reduce<Record<string, number>>((a, r) => { a[r.name] = (a[r.name] || 0) + (r.qty || 1); return a; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 5);
  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="tabs">
          <button className={'tab' + (st === 'arrived' ? ' on' : '')} onClick={() => setSt('arrived')}>{L('وصلت', 'Arrived')} (<span className="num">{n('arrived')}</span>)</button>
          <button className={'tab' + (st === 'open' ? ' on' : '')} onClick={() => setSt('open')}>{L('بانتظار', 'Waiting')} (<span className="num">{n('open')}</span>)</button>
          <button className={'tab' + (st === 'done' ? ' on' : '')} onClick={() => setSt('done')}>{L('خلصت', 'Done')}</button>
        </div>
        <div className="row"><Help id="customers.shortages" /><button className="btn pri" onClick={() => setAdd(true)}><Icon n="plus" />{L('دوا ناقص', 'Missing medicine')}</button></div>
      </div>
      {st === 'open' && top.length > 0 && <div className="card small">{L('الأكتر طلباً', 'Most requested')}: {top.map(([name, q]) => <span key={name} className="pill" style={{ marginInlineEnd: 6 }}>{name} · <span className="num">{q}</span></span>)}</div>}
      <div className="card col">
        {list.map((r) => {
          const msg = L(`مرحباً ${r.customerName || ''}، معك ${s.pharmacyName}. الدوا اللي طلبته (${r.name}) وصل، ومحجوزلك. أهلاً وسهلاً فيك.`, `Hello ${r.customerName || ''}, this is ${s.pharmacyName}. The medicine you asked for (${r.name}) has arrived and is set aside for you.`);
          return (
            <div key={r.id} className="cart-line">
              <div className="col" style={{ gap: 2 }}>
                <b>{r.name} {r.qty && r.qty > 1 ? <span className="num">×{r.qty}</span> : null}</b>
                <span className="small muted">{r.customerName || L('بدون اسم', 'No name')} · <span className="num">{r.phone}</span> · <span className="num">{fmtDate(r.at)}</span></span>
              </div>
              <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                {r.status === 'arrived' && r.phone && <a className="btn sm pri" href={`https://wa.me/${waNumber(r.phone)}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer"><Icon n="whatsapp" />{L('بلّغه', 'Tell them')}</a>}
                {r.status === 'open' && <button className="btn sm" onClick={() => db.requests.update(r.id, { status: 'arrived', arrivedAt: Date.now() })}>{L('وصل', 'Arrived')}</button>}
                {r.status === 'open' && can('suppliers') && <button className="btn sm ghost" data-tour="shortage-find" onClick={() => go('suppliers', 'find:' + r.name)}>{L('مين بيجيبو؟', 'Who brings it?')}</button>}
                {r.status !== 'done' && <button className="btn sm ghost" onClick={() => db.requests.update(r.id, { status: 'done' })}>{L('خلص', 'Done')}</button>}
                {r.status === 'done' && <button className="btn sm ghost danger" onClick={() => db.requests.delete(r.id)}>{L('حذف', 'Delete')}</button>}
              </div>
            </div>);
        })}
        {!list.length && <Empty>{st === 'arrived' ? L('ما في طلبات وصلت', 'Nothing has arrived') : st === 'open' ? L('ما في طلبات ناقصة', 'No open requests') : L('فاضي', 'Empty')}</Empty>}
        <div className="small muted">{L('لما تستلم بضاعة فيها دوا مطلوب، الطلب بينتقل لحالو لـ "وصلت".', 'When you receive stock containing a requested medicine, the request moves to "Arrived" automatically.')}</div>
      </div>
      {add && <RequestModal onClose={() => setAdd(false)} />}
    </>
  );
}
