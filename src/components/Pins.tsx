// Groups of medicines (v0.43; a page of their own since v0.44): the page used in Sell and in Medicines, the small windows that add to it, and the chips on a medicine's details.
import { useEffect, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid, type Item } from '../db';
import { useSettings } from '../settings';
import { askGroups, changePins, choices, FITS, groupFor, groupName, groupOf, movePins, pinItem, putBack, putItemBack, soldCounts, suggestPins, ungrouped, usePins, type Moves, type PinGroup } from '../pins';
import { PACK_COLORS } from '../lookPacks';
import { fullName, matches } from '../util';
import { Empty, Field, Icon, Modal, Money, Qty } from './ui';
import { Help } from './Help';
import { ItemPic } from './ItemPic';
import { useDragOrder } from './Sortable';

const FORMS = ['box', 'tabs', 'caps', 'gel', 'fizz', 'sachet', 'syrup', 'liquid', 'drops', 'spray', 'inhaler', 'cream', 'wash', 'shot'];
const DOT: Record<string, string> = { red: '#e5484d', blue: '#3b82f6', teal: '#14a89a', violet: '#8b5cf6', orange: '#f0892b', pink: '#ec5f9a' };
export function GroupPic({ pic, size = 40 }: { pic: string; size?: number }) { return <img className="pin-pic" src={`./looks/${pic}.webp`} alt="" width={size} height={size} draggable={false} />; }

/** On a medicine's details: which groups it is in, one tap each. */
export function PinChips({ item }: { item: Item }) {
  const { L } = useSettings(); const gs = usePins(), [add, setAdd] = useState(false);
  if (!gs) return null;
  return <div className="col small" data-tour="pos-pin-item" style={{ gap: 6 }}><b>{L('بأي مجموعة؟', 'In which group?')}</b><div className="row" style={{ gap: 6 }}>{gs.map((g) => { const on = g.ids.includes(item.id); return <button key={g.id} className={'chip' + (on ? ' on' : '')} aria-pressed={on} onClick={() => void pinItem(item.id, g.id, !on)}>{groupName(g, L)}</button>; })}<button className="chip" onClick={() => setAdd(true)}>+ {L('مجموعة جديدة', 'New group')}</button></div>
    {add && <GroupModal ids={[item.id]} onClose={() => setAdd(false)} />}</div>;
}

/** A new group, or another name and picture for one. */
function GroupModal({ g, ids, onClose, onMade }: { g?: PinGroup; ids?: string[]; onClose: () => void; onMade?: (id: string) => void }) {
  const { L } = useSettings(), [name, setName] = useState(g ? groupName(g, L) : ''), [pic, setPic] = useState(g?.pic || 'box-blue'), [form, color] = pic.split('-');
  const save = async () => {
    const n = name.trim(); if (!n) return;
    if (g) await changePins((all) => all.map((x) => (x.id === g.id ? { ...x, pic, ...(n !== groupName(g, L) ? { name: n } : {}) } : x)));
    else { const id = uid(); await changePins((all) => [...all, { id, name: n, pic, ids: ids || [] }]); onMade?.(id); }
    onClose();
  };
  return <Modal title={g ? L('اسم وصورة المجموعة', 'Name and picture') : L('مجموعة جديدة', 'New group')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{L('إلغاء', 'Cancel')}</button><button className="btn pri" data-tour="grp-save" disabled={!name.trim()} onClick={() => void save()}>{g ? L('حفظ', 'Save') : L('ضيفيها', 'Add it')}</button></>}>
    <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-end' }}><GroupPic pic={pic} size={56} /><div style={{ flex: 1, minWidth: 0 }}><Field label={L('اسم المجموعة', 'Group name')}><input className="in" autoFocus maxLength={24} value={name} placeholder={L('مثلاً: أسنان', 'e.g. Teeth')} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void save()} /></Field></div></div>
    <b className="small">{L('الصورة', 'Picture')}</b>
    <div className="pin-forms">{FORMS.map((f) => <button key={f} className={f === form ? 'on' : ''} aria-pressed={f === form} aria-label={L('صورة', 'Picture') + ' ' + f} onClick={() => setPic(`${f}-${color}`)}><GroupPic pic={`${f}-${color}`} size={44} /></button>)}</div>
    <div className="row" style={{ gap: 10 }}>{PACK_COLORS.map((c) => <button key={c} className={'pin-dot' + (c === color ? ' on' : '')} style={{ background: DOT[c] }} aria-pressed={c === color} aria-label={L('لون', 'Colour') + ' ' + c} onClick={() => setPic(`${form}-${c}`)} />)}</div>
  </Modal>;
}

