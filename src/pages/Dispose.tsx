// "Disposal paper" (v0.43, note #35): expired medicines are ready on it, broken or damaged ones are added, and it is printed with the loss.
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { commitDisposal, db, type Adjust, type Batch, type DisposeLine, type DisposeReason, type Item } from '../db';
import { REASONS } from '../dispose';
import { useSettings } from '../settings';
import { useAuth } from '../auth';
import { Empty, Field, Icon, Modal, Money, Qty, QtyInput, useOnce } from '../components/ui';
import { Help } from '../components/Help';
import { differ } from '../parts';
import { fmtDate, fullName, matches, today } from '../util';

interface Row { b: Batch; i?: Item; qty: number; reason: DisposeReason }
type LL = (a: string, e: string) => string;
const day = (d: string, L: LL) => (d >= '9999' ? L('بلا تاريخ', 'no date') : d);

export default function Dispose({ inside }: { /** a tab of the medicines page */ inside?: boolean }) {
  const { L } = useSettings(); const { can } = useAuth(); const money = can('profit'); // what it cost
  const d = useLiveQuery(async () => {
    const [items, batches, papers, users] = await Promise.all([db.items.orderBy('name').toArray(), db.batches.filter((b) => b.qty > 0).toArray(), db.adjusts.filter((a) => !!a.doc).toArray(), db.users.toArray()]);
    const docs = new Map<string, Adjust[]>(); for (const a of papers) docs.set(a.doc!, [...(docs.get(a.doc!) || []), a]);
    return { im: new Map(items.map((i) => [i.id, i])), items, batches: batches.sort((a, b) => a.expiry.localeCompare(b.expiry)), bm: new Map(batches.map((b) => [b.id, b])), docs: [...docs].sort((a, b) => b[1][0].at - a[1][0].at), users };
  }, []);
  const [off, setOff] = useState<Set<string>>(new Set()); const [qty, setQty] = useState<Record<string, number>>({}); const [more, setMore] = useState<{ batchId: string; reason: DisposeReason }[]>([]);
  const [q, setQ] = useState(''); const [note, setNote] = useState(''); const [show, setShow] = useState<string | null>(null); const [all, setAll] = useState(false); const [busy, once] = useOnce();
  if (!d) return null;
  const old = d.batches.filter((b) => b.expiry < today()), line = (b: Batch, reason: DisposeReason, dflt: number): Row => ({ b, i: d.im.get(b.itemId), qty: qty[b.id] ?? dflt, reason });
  const added = more.flatMap((m) => { const b = d.bm.get(m.batchId); return b ? [line(b, m.reason, Math.min(1, b.qty))] : []; });
  const ready = old.map((b) => line(b, 'expired', b.qty)), rows = [...added, ...ready.filter((r) => !off.has(r.b.id))];
  const bad = rows.filter((r) => !(r.qty > 0) || (r.qty > r.b.qty && differ(r.qty, r.b.qty))), sum = rows.reduce((n, r) => n + (r.qty > 0 ? r.qty * r.b.cost : 0), 0);
  const fresh = d.batches.filter((b) => b.expiry >= today() && !more.some((m) => m.batchId === b.id)), found = q.trim() ? d.items.filter((i) => matches(q, i.name, i.nameEn, i.generic, i.barcode) && fresh.some((b) => b.itemId === i.id)).slice(0, 6) : [];
  const pick = (i: Item) => { const b = fresh.find((x) => x.itemId === i.id); if (b) { setMore([{ batchId: b.id, reason: 'broken' }, ...more]); setQ(''); } };
  const swap = (from: string, p: Partial<{ batchId: string; reason: DisposeReason }>) => setMore(more.map((m) => (m.batchId === from ? { ...m, ...p } : m)));
  const save = () => once(async () => {
    if (!confirm(L(`رح يطلع ${rows.length} سطر من المخزون نهائياً. متأكدة؟`, `${rows.length} lines leave the stock for good. Are you sure?`))) return;
    try {
      const id = await commitDisposal(rows.map((r): DisposeLine => ({ batchId: r.b.id, qty: r.qty, reason: r.reason })), note.trim() || undefined);
      setMore([]); setQty({}); setNote(''); setOff(new Set()); setShow(id);
    } catch { alert(L('ما انحفظت: المخزون تغيّر بهالوقت. راجعي الكميات وجرّبي من جديد.', 'Not saved: the stock changed meanwhile. Check the quantities and try again.')); }
  });
  const card = (r: Row, mine: boolean) => { const on = mine || !off.has(r.b.id); return (
    <div key={r.b.id} className={'disp-row' + (on ? '' : ' off')} data-batch={r.b.id}>
      {mine ? <button className="btn sm ghost danger" aria-label={L('شيل', 'Remove')} onClick={() => setMore(more.filter((m) => m.batchId !== r.b.id))}><Icon n="x" /></button> : <input type="checkbox" checked={on} aria-label={r.i ? fullName(r.i) : ''} onChange={() => { const n = new Set(off); if (on) n.add(r.b.id); else n.delete(r.b.id); setOff(n); }} />}
      <div className="disp-t"><b>{r.i ? fullName(r.i) : L('صنف محذوف', 'Deleted item')}</b>
        {mine ? <span className="row" style={{ gap: 6 }}>
          <select className="in" value={r.b.id} aria-label={L('الصلاحية', 'Expiry')} onChange={(e) => swap(r.b.id, { batchId: e.target.value })}>{[r.b, ...fresh.filter((b) => b.itemId === r.b.itemId)].map((b) => <option key={b.id} value={b.id}>{day(b.expiry, L)}{b.batchNo ? ` · ${b.batchNo}` : ''}</option>)}</select>
          <select className="in" value={r.reason} aria-label={L('السبب', 'Reason')} onChange={(e) => swap(r.b.id, { reason: e.target.value as DisposeReason })}>{(Object.keys(REASONS) as DisposeReason[]).filter((k) => k !== 'expired').map((k) => <option key={k} value={k}>{L(...REASONS[k])}</option>)}</select></span>
          : <span className="small muted">{L('انتهى', 'Expired')} <span className="num">{r.b.expiry}</span>{r.b.batchNo && <> · <span className="num">{r.b.batchNo}</span></>}</span>}
        <span className="small muted">{L('بالمخزون', 'In stock')} <Qty v={r.b.qty} i={r.i} /></span></div>
      {on && <div className="disp-q"><QtyInput value={r.qty} onValue={(n) => setQty({ ...qty, [r.b.id]: n })} i={r.i} width={64} />{bad.includes(r) ? <span className="pill r">{L('الكمية مش صحيحة', 'Check the quantity')}</span> : money && <b><Money v={r.qty * r.b.cost} /></b>}</div>}
    </div>); };
  return (
    <>
      {!inside && <div className="head"><h1>{L('إتلاف أدوية', 'Dispose of medicines')}<Help id="dispose" /></h1></div>}
      <div className="card col" data-tour="dispose-new" style={{ gap: 12 }}>
        <h2>{L('ورقة إتلاف جديدة', 'New disposal paper')}{inside && <Help id="dispose" />}</h2>
        <Field label={L('في شي انكسر أو تلف؟ ضيفيه', 'Something broken or damaged? Add it')}><input className="in" data-tour="dispose-add" placeholder={L('اسم الدوا أو الباركود…', 'Medicine name or barcode…')} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && found.length === 1) pick(found[0]); }} /></Field>
        {found.length > 0 && <div className="pin-list">{found.map((i) => <button key={i.id} onClick={() => pick(i)}><span>{fullName(i)}</span><Icon n="plus" /></button>)}</div>}
        {q.trim() && !found.length && <span className="small muted">{L('ما في دوا صالح بهالاسم بالمخزون. المنتهي جاهز تحت لحالو.', 'No valid stock with that name. Expired ones are already listed below.')}</span>}
        {added.map((r) => card(r, true))}
        <div className="col" data-tour="dispose-expired" style={{ gap: 0 }}>
          <div className="spread"><b>{L('منتهي الصلاحية', 'Expired')} (<span className="num">{ready.length}</span>)</b>{ready.length > 1 && <button className="btn sm" onClick={() => setOff(off.size ? new Set() : new Set(ready.map((r) => r.b.id)))}>{off.size ? L('علّمي الكل', 'Tick all') : L('شيلي العلامات', 'Untick all')}</button>}</div>
          {ready.map((r) => card(r, false))}
          {!ready.length && <Empty>{L('ما في أدوية منتهية بالمخزون.', 'Nothing expired in stock.')}</Empty>}
        </div>
        {rows.length > 0 && <>
          <Field label={L('ملاحظة (اختياري)', 'Note (optional)')}><input className="in" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <div className="spread"><span className="muted"><span className="num">{rows.length}</span> {L('سطر', 'lines')}</span>{money && <span>{L('الخسارة بالكلفة', 'Loss at cost')} <b className="big"><Money v={sum} /></b></span>}</div>
          <button className="btn pri" data-tour="dispose-save" disabled={busy || bad.length > 0} onClick={save}>{L('أتلفي وطلّعيها من المخزون', 'Dispose and take out of stock')}</button></>}
      </div>
      <div className="card col" data-tour="dispose-papers" style={{ gap: 8 }}>
        <h2>{L('الأوراق السابقة', 'Earlier papers')}</h2>
        {d.docs.slice(0, all ? undefined : 15).map(([id, a]) => <button key={id} className="disp-doc" data-doc={id} onClick={() => setShow(id)}><span><b>{L('ورقة', 'Paper')} <span className="num">{a[0].docNo}</span></b><span className="small muted num">{fmtDate(a[0].at)}</span></span><span className="small muted">{a.length} {L('سطر', 'lines')}</span>{money && <Money v={a.reduce((n, x) => n - x.delta * (x.cost || 0), 0)} />}</button>)}
        {!all && d.docs.length > 15 && <button className="btn sm" onClick={() => setAll(true)}>{L('عرض الكل', 'Show all')}</button>}
        {!d.docs.length && <Empty>{L('لسا ما في أوراق.', 'No papers yet.')}</Empty>}
      </div>
      {show && <Paper id={show} money={money} onClose={() => setShow(null)} />}
    </>
  );
}

