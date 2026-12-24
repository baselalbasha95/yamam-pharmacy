// Controlled drugs (idea 12) and the injection log (idea 14).
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db, uid, audit, getCurrentUser, type Injection, type Item, type Prescription } from '../db';
import { useSettings } from '../settings';
import { qtyText } from '../parts';
import { Empty, Field, Icon, LineQty, Modal, PhotoPick, useOnce } from '../components/ui';
import { fmtDate, fmtTime, fullName, imageToDataURL, norm } from '../util';

/** This prescription is enough to sell these controlled drugs: doctor, patient, photo, and every one of them is on it. */
export const rxCovers = (rx: Prescription | undefined, items: Item[]) => !!(rx && rx.doctor?.trim() && rx.patient?.trim() && rx.image && items.every((i) => rx.lines.some((l) => l.itemId === i.id && !l.refused)));

/** Asked when an invoice holds a controlled drug: the doctor, the patient and a photo of the prescription are required.
 *  `rx` = the prescription or online order the invoice came from: the window opens filled from it, and what was missing is saved on it.
 *  Without one (or when she photographs another paper) a dispensed prescription is added. Its id goes back; the sale is linked to it. */
export function ControlledModal({ items, rx, patient: p0, customerId, onClose, onDone }: { items: { item: Item; qty: number }[]; rx?: Prescription; patient?: string; customerId?: string; onClose: () => void; onDone: (rxId: string) => Promise<void> | void }) {
  const { L } = useSettings();
  const [doctor, setDoctor] = useState(rx?.doctor || ''); const [patient, setPatient] = useState(rx?.patient || p0 || ''); const [image, setImage] = useState(rx?.image || ''); const [rxNo, setRxNo] = useState('');
  const [err, setErr] = useState(''); const [busy, once] = useOnce();
  async function save() {
    if (!doctor.trim() || !patient.trim() || !image) { setErr(L('لازم اسم الطبيب واسم المريض وصورة الوصفة.', 'The doctor, the patient and a photo of the prescription are required.')); return; }
    const who = { patient: patient.trim(), doctor: doctor.trim(), image };
    const note = L('دوا مخدّر', 'Controlled drug') + (rxNo.trim() ? ` · ${L('رقم الوصفة', 'Prescription no.')} ${rxNo.trim()}` : '');
    const lines = items.map((x) => ({ name: fullName(x.item), itemId: x.item.id, qty: x.qty }));
    let id = uid();
    const same = (a: string | undefined, b: string) => !a?.trim() || norm(a) === norm(b); // empty = still to be filled in
    if (rx && (!rx.image || rx.image === image) && same(rx.doctor, who.doctor) && same(rx.patient, who.patient)) {
      id = rx.id; // the same paper: complete it, so an online order closes with the sale
      await db.prescriptions.update(id, { ...who, notes: [rx.notes, note].filter(Boolean).join(' · '), lines: [...rx.lines, ...lines.filter((n) => !rx.lines.some((l) => l.itemId === n.itemId && !l.refused))] });
    } else await db.prescriptions.add({ id, at: Date.now(), customerId, ...who, status: 'dispensed', userId: getCurrentUser(), notes: note, lines });
    audit('controlled', `${items.map((x) => `${qtyText(x.qty, x.item, L)} × ${fullName(x.item)}`).join('، ')} · ${patient.trim()} · ${doctor.trim()}`);
    await onDone(id);
  }
  return (
    <Modal title={L('دوا مخدّر: سجّلي الوصفة', 'Controlled drug: record the prescription')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{L('إلغاء', 'Cancel')}</button><button className="btn pri" disabled={busy} onClick={() => once(save)}>{L('سجّلي وكمّلي البيع', 'Record and finish the sale')}</button></>}>
      <div className="alert r small" data-tour="pos-controlled">{L('بالفاتورة دوا مخدّر: ', 'This invoice has a controlled drug: ')}<b>{items.map((x) => fullName(x.item)).join('، ')}</b>. {L('ما بينباع إلا مع وصفة مسجّلة، وبيبين بسجل المخدّرات بالوصفات.', 'It is sold only with a recorded prescription, and shows in the controlled-drugs log under Prescriptions.')}</div>
      <div className="form">
        <Field label={L('اسم الطبيب', 'Doctor')}><input className="in" value={doctor} onChange={(e) => setDoctor(e.target.value)} /></Field>
        <Field label={L('اسم المريض', 'Patient')}><input className="in" value={patient} onChange={(e) => setPatient(e.target.value)} /></Field>
        <Field label={L('رقم الوصفة (إذا في)', 'Prescription no. (if any)')}><input className="in" dir="ltr" value={rxNo} onChange={(e) => setRxNo(e.target.value)} /></Field>
        <Field label={L('صورة الوصفة', 'Prescription photo')} wide><div className="row" style={{ gap: 10 }}>{image && <img src={image} alt="" style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 10 }} />}<PhotoPick small onFile={async (f) => setImage(await imageToDataURL(f, 1000, 0.75))} camLabel={L('صوّري', 'Camera')} pickLabel={L('من الصور', 'Gallery')} /></div></Field>
      </div>
      {err && <div className="alert r small">{err}</div>}
    </Modal>
  );
}