/** Medicines to put in a group: best sellers first, one tap each, as many as she wants. */
function AddModal({ g, items, sold, onClose }: { g: PinGroup; items: Item[]; sold: Map<string, number>; onClose: () => void }) {
  const { L } = useSettings(), [q, setQ] = useState('');
  const best = [...items].sort((a, b) => (sold.get(b.id) || 0) - (sold.get(a.id) || 0)), found = best.filter((i) => matches(q, i.name, i.nameEn, i.generic, i.barcode, i.company)).slice(0, q ? 40 : 24);
  return <Modal title={`${L('أدوية لمجموعة', 'Medicines for')} «${groupName(g, L)}»`} onClose={onClose} footer={<><span className="small muted" style={{ marginInlineEnd: 'auto' }}>{L('فيها', 'In it')} <span className="num">{g.ids.length}</span></span><button className="btn pri" data-tour="pins-done" onClick={onClose}>{L('خلصت', 'Done')}</button></>}>
    <div className="find"><Icon n="search" /><input className="in" data-tour="pins-search" placeholder={L('اسم الدوا…', 'Medicine name…')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={L('بحث', 'Search')} /></div>
    <div className="pin-list">{found.map((i) => { const on = g.ids.includes(i.id); return <button key={i.id} data-pin-add={i.id} aria-pressed={on} onClick={() => void pinItem(i.id, g.id, !on)}><ItemPic item={i} size={30} /><span>{fullName(i)}</span><Icon n={on ? 'check' : 'plus'} /></button>; })}</div>
    {q && !found.length && <Empty>{L('ما في نتائج.', 'No results.')}</Empty>}
  </Modal>;
}

/** Which group each medicine belongs to: proposed on the device for those in no group, or by the AI (also for the ones already sorted). Nothing changes before "Apply". */
function SortModal({ gs, items, onClose, onDone }: { gs: PinGroup[]; items: Item[]; onClose: () => void; onDone: (n: number, was: PinGroup[]) => void }) {
  const { L, s } = useSettings(), loose = ungrouped(gs, items), by = new Map(items.map((i) => [i.id, i]));
  const [to, setTo] = useState<Moves>(() => new Map(loose.map((i) => [i.id, groupFor(i) || '']))), [fromAI, setFromAI] = useState<Set<string>>(new Set()), [every, setEvery] = useState(!loose.length);
  const [wait, setWait] = useState(''), [err, setErr] = useState(''), [msg, setMsg] = useState(''), [stop] = useState(() => ({ off: false })); useEffect(() => () => { stop.off = true; }, [stop]);
  const opts = choices(gs), news = [...new Set([...to.values()].filter((v) => v.startsWith('new:')))], label = (v: string) => (v.startsWith('new:') ? `${v.slice(4)} (${L('جديدة', 'new')})` : groupName(opts.find((g) => g.id === v)!, L));
  const list = [...to].filter(([id]) => by.has(id)).sort((a, b) => (a[1] ? 1 : 0) - (b[1] ? 1 : 0) || a[1].localeCompare(b[1])), moves: Moves = new Map(list.filter(([id, v]) => v && v !== groupOf(gs, id)));
  const ask = async () => {
    setErr(''); setMsg(''); setWait('…'); const some = every ? items : loose;
    try {
      const got = await askGroups(s.ai, gs, some, L, (n) => setWait(`${n}/${some.length}`)); if (stop.off) return;
      const next = new Map(to), ai = new Set<string>(); let n = 0;
      for (const [id, v] of got) { if (v === groupOf(gs, id)) continue; n++; next.set(id, v); ai.add(id); }
      setTo(next); setFromAI(ai); setMsg(n ? L(`اقترح على ${n} دوا. راجعيهن، وبعدين طبّقي.`, `It has a suggestion for ${n} medicines. Check them, then apply.`) : L('ما عندو شي يغيّرو: التصنيف تمام برأيه.', 'Nothing to change: it agrees with the sorting.'));
    } catch (e) { if (!stop.off) setErr(L('الذكاء الاصطناعي ما جاوب: ', 'The AI did not answer: ') + (e as Error).message); }
    if (!stop.off) setWait('');
  };
  const apply = async () => { let was: PinGroup[] = []; await changePins((all) => { was = all; return movePins(all, moves); }); onDone(moves.size, was); };
  return <Modal dirty={fromAI.size > 0} title={L('تصنيف الأدوية', 'Sort the medicines')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{L('إلغاء', 'Cancel')}</button><button className="btn pri" data-tour="sort-apply" disabled={!!wait || !moves.size} onClick={() => void apply()}><span>{L('طبّقي', 'Apply')} (<span className="num">{moves.size}</span>)</span></button></>}>
    <div className="small muted">{L('كل دوا ومجموعتو المقترحة. غيّري اللي مش مزبوط، وما بيتغيّر شي قبل «طبّقي».', 'Each medicine and the group suggested for it. Correct what is wrong; nothing changes before "Apply".')}<Help id="pos.sort" /></div>
    {s.ai.provider !== 'none' && (s.ai.provider === 'ollama' || !!s.ai.apiKey) && <div className="row" style={{ gap: 10 }}><button className="btn" data-tour="sort-ai" disabled={!!wait} onClick={() => void ask()}><Icon n="spark" />{L('اسألي الذكاء الاصطناعي', 'Ask the AI')}</button>{wait ? <span className="row small"><span className="spin" /><span className="num">{wait}</span></span> : <label className="check small"><input type="checkbox" checked={every} onChange={(e) => setEvery(e.target.checked)} />{L('يراجع كمان الأدوية المصنّفة', 'Also check the medicines already sorted')}</label>}</div>}
    {err && <div className="alert r small">{err}</div>}{msg && <div className="alert g small" role="status">{msg}</div>}
    <div className="sort-list">{list.map(([id, v]) => { const i = by.get(id)!, was = groupOf(gs, id); return <div key={id} data-sort-item={id}><ItemPic item={i} size={30} /><span><b>{fullName(i)}</b>{i.generic && <small className="muted">{i.generic}</small>}{fromAI.has(id) && <small><span className="pill g">{L('اقتراح AI', 'AI suggestion')}</span>{was && <> {L('كان بـ', 'was in')} «{label(was)}»</>}</small>}</span>
      <select className="in" value={v} aria-label={L('مجموعة', 'Group of') + ' ' + i.name} onChange={(e) => setTo(new Map(to).set(id, e.target.value))}><option value="">{L('بلا مجموعة', 'No group')}</option>{opts.map((g) => <option key={g.id} value={g.id}>{groupName(g, L)}</option>)}{news.map((n) => <option key={n} value={n}>{label(n)}</option>)}</select></div>; })}</div>
    {!list.length && <Empty>{L('كل الأدوية بمجموعات.', 'Every medicine is in a group.')}</Empty>}
  </Modal>;
}

/** Cards shown at once in a long group; the rest on request. */
const SHOW = 24;
interface Undo { text: string; back: () => Promise<unknown> }
/** The group that was open last, so searching or changing the tab does not lose it. */
let lastGroup = '';
/** The groups, and the medicines of the open one. Everything is changed here: × deletes at once (with "put it back"), the dashed tiles add, a drag moves. */
export function Groups({ items, stock, canEdit, inCart, press, onTap, extra, tools, start }: {
  items: Item[]; stock?: Map<string, number>; canEdit: boolean; inCart?: Map<string, number>; start?: string;
  press?: (i: Item) => object; onTap: (i: Item, el: HTMLElement) => void; extra?: (i: Item) => ReactNode; /** buttons for the open group */ tools?: (name: string, ids: string[]) => ReactNode;
}) {
  const { L } = useSettings(), saved = usePins();
  const [sel, setSel] = useState(start || lastGroup), [edit, setEdit] = useState(false), [undo, setUndo] = useState<Undo | null>(null), [form, setForm] = useState<PinGroup | 'new' | null>(null), [adding, setAdding] = useState(false);
  const pick = (id: string) => { lastGroup = id; setSel(id); };
  const sold = useLiveQuery(soldCounts, []), made = useLiveQuery(async () => ((await db.shared.get('pinsSorted'))?.value as { at: number; was?: PinGroup[] } | undefined) || null, []);
  const [sort, setSort] = useState(false), [full, setFull] = useState('');
  useEffect(() => { if (!undo) return; const t = setTimeout(() => setUndo(null), 9000); return () => clearTimeout(t); }, [undo]);
  const by = new Map(items.map((i) => [i.id, i])), have = (g: PinGroup) => g.ids.filter((id) => by.has(id));
  const all = saved || [], shown = edit ? all : all.filter((g) => have(g).length), open = shown.find((g) => g.id === sel) || shown[0], mine = open ? have(open) : [];
  const groupDrag = useDragOrder('pin-groups', shown.map((g) => g.id), (ids) => void changePins((gs) => [...gs].sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))));
  const itemDrag = useDragOrder('pin-items', mine, (ids) => { if (open) void changePins((gs) => gs.map((g) => (g.id === open.id ? { ...g, ids } : g))); });
  if (!saved || !sold) return null;
  const drop = async (g: PinGroup) => { const at = all.indexOf(g); await changePins((gs) => gs.filter((x) => x.id !== g.id)); setUndo({ text: L(`انحذفت مجموعة «${groupName(g, L)}»`, `"${groupName(g, L)}" was deleted`), back: () => putBack(g, at) }); };
  const take = async (i: Item) => { const g = open!, at = g.ids.indexOf(i.id); await pinItem(i.id, g.id, false); setUndo({ text: L(`انشال «${i.name}» من المجموعة`, `"${i.name}" was taken out`), back: () => putItemBack(g.id, i.id, at) }); };
  const loose = canEdit ? ungrouped(all, items).length : 0;
  const keep = (back: boolean) => db.transaction('rw', db.shared, async () => { const r = (await db.shared.get('pinsSorted'))?.value as { was?: PinGroup[] } | undefined; if (back && r?.was) await db.shared.put({ key: 'posPins', value: r.was }); await db.shared.put({ key: 'pinsSorted', value: { at: Date.now() } }); });
  const suggest = async () => { const was = all; await changePins((gs) => suggestPins(gs, items, sold)); setUndo({ text: L('جهّزتلك المجموعات. شيلي اللي ما بدك ياه.', 'The groups are ready. Remove what you do not want.'), back: () => changePins(() => was) }); };
  const x = (label: string, f: () => void, cls = 'grp-x', icon = 'x') => <button className={cls} aria-label={label} title={label} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); f(); }}><Icon n={icon} /></button>;
  return <div className="col" data-tour="grp-page" style={{ gap: 13 }}>
    {!shown.length && !edit ? <div className="card col" data-tour="grp-start" style={{ alignItems: 'center', textAlign: 'center', padding: 26 }}>
      <div className="row" style={{ justifyContent: 'center' }}>{['tabs-red', 'syrup-orange', 'cream-violet'].map((p) => <GroupPic key={p} pic={p} size={58} />)}</div>
      <b>{L('جمّعي أدويتك بمجموعات: مسكنات، أطفال، معدة…', 'Put your medicines in groups: painkillers, children, stomach…')}</b>
      <span className="small muted">{L('بتكبسي المجموعة، وبتطلع أدويتها قدّامك فوراً. ونفس المجموعات بتطلع بالبيع وبالأدوية وعلى كل الأجهزة.', 'Tap a group and its medicines are in front of you. The same groups show in Sell, in Medicines and on every device.')}</span>
      {canEdit && <div className="row" style={{ justifyContent: 'center' }}>{items.length > 0 && <button className="btn pri" data-tour="grp-suggest" onClick={() => void suggest()}><Icon n="spark" />{L('اقترحلي مجموعات', 'Suggest groups for me')}</button>}<button className="btn" onClick={() => setForm('new')}><Icon n="plus" />{L('مجموعة', 'Group')}</button></div>}
    </div> : <>
      {canEdit && made?.was && <div className="alert g spread" role="status" data-tour="grp-made" style={{ gap: 10, flexWrap: 'wrap' }}><span>{L('صنّفتلك الأدوية بمجموعات حسب شو بتفيد. راجعيهن، وغيّري اللي ما عجبك من «رتّبي».', 'Your medicines are sorted into groups by what they are for. Look through them, and change what you do not like under "Arrange".')}</span><span className="row" style={{ gap: 6 }}><button className="btn sm pri" onClick={() => void keep(false)}>{L('تمام', 'Good')}</button><button className="btn sm" onClick={() => void keep(true)}>{L('رجّعي متل قبل', 'Put it back')}</button></span></div>}
      <div className="grp-head"><h2>{edit ? L('عم ترتّبي المجموعات', 'Arranging the groups') : L('المجموعات', 'Groups')}<Help id="pos.pins" /></h2>
        {edit && all.some((g) => !have(g).length) && <button className="btn sm" onClick={() => void suggest()}><Icon n="spark" />{L('عبّي الفاضية', 'Fill the empty ones')}</button>}
        {canEdit && (edit || loose > 0) && <button className="btn sm" data-tour="grp-sort" onClick={() => setSort(true)}><Icon n="spark" />{loose > 0 ? <span>{L('بلا مجموعة', 'No group')} (<span className="num">{loose}</span>)</span> : L('راجعي التصنيف', 'Check the sorting')}</button>}
        {canEdit && <button className={'btn sm' + (edit ? ' pri' : '')} data-tour="grp-edit" aria-pressed={edit} onClick={() => { setEdit(!edit); setUndo(null); }}><Icon n={edit ? 'check' : 'move'} />{edit ? L('خلصت', 'Done') : L('رتّبي', 'Arrange')}</button>}</div>
      {edit && <div className="small muted">{L('× بتحذف، والقلم بيغيّر الاسم والصورة، والمنقّط بيضيف. ولتنقلي وحدة: اسحبيها (عالتلفون: كبسة مطوّلة شوي وبعدين اسحبي).', '× deletes, the pen changes name and picture, the dashed tile adds. To move one, drag it (on a phone: press for a moment, then drag).')}</div>}
      <div className={'grp-list' + (edit ? ' edit' : '')} data-tour="grp-list" role="group" aria-label={L('المجموعات', 'Groups')}>
        {groupDrag.ids.map((id) => { const g = all.find((k) => k.id === id); if (!g) return null; const on = open?.id === id, n = inCart ? g.ids.filter((k) => inCart.has(k)).length : 0, h = edit ? groupDrag.handle(id, true) : {}; return (
          <div key={id} className={'grp' + (groupDrag.dragging === id ? ' drag' : '')} {...(edit ? { 'data-sort-group': 'pin-groups', 'data-sort-id': id } : {})}>
            <button data-group={id} className={'pin-g' + (on ? ' on' : '')} aria-pressed={on} {...h} onClick={() => pick(id)}><GroupPic pic={g.pic} size={40} /><span>{groupName(g, L)}<small><span className="num">{have(g).length}</span> {L('دوا', 'medicines')}</small></span>{n > 0 && !edit && <i className="num">{n}</i>}</button>
            {edit && <>{x(L('حذف مجموعة', 'Delete the group') + ' ' + groupName(g, L), () => void drop(g))}{x(L('اسم وصورة', 'Name and picture of') + ' ' + groupName(g, L), () => setForm(g), 'grp-pen', 'pen')}</>}
          </div>); })}
        {edit && <button className="add-tile" data-tour="grp-add" onClick={() => setForm('new')}><Icon n="plus" />{L('مجموعة', 'Group')}</button>}
      </div>
      {open && <>
        <div className="grp-head"><h2>{groupName(open, L)} <span className="small muted num">{mine.length}</span></h2>{!edit && tools && mine.length > 0 && tools(groupName(open, L), mine)}</div>
        {edit && mine.length > FITS && <div className="alert small">{L('هالمجموعة كبرت، وعالتلفون بدها تمرير. الأحسن تقسميها لمجموعتين.', 'This group is long: on a phone it needs scrolling. Better split it in two.')}</div>}
        <div className={'pin-cards' + (edit ? ' edit' : '')} data-tour="grp-cards">{(edit || full === open.id ? itemDrag.ids : itemDrag.ids.slice(0, SHOW)).map((id) => { const i = by.get(id); if (!i) return null; const st = stock?.get(id) || 0; return (
          <div key={id} className={'pin-w' + (itemDrag.dragging === id ? ' drag' : '')} {...(edit ? { 'data-sort-group': 'pin-items', 'data-sort-id': id } : {})}>
            <button data-pin={id} data-in={edit ? undefined : inCart?.get(id)} className={'pin' + (stock && st <= 0 ? ' none' : '')} {...(edit ? itemDrag.handle(id, true) : { ...press?.(i), onClick: (e: React.MouseEvent<HTMLButtonElement>) => onTap(i, e.currentTarget) })}>
              <ItemPic item={i} size={34} /><b>{i.name}</b>{i.strength && <small>{i.strength}</small>}<Money v={i.price} />
              {stock && st <= i.minStock && <span className={'pill ' + (st <= 0 ? 'r' : 'a')}>{st <= 0 ? L('خالص', 'Out') : <>{L('باقي', 'left')} <Qty v={st} i={i} /></>}</span>}
            </button>{edit ? x(L('شيل', 'Take out') + ' ' + i.name, () => void take(i)) : extra?.(i)}</div>); })}
          {edit && <button className="add-tile" data-tour="grp-add-item" onClick={() => setAdding(true)}><Icon n="plus" />{L('دوا', 'Medicine')}</button>}
        </div>
        {!edit && full !== open.id && mine.length > SHOW && <button className="btn" style={{ alignSelf: 'center' }} onClick={() => setFull(open.id)}>{L('كل أدوية المجموعة', 'All of this group')} (<span className="num">{mine.length}</span>)</button>}</>}
    </>}
    {undo && <div className="undo-bar" role="status" data-tour="grp-undo"><span>{undo.text}</span><button onClick={() => { void undo.back(); setUndo(null); }}>{L('رجّعيها', 'Put it back')}</button></div>}
    {sort && <SortModal gs={all} items={items} onClose={() => setSort(false)} onDone={(n, was) => { setSort(false); setUndo({ text: L(`تصنّف ${n} دوا.`, `${n} medicines were sorted.`), back: () => changePins(() => was) }); }} />}
    {form && <GroupModal g={form === 'new' ? undefined : form} onClose={() => setForm(null)} onMade={(id) => { pick(id); setEdit(true); setAdding(true); }} />}
    {adding && open && <AddModal g={open} items={items} sold={sold} onClose={() => setAdding(false)} />}
  </div>;
}
