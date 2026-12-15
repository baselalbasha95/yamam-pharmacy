import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

// The shop in 3D, built from Basel's AutoCAD plan (صيدولة.pdf), 1 unit = 1 cm, CSS 3D only (no library).
// Plan: hall 530 wide × 480 deep; front (y=0) has the door (105–195), a pillar (300–360) and a 170 window on its right;
// the right wall steps in 60 at y=360; the back wall is 230 solid, a 70 folding door, then 132 (the poisons store);
// behind it a slanted back room with the WC. Furniture, ceiling height (300) and the mezzanine over the back room are
// SUGGESTIONS (Basel: "propose them yourself"), kept in FURNITURE so they are easy to move.
// Floor coordinates: x as in the plan, fy = DEPTH − planY (the front of the shop is nearest the viewer).
const DEPTH = 720, W = 560, H = 300;
const fy = (planY: number) => DEPTH - planY;

type Kind = 'shelf' | 'counter' | 'gondola' | 'poison' | 'seat' | 'fridge' | 'wc' | 'laptop' | 'till' | 'tank';
type Face = 'f' | 'b' | 'l' | 'r';
type Item = { id: string; kind: Kind; x: number; y: number; w: number; d: number; h: number; z?: number; open?: Face[] /* sides that show medicines */; ar: string; en: string };
// x, y = plan coordinates of the corner nearest the origin (front-left), w along x, d along y (depth)
export const FURNITURE: Item[] = [
  { id: 'A', kind: 'shelf', x: 8, y: 20, w: 40, d: 440, h: 220, open: ['r'], ar: 'رفوف أ', en: 'Shelves A' },
  { id: 'B', kind: 'shelf', x: 48, y: 440, w: 180, d: 34, h: 220, open: ['f'], ar: 'رفوف ب', en: 'Shelves B' },
  { id: 'C', kind: 'shelf', x: 486, y: 40, w: 40, d: 230, h: 220, open: ['l'], ar: 'رفوف ج', en: 'Shelves C' },
  { id: 'G', kind: 'gondola', x: 378, y: 96, w: 46, d: 170, h: 140, open: ['l', 'r'], ar: 'ستاند وسط', en: 'Middle stand' },
  // the counter faces the big front (with the door), where the ladder stood in Basel's video: back-left, shelves B behind it
  { id: 'K', kind: 'counter', x: 34, y: 318, w: 196, d: 60, h: 95, ar: 'طاولة البيع', en: 'Counter' },
  { id: 'P', kind: 'poison', x: 318, y: 440, w: 132, d: 34, h: 200, ar: 'خزانة السموم', en: 'Poisons store' },
  { id: 'F', kind: 'fridge', x: 472, y: 372, w: 52, d: 56, h: 180, ar: 'براد', en: 'Fridge' },
  { id: 'S', kind: 'seat', x: 376, y: 26, w: 100, d: 40, h: 45, ar: 'مقعد انتظار', en: 'Waiting bench' },
  { id: 'W', kind: 'wc', x: 400, y: 600, w: 60, d: 70, h: 45, ar: 'حمّام', en: 'WC' },
];
// on the counter (z = its height): the laptop with the app and the cash drawer
const ON_COUNTER: Item[] = [
  { id: 'L', kind: 'laptop', x: 70, y: 342, w: 38, d: 26, h: 2, z: 95, ar: 'لابتوب البيع', en: 'Sales laptop' },
  { id: 'T', kind: 'till', x: 160, y: 334, w: 42, d: 36, h: 12, z: 95, ar: 'درج المصاري', en: 'Cash drawer' },
];

/** A vertical panel standing on the floor from (x1,y1) to (x2,y2) in plan coordinates. */
function Wall({ a, b, h = H, z = 0, cls = '' }: { a: [number, number]; b: [number, number]; h?: number; z?: number; cls?: string }) {
  const x1 = a[0], y1 = fy(a[1]), x2 = b[0], y2 = fy(b[1]);
  const len = Math.hypot(x2 - x1, y2 - y1), ang = Math.atan2(y2 - y1, x2 - x1);
  return <i className={'s3-wall ' + cls} style={{ width: len, height: h, transform: `translate3d(${x1}px,${y1}px,${z}px) rotateZ(${ang}rad) rotateX(90deg)` }} />;
}

