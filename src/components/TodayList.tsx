// "What needs doing now" (v0.40): the first thing on the home page. One row per job with one button; finished ones stay crossed out until tomorrow.
import { lazy, Suspense } from 'react';
import { useCalmQuery } from '../calmQuery';
import type { ReactNode } from 'react';
import { currentShift, db, deviceId } from '../db';
import { useSettings } from '../settings';
import { useAuth } from '../auth';
import { useNav } from '../App';
import { dueRefills } from '../pages/Refills';
import { fridgeState } from '../fridge';
import { dailyState } from '../dailyCount';
import { reorderBySupplier } from '../auto';
import { sentToday } from '../orderSent';
import { daysUntil, fmtTime, startOfDay, today } from '../util';
import { Help } from './Help';
import { Icon, Money } from './ui';

interface Job { k: string; icon: string; title: ReactNode; sub?: ReactNode; btn?: string; run?: () => void; hot?: boolean; done?: number | true; /** how many: shown big in the extra looks (looks.ts) */ n?: ReactNode; /** plain words for the pin in the shop picture */ say?: string }

const LookShop = lazy(() => import('./LookShop'));

/** `extra`: suggestions waiting in the details below (price rises, slow stock, old debts…). */
export function TodayList({ tick, extra, onExtra }: { tick: number; extra: number; onExtra: () => void }) {
  const { L, s } = useSettings();
  const { can, user } = useAuth();
  const { go } = useNav();
  const d = useCalmQuery(async () => {
    const d0 = startOfDay(today()), open = await currentShift(), dev = deviceId();
    const last = open ? undefined : (await db.shifts.where('device').equals(dev).toArray()).filter((x) => x.closedAt).sort((a, b) => b.closedAt! - a.closedAt!)[0];
    const online = (await db.prescriptions.where('status').equals('open').toArray()).filter((r) => r.source === 'online' && r.webState !== 'unavailable');
    const customers = await db.customers.toArray(), sent = await sentToday();
    const orders = can('suppliers') ? await reorderBySupplier() : [], left = sent?.ids.includes('all') ? [] : orders.filter((o) => !sent?.ids.includes(o.supplierId || 'none'));
    const daily = can('items.edit') ? await dailyState() : undefined;
    return {
      open, last, online: online.length, delivery: online.filter((r) => r.delivery).length, sent, left, orders,
      fridge: await fridgeState(), temp: await db.temps.where('at').aboveOrEqual(d0).last(),
      refills: new Set(dueRefills(customers, s.refillDaysBefore).map((r) => r.c.id)).size, reminded: customers.some((c) => c.refills?.some((r) => r.remindedAt === today())),
      daily, dailyAt: daily?.total && daily.done >= daily.total ? (await db.counts.get('daily-' + today()))?.appliedAt : undefined,
      expired: can('items.edit') ? (await db.batches.toArray()).filter((b) => b.qty > 0 && daysUntil(b.expiry) < 0).length : 0,
      arrived: await db.requests.where('status').equals('arrived').count(),
    };
  }, [tick, user?.role, s.refillDaysBefore]);
  if (!d) return <>{s.look === 'shop' && <Suspense fallback={<div className="look-shop" />}><LookShop pins={[]} /></Suspense>}<div className="card todo" data-tour="home-todo"><h2>{L('شو لازم ينعمل هلق', 'What needs doing now')}</h2><div className="skel" style={{ height: 180 }} /></div></>;
  const num = (n: number) => <span className="num">{n}</span>;
  /** Arabic counts: one, two, 3–10, then the singular again. */
  const cnt = (n: number, ar: [string, string, string, string], en: [string, string]) => (n === 1 ? L(ar[0], en[0]) : n === 2 ? L(ar[1], '2 ' + en[1]) : <>{num(n)} {L(n <= 10 ? ar[2] : ar[3], en[1])}</>);
  const n = d.left.reduce((a, o) => a + o.lines.length, 0), names = d.left.map((o) => o.name).filter(Boolean);
  const jobs: Job[] = [];
  if (!d.open) jobs.push({ k: 'cash', icon: 'cash', hot: true, title: L('افتحي الصندوق', 'Open the cash drawer'), sub: d.last?.counted !== undefined ? <>{L('كان بالدرج آخر مرة', 'Last time the drawer had')} <Money v={d.last.counted} /></> : L('مشان ينحسب النقدي صح آخر النهار', 'So cash adds up at closing'), btn: L('افتحي', 'Open'), run: () => go('cash') });
  else if (d.open.openedAt >= startOfDay(today())) jobs.push({ k: 'cash', icon: 'cash', title: L('افتحي الصندوق', 'Open the cash drawer'), done: d.open.openedAt });
  if (d.online) jobs.push({ k: 'online', icon: 'bell', hot: true, n: d.online, say: L('طلبات أونلاين', 'Online orders'), title: cnt(d.online, ['طلب أونلاين ناطرك', 'طلبين أونلاين ناطرينك', 'طلبات أونلاين ناطرينك', 'طلب أونلاين ناطرك'], ['online order waiting', 'online orders waiting']), sub: d.delivery ? cnt(d.delivery, ['واحد منهن توصيل', 'تنين منهن توصيل', 'منهن توصيل', 'منهن توصيل'], ['one is a delivery', 'are deliveries']) : L('استلام من الصيدلية', 'Pick-up from the pharmacy'), btn: L('جهّزي', 'Prepare'), run: () => go('rx') });
  if (d.fridge.bad) jobs.push({ k: 'fridge', icon: 'temp', hot: true, title: L('حرارة البراد برّا الحد', 'Fridge temperature out of range'), sub: <><span className="num" dir="ltr">{d.fridge.bad.temp}°C</span> · {L('لازم تكون بين', 'should be between')} <span className="num">2</span> {L('و', 'and')} <span className="num">8</span></>, btn: L('شوفيها', 'See'), run: () => go('items', 'fridge') });
  if (n > 0) jobs.push({ k: 'order', icon: 'truck', n, say: L('أدوية رح تخلص', 'Medicines running out'), title: cnt(n, ['دوا رح يخلص', 'دواين رح يخلصوا', 'أدوية رح تخلص', 'دوا رح يخلص'], ['medicine running out', 'medicines running out']), sub: names.length === 1 && d.left.length === 1 ? <>{L('الطلبية جاهزة لـ', 'The order is ready for')} {names[0]}</> : L('الطلبية جاهزة، راجعيها وابعتيها', 'The order is ready: check it and send it'), btn: L('ابعتيها', 'Send'), run: () => go('suppliers', 'order') });
  else if (d.sent && d.orders.length) jobs.push({ k: 'order', icon: 'truck', title: L('طلبية المستودع', 'Supplier order'), done: d.sent.at });
  if (d.fridge.due && !d.fridge.bad) jobs.push({ k: 'fridge', icon: 'temp', title: L('حرارة البراد', 'Fridge temperature'), sub: d.fridge.due === 'morning' ? L('قراءة الصبح ما تسجّلت', 'The morning reading is missing') : L('قراءة المسا ما تسجّلت', 'The evening reading is missing'), btn: L('سجّلي', 'Record'), run: () => go('items', 'fridge') });
  else if (d.temp && !d.fridge.bad) jobs.push({ k: 'fridge', icon: 'temp', title: L('حرارة البراد', 'Fridge temperature'), done: d.temp.at });
  if (d.refills) jobs.push({ k: 'refills', icon: 'phone', n: d.refills, say: L('زبائن قرّب يخلص دواهم', 'Customers running out of their medicine'), title: cnt(d.refills, ['زبون قرّب يخلص دواه', 'زبونين قرّب يخلص دواهم', 'زبائن قرّب يخلص دواهم', 'زبون قرّب يخلص دواهم'], ['customer running out of their medicine', 'customers running out of their medicine']), sub: L('الرسالة مكتوبة', 'The message is written'), btn: L('ذكّريهم', 'Remind'), run: () => go('customers', 'refills') });
  else if (d.reminded) jobs.push({ k: 'refills', icon: 'phone', title: L('تذكير الأدوية المزمنة', 'Refill reminders'), done: true });
  if (d.arrived) jobs.push({ k: 'arrived', icon: 'check', n: d.arrived, title: L('وصلت أدوية طلبها زبائن', 'Requested medicines arrived'), sub: cnt(d.arrived, ['طلب واحد', 'طلبين', 'طلبات', 'طلب'], ['request', 'requests']), btn: L('خبّريهم', 'Tell them'), run: () => go('customers', 'shortages') });
  if (d.expired) jobs.push({ k: 'expired', icon: 'pill', n: d.expired, title: L('أدوية منتهية الصلاحية', 'Expired medicines'), sub: L('شيليها عن الرف', 'Take them off the shelf'), btn: L('شوفيها', 'See'), run: () => go('items', 'expired') });
  if (d.daily?.total && d.daily.done < d.daily.total) jobs.push({ k: 'daily', icon: 'barcode', n: `${d.daily.done}/${d.daily.total}`, title: L('جرد الخمس دقايق', 'Five-minute count'), sub: <>{num(d.daily.done)} {L('من', 'of')} {num(d.daily.total)}</>, btn: L('عدّي', 'Count'), run: () => go('items', 'count') });
  else if (d.daily?.total) jobs.push({ k: 'daily', icon: 'barcode', title: L('جرد الخمس دقايق', 'Five-minute count'), done: d.dailyAt || true });
  if (extra) jobs.push({ k: 'extra', icon: 'spark', title: L('اقتراحات من التطبيق', 'Suggestions from the app'), sub: L('أسعار، ديون، وأدوية بدها انتباه', 'Prices, debts and medicines worth a look'), btn: L('شوفيها', 'See'), run: onExtra });
  const done = jobs.filter((j) => j.done), rest = jobs.filter((j) => !j.done).sort((a, b) => Number(!!b.hot) - Number(!!a.hot));
  const pins = jobs.map((j) => ({ k: j.k, label: j.say || (typeof j.title === 'string' ? j.title : ''), n: j.n ?? <Icon n={j.icon} />, done: !!j.done, run: j.done ? undefined : j.run }));
  return (<>
    {s.look === 'shop' && <Suspense fallback={<div className="look-shop" />}><LookShop pins={pins} /></Suspense>}
    <div className="card todo" data-tour="home-todo">
      <div className="spread"><h2>{L('شو لازم ينعمل هلق', 'What needs doing now')}<Help id="home.todo" /></h2>{jobs.length > 0 && <span className="small muted">{L('خلص', 'Done')} {num(done.length)} {L('من', 'of')} {num(jobs.length)}</span>}</div>
      {jobs.length > 0 && <div className="todo-bar" role="progressbar" aria-label={L('شو خلص', 'Progress')} aria-valuemin={0} aria-valuenow={done.length} aria-valuemax={jobs.length}><i style={{ width: (done.length / jobs.length) * 100 + '%' }} /></div>}
      {rest.map((j) => <div key={j.k} data-job={j.k} className={'todo-r' + (j.hot ? ' hot' : '')}><span className={'todo-i' + (j.n !== undefined ? ' has-n' : '')}><Icon n={j.icon} />{j.n !== undefined && <b className="todo-n num">{j.n}</b>}</span><div className="todo-t"><b>{j.title}</b><small>{j.sub}</small></div><button className={'btn' + (j.hot ? ' pri' : '')} onClick={j.run}>{j.btn}</button></div>)}
      {!rest.length && <div className="todo-all">{L('ما ضل شي ناطرك هلق.', 'Nothing is waiting for you right now.')}</div>}
      {done.map((j) => <div key={j.k} data-job={j.k} className="todo-r done"><span className="todo-i"><Icon n="check" /></span><div className="todo-t"><b>{j.title}</b><small>{L('خلص', 'Done')}{typeof j.done === 'number' && <> {L('الساعة', 'at')} <span className="num">{fmtTime(j.done)}</span></>}</small></div></div>)}
    </div>
  </>);
}
