import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { HELP, TOUR } from '../help';
import type { NewsStep } from '../whatsnew';
import { useSettings } from '../settings';
import { Modal } from './ui';

/** Small "?" button that explains a page, section or button. */
export function Help({ id }: { id: string }) {
  const { L, s } = useSettings();
  const [open, setOpen] = useState(false);
  const h = HELP[id];
  if (!h) return null;
  const pick = (t: [string, string]) => (s.lang === 'ar' ? t[0] : L(t[0], t[1]));
  return (
    <>
      <button type="button" className="help-btn" onClick={(e) => { e.stopPropagation(); setOpen(true); }} aria-label={L('شرح', 'Help') + ': ' + pick(h.t)}>?</button>
      {open && <Modal title={pick(h.t)} onClose={() => setOpen(false)}><p style={{ margin: 0, lineHeight: 1.9 }}>{pick(h.b)}</p></Modal>}
    </>
  );
}

/** Guided tour: highlights one element per step and explains it. Steps without a visible element show a centred card. */
export function Tour({ go, onClose, steps }: { go: (r: string) => void; onClose: () => void; steps?: NewsStep[] }) {
  const { L, s } = useSettings();
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const list: NewsStep[] = steps || TOUR;
  const step = list[i];
  const h = step.topic ? HELP[step.topic] : { t: step.t || ['', ''], b: step.b || ['', ''] } as { t: [string, string]; b: [string, string] };
  const pick = (t: [string, string]) => (s.lang === 'ar' ? t[0] : L(t[0], t[1]));

  useEffect(() => { if (step.route && location.hash.slice(1) !== step.route) go(step.route); }, [i]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    let alive = true;
    const find = () => {
      const el = !step.sel ? undefined : [...document.querySelectorAll<HTMLElement>(step.sel)].find((e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'); // fixed elements have no offsetParent
      if (!alive) return;
      if (el) { el.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior }); setRect(el.getBoundingClientRect()); } else setRect(null);
    };
    const t = setTimeout(find, 350);
    window.addEventListener('resize', find);
    return () => { alive = false; clearTimeout(t); window.removeEventListener('resize', find); };
  }, [i, step.sel]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);

  const pad = 6;
  const vw = window.innerWidth, vh = window.innerHeight;
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardH, setCardH] = useState(220);
  useLayoutEffect(() => { const h = cardRef.current?.offsetHeight; if (h && Math.abs(h - cardH) > 2) setCardH(h); });
  const cardW = Math.min(360, vw - 24);
  let cardStyle: React.CSSProperties = { left: (vw - cardW) / 2, top: vh / 2 - 110 };
  if (rect) {
    const below = rect.bottom + 12 + cardH < vh - 8;
    const top = below ? rect.bottom + 12 : Math.max(12, rect.top - cardH - 12);
    const left = Math.min(Math.max(12, rect.left + rect.width / 2 - cardW / 2), vw - cardW - 12);
    cardStyle = { left, top };
  }
  const last = i === list.length - 1;
  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label={L('جولة تعريفية', 'Guided tour')}>
      {rect ? <div className="tour-hole" style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }} /> : <div className="tour-dim" />}
      <div ref={cardRef} className="tour-card card col" style={{ ...cardStyle, width: cardW }}>
        <div className="spread"><b>{pick(h.t)}</b><span className="small muted"><span className="num">{i + 1}/{list.length}</span></span></div>
        <div className="small" style={{ lineHeight: 1.8 }}>{pick(h.b)}</div>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <button className="btn sm ghost" onClick={onClose}>{L('إنهاء الجولة', 'End tour')}</button>
          <div className="row" style={{ gap: 6 }}>
            {i > 0 && <button className="btn sm" onClick={() => setI(i - 1)}>{L('السابق', 'Back')}</button>}
            <button className="btn sm pri" onClick={() => (last ? onClose() : setI(i + 1))}>{last ? L('خلصنا', 'Finish') : L('التالي', 'Next')}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