/** Every sale of a controlled drug, with its prescription (tab in Prescriptions). */
export function ControlledLog() {
  const { L } = useSettings();
  const data = useLiveQuery(async () => {
    const ctl = new Set((await db.items.filter((i) => !!i.controlled).toArray()).map((i) => i.id));
    const sales = (await db.sales.where('at').above(Date.now() - 366 * 864e5).toArray()).filter((x) => x.lines.some((l) => ctl.has(l.itemId))).sort((a, b) => b.at - a.at);
    const rx = new Map((await db.prescriptions.bulkGet(sales.map((x) => x.prescriptionId || '-'))).filter(Boolean).map((p) => [p!.id, p!]));
    const users = new Map((await db.users.toArray()).map((u) => [u.id, u.name]));
    return { ctl, sales, rx, users, count: ctl.size };
  }, []);
  const [img, setImg] = useState('');
  if (!data) return null;
  return (
    <div className="card col" data-tour="rx-controlled">
      <span className="small muted">{L('كل بيعة لدوا مخدّر بآخر سنة، مع الطبيب والمريض وصورة الوصفة. الدوا بيصير مخدّر من علامة «دوا مخدّر» بنافذتو.', 'Every sale of a controlled drug in the last year, with the doctor, the patient and the prescription photo. Mark a medicine controlled in its item window.')} {L('عدد الأدوية المعلّمة: ', 'Marked medicines: ')}<span className="num">{data.count}</span></span>
      <div className="scroll"><table className="tbl stack"><thead><tr><th>{L('التاريخ', 'Date')}</th><th>{L('الدوا', 'Medicine')}</th><th>{L('المريض', 'Patient')}</th><th>{L('الطبيب', 'Doctor')}</th><th>{L('الموظف', 'Staff')}</th><th>{L('الوصفة', 'Prescription')}</th></tr></thead>
        <tbody>{data.sales.map((x) => { const p = x.prescriptionId ? data.rx.get(x.prescriptionId) : undefined; return (
          <tr key={x.id}><td data-l={L('التاريخ', 'Date')}><span className="num">{fmtDate(x.at)} {fmtTime(x.at)}</span> <span className="small muted">#<span className="num">{x.no}</span></span>{x.returned && <span className="pill">{L('مرتجع', 'Returned')}</span>}</td>
            <td data-l={L('الدوا', 'Medicine')}>{x.lines.filter((l) => data.ctl.has(l.itemId)).map((l) => <div key={l.itemId}><LineQty l={l} /> × {l.name}</div>)}</td>
            <td data-l={L('المريض', 'Patient')}>{p?.patient || '—'}</td><td data-l={L('الطبيب', 'Doctor')}>{p?.doctor || '—'}</td><td data-l={L('الموظف', 'Staff')}>{data.users.get(x.userId || '') || '—'}</td>
            <td data-l={L('الوصفة', 'Prescription')}>{p?.image ? <button className="btn sm" onClick={() => setImg(p.image!)}><Icon n="camera" />{L('شوفي', 'View')}</button> : <span className="pill r">{L('بلا وصفة', 'No prescription')}</span>}</td></tr>); })}</tbody></table></div>
      {!data.sales.length && <Empty>{L('ما في مبيع لأدوية مخدّرة.', 'No controlled drugs sold.')}</Empty>}
      {img && <Modal title={L('صورة الوصفة', 'Prescription photo')} onClose={() => setImg('')}><img src={img} alt="" style={{ width: '100%', borderRadius: 12 }} /></Modal>}
    </div>
  );
}

const ROUTES: [Injection['route'], string, string][] = [['im', 'عضل', 'Intramuscular'], ['iv', 'وريد', 'Intravenous'], ['sc', 'تحت الجلد', 'Subcutaneous'], ['other', 'غير', 'Other']];

