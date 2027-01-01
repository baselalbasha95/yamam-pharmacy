// Pinned medicines on the sell page (v0.43): the groups' pictures, the window that fills and arranges them, and the chips on a medicine's details.
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid, type Item } from '../db';
import { useSettings } from '../settings';
import { changePins, FITS, groupName, pinItem, QUICK, usePins, type PinGroup } from '../pins';
import { PACK_COLORS } from '../lookPacks';
import { fullName, matches } from '../util';
import { Empty, Field, Icon, Modal } from './ui';
import { Help } from './Help';
import { ItemPic } from './ItemPic';
import { Grip, useDragOrder } from './Sortable';

const FORMS = ['box', 'tabs', 'caps', 'gel', 'fizz', 'sachet', 'syrup', 'liquid', 'drops', 'spray', 'inhaler', 'cream', 'wash', 'shot'];
const DOT: Record<string, string> = { red: '#e5484d', blue: '#3b82f6', teal: '#14a89a', violet: '#8b5cf6', orange: '#f0892b', pink: '#ec5f9a' };
export function GroupPic({ pic, size = 40 }: { pic: string; size?: number }) { return <img className="pin-pic" src={`./looks/${pic}.webp`} alt="" width={size} height={size} draggable={false} />; }

/** On a medicine's details: which groups it is pinned in, one tap each. */
export function PinChips({ item }: { item: Item }) {
  const { L } = useSettings(); const gs = usePins();
  if (!gs) return null;
  return <div className="col small" data-tour="pos-pin-item" style={{ gap: 6 }}><b>{L('ثبّتيه بصفحة البيع', 'Pin it on the sell page')}</b><div className="row" style={{ gap: 6 }}>{gs.map((g) => { const on = g.ids.includes(item.id); return <button key={g.id} className={'chip' + (on ? ' on' : '')} aria-pressed={on} onClick={() => void pinItem(item.id, g.id, !on)}>{groupName(g, L)}</button>; })}</div></div>;
}

