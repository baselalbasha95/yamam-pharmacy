// Drag-to-reorder for cards (Basel 2026-12-20): the home page cards, and the medicines in Sell.
// The order is an array of ids kept in db.shared (so it syncs to every device of the pharmacy).
// No library: pointer events on a handle, the card under the finger takes the dragged one's place (works in lists and grids,
// with mouse and touch), and the page scrolls by itself near the top/bottom edge.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import { zoom } from '../zoom';

/** A saved order (shared between devices). `sort(ids)` puts known ids first in the saved order, the rest after, as they came. */
export function useSavedOrder(key: string) {
  const saved = useLiveQuery(async () => ((await db.shared.get(key))?.value as string[] | undefined) || [], [key]);
  const [pending, setPending] = useState<string[] | null>(null); // shown at once, until the live query brings it back
  useEffect(() => { if (pending && saved && saved.join('|') === pending.join('|')) setPending(null); }, [saved, pending]);
  const order = pending || saved || [];
  const sort = useCallback(<T extends string>(ids: T[]): T[] => {
    const pos = new Map(order.map((id, i) => [id, i]));
    return ids.map((id, i) => ({ id, k: pos.has(id) ? pos.get(id)! : 1e6 + i })).sort((a, b) => a.k - b.k).map((x) => x.id);
  }, [order]);
  const save = useCallback(async (ids: string[]) => { setPending(ids); await db.shared.put({ key, value: ids }); }, [key]);
  const reset = useCallback(async () => { setPending([]); await db.shared.put({ key, value: [] }); }, [key]);
  return { order, sort, save, reset, has: order.length > 0 };
}

interface Drag { id: string; ids: string[]; pid: number; x: number; y: number; x0: number; y0: number; raf: number; last: string; again: boolean; on: boolean; timer: number; ghost: HTMLElement | null; off: () => void }
const moving = () => document.documentElement.dataset.motion === 'on';
const still = (e: Element) => e.getBoundingClientRect();

/** A copy of the card that follows the finger. It sits in a box with the parent's classes, so the card keeps its look. */
function makeGhost(card: HTMLElement) {
  const z = zoom(), r = still(card), box = document.createElement('div'), copy = card.cloneNode(true) as HTMLElement, h = Math.min(r.height, innerHeight * 0.45);
  for (const e of [copy, ...copy.querySelectorAll<HTMLElement>('*')]) for (const k of ['data-sort-id', 'data-sort-group', 'data-tour', 'id']) e.removeAttribute(k);
  copy.classList.remove('drag'); copy.classList.add('drag-copy');
  box.className = (card.parentElement?.className || '') + ' drag-ghost'; box.setAttribute('aria-hidden', 'true');
  Object.assign(box.style, { left: r.left / z + 'px', top: r.top / z + 'px', width: r.width / z + 'px', height: h / z + 'px' });
  box.append(copy); document.body.append(box);
  return box;
}

/**
 * Drag state for one group of cards. Give every card `data-sort-id` (and the group name in `data-sort-group`),
 * and put `handle(id)` props on the grip. While dragging, `ids` is the live order; on drop `onDone(ids)` is called.
 * The held card follows the finger, its place stays marked, and the others slide to make room (v0.43).
 */
