import { setWebState } from '../orders';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { syncOrders } from '../orders';
import { db, uid, type Prescription, type RxLine } from '../db';
import { useSettings } from '../settings';
import { Help } from '../components/Help';
import { useNav } from '../App';
import { Empty, Field, Icon, Modal, PhotoPick } from '../components/ui';
import { fmtDate, imageToDataURL, norm } from '../util';
import { aiChat, parseJSON } from '../ai';
import { DoseLabels } from './InventoryExtras';

export default function Prescriptions() {
  const { L } = useSettings();
  const [tab, setTab] = useState<'open' | 'dispensed'>('open');
  const [edit, setEdit] = useState<Prescription | 'new' | null>(null);
  const list = useLiveQuery(() => db.prescriptions.where('status').equals(tab).reverse().sortBy('at'), [tab]) || [];
  const customers = useLiveQuery(() => db.customers.toArray(), []) || [];
  const [bell, setBell] = useState(typeof Notification !== 'undefined' && Notification.permission === 'default');
  useEffect(() => { void syncOrders(); }, []);
  return (
    <>
      <div className="head"><h1>{L('الوصفات', 'Prescriptions')}<Help id="rx" /></h1><button className="btn pri" data-tour="rx-new" onClick={() => setEdit('new')}><Icon n="camera" />{L('وصفة جديدة', 'New prescription')}</button></div>
      {bell && <div className="alert g row" style={{ justifyContent: 'space-between' }} data-tour="rx-bell"><span>{L('بدك إشعار لما يوصل طلب من صفحة الزبائن؟', 'Get a notification when a customer orders from the customer page?')}</span><button className="btn sm pri" onClick={async () => { try { await Notification.requestPermission(); } catch { /* unsupported */ } setBell(false); }}>{L('إيه، نبّهني', 'Yes, notify me')}</button></div>}
      <div className="tabs"><button className={'tab' + (tab === 'open' ? ' on' : '')} onClick={() => setTab('open')}>{L('بانتظار الصرف', 'To dispense')}</button><button className={'tab' + (tab === 'dispensed' ? ' on' : '')} onClick={() => setTab('dispensed')}>{L('مصروفة', 'Dispensed')}</button></div>
      <div className="grid">
        {list.map((p) => (
          <button key={p.id} className="card col" style={{ textAlign: 'start', cursor: 'pointer', gap: 6 }} onClick={() => setEdit(p)}>
            {p.image && <img src={p.image} alt="" style={{ width: '100%', height: 120, objectFit: 'cover', borderRadius: 10 }} />}
            {p.source === 'online' && <span className="pill g" style={{ alignSelf: 'flex-start' }} data-tour="rx-online">{L('طلب أونلاين', 'Online order')}</span>}
            <b>{p.patient || customers.find((c) => c.id === p.customerId)?.name || L('بدون اسم', 'No name')}</b>
            {p.phone && <span className="small num" dir="ltr" style={{ alignSelf: 'flex-start' }}>{p.phone}</span>}
            <span className="small muted">{p.doctor && `${L('د.', 'Dr.')} ${p.doctor} · `}<span className="num">{fmtDate(p.at)}</span></span>
            <span className="small">{p.lines.map((l) => l.name).join('، ')}</span>
          </button>))}
      </div>
      {!list.length && <Empty>{L('ما في وصفات', 'No prescriptions')}</Empty>}
      {edit && <RxModal rx={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function RxModal({ rx, onClose }: { rx: Prescription | null; onClose: () => void }) {
  const { L, s } = useSettings();
  const { go } = useNav();
  const [p, setP] = useState<Prescription>(rx || { id: uid(), at: Date.now(), lines: [], status: 'open' });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [labels, setLabels] = useState(false);
  const items = useLiveQuery(() => db.items.toArray(), []) || [];
  const customers = useLiveQuery(() => db.customers.orderBy('name').toArray(), []) || [];
  const set = (x: Partial<Prescription>) => setP((o) => ({ ...o, ...x }));
  const setLine = (i: number, x: Partial<RxLine>) => set({ lines: p.lines.map((l, k) => (k === i ? { ...l, ...x } : l)) });

  // Match a written medicine to an item in stock: exact trade name, then ingredient.
  const match = (name: string, generic?: string) => {
    const n = norm(name);
    return items.find((i) => norm(i.name) === n) || items.find((i) => n && (norm(i.name).includes(n) || n.includes(norm(i.name)))) || (generic ? items.find((i) => i.generic && norm(i.generic) === norm(generic)) : undefined);
  };

  async function onPhoto(file: File) { const img = await imageToDataURL(file); set({ image: img }); await readImage(img); }
  async function readImage(img: string) {
    setErr(''); setBusy(true);
    try {
      const out = parseJSON<{ patient?: string; doctor?: string; lines: { name: string; generic?: string; dose?: string; qty?: number }[] }>(await aiChat(s.ai,
        'You read handwritten or printed medical prescriptions from Syria (Arabic, French, English, Latin abbreviations). Return only JSON: {"patient": string, "doctor": string, "lines": [{"name": trade name as written, "generic": active ingredient if you can tell, "dose": dosing instructions in simple Arabic, "qty": number of packs (default 1)}]}. If a word is unreadable write your best guess followed by "(?)". Never invent medicines that are not on the paper.',
        [{ role: 'user', text: 'Read this prescription. Medicines in my pharmacy that it may match: ' + items.map((i) => `${i.name}|${i.generic || ''}`).join('; '), image: img }], { json: true }));
      set({ patient: out.patient || p.patient, doctor: out.doctor || p.doctor, lines: (out.lines || []).map((l) => ({ name: l.name, dose: l.dose, qty: l.qty || 1, itemId: match(l.name, l.generic)?.id })) });
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  async function save(dispense = false) { await db.prescriptions.put(p); onClose(); if (dispense) go('pos', 'rx:' + p.id); }

  return (
    <Modal title={rx ? L('الوصفة', 'Prescription') : L('وصفة جديدة', 'New prescription')} onClose={onClose} footer={<>
      {rx && <button className="btn danger" onClick={async () => { await db.prescriptions.delete(p.id); onClose(); }}>{L('حذف', 'Delete')}</button>}
      <button className="btn" onClick={() => save()}>{L('حفظ', 'Save')}</button>
      {p.status === 'open' && <button className="btn pri" onClick={() => save(true)} disabled={!p.lines.some((l) => l.itemId)}><Icon n="cart" />{L('اصرف للبيع', 'Dispense')}</button>}</>}>
      <PhotoPick onFile={onPhoto} camLabel={p.image ? L('صوّر من جديد', 'Retake') : L('صوّر الوصفة', 'Photograph')} pickLabel={L('من الصور', 'From gallery')} />
      {p.source === 'online' && <div className="alert g col" style={{ gap: 8 }}>
        <b>{L('طلب من صفحة الزبائن', 'Order from the customer page')}</b>
        <span className="small">{L('اتصلي بالزبون أو ابعتيلو واتساب لتأكدي الطلب والسعر ووقت الاستلام أو التوصيل. والزبون بيشوف حالة طلبو بصفحة الزبائن.', 'Call or WhatsApp the customer to confirm the order. The customer sees its state on the customer page.')}</span>
        <div className="row" style={{ gap: 8 }} data-tour="rx-webstate">
          <span className="small muted">{L('حالة الطلب عند الزبون:', 'State shown to the customer:')} <b>{({ received: L('وصل', 'Received'), ready: L('جاهز', 'Ready'), done: L('انستلم', 'Collected'), unavailable: L('مش متوفر', 'Not available') } as Record<string, string>)[p.webState || 'received']}</b></span>
          <button className="btn sm pri" disabled={p.webState === 'ready'} onClick={async () => { await setWebState(p.id, 'ready'); set({ webState: 'ready' }); }}>{L('جاهز للاستلام', 'Ready for pickup')}</button>
          <button className="btn sm" disabled={p.webState === 'unavailable'} onClick={async () => { await setWebState(p.id, 'unavailable'); set({ webState: 'unavailable' }); }}>{L('مش متوفر', 'Not available')}</button>
        </div>
        {p.phone && <div className="row" style={{ gap: 8 }}>
          <a className="btn sm" href={`tel:${p.phone.replace(/[^\d+]/g, '')}`}>{L('اتصال', 'Call')} <span className="num" dir="ltr">{p.phone}</span></a>
          <a className="btn sm pri" target="_blank" rel="noreferrer" href={`https://wa.me/${p.phone.replace(/[^\d]/g, '').replace(/^0/, '963')}?text=${encodeURIComponent(L('مرحبا ' + (p.patient || '') + '، وصلنا طلبك من ' + s.pharmacyName + '.', 'Hello ' + (p.patient || '') + ', we received your order at ' + s.pharmacyName + '.'))}`}>{L('واتساب', 'WhatsApp')}</a>
        </div>}
      </div>}
      {p.image && <img src={p.image} className="thumb" alt={L('صورة الوصفة', 'Prescription photo')} />}
      {p.image && !p.lines.length && !busy && <button className="btn sm" onClick={() => readImage(p.image!)}>{L('اقرا الوصفة بالذكاء الاصطناعي', 'Read it with AI')}</button>}
      {busy && <div className="alert g row"><span className="spin" />{L('الذكاء الاصطناعي عم يقرأ الوصفة…', 'AI is reading the prescription…')}</div>}
      {err && <div className="alert r">{err}</div>}
      <div className="form">
        <Field label={L('الزبون', 'Customer')}><select className="in" value={p.customerId || ''} onChange={(e) => set({ customerId: e.target.value || undefined })}><option value="">—</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label={L('اسم المريض', 'Patient')}><input className="in" value={p.patient || ''} onChange={(e) => set({ patient: e.target.value })} /></Field>
        <Field label={L('الطبيب', 'Doctor')}><input className="in" value={p.doctor || ''} onChange={(e) => set({ doctor: e.target.value })} /></Field>
      </div>
      <h3>{L('الأدوية', 'Medicines')}</h3>
      {p.lines.map((l, i) => (
        <div key={i} className="card form" style={{ padding: 12 }}>
          <Field label={L('كما هو مكتوب', 'As written')}><input className="in" value={l.name} onChange={(e) => setLine(i, { name: e.target.value })} /></Field>
          <Field label={L('الصنف من المخزون', 'Stock item')}><select className="in" value={l.itemId || ''} onChange={(e) => setLine(i, { itemId: e.target.value || undefined })}><option value="">{L('غير موجود عندي', 'Not stocked')}</option>{items.map((it) => <option key={it.id} value={it.id}>{it.name} {it.strength}</option>)}</select></Field>
          <Field label={L('الكمية', 'Qty')}><input className="in" inputMode="numeric" value={l.qty || 1} onChange={(e) => setLine(i, { qty: Number(e.target.value) || 1 })} /></Field>
          <Field label={L('طريقة الاستعمال', 'Directions')}><input className="in" value={l.dose || ''} onChange={(e) => setLine(i, { dose: e.target.value })} /></Field>
          <button className="btn sm ghost danger" onClick={() => set({ lines: p.lines.filter((_, k) => k !== i) })}>{L('حذف السطر', 'Remove line')}</button>
        </div>))}
      <div className="row"><button className="btn sm" onClick={() => set({ lines: [...p.lines, { name: '', qty: 1 }] })}><Icon n="plus" />{L('دواء', 'Medicine')}</button>{p.lines.length > 0 && <button className="btn sm" onClick={() => setLabels(true)}><Icon n="print" />{L('ملصقات الجرعة', 'Dose labels')}</button>}</div>
      {labels && <DoseLabels patient={p.patient || customers.find((c) => c.id === p.customerId)?.name || ''} lines={p.lines.map((l) => ({ name: items.find((i) => i.id === l.itemId)?.name || l.name, dose: l.dose }))} onClose={() => setLabels(false)} />}
      <Field label={L('ملاحظات', 'Notes')}><textarea className="in" value={p.notes || ''} onChange={(e) => set({ notes: e.target.value })} /></Field>
      <div className="small muted">{L('راجع قراءة الذكاء الاصطناعي دائماً قبل الصرف.', 'Always check the AI reading before dispensing.')}<Help id="rx.dispense" /></div>
    </Modal>
  );
}
