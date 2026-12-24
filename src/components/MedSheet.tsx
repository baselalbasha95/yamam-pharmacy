// The patient's medicine sheet (v0.37): what to take when, on paper or WhatsApp. Every amount is typed by the pharmacist; nothing is suggested.
import { useEffect, useState } from 'react';
import { db, type Customer, type MedPlan } from '../db';
import { useSettings } from '../settings';
import { addDays, startOfDay, today } from '../util';
import { waNumber } from '../pages/Customers';
import { Help } from './Help';
import { Field, Icon, Modal } from './ui';

const TIMES = [['morning', 'الصبح', 'Morning', '🌅'], ['noon', 'الضهر', 'Noon', '☀️'], ['evening', 'المسا', 'Evening', '🌆'], ['night', 'قبل النوم', 'Bedtime', '🌙']] as const;
type LL = (a: string, e: string) => string;
export const foodLabel = (f: MedPlan['food'], L: LL) => (f === 'before' ? L('قبل الأكل', 'before food') : f === 'after' ? L('بعد الأكل', 'after food') : f === 'with' ? L('مع الأكل', 'with food') : '');
const filled = (m: MedPlan) => TIMES.some(([k]) => m[k]?.trim()) || !!m.note?.trim();

export function medMessage(meds: MedPlan[], who: string, pharmacy: string, L: LL) {
  const out = [L(`جدول أدوية ${who}`, `${who}: medicine times`), ''];
  for (const [k, ar, en, ic] of TIMES) { const now = meds.filter((m) => m[k]?.trim()); if (now.length) out.push(`${ic} *${L(ar, en)}*`, ...now.map((m) => `• ${m.name}: ${m[k]!.trim()}${m.food ? ` (${foodLabel(m.food, L)})` : ''}`), ''); }
  const notes = meds.filter((m) => m.note?.trim()); if (notes.length) out.push(`📝 *${L('ملاحظات', 'Notes')}*`, ...notes.map((m) => `• ${m.name}: ${m.note!.trim()}`), '');
  out.push(L('لا توقف أو تغيّر أي دوا بلا ما تسأل الطبيب أو الصيدلي.', 'Do not stop or change a medicine without asking your doctor or pharmacist.'), pharmacy);
  return out.join('\n');
}

