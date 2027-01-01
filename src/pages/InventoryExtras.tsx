import { differ } from '../parts';
import { saveDoc } from '../docs';
import { DocLink } from '../components/DocLink';
// Offers, official price list import, full stock count and label printing (Medicines page tabs/tools).
import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { db, uid, audit, saveDrugRefs, applyPriceList, applyCount, stockMap, getCurrentUser, type Offer, type Item } from '../db';
import { useAuth } from '../auth';
import { useSettings } from '../settings';
import { Help } from '../components/Help';
import { Empty, Field, Icon, Modal, Money, AmountInput, Qty, QtyInput, useOnce } from '../components/ui';
import { code128Svg, makeInternalBarcode } from '../components/barcode';
import { BarcodeScanner } from '../components/Scanner';
import { fmtDate, fullName, norm, today, isTouch, imageToDataURL } from '../util';
import { readTable, findColumns, fileKind, readDocxText, ANY_FILE_ACCEPT } from '../tables';
import { aiChat, parseJSON } from '../ai';

// ---------------- Offers ----------------
export function OffersTab() {
  const { L } = useSettings();
  const offers = useLiveQuery(() => db.offers.toArray(), []) || [];
  const items = useLiveQuery(() => db.items.toArray(), []) || [];
  const [edit, setEdit] = useState<Offer | 'new' | null>(null);
  const describe = (o: Offer) => o.type === 'bxgy' ? L(`اشتري ${o.buy} وخود ${o.free} مجاناً`, `Buy ${o.buy}, get ${o.free} free`) : L(`خصم ${o.pct}%`, `${o.pct}% off`);
  return (
    <div className="card col">
      <div className="spread"><h2>{L('العروض', 'Offers')}<Help id="items.offers" /></h2><button className="btn pri sm" onClick={() => setEdit('new')}><Icon n="plus" />{L('عرض جديد', 'New offer')}</button></div>
      <div className="small muted">{L('العروض بتنطبق لحالها بالبيع. لكل صنف بيتطبّق أحسن عرض. وخصم الزبون الدائم بينحط من صفحة الزبون.', 'Offers apply automatically at the till; the best one per item wins. Permanent customer discounts are set on the customer.')}</div>
      {offers.map((o) => (
        <div key={o.id} className="spread" style={{ borderBottom: '1px solid var(--line)', paddingBottom: 8, cursor: 'pointer' }} onClick={() => setEdit(o)}>
          <div className="col" style={{ gap: 2 }}><b>{o.name}</b><span className="small muted">{describe(o)} · {o.category ? `${L('تصنيف', 'Category')}: ${o.category}` : o.itemIds.map((id) => items.find((i) => i.id === id)?.name).filter(Boolean).join('، ')}{(o.from || o.to) && <> · <span className="num">{o.from || '…'} → {o.to || '…'}</span></>}</span></div>
          <span className={'pill ' + (o.active ? 'g' : '')}>{o.active ? L('فعّال', 'Active') : L('متوقف', 'Off')}</span>
        </div>))}
      {!offers.length && <Empty>{L('ما في عروض', 'No offers yet')}</Empty>}
      {edit && <OfferModal o={edit === 'new' ? null : edit} items={items} onClose={() => setEdit(null)} />}
    </div>
  );
}

