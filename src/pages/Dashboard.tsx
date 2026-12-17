import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { db } from '../db';
import { useSettings } from '../settings';
import { Help } from '../components/Help';
import { useNav } from '../App';
import { Icon, Money, Num, payLabel, Skeleton } from '../components/ui';
import type { ReactNode } from 'react';
import { addDays, daysUntil, fmtDate, startOfDay, today } from '../util';
import { useAuth } from '../auth';
import { dueRefills } from './Refills';
import { InstallButton } from '../components/InstallButton';
import { AutoToday } from '../components/AutoToday';
import { dailyBriefing } from '../auto';
import { ONLINE_MS, myPresenceId, useOnline } from '../presence';
import { roleLabel } from '../auth';

type Smart = { runOut: { name: string; days: number }[]; oldDebts: { id: string; name: string; balance: number; days: number }[]; oldEx: { id: string; name: string; days: number }[] };
/** Things the plain counters miss: stock that will run out soon at today's pace, debts with no payment for a month, supplier exchanges waiting too long. */
async function smartAlerts(items: { id: string; name: string; strength?: string; minStock: number }[], stock: Map<string, number>, low: { id: string }[]): Promise<Smart> {
  const now = Date.now(), DAY = 864e5;
  const sold = new Map<string, number>();
  for (const x of await db.sales.where('at').aboveOrEqual(now - 30 * DAY).toArray()) if (!x.returned) for (const l of x.lines) sold.set(l.itemId, (sold.get(l.itemId) || 0) + l.qty);
  const lowIds = new Set(low.map((i) => i.id));
  const runOut = items.filter((i) => !lowIds.has(i.id) && (sold.get(i.id) || 0) >= 3 && (stock.get(i.id) || 0) > 0)
    .map((i) => ({ name: [i.name, i.strength].filter(Boolean).join(' '), days: Math.floor((stock.get(i.id) || 0) / ((sold.get(i.id) || 0) / 30)) }))
    .filter((x) => x.days <= 7).sort((a, b) => a.days - b.days);
  const ledger = (await db.ledger.toArray()).filter((e) => e.party === 'customer');
  const lastPay = new Map<string, number>(), firstOwe = new Map<string, number>();
  for (const e of ledger) {
    if (e.delta < 0) lastPay.set(e.partyId, Math.max(lastPay.get(e.partyId) || 0, e.at));
    else firstOwe.set(e.partyId, Math.min(firstOwe.get(e.partyId) || Infinity, e.at));
  }
  const oldDebts = (await db.customers.toArray()).filter((c) => c.balance > 0).map((c) => {
    const since = Math.max(lastPay.get(c.id) || 0, firstOwe.get(c.id) || now);
    return { id: c.id, name: c.name, balance: c.balance, days: Math.floor((now - since) / DAY) };
  }).filter((c) => c.days >= 30).sort((a, b) => b.balance - a.balance);
  const sups = new Map((await db.suppliers.toArray()).map((x) => [x.id, x.name]));
  const oldEx = (await db.exchanges.where('status').equals('open').toArray()).map((x) => ({ id: x.id, name: sups.get(x.supplierId) || '—', days: Math.floor((now - x.at) / DAY) })).filter((x) => x.days >= 14);
  return { runOut, oldDebts, oldEx };
}

