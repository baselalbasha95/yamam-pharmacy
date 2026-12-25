// Things the app prepares by itself so the pharmacist does less by hand (v0.18):
//  1. reorderBySupplier(): today's order for each supplier (sales pace + reorder level − stock that has not expired), the supplier = who sold it last
//  3. expiringSlow(): stock that will not sell before it expires at the current pace → offer a discount or send it back
//  6. costRises(): the last delivery cost more than the one before, and the price did not follow → suggested new price
//  7. anomalies(): cash differences, big discounts, many returns in the last 7 days (owner only)
//  8. dailyBriefing(): the AI briefing written once a day by itself, plus one morning notification
//  2. daySummary(): end-of-day summary when the drawer is closed (numbers computed here, AI only words it)
import type { ConvertMark } from './convert';
import { db, usableMap, type Item, type PriceUndo, type Sale } from './db';
import { addDays, daysUntil, fullName, startOfDay, today } from './util';
import { aiChat, pharmacySnapshot } from './ai';
import { plainQty, wholeUp } from './parts';
import type { AppSettings } from './settings';

const DAY = 864e5;
type L = (a: string, e: string) => string;

async function soldSince(days: number) {
  const m = new Map<string, number>();
  for (const s of await db.sales.where('at').above(Date.now() - days * DAY).toArray()) if (!s.returned) for (const l of s.lines) m.set(l.itemId, (m.get(l.itemId) || 0) + l.qty);
  return m;
}

export type SupplierOrder = { supplierId: string; name: string; phone?: string; lines: { item: Item; need: number }[] };
export async function reorderBySupplier(): Promise<SupplierOrder[]> {
  const [items, sm, sold, purchases, sups] = await Promise.all([db.items.toArray(), usableMap(), soldSince(30), db.purchases.orderBy('at').toArray(), db.suppliers.toArray()]);
  const lastSup = new Map<string, string>();
  for (const p of purchases) if (p.supplierId) for (const l of p.lines) lastSup.set(l.itemId, p.supplierId);
  const by = new Map<string, SupplierOrder>();
  for (const i of items) {
    const st = sm.get(i.id) || 0, s30 = sold.get(i.id) || 0;
    const need = Math.max(0, wholeUp(s30 + i.minStock - st));
    if (!need || (st > i.minStock && s30 === 0)) continue;
    const sid = lastSup.get(i.id) || '';
    const sup = sups.find((x) => x.id === sid);
    if (!by.has(sid)) by.set(sid, { supplierId: sid, name: sup?.name || '', phone: sup?.phone, lines: [] });
    by.get(sid)!.lines.push({ item: i, need });
  }
  return [...by.values()].sort((a, b) => (a.supplierId ? 0 : 1) - (b.supplierId ? 0 : 1) || b.lines.length - a.lines.length);
}
export function orderText(o: SupplierOrder, pharmacy: string, L: L) {
  return `${L('طلبية من', 'Order from')} ${pharmacy}:\n` + o.lines.map((l) => `- ${fullName(l.item)}: ${l.need}`).join('\n');
}

export type SlowExpiry = { item: Item; qty: number; expiry: string; days: number; willSell: number };
export async function expiringSlow(withinDays = 60): Promise<SlowExpiry[]> {
  const [items, batches, sold] = await Promise.all([db.items.toArray(), db.batches.toArray(), soldSince(60)]);
  const offered = new Set((await db.offers.toArray()).filter((o) => o.active).flatMap((o) => o.itemIds));
  const out: SlowExpiry[] = [];
  for (const i of items) {
    if (offered.has(i.id)) continue;
    const bs = batches.filter((b) => b.itemId === i.id && b.qty > 0 && daysUntil(b.expiry) >= 0 && daysUntil(b.expiry) <= withinDays);
    if (!bs.length) continue;
    const qty = Math.ceil(bs.reduce((a, b) => a + b.qty, 0) - 1e-4); const first = bs.sort((a, b) => (a.expiry < b.expiry ? -1 : 1))[0];
    const days = daysUntil(first.expiry); const willSell = Math.floor(((sold.get(i.id) || 0) / 60) * days);
    if (qty > willSell) out.push({ item: i, qty: qty - willSell, expiry: first.expiry, days, willSell });
  }
  return out.sort((a, b) => a.days - b.days);
}