export function MedSheet({ c, onClose }: { c: Customer; onClose: () => void }) {
  const { L, s } = useSettings();
  const [meds, setMeds] = useState<MedPlan[] | null>(null); const [names, setNames] = useState<{ id: string; name: string }[]>([]); const [saved, setSaved] = useState(true);
  useEffect(() => { void (async () => { setNames((await db.items.orderBy('name').toArray()).map((i) => ({ id: i.id, name: [i.name, i.strength].filter(Boolean).join(' ') }))); setMeds((await db.customers.get(c.id))?.meds || []); })(); }, [c.id]);
  const change = (m: MedPlan[]) => { setMeds(m); setSaved(false); };
  const set = (k: number, p: Partial<MedPlan>) => change(meds!.map((m, j) => (j === k ? { ...m, ...p } : m)));
  const clean = (meds || []).filter((m) => m.name.trim()), missing = clean.filter((m) => !filled(m)), ok = clean.length > 0 && !missing.length;
  async function save() { await db.customers.update(c.id, { meds: clean }); setSaved(true); }
  /** Bring the names only (chronic medicines, and what they bought in the last two months). The times stay empty. */
  async function bring() {
    const cur = await db.customers.get(c.id), have = new Set(clean.flatMap((m) => [m.itemId || '', m.name])), add: MedPlan[] = [];
    const push = (itemId: string | undefined, name: string) => { const full = names.find((x) => x.id === itemId)?.name || name; if (have.has(itemId || full) || have.has(full)) return; have.add(itemId || full); have.add(full); add.push({ itemId, name: full }); };
    for (const r of cur?.refills || []) push(r.itemId, r.name);
    const since = startOfDay(addDays(today(), -60));
    for (const x of await db.sales.where('customerId').equals(c.id).toArray()) if (!x.returned && x.at >= since) for (const l of x.lines) push(l.itemId, l.name);
    change([...clean, ...add]);
  }
  const cols = TIMES.filter(([t]) => clean.some((m) => m[t]?.trim())), hasFood = clean.some((m) => m.food), hasNote = clean.some((m) => m.note?.trim()); // empty columns only make the paper narrower
  const msg = medMessage(clean, c.name, s.pharmacyName, L);
  return (
    <Modal title={L('جدول أدوية ', 'Medicine sheet: ') + c.name} onClose={() => { if (saved || confirm(L('في تعديلات ما انحفظت. تسكير بلا حفظ؟', 'There are unsaved changes. Close without saving?'))) onClose(); }} footer={<>
      <button className="btn" disabled={!ok} onClick={async () => { await save(); setTimeout(() => window.print(), 60); }}><Icon n="print" />{L('اطبعي', 'Print')}</button>
      {ok ? <a className="btn" data-tour="meds-wa" target="_blank" rel="noreferrer" onClick={() => void save()} href={`https://wa.me/${c.phone ? waNumber(c.phone) : ''}?text=${encodeURIComponent(msg)}`}><Icon n="whatsapp" />{L('واتساب', 'WhatsApp')}</a> : <button className="btn" disabled><Icon n="whatsapp" />{L('واتساب', 'WhatsApp')}</button>}
      <button className="btn pri" onClick={save} disabled={saved}>{saved ? L('محفوظ', 'Saved') : L('حفظ', 'Save')}</button></>}>
      <div className="small muted" data-tour="meds-sheet">{L('اكتبي قديش بياخد بكل وقت (مثلاً: حبة، نص حبة، 5 مل) واتركي الباقي فاضي. الجرعات من الوصفة أو منك، التطبيق ما بيقترح جرعة.', 'Type how much at each time (e.g. 1 tablet, 5 ml) and leave the rest empty. Doses come from the prescription or from you; the app never suggests one.')}<Help id="customers.meds" /></div>
      <datalist id="meds-items">{names.map((n) => <option key={n.id} value={n.name} />)}</datalist>
      {meds?.map((m, k) => (
        <div key={k} className="card col" style={{ padding: 12, gap: 8 }} data-med={k}>
          <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-end' }}><div style={{ flex: 1 }}><Field label={L('الدوا', 'Medicine')}><input className="in" list="meds-items" value={m.name} onChange={(e) => set(k, { name: e.target.value, itemId: names.find((n) => n.name === e.target.value)?.id })} /></Field></div><button className="btn sm ghost danger" onClick={() => change(meds.filter((_, j) => j !== k))}>{L('حذف', 'Remove')}</button></div>
          <div className="meds-times">{TIMES.map(([t, ar, en]) => <label key={t} className="col small" style={{ gap: 2 }}><span>{L(ar, en)}</span><input className="in" value={m[t] || ''} onChange={(e) => set(k, { [t]: e.target.value })} aria-label={L(ar, en)} /></label>)}</div>
          <div className="form"><Field label={L('الأكل', 'Food')}><select className="in" value={m.food || ''} onChange={(e) => set(k, { food: (e.target.value || undefined) as MedPlan['food'] })}><option value="">—</option>{(['before', 'after', 'with'] as const).map((f) => <option key={f} value={f}>{foodLabel(f, L)}</option>)}</select></Field>
            <Field label={L('ملاحظة', 'Note')}><input className="in" value={m.note || ''} onChange={(e) => set(k, { note: e.target.value })} placeholder={L('مثلاً: لمدة 7 أيام', 'e.g. for 7 days')} /></Field></div>
          {m.name.trim() && !filled(m) && <span className="pill a" style={{ alignSelf: 'flex-start' }}>{L('اكتبي وقتو أو ملاحظة', 'Write a time or a note')}</span>}
        </div>))}
      <div className="row"><button className="btn sm" onClick={() => change([...(meds || []), { name: '' }])}><Icon n="plus" />{L('دوا', 'Medicine')}</button><button className="btn sm" onClick={bring}>{L('جيبي أسماء أدويتو (المزمنة وآخر شهرين)', 'Bring their medicines (chronic and last 2 months)')}</button></div>
      {missing.length > 0 && <div className="small muted">{L('الطباعة والواتساب بيفتحوا لما كل دوا يكون إلو وقت أو ملاحظة.', 'Print and WhatsApp open once every medicine has a time or a note.')}</div>}
      {ok && <div className="print-area wide"><div className="meds-print">
        <div className="spread"><b style={{ fontSize: 18 }}>{s.pharmacyName}</b><span className="num">{today()}</span></div>
        <div style={{ margin: '6px 0 10px', fontSize: 15 }}>{L('جدول أدوية', 'Medicine times for')}: <b>{c.name}</b></div>
        <table><thead><tr><th>{L('الدوا', 'Medicine')}</th>{cols.map(([k, ar, en]) => <th key={k}>{L(ar, en)}</th>)}{hasFood && <th>{L('الأكل', 'Food')}</th>}{hasNote && <th>{L('ملاحظة', 'Note')}</th>}</tr></thead>
          <tbody>{clean.map((m, k) => <tr key={k}><td><b>{m.name}</b></td>{cols.map(([t]) => <td key={t}>{m[t]}</td>)}{hasFood && <td>{foodLabel(m.food, L)}</td>}{hasNote && <td>{m.note}</td>}</tr>)}</tbody></table>
        <div style={{ marginTop: 10, fontSize: 12 }}>{L('لا توقف أو تغيّر أي دوا بلا ما تسأل الطبيب أو الصيدلي.', 'Do not stop or change a medicine without asking your doctor or pharmacist.')}</div>
      </div></div>}
    </Modal>
  );
}
