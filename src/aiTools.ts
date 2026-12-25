// Tool calling for the assistant (plan item 8). Works with every provider (Gemini, OpenAI, Claude, Ollama) because it is plain text:
// the model writes <<TOOL {"name":"…","args":{…}}>> on its own line, the app runs the query on the local database and sends the result back,
// up to MAX_ROUNDS times, then the model answers. A small snapshot still goes with the question; the tools fetch exact details.
// Tools are gated by the user's permissions (a cashier gets no profits, debts or supplier data).
import { matchMedicine } from './match';
import { db, stockSplit, usableMap } from './db';
import type { Perm } from './auth';
import { lineQty, partPrice, plainQty, splits } from './parts';
import { addDays, daysUntil, fullName, norm, startOfDay, today } from './util';

export const MAX_ROUNDS = 6; // looking something up, then getting it ready, then a correction
type Args = Record<string, unknown>;
type Tool = { desc: string; perm?: Perm; run: (a: Args) => Promise<unknown> };

const str = (v: unknown) => String(v ?? '').trim();
const num = (v: unknown, d: number) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
const day = (t: number) => new Date(t).toLocaleDateString('en-CA');
const match = (q: string, ...xs: (string | undefined)[]) => { const k = norm(q); return !k || xs.some((x) => x && norm(x).includes(k)); };
const isDay = (v: unknown) => /^\d{4}-\d{2}-\d{2}/.exec(str(v))?.[0]; // also with a time after it
const range = (a: Args) => {
  const to = isDay(a.to) || today(), from = isDay(a.from) || (a.to && !a.days ? to : addDays(to, -num(a.days, 30) + 1));
  return { from, to, a: startOfDay(from), b: startOfDay(addDays(to, 1)) };
};

/** Quantities are boxes; a medicine sold by the strip can have a fraction of a box. */
const partsInfo = (i: Parameters<typeof partPrice>[0]) => (splits(i) ? { stripsPerBox: splits(i), stripPrice: partPrice(i) } : {});