export function PinsModal({ items, start, onClose }: { items: Item[]; start?: string; onClose: () => void }) {
  const { L } = useSettings(); const gs = usePins();
  const [sel, setSel] = useState(start || QUICK); const [q, setQ] = useState('');
  const sold = useLiveQuery(async () => { const m = new Map<string, number>(); for (const s of await db.sales.where('at').above(Date.now() - 30 * 864e5).toArray()) if (!s.returned) for (const l of s.lines) m.set(l.itemId, (m.get(l.itemId) || 0) + 1); return m; }, []);
  const g = gs?.find((x) => x.id === sel) || gs?.[0], by = new Map(items.map((i) => [i.id, i])), mine = (g?.ids || []).filter((id) => by.has(id));
  const set = (p: Partial<PinGroup>) => changePins((all) => all.map((x) => (x.id === g!.id ? { ...x, ...p } : x)));
  const drag = useDragOrder('pin-items', mine, (ids) => void set({ ids }));
  if (!gs || !g) return null;
  const best = [...items].sort((a, b) => (sold?.get(b.id) || 0) - (sold?.get(a.id) || 0)), k = gs.indexOf(g), [form, color] = g.pic.split('-');
  const found = best.filter((i) => !g.ids.includes(i.id) && matches(q, i.name, i.nameEn, i.generic, i.barcode, i.company)).slice(0, q ? 30 : 12);
  const top = best.filter((i) => sold?.get(i.id)).slice(0, 12);
  const shift = (d: number) => changePins((all) => { const a = all.findIndex((x) => x.id === g.id), b = a + d; if (b < 0 || b >= all.length) return all; const n = [...all]; [n[a], n[b]] = [n[b], n[a]]; return n; });
  const add = async () => { const id = uid(); await changePins((all) => [...all, { id, name: L('مجموعة جديدة', 'New group'), pic: 'box-blue', ids: [] }]); setSel(id); setQ(''); };
  const drop = async () => { if (mine.length && !confirm(L(`حذف مجموعة «${groupName(g, L)}»؟ الأدوية نفسها ما بيصير عليها شي، بس بينشال تثبيتها من هالمجموعة.`, `Delete the group "${groupName(g, L)}"? The medicines stay, they are only unpinned from it.`))) return; await changePins((all) => all.filter((x) => x.id !== g.id)); setSel(QUICK); };
  return (
    <Modal title={L('الأدوية المثبّتة', 'Pinned medicines')} onClose={onClose} footer={<button className="btn pri" data-tour="pins-done" onClick={onClose}>{L('خلصت', 'Done')}</button>}>
      <div className="small muted">{L('اختاري مجموعة، وعلّمي الأدوية اللي بدك ياها فيها. بتطلع بصفحة البيع على كل الأجهزة.', 'Pick a group and tick the medicines you want in it. They show on the sell page on every device.')}<Help id="pos.pins" /></div>
      <div className="row" data-tour="pins-groups" style={{ gap: 6 }}>{gs.map((x) => <button key={x.id} className={'chip' + (x.id === g.id ? ' on' : '')} aria-pressed={x.id === g.id} onClick={() => { setSel(x.id); setQ(''); }}>{groupName(x, L)} <span className="num">{x.ids.filter((id) => by.has(id)).length}</span></button>)}<button className="chip" onClick={add}>+ {L('مجموعة', 'Group')}</button></div>
      <div className="card col" style={{ padding: 12, gap: 10 }}>
        <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-end' }}><GroupPic pic={g.pic} size={52} /><div style={{ flex: 1, minWidth: 0 }}><Field label={L('اسم المجموعة', 'Group name')}><input key={g.id} className="in" maxLength={24} defaultValue={groupName(g, L)} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== groupName(g, L)) void set({ name: v }); }} /></Field></div></div>
        <details><summary className="small" style={{ cursor: 'pointer', fontWeight: 700, minHeight: 32 }}>{L('الصورة، المكان، الحذف', 'Picture, place, delete')}</summary><div className="col" style={{ gap: 10, marginTop: 6 }}>
          <div className="pin-forms">{FORMS.map((f) => <button key={f} className={f === form ? 'on' : ''} aria-pressed={f === form} aria-label={L('صورة', 'Picture') + ' ' + f} onClick={() => void set({ pic: `${f}-${color}` })}><GroupPic pic={`${f}-${color}`} size={40} /></button>)}</div>
          <div className="row" style={{ gap: 8 }}>{PACK_COLORS.map((c) => <button key={c} className={'pin-dot' + (c === color ? ' on' : '')} style={{ background: DOT[c] }} aria-pressed={c === color} aria-label={L('لون', 'Colour') + ' ' + c} onClick={() => void set({ pic: `${form}-${c}` })} />)}</div>
          <div className="row"><button className="btn sm" disabled={k <= 0} onClick={() => void shift(-1)}>{L('لقدّام', 'Earlier')}</button><button className="btn sm" disabled={k >= gs.length - 1} onClick={() => void shift(1)}>{L('لورا', 'Later')}</button>{g.id !== QUICK && <button className="btn sm ghost danger" onClick={drop}>{L('حذف المجموعة', 'Delete the group')}</button>}</div>
        </div></details>
        {g.id === QUICK && !mine.length && top.length > 0 && <button className="btn" data-tour="pins-top" onClick={() => void set({ ids: top.map((i) => i.id) })}><Icon n="chart" />{L('عبّيها بأكتر أدوية انباعت هالشهر', 'Fill it with this month\'s best sellers')}</button>}
        {mine.length > FITS && <div className="alert small">{L('هالمجموعة كبرت، وعالتلفون بدها تمرير. الأحسن تقسميها لمجموعتين.', 'This group is long: on a phone it needs scrolling. Better split it in two.')}</div>}
        {mine.length ? <div className="pin-list" data-tour="pins-list">{drag.ids.map((id) => { const i = by.get(id)!; return <div key={id} data-sort-group="pin-items" data-sort-id={id} className={drag.dragging === id ? 'drag' : ''}><Grip label={L('اسحبي لترتّبي', 'Drag to arrange')} {...drag.handle(id)} /><span>{fullName(i)}</span><button className="btn sm ghost danger" aria-label={L('شيل', 'Unpin') + ' ' + i.name} onClick={() => void pinItem(id, g.id, false)}><Icon n="x" /></button></div>; })}</div> : <Empty>{L('لسا ما في أدوية بهالمجموعة.', 'No medicines in this group yet.')}</Empty>}
      </div>
      <div className="find"><Icon n="search" /><input className="in" data-tour="pins-search" placeholder={L('دوّري على دوا لتضيفيه…', 'Search for a medicine to add…')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={L('بحث', 'Search')} /></div>
      <div className="pin-list">{found.map((i) => <button key={i.id} data-pin-add={i.id} onClick={() => void pinItem(i.id, g.id, true)}><ItemPic item={i} size={30} /><span>{fullName(i)}</span><Icon n="plus" /></button>)}</div>
      {q && !found.length && <Empty>{L('ما في نتائج.', 'No results.')}</Empty>}
    </Modal>
  );
}
