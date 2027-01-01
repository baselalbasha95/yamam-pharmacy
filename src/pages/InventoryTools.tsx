// Two stock tools (v0.37): change the price of a whole group with a preview and an undo, and fill in missing active ingredients.
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { audit, bulkPrices, db, undoBulkPrices, type Item, type PriceUndo } from '../db';
import { aiChat, parseJSON } from '../ai';
import { useSettings } from '../settings';
import { newPrice, readAmount } from '../prices';
import { hasIngredient, plain } from '../ingredients';
import { Empty, Field, Icon, Modal, Money, useOnce } from '../components/ui';
import { Help } from '../components/Help';
import { fmtDate, fmtTime } from '../util';

const name = (i: Item) => [i.name, i.strength].filter(Boolean).join(' ');

/** `only`: one of her groups of medicines, already chosen. */
export function PriceChangeModal({ onClose, only }: { onClose: () => void; only?: { name: string; ids: string[] } }) {
  const { L } = useSettings();
  const data = useLiveQuery(async () => {
    const [items, purchases, sups] = await Promise.all([db.items.orderBy('name').toArray(), db.purchases.orderBy('at').toArray(), db.suppliers.toArray()]);
    const from = new Map<string, string>(); for (const p of purchases) if (p.supplierId) for (const l of p.lines) from.set(l.itemId, p.supplierId); // the last supplier we bought it from
    return { items, from, sups: sups.filter((x) => [...from.values()].includes(x.id)) };
  }, []);
  const undo = useLiveQuery(async () => ((await db.shared.get('priceUndo'))?.value as PriceUndo | null | undefined) || null, []);
  const [by, setBy] = useState<'supplier' | 'category' | 'company' | 'all' | 'pins'>(only ? 'pins' : 'supplier'); const [val, setVal] = useState('');
  const [kind, setKind] = useState<'pct' | 'add'>('pct'); const [amount, setAmount] = useState(''); const [round, setRound] = useState<number | null>(null); const [cap, setCap] = useState(true);
  const [off, setOff] = useState<Set<string>>(new Set()); const [busy, once] = useOnce(); const [msg, setMsg] = useState('');
  const items = data?.items || [];
  const uniq = (k: 'category' | 'company') => [...new Set(items.map((i) => (i[k] || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar')).map((x) => [x, x] as [string, string]);
  const groups: [string, string][] = by === 'supplier' ? (data?.sups || []).map((x) => [x.id, x.name]) : by === 'all' || by === 'pins' ? [] : uniq(by);
  const step = round ?? (items.some((i) => i.price >= 1000) ? 50 : 0);
  const num = readAmount(amount);
  const ready = amount.trim() !== '' && Number.isFinite(num) && num !== 0 && (by === 'all' || by === 'pins' || !!val);
  const rows = useMemo(() => (!ready ? [] : items.filter((i) => i.price > 0 && (by === 'all' || (by === 'pins' ? only!.ids.includes(i.id) : by === 'supplier' ? data!.from.get(i.id) === val : (i[by] || '').trim() === val)))
    .map((i) => ({ i, now: newPrice(i.price, i.officialPrice, { kind, value: num, round: step, cap }) }))), [ready, items, by, val, kind, num, step, cap]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = rows.filter((r) => r.now !== null && r.now !== r.i.price && !off.has(r.i.id));
  const label = `${by === 'pins' ? only!.name : by === 'all' ? L('كل الأدوية', 'All medicines') : groups.find((g) => g[0] === val)?.[1] || ''} ${num > 0 ? '+' : ''}${num}${kind === 'pct' ? '%' : ''}`;
  async function apply() {
    if (!confirm(L(`رح يتغيّر سعر ${go.length} دوا (${label}). متأكدة؟`, `${go.length} prices will change (${label}). Continue?`))) return;
    const n = await bulkPrices(go.map((r) => ({ itemId: r.i.id, old: r.i.price, now: r.now! })), label);
    setAmount(''); setOff(new Set());
    setMsg(L(`تغيّر سعر ${n} دوا.`, `${n} prices changed.`) + (n < go.length ? ' ' + L(`${go.length - n} انتركوا لأنو سعرهم تغيّر بنفس الوقت.`, `${go.length - n} were left because their price changed meanwhile.`) : ''));
  }
  async function back() {
    if (!undo || !confirm(L(`ترجيع الأسعار القديمة لـ ${undo.rows.length} دوا (${undo.label})؟`, `Put back the old price of ${undo.rows.length} medicines (${undo.label})?`))) return;
    const r = await undoBulkPrices();
    setMsg(L(`رجع السعر القديم لـ ${r.back} دوا.`, `${r.back} old prices are back.`) + (r.kept ? ' ' + L(`${r.kept} ضلّوا متل ما هنن لأنو سعرهم تغيّر بعدها.`, `${r.kept} were kept because their price changed afterwards.`) : ''));
  }
  return (
    <Modal title={L('تغيير أسعار مجموعة', 'Change prices of a group')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{L('إغلاق', 'Close')}</button><button className="btn pri" data-tour="price-apply" disabled={busy || !go.length} onClick={() => once(apply)}><span>{L('غيّري', 'Change')} (<span className="num">{go.length}</span>)</span></button></>}>
      <div className="small muted">{L('اختاري المجموعة والنسبة، وشوفي السعر القديم والجديد لكل دوا قبل ما تأكدي. الكلفة ما بتتغيّر.', 'Pick the group and the percentage, and see the old and new price of each medicine before you confirm. Costs do not change.')}<Help id="items.pricechange" /></div>
      {undo && <div className="alert g small spread" data-tour="price-undo"><span>{L('آخر تغيير: ', 'Last change: ')}<b>{undo.label}</b> · <span className="num">{undo.rows.length}</span> {L('دوا', 'medicines')} · <span className="num">{fmtDate(undo.at)} {fmtTime(undo.at)}</span></span><button className="btn sm" disabled={busy} onClick={() => once(back)}>{L('تراجعي عنو', 'Undo it')}</button></div>}
      {msg && <div className="alert g small" role="status">{msg}</div>}
      <div className="form" data-tour="price-change">
        <Field label={L('المجموعة حسب', 'Group by')}><select className="in" value={by} onChange={(e) => { setBy(e.target.value as typeof by); setVal(''); setOff(new Set()); }}>{only && <option value="pins">{only.name}</option>}<option value="supplier">{L('المورد (آخر واحد اشترينا منو)', 'Supplier (last bought from)')}</option><option value="category">{L('التصنيف', 'Category')}</option><option value="company">{L('الشركة', 'Company')}</option><option value="all">{L('كل الأدوية', 'All medicines')}</option></select></Field>
        {by !== 'all' && by !== 'pins' && <Field label={L('أي وحدة', 'Which one')}><select className="in" value={val} onChange={(e) => { setVal(e.target.value); setOff(new Set()); }}><option value="">—</option>{groups.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Field>}
        <Field label={L('التغيير', 'Change')}><span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}><button type="button" className="btn sm" style={{ flex: 'none' }} aria-label={L('زيادة أو تنزيل', 'Up or down')} onClick={() => setAmount((x) => (x.startsWith('-') ? x.slice(1) : '-' + x))}><span dir="ltr" style={{ whiteSpace: 'nowrap' }}>+/−</span></button><input className="in" dir="ltr" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="10" aria-label={L('قديش', 'How much')} /><select className="in" value={kind} onChange={(e) => setKind(e.target.value as 'pct')} aria-label={L('نسبة أو مبلغ', 'Percent or amount')}><option value="pct">%</option><option value="add">{L('مبلغ', 'Amount')}</option></select></span></Field>
        <Field label={L('التقريب', 'Rounding')}><select className="in" value={step} onChange={(e) => setRound(Number(e.target.value))}><option value={0}>{L('بلا تقريب', 'None')}</option>{[1, 5, 10, 50, 100, 500, 1000].map((x) => <option key={x} value={x}>{L(`لأقرب ${x}`, `Nearest ${x}`)}</option>)}</select></Field>
        <label className="check wide"><input type="checkbox" checked={cap} onChange={(e) => setCap(e.target.checked)} />{L('ما يتعدّى السعر الرسمي (إذا معروف)', 'Never above the official price (when known)')}</label>
      </div>
      {by === 'supplier' && data && !groups.length && <Empty>{L('ما في مشتريات مسجّلة من موردين. اختاري حسب التصنيف أو الشركة.', 'No purchases from suppliers yet. Group by category or company.')}</Empty>}
      {ready && !rows.length && <Empty>{L('ما في أدوية بهالمجموعة.', 'No medicines in this group.')}</Empty>}
      {rows.length > 0 && <div className="scroll" style={{ maxHeight: 340 }}><table className="tbl" data-price-rows={rows.length}><thead><tr><th></th><th>{L('الدوا', 'Medicine')}</th><th>{L('القديم', 'Old')}</th><th>{L('الجديد', 'New')}</th></tr></thead><tbody>
        {rows.map(({ i, now }) => { const same = now === null || now === i.price; return (
          <tr key={i.id} style={{ opacity: same ? 0.55 : 1 }}><td><input type="checkbox" aria-label={name(i)} disabled={same} checked={!same && !off.has(i.id)} onChange={(e) => setOff((o) => { const n = new Set(o); if (e.target.checked) n.delete(i.id); else n.add(i.id); return n; })} /></td><td className="small">{name(i)}</td><td><Money v={i.price} /></td>
            <td>{same ? <span className="small muted">{L('بلا تغيير', 'No change')}</span> : <b><Money v={now!} /></b>}{now !== null && i.officialPrice != null && now > i.officialPrice && <span className="pill r">{L('فوق الرسمي', 'Above official')}</span>}</td></tr>); })}
      </tbody></table></div>}
    </Modal>
  );
}

// ---------------- Missing active ingredients ----------------
interface Fill { id: string; text: string; pick: boolean; src: 'ref' | 'ai' | '' }
const PROMPT = 'You fill the active ingredient of pharmacy products sold in Syria. Input: JSON lines {i, name, latin, text, form, strength, company}. "text" is what is now written, often only a description. Return only JSON: {"rows": [{"i": number, "generic": active ingredient(s) as English INN names joined with " + " (no strengths)}]}. Leave a row out when you are not sure, or when it is a cosmetic or a device. Never guess.';
/** The old description is kept in brackets after the ingredient, so nothing that was written is lost. */
export const joinGeneric = (ing: string, old?: string) => { const o = (old || '').trim().replace(/[()[\]]/g, ' ').trim(); return o && plain(o) !== plain(ing) ? `${ing.trim()} (${o})` : ing.trim(); };

export function IngredientFill({ items }: { items: Item[] }) {
  const { L, s } = useSettings();
  const [rows, setRows] = useState<Fill[]>([]); const [busy, setBusy] = useState(''); const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const row = (id: string) => rows.find((r) => r.id === id);
  const put = (r: Fill) => setRows((l) => [...l.filter((x) => x.id !== r.id), r]);
  const good = (t: string) => hasIngredient({ generic: t });
  async function suggest() {
    setErr(''); setMsg(''); setBusy('…');
    const out = new Map(rows.map((r) => [r.id, r]));
    const refs = (await db.drugref.toArray()).filter((r) => r.generic && good(r.generic));
    for (const i of items) { if (out.get(i.id)?.text) continue; const r = refs.find((x) => (i.barcode && x.barcode === i.barcode) || (plain(x.nameAr || x.name) === plain(i.name) && plain(x.strength) === plain(i.strength))); if (r) out.set(i.id, { id: i.id, text: r.generic!, pick: false, src: 'ref' }); }
    setRows([...out.values()]);
    const left = items.filter((i) => !out.get(i.id)?.text);
    try {
      for (let k = 0; k < left.length; k += 40) {
        const part = left.slice(k, k + 40); setBusy(`${k}/${left.length}`);
        const res = parseJSON<{ rows?: { i: number; generic?: string }[] }>(await aiChat(s.ai, PROMPT, [{ role: 'user', text: part.map((i, n) => JSON.stringify({ i: n, name: i.name, latin: i.nameEn, text: i.generic, form: i.form, strength: i.strength, company: i.company })).join('\n') }], { json: true }));
        for (const r of res.rows || []) { const it = part[r.i]; if (it && typeof r.generic === 'string' && good(r.generic)) out.set(it.id, { id: it.id, text: r.generic.trim(), pick: false, src: 'ai' }); }
        setRows([...out.values()]);
      }
    } catch (e) { setErr(L('الذكاء الاصطناعي ما كمّل: ', 'The AI did not finish: ') + (e as Error).message); }
    setBusy('');
  }
  const chosen = rows.filter((r) => r.pick && good(r.text) && items.some((i) => i.id === r.id));
  async function save() {
    let n = 0;
    await db.transaction('rw', db.items, async () => { for (const r of chosen) { const it = await db.items.get(r.id); if (it && !hasIngredient(it)) { await db.items.update(r.id, { generic: joinGeneric(r.text, it.generic) }); n++; } } });
    if (n) await audit('ingredients', String(n));
    setRows((l) => l.filter((r) => !chosen.includes(r))); setMsg(L(`انحفظت المادة الفعالة لـ ${n} دوا.`, `Saved for ${n} medicines.`));
  }
  return (
    <div className="card col" data-tour="items-nogeneric">
      <div className="small muted">{L('الفحص الفوري والبدائل بالبيع بيعتمدوا على المادة الفعالة. اكتبيها هون، أو خلّي التطبيق يقترح (من دليل الأدوية أول، وبعدين الذكاء الاصطناعي) وانتي راجعي كل سطر مع العلبة قبل ما تعلّميه. اللي مش دوا (شامبو، كريم تجميل) علّميه «مش دوا».', 'The instant check and the substitutes rely on the active ingredient. Type it here, or let the app suggest (drug reference first, then AI) and compare each line with the box before you tick it. Mark cosmetics as "not a medicine".')}<Help id="items.generic" /></div>
      <div className="row"><button className="btn" onClick={suggest} disabled={!!busy || !items.length}><Icon n="spark" />{L('اقترح المواد الفعالة', 'Suggest ingredients')}</button>{busy && <span className="row small"><span className="spin" /><span className="num">{busy}</span></span>}
        {rows.some((r) => !r.pick && good(r.text)) && <button className="btn ghost" onClick={() => setRows((l) => l.map((r) => ({ ...r, pick: good(r.text) })))}>{L('راجعتهن، علّمي الكل', 'Reviewed, tick all')}</button>}
        <button className="btn pri" disabled={!chosen.length} onClick={save}><span>{L('احفظي المعلّم', 'Save ticked')} (<span className="num">{chosen.length}</span>)</span></button></div>
      {err && <div className="alert r small">{err}</div>}{msg && <div className="alert g small" role="status">{msg}</div>}
      <div className="scroll"><table className="tbl stack fill-rows"><thead><tr><th></th><th>{L('الدوا', 'Medicine')}</th><th>{L('المادة الفعالة', 'Active ingredient')}</th><th></th></tr></thead><tbody>
        {items.map((i) => { const r = row(i.id); return (
          <tr key={i.id} data-fill={i.id}><td><input type="checkbox" aria-label={L('احفظ', 'Save') + ' ' + i.name} disabled={!r || !good(r.text)} checked={!!r?.pick && good(r.text)} onChange={(e) => r && put({ ...r, pick: e.target.checked })} /></td>
            <td><b>{i.name}</b> <span className="small muted">{i.strength}</span>{i.generic && <div className="small muted">{i.generic}</div>}</td>
            <td><input className="in" dir="ltr" placeholder="Paracetamol + Caffeine" aria-label={L('المادة الفعالة', 'Active ingredient') + ' ' + i.name} value={r?.text || ''} onChange={(e) => put({ id: i.id, text: e.target.value, pick: true, src: '' })} />{r?.src && <span className={'pill ' + (r.src === 'ai' ? 'a' : 'g')}>{r.src === 'ai' ? L('اقتراح AI: راجعيه', 'AI suggestion: check it') : L('من دليل الأدوية', 'From the drug reference')}</span>}</td>
            <td><button className="btn sm ghost" onClick={() => db.items.update(i.id, { notDrug: true })}>{L('مش دوا', 'Not a medicine')}</button></td></tr>); })}
      </tbody></table></div>
      {!items.length && <Empty>{L('كل الأدوية مادتها الفعالة مكتوبة', 'Every medicine has its ingredient')}</Empty>}
    </div>
  );
}
