// Drag-to-reorder for cards (Basel 2026-12-20): the home page cards, and the medicines in Sell.
// The order is an array of ids kept in db.shared (so it syncs to every device of the pharmacy).
// No library: pointer events on a handle, the card under the finger takes the dragged one's place (works in lists and grids,
// with mouse and touch), and the page scrolls by itself near the top/bottom edge.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';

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

/**
 * Drag state for one group of cards. Give every card `data-sort-id` (and the group name in `data-sort-group`),
 * and put `handle(id)` props on the grip. While dragging, `ids` is the live order; on drop `onDone(ids)` is called.
 */
export function useDragOrder(group: string, ids: string[], onDone: (ids: string[]) => void) {
  const [live, setLive] = useState<string[] | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const ref = useRef<{ id: string; ids: string[]; x: number; y: number; x0: number; y0: number; raf: number; last: string; on: boolean; timer: number; block: (e: TouchEvent) => void } | null>(null);
  const cur = live || ids;

  const move = useCallback((x: number, y: number) => {
    const st = ref.current; if (!st) return;
    st.x = x; st.y = y;
    const els = document.elementsFromPoint(x, y);
    const over = els.map((e) => (e as HTMLElement).closest?.(`[data-sort-group="${group}"][data-sort-id]`) as HTMLElement | null).find(Boolean);
    const oid = over?.dataset.sortId;
    // after two cards swap, the same neighbour is usually still under the finger (cards differ in size): do not swap
    // straight back; wait until the finger has been over the dragged card itself or over another card
    if (!oid) return;
    if (oid === st.id) { st.last = ''; return; }
    if (oid === st.last) return;
    st.last = oid;
    const a = st.ids.indexOf(st.id), b = st.ids.indexOf(oid);
    if (a < 0 || b < 0) return;
    const next = st.ids.slice(); next.splice(a, 1); next.splice(b, 0, st.id);
    st.ids = next; setLive(next);
  }, [group]);

  // `hold`: for a whole card as the handle. A finger must rest on it for a moment before it lifts, so a quick
  // swipe still scrolls the list (the mouse lifts it at once).
  const handle = useCallback((id: string, hold = false) => {
    const stop = () => {
      const st = ref.current; if (st) { cancelAnimationFrame(st.raf); clearTimeout(st.timer); document.removeEventListener('touchmove', st.block); }
      ref.current = null; setDragging(null); setLive(null);
      return st;
    };
    return {
      onPointerDown: (e: React.PointerEvent) => {
        if (e.button > 0 || ref.current) return;
        const el = e.currentTarget as HTMLElement, wait = hold && e.pointerType !== 'mouse';
        if (!wait) e.preventDefault();
        e.stopPropagation();
        try { el.setPointerCapture(e.pointerId); } catch { /* */ }
        const block = (ev: TouchEvent) => { if (ref.current?.on && ev.cancelable) ev.preventDefault(); };
        const st = { id, ids: cur.slice(), x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, raf: 0, last: '', on: !wait, timer: 0, block };
        ref.current = st;
        // the app scrolls inside .main, the customer page scrolls the document: take the nearest box that really scrolls
        let scroller = (document.scrollingElement || document.documentElement) as HTMLElement, own = false;
        for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) {
          const o = getComputedStyle(up).overflowY;
          if ((o === 'auto' || o === 'scroll') && up.scrollHeight > up.clientHeight + 4) { scroller = up; own = true; break; }
        }
        // scroll while the finger is near an edge
        const tick = () => {
          const now = ref.current; if (!now) return;
          const r = own ? scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
          const top = Math.max(r.top, 0), bottom = Math.min(r.bottom, window.innerHeight), edge = 110;
          const d = now.y < top + edge ? -(top + edge - now.y) / 4 : now.y > bottom - edge ? (now.y - (bottom - edge)) / 4 : 0;
          if (d) {
            const before = scroller.scrollTop; scroller.scrollTop += Math.max(-28, Math.min(28, d));
            if (scroller.scrollTop !== before) move(now.x, now.y);   // the cards moved under a still finger
          }
          now.raf = requestAnimationFrame(tick);
        };
        const lift = () => {
          if (ref.current !== st) return;
          st.on = true; setDragging(id); setLive(st.ids.slice());
          st.raf = requestAnimationFrame(tick);
          if (wait) { try { navigator.vibrate?.(12); } catch { /* */ } }
        };
        document.addEventListener('touchmove', block, { passive: false });
        if (wait) st.timer = window.setTimeout(lift, 260); else lift();
      },
      onPointerMove: (e: React.PointerEvent) => {
        const st = ref.current; if (!st) return;
        if (!st.on) { if (Math.hypot(e.clientX - st.x0, e.clientY - st.y0) > 9) stop(); return; }   // it was a swipe: let it scroll
        move(e.clientX, e.clientY);
      },
      onPointerUp: (e: React.PointerEvent) => {
        const st = stop(); if (!st) return;
        try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch { /* */ }
        if (st.on && st.ids.join('|') !== ids.join('|')) onDone(st.ids);
      },
      onPointerCancel: () => { stop(); },
      onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); },
      onClick: (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); },
      style: { touchAction: hold ? ('pan-y' as const) : ('none' as const), cursor: 'grab', WebkitTouchCallout: 'none' as const, userSelect: 'none' as const },
    };
  }, [cur, ids, move, onDone]);

  return { ids: cur, dragging, handle };
}

/** The grip shown on a card while arranging. */
export function Grip(props: React.HTMLAttributes<HTMLSpanElement> & { label: string }) {
  const { label, className, ...rest } = props;
  return <span role="button" aria-label={label} title={label} className={'sort-grip ' + (className || '')} {...rest}>
    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.7" /><circle cx="15" cy="6" r="1.7" /><circle cx="9" cy="12" r="1.7" /><circle cx="15" cy="12" r="1.7" /><circle cx="9" cy="18" r="1.7" /><circle cx="15" cy="18" r="1.7" /></svg>
  </span>;
}
