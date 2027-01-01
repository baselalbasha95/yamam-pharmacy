import { zoom } from './zoom';
// Visual effects: glass, depth, motion and 3D tilt. No libraries, only transform/opacity animations (GPU, 60fps).
// <html data-fx="on|off"> decides glass and motion; prefers-reduced-motion always switches motion off.
export type FxMode = 'auto' | 'on' | 'off';

const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Weak device guess: little memory or few cores on a phone, or the browser asks to save data. */
export function weakDevice() {
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (n.connection?.saveData) return true;
  const touch = matchMedia('(pointer: coarse)').matches;
  return (n.deviceMemory !== undefined && n.deviceMemory <= 2) || (touch && (navigator.hardwareConcurrency || 8) <= 4);
}
export const fxActive = (mode: FxMode) => mode === 'on' || (mode === 'auto' && !weakDevice() && !reduce());

export function applyFx(mode: FxMode) {
  const on = fxActive(mode);
  document.documentElement.dataset.fx = on ? 'on' : 'off';
  document.documentElement.dataset.motion = on && !reduce() ? 'on' : 'off';
}

// 3D tilt that follows the mouse (computers only; phones have no hover). One delegated listener, one rAF per frame.
const TILT = '.prod, .stat, .tilt';
let raf = 0; let cur: HTMLElement | null = null; let px = 0; let py = 0;
function frame() {
  raf = 0;
  if (!cur) return;
  const r = cur.getBoundingClientRect();
  const x = (px - r.left) / r.width - 0.5; const y = (py - r.top) / r.height - 0.5;
  cur.style.setProperty('--ry', `${(x * 10).toFixed(2)}deg`);
  cur.style.setProperty('--rx', `${(-y * 10).toFixed(2)}deg`);
  cur.style.setProperty('--gx', `${((x + 0.5) * 100).toFixed(1)}%`);
  cur.style.setProperty('--gy', `${((y + 0.5) * 100).toFixed(1)}%`);
}
function reset(el: HTMLElement) { el.style.removeProperty('--rx'); el.style.removeProperty('--ry'); el.classList.remove('tilting'); }
export function startTilt() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  document.addEventListener('pointermove', (e) => {
    if (document.documentElement.dataset.motion !== 'on') return;
    const el = (e.target as HTMLElement).closest?.(TILT) as HTMLElement | null;
    if (el !== cur) { if (cur) reset(cur); cur = el; cur?.classList.add('tilting'); }
    if (!cur) return;
    px = e.clientX; py = e.clientY;
    if (!raf) raf = requestAnimationFrame(frame);
  }, { passive: true });
  document.addEventListener('pointerleave', () => { if (cur) reset(cur); cur = null; });
}

const motionOn = () => document.documentElement.dataset.motion === 'on';

// Ripple from the touch point on buttons, product cards, tabs and menu items.
const RIPPLE = '.btn, .prod, .tab, .chip, .nav, .store-act';
export function startRipple() {
  document.addEventListener('pointerdown', (e) => {
    if (!motionOn() || e.button > 0) return;
    const el = (e.target as HTMLElement).closest?.(RIPPLE) as HTMLElement | null;
    if (!el || (el as HTMLButtonElement).disabled) return;
    const r = el.getBoundingClientRect();
    const z = zoom(), d = (Math.max(r.width, r.height) * 2.2) / z;
    const s = document.createElement('span');
    s.className = 'ripple';
    s.style.cssText = `width:${d}px;height:${d}px;left:${(e.clientX - r.left) / z - d / 2}px;top:${(e.clientY - r.top) / z - d / 2}px`;
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    el.classList.add('has-ripple');
    el.appendChild(s);
    s.addEventListener('animationend', () => s.remove(), { once: true });
  }, { passive: true });
}

