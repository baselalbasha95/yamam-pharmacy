import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../db';
import { useSettings } from '../settings';
import { Help } from '../components/Help';
import { useNav } from '../App';
import { Icon, Money, Num } from '../components/ui';
import { addDays, daysUntil, startOfDay, today } from '../util';
import { useAuth } from '../auth';
import { dueRefills } from './Refills';
import { InstallButton } from '../components/InstallButton';
import { AutoToday } from '../components/AutoToday';
import { dailyBriefing } from '../auto';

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

type Period = 'today' | 'yesterday' | 'week' | 'month';

export default function Dashboard() {
  const { L, s } = useSettings();
  const { go } = useNav();
  const { can } = useAuth();
  const [insight, setInsight] = useState(''); const [busy, setBusy] = useState(false);
  const briefing = useLiveQuery(async () => ((await db.settings.get('briefing'))?.value as { date: string; text: string } | undefined), []);
  const [period, setPeriod] = useState<Period>('today');
  const data = useLiveQuery(async () => {
    const t = today();
    const [sales, items, batches, customers, sample] = await Promise.all([
      db.sales.where('at').aboveOrEqual(startOfDay(addDays(t, -29))).toArray(), db.items.toArray(), db.batches.toArray(), db.customers.toArray(), db.settings.get('sample'),
    ]);
    const live = sales.filter((x) => !x.returned);
    // the numbers at the top follow the chosen period (Basel: the dashboard is for "now", Reports for analysis)
    const from = startOfDay(addDays(t, period === 'today' ? 0 : period === 'yesterday' ? -1 : period === 'week' ? -6 : -29)), to = period === 'yesterday' ? startOfDay(t) : Infinity;
    const tod = live.filter((x) => x.at >= from && x.at < to);
    const stock = new Map<string, number>();
    let expired = 0, soon = 0;
    for (const b of batches) {
      stock.set(b.itemId, (stock.get(b.itemId) || 0) + b.qty);
      if (b.qty > 0) { const d = daysUntil(b.expiry); if (d < 0) expired++; else if (d <= s.expiryWarnDays) soon++; }
    }
    const low = items.filter((i) => (stock.get(i.id) || 0) <= i.minStock);
    return {
      todayTotal: tod.reduce((a, x) => a + x.total, 0), todayCount: tod.length,
      todayProfit: tod.reduce((a, x) => a + x.total - x.lines.reduce((c, l) => c + l.cost * l.qty, 0), 0),
      cashToday: tod.reduce((a, x) => a + (x.method === 'debt' ? 0 : x.paid), 0),
      smart: await smartAlerts(items, stock, low),
      expired, soon, low, debts: customers.reduce((a, c) => a + Math.max(0, c.balance), 0), sample: !!sample?.value, refills: dueRefills(customers, s.refillDaysBefore).length, arrived: await db.requests.where('status').equals('arrived').count(),
    };
  }, [s.expiryWarnDays, s.refillDaysBefore, period]);
  if (!data) return null;
  const PERIODS: [Period, string][] = [['today', L('اليوم', 'Today')], ['yesterday', L('أمس', 'Yesterday')], ['week', L('آخر ٧ أيام', 'Last 7 days')], ['month', L('آخر ٣٠ يوم', 'Last 30 days')]];
  const pl = (ar: string, en: string) => period === 'today' ? L(ar + ' اليوم', en + ' today') : L(ar, en);

  async function getInsight() {
    setBusy(true); setInsight('');
    try { const t = await dailyBriefing(s, true, true); if (!t) setInsight('⚠ ' + L('ما قدرنا نجيب النصيحة. تأكدي من النت ومفتاح الذكاء الاصطناعي.', 'Could not get the briefing. Check the internet and the AI key.')); } catch (e) { setInsight('⚠ ' + (e as Error).message); }
    setBusy(false);
  }
  const shown = insight || (briefing?.date === today() ? briefing.text : '');

  return (
    <>
      <div className="head"><div><h1>{L('أهلاً بك في', 'Welcome to')} {s.pharmacyName}<Help id="home" /></h1><div className="muted">{today()}</div></div>
        <div className="row"><button className="btn pri" onClick={() => go('pos')}><Icon n="cart" />{L('فاتورة جديدة', 'New sale')}</button>{can('suppliers') && <button className="btn" onClick={() => go('suppliers', 'new-purchase')}><Icon n="truck" />{L('استلام بضاعة', 'Receive stock')}</button>}</div>
      </div>
      <InstallButton banner />
      {data.sample && <div className="alert g small">{L('هذه بيانات تجريبية للتجربة فقط. احذفها من الإعدادات قبل البدء الفعلي.', 'This is sample data for trying the app. Delete it in Settings before real use.')}</div>}
      <div className="spread" data-tour="home-period" style={{ gap: 10, flexWrap: 'wrap' }}>
        <div className="chips">{PERIODS.map(([k, label]) => <button key={k} className={'chip' + (period === k ? ' on' : '')} onClick={() => setPeriod(k)}>{label}</button>)}</div>
        {can('reports') && <button className="btn sm ghost" onClick={() => go('reports')}><Icon n="chart" />{L('كل التقارير والمخططات', 'All reports & charts')}</button>}
      </div>
      <div className="grid">
        <div className="card stat"><span className="k">{pl('المبيعات', 'Sales')}</span><span className="v"><Money v={data.todayTotal} /></span><span className="small muted"><Num v={data.todayCount} /> {L('فاتورة', 'invoices')}</span></div>
        {can('profit') && <div className="card stat"><span className="k">{pl('الربح التقريبي', 'Gross profit')}</span><span className="v"><Money v={data.todayProfit} /></span></div>}
        <div className="card stat"><span className="k">{pl('المقبوض', 'Collected')}</span><span className="v"><Money v={data.cashToday} /></span></div>
        <div className="card stat"><span className="k">{L('ديون على الزبائن', 'Customer debts')}</span><span className="v"><Money v={data.debts} /></span><button className="btn sm ghost" style={{ alignSelf: 'flex-start', paddingInline: 0 }} onClick={() => go('customers')}>{L('عرض', 'View')}</button></div>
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