/** Medicines on one open side of a shelf: rows of little boxes, bottles and tubes (same every time: seeded by the shelf). */
function Products({ seed, len, h }: { seed: string; len: number; h: number }) {
  let r = 7; for (const c of seed) r = (r * 31 + c.charCodeAt(0)) >>> 0;
  const rnd = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 4294967296);
  const rows = Math.max(1, Math.floor(h / 44));
  return (
    <span className="s3-prod">
      {Array.from({ length: rows }, (_, row) => {
        const out: ReactNode[] = []; let used = 6, i = 0;
        while (used < len - 14) { const w = 9 + Math.floor(rnd() * 9), ht = 16 + Math.floor(rnd() * 20), gap = rnd() < 0.12 ? 8 : 2; out.push(<i key={i++} className={'m s' + Math.floor(rnd() * 3) + ' c' + Math.floor(rnd() * 7)} style={{ width: w, height: ht, marginInlineEnd: gap }} />); used += w + gap; }
        return <span key={row} className="s3-row" style={{ height: h / rows }}>{out}</span>;
      })}
    </span>
  );
}

function Box({ it, on, onPick, children }: { it: Item; on: boolean; onPick: () => void; children?: ReactNode }) {
  const { x, y, w, d, h } = it, top = fy(y + d), z = it.z || 0;
  const side = (sx: number, sy: number, len: number, ang: number, k: Face) => <i className={'s3-face ' + k + (it.open?.includes(k) ? ' open' : '')} style={{ width: len, height: h, transform: `translate3d(${sx}px,${sy}px,${z}px) rotateZ(${ang}deg) rotateX(90deg)` }}>{it.open?.includes(k) && <Products seed={it.id + k} len={len} h={h} />}</i>;
  return (
    <div className={'s3-box k-' + it.kind + (on ? ' on' : '')} onClick={(e) => { e.stopPropagation(); onPick(); }}>
      {side(x, top + d, w, 0, 'f')}{side(x + w, top, w, 180, 'b')}{side(x, top, d, 90, 'l')}{side(x + w, top + d, d, -90, 'r')}
      <div className="s3-top" style={{ left: x, top, width: w, height: d, transform: `translateZ(${h + z}px)` }}>{children}</div>
    </div>
  );
}