function Paper({ id, money, onClose }: { id: string; money: boolean; onClose: () => void }) {
  const { L, s } = useSettings();
  const d = useLiveQuery(async () => {
    const rows = await db.adjusts.filter((a) => a.doc === id).toArray(); if (!rows.length) return null;
    const [items, batches, user] = await Promise.all([db.items.bulkGet(rows.map((r) => r.itemId)), db.batches.bulkGet(rows.map((r) => r.batchId || '')), rows[0].userId ? db.users.get(rows[0].userId) : undefined]);
    return { rows: rows.map((r, k) => ({ r, i: items[k], b: batches[k] })), user: user?.name };
  }, [id]);
  if (!d) return null;
  const a = d.rows[0].r, sum = d.rows.reduce((n, x) => n - x.r.delta * (x.r.cost || 0), 0), free = d.rows.some((x) => !x.r.cost);
  const body = <div className="disp-paper">
    <div className="spread"><b style={{ fontSize: 18 }}>{s.pharmacyName}</b><span className="num">{fmtDate(a.at)}</span></div>
    <div style={{ margin: '4px 0 10px' }}>{L('ورقة إتلاف أدوية رقم', 'Medicine disposal paper no.')} <b className="num">{a.docNo}</b></div>
    <table><thead><tr><th>{L('الدوا', 'Medicine')}</th><th>{L('الصلاحية', 'Expiry')}</th><th>{L('الكمية', 'Qty')}</th><th>{L('السبب', 'Reason')}</th>{money && <th>{L('القيمة', 'Value')}</th>}</tr></thead>
      <tbody>{d.rows.map(({ r, i, b }) => <tr key={r.id}><td><b>{i ? fullName(i) : L('صنف محذوف', 'Deleted item')}</b>{b?.batchNo && <div><span className="num">{b.batchNo}</span></div>}</td><td><span className="num">{b ? day(b.expiry, L) : '—'}</span></td><td><Qty v={-r.delta} i={i} /></td><td>{r.reason in REASONS ? L(...REASONS[r.reason as DisposeReason]) : r.reason}</td>{money && <td><Money v={-r.delta * (r.cost || 0)} /></td>}</tr>)}</tbody>
      {money && <tfoot><tr><td colSpan={4}><b>{L('المجموع بالكلفة', 'Total at cost')}</b></td><td><b><Money v={sum} /></b></td></tr></tfoot>}</table>
    {money && free && <div className="small">{L('في سطر بلا كلفة مسجّلة، فالمجموع أقل من الحقيقي.', 'A line has no recorded cost, so the total is lower than the real one.')}</div>}
    {a.note && <div style={{ marginTop: 8 }}>{L('ملاحظة', 'Note')}: {a.note}</div>}
    <div className="spread" style={{ marginTop: 22 }}><span>{L('الموظف', 'Staff')}: {d.user || '—'}</span><span>{L('التوقيع', 'Signature')}: ……………………</span></div>
  </div>;
  return <Modal title={L('ورقة إتلاف', 'Disposal paper') + ' ' + a.docNo} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{L('إغلاق', 'Close')}</button><button className="btn pri" data-tour="dispose-print" onClick={() => window.print()}><Icon n="print" />{L('اطبعي', 'Print')}</button></>}><div className="print-area wide">{body}</div></Modal>;
}
