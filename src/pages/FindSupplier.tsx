// "مين بيجيبو؟": for one medicine, which suppliers inside Syria and which from abroad can bring it (from purchase history and
// each supplier's uploaded price lists), and the order for the chosen one on WhatsApp. Abroad suppliers without history are listed
// too, so a medicine that is not in Syria can still be asked for.
import { typeAmount } from '../prices';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db, type Supplier } from '../db';
import { useSettings } from '../settings';
import { Empty, Money } from '../components/ui';
import { Help } from '../components/Help';
import { fullName, norm } from '../util';

const wa = (p?: string) => (p || '').replace(/[^\d]/g, '').replace(/^00/, '').replace(/^0/, '963');
type Hit = { s: Supplier; last?: { at: number; cost: number; name: string; itemId: string }; best?: boolean; fromList?: string };

export function FindSupplier({ initial = '' }: { initial?: string }) {
  const { L, s } = useSettings();
  const [q, setQ] = useState(initial); const [qty, setQty] = useState('1');
  const res = useLiveQuery(async () => {
    const k = norm(q.trim()); if (k.length < 2) return null;
    const [sups, purchases, refs, items] = await Promise.all([db.suppliers.toArray(), db.purchases.toArray(), db.drugref.toArray(), db.items.toArray()]);
    const names = new Map(items.map((i) => [i.id, fullName(i)])), ids = new Set(items.filter((i) => norm([fullName(i), i.nameEn, i.generic].join(' ')).includes(k)).map((i) => i.id));
    const hits = new Map<string, Hit>();
    for (const p of purchases) for (const l of p.lines) {
      if (!p.supplierId || (!ids.has(l.itemId) && !norm(l.name).includes(k))) continue;
      const sup = sups.find((x) => x.id === p.supplierId); if (!sup) continue;
      const h = hits.get(sup.id) || { s: sup };
      if (!h.last || p.at > h.last.at) h.last = { at: p.at, cost: l.cost, name: names.get(l.itemId) || l.name, itemId: l.itemId };
      hits.set(sup.id, h);
    }
    for (const r of refs) { // price lists uploaded for a supplier (the list name usually carries the supplier's name)
      if (!norm([r.name, r.strength, r.nameAr, r.strength, r.generic].join(' ')).includes(k)) continue;
      const sup = sups.find((x) => x.name && norm(r.source).includes(norm(x.name)));
      if (sup && !hits.has(sup.id)) hits.set(sup.id, { s: sup, fromList: r.source });
    }
    const all = [...hits.values()], low = new Map<string, number>(); // cheapest first; compared only when it is the same medicine and strength
    for (const h of all) if (h.last?.cost) low.set(h.last.itemId, Math.min(low.get(h.last.itemId) ?? Infinity, h.last.cost));
    for (const h of all) h.best = !!h.last?.cost && h.last.cost === low.get(h.last.itemId) && all.some((o) => o !== h && o.last?.itemId === h.last!.itemId && o.last.cost > h.last!.cost);
    all.sort((a, b) => (a.last?.cost || Infinity) - (b.last?.cost || Infinity) || 0);
    const local = all.filter((h) => !h.s.abroad);
    const abroad = all.filter((h) => h.s.abroad);
    const askAbroad = sups.filter((x) => x.abroad && !hits.has(x.id));
    return { local, abroad, askAbroad };
  }, [q]);
  const msg = (sup: Supplier) => `${L('مرحبا', 'Hello')} ${sup.rep || sup.name}، ${L('بدنا من عندكن', 'we would like')}: ${q.trim()} × ${qty || 1}\n${L('شو السعر وقديش بياخد ليوصل؟', 'What is the price and how long to deliver?')}\n${s.pharmacyName}`;
  const Row = ({ h, ask }: { h: Hit; ask?: boolean }) => (
    <div className="spread small" style={{ gap: 8, flexWrap: 'wrap', padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
      <div className="col" style={{ gap: 2 }}>
        <b>{h.s.name}{h.s.abroad && h.s.country ? ` · ${h.s.country}` : ''} {h.best && <span className="pill g" data-tour="find-best">{L('الأرخص', 'Cheapest')}</span>}</b>
        <span className="muted">
          {h.last ? <>{L('آخر مرة', 'Last')}: {h.last.name} <Money v={h.last.cost} /> · <span className="num">{new Date(h.last.at).toLocaleDateString('en-GB')}</span></> : h.fromList ? <>{L('موجود بنشرتو', 'In their price list')}: {h.fromList}</> : ask ? L('ما جبنا منو قبل، بس فيكي تسأليه', 'No history; you can ask') : ''}
          {h.s.leadDays ? <> · {L('بيوصل خلال', 'delivers in')} <span className="num">{h.s.leadDays}</span> {L('يوم', 'days')}</> : null}
          {h.s.payment ? <> · {h.s.payment}</> : null}
        </span>
      </div>
      {h.s.phone ? <a className="btn sm pri" target="_blank" rel="noreferrer" href={`https://wa.me/${wa(h.s.phone)}?text=${encodeURIComponent(msg(h.s))}`}>{L('جهّزي الطلبية واتساب', 'Order on WhatsApp')}</a> : <span className="muted">{L('ما في رقم', 'No phone')}</span>}
    </div>);
  return (
    <div className="card col" style={{ gap: 10 }} data-tour="find-supplier">
      <div className="spread"><b>{L('مين بيجيب هالدوا؟', 'Who can bring this medicine?')}</b><Help id="suppliers.find" /></div>
      <div className="row" style={{ gap: 6 }}>
        <input className="in" style={{ flex: 1 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('اسم الدوا أو المادة الفعالة', 'Medicine or active ingredient')} aria-label={L('اسم الدوا', 'Medicine')} />
        <input className="in" style={{ width: 80 }} inputMode="numeric" value={qty} onChange={(e) => setQty(typeAmount(e.target.value, qty).replace(/\D/g, ''))} aria-label={L('الكمية', 'Qty')} />
      </div>
      {res === null || res === undefined ? <span className="small muted">{L('اكتبي اسم الدوا، وبيطلعلك مين جابو قبل من جوّا سوريا ومن برّا، ومين من الموردين الخارجيين فيكي تسأليه.', 'Type a medicine: you see who supplied it before inside Syria and from abroad, and which abroad suppliers you can ask.')}</span> : <>
        <b className="small">{L('من جوّا سوريا', 'Inside Syria')}</b>
        {res.local.length ? res.local.map((h) => <Row key={h.s.id} h={h} />) : <span className="small muted">{L('ما في مورد محلي جابو قبل.', 'No local supplier brought it before.')}</span>}
        <b className="small">{L('من برّا سوريا', 'From abroad')}</b>
        {res.abroad.map((h) => <Row key={h.s.id} h={h} />)}
        {res.askAbroad.map((x) => <Row key={x.id} h={{ s: x }} ask />)}
        {!res.abroad.length && !res.askAbroad.length && <Empty>{L('ما في موردين من برّا لسا. ضيفي مورد وعلّمي "من برّا سوريا".', 'No abroad suppliers yet. Add one and tick "From abroad".')}</Empty>}
      </>}
    </div>
  );
}
