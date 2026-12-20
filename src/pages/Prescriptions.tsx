import { addOrderCustomer } from '../orders';
import { setWebState, getReasons, rememberReasons, suggestReason, type Reasons } from '../orders';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { syncOrders } from '../orders';
import { db, uid, stockMap, type Prescription, type RxLine } from '../db';
import { useSettings } from '../settings';
import { Help } from '../components/Help';
import { useNav } from '../App';
import { Empty, Field, Icon, Modal, Money, PhotoPick, Skeleton } from '../components/ui';
import { useAuth } from '../auth';
import { fmtDate, imageToDataURL, norm } from '../util';
import { aiChat, parseJSON } from '../ai';
import { DoseLabels } from './InventoryExtras';
import { ControlledLog, InjectionLog } from './RxExtras';

export default function Prescriptions() {
  const { L } = useSettings();
  const [tab, setTab] = useState<'open' | 'dispensed' | 'doctors' | 'controlled' | 'injections' | 'delivery'>(() => (['controlled', 'injections', 'delivery'].includes(location.hash.split('/')[1] || '') ? location.hash.split('/')[1] : 'open') as 'open');
  const [edit, setEdit] = useState<Prescription | 'new' | null>(null);
  const list = useLiveQuery((): Promise<Prescription[]> => (tab === 'doctors' || tab === 'controlled' || tab === 'injections' ? Promise.resolve([]) : tab === 'delivery' ? db.prescriptions.where('status').equals('open').filter((p) => !!p.delivery).reverse().sortBy('at') : db.prescriptions.where('status').equals(tab).reverse().sortBy('at')), [tab]) || [];
  const customers = useLiveQuery(() => db.customers.toArray(), []) || [];
  const deliveries = useLiveQuery(() => db.prescriptions.where('status').equals('open').filter((p) => !!p.delivery).count(), []) || 0;
  const [bell, setBell] = useState(typeof Notification !== 'undefined' && Notification.permission === 'default');
  useEffect(() => { void syncOrders(); }, []);
  return (
    <>
      <div className="head"><h1>{L('الوصفات', 'Prescriptions')}<Help id="rx" /></h1><button className="btn pri" data-tour="rx-new" onClick={() => setEdit('new')}><Icon n="camera" />{L('وصفة جديدة', 'New prescription')}</button></div>
      {bell && <div className="alert g row" style={{ justifyContent: 'space-between' }} data-tour="rx-bell"><span>{L('بدك إشعار لما يوصل طلب من صفحة الزبائن؟', 'Get a notification when a customer orders from the customer page?')}</span><button className="btn sm pri" onClick={async () => { try { await Notification.requestPermission(); } catch { /* unsupported */ } setBell(false); }}>{L('إيه، نبّهني', 'Yes, notify me')}</button></div>}
      <div className="tabs"><button className={'tab' + (tab === 'open' ? ' on' : '')} onClick={() => setTab('open')}>{L('بانتظار الصرف', 'To dispense')}</button><button className={'tab' + (tab === 'dispensed' ? ' on' : '')} onClick={() => setTab('dispensed')}>{L('مصروفة', 'Dispensed')}</button><button className={'tab' + (tab === 'doctors' ? ' on' : '')} onClick={() => setTab('doctors')}>{L('الأطباء', 'Doctors')}</button><button className={'tab' + (tab === 'delivery' ? ' on' : '')} data-tour="rx-tab-delivery" onClick={() => setTab('delivery')}>{L('توصيل', 'Delivery')}{deliveries > 0 && <span className="num"> ({deliveries})</span>}</button><button className={'tab' + (tab === 'controlled' ? ' on' : '')} data-tour="rx-tab-controlled" onClick={() => setTab('controlled')}>{L('سجل المخدّرات', 'Controlled drugs')}</button><button className={'tab' + (tab === 'injections' ? ' on' : '')} data-tour="rx-tab-injections" onClick={() => setTab('injections')}>{L('الحقن', 'Injections')}</button></div>
      {tab === 'doctors' && <Doctors />}
      {tab === 'controlled' && <ControlledLog />}
      {tab === 'injections' && <InjectionLog />}
      <div className="grid">
        {list.map((p) => (
          <button key={p.id} className="card col" style={{ textAlign: 'start', cursor: 'pointer', gap: 6 }} onClick={() => setEdit(p)}>
            {p.image && <img src={p.image} alt="" style={{ width: '100%', height: 120, objectFit: 'cover', borderRadius: 10 }} />}
            {p.source === 'online' && <span className="row" style={{ gap: 4 }}><span className="pill g" data-tour="rx-online">{L('طلب أونلاين', 'Online order')}</span>{p.delivery && <span className="pill a">{L('توصيل', 'Delivery')}</span>}{p.webState === 'unavailable' && <span className="pill r">{L('ما انقبل', 'Refused')}</span>}{p.webState === 'ready' && <span className="pill">{L('جاهز', 'Ready')}</span>}{p.lines.some((l) => l.refused) && p.webState !== 'unavailable' && <span className="pill a">{L('في دوا مرفوض', 'Part refused')}</span>}</span>}
            {p.delivery && <span className="small" style={{ whiteSpace: 'pre-wrap' }}>📍 {p.delivery.address}{p.delivery.time ? ' · ' + p.delivery.time : ''}{p.delivery.done ? ' · ' + L('انوصل ✓', 'delivered ✓') : ''}</span>}
            <b>{p.patient || customers.find((c) => c.id === p.customerId)?.name || L('بدون اسم', 'No name')}</b>
            {p.phone && <span className="small num" dir="ltr" style={{ alignSelf: 'flex-start' }}>{p.phone}</span>}
            <span className="small muted">{p.doctor && `${L('د.', 'Dr.')} ${p.doctor} · `}<span className="num">{fmtDate(p.at)}</span></span>
            <span className="small">{p.lines.map((l) => l.name).join('، ')}</span>
          </button>))}
      </div>
      {!list.length && !['doctors', 'controlled', 'injections'].includes(tab) && <Empty>{L('ما في وصفات', 'No prescriptions')}</Empty>}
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
  const doctors = useLiveQuery(async () => [...new Set((await db.prescriptions.toArray()).map((x) => (x.doctor || '').trim()).filter(Boolean))].sort(), []) || []; // the same doctor is written the same way every time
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
        {p.delivery && <div className="card col rx-deliv" data-tour="rx-delivery" style={{ gap: 4 }}>
          <span className="row" style={{ gap: 6 }}><span className="pill a">{L('توصيل للبيت', 'Home delivery')}</span>{p.delivery.done && <span className="pill g">{L('انوصل ✓', 'Delivered ✓')}</span>}</span>
          <b style={{ whiteSpace: 'pre-wrap' }}>{p.delivery.address}</b>{p.delivery.time && <span className="small">{L('الوقت: ', 'Time: ')}{p.delivery.time}</span>}
          <label className="row small" style={{ gap: 6 }}>{L('أجرة التوصيل', 'Delivery fee')}<input className="in" inputMode="decimal" style={{ width: 110 }} value={p.delivery.fee || ''} placeholder="0" onChange={(e) => set({ delivery: { ...p.delivery!, fee: Number(e.target.value) || 0 } })} /><span className="muted">{L('(0 = ببلاش هالمرة)', '(0 = free this time)')}</span></label>
          <div className="row" style={{ gap: 6 }}><a className="btn sm" href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.delivery.address)} target="_blank" rel="noreferrer">{L('على الخريطة', 'On the map')}</a>
            <button className="btn sm" onClick={() => set({ delivery: { ...p.delivery!, done: !p.delivery!.done } })}>{p.delivery.done ? L('لسا ما انوصل', 'Not delivered yet') : L('انوصل', 'Mark delivered')}</button></div>
        </div>}
        <span className="small">{L('اتصلي بالزبون أو ابعتيلو واتساب لتأكدي الطلب والسعر ووقت الاستلام أو التوصيل. والزبون بيشوف حالة طلبو بصفحة الزبائن.', 'Call or WhatsApp the customer to confirm the order. The customer sees its state on the customer page.')}</span>
        <span className="small muted" data-tour="rx-webstate">{L('حالة الطلب عند الزبون:', 'State shown to the customer:')} <b>{({ received: L('وصل', 'Received'), ready: L('جاهز', 'Ready'), done: L('انستلم', 'Collected'), unavailable: L('ما انقبل', 'Not accepted') } as Record<string, string>)[p.webState || 'received']}</b></span>
        <OnlineAnswer p={p} set={set} items={items} />
        <div className="row" style={{ gap: 8 }} data-tour="rx-addcust">
          {p.customerId
            ? <span className="pill g">{L('زبون مسجّل: ', 'On file: ')}{customers.find((c) => c.id === p.customerId)?.name || p.patient}</span>
            : (p.patient || p.phone) && <button className="btn sm pri" onClick={async () => { const id = await addOrderCustomer(p); if (id) set({ customerId: id }); }}><Icon n="plus" />{L('ضيفيه عالزبائن', 'Add to customers')}</button>}
          {!p.customerId && <span className="small muted">{L('بكبسة وحدة: اسمو ورقمو بينحفظوا بالزبائن، وطلباتو الجاية بتنربط فيه لحالها.', 'One tap: name and phone are saved as a customer, and later orders link by themselves.')}</span>}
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
        <Field label={L('الطبيب', 'Doctor')}><input className="in" list="rx-doctors" value={p.doctor || ''} onChange={(e) => set({ doctor: e.target.value })} /><datalist id="rx-doctors">{doctors.map((d) => <option key={d} value={d} />)}</datalist></Field>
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