/** A number that rolls from the value it showed before to the new one (only when motion is on). */
function Count({ v, money }: { v: number; money?: boolean }) {
  const [shown, setShown] = useState(v); const from = useRef(0); const first = useRef(true);
  useEffect(() => {
    const a = first.current ? 0 : from.current; first.current = false;
    if (document.documentElement.dataset.motion !== 'on' || a === v) { from.current = v; setShown(v); return; }
    let raf = 0; const t0 = performance.now(), D = 650;
    const tick = (t: number) => { const k = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - k, 3); const x = a + (v - a) * e; from.current = x; setShown(k === 1 ? v : Math.round(x)); if (k < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [v]);
  return money ? <Money v={shown} /> : <Num v={shown} />;
}

function Kpi({ k, v, d, vs }: { k: string; v: ReactNode; d: number | null; vs: string }) {
  return <div className="dash-kpi"><span className="k">{k}</span><span className="v">{v}</span>{d !== null && <span className={'dash-delta ' + (d >= 0 ? 'up' : 'down')}><span className="num">{d >= 0 ? '▲' : '▼'} {Math.abs(d) > 999 ? '+999' : Math.abs(d)}%</span> <span className="muted">{vs}</span></span>}</div>;
}

/** Area chart of the period with the previous period dotted behind it (SVG, no library). Always left-to-right, like a clock. */
function SalesChart({ cur, prev, label, money, drawKey }: { cur: number[]; prev: number[]; label: (i: number) => string; money: (v: number) => string; drawKey: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = 200, n = cur.length, max = Math.max(1, ...cur, ...prev);
  const x = (i: number) => (n === 1 ? W / 2 : (i / (n - 1)) * W), y = (v: number) => H - 8 - (v / max) * (H - 24);
  const line = (v: number[]) => v.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p).toFixed(1)).join(' ');
  return (
    <div className="dash-chart" dir="ltr" onPointerLeave={() => setHover(null)} onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setHover(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1))))); }}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="sales chart">
        <defs><linearGradient id="dashg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--green)" stopOpacity=".38" /><stop offset="1" stopColor="var(--green)" stopOpacity="0" /></linearGradient></defs>
        {[0.25, 0.5, 0.75].map((g) => <line key={g} x1="0" x2={W} y1={H * g} y2={H * g} className="dash-gridline" />)}
        <path d={line(prev)} className="dash-prev" />
        <g key={drawKey} className="dash-draw">
          <path d={line(cur) + ` L${W} ${H} L0 ${H} Z`} fill="url(#dashg)" />
          <path d={line(cur)} className="dash-cur" />
        </g>
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1="0" y2={H} className="dash-cursor" />}
      </svg>
      {hover !== null && <div className="dash-tip" style={{ left: `clamp(70px, ${(x(hover) / W) * 100}%, calc(100% - 70px))` }}><b>{label(hover)}</b><span>{money(cur[hover])}</span><span className="muted">{money(prev[hover])}</span></div>}
      <div className="spread small muted"><span>{label(0)}</span><span>{label(Math.floor((n - 1) / 2))}</span><span>{label(n - 1)}</span></div>
    </div>
  );
}

/** Timeline under the dashboard: one bar per day (last 60 days). Tap or drag to a day and the whole page shows that day. */
function Timeline({ days, first, picked, onPick, L }: { days: number[]; first: string; picked: string | null; onPick: (d: string | null) => void; L: (a: string, e: string) => string }) {
  const max = Math.max(1, ...days), n = days.length, sel = picked ? Math.round((startOfDay(picked) - startOfDay(first)) / 864e5) : n - 1;
  const at = (e: React.PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); const i = Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n))); onPick(i === n - 1 ? null : addDays(first, i)); };
  return (
    <div className={'card dash-time' + (picked ? ' past' : '')} data-tour="home-time">
      <div className="spread" style={{ gap: 10, flexWrap: 'wrap' }}>
        <span className="row" style={{ gap: 8 }}>{picked ? <span className="dash-past">{L('عم تشوفي يوم', 'Viewing')} <span className="num">{picked}</span></span> : <span className="dash-live"><i />{L('مباشر · اليوم', 'Live · today')}</span>}<span className="small muted hide-sm">{L('اسحبي عالشريط لترجعي ليوم قديم', 'Drag the bar to go back to an earlier day')}</span></span>
        <span className="row" style={{ gap: 6 }}>
          <button className="btn sm ghost" aria-label={L('اليوم اللي قبل', 'Previous day')} disabled={sel <= 0} onClick={() => onPick(addDays(first, sel - 1))}>‹</button>
          <button className="btn sm ghost" aria-label={L('اليوم اللي بعد', 'Next day')} disabled={sel >= n - 1} onClick={() => onPick(sel + 1 >= n - 1 ? null : addDays(first, sel + 1))}>›</button>
          {picked && <button className="btn sm pri" onClick={() => onPick(null)}>{L('رجوع لليوم', 'Back to today')}</button>}
        </span>
      </div>
      <div className="dash-strip" dir="ltr" role="slider" aria-label={L('شريط الأيام', 'Days')} aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={sel} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); at(e); }} onPointerMove={(e) => { if (e.buttons || e.pointerType === 'touch') { if (e.currentTarget.hasPointerCapture(e.pointerId)) at(e); } }}>
        {days.map((v, i) => <i key={i} className={i === sel ? 'on' : ''} style={{ height: Math.max(6, (v / max) * 100) + '%' }} />)}
      </div>
      <div className="spread small muted" dir="ltr"><span className="num">{first.slice(5)}</span><span className="num">{addDays(first, Math.floor(n / 2)).slice(5)}</span><span>{L('اليوم', 'Today')}</span></div>
    </div>
  );
}

