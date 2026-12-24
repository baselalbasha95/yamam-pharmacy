import { createPortal } from 'react-dom';
// The WebGL shop's React shell (v0.24): toolbar, play / pause / stop of the cinematic tour, zoom, back, labels.
// This file and scene.ts (with three.js) are one lazy chunk: only components/Shop3D.tsx imports it, dynamically.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { SHELF_PLACES, type ShopItem } from './packs';
import { ShopScene, DEFAULT_STYLE, type ShopStyle, type Picked, type ViewName } from './scene';
import { FURNITURE, counterLeg, pieceSize, stageHeight } from './layout';

export interface GLProps {
  L: (ar: string, en: string) => string; counts?: Record<string, number>; onPick?: (id: string) => void; showcase?: boolean; person?: string; name?: string;
  items?: ShopItem[]; focus?: string; money?: (v: number) => string; onOpenItem?: (id: string) => void;
  /** WebGL could not start (or the context was lost): the caller shows the CSS model */
  onFail: () => void; onReady?: () => void;
  /** the app passes the site pharmacy's key (so its people need no name to save the look for everybody) */
  siteKey?: () => Promise<string>;
}
const STAGES: [string, string][] = [
  ['الواجهة من الشارع', 'The front, from the street'], ['تفضّلوا، الباب مفتوح', 'Come in, the door is open'], ['الصيدلانية ورا طاولة البيع', 'The pharmacist behind the counter'],
  ['رفوف أ', 'Shelves A'], ['رفوف ج', 'Shelves C'], ['رفوف ب وطاولة البيع', 'Shelves B and the counter'], ['المحل كلو', 'The whole shop'],
  ['رفوف الزاوية', 'The corner shelves'], ['غرفة الإبر', 'The injection room'], // at the end: the numbers above stay
];
// the looks the page offers (counter / shelf numbers = the carpenter's pictures)
const COUNTER_OPTS: [string, string, string][] = [
  ['k1', '1 · خشب مضلّع وسطح أبيض', '1 · Oak slats, white top'], ['k14', '14 · أبيض مضوّي باسم الصيدلية وشعار مضوّي عالخشب', '14 · Lit white with the name, lit symbol on oak'], ['k10', '10 · أبيض بلوحة ملوّنة واسم الصيدلية', '10 · White with a colour name panel'], ['k11', '11 · أبيض من الجنبين وخشب بالنص مع الشعار', '11 · White both sides, oak middle with the symbol'], ['k12', '12 · خشب بالنص وفيترينات قزاز (110)', '12 · Oak middle, glass showcases (110)'], ['k13', '13 · خشب بالنص وفيترينات، ساتر عالي (125)', '13 · Oak middle, showcases, tall screen (125)'], ['k2', '2 · فيترين قزاز', '2 · Glass showcase'],
  ['k3', '3 · طابقين مع رف للزبون', '3 · Two levels'], ['k4', '4 · خشب أفقي مع عرض قزاز', '4 · Oak with glass display'], ['k5', '5 · أطراف مدوّرة', '5 · Rounded ends'], ['k6', '6 · كلاسيك أخضر ونحاسي', '6 · Classic green and brass'],
  ['k7', '7 · حجر نازل عالجناب', '7 · Stone waterfall'], ['k8', '8 · مودرن أبيض وخشب', '8 · Modern white and oak'], ['k9', '9 · واجهة مضوّاية', '9 · Lit front'],
];
const SHELF_OPTS: [string, string, string][] = [
  ['s1', '1 · درج ورفوف مفتوحة', '1 · Drawers and open shelves'], ['s10', '9 · أبيض، كل رف مضوّي، وأعمدة خشب', '9 · White, every shelf lit, oak pilasters'], ['s11', '10 · أبيض من فوق وخزن خشب فاتح من تحت', '10 · White above, light-wood cupboards below'], ['s9', '8 · أبيض لمّيع برفوف قزاز', '8 · Glossy white, glass shelves'], ['s2', '2 · قناطر ورفوف قزاز', '2 · Arches'], ['s3', '3 · أدراج سحّابة', '3 · Pull-out drawers'],
  ['s5', '4 · أبيض مضوّي', '4 · Bright white'], ['s6', '5 · كلاسيك أخضر', '5 · Classic green'], ['s8', '7 · حيط مضلّع ورفوف', '7 · Slat wall'],
];
const LAYOUT_OPTS: [string, string, string][] = [['window', 'قدّام باب الواجهة الكبيرة ووجهها للزباين (المعتمد)', 'Facing the door of the big front (the agreed one)'], ['back', 'ورا بالمحل، والباب بالواجهة الكبيرة', 'At the back, door in the big front'], ['front', 'قدّام الباب، والباب بالواجهة الكبيرة', 'Facing the door, door in the big front']];
const WOOD_OPTS: [string, string, string][] = [['light', 'سنديان فاتح (العينة)', 'Light oak (the sample)'], ['beige', 'بيج فاتح', 'Pale beige'], ['honey', 'عسلي', 'Honey'], ['cherry', 'كرزي', 'Cherry'], ['walnut', 'جوز', 'Walnut'], ['wenge', 'وينجي غامق', 'Dark wenge'], ['grey', 'رمادي', 'Grey'], ['black', 'أسود', 'Black']];
const WALL_OPTS: [string, string, string][] = [['wood', 'خشب (نفس لون الخشب)', 'Wood (same tone)'], ['white', 'أبيض', 'White'], ['cream', 'كريمي', 'Cream'], ['sand', 'رملي', 'Sand'], ['grey', 'رمادي فاتح', 'Light grey'], ['sage', 'أخضر فاتح', 'Sage'], ['sky', 'أزرق فاتح', 'Pale blue'], ['rose', 'وردي فاتح', 'Pale rose'], ['charcoal', 'فحمي', 'Charcoal']];
const ACCENT_OPTS: [string, string, string][] = [['theme', 'لون التطبيق', 'The app colour'], ['green', 'أخضر', 'Green'], ['teal', 'تركواز', 'Teal'], ['sky', 'أزرق', 'Blue'], ['navy', 'كحلي', 'Navy'], ['burgundy', 'خمري', 'Burgundy'], ['plum', 'بنفسجي', 'Plum'], ['gold', 'دهبي', 'Gold'], ['orange', 'برتقالي', 'Orange'], ['charcoal', 'فحمي', 'Charcoal']];
const LIGHT_OPTS: [string, string, string][] = [['day', 'نهار', 'Day'], ['cove', 'أبيض دافي مضوّي (إضاءة مخفية)', 'Warm white, hidden lights'], ['bright', 'أبيض قوي', 'Bright white'], ['cool', 'أبيض بارد', 'Cool white'], ['showroom', 'سبوتات معرض', 'Showroom spots'], ['warm', 'مسا دافي', 'Warm evening'], ['sunset', 'غروب', 'Sunset'], ['night', 'ليل (الإضاءة المخفية)', 'Night (hidden lights)'], ['neon', 'ليل نيون', 'Neon night']];
const SIGN_OPTS: [string, string, string][] = [['flex', '1 · لوحة مطبوعة: موجات وأدوية', '1 · Printed: waves and products'], ['flex2', '2 · لوحة مطبوعة: هاون وأعشاب', '2 · Printed: mortar and herbs'], ['flex3', '3 · لوحة مطبوعة: بلوك مايل وأيقونات', '3 · Printed: slanted block and badges'], ['flex4', '4 · لوحة مطبوعة: غامقة بكتابة بيضا', '4 · Printed: deep colour, white type'], ['flex5', '5 · لوحة مطبوعة: كبسولة وخلايا', '5 · Printed: capsule and honeycomb'], ['flex6', '6 · لوحة مطبوعة: قوس ملوّن', '6 · Printed: colour arc'], ['halo', '7 · غامق بحروف بارزة وهالة ضو', '1 · Dark, raised letters with a halo'], ['slats', '8 · شرائح خشب بحروف بيضا بارزة', '2 · Oak slats, raised white letters'], ['gloss', '9 · أبيض لمّيع بحروف ملوّنة', '3 · Gloss white, coloured letters'], ['split', '10 · ملوّن مع بلوك أبيض للشعار', '4 · Colour panel, white emblem block'], ['disc', '11 · ملوّن مع قرص الشعار طالع', '5 · Colour panel, emblem disc'], ['brass', '12 · فحمي بحروف نحاسية', '6 · Charcoal with brass letters']];
// the display piece on the back wall, left of the back-room door (six proposals for the designer) and the injection room's place
const NOOK_OPTS: [string, string, string][] = [['std', 'بلا خزانة صغيرة', 'No small cabinet'], ['n7', 'متل الصورة: علبة بيضا، علبة خشب', 'As on the picture: a white box, an oak box'], ['n1', '1 · صناديق بيضا فوق بعض، مرة خشب ومرة أبيض', '1 · Stacked white boxes, oak and white in turn'], ['n2', '2 · إطار خشب ورفوف بيضا', '2 · Oak frame, white shelves'], ['n3', '3 · قنطرة بيضا بخلفية خشب', '3 · White arch, oak back'], ['n4', '4 · صناديق متخالفة يمين ويسار', '4 · Boxes stacked out of line'], ['n5', '5 · رفوف نص دائرة على شرايح خشب', '5 · Half-round shelves on oak slats'], ['n6', '6 · شبابيك مدوّرة مضوّاية', '6 · Round lit windows']];
const INJ_OPTS: [string, string, string][] = [['none', 'بلا غرفة إبر', 'No injection room'], ['r1', '1 · بالزاوية اليمين ورا، جنب باب الحمّام', '1 · Right back corner, by the WC door'], ['r2', '2 · بالزاوية اليسار ورا، ورا الطاولة', '2 · Left back corner, behind the counter'], ['r3', '3 · جوّا الغرفة الخلفية، قبل الحمّام', '3 · Inside the back room, before the WC']];
const MARK_OPTS: [string, string, string][] = [['dove', 'يمامة (شعار خاص بالصيدلية)', 'Dove (the pharmacy\'s own)'], ['bowl', 'الكاس والحيّة', 'Bowl of Hygieia'], ['cross', 'إشارة +', 'Cross']];
const SIGNCOLOR_OPTS: [string, string, string][] = [['accent', 'متل اللون الأساسي', 'Same as the accent'], ...ACCENT_OPTS.filter(([v]) => v !== 'theme')];
const loadStyle = (): ShopStyle => { try { return { ...DEFAULT_STYLE, ...JSON.parse(localStorage.getItem('shop3dStyle2') || '{}') }; } catch { return { ...DEFAULT_STYLE }; } };
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const Ico = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true"><path d={d} /></svg>;
const PLAY = 'M7 4.5v15a1 1 0 0 0 1.5.86l13-7.5a1 1 0 0 0 0-1.72l-13-7.5A1 1 0 0 0 7 4.5z', PAUSE = 'M6 4h4.5v16H6zM13.5 4H18v16h-4.5z', STOP = 'M6 6h12v12H6z';