/** Answer an online order: refuse the whole order or some medicines, each with a reason the customer reads on the customer page.
 *  Reasons are remembered per medicine, so the next order for it gets the same answer ready (or a suggested one). */
function OnlineAnswer({ p, set, items }: { p: Prescription; set: (x: Partial<Prescription>) => void; items: { id: string; name: string; strength?: string; generic?: string; rx?: boolean }[] }) {
  const { L, s } = useSettings();
  const stock = useLiveQuery(() => stockMap(), []) || new Map<string, number>();
  const [reasons, setReasons] = useState<Reasons>({});
  const [extra, setExtra] = useState(''); const [sent, setSent] = useState('');
  useEffect(() => { void getReasons().then(setReasons); }, []);
  const ar = s.lang !== 'en';
  const alt = (l: RxLine) => { const it = items.find((i) => i.id === l.itemId); if (!it?.generic) return undefined; const a = items.find((i) => i.id !== it.id && i.generic && norm(i.generic) === norm(it.generic!) && (stock.get(i.id) || 0) > 0); return a ? `${a.name}${a.strength ? ' ' + a.strength : ''}` : undefined; };
  const sug = (l: RxLine) => suggestReason(l, { reasons, rx: items.find((i) => i.id === l.itemId)?.rx, stock: l.itemId ? stock.get(l.itemId) || 0 : 0, hasImage: !!p.image, alt: alt(l), ar });
  const toggle = (i: number, on: boolean) => set({ lines: p.lines.map((l, k) => (k === i ? { ...l, refused: on, reason: on ? l.reason || sug(l) : l.reason } : l)) });
  const setReason = (i: number, r: string) => set({ lines: p.lines.map((l, k) => (k === i ? { ...l, reason: r } : l)) });
  const refused = p.lines.filter((l) => l.refused);
  const message = [
    ...refused.map((l) => `• ${l.name}: ${l.reason || ''}`),
    extra.trim(),
  ].filter(Boolean).join('\n');
  async function send(state: 'ready' | 'unavailable' | 'received') {
    const all = { ...p, webState: state, webReason: message || undefined };
    await db.prescriptions.put(all); set({ webState: state, webReason: message || undefined });
    await rememberReasons(p.lines); setReasons(await getReasons());
    await setWebState(p.id, state, message || undefined);
    setSent(L('انبعت للزبون ✓', 'Sent to the customer ✓'));
  }
  return (
    <div className="col" style={{ gap: 8 }} data-tour="rx-answer">
      {p.lines.length > 0 && <>
        <b className="small">{L('الطلب: علّمي اللي ما رح تعطيه، والسبب بيوصل للزبون', 'The order: mark what you will not give; the reason reaches the customer')}</b>
        {p.lines.map((l, i) => {
          const it = items.find((x) => x.id === l.itemId); const st = l.itemId ? stock.get(l.itemId) || 0 : 0;
          return (
            <div key={i} className="col" style={{ gap: 4, padding: 8, borderRadius: 10, border: '1px solid var(--line)', background: l.refused ? 'var(--green-2)' : undefined }}>
              <div className="spread small" style={{ gap: 8 }}>
                <span><b>{l.name}</b> × <span className="num">{l.qty || 1}</span> {it?.rx && <span className="pill a">{L('بوصفة', 'Rx')}</span>} <span className={st > 0 ? 'ok' : 'muted'}>{l.itemId ? (st > 0 ? L('متوفر', 'in stock') + ' ' : L('خالص', 'out of stock')) : L('مش من أصنافك', 'not in your items')}{st > 0 && <span className="num">{st}</span>}</span></span>
                <label className="check small"><input type="checkbox" checked={!!l.refused} onChange={(e) => toggle(i, e.target.checked)} />{L('ما منعطيه', 'Refuse')}</label>
              </div>
              {l.refused && <input className="in" value={l.reason || ''} onChange={(e) => setReason(i, e.target.value)} placeholder={L('السبب', 'Reason')} aria-label={L('السبب', 'Reason')} />}
              {l.refused && reasons[(l.itemId || 'n:' + norm(l.name))] && l.reason === reasons[(l.itemId || 'n:' + norm(l.name))] && <span className="small muted">{L('نفس السبب اللي كتبتيه آخر مرة لهالدوا', 'Same reason you used last time for this medicine')}</span>}
            </div>);
        })}
      </>}
      <input className="in" value={extra} onChange={(e) => setExtra(e.target.value)} placeholder={L('كلمة للزبون (اختياري): مثلاً "تعا بعد الساعة 5"', 'A note to the customer (optional)')} aria-label={L('كلمة للزبون', 'Note to the customer')} />
      {message && <div className="small" style={{ whiteSpace: 'pre-wrap', padding: 8, borderRadius: 10, background: 'var(--seg)' }}>{L('الزبون رح يشوف:', 'The customer will see:')}{'\n'}{message}</div>}
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <button className="btn sm pri" disabled={p.lines.length > 0 && refused.length === p.lines.length} onClick={() => send('ready')}>{refused.length ? L('جاهز (الباقي) للاستلام', 'Ready (the rest) for pickup') : L('جاهز للاستلام', 'Ready for pickup')}</button>
        <button className="btn sm" onClick={() => { if (!refused.length && !extra.trim()) set({ lines: p.lines.map((l) => ({ ...l, refused: true, reason: l.reason || sug(l) })) }); else void send('unavailable'); }}>{refused.length || extra.trim() ? L('ارفضي الطلب وابعتي السبب', 'Refuse with the reason') : L('ارفضي الطلب كلو', 'Refuse the whole order')}</button>
        {message && <button className="btn sm ghost" onClick={() => send(p.webState === 'unavailable' ? 'unavailable' : p.webState === 'ready' ? 'ready' : 'received')}>{L('ابعتي الرد بس', 'Send the answer only')}</button>}
      </div>
      {sent && <span className="small ok">{sent}</span>}
    </div>
  );
}