/** Who has the app open right now (cloud sync only). The owner at home sees who is working at the pharmacy. */
function OnlineNow({ L, pageName }: { L: (a: string, e: string) => string; pageName: (r: string) => string }) {
  const { list, known } = useOnline();
  if (!known) return null;
  const me = myPresenceId();
  const on = list.filter((x) => x.ago < ONLINE_MS), off = list.filter((x) => x.ago >= ONLINE_MS).slice(0, 4);
  const mins = (ms: number) => { const m = Math.round(ms / 60000); return m < 60 ? <><span className="num">{m}</span> {L('د', 'min')}</> : <><span className="num">{Math.round(m / 60)}</span> {L('س', 'h')}</>; };
  return (
    <div className="card col" style={{ gap: 10 }} data-tour="home-online">
      <div className="spread"><b>{L('مين أونلاين هلق', 'Who is online now')}<Help id="home.online" /></b><span className="dash-live"><i /><span className="num">{on.length}</span></span></div>
      {on.map((x) => <div key={x.id} className="dash-on"><span className="dash-av on">{x.name.trim().charAt(0)}</span><span className="col" style={{ gap: 0, minWidth: 0 }}><b className="dash-low-n">{x.name}{x.id === me ? ' (' + L('إنت', 'you') + ')' : ''}</b><span className="small muted">{roleLabel(x.role as never, L)} · {pageName(x.page)}</span></span></div>)}
      {off.map((x) => <div key={x.id} className="dash-on off"><span className="dash-av">{x.name.trim().charAt(0)}</span><span className="col" style={{ gap: 0, minWidth: 0 }}><b className="dash-low-n">{x.name}</b><span className="small muted">{L('آخر ظهور قبل', 'Last seen')} {mins(x.ago)}{L('', ' ago')}</span></span></div>)}
      {!on.length && !off.length && <span className="small muted">{L('ما في حدا فاتح التطبيق هلق.', 'Nobody has the app open right now.')}</span>}
    </div>
  );
}

type Period = 'today' | 'yesterday' | 'week' | 'month';