const TOOLS: Record<string, Tool> = {
  searchItems: { desc: 'searchItems {q, limit?}: items whose trade name, generic (active ingredient), barcode or category contains q. Returns price, stock (usable), expired boxes, nearest expiry, rx.', run: async (a) => {
    const [items, sm, batches] = await Promise.all([db.items.toArray(), stockSplit(), db.batches.toArray()]);
    const q = str(a.q), m = matchMedicine(items, q), found = m.item ? [m.item] : m.options;
    return items.filter((i) => match(q, fullName(i), i.name, i.nameEn, i.generic, i.barcode, i.category, i.company) || found.includes(i)).slice(0, num(a.limit, 25)).map((i) => {
      const near = batches.filter((b) => b.itemId === i.id && b.qty > 0 && daysUntil(b.expiry) >= 0).sort((x, y) => (x.expiry < y.expiry ? -1 : 1))[0];
      return { name: i.name, strength: i.strength, form: i.form, generic: i.generic, barcode: i.barcode, price: i.price, stock: plainQty(sm.get(i.id)?.usable || 0), expired: plainQty(sm.get(i.id)?.expired || 0) || undefined, ...partsInfo(i), min: i.minStock, nearestExpiry: near?.expiry, rx: i.rx };
    });
  } },
  itemDetail: { desc: 'itemDetail {name}: one item with every batch (qty, expiry, cost if allowed) and its sales in the last 90 days.', run: async (a) => {
    const items = await db.items.toArray(), name = str(a.name), m = matchMedicine(items, name, { barcode: name });
    const part = m.item || m.options.length ? [] : items.filter((i) => match(name, fullName(i), i.nameEn)), it = m.item || (part.length === 1 ? part[0] : undefined);
    if (!it) { const c = m.options.length ? m.options : part; return c.length ? { error: 'several items or strengths: ask which one, then call again with its full name', options: c.slice(0, 12).map(fullName) } : { error: 'not found' }; }
    const batches = await db.batches.where('itemId').equals(it.id).toArray();
    const sales = await db.sales.where('at').above(startOfDay(addDays(today(), -90))).toArray();
    let sold30 = 0, sold90 = 0; const s30 = startOfDay(addDays(today(), -30));
    for (const s of sales) if (!s.returned) for (const l of s.lines) if (l.itemId === it.id) { sold90 += l.qty; if (s.at >= s30) sold30 += l.qty; }
    return { name: it.name, strength: it.strength, generic: it.generic, barcode: it.barcode, price: it.price, officialPrice: it.officialPrice, min: it.minStock, rx: it.rx, sold30: plainQty(sold30), sold90: plainQty(sold90), ...partsInfo(it),
      batches: batches.filter((b) => b.qty !== 0).map((b) => ({ qty: plainQty(b.qty), expiry: b.expiry, daysLeft: daysUntil(b.expiry), cost: b.cost, batchNo: b.batchNo })) };
  } },
  salesBetween: { desc: 'salesBetween {from?: YYYY-MM-DD, to?: YYYY-MM-DD, days?}: totals for a period (revenue, count, by payment method, by day; gross profit only if allowed).', perm: 'reports', run: async (a) => {
    const r = range(a);
    const sales = (await db.sales.where('at').between(r.a, r.b).toArray()).filter((s) => !s.returned);
    const byMethod: Record<string, number> = {}, byDay: Record<string, number> = {};
    let revenue = 0, profit = 0;
    for (const s of sales) { revenue += s.total; profit += s.total - s.lines.reduce((c, l) => c + l.cost * l.qty, 0); byMethod[s.method] = (byMethod[s.method] || 0) + s.total; byDay[day(s.at)] = (byDay[day(s.at)] || 0) + s.total; }
    return { from: r.from, to: r.to, revenue, count: sales.length, grossProfit: profit, byMethod, byDay };
  } },
  topSellers: { desc: 'topSellers {from?, to?, days?, limit?}: best-selling items by quantity and revenue in a period.', perm: 'reports', run: async (a) => {
    const r = range(a); const m = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const s of await db.sales.where('at').between(r.a, r.b).toArray()) if (!s.returned) for (const l of s.lines) {
      const x = m.get(l.itemId) || { name: l.name, qty: 0, revenue: 0 }; x.qty += l.qty; x.revenue += l.qty * l.price; m.set(l.itemId, x);
    }
    return { from: r.from, to: r.to, top: [...m.values()].sort((x, y) => y.qty - x.qty).slice(0, num(a.limit, 15)).map((x) => ({ ...x, qty: plainQty(x.qty) })) };
  } },
  lowStock: { desc: 'lowStock {}: items at or under their reorder level, plus items that will run out within 7 days at the last 30 days\' pace.', run: async () => {
    const [items, sm, sales] = await Promise.all([db.items.toArray(), usableMap(), db.sales.where('at').above(startOfDay(addDays(today(), -30))).toArray()]);
    const sold = new Map<string, number>(); for (const s of sales) if (!s.returned) for (const l of s.lines) sold.set(l.itemId, (sold.get(l.itemId) || 0) + l.qty);
    return items.map((i) => { const st = sm.get(i.id) || 0; const pace = (sold.get(i.id) || 0) / 30; return { name: i.name, strength: i.strength, stock: plainQty(st), min: i.minStock, sold30: plainQty(sold.get(i.id) || 0), daysLeft: pace ? Math.floor(st / pace) : null }; })
      .filter((x) => x.stock <= x.min || (x.daysLeft !== null && x.daysLeft <= 7)).slice(0, 60);
  } },
  expiring: { desc: 'expiring {days?}: batches in stock that expire within N days (default 90), and expired ones.', run: async (a) => {
    const [items, batches] = await Promise.all([db.items.toArray(), db.batches.toArray()]); const nm = new Map(items.map((i) => [i.id, fullName(i)]));
    return batches.filter((b) => b.qty > 0 && daysUntil(b.expiry) <= num(a.days, 90)).sort((x, y) => (x.expiry < y.expiry ? -1 : 1)).slice(0, 80).map((b) => ({ item: nm.get(b.itemId), qty: plainQty(b.qty), expiry: b.expiry, daysLeft: daysUntil(b.expiry) }));
  } },
  customer: { desc: 'customer {q}: customers matching a name or phone: debt, loyalty points, allergies, chronic conditions, refills, last 10 purchases, last payments.', run: async (a) => {
    const cs = (await db.customers.toArray()).filter((c) => match(str(a.q), c.name, c.phone)).slice(0, 5);
    return Promise.all(cs.map(async (c) => {
      const sales = (await db.sales.where('customerId').equals(c.id).toArray()).sort((x, y) => y.at - x.at).slice(0, 10);
      const pays = (await db.payments.where('customerId').equals(c.id).toArray()).sort((x, y) => y.at - x.at).slice(0, 5);
      return { name: c.name, phone: c.phone, owes: c.balance, points: c.points, allergies: c.allergies, chronic: c.chronic, pregnancyOrBreastfeeding: c.care, debtLimit: c.debtLimit, refills: c.refills?.map((r) => ({ name: r.name, everyDays: r.everyDays, last: r.last })),
        purchases: sales.map((s) => ({ on: day(s.at), no: s.no, total: s.total, paid: s.paid, items: s.lines.map((l) => `${lineQty(l, (_, e) => e)}× ${l.name}`).join(', ') })), payments: pays.map((p) => ({ on: day(p.at), amount: p.amount, method: p.method })) };
    }));
  } },
  debts: { desc: 'debts {}: every customer who owes money, with the amount and days since their last payment.', perm: 'reports', run: async () => {
    const [cs, pays] = await Promise.all([db.customers.toArray(), db.payments.toArray()]);
    const last = new Map<string, number>(); for (const p of pays) if (p.customerId) last.set(p.customerId, Math.max(last.get(p.customerId) || 0, p.at));
    return cs.filter((c) => c.balance > 0).sort((x, y) => y.balance - x.balance).map((c) => ({ name: c.name, phone: c.phone, owes: c.balance, daysSincePayment: last.has(c.id) ? Math.floor((Date.now() - last.get(c.id)!) / 864e5) : null }));
  } },
  supplier: { desc: 'supplier {q}: suppliers matching q: what we owe, last purchase invoices, open exchanges.', perm: 'suppliers', run: async (a) => {
    const ss = (await db.suppliers.toArray()).filter((s) => match(str(a.q), s.name, s.phone, s.rep)).slice(0, 5);
    return Promise.all(ss.map(async (s) => ({
      name: s.name, phone: s.phone, weOwe: s.balance,
      purchases: (await db.purchases.where('supplierId').equals(s.id).toArray()).sort((x, y) => y.at - x.at).slice(0, 8).map((p) => ({ on: day(p.at), invoiceNo: p.invoiceNo, total: p.total, paid: p.paid, lines: p.lines.length })),
      openExchanges: (await db.exchanges.where('supplierId').equals(s.id).toArray()).filter((x) => x.status === 'open').map((x) => ({ since: day(x.at), out: x.out.map((l) => `${l.qty}× ${l.name}`).join(', ') })),
    })));
  } },
  doctors: { desc: 'doctors {}: doctors whose prescriptions come to the pharmacy, with prescription counts, dispensed counts and their most prescribed medicines.', run: async () => {
    const m = new Map<string, { doctor: string; prescriptions: number; dispensed: number; meds: Record<string, number> }>();
    for (const r of await db.prescriptions.toArray()) { const d = (r.doctor || '').trim(); if (!d) continue; const x = m.get(norm(d)) || { doctor: d, prescriptions: 0, dispensed: 0, meds: {} }; x.prescriptions++; if (r.status === 'dispensed') x.dispensed++; for (const l of r.lines) x.meds[l.name] = (x.meds[l.name] || 0) + 1; m.set(norm(d), x); }
    return [...m.values()].sort((a, b) => b.prescriptions - a.prescriptions).slice(0, 40);
  } },
  shortages: { desc: 'shortages {}: the shortages / customer requests book (open and arrived).', run: async () =>
    (await db.requests.toArray()).filter((r) => r.status !== 'done').sort((x, y) => y.at - x.at).slice(0, 80).map((r) => ({ name: r.name, qty: r.qty, status: r.status, customer: r.customerName, phone: r.phone, on: day(r.at) })) },
  exchanges: { desc: 'exchanges {status?: "open"|"closed"}: supplier exchanges and returns.', perm: 'suppliers', run: async (a) => {
    const sup = new Map((await db.suppliers.toArray()).map((s) => [s.id, s.name]));
    return (await db.exchanges.toArray()).filter((x) => !a.status || x.status === a.status).sort((x, y) => y.at - x.at).slice(0, 40)
      .map((x) => ({ supplier: sup.get(x.supplierId), kind: x.kind || 'exchange', status: x.status, on: day(x.at), out: x.out.map((l) => `${l.qty}× ${l.name}`).join(', '), back: x.back.map((l) => `${l.qty}× ${l.name}`).join(', ') }));
  } },
};

