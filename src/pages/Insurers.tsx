// Health insurance companies: coverage %, what they owe, payments received, monthly claim list.
import { lineQty } from '../parts';
import { readAmount, typeAmount } from '../prices';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db, uid, recordPayment, type Insurer } from '../db';
import { useSettings } from '../settings';
import { Help } from '../components/Help';
import { Empty, Field, Icon, Modal, Money, AmountInput, useOnce } from '../components/ui';
import { fmtDate, toCSV, today } from '../util';
import { downloadText } from '../saveFile';

export default function InsurersTab() {
  const { L } = useSettings();
  const list = useLiveQuery(() => db.insurers.orderBy('name').toArray(), []) || [];
  const [edit, setEdit] = useState<Insurer | 'new' | null>(null);
  return (
    <div className="card col">
      <div className="spread"><h2>{L('شركات التأمين', 'Insurance companies')}<Help id="suppliers.insurers" /></h2><button className="btn pri sm" onClick={() => setEdit('new')}><Icon n="plus" />{L('شركة', 'Company')}</button></div>
      <div className="small muted">{L('بالبيع بتختار شركة التأمين، فالتطبيق بيقسم الفاتورة: نسبة على الشركة، والباقي على المريض. حصة الشركة بتنسجل دين عليها لحد ما تدفع.', 'At the till pick the insurer: the invoice is split into the company share and the patient share. The company share is recorded as owed until they pay.')}</div>
      <table className="tbl"><tbody>{list.map((x) => <tr key={x.id} className="click" onClick={() => setEdit(x)}><td><b>{x.name}</b></td><td><span className="num">{x.coverPct}%</span></td><td>{x.balance > 0 ? <span className="pill a"><Money v={x.balance} /></span> : <span className="pill g">0</span>}</td></tr>)}</tbody></table>
      {!list.length && <Empty>{L('ما في شركات تأمين', 'No insurers')}</Empty>}
      {edit && <InsurerModal x={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function InsurerModal({ x, onClose }: { x: Insurer | null; onClose: () => void }) {
  const { L } = useSettings();
  const [v, setV] = useState<Insurer>(x || { id: uid(), name: '', coverPct: 80, balance: 0, createdAt: Date.now() });
  const [amt, setAmt] = useState(''); const [month, setMonth] = useState(today().slice(0, 7));
  const [paying, once] = useOnce();
  const live = useLiveQuery(() => (x ? db.insurers.get(x.id) : undefined), [x?.id]);
  const claims = useLiveQuery(async () => (x ? (await db.sales.where('at').between(new Date(month + '-01T00:00:00').getTime(), new Date(new Date(month + '-01T00:00:00').setMonth(new Date(month + '-01T00:00:00').getMonth() + 1)).getTime()).toArray()).filter((s) => s.insurerId === x.id && !s.returned) : []), [x?.id, month]) || [];
  const customers = useLiveQuery(() => db.customers.toArray(), []) || [];
  const set = (p: Partial<Insurer>) => setV({ ...v, ...p });
  const sum = claims.reduce((a, s) => a + (s.insurerShare || 0), 0);
  return (
    <Modal title={x ? v.name : L('شركة تأمين جديدة', 'New insurer')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{L('إلغاء', 'Cancel')}</button><button className="btn pri" disabled={!v.name.trim()} onClick={async () => { await db.insurers.put({ ...v, balance: live?.balance ?? v.balance }); onClose(); }}>{L('حفظ', 'Save')}</button></>}>
      <div className="form">
        <Field label={L('الاسم', 'Name')}><input className="in" value={v.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label={L('نسبة التغطية %', 'Coverage %')}><AmountInput value={v.coverPct} onValue={(n) => set({ coverPct: n })} /></Field>
        <Field label={L('الهاتف', 'Phone')}><input className="in" dir="ltr" value={v.phone || ''} onChange={(e) => set({ phone: e.target.value })} /></Field>
      </div>
      {x && <>
        <div className="card spread"><span>{L('عليهم إلنا', 'They owe us')}</span><span className="big"><Money v={live?.balance || 0} /></span></div>
        <div className="row" style={{ alignItems: 'flex-end' }}><Field label={L('استلمنا دفعة', 'Payment received')}><input className="in" inputMode="decimal" value={amt} onChange={(e) => setAmt(typeAmount(e.target.value, amt))} style={{ width: 160 }} /></Field><button className="btn pri" disabled={paying} onClick={() => once(async () => { const a = readAmount(amt); if (a) { await recordPayment({ insurerId: v.id, amount: a, method: 'card' }); setAmt(''); } })}>{L('سجّل', 'Record')}</button></div>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <Field label={L('مطالبة شهر', 'Claim for month')}><input className="in" type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></Field>
          <button className="btn" disabled={!claims.length} onClick={() => downloadText(`claims-${v.name}-${month}.csv`, toCSV([['invoice', 'date', 'patient', 'items', 'total', 'insurer_share', 'patient_share'], ...claims.map((s) => [s.no, fmtDate(s.at), customers.find((c) => c.id === s.customerId)?.name || '', s.lines.map((l) => `${l.name} x${lineQty(l, L)}`).join(' | '), s.total, s.insurerShare || 0, s.total - (s.insurerShare || 0)])]), 'text/csv')}><Icon n="download" />{L('صدّر المطالبة', 'Export claim')}</button>
        </div>
        <div className="small"><span className="num">{claims.length}</span> {L('فاتورة', 'invoices')} · {L('المجموع على الشركة', 'Company total')} <Money v={sum} /></div>
      </>}
    </Modal>
  );
}