export function OfferModal({ o, items, only, onClose }: { o: Offer | null; items: Item[]; /** a new offer on these */ only?: { name: string; ids: string[] }; onClose: () => void }) {
  const { L } = useSettings();
  const [v, setV] = useState<Offer>(o || { id: uid(), name: only ? `${L('عرض', 'Offer')} ${only.name}` : '', type: only ? 'pct' : 'bxgy', itemIds: only?.ids || [], buy: 2, free: 1, pct: 10, active: true, createdAt: Date.now() });
  const [pick, setPick] = useState('');
  const set = (p: Partial<Offer>) => setV({ ...v, ...p });
  const cats = [...new Set(items.map((i) => i.category).filter(Boolean))] as string[];
  return (
    <Modal title={o ? v.name : L('عرض جديد', 'New offer')} onClose={onClose} footer={<>{o && <button className="btn danger" onClick={async () => { await db.offers.delete(v.id); onClose(); }}>{L('حذف', 'Delete')}</button>}<button className="btn pri" disabled={!v.name.trim() || (!v.itemIds.length && !v.category)} onClick={async () => { await db.offers.put(v); onClose(); }}>{L('حفظ', 'Save')}</button></>}>
      <div className="form">
        <Field label={L('اسم العرض', 'Offer name')}><input className="in" value={v.name} onChange={(e) => set({ name: e.target.value })} placeholder={L('مثلاً: عرض الشتاء على فيتامين C', 'e.g. Winter vitamin C deal')} /></Field>
        <Field label={L('النوع', 'Type')}><select className="in" value={v.type} onChange={(e) => set({ type: e.target.value as Offer['type'] })}><option value="bxgy">{L('اشتري وخود مجاناً', 'Buy X get Y free')}</option><option value="pct">{L('خصم نسبة', 'Percent off')}</option></select></Field>
        {v.type === 'bxgy' ? <>
          <Field label={L('اشتري', 'Buy')}><AmountInput int value={v.buy || 0} onValue={(n) => set({ buy: n })} /></Field>
          <Field label={L('مجاناً', 'Free')}><AmountInput int value={v.free || 0} onValue={(n) => set({ free: n })} /></Field>
        </> : <Field label={L('النسبة %', 'Percent %')}><AmountInput value={v.pct || 0} onValue={(n) => set({ pct: n })} /></Field>}
        <Field label={L('من تاريخ', 'From')}><input className="in" type="date" value={v.from || ''} onChange={(e) => set({ from: e.target.value || undefined })} /></Field>
        <Field label={L('لتاريخ', 'To')}><input className="in" type="date" value={v.to || ''} onChange={(e) => set({ to: e.target.value || undefined })} /></Field>
        <Field label={L('على تصنيف كامل (اختياري)', 'Whole category (optional)')}><select className="in" value={v.category || ''} onChange={(e) => set({ category: e.target.value || undefined })}><option value="">—</option>{cats.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <label className="check"><input type="checkbox" checked={v.active} onChange={(e) => set({ active: e.target.checked })} />{L('فعّال', 'Active')}</label>
      </div>
      <div className="col">
        <b className="small">{L('الأصناف', 'Items')}</b>
        <div className="chips">{v.itemIds.map((id) => <button key={id} className="chip" onClick={() => set({ itemIds: v.itemIds.filter((x) => x !== id) })}>{items.find((i) => i.id === id)?.name} ✕</button>)}</div>
        <select className="in" value={pick} onChange={(e) => { if (e.target.value) set({ itemIds: [...new Set([...v.itemIds, e.target.value])] }); setPick(''); }} aria-label={L('أضف صنف', 'Add item')}><option value="">{L('+ أضف صنف', '+ Add item')}</option>{items.map((i) => <option key={i.id} value={i.id}>{i.name} {i.strength}</option>)}</select>
      </div>
    </Modal>
  );
}

// ---------------- Official price list ----------------
interface PRow { itemId: string; name: string; current: number; official: number; setPrice: boolean }

interface RawPrice { name: string; nameAr?: string; strength?: string; form?: string; barcode?: string; price: number; pharmacistPrice?: number; company?: string }

/** Match price-list rows to items: barcode, then exact name, then name + strength inside a longer row name. */
function matchPrices(raw: RawPrice[], items: Item[]) {
  const out: PRow[] = [], miss: RawPrice[] = [], seen = new Set<string>();
  const strip = (x: string) => norm(x).replace(/[^\p{L}\p{N}.]+/gu, ' ').trim();
  for (const r of raw) {
    if (!r.name || !r.price) continue;
    const names = [r.name, r.nameAr].filter(Boolean) as string[];
    const rn = strip(names.join(' ') + ' ' + (r.strength || ''));
    const it = (r.barcode && items.find((i) => i.barcode && i.barcode === r.barcode))
      || items.find((i) => names.some((n) => strip(i.name) === strip(n) || (i.nameEn && strip(i.nameEn) === strip(n))))
      || items.find((i) => { const n = strip(i.name), en = i.nameEn ? strip(i.nameEn) : ''; const st = i.strength ? strip(i.strength) : ''; return ((n.length > 2 && rn.includes(n)) || (en.length > 2 && rn.includes(en))) && (!st || rn.includes(st)); });
    if (it && !seen.has(it.id)) { seen.add(it.id); out.push({ itemId: it.id, name: fullName(it), current: it.price, official: r.price, setPrice: it.price !== r.price }); }
    else if (!it) miss.push(r);
  }
  return { out, miss };
}

/** Page count straight from the PDF bytes (works for most PDFs); 0 when unknown. */
function pdfPages(bytes: Uint8Array) {
  const txt = new TextDecoder('latin1').decode(bytes);
  const m = txt.match(/\/Type\s*\/Page(?![a-zA-Z])/g);
  return m ? m.length : 0;
}

const num = (v: unknown) => Number(String(v ?? '').replace(/[^\d.]/g, '')) || 0;
const PRICE_PROMPT = 'You extract a medicine price list (from the Syrian Ministry of Health, a warehouse or a manufacturer). Return only JSON: {"pages": total number of pages if this is a PDF, "company": manufacturer name if printed, "rows": [{"name": trade name as printed (Latin if printed in Latin), "nameAr": Arabic trade name if also printed, "strength": strength or pack size (e.g. "500mg", "30 tablets", "50 ML"), "form": dosage form (tablet, syrup, cream…), "barcode": barcode digits if printed, "price": the PUBLIC / consumer price as a plain number (columns like "سعر للعموم", "سعر المستهلك", "public price"), "pharmacistPrice": pharmacist / wholesale price as a plain number if printed}]}. Never use the pharmacist price as "price". Skip headers, totals, descriptions and empty rows. Never invent rows; if a value is missing leave it out.';

export function PriceImportModal({ onClose }: { onClose: () => void }) {
  const { L, s } = useSettings();
  const [rows, setRows] = useState<PRow[] | null>(null); const [unmatched, setUnmatched] = useState<(RawPrice & { pick?: boolean })[]>([]); const [done, setDone] = useState('');
  const [progress, setProgress] = useState(''); const stop = useRef(false); const source = useRef(''); const docRef = useRef<string | undefined>(undefined);
  const [saved, setSaved] = useState(0); const [busy, once] = useOnce();
  const aiOk = s.ai.provider !== 'none' && s.ai.provider !== 'ollama';

  async function finish(raw: RawPrice[]) {
    if (raw.length) setSaved(await saveDrugRefs(raw.map((r) => ({ ...r, price: num(r.price) })), source.current || 'list', docRef.current));
    const { out, miss } = matchPrices(raw, await db.items.toArray());
    setRows(out); setUnmatched(miss.map((m) => ({ ...m, pick: false }))); setProgress('');
    if (!raw.length) setDone(L('ما قدرنا نقرأ أسعار من الملف.', 'No prices could be read from the file.'));
  }

  async function onTable(f: File) {
    let t: string[][];
    try { t = await readTable(f); } catch (e) { setDone('⚠ ' + (e as Error).message); return; }
    const cols = findColumns(t, norm, {
      name: ['name', 'trade', 'اسم المادة', 'اسم الدواء', 'المستحضر', 'الاسم', 'اسم'],
      barcode: ['barcode', 'باركود', 'gtin', 'ean'],
      pub: ['للعموم', 'المستهلك', 'consumer', 'public', 'retail'],
      pharm: ['للصيدلي', 'الصيدلي', 'pharmacist', 'wholesale'],
      price: ['price', 'السعر', 'سعر'],
      form: ['form', 'الشكل'],
      strength: ['strength', 'التركيز', 'العبوه', 'pack'],
    });
    if (!cols || cols.idx.name < 0) { setDone(L('ما لقيت عمود اسم الدواء بأول الجدول.', 'Could not find a medicine name column at the top of the table.')); return; }
    const { header, idx } = cols;
    // the public price wins; a generic "price" column only if it is not the pharmacist one
    const iPrice = idx.pub >= 0 ? idx.pub : idx.price >= 0 && idx.price !== idx.pharm ? idx.price : -1;
    if (iPrice < 0) { setDone(L('ما لقيت عمود سعر المستهلك (للعموم).', 'Could not find the consumer (public) price column.')); return; }
    const g = (r: string[], i: number) => (i >= 0 ? r[i] || '' : '');
    finish(t.slice(header + 1).map((r) => ({ name: g(r, idx.name), barcode: g(r, idx.barcode).replace(/\D/g, ''), price: num(g(r, iPrice)), pharmacistPrice: num(g(r, idx.pharm)) || undefined, form: g(r, idx.form) || undefined, strength: g(r, idx.strength) || undefined })));
  }

  async function onPDF(f: File) {
    if (!aiOk) { setDone(L('قراءة PDF بدها Gemini أو Claude بالإعدادات. أو احفظ النشرة Excel أو CSV.', 'Reading a PDF needs Gemini or Claude in Settings, or save the list as Excel/CSV.')); return; }
    if (f.size > 18 * 1024 * 1024) { setDone(L('الملف أكبر من ١٨ ميغا. قسّمو لملفات أصغر.', 'The file is over 18 MB; split it into smaller files.')); return; }
    const bytes = new Uint8Array(await f.arrayBuffer());
    const dataUrl = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(f); });
    let pages = pdfPages(bytes);
    stop.current = false; setDone(''); setRows(null);
    const raw: RawPrice[] = [];
    try {
      const step = 4;
      for (let a = 1; pages === 0 || a <= pages; a += step) {
        if (stop.current) break;
        const b = pages ? Math.min(pages, a + step - 1) : a + step - 1;
        setProgress(L(`عم نقرأ الصفحات ${a}–${b}${pages ? ` من ${pages}` : ''}… (لقينا ${raw.length} صنف لهلق)`, `Reading pages ${a}–${b}${pages ? ` of ${pages}` : ''}… (${raw.length} rows so far)`));
        const out = parseJSON<{ pages?: number; company?: string; rows?: RawPrice[] }>(await aiChat(s.ai, PRICE_PROMPT, [{ role: 'user', text: `Extract only the rows printed on pages ${a} to ${b}.`, file: dataUrl }], { json: true }));
        if (!pages && out.pages) pages = out.pages;
        for (const r of out.rows || []) raw.push({ ...r, company: r.company || out.company, price: num(r.price), pharmacistPrice: num(r.pharmacistPrice) || undefined, barcode: String(r.barcode || '').replace(/\D/g, '') || undefined });
        if (!pages && (!(out.rows || []).length || a > 400)) break;
      }
      finish(raw);
    } catch (e) { setProgress(''); setDone('⚠ ' + (e as Error).message + (raw.length ? L(` (انقرأ ${raw.length} صنف قبل الخطأ)`, ` (${raw.length} rows read before the error)`) : '')); if (raw.length) finish(raw); }
  }

  async function onImages(fs: File[]) {
    if (!aiOk && s.ai.provider !== 'ollama') { setDone(L('قراءة الصور بدها ذكاء اصطناعي بالإعدادات.', 'Reading photos needs an AI provider in Settings.')); return; }
    stop.current = false; setDone(''); setRows(null);
    const raw: RawPrice[] = [];
    try {
      for (let i = 0; i < fs.length; i++) {
        if (stop.current) break;
        setProgress(L(`عم نقرأ الصورة ${i + 1} من ${fs.length}… (لقينا ${raw.length} صنف لهلق)`, `Reading photo ${i + 1} of ${fs.length}… (${raw.length} rows so far)`));
        const img = await imageToDataURL(fs[i], 2200, 0.85);
        const out = parseJSON<{ company?: string; rows?: RawPrice[] }>(await aiChat(s.ai, PRICE_PROMPT, [{ role: 'user', text: 'Extract every row in this photo of a price list.', image: img }], { json: true }));
        for (const r of out.rows || []) raw.push({ ...r, company: r.company || out.company, price: num(r.price), pharmacistPrice: num(r.pharmacistPrice) || undefined, barcode: String(r.barcode || '').replace(/\D/g, '') || undefined });
      }
      finish(raw);
    } catch (e) { setProgress(''); setDone('⚠ ' + (e as Error).message); if (raw.length) finish(raw); }
  }

  async function onText(f: File, docx: boolean) {
    if (!aiOk && s.ai.provider !== 'ollama') { setDone(L('هالنوع من الملفات بيقراه الذكاء الاصطناعي، فلازم تحطو بالإعدادات.', 'This kind of file is read by the AI; set it up in Settings.')); return; }
    stop.current = false; setDone(''); setRows(null);
    const raw: RawPrice[] = [];
    try {
      const text = docx ? await readDocxText(await f.arrayBuffer()) : await f.text();
      const chunks = text.match(/[\s\S]{1,24000}/g) || [];
      for (let i = 0; i < chunks.length && !stop.current; i++) {
        setProgress(L(`عم نقرأ الملف (${i + 1}/${chunks.length})… (لقينا ${raw.length} صنف)`, `Reading the file (${i + 1}/${chunks.length})… (${raw.length} rows)`));
        const out = parseJSON<{ company?: string; rows?: RawPrice[] }>(await aiChat(s.ai, PRICE_PROMPT, [{ role: 'user', text: 'Extract every row from this price list text:\n\n' + chunks[i] }], { json: true }));
        for (const r of out.rows || []) raw.push({ ...r, company: r.company || out.company, price: num(r.price), pharmacistPrice: num(r.pharmacistPrice) || undefined, barcode: String(r.barcode || '').replace(/\D/g, '') || undefined });
      }
      finish(raw);
    } catch (e) { setProgress(''); setDone('⚠ ' + (e as Error).message); if (raw.length) finish(raw); }
  }

  function onFiles(list: FileList) {
    const fs = [...list];
    void Promise.all(fs.map((f) => saveDoc(f, 'prices'))).then((ids) => { docRef.current = ids.find(Boolean); });
    source.current = fs.map((f) => f.name).join(', ').slice(0, 80);
    const imgs = fs.filter((f) => fileKind(f) === 'image');
    if (imgs.length) return onImages(imgs);
    const f = fs[0], k = fileKind(f);
    if (k === 'pdf') return onPDF(f);
    if (k === 'docx' || k === 'text') return onText(f, k === 'docx');
    return onTable(f);
  }

  async function addNew() {
    const pick = unmatched.filter((u) => u.pick);
    await db.transaction('rw', db.items, async () => {
      for (const u of pick) await db.items.add({ id: uid(), name: u.nameAr || u.name, nameEn: u.nameAr ? u.name : undefined, strength: u.strength, form: u.form, barcode: u.barcode, company: u.company, price: u.price, officialPrice: u.price, minStock: 5, rx: false, createdAt: Date.now() });
    });
    await audit('price-import', `${pick.length} new items from price list`);
    setUnmatched(unmatched.filter((u) => !u.pick));
    setDone(L(`انضاف ${pick.length} صنف جديد. المخزون صفر لحد ما تستلم بضاعة.`, `${pick.length} new items added, with zero stock until you receive goods.`));
  }

  const changes = rows?.filter((r) => r.setPrice).length || 0;
  return (
    <Modal dirty={!!rows} title={L('نشرة الأسعار', 'Price list')} onClose={onClose} footer={rows && rows.length ? <><button className="btn" onClick={onClose}>{L('إغلاق', 'Close')}</button><button className="btn pri" disabled={busy} onClick={() => once(async () => { await applyPriceList(rows, docRef.current); setDone(L(`تم. انحفظ السعر الرسمي لـ ${rows.length} صنف، وتغيّر سعر ${changes}.`, `Done: official price saved for ${rows.length} items, ${changes} prices changed.`)); setRows([]); })}>{L('طبّق الأسعار', 'Apply prices')}</button></> : undefined}>
      {!rows && <>
        <p className="muted" style={{ margin: 0, lineHeight: 1.8 }}>{L('ارفع النشرة بأي شكل: Excel ‏(xlsx)، أو CSV، أو PDF، أو Word، أو صور (فيك تختاري كذا صورة مع بعض). ملفات Excel وCSV بتنقرأ مباشرة، والباقي بيقراه الذكاء الاصطناعي. كل أصناف النشرة بتنحفظ كمان بـ "دليل الأدوية"، حتى اللي مش عندك.', 'Upload the list in any form: Excel (xlsx), CSV, PDF or photos (several at once). Excel and CSV are read directly; PDF and photos are read by the AI (Gemini or Claude). Matching uses barcode, then name and strength.')}</p>
        {!progress && <input type="file" multiple accept={ANY_FILE_ACCEPT} onChange={(e) => e.target.files?.length && onFiles(e.target.files)} />}
        {progress && <div className="alert g row"><span className="spin" /><span style={{ flex: 1 }}>{progress}</span><button className="btn sm" onClick={() => { stop.current = true; }}>{L('وقّف وطابق اللي انقرأ', 'Stop and match what was read')}</button></div>}
      </>}
      {done && <div className="alert g">{done}</div>}
      {rows && <>
        {saved > 0 && <div className="alert g small">{L('انحفظ بدليل الأدوية', 'Saved to the drug reference')}: <span className="num">{saved}</span> {L('صنف', 'items')}</div>}
        <div className="small">{L('موجود عندك', 'In your catalogue')}: <span className="num">{rows.length}</span> · {L('جديد', 'New')}: <span className="num">{unmatched.length}</span></div>
        {rows.length > 0 && <>
          <div className="small muted">{L('راجع المطابقة قبل ما تطبّق، خصوصاً من PDF أو صور.', 'Check the matches before applying, especially from PDF or photos.')}</div>
          <div className="scroll" style={{ maxHeight: 300 }}><table className="tbl"><thead><tr><th></th><th>{L('الصنف', 'Item')}</th><th>{L('سعرك', 'Yours')}</th><th>{L('النشرة', 'List')}</th></tr></thead>
            <tbody>{rows.map((r, i) => <tr key={r.itemId}><td><input type="checkbox" checked={r.setPrice} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, setPrice: e.target.checked } : x)))} aria-label={L('غيّر السعر', 'Change price')} /></td><td>{r.name}</td><td><span className={r.current > r.official ? 'pill r' : ''}><Money v={r.current} /></span></td><td><Money v={r.official} /></td></tr>)}</tbody></table></div>
          <div className="small muted">{L('المعلّم بيتغيّر سعره لسعر النشرة. الكل بينحفظلو السعر الرسمي، وبيطلع تنبيه إذا سعرك أعلى منه.', 'Ticked rows get the list price. All rows store it as official, and you are warned when yours is higher.')}</div>
        </>}
        {unmatched.length > 0 && <div className="col">
          <div className="spread"><b>{L('أصناف بالنشرة مش موجودة عندك', 'Items in the list you do not have')}</b><button className="btn sm ghost" onClick={() => setUnmatched(unmatched.map((u) => ({ ...u, pick: !unmatched.every((x) => x.pick) })))}>{L('اختار الكل', 'Select all')}</button></div>
          <div className="scroll" style={{ maxHeight: 260 }}><table className="tbl"><thead><tr><th></th><th>{L('الاسم', 'Name')}</th><th>{L('العبوة', 'Pack')}</th><th>{L('للعموم', 'Public')}</th><th>{L('للصيدلي', 'Pharmacist')}</th></tr></thead>
            <tbody>{unmatched.map((u, i) => <tr key={i}><td><input type="checkbox" checked={!!u.pick} onChange={(e) => setUnmatched(unmatched.map((x, k) => (k === i ? { ...x, pick: e.target.checked } : x)))} aria-label={L('أضف', 'Add')} /></td><td>{u.name}{u.nameAr && <div className="small muted">{u.nameAr}</div>}</td><td className="small">{[u.form, u.strength].filter(Boolean).join(' ')}</td><td><Money v={u.price} /></td><td>{u.pharmacistPrice ? <Money v={u.pharmacistPrice} /> : '—'}</td></tr>)}</tbody></table></div>
          <button className="btn" style={{ alignSelf: 'flex-start' }} disabled={busy || !unmatched.some((u) => u.pick)} onClick={() => once(addNew)}><Icon n="plus" />{L('ضيف المختار كأصناف جديدة', 'Add selected as new items')}</button>
        </div>}
      </>}
    </Modal>
  );
}

