// "Prices and the dollar" (v0.39): today's rate, which medicines follow it, and the new prices to approve. See src/dollar.ts.
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { bulkPrices, db } from '../db';
import { askRate, autoRate, bigJump, dollarChanges, getRate, guessOld, inApp, linkDollar, setOld, setRate, type Quotes } from '../dollar';
import { useSettings } from '../settings';
import { AmountInput, Empty, Field, Modal, Money, useOnce } from '../components/ui';
import { Help } from '../components/Help';
import { fmtDate, fmtTime, fullName } from '../util';

export function DollarModal({ onClose }: { onClose: () => void }) {
  const { L, s } = useSettings();
  const d = useLiveQuery(async () => {
    const [items, purchases, sups, rate, quotes, guess] = await Promise.all([db.items.orderBy('name').toArray(), db.purchases.orderBy('at').toArray(), db.suppliers.toArray(), getRate(), db.settings.get('usdQuotes'), guessOld()]);
    const from = new Map<string, string>(); for (const p of purchases) if (p.supplierId) for (const l of p.lines) from.set(l.itemId, p.supplierId);
    return { items, from, sups: sups.filter((x) => [...from.values()].includes(x.id)), rate: rate || null, quotes: quotes?.value as Quotes | undefined, old: rate?.old ?? guess };
  }, []);
  const [typed, setTyped] = useState(0); const [flip, setFlip] = useState<Set<string>>(new Set()); const [by, setBy] = useState('all'); const [busy, once] = useOnce(); const [msg, setMsg] = useState(''); const [asked, setAsked] = useState<'wait' | 'ok' | 'none'>('wait');
  const lira = s.currency.code === 'SYP';
  useEffect(() => { if (!lira) { setAsked('ok'); return; } void askRate().then(async (q) => { setAsked(q?.list.length ? 'ok' : 'none'); await autoRate(q); }); }, [lira]);
  if (!d) return null;
  const r = d.rate, list = r ? dollarChanges(d.items, r.rate, s.currency.decimals) : [], linked = d.items.filter((i) => i.usd).length;
  const on = (id: string, above: boolean) => above === flip.has(id), pick = list.filter((x) => on(x.item.id, x.above)); // above the official price: only when she ticks it
  const cats = [...new Set(d.items.map((i) => (i.category || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));
  const group = d.items.filter((i) => i.price > 0 && (by === 'all' || (by.startsWith('s:') ? d.from.get(i.id) === by.slice(2) : (i.category || '').trim() === by.slice(2))));
  const KIND = { market: L('السوق', 'Market'), official: L('الرسمي', 'Official'), approx: L('تقريبي', 'Approximate') };
  async function apply() {
    if (!confirm(L(`رح يتغيّر سعر ${pick.length} دوا على دولار ${r!.rate}. متأكدة؟`, `${pick.length} prices will change at ${r!.rate} for a dollar. Continue?`))) return;
    const n = await bulkPrices(pick.map((x) => ({ itemId: x.item.id, old: x.item.price, now: x.now })), `$ ${r!.rate}`, true);
    setFlip(new Set()); setMsg(L(`تغيّر سعر ${n} دوا. للتراجع: «غيّري أسعار مجموعة».`, `${n} prices changed. To undo: "Change group prices".`));
  }
  const use = (rate: number, source: string, auto: boolean, date?: string) => once(async () => {
    if (bigJump(r?.rate, rate) && !confirm(L(`السعر الجديد ${rate} بعيد كتير عن ${r!.rate}. متأكدة؟`, `The new rate ${rate} is far from ${r!.rate}. Are you sure?`))) return;
    await setRate(rate, { source, auto, date }); setTyped(0); setMsg('');
  });
  return (
    <Modal title={L('الأسعار والدولار', 'Prices and the dollar')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{L('إغلاق', 'Close')}</button><button className="btn pri" data-tour="dollar-apply" disabled={busy || !pick.length} onClick={() => once(apply)}><span>{L('طبّقي الأسعار', 'Apply prices')} (<span className="num">{pick.length}</span>)</span></button></>}>
      <div className="small muted">{L('علّمي الأدوية اللي سعرها بيمشي مع الدولار. لما يتغيّر، بيطلعلك السعر الجديد لكل دوا، وانتي بتوافقي. ما في سعر بيتغيّر لحالو.', 'Mark the medicines whose price follows the dollar. When it moves you see the new price of each, and you approve. No price changes by itself.')}<Help id="items.dollar" /></div>
      {msg && <div className="alert g small" role="status">{msg}</div>}
      <div className="card col" data-tour="dollar-rate" style={{ gap: 10 }}>
        <div className="spread"><span>{L('الدولار بالتطبيق هلق', 'Dollar in the app now')}</span><span className="big">{r ? <Money v={r.rate} /> : '—'}</span></div>
        {r && <span className="small muted">{r.source === 'manual' ? L('مكتوب باليد', 'Typed by hand') : r.source} · <span className="num">{fmtDate(r.at)} {fmtTime(r.at)}</span></span>}
        {lira && <>
          {d.quotes?.list.map((q) => { const v = inApp(q.rate, d.old); return (
            <div key={q.source + q.kind} className="spread small" data-quote={q.kind}><span>{KIND[q.kind]} <span className="muted">({q.source}{q.date && <> · <span className="num">{q.date.slice(0, 10)}</span></>})</span></span><span className="row" style={{ gap: 8 }}><b><Money v={v} /></b><button className="btn sm" disabled={busy || r?.rate === v} onClick={() => use(v, q.source, q.kind === 'market', q.date)}>{L('استعمليه', 'Use it')}</button></span></div>); })}
          {asked === 'wait' ? <span className="small muted">{L('عم نجيب السعر…', 'Getting the rate…')}</span> : asked === 'none' && <div className="alert small">{L('ما قدرنا نجيب السعر من النت هلق. اكتبيه بإيدك تحت.', 'Could not get the rate from the internet now. Type it below.')}</div>}
          {asked === 'ok' && !d.quotes?.list.some((q) => q.kind === 'market') && <div className="alert small">{L('سعر السوق مش واصل من النت هلق. التقريبي ممكن يفرق كتير عن السوق: الأحسن تكتبي السعر بإيدك.', 'The market rate is not coming from the internet now. The approximate one can be far from the market: better type the rate yourself.')}</div>}
        </>}
        <div className="row" style={{ alignItems: 'flex-end' }}><Field label={L('أو اكتبي السعر', 'Or type the rate')}><AmountInput style={{ width: 130 }} value={typed} onValue={setTyped} /></Field><button className="btn" disabled={busy || !(typed > 0)} onClick={() => use(typed, 'manual', false)}>{L('احفظي', 'Save')}</button></div>
        {lira && r && <>
          <label className="check small"><input type="checkbox" checked={r.auto} onChange={(e) => void setRate(r.rate, { source: r.source, auto: e.target.checked, date: r.date })} />{L('خدي سعر السوق لحالك لما يتغيّر (الأسعار بتضل بموافقتي)', 'Take the market rate by itself when it changes (prices still wait for me)')}</label>
          <Field label={L('الأسعار بالتطبيق بـ', 'Prices in the app are in')}><select className="in" style={{ width: 'auto' }} value={d.old ? 'old' : 'new'} onChange={(e) => void setOld(e.target.value === 'old')}><option value="new">{L('الليرة الجديدة', 'New lira')}</option><option value="old">{L('الليرة القديمة (قبل حذف الصفرين)', 'Old lira (before two zeros were removed)')}</option></select></Field></>}
      </div>
      {r && <div className="card col" data-tour="dollar-link" style={{ gap: 10 }}>
        <div className="spread"><b>{L('الأدوية المربوطة', 'Linked medicines')}</b><span><span className="num">{linked}</span> / <span className="num">{d.items.length}</span></span></div>
        <div className="row"><select className="in" style={{ flex: '1 1 200px', width: 'auto' }} value={by} onChange={(e) => setBy(e.target.value)} aria-label={L('المجموعة', 'Group')}><option value="all">{L('كل الأدوية', 'All medicines')}</option>{d.sups.length > 0 && <optgroup label={L('المورد', 'Supplier')}>{d.sups.map((x) => <option key={x.id} value={'s:' + x.id}>{x.name}</option>)}</optgroup>}{cats.length > 0 && <optgroup label={L('التصنيف', 'Category')}>{cats.map((x) => <option key={x} value={'c:' + x}>{x}</option>)}</optgroup>}</select>
          <button className="btn" disabled={busy || !group.some((i) => !i.usd)} onClick={() => once(() => linkDollar(group.map((i) => i.id), true))}>{L('اربطيهن', 'Link')} (<span className="num">{group.filter((i) => !i.usd).length}</span>)</button>
          <button className="btn ghost" disabled={busy || !group.some((i) => i.usd)} onClick={() => once(() => linkDollar(group.map((i) => i.id), false))}>{L('فكّيهن', 'Unlink')}</button></div>
        <span className="small muted">{L('الربط بيعتبر إنو سعر اليوم مزبوط على دولار اليوم. لدوا لحالو: من نافذتو.', "Linking takes today's price as right at today's rate. For one medicine: in its own window.")}</span>
      </div>}
      {list.length > 0 && <div className="scroll" style={{ maxHeight: 320 }}><table className="tbl" data-tour="dollar-list"><thead><tr><th></th><th>{L('الدوا', 'Medicine')}</th><th>{L('القديم', 'Old')}</th><th>{L('الجديد', 'New')}</th></tr></thead><tbody>
        {list.map(({ item: i, now, above }) => <tr key={i.id}><td><input type="checkbox" aria-label={fullName(i)} checked={on(i.id, above)} onChange={() => setFlip((o) => { const n = new Set(o); if (!n.delete(i.id)) n.add(i.id); return n; })} /></td><td className="small">{fullName(i)}</td><td><Money v={i.price} /></td><td><b><Money v={now} /></b>{above && <span className="pill r">{L('فوق الرسمي', 'Above official')}</span>}</td></tr>)}
      </tbody></table></div>}
      {r && linked > 0 && !list.length && <Empty>{L('الأسعار المربوطة ماشية مع الدولار.', 'Linked prices match the dollar.')}</Empty>}
    </Modal>
  );
}