/** The injection room's log (idea 14): who, which medicine, how and when, by whom. */
export function InjectionLog() {
  const { L } = useSettings();
  const list = useLiveQuery(() => db.injections.orderBy('at').reverse().limit(300).toArray(), []) || [];
  const users = useLiveQuery(async () => new Map((await db.users.toArray()).map((u) => [u.id, u.name])), []);
  const [edit, setEdit] = useState<Injection | 'new' | null>(null);
  const todayN = list.filter((x) => fmtDate(x.at) === fmtDate(Date.now())).length;
  return (
    <div className="card col" data-tour="rx-injections">
      <div className="spread"><span className="small muted">{L('سجل الحقن بغرفة الإبر. اليوم: ', 'Injections given in the injection room. Today: ')}<span className="num">{todayN}</span></span><button className="btn sm pri" data-tour="inj-new" onClick={() => setEdit('new')}><Icon n="plus" />{L('حقنة جديدة', 'New injection')}</button></div>
      <div className="scroll"><table className="tbl stack"><thead><tr><th>{L('الوقت', 'Time')}</th><th>{L('المريض', 'Patient')}</th><th>{L('الدوا', 'Medicine')}</th><th>{L('الطريقة', 'Route')}</th><th>{L('مين أعطاها', 'Given by')}</th></tr></thead>
        <tbody>{list.map((x) => <tr key={x.id} className="click" onClick={() => setEdit(x)}><td data-l={L('الوقت', 'Time')}><span className="num">{fmtDate(x.at)} {fmtTime(x.at)}</span></td><td data-l={L('المريض', 'Patient')}><b>{x.patient}</b></td>
          <td data-l={L('الدوا', 'Medicine')}>{x.medicine}{x.dose && <span className="muted"> · {x.dose}</span>}</td><td data-l={L('الطريقة', 'Route')}>{L(...((ROUTES.find((r) => r[0] === x.route) || ROUTES[3]).slice(1) as [string, string]))}{x.site && <span className="muted"> · {x.site}</span>}</td><td data-l={L('مين أعطاها', 'Given by')}>{users?.get(x.userId || '') || '—'}</td></tr>)}</tbody></table></div>
      {!list.length && <Empty>{L('ما في حقن مسجّلة.', 'No injections recorded.')}</Empty>}
      {edit && <InjectionModal inj={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function InjectionModal({ inj, onClose }: { inj: Injection | null; onClose: () => void }) {
  const { L } = useSettings();
  const customers = useLiveQuery(() => db.customers.orderBy('name').toArray(), []) || [];
  const items = useLiveQuery(() => db.items.orderBy('name').toArray(), []) || [];
  const [d, setD] = useState<Injection>(inj || { id: uid(), at: Date.now(), patient: '', medicine: '', route: 'im' });
  const set = (p: Partial<Injection>) => setD((x) => ({ ...x, ...p }));
  async function save() {
    if (!d.patient.trim() || !d.medicine.trim()) return alert(L('لازم اسم المريض والدوا.', 'The patient and the medicine are required.'));
    await db.injections.put({ ...d, patient: d.patient.trim(), medicine: d.medicine.trim(), userId: d.userId || getCurrentUser() });
    if (!inj) audit('injection', `${d.medicine} · ${d.patient}`);
    onClose();
  }
  async function del() { if (inj && confirm(L('حذف هالسطر؟', 'Delete this entry?'))) { await db.injections.delete(inj.id); onClose(); } }
  return (
    <Modal title={inj ? L('حقنة', 'Injection') : L('حقنة جديدة', 'New injection')} onClose={onClose} footer={<>{inj && <button className="btn danger" onClick={del}>{L('حذف', 'Delete')}</button>}<button className="btn" onClick={onClose}>{L('إلغاء', 'Cancel')}</button><button className="btn pri" onClick={save}>{L('حفظ', 'Save')}</button></>}>
      <div className="form">
        <Field label={L('المريض', 'Patient')}><input className="in" list="inj-cust" value={d.patient} onChange={(e) => { const c = customers.find((x) => x.name === e.target.value); set({ patient: e.target.value, customerId: c?.id }); }} /><datalist id="inj-cust">{customers.map((c) => <option key={c.id} value={c.name} />)}</datalist></Field>
        <Field label={L('الدوا', 'Medicine')}><input className="in" list="inj-items" value={d.medicine} onChange={(e) => { const it = items.find((x) => fullName(x) === e.target.value); set({ medicine: e.target.value, itemId: it?.id }); }} /><datalist id="inj-items">{items.filter((i) => /amp|inj|حقن|أمبول|ابر|إبر/i.test(`${i.form || ''} ${i.name}`)).concat(items).slice(0, 400).map((i) => <option key={i.id} value={fullName(i)} />)}</datalist></Field>
        <Field label={L('الجرعة', 'Dose')}><input className="in" value={d.dose || ''} onChange={(e) => set({ dose: e.target.value })} /></Field>
        <Field label={L('الطريقة', 'Route')}><select className="in" value={d.route} onChange={(e) => set({ route: e.target.value as Injection['route'] })}>{ROUTES.map(([k, a, b]) => <option key={k} value={k}>{L(a, b)}</option>)}</select></Field>
        <Field label={L('المكان (مثلاً العضلة اليمين)', 'Site (e.g. right arm)')}><input className="in" value={d.site || ''} onChange={(e) => set({ site: e.target.value })} /></Field>
        <Field label={L('الطبيب (إذا في وصفة)', 'Doctor (if prescribed)')}><input className="in" value={d.doctor || ''} onChange={(e) => set({ doctor: e.target.value })} /></Field>
        <Field label={L('ملاحظات', 'Notes')} wide><input className="in" value={d.notes || ''} onChange={(e) => set({ notes: e.target.value })} /></Field>
      </div>
      <span className="small muted">{L('ملاحظة: هالسجل للمتابعة بس. الحقنة نفسها، إذا الدوا من عندكن، بتنباع من البيع متل العادة.', 'Note: this log is for follow-up only. If the medicine is from your stock, sell it from the sell page as usual.')}</span>
    </Modal>
  );
}
