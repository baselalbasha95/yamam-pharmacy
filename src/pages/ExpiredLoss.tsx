// "How much did expired medicines cost me?" (v0.39): what was destroyed as expired in the last 12 months at cost, and which medicines keep doing it.
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../db';
import { useSettings } from '../settings';
import { Empty, Money, Qty } from '../components/ui';
import { Help } from '../components/Help';
import { fmtDate, fullName, today } from '../util';

export function ExpiredLoss() {
  const { L, s } = useSettings();
  const [m, setM] = useState('');
  const r = useLiveQuery(async () => {
    const now = new Date(), months = Array.from({ length: 12 }, (_, k) => { const d = new Date(now.getFullYear(), now.getMonth() - 11 + k, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
    const [adj, batches, items] = await Promise.all([db.adjusts.filter((a) => a.reason === 'expired').toArray(), db.batches.toArray(), db.items.toArray()]);
    const bs = new Map(batches.map((b) => [b.id, b])), im = new Map(items.map((i) => [i.id, i]));
    const rows = adj.map((a) => ({ m: fmtDate(a.at).slice(0, 7), d: fmtDate(a.at), itemId: a.itemId, qty: -a.delta, value: -a.delta * (bs.get(a.batchId || '')?.cost || 0), free: !(bs.get(a.batchId || '')?.cost) })).filter((x) => x.m >= months[0]);
    const waiting = batches.filter((b) => b.qty > 0 && b.expiry < today());
    return { rows, im, months: months.map((k) => ({ k, v: rows.reduce((a, x) => a + (x.m === k ? x.value : 0), 0) })), waiting: { n: waiting.length, v: waiting.reduce((a, b) => a + b.qty * b.cost, 0) } };
  }, []);
  if (!r) return null;
  const rows = r.rows.filter((x) => !m || x.m === m), total = rows.reduce((a, x) => a + x.value, 0), max = Math.max(1, ...r.months.map((x) => x.v));
  const by = new Map<string, { qty: number; value: number; free: boolean }>(); for (const x of rows) { const o = by.get(x.itemId) || { qty: 0, value: 0, free: false }; o.qty += x.qty; o.value += x.value; o.free ||= x.free; by.set(x.itemId, o); }
  const times = new Map<string, Set<string>>(); for (const x of r.rows) times.set(x.itemId, (times.get(x.itemId) || new Set()).add(x.d));
  const name = (k: string) => new Date(k + '-15T12:00:00').toLocaleDateString(s.lang === 'ar' ? 'ar-SY' : 'en-GB', { month: 'long', year: 'numeric' });
  return (
    <div className="card col" data-tour="rep-loss" style={{ gap: 10 }}><div className="spread"><h2>{L('خسارة المنتهي', 'Lost to expiry')}<Help id="reports.loss" /></h2><span className="big"><Money v={total} /></span></div>
      <div className="small muted">{m ? name(m) : L('آخر ١٢ شهر، بالكلفة. اكبسي على شهر لتشوفيه لحالو.', 'Last 12 months, at cost. Tap a month to see it alone.')}{m && <> · <button className="btn sm ghost" onClick={() => setM('')}>{L('كل الشهور', 'All months')}</button></>}</div>
      <div className="bars" dir="ltr" style={{ height: 90, gap: 5 }}>{r.months.map((x) => <button key={x.k} className="b" style={{ height: `${Math.max(3, (x.v / max) * 100)}%`, border: 0, cursor: 'pointer', padding: 0, opacity: m && m !== x.k ? 0.4 : 1 }} onClick={() => setM(m === x.k ? '' : x.k)} aria-pressed={m === x.k} aria-label={name(x.k)} title={name(x.k)} />)}</div>
      <div className="spread small muted" dir="ltr"><span className="num">{r.months[0].k}</span><span className="num">{r.months[11].k}</span></div>
      {[...by].sort((a, b) => b[1].value - a[1].value).slice(0, 15).map(([id, o]) => { const i = r.im.get(id), n = times.get(id)?.size || 0; return (
        <div key={id} className="spread small"><span><b>{i ? fullName(i) : L('صنف محذوف', 'Deleted item')}</b> · <Qty v={o.qty} i={i} />{n > 1 && <> <span className="pill r">{L('انتهى أكتر من مرة', 'Expired more than once')} (<span className="num">{n}</span>)</span></>}</span>{o.free && !o.value ? <span className="muted">{L('بلا كلفة مسجّلة', 'no cost recorded')}</span> : <Money v={o.value} />}</div>); })}
      {!rows.length && <Empty>{L('ما انتلف شي منتهي بهالفترة.', 'Nothing expired was destroyed in this period.')}</Empty>}
      {[...times.values()].some((x) => x.size > 1) && <div className="small muted">{L('اللي عليه علامة حمرا: اطلبي منو كمية أقل، أو رجّعيه للمورد قبل ما ينتهي.', 'Marked red: order less of it, or return it to the supplier before it expires.')}</div>}
      {r.waiting.n > 0 && <div className="alert small">{L('كمان في منتهي لسا بالمخزون وما انتلف: ', 'Also still in stock and expired, not destroyed yet: ')}<span className="num">{r.waiting.n}</span> {L('دفعة بقيمة', 'batches worth')} <Money v={r.waiting.v} /></div>}
    </div>
  );
}
