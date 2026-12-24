// Idea 1, the shelf map by camera (first step): photograph a shelf unit, the AI reads the names on the boxes, the matching
// medicines are listed and, once confirmed, they are pinned to that unit (item.shelf), so the 3D shop puts them there.
// v0.37: the photo is kept too, with a box around each confirmed medicine (db.shelfpics), and shown when somebody looks for it.
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db, audit, uid, getCurrentUser } from '../db';
import { goodBox, saveShelfPic, ShelfPicture, type Box } from './ShelfPicture';
import { useSettings } from '../settings';
import { Field, Modal, PhotoPick, useOnce } from './ui';
import { SHELF_PLACES } from '../shop3d/packs';
import { aiChat, parseJSON } from '../ai';
import { fullName, imageToDataURL } from '../util';
import { matchMedicine } from '../match';

const PROMPT = 'You see a photo of pharmacy shelves. Read every medicine or product box, bottle or tube whose name is legible. Return only JSON: {"names": [{"name": trade name as printed (Latin or Arabic), "strength": if printed, "box_2d": [ymin, xmin, ymax, xmax] of one box of it in the photo, scaled 0-1000}]}. One entry per product (not per box). Do not guess names you cannot read.';

const shrink = async (data: string) => imageToDataURL(new File([await (await fetch(data)).blob()], 'shelf.jpg'), 1100, 0.72);