/** Little dot that flies from the tapped product to the invoice, then the invoice "bumps". */
export function flyToCart(from: Element) {
  const target = [document.querySelector('.cartbar'), document.getElementById('cart')].find((t) => t && (t as HTMLElement).offsetParent !== null) as HTMLElement | undefined;
  from.classList.remove('added'); void (from as HTMLElement).offsetWidth; from.classList.add('added');
  if (!motionOn() || !target) return;
  const z = zoom(), at = (e: Element) => { const r = e.getBoundingClientRect(); return { left: r.left / z, top: r.top / z, width: r.width / z, height: r.height / z }; }, a = at(from), b = at(target);
  const dot = document.createElement('span'); dot.className = 'fly-dot';
  const x0 = a.left + a.width / 2 - 14; const y0 = a.top + a.height / 2 - 14;
  const x1 = b.left + Math.min(b.width / 2, 60) - 14; const y1 = b.top + Math.min(b.height / 2, 30) - 14;
  dot.style.left = `${x0}px`; dot.style.top = `${y0}px`;
  document.body.appendChild(dot);
  const dx = x1 - x0; const dy = y1 - y0;
  const anim = dot.animate([
    { transform: 'translate(0,0) scale(1)', opacity: 1 },
    { transform: `translate(${dx * 0.5}px,${dy * 0.5 - 70}px) scale(.85)`, opacity: 1, offset: 0.55 },
    { transform: `translate(${dx}px,${dy}px) scale(.35)`, opacity: 0.2 },
  ], { duration: 520, easing: 'cubic-bezier(.45,0,.2,1)' });
  anim.onfinish = () => { dot.remove(); target.classList.remove('bump'); void target.offsetWidth; target.classList.add('bump'); };
}

// Cards below the fold rise in gently as they scroll into view.
export function startReveal() {
  if (!('IntersectionObserver' in window) || !('MutationObserver' in window)) return;
  const seen = new WeakSet<Element>();
  const io = new IntersectionObserver((list) => {
    for (const e of list) {
      const el = e.target as HTMLElement;
      if (!seen.has(el)) { seen.add(el); if (!e.isIntersecting && motionOn()) el.classList.add('rv'); else io.unobserve(el); continue; }
      if (e.isIntersecting) { el.classList.add('rv-in'); io.unobserve(el); }
    }
  }, { rootMargin: '0px 0px -6% 0px' });
  let t = 0;
  const scan = () => { t = 0; document.querySelectorAll('.wrap .card, .wrap .prod').forEach((el) => { if (!seen.has(el)) io.observe(el); }); };
  new MutationObserver(() => { if (!t) t = window.setTimeout(scan, 120); }).observe(document.body, { childList: true, subtree: true });
  scan();
}

/** Top bar turns into frosted glass once the page scrolls. */
export function watchTopbar() {
  let raf = 0;
  document.addEventListener('scroll', (e) => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const sc = e.target instanceof HTMLElement ? e.target.scrollTop : window.scrollY;
      document.querySelector('.topbar')?.classList.toggle('scrolled', sc > 6);
    });
  }, { passive: true, capture: true });
}

/** Run a look change (light/dark, colour) so the new look spreads as a circle from the point that was pressed.
 *  Uses the View Transitions API where the browser has it; otherwise, or with motion off, the change is instant. */
let fadeT = 0;
/** The light way: colours glide to the new look for a moment (no page snapshot, so nothing freezes). */
function softChange(change: () => void) {
  const h = document.documentElement; h.classList.add('theme-fade'); change();
  clearTimeout(fadeT); fadeT = window.setTimeout(() => h.classList.remove('theme-fade'), 420);
}
export function revealChange(change: () => void, x: number, y: number) {
  const doc = document as Document & { startViewTransition?: (f: () => void) => { ready: Promise<void> } };
  if (document.documentElement.dataset.motion !== 'on') { change(); return; }
  // the circle needs a snapshot of the whole page, which stutters on tablets and phones (Basel's tablet): computers only
  if (!doc.startViewTransition || !matchMedia('(hover: hover) and (pointer: fine)').matches) { softChange(change); return; }
  const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.documentElement.classList.add('vt-reveal');
  const t = doc.startViewTransition(change);
  t.ready.then(() => {
    const a = document.documentElement.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 520, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-new(root)' });
    a.finished.finally(() => document.documentElement.classList.remove('vt-reveal'));
  }).catch(() => document.documentElement.classList.remove('vt-reveal'));
}