const PROFIT_KEYS = ['grossProfit', 'cost'];
/** Remove cost / profit when the user may not see them. */
function scrub(v: unknown, perms: Perm[]): unknown {
  if (perms.includes('profit')) return v;
  return JSON.parse(JSON.stringify(v, (k, x) => (PROFIT_KEYS.includes(k) ? undefined : x)));
}

export function toolsRule(perms: Perm[]) {
  const list = Object.entries(TOOLS).filter(([, t]) => !t.perm || perms.includes(t.perm)).map(([, t]) => '- ' + t.desc).join('\n');
  return `
TOOLS (database queries on this pharmacy's live data). For exact numbers, a date range, one customer, one item or one supplier, ask for a tool instead of guessing. Do not ask the user for permission to look something up: just do it. Write ONLY this on its own line and nothing else in that message:
<<TOOL {"name":"searchItems","args":{"q":"augmentin"}}>>
You may ask for several tools at once (one per line). The app answers with [TOOL RESULT …]; then answer the user (or ask another tool, at most ${MAX_ROUNDS} rounds). Never show the TOOL lines or raw JSON to the user. Available:
${list}`;
}

/** The JSON object at the start of `s`, whatever comes after it (a brace too many); a brace or two missing at the end are added. */
function readObject(s: string): Record<string, unknown> | undefined {
  let depth = 0, quoted = false, end = s.length;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) { if (c === '\\') i++; else if (c === '"') quoted = false; } else if (c === '"') quoted = true; else if (c === '{') depth++; else if (c === '}' && !--depth) { end = i + 1; break; } else if (c === '>' && s[i + 1] === '>') { end = i; break; }
  }
  try { return JSON.parse(s.slice(0, end) + '}'.repeat(depth)); } catch { /* something stray at the end */ }
  const cut = s.split('>>')[0].replace(/[^}\]]*$/, ''), n = cut.split('{').length - cut.split('}').length;
  try { return JSON.parse(cut + '}'.repeat(Math.max(0, n))); } catch { return undefined; }
}

