import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../db';
import { useSettings } from '../settings';
import { Help } from '../components/Help';
import { Empty, Icon, Money, payLabel, Qty, Skeleton } from '../components/ui';
import { Count, Timeline } from '../components/Timeline';
import { useAuth } from '../auth';
import { lineQty, plainQty } from '../parts';
import { ExpiredLoss } from './ExpiredLoss';
import AuditLog from './AuditLog';
import MonthlyReport from './MonthlyReport';
import { addDays, daysUntil, fmtDate, fullName, startOfDay, toCSV, today } from '../util';
import { downloadText } from '../saveFile';

export default function Reports() {
  const { L, s, money } = useSettings();
  const [from, setFrom] = useState(addDays(today(), -29));
  const [to, setTo] = useState(today());
  const [preset, setPreset] = useState('d30');
  const PRESETS: [string, string][] = [['today', L('اليوم', 'Today')], ['yesterday', L('أمس', 'Yesterday')], ['d7', L('آخر 7 أيام', 'Last 7 days')], ['d30', L('آخر 30 يوم', 'Last 30 days')], ['month', L('هالشهر', 'This month')], ['lastmonth', L('الشهر الماضي', 'Last month')], ['d90', L('آخر 3 أشهر', 'Last 3 months')], ['year', L('هالسنة', 'This year')], ['custom', L('فترة محدّدة…', 'Custom range…')]];
  const pick = (k: string) => {
    setPreset(k); const t = today();
    if (k === 'today') { setFrom(t); setTo(t); } else if (k === 'yesterday') { setFrom(addDays(t, -1)); setTo(addDays(t, -1)); }
    else if (k === 'd7') { setFrom(addDays(t, -6)); setTo(t); } else if (k === 'd30') { setFrom(addDays(t, -29)); setTo(t); } else if (k === 'd90') { setFrom(addDays(t, -89)); setTo(t); }
    else if (k === 'month') { setFrom(t.slice(0, 8) + '01'); setTo(t); } else if (k === 'year') { setFrom(t.slice(0, 5) + '01-01'); setTo(t); }
    else if (k === 'lastmonth') { const end = addDays(t.slice(0, 8) + '01', -1); setFrom(end.slice(0, 8) + '01'); setTo(end); }
  };
  const { can } = useAuth();
  // the days timeline (same as Home): 120 days of daily sales, the bars of the chosen period lit
  const N = 120, tlFirst = addDays(today(), -(N - 1));
  const strip = useLiveQuery(async () => { const f0 = startOfDay(tlFirst), v = Array(N).fill(0) as number[]; for (const x of await db.sales.where('at').aboveOrEqual(f0).toArray()) if (!x.returned) { const k = Math.floor((x.at - f0) / 864e5); if (k >= 0 && k < N) v[k] += x.total; } return v; }, [tlFirst]);
  const span = Math.round((startOfDay(to) - startOfDay(from)) / 864e5) + 1;
  const shift = (n: number) => { let f = addDays(from, n * span), t = addDays(to, n * span); if (t > today()) { t = today(); f = addDays(t, -(span - 1)); } setPreset('custom'); setFrom(f); setTo(t); };
  const [tab, setTab] = useState<'reports' | 'audit'>('reports');
  const users = useLiveQuery(() => db.users.toArray(), []) || [];
  const r = useLiveQuery(async () => {
    const [sales, batches, items, pays, purchases, suppliers, moves] = await Promise.all([
      db.sales.where('at').between(startOfDay(from), startOfDay(addDays(to, 1))).toArray(), db.batches.toArray(), db.items.toArray(),
      db.payments.where('at').between(startOfDay(from), startOfDay(addDays(to, 1))).toArray(), db.purchases.where('at').between(startOfDay(from), startOfDay(addDays(to, 1))).toArray(),
      db.suppliers.toArray(), db.moves.where('at').between(startOfDay(from) - 6e4, startOfDay(addDays(to, 1)) + 6e4).toArray(),
    ]);
    const live = sales.filter((x) => !x.returned);
    // two packs of one medicine share a name: show the strength / pack too (old invoices kept only the name)
    const itemById = new Map(items.map((i) => [i.id, i])), nameOf = (id: string, was: string) => { const i = itemById.get(id); return i ? fullName(i) : was; };
    const revenue = live.reduce((a, x) => a + x.total, 0);
    const cost = live.reduce((a, x) => a + x.lines.reduce((c, l) => c + l.cost * l.qty, 0), 0);
    const byMethod = new Map<string, number>();
    live.forEach((x) => byMethod.set(x.method, (byMethod.get(x.method) || 0) + x.total));
    const byUser = new Map<string, { n: number; v: number }>();
    live.forEach((x) => { const k = x.userId || '-'; const o = byUser.get(k) || { n: 0, v: 0 }; o.n++; o.v += x.total; byUser.set(k, o); });
    const byItem = new Map<string, { id: string; name: string; qty: number; rev: number; profit: number }>();
    live.forEach((x) => x.lines.forEach((l) => { const o = byItem.get(l.itemId) || { id: l.itemId, name: nameOf(l.itemId, l.name), qty: 0, rev: 0, profit: 0 }; o.qty += l.qty; o.rev += l.qty * l.price; o.profit += l.qty * (l.price - l.cost); byItem.set(l.itemId, o); }));
    // profit by supplier (idea 10): each sale took its boxes from batches (FEFO); a batch knows the supplier it came from and its cost
    const saleById = new Map(live.map((x) => [x.id, x])), batchById = new Map(batches.map((b) => [b.id, b]));
    const bySup = new Map<string, { qty: number; rev: number; cost: number }>();
    for (const m of moves) {
      if (!m.ref.startsWith('sale:') || m.delta >= 0) continue; const sale = saleById.get(m.ref.slice(5)); if (!sale) continue;
      const line = sale.lines.find((l) => l.itemId === m.itemId); if (!line) continue; const b = batchById.get(m.batchId), q = -m.delta;
      const k = b?.supplierId || '-', o = bySup.get(k) || { qty: 0, rev: 0, cost: 0 }; o.qty += q; o.rev += q * line.price; o.cost += q * (b ? b.cost : line.cost); bySup.set(k, o);
    }
    const supplierProfit = [...bySup].map(([id, o]) => ({ id, name: id === '-' ? '' : suppliers.find((x) => x.id === id)?.name || '?', ...o, profit: o.rev - o.cost })).sort((a, b) => b.profit - a.profit);
    const perDay = new Map<string, number>(); for (const x of live) { const k = fmtDate(x.at); perDay.set(k, (perDay.get(k) || 0) + x.total); }
    const days: { d: string; v: number }[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) days.push({ d, v: perDay.get(d) || 0 });
    const stockValue = batches.filter((b) => b.qty > 0).reduce((a, b) => a + b.qty * b.cost, 0);
    const retailValue = batches.filter((b) => b.qty > 0).reduce((a, b) => a + b.qty * (items.find((i) => i.id === b.itemId)?.price || 0), 0);
    const expiring = batches.filter((b) => b.qty > 0 && daysUntil(b.expiry) <= s.expiryWarnDays).sort((a, b) => a.expiry.localeCompare(b.expiry)).map((b) => ({ ...b, name: nameOf(b.itemId, '?') }));
    return { itemById, nameOf, supplierProfit, byUser: [...byUser], live, revenue, cost, byMethod: [...byMethod], top: [...byItem.values()].sort((a, b) => b.rev - a.rev), days, stockValue, retailValue, expiring, returned: sales.length - live.length, collected: pays.filter((p) => p.customerId).reduce((a, p) => a + p.amount, 0), bought: purchases.reduce((a, p) => a + p.total, 0) };
  }, [from, to, s.expiryWarnDays]);
  if (tab === 'audit') return <><div className="head"><h1>{L('التقارير', 'Reports')}</h1></div><ReportTabs tab={tab} setTab={setTab} owner={can('users')} /><AuditLog /></>;
  if (!r) return <Skeleton kind="dash" />;
  // a long period cannot show one bar per day (a year = 365 bars with no room): group by week, then by month
  const by = r.days.length <= 62 ? 'day' : r.days.length <= 200 ? 'week' : 'month';
  const bars: { d: string; v: number }[] = [];
  r.days.forEach((d, i) => { const k = by === 'day' ? d.d : by === 'month' ? d.d.slice(0, 7) : r.days[i - (i % 7)].d; const last = bars[bars.length - 1]; if (last && last.d === k) last.v += d.v; else bars.push({ d: k, v: d.v }); });
  const max = Math.max(1, ...bars.map((d) => d.v));
  const topMax = Math.max(1, ...r.top.slice(0, 10).map((t) => t.rev));

  return (
    <>
      <div className="head"><h1>{L('التقارير', 'Reports')}<Help id="reports" /></h1>
        <ReportTabs tab={tab} setTab={setTab} owner={can('users')} />
        <div className="row rep-period" data-tour="rep-period"><select className="in" aria-label={L('الفترة', 'Period')} value={preset} onChange={(e) => pick(e.target.value)}>{PRESETS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
          {preset === 'custom' ? <><input type="date" className="in" aria-label={L('من', 'From')} value={from} max={to} onChange={(e) => setFrom(e.target.value)} /><span className="muted">{L('←', '→')}</span><input type="date" className="in" aria-label={L('إلى', 'To')} value={to} min={from} onChange={(e) => setTo(e.target.value)} /></> : <span className="small muted"><span className="num">{from}</span>{from !== to && <> {L('←', '→')} <span className="num">{to}</span></>}</span>}</div></div>
      <div className="grid">
        <div className="card stat"><span className="k">{L('المبيعات', 'Revenue')}</span><span className="v"><Count money v={r.revenue} /></span><span className="small muted"><span className="num">{r.live.length}</span> {L('فاتورة', 'invoices')} · <span className="num">{r.returned}</span> {L('مرتجع', 'returned')}</span></div>
        {can('profit') && <div className="card stat"><span className="k">{L('الربح الإجمالي', 'Gross profit')}</span><span className="v"><Count money v={r.revenue - r.cost} /></span><span className="small muted">{L('هامش', 'Margin')} <span className="num">{r.revenue ? Math.round(((r.revenue - r.cost) / r.revenue) * 100) : 0}%</span></span></div>}
        {can('profit') && <div className="card stat"><span className="k">{L('قيمة المخزون (كلفة)', 'Stock value (cost)')}</span><span className="v"><Money v={r.stockValue} /></span><span className="small muted">{L('بسعر المبيع', 'At retail')} {money(r.retailValue)}</span></div>}
        <div className="card stat"><span className="k">{L('مشتريات الفترة', 'Purchases in period')}</span><span className="v"><Money v={r.bought} /></span><span className="small muted">{L('ديون محصّلة', 'Debts collected')} {money(r.collected)}</span></div>
      </div>
      <div className="card col"><h2>{by === 'day' ? L('المبيعات اليومية', 'Daily sales') : by === 'week' ? L('المبيعات كل أسبوع', 'Weekly sales') : L('المبيعات كل شهر', 'Monthly sales')}</h2>
        <div className="bars" key={from + to} style={{ gap: bars.length > 40 ? 2 : 4 }} dir="ltr" role="img" aria-label={L('مخطط المبيعات', 'Sales chart')}>{bars.map((d) => <div key={d.d} className="b" style={{ height: `${(d.v / max) * 100}%` }} title={`${d.d}: ${money(d.v)}`} />)}</div>
        <div className="spread small muted" dir="ltr"><span className="num">{from}</span><span className="num">{to}</span></div>
        {strip && <div data-tour="rep-time" className="dash-time-in"><Timeline days={strip} first={tlFirst} from={from < tlFirst ? tlFirst : from} to={to} hint={L('اسحبي عالشريط من يوم ليوم لتختاري فترة، أو اكبسي ليوم واحد', 'Drag along the bar from one day to another to pick a period, or tap for one day')} onRange={(f, t) => { setPreset('custom'); setFrom(f); setTo(t); }} onPick={(d) => { setPreset('custom'); setFrom(d); setTo(d); }} onShift={shift} onLive={() => pick(preset === 'custom' ? (span === 1 ? 'today' : span <= 7 ? 'd7' : 'd30') : preset)} L={L} bare /></div>}</div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))' }}>
        <div className="card col"><h2>{L('الأكثر مبيعاً', 'Top sellers')}</h2>
          {r.top.slice(0, 10).map((t) => <div key={t.id} className="col" style={{ gap: 4 }}><div className="spread small"><span>{t.name} · <Qty v={t.qty} i={r.itemById.get(t.id)} /></span><Money v={t.rev} /></div><div className="hbar"><i style={{ width: `${(t.rev / topMax) * 100}%` }} /></div></div>)}
          {!r.top.length && <Empty>—</Empty>}</div>
        <div className="card col"><h2>{L('حسب طريقة الدفع', 'By payment method')}</h2>
          {r.byMethod.map(([m, v]) => <div key={m} className="col" style={{ gap: 4 }}><div className="spread small"><span>{payLabel(m, L)}</span><Money v={v} /></div><div className="hbar"><i style={{ width: `${(v / Math.max(1, r.revenue)) * 100}%` }} /></div></div>)}</div>
        <div className="card col"><h2>{L('حسب الموظف', 'By staff member')}</h2>
          {r.byUser.map(([u, o]) => <div key={u} className="col" style={{ gap: 4 }}><div className="spread small"><span>{users.find((x) => x.id === u)?.name || L('غير معروف', 'Unknown')} · <span className="num">{o.n}</span></span><Money v={o.v} /></div><div className="hbar"><i style={{ width: `${(o.v / Math.max(1, r.revenue)) * 100}%` }} /></div></div>)}</div>
      </div>
      {can('profit') && <div className="card col" data-tour="rep-suppliers"><h2>{L('الربح حسب المورد', 'Profit by supplier')}</h2>
        <span className="small muted">{L('من وين إجت البضاعة اللي انباعت بهالفترة، وقديش ربّحت (المبيع ناقص كلفة الدفعة اللي انسحبت منها).', 'Where the goods sold in this period came from, and what they earned (sale price minus the cost of the batch they were taken from).')}</span>
        {r.supplierProfit.map((o) => <div key={o.id} className="col" style={{ gap: 4 }}><div className="spread small"><span><b>{o.name || L('بلا مورد (رصيد أول مدة أو جرد)', 'No supplier (opening stock or count)')}</b> · <span className="num">{plainQty(o.qty)}</span> {L('علبة', 'boxes')}</span><span className="row" style={{ gap: 6 }}><Money v={o.profit} /><span className="muted"><span className="num">{o.rev ? Math.round((o.profit / o.rev) * 100) : 0}%</span></span></span></div><div className="hbar"><i style={{ width: `${(Math.max(0, o.profit) / Math.max(1, ...r.supplierProfit.map((x) => x.profit))) * 100}%` }} /></div></div>)}
        {!r.supplierProfit.length && <Empty>—</Empty>}</div>}
      <div className="card col"><div className="spread"><h2>{L('تقرير الصلاحية', 'Expiry report')}</h2><span className="pill a">{L('خلال', 'Within')} <span className="num">{s.expiryWarnDays}</span> {L('يوم', 'days')}</span></div>
        <div className="scroll"><table className="tbl stack exp-rows" data-tour="rep-expiry"><thead><tr><th>{L('الصنف', 'Item')}</th><th>{L('الانتهاء', 'Expiry')}</th><th>{L('الكمية', 'Qty')}</th><th>{L('القيمة', 'Value')}</th></tr></thead>
          <tbody>{r.expiring.map((b) => <tr key={b.id}><td data-l={L('الصنف', 'Item')}>{b.name}</td><td data-l={L('الانتهاء', 'Expiry')}><span className={'pill ' + (daysUntil(b.expiry) < 0 ? 'r' : 'a')}><span className="num">{b.expiry}</span></span></td><td data-l={L('الكمية', 'Qty')}><Qty v={b.qty} i={r.itemById.get(b.itemId)} /></td><td data-l={L('القيمة', 'Value')}>{can('profit') ? <Money v={b.qty * b.cost} /> : '—'}</td></tr>)}</tbody></table></div>
        {!r.expiring.length && <Empty>{L('ما في شي قرب ينتهي', 'Nothing expiring')}</Empty>}</div>
      {can('profit') && <ExpiredLoss />}
      {can('ai.data') && <MonthlyReport />}
      <div className="row">
        <button className="btn" onClick={() => downloadText(`sales-${from}-${to}.csv`, toCSV([['no', 'date', 'items', 'total', 'paid', 'method', 'returned'], ...r.live.map((x) => [x.no, fmtDate(x.at), x.lines.map((l) => `${r.nameOf(l.itemId, l.name)} x${lineQty(l, L)}`).join(' | '), x.total, x.paid, x.method, x.returned ? 1 : 0])]), 'text/csv')}><Icon n="download" />{L('تصدير المبيعات', 'Export sales')}</button>
        <button className="btn" onClick={() => downloadText(`top-items-${from}-${to}.csv`, toCSV([['item', 'qty', 'revenue', ...(can('profit') ? ['profit'] : [])], ...r.top.map((t) => [t.name, plainQty(t.qty), t.rev, ...(can('profit') ? [t.profit] : [])])]), 'text/csv')}><Icon n="download" />{L('تصدير الأصناف', 'Export items')}</button>
      </div>
    </>
  );
}

function ReportTabs({ tab, setTab, owner }: { tab: string; setTab: (t: 'reports' | 'audit') => void; owner: boolean }) {
  const { L } = useSettings();
  if (!owner) return null;
  return <div className="tabs"><button className={'tab' + (tab === 'reports' ? ' on' : '')} onClick={() => setTab('reports')}>{L('المبيعات', 'Sales')}</button><button className={'tab' + (tab === 'audit' ? ' on' : '')} onClick={() => setTab('audit')}>{L('سجل النشاط', 'Activity log')}</button></div>;
}
