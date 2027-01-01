// Chronic-medicine refill reminders.
// Each customer can have refills: [{itemId, name, everyDays, last}]. A sale to that customer of that item
// updates `last` automatically (db.commitSale). A refill is due when last + everyDays − daysBefore <= today.
import { readAmount, typeAmount } from '../prices';
import { reorderLink } from './Store';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { db, type Customer, type Refill } from '../db';
import { useSettings } from '../settings';
import { Help } from '../components/Help';
import { Empty, Field, Icon, Modal } from '../components/ui';
import { addDays, daysUntil, fmtDate, fullName, startOfDay, today } from '../util';
import { waNumber } from './Customers';

export interface DueRefill { c: Customer; r: Refill; idx: number; next: string; inDays: number }

export function dueRefills(customers: Customer[], daysBefore: number): DueRefill[] {
  const out: DueRefill[] = [];
  for (const c of customers) (c.refills || []).forEach((r, idx) => {
    if (!r.last || !r.everyDays) return;
    const next = addDays(r.last, r.everyDays);
    const inDays = daysUntil(next);
    if (inDays <= daysBefore && !(r.remindedAt && r.remindedAt >= r.last)) out.push({ c, r, idx, next, inDays });
  });
  return out.sort((a, b) => a.inDays - b.inDays);
}

export function refillMessage(tpl: string, d: { name: string; med: string; pharmacy: string; date: string }) {
  return tpl.replace(/\{name\}/g, d.name).replace(/\{med\}/g, d.med).replace(/\{pharmacy\}/g, d.pharmacy).replace(/\{date\}/g, d.date);
}

async function patchRefill(c: Customer, idx: number, p: Partial<Refill>) {
  const fresh = await db.customers.get(c.id);
  if (!fresh?.refills?.[idx]) return;
  const refills = fresh.refills.map((r, i) => (i === idx ? { ...r, ...p } : r));
  await db.customers.update(c.id, { refills });
}