/** What the model asked for: <<TOOL {"name","args"}>>. Small models also write the arguments beside the name, forget the closing marks, or
 *  use the old <<ACTIONS [{"type":…}]>> form for everything: `known` says which of those types are things to run here. */
export function splitTools(text: string, known: (name: string) => boolean = () => false): { name: string; args: Args }[] {
  const out: { name: string; args: Args }[] = [];
  const take = (j: { name?: unknown; type?: unknown; args?: unknown }, name: unknown) => { const { name: _n, type: _t, args, ...rest } = j; void _n; void _t; if (typeof name === 'string' && name) out.push({ name, args: { ...rest, ...(args && typeof args === 'object' ? args as Args : {}) } }); };
  for (const m of text.matchAll(/<<\s*TOOL\s*(\w*)\s*(?=\{)/g)) { const j = readObject(text.slice(m.index + m[0].length)); if (j) take(m[1] ? { args: j } : j, m[1] || j.name); }
  for (const m of text.matchAll(/<<\s*ACTIONS\s*(\[[\s\S]*?\])\s*>>/g)) { try { for (const j of JSON.parse(m[1])) if (j && typeof j.type === 'string' && known(j.type)) take(j.args ? { args: j.args } : j, j.type); } catch { /* the same */ } }
  return out;
}

export async function runTool(name: string, args: Args, perms: Perm[]): Promise<string> {
  const t = TOOLS[name];
  if (!t) return JSON.stringify({ error: 'unknown tool ' + name });
  if (t.perm && !perms.includes(t.perm)) return JSON.stringify({ error: 'this user is not allowed to see this' });
  try { const r = JSON.stringify(scrub(await t.run(args), perms)); return r.length > 30000 ? r.slice(0, 30000) + '…(cut)' : r; } catch (e) { return JSON.stringify({ error: (e as Error).message }); }
}
