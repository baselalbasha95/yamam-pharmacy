import { readAmount, typeAmount } from '../prices';
import { daySummary } from '../auto';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { db, addExpense, closeShift, currentShift, deviceId, openShift, shiftSummary, type Shift, type ShiftSummary } from '../db';
import { useSettings } from '../settings';
import { Help } from '../components/Help';
import { useAuth } from '../auth';
import { Empty, Field, Icon, Modal, Money, payLabel, useOnce } from '../components/ui';
import { fmtDate, fmtTime, isTouch } from '../util';

// Cash drawer: one open shift per device. Expected cash is computed from this device's records (db.shiftSummary).
export default function Cash() {
  const { L } = useSettings();
  const { can } = useAuth();
  const [tick, setTick] = useState(0); const [busy, once] = useOnce();
  const shift = useLiveQuery(() => currentShift().then((x) => x ?? null), [tick]);
  // re-run the summary whenever sales/payments/purchases/expenses change
  const sum = useLiveQuery(async () => { await db.sales.count(); await db.payments.count(); await db.purchases.count(); await db.expenses.count(); return shift ? shiftSummary(shift) : null; }, [shift?.id]);
  const [open, setOpen] = useState(''); const [exp, setExp] = useState(false); const [close, setClose] = useState(false); const [report, setReport] = useState<Shift | null>(null);
  const users = useLiveQuery(() => db.users.toArray(), []) || [];
  const history = useLiveQuery(() => db.shifts.orderBy('openedAt').reverse().limit(60).toArray(), []) || [];
  const visible = history.filter((h) => h.closedAt && (can('reports') || h.device === deviceId()));
  const who = (id?: string) => users.find((u) => u.id === id)?.name || '—';

  return (
    <>
      <div className="head"><h1>{L('الصندوق', 'Cash drawer')}<Help id="cash" /></h1><span className="pill"><span>{L('هالجهاز', 'This device')}</span> <span className="num">{deviceId()}</span></span></div>
      {shift === undefined ? null : !shift ? (
        <div className="card col" data-tour="cash-main">
          <h2>{L('الصندوق مسكّر', 'The drawer is closed')}</h2>
          <p className="muted" style={{ margin: 0 }}>{L('افتح الصندوق ببداية الوردية، واكتب كم في نقدي بالدرج هلق.', 'Open the drawer at the start of the shift and enter the cash in it now.')}</p>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <Field label={L('النقدي بالدرج', 'Opening cash')}><input className="in" inputMode="decimal" value={open} onChange={(e) => setOpen(typeAmount(e.target.value, open))} style={{ width: 180 }} autoFocus={!isTouch} /></Field>
            <button className="btn pri" disabled={busy} onClick={() => once(async () => { await openShift(readAmount(open) || 0); setOpen(''); setTick(tick + 1); })}>{L('افتح الصندوق', 'Open drawer')}</button>
          </div>
        </div>
      ) : (
        <>
          <div className="card col" data-tour="cash-main">
            <div className="spread"><h2>{L('الوردية الحالية', 'Current shift')}<Help id="cash.expense" /></h2><span className="small muted">{who(shift.userId)} · <span className="num">{fmtDate(shift.openedAt)} {fmtTime(shift.openedAt)}</span></span></div>
            {sum && <SummaryTable sum={sum} />}
            <div className="row">
              <button className="btn" onClick={() => setExp(true)}><Icon n="minus" />{L('مصروف من الصندوق', 'Cash expense')}</button>
              <button className="btn pri" onClick={() => setClose(true)}>{L('إغلاق الصندوق', 'Close drawer')}</button>
            </div>
          </div>
          <ExpensesToday shift={shift} />
        </>
      )}

      <div className="card col">
        <h2>{L('الورديات السابقة', 'Past shifts')}</h2>
        <div className="scroll"><table className="tbl stack"><thead><tr><th>{L('التاريخ', 'Date')}</th><th>{L('الجهاز', 'Device')}</th><th>{L('الموظف', 'Staff')}</th><th>{L('المتوقع', 'Expected')}</th><th>{L('المعدود', 'Counted')}</th><th>{L('الفرق', 'Difference')}</th></tr></thead>
          <tbody>{visible.map((h) => { const d = (h.counted || 0) - (h.expected || 0); return (
            <tr key={h.id} className="click" onClick={() => setReport(h)}>
              <td data-l={L('التاريخ', 'Date')}><span className="num">{fmtDate(h.openedAt)} {fmtTime(h.openedAt)}–{fmtTime(h.closedAt!)}</span></td>
              <td data-l={L('الجهاز', 'Device')}><span className="num">{h.device}</span></td>
              <td data-l={L('الموظف', 'Staff')}>{who(h.closedBy || h.userId)}</td>
              <td data-l={L('المتوقع', 'Expected')}><Money v={h.expected || 0} /></td>
              <td data-l={L('المعدود', 'Counted')}><Money v={h.counted || 0} /></td>
              <td data-l={L('الفرق', 'Difference')}><span className={'pill ' + (Math.abs(d) < 0.01 ? 'g' : d < 0 ? 'r' : 'a')}>{d > 0 ? '+' : ''}<Money v={d} /></span></td>
            </tr>); })}</tbody></table></div>
        {!visible.length && <Empty>{L('ما في ورديات مسكّرة لسا', 'No closed shifts yet')}</Empty>}
      </div>

      {exp && <ExpenseModal onClose={() => setExp(false)} />}
      {close && shift && sum && <CloseModal shift={shift} sum={sum} onClose={(done) => { setClose(false); if (done) { setTick(tick + 1); db.shifts.get(shift.id).then((s) => s && setReport(s)); } }} />}
      {report && <ReportModal shift={report} who={who} onClose={() => setReport(null)} />}
    </>
  );
}

