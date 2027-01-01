// "جاهز لحالو": what the app prepared by itself today (src/auto.ts), each with one button to act.
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { db, uid, audit, setItemPrice } from '../db';
import { useSettings } from '../settings';
import { useAuth } from '../auth';
import { useNav } from '../App';
import { DollarModal } from '../pages/Dollar';
import { Money, useOnce } from './ui';
import { Help } from './Help';
import { anomalies, costRises, expiringSlow, orderText, reorderBySupplier } from '../auto';
import { markSent } from '../orderSent';
import { dollarChanges, getRate } from '../dollar';
import { fullName, today } from '../util';

const wa = (p?: string) => (p || '').replace(/[^\d]/g, '').replace(/^0/, '963');

/** `onCount`: how many kinds of suggestions there are besides today's order (the home page points at them). */
export function AutoToday({ onCount }: { onCount?: (n: number) => void }) {
  const { L, s } = useSettings();
  const { can, user } = useAuth();
  const { go } = useNav();
  const [done, setDone] = useState<Record<string, boolean>>({}); const [busy, once] = useOnce(), [dollar, setDollar] = useState(false);
  const d = useLiveQuery(async () => ({
    orders: can('suppliers') ? await reorderBySupplier() : [],
    slow: can('items.edit') ? await expiringSlow() : [],
    rises: can('items.edit') ? await costRises() : [],
    odd: can('settings') ? await anomalies() : [],
    usd: can('items.edit') ? await getRate().then(async (r) => (r ? { rate: r.rate, list: dollarChanges(await db.items.filter((i) => !!i.usd).toArray(), r.rate, s.currency.decimals) } : null)) : null,
  }), [user?.role, s.currency.decimals]);
  const kinds = d ? [d.slow, d.rises, d.odd, d.usd?.list || []].filter((x) => x.length).length : 0;
  useEffect(() => { if (d) onCount?.(kinds); }, [d, kinds]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return null;
  const items = d.orders.reduce((a, o) => a + o.lines.length, 0);
  const win = dollar && <DollarModal onClose={() => setDollar(false)} />; // stays when the last price is applied
  if (!items && !d.slow.length && !d.rises.length && !d.odd.length && !d.usd?.list.length) return win || null;
  async function offer() {
    if (!confirm(L(`عرض خصم 20% على ${d!.slow.length} صنف لحد ما ينتهوا؟`, `A 20% offer on ${d!.slow.length} items until they expire?`))) return;
    const to = d!.slow.reduce((m, x) => (x.expiry > m ? x.expiry : m), today());
    await db.offers.put({ id: uid(), name: L('تصفية قبل الانتهاء', 'Clear before expiry'), type: 'pct', pct: 20, itemIds: d!.slow.map((x) => x.item.id), active: true, from: today(), to, createdAt: Date.now() });
    audit('offer', 'auto expiry offer ' + d!.slow.length);
    setDone({ ...done, offer: true });
  }
  async function price(id: string, v: number, old: number, name: string) {
    await setItemPrice(id, v, `${name}: ${old} → ${v} (cost rise)`); // price and log together: costRises() reads the log to know it is done
  }
  return (
    <div className="card col" data-tour="auto-today" style={{ gap: 10 }}>{win}
      <h2 style={{ margin: 0 }}>{L('جاهز لحالو', 'Ready for you')}<Help id="home.auto" /></h2>
      {items > 0 && <div className="col" style={{ gap: 6 }} data-tour="auto-order">
        <b>{L('طلبية اليوم', 'Today\'s order')} · <span className="num">{items}</span> {L('صنف', 'items')}</b>
        {d.orders.map((o) => (
          <div key={o.supplierId || 'none'} className="spread small" style={{ gap: 8, flexWrap: 'wrap' }}>
            <span>{o.name || L('بلا مورد معروف', 'No known supplier')} · <span className="num">{o.lines.length}</span> {L('صنف', 'items')}</span>
            <div className="row" style={{ gap: 6 }}>
              {o.phone ? <a className="btn sm pri" target="_blank" rel="noreferrer" onClick={() => void markSent(o.supplierId || 'none')} href={`https://wa.me/${wa(o.phone)}?text=${encodeURIComponent(orderText(o, s.pharmacyName, L))}`}>{L('ابعتها واتساب', 'Send on WhatsApp')}</a>
                : <a className="btn sm" target="_blank" rel="noreferrer" onClick={() => void markSent(o.supplierId || 'none')} href={`https://wa.me/?text=${encodeURIComponent(orderText(o, s.pharmacyName, L))}`}>{L('واتساب', 'WhatsApp')}</a>}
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
      {!!d.usd?.list.length && <div className="col" style={{ gap: 6 }} data-tour="auto-dollar">
        <b>{L('الدولار تغيّر', 'The dollar moved')} · <span className="num">{d.usd.rate.toLocaleString('en-US')}</span></b>
        <span className="small"><span className="num">{d.usd.list.length}</span> {L('دوا مربوط بالدولار لازم يتعدّل سعرو: ', 'dollar-linked prices to update: ')}{d.usd.list.slice(0, 5).map((x) => fullName(x.item)).join(L('، ', ', '))}{d.usd.list.length > 5 && '…'}</span>
        <button className="btn sm pri" style={{ alignSelf: 'flex-start' }} onClick={() => setDollar(true)}>{L('شوفي الأسعار الجديدة', 'See the new prices')}</button>
      </div>}
      {d.odd.length > 0 && <div className="col" style={{ gap: 6 }} data-tour="auto-odd">
        <b>{L('شغلات غريبة آخر أسبوع', 'Unusual this week')}</b>
        {d.odd.slice(0, 6).map((x, i) => <div key={i} className="spread small"><span>{L(...x.text)} · <span className="num">{new Date(x.at).toLocaleDateString('en-GB')}</span></span>{x.amount !== undefined && <Money v={x.amount} />}</div>)}
        <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => go('cash')}>{L('الصندوق', 'Cash drawer')}</button>
      </div>}
    </div>
  );
}
