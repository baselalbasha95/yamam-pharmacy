import { DocLink } from '../components/DocLink';
// Exchanges with suppliers (تبديلات المستودع): give stock (usually near expiry) to a supplier, then record what comes back:
// the same item with a later date, or another item, in one or more deliveries. Stock moves go through db.ts
// (sendExchange / receiveExchange); closing can put the value difference on the supplier's balance.
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { db, sendExchange, receiveExchange, exchangeValues, type Exchange, type ExLine, type Purchase, type Supplier } from '../db';
import { useSettings } from '../settings';
import { Help } from '../components/Help';
import { Empty, Field, Icon, Modal, Money, AmountInput, Qty, useOnce } from '../components/ui';
import { addDays, fmtDate, norm, today } from '../util';
import { waNumber } from './Customers';

export default function ExchangesTab({ suppliers }: { suppliers: Supplier[] }) {
  const { L } = useSettings();
  const all = useLiveQuery(() => db.exchanges.orderBy('at').reverse().toArray(), []) || [];
  const [show, setShow] = useState<'open' | 'closed' | 'return'>('open');
  const [add, setAdd] = useState(false);
  const [recv, setRecv] = useState<Exchange | null>(null);
  const kindOf = (e: Exchange) => (e.kind === 'return' ? 'return' : e.status);
  const list = all.filter((e) => kindOf(e) === show);
  const supName = (id: string) => suppliers.find((x) => x.id === id)?.name || '—';
  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="spread">
        <div className="chips" data-tour="ex-filter">
          {([['open', L('تبديلات عند المستودع', 'Exchanges with supplier')], ['closed', L('تبديلات خلصت', 'Finished exchanges')], ['return', L('مرتجعات', 'Returns')]] as const).map(([k, t]) => <button key={k} className={'chip' + (show === k ? ' on' : '')} onClick={() => setShow(k)}>{t} <span className="num">{all.filter((e) => kindOf(e) === k).length}</span></button>)}
        </div>
        <button className="btn pri" data-tour="ex-new" onClick={() => setAdd(true)}><Icon n="plus" />{L('تبديل جديد', 'New exchange')}</button>
      </div>
      <div className="small muted">{L('لترجّعي أو تبدّلي من فاتورة معيّنة: افتحي الفاتورة من تبويب "فواتير الشراء". ', 'To return or exchange from a specific invoice, open it from the "Purchase invoices" tab. ')}{L('عطيتي المستودع أدوية ليبدّلك ياها؟ سجّليها هون، وبتطلع من المخزون. ولما يرجّعلك البدل (نفس الدوا بتاريخ أبعد أو دوا تاني) سجّليه بـ "استلام البدل".', 'Gave stock to a supplier to exchange? Record it here; it leaves your stock. When the replacement comes back (same item with a later date, or another item), use "Receive replacement".')}<Help id="suppliers.exchange" /></div>
      {list.map((e) => <ExchangeCard key={e.id} e={e} sup={suppliers.find((x) => x.id === e.supplierId)} supName={supName(e.supplierId)} onReceive={() => setRecv(e)} />)}
      {!list.length && <div className="card"><Empty>{show === 'open' ? L('ما في تبديلات عند المستودعات هلق.', 'No open exchanges.') : show === 'return' ? L('ما في مرتجعات لسا.', 'No returns yet.') : L('ما في تبديلات مخلصة لسا.', 'No finished exchanges yet.')}</Empty></div>}
      {add && <NewExchange suppliers={suppliers} onClose={() => setAdd(false)} />}
      {recv && <ReceiveExchange e={recv} supName={supName(recv.supplierId)} onClose={() => setRecv(null)} />}
    </div>
  );
}

function Lines({ ls, L }: { ls: ExLine[]; L: (a: string, e: string) => string }) {
  return <div className="col" style={{ gap: 2 }}>{ls.map((l, i) => <div key={i} className="small"><b className="num">{l.qty}</b> × {l.name} <span className="muted">· {L('انتهاء', 'exp.')} <span className="num">{l.expiry === '9999-12-31' ? '—' : l.expiry}</span>{l.at ? <> · <span className="num">{fmtDate(l.at)}</span></> : null}</span></div>)}</div>;
}