function SummaryTable({ sum }: { sum: ShiftSummary }) {
  const { L } = useSettings();
  const row = (label: string, v: number, sign = '') => <tr><td>{label}</td><td style={{ textAlign: 'end' }}>{sign && v ? <span className="num">{sign}</span> : null}<Money v={v} /></td></tr>;
  return (
    <table className="tbl"><tbody>
      {row(L('رصيد الافتتاح', 'Opening cash'), sum.opening)}
      {row(L('مبيعات نقدي', 'Cash sales'), sum.cashSales, '+')}
      {row(L('تحصيل ديون نقدي', 'Debt collected in cash'), sum.collections, '+')}
      {row(L('مرتجعات نقدي', 'Cash refunds'), sum.refunds, '−')}
      {row(L('دفعات للموردين نقدي', 'Paid to suppliers in cash'), sum.supplierPaid, '−')}
      {row(L('مصاريف', 'Expenses'), sum.expenses, '−')}
      <tr><td><b>{L('المفروض بالصندوق', 'Expected in drawer')}</b></td><td style={{ textAlign: 'end', fontSize: 20, fontWeight: 800, color: 'var(--green)' }}><Money v={sum.expected} /></td></tr>
      {Object.entries(sum.walletSales).map(([m, v]) => <tr key={m} className="muted"><td>{payLabel(m, L)} ({L('مش بالدرج', 'not in drawer')})</td><td style={{ textAlign: 'end' }}><Money v={v} /></td></tr>)}
      {sum.debtSales > 0 && <tr className="muted"><td>{L('مبيعات بالدين', 'Sold on account')}</td><td style={{ textAlign: 'end' }}><Money v={sum.debtSales} /></td></tr>}
      <tr className="muted"><td>{L('عدد الفواتير', 'Invoices')}</td><td style={{ textAlign: 'end' }}><span className="num">{sum.count}</span></td></tr>
    </tbody></table>
  );
}

function ExpensesToday({ shift }: { shift: Shift }) {
  const { L } = useSettings();
  const list = useLiveQuery(() => db.expenses.where('at').aboveOrEqual(shift.openedAt).filter((e) => e.device === shift.device).toArray(), [shift.id]) || [];
  if (!list.length) return null;
  return (
    <div className="card col"><h3>{L('مصاريف هالوردية', 'Expenses this shift')}</h3>
      <table className="tbl"><tbody>{list.map((e) => <tr key={e.id}><td><span className="num small">{fmtTime(e.at)}</span></td><td>{e.reason}</td><td style={{ textAlign: 'end' }}><Money v={e.amount} /></td></tr>)}</tbody></table>
    </div>
  );
}

function ExpenseModal({ onClose }: { onClose: () => void }) {
  const { L } = useSettings();
  const [amount, setAmount] = useState(''); const [reason, setReason] = useState(''); const [busy, once] = useOnce();
  const quick = [L('كهربا/أمبير', 'Electricity'), L('مواصلات', 'Transport'), L('ضيافة', 'Hospitality'), L('تنظيف', 'Cleaning'), L('أكياس وقرطاسية', 'Bags & stationery')];
  return (
    <Modal title={L('مصروف من الصندوق', 'Cash expense')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{L('إلغاء', 'Cancel')}</button><button className="btn pri" disabled={busy || !(readAmount(amount) > 0) || !reason.trim()} onClick={() => once(async () => { await addExpense(readAmount(amount), reason.trim()); onClose(); })}>{L('سجّل', 'Record')}</button></>}>
      <div className="form">
        <Field label={L('المبلغ', 'Amount')}><input className="in" inputMode="decimal" value={amount} onChange={(e) => setAmount(typeAmount(e.target.value, amount))} autoFocus={!isTouch} /></Field>
        <Field label={L('السبب', 'Reason')}><input className="in" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </div>
      <div className="chips">{quick.map((q) => <button key={q} className="chip" onClick={() => setReason(q)}>{q}</button>)}</div>
    </Modal>
  );
}

