import { readAmount, typeAmount } from '../prices';
import { applySampleIcons } from '../seed';
import { ItemBarcode } from '../components/ItemInfo';
import { ShelfSpot } from '../components/ShelfPicture';
import { FridgeTab } from './Fridge';
import { IngredientFill, PriceChangeModal } from './InventoryTools';
import { needsIngredient } from '../ingredients';
import { saveDoc } from '../docs';
import { DocLink } from '../components/DocLink';
import { useLiveQuery } from 'dexie-react-hooks';
import { ItemPic } from '../components/ItemPic';
import { makeIcon, queueIcons, iconQueue } from '../icons';
import { useEffect, useRef, useState } from 'react';
import { db, uid, audit, adjustStock, addBatch, disposeExpired, deleteItem, stockSplit, usableMap, type Item, type Batch, type DrugRef } from '../db';
import { useAuth } from '../auth';
import { useSettings } from '../settings';
import { Help } from '../components/Help';
import { useNav } from '../App';
import { SHELF_PLACES } from '../shop3d/packs';
import { D, Empty, Field, Icon, Modal, Money, PhotoPick, AmountInput, Qty, QtyInput, useOnce, PageTabs, MoreMenu } from '../components/ui';
import { PART_NAMES, partPrice, partWord, plainQty, qtyText, ratioFor, splits, type PartName } from '../parts';
import { downloadText } from '../saveFile';
import { daysUntil, fullName, matches, toCSV, today, isTouch, norm, imageToDataURL } from '../util';
import { aiChat, parseJSON, SAFETY_NOTE_AR } from '../ai';
import { Groups, PinChips } from '../components/Pins';
import Dispose from './Dispose';
import { OfferModal, OffersTab, PriceImportModal, CountTab, LabelsModal, DrugRefTab } from './InventoryExtras';
import { DailyCount } from '../components/DailyCount';
import { DollarModal } from './Dollar';
import { getRate, liraOf } from '../dollar';
import { readTable, findColumns, normDate, fileKind, readDocxText, ANY_FILE_ACCEPT } from '../tables';

type Filter = 'all' | 'low' | 'expiring' | 'expired' | 'new' | 'nobarcode' | 'nogeneric';

type View = 'items' | 'groups' | 'prices' | 'count' | 'expiry' | 'ref' | 'fridge';
const VIEWS: View[] = ['items', 'groups', 'prices', 'count', 'expiry', 'ref', 'fridge'];