function ExchangeCard({ e, sup, supName, onReceive }: { e: Exchange; sup?: Supplier; supName: string; onReceive: () => void }) {
  const { L, s } = useSettings();
  const v = exchangeValues(e);
  const diff = v.out - v.back;
  const inv = useLiveQuery(() => (e.purchaseId ? db.purchases.get(e.purchaseId) : undefined), [e.purchaseId]);
  const ret = e.kind === 'return';
  const msg = encodeURIComponent(`${e.kind === 'return' ? L('مرتجع من', 'Return from') : L('تبديل من', 'Exchange from')} ${s.pharmacyName} (${fmtDate(e.at)}):\n` + e.out.map((l) => `- ${l.qty} × ${l.name} (${L('انتهاء', 'exp.')} ${l.expiry})`).join('\n') + (e.back.length ? `\n${L('رجع لهلق', 'Returned so far')}:\n` + e.back.map((l) => `- ${l.qty} × ${l.name}`).join('\n') : ''));
  return (
    <div className="card col" style={{ gap: 8 }} data-tour="ex-card">
      <div className="spread"><b>{supName}</b><span className="row" style={{ gap: 6 }}>{inv && <span className="small muted">{L('فاتورة', 'Invoice')} <span className="num">{inv.invoiceNo || fmtDate(inv.at)}</span></span>}<span className={'pill ' + (ret ? '' : e.status === 'open' ? 'a' : 'g')}>{ret ? L('مرتجع', 'Return') : e.status === 'open' ? L('عند المستودع', 'With supplier') : L('خلص', 'Finished')}</span><span className="small muted num">{fmtDate(e.at)}</span></span></div>
      <div className="grid2" style={{ gap: 10 }}>
        <div className="col" style={{ gap: 4 }}><span className="small muted">{ret ? L('رجّعنالو', 'Sent back') : L('عطيناه', 'We gave')} · <Money v={v.out} /></span><Lines ls={e.out} L={L} /></div>
        {!ret && <div className="col" style={{ gap: 4 }}><span className="small muted">{L('رجّعلنا', 'Came back')} · <Money v={v.back} /></span>{e.back.length ? <Lines ls={e.back} L={L} /> : <span className="small muted">{L('لسا ما رجّع شي', 'Nothing yet')}</span>}</div>}
      </div>
      {e.note && <div className="small">{e.note}</div>}
      {e.status === 'closed' && e.settled ? <div className="small" style={{ color: 'var(--green)' }}>{ret ? L('انقصت من اللي علينا للمورد:', 'Taken off what we owe the supplier:') : L('الفرق انحسب على حساب المورد:', 'Difference put on the supplier balance:')} <Money v={Math.abs(e.settled)} /></div> : null}
      {e.status === 'open' && Math.abs(diff) > 0.005 && e.back.length > 0 && <div className="small muted">{diff > 0 ? L('باقيلنا عندو بقيمة', 'He still owes us goods worth') : L('رجّعلنا أكتر بقيمة', 'He returned more, worth')} <Money v={Math.abs(diff)} /></div>}
      <div className="row" style={{ gap: 8 }}>
        {e.status === 'open' && <button className="btn sm pri" data-tour="ex-receive" onClick={onReceive}>{L('استلام البدل', 'Receive replacement')}</button>}
        {sup?.phone && <a className="btn sm" target="_blank" rel="noreferrer" href={`https://wa.me/${waNumber(sup.phone)}?text=${msg}`}>{L('ابعتلو القائمة واتساب', 'Send him the list on WhatsApp')}</a>}
      </div>
    </div>
  );
}