function CloseModal({ shift, sum, onClose }: { shift: Shift; sum: ShiftSummary; onClose: (done: boolean) => void }) {
  const { L } = useSettings();
  const [counted, setCounted] = useState(''); const [notes, setNotes] = useState(''); const [busy, once] = useOnce();
  const diff = Number.isNaN(readAmount(counted)) ? null : readAmount(counted) - sum.expected;
  return (
    <Modal title={L('إغلاق الصندوق', 'Close drawer')} onClose={() => onClose(false)} footer={<><button className="btn" onClick={() => onClose(false)}>{L('إلغاء', 'Cancel')}</button><button className="btn pri" disabled={busy || diff === null} onClick={() => once(async () => { await closeShift(shift, readAmount(counted), notes); onClose(true); })}>{L('أغلق وطبّع التقرير', 'Close & show report')}</button></>}>
      <div className="spread"><span>{L('المفروض بالصندوق', 'Expected in drawer')}</span><span className="big"><Money v={sum.expected} /></span></div>
      <Field label={L('عدّ النقدي اللي بالدرج واكتبه', 'Count the cash in the drawer')}><input className="in" inputMode="decimal" value={counted} onChange={(e) => setCounted(typeAmount(e.target.value, counted))} autoFocus={!isTouch} style={{ fontSize: 22 }} /></Field>
      {diff !== null && <div className={'alert ' + (Math.abs(diff) < 0.01 ? 'g' : diff < 0 ? 'r' : '')}>{Math.abs(diff) < 0.01 ? L('مظبوط تماماً', 'Exact match') : diff < 0 ? L('ناقص', 'Short by') : L('زايد', 'Over by')} {Math.abs(diff) >= 0.01 && <Money v={Math.abs(diff)} />}</div>}
      <Field label={L('ملاحظات (سبب الفرق مثلاً)', 'Notes (e.g. reason for difference)')}><textarea className="in" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
    </Modal>
  );
}

function ReportModal({ shift, who, onClose }: { shift: Shift; who: (id?: string) => string; onClose: () => void }) {
  const { L, s } = useSettings();
  const sum = useLiveQuery(() => shiftSummary(shift), [shift.id]);
  const diff = (shift.counted || 0) - (shift.expected || 0);
  return (
    <Modal title={L('تقرير الوردية', 'Shift report')} onClose={onClose} footer={<><button className="btn" onClick={() => window.print()}><Icon n="print" />{L('طباعة', 'Print')}</button><button className="btn pri" onClick={onClose}>{L('تم', 'Done')}</button></>}>
      <div className="print-area col" style={{ gap: 6 }}>
        <div style={{ textAlign: 'center' }}><b style={{ fontSize: 18 }}>{s.pharmacyName}</b><div className="small">{L('تقرير إغلاق الصندوق', 'Drawer closing report')}</div></div>
        <div className="small"><span>{L('الجهاز', 'Device')}: <span className="num">{shift.device}</span></span> · {L('فتح', 'Opened')}: {who(shift.userId)} <span className="num">{fmtDate(shift.openedAt)} {fmtTime(shift.openedAt)}</span></div>
        {shift.closedAt && <div className="small">{L('سكّر', 'Closed')}: {who(shift.closedBy)} <span className="num">{fmtDate(shift.closedAt)} {fmtTime(shift.closedAt)}</span></div>}
        {sum && <SummaryTable sum={sum} />}
        {shift.closedAt && <>
          <div className="spread"><span>{L('المعدود', 'Counted')}</span><Money v={shift.counted || 0} /></div>
          <div className="spread" style={{ fontWeight: 800 }}><span>{L('الفرق', 'Difference')}</span><span>{diff > 0 ? '+' : ''}<Money v={diff} /></span></div>
          {shift.notes && <div className="small">{shift.notes}</div>}
        </>}
      </div>
      {shift.closedAt && <DaySummary shift={shift} />}
    </Modal>
  );
}

/** End-of-day summary written by itself when the drawer is closed (numbers from the data; the AI only adds a short note), ready for WhatsApp. */
function DaySummary({ shift }: { shift: Shift }) {
  const { L, s } = useSettings();
  const { can } = useAuth();
  const [text, setText] = useState(''); const [busy, setBusy] = useState(true);
  useEffect(() => { let on = true; daySummary(s, L, can('profit'), { counted: shift.counted, expected: shift.expected }).then((t) => { if (on) { setText(t); setBusy(false); } }); return () => { on = false; }; }, [shift.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="card col" style={{ gap: 8 }} data-tour="day-summary">
      <b>{L('ملخص اليوم', 'Today in short')}</b>
      {busy ? <span className="spin" /> : <div className="small" style={{ whiteSpace: 'pre-wrap', lineHeight: 1.8 }}>{text}</div>}
      {!busy && <div className="row" style={{ gap: 6 }}>
        <a className="btn sm pri" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(text)}`}>{L('ابعتيه واتساب', 'Send on WhatsApp')}</a>
        <button className="btn sm" onClick={() => navigator.clipboard?.writeText(text)}>{L('انسخ', 'Copy')}</button>
      </div>}
    </div>
  );
}
