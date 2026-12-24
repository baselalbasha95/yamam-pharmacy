// Online orders from the customer page land in Prescriptions › "To dispense", marked "طلب أونلاين".
// The pharmacy's key pair lives in db.shared 'orderKey' (synced, so every device of the pharmacy can read orders).
// The app asks the site's Worker for new encrypted orders every 2 minutes, decrypts them here and saves them as prescriptions
// with id 'web-<order id>' (the same id on every device, so sync never duplicates them).
import { db, uid, type Prescription, type Customer } from './db';
import { fingerprint, newKeyPair, open, sealReply, type WebOrder } from './orderCrypto';
import { aiChat, parseJSON } from './ai';
import { norm } from './util';
import type { AppSettings } from './settings';

let getSettings: (() => AppSettings) | null = null;
const aiReady = (s?: AppSettings | null) => !!s && s.ai.provider !== 'none' && (s.ai.provider === 'ollama' || !!s.ai.apiKey);
type ItemLite = { id: string; name: string; generic?: string; strength?: string };
export const matchItem = (items: ItemLite[], name: string, generic?: string) => {
  const n = norm(name); if (!n) return undefined;
  return items.find((i) => norm(i.name) === n) || items.find((i) => norm(i.name + ' ' + (i.strength || '')) === n)
    || items.find((i) => norm(i.name).length > 2 && (n.includes(norm(i.name)) || norm(i.name).includes(n))) || (generic ? items.find((i) => i.generic && norm(i.generic) === norm(generic)) : undefined);
};
/** An online prescription photo is read by the AI as soon as it arrives, so the pharmacist finds it ready to dispense. */
async function autoRead(p: Prescription, items: ItemLite[]): Promise<Partial<Prescription> | null> {
  const s = getSettings?.(); if (!p.image || !aiReady(s) || !navigator.onLine) return null;
  try {
    const out = parseJSON<{ patient?: string; doctor?: string; lines: { name: string; generic?: string; dose?: string; qty?: number }[] }>(await aiChat(s!.ai,
      'You read handwritten or printed medical prescriptions from Syria (Arabic, French, English, Latin abbreviations). Return only JSON: {"patient": string, "doctor": string, "lines": [{"name": trade name as written, "generic": active ingredient if you can tell, "dose": dosing instructions in simple Arabic, "qty": number of packs (default 1)}]}. If a word is unreadable write your best guess followed by "(?)". Never invent medicines that are not on the paper.',
      [{ role: 'user', text: 'Read this prescription. Medicines in my pharmacy that it may match: ' + items.map((i) => `${i.name}|${i.generic || ''}`).join('; '), image: p.image }], { json: true }));
    const lines = (out.lines || []).map((l) => ({ name: l.name, dose: l.dose, qty: l.qty || 1, itemId: matchItem(items, l.name, l.generic)?.id }));
    return lines.length ? { lines, doctor: out.doctor || p.doctor, notes: [p.notes, '🤖 ' + (getSettings?.().lang === 'en' ? 'Read by AI: check before dispensing' : 'قراها الذكاء الاصطناعي: راجعيها قبل الصرف')].filter(Boolean).join('\n') } : null;
  } catch { return null; }
}

type Key = { pub: string; priv: JsonWebKey; token?: string };
export type WebState = 'received' | 'ready' | 'done' | 'unavailable';
const canCrypt = () => typeof crypto !== 'undefined' && !!crypto.subtle; // missing on plain http

/** The pharmacy's public key (made once, then shared through sync). Empty when this device cannot do the crypto. */
export async function ensureOrderKey(): Promise<string> {
  if (!canCrypt()) return '';
  const k = (await db.shared.get('orderKey'))?.value as Key | undefined;
  if (k?.pub) return k.pub;
  const n = await newKeyPair();
  await db.shared.put({ key: 'orderKey', value: n });
  return n.pub;
}

let online = true; // false when the site has no Worker (pharmacy PC server)
let running = false;