export default function RefillsTab() {
  const { L, s } = useSettings();
  const customers = useLiveQuery(() => db.customers.toArray(), []) || [];
  const due = dueRefills(customers, s.refillDaysBefore);
  const [suggest, setSuggest] = useState(false);
  const total = customers.reduce((a, c) => a + (c.refills?.length || 0), 0);

  return (
    <>
      <div className="card col">
        <div className="spread"><h2>{L('لازم نذكّرهم', 'Due for a reminder')} (<span className="num">{due.length}</span>)<Help id="customers.refills" /></h2><button className="btn sm" onClick={() => setSuggest(true)}><Icon n="spark" />{L('اقترح من سجل المشتريات', 'Suggest from purchase history')}</button></div>
        <div className="small muted">{L('التطبيق بيحسب امتى بيخلص الدواء من آخر مرة اشتراه الزبون. لما يشتريه من جديد، التذكير بيتجدد لحالو.', 'The app works out when each medicine runs out from the last purchase. When the customer buys it again, the reminder resets by itself.')}</div>
        {due.map((d) => {
          const msg = refillMessage(s.refillMsg, { name: d.c.name, med: d.r.name, pharmacy: s.pharmacyName, date: d.next }) + '\n\n' + L('بدك نجهّزلك ياه؟ اكبس هون وابعت الطلب:', 'Shall we prepare it for you? Tap here and send the order:') + '\n' + reorderLink(new URL('store', location.href.split('#')[0]).href, [{ i: d.r.itemId, n: d.r.name, q: 1 }]);
          return (
            <div key={d.c.id + d.idx} className="cart-line" style={{ gridTemplateColumns: '1fr auto' }}>
              <div className="col" style={{ gap: 2 }}>
                <b>{d.c.name} · {d.r.name}</b>
                <span className="small muted">{L('آخر شراء', 'Last bought')} <span className="num">{d.r.last}</span> · {L('كل', 'every')} <span className="num">{d.r.everyDays}</span> {L('يوم', 'days')}</span>
                <span className={'pill ' + (d.inDays < 0 ? 'r' : 'a')} style={{ alignSelf: 'flex-start' }}>{d.inDays < 0 ? <>{L('خلص من', 'Ran out')} <span className="num">{-d.inDays}</span> {L('يوم', 'days ago')}</> : d.inDays === 0 ? L('بيخلص اليوم', 'Runs out today') : <>{L('بيخلص بعد', 'Runs out in')} <span className="num">{d.inDays}</span> {L('يوم', 'days')}</>}</span>
              </div>
              <div className="col" style={{ alignItems: 'flex-end', gap: 6 }}>
                {d.c.phone ? <a className="btn sm pri" href={`https://wa.me/${waNumber(d.c.phone)}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer" onClick={() => patchRefill(d.c, d.idx, { remindedAt: today() })}><Icon n="whatsapp" />{L('ذكّره واتساب', 'Remind on WhatsApp')}</a> : <span className="small muted">{L('ما في رقم', 'No phone')}</span>}
                <div className="row" style={{ gap: 4 }}>
                  <button className="btn sm ghost" onClick={() => patchRefill(d.c, d.idx, { remindedAt: today() })}>{L('تم التذكير', 'Reminded')}</button>
                  <button className="btn sm ghost" onClick={() => patchRefill(d.c, d.idx, { last: today(), remindedAt: undefined })}>{L('اشتراه', 'Bought it')}</button>
                </div>
              </div>
            </div>);
        })}
        {!due.length && <Empty>{total ? L('ما في حدا لازم نذكّره هلق', 'Nobody is due right now') : L('ما في أدوية مزمنة مسجّلة. افتح أي زبون وضيف أدويته، أو اكبس "اقترح من سجل المشتريات".', 'No chronic medicines yet. Open a customer and add them, or press "Suggest from purchase history".')}</Empty>}
      </div>
      <div className="card col small muted">
        <b style={{ color: 'var(--ink)' }}>{L('نص الرسالة', 'Message text')}</b>
        <div style={{ whiteSpace: 'pre-wrap' }}>{s.refillMsg}</div>
        <div>{L('بتغيّريه من الإعدادات. واتساب بيفتح مع رسالة جاهزة لكل زبون، وإنتي بتكبسي إرسال.', 'Change it in Settings. WhatsApp opens with the message ready for each customer; you press send.')}</div>
      </div>
      {suggest && <SuggestModal onClose={() => setSuggest(false)} />}
    </>
  );
}

interface Sug { c: Customer; itemId: string; name: string; count: number; everyDays: number; last: string; pick: boolean }

/** Items a customer bought at least twice in 6 months, roughly at a steady interval. */
function SuggestModal({ onClose }: { onClose: () => void }) {
  const { L } = useSettings();
  const [list, setList] = useState<Sug[] | null>(null);
  useEffect(() => { (async () => {
    const [sales, customers] = await Promise.all([db.sales.where('at').above(startOfDay(addDays(today(), -180))).toArray(), db.customers.toArray()]);
    const by = new Map<string, number[]>(); const names = new Map<string, string>();
    for (const x of sales) if (x.customerId && !x.returned) for (const l of x.lines) { const k = x.customerId + '|' + l.itemId; by.set(k, [...(by.get(k) || []), x.at]); names.set(l.itemId, l.name); }
    const out: Sug[] = [];
    for (const [k, ts] of by) {
      const days = [...new Set(ts.map((t) => fmtDate(t)))].sort();
      if (days.length < 2) continue;
      const gaps = days.slice(1).map((d, i) => Math.round((startOfDay(d) - startOfDay(days[i])) / 864e5)).sort((a, b) => a - b);
      const median = gaps[Math.floor(gaps.length / 2)];
      if (median < 7 || median > 120) continue;
      const [cid, itemId] = k.split('|');
      const c = customers.find((x) => x.id === cid);
      if (!c || c.refills?.some((r) => r.itemId === itemId)) continue;
      out.push({ c, itemId, name: names.get(itemId) || '?', count: days.length, everyDays: median, last: days[days.length - 1], pick: true });
    }
    setList(out);
  })(); }, []);
  async function add() {
    for (const sg of (list || []).filter((x) => x.pick)) {
      const c = await db.customers.get(sg.c.id);
      if (c) await db.customers.update(c.id, { refills: [...(c.refills || []), { itemId: sg.itemId, name: sg.name, everyDays: sg.everyDays, last: sg.last }] });
    }
    onClose();
  }
  return (
    <Modal title={L('اقتراحات أدوية مزمنة', 'Suggested chronic medicines')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{L('إلغاء', 'Cancel')}</button><button className="btn pri" onClick={add} disabled={!list?.some((x) => x.pick)}>{L('أضف المختار', 'Add selected')}</button></>}>
      <div className="small muted">{L('أصناف اشتراها نفس الزبون مرتين أو أكتر بآخر ٦ شهور، وبفترات منتظمة.', 'Items the same customer bought twice or more in the last 6 months at a steady interval.')}</div>
      {!list ? <span className="spin" /> : !list.length ? <Empty>{L('ما لقينا شي. لازم تسجّل الزبون عالفاتورة لما يشتري.', 'Nothing found. Pick the customer on the invoice when they buy.')}</Empty> :
        list.map((sg, i) => (
          <label key={i} className="check" style={{ borderBottom: '1px solid var(--line)' }}>
            <input type="checkbox" checked={sg.pick} onChange={(e) => setList(list.map((x, k) => (k === i ? { ...x, pick: e.target.checked } : x)))} />
            <span><b>{sg.c.name}</b> · {sg.name} · <span className="num">{sg.count}</span>× · {L('كل', 'every')} ~<span className="num">{sg.everyDays}</span> {L('يوم', 'days')}</span>
          </label>))}
    </Modal>
  );
}

/** Editor inside the customer window. */
export function RefillEditor({ c }: { c: Customer }) {
  const { L } = useSettings();
  const live = useLiveQuery(() => db.customers.get(c.id), [c.id]);
  const items = useLiveQuery(() => db.items.orderBy('name').toArray(), []) || [];
  const [add, setAdd] = useState(false); const [itemId, setItemId] = useState(''); const [every, setEvery] = useState('30'); const [last, setLast] = useState(today());
  const refills = live?.refills || [];
  const save = (r: Refill[]) => db.customers.update(c.id, { refills: r });
  return (
    <div className="col">
      <div className="spread"><h3>{L('أدوية مزمنة وتذكير', 'Chronic medicines & reminders')}</h3><button className="btn sm" onClick={() => setAdd(!add)}><Icon n="plus" />{L('دواء', 'Medicine')}</button></div>
      {refills.map((r, i) => (
        <div key={i} className="spread small" style={{ borderBottom: '1px solid var(--line)', paddingBottom: 6 }}>
          <span><b>{r.name}</b> · {L('كل', 'every')} <span className="num">{r.everyDays}</span> {L('يوم', 'days')}{r.last && <> · {L('الجاي', 'next')} <span className="num">{addDays(r.last, r.everyDays)}</span></>}</span>
          <button className="btn sm ghost danger" onClick={() => save(refills.filter((_, k) => k !== i))}>{L('حذف', 'Remove')}</button>
        </div>))}
      {!refills.length && !add && <div className="small muted">{L('ضيف الأدوية اللي بياخدها دايماً، والتطبيق بيذكّرك قبل ما تخلص.', 'Add medicines they take regularly and the app reminds you before they run out.')}</div>}
      {add && <div className="form">
        <Field label={L('الدواء', 'Medicine')}><select className="in" value={itemId} onChange={(e) => setItemId(e.target.value)}><option value="">—</option>{items.map((it) => <option key={it.id} value={it.id}>{it.name} {it.strength}</option>)}</select></Field>
        <Field label={L('بيخلص كل (يوم)', 'Lasts (days)')}><input className="in" inputMode="numeric" value={every} onChange={(e) => setEvery(typeAmount(e.target.value, every))} /></Field>
        <Field label={L('آخر مرة اشتراه', 'Last bought')}><input className="in" type="date" value={last} onChange={(e) => setLast(e.target.value)} /></Field>
        <button className="btn pri" style={{ alignSelf: 'flex-end' }} disabled={!itemId || !(readAmount(every) > 0)} onClick={async () => { const it = items.find((x) => x.id === itemId)!; await save([...refills, { itemId, name: fullName(it), everyDays: readAmount(every), last }]); setAdd(false); setItemId(''); }}>{L('أضف', 'Add')}</button>
      </div>}
    </div>
  );
}
