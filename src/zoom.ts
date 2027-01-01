// How big everything is on this device (v0.44): the same as zooming out in the browser, kept by the app. Never synced.
// The styles' px are multiplied by the zoom, while the mouse and getBoundingClientRect() stay in real pixels: divide by zoom() before writing one into a style.
export type Zoom = 'auto' | '100' | '90' | '80' | '75';
export const ZOOMS: Zoom[] = ['auto', '100', '90', '80', '75'];
const can = () => 'currentCSSZoom' in Element.prototype; // older browsers mix the two kinds of pixels: they stay at 100%
let mode: Zoom = 'auto', now = 1;
/** Phones and big screens as they are; a small computer or a tablet on its side (Yamam's is about 980 wide) gets more on the screen. */
const pick = () => (!can() || location.hash === '#display' ? 1 : mode !== 'auto' ? Number(mode) / 100 || 1 : innerWidth >= 940 && innerWidth <= 1200 ? 0.8 : 1);
export const zoom = () => now;
export const zoomWorks = can;
function put() {
  const z = pick(); if (z === now) return;
  now = z; const h = document.documentElement;
  h.style.zoom = z === 1 ? '' : String(z); h.style.setProperty('--z', String(z));
  window.visualViewport?.dispatchEvent(new Event('resize')); // --vvh follows
}
export function applyZoom(m: Zoom) { mode = ZOOMS.includes(m) ? m : 'auto'; put(); }
export function watchZoom() { addEventListener('resize', put); addEventListener('hashchange', put); }
