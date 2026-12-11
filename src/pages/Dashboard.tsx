import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../db';
import { useSettings } from '../settings';
import { Help } from '../components/Help';
import { useNav } from '../App';
import { Icon, Money, Num } from '../components/ui';
import { addDays, daysUntil, fmtDate, startOfDay, today } from '../util';
import { aiChat, pharmacySnapshot } from '../ai';
import { useAuth } from '../auth';
import { dueRefills } from './Refills';
import { InstallButton } from '../components/InstallButton';

export default function Dashboard() {
  const { L, s, money } = useSettings();
  const { go } = useNav();
  const { can } = useAuth();
  const [insight, setInsight] = useState(''); const [busy, setBusy] = useState(false);
  const data = useLiveQuery(async () => {
    const t = today();
    const [sales, items, batches, customers, sample] = await Promise.all([
      db.sales.where('at').aboveOrEqual(startOfDay(addDays(t, -13))).toArray(), db.items.toArray(), db.batches.toArray(), db.customers.toArray(), db.settings.get('sample'),
    ]);
    const live = sales.filter((x) => !x.returned);
    const tod = live.filter((x) => x.at >= startOfDay(t));
    const stock = new Map<string, number>();
    let expired = 0, soon = 0;
    for (const b of batches) {
      stock.set(b.itemId, (stock.get(b.itemId) || 0) + b.qty);
      if (b.qty > 0) { const d = daysUntil(b.expiry); if (d < 0) expired++; else if (d <= s.expiryWarnDays) soon++; }
    }
    const low = items.filter((i) => (stock.get(i.id) || 0) <= i.minStock);
    const days = Array.from({ length: 14 }, (_, k) => { const d = addDays(t, k - 13); return { d, v: live.filter((x) => fmtDate(x.at) === d).reduce((a, x) => a + x.total, 0) }; });
    return {
      todayTotal: tod.reduce((a, x) => a + x.total, 0), todayCount: tod.length,
      todayProfit: tod.reduce((a, x) => a + x.total - x.lines.reduce((c, l) => c + l.cost * l.qty, 0), 0),
      cashToday: tod.reduce((a, x) => a + (x.method === 'debt' ? 0 : x.paid), 0),
      expired, soon, low, debts: customers.reduce((a, c) => a + Math.max(0, c.balance), 0), days, sample: !!sample?.value, refills: dueRefills(customers, s.refillDaysBefore).length, arrived: await db.requests.where('status').equals('arrived').count(),
    };
  }, [s.expiryWarnDays, s.refillDaysBefore]);
  if (!data) return null;
  const max = Math.max(1, ...data.days.map((d) => d.v));

  async function getInsight() {
    setBusy(true); setInsight('');
    try {
      const snap = await pharmacySnapshot(200);
      const out = await aiChat(s.ai, `You are an assistant for a pharmacy owner. Answer in ${s.lang === 'ar' ? 'Syrian-friendly Arabic' : 'the language with code ' + s.lang}. Currency: ${s.currency.code}. Be short and practical: max 6 bullet points.`,
        [{ role: 'user', text: 'Here is my pharmacy data as JSON. Give me today\'s most important actions (what to reorder, what expires soon and how to move it, debts to follow up, sales trends).\n' + JSON.stringify(snap) }]);
      setInsight(out);
    } catch (e) { setInsight('⚠ ' + (e as Error).message); }
    setBusy(false);
  }

  return (
    <>
      <div className="head"><div><h1>{L('أهلاً بك في', 'Welcome to')} {s.pharmacyName}<Help id="home" /></h1><div className="muted">{today()}</div></div>
        <div className="row"><button className="btn pri" onClick={() => go('pos')}><Icon n="cart" />{L('فاتورة جديدة', 'New sale')}</button>{can('suppliers') && <button className="btn" onClick={() => go('suppliers', 'new-purchase')}><Icon n="truck" />{L('استلام بضاعة', 'Receive stock')}</button>}</div>
      </div>
      <InstallButton banner />
      {data.sample && <div className="alert g small">{L('هذه بيانات تجريبية للتجربة فقط. احذفها من الإعدادات قبل البدء الفعلي.', 'This is sample data for trying the app. Delete it in Settings before real use.')}</div>}
      <div className="grid">
        <div className="card stat"><span className="k">{L('مبيعات اليوم', 'Sales today')}</span><span className="v"><Money v={data.todayTotal} /></span><span className="small muted"><Num v={data.todayCount} /> {L('فاتورة', 'invoices')}</span></div>
        {can('profit') && <div className="card stat"><span className="k">{L('ربح اليوم التقريبي', 'Gross profit today')}</span><span className="v"><Money v={data.todayProfit} /></span></div>}
        <div className="card stat"><span className="k">{L('المقبوض اليوم', 'Collected today')}</span><span className="v"><Money v={data.cashToday} /></span></div>
        <div className="card stat"><span className="k">{L('ديون على الزبائن', 'Customer debts')}</span><span className="v"><Money v={data.debts} /></span><button className="btn sm ghost" style={{ alignSelf: 'flex-start', paddingInline: 0 }} onClick={() => go('customers')}>{L('عرض', 'View')}</button></div>
      </div>
      <div className="grid" data-tour="alerts">
        <button className={'card alert ' + (data.expired ? 'r' : 'g')} style={{ textAlign: 'start', cursor: 'pointer', border: 0 }} onClick={() => go('items', 'expired')}>{L('دفعات منتهية الصلاحية', 'Expired batches')}: <span className="num">{data.expired}</span></button>
        <button className={'card alert ' + (data.soon ? '' : 'g')} style={{ textAlign: 'start', cursor: 'pointer', border: 0 }} onClick={() => go('items', 'expiring')}>{L('دفعات قربت تنتهي', 'Expiring soon')}: <span className="num">{data.soon}</span></button>
        <button className={'card alert ' + (data.low.length ? 'r' : 'g')} style={{ textAlign: 'start', cursor: 'pointer', border: 0 }} onClick={() => go('items', 'low')}>{L('أصناف ناقصة', 'Low stock items')}: <span className="num">{data.low.length}</span></button>
        <button className={'card alert ' + (data.refills ? '' : 'g')} style={{ textAlign: 'start', cursor: 'pointer', border: 0 }} onClick={() => go('customers', 'refills')}>{L('زبائن لازم نذكّرهم بدواءهم', 'Customers due a refill reminder')}: <span className="num">{data.refills}</span></button>
        {data.arrived > 0 && <button className="card alert g" style={{ textAlign: 'start', cursor: 'pointer', border: 0 }} onClick={() => go('customers', 'shortages')}>{L('وصلت أدوية طلبها زبائن', 'Requested medicines arrived')}: <span className="num">{data.arrived}</span></button>}
      </div>
      <div className="card col">
        <div className="spread"><h2>{L('المبيعات آخر', 'Sales, last')} <span className="num">14</span> {L('يوم', 'days')}</h2><span className="muted small">{L('أعلى يوم', 'Best day')}: {money(max)}</span></div>
        <div className="bars" role="img" aria-label={L('مخطط المبيعات اليومية', 'Daily sales chart')}>
          {data.days.map((d) => <div key={d.d} className="b" style={{ height: `${(d.v / max) * 100}%` }} title={`${d.d}: ${money(d.v)}`} />)}
        </div>
        <div className="spread small muted"><span className="num">{data.days[0].d}</span><span className="num">{data.days[13].d}</span></div>
      </div>
      {can('ai.data') && <div className="card col">
        <div className="spread"><h2>{L('نصيحة اليوم من المساعد الذكي', "Today's AI briefing")}</h2><button className="btn" onClick={getInsight} disabled={busy}>{busy ? <span className="spin" /> : <Icon n="spark" />}{L('حلّل وضع الصيدلية', 'Analyse my pharmacy')}</button></div>
        {insight ? <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.8 }}>{insight}</div> : <div className="muted small">{L('بيقرأ المخزون والمبيعات والديون وبيقلك شو لازم تعمل اليوم.', 'Reads stock, sales and debts and tells you what to do today.')}</div>}
      </div>}
    </>
  );
}