/** A round step for a price of this size: 50 for thousands, 5 for hundreds, 0.5 for tens… never finer than the currency shows. */
export const priceStep = (v: number, dec: number) => Math.max(v >= 1000 ? 50 : 5 * 10 ** (Math.floor(Math.log10(Math.max(v, 1e-6))) - 2), 10 ** -dec);
/** What 1000 of the old lira is now, after amounts were converted (convert.ts). */
const bigAmount = async () => 1000 * (((await db.shared.get('convert'))?.value as { total?: number } | null | undefined)?.total || 1);

/** Not suggested once somebody set the price after that delivery, or when the price already keeps the old margin on the new cost. */
export type CostRise = { item: Item; oldCost: number; newCost: number; suggested: number };
export async function costRises(): Promise<CostRise[]> {
  const [items, batches, set, undo] = await Promise.all([db.items.toArray(), db.batches.toArray(), db.audit.where('action').equals('price').toArray(), db.shared.get('priceUndo')]);
  const dec = ((await db.shared.get('app'))?.value as Partial<AppSettings> | undefined)?.currency?.decimals ?? 0;
  const group = undo?.value as PriceUndo | null | undefined;
  // the log keeps the numbers of its day: a price written before a conversion is compared in today's unit
  const conv = (await db.shared.get('convert'))?.value as ConvertMark | null | undefined;
  const isNow = (a: { at: number; detail: string }, p: number) => { const n = Number(/→ ([\d.]+)/.exec(a.detail)?.[1]); return n === p || (!!conv?.done && a.at < conv.at && [conv.factor, conv.total || conv.factor].some((f) => Math.abs(n * f - p) <= Math.max(10 ** -dec, 0.01))); };
  let sales: Sale[] | undefined; // read only when a cost went up
  const out: CostRise[] = [];
  for (const i of items) {
    const bs = batches.filter((b) => b.itemId === i.id && b.cost > 0).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    if (bs.length < 2) continue;
    const last = bs[bs.length - 1].createdAt || 0, at = (b: (typeof bs)[number]) => b.list ?? b.cost /* free boxes in one delivery do not make the next one dearer */, newCost = at(bs[bs.length - 1]), oldCost = at(bs[bs.length - 2]);
    if (newCost <= oldCost * 1.03) continue;
    // the price now in force was set after the delivery (item window, this card, or a group change)
    if (set.some((a) => a.at > last && a.detail.startsWith(i.name) && isNow(a, i.price)) || (group && group.at > last && group.rows.some((r) => r.itemId === i.id && r.now === i.price))) continue;
    // what it sold for before the delivery: a price raised since then is not raised a second time
    sales ??= await db.sales.where('at').above(Date.now() - 90 * DAY).toArray();
    const before = sales.filter((x) => x.at < last && !x.returned).flatMap((x) => x.lines).filter((l) => l.itemId === i.id && l.price > 0).pop()?.price ?? i.price;
    const margin = Math.min(i.price, before) / oldCost; if (i.price / newCost >= margin - 1e-6) continue;
    const want = newCost * margin, step = priceStep(want, dec), suggested = +(Math.ceil(want / step - 1e-6) * step).toFixed(6); // keep the old margin, rounded up
    if (suggested > i.price && !(i.officialPrice && i.price >= i.officialPrice)) out.push({ item: i, oldCost, newCost, suggested: i.officialPrice ? Math.min(suggested, i.officialPrice) : suggested });
  }
  return out.filter((x) => x.suggested > x.item.price);
}