export default function Inventory() {
  const { L, s } = useSettings();
  const { param, go } = useNav();
  const [f, setF] = useState<Filter>((['low', 'expiring', 'expired', 'new', 'nobarcode', 'nogeneric'].includes(param || '') ? param : 'all') as Filter);
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Item | 'new' | null>(null);
  const [imp, setImp] = useState(false);
  const { can } = useAuth();
  const canEdit = can('items.edit');
  const DO = ['prices', 'count', 'expiry', 'dollar'], want = param && DO.includes(param) && !canEdit ? undefined : param; // pages that change things
  const [view, setView] = useState<View>(want === 'dollar' ? 'prices' : VIEWS.includes(want as View) ? (want as View) : 'items');
  const [prices, setPrices] = useState(false); const [change, setChange] = useState<{ name: string; ids: string[] } | true | null>(null); const [dollar, setDollar] = useState(want === 'dollar'); const [labels, setLabels] = useState<string[] | null>(null);
  const [offer, setOffer] = useState<{ name: string; ids: string[] } | null>(null), [only, setOnly] = useState<{ name: string; ids: string[] } | null>(null); // a group of medicines: an offer on them, a count of them

  const usdRate = useLiveQuery(getRate, []); // feedback #32: the dollar price beside each medicine, once a rate is set
  const rows = useLiveQuery(async () => {
    const [items, batches, split] = await Promise.all([db.items.orderBy('name').toArray(), db.batches.toArray(), stockSplit()]);
    return items.map((i) => {
      const bs = batches.filter((b) => b.itemId === i.id && b.qty > 0).sort((a, b) => a.expiry.localeCompare(b.expiry));
      const { usable: stock, expired: exp } = split.get(i.id) || { usable: 0, expired: 0 }; // expired boxes are shown beside it, not counted in it
      const next = bs.find((b) => daysUntil(b.expiry) >= 0)?.expiry;
      return { i, stock, exp, next, value: bs.reduce((a, b) => a + b.qty * b.cost, 0) };
    });
  }, []) || [];

  // opened from the 3D shop ("open the item"): show that item's window once
  const opened = useRef('');
  useEffect(() => { if (param?.startsWith('edit:') && opened.current !== param) { const r = rows.find((x) => x.i.id === param.slice(5)); if (r) { opened.current = param; setEdit(r.i); } } }, [param, rows]);
  const list = rows.filter((r) => matches(q, r.i.name, r.i.generic, r.i.barcode, r.i.company, r.i.category)).filter((r) =>
    f === 'low' ? r.stock <= r.i.minStock : f === 'expired' ? r.exp > 0 : f === 'expiring' ? !!r.next && daysUntil(r.next) <= s.expiryWarnDays : f === 'new' ? r.i.createdAt >= Date.now() - 7 * 864e5 : f === 'nobarcode' ? !r.i.barcode : f === 'nogeneric' ? needsIngredient(r.i) : true);

  function exportCSV() {
    downloadText(`stock-${today()}.csv`, toCSV([['name', 'generic', 'barcode', 'category', 'price', 'stock', 'next_expiry', 'expired_qty', ...(can('profit') ? ['cost_value'] : [])], ...rows.map((r) => [r.i.name, r.i.generic || '', r.i.barcode || '', r.i.category || '', r.i.price, plainQty(r.stock), r.next || '', plainQty(r.exp), ...(can('profit') ? [Math.round(r.value * 100) / 100] : [])])]), 'text/csv');
  }

  return (
    <>
      <div className="head"><h1>{L('الأدوية والمخزون', 'Medicines & stock')}<Help id="items" /></h1>
        <div className="row" data-tour="items-tools">{canEdit && <button className="btn pri" data-tour="items-new" onClick={() => setEdit('new')}><Icon n="plus" />{L('صنف جديد', 'New item')}</button>}
          <MoreMenu tour="items-more" label={L('شغلات تانية', 'More')}>
            {canEdit && <button onClick={() => setImp(true)}><Icon n="upload" />{L('استيراد من ملف', 'Import from file')}</button>}
            <button onClick={exportCSV}><Icon n="download" />{L('تصدير', 'Export')}</button>
            <button onClick={() => setLabels([])}><Icon n="barcode" />{L('ملصقات', 'Labels')}</button>
            {canEdit && <IconsButton items={rows.map((r) => r.i)} />}
            <button data-tour="items-ref" onClick={() => setView('ref')}><Icon n="book" />{L('دليل الأدوية', 'Drug reference')}</button>
            <button data-tour="items-fridge" onClick={() => setView('fridge')}><Icon n="temp" />{L('حرارة البراد', 'Fridge')}</button>
          </MoreMenu></div>
      </div>
      <PageTabs tour="items-tabs" value={view} onPick={(v) => { setOnly(null); setView(v); }} tabs={[['items', L('القائمة', 'List')], ['groups', L('المجموعات', 'Groups')], ...(canEdit ? [['prices', L('الأسعار', 'Prices')], ['count', L('الجرد', 'Stock count')], ['expiry', L('المنتهي', 'Expired'), rows.filter((r) => r.exp > 0).length]] as [View, string, number?][] : [])]} />
      {view === 'ref' && <h2>{L('دليل الأدوية', 'Drug reference')}</h2>}
      {view === 'groups' ? <Groups items={rows.map((r) => r.i)} stock={new Map(rows.map((r) => [r.i.id, r.stock]))} canEdit={canEdit} onTap={(i) => { if (canEdit) setEdit(i); }}
        tools={(name, ids) => <div className="row grp-tools" data-tour="items-group-tools" style={{ gap: 6 }}>{canEdit && <><button className="btn sm" onClick={() => setChange({ name, ids })}>{L('غيّري أسعارهن', 'Change their prices')}</button><button className="btn sm" onClick={() => setOffer({ name, ids })}>{L('اعملي عرض', 'Make an offer')}</button><button className="btn sm" onClick={() => { setOnly({ name, ids }); setView('count'); }}>{L('اجرديهن', 'Count them')}</button></>}<button className="btn sm" onClick={() => setLabels(ids)}>{L('اطبعي ملصقاتهن', 'Print their labels')}</button></div>} />
        : view === 'prices' ? <>
          <div className="act-cards"><button className="card" onClick={() => setPrices(true)}><Icon n="file" /><b>{L('نشرة الأسعار', 'Price list')}</b><small>{L('ارفعي ملف أو صورة النشرة', 'Upload the list, file or photo')}</small></button>
            <button className="card" data-tour="items-pricechange" onClick={() => setChange(true)}><Icon n="chart" /><b>{L('غيّري أسعار مجموعة', 'Change group prices')}</b><small>{L('نسبة أو مبلغ على كذا دوا سوا', 'A percentage or amount on many at once')}</small></button>
            <button className="card" data-tour="items-dollar" onClick={() => setDollar(true)}><Icon n="cash" /><b>{L('الأسعار والدولار', 'Prices and the dollar')}</b><small>{usdRate && usdRate.rate > 0 ? <><span className="num">$1</span> = <Money v={usdRate.rate} /></> : L('لسا ما في سعر', 'No rate yet')}</small></button></div>
          <OffersTab /></>
        : view === 'count' ? <>{canEdit && !only && <DailyCount />}<CountTab only={only || undefined} /></>
        : view === 'expiry' ? <>
          <button className="card spread soon-row" data-tour="items-soon" onClick={() => { setF('expiring'); setView('items'); }}><span>{L('أدوية قرّبت تنتهي', 'Medicines close to expiry')} <b className="num">{rows.filter((r) => r.next && daysUntil(r.next) <= s.expiryWarnDays).length}</b></span><span className="btn sm">{L('شوفيها', 'See them')}</span></button>
          <Dispose inside /></>
        : view === 'ref' ? <DrugRefTab /> : view === 'fridge' ? <FridgeTab /> : <>
      <div className="toolrow"><input className="in" data-tour="items-search" placeholder={L('بحث…', 'Search…')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={L('بحث', 'Search')} />
        <select className="in" data-tour="items-filter" value={f} onChange={(e) => setF(e.target.value as Filter)} aria-label={L('شو بدك تشوفي', 'What to show')}>
          {([['all', L('الكل', 'All')], ['low', L('ناقص', 'Low stock')], ['expiring', L('قرب ينتهي', 'Expiring')], ['expired', L('منتهي', 'Expired')], ['new', L('جديد (آخر أسبوع)', 'New (last week)')], ['nobarcode', L('بلا باركود', 'No barcode')], ['nogeneric', L('بلا مادة فعالة', 'No ingredient')]] as [Filter, string][]).map(([k, t]) => <option key={k} value={k}>{t}{f === k ? ` (${list.length})` : ''}</option>)}</select></div>
      {f === 'nobarcode' && list.length > 0 && <div className="row"><button className="btn" data-tour="items-print-all-bc" onClick={() => setLabels(list.map((r) => r.i.id))}><Icon n="barcode" />{L('اطبع باركود لكلهن', 'Print barcodes for all of them')} <span className="num">({list.length})</span></button></div>}
      {f === 'nogeneric' && canEdit ? <IngredientFill items={list.map((r) => r.i)} /> : <div className="card scroll" data-tour="items-list">
        <table className="tbl stack item-rows"><thead><tr><th>{L('الصنف', 'Item')}</th><th className="col-x">{L('المادة الفعالة', 'Ingredient')}</th><th>{L('المخزون', 'Stock')}</th><th>{L('السعر', 'Price')}</th><th>{L('أقرب انتهاء', 'Next expiry')}</th><th className="col-x"></th></tr></thead>
          <tbody>{list.map((r) => (
            <tr key={r.i.id} className={(canEdit ? 'click' : '') + (edit && edit !== 'new' && edit.id === r.i.id ? ' open' : '')} onClick={() => canEdit && setEdit(r.i)}>
              <td data-l={L('الصنف', 'Item')}><span className="row ir-item" style={{ gap: 10, flexWrap: 'nowrap', alignItems: 'flex-start' }}><ItemPic item={r.i} size={38} /><span className="ir-text"><div style={{ whiteSpace: 'normal' }}><b>{r.i.name}</b> <span className="small muted"><bdi>{r.i.strength}</bdi></span></div>{r.i.barcode ? <div className="small muted"><span className="num">{r.i.barcode}</span></div> : <div className="small row" style={{ color: 'var(--amber, #b7791f)', gap: 6 }}>{L('بلا باركود', 'No barcode')}<button className="btn sm ghost" data-tour="item-print-bc" title={L('اعملّو باركود واطبعي ملصق', 'Make a barcode and print a label')} onClick={(e) => { e.stopPropagation(); setLabels([r.i.id]); }}><Icon n="barcode" />{L('اطبع باركود', 'Print barcode')}</button></div>}</span></span></td>
              <td data-l={L('المادة الفعالة', 'Ingredient')} className="muted col-x">{r.i.generic}</td>
              <td data-l={L('المخزون', 'Stock')}><span className={'pill ' + (r.stock <= 0 ? 'r' : r.stock <= r.i.minStock ? 'a' : 'g')}><Qty v={r.stock} i={r.i} /></span>{r.exp > 0 && <> <span className="pill r" style={{ marginInlineStart: 6 }}>{L('منتهي', 'Expired')}: <Qty v={r.exp} i={r.i} /></span></>}</td>
              <td data-l={L('السعر', 'Price')}><Money v={r.i.price} />{usdRate && usdRate.rate > 0 && r.i.price > 0 && <div className="small muted item-usd" title={r.i.usd ? L('السعر مربوط بالدولار', 'Price follows the dollar') : L('تقريباً، على سعر الدولار اللي بالتطبيق', 'About this much at the app\'s dollar rate')}>{r.i.usd ? '' : '≈ '}<span className="num">${(Math.round((r.i.usd || r.i.price / usdRate.rate) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}</span></div>}{splits(r.i) > 0 && <div className="small muted">{L(...partWord(r.i.partName))} <Money v={partPrice(r.i)} /></div>}{r.i.officialPrice != null && r.i.price > r.i.officialPrice && <span className="pill r" title={L('أعلى من السعر الرسمي', 'Above official price')}>{L('فوق الرسمي', 'Above official')}</span>}</td>
              <td data-l={L('أقرب انتهاء', 'Next expiry')}>{r.next ? <span className={'pill ' + (daysUntil(r.next) <= s.expiryWarnDays ? 'a' : '')}><D v={r.next} /></span> : '—'}</td>
              <td className="col-x"><button className="btn sm ghost go3d" data-tour="item-3d" title={L('وين مكانو بالمحل 3D', 'Where it is in the 3D shop')} aria-label={L('وين مكانو بالمحل 3D', 'Where it is in the 3D shop')} onClick={(e) => { e.stopPropagation(); go('shop', 'item:' + r.i.id); }}>3D</button></td>
            </tr>))}</tbody></table>
        {!list.length && <Empty>{L('ما في أصناف هون', 'Nothing here')}</Empty>}
      </div>}
      </>}
      {prices && <PriceImportModal onClose={() => setPrices(false)} />}
      {dollar && <DollarModal onClose={() => setDollar(false)} />}
      {change && <PriceChangeModal only={change === true ? undefined : change} onClose={() => setChange(null)} />}
      {offer && <OfferModal o={null} only={offer} items={rows.map((r) => r.i)} onClose={() => setOffer(null)} />}
      {labels && <LabelsModal preset={labels} onClose={() => setLabels(null)} />}
      {edit && <ItemModal key={edit === 'new' ? 'new' : edit.id} item={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      {imp && <ImportModal onClose={() => setImp(false)} />}
    </>
  );
}

/** Make AI icons for every item that has no photo and no icon yet (runs in the background, one by one). */
function IconsButton({ items }: { items: Item[] }) {
  const { L, s } = useSettings();
  const [left, setLeft] = useState(iconQueue.left);
  useEffect(() => { const f = () => setLeft(iconQueue.left); iconQueue.listeners.add(f); return () => { iconQueue.listeners.delete(f); }; }, []);
  const missing = items.filter((i) => !i.image && !i.icon);
  if (left > 0) return <span className="pill"><span className="spin" /> {L('عم ارسم أيقونات', 'Drawing icons')} <span className="num">{left}</span></span>;
  if (!missing.length) return null;
  return <button className="btn" onClick={async () => { await applySampleIcons(); const still = (await db.items.toArray()).filter((i) => !i.image && !i.icon); if (still.length) queueIcons(still.map((i) => i.id), s.ai); }} title={L('أيقونات صغيرة بالذكاء الاصطناعي للأصناف اللي ما إلها صورة', 'Small AI icons for items without a picture')}><Icon n="spark" />{L('أيقونات AI', 'AI icons')} <span className="num muted">{missing.length}</span></button>;
}

function ItemModal({ item, onClose }: { item: Item | null; onClose: () => void }) {
  const { L, s } = useSettings();
  const [it, setIt] = useState<Item>(item || { id: uid(), name: '', price: 0, minStock: 5, rx: false, createdAt: Date.now() });
  const [qty, setQty] = useState(''); const [exp, setExp] = useState(''); const [cost, setCost] = useState('');
  const [adj, setAdj] = useState(NaN); const [recall, setRecall] = useState(false); const [ai, setAi] = useState(''); const [busy, setBusy] = useState(false); const [saving, once] = useOnce();
  const batches = useLiveQuery(() => (item ? db.batches.where('itemId').equals(item.id).toArray() : Promise.resolve([] as Batch[])), [item?.id]) || [];
  const refs = useLiveQuery(() => (item ? Promise.resolve([] as DrugRef[]) : db.drugref.toArray()), [item?.id]) || [];
  const [was] = useState(it), set = (p: Partial<Item>) => setIt((o) => ({ ...o, ...p })); // on what is there now: a photo or an icon arrives late
  const dirty = Object.keys({ ...was, ...it }).some((k) => was[k as keyof Item] !== it[k as keyof Item]);
  const usd = useLiveQuery(getRate, []);

  async function save() {
    if (!it.name.trim()) return;
    if (item && Number(it.price) !== item.price) audit('price', `${it.name}: ${item.price} → ${Number(it.price) || 0}`);
    const now: Item = { ...it, usd: it.usd && it.price > 0 ? it.usd : it.usd != null && usd && it.price > 0 ? it.price / usd.rate : undefined, price: Number(it.price) || 0, minStock: Number(it.minStock) || 0 };
    if (!item) await db.items.put(now);
    else { const edited = Object.fromEntries(Object.keys({ ...item, ...now }).filter((k) => !k.startsWith('_') && k !== 'updatedAt' && now[k as keyof Item] !== item[k as keyof Item]).map((k) => [k, now[k as keyof Item]])); // only what was changed here: a price set elsewhere while the window was open stays
      if (Object.keys(edited).length) await db.items.update(item.id, edited as Partial<Pick<Item, 'name'>>); }
    if (!it.image && !it.icon) queueIcons([it.id], s.ai);
    if (!item && readAmount(qty) > 0) await db.transaction('rw', [db.batches, db.moves], () => addBatch({ itemId: it.id, qty: readAmount(qty), expiry: exp || '9999-12-31', cost: readAmount(cost) || 0 }, 'opening'));
    onClose();
  }
  const { can } = useAuth();
  async function del() { if (confirm(L('حذف الصنف وكل دفعاته؟', 'Delete item and all its batches?'))) { await deleteItem(it.id); onClose(); } }
  async function aiFill() {
    setBusy(true);
    try {
      const out = parseJSON<Partial<Item>>(await aiChat(s.ai, 'You fill medicine catalogue fields. Return only JSON with keys: nameEn, generic, form, strength, category, company, rx (boolean: usually needs a prescription). Use Arabic for form and category. Leave a key out if unsure.', [{ role: 'user', text: `Medicine as typed in a Syrian pharmacy: "${it.name}" ${it.strength || ''}` }], { json: true }));
      setIt((p) => ({ ...p, ...Object.fromEntries(Object.entries(out).filter(([k, v]) => v !== '' && v != null && !(p as unknown as Record<string, unknown>)[k])) }));
    } catch (e) { setAi('⚠ ' + (e as Error).message); }
    setBusy(false);
  }
  async function aiAlt() {
    setBusy(true); setAi('');
    try {
      const [all, have] = [await db.items.toArray(), await usableMap()];
      const same = all.filter((x) => x.id !== it.id && it.generic && x.generic && x.generic.toLowerCase() === it.generic.toLowerCase()).map((x) => `${fullName(x)} (${(have.get(x.id) || 0) > 0 ? 'in stock' : 'none left'})`);
      const out = await aiChat(s.ai, `You help a pharmacist. Reply in ${s.lang === 'ar' ? 'Arabic' : s.lang}. Be concise. End with: "${SAFETY_NOTE_AR}"`,
        [{ role: 'user', text: `Medicine: ${it.name} (${it.generic || '?'} ${it.strength || ''} ${it.form || ''}). Items in my pharmacy with the same ingredient: ${same.join(', ') || 'none'}. My other items: ${all.slice(0, 300).map((x) => `${x.name}[${x.generic || ''}]`).join('; ')}.\nGive: 1) the usual adult dose and key warnings in 3 lines, 2) equivalent alternatives I have in stock, 3) common alternatives by ingredient if I have none.` }]);
      setAi(out);
    } catch (e) { setAi('⚠ ' + (e as Error).message); }
    setBusy(false);
  }

  return (
    <Modal side dirty={dirty} title={item ? it.name : L('صنف جديد', 'New item')} onClose={onClose} footer={<>{item && can('delete') && <button className="btn danger" onClick={del}><Icon n="trash" />{L('حذف', 'Delete')}</button>}<button className="btn" onClick={onClose}>{L('إلغاء', 'Cancel')}</button><button className="btn pri" disabled={saving} onClick={() => once(save)}>{L('حفظ', 'Save')}</button></>}>
      <div className="form">
        <Field label={L('الاسم التجاري', 'Trade name')}><input className="in" list="drugref-names" value={it.name} onChange={(e) => {
          const v = e.target.value; const r = !item ? refs.find((x) => (x.nameAr || x.name) === v) : undefined;
          set(r ? { name: v, nameEn: r.nameAr ? r.name : it.nameEn, strength: r.strength || it.strength, form: r.form || it.form, barcode: r.barcode || it.barcode, company: r.company || it.company, generic: r.generic || it.generic, price: r.price, officialPrice: r.price } : { name: v });
        }} autoFocus={!item && !isTouch} />
          {!item && <datalist id="drugref-names">{refs.slice(0, 400).map((r) => <option key={r.id} value={r.nameAr || r.name}>{[r.name, r.strength, r.price].filter(Boolean).join(' · ')}</option>)}</datalist>}</Field>
        <Field label={L('المادة الفعالة', 'Active ingredient')}><input className="in" dir="ltr" value={it.generic || ''} onChange={(e) => set({ generic: e.target.value })} />{it.generic && needsIngredient(it) && <span className="small muted">{L('هاد وصف مش مادة فعالة: اكتبي اسم المادة مشان الفحص الفوري والبدائل.', 'This is a description, not an ingredient: write the ingredient for the instant check and substitutes.')}</span>}</Field>
        <Field label={L('الشكل', 'Form')}><input className="in" value={it.form || ''} onChange={(e) => set({ form: e.target.value })} /></Field>
        <Field label={L('التركيز', 'Strength')}><input className="in" dir="ltr" value={it.strength || ''} onChange={(e) => set({ strength: e.target.value })} /></Field>
        <Field label={L('الشركة', 'Company')}><input className="in" value={it.company || ''} onChange={(e) => set({ company: e.target.value })} /></Field>
        <Field label={L('التصنيف', 'Category')}><input className="in" value={it.category || ''} onChange={(e) => set({ category: e.target.value })} /></Field>
        <Field label={L('الصورة', 'Picture')} wide><div className="row" style={{ gap: 10 }}>
          <ItemPic item={it} size={64} />
          <PhotoPick small onFile={async (f) => set({ image: await imageToDataURL(f, 320, 0.8) })} camLabel={L('صوّر', 'Camera')} pickLabel={L('من الصور', 'Gallery')} />
          <button type="button" className="btn sm" disabled={busy} onClick={async () => { setBusy(true); try { set({ icon: await makeIcon(it, s.ai) }); } catch (e) { alert((e as Error).message); } setBusy(false); }}><Icon n="spark" />{it.icon ? L('أيقونة AI جديدة', 'New AI icon') : L('ولّد أيقونة بالـ AI', 'Make an AI icon')}</button>
          {(it.image || it.icon) && <button type="button" className="btn sm ghost" onClick={() => set({ image: undefined, icon: undefined })}>{L('شيل الصورة', 'Remove picture')}</button>}
        </div><span className="small muted">{L('إذا ما في صورة أو ما تحمّلت، بتطلع أيقونة مرسومة بالذكاء الاصطناعي وعليها علامة AI.', 'With no photo (or one that fails to load) an AI-drawn icon is shown, marked AI.')}</span></Field>
        <Field label={L('الباركود', 'Barcode')}><input className="in" dir="ltr" value={it.barcode || ''} onChange={(e) => set({ barcode: e.target.value })} /><ItemBarcode code={it.barcode} small /></Field>
        <Field label={L('سعر المبيع', 'Sell price')}><AmountInput value={it.price} onValue={(n) => set({ price: n, ...(it.usd != null && usd ? { usd: n / usd.rate } : {}) })} />{it.officialPrice != null && <span className={'small ' + (it.price > it.officialPrice ? 'pill r' : 'muted')}>{L('الرسمي', 'Official')}: <Money v={it.officialPrice} /></span>}</Field>
        <Field label={L('حد الطلب (أقل كمية)', 'Reorder level')}><AmountInput int placeholder="0" value={it.minStock} onValue={(n) => set({ minStock: n })} /></Field>
        <Field label={L('مكانه بالرفوف', 'Shelf')}><select className="in" value={it.shelf || ''} onChange={(e) => set({ shelf: e.target.value })}><option value="">{L('تلقائي (حسب التصنيف)', 'Automatic (by category)')}</option>{SHELF_PLACES.map(([k, ar, en]) => <option key={k} value={k}>{L(ar, en)}</option>)}{it.shelf && !SHELF_PLACES.some((p) => p[0] === it.shelf) ? <option value={it.shelf}>{it.shelf}</option> : null}</select></Field>
        {usd && <div className="wide row" data-tour="item-usd" style={{ gap: 10, alignItems: 'center' }}>
          <label className="check"><input type="checkbox" checked={it.usd != null} disabled={it.usd == null && !(it.price > 0)} onChange={(e) => set({ usd: e.target.checked ? it.price / usd.rate : undefined })} />{L('السعر مربوط بالدولار', 'Price follows the dollar')}</label>
          {it.usd != null && <span className="row small" style={{ gap: 6 }}><AmountInput style={{ width: 90 }} value={Math.round(it.usd * 100) / 100} onValue={(n) => set({ usd: n, ...(n > 0 ? { price: liraOf(n, usd.rate, s.currency.decimals) } : {}) })} aria-label={L('السعر بالدولار', 'Price in dollars')} /> $ <span className="muted">{L('على سعر', 'at')} <span className="num">{usd.rate.toLocaleString('en-US')}</span></span></span>}
          <Help id="items.dollar" /></div>}
        <div className="wide card col" data-tour="item-parts" style={{ gap: 10, padding: 12 }}>
          <label className="check"><input type="checkbox" checked={splits(it) > 0} onChange={(e) => set(e.target.checked ? { parts: 2, partName: it.partName || 'strip' } : { parts: undefined, partRatio: undefined })} />{L('بينباع بالظرف كمان (مش بس علبة كاملة)', 'Also sold by the strip (not only full boxes)')}<Help id="items.parts" /></label>
          {splits(it) > 0 && <div className="form">
            <Field label={L('شو بتبيعي', 'What you sell')}><select className="in" value={it.partName || 'strip'} onChange={(e) => set({ partName: e.target.value as PartName })}>{PART_NAMES.map(([k, ar, en]) => <option key={k} value={k}>{L(ar, en)}</option>)}</select></Field>
            <Field label={L('كم وحدة بالعلبة', 'How many in a box')}><AmountInput int blank={2} value={it.parts || 2} onValue={(n) => set({ parts: Math.min(1000, Math.max(2, n)) })} /></Field>
            <Field label={L('سعر الوحدة', 'Price of one')}><AmountInput value={partPrice(it)} onValue={(n) => set({ partRatio: ratioFor(it.price, splits(it), n) })} /></Field>
            <span className="small muted wide">{L('السعر بينحسب لحالو من سعر العلبة، وفيكي تغيّريه. إذا تغيّر سعر العلبة بعدين، سعر الوحدة بيمشي معو.', 'Worked out from the box price; you can change it. When the box price changes later, this one follows.')}</span>
          </div>}
        </div>
        <label className="check"><input type="checkbox" checked={it.rx} onChange={(e) => set({ rx: e.target.checked })} />{L('يحتاج وصفة', 'Needs prescription')}</label>
        <label className="check" data-tour="item-notdrug"><input type="checkbox" checked={!!it.notDrug} onChange={(e) => set({ notDrug: e.target.checked })} />{L('مش دوا (تجميل، شامبو…): بلا مادة فعالة', 'Not a medicine (cosmetic, shampoo…): no active ingredient')}</label>
        <label className="check" data-tour="item-controlled"><input type="checkbox" checked={!!it.controlled} onChange={(e) => set({ controlled: e.target.checked, rx: e.target.checked || it.rx })} />{L('دوا مخدّر (ما بينباع إلا بوصفة مسجّلة)', 'Controlled drug (sold only with a recorded prescription)')}</label>
      </div>
      {item && <PinChips item={item} />}
      {item && <ShelfSpot item={it} />}
      <div className="row"><button className="btn sm" onClick={aiFill} disabled={busy || !it.name}><Icon n="spark" />{L('عبّي التفاصيل بالذكاء الاصطناعي', 'Fill details with AI')}</button><button className="btn sm" onClick={aiAlt} disabled={busy || !it.name}><Icon n="spark" />{L('البدائل والجرعة', 'Alternatives & dose')}</button>{busy && <span className="spin" />}</div>
      {ai && <div className="alert g small" style={{ whiteSpace: 'pre-wrap', fontWeight: 500 }}>{ai}</div>}

      {!item ? (
        <div className="form"><b className="wide">{L('الكمية الأولى (اختياري)', 'Opening stock (optional)')}</b>
          <Field label={L('الكمية', 'Qty')}><input className="in" inputMode="numeric" value={qty} onChange={(e) => setQty(typeAmount(e.target.value, qty))} /></Field>
          <Field label={L('تاريخ الانتهاء', 'Expiry')}><input className="in" type="date" value={exp} onChange={(e) => setExp(e.target.value)} /></Field>
          <Field label={L('سعر الكلفة', 'Unit cost')}><input className="in" inputMode="decimal" value={cost} onChange={(e) => setCost(typeAmount(e.target.value, cost))} /></Field>
        </div>
      ) : (
        <div className="col">
          <div className="spread"><h3>{L('الدفعات', 'Batches')}<Help id="items.batches" /></h3>{batches.some((b) => b.qty > 0 && daysUntil(b.expiry) < 0) && <button className="btn sm danger" disabled={saving} onClick={() => once(() => disposeExpired(it.id))}>{L('إتلاف المنتهي', 'Dispose expired')}</button>}</div>
          <table className="tbl"><thead><tr><th>{L('الانتهاء', 'Expiry')}</th><th>{L('الكمية', 'Qty')}</th>{can('profit') && <th>{L('الكلفة', 'Cost')}</th>}<th>{L('رقم الدفعة', 'Batch')}</th></tr></thead>
            <tbody>{batches.filter((b) => b.qty !== 0).sort((a, b) => a.expiry.localeCompare(b.expiry)).map((b) => <tr key={b.id}><td><span className={'pill ' + (daysUntil(b.expiry) < 0 ? 'r' : daysUntil(b.expiry) <= s.expiryWarnDays ? 'a' : '')}><D v={b.expiry === '9999-12-31' ? '—' : b.expiry} /></span></td><td><Qty v={b.qty} i={it} /></td>{can('profit') && <td><Money v={b.cost} /></td>}<td className="small muted">{b.batchNo}</td></tr>)}</tbody></table>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <Field label={L('تعديل جرد (+ أو −)', 'Stock count adjustment (+/−)')}><QtyInput value={adj} onValue={setAdj} i={it} width={110} /></Field>
            <button className="btn" disabled={saving} onClick={() => once(async () => { if (adj) { await adjustStock(it.id, adj, 'count'); setAdj(NaN); } })}>{L('تطبيق', 'Apply')}</button>
          </div>
          <div className="small muted">{L('لإضافة بضاعة جديدة مع تاريخ انتهاء استعمل "استلام بضاعة" من صفحة الموردين.', 'To add new stock with an expiry date, use "Receive stock" on the Suppliers page.')}</div>
          {(it.docId || it.priceDocId) && <div className="row" style={{ gap: 6 }}><DocLink id={it.docId} label={L('ملف الاستيراد', 'Import file')} /><DocLink id={it.priceDocId} label={L('نشرة السعر', 'Price list')} /></div>}
          <button className="btn sm ghost" style={{ alignSelf: 'flex-start' }} data-tour="item-recall" onClick={() => setRecall(true)}>{L('سحب دفعة (مين اشترى من دفعة معيّنة)', 'Batch recall (who bought a batch)')}</button>
          <Help id="items.recall" />
          {recall && <RecallModal item={it} onClose={() => setRecall(false)} />}
        </div>
      )}
    </Modal>
  );
}

interface ImpRow { name: string; nameEn?: string; generic?: string; barcode?: string; category?: string; form?: string; strength?: string; company?: string; price: number; qty: number; expiry: string; cost: number; rx?: boolean; image?: string; pick: boolean; existingId?: string }

const ITEM_PROMPT = 'You read a pharmacy stock list or product catalogue (any layout, Arabic or English). Return only JSON: {"pages": total pages if PDF, "rows": [{"name": trade name as printed, "nameEn": Latin name if also printed, "generic": active ingredient, "barcode": digits, "form": dosage form, "strength": strength or pack size, "company": manufacturer, "category": therapeutic category if printed, "price": public/consumer sell price as a number, "qty": quantity in stock as a number, "expiry": expiry date as YYYY-MM-DD (end of month if only month/year), "cost": purchase/pharmacist price per unit as a number}]}. Leave out anything not printed. Never invent rows.';

function ImportModal({ onClose }: { onClose: () => void }) {
  const docRef = useRef<string | undefined>(undefined);
  const { L, s } = useSettings();
  const [rows, setRows] = useState<ImpRow[] | null>(null);
  const [busy, once] = useOnce(); const [msg, setMsg] = useState(''); const [progress, setProgress] = useState('');
  const num = (v: unknown) => Number(String(v ?? '').replace(/[^\d.]/g, '')) || 0;

  async function withExisting(raw: Omit<ImpRow, 'pick' | 'existingId'>[]) {
    const items = await db.items.toArray();
    const n = (x?: string) => norm(x || '').replace(/\s+/g, ' ');
    setRows(raw.filter((r) => r.name).map((r) => {
      const ex = (r.barcode && items.find((i) => i.barcode === r.barcode)) || items.find((i) => n(i.name) === n(r.name) && (!r.strength || !i.strength || n(i.strength) === n(r.strength)));
      return { ...r, pick: true, existingId: ex?.id };
    }));
    setProgress('');
  }

  async function fromTable(f: File) {
    const t = await readTable(f);
    const cols = findColumns(t, norm, {
      name: ['name', 'trade', 'الاسم التجاري', 'اسم المادة', 'اسم الدواء', 'المستحضر', 'الصنف', 'الاسم', 'اسم'],
      generic: ['generic', 'المادة الفعالة', 'التركيب', 'scientific', 'العلمي'],
      barcode: ['barcode', 'باركود', 'gtin', 'ean'],
      category: ['category', 'التصنيف', 'الزمرة'], form: ['form', 'الشكل'], strength: ['strength', 'التركيز', 'العبوه', 'pack'],
      company: ['company', 'الشركة', 'manufacturer', 'المصنع'],
      price: ['للعموم', 'المستهلك', 'سعر المبيع', 'sell', 'public', 'price', 'السعر'],
      cost: ['cost', 'الكلفة', 'التكلفة', 'للصيدلي', 'الشراء', 'pharmacist'],
      qty: ['qty', 'quantity', 'الكمية', 'العدد', 'المخزون', 'stock'],
      expiry: ['expiry', 'exp', 'الانتهاء', 'الصلاحية', 'تاريخ'],
      rx: ['rx', 'وصفة', 'prescription'],
      image: ['image', 'img', 'photo', 'picture', 'صورة', 'الصورة', 'رابط الصورة'],
    });
    if (!cols || cols.idx.name < 0) throw new Error(L('ما لقيت عمود اسم الصنف بأول الجدول.', 'Could not find an item name column at the top of the table.'));
    const { header, idx } = cols;
    if (idx.cost === idx.price) idx.cost = -1;
    const g = (r: string[], k: string) => (idx[k] >= 0 ? (r[idx[k]] || '').trim() : '');
    await withExisting(t.slice(header + 1).map((r) => ({ image: /^(https?:|data:image)/i.test(g(r, 'image')) ? g(r, 'image') : undefined, name: g(r, 'name'), generic: g(r, 'generic') || undefined, barcode: g(r, 'barcode').replace(/\D/g, '') || undefined, category: g(r, 'category') || undefined, form: g(r, 'form') || undefined, strength: g(r, 'strength') || undefined, company: g(r, 'company') || undefined, price: num(g(r, 'price')), cost: num(g(r, 'cost')), qty: num(g(r, 'qty')), expiry: normDate(g(r, 'expiry')), rx: /^(1|yes|نعم|y|✓)$/i.test(g(r, 'rx')) })));
  }

  async function fromAI(f: File, kind: 'pdf' | 'image' | 'docx' | 'text') {
    if (s.ai.provider === 'none' || (s.ai.provider === 'ollama' && kind === 'pdf')) throw new Error(L('هالنوع من الملفات بيقراه الذكاء الاصطناعي، فلازم تحط Gemini أو Claude بالإعدادات.', 'This kind of file is read by the AI; set Gemini or Claude in Settings.'));
    const raw: Omit<ImpRow, 'pick' | 'existingId'>[] = [];
    const push = (out: { rows?: Record<string, unknown>[] }) => { for (const r of out.rows || []) raw.push({ name: String(r.name || ''), nameEn: r.nameEn ? String(r.nameEn) : undefined, generic: r.generic ? String(r.generic) : undefined, barcode: String(r.barcode || '').replace(/\D/g, '') || undefined, form: r.form ? String(r.form) : undefined, strength: r.strength ? String(r.strength) : undefined, company: r.company ? String(r.company) : undefined, category: r.category ? String(r.category) : undefined, price: num(r.price), cost: num(r.cost), qty: num(r.qty), expiry: normDate(String(r.expiry || '')) }); };
    if (kind === 'image') {
      setProgress(L('عم نقرأ الصورة…', 'Reading the photo…'));
      push(parseJSON(await aiChat(s.ai, ITEM_PROMPT, [{ role: 'user', text: 'Extract every product row in this photo.', image: await imageToDataURL(f, 2200, 0.85) }], { json: true })));
    } else if (kind === 'pdf') {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const dataUrl = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(f); });
      const m = new TextDecoder('latin1').decode(bytes).match(/\/Type\s*\/Page(?![a-zA-Z])/g); let pages = m ? m.length : 0;
      for (let a = 1; pages === 0 || a <= pages; a += 4) {
        const b = pages ? Math.min(pages, a + 3) : a + 3;
        setProgress(L(`عم نقرأ الصفحات ${a}–${b}${pages ? ` من ${pages}` : ''}… (${raw.length} صنف)`, `Reading pages ${a}–${b}${pages ? ` of ${pages}` : ''}… (${raw.length} rows)`));
        const out = parseJSON<{ pages?: number; rows?: Record<string, unknown>[] }>(await aiChat(s.ai, ITEM_PROMPT, [{ role: 'user', text: `Extract only the rows printed on pages ${a} to ${b}.`, file: dataUrl }], { json: true }));
        if (!pages && out.pages) pages = out.pages;
        push(out);
        if (!pages && (!(out.rows || []).length || a > 400)) break;
      }
    } else {
      const text = kind === 'docx' ? await readDocxText(await f.arrayBuffer()) : await f.text();
      const chunks = text.match(/[\s\S]{1,24000}/g) || [];
      for (let i = 0; i < chunks.length; i++) {
        setProgress(L(`عم نقرأ الملف (${i + 1}/${chunks.length})…`, `Reading the file (${i + 1}/${chunks.length})…`));
        push(parseJSON(await aiChat(s.ai, ITEM_PROMPT, [{ role: 'user', text: 'Extract every product row from this text:\n\n' + chunks[i] }], { json: true })));
      }
    }
    await withExisting(raw);
  }

  async function onFile(f: File) {
    setMsg(''); setRows(null);
    void saveDoc(f, 'import').then((id) => { docRef.current = id; }); // kept with every item made from it
    try {
      const k = fileKind(f);
      if (k === 'table') await fromTable(f); else await fromAI(f, k);
    } catch (e) { setProgress(''); setMsg('⚠ ' + (e as Error).message); }
  }

  async function doImport() {
    const pick = (rows || []).filter((r) => r.pick);
    let created = 0, stocked = 0;
    const needIcon: string[] = [];
    for (const r of pick) {
      let id = r.existingId;
      if (id && r.image) { const old = await db.items.get(id); if (old && !old.image) await db.items.update(id, { image: r.image }); }
      if (id && docRef.current) await db.items.update(id, { docId: docRef.current });
      if (!id) {
        id = uid(); created++;
        needIcon.push(id);
        await db.items.add({ id, image: r.image, name: r.name, nameEn: r.nameEn, generic: r.generic, barcode: r.barcode, category: r.category, form: r.form, strength: r.strength, company: r.company, price: r.price, minStock: 5, rx: !!r.rx, createdAt: Date.now(), docId: docRef.current });
      }
      if (r.qty > 0) { stocked++; await db.transaction('rw', [db.batches, db.moves], () => addBatch({ itemId: id!, qty: r.qty, expiry: r.expiry || '9999-12-31', cost: r.cost || 0 }, 'import')); }
    }
    await audit('import', `${created} new items, ${stocked} with stock`);
    queueIcons(needIcon, s.ai); // photos that fail to load fall back to these too
    setRows(null);
    setMsg(L(`تم: ${created} صنف جديد، و${stocked} صنف انضافلو مخزون.`, `Done: ${created} new items, ${stocked} items got stock.`));
  }

  return (
    <Modal dirty={!!rows} title={L('استيراد أصناف من ملف', 'Import items from a file')} onClose={onClose} footer={rows?.length ? <><button className="btn" onClick={() => setRows(null)}>{L('رجوع', 'Back')}</button><button className="btn pri" onClick={() => once(doImport)} disabled={busy || !rows.some((r) => r.pick)}>{L('استورد المختار', 'Import selected')} (<span className="num">{rows.filter((r) => r.pick).length}</span>)</button></> : undefined}>
      {!rows && <>
        <p className="muted" style={{ margin: 0, lineHeight: 1.8 }}>{L('ارفع أي ملف فيه أصناف: Excel، أو CSV، أو PDF، أو Word، أو صورة، أو نص. ملفات Excel وCSV بتنقرأ مباشرة (أسماء الأعمدة بالعربي أو الإنكليزي، متل الاسم، الباركود، السعر، الكمية، الانتهاء). باقي الأنواع بيقراها الذكاء الاصطناعي. قبل الاستيراد بتشوف كل شي وبتختار.', 'Upload any file with items: Excel, CSV, PDF, Word, a photo or text. Excel/CSV are read directly (Arabic or English column names such as name, barcode, price, quantity, expiry); other types are read by the AI. You review everything before importing.')}</p>
        {!progress && <input type="file" accept={ANY_FILE_ACCEPT} onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />}
        {progress && <div className="alert g row"><span className="spin" />{progress}</div>}
      </>}
      {msg && <div className={'alert ' + (msg.startsWith('⚠') ? 'r' : 'g')}>{msg}</div>}
      {rows && (rows.length ? <>
        <div className="small"><span className="num">{rows.length}</span> {L('سطر', 'rows')} · {L('جديد', 'new')} <span className="num">{rows.filter((r) => !r.existingId).length}</span> · {L('موجود عندك', 'already in catalogue')} <span className="num">{rows.filter((r) => r.existingId).length}</span></div>
        <div className="scroll" style={{ maxHeight: 380 }}><table className="tbl"><thead><tr><th><input type="checkbox" checked={rows.every((r) => r.pick)} onChange={(e) => setRows(rows.map((r) => ({ ...r, pick: e.target.checked })))} aria-label={L('الكل', 'All')} /></th><th>{L('الصنف', 'Item')}</th><th>{L('السعر', 'Price')}</th><th>{L('الكمية', 'Qty')}</th><th>{L('الانتهاء', 'Expiry')}</th></tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}><td><input type="checkbox" checked={r.pick} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, pick: e.target.checked } : x)))} aria-label={r.name} /></td><td>{r.name} <span className="small muted">{r.strength}</span>{r.existingId && <span className="pill">{L('موجود', 'exists')}</span>}</td><td>{r.price ? <Money v={r.price} /> : '—'}</td><td><span className="num">{r.qty || '—'}</span></td><td><span className="num small">{r.expiry || '—'}</span></td></tr>)}</tbody></table></div>
        <div className="small muted">{L('الصنف الموجود ما بيتكرر: إذا السطر فيه كمية، بتنضاف دفعة جديدة على الصنف الموجود. راجع الأسعار والتواريخ، خصوصاً إذا الملف انقرأ بالذكاء الاصطناعي.', 'Existing items are not duplicated: a row with a quantity adds a new batch to it. Check prices and dates, especially when the AI read the file.')}</div>
      </> : <div className="alert">{L('ما لقينا أصناف بالملف.', 'No items found in the file.')}</div>)}
    </Modal>
  );
}