export function ShelfPhotoModal({ onClose }: { onClose: () => void }) {
  const { L, s } = useSettings();
  const items = useLiveQuery(() => db.items.toArray(), []) || [];
  const [unit, setUnit] = useState(SHELF_PLACES[0][0]); const [img, setImg] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const [rows, setRows] = useState<{ read: string; id?: string; pick: boolean; box?: Box; /** same name, the strength is not clear: she chooses */ options?: string[] }[] | null>(null); const [done, setDone] = useState(0); const [saving, once] = useOnce(); const [sel, setSel] = useState(-1); const [draw, setDraw] = useState(false);
  async function read(f: File) {
    setErr(''); setRows(null); setDone(0); setSel(-1); setDraw(false);
    const data = await imageToDataURL(f, 1600, 0.8); setImg(data); setBusy(true);
    try {
      const out = parseJSON<{ names?: { name: string; strength?: string; box_2d?: unknown }[] }>(await aiChat(s.ai, PROMPT, [{ role: 'user', text: 'Read the products on this shelf.', image: data }], { json: true }));
      const seen = new Set<string>();
      setRows((out.names || []).map((n) => { const { item: it, options } = matchMedicine(items, n.name, { strength: n.strength }); const r = { read: fullName(n), options: options.map((x) => x.id), id: it && !seen.has(it.id) ? it.id : undefined, pick: !!it && !seen.has(it.id), box: goodBox(n.box_2d) }; if (it) seen.add(it.id); return r; }));
    } catch (e) { setErr(L('ما قدر الذكاء الاصطناعي يقرا الصورة: ', 'The AI could not read the photo: ') + (e as Error).message); }
    setBusy(false);
  }
  async function save() {
    const small = await shrink(img); // the kept copy syncs to every device: smaller than the one the AI reads
    const pick = (rows || []).filter((r) => r.pick && r.id);
    const boxes = pick.filter((r) => r.box).map((r) => ({ itemId: r.id!, box: r.box! }));
    await db.transaction('rw', [db.items, db.shelfpics], async () => {
      for (const r of pick) await db.items.update(r.id!, { shelf: unit });
      if (boxes.length) await saveShelfPic({ id: uid(), at: Date.now(), unit, image: small, boxes, userId: getCurrentUser() });
    });
    audit('shelf-photo', `${unit}: ${pick.length}`); setDone(pick.length);
  }
  const place = SHELF_PLACES.find((p) => p[0] === unit)!;
  return (
    <Modal title={L('صوّري رف: مين عليه؟', 'Photograph a shelf: what is on it?')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{L('إغلاق', 'Close')}</button>{rows && rows.some((r) => r.pick && r.id) && !done && <button className="btn pri" disabled={saving} onClick={() => once(save)}>{L('ثبّتي المختار على ', 'Pin the chosen to ')}{L(place[1], place[2])}</button>}</>}>
      <span className="small muted" data-tour="shelf-photo">{L('اختاري الوحدة، وصوّري رف رف. الذكاء الاصطناعي بيقرا أسماء العلب، وإنتي بتأكدي. الأدوية المؤكّدة بتنحط بهالوحدة بالمحل 3D. القراءة ممكن تغلط، فراجعي القائمة قبل الحفظ.', 'Choose the unit and photograph one shelf at a time. The AI reads the names on the boxes and you confirm. Confirmed medicines are placed on that unit in the 3D shop. Reading can be wrong: check the list before saving.')}</span>
      <div className="form">
        <Field label={L('الوحدة', 'Unit')}><select className="in" value={unit} onChange={(e) => { setUnit(e.target.value); setDone(0); }}>{SHELF_PLACES.map(([k, a, b]) => <option key={k} value={k}>{L(a, b)}</option>)}</select></Field>
        <Field label={L('صورة الرف', 'Shelf photo')}><PhotoPick small onFile={read} camLabel={L('صوّري', 'Camera')} pickLabel={L('من الصور', 'Gallery')} /></Field>
      </div>
      {img && <ShelfPicture image={img} boxes={(rows || []).flatMap((r, k) => (r.box && r.id && r.pick ? [{ key: String(k), box: r.box, label: r.read }] : []))} focus={String(sel)} onPick={(k) => setSel(Number(k))}
        onDraw={draw && rows?.[sel] ? (b) => { setRows((rs) => rs!.map((x, j) => (j === sel ? { ...x, box: b } : x))); setDraw(false); } : undefined} />}
      {rows && !done && sel >= 0 && rows[sel]?.id && <div className="row small"><button className={'btn sm' + (draw ? ' pri' : '')} data-tour="shelf-box" onClick={() => setDraw(!draw)}>{draw ? L('ارسمي مربع حوالين العلبة بالصورة', 'Draw a box around it on the photo') : rows[sel].box ? L('المربع غلط؟ ارسميه من جديد', 'Box wrong? Draw it again') : L('حدّدي مكانو بالصورة', 'Mark it on the photo')}</button></div>}
      {busy && <div className="row"><span className="spin" />{L('عم يقرا العلب…', 'Reading the boxes…')}</div>}
      {err && <div className="alert r small">{err}</div>}
      {rows && <div className="col" style={{ gap: 4 }}>
        <b className="small">{L('انقرا ', 'Read ')}<span className="num">{rows.length}</span>{L(' اسم، منهن ', ' names, ')}<span className="num">{rows.filter((r) => r.id).length}</span>{L(' بأصنافك:', ' in your items:')}</b>
        {rows.map((r, k) => { const it = items.find((i) => i.id === r.id); return (
          <label key={k} className="row small" style={{ gap: 8, opacity: it || r.options?.length ? 1 : 0.6 }}>
            <input type="checkbox" disabled={!it && !r.options?.length} checked={r.pick} onChange={(e) => setRows((rs) => rs!.map((x, j) => (j === k ? { ...x, pick: e.target.checked && !!x.id } : x)))} />
            <span>{r.read}</span>{it && <button type="button" className={'btn sm ghost' + (sel === k ? ' on' : '')} onClick={(e) => { e.preventDefault(); setSel(k); setDraw(false); }}>{r.box ? L('وين؟', 'Where?') : L('بلا مربع', 'No box')}</button>}{it ? <b>← {fullName(it)}{it.shelf && it.shelf !== unit && <span className="muted"> ({L('كان ب', 'was on ')}{it.shelf})</span>}</b> : !r.options?.length && <span className="muted">{L('مش بأصنافك', 'not in your items')}</span>}
            {!!r.options?.length && <select className="in" data-tour="shelf-choose" style={{ width: 'auto', minHeight: 36 }} aria-label={L('أي واحد منهن؟', 'Which one is it?')} value={r.id || ''} onChange={(e) => setRows((rs) => rs!.map((x, j) => (j === k ? { ...x, id: e.target.value || undefined, pick: !!e.target.value } : x)))}><option value="">{L('أي واحد منهن؟', 'Which one is it?')}</option>{items.filter((i) => r.options!.includes(i.id)).map((i) => <option key={i.id} value={i.id}>{fullName(i)}</option>)}</select>}
          </label>); })}
      </div>}
      {done > 0 && <div className="alert g small">{L('انحطّ ', 'Placed ')}<span className="num">{done}</span>{L(' دوا على ', ' medicines on ')}{L(place[1], place[2])}{L('. صوّري الرف الجاي.', '. Photograph the next shelf.')}</div>}
    </Modal>
  );
}