function NewExchange({ suppliers, onClose }: { suppliers: Supplier[]; onClose: () => void }) {
  const { L, s } = useSettings();
  const [sup, setSup] = useState(''); const [q, setQ] = useState(''); const [note, setNote] = useState('');
  const [qty, setQty] = useState<Record<string, number>>({}); const [err, setErr] = useState(''); const [busy, once] = useOnce();
  const rows = useLiveQuery(async () => {
    const [bs, items] = await Promise.all([db.batches.toArray(), db.items.toArray()]);
    const im = new Map(items.map((i) => [i.id, i]));
    return bs.filter((b) => b.qty > 0 && im.has(b.itemId)).map((b) => ({ b, i: im.get(b.itemId)! })).sort((a, c) => a.b.expiry.localeCompare(c.b.expiry));
  }, []) || [];
  const warn = addDays(today(), s.expiryWarnDays);
  const shown = useMemo(() => { const n = norm(q); return n ? rows.filter((r) => norm(`${r.i.name} ${r.i.nameEn || ''} ${r.i.generic || ''} ${r.i.barcode || ''} ${r.b.batchNo || ''}`).includes(n)) : rows; }, [rows, q]);
  const chosen = rows.filter((r) => (qty[r.b.id] || 0) > 0);
  const value = chosen.reduce((a, r) => a + (qty[r.b.id] || 0) * r.b.cost, 0);
  async function save() {
    if (!sup) { setErr(L('اختاري المستودع', 'Choose the supplier')); return; }
    if (!chosen.length) { setErr(L('حطي كمية لدوا واحد عالأقل', 'Enter a quantity for at least one item')); return; }
    try { await sendExchange(sup, chosen.map((r) => ({ batchId: r.b.id, qty: qty[r.b.id] })), note.trim()); onClose(); }
    catch (e) { setErr((e as Error).message); }
  }
  return (
    <Modal title={L('تبديل جديد مع مستودع', 'New exchange with a supplier')} onClose={onClose} footer={<><span className="small muted">{L('القيمة بالكلفة', 'Value at cost')}: <Money v={value} /></span><button className="btn pri" disabled={busy} onClick={() => once(save)}>{L('سجّل اللي عطيتو', 'Record what I gave')}</button></>}>
      <div className="form">
        <Field label={L('المستودع', 'Supplier')}><select className="in" value={sup} onChange={(e) => setSup(e.target.value)}><option value="">{L('اختاري', 'Choose')}</option>{suppliers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
        <Field label={L('دوّري', 'Search')}><input className="in" value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('اسم، باركود، رقم دفعة', 'Name, barcode, batch no.')} /></Field>
      </div>
      <div className="small muted">{L('الدفعات مرتّبة من الأقرب انتهاءً. اكتبي الكمية اللي عطيتيها جنب كل وحدة.', 'Batches sorted by nearest expiry. Enter the quantity you gave next to each.')}</div>
      <div className="scroll" style={{ maxHeight: '46vh' }}>
        <table className="tbl stack"><thead><tr><th>{L('الدوا', 'Item')}</th><th>{L('الانتهاء', 'Expiry')}</th><th>{L('عندك', 'In stock')}</th><th>{L('عطيتو', 'Gave')}</th></tr></thead>
          <tbody>{shown.slice(0, 200).map(({ b, i }) => (
            <tr key={b.id}>
              <td data-l={L('الدوا', 'Item')}><b>{i.name}</b> <span className="small muted">{i.strength}{b.batchNo ? ` · ${b.batchNo}` : ''}</span></td>
              <td data-l={L('الانتهاء', 'Expiry')}><span className={'pill ' + (b.expiry < today() ? 'r' : b.expiry <= warn ? 'a' : '')}><span className="num">{b.expiry === '9999-12-31' ? '—' : b.expiry}</span></span></td>
              <td data-l={L('عندك', 'In stock')}><Qty v={b.qty} i={i} /></td>
              <td data-l={L('عطيتو', 'Gave')}><AmountInput int style={{ width: 80 }} value={qty[b.id] || 0} onValue={(t) => { const n = Math.max(0, Math.min(Math.floor(b.qty + 1e-4), t)); setQty({ ...qty, [b.id]: n }); setErr(''); }} aria-label={L('الكمية', 'Quantity')} /></td>
            </tr>))}</tbody></table>
        {!shown.length && <Empty>{L('ما في دفعات بالمخزون', 'No batches in stock')}</Empty>}
      </div>
      <Field label={L('ملاحظة (اختياري)', 'Note (optional)')} wide><input className="in" value={note} onChange={(e) => setNote(e.target.value)} placeholder={L('متلاً: وعد يرجّعها بعد أسبوعين', 'e.g. promised to return them in two weeks')} /></Field>
      {err && <div className="alert r">{err}</div>}
    </Modal>
  );
}

type RLine = { itemId: string; name: string; qty: number; cost: number; expiry: string; batchNo: string };