export type Anomaly = { kind: 'cash' | 'discount' | 'returns' | 'rxrepeat'; text: [string, string]; at: number; amount?: number };
export async function anomalies(): Promise<Anomaly[]> {
  const since = Date.now() - 7 * DAY, big = await bigAmount(); const out: Anomaly[] = [];
  const users = new Map((await db.users.toArray()).map((u) => [u.id, u.name]));
  for (const s of await db.shifts.toArray()) {
    if (!s.closedAt || s.closedAt < since) continue;
    const d = (s.counted || 0) - (s.expected || 0);
    if (Math.abs(d) > Math.max(big, (s.expected || 0) * 0.02)) out.push({ kind: 'cash', at: s.closedAt, amount: d, text: [`فرق بالصندوق (${users.get(s.closedBy || s.userId || '') || '—'})`, `Cash difference (${users.get(s.closedBy || s.userId || '') || '—'})`] });
  }
  const sales = await db.sales.where('at').above(since).toArray();
  for (const s of sales) {
    const gross = s.total + (s.discount || 0);
    if (s.discount && gross > 0 && s.discount / gross >= 0.2 && s.discount >= big) out.push({ kind: 'discount', at: s.at, amount: s.discount, text: [`خصم كبير #${s.no} (${users.get(s.userId || '') || '—'})`, `Big discount #${s.no} (${users.get(s.userId || '') || '—'})`] });
  }
  const ret = new Map<string, number>();
  for (const s of sales) if (s.returned) ret.set(s.userId || '', (ret.get(s.userId || '') || 0) + 1);
  for (const [u, n] of ret) if (n >= 5) out.push({ kind: 'returns', at: Date.now(), text: [`${n} مرتجعات بأسبوع (${users.get(u) || '—'})`, `${n} returns this week (${users.get(u) || '—'})`] });
  // idea 11: a prescription (or controlled) medicine sold to the same customer 3 times or more in 30 days
  const rxIds = new Map((await db.items.filter((i) => i.rx || !!i.controlled).toArray()).map((i) => [i.id, i]));
  const custs = new Map((await db.customers.toArray()).map((c) => [c.id, c.name]));
  const rep = new Map<string, { n: number; qty: number; last: number; item: string; cust: string }>();
  for (const x of await db.sales.where('at').above(Date.now() - 30 * DAY).toArray()) {
    if (x.returned || !x.customerId) continue;
    for (const l of x.lines) { if (!rxIds.has(l.itemId)) continue; const k = x.customerId + '|' + l.itemId, o = rep.get(k) || { n: 0, qty: 0, last: 0, item: l.name, cust: custs.get(x.customerId) || '—' }; o.n++; o.qty += l.qty; o.last = Math.max(o.last, x.at); rep.set(k, o); }
  }
  for (const o of rep.values()) if (o.n >= 3) out.push({ kind: 'rxrepeat', at: o.last, text: [`${o.item} انباع ${o.n} مرات لـ ${o.cust} بآخر شهر (${plainQty(o.qty)} علبة)`, `${o.item} sold ${o.n} times to ${o.cust} in the last month (${plainQty(o.qty)} boxes)`] });
  return out.sort((a, b) => b.at - a.at);
}

/** The AI briefing, written by itself once a day (after 7 in the morning) on one device that may see the data. */
export async function dailyBriefing(s: AppSettings, canData: boolean, force = false): Promise<string | null> {
  const prev = (await db.settings.get('briefing'))?.value as { date: string; text: string } | undefined;
  if (!force && prev?.date === today()) return prev.text;
  if (!canData || s.ai.provider === 'none' || (s.ai.provider !== 'ollama' && !s.ai.apiKey) || (s.ai.provider !== 'ollama' && !navigator.onLine)) return prev?.date === today() ? prev.text : null;
  if (!force && new Date().getHours() < 7) return null;
  if (!force) await db.settings.put({ key: 'briefing', value: { date: today(), text: '' } }); // one try a day
  try {
    const snap = await pharmacySnapshot(200); // without profit: the text stays on this device for everyone who sees the home page
    const text = await aiChat(s.ai, `You are an assistant for a pharmacy owner. Answer in ${s.lang === 'ar' ? 'Syrian-friendly Arabic' : 'the language with code ' + s.lang}. Currency: ${s.currency.code}. Be short and practical: max 6 bullet points.`,
      [{ role: 'user', text: 'Here is my pharmacy data as JSON. Give me today\'s most important actions (what to reorder, what expires soon and how to move it, debts to follow up, sales trends).\n' + JSON.stringify(snap) }]);
    await db.settings.put({ key: 'briefing', value: { date: today(), text } });
    return text;
  } catch { return null; }
}