// ---------------- Stock count ----------------
/** `only`: count just these (one of her groups); `items` stays the whole list for barcodes of a count already open. */
export function CountTab({ only }: { only?: { name: string; ids: string[] } }) {
  const { L } = useSettings();
  const open = useLiveQuery(() => db.counts.where('status').equals('open').first().then((x) => x ?? null), []);
  const past = useLiveQuery(() => db.counts.where('status').equals('applied').filter((c) => !c.id.startsWith('daily-')).reverse().sortBy('at'), []) || [];
  const items = useLiveQuery(() => db.items.toArray(), []) || [];
  const [q, setQ] = useState(''); const [scan, setScan] = useState(false); const [onlyDiff, setOnlyDiff] = useState(false); const [busy, once] = useOnce();
  const qtyRef = useRef<HTMLInputElement>(null);
  const [cur, setCur] = useState<string | null>(null); const [qty, setQty] = useState(NaN); const byId = new Map(items.map((i) => [i.id, i]));
  async function start(ids?: string[]) {
    const sm = await stockMap(); // everything on the shelf is counted, expired boxes too
    await db.counts.add({ id: uid(), at: Date.now(), userId: getCurrentUser(), status: 'open', lines: items.filter((i) => !ids || ids.includes(i.id)).map((i) => ({ itemId: i.id, name: fullName(i), expected: sm.get(i.id) || 0, counted: -1 })) });
  }
  function choose(code: string) {
    const it = items.find((i) => i.barcode === code) || items.find((i) => norm(i.name).includes(norm(code)));
    if (it && open && !open.lines.some((l) => l.itemId === it.id)) { setMiss(fullName(it)); return; } // not one of the medicines being counted
    setMiss(''); if (it) { setCur(it.id); setQty(NaN); setTimeout(() => qtyRef.current?.focus(), 50); }
  }
  // idea 4: quick count by camera, one box per scan (the camera stays open; each scan adds 1 to that medicine)
  const [boxScan, setBoxScan] = useState(false); const [tally, setTally] = useState<{ name: string; n: number } | null>(null); const [miss, setMiss] = useState('');
  async function oneBox(code: string) {
    const it = items.find((i) => i.barcode === code); if (!it) { setMiss(code); return; }
    const c = await db.counts.where('status').equals('open').first(); if (!c) return;
    if (!c.lines.some((l) => l.itemId === it.id)) { setMiss(fullName(it)); return; }
    let n = 0; await db.counts.update(c.id, { lines: c.lines.map((l) => (l.itemId === it.id ? { ...l, counted: (n = Math.max(0, l.counted) + 1) } : l)) });
    setTally({ name: it.name, n }); setMiss('');
  }
  async function saveQty() {
    if (!open || !cur || !(qty >= 0)) return;
    await db.counts.update(open.id, { lines: open.lines.map((l) => (l.itemId === cur ? { ...l, counted: qty } : l)) });
    setCur(null); setQ(''); setQty(NaN);
  }
  if (open === undefined) return null;
  if (!open) return (
    <div className="card col">
      <h2>{L('جرد كامل', 'Full stock count')}<Help id="items.count" /></h2>
      <p className="muted" style={{ margin: 0 }}>{L('بتمشي على الرفوف، بتمسح الباركود أو بتكتب الاسم، وبتكتب الكمية الموجودة فعلاً. بالآخر التطبيق بيورجيك الفروقات، وبتطبّقها بكبسة. خلّي البيع خفيف وقت الجرد.', 'Walk the shelves, scan or type each item and enter what is really there. At the end you see the differences and apply them in one go. Keep selling light during the count.')}</p>
      <div className="row">{only && <button className="btn pri" data-tour="count-group" disabled={busy} onClick={() => once(() => start(only.ids))}>{L('اجردي مجموعة', 'Count the group')} «{only.name}» (<span className="num">{only.ids.length}</span>)</button>}<button className={'btn' + (only ? '' : ' pri')} disabled={busy} onClick={() => once(() => start())}>{L('ابدأ جرد', 'Start a count')}</button></div>
      {past.length > 0 && <><h3>{L('جرود سابقة', 'Past counts')}</h3>{past.slice(0, 10).map((c) => <div key={c.id} className="small"><span className="num">{fmtDate(c.at)}</span> · <span className="num">{c.lines.filter((l) => l.counted >= 0).length}</span> {L('صنف', 'items')} · <span className="num">{c.lines.filter((l) => l.counted >= 0 && differ(l.counted, l.expected)).length}</span> {L('فرق', 'differences')}</div>)}</>}
    </div>
  );
  const done = open.lines.filter((l) => l.counted >= 0);
  const diffs = done.filter((l) => differ(l.counted, l.expected));
  const show = (onlyDiff ? diffs : open.lines).filter((l) => !q || norm(l.name).includes(norm(q)));
  const curLine = open.lines.find((l) => l.itemId === cur);
  return (
    <div className="card col">
      <div className="spread"><h2>{L('جرد شغّال', 'Count in progress')}</h2>{only && <span className="small muted">{L('خلّصي هالجرد أول، وبعدها اجردي المجموعة.', 'Finish this count first, then count the group.')}</span>}<span className="small muted"><span className="num">{done.length}</span> / <span className="num">{open.lines.length}</span></span></div>
      <div className="hbar"><i style={{ width: `${(done.length / Math.max(1, open.lines.length)) * 100}%` }} /></div>
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <input className="in" placeholder={L('امسح الباركود أو اكتب الاسم واكبس Enter', 'Scan barcode or type name, then Enter')} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && choose(q)} autoFocus={!isTouch} aria-label={L('بحث', 'Search')} />
        <button className="btn" onClick={() => setScan(true)} aria-label={L('كاميرا', 'Camera')}><Icon n="barcode" /></button>
      </div>
      {miss && !boxScan && <div className="alert r small" role="status">{L('مش من أدوية هالجرد: ', 'Not part of this count: ')}<b>{miss}</b></div>}
      <button className="btn" data-tour="count-boxscan" style={{ alignSelf: 'flex-start' }} onClick={() => { setTally(null); setMiss(''); setBoxScan(true); }}><Icon n="barcode" />{L('عدّ بالكاميرا: كل مسحة = علبة', 'Count by camera: one scan = one box')}</button>
      {curLine && <div className="alert g row" style={{ alignItems: 'flex-end' }}>
        <b style={{ flex: 1 }}>{curLine.name}</b>
        <Field label={L('الموجود فعلاً', 'Actually there')}><QtyInput key={cur} inputRef={qtyRef} value={qty} onValue={setQty} i={byId.get(cur!)} width={100} onEnter={saveQty} /></Field>
        <button className="btn pri" onClick={saveQty}>{L('سجّل', 'Save')}</button>
      </div>}
      <label className="check small"><input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} />{L('الفروقات بس', 'Differences only')} (<span className="num">{diffs.length}</span>)</label>
      <div className="scroll" style={{ maxHeight: 420 }}><table className="tbl"><thead><tr><th>{L('الصنف', 'Item')}</th><th>{L('بالنظام', 'System')}</th><th>{L('المعدود', 'Counted')}</th><th>{L('الفرق', 'Diff')}</th></tr></thead>
        <tbody>{show.slice(0, 300).map((l) => <tr key={l.itemId} className="click" onClick={() => { setCur(l.itemId); setQty(l.counted >= 0 ? l.counted : NaN); setTimeout(() => qtyRef.current?.focus(), 50); }}><td>{l.name}</td><td><Qty v={l.expected} i={byId.get(l.itemId)} /></td><td>{l.counted >= 0 ? <Qty v={l.counted} i={byId.get(l.itemId)} /> : '—'}</td><td>{l.counted >= 0 && differ(l.counted, l.expected) && <span className={'pill ' + (l.counted < l.expected ? 'r' : 'a')}><Qty plus v={l.counted - l.expected} i={byId.get(l.itemId)} /></span>}</td></tr>)}</tbody></table></div>
      <div className="row">
        <button className="btn pri" disabled={busy || !done.length} onClick={() => once(async () => { if (confirm(L(`تطبيق ${diffs.length} فرق على المخزون؟ الأصناف اللي ما انعدّت ما بتتغيّر.`, `Apply ${diffs.length} differences to stock? Items not counted stay as they are.`))) await applyCount(open); })}>{L('طبّق الفروقات', 'Apply differences')}</button>
        <button className="btn ghost danger" onClick={async () => { if (confirm(L('إلغاء الجرد؟', 'Cancel this count?'))) await db.counts.delete(open.id); }}>{L('إلغاء الجرد', 'Cancel count')}</button>
      </div>
      {scan && <BarcodeScanner onClose={() => setScan(false)} onCode={(c) => { setScan(false); choose(c); }} />}
      {boxScan && <BarcodeScanner continuous onClose={() => setBoxScan(false)} onCode={(c) => void oneBox(c)}>
        <div className="col" style={{ gap: 6, alignItems: 'center' }} data-tour="count-tally">
          {tally ? <><b style={{ fontSize: 18 }}>{tally.name}</b><span>{L('انعدّ: ', 'Counted: ')}<b className="num" style={{ fontSize: 28 }}>{tally.n}</b></span></> : <span className="muted">{L('مرّري العلب قدّام الكاميرا وحدة وحدة.', 'Pass the boxes in front of the camera one by one.')}</span>}
          {miss && <span className="pill r">{L('مش معروف، أو مش من هالجرد: ', 'Unknown, or not part of this count: ')}<span className="num">{miss}</span></span>}
          <button className="btn pri" onClick={() => setBoxScan(false)}>{L('خلصت', 'Done')}</button>
        </div>
      </BarcodeScanner>}
    </div>
  );
}