function ReceiveExchange({ e, supName, onClose }: { e: Exchange; supName: string; onClose: () => void }) {
  const { L } = useSettings();
  const items = useLiveQuery(() => db.items.toArray(), []) || [];
  // start with what is still missing: each given line minus what already came back of the same item
  const [lines, setLines] = useState<RLine[]>(() => e.out.map((o) => {
    const got = e.back.filter((b) => b.itemId === o.itemId).reduce((a, b) => a + b.qty, 0);
    return { itemId: o.itemId, name: o.name, qty: Math.max(0, o.qty - got), cost: o.cost, expiry: '', batchNo: '' };
  }).filter((l) => l.qty > 0));
  const [close, setClose] = useState(true); const [settle, setSettle] = useState(false); const [err, setErr] = useState(''); const [busy, once] = useOnce();
  const label = (i: { name: string; strength?: string }) => [i.name, i.strength].filter(Boolean).join(' ');
  const set = (k: number, p: Partial<RLine>) => setLines(lines.map((l, i) => (i === k ? { ...l, ...p } : l)));
  const v = exchangeValues(e);
  const backAfter = v.back + lines.reduce((a, l) => a + l.qty * l.cost, 0);
  const diff = v.out - backAfter;
  async function save() {
    const use = lines.filter((l) => l.qty > 0);
    if (use.some((l) => !l.itemId)) { setErr(L('في سطر ما اخترتي دواه من القائمة', 'A line has no item chosen from the list')); return; }
    if (use.some((l) => !l.expiry)) { setErr(L('اكتبي تاريخ الانتهاء الجديد لكل سطر', 'Enter the new expiry date for each line')); return; }
    if (!use.length && !close) { setErr(L('ما في شي لتسجّليه', 'Nothing to record')); return; }
    try { await receiveExchange(e.id, use.map((l) => ({ itemId: l.itemId, name: l.name, qty: l.qty, cost: l.cost, expiry: l.expiry, batchNo: l.batchNo || undefined })), close, close && settle); onClose(); }
    catch (x) { setErr((x as Error).message); }
  }
  return (
    <Modal title={L('استلام البدل من', 'Replacement from') + ' ' + supName} onClose={onClose} footer={<button className="btn pri" disabled={busy} onClick={() => once(save)}>{L('سجّل', 'Record')}</button>}>
      <div className="small muted">{L('غيّري الدوا إذا بدّلك بصنف تاني، واكتبي تاريخ الانتهاء الجديد والكمية اللي وصلت. إذا وصل جزء بس، سجّليه وشيلي علامة "خلص التبديل".', 'Change the item if he replaced it with another one, and enter the new expiry and quantity. If only part arrived, record it and untick "finished".')}</div>
      <datalist id="ex-items">{items.map((i) => <option key={i.id} value={label(i)} />)}</datalist>
      {lines.map((l, k) => (
        <div key={k} className="card col" style={{ gap: 8 }}>
          <div className="row" style={{ gap: 8, alignItems: 'flex-end' }}>
            <Field label={L('الدوا', 'Item')}><input className="in" list="ex-items" value={l.name} onChange={(ev) => { const it = items.find((i) => label(i) === ev.target.value); set(k, { name: ev.target.value, itemId: it?.id || '' }); }} style={!l.itemId ? { borderColor: 'var(--red)' } : undefined} /></Field>
            <button className="btn sm ghost danger" onClick={() => setLines(lines.filter((_, i) => i !== k))} aria-label={L('شيل السطر', 'Remove line')}>✕</button>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <Field label={L('الكمية', 'Qty')}><AmountInput int style={{ width: 80 }} value={l.qty || 0} onValue={(n) => set(k, { qty: Math.max(0, n) })} /></Field>
            <Field label={L('الانتهاء الجديد', 'New expiry')}><input className="in" type="date" value={l.expiry} onChange={(ev) => set(k, { expiry: ev.target.value })} /></Field>
            <Field label={L('الكلفة للواحدة', 'Unit cost')}><AmountInput style={{ width: 110 }} value={l.cost || 0} onValue={(n) => set(k, { cost: n })} /></Field>
            <Field label={L('رقم الدفعة', 'Batch no.')}><input className="in" style={{ width: 110 }} value={l.batchNo} onChange={(ev) => set(k, { batchNo: ev.target.value })} /></Field>
          </div>
        </div>))}
      <button className="btn sm" onClick={() => setLines([...lines, { itemId: '', name: '', qty: 1, cost: 0, expiry: '', batchNo: '' }])}><Icon n="plus" />{L('صنف تاني', 'Another item')}</button>
      <label className="row" style={{ gap: 8 }}><input type="checkbox" checked={close} onChange={(ev) => setClose(ev.target.checked)} />{L('خلص التبديل (ما رح يرجع شي تاني)', 'Exchange finished (nothing more will come back)')}</label>
      {close && Math.abs(diff) > 0.005 && <label className="row" style={{ gap: 8, alignItems: 'flex-start' }}><input type="checkbox" checked={settle} onChange={(ev) => setSettle(ev.target.checked)} />
        <span>{diff > 0 ? L('رجّعلنا أقل بقيمة', 'He returned less, worth') : L('رجّعلنا أكتر بقيمة', 'He returned more, worth')} <Money v={Math.abs(diff)} />. {diff > 0 ? L('انقصها من اللي علينا إلو (حساب المورد).', 'Take it off what we owe him (supplier balance).') : L('زيدها على اللي علينا إلو (حساب المورد).', 'Add it to what we owe him (supplier balance).')}</span></label>}
      {err && <div className="alert r">{err}</div>}
    </Modal>
  );
}

