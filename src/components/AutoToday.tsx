// "جاهز لحالو": what the app prepared by itself today (src/auto.ts), each with one button to act.
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db, uid, audit } from '../db';
import { useSettings } from '../settings';
import { useAuth } from '../auth';
import { useNav } from '../App';
import { Money, useOnce } from './ui';
import { Help } from './Help';
import { anomalies, costRises, expiringSlow, orderText, reorderBySupplier } from '../auto';
import { fullName, today } from '../util';

const wa = (p?: string) => (p || '').replace(/[^\d]/g, '').replace(/^0/, '963');

export function AutoToday() {
  const { L, s } = useSettings();
  const { can, user } = useAuth();
  const { go } = useNav();
  const [done, setDone] = useState<Record<string, boolean>>({}); const [busy, once] = useOnce();
  const d = useLiveQuery(async () => ({
    orders: can('suppliers') ? await reorderBySupplier() : [],
    slow: can('items.edit') ? await expiringSlow() : [],
    rises: can('items.edit') ? await costRises() : [],
    odd: can('settings') ? await anomalies() : [],
  }), [user?.role]);
  if (!d) return null;
  const items = d.orders.reduce((a, o) => a + o.lines.length, 0);
  if (!items && !d.slow.length && !d.rises.length && !d.odd.length) return null;
  async function offer() {
    if (!confirm(L(`عرض خصم 20% على ${d!.slow.length} صنف لحد ما ينتهوا؟`, `A 20% offer on ${d!.slow.length} items until they expire?`))) return;
    const to = d!.slow.reduce((m, x) => (x.expiry > m ? x.expiry : m), today());
    await db.offers.put({ id: uid(), name: L('تصفية قبل الانتهاء', 'Clear before expiry'), type: 'pct', pct: 20, itemIds: d!.slow.map((x) => x.item.id), active: true, from: today(), to, createdAt: Date.now() });
    audit('offer', 'auto expiry offer ' + d!.slow.length);
    setDone({ ...done, offer: true });
  }
  async function price(id: string, v: number, old: number, name: string) {
    await db.transaction('rw', [db.items, db.audit], async () => { await db.items.update(id, { price: v }); await audit('price', `${name}: ${old} → ${v} (cost rise)`); }); // together: costRises() reads the log to know it is done
  }
  return (
    <div className="card col" data-tour="auto-today" style={{ gap: 10 }}>
      <h2 style={{ margin: 0 }}>{L('جاهز لحالو', 'Ready for you')}<Help id="home.auto" /></h2>
      {items > 0 && <div className="col" style={{ gap: 6 }} data-tour="auto-order">
        <b>{L('طلبية اليوم', 'Today\'s order')} · <span className="num">{items}</span> {L('صنف', 'items')}</b>
        {d.orders.map((o) => (
          <div key={o.supplierId || 'none'} className="spread small" style={{ gap: 8, flexWrap: 'wrap' }}>
            <span>{o.name || L('بلا مورد معروف', 'No known supplier')} · <span className="num">{o.lines.length}</span> {L('صنف', 'items')}</span>
            <div className="row" style={{ gap: 6 }}>
              {o.phone ? <a className="btn sm pri" target="_blank" rel="noreferrer" href={`https://wa.me/${wa(o.phone)}?text=${encodeURIComponent(orderText(o, s.pharmacyName, L))}`}>{L('ابعتها واتساب', 'Send on WhatsApp')}</a>
                : <a className="btn sm" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(orderText(o, s.pharmacyName, L))}`}>{L('واتساب', 'WhatsApp')}</a>}
            </div>
          </div>))}
        <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => go('suppliers', 'order')}>{L('شوف التفاصيل وعدّلها', 'See and edit details')}</button>
      </div>}
      {d.slow.length > 0 && <div className="col" style={{ gap: 6 }} data-tour="auto-expiry">
        <b>{L('رح ينتهوا قبل ما ينباعوا', 'Will expire before they sell')}</b>
        <span className="small">{d.slow.slice(0, 6).map((x, i) => <span key={x.item.id}>{i > 0 && '، '}{fullName(x.item)} (<span className="num">{x.qty}</span> · <span className="num">{x.days}</span> {L('يوم', 'd')})</span>)}</span>
        <div className="row" style={{ gap: 6 }}>
          {done.offer ? <span className="small">✓ {L('انعمل العرض، بيطبّق لحالو بالبيع', 'Offer created; it applies at the till')}</span> : <button className="btn sm pri" disabled={busy} onClick={() => once(offer)}>{L('اعملي عرض خصم 20%', 'Make a 20% offer')}</button>}
          <button className="btn sm" onClick={() => go('suppliers', 'exchanges')}>{L('رجّعيهن للمستودع', 'Return to supplier')}</button>
        </div>
      </div>}
      {d.rises.length > 0 && <div className="col" style={{ gap: 6 }} data-tour="auto-prices">
        <b>{L('الكلفة غليت، والسعر لسا قديم', 'Cost went up, price did not')}</b>
        {d.rises.slice(0, 6).map((x) => (
          <div key={x.item.id} className="spread small" style={{ gap: 8, flexWrap: 'wrap' }}>
            <span>{fullName(x.item)}{can('profit') && <>: {L('كلفة', 'cost')} <Money v={x.oldCost} /> ← <Money v={x.newCost} /></>}</span>
            <button className="btn sm" disabled={busy} onClick={() => once(() => price(x.item.id, x.suggested, x.item.price, fullName(x.item)))}><Money v={x.item.price} /> ← <Money v={x.suggested} /> {L('طبّقي', 'Apply')}</button>
          </div>))}
      </div>}
      {d.odd.length > 0 && <div className="col" style={{ gap: 6 }} data-tour="auto-odd">
        <b>{L('شغلات غريبة آخر أسبوع', 'Unusual this week')}</b>
        {d.odd.slice(0, 6).map((x, i) => <div key={i} className="spread small"><span>{L(...x.text)} · <span className="num">{new Date(x.at).toLocaleDateString('en-GB')}</span></span>{x.amount !== undefined && <Money v={x.amount} />}</div>)}
        <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => go('cash')}>{L('الصندوق', 'Cash drawer')}</button>
      </div>}
    </div>
  );
}
