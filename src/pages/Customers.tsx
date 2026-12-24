import { readAmount, typeAmount } from '../prices';
import { MedSheet } from '../components/MedSheet';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { db, uid, recordPayment, type Customer, type PayMethod, type Sale, type Payment } from '../db';
import { useSettings } from '../settings';
import { Help } from '../components/Help';
import { Empty, Field, Icon, Modal, Money, PAY_METHODS, payLabel, AmountInput, useOnce } from '../components/ui';
import { fmtDate, matches, isTouch } from '../util';
import { code128Svg } from '../components/barcode';
import { useAuth } from '../auth';
import RefillsTab, { RefillEditor, dueRefills } from './Refills';
import ShortagesTab from './Shortages';
import { audit } from '../db';
import { useNav } from '../App';

/** Syrian mobile 09xxxxxxxx -> 9639xxxxxxxx for WhatsApp links */
export const waNumber = (p?: string) => { const d = (p || '').replace(/\D/g, ''); return d.startsWith('09') ? '963' + d.slice(1) : d.startsWith('00') ? d.slice(2) : d; };

export default function Customers() {
  const { L, s } = useSettings();
  const { param } = useNav();
  const [tab, setTab] = useState<'list' | 'refills' | 'shortages'>(param === 'refills' ? 'refills' : param === 'shortages' ? 'shortages' : 'list');
  const arrived = useLiveQuery(() => db.requests.where('status').equals('arrived').count(), []) || 0;
  const all = useLiveQuery(() => db.customers.toArray(), []) || [];
  const dueN = dueRefills(all, s.refillDaysBefore).length;
  const [q, setQ] = useState(''); const [onlyDebt, setOnlyDebt] = useState(false);
  const [edit, setEdit] = useState<Customer | 'new' | null>(null);
  useEffect(() => { if (param?.startsWith('edit:')) void db.customers.get(param.slice(5)).then((c) => c && setEdit(c)); }, [param]); // from the search on the home page
  const list = (useLiveQuery(() => db.customers.orderBy('name').toArray(), []) || []).filter((c) => matches(q, c.name, c.phone, cardCode(c.id)) && (!onlyDebt || c.balance > 0));
  const totalDebt = list.reduce((a, c) => a + Math.max(0, c.balance), 0);
  return (
    <>
      <div className="head"><h1>{L('الزبائن والديون', 'Customers & debts')}<Help id="customers" /></h1><button className="btn pri" onClick={() => setEdit('new')}><Icon n="plus" />{L('زبون جديد', 'New customer')}</button></div>
      <div className="tabs" data-tour="customers-tabs"><button className={'tab' + (tab === 'list' ? ' on' : '')} onClick={() => setTab('list')}>{L('الزبائن', 'Customers')}</button><button className={'tab' + (tab === 'refills' ? ' on' : '')} onClick={() => setTab('refills')}>{L('تذكير الأدوية المزمنة', 'Refill reminders')}{dueN > 0 && <> (<span className="num">{dueN}</span>)</>}</button><button className={'tab' + (tab === 'shortages' ? ' on' : '')} onClick={() => setTab('shortages')}>{L('النواقص المطلوبة', 'Requested shortages')}{arrived > 0 && <> (<span className="num">{arrived}</span>)</>}</button></div>
      {tab === 'refills' ? <RefillsTab /> : tab === 'shortages' ? <ShortagesTab /> : <>
      <div className="row"><input className="in" style={{ flex: 1 }} placeholder={L('بحث بالاسم أو الرقم', 'Search name or phone')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={L('بحث', 'Search')} />
        <label className="check"><input type="checkbox" checked={onlyDebt} onChange={(e) => setOnlyDebt(e.target.checked)} />{L('اللي عليهم دين بس', 'Only with debt')}</label></div>
      <div className="card spread"><span className="muted">{L('مجموع الديون', 'Total debts')}<Help id="customers.debt" /></span><span className="big"><Money v={totalDebt} /></span></div>
      <div className="card scroll"><table className="tbl stack"><thead><tr><th>{L('الاسم', 'Name')}</th><th>{L('الهاتف', 'Phone')}</th><th>{L('أمراض مزمنة', 'Chronic')}</th><th>{L('الرصيد', 'Balance')}</th></tr></thead>
        <tbody>{list.map((c) => <tr key={c.id} className="click" onClick={() => setEdit(c)}><td data-l={L('الاسم', 'Name')}><b>{c.name}</b></td><td data-l={L('الهاتف', 'Phone')}><span className="num">{c.phone}</span></td><td data-l={L('أمراض مزمنة', 'Chronic')} className="muted">{c.chronic}</td><td data-l={L('الرصيد', 'Balance')}>{c.balance > 0 ? <><span className="pill r"><Money v={c.balance} /></span>{!!c.debtLimit && c.balance > c.debtLimit && <span className="small" style={{ color: 'var(--red)' }}> {L('فوق الحد', 'over the limit')}</span>}</> : <span className="pill g">{L('ما عليه شي', 'Clear')}</span>}</td></tr>)}</tbody></table>
        {!list.length && <Empty>{L('ما في زبائن', 'No customers')}</Empty>}</div>
      </>}
      {edit && <CustomerModal c={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

/** The code on the customer's card (idea 6): scanned at the sell page it picks the customer. */
export const cardCode = (id: string) => 'C' + id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 9).toUpperCase();

/** A printable customer card: the pharmacy's name, the customer's name and phone, and the card's barcode. */
function CustomerCard({ c, onClose }: { c: Customer; onClose: () => void }) {
  const { L, s } = useSettings();
  return (
    <Modal title={L('بطاقة الزبون', 'Customer card')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{L('إغلاق', 'Close')}</button><button className="btn pri" onClick={() => window.print()}><Icon n="print" />{L('اطبعي', 'Print')}</button></>}>
      <span className="small muted">{L('اطبعيها وقصّيها (قياس بطاقة البنك). لما الزبون يجيبها، امسحي الباركود بالبيع (بالقارئ أو الكاميرا) فبيطلع حسابو ونقاطو فوراً.', 'Print and cut it (bank-card size). When the customer brings it, scan the barcode on the sell page (reader or camera) and their account and points come up at once.')}</span>
      <div className="print-area wide"><div className="cust-card" data-tour="cust-card">
        <div className="cust-card-top"><b>{s.pharmacyName}</b><span>{L('بطاقة زبون', 'Customer card')}</span></div>
        <div className="cust-card-name">{c.name}</div>{c.phone && <div className="num" dir="ltr" style={{ fontSize: 12 }}>{c.phone}</div>}
        <div className="cust-card-bc" dangerouslySetInnerHTML={{ __html: code128Svg(cardCode(c.id), 38, 1.4) }} /><div className="num" style={{ fontSize: 10, letterSpacing: 2 }}>{cardCode(c.id)}</div>
      </div></div>
    </Modal>
  );
}

export function CustomerModal({ c, onClose, onSaved }: { c: Customer | null; onClose: () => void; onSaved?: (id: string) => void }) {
  const { L, s, money } = useSettings();
  const [x, setX] = useState<Customer>(c || { id: uid(), name: '', balance: 0, createdAt: Date.now() });
  const [amt, setAmt] = useState(''); const [m, setM] = useState<PayMethod>('cash'); const [card, setCard] = useState(false); const [sheet, setSheet] = useState(false);
  const live = useLiveQuery(() => (c ? db.customers.get(c.id) : undefined), [c?.id]);
  const sales = useLiveQuery(() => (c ? db.sales.where('customerId').equals(c.id).reverse().sortBy('at') : Promise.resolve([] as Sale[])), [c?.id]) || [];
  const pays = useLiveQuery(() => (c ? db.payments.where('customerId').equals(c.id).toArray() : Promise.resolve([] as Payment[])), [c?.id]) || [];
  const { can } = useAuth(); const [paying, once] = useOnce();
  const set = (p: Partial<Customer>) => setX({ ...x, ...p });
  const balance = live?.balance ?? x.balance;
  async function save() { if (!x.name.trim()) return; if (c && live) { // only what was changed in this window: another device may have added an allergy while it was open
      const edited = Object.fromEntries((['name', 'phone', 'notes', 'allergies', 'chronic', 'discountPct', 'debtLimit', 'care', 'careUntil'] as const).filter((k) => x[k] !== c[k]).map((k) => [k, x[k]]));
      if (Object.keys(edited).length) await db.customers.update(x.id, edited as Partial<Pick<Customer, "name">>);
    } else await db.customers.put({ ...x, balance, points: x.points }); onSaved?.(x.id); onClose(); }
  async function pay() { const a = readAmount(amt); if (!a || !c) return; await recordPayment({ customerId: c.id, amount: a, method: m === 'debt' ? 'cash' : m }); setAmt(''); }
  const reminder = encodeURIComponent(L(`مرحباً ${x.name}، تذكير لطيف من ${s.pharmacyName}: الرصيد المتبقي ${money(balance)}. شكراً لك.`, `Hello ${x.name}, a friendly reminder from ${s.pharmacyName}: your balance is ${money(balance)}. Thank you.`));
  return (
    <Modal side title={c ? x.name : L('زبون جديد', 'New customer')} onClose={onClose} footer={<>{c && can('delete') && <button className="btn danger" onClick={async () => { if (confirm(L('حذف الزبون؟', 'Delete customer?'))) { await db.customers.delete(x.id); audit('delete-customer', x.name); onClose(); } }}>{L('حذف', 'Delete')}</button>}<button className="btn pri" onClick={save}>{L('حفظ', 'Save')}</button></>}>
      <div className="form">
        <Field label={L('الاسم', 'Name')}><input className="in" value={x.name} onChange={(e) => set({ name: e.target.value })} autoFocus={!c && !isTouch} /></Field>
        <Field label={L('الهاتف', 'Phone')}><input className="in" dir="ltr" inputMode="tel" value={x.phone || ''} onChange={(e) => set({ phone: e.target.value })} /></Field>
        <Field label={L('أمراض مزمنة', 'Chronic conditions')}><input className="in" value={x.chronic || ''} onChange={(e) => set({ chronic: e.target.value })} /></Field>
        <Field label={L('تحسس من أدوية', 'Drug allergies')}><input className="in" value={x.allergies || ''} onChange={(e) => set({ allergies: e.target.value })} /></Field>
        {can('discount') && <Field label={L('خصم دائم % (كبار السن، أمراض مزمنة…)', 'Permanent discount % (elderly, chronic…)')}><AmountInput value={x.discountPct || 0} onValue={(n) => set({ discountPct: n || undefined })} /></Field>}
        {can('discount') && <Field label={L('حد الدين (0 = بلا حد)', 'Debt limit (0 = none)')}><span data-tour="cust-limit" title={L('بيسألك قبل ما يعدّي هالحد', 'Asks before passing it')}><AmountInput value={x.debtLimit || 0} onValue={(n) => set({ debtLimit: n > 0 ? n : undefined })} /></span></Field>}
        <Field label={L('حمل أو رضاعة', 'Pregnancy or breastfeeding')}><select className="in" data-tour="cust-care" value={x.care || ''} onChange={(e) => set({ care: (e.target.value || undefined) as Customer['care'], ...(e.target.value ? {} : { careUntil: undefined }) })}><option value="">—</option><option value="pregnant">{L('حامل', 'Pregnant')}</option><option value="breastfeeding">{L('عم ترضّع', 'Breastfeeding')}</option></select></Field>
        {x.care && <Field label={L('لإيمتى تقريباً (اختياري)', 'Until about (optional)')}><input className="in" type="date" value={x.careUntil || ''} onChange={(e) => set({ careUntil: e.target.value || undefined })} /></Field>}
        <Field label={L('ملاحظات', 'Notes')} wide><textarea className="in" value={x.notes || ''} onChange={(e) => set({ notes: e.target.value })} /></Field>
      </div>
      {c && s.loyalty.enabled && <div className="card spread"><span>{L('نقاط الولاء', 'Loyalty points')}</span><span><b className="num">{live?.points || 0}</b> = <Money v={(live?.points || 0) * s.loyalty.pointValue} /></span></div>}
      {c && <>
        <button className="btn" data-tour="cust-card-btn" onClick={() => setCard(true)} style={{ alignSelf: 'flex-start' }}><Icon n="barcode" />{L('بطاقة الزبون (باركود)', 'Customer card (barcode)')}</button>
        <button className="btn" data-tour="cust-meds-btn" onClick={() => setSheet(true)} style={{ alignSelf: 'flex-start' }}><Icon n="print" />{L('جدول أدويتو (طباعة أو واتساب)', 'Medicine sheet (print or WhatsApp)')}{(live?.meds?.length || 0) > 0 && <span className="num"> ({live!.meds!.length})</span>}</button>
        {sheet && <MedSheet c={{ ...x }} onClose={() => setSheet(false)} />}
        {card && <CustomerCard c={{ ...x }} onClose={() => setCard(false)} />}
        <RefillEditor c={c} />
        <div className="card spread"><span>{L('الرصيد عليه', 'Balance owed')}</span><span className="big"><Money v={balance} />{!!x.debtLimit && <span className="small muted"> / {L('الحد', 'limit')} <Money v={x.debtLimit} /></span>}</span></div>
        {balance > 0 && x.phone && <a className="btn" href={`https://wa.me/${waNumber(x.phone)}?text=${reminder}`} target="_blank" rel="noreferrer">{L('تذكير بالدين على واتساب', 'Send WhatsApp reminder')}</a>}
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <Field label={L('استلام دفعة', 'Receive payment')}><input className="in" inputMode="decimal" value={amt} onChange={(e) => setAmt(typeAmount(e.target.value, amt))} style={{ width: 160 }} /></Field>
          <Field label={L('الطريقة', 'Method')}><select className="in" value={m} onChange={(e) => setM(e.target.value as PayMethod)}>{PAY_METHODS.filter((p) => p !== 'debt').map((p) => <option key={p} value={p}>{payLabel(p, L)}</option>)}</select></Field>
          <button className="btn pri" disabled={paying} onClick={() => once(pay)}>{L('سجّل', 'Record')}</button>
        </div>
        <h3>{L('السجل', 'History')}</h3>
        <table className="tbl"><tbody>
          {[...sales.map((x) => ({ at: x.at, t: `${L('فاتورة', 'Invoice')} #${x.no}: ${x.lines.map((l) => l.name).join('، ')}`, back: x.returned, owe: x.returned ? 0 : x.total - x.paid - (x.insurerShare || 0) })), ...pays.map((p) => ({ at: p.at, t: L('دفعة', 'Payment') + ' · ' + payLabel(p.method, L), back: false, owe: -p.amount }))].sort((a, b) => b.at - a.at).slice(0, 40).map((r, i) => (
            <tr key={i}><td><span className="num small">{fmtDate(r.at)}</span></td><td>{r.t}{r.back && <> <span className="pill">{L('مرتجعة', 'Returned')}</span></>}</td><td>{r.owe !== 0 && <span className={'pill ' + (r.owe > 0 ? 'r' : 'g')}><Money v={Math.abs(r.owe)} /></span>}</td></tr>))}
        </tbody></table>
      </>}
    </Modal>
  );
}