/** A purchase invoice exactly as it was received (lines, photo), with return / exchange of the whole invoice or some lines. */
export function PurchaseDetail({ p, supName, onClose }: { p: Purchase; supName: string; onClose: () => void }) {
  const { L } = useSettings();
  const data = useLiveQuery(async () => {
    const [bs, exs] = await Promise.all([db.batches.where('itemId').anyOf(p.lines.map((l) => l.itemId)).toArray(), db.exchanges.toArray()]);
    return { items: new Map((await db.items.bulkGet(p.lines.map((l) => l.itemId))).flatMap((i) => (i ? [[i.id, i] as const] : []))), bs: bs.filter((b) => b.purchaseId === p.id), exs: exs.filter((e) => e.purchaseId === p.id).sort((a, b) => b.at - a.at) };
  }, [p.id]);
  const [pick, setPick] = useState<Record<number, number>>({});
  const [note, setNote] = useState(''); const [err, setErr] = useState(''); const [busy, once] = useOnce(); const [img, setImg] = useState(false);
  // the batch each invoice line created (same item, same expiry, from this invoice)
  const batchOf = (k: number) => { const l = p.lines[k]; const own = (data?.bs || []).filter((b) => b.itemId === l.itemId); return own.find((b) => b.expiry === l.expiry && (b.batchNo || '') === (l.batchNo || '')) || own.find((b) => b.expiry === l.expiry) || own[0]; };
  const left = (k: number) => Math.max(0, batchOf(k)?.qty || 0), whole = (k: number) => Math.floor(left(k) + 1e-4); // the supplier takes full boxes only
  const chosen = p.lines.map((_, k) => k).filter((k) => (pick[k] || 0) > 0);
  const value = chosen.reduce((a, k) => a + (pick[k] || 0) * p.lines[k].cost, 0);
  const all = () => setPick(Object.fromEntries(p.lines.map((_, k) => [k, whole(k)])));
  async function go(kind: 'return' | 'exchange') {
    if (!p.supplierId) { setErr(L('هالفاتورة ما إلها مورد محدد', 'This invoice has no supplier')); return; }
    if (!chosen.length) { setErr(L('اختاري الأدوية والكمية أول', 'Choose items and quantities first')); return; }
    const msg = kind === 'return' ? L('ترجّعي هالأدوية للمورد؟ بتطلع من المخزون وبتنقص قيمتها من اللي علينا إلو.', 'Return these to the supplier? They leave stock and their value comes off what we owe.') : L('تعطي هالأدوية للمورد ليبدّلها؟ بتطلع من المخزون لحد ما يرجّع البدل.', 'Give these to the supplier to exchange? They leave stock until the replacement comes.');
    if (!confirm(msg)) return;
    try { await sendExchange(p.supplierId, chosen.map((k) => ({ batchId: batchOf(k)!.id, qty: pick[k] })), note.trim(), { kind, purchaseId: p.id }); setPick({}); setNote(''); setErr(''); }
    catch (e) { setErr((e as Error).message); }
  }
  return (
    <Modal title={L('فاتورة شراء', 'Purchase invoice') + (p.invoiceNo ? ' ' + p.invoiceNo : '')} onClose={onClose} footer={<><span className="small muted">{L('المختار', 'Selected')}: <Money v={value} /></span><button className="btn" disabled={busy} data-tour="pur-exchange" onClick={() => once(() => go('exchange'))}>{L('تبديل المختار', 'Exchange selected')}</button><button className="btn pri" disabled={busy} data-tour="pur-return" onClick={() => once(() => go('return'))}>{L('ترجيع المختار', 'Return selected')}</button></>}>
      <div className="spread"><span><b>{supName}</b> · <span className="num">{fmtDate(p.at)}</span></span><span className="small muted">{L('المجموع', 'Total')} <Money v={p.total} /> · {L('مدفوع', 'Paid')} <Money v={p.paid} /></span></div>
      {p.docId && <DocLink id={p.docId} label={L('الملف الأصلي للفاتورة', 'Original invoice file')} />}
      {p.image && <div>{img ? <img src={p.image} alt={L('صورة الفاتورة', 'Invoice photo')} style={{ maxWidth: '100%', borderRadius: 10 }} onClick={() => setImg(false)} /> : <button className="btn sm" onClick={() => setImg(true)}>{L('شوفي صورة الفاتورة', 'View invoice photo')}</button>}</div>}
      <div className="row spread"><span className="small muted">{L('هاد اللي انسجّل من الفاتورة بالزبط. اختاري شو بدك ترجّعي أو تبدّلي.', 'This is exactly what was recorded from the invoice. Choose what to return or exchange.')}<Help id="suppliers.exchange" /></span><button className="btn sm ghost" data-tour="pur-all" onClick={all}>{L('كل الفاتورة', 'Whole invoice')}</button></div>
      <div className="scroll"><table className="tbl stack"><thead><tr><th>{L('الدوا', 'Item')}</th><th>{L('الكمية', 'Qty')}</th><th>{L('الكلفة', 'Cost')}</th><th>{L('الانتهاء', 'Expiry')}</th><th>{L('باقي عندك', 'Still in stock')}</th><th>{L('رجّع/بدّل', 'Return/exch.')}</th></tr></thead>
        <tbody>{p.lines.map((l, k) => (
          <tr key={k}>
            <td data-l={L('الدوا', 'Item')}><b>{l.name}</b>{l.batchNo ? <span className="small muted"> · {l.batchNo}</span> : null}</td>
            <td data-l={L('الكمية', 'Qty')}><span className="num">{l.qty}</span>{!!l.bonus && <span className="small muted"> ({L('هدية', 'free')} <span className="num">{l.bonus}</span>)</span>}</td><td data-l={L('الكلفة', 'Cost')}><Money v={l.cost} />{!!l.list && <div className="small muted">{L('بالفاتورة', 'on invoice')} <Money v={l.list} /></div>}</td><td data-l={L('الانتهاء', 'Expiry')}><span className="num">{l.expiry === '9999-12-31' ? '—' : l.expiry}</span></td>
            <td data-l={L('باقي عندك', 'Still in stock')}><Qty v={left(k)} i={data?.items.get(p.lines[k].itemId)} /></td>
            <td data-l={L('رجّع/بدّل', 'Return/exch.')}><AmountInput int style={{ width: 70 }} disabled={!whole(k)} value={pick[k] || 0} onValue={(t) => { const n = Math.max(0, Math.min(whole(k), t)); setPick({ ...pick, [k]: n }); setErr(''); }} aria-label={L('الكمية', 'Quantity')} /></td>
          </tr>))}</tbody></table></div>
      <Field label={L('ملاحظة (اختياري)', 'Note (optional)')} wide><input className="in" value={note} onChange={(e) => setNote(e.target.value)} placeholder={L('متلاً: قريب الانتهاء، علبة مكسورة', 'e.g. near expiry, damaged box')} /></Field>
      {err && <div className="alert r">{err}</div>}
      {!!data?.exs.length && <div className="col" style={{ gap: 6 }}><b>{L('اللي انعمل على هالفاتورة', 'Done on this invoice')}</b>{data.exs.map((e) => (
        <div key={e.id} className="small"><span className={'pill ' + (e.kind === 'return' ? '' : e.status === 'open' ? 'a' : 'g')}>{e.kind === 'return' ? L('مرتجع', 'Return') : e.status === 'open' ? L('تبديل عند المستودع', 'Exchange pending') : L('تبديل خلص', 'Exchange done')}</span> <span className="num">{fmtDate(e.at)}</span> · {e.out.map((o) => o.qty + '× ' + o.name).join('، ')}</div>))}</div>}
    </Modal>
  );
}