/** One morning notification with what is ready: the order, the briefing, anomalies. */
export async function morningAuto(s: AppSettings, L: L, opts: { canData: boolean; owner: boolean }) {
  if (new Date().getHours() < 7) return;
  if ((await db.settings.get('autoDay'))?.value === today()) return;
  await db.settings.put({ key: 'autoDay', value: today() });
  const [orders, briefing, odd] = await Promise.all([opts.canData ? reorderBySupplier() : Promise.resolve([]), dailyBriefing(s, opts.canData), opts.owner ? anomalies() : Promise.resolve([])]);
  const n = orders.reduce((a, o) => a + o.lines.length, 0);
  const parts = [n && L(`طلبية اليوم جاهزة: ${n} صنف`, `Today's order is ready: ${n} items`), briefing && L('نصيحة اليوم جاهزة', 'Today\'s briefing is ready'), odd.length && L(`${odd.length} شي غريب لازم تشوفيه`, `${odd.length} things to check`)].filter(Boolean) as string[];
  if (!parts.length || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    const title = `${s.pharmacyName}: ${L('جاهز لحالو', 'Ready for you')}`;
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, { body: parts.join(' · '), icon: './icon-192.png', tag: 'auto' }); else new Notification(title, { body: parts.join(' · '), icon: './icon-192.png' });
  } catch { /* not allowed */ }
}

/** End-of-day numbers for the closing summary (all devices, today). */
export async function dayNumbers() {
  const from = startOfDay(today()), to = startOfDay(addDays(today(), 1));
  const sales = (await db.sales.where('at').between(from, to).toArray());
  const live = sales.filter((x) => !x.returned);
  const revenue = live.reduce((a, x) => a + x.total, 0);
  const profit = live.reduce((a, x) => a + x.total - x.lines.reduce((c, l) => c + l.cost * l.qty, 0), 0);
  const debt = live.reduce((a, x) => a + Math.max(0, x.total - x.paid - (x.insurerShare || 0)), 0);
  const top = new Map<string, number>(); for (const x of live) for (const l of x.lines) top.set(l.name, (top.get(l.name) || 0) + l.qty);
  const paid = (await db.payments.where('at').between(from, to).toArray()).filter((p) => p.customerId).reduce((a, p) => a + p.amount, 0);
  const orders = await reorderBySupplier();
  return { date: today(), count: live.length, returns: sales.length - live.length, revenue, profit, debtNew: debt, debtPaid: paid, top: [...top.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5), toOrder: orders.reduce((a, o) => a + o.lines.length, 0) };
}
export async function daySummary(s: AppSettings, L: L, withProfit: boolean, extra: { counted?: number; expected?: number }) {
  const n = await dayNumbers();
  const fmt = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: s.currency.decimals });
  const lines = [
    `${s.pharmacyName} · ${n.date}`,
    `${L('المبيع', 'Sales')}: ${fmt(n.revenue)} ${s.currency.symbol} (${n.count} ${L('فاتورة', 'invoices')})`,
    withProfit ? `${L('الربح التقريبي', 'Gross profit')}: ${fmt(n.profit)} ${s.currency.symbol}` : '',
    n.returns ? `${L('مرتجعات', 'Returns')}: ${n.returns}` : '',
    `${L('دين جديد', 'New debt')}: ${fmt(n.debtNew)} · ${L('انقبض من الديون', 'Debt collected')}: ${fmt(n.debtPaid)}`,
    extra.expected !== undefined ? `${L('الصندوق', 'Drawer')}: ${L('المعدود', 'counted')} ${fmt(extra.counted || 0)} / ${L('المفروض', 'expected')} ${fmt(extra.expected)}` : '',
    n.top.length ? `${L('الأكتر مبيعاً', 'Top sellers')}: ${n.top.map(([k, v]) => `${k} (${plainQty(v)})`).join('، ')}` : '',
    n.toOrder ? `${L('لازم ينطلب بكرا', 'To order tomorrow')}: ${n.toOrder} ${L('صنف', 'items')}` : '',
  ].filter(Boolean);
  let text = lines.join('\n');
  if (s.ai.provider !== 'none' && (s.ai.provider === 'ollama' || (s.ai.apiKey && navigator.onLine))) {
    try {
      const ai = await aiChat(s.ai, `Write a very short end-of-day note for a pharmacy owner in ${s.lang === 'ar' ? 'Syrian Arabic' : s.lang}: 2 or 3 sentences after the numbers, e.g. how the day went compared to normal and one thing to do tomorrow. Do not change or repeat the numbers. No markdown.`,
        [{ role: 'user', text: text + '\n\n[last 30 days for comparison]\n' + JSON.stringify((await pharmacySnapshot(60, withProfit)).totals) }]);
      if (ai.trim()) text += '\n\n' + ai.trim();
    } catch { /* numbers only */ }
  }
  return text;
}
