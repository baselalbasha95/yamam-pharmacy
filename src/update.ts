// On opening and on coming back to the screen the check is immediate and, with nothing in hand, so is the reload (also on /store and /shop).
// Updates by themselves (Basel: "no need to refresh after a deploy"). Each build has a version (vite.config.ts → version.json).
// Every few minutes, and when the app comes back to the screen, it checks version.json. When a new version is out:
// it reloads by itself at a safe moment (no window open, nothing typed, the till's invoice empty, nobody touching the screen for a
// minute, or the app is in the background), so a sale is never cut. Until then a small bar offers "update now".
// Basel: "if someone is making an invoice, uploading files or adding medicines, it must wait until they finish" → nothingInHand().
const MINE: string = import.meta.env.VITE_APP_VERSION || '';
let ready = false; let lastTouch = Date.now(); let shown = Date.now(); // shown: when the page opened or came back to the screen
const subs = new Set<() => void>();
export const updateReady = () => ready;
export const onUpdate = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

async function check() {
  if (ready || !MINE || MINE.startsWith('local') || !navigator.onLine) return;
  try {
    const r = await fetch('./version.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return;
    const { v } = await r.json() as { v: string };
    if (v && v !== MINE) {
      ready = true; subs.forEach((f) => f());
      // Basel (2026-12-16): "always up to date as soon as it opens". Just opened, or just back on the screen, and nothing in hand:
      // reload at once, without waiting for a quiet minute. Once per version, so a deploy still in progress cannot loop.
      let tried = ''; try { tried = sessionStorage.getItem('updTried') || ''; } catch { /* private mode */ }
      if (Date.now() - shown < 20_000 && tried !== v && nothingInHand()) { try { sessionStorage.setItem('updTried', v); } catch { /* private mode */ } updateNow(); }
    }
  } catch { /* offline */ }
}
let busy = 0; // uploads, AI work and other things in progress register here (markBusy)
export function markBusy<T>(p: Promise<T>): Promise<T> { busy++; return p.finally(() => { busy--; }); }
/** Nothing would be lost by reloading now: no window or tour open, nothing typed anywhere, the invoice empty, nothing loading or uploading. */
function nothingInHand() {
  if (busy > 0) return false;
  if (document.querySelector('.modal, .tour, .sheet.on, .callbar, .aipanel, .spin, [data-busy="1"]')) return false; // data-busy: the customer page's basket/prescription panel
  for (const el of document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(':is(.main, .store) input:not([type=checkbox]):not([type=radio]):not([type=file]), :is(.main, .store) textarea'))
    if (el.value && el.value !== el.defaultValue) return false; // something typed and not saved yet
  if (document.querySelector('[data-cart-lines]:not([data-cart-lines="0"])')) return false;
  return true;
}
const safe = () => nothingInHand() && Date.now() - lastTouch > 60_000;
export function updateNow() { location.reload(); }
/** A floating "new version" pill for the stand-alone pages (/store, /shop): plain DOM, so it needs no React. It shows wherever
 *  the reader has scrolled to (Basel, 2026-12-16: "the update button must float, not only sit at the top"). */
function floatBar() {
  if (document.querySelector('.upd-float')) return;
  const ar = document.documentElement.lang !== 'en';
  const d = document.createElement('div'); d.className = 'upd-float'; d.setAttribute('role', 'status');
  const s = document.createElement('span'); s.textContent = ar ? 'في نسخة جديدة من الصفحة.' : 'A new version of this page is ready.';
  const b = document.createElement('button'); b.className = 'btn sm pri'; b.textContent = ar ? 'حدّث هلق' : 'Update now'; b.onclick = updateNow;
  d.append(s, b); document.body.appendChild(d);
}
export function startAutoUpdate(o?: { bar?: boolean }) {
  if (o?.bar) onUpdate(floatBar);
  ['pointerdown', 'keydown', 'touchstart'].forEach((e) => addEventListener(e, () => { lastTouch = Date.now(); }, { passive: true }));
  void check(); setTimeout(check, 30_000);
  setInterval(check, 5 * 60_000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && ready && nothingInHand()) updateNow(); // in the background and nothing in hand: update now
    else if (!document.hidden) { shown = Date.now(); if (ready && nothingInHand()) updateNow(); else void check(); }
  });
  setInterval(() => { if (ready && safe()) updateNow(); }, 15_000);
}
