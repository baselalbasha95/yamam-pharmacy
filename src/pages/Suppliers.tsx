import { saveDoc } from '../docs';
import { FindSupplier } from './FindSupplier';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db, uid, audit, commitPurchase, recordPayment, stockMap, type Supplier, type PurchaseLine, type Item } from '../db';
import { useSettings } from '../settings';
import { Help } from '../components/Help';
import { useNav } from '../App';
import { Empty, Field, Icon, Modal, Money, PhotoPick } from '../components/ui';
import { addDays, fmtDate, imageToDataURL, norm, startOfDay, today } from '../util';
import { aiChat, parseJSON, pharmacySnapshot } from '../ai';
import { waNumber } from './Customers';
import { useAuth } from '../auth';
import InsurersTab from './Insurers';
import ExchangesTab, { PurchaseDetail } from './Exchanges';

export default function Suppliers() {
  const { L } = useSettings();
  const { param } = useNav();
  const [tab, setTab] = useState<'sup' | 'pur' | 'ex' | 'order' | 'find' | 'ins'>(param === 'exchanges' ? 'ex' : param === 'order' ? 'order' : param?.startsWith('find') ? 'find' : 'sup');
  const [openPur, setOpenPur] = useState<string | null>(null);
  const openEx = useLiveQuery(() => db.exchanges.where('status').equals('open').count(), []) || 0;
  const [edit, setEdit] = useState<Supplier | 'new' | null>(null);
  const [buy, setBuy] = useState(param === 'new-purchase');
  const sups = useLiveQuery(() => db.suppliers.orderBy('name').toArray(), []) || [];
  const purs = useLiveQuery(() => db.purchases.orderBy('at').reverse().limit(100).toArray(), []) || [];
  return (
    <>
      <div className="head"><h1>{L('الموردين والمشتريات', 'Suppliers & purchases')}<Help id="suppliers" /></h1>
        <div className="row"><button className="btn" onClick={() => setEdit('new')}><Icon n="plus" />{L('مورد', 'Supplier')}</button><button className="btn pri" data-tour="suppliers-receive" onClick={() => setBuy(true)}><Icon n="truck" />{L('استلام بضاعة', 'Receive stock')}</button></div></div>
      <div className="tabs" data-tour="suppliers-tabs">{([['sup', L('الموردين', 'Suppliers')], ['pur', L('فواتير الشراء', 'Purchase invoices')], ['ex', L('تبديلات ومرتجعات', 'Exchanges & returns')], ['order', L('اقتراح طلبية', 'Suggested order')], ['find', L('مين بيجيب دوا؟', 'Who can bring it?')], ['ins', L('شركات التأمين', 'Insurers')]] as const).map(([k, t]) => <button key={k} className={'tab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>{t}{k === 'ex' && openEx > 0 && <> (<span className="num">{openEx}</span>)</>}</button>)}</div>
      {tab === 'sup' && <div className="card scroll"><table className="tbl stack"><thead><tr><th>{L('المورد', 'Supplier')}</th><th>{L('المندوب', 'Rep')}</th><th>{L('الهاتف', 'Phone')}</th><th>{L('لهم علينا', 'We owe')}</th></tr></thead>
        <tbody>{sups.map((x) => <tr key={x.id} className="click" onClick={() => setEdit(x)}><td data-l={L('المورد', 'Supplier')}><b>{x.name}</b>{x.abroad && <> <span className="pill">{L('من برّا', 'Abroad')}{x.country ? ' · ' + x.country : ''}</span></>}</td><td data-l={L('المندوب', 'Rep')}>{x.rep}</td><td data-l={L('الهاتف', 'Phone')}><span className="num">{x.phone}</span></td><td data-l={L('لهم علينا', 'We owe')}>{x.balance > 0 ? <span className="pill a"><Money v={x.balance} /></span> : <span className="pill g">0</span>}</td></tr>)}</tbody></table>{!sups.length && <Empty>{L('ضيف أول مورد', 'Add your first supplier')}</Empty>}</div>}
      {tab === 'pur' && <div className="card scroll"><table className="tbl stack"><thead><tr><th>{L('التاريخ', 'Date')}</th><th>{L('المورد', 'Supplier')}</th><th>{L('رقم الفاتورة', 'Invoice no.')}</th><th>{L('الأصناف', 'Lines')}</th><th>{L('المجموع', 'Total')}</th></tr></thead>
        <tbody>{purs.map((p) => <tr key={p.id} className="click" onClick={() => setOpenPur(p.id)}><td data-l={L('التاريخ', 'Date')}><span className="num">{fmtDate(p.at)}</span></td><td data-l={L('المورد', 'Supplier')}>{sups.find((x) => x.id === p.supplierId)?.name || '—'}</td><td data-l={L('رقم الفاتورة', 'Invoice no.')}>{p.invoiceNo}</td><td data-l={L('الأصناف', 'Lines')}><span className="num">{p.lines.length}</span></td><td data-l={L('المجموع', 'Total')}><Money v={p.total} /></td></tr>)}</tbody></table>{!purs.length && <Empty>{L('ما في فواتير شراء', 'No purchases yet')}</Empty>}</div>}
      {tab === 'pur' && purs.length > 0 && <div className="small muted">{L('اكبسي على أي فاتورة لتشوفي شو كان فيها بالزبط، وترجّعي أو تبدّلي كلها أو بعض الأدوية منها.', 'Tap an invoice to see exactly what was on it, and return or exchange all of it or some items.')}</div>}
      {tab === 'ex' && <ExchangesTab suppliers={sups} />}
      {tab === 'order' && <OrderSuggest suppliers={sups} />}
      {tab === 'find' && <FindSupplier initial={param?.startsWith('find:') ? param.slice(5) : ''} />}
      {tab === 'ins' && <InsurersTab />}
      {edit && <SupplierModal x={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      {buy && <PurchaseModal onClose={() => setBuy(false)} />}
      {openPur && purs.find((x) => x.id === openPur) && <PurchaseDetail p={purs.find((x) => x.id === openPur)!} supName={sups.find((x) => x.id === purs.find((y) => y.id === openPur)!.supplierId)?.name || '—'} onClose={() => setOpenPur(null)} />}
    </>
  );
}

function SupplierModal({ x, onClose }: { x: Supplier | null; onClose: () => void }) {
  const { L } = useSettings();
  const [v, setV] = useState<Supplier>(x || { id: uid(), name: '', balance: 0, createdAt: Date.now() });
  const [amt, setAmt] = useState('');
  const { can } = useAuth();
  const live = useLiveQuery(() => (x ? db.suppliers.get(x.id) : undefined), [x?.id]);
  const set = (p: Partial<Supplier>) => setV({ ...v, ...p });
  return (
    <Modal title={x ? v.name : L('مورد جديد', 'New supplier')} onClose={onClose} footer={<>{x && can('delete') && <button className="btn danger" onClick={async () => { if (confirm(L('حذف المورد؟', 'Delete supplier?'))) { await db.suppliers.delete(v.id); audit('delete-supplier', v.name); onClose(); } }}>{L('حذف', 'Delete')}</button>}<button className="btn pri" onClick={async () => { if (v.name.trim()) { await db.suppliers.put({ ...v, balance: live?.balance ?? v.balance }); onClose(); } }}>{L('حفظ', 'Save')}</button></>}>
      <div className="form">
        <Field label={L('الاسم', 'Name')}><input className="in" value={v.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label={L('المندوب', 'Sales rep')}><input className="in" value={v.rep || ''} onChange={(e) => set({ rep: e.target.value })} /></Field>
        <Field label={L('الهاتف', 'Phone')}><input className="in" dir="ltr" value={v.phone || ''} onChange={(e) => set({ phone: e.target.value })} /></Field>
        <label className="check wide" data-tour="supplier-abroad"><input type="checkbox" checked={!!v.abroad} onChange={(e) => set({ abroad: e.target.checked })} />{L('من برّا سوريا (بيجيب أدوية مش موجودة بسوريا)', 'From abroad (brings medicines not available in Syria)')}<Help id="suppliers.find" /></label>
        {v.abroad && <>
          <Field label={L('البلد', 'Country')}><input className="in" value={v.country || ''} onChange={(e) => set({ country: e.target.value })} /></Field>
          <Field label={L('قديش بياخد ليوصل (أيام)', 'Delivery time (days)')}><input className="in" inputMode="numeric" value={v.leadDays || ''} onChange={(e) => set({ leadDays: Number(e.target.value.replace(/\D/g, '')) || undefined })} /></Field>
          <Field label={L('طريقة الدفع', 'Payment')}><input className="in" value={v.payment || ''} onChange={(e) => set({ payment: e.target.value })} placeholder={L('مثلاً: حوالة، دولار، نص سلف', 'e.g. transfer, USD, half upfront')} /></Field>
        </>}
        <Field label={L('ملاحظات', 'Notes')} wide><textarea className="in" value={v.notes || ''} onChange={(e) => set({ notes: e.target.value })} /></Field>
      </div>
      {x && <><div className="card spread"><span>{L('الرصيد لهم علينا', 'We owe them')}</span><span className="big"><Money v={live?.balance ?? 0} /></span></div>
        <div className="row" style={{ alignItems: 'flex-end' }}><Field label={L('دفعنا لهم', 'Pay supplier')}><input className="in" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} style={{ width: 160 }} /></Field><button className="btn pri" onClick={async () => { const a = Number(amt); if (a) { await recordPayment({ supplierId: v.id, amount: a, method: 'cash' }); setAmt(''); } }}>{L('سجّل', 'Record')}</button></div></>}
    </Modal>
  );
}

type PLine = PurchaseLine & { newItem?: boolean; price?: number; barcode?: string };

function PurchaseModal({ onClose }: { onClose: () => void }) {
  const { L, s } = useSettings();
  const sups = useLiveQuery(() => db.suppliers.orderBy('name').toArray(), []) || [];
  const items = useLiveQuery(() => db.items.orderBy('name').toArray(), []) || [];
  const [supplierId, setSup] = useState(''); const [invoiceNo, setInv] = useState(''); const [paid, setPaid] = useState('');
  const [newSup, setNewSup] = useState<{ name: string; phone?: string }>({ name: '' }); // read from the invoice and not in my list yet
  const [lines, setLines] = useState<PLine[]>([]); const [image, setImage] = useState<string>(); const [docId, setDocId] = useState<string>();
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const total = lines.reduce((a, l) => a + l.qty * l.cost, 0);
  const setLine = (i: number, x: Partial<PLine>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...x } : l)));
  /** Match an invoice line to an existing item: barcode, then the name the AI picked from my list, then Arabic/Latin name. */
  const find = (name: string, barcode?: string, matched?: string) => {
    const bc = (barcode || '').replace(/\D/g, '');
    if (bc) { const b = items.find((i) => i.barcode === bc); if (b) return b; }
    const keys = (i: Item) => [i.name, i.nameEn || ''].map(norm).filter(Boolean);
    for (const cand of [matched, name]) {
      if (!cand) continue; const n = norm(cand);
      const hit = items.find((i) => keys(i).includes(n)) || items.find((i) => n.length > 2 && keys(i).some((k) => k.length > 2 && (k.includes(n) || n.includes(k))));
      if (hit) return hit;
    }
    return undefined;
  };

  async function onPhoto(f: File) {
    setErr(''); const img = await imageToDataURL(f, 1800); setImage(img); setBusy(true);
    void saveDoc(f, 'purchase').then(setDocId); // the original photo/file, kept with the invoice
    try {
      const out = parseJSON<{ supplier?: string; supplierPhone?: string; invoiceNo?: string; lines: { name: string; matched?: string; barcode?: string; qty: number; bonus?: number; cost: number; price?: number; expiry?: string; batchNo?: string }[] }>(await aiChat(s.ai,
        'You read pharmaceutical warehouse purchase invoices (Syria). Return only JSON: {"supplier": the warehouse/company that issued the invoice (its name in the header or stamp, not the pharmacy it was sold to), "supplierPhone": its phone if printed, "invoiceNo": string, "lines":[{"name": trade name as printed, "matched": the EXACT first part (before " | ") of the item from my list that is the same product (same name in Arabic or Latin and same pack), or null if none, "barcode": digits if printed, "price": the public/consumer sell price per unit if printed (Syrian invoices often write it next to the name as "عم 390" or "للعموم"), "bonus": free units (الهدية/البونص column), "qty": units received incl. free bonus units, "cost": unit cost after discount, "expiry": "YYYY-MM-DD" (use last day of month if only MM/YY), "batchNo": string}]}. Numbers as plain numbers. Expiry dates are often handwritten under each line in Arabic-Indic digits (e.g. ١١/٢٩ = 2029-11-30); read them. qty = quantity column plus bonus units. cost = the unit price column (الإفرادي), not the line total.',
        [{ role: 'user', text: 'Read this invoice. My items (name | Latin name | pack | barcode):\n' + items.map((i) => [i.name, i.nameEn, i.strength, i.barcode].filter(Boolean).join(' | ')).join('\n'), image: img }], { json: true }));
      if (out.invoiceNo) setInv(out.invoiceNo);
      if (out.supplier) {
        const sp = sups.find((x) => norm(x.name).includes(norm(out.supplier!)) || norm(out.supplier!).includes(norm(x.name)));
        if (sp) setSup(sp.id); else { setNewSup({ name: out.supplier.trim(), phone: out.supplierPhone?.trim() }); setSup('__new'); }
      }
      setLines((out.lines || []).map((l) => { const it = find(l.name, l.barcode, l.matched); return { itemId: it?.id || '', name: it?.name || l.name, qty: Number(l.qty) || 0, cost: Number(l.cost) || 0, expiry: l.expiry || '', batchNo: l.batchNo, barcode: (l.barcode || '').replace(/\D/g, '') || undefined, newItem: !it, price: it ? undefined : Number(l.price) || Math.round((Number(l.cost) || 0) * 1.25) }; }));
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }

  async function save() {
    if (!lines.length) return;
    if (lines.some((l) => !l.expiry)) { setErr(L('في سطر بدون تاريخ انتهاء', 'A line has no expiry date')); return; }
    const final: PurchaseLine[] = [];
    for (const l of lines) {
      let id = l.itemId;
      if (!id || l.newItem) { const it: Item = { id: uid(), name: l.name, barcode: l.barcode, price: l.price || Math.round(l.cost * 1.25), minStock: 5, rx: false, createdAt: Date.now() }; await db.items.add(it); id = it.id; }
      final.push({ itemId: id, name: l.name, qty: l.qty, cost: l.cost, expiry: l.expiry, batchNo: l.batchNo });
    }
    let supId = supplierId;
    if (supId === '__new') {
      if (!newSup.name.trim()) { setErr(L('اكتب اسم المورد الجديد', 'Type the new supplier name')); return; }
      supId = uid();
      await db.suppliers.add({ id: supId, name: newSup.name.trim(), phone: newSup.phone || undefined, balance: 0, createdAt: Date.now() });
      await audit('supplier', `+ ${newSup.name.trim()}`);
    }
    await commitPurchase({ supplierId: supId || undefined, invoiceNo, lines: final, total, paid: paid === '' ? 0 : Number(paid), image, docId });
    onClose();
  }

  return (
    <Modal title={L('استلام بضاعة', 'Receive stock')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{L('إلغاء', 'Cancel')}</button><button className="btn pri" onClick={save} disabled={!lines.length}>{L('أضف للمخزون', 'Add to stock')}</button></>}>
      <Help id="suppliers.receive" />
      <PhotoPick onFile={onPhoto} camLabel={L('صوّر الفاتورة', 'Photograph invoice')} pickLabel={L('من الصور', 'From gallery')} hint={L('الذكاء الاصطناعي بيقرا فاتورة المستودع وبيعبّي الأسطر.', 'The AI reads the warehouse invoice and fills in the lines.')} />
      {busy && <div className="alert g row"><span className="spin" />{L('عم نقرأ الفاتورة…', 'Reading the invoice…')}</div>}
      {err && <div className="alert r">{err}</div>}
      <div className="form">
        <Field label={L('المورد', 'Supplier')}><select className="in" value={supplierId} onChange={(e) => setSup(e.target.value)}><option value="">—</option><option value="__new">{newSup.name ? L('+ مورد جديد: ', '+ New supplier: ') + newSup.name : L('+ مورد جديد', '+ New supplier')}</option>{sups.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
        {supplierId === '__new' && <>
          <Field label={L('اسم المورد الجديد', 'New supplier name')}><input className="in" value={newSup.name} onChange={(e) => setNewSup({ ...newSup, name: e.target.value })} /></Field>
          <Field label={L('هاتف المورد', 'Supplier phone')}><input className="in" dir="ltr" inputMode="tel" value={newSup.phone || ''} onChange={(e) => setNewSup({ ...newSup, phone: e.target.value })} /></Field>
          <div className="small" style={{ color: 'var(--green)', gridColumn: '1 / -1' }}>{L('مش موجود بقائمتك، رح ينضاف لحالو لما تحفظ.', 'Not in your list yet; it is added when you save.')}</div>
        </>}
        <Field label={L('رقم الفاتورة', 'Invoice no.')}><input className="in" value={invoiceNo} onChange={(e) => setInv(e.target.value)} /></Field>
        <Field label={L('المدفوع الآن', 'Paid now')}><input className="in" inputMode="decimal" placeholder="0" value={paid} onChange={(e) => setPaid(e.target.value)} /></Field>
      </div>
      {lines.map((l, i) => (
        <div key={i} className="card form" style={{ padding: 12 }}>
          <Field label={L('الصنف', 'Item')}><select className="in" value={l.newItem ? '__new' : l.itemId} onChange={(e) => e.target.value === '__new' ? setLine(i, { newItem: true, itemId: '' }) : setLine(i, { newItem: false, itemId: e.target.value, name: items.find((x) => x.id === e.target.value)?.name || l.name })}>
            <option value="">—</option><option value="__new">{L('+ صنف جديد', '+ New item')}</option>{items.map((x) => <option key={x.id} value={x.id}>{x.name} {x.strength}</option>)}</select></Field>
          {l.newItem && <Field label={L('اسم الصنف الجديد', 'New item name')}><input className="in" value={l.name} onChange={(e) => setLine(i, { name: e.target.value })} /></Field>}
          {l.newItem && <Field label={L('سعر المبيع', 'Sell price')}><input className="in" inputMode="decimal" value={l.price || ''} onChange={(e) => setLine(i, { price: Number(e.target.value) })} /></Field>}
          <Field label={L('الكمية', 'Qty')}><input className="in" inputMode="numeric" value={l.qty || ''} onChange={(e) => setLine(i, { qty: Number(e.target.value) })} /></Field>
          <Field label={L('كلفة الوحدة', 'Unit cost')}><input className="in" inputMode="decimal" value={l.cost || ''} onChange={(e) => setLine(i, { cost: Number(e.target.value) })} /></Field>
          <Field label={L('الانتهاء', 'Expiry')}><input className="in" type="date" value={l.expiry} onChange={(e) => setLine(i, { expiry: e.target.value })} /></Field>
          <Field label={L('رقم الدفعة', 'Batch no.')}><input className="in" dir="ltr" value={l.batchNo || ''} onChange={(e) => setLine(i, { batchNo: e.target.value })} /></Field>
          <button className="btn sm ghost danger" onClick={() => setLines(lines.filter((_, k) => k !== i))}>{L('حذف', 'Remove')}</button>
        </div>))}
      <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => setLines([...lines, { itemId: '', name: '', qty: 1, cost: 0, expiry: '' }])}><Icon n="plus" />{L('سطر', 'Line')}</button>
      <div className="spread"><span className="muted">{L('مجموع الفاتورة', 'Invoice total')}</span><span className="big"><Money v={total} /></span></div>
    </Modal>
  );
}

function OrderSuggest({ suppliers }: { suppliers: Supplier[] }) {
  const { L, s } = useSettings();
  const [ai, setAi] = useState(''); const [busy, setBusy] = useState(false); const [sup, setSup] = useState('');
  const rows = useLiveQuery(async () => {
    const [items, sm, sales] = await Promise.all([db.items.toArray(), stockMap(), db.sales.where('at').above(startOfDay(addDays(today(), -30))).toArray()]);
    const sold = new Map<string, number>();
    sales.filter((x) => !x.returned).forEach((x) => x.lines.forEach((l) => sold.set(l.itemId, (sold.get(l.itemId) || 0) + l.qty)));
    return items.map((i) => { const st = sm.get(i.id) || 0, s30 = sold.get(i.id) || 0; return { i, st, s30, need: Math.max(0, Math.ceil(s30 + i.minStock - st)) }; }).filter((r) => r.need > 0).sort((a, b) => b.s30 - a.s30);
  }, []) || [];
  const phone = suppliers.find((x) => x.id === sup)?.phone;
  const text = encodeURIComponent(`${L('طلبية من', 'Order from')} ${s.pharmacyName}:\n` + rows.map((r) => `- ${r.i.name} ${r.i.strength || ''}: ${r.need}`).join('\n'));
  async function ask() {
    setBusy(true); setAi('');
    try { setAi(await aiChat(s.ai, `You are a pharmacy purchasing assistant. Reply in ${s.lang === 'ar' ? 'Arabic' : s.lang}. Be concise and practical.`, [{ role: 'user', text: 'Using this data, adjust my reorder list: what to order more or less of, what to skip because it sells slowly or expires soon, and anything to order before a seasonal rise (winter/summer). Data: ' + JSON.stringify(await pharmacySnapshot(250)) }])); }
    catch (e) { setAi('⚠ ' + (e as Error).message); }
    setBusy(false);
  }
  return (
    <div className="card col">
      <div className="small muted">{L('الحساب: مبيع آخر ٣٠ يوم + حد الطلب − المخزون الحالي.', 'Formula: last 30 days sold + reorder level − current stock.')}<Help id="suppliers.order" /></div>
      <div className="scroll"><table className="tbl"><thead><tr><th>{L('الصنف', 'Item')}</th><th>{L('المخزون', 'Stock')}</th><th>{L('مبيع ٣٠ يوم', 'Sold 30d')}</th><th>{L('اطلب', 'Order')}</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.i.id}><td>{r.i.name}</td><td><span className="num">{r.st}</span></td><td><span className="num">{r.s30}</span></td><td><b className="num">{r.need}</b></td></tr>)}</tbody></table></div>
      {!rows.length && <Empty>{L('المخزون كافي حالياً', 'Stock is sufficient')}</Empty>}
      <div className="row">
        <select className="in" style={{ width: 220 }} value={sup} onChange={(e) => setSup(e.target.value)} aria-label={L('المورد', 'Supplier')}><option value="">{L('اختار مورد', 'Choose supplier')}</option>{suppliers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        <a className={'btn' + (phone ? '' : ' disabled')} href={phone ? `https://wa.me/${waNumber(phone)}?text=${text}` : undefined} target="_blank" rel="noreferrer" aria-disabled={!phone}>{L('ابعت الطلبية واتساب', 'Send order on WhatsApp')}</a>
        <button className="btn" onClick={ask} disabled={busy}>{busy ? <span className="spin" /> : <Icon n="spark" />}{L('خلي الذكاء الاصطناعي يراجعها', 'Let AI review it')}</button>
      </div>
      {ai && <div className="alert g" style={{ whiteSpace: 'pre-wrap', fontWeight: 500 }}>{ai}</div>}
    </div>
  );
}