export default function Shop3DGL({ L, counts, onPick, showcase, person, name, onFail, onReady, siteKey, items, focus, money, onOpenItem }: GLProps) {
  const host = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), prog = useRef<HTMLElement>(null), labels = useRef(new Map<string, HTMLElement>());
  const scene = useRef<ShopScene | null>(null);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<ViewName | ''>('3d');
  const [furn, setFurn] = useState(true); const [walls, setWalls] = useState(true); const [names, setNames] = useState(false);
  const [tour, setTour] = useState({ playing: false, paused: false }); const [stage, setStage] = useState(-1);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [style, setStyle] = useState<ShopStyle>(() => (showcase ? { ...DEFAULT_STYLE } : loadStyle()));
  const [lookOpen, setLookOpen] = useState(false); const [barH, setBarH] = useState(0);
  const openLook = (on: boolean) => { setBarH(document.querySelector<HTMLElement>('.topbar')?.offsetHeight || 0); setLookOpen(on); };
  useEffect(() => { if (lookOpen) host.current?.scrollIntoView({ block: 'start' }); }, [lookOpen]);
  const look = (k: keyof ShopStyle, v: string) => { const n = { ...style, [k]: v } as ShopStyle; setStyle(n); scene.current?.setStyle(n); if (k === 'sign' || k === 'signColor' || k === 'signMark') scene.current?.setView('front'); try { localStorage.setItem('shop3dStyle2', JSON.stringify(n)); } catch { /* private mode */ } };
  // ---- the look saved "for everybody" (Basel, 2026-12-16): read once on opening; newer than what this device last took = it wins
  const [saveMsg, setSaveMsg] = useState(''); const [saving, setSaving] = useState(false);
  const [who, setWho] = useState(() => { try { return localStorage.getItem('shopNoteName') || ''; } catch { return ''; } });
  const [shared, setShared] = useState<{ style: Partial<ShopStyle>; at: number; by?: string } | null>(null); // the look saved for everybody, as last read
  const [offer, setOffer] = useState(0);                                                                       // its `at` when it is newer than what this page shows: the floating notice
  const applyShared = (j: { style: Partial<ShopStyle>; at: number }) => {
    const n = { ...DEFAULT_STYLE, ...j.style } as ShopStyle; setStyle(n); scene.current?.setStyle(n); setOffer(0);
    if (!showcase) try { localStorage.setItem('shop3dStyle2', JSON.stringify(n)); localStorage.setItem('shop3dSharedAt', String(j.at)); } catch { /* private mode */ }
  };
  useEffect(() => { let on = true, first = true;
    const read = async () => {
      try {
        const r = await fetch('./api/shop/style', { cache: 'no-store' }); if (!r.ok) return; const j = await r.json() as { style?: Partial<ShopStyle>; at?: number; by?: string }; if (!j.style || !j.at || !on) return;
        const sh = { style: j.style, at: j.at, by: j.by }; setShared(sh);
        let seen = 0; try { seen = Number(localStorage.getItem('shop3dSharedAt') || 0); } catch { /* private mode */ }
        if (showcase) { if (first) applyShared(sh); return; }
        if (j.at <= seen) return;
        if (first) applyShared(sh); else setOffer(j.at); // on opening it is simply applied; later, while she may be trying things, it is offered
      } catch { /* offline: the device's own choice stays */ } finally { first = false; }
    };
    void read(); if (showcase) return () => { on = false; };
    const t = setInterval(read, 60_000); const vis = () => { if (!document.hidden) void read(); }; document.addEventListener('visibilitychange', vis);
    return () => { on = false; clearInterval(t); document.removeEventListener('visibilitychange', vis); }; /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  const hhmm = (t: number) => { const d = new Date(t); return `${d.getDate()}/${d.getMonth() + 1} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  async function saveForAll() {
    setSaveMsg(''); setSaving(true);
    try {
      const sk = (await siteKey?.().catch(() => '')) || '';
      if (!sk && !who.trim()) { setSaveMsg(L('اكتبي اسمك أول.', 'Write your name first.')); return; }
      const r = await fetch('./api/shop/style', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-app': 'yamam', ...(sk ? { 'x-sync-key': sk } : {}) }, cache: 'no-store', body: JSON.stringify({ style, user: who.trim() }) });
      if (r.status === 403) { setSaveMsg(L('هالاسم مش من الأسماء المسموحة بالحفظ.', 'This name is not allowed to save.')); return; }
      if (!r.ok) { setSaveMsg(L('ما انحفظ. جرّبي مرة تانية.', 'Not saved. Try again.')); return; }
      const j = await r.json() as { at: number }; setShared({ style, at: j.at, by: who.trim() || undefined }); setOffer(0); try { localStorage.setItem('shop3dSharedAt', String(j.at)); if (who.trim()) localStorage.setItem('shopNoteName', who.trim()); } catch { /* private mode */ }
      setSaveMsg(L('انحفظ ✓ كل مين بيفتح الصفحة رح يشوف هالشكل.', 'Saved ✓ everyone who opens the page will see this look.'));
    } catch { setSaveMsg(L('ما في اتصال. جرّبي مرة تانية.', 'No connection. Try again.')); } finally { setSaving(false); }
  }
  const cb = useRef({ onPick, onFail, onReady }); cb.current = { onPick, onFail, onReady };
  const nm = name || L('صيدلية يمام الباشا', 'Yamam Al-Basha Pharmacy');
  const texts = {
    // the printed light-box sign: the name in the other language, what is sold, and the pharmacist (her name = the pharmacy's name without the word)
    signOther: /[\u0600-\u06FF]/.test(nm) ? (nm === 'صيدلية يمام الباشا' ? 'YAMAM AL-BASHA PHARMACY' : 'PHARMACY') : 'صيدلية', signTag: L('أدوية  •  أعشاب  •  مستحضرات تجميل', 'Medicines  •  Herbs  •  Cosmetics'),
    signBy: /^\s*صيدلية\s+/.test(nm) ? 'الصيدلانية ' + nm.replace(/^\s*صيدلية\s+/, '') : '',
    name: name || L('صيدلية يمام الباشا', 'Yamam Al-Basha Pharmacy'), A: L('مسكّنات  ·  فيتامينات  ·  أطفال', 'Pain relief  ·  Vitamins  ·  Children'),
    B: L('أدوية بوصفة', 'Prescription medicines'), C: L('عناية وتجميل  ·  أم وطفل', 'Care & beauty  ·  Mother & baby'), P: L('أدوية مزمنة  ·  سكري وضغط', 'Chronic care  ·  Diabetes & blood pressure'), D: L('مكمّلات', 'Supplements'), INJ: L('غرفة الإبر', 'Injection room'), WC: L('حمّام', 'WC'),
  };
  const textKey = JSON.stringify(texts);

  useEffect(() => {
    const h = host.current!, c = canvas.current!; let s: ShopScene;
    const green = () => getComputedStyle(h).getPropertyValue('--green');
    try {
      s = scene.current = new ShopScene({
        host: h, canvas: c, showcase: !!showcase, person, texts, style, items, green: green(), reduced: reducedMotion(), sway: document.documentElement.dataset.motion === 'on' && !reducedMotion(),
        onReady: () => { setReady(true); cb.current.onReady?.(); }, onLost: () => cb.current.onFail(),
        onPick: (p) => { setPicked(p); if (p?.kind === 'furn') cb.current.onPick?.(p.id); },
        onTour: (t) => { setTour(t); if (t.playing) { setFurn(true); setWalls(true); setPicked(null); } }, onStage: setStage, onView: setView,
        onProgress: (p) => { if (prog.current) prog.current.style.transform = `scaleX(${p})`; },
        onLabels: (ls) => { for (const l of ls) { const el = labels.current.get(l.id); if (el) { el.style.display = l.show ? '' : 'none'; el.style.transform = `translate(${l.x.toFixed(1)}px,${l.y.toFixed(1)}px) translate(-50%,-100%)`; } } },
      });
    } catch { cb.current.onFail(); return; }
    if (/[?&]gl=force/.test(location.search)) (window as unknown as { __shop3d?: ShopScene }).__shop3d = s; // test hook (scripts drive the tour frame by frame)
    const w = window as unknown as { __shopShot?: () => string | undefined }; w.__shopShot = () => s.snapshot(); // the note window attaches the current view
    // the theme (brand colour) can change while the page is open
    const mo = new MutationObserver(() => s.setGreen(green())); mo.observe(document.documentElement, { attributes: true }); if (h.closest('.store')) mo.observe(h.closest('.store')!, { attributes: true, attributeFilter: ['class'] });
    return () => { mo.disconnect(); delete w.__shopShot; s.dispose(); scene.current = null; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { scene.current?.setTexts(texts); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [textKey]);
  // the shelves are rebuilt only when something that shows changes (name, form, photo, pinned shelf), not on every sale
  const itemsKey = (items || []).map((i) => i.id + '|' + i.name + '|' + (i.strength || '') + '|' + (i.shelf || '') + '|' + (i.image ? i.image.length : 0)).join('~');
  const [noPlace, setNoPlace] = useState(false);
  useEffect(() => { if (ready) scene.current?.setItems(items || []); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [ready, itemsKey]);
  useEffect(() => { if (ready && focus && items?.length) { setNoPlace(!scene.current?.focusItem(focus)); host.current?.scrollIntoView({ block: 'center' }); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [ready, focus, itemsKey]);
  useEffect(() => { if (person && ready && !showcase) scene.current?.setPerson(person); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [person]);

  if (showcase) return <div className="s3-stage show sgl-show" ref={host} aria-hidden="true"><canvas ref={canvas} className={'sgl-canvas' + (ready ? ' on' : '')} /></div>;

  const s = () => scene.current;
  // the model is on the first screen with its buttons; while a look is being chosen it gets smaller and stays in sight above the options
  const stageStyle: CSSProperties = lookOpen ? { height: 'clamp(230px, 44dvh, 520px)', minHeight: 0, position: 'sticky', top: barH, scrollMarginTop: barH, zIndex: 3 } : { height: stageHeight(!!siteKey), minHeight: 0 };
  const item = picked && FURNITURE.find((f) => f.id === picked.id);
  const med = picked?.item ? items?.find((i) => i.id === picked.item) : undefined, place = SHELF_PLACES.find((p) => p[0] === picked?.id);
  return (
    <div className="s3 sgl" data-tour="shop3d">
      <div className="s3-bar">
        <div className="seg">
          <button className={view === '3d' ? 'on' : ''} onClick={() => s()?.setView('3d')}>{L('3D', '3D')}</button>
          <button className={view === 'top' ? 'on' : ''} onClick={() => s()?.setView('top')}>{L('من فوق', 'Top')}</button>
          <button className={view === 'front' ? 'on' : ''} onClick={() => s()?.setView('front')}>{L('من الواجهة', 'Front')}</button>
        </div>
        <div className="seg" data-tour="shop3d-mode"><button className={furn ? 'on' : ''} onClick={() => { setFurn(true); s()?.setFurnished(true); }}>{L('مفروش', 'Furnished')}</button><button className={furn ? '' : 'on'} onClick={() => { s()?.stop(false); setFurn(false); s()?.setFurnished(false); }}>{L('فاضي', 'Empty')}</button></div>
        <label className="check small"><input type="checkbox" checked={walls} onChange={(e) => { setWalls(e.target.checked); s()?.setWalls(e.target.checked); }} />{L('الحيطان', 'Walls')}</label>
        <label className="check small"><input type="checkbox" checked={names} onChange={(e) => { setNames(e.target.checked); s()?.setLabels(e.target.checked); }} />{L('الأسماء', 'Names')}</label>
        <button className={'btn sm' + (lookOpen ? ' pri' : '')} data-tour="shop3d-look" aria-expanded={lookOpen} onClick={() => openLook(!lookOpen)}>{L('غيّري شكل المحل', 'Change the look')}</button>
      </div>
      <div className={'s3-stage sgl-stage' + (tour.playing ? ' touring' : '')} style={stageStyle} ref={host}>
        <canvas ref={canvas} className={'sgl-canvas' + (ready ? ' on' : '')} />
        {!ready && <div className="sgl-load"><i />{L('عم يتحمّل المجسّم…', 'Loading the model…')}</div>}
        <div className="sgl-labels" style={{ display: names && !tour.playing ? '' : 'none' }} aria-hidden="true">
          {FURNITURE.map((it) => <span key={it.id} ref={(el) => { if (el) labels.current.set(it.id, el); else labels.current.delete(it.id); }}>{L(it.ar, it.en)}{counts?.[it.id] ? <b className="num">{counts[it.id]}</b> : null}</span>)}
        </div>
        {lookOpen && !picked && !tour.playing && <button className="sgl-back" style={{ paddingInline: 16 }} onClick={() => openLook(false)}>{L('✓ خلصت التغيير', '✓ Done changing')}</button>}
        {picked && !tour.playing && <button className="sgl-back" onClick={() => s()?.back()}><svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>{L('رجوع', 'Back')}</button>}
        <div className="s3-zoom" data-tour="shop3d-zoom"><button onClick={() => s()?.zoomBy(1.35)} aria-label={L('كبّر', 'Zoom in')}>+</button><button onClick={() => s()?.setView('3d')} aria-label={L('المحل كلو', 'Whole shop')} title={L('المحل كلو', 'Whole shop')}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg></button><button onClick={() => s()?.zoomBy(1 / 1.35)} aria-label={L('صغّر', 'Zoom out')}>−</button></div>
        <div className="sgl-playbox" data-tour="shop3d-play">
          {tour.playing ? <>
            <span className="sgl-cap">{stage >= 0 ? L(STAGES[stage][0], STAGES[stage][1]) : ''}</span>
            <button className="sgl-ctl" onClick={() => (tour.paused ? s()?.play() : s()?.pause())} aria-label={tour.paused ? L('كمّلي', 'Resume') : L('وقّفي شوي', 'Pause')}><Ico d={tour.paused ? PLAY : PAUSE} /></button>
            <button className="sgl-ctl" onClick={() => s()?.stop(true)} aria-label={L('إنهاء الجولة', 'Stop the tour')}><Ico d={STOP} /></button>
          </> : <button className="sgl-play" disabled={!ready} onClick={() => s()?.play()}><span><Ico d={PLAY} /></span>{L('جولة بالمحل', 'Tour the shop')}</button>}
        </div>
        <div className="sgl-prog" aria-hidden="true"><i ref={prog} /></div>
      </div>
      <div className="s3-info small">
        {med ? <span data-tour="shop3d-item"><b>{med.name}</b>{med.strength ? <> <span className="muted">{med.strength}</span></> : null} · {L('مكانو: ', 'Place: ')}<b>{place ? L(place[1], place[2]) : picked!.id}</b>{picked!.tier ? <>{L('، الرف ', ', shelf ')}<span className="num">{picked!.tier}</span>{L(' من تحت', ' from the floor')}</> : null}{med.price != null && money ? <> · <span className="num">{money(med.price)}</span></> : null}{med.stock != null ? <> · {L('المخزون ', 'Stock ')}<span className="num">{med.stock}</span></> : null}{onOpenItem ? <> <button className="btn sm" onClick={() => onOpenItem(med.id)}>{L('افتحي بطاقة الدوا', 'Open the item')}</button></> : null}</span>
          : noPlace && focus && !picked ? <span className="muted">{L('هالدوا ما إلو مكان عالرفوف هلق (ما ضل مكان، أو لسا ما انحط).', 'This medicine has no place on the shelves right now.')}</span>
          : picked?.kind === 'med' && item ? <><b>{L('دوا على ', 'A medicine on ')}{L(item.ar, item.en)}</b> · <span className="muted">{L('الأدوية هون شكل توضيحي. اكبسي "رجوع" لترجعي.', 'The medicines here are illustrative. Tap Back to return.')}</span></>
          : item ? <><b>{L(item.ar, item.en)}</b> · <span className="num">{pieceSize(item, style.counter).join('×')}</span> {L('سم (عرض × عمق × ارتفاع)', 'cm (w × d × h)')}{item.id === 'K' && counterLeg() > 0 ? <>{L('، مع ضلع راجع لجوّا بطول ', ', with a return leg of ')}<span className="num">{counterLeg()}</span>{L(' سم', ' cm')}</> : null}</>
          : <span className="muted">{L('القياسات من مخطط المحل: الصالة ', 'Measurements from the shop plan: hall ')}<span className="num">530×480</span>{L(' سم. الرفوف والطاولة والسقيفة اقتراح، وبيتغيّروا.', ' cm. Shelves, counter and mezzanine are a suggestion and can change.')}</span>}
      </div>
      {lookOpen && <div className="sgl-look">
        <div className="row"><button className="btn sm pri" disabled={!ready || tour.playing} onClick={() => { const n = { ...style, counter: 'k14', shelf: 's10', wood: 'light', wall: 'white', accent: 'gold', light: 'cove' } as ShopStyle; setStyle(n); scene.current?.setStyle(n); try { localStorage.setItem('shop3dStyle2', JSON.stringify(n)); } catch { /* private mode */ } }}>{L('✨ الستايل الأبيض المضوّي', '✨ The lit white style')}</button>
          <span className="small muted">{L('كبسة وحدة: طاولة 14، رفوف 9، حيطان بيضا، وإضاءة دافية مخفية. وبعدها عدّلي عكيفك.', 'One tap: counter 14, shelves 9, white walls and warm hidden lighting. Then change what you like.')}</span></div>
        {([['counter', L('شكل الطاولة', 'Counter design'), COUNTER_OPTS], ['shelf', L('شكل الرفوف', 'Shelf design'), SHELF_OPTS], ['nook', L('خزانة صغيرة جنب باب الغرفة الخلفية', 'Small cabinet by the back-room door'), NOOK_OPTS], ['sign', L('شكل الآرمة', 'Sign design'), SIGN_OPTS]] as [keyof ShopStyle, string, [string, string, string][]][]).map(([k, label, opts]) => (
          <div className="sgl-pick" key={k}><span>{label}</span>
            <div className="sgl-thumbs" role="listbox" aria-label={label}>
              {opts.map(([v, ar, en]) => <button key={v} role="option" aria-selected={style[k] === v} className={style[k] === v ? 'on' : ''} disabled={!ready || tour.playing} onClick={() => look(k, v)}><img src={`./shop3d/${k === 'sign' ? 'sign-' : k === 'nook' ? 'nook-' : ''}${v}.jpg`} alt="" loading="lazy" width="120" height="90" /><b>{L(ar, en)}</b></button>)}
            </div>
          </div>
        ))}
        <div className="sgl-sel">
          {([['layout', L('مكان الطاولة', 'Counter place'), LAYOUT_OPTS], ['inj', L('غرفة الإبر', 'Injection room'), INJ_OPTS], ['wood', L('لون الخشب', 'Wood'), WOOD_OPTS], ['wall', L('الحيطان', 'Walls'), WALL_OPTS], ['accent', L('اللون الأساسي', 'Accent colour'), ACCENT_OPTS], ['signColor', L('لون الآرمة', 'Sign colour'), SIGNCOLOR_OPTS], ['signMark', L('شعار الآرمة', 'Sign emblem'), MARK_OPTS], ['light', L('الإضاءة', 'Lighting'), LIGHT_OPTS]] as [keyof ShopStyle, string, [string, string, string][]][]).map(([k, label, opts]) => (
            <label key={k}><span>{label}</span><select className="in" value={style[k]} disabled={!ready || tour.playing} onChange={(e) => look(k, e.target.value)}>{opts.map(([v, ar, en]) => <option key={v} value={v}>{L(ar, en)}</option>)}</select></label>
          ))}
        </div>
        <div className="row sgl-save" data-tour="shop3d-save">
          {!siteKey && <input className="in" style={{ maxWidth: 150 }} placeholder={L('اسمك', 'Your name')} value={who} maxLength={40} onChange={(e) => setWho(e.target.value)} />}
          <button className="btn pri" disabled={!ready || saving || tour.playing} onClick={saveForAll}>{L('احفظي هالشكل للكل', 'Save this look for everyone')}</button>
          <span className="small muted">{saveMsg || L('بيصير هو الشكل اللي بيشوفو كل مين بيفتح الصفحة، لحد ما حدا يحفظ غيرو.', 'It becomes the look everyone sees when they open the page, until someone saves another.')}</span>
        </div>
        {shared && <div className="small muted" data-tour="shop3d-saved">{L('آخر شكل محفوظ للكل: ', 'Last look saved for everyone: ')}{shared.by ? <b>{shared.by}</b> : null}{shared.by ? '، ' : ''}<span className="num">{hhmm(shared.at)}</span></div>}
      </div>}
      {offer > 0 && shared && createPortal(<div className="upd-float" role="status" data-tour="shop3d-newlook">
          <span>{L('شكل المحل تحدّث', 'The shop look was updated')}{shared.by ? L('، حفظتو ', ', saved by ') : ''}{shared.by ? <b>{shared.by}</b> : null}{' '}<span className="num">{hhmm(shared.at)}</span></span>
          <button className="btn sm pri" onClick={() => applyShared(shared)}>{L('شوفي الشكل الجديد', 'Show the new look')}</button>
          <button className="btn ghost sm" onClick={() => { setOffer(0); try { localStorage.setItem('shop3dSharedAt', String(shared.at)); } catch { /* private mode */ } }} aria-label={L('إغلاق', 'Close')}>✕</button></div>, document.body)}
      <span className="small muted">{L('اسحبي لتلفّي المحل، كبّري بعجلة الماوس أو بإصبعين، واكبسي على أي دوا أو قطعة لتقرّبي عليها.', 'Drag to turn, zoom with the wheel or two fingers, tap any medicine or piece to zoom to it.')}</span>
    </div>
  );
}
