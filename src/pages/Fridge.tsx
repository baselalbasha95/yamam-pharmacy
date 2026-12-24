// Fridge temperature log (v0.37): one tap twice a day, red outside 2–8 °C, with the list of medicines standing in the fridge.
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { audit, db, deviceId, getCurrentUser, uid } from '../db';
import { useAuth } from '../auth';
import { useSettings } from '../settings';
import { badTemp, readTemp, T_MAX, T_MIN } from '../fridge';
import { pinOf } from '../shop3d/packs';
import { Empty, Field, Icon } from '../components/ui';
import { Help } from '../components/Help';
import { fmtDate, fmtTime } from '../util';

export function FridgeTab() {
  const { L } = useSettings(); const { can } = useAuth();
  const [v, setV] = useState(''); const [note, setNote] = useState(''); const [err, setErr] = useState('');
  const rows = useLiveQuery(() => db.temps.orderBy('at').reverse().limit(200).toArray(), []) || [];
  const users = useLiveQuery(async () => new Map((await db.users.toArray()).map((u) => [u.id, u.name])), []);
  const inside = useLiveQuery(async () => (await db.items.toArray()).filter((i) => pinOf(i.shelf) === 'F'), []) || [];
  const last = rows[0];
  async function save() {
    const t = readTemp(v); if (t === null) { setErr(L('اكتبي الحرارة رقم، مثلاً 4.5', 'Type the temperature as a number, e.g. 4.5')); return; }
    await db.temps.add({ id: uid(), at: Date.now(), temp: t, note: note.trim() || undefined, userId: getCurrentUser(), device: deviceId() });
    if (badTemp(t)) await audit('fridge', `${t}°C${note.trim() ? ' · ' + note.trim() : ''}`);
    setV(''); setNote(''); setErr('');
  }
  return (
    <div className="card col" data-tour="fridge-log">
      <div className="spread"><h2>{L('حرارة البراد', 'Fridge temperature')}<Help id="items.fridge" /></h2><span className="small muted">{L('المطلوب: من', 'Wanted:')} <span className="num" dir="ltr">{T_MIN}</span> {L('لـ', 'to')} <span className="num" dir="ltr">{T_MAX}</span> °C</span></div>
      <form className="row" style={{ alignItems: 'flex-end' }} onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label={L('الحرارة هلق (°C)', 'Temperature now (°C)')}><span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}><input className="in" dir="ltr" inputMode="decimal" data-tour="fridge-temp" style={{ width: 110 }} value={v} onChange={(e) => setV(e.target.value)} placeholder="4" /><button type="button" className="btn sm" onClick={() => setV((x) => (x.startsWith('-') ? x.slice(1) : '-' + x))} aria-label={L('تحت الصفر', 'Below zero')} title={L('تحت الصفر', 'Below zero')}><span dir="ltr">+/−</span></button></span></Field>
        <Field label={L('ملاحظة (اختياري)', 'Note (optional)')}><input className="in" value={note} onChange={(e) => setNote(e.target.value)} placeholder={L('مثلاً: انقطعت الكهربا ساعتين', 'e.g. power was out for two hours')} /></Field>
        <button className="btn pri" type="submit"><Icon n="plus" />{L('سجّلي', 'Record')}</button>
      </form>
      {err && <div className="alert r small">{err}</div>}
      {last && badTemp(last.temp) && <div className="alert r col" style={{ gap: 4 }} data-fridge="bad">
        <b>{L('آخر قراءة برّا الحد: ', 'The last reading is out of range: ')}<span className="num" dir="ltr">{last.temp}°C</span></b>
        <span className="small">{L('شوفي الباب والكهربا، وخلّي أدوية البراد على جنب وما تنباع لحد ما تتأكدي من نشرة كل دوا أو من الشركة. ', 'Check the door and the power. Keep the fridge medicines aside and unsold until you confirm with each leaflet or the company. ')}{last.temp < T_MIN && L('الأنسولين واللقاحات إذا تجمّدت ما بتنستعمل. ', 'Insulin and vaccines must not be used once frozen. ')}{L('وسجّلي قراءة جديدة لما يرجع.', 'Record a new reading once it is back.')}</span>
        {inside.length > 0 && <span className="small">{L('أدوية البراد عندك: ', 'Your fridge medicines: ')}{inside.slice(0, 30).map((i) => i.name).join('، ')}{inside.length > 30 && '…'}</span>}
      </div>}
      <div className="scroll"><table className="tbl stack"><thead><tr><th>{L('الوقت', 'Time')}</th><th>{L('الحرارة', 'Temperature')}</th><th>{L('مين سجّل', 'By')}</th><th>{L('ملاحظة', 'Note')}</th><th></th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id}><td data-l={L('الوقت', 'Time')}><span className="num">{fmtDate(r.at)} {fmtTime(r.at)}</span></td><td data-l={L('الحرارة', 'Temperature')}><span className={'pill ' + (badTemp(r.temp) ? 'r' : 'g')}><span className="num" dir="ltr">{r.temp}°C</span></span></td><td data-l={L('مين سجّل', 'By')}>{users?.get(r.userId || '') || '—'}</td><td data-l={L('ملاحظة', 'Note')} className="small">{r.note}</td>
          <td>{can('delete') && <button className="btn sm ghost danger" onClick={async () => { if (!confirm(L('حذف هالقراءة؟', 'Delete this reading?'))) return; await db.temps.delete(r.id); await audit('fridge', `${L('حذف قراءة', 'reading deleted')} ${r.temp}°C ${fmtDate(r.at)} ${fmtTime(r.at)}`); }}>{L('حذف', 'Delete')}</button>}</td></tr>)}</tbody></table></div>
      {!rows.length && <Empty>{L('ما في قراءات لسا. سجّلي وحدة الصبح ووحدة المسا، والتطبيق بيذكّرك.', 'No readings yet. Record one in the morning and one in the evening; the app reminds you.')}</Empty>}
    </div>
  );
}