/** Batch recall: a batch number is withdrawn (by the ministry or the company) → which customers bought from that batch, with a WhatsApp message each. */
function RecallModal({ item, onClose }: { item: Item; onClose: () => void }) {
  const { L, s } = useSettings();
  const batches = useLiveQuery(() => db.batches.where('itemId').equals(item.id).toArray(), [item.id]) || [];
  const [bid, setBid] = useState('');
  const res = useLiveQuery(async () => {
    if (!bid) return null;
    const moves = (await db.moves.where('batchId').equals(bid).toArray()).filter((m) => m.ref.startsWith('sale:') && m.delta < 0);
    const sales = (await db.sales.bulkGet([...new Set(moves.map((m) => m.ref.slice(5)))])).filter((x) => x && !x.returned);
    const cs = await db.customers.toArray();
    const people = new Map<string, { name: string; phone?: string; qty: number; last: number }>(); let anon = 0;
    for (const sale of sales) {
      const q = moves.filter((m) => m.ref === 'sale:' + sale!.id).reduce((a, m) => a - m.delta, 0);
      const c = cs.find((x) => x.id === sale!.customerId);
      if (!c) { anon += q; continue; }
      const p = people.get(c.id) || { name: c.name, phone: c.phone, qty: 0, last: 0 }; p.qty += q; p.last = Math.max(p.last, sale!.at); people.set(c.id, p);
    }
    return { people: [...people.values()], anon, left: batches.find((b) => b.id === bid)?.qty || 0 };
  }, [bid, batches.length]);
  const b = batches.find((x) => x.id === bid);
  const msg = (name: string) => L(`مرحبا ${name}، معك ${s.pharmacyName}. الدوا ${fullName(item)} اللي اشتريتو من عنا (دفعة ${b?.batchNo || b?.expiry || ''}) انسحب من السوق. لا تستعملو، ورجّعو عالصيدلية ومنبدّلك ياه.`, `Hello ${name}, this is ${s.pharmacyName}. The ${fullName(item)} you bought from us (batch ${b?.batchNo || b?.expiry || ''}) has been recalled. Please do not use it and bring it back for a replacement.`);
  return (
    <Modal title={L('سحب دفعة', 'Batch recall') + ' · ' + fullName(item)} onClose={onClose}>
      <Field label={L('الدفعة', 'Batch')}><select className="in" value={bid} onChange={(e) => setBid(e.target.value)}><option value="">—</option>{batches.sort((a, x) => a.expiry.localeCompare(x.expiry)).map((x) => <option key={x.id} value={x.id}>{(x.batchNo || L('بلا رقم', 'no number'))} · {x.expiry} · {L('باقي', 'left')} {qtyText(x.qty, item, L)}</option>)}</select></Field>
      {res && <div className="col" style={{ gap: 8 }}>
        <div className="small">{L('باقي من هالدفعة بالصيدلية:', 'Still in the pharmacy:')} <b><Qty v={res.left} i={item} /></b>{res.left > 0 && <> · {L('وقّفي بيعها ورجّعيها للمستودع من "تبديلات ومرتجعات".', 'Stop selling it and return it from "Exchanges & returns".')}</>}</div>
        {res.people.map((p, i) => <div key={i} className="spread small" style={{ gap: 8 }}>
          <span>{p.name} · <Qty v={p.qty} i={item} />{splits(item) ? '' : ' ' + L('علبة', 'packs')} · <span className="num">{new Date(p.last).toLocaleDateString('en-GB')}</span></span>
          {p.phone ? <a className="btn sm pri" target="_blank" rel="noreferrer" href={`https://wa.me/${p.phone.replace(/[^\d]/g, '').replace(/^0/, '963')}?text=${encodeURIComponent(msg(p.name))}`}>{L('بلّغيه واتساب', 'Tell on WhatsApp')}</a> : <span className="muted">{L('ما في رقم', 'No phone')}</span>}
        </div>)}
        {!res.people.length && <Empty>{L('ما في زبائن مسجّلين اشتروا من هالدفعة.', 'No registered customers bought from this batch.')}</Empty>}
        {res.anon > 0 && <div className="small muted">{L('وكمان انباع منها لزباين بدون اسم:', 'Also sold to unnamed customers:')} <Qty v={res.anon} i={item} /></div>}
      </div>}
    </Modal>
  );
}
