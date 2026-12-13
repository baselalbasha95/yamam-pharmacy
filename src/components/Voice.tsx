import { useEffect, useRef, useState } from 'react';
import { useSettings } from '../settings';
import { listen, voiceSupported, type Listening } from '../voice';

/** Mic button: tap, speak, the text lands in the field. Tap again to stop early.
 *  `reset`: change it (e.g. a counter bumped on send) to stop listening and drop whatever is still being heard. */
export function MicButton({ onText, append = true, current = '', reset }: { onText: (t: string) => void; append?: boolean; current?: string; reset?: number }) {
  const { L, s } = useSettings();
  const [on, setOn] = useState(false); const [err, setErr] = useState('');
  const ref = useRef<Listening | null>(null);
  const dropped = useRef(false);
  useEffect(() => () => ref.current?.stop(), []);
  useEffect(() => { if (reset && ref.current) { dropped.current = true; ref.current.stop(); } }, [reset]);
  if (!voiceSupported(s.ai)) return null;
  async function toggle() {
    if (on) { ref.current?.stop(); return; }
    setErr(''); setOn(true); dropped.current = false;
    const base = append && current ? current.trim() + ' ' : '';
    const l = listen({ lang: s.lang, ai: s.ai, long: true, onInterim: (t) => { if (!dropped.current) onText(base + t); } });
    ref.current = l;
    try { const t = await l.done; if (t && !dropped.current) onText(base + t); }
    catch (e) { setErr((e as Error).message); setTimeout(() => setErr(''), 4000); }
    setOn(false); ref.current = null;
  }
  return (
    <button type="button" className={'btn mic' + (on ? ' on' : '')} onClick={toggle} aria-pressed={on} title={err || undefined}
      aria-label={on ? L('وقّف التسجيل', 'Stop recording') : L('احكي بدل ما تكتب', 'Speak instead of typing')}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8" /></svg>
      {err && <span className="small">{err}</span>}
    </button>
  );
}
