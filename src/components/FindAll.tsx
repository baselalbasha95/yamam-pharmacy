// One search box for everything (v0.40, top of the home page): a medicine (price and stock at once), a customer, or an invoice by its number.
import { useEffect, useRef, useState } from 'react';
import { db, stockSplit, type Item, type Sale } from '../db';
import { useSettings } from '../settings';
import { fmtDate, fullName, matches } from '../util';
import { queueCart } from '../cartQueue';
import { cardCode } from '../pages/Customers';
import { Receipt } from '../pages/POS';
import { ItemInfoModal } from './ItemInfo';
import { ItemPic } from './ItemPic';
import { Icon, Money, Qty } from './ui';
import type { Route } from '../App';

const latin = (v: string) => v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
const numberOf = (q: string) => { const n = q.toUpperCase().replace(/^#/, ''); return /^([A-Z0-9]+-)?\d+$/.test(n) ? n : ''; };
/** "15" finds A-15 and B-15; "a-15" only that one. */
async function byNumber(n: string): Promise<Sale[]> {
  const keys = (await db.sales.orderBy('no').uniqueKeys() as string[]).filter((k) => (n.includes('-') ? k.toUpperCase() === n : k.split('-').pop() === n));
  return keys.length ? (await db.sales.where('no').anyOf(keys).toArray()).sort((a, b) => b.at - a.at).slice(0, 4) : [];
}

async function look(t: string) {
  const all = await db.items.toArray(), st = await stockSplit(), cs = await db.customers.orderBy('name').toArray();
  const no = numberOf(t), sales = no ? await byNumber(no) : [];
  const items = all.filter((i) => matches(t, i.name, i.nameEn, fullName(i), i.generic, i.barcode, i.company)).slice(0, 6).map((i) => ({ i, st: st.get(i.id)?.usable || 0, old: st.get(i.id)?.expired || 0 }));
  return { t, items, customers: cs.filter((c) => matches(t, c.name, c.phone, cardCode(c.id))).slice(0, 5), sales };
}

export function FindAll({ go }: { go: (r: Route, p?: string) => void }) {
  const { L } = useSettings();
  const [q, setQ] = useState(''); const [open, setOpen] = useState(false);
  const [item, setItem] = useState<Item | null>(null); const [sale, setSale] = useState<Sale | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const t = latin(q).trim();
  const [res, setRes] = useState<Awaited<ReturnType<typeof look>> | null>(null);
  // read once per word, not a live query: while a device uploads its first copy, every write would start the search again and it would never finish
  useEffect(() => { if (!t) { setRes(null); return; } let on = true; look(t).then((x) => { if (on) setRes(x); }).catch(() => {}); return () => { on = false; }; }, [t]);
  useEffect(() => { const f = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener('pointerdown', f); return () => document.removeEventListener('pointerdown', f); }, []);
  const none = res && !res.items.length && !res.customers.length && !res.sales.length;
  const customer = (id: string) => { setQ(''); setOpen(false); go('customers', 'edit:' + id); };
  function enter() {
    if (!res || res.t !== t) return; // still looking
    const exact = res.items.find((x) => x.i.barcode === t);
    if (exact) setItem(exact.i);
    else if (res.items.length + res.customers.length + res.sales.length !== 1) return;
    else if (res.items[0]) setItem(res.items[0].i); else if (res.sales[0]) setSale(res.sales[0]); else customer(res.customers[0].id);
  }
  const shown = item && res?.items.find((x) => x.i.id === item.id);
  return (
    <div className="find-all" data-tour="home-find" ref={box}>
      <div className="find"><Icon n="search" /><input className="in" value={q} placeholder={L('دوا، زبون، أو رقم فاتورة…', 'Medicine, customer or invoice no.…')} aria-label={L('دوّري على أي شي', 'Search everything')} onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onKeyDown={(e) => { if (e.key === 'Enter') enter(); if (e.key === 'Escape') setOpen(false); }} />
        {q && <button className="find-x" onClick={() => setQ('')} aria-label={L('امسحي البحث', 'Clear the search')}><Icon n="x" /></button>}</div>
      {open && !!t && res && <div className="find-list">
        {res.items.length > 0 && <span className="find-h">{L('أدوية', 'Medicines')}</span>}
        {res.items.map(({ i, st }) => <button key={i.id} onClick={() => setItem(i)}><ItemPic item={i} size={34} /><span className="find-t"><b>{fullName(i)}</b>{i.generic && <small>{i.generic}</small>}</span><Money v={i.price} /><span className={'pill ' + (st <= 0 ? 'r' : st <= i.minStock ? 'a' : 'g')} title={L('متوفر', 'Stock')}><Qty v={st} i={i} /></span></button>)}
        {res.customers.length > 0 && <span className="find-h">{L('زبائن', 'Customers')}</span>}
        {res.customers.map((c) => <button key={c.id} onClick={() => customer(c.id)}><span className="cust-av on" aria-hidden="true">{c.name.trim().charAt(0)}</span><span className="find-t"><b>{c.name}</b>{c.phone && <small><span className="num">{c.phone}</span></small>}</span>{c.balance > 0 && <span className="pill r">{L('عليه', 'Owes')} <Money v={c.balance} /></span>}</button>)}
        {res.sales.length > 0 && <span className="find-h">{L('فواتير', 'Invoices')}</span>}
        {res.sales.map((x) => <button key={x.id} onClick={() => setSale(x)}><span className="cust-av"><Icon n="file" /></span><span className="find-t"><b className="num">{x.no}</b><small><span className="num">{fmtDate(x.at)}</span></small></span>{x.returned && <span className="pill r">{L('مرتجع', 'Returned')}</span>}<Money v={x.total} /></button>)}
        {none && <div className="find-none muted">{L('ما لقينا شي بهالاسم أو الرقم.', 'Nothing found with this name or number.')}</div>}
      </div>}
      {item && <ItemInfoModal item={item} stock={shown?.st || 0} expired={shown?.old} onClose={() => setItem(null)} onAdd={() => { queueCart([{ itemId: item.id, qty: 1 }]); setItem(null); go('pos'); }} on3D={() => go('shop', 'item:' + item.id)} />}
      {sale && <Receipt sale={sale} onClose={() => setSale(null)} />}
    </div>
  );
}