export function useDragOrder(group: string, ids: string[], onDone: (ids: string[]) => void) {
  const [live, setLive] = useState<string[] | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const ref = useRef<Drag | null>(null), was = useRef<Map<HTMLElement, DOMRect> | null>(null), slides = useRef(new Map<HTMLElement, Animation>()), keep = useRef(0);
  const cur = live || ids, now = useRef({ cur, ids, onDone }); now.current = { cur, ids, onDone };
  const cards = useCallback(() => [...document.querySelectorAll<HTMLElement>(`[data-sort-group="${group}"][data-sort-id]`)], [group]);

  // the cards slide from where they were to their new place
  useLayoutEffect(() => {
    const from = was.current; was.current = null; if (!from) return;
    for (const a of slides.current.values()) a.cancel();
    slides.current.clear();
    for (const [el, a] of from) {
      if (!el.isConnected || el.dataset.sortId === ref.current?.id) continue;
      const b = still(el), dx = (a.left - b.left) / zoom(), dy = (a.top - b.top) / zoom();
      if ((!dx && !dy) || (b.bottom < -200 && a.bottom < -200) || (b.top > innerHeight + 200 && a.top > innerHeight + 200)) continue;
      const s = el.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0px 0px' }], { duration: 210, easing: 'cubic-bezier(.2,.8,.3,1)' });
      slides.current.set(el, s); s.onfinish = () => { if (slides.current.get(el) === s) slides.current.delete(el); };
    }
  }, [live]);
  // after the drop the new order stays on screen until the saved one arrives, so nothing jumps back
  const same = !!live && live.join('|') === ids.join('|');
  useEffect(() => { if (same && !ref.current) { clearTimeout(keep.current); setLive(null); } }, [same, dragging]);

  const move = useCallback((x: number, y: number) => {
    const st = ref.current; if (!st) return;
    st.x = x; st.y = y; st.again = false;
    if (st.ghost) st.ghost.style.transform = `translate3d(${(x - st.x0) / zoom()}px,${(y - st.y0) / zoom()}px,0)`;
    const over = document.elementsFromPoint(x, y).map((e) => (e as HTMLElement).closest?.(`[data-sort-group="${group}"][data-sort-id]`) as HTMLElement | null).find(Boolean);
    const oid = over?.dataset.sortId;
    // after two cards swap, the same neighbour is usually still under the finger (cards differ in size): do not swap
    // straight back; wait until the finger has been over the dragged card itself or over another card
    if (!over || !oid) return;
    if (oid === st.id) { st.last = ''; return; }
    if (oid === st.last) return;
    if (slides.current.has(over)) { st.again = true; return; } // only passing by on its way: look again when it has arrived
    st.last = oid;
    const a = st.ids.indexOf(st.id), b = st.ids.indexOf(oid);
    if (a < 0 || b < 0) return;
    const next = st.ids.slice(); next.splice(a, 1); next.splice(b, 0, st.id);
    if (moving()) was.current = new Map(cards().map((e) => [e, still(e)]));
    st.ids = next; setLive(next);
  }, [group, cards]);

  const stop = useCallback((drop: boolean) => {
    const st = ref.current; if (!st) return;
    cancelAnimationFrame(st.raf); clearTimeout(st.timer); st.off(); ref.current = null;
    if (!st.on) return;
    const changed = drop && st.ids.join('|') !== now.current.ids.join('|');
    if (changed) { now.current.onDone(st.ids); keep.current = window.setTimeout(() => setLive(null), 1500); } else setLive(null);
    const g = st.ghost, done = () => { g?.remove(); setDragging((d) => (d === st.id && !ref.current ? null : d)); };
    const slot = cards().find((e) => e.dataset.sortId === st.id);
    if (!g || !slot || !moving()) return done();
    // the held card lands in its place
    const a = still(g), b = still(slot), z = zoom(), at = `translate3d(${(st.x - st.x0) / z}px,${(st.y - st.y0) / z}px,0)`, to = `translate3d(${(st.x - st.x0 + b.left - a.left) / z}px,${(st.y - st.y0 + b.top - a.top) / z}px,0)`;
    g.classList.add('land'); g.animate([{ transform: at }, { transform: to }], { duration: 180, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' }); window.setTimeout(done, 180);
  }, [cards]);
  useEffect(() => () => { const g = ref.current?.ghost; stop(false); g?.remove(); clearTimeout(keep.current); }, [stop]);

  // `hold`: for a whole card as the handle. A finger must rest on it for a moment before it lifts, so a quick
  // swipe still scrolls the list (the mouse lifts it at once).
  const handle = useCallback((id: string, hold = false) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button > 0 || ref.current) return;
      const el = e.currentTarget as HTMLElement, wait = hold && e.pointerType !== 'mouse', pid = e.pointerId;
      if (!wait) e.preventDefault();
      e.stopPropagation(); clearTimeout(keep.current);
      const card = el.closest<HTMLElement>(`[data-sort-group="${group}"][data-sort-id]`);
      // on the window, not on the card: the card itself moves in the page while it is dragged
      const block = (ev: TouchEvent) => { if (ref.current?.on && ev.cancelable) ev.preventDefault(); };
      const go = (ev: PointerEvent) => {
        if (ev.pointerId !== pid) return;
        if (!st.on) { if (Math.hypot(ev.clientX - st.x0, ev.clientY - st.y0) > 9) stop(false); return; } // it was a swipe: let it scroll
        move(ev.clientX, ev.clientY);
      };
      const up = (ev: PointerEvent) => { if (ev.pointerId === pid) stop(true); }, cancel = (ev: PointerEvent) => { if (ev.pointerId === pid) stop(false); };
      const off = () => { document.removeEventListener('touchmove', block); window.removeEventListener('pointermove', go); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel); };
      const st: Drag = { id, ids: now.current.cur.slice(), pid, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, raf: 0, last: '', again: false, on: false, timer: 0, ghost: null, off };
      ref.current = st;
      // the app scrolls inside .main, the customer page scrolls the document: take the nearest box that really scrolls
      let scroller = (document.scrollingElement || document.documentElement) as HTMLElement, own = false;
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const o = getComputedStyle(p).overflowY;
        if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight + 4) { scroller = p; own = true; break; }
      }
      // scroll while the finger is near an edge
      const tick = () => {
        if (ref.current !== st) return;
        const r = own ? scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
        const top = Math.max(r.top, 0), bottom = Math.min(r.bottom, window.innerHeight), edge = 110;
        const d = st.y < top + edge ? -(top + edge - st.y) / 4 : st.y > bottom - edge ? (st.y - (bottom - edge)) / 4 : 0;
        if (d) {
          const before = scroller.scrollTop; scroller.scrollTop += Math.max(-28, Math.min(28, d));
          if (scroller.scrollTop !== before) st.again = true;   // the cards moved under a still finger
        }
        if (st.again) move(st.x, st.y);
        st.raf = requestAnimationFrame(tick);
      };
      const lift = () => {
        if (ref.current !== st) return;
        st.on = true; if (card) st.ghost = makeGhost(card);
        setDragging(id); setLive(st.ids.slice());
        st.raf = requestAnimationFrame(tick);
        if (wait) { try { navigator.vibrate?.(12); } catch { /* */ } }
      };
      document.addEventListener('touchmove', block, { passive: false });
      window.addEventListener('pointermove', go); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', cancel);
      if (wait) st.timer = window.setTimeout(lift, 260); else lift();
    },
    onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); },
    onClick: (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); },
    style: { touchAction: hold ? ('pan-y' as const) : ('none' as const), cursor: 'grab', WebkitTouchCallout: 'none' as const, userSelect: 'none' as const },
  }), [group, move, stop]);

  return { ids: cur, dragging, handle };
}

/** The grip shown on a card while arranging. */
export function Grip(props: React.HTMLAttributes<HTMLSpanElement> & { label: string }) {
  const { label, className, ...rest } = props;
  return <span role="button" aria-label={label} title={label} className={'sort-grip ' + (className || '')} {...rest}>
    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.7" /><circle cx="15" cy="6" r="1.7" /><circle cx="9" cy="12" r="1.7" /><circle cx="15" cy="12" r="1.7" /><circle cx="9" cy="18" r="1.7" /><circle cx="15" cy="18" r="1.7" /></svg>
  </span>;
}
