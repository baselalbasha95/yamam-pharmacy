import { useState } from 'react';
import { applyLook, loadLook, LOOKS, type Look } from '../looks';
import { useSettings } from '../settings';
import { revealChange } from '../fx';
import { applyZoom, zoomWorks, ZOOMS, type Zoom } from '../zoom';

/** The four looks as small pictures of themselves. A tap changes this device at once, nothing to save. */
export function LookPicker({ onPicked }: { onPicked?: (k: Look) => void }) {
  const { L, s, save } = useSettings();
  const [busy, setBusy] = useState<Look | null>(null); const [fail, setFail] = useState(false);
  const pick = async (k: Look, e: React.MouseEvent) => {
    if (k === s.look || busy) return;
    const { clientX: x, clientY: y } = e; setBusy(k); setFail(false);
    const ok = await loadLook(k); setBusy(null);
    if (!ok) { setFail(true); return; }
    revealChange(() => { applyLook(k, s.theme, s.scheme); void save({ look: k }); onPicked?.(k); }, x, y);
  };
  return <div className="col" style={{ gap: 6 }}>
    <div className="look-pick" role="radiogroup" aria-label={L('شكل التطبيق', 'App look')}>
      {LOOKS.map((l) => <button key={l.k} type="button" role="radio" aria-checked={s.look === l.k} data-look-k={l.k} className={s.look === l.k ? 'on' : ''} title={L(...l.hint)} disabled={!!busy} onClick={(e) => void pick(l.k, e)}>
        <i className={'look-mini ' + l.k} aria-hidden="true"><u /><u /><u /><u /></i><span>{busy === l.k ? <span className="spin" /> : L(...l.name)}</span></button>)}
    </div>
    {fail && <span className="small" role="alert" style={{ color: 'var(--red)' }}>{L('ما نزل الشكل: بدو نت أول مرة. جرّبي كمان شوي.', 'The look could not be downloaded: it needs internet the first time. Try again shortly.')}</span>}
  </div>;
}

/** How big everything is on this device (zoom.ts): applied at once. */
export function ZoomPick({ onPicked }: { onPicked?: (z: Zoom) => void }) {
  const { L, s, save } = useSettings();
  if (!zoomWorks()) return null;
  return <div className="col" style={{ gap: 6 }} data-tour="zoom-pick"><span className="small muted">{L('حجم الشاشة (هالجهاز بس)', 'Display size (this device only)')}</span>
    <div className="seg seg-zoom" role="radiogroup" aria-label={L('حجم الشاشة', 'Display size')}>{ZOOMS.map((z) => <button key={z} type="button" role="radio" aria-checked={s.zoom === z} data-zoom={z} className={s.zoom === z ? 'on' : ''} onClick={() => { applyZoom(z); void save({ zoom: z }); onPicked?.(z); }}>{z === 'auto' ? L('تلقائي', 'Auto') : <span className="num">{z}%</span>}</button>)}</div></div>;
}