/** Fetch and save new orders. Returns how many arrived. */
export async function syncOrders(): Promise<number> {
  if (running || !online || !navigator.onLine || !canCrypt()) return 0;
  const k = (await db.shared.get('orderKey'))?.value as Key | undefined;
  if (!k?.pub) return 0;
  running = true;
  try {
    const fp = await fingerprint(k.pub);
    const since = ((await db.settings.get('ordersSince'))?.value as string) || '';
    const r = await fetch(`./api/orders?to=${fp}${since ? '&since=' + encodeURIComponent(since) : ''}`, { cache: 'no-store' });
    if (r.status === 404 || r.status === 405) { online = false; return 0; }
    if (!r.ok) return 0;
    const { items } = await r.json() as { items: { id: string; file: string; at: string; blob: string }[] };
    let added = 0, newest = since, hold = false; // hold: something must be asked for again, so the position stays
    for (const it of items) {
      const id = 'web-' + it.id;
      if (await db.prescriptions.get(id)) { if (it.at > newest) newest = it.at; continue; }
      let o: WebOrder;
      try { o = JSON.parse(new TextDecoder().decode(await open(k.priv, it.blob))); } catch { if (it.at > newest) newest = it.at; continue; } // not for us / damaged
      let image: string | undefined;
      if (it.file) {
        const res = await fetch(`./api/orders/file?path=${encodeURIComponent(it.file)}`, { cache: 'no-store' }).catch(() => null);
        if ((!res || res.status >= 500) && Date.now() - Date.parse(it.at) < 864e5) { hold = true; continue; } // the photo did not come down: take this order next round, not without its photo
        try { const f = await res!.json() as { blob?: string }; if (f.blob) image = new TextDecoder().decode(await open(k.priv, f.blob)); } catch { /* photo damaged or gone */ }
      }
      const items0 = await db.items.toArray();
      const p: Prescription = {
        id, at: o.at || Date.parse(it.at), patient: o.name, phone: o.phone, source: 'online', image, status: 'open', webKey: o.rk,
        notes: o.note || undefined, lines: o.lines.map((l) => ({ name: l.name, qty: l.qty, itemId: l.id && items0.some((x) => x.id === l.id) ? l.id : matchItem(items0, l.name)?.id })),
      };
      if (o.delivery?.address) { const st = ((await db.shared.get('app'))?.value || {}) as { store?: { deliveryFee?: number } }; p.delivery = { address: String(o.delivery.address).slice(0, 300), time: o.delivery.time ? String(o.delivery.time).slice(0, 80) : undefined, fee: st.store?.deliveryFee || 0 }; }
      // a customer already on file with the same phone: link the order to them by itself
      const known = p.phone ? await customerByPhone(p.phone) : undefined; if (known) p.customerId = known.id;
      // Every device takes the order down by itself. Dated when it was sent, this copy never beats what another device already
      // did with the order (ready, refused, sold, deleted).
      await db.prescriptions.put({ ...p, webState: 'received', updatedAt: Date.parse(it.at) || 1, _dirty: 1, __r: 1 } as Prescription); added++;
      if (it.at > newest) newest = it.at;
      if (p.image && !p.lines.length) void autoRead(p, items0).then((x) => x && db.prescriptions.update(p.id, x));
    }
    if (!hold && newest && newest !== since) await db.settings.put({ key: 'ordersSince', value: newest });
    // tell customers how their orders are doing: dispensed → done; anything not sent yet → send
    const web = (await db.prescriptions.toArray()).filter((p) => p.source === 'online');
    for (const p of web) {
      if (p.status === 'dispensed' && p.webState !== 'done' && p.webState !== 'unavailable') await db.prescriptions.update(p.id, { webState: 'done' });
    }
    for (const p of (await db.prescriptions.toArray()).filter((p) => p.source === 'online' && p.webState && sentTag(p) !== p.webStateSent)) await pushState(k, fp, p);
    if (added) void notifyOrders(added);
    return added;
  } catch { return 0; } finally { running = false; }
}

const sentTag = (p: Prescription) => (p.webState || '') + '|' + (p.webReason || '');
async function pushState(k: Key, fp: string, p: Prescription) {
  if (!k.token || !p.webState) return; // the token comes with the first store publish
  try {
    const reason = p.webReason && p.webKey ? await sealReply(p.webKey, p.webReason) : undefined; // only the customer can read it
    const r = await fetch('./api/orders/state', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fp, token: k.token, id: p.id.replace(/^web-/, ''), state: p.webState, reason }) });
    if (r.ok || r.status === 404) await db.prescriptions.update(p.id, { webStateSent: sentTag(p) });
  } catch { /* retried next round */ }
}
/** The pharmacy changes an online order's state, with an optional answer (why something was refused). The customer sees both on the customer page. */
export async function setWebState(pid: string, state: WebState, reason?: string) {
  await db.prescriptions.update(pid, { webState: state, webReason: reason || undefined });
  const k = (await db.shared.get('orderKey'))?.value as Key | undefined;
  const p = await db.prescriptions.get(pid);
  if (p && k?.pub && canCrypt()) await pushState(k, await fingerprint(k.pub), p);
}

