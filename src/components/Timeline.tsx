// Shared by Home and Reports: a number that rolls to its new value, and the days timeline
// (one bar per day; tap or drag to a day, arrows step back and forward, one button returns to today).
import { useEffect, useRef, useState } from 'react';
import { Money, Num } from './ui';
import { addDays, startOfDay, today } from '../util';

/** A number that rolls from the value it showed before to the new one (only when motion is on). */
export function Count({ v, money }: { v: number; money?: boolean }) {
  const [shown, setShown] = useState(v); const from = useRef(0); const first = useRef(true);
  useEffect(() => {
    const a = first.current ? 0 : from.current; first.current = false;
    if (document.documentElement.dataset.motion !== 'on' || a === v) { from.current = v; setShown(v); return; }
    let raf = 0; const t0 = performance.now(), D = 650;
    const tick = (t: number) => { const k = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - k, 3); const x = a + (v - a) * e; from.current = x; setShown(k === 1 ? v : Math.round(x)); if (k < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [v]);
  return money ? <Money v={shown} /> : <Num v={shown} />;
}

/** `days[i]` = sales of the day `first + i`; the last bar is today. The bars from `from` to `to` are the ones on show.
 *  onPick(day): a bar was tapped or dragged to. onShift(±1): the arrows (the caller decides the step). onLive: back to today. */
export function Timeline({ days, first, from, to, onPick, onShift, onLive, L, hint, bare, onRange }: { days: number[]; first: string; from: string; to: string; onPick: (d: string) => void; onShift: (n: number) => void; onLive: () => void; L: (a: string, e: string) => string; hint?: string; bare?: boolean; onRange?: (from: string, to: string) => void }) {
  const max = Math.max(1, ...days), n = days.length, idx = (d: string) => Math.round((startOfDay(d) - startOfDay(first)) / 864e5);
  const a = idx(from), b = idx(to), live = to === today() && from === to;
  const past = to !== today();
  const start = useRef(0); // with onRange: the bar where the finger went down; dragging from it marks a whole period
  const at = (e: React.PointerEvent<HTMLDivElement>, down: boolean) => { const r = e.currentTarget.getBoundingClientRect(); const i = Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n))); if (down) start.current = i; if (onRange && i !== start.current) onRange(addDays(first, Math.min(i, start.current)), addDays(first, Math.max(i, start.current))); else onPick(addDays(first, i)); };
  return (
    <div className={(bare ? 'dash-time bare' : 'card dash-time') + (past ? ' past' : '')} data-tour="home-time">
      <div className="spread" style={{ gap: 10, flexWrap: 'wrap' }}>
        <span className="row" style={{ gap: 8 }}>{past ? <span className="dash-past">{from === to ? L('عم تشوفي يوم', 'Viewing') : L('عم تشوفي', 'Viewing')} <span className="num">{from === to ? from : from + ' → ' + to}</span></span> : <span className="dash-live"><i />{live ? L('مباشر · اليوم', 'Live · today') : L('لحد اليوم', 'Up to today')}</span>}<span className="small muted hide-sm">{hint || L('اسحبي عالشريط لترجعي ليوم قديم', 'Drag the bar to go back to an earlier day')}</span></span>
        <span className="row" style={{ gap: 6 }}>
          <button className="btn sm" aria-label={L('لورا', 'Back')} title={L('لورا', 'Back')} disabled={a <= 0} onClick={() => onShift(-1)}>‹ {L('لورا', 'Back')}</button>
          <button className="btn sm" aria-label={L('لقدّام', 'Forward')} title={L('لقدّام', 'Forward')} disabled={!past} onClick={() => onShift(1)}>{L('لقدّام', 'Forward')} ›</button>
          {past && <button className="btn sm pri" onClick={onLive}>{L('رجوع لليوم', 'Back to today')}</button>}
        </span>
      </div>
      <div className="dash-strip" dir="ltr" role="slider" aria-label={L('شريط الأيام', 'Days')} aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={b} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); at(e, true); }} onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) at(e, false); }}>
        {days.map((v, i) => <i key={i} className={i >= a && i <= b ? 'on' : ''} style={{ height: Math.max(6, (v / max) * 100) + '%' }} />)}
      </div>
      <div className="spread small muted" dir="ltr"><span className="num">{first.slice(5)}</span><span className="num">{addDays(first, Math.floor(n / 2)).slice(5)}</span><span>{L('اليوم', 'Today')}</span></div>
    </div>
  );
}
