import { createPortal } from 'react-dom';
import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode, type Ref, type RefObject } from 'react';
import { readAmount, typeAmount } from '../prices';
import { useSettings } from '../settings';
import { boxesAnd, partWord, splits, type PartOf, type Split } from '../parts';

let sideOpen = 0;
/** The open windows, the newest last: Escape and the phone's Back button act on that one only. */
const windows: { close: () => void; typed: boolean }[] = [];
export const windowOpen = () => windows[windows.length - 1];
/** `side`: on wide screens the window is a panel beside the list (v0.44): the list stays usable, a tap on another row shows that one.
 *  Once something is typed in any window, a tap outside does not close it, so the change cannot be thrown away. */
export function Modal({ title, onClose, children, footer, side, dirty }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; side?: boolean; /** something was changed without typing (a photo, an AI answer) */ dirty?: boolean }) {
  const { L } = useSettings(); const [wrote, setTyped] = useState(false), typed = wrote || !!dirty;
  const me = useRef({ close: onClose, typed }); me.current.close = onClose; me.current.typed = typed;
  const [still] = useState(() => !!side && sideOpen > 0); // another row of the same list: no sliding in again
  useEffect(() => { if (!side) return; sideOpen++; return () => { sideOpen--; }; }, [side]);
  useEffect(() => {
    const w = me.current; windows.push(w);
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && windowOpen() === w && !e.defaultPrevented) { e.preventDefault(); w.close(); } };
    window.addEventListener('keydown', k);
    return () => { window.removeEventListener('keydown', k); windows.splice(windows.indexOf(w), 1); };
  }, []);
  // portal to <body>: a card with a transform (reveal/tilt effects) would trap position:fixed inside it
  // (Basel's tablet: "new employee" opened at the bottom of the staff card, under the sync section)
  return createPortal(
    <div className={'modal-bg' + (side ? ' panel-side' + (typed ? ' typed' : '') + (still ? ' still' : '') : '')} onMouseDown={(e) => e.target === e.currentTarget && !typed && onClose()}>
      <div className="modal" role="dialog" aria-modal={!side || typed} aria-label={title} onInput={(e) => { if (e.currentTarget.contains(e.target as Node)) setTyped(true); }}>
        <div className="spread"><h2>{title}</h2><button className="btn ghost sm" onClick={onClose} aria-label={L('إغلاق', 'Close')}><Icon n="x" /></button></div>
        {children}
        {footer && <div className="row modal-foot" style={{ justifyContent: 'flex-end' }}>{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** The one row of tabs on top of a page. `tour` marks the row, and every tab gets data-tab. */
export function PageTabs<K extends string>({ tabs, value, onPick, tour }: { tabs: readonly (readonly [K, string, number?])[]; value: K; onPick: (k: K) => void; tour: string }) {
  return <div className="tabs page-tabs" data-tour={tour}>{tabs.map(([k, label, n]) => <button key={k} data-tab={k} className={'tab' + (value === k ? ' on' : '')} aria-pressed={value === k} onClick={() => onPick(k)}>{label}{!!n && n > 0 && <i className="tab-n num">{n}</i>}</button>)}</div>;
}

/** Close a menu with a tap anywhere outside it (the guided tour's own buttons do not count). That tap only closes: it must not put a medicine on the invoice. */
export function useAway(on: boolean, ref: RefObject<HTMLElement | null>, close: () => void) {
  useEffect(() => {
    if (!on) return;
    const f = (e: PointerEvent) => { const t = e.target as Element; if (!ref.current?.contains(t) && !t.closest?.('.tour')) { const eat = (c: Event) => { c.stopPropagation(); c.preventDefault(); }; window.addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => window.removeEventListener('click', eat, true), 600); close(); } };
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('pointerdown', f, true); window.addEventListener('keydown', k);
    return () => { document.removeEventListener('pointerdown', f, true); window.removeEventListener('keydown', k); };
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
}
/** The "⋯" beside the main button: what is rarely needed. A tap on one of its buttons closes it. */
export function MoreMenu({ tour, label, icon = 'more', className = 'btn', stay, children }: { tour: string; label: string; icon?: string; className?: string; stay?: boolean; children: ReactNode }) {
  const [on, setOn] = useState(false); const ref = useRef<HTMLDivElement>(null); useAway(on, ref, () => setOn(false));
  return <div className="sq-wrap" ref={ref}>
    <button className={className + ' more-btn' + (on ? ' on' : '')} data-tour={tour} aria-expanded={on} aria-label={label} title={label} onClick={() => setOn(!on)}><Icon n={icon} /></button>
    {on && <div className="top-menu pos-menu" onClick={(e) => { if (!stay && (e.target as Element).closest('button,a')) setOn(false); }}>{children}</div>}
  </div>;
}

export function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={'field' + (wide ? ' wide' : '')}><span>{label}</span>{children}</label>;
}

/** A money or quantity box. Reads ٥٠٠ and 5,000 like 500 and 5000 (`Number()` does not: it gave NaN and lost the amount).
 *  `blank` = the value while the box is empty; a 0 is shown as an empty box. */
export function AmountInput({ value, onValue, blank = 0, int, ...p }: { value: number; onValue: (n: number) => void; blank?: number; int?: boolean } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'>) {
  const show = (n: number) => (n ? String(n) : '');
  const [text, setText] = useState(show(value));
  const sent = useRef(value);
  const typing = useRef(false);
  // Changed from outside, or limited by the page. A limit waits until she leaves the box: "10" passes through "1", which may not be allowed.
  useEffect(() => { if (value !== sent.current && !(typing.current && value)) { sent.current = value; setText(show(value)); } });
  return <input className="in" inputMode={int ? 'numeric' : 'decimal'} {...p} value={text} onBlur={(e) => { typing.current = false; if (value !== sent.current) { sent.current = value; setText(show(value)); } p.onBlur?.(e); }} onChange={(e) => {
    typing.current = true; const t = typeAmount(e.target.value, text), n = readAmount(t), v = Number.isFinite(n) ? (int ? Math.floor(n) : n) : blank;
    setText(t); sent.current = v; onValue(v);
  }} />;
}

/** One run at a time: a second tap while a sale or payment is being saved does nothing. `busy` is for `disabled`. */
export function useOnce(): [boolean, (f: () => Promise<unknown>) => Promise<void>] {
  const on = useRef(false); const [busy, setBusy] = useState(false);
  return [busy, async (f) => { if (on.current) return; on.current = true; setBusy(true); try { await f(); } finally { on.current = false; setBusy(false); } }];
}

export function Money({ v, className }: { v: number; className?: string }) {
  const { moneyParts } = useSettings();
  const m = moneyParts(v);
  // number isolated left-to-right, symbol keeps its own script direction
  return <span className={'money ' + (className || '')}>{m.after ? <><bdi dir="ltr" className="num">{m.v}</bdi>{'\u00a0'}<bdi>{m.sym}</bdi></> : <><bdi>{m.sym}</bdi><bdi dir="ltr" className="num">{m.v}</bdi></>}</span>;
}
export function Num({ v }: { v: number }) {
  const { num } = useSettings();
  return <span className="num">{num(v)}</span>;
}
/** A quantity of boxes the way it stands on the shelf: "2 و 1 ظرف". `i` = the medicine (how its box is split). */
export function Qty({ v, i, plus }: { v: number; i?: Split; /** show + in front (differences) */ plus?: boolean }) {
  const { L } = useSettings();
  const x = boxesAnd(v, i ? splits(i) : 0), m = x.neg ? '-' : plus && v > 0 ? '+' : '';
  if (x.loose !== undefined) return <span className="num">{m}{x.loose}</span>;
  return <>{(x.boxes > 0 || !x.k) && <span className="num">{m}{x.boxes}</span>}{x.k ? <>{x.boxes > 0 && L(' و ', ' + ')}<span className="num">{x.boxes ? '' : m}{x.k}</span> {L(...partWord(i?.partName))}</> : null}</>;
}
/** The quantity of a sold line: boxes, or strips when it was sold by the strip. */
export function LineQty({ l }: { l: { qty: number; part?: PartOf } }) {
  const { L } = useSettings();
  return l.part ? <><span className="num">{l.part.k}</span> {L(...partWord(l.part.name))}</> : <Qty v={l.qty} />;
}
/** Boxes and strips typed side by side (count, correction). The value is in boxes; NaN = nothing typed. */
export function QtyInput({ value, onValue, i, width = 90, onEnter, inputRef }: { value: number; onValue: (n: number) => void; i?: Split; width?: number; onEnter?: () => void; inputRef?: Ref<HTMLInputElement> }) {
  const { L } = useSettings();
  const n = i ? splits(i) : 0, show = (q: number): [string, string] => { if (!Number.isFinite(q)) return ['', '']; const x = boxesAnd(q, n), m = x.neg ? '-' : ''; return [x.loose !== undefined ? m + x.loose : x.boxes || !x.k ? m + x.boxes : '', x.k ? (x.boxes ? '' : m) + x.k : '']; };
  const [t, setT] = useState(() => show(value)); const sent = useRef(value);
  useEffect(() => { if (!Object.is(value, sent.current)) { sent.current = value; setT(show(value)); } });
  const put = (k: 0 | 1, x: string) => {
    const next: [string, string] = [...t]; next[k] = typeAmount(x, t[k]); setT(next);
    const [a, b] = next.map(readAmount), v = !Number.isFinite(a) && !Number.isFinite(b) ? NaN : (Number.isFinite(a) ? a : 0) + (Number.isFinite(b) && n ? ((a < 0 || next[0] === '-' ? -Math.abs(b) : b) / n) : 0);
    sent.current = v; onValue(v);
  };
  const box = <input ref={inputRef} className="in" inputMode="numeric" value={t[0]} onChange={(e) => put(0, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && onEnter?.()} style={{ width }} aria-label={L('الكمية بالعلب', 'Quantity in boxes')} />;
  if (!n) return box;
  return <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>{box}<span className="small muted">{L('علبة', 'boxes')}</span><input className="in" inputMode="numeric" value={t[1]} onChange={(e) => put(1, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && onEnter?.()} style={{ width: 64 }} aria-label={L(...partWord(i?.partName))} /><span className="small muted">{L(...partWord(i?.partName))}</span></span>;
}
export function D({ v }: { v: string }) { return <span className="num">{v}</span>; }

/** Grey placeholder blocks while a page reads its data, instead of an empty screen. */
export function Skeleton({ kind = 'list' }: { kind?: 'dash' | 'list' }) {
  return <div className={'skel skel-' + kind} aria-busy="true" aria-hidden="true">
    <i className="sk h" />
    {kind === 'dash' ? <div className="skel-grid"><i className="sk big" /><div className="col" style={{ gap: 14 }}><i className="sk box" /><i className="sk box" /><i className="sk box" /></div></div> : <>{[0, 1, 2, 3, 4, 5].map((k) => <i key={k} className="sk row" />)}</>}
  </div>;
}

export function Empty({ children }: { children: ReactNode }) { return <div className="empty">{children}</div>; }

const P: Record<string, string> = {
  pc: 'M3 4h18v12H3zM8 20h8M12 16v4',
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  pin: 'M9 3h6l-1 6 4 4v2H6v-2l4-4zM12 15v6',
  cart: 'M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h9.2a1 1 0 0 0 1-.8L21 8H6.2M9 20.5a.5.5 0 1 0 0-1 .5.5 0 0 0 0 1zm9 0a.5.5 0 1 0 0-1 .5.5 0 0 0 0 1z',
  pill: 'M10.5 20.5a5 5 0 0 1-7-7l7-7a5 5 0 0 1 7 7zM8.5 8.5l7 7',
  users: 'M16 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm13 9v-1a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  file: 'M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM14 3v5h5M9 13h6M9 17h6',
  truck: 'M1 4h14v12H1zM15 9h4l4 4v3h-8M5.5 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm13 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  spark: 'M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  pen: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  x: 'M18 6L6 18M6 6l12 12',
  plus: 'M12 5v14M5 12h14',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  camera: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  print: 'M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
  send: 'M22 2L11 13M22 2l-7 20-4-9-9-4z',
  barcode: 'M3 5v14M7 5v14M11 5v14M14 5v14M18 5v14M21 5v14',
  cash: 'M2 6h20v12H2zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 12h.01M18 12h.01',
  minus: 'M5 12h14',
  move: 'M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20',
  book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5',
  chat: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  sort: 'M4 7h16M7 12h10M10 17h4',
  pause: 'M9 6v12M15 6v12',
  check: 'M5 13l4 4L19 7',
  down: 'M6 9l6 6 6-6',
  temp: 'M10 13V5a2 2 0 0 1 4 0v8a4 4 0 1 1-4 0z',
  phone: 'M5 4h4l2 5-3 2a11 11 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
  whatsapp: 'M21 11.5a8.4 8.4 0 0 1-12.5 7.4L3 21l2.1-5.4A8.4 8.4 0 1 1 21 11.5z',
};
export function Icon({ n }: { n: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n] || ''} /></svg>;
}

export const PAY_METHODS = ['cash', 'shamcash', 'syriatel', 'mtn', 'card', 'debt'] as const;
export function payLabel(m: string, L: (a: string, e: string) => string) {
  return ({ cash: L('نقدي', 'Cash'), shamcash: L('شام كاش', 'Sham Cash'), syriatel: L('سيريتل كاش', 'Syriatel Cash'), mtn: L('MTN كاش', 'MTN Cash'), card: L('بطاقة', 'Card'), debt: L('دين', 'On account') } as Record<string, string>)[m] || m;
}

/** Two ways to get a picture: take it now with the camera, or choose one already on the phone/computer (gallery, files, WhatsApp downloads…). */
export function PhotoPick({ onFile, camLabel, pickLabel, small, hint }: { onFile: (f: File) => void; camLabel: string; pickLabel: string; small?: boolean; hint?: string }) {
  const take = (e: { target: HTMLInputElement }) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; };
  return (
    <div className="col" style={{ gap: 6 }}>
      <div className="row photo-pick" style={{ gap: 8 }}>
        <label className={'btn' + (small ? ' sm' : '')}><Icon n="camera" />{camLabel}<input type="file" accept="image/*" capture="environment" hidden onChange={take} /></label>
        <label className={'btn' + (small ? ' sm' : '')}><Icon n="upload" />{pickLabel}<input type="file" accept="image/*" hidden onChange={take} /></label>
      </div>
      {hint && <span className="small muted">{hint}</span>}
    </div>
  );
}
