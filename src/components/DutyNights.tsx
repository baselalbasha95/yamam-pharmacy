// The nights the pharmacy is on duty, typed in Settings and shown on the customer page (v0.39).
import { useState } from 'react';
import type { DutyNight } from '../duty';
import { useSettings } from '../settings';
import { addDays, today } from '../util';
import { Field, Icon } from './ui';
import { Help } from './Help';

export function DutyNights({ list, onChange, closedDay, opens }: { list: DutyNight[]; closedDay: number; opens: string; onChange: (l: DutyNight[]) => void }) {
  const { L, s } = useSettings();
  const [d, setD] = useState(today()); const [until, setUntil] = useState(list.at(-1)?.until || '02:00');
  const off = !!d && new Date(d + 'T12:00:00').getDay() === closedDay; const [from, setFrom] = useState(opens);
  const day = (x: string) => new Date(x + 'T12:00:00').toLocaleDateString(s.lang === 'ar' ? 'ar-SY' : 'en-GB', { weekday: 'long' });
  const shown = list.filter((n) => n.d >= addDays(today(), -1)).sort((a, b) => a.d.localeCompare(b.d));
  return (
    <div className="wide col" data-tour="settings-duty" style={{ gap: 8 }}>
      <b className="small">{L('ليالي المناوبة', 'Duty nights')}<Help id="settings.duty" /></b>
      <div className="row" style={{ alignItems: 'flex-end', gap: 8 }}>
        <Field label={L('ليلة', 'Night of')}><input className="in" type="date" min={today()} value={d} onChange={(e) => setD(e.target.value)} /></Field>
        {off && <Field label={L('من الساعة (يوم عطلتك)', 'From (your day off)')}><input className="in" type="time" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>}
        <Field label={L('مفتوحين لحد الساعة', 'Open until')}><input className="in" type="time" value={until} onChange={(e) => setUntil(e.target.value)} /></Field>
        <button type="button" className="btn" disabled={!d || !until} onClick={() => { onChange([...shown.filter((n) => n.d !== d), { d, until, ...(off && from ? { from } : {}) }].sort((a, b) => a.d.localeCompare(b.d))); setD(addDays(d, 1)); }}><Icon n="plus" />{L('ضيفي الليلة', 'Add night')}</button>
      </div>
      {shown.length > 0 && <div className="chips">{shown.map((n) => <span key={n.d} className="chip">{day(n.d)} <span className="num">{n.d}</span> {n.from && <>{L('من', 'from')} <span className="num">{n.from}</span> </>}{L('لحد', 'until')} <span className="num">{n.until}</span> <button type="button" className="btn ghost sm" style={{ minHeight: 0, padding: '0 6px' }} onClick={() => onChange(shown.filter((x) => x.d !== n.d))} aria-label={L('شيل الليلة', 'Remove night') + ' ' + n.d}>×</button></span>)}</div>}
      <span className="small muted">{L('بتبين بصفحة الزبائن بعد «حفظ». إذا الساعة بعد نص الليل، بتنحسب من نفس الليلة.', 'Shown on the customer page after Save. An hour after midnight belongs to the same night.')}</span>
    </div>
  );
}