/** `showcase`: the model alone as a backdrop (customer page): no controls, no labels, no dragging (so the page still scrolls), a slow sway. */
export default function Shop3D({ L, counts, onPick, showcase, person }: { L: (ar: string, en: string) => string; counts?: Record<string, number>; onPick?: (id: string) => void; showcase?: boolean; person?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0.6);
  const [rot, setRot] = useState(showcase ? { x: 66, z: -24 } : { x: 58, z: -28 });
  const [zoom, setZoom] = useState(1);
  const zoomBy = (f: number) => setZoom((z) => Math.max(0.5, Math.min(3.2, z * f)));
  const pts = useRef(new Map<number, { x: number; y: number }>()); const pinch = useRef(0);
  const [walls, setWalls] = useState(true);
  const [furn, setFurn] = useState(true); // furnished (suggested fit-out, laptop, the pharmacist) or the empty shop as in the plan
  const [sel, setSel] = useState('');
  const drag = useRef<{ px: number; py: number; x: number; z: number } | null>(null);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const fit = () => setK(showcase ? Math.min(el.clientWidth / 640, el.clientHeight / 560) : Math.min(el.clientWidth / 760, el.clientHeight / 640));
    fit(); const ro = new ResizeObserver(fit); ro.observe(el);
    // wheel = zoom (must be a non-passive listener to stop the page scrolling under the model)
    const wheel = (e: WheelEvent) => { if (showcase) return; e.preventDefault(); zoomBy(e.deltaY < 0 ? 1.12 : 1 / 1.12); };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => { ro.disconnect(); el.removeEventListener('wheel', wheel); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const view = (x: number, z: number) => setRot({ x, z });
  const picked = [...FURNITURE, ...ON_COUNTER].find((f) => f.id === sel);
  const floor = (pts: [number, number][]) => ({ clipPath: `polygon(${pts.map(([x, y]) => `${x}px ${fy(y)}px`).join(',')})` }) as CSSProperties;
  const HALL: [number, number][] = [[0, 0], [530, 0], [530, 360], [470, 365], [470, 480], [0, 480]];
  const BACK: [number, number][] = [[240, 480], [470, 480], [470, 715], [360, 690]];
  const scene = (labels: boolean) => (<>
          <div className="s3-floor" style={floor(HALL)} />
          <div className="s3-floor back" style={floor(BACK)} />
          {/* walls from the plan */}
          <Wall a={[0, 480]} b={[0, 0]} /><Wall a={[0, 480]} b={[230, 480]} /><Wall a={[300, 480]} b={[470, 480]} />
          <Wall a={[230, 480]} b={[300, 480]} h={80} z={220} cls="lintel" />
          <Wall a={[530, 0]} b={[530, 360]} /><Wall a={[530, 360]} b={[470, 365]} /><Wall a={[470, 365]} b={[470, 715]} />
          <Wall a={[240, 480]} b={[360, 690]} /><Wall a={[360, 690]} b={[470, 715]} />
          {/* front: shutter bay with the door, pillar, window */}
          <Wall a={[0, 0]} b={[105, 0]} cls="glass" /><Wall a={[195, 0]} b={[300, 0]} cls="glass" /><Wall a={[105, 0]} b={[195, 0]} h={80} z={220} cls="lintel" />
          <Wall a={[300, 0]} b={[360, 0]} cls="pillar" /><Wall a={[360, 0]} b={[530, 0]} cls="glass" />
          <Wall a={[0, 0]} b={[530, 0]} h={46} z={H} cls="sign" />
          {/* mezzanine over the back room, open to the hall, with the red water tank on it (seen in Basel's video of the shop) */}
          <Box it={{ id: 'TK', kind: 'tank', x: 385, y: 560, w: 62, d: 62, h: 58, z: 226, ar: 'خزان المي', en: 'Water tank' }} on={false} onPick={() => {}} />
          <div className="s3-mezz" style={{ ...floor(BACK), transform: 'translateZ(225px)' }}>{labels && <span style={{ left: 330, top: fy(640) }}>{L('سقيفة', 'Mezzanine')}</span>}</div>
          {(furn || !labels) && [...FURNITURE, ...ON_COUNTER].map((it) => <Box key={it.id} it={it} on={sel === it.id} onPick={() => { setSel(it.id); onPick?.(it.id); }}>{labels && !it.z && <span className="s3-label">{L(it.ar, it.en)}{counts?.[it.id] ? <b className="num">{counts[it.id]}</b> : null}</span>}</Box>)}
          {(furn || !labels) && <>
            {/* laptop screen, tilted back a little, showing the app */}
            <i className="s3-wall s3-screen" style={{ width: 38, height: 26, transform: `translate3d(70px,${fy(368)}px,97px) rotateX(80deg)` }} />
            {/* the pharmacist behind the counter (her cut-out photo as a standing panel, facing the door) */}
            {labels && person && <i className="s3-wall s3-person" style={{ width: 100, height: 168, transform: `translate3d(92px,${fy(408)}px,0px) rotateX(90deg)` }}><b style={{ backgroundImage: `url("${person}")` }} /></i>}
          </>}
          {labels && <span className="s3-mark" style={{ left: 150, top: fy(-34) }}>{L('الباب', 'Door')}</span>}
          {labels && <span className="s3-mark" style={{ left: 265, top: fy(505) }}>{L('الغرفة الخلفية', 'Back room')}</span>}
  </>);
  if (showcase) return (
    <div className="s3-stage show" ref={box} aria-hidden="true">
      <div className="s3-world sway" style={{ width: W, height: DEPTH, ['--k' as string]: k, ['--rx' as string]: rot.x + 'deg', ['--rz' as string]: rot.z + 'deg' }}>{scene(false)}</div>
    </div>
  );
  return (
    <div className="s3" data-tour="shop3d">
      <div className="s3-bar">
        <div className="seg">
          <button className={rot.x > 5 && rot.x < 80 ? 'on' : ''} onClick={() => view(58, -28)}>{L('3D', '3D')}</button>
          <button className={rot.x <= 5 ? 'on' : ''} onClick={() => view(0, 0)}>{L('من فوق', 'Top')}</button>
          <button className={rot.x >= 80 ? 'on' : ''} onClick={() => view(82, 0)}>{L('من الواجهة', 'Front')}</button>
        </div>
        <div className="seg" data-tour="shop3d-mode"><button className={furn ? 'on' : ''} onClick={() => setFurn(true)}>{L('مفروش', 'Furnished')}</button><button className={furn ? '' : 'on'} onClick={() => setFurn(false)}>{L('فاضي', 'Empty')}</button></div>
        <label className="check small"><input type="checkbox" checked={walls} onChange={(e) => setWalls(e.target.checked)} />{L('الحيطان', 'Walls')}</label>
        <span className="small muted">{L('اسحبي لتلفّي المحل، كبّري بعجلة الماوس أو بإصبعين، واكبسي على أي قطعة.', 'Drag to turn, zoom with the wheel or two fingers, tap any piece.')}</span>
      </div>
      <div className="s3-stage" ref={box}
        onPointerDown={(e) => { pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          if (pts.current.size === 2) { const [p, q] = [...pts.current.values()]; pinch.current = Math.hypot(p.x - q.x, p.y - q.y); drag.current = null; } else drag.current = { px: e.clientX, py: e.clientY, x: rot.x, z: rot.z }; }}
        onPointerMove={(e) => { if (pts.current.has(e.pointerId)) pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pts.current.size === 2) { const [p, q] = [...pts.current.values()]; const dist = Math.hypot(p.x - q.x, p.y - q.y); if (pinch.current > 0) zoomBy(dist / pinch.current); pinch.current = dist; return; } // two fingers = zoom
          const d = drag.current; if (!d) return; setRot({ x: Math.max(0, Math.min(86, d.x - (e.clientY - d.py) * 0.4)), z: d.z + (e.clientX - d.px) * 0.4 }); }}
        onPointerUp={(e) => { pts.current.delete(e.pointerId); pinch.current = 0; drag.current = null; }} onPointerCancel={(e) => { pts.current.delete(e.pointerId); pinch.current = 0; drag.current = null; }}>
        <div className="s3-zoom" data-tour="shop3d-zoom" onPointerDown={(e) => e.stopPropagation()}><button onClick={() => zoomBy(1.25)} aria-label={L('كبّر', 'Zoom in')}>+</button><button onClick={() => setZoom(1)} aria-label={L('الحجم الأصلي', 'Reset zoom')}><span className="num">{Math.round(zoom * 100)}%</span></button><button onClick={() => zoomBy(0.8)} aria-label={L('صغّر', 'Zoom out')}>−</button></div>
        <div className={'s3-world' + (walls ? '' : ' nowalls') + (drag.current ? ' drag' : '')} style={{ width: W, height: DEPTH, transform: `translate(-50%,-50%) scale(${k * zoom}) rotateX(${rot.x}deg) rotateZ(${rot.z}deg)` }} onClick={() => setSel('')}>
          {scene(true)}
        </div>
      </div>
      <div className="s3-info small">
        {picked ? <><b>{L(picked.ar, picked.en)}</b> · <span className="num">{picked.w}×{picked.d}×{picked.h}</span> {L('سم (عرض × عمق × ارتفاع)', 'cm (w × d × h)')}</> : <span className="muted">{L('القياسات من مخطط المحل: الصالة ', 'Measurements from the shop plan: hall ')}<span className="num">530×480</span>{L(' سم. الرفوف والطاولة والسقيفة اقتراح، وبيتغيّروا.', ' cm. Shelves, counter and mezzanine are a suggestion and can change.')}</span>}
      </div>
    </div>
  );
}
