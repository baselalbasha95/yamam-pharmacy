import { addOrderCustomer, setWebState, getReasons, rememberReasons, suggestReason, syncOrders, removeRx, readPrescription, webSent, type ReadLine, type Reasons, type WebRx } from '../orders';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { db, uid, usableMap, type Prescription, type RxLine } from '../db';
import { useSettings } from '../settings';
import { Help } from '../components/Help';
import { useNav } from '../App';
import { Empty, Field, Icon, Modal, Money, PhotoPick, Skeleton, AmountInput, PageTabs, Qty, useOnce } from '../components/ui';
import { useAuth } from '../auth';
import type { PartName } from '../parts';
import { fmtDate, fullName, imageToDataURL, norm } from '../util';
import { matchMedicine } from '../match';
import { DoseLabels } from './InventoryExtras';
import { ControlledLog, InjectionLog } from './RxExtras';

type RxTab = 'open' | 'delivery' | 'dispensed' | 'logs';
type Log = 'controlled' | 'injections' | 'doctors';
const LOGS: Log[] = ['controlled', 'injections', 'doctors'];

export default function Prescriptions() {
  const { L } = useSettings();
  const { param } = useNav();
  const [tab, setTab] = useState<RxTab>(() => { const p = param || location.hash.split('/')[1] || ''; return LOGS.includes(p as Log) ? 'logs' : p === 'delivery' || p === 'dispensed' ? p : 'open'; });
  const [log, setLog] = useState<Log>(() => { const p = param || location.hash.split('/')[1] || ''; return LOGS.includes(p as Log) ? (p as Log) : 'controlled'; });
  const [edit, setEdit] = useState<Prescription | 'new' | null>(param === 'new' ? 'new' : null);
  useEffect(() => { if (param?.startsWith('open:')) void db.prescriptions.get(param.slice(5)).then((p) => p && setEdit(p)); }, [param]); // from the orders on the sell page
  const list = useLiveQuery((): Promise<Prescription[]> => (tab === 'logs' ? Promise.resolve([]) : tab === 'delivery' ? db.prescriptions.where('status').equals('open').filter((p) => !!p.delivery).reverse().sortBy('at') : db.prescriptions.where('status').equals(tab).reverse().sortBy('at')), [tab]) || [];
  const waiting = useLiveQuery(() => db.prescriptions.where('status').equals('open').filter((p) => p.webState !== 'unavailable').count(), []) || 0;
  const customers = useLiveQuery(() => db.customers.toArray(), []) || [];
  const deliveries = useLiveQuery(() => db.prescriptions.where('status').equals('open').filter((p) => !!p.delivery && !p.delivery.done && p.webState !== 'unavailable').count(), []) || 0;
  const [bell, setBell] = useState(typeof Notification !== 'undefined' && Notification.permission === 'default');
  useEffect(() => { void syncOrders(); }, []);
  return (
    <>
      <div className="head"><h1>{L('الوصفات', 'Prescriptions')}<Help id="rx" /></h1><button className="btn pri" data-tour="rx-new" onClick={() => setEdit('new')}><Icon n="camera" />{L('وصفة جديدة', 'New prescription')}</button></div>
      {bell && <div className="alert g row" style={{ justifyContent: 'space-between' }} data-tour="rx-bell"><span>{L('بدك إشعار لما يوصل طلب من صفحة الزبائن؟', 'Get a notification when a customer orders from the customer page?')}</span><button className="btn sm pri" onClick={async () => { try { await Notification.requestPermission(); } catch { /* unsupported */ } setBell(false); }}>{L('إيه، نبّهني', 'Yes, notify me')}</button></div>}
      <PageTabs tour="rx-tabs" value={tab} onPick={setTab} tabs={[['open', L('ناطرة', 'Waiting'), waiting], ['delivery', L('توصيل', 'Delivery'), deliveries], ['dispensed', L('مصروفة', 'Dispensed')], ['logs', L('السجلات', 'Logs')]]} />
      {tab === 'logs' && <>
        <div className="seg" data-tour="rx-logs" style={{ alignSelf: 'flex-start' }}>{([['controlled', L('المخدّرات', 'Controlled drugs')], ['injections', L('الحقن', 'Injections')], ['doctors', L('الأطباء', 'Doctors')]] as [Log, string][]).map(([k, t]) => <button key={k} data-log={k} className={log === k ? 'on' : ''} aria-pressed={log === k} onClick={() => setLog(k)}>{t}</button>)}</div>
        {log === 'doctors' ? <Doctors /> : log === 'controlled' ? <ControlledLog /> : <InjectionLog />}</>}
      <div className="grid">
        {list.map((p) => (
          <button key={p.id} className="card col" style={{ textAlign: 'start', cursor: 'pointer', gap: 6 }} onClick={() => setEdit(p)}>
            {p.image && <img src={p.image} alt="" style={{ width: '100%', height: 120, objectFit: 'cover', borderRadius: 10 }} />}
            {(p as WebRx).photoPending && !p.image && <span className="pill a" style={{ alignSelf: 'flex-start' }}>{(p as WebRx).photoPending === 'gone' ? L('صورة الوصفة ما وصلت', 'Prescription photo missing') : L('صورة الوصفة لسا ما نزلت', 'Photo not here yet')}</span>}
            {p.source === 'online' && <span className="row" style={{ gap: 4 }}><span className="pill g" data-tour="rx-online">{L('طلب أونلاين', 'Online order')}</span>{p.delivery && <span className="pill a">{L('توصيل', 'Delivery')}</span>}{p.webState === 'unavailable' && <span className="pill r">{L('ما انقبل', 'Refused')}</span>}{p.webState === 'ready' && <span className="pill">{L('جاهز', 'Ready')}</span>}{p.lines.some((l) => l.refused) && p.webState !== 'unavailable' && <span className="pill a">{L('في دوا مرفوض', 'Part refused')}</span>}</span>}
            {p.delivery && <span className="small" style={{ whiteSpace: 'pre-wrap' }}>📍 {p.delivery.address}{p.delivery.time ? ' · ' + p.delivery.time : ''}{p.delivery.done ? ' · ' + L('انوصل ✓', 'delivered ✓') : ''}</span>}
            <b>{p.patient || customers.find((c) => c.id === p.customerId)?.name || L('بدون اسم', 'No name')}</b>
            {p.phone && <span className="small num" dir="ltr" style={{ alignSelf: 'flex-start' }}>{p.phone}</span>}
            <span className="small muted">{p.doctor && `${L('د.', 'Dr.')} ${p.doctor} · `}<span className="num">{fmtDate(p.at)}</span></span>
            <span className="small">{p.lines.map((l) => l.name).join('، ')}</span>
          </button>))}
      </div>
      {!list.length && tab !== 'logs' && <Empty>{L('ما في وصفات', 'No prescriptions')}</Empty>}
      {edit && <RxModal key={edit === 'new' ? 'new' : edit.id} rx={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

export function RxModal({ rx, onClose }: { rx: Prescription | null; onClose: () => void }) {
  const { L, s } = useSettings();
  const { go } = useNav();
  const { can } = useAuth();
  const [p, setP] = useState<WebRx>(rx || { id: uid(), at: Date.now(), lines: [], status: 'open' });
  const [saving, once] = useOnce();
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [labels, setLabels] = useState(false);
  const items = useLiveQuery(() => db.items.toArray(), []) || [];
  const customers = useLiveQuery(() => db.customers.orderBy('name').toArray(), []) || [];
  const doctors = useLiveQuery(async () => [...new Set((await db.prescriptions.toArray()).map((x) => (x.doctor || '').trim()).filter(Boolean))].sort(), []) || []; // the same doctor is written the same way every time
  const set = (x: Partial<Prescription>) => setP((o) => ({ ...o, ...x }));
  const setLine = (i: number, x: Partial<RxLine>) => set({ lines: p.lines.map((l, k) => (k === i ? { ...l, ...x } : l)) });

  // What arrives while the window is open (the photo, the AI reading, another device) is shown, except in what was changed here.
  const base = useRef(rx);
  const live = useLiveQuery(() => db.prescriptions.get(p.id), [p.id]);
  useEffect(() => {
    const b = base.current as unknown as Record<string, unknown> | null, l = live as unknown as Record<string, unknown> | undefined; if (!b || !l) return;
    base.current = live!;
    setP((o) => { const n = { ...o } as unknown as Record<string, unknown>; for (const k of new Set([...Object.keys(b), ...Object.keys(l)])) if (JSON.stringify(n[k]) === JSON.stringify(b[k])) n[k] = l[k]; return n as unknown as WebRx; });
  }, [live]);
  /** Save only what was changed here. */
  async function store(x: WebRx): Promise<boolean> {
    const b = base.current as unknown as Record<string, unknown> | null, n = x as unknown as Record<string, unknown>;
    if (!b) { await db.prescriptions.put(x); return true; }
    if (!(await db.prescriptions.get(x.id))) { alert(L('هالوصفة أو الطلب انحذف من جهاز تاني، فما انحفظ شي.', 'This prescription or order was deleted on another device, so nothing was saved.')); onClose(); return false; }
    const patch = Object.fromEntries(Object.keys({ ...b, ...n }).filter((k) => !k.startsWith('_') && k !== 'updatedAt' && JSON.stringify(n[k]) !== JSON.stringify(b[k])).map((k) => [k, n[k]])) as Partial<Prescription>;
    if (Object.keys(patch).length) await db.prescriptions.update(x.id, patch);
    return true;
  }
  // written lines that could be one of several boxes: a person chooses
  const unclear = (l: ReadLine) => { if (l.itemId || l.refused || !l.name.trim()) return null; const by = matchMedicine(items, l.name).options; if (by.length) return { same: true, options: by }; const g = l.generic ? matchMedicine(items, l.name, { generic: l.generic }).options : []; return g.length ? { same: false, options: g } : null; };

  async function onPhoto(file: File) { const img = await imageToDataURL(file); set({ image: img }); await readImage(img); }
  async function readImage(img: string) {
    setErr(''); setBusy(true);
    try {
      const out = await readPrescription(s.ai, img, items);
      setP((o) => ({ ...o, patient: out.patient || o.patient, doctor: out.doctor || o.doctor, lines: out.lines }));
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  async function save(dispense = false) {
    const open = dispense ? p.lines.filter((l) => unclear(l)?.same) : [];
    if (open.length && !confirm(L('هالأدوية لسا ما اخترتي تركيزها، وما رح تطلع بالفاتورة:', 'The strength of these medicines is not chosen yet, so they will not be on the invoice:') + '\n' + open.map((l) => '• ' + l.name).join('\n') + '\n' + L('تكملي بلاها؟', 'Continue without them?'))) return;
    if (!(await store(p))) return; onClose(); if (dispense) go('pos', 'rx:' + p.id);
  }
  async function remove() {
    const web = p.source === 'online' && p.status === 'open' && p.webState !== 'unavailable';
    if (!confirm(web ? L('تنحذف هالطلب؟ بينشال من كل الأجهزة، والزبون بيشوف إنو ما انقبل.', 'Delete this order? It goes from every device, and the customer sees that it was not accepted.') : L('تنحذف هالوصفة من كل الأجهزة؟', 'Delete this prescription from every device?'))) return;
    await removeRx(p); onClose();
  }

  return (
    <Modal dirty={!rx && (!!p.image || p.lines.length > 0)} title={rx ? L('الوصفة', 'Prescription') : L('وصفة جديدة', 'New prescription')} side onClose={onClose} footer={<>
      {rx && (p.status === 'open' || can('delete')) && <button className="btn danger" data-tour="rx-delete" disabled={saving} onClick={() => once(remove)}>{L('حذف', 'Delete')}</button>}
      <button className="btn" disabled={saving} onClick={() => once(() => save())}>{L('حفظ', 'Save')}</button>
      {p.status === 'open' && <button className="btn pri" onClick={() => once(() => save(true))} disabled={saving || !p.lines.some((l) => l.itemId && !l.refused)}><Icon n="cart" />{L('اصرف للبيع', 'Dispense')}</button>}</>}>
      <PhotoPick onFile={onPhoto} camLabel={p.image ? L('صوّر من جديد', 'Retake') : L('صوّر الوصفة', 'Photograph')} pickLabel={L('من الصور', 'From gallery')} />
      {p.source === 'online' && <div className="alert g col" style={{ gap: 8 }}>
        <b>{L('طلب من صفحة الزبائن', 'Order from the customer page')}</b>
        {p.delivery && <div className="card col rx-deliv" data-tour="rx-delivery" style={{ gap: 4 }}>
          <span className="row" style={{ gap: 6 }}><span className="pill a">{L('توصيل للبيت', 'Home delivery')}</span>{p.delivery.done && <span className="pill g">{L('انوصل ✓', 'Delivered ✓')}</span>}</span>
          <b style={{ whiteSpace: 'pre-wrap' }}>{p.delivery.address}</b>{p.delivery.time && <span className="small">{L('الوقت: ', 'Time: ')}{p.delivery.time}</span>}
          <label className="row small" style={{ gap: 6 }}>{L('أجرة التوصيل', 'Delivery fee')}<AmountInput style={{ width: 110 }} value={p.delivery.fee || 0} placeholder="0" onValue={(n) => set({ delivery: { ...p.delivery!, fee: n } })} /><span className="muted">{L('(0 = ببلاش هالمرة)', '(0 = free this time)')}</span></label>
          <div className="row" style={{ gap: 6 }}><a className="btn sm" href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.delivery.address)} target="_blank" rel="noreferrer">{L('على الخريطة', 'On the map')}</a>
            <button className="btn sm" onClick={() => set({ delivery: { ...p.delivery!, done: !p.delivery!.done } })}>{p.delivery.done ? L('لسا ما انوصل', 'Not delivered yet') : L('انوصل', 'Mark delivered')}</button></div>
        </div>}
        <span className="small">{L('اتصلي بالزبون أو ابعتيلو واتساب لتأكدي الطلب والسعر ووقت الاستلام أو التوصيل. والزبون بيشوف حالة طلبو بصفحة الزبائن.', 'Call or WhatsApp the customer to confirm the order. The customer sees its state on the customer page.')}</span>
        <span className="small muted" data-tour="rx-webstate">{L('حالة الطلب عند الزبون:', 'State shown to the customer:')} <b>{({ received: L('وصل', 'Received'), ready: L('جاهز', 'Ready'), done: L('انستلم', 'Collected'), unavailable: L('ما انقبل', 'Not accepted') } as Record<string, string>)[p.webState || 'received']}</b>{live?.webState && (live.webState !== 'received' || live.webReason) && !webSent(live) && <> <span className="pill a" data-tour="rx-unsent">{L('ناطر النت، لسا ما وصل للزبون', 'Waiting for internet, not with the customer yet')}</span></>}</span>
        {(live as WebRx | undefined)?.webGone && <div className="alert small">{L('هالطلب ما عاد موجود عالموقع، فالزبون ما رح يشوف الرد. اتصلي فيه.', 'This order is no longer on the site, so the customer will not see the answer. Please call.')}</div>}
        <OnlineAnswer p={p} set={set} store={store} items={items} />
        <div className="row" style={{ gap: 8 }} data-tour="rx-addcust">
          {p.customerId
            ? <span className="pill g">{L('زبون مسجّل: ', 'On file: ')}{customers.find((c) => c.id === p.customerId)?.name || p.patient}</span>
            : (p.patient || p.phone) && <button className="btn sm pri" disabled={saving} onClick={() => once(async () => { const id = await addOrderCustomer(p); if (id) set({ customerId: id }); })}><Icon n="plus" />{L('ضيفيه عالزبائن', 'Add to customers')}</button>}
          {!p.customerId && <span className="small muted">{L('بكبسة وحدة: اسمو ورقمو بينحفظوا بالزبائن، وطلباتو الجاية بتنربط فيه لحالها.', 'One tap: name and phone are saved as a customer, and later orders link by themselves.')}</span>}
        </div>
        {p.phone && <div className="row" style={{ gap: 8 }}>
          <a className="btn sm" href={`tel:${p.phone.replace(/[^\d+]/g, '')}`}>{L('اتصال', 'Call')} <span className="num" dir="ltr">{p.phone}</span></a>
          <a className="btn sm pri" target="_blank" rel="noreferrer" href={`https://wa.me/${p.phone.replace(/[^\d]/g, '').replace(/^0/, '963')}?text=${encodeURIComponent(L('مرحبا ' + (p.patient || '') + '، وصلنا طلبك من ' + s.pharmacyName + '.', 'Hello ' + (p.patient || '') + ', we received your order at ' + s.pharmacyName + '.'))}`}>{L('واتساب', 'WhatsApp')}</a>
        </div>}
      </div>}
      {p.photoPending && !p.image && <div className="alert row" data-tour="rx-photo-pending" style={{ justifyContent: 'space-between', gap: 8 }}>
        <span>{p.photoPending === 'gone' ? L('الزبون بعت صورة وصفة بس ما وصلت. اطلبيها منو واتساب أو اتصلي فيه.', 'The customer sent a prescription photo but it did not arrive. Ask for it on WhatsApp or call.') : L('في صورة وصفة لسا ما نزلت. عم نرجع نجرّب لحالنا.', 'There is a prescription photo that has not come down yet. We keep trying.')}</span>
        {p.photoPending !== 'gone' && <button className="btn sm" disabled={saving} onClick={() => once(async () => { await syncOrders(); })}>{saving ? <span className="spin" /> : L('جرّبي هلق', 'Try now')}</button>}</div>}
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
      {p.lines.map((l, i) => { const u = unclear(l); return (
        <div key={i} className="card form" style={{ padding: 12 }}>
          {u && <div className={'col small' + (u.same ? ' alert' : '')} data-tour="rx-strength" style={{ gap: 6, gridColumn: '1 / -1' }}>
            <span>{u.same ? <><b>{L('اختاري أي دوا', 'Choose which medicine')}</b>{L(': الاسم أو التركيز المكتوب مش نفس اللي عندك بالزبط، فشوفي الوصفة واختاري.', ': the written name or strength is not exactly what you have, so look at the prescription and choose.')}</> : L('مش موجود بهالاسم. هدول نفس المادة الفعالة:', 'Not stocked under this name. These have the same ingredient:')}</span>
            <div className="row" style={{ gap: 6 }}>{u.options.slice(0, 8).map((it) => <button key={it.id} className="btn sm" onClick={() => setLine(i, { itemId: it.id })}>{fullName(it)}</button>)}</div></div>}
          <Field label={L('كما هو مكتوب', 'As written')}><input className="in" value={l.name} onChange={(e) => setLine(i, { name: e.target.value })} /></Field>
          <Field label={L('الصنف من المخزون', 'Stock item')}><select className="in" value={l.itemId || ''} onChange={(e) => setLine(i, { itemId: e.target.value || undefined })}><option value="">{L('غير موجود عندي', 'Not stocked')}</option>{items.map((it) => <option key={it.id} value={it.id}>{fullName(it)}</option>)}</select></Field>
          <Field label={L('الكمية', 'Qty')}><AmountInput int blank={1} value={l.qty || 1} onValue={(n) => setLine(i, { qty: n || 1 })} /></Field>
          <Field label={L('طريقة الاستعمال', 'Directions')}><input className="in" value={l.dose || ''} onChange={(e) => setLine(i, { dose: e.target.value })} /></Field>
          <button className="btn sm ghost danger" onClick={() => set({ lines: p.lines.filter((_, k) => k !== i) })}>{L('حذف السطر', 'Remove line')}</button>
        </div>); })}
      <div className="row"><button className="btn sm" onClick={() => set({ lines: [...p.lines, { name: '', qty: 1 }] })}><Icon n="plus" />{L('دواء', 'Medicine')}</button>{p.lines.length > 0 && <button className="btn sm" onClick={() => setLabels(true)}><Icon n="print" />{L('ملصقات الجرعة', 'Dose labels')}</button>}</div>
      {labels && <DoseLabels patient={p.patient || customers.find((c) => c.id === p.customerId)?.name || ''} lines={p.lines.map((l) => ({ name: ((it) => (it ? fullName(it) : l.name))(items.find((i) => i.id === l.itemId)), dose: l.dose }))} onClose={() => setLabels(false)} />}
      <Field label={L('ملاحظات', 'Notes')}><textarea className="in" value={p.notes || ''} onChange={(e) => set({ notes: e.target.value })} /></Field>
      <div className="small muted">{L('راجع قراءة الذكاء الاصطناعي دائماً قبل الصرف.', 'Always check the AI reading before dispensing.')}<Help id="rx.dispense" /></div>
    </Modal>
  );
}

/** Answer an online order: refuse the whole order or some medicines, each with a reason the customer reads on the customer page.
 *  Reasons are remembered per medicine, so the next order for it gets the same answer ready (or a suggested one). */
function OnlineAnswer({ p, set, store, items }: { p: Prescription; set: (x: Partial<Prescription>) => void; store: (x: Prescription) => Promise<boolean>; items: { id: string; name: string; strength?: string; generic?: string; rx?: boolean; parts?: number; partName?: PartName }[] }) {
  const { L, s } = useSettings();
  const stock = useLiveQuery(() => usableMap(), []) || new Map<string, number>();
  const [reasons, setReasons] = useState<Reasons>({});
  const [extra, setExtra] = useState(''); const [sent, setSent] = useState<'' | 'ok' | 'later'>(''); const [busy, once] = useOnce();
  useEffect(() => { void getReasons().then(setReasons); }, []);
  const ar = s.lang !== 'en';
  const alt = (l: RxLine) => { const it = items.find((i) => i.id === l.itemId); if (!it?.generic) return undefined; const a = items.find((i) => i.id !== it.id && i.generic && norm(i.generic) === norm(it.generic!) && (stock.get(i.id) || 0) > 0); return a ? fullName(a) : undefined; };
  const sug = (l: RxLine) => suggestReason(l, { reasons, rx: items.find((i) => i.id === l.itemId)?.rx, stock: l.itemId ? stock.get(l.itemId) || 0 : 0, hasImage: !!p.image, alt: alt(l), ar });
  const toggle = (i: number, on: boolean) => set({ lines: p.lines.map((l, k) => (k === i ? { ...l, refused: on, reason: on ? l.reason || sug(l) : l.reason } : l)) });
  const setReason = (i: number, r: string) => set({ lines: p.lines.map((l, k) => (k === i ? { ...l, reason: r } : l)) });
  const refused = p.lines.filter((l) => l.refused);
  const message = [
    ...refused.map((l) => `• ${l.name}: ${l.reason || ''}`),
    extra.trim(),
  ].filter(Boolean).join('\n');
  const send = (state: 'ready' | 'unavailable' | 'received') => once(async () => {
    setSent('');
    if (!(await store({ ...p, webState: state, webReason: message || undefined }))) return; set({ webState: state, webReason: message || undefined });
    await rememberReasons(p.lines); setReasons(await getReasons());
    setSent((await setWebState(p.id, state, message || undefined)) ? 'ok' : 'later');
  });
  return (
    <div className="col" style={{ gap: 8 }} data-tour="rx-answer">
      {p.lines.length > 0 && <>
        <b className="small">{L('الطلب: علّمي اللي ما رح تعطيه، والسبب بيوصل للزبون', 'The order: mark what you will not give; the reason reaches the customer')}</b>
        {p.lines.map((l, i) => {
          const it = items.find((x) => x.id === l.itemId); const st = l.itemId ? stock.get(l.itemId) || 0 : 0;
          return (
            <div key={i} className="col" style={{ gap: 4, padding: 8, borderRadius: 10, border: '1px solid var(--line)', background: l.refused ? 'var(--green-2)' : undefined }}>
              <div className="spread small" style={{ gap: 8 }}>
                <span><b>{l.name}</b> × <Qty v={l.qty || 1} i={it} /> {it?.rx && <span className="pill a">{L('بوصفة', 'Rx')}</span>} <span className={st > 0 ? 'ok' : 'muted'}>{l.itemId ? (st > 0 ? L('متوفر', 'in stock') + ' ' : L('خالص', 'out of stock')) : L('مش من أصنافك', 'not in your items')}{st > 0 && <Qty v={st} i={it} />}</span></span>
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
        <button className="btn sm pri" disabled={busy || (p.lines.length > 0 && refused.length === p.lines.length)} onClick={() => send('ready')}>{refused.length ? L('جاهز (الباقي) للاستلام', 'Ready (the rest) for pickup') : L('جاهز للاستلام', 'Ready for pickup')}</button>
        <button className="btn sm" disabled={busy} onClick={() => { if (!refused.length && !extra.trim()) set({ lines: p.lines.map((l) => ({ ...l, refused: true, reason: l.reason || sug(l) })) }); else void send('unavailable'); }}>{refused.length || extra.trim() ? L('ارفضي الطلب وابعتي السبب', 'Refuse with the reason') : L('ارفضي الطلب كلو', 'Refuse the whole order')}</button>
        {message && <button className="btn sm ghost" disabled={busy} onClick={() => send(p.webState === 'unavailable' ? 'unavailable' : p.webState === 'ready' ? 'ready' : 'received')}>{L('ابعتي الرد بس', 'Send the answer only')}</button>}
      </div>
      {busy && <span className="spin" />}
      {sent === 'ok' && <span className="small ok">{L('انبعت للزبون ✓', 'Sent to the customer ✓')}</span>}
      {sent === 'later' && !(p as WebRx).webGone && <div className="alert small">{L('انحفظ، بس لسا ما وصل للزبون: ناطر النت، ورح ينبعت لحالو. إذا مستعجلة اتصلي فيه.', 'Saved, but not with the customer yet: waiting for internet, it will be sent by itself. If it is urgent, call.')}</div>}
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
