// "Five-minute count" (v0.39), on the count tab: ten medicines, one number each. See src/dailyCount.ts.
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db, getCurrentUser, type CountLine, type Item } from '../db';
import { againOne, correctOne, countOne, dailyId, pickDaily, startDaily } from '../dailyCount';
import { useSettings } from '../settings';
import { ItemPic } from './ItemPic';
import { Help } from './Help';
import { Qty, QtyInput, useOnce } from './ui';

export function DailyCount() {
  const { L } = useSettings();
  const c = useLiveQuery(() => db.counts.get(dailyId()).then((x) => x ?? null), []);
  const free = useLiveQuery(async () => (await pickDaily()).length, []);
  const items = new Map((useLiveQuery(() => db.items.toArray(), []) || []).map((i) => [i.id, i]));
  const [busy, once] = useOnce();
  if (c === undefined || free === undefined || (!c && !free)) return null;
  const done = c?.lines.filter((l) => l.ok).length || 0, fixed = c?.lines.filter((l) => l.fixed).length || 0;
  return (
    <div className="card col" data-tour="count-daily" style={{ gap: 10 }}>
      <div className="spread"><h2>{L('جرد الخمس دقايق', 'Five-minute count')}<Help id="items.daily" /></h2>{c && <span className="small muted"><span className="num">{done}</span> / <span className="num">{c.lines.length}</span></span>}</div>
      {!c ? <><span className="small muted">{L('كل يوم كم دوا بس: الأكتر بيعاً والأغلى واللي من زمان ما انعدّ. بشهرين بيكون كل المحل انعدّ بلا ما تسكّري.', 'Only a few medicines a day: the best sellers, the most valuable and those not counted for long. In a couple of months the whole shop has been counted without closing.')}</span>
        <button className="btn pri" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => once(async () => { await startDaily(getCurrentUser()); })}>{L('ابدأ عدّ اليوم', "Start today's count")} (<span className="num">{free}</span>)</button></>
        : <>
          <div className="hbar"><i style={{ width: `${(done / Math.max(1, c.lines.length)) * 100}%` }} /></div>
          {c.status === 'applied' ? <div className="alert g small">{L('خلص عدّ اليوم. ', "Today's count is done. ")}{fixed ? <>{L('انصلح المخزون لـ ', 'Stock corrected for ')}<span className="num">{fixed}</span>.</> : L('كلو مطابق.', 'Everything matched.')}</div>
            : c.lines.map((l) => <Line key={l.itemId} id={c.id} l={l} item={items.get(l.itemId)} />)}
        </>}
    </div>
  );
}

function Line({ id, l, item }: { id: string; l: CountLine; item?: Item }) {
  const { L } = useSettings();
  const [n, setN] = useState(NaN); const [busy, once] = useOnce();
  const save = () => { if (n >= 0) once(() => countOne(id, l.itemId, n)); };
  return (
    <div className="spread" data-daily={l.itemId} style={{ gap: 8, flexWrap: 'wrap', padding: '8px 0', borderTop: '1px solid var(--line)' }}>
      <span className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>{item && <ItemPic item={item} size={30} />}<b>{l.name}</b></span>
      {l.ok ? <span className="small" style={{ color: 'var(--green)' }}>✓ {l.fixed ? <>{L('انصلح: ', 'corrected: ')}<Qty v={l.counted} i={item} /></> : L('مطابق', 'matches')}</span>
        : l.counted >= 0 ? <span className="row small" style={{ gap: 8 }}>{L('عدّيتي', 'Counted')} <b><Qty v={l.counted} i={item} /></b> · {L('بالتطبيق', 'app says')} <b><Qty v={l.expected} i={item} /></b>
          <button className="btn sm pri" disabled={busy} onClick={() => once(() => correctOne(id, l.itemId))}>{L('صلّحي المخزون', 'Correct the stock')}</button><button className="btn sm" disabled={busy} onClick={() => { setN(NaN); void againOne(id, l.itemId); }}>{L('عدّي من جديد', 'Count again')}</button></span>
          : <span className="row" style={{ gap: 8 }}><QtyInput value={n} onValue={setN} i={item} width={80} onEnter={save} /><button className="btn sm" disabled={busy || !(n >= 0)} onClick={save}>{L('سجّل', 'Save')}</button></span>}
    </div>
  );
}