/** Which doctors' prescriptions come to the pharmacy most: count, dispensed, sales from them, top medicines, last one. */
function Doctors() {
  const { L } = useSettings();
  const { can } = useAuth();
  const rows = useLiveQuery(async () => {
    const [rxs, sales] = await Promise.all([db.prescriptions.toArray(), db.sales.toArray()]);
    const by = new Map<string, { name: string; n: number; done: number; revenue: number; last: number; meds: Map<string, number>; patients: Set<string> }>();
    for (const r of rxs) {
      const d = (r.doctor || '').replace(/^(د\.?|دكتور|الدكتور|Dr\.?)\s*/i, '').trim(); if (!d) continue;
      const k = norm(d); const x = by.get(k) || { name: d, n: 0, done: 0, revenue: 0, last: 0, meds: new Map(), patients: new Set() };
      x.n++; if (r.status === 'dispensed') x.done++; x.last = Math.max(x.last, r.at);
      if (r.patient || r.customerId) x.patients.add(r.customerId || norm(r.patient || ''));
      for (const l of r.lines) x.meds.set(l.name, (x.meds.get(l.name) || 0) + 1);
      for (const sale of sales) if (sale.prescriptionId === r.id && !sale.returned) x.revenue += sale.total;
      by.set(k, x);
    }
    return [...by.values()].sort((a, b) => b.n - a.n);
  }, []);
  if (!rows) return <Skeleton />;
  return (
    <div className="card col" data-tour="rx-doctors">
      <div className="small muted">{L('من اسم الطبيب بكل وصفة (اكتبيه أو بيقراه الذكاء الاصطناعي من الصورة). الأسماء المكتوبة قبل بتطلع اقتراحات لما تكتبي، مشان ينكتب نفس الاسم كل مرة.', 'From the doctor on each prescription (typed or read by the AI). Names used before are suggested as you type, so each doctor is written the same way.')}<Help id="rx.doctors" /></div>
      {rows.length ? <div className="scroll"><table className="tbl stack"><thead><tr><th>{L('الطبيب', 'Doctor')}</th><th>{L('وصفات', 'Prescriptions')}</th><th>{L('انصرفت', 'Dispensed')}</th><th>{L('مرضى', 'Patients')}</th>{can('reports') && <th>{L('مبيع منها', 'Sales from them')}</th>}<th>{L('أكتر أدوية', 'Top medicines')}</th><th>{L('آخر وصفة', 'Last')}</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.name}>
          <td data-l={L('الطبيب', 'Doctor')}><b>{r.name}</b></td>
          <td data-l={L('وصفات', 'Prescriptions')}><b className="num">{r.n}</b></td>
          <td data-l={L('انصرفت', 'Dispensed')}><span className="num">{r.done}</span></td>
          <td data-l={L('مرضى', 'Patients')}><span className="num">{r.patients.size}</span></td>
          {can('reports') && <td data-l={L('مبيع منها', 'Sales from them')}><Money v={r.revenue} /></td>}
          <td data-l={L('أكتر أدوية', 'Top medicines')} className="small">{[...r.meds.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k).join('، ')}</td>
          <td data-l={L('آخر وصفة', 'Last')}><span className="num">{fmtDate(r.last)}</span></td>
        </tr>)}</tbody></table></div> : <Empty>{L('لسا ما في وصفات فيها اسم طبيب.', 'No prescriptions with a doctor yet.')}</Empty>}
    </div>
  );
}