// ---- reasons remembered per medicine (shared): the next order for the same medicine gets the same answer ready
export type Reasons = Record<string, string>;
export const reasonKey = (l: { itemId?: string; name: string }) => l.itemId || 'n:' + norm(l.name);
export async function getReasons(): Promise<Reasons> { return ((await db.shared.get('rxReasons'))?.value as Reasons) || {}; }
export async function rememberReasons(lines: { itemId?: string; name: string; refused?: boolean; reason?: string }[]) {
  const r = await getReasons(); let changed = false;
  for (const l of lines) if (l.refused && l.reason?.trim()) { r[reasonKey(l)] = l.reason.trim(); changed = true; }
  if (changed) await db.shared.put({ key: 'rxReasons', value: r });
}
/** A ready reason for refusing one line: the one used before for this medicine, else from the data (needs a prescription, out of stock + alternative). */
export function suggestReason(l: { itemId?: string; name: string }, ctx: { reasons: Reasons; rx?: boolean; stock: number; hasImage: boolean; alt?: string; ar: boolean }) {
  const prev = ctx.reasons[reasonKey(l)]; if (prev) return prev;
  if (ctx.rx && !ctx.hasImage) return ctx.ar ? 'هالدوا ما بينصرف إلا بوصفة طبية. ابعتلنا صورة الوصفة من الصفحة.' : 'This medicine needs a prescription. Please send a photo of it.';
  if (!l.itemId) return ctx.ar ? 'هالدوا مش موجود عنا، منحاول نأمّنلك ياه.' : 'We do not carry this medicine; we will try to get it.';
  if (ctx.stock <= 0) return ctx.ar ? `خالص هلق، منأمّنلك ياه خلال أيام.${ctx.alt ? ' في بديل بنفس المادة: ' + ctx.alt : ''}` : `Out of stock now; we will get it in a few days.${ctx.alt ? ' Alternative: ' + ctx.alt : ''}`;
  return ctx.ar ? 'ما منقدر نصرفو أونلاين، تعا عالصيدلية ومنحكي.' : 'We cannot dispense it online; please visit us.';
}

async function notifyOrders(n: number) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const ar = ((await db.settings.get('lang'))?.value ?? 'ar') === 'ar';
  const title = ar ? 'طلب جديد من زبون 🛍️' : 'New customer order 🛍️';
  const body = ar ? (n > 1 ? 'وصلوا طلبات جديدة من صفحة الصيدلية. شوفيهن بالوصفات.' : 'وصل طلب من صفحة الصيدلية. شوفيه بالوصفات.') : 'New order(s) from the customer page. See Prescriptions.';
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, { body, icon: './icon-192.png', tag: 'web-order' });
    else new Notification(title, { body, icon: './icon-192.png' });
  } catch { /* not allowed */ }
}

export function startOrderSync(settings?: () => AppSettings) {
  if (settings) getSettings = settings;
  const run = () => { void syncOrders(); };
  setTimeout(run, 3000);
  setInterval(run, 2 * 60 * 1000);
  // near-live: a cheap counter on the Worker moves when an order arrives; look at it every 8 s while the app is on screen
  let seen = -1, miss = 0;   // no Worker behind this site (the pharmacy's own server): stop asking after 3 misses
  setInterval(async () => {
    if (document.hidden || !navigator.onLine || miss >= 3) return;
    try { const r = await fetch('./api/orders/ver', { cache: 'no-store' }); if (!r.ok) { miss++; return; } miss = 0; const { v } = await r.json() as { v: number }; if (seen >= 0 && v !== seen) { run(); setTimeout(run, 6000); } seen = v; } catch { /* offline, or served without the Worker */ }
  }, 8000);
  addEventListener('online', run);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); });
}

/** Phone numbers the same whatever way they are written (0933…, +963 933…, spaces): the last 9 digits. */
export const phoneKey = (p?: string) => (p || '').replace(/\D/g, '').slice(-9);
export async function customerByPhone(phone: string) {
  const k = phoneKey(phone); if (k.length < 7) return undefined;
  return (await db.customers.toArray()).find((c) => phoneKey(c.phone) === k);
}
/** "+" on an online order: put the person who ordered into the customers (or find them by phone) and link the order. */
export async function addOrderCustomer(p: { id: string; patient?: string; phone?: string; delivery?: { address: string } }): Promise<string | undefined> {
  if (!p.patient && !p.phone) return undefined;
  const old = p.phone ? await customerByPhone(p.phone) : undefined;
  const id = old?.id || uid();
  if (!old) await db.customers.put({ id, name: (p.patient || p.phone || '').trim(), phone: p.phone, notes: p.delivery?.address ? p.delivery.address : undefined, balance: 0, createdAt: Date.now() } as Customer);
  await db.prescriptions.update(p.id, { customerId: id });
  return id;
}
