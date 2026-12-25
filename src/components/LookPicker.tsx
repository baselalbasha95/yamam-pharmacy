import { useState } from 'react';
import { applyLook, loadLook, LOOKS, type Look } from '../looks';
import { useSettings } from '../settings';
import { revealChange } from '../fx';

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