// ---------------- Labels ----------------
export function LabelsModal({ onClose, preset = [] }: { onClose: () => void; preset?: string[] }) {
  const { L, s, money } = useSettings();
  const items = useLiveQuery(() => db.items.orderBy('name').toArray(), []) || [];
  const [sel, setSel] = useState<Record<string, number>>(() => Object.fromEntries(preset.map((id) => [id, 1]))); const [q, setQ] = useState('');
  const [noBc, setNoBc] = useState(false);
  const chosen = items.filter((i) => sel[i.id]);
  async function ensureBarcodes() {
    for (const it of chosen) if (!it.barcode) await db.items.update(it.id, { barcode: makeInternalBarcode() });
  }
  return (
    <Modal title={L('طباعة ملصقات باركود', 'Print barcode labels')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{L('إغلاق', 'Close')}</button><button className="btn pri" disabled={!chosen.length} onClick={async () => { await ensureBarcodes(); setTimeout(() => window.print(), 300); }}><Icon n="print" />{L('اطبع', 'Print')}</button></>}>
      <div className="small muted">{L('اختار الأصناف وعدد الملصقات. الصنف اللي ما إلو باركود بينعملّو باركود داخلي (بيبلّش بـ 200) وبينحفظ.', 'Pick items and how many labels. Items without a barcode get an internal one (starting 200) saved to them.')}</div>
      <input className="in" placeholder={L('بحث…', 'Search…')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={L('بحث', 'Search')} />
      <div className="tabs" data-tour="labels-filter"><button className={'tab' + (!noBc ? ' on' : '')} onClick={() => setNoBc(false)}>{L('الكل', 'All')}</button><button className={'tab' + (noBc ? ' on' : '')} onClick={() => setNoBc(true)}>{L('بلا باركود بس', 'No barcode only')}</button></div>
      <div className="scroll" style={{ maxHeight: 260 }}><table className="tbl"><tbody>{items.filter((i) => (!q || norm(i.name).includes(norm(q))) && (!noBc || !i.barcode)).map((i) => (
        <tr key={i.id}><td>{fullName(i)} <span className="small muted">{i.barcode ? '' : L('(بدون باركود)', '(no barcode)')}</span></td><td><AmountInput int style={{ width: 70, minHeight: 36 }} value={sel[i.id] || 0} placeholder="0" onValue={(n) => setSel({ ...sel, [i.id]: n })} aria-label={L('العدد', 'Count')} /></td></tr>))}</tbody></table></div>
      <div className="print-area wide" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {chosen.flatMap((it) => Array.from({ length: sel[it.id] }, (_, k) => (
          <div key={it.id + k} style={{ width: '48mm', border: '1px dashed #bbb', padding: 4, textAlign: 'center', fontSize: 10, color: '#000', background: '#fff' }}>
            <div style={{ fontWeight: 700 }}>{it.name} {it.strength}</div>
            {it.barcode ? <div dangerouslySetInnerHTML={{ __html: code128Svg(it.barcode, 34, 1) }} /> : <div className="small">{L('بينعمل باركود عند الطباعة', 'barcode made on print')}</div>}
            <div className="num">{it.barcode}</div>
            <div style={{ fontWeight: 700 }}>{money(it.price)}</div>
            <div style={{ fontSize: 8 }}>{s.pharmacyName}</div>
          </div>)))}
      </div>
      {!chosen.length && <Empty>{L('اكتب عدد الملصقات جنب الأصناف', 'Enter label counts next to items')}</Empty>}
    </Modal>
  );
}

export function DoseLabels({ patient, lines, onClose }: { patient: string; lines: { name: string; dose?: string }[]; onClose: () => void }) {
  const { L, s } = useSettings();
  return (
    <Modal title={L('ملصقات الجرعة', 'Dose labels')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{L('إغلاق', 'Close')}</button><button className="btn pri" onClick={() => window.print()}><Icon n="print" />{L('اطبع', 'Print')}</button></>}>
      <div className="print-area wide" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {lines.map((l, i) => (
          <div key={i} style={{ width: '60mm', border: '1px solid #999', borderRadius: 4, padding: 6, fontSize: 11, color: '#000', background: '#fff', lineHeight: 1.5 }}>
            <div style={{ fontWeight: 800 }}>{s.pharmacyName}</div>
            <div>{L('المريض', 'Patient')}: <b>{patient || '……'}</b></div>
            <div>{L('الدواء', 'Medicine')}: <b>{l.name}</b></div>
            <div style={{ fontSize: 13, fontWeight: 700 }}>{l.dose || '……………………'}</div>
            <div className="num" style={{ fontSize: 9 }}>{today()}</div>
          </div>))}
      </div>
    </Modal>
  );
}

// ---------------- Drug reference ----------------
/** Every imported price list, searchable; add any entry to the catalogue in one tap. */
export function DrugRefTab() {
  const { L } = useSettings(), edit = useAuth().can('items.edit');
  const [q, setQ] = useState(''); const [msg, setMsg] = useState(''); const [imp, setImp] = useState(false); const [busy, once] = useOnce();
  const all = useLiveQuery(() => db.drugref.toArray(), []) || [];
  const items = useLiveQuery(() => db.items.toArray(), []) || [];
  const have = new Set(items.flatMap((i) => [i.barcode ? 'b' + i.barcode : '', norm(i.name)]));
  const nq = norm(q);
  const list = (nq ? all.filter((r) => norm([r.name, r.nameAr, r.generic, r.barcode, r.company].join(' ')).includes(nq)) : all).slice(0, 200);
  const sources = Object.entries(all.reduce<Record<string, number>>((a, r) => { a[r.source] = (a[r.source] || 0) + 1; return a; }, {}));
  async function add(r: (typeof all)[number]) {
    await db.items.add({ id: uid(), name: r.nameAr || r.name, nameEn: r.nameAr ? r.name : undefined, strength: r.strength, form: r.form, barcode: r.barcode, company: r.company, generic: r.generic, price: r.price, officialPrice: r.price, minStock: 5, rx: false, createdAt: Date.now() });
    setMsg(L(`انضاف "${r.nameAr || r.name}" لأصنافك`, `"${r.name}" added to your items`));
  }
  return (
    <div className="card col">
      <div className="spread"><h2>{L('دليل الأدوية', 'Drug reference')}<Help id="items.drugref" /></h2>{edit && <button className="btn sm" onClick={() => setImp(true)}><Icon n="upload" />{L('ضيف نشرة', 'Add a list')}</button>}</div>
      <div className="small muted">{L('كل نشرة أسعار بترفعها بتنحفظ هون كاملة، وبتتزامن بين الأجهزة. ما في API رسمي لأسعار الأدوية بسوريا، فهاد الدليل بيكبر مع كل نشرة.', 'Every price list you upload is kept here in full and synced between devices. There is no official drug price API for Syria, so this reference grows with each list.')}</div>
      <input className="in" placeholder={L('دوّر بالاسم أو المادة الفعالة أو الباركود أو الشركة…', 'Search name, ingredient, barcode or company…')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={L('بحث', 'Search')} />
      <div className="small muted"><span className="num">{all.length}</span> {L('صنف بالدليل', 'entries')}{sources.length > 0 && <> · {sources.map(([src, n]) => <span key={src} className="pill" style={{ marginInlineEnd: 4 }}>{src} (<span className="num">{n}</span>)</span>)}</>}</div>
      {msg && <div className="alert g small">{msg}</div>}
      <div className="scroll" style={{ maxHeight: 460 }}><table className="tbl stack"><thead><tr><th>{L('الاسم', 'Name')}</th><th>{L('العبوة', 'Pack')}</th><th>{L('للعموم', 'Public')}</th><th>{L('للصيدلي', 'Pharmacist')}</th><th></th></tr></thead>
        <tbody>{list.map((r) => { const owned = have.has(r.barcode ? 'b' + r.barcode : '') || have.has(norm(r.nameAr || r.name)); return (
          <tr key={r.id}><td data-l={L('الاسم', 'Name')}><b>{r.name}</b>{r.nameAr && <div className="small muted">{r.nameAr}</div>}{r.company && <div className="small muted">{r.company}</div>}<div className="small muted">{r.barcode ? <span className="num">{r.barcode}</span> : L('بلا باركود', 'No barcode')} · <span className="num">{r.updatedOn}</span></div>{r.docId && <DocLink id={r.docId} label={L('النشرة', 'List')} />}</td>
            <td data-l={L('العبوة', 'Pack')} className="small">{[r.form, r.strength].filter(Boolean).join(' · ')}</td>
            <td data-l={L('للعموم', 'Public')}><Money v={r.price} /></td><td data-l={L('للصيدلي', 'Pharmacist')}>{r.pharmacistPrice ? <Money v={r.pharmacistPrice} /> : '—'}</td>
            <td>{owned ? <span className="pill g">{L('عندك', 'In stock list')}</span> : edit && <button className="btn sm" disabled={busy} onClick={() => once(() => add(r))}><Icon n="plus" />{L('أضف', 'Add')}</button>}</td></tr>); })}</tbody></table></div>
      {!all.length && <Empty>{L('الدليل فاضي. ارفع نشرة أسعار (من الوزارة أو من شركة) وكل أصنافها بتنحفظ هون.', 'Empty. Upload a price list (ministry or company) and all its items are kept here.')}</Empty>}
      {imp && <PriceImportModal onClose={() => setImp(false)} />}
    </div>
  );
}