export default function Dashboard() {
  const { L, s, money } = useSettings();
  const { go, label } = useNav();
  const { can, user } = useAuth();
  const [insight, setInsight] = useState(''); const [busy, setBusy] = useState(false);
  const briefing = useLiveQuery(async () => ((await db.settings.get('briefing'))?.value as { date: string; text: string } | undefined), []);
  const [period, setPeriod] = useState<Period>('today');
  const [day, setDay] = useState<string | null>(null); // a past day picked on the timeline; null = live
  const data = useLiveQuery(async () => {
    const now = today(), t = day || now;
    const [sales, items, batches, customers, sample] = await Promise.all([
      db.sales.where('at').aboveOrEqual(startOfDay(addDays(t, -60))).toArray(), db.items.toArray(), db.batches.toArray(), db.customers.toArray(), db.settings.get('sample'),
    ]);
    const live = sales.filter((x) => !x.returned);
    // the numbers and the chart follow the chosen period, compared with the same stretch just before it
    const DAY = 864e5, span = period === 'week' ? 7 : period === 'month' ? 30 : 1;
    const from = startOfDay(addDays(t, period === 'today' ? 0 : period === 'yesterday' ? -1 : -(span - 1))), to = from + span * DAY;
    const tod = live.filter((x) => x.at >= from && x.at < to), prev = live.filter((x) => x.at >= from - span * DAY && x.at < from);
    const sum = (l: typeof live) => ({ total: l.reduce((a, x) => a + x.total, 0), count: l.length, profit: l.reduce((a, x) => a + x.total - x.lines.reduce((c, y) => c + y.cost * y.qty, 0), 0), cash: l.reduce((a, x) => a + (x.method === 'debt' ? 0 : x.paid), 0) });
    const n = span === 1 ? 24 : span, step = span === 1 ? DAY / 24 : DAY; // one day: by hour; longer: by day
    const bucket = (l: typeof live, start: number) => { const v = Array(n).fill(0) as number[]; for (const x of l) { const k = Math.floor((x.at - start) / step); if (k >= 0 && k < n) v[k] += x.total; } return v; };
    const methods = new Map<string, number>(); for (const x of tod) methods.set(x.method, (methods.get(x.method) || 0) + x.total);
    const first = addDays(now, -59), f0 = startOfDay(first), days = Array(60).fill(0) as number[];
    for (const x of live) { const k = Math.floor((x.at - f0) / DAY); if (k >= 0 && k < 60) days[k] += x.total; }
    const stock = new Map<string, number>();
    let expired = 0, soon = 0;
    for (const b of batches) {
      stock.set(b.itemId, (stock.get(b.itemId) || 0) + b.qty);
      if (b.qty > 0) { const d = daysUntil(b.expiry); if (d < 0) expired++; else if (d <= s.expiryWarnDays) soon++; }
    }
    const low = items.filter((i) => (stock.get(i.id) || 0) <= i.minStock);
    return {
      days, first,
      cur: sum(tod), prev: sum(prev), series: bucket(tod, from), prevSeries: bucket(prev, from - span * DAY), from, span,
      methods: [...methods].sort((a, b) => b[1] - a[1]),
      lowTop: low.map((i) => ({ id: i.id, name: [i.name, i.strength].filter(Boolean).join(' '), qty: stock.get(i.id) || 0, min: i.minStock })).sort((a, b) => a.qty - b.qty).slice(0, 4),
      online: (await db.prescriptions.where('status').equals('open').toArray()).filter((r) => r.source === 'online' && r.webState !== 'unavailable').length,
      smart: await smartAlerts(items, stock, low),
      expired, soon, low, debts: customers.reduce((a, c) => a + Math.max(0, c.balance), 0), sample: !!sample?.value, refills: dueRefills(customers, s.refillDaysBefore).length, arrived: await db.requests.where('status').equals('arrived').count(),
    };
  }, [s.expiryWarnDays, s.refillDaysBefore, period, day]);
  if (!data) return <Skeleton kind="dash" />;
  const PERIODS: [Period, string][] = day ? [['today', L('هاليوم', 'That day')], ['yesterday', L('اللي قبلو', 'Day before')], ['week', L('٧ أيام لعندو', '7 days to it')], ['month', L('٣٠ يوم لعندو', '30 days to it')]] : [['today', L('اليوم', 'Today')], ['yesterday', L('أمس', 'Yesterday')], ['week', L('آخر ٧ أيام', 'Last 7 days')], ['month', L('آخر ٣٠ يوم', 'Last 30 days')]];
  const h = new Date().getHours(), hello = h < 12 ? L('صباح الخير', 'Good morning') : L('مسا الخير', 'Good evening');
  const delta = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);
  const vs = period === 'today' ? L('عن أمس', 'vs yesterday') : period === 'yesterday' ? L('عن قبلو', 'vs day before') : L('عن قبل', 'vs before');
  const pl = (ar: string, en: string) => period === 'today' && !day ? L(ar + ' اليوم', en + ' today') : L(ar, en);
  const pageName = (r: string) => label?.(r) || r;

  async function getInsight() {
    setBusy(true); setInsight('');
    try { const t = await dailyBriefing(s, true, true); if (!t) setInsight('⚠ ' + L('ما قدرنا نجيب النصيحة. تأكدي من النت ومفتاح الذكاء الاصطناعي.', 'Could not get the briefing. Check the internet and the AI key.')); } catch (e) { setInsight('⚠ ' + (e as Error).message); }
    setBusy(false);
  }
  const shown = insight || (briefing?.date === today() ? briefing.text : '');

  return (
    <>
      <div className="head dash-head"><div><h1>{hello}{user?.name ? L('، ', ', ') + user.name : ''}<Help id="home" /></h1><div className="muted"><span className="dash-dot" />{s.pharmacyName} · <span className="num">{day || today()}</span></div></div>
        <div className="row"><button className="btn pri" onClick={() => go('pos')}><Icon n="cart" />{L('فاتورة جديدة', 'New sale')}</button>{can('suppliers') && <button className="btn" onClick={() => go('suppliers', 'new-purchase')}><Icon n="truck" />{L('استلام بضاعة', 'Receive stock')}</button>}</div>
      </div>
      <InstallButton banner />
      {data.sample && <div className="alert g small">{L('هذه بيانات تجريبية للتجربة فقط. احذفها من الإعدادات قبل البدء الفعلي.', 'This is sample data for trying the app. Delete it in Settings before real use.')}</div>}
      <div className="dash">
        <div className="dash-col">
        <section className="card dash-main" data-tour="home-period">
          <div className="dash-kpis">
            <Kpi k={pl('المبيعات', 'Sales')} v={<Count money v={data.cur.total} />} d={delta(data.cur.total, data.prev.total)} vs={vs} />
            {can('profit') && <Kpi k={pl('الربح التقريبي', 'Gross profit')} v={<Count money v={data.cur.profit} />} d={delta(data.cur.profit, data.prev.profit)} vs={vs} />}
            <Kpi k={pl('المقبوض', 'Collected')} v={<Count money v={data.cur.cash} />} d={delta(data.cur.cash, data.prev.cash)} vs={vs} />
            <Kpi k={L('الفواتير', 'Invoices')} v={<Count v={data.cur.count} />} d={delta(data.cur.count, data.prev.count)} vs={vs} />
          </div>
          <div className="spread" style={{ gap: 10, flexWrap: 'wrap' }}>
            <div className="col" style={{ gap: 0 }}><b>{L('حركة المبيعات', 'Sales over time')}</b><span className="small muted">{L('الخط المنقّط: الفترة اللي قبلها', 'Dotted line: the period before')}</span></div>
            <div className="seg">{PERIODS.map(([k, label]) => <button key={k} className={period === k ? 'on' : ''} onClick={() => setPeriod(k)}>{label}</button>)}</div>
          </div>
          <SalesChart cur={data.series} prev={data.prevSeries} label={(i) => data.span === 1 ? String(i).padStart(2, '0') + ':00' : fmtDate(data.from + i * 864e5).slice(5)} money={money} drawKey={period + (day || '')} />
          {can('reports') && <button className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => go('reports')}><Icon n="chart" />{L('كل التقارير: الأكثر مبيعاً، الموظفين، التصدير…', 'All reports: top sellers, staff, export…')}</button>}
        </section>
        <Timeline days={data.days} first={data.first} picked={day} onPick={setDay} L={L} />
        {day && <div className="small muted">{L('المبيعات والمخطط وطرق الدفع لليوم المختار. المخزون والديون والتنبيهات هي وضع هلق.', 'Sales, chart and payment methods are for the chosen day. Stock, debts and alerts show the current state.')}</div>}
        </div>
        <aside className={'dash-side' + (day ? ' past' : '')}>
          {can('users') && <OnlineNow L={L} pageName={pageName} />}
          <button className={'card dash-tile' + (data.online ? ' hot' : '')} onClick={() => go('rx')}>
            <span className="k">{L('طلبات أونلاين بانتظارك', 'Online orders waiting')}</span><span className="v"><Num v={data.online} /></span>
            <span className="small muted">{data.online ? L('اكبسي لتجهّزيها', 'Tap to prepare them') : L('ما في طلبات جديدة', 'No new orders')}</span>
          </button>
          <div className="card col" style={{ gap: 10 }}>
            <div className="spread"><b>{L('رح يخلصوا', 'Running low')}</b><button className="btn sm ghost" onClick={() => go('items', 'low')}>{L('الكل', 'All')} (<span className="num">{data.low.length}</span>)</button></div>
            {data.lowTop.length ? data.lowTop.map((i) => <div key={i.id} className="dash-low"><span className="dash-low-n">{i.name}</span><span className="dash-bar"><i style={{ width: Math.min(100, (i.qty / Math.max(1, i.min)) * 100) + '%' }} /></span><span className="num small">{i.qty}/{i.min}</span></div>) : <span className="small muted">{L('كل الأصناف فوق حد الطلب.', 'Everything is above its reorder level.')}</span>}
          </div>
          <div className="card col" style={{ gap: 10 }}>
            <b>{L('من وين إجت المبيعات', 'Where sales came from')}</b>
            {data.methods.length ? <>
              <div className="dash-split">{data.methods.map(([m, v], i) => <i key={m} className={'c' + (i % 5)} style={{ flexGrow: v }} title={payLabel(m, L)} />)}</div>
              {data.methods.slice(0, 4).map(([m, v], i) => <div key={m} className="spread small"><span><i className={'dash-key c' + (i % 5)} />{payLabel(m, L)}</span><span><span className="num muted">{Math.round((v / Math.max(1, data.cur.total)) * 100)}%</span> <Money v={v} /></span></div>)}
            </> : <span className="small muted">{L('ما في مبيعات بهالفترة.', 'No sales in this period.')}</span>}
          </div>
          <div className="card stat dash-debt"><span className="k">{L('ديون على الزبائن', 'Customer debts')}</span><span className="v"><Money v={data.debts} /></span><button className="btn sm ghost" style={{ alignSelf: 'flex-start', paddingInline: 0 }} onClick={() => go('customers')}>{L('عرض', 'View')}</button></div>
        </aside>
      </div>
      <div className="grid" data-tour="alerts">
        <button className={'card alert ' + (data.expired ? 'r' : 'g')} style={{ textAlign: 'start', cursor: 'pointer', border: 0 }} onClick={() => go('items', 'expired')}>{L('دفعات منتهية الصلاحية', 'Expired batches')}: <span className="num">{data.expired}</span></button>
        <button className={'card alert ' + (data.soon ? '' : 'g')} style={{ textAlign: 'start', cursor: 'pointer', border: 0 }} onClick={() => go('items', 'expiring')}>{L('دفعات قربت تنتهي', 'Expiring soon')}: <span className="num">{data.soon}</span></button>
        <button className={'card alert ' + (data.low.length ? 'r' : 'g')} style={{ textAlign: 'start', cursor: 'pointer', border: 0 }} onClick={() => go('items', 'low')}>{L('أصناف ناقصة', 'Low stock items')}: <span className="num">{data.low.length}</span></button>
        <button className={'card alert ' + (data.refills ? '' : 'g')} style={{ textAlign: 'start', cursor: 'pointer', border: 0 }} onClick={() => go('customers', 'refills')}>{L('زبائن لازم نذكّرهم بدواءهم', 'Customers due a refill reminder')}: <span className="num">{data.refills}</span></button>
        {data.arrived > 0 && <button className="card alert g" style={{ textAlign: 'start', cursor: 'pointer', border: 0 }} onClick={() => go('customers', 'shortages')}>{L('وصلت أدوية طلبها زبائن', 'Requested medicines arrived')}: <span className="num">{data.arrived}</span></button>}
      </div>
      <AutoToday />
      {(data.smart.runOut.length + data.smart.oldDebts.length + data.smart.oldEx.length) > 0 && <div className="card col" data-tour="smart-alerts">
        <h2>{L('انتبهي لهدول', 'Worth a look')}<Help id="home.smart" /></h2>
        {data.smart.runOut.length > 0 && <button className="alert a col" style={{ textAlign: 'start', cursor: 'pointer', border: 0, gap: 4 }} onClick={() => go('suppliers')}>
          <b>{L('رح يخلصوا قريباً حسب البيع', 'Will run out soon at the current pace')}</b>
          <span className="small">{data.smart.runOut.slice(0, 6).map((x, i) => <span key={i}>{i > 0 && '، '}{x.name} (<span className="num">{x.days}</span> {L('يوم', 'd')})</span>)}</span>
        </button>}
        {data.smart.oldDebts.length > 0 && <button className="alert r col" style={{ textAlign: 'start', cursor: 'pointer', border: 0, gap: 4 }} onClick={() => go('customers')}>
          <b>{L('ديون صرلها أكتر من شهر بلا دفعة', 'Debts with no payment for over a month')}</b>
          <span className="small">{data.smart.oldDebts.slice(0, 6).map((x, i) => <span key={x.id}>{i > 0 && '، '}{x.name} <Money v={x.balance} /></span>)}</span>
        </button>}
        {data.smart.oldEx.length > 0 && <button className="alert col" style={{ textAlign: 'start', cursor: 'pointer', border: 0, gap: 4 }} onClick={() => go('suppliers', 'exchanges')}>
          <b>{L('تبديلات مستودع عم تستنى', 'Supplier exchanges still waiting')}</b>
          <span className="small">{data.smart.oldEx.slice(0, 6).map((x, i) => <span key={x.id}>{i > 0 && '، '}{x.name} (<span className="num">{x.days}</span> {L('يوم', 'd')})</span>)}</span>
        </button>}
      </div>}
      {can('ai.data') && <div className="card col">
        <div className="spread"><h2>{L('نصيحة اليوم من المساعد الذكي', "Today's AI briefing")}</h2><button className="btn" onClick={getInsight} disabled={busy}>{busy ? <span className="spin" /> : <Icon n="spark" />}{shown ? L('حلّل من جديد', 'Analyse again') : L('حلّل وضع الصيدلية', 'Analyse my pharmacy')}</button></div>
        {shown ? <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.8 }}>{shown}</div> : <div className="muted small">{L('بيقرأ المخزون والمبيعات والديون وبيقلك شو لازم تعمل اليوم.', 'Reads stock, sales and debts and tells you what to do today.')}</div>}
      </div>}
    </>
  );
}
