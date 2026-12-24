// AI monthly report: the numbers are computed here; the AI only writes the summary and advice.
import { useState } from 'react';
import { db, usableMap } from '../db';
import { plainQty } from '../parts';
import { useSettings } from '../settings';
import { useAuth } from '../auth';
import { Field, Icon } from '../components/ui';
import { Help } from '../components/Help';
import { aiChat } from '../ai';
import { addDays, fullName, today, startOfDay } from '../util';

export default function MonthlyReport() {
  const { L, s } = useSettings();
  const { can } = useAuth();
  const [month, setMonth] = useState(addDays(today(), -1).slice(0, 7));
  const [out, setOut] = useState(''); const [busy, setBusy] = useState(false); const [phone, setPhone] = useState(s.phone || '');

  async function make() {
    setBusy(true); setOut('');
    try {
      const from = startOfDay(month + '-01'), to = new Date(new Date(month + '-01T00:00:00').setMonth(new Date(month + '-01T00:00:00').getMonth() + 1)).getTime();
      const prevFrom = new Date(new Date(month + '-01T00:00:00').setMonth(new Date(month + '-01T00:00:00').getMonth() - 1)).getTime();
      const [sales, prev, items, sm, batches, customers, exps, reqs] = await Promise.all([
        db.sales.where('at').between(from, to).toArray(), db.sales.where('at').between(prevFrom, from).toArray(), db.items.toArray(), usableMap(), db.batches.toArray(),
        db.customers.toArray(), db.expenses.where('at').between(from, to).toArray(), db.requests.where('at').between(from, to).toArray(),
      ]);
      const live = sales.filter((x) => !x.returned), prevLive = prev.filter((x) => !x.returned);
      const rev = live.reduce((a, x) => a + x.total, 0), cost = live.reduce((a, x) => a + x.lines.reduce((c, l) => c + l.cost * l.qty, 0), 0);
      const by = new Map<string, { name: string; qty: number; rev: number }>();
      live.forEach((x) => x.lines.forEach((l) => { const o = by.get(l.itemId) || { name: l.name, qty: 0, rev: 0 }; o.qty += l.qty; o.rev += l.qty * l.price; by.set(l.itemId, o); }));
      const sold = new Set(by.keys());
      const slow = items.filter((i) => (sm.get(i.id) || 0) > 0 && !sold.has(i.id)).map((i) => ({ name: fullName(i), stock: plainQty(sm.get(i.id) || 0) }));
      const exp90 = batches.filter((b) => b.qty > 0 && b.expiry <= addDays(today(), 90)).map((b) => ({ name: fullName(items.find((i) => i.id === b.itemId) || { name: '?' }), qty: plainQty(b.qty), expiry: b.expiry }));
      const data = {
        month, currency: s.currency.code,
        revenue: rev, previousMonthRevenue: prevLive.reduce((a, x) => a + x.total, 0), invoices: live.length, returns: sales.length - live.length,
        ...(can('profit') ? { grossProfit: rev - cost, marginPct: rev ? Math.round(((rev - cost) / rev) * 100) : 0 } : {}),
        discountsGiven: live.reduce((a, x) => a + x.discount, 0), expenses: exps.reduce((a, e) => a + e.amount, 0),
        topItems: [...by.values()].sort((a, b) => b.rev - a.rev).slice(0, 10).map((x) => ({ ...x, qty: plainQty(x.qty) })), notSoldThisMonth: slow.slice(0, 20), expiringWithin90Days: exp90.slice(0, 20),
        customerDebtsTotal: customers.reduce((a, c) => a + Math.max(0, c.balance), 0), missingMedicinesRequested: reqs.map((r) => r.name),
      };
      setOut(await aiChat(s.ai, `You write a short monthly business report for the owner of the pharmacy "${s.pharmacyName}". Language: ${s.lang === 'ar' ? 'Arabic, simple Syrian-friendly wording' : 'code ' + s.lang}. Use ONLY the numbers given; do not invent any. Structure: 1) the month in 3 lines (with change vs previous month), 2) what sold best, 3) stock that is not moving and expiring stock with a concrete action for each, 4) what to order more of (incl. requested missing medicines), 5) three concrete actions for next month. Plain text, short bullets, suitable for WhatsApp.`, [{ role: 'user', text: JSON.stringify(data) }]));
    } catch (e) { setOut('⚠ ' + (e as Error).message); }
    setBusy(false);
  }
  const wa = (p: string) => p.replace(/\D/g, '').replace(/^09/, '9639').replace(/^00/, '');
  return (
    <div className="card col">
      <div className="spread"><h2>{L('تقرير الشهر بالذكاء الاصطناعي', 'AI monthly report')}<Help id="reports.monthly" /></h2></div>
      <div className="small muted">{L('الأرقام بيحسبها التطبيق، والذكاء الاصطناعي بيكتب الملخص والنصايح. بعدها بتبعتو لحالك أو لشريكك على واتساب.', 'The app computes the numbers; the AI writes the summary and advice. Then send it to yourself or a partner on WhatsApp.')}</div>
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <Field label={L('الشهر', 'Month')}><input className="in" type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></Field>
        <button className="btn pri" onClick={make} disabled={busy}>{busy ? <span className="spin" /> : <Icon n="spark" />}{L('اكتب التقرير', 'Write report')}</button>
      </div>
      {out && <>
        <div className="alert g" style={{ whiteSpace: 'pre-wrap', fontWeight: 500, lineHeight: 1.8 }}>{out}</div>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <Field label={L('رقم الواتساب', 'WhatsApp number')}><input className="in" dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} style={{ width: 200 }} /></Field>
          <a className="btn" href={`https://wa.me/${wa(phone)}?text=${encodeURIComponent(`${s.pharmacyName} · ${month}\n\n${out}`)}`} target="_blank" rel="noreferrer"><Icon n="whatsapp" />{L('ابعت واتساب', 'Send on WhatsApp')}</a>
        </div>
      </>}
    </div>
  );
}
