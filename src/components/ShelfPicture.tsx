// The shelf photo with a box around each medicine (v0.37, task 04): used to check what the AI read, and later to answer "where is it?".
import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { db, type Item, type ShelfPic } from '../db';
import { useSettings } from '../settings';
import { fmtDate } from '../util';
import { pinOf, SHELF_PLACES } from '../shop3d/packs';

export type Box = [number, number, number, number]; // top, left, bottom, right: 0–1000 of the picture
/** A box from the AI, or undefined when it makes no sense (missing, upside down, or nearly the whole picture). */
export function goodBox(v: unknown): Box | undefined {
  if (!Array.isArray(v) || v.length !== 4) return undefined;
  let b = v.map(Number); if (b.some((x) => !Number.isFinite(x) || x < 0)) return undefined;
  if (Math.max(...b) <= 1) b = b.map((x) => x * 1000);
  if (Math.max(...b) > 1000) return undefined;
  const [t, l, d, r] = b, h = d - t, w = r - l;
  return h < 8 || w < 8 || h * w > 700_000 ? undefined : (b.map(Math.round) as Box);
}

export function ShelfPicture({ image, boxes, focus, onPick, onDraw }: { image: string; boxes: { key: string; box: Box; label?: string }[]; focus?: string; onPick?: (key: string) => void; onDraw?: (b: Box) => void }) {
  const ref = useRef<HTMLDivElement>(null); const from = useRef<[number, number] | null>(null); const [draft, setDraft] = useState<Box | null>(null);
  const at = (e: React.PointerEvent): [number, number] => { const r = ref.current!.getBoundingClientRect(), k = (v: number) => Math.round(Math.max(0, Math.min(1000, v * 1000))); return [k((e.clientY - r.top) / r.height), k((e.clientX - r.left) / r.width)]; };
  const box = (a: [number, number], b: [number, number]): Box => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  const css = (b: Box) => ({ top: b[0] / 10 + '%', left: b[1] / 10 + '%', height: (b[2] - b[0]) / 10 + '%', width: (b[3] - b[1]) / 10 + '%' });
  return (
    <div ref={ref} className={'shelf-pic' + (onDraw ? ' draw' : '')} dir="ltr"
      onPointerDown={onDraw && ((e) => { e.currentTarget.setPointerCapture(e.pointerId); from.current = at(e); setDraft(null); })}
      onPointerMove={onDraw && ((e) => { if (from.current) setDraft(box(from.current, at(e))); })}
      onPointerCancel={() => { from.current = null; setDraft(null); }}
      onPointerUp={onDraw && ((e) => { const a = from.current; from.current = null; setDraft(null); const b = a && goodBox(box(a, at(e))); if (b) onDraw(b); })}>
      <img src={image} alt="" draggable={false} />
      {boxes.map((b) => <span key={b.key} className={'shelf-box' + (b.key === focus ? ' on' : '')} style={css(b.box)} onClick={onPick && !onDraw ? () => onPick(b.key) : undefined}>{b.key === focus && b.label && <i dir="auto">{b.label}</i>}</span>)}
      {draft && <span className="shelf-box on" style={css(draft)} />}
    </div>
  );
}

/** The newest shelf photo that shows this medicine, unless it was moved to another unit since. */
export async function shelfSpot(item: Item): Promise<{ pic: ShelfPic; box: Box } | null> {
  const pin = pinOf(item.shelf); if (!pin) return null;
  let best: { pic: ShelfPic; box: Box } | null = null;
  await db.shelfpics.where('unit').equals(pin).each((pic) => { const b = pic.boxes.find((x) => x.itemId === item.id); if (b && (!best || pic.at > best.pic.at)) best = { pic, box: b.box }; });
  return best;
}
export function ShelfSpot({ item }: { item: Item }) {
  const { L } = useSettings();
  const hit = useLiveQuery(() => shelfSpot(item), [item.id, item.shelf]);
  if (!hit) return null;
  const p = SHELF_PLACES.find((x) => x[0] === hit.pic.unit);
  return (
    <div className="col" style={{ gap: 6 }} data-tour="shelf-spot">
      <span className="small"><b>{L('وين مكانو: ', 'Where it is: ')}{p && L(p[1], p[2])}</b> <span className="muted">{L('(من صورة بتاريخ ', '(photo from ')}<span className="num">{fmtDate(hit.pic.at)}</span>)</span></span>
      <ShelfPicture image={hit.pic.image} boxes={[{ key: item.id, box: hit.box, label: item.name }]} focus={item.id} />
    </div>
  );
}

/** Keep a confirmed photo. Older photos whose medicines all appear in newer ones are dropped, so the store stays small. */
export async function saveShelfPic(pic: ShelfPic) {
  await db.transaction('rw', [db.items, db.shelfpics], async () => {
    for (const b of pic.boxes) await db.items.update(b.itemId, { shelf: pic.unit });
    await db.shelfpics.put(pic);
    const seen = new Set<string>(), all = (await db.shelfpics.toArray()).sort((a, b) => b.at - a.at);
    for (const x of all) { const fresh = x.boxes.filter((b) => !seen.has(b.itemId)); if (!fresh.length) await db.shelfpics.delete(x.id); fresh.forEach((b) => seen.add(b.itemId)); }
  });
}
