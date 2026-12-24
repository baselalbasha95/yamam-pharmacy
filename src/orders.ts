// Online orders from the customer page land in Prescriptions › "To dispense", marked "طلب أونلاين".
// The pharmacy's key pair lives in db.shared 'orderKey' (synced, so every device of the pharmacy can read orders).
// The app asks the site's Worker for new encrypted orders every 2 minutes, decrypts them here and saves them as prescriptions
// with id 'web-<order id>' (the same id on every device, so sync never duplicates them).
import { db, uid, audit, type Prescription, type Customer, type RxLine } from './db';
import { fingerprint, newKeyPair, open, sealReply, type WebOrder } from './orderCrypto';
import { aiChat, parseJSON } from './ai';
import { norm, fullName } from './util';
import { matchMedicine, type MatchItem } from './match';
import { getConfig, onSyncState, syncNow, type SyncState } from './sync';
import type { AppSettings } from './settings';

let getSettings: (() => AppSettings) | null = null;
const aiReady = (s?: AppSettings | null) => !!s && s.ai.provider !== 'none' && (s.ai.provider === 'ollama' || !!s.ai.apiKey);
/** The item a written name means, or undefined when it is not certain (another strength, several strengths). */
export const matchItem = <T extends MatchItem>(items: T[], name: string, generic?: string) => matchMedicine(items, name, { generic }).item;

// ---- reading a prescription photo (when an online order arrives, and in the prescription window)
/** A line as the AI read it: `generic` is kept to offer the same ingredient when nothing is linked. */
export type ReadLine = RxLine & { generic?: string };
export async function readPrescription(ai: AppSettings['ai'], image: string, items: MatchItem[]): Promise<{ patient?: string; doctor?: string; lines: ReadLine[] }> {
  const out = parseJSON<{ patient?: string; doctor?: string; lines?: { name: string; strength?: string; generic?: string; dose?: string; qty?: number }[] }>(await aiChat(ai,
    'You read handwritten or printed medical prescriptions from Syria (Arabic, French, English, Latin abbreviations). Return only JSON: {"patient": string, "doctor": string, "lines": [{"name": trade name as written, "strength": the strength exactly as written on the paper, e.g. "500 mg" (empty if it is not written; never guess it, and never take it from the list of medicines), "generic": active ingredient if you can tell, "dose": dosing instructions in simple Arabic, "qty": number of packs (default 1)}]}. If a word is unreadable write your best guess followed by "(?)". Never invent medicines that are not on the paper.',
    [{ role: 'user', text: 'Read this prescription. Medicines in my pharmacy that it may match (name with strength | ingredient): ' + items.map((i) => `${fullName(i)}|${i.generic || ''}`).join('; '), image }], { json: true }));
  return { patient: out.patient, doctor: out.doctor, lines: (out.lines || []).filter((l) => l.name).map((l) => ({
    name: fullName({ name: l.name, strength: l.strength || undefined }), dose: l.dose, qty: l.qty || 1, generic: l.generic || undefined,
    itemId: matchMedicine(items, l.name, { strength: l.strength || undefined, generic: l.generic }).item?.id })) };
}
/** An online prescription photo is read by the AI as soon as it arrives, so the pharmacist finds it ready to dispense.
 *  At most 10 an hour on a device; the rest wait for the button in the prescription. */
async function autoRead(p: Prescription, items: MatchItem[]) {
  const s = getSettings?.(); if (!p.image || !aiReady(s) || !navigator.onLine) return;
  const now = Date.now(), recent = (((await db.settings.get('autoReads'))?.value as number[]) || []).filter((t) => now - t < 3600_000);
  if (recent.length >= 10) return;
  await db.settings.put({ key: 'autoReads', value: [...recent, now] });
  try {
    const out = await readPrescription(s!.ai, p.image, items); if (!out.lines.length) return;
    const cur = await db.prescriptions.get(p.id); if (!cur || cur.status !== 'open' || cur.lines.length) return; // somebody was faster
    await db.prescriptions.update(p.id, { lines: out.lines, doctor: cur.doctor || out.doctor, notes: [cur.notes, '🤖 ' + (getSettings?.().lang === 'en' ? 'Read by AI: check before dispensing' : 'قراها الذكاء الاصطناعي: راجعيها قبل الصرف')].filter(Boolean).join('\n') });
  } catch { /* she can read it with the button */ }
}

/** An online order. `photoPending`: the prescription photo that did not come down yet (its path; asked for again on every round),
 *  or 'gone' when it will not come. `webGone`: the server does not have this order any more, so the customer cannot be answered there. */
export type WebRx = Prescription & { photoPending?: string; webGone?: boolean };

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
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Sync now and wait for it. True when everything the other devices sent has arrived here (or when this device syncs with nobody). */
export async function syncedNow(): Promise<boolean> {
  const c = await getConfig(); if (!c.enabled || !c.url) return true;
  let st: SyncState = { status: 'off' }; const off = onSyncState((x) => { st = x; });
  const idle = async () => { for (let i = 0; i < 240 && st.status === 'syncing'; i++) await pause(250); };
  try { await idle(); const before = st.lastOk || 0; await syncNow(); await idle(); return st.status !== 'syncing' && (st.lastOk || 0) > before; } finally { off(); }
}

/** The photo of an order: the picture, 'later' (try again) or 'gone'. */
async function getPhoto(k: Key, path: string): Promise<string> {
  const res = await fetch(`./api/orders/file?path=${encodeURIComponent(path)}`, { cache: 'no-store' }).catch(() => null);
  if (!res || (!res.ok && res.status !== 404)) return 'later';
  if (res.status === 404) return 'gone';
  let blob: string | undefined; try { blob = (await res.json() as { blob?: string }).blob; } catch { return 'later'; } // cut off on the way
  if (!blob) return 'later';
  try { return new TextDecoder().decode(await open(k.priv, blob)); } catch { return 'gone'; } // damaged
}

// ---- deleted orders: one small shared row each, so no device takes the order down again. `tell`: what the customer still has to be told.
interface Gone { at: number; tell?: WebState }
const goneKey = (id: string) => 'gone:' + id;
/** Delete a prescription. An online order stays deleted on every device, and its customer is told. */
export async function removeRx(p: Prescription) {
  if (p.source === 'online') {
    const state: WebState = p.status === 'dispensed' ? 'done' : 'unavailable';
    await db.shared.put({ key: goneKey(p.id), value: { at: Date.now(), tell: p.webStateSent?.startsWith(state + '|') ? undefined : state } satisfies Gone });
  }
  await db.prescriptions.delete(p.id);
  await audit('delete-rx', [p.patient || '', p.status, p.lines.map((l) => l.name).join('، ')].filter(Boolean).join(' · ').slice(0, 300));
  const k = (await db.shared.get('orderKey'))?.value as Key | undefined;
  if (p.source === 'online' && k?.pub && canCrypt()) void tellGone(k, await fingerprint(k.pub));
}
async function tellGone(k: Key, fp: string) {
  for (const r of await db.shared.where('key').startsWith('gone:').toArray()) {
    const g = r.value as Gone; if (!g.tell) continue;
    if (await postState(k, fp, r.key.slice(5), g.tell) !== 'later') await db.shared.put({ key: r.key, value: { at: g.at } satisfies Gone });
  }
}

/** Fetch and save new orders. Returns how many arrived. */
export async function syncOrders(): Promise<number> {
  if (running || !online || !navigator.onLine || !canCrypt()) return 0;
  running = true;
  try {
    // first what the other devices already did with the orders: one that was sold or deleted there is not new here
    // (devices that sync with the pharmacy's own PC take orders also while that PC is off)
    if (!(await syncedNow()) && new URL((await getConfig()).url, location.href).origin === location.origin) return 0;
    const k = (await db.shared.get('orderKey'))?.value as Key | undefined;
    if (!k?.pub) return 0;
    const fp = await fingerprint(k.pub);
    const since = ((await db.settings.get('ordersSince'))?.value as string) || '';
    const r = await fetch(`./api/orders?to=${fp}${since ? '&since=' + encodeURIComponent(since) : ''}`, { cache: 'no-store' });
    if (r.status === 404 || r.status === 405) { online = false; return 0; }
    if (!r.ok) return 0;
    const { items } = await r.json() as { items: { id: string; file: string; at: string; blob: string }[] };
    let added = 0, newest = since;
    for (const it of items) {
      const id = 'web-' + it.id;
      if (it.at > newest) newest = it.at;
      if (await db.prescriptions.get(id) || await db.shared.get(goneKey(id)) || await db.settings.get(goneKey(id))) continue; // settings: deletions that sync brought (sync.ts)
      let o: WebOrder;
      try { o = JSON.parse(new TextDecoder().decode(await open(k.priv, it.blob))); } catch { continue; } // not for us / damaged
      const photo = it.file ? await getPhoto(k, it.file) : o.hasImage ? 'gone' : '';
      const image = photo && photo !== 'later' && photo !== 'gone' ? photo : undefined;
      const items0 = await db.items.toArray();
      const p: WebRx = {
        id, at: o.at || Date.parse(it.at), patient: o.name, phone: o.phone, source: 'online', image, status: 'open', webKey: o.rk,
        photoPending: photo === 'later' ? it.file : photo === 'gone' ? 'gone' : undefined,
        notes: o.note || undefined, lines: o.lines.map((l) => ({ name: l.name, qty: l.qty, itemId: l.id && items0.some((x) => x.id === l.id) ? l.id : matchItem(items0, l.name)?.id })),
      };
      if (o.delivery?.address) { const st = ((await db.shared.get('app'))?.value || {}) as { store?: { deliveryFee?: number } }; p.delivery = { address: String(o.delivery.address).slice(0, 300), time: o.delivery.time ? String(o.delivery.time).slice(0, 80) : undefined, fee: st.store?.deliveryFee || 0 }; }
      // a customer already on file with the same phone: link the order to them by itself
      const known = p.phone ? await customerByPhone(p.phone) : undefined; if (known) p.customerId = known.id;
      // Every device takes the order down by itself. Dated when it was sent, this copy never beats what another device already did with
      // the order (ready, refused, sold, deleted); the empty `_base` keeps it so when this device adds something to it (sync.ts, merge).
      await db.prescriptions.put({ ...p, webState: 'received', updatedAt: Date.parse(it.at) || 1, _dirty: 1, _base: {}, __r: 1 } as Prescription); added++;
      if (p.image && !p.lines.length) void autoRead(p, items0);
    }
    if (newest && newest !== since) await db.settings.put({ key: 'ordersSince', value: newest });
    // photos that did not come down with their order
    for (const p of (await db.prescriptions.where('status').equals('open').toArray() as WebRx[]).filter((p) => p.photoPending && p.photoPending !== 'gone')) {
      const photo = await getPhoto(k, p.photoPending!); if (photo === 'later') continue;
      await db.prescriptions.update(p.id, (photo === 'gone' ? { photoPending: 'gone' } : { image: photo, photoPending: undefined }) as Partial<WebRx>);
      if (photo !== 'gone' && !p.lines.length) void autoRead({ ...p, image: photo }, await db.items.toArray());
    }
    // tell customers how their orders are doing: dispensed → done; anything not sent yet → send
    const web = (await db.prescriptions.toArray()).filter((p) => p.source === 'online');
    for (const p of web) {
      if (p.status === 'dispensed' && p.webState !== 'done' && p.webState !== 'unavailable') await db.prescriptions.update(p.id, { webState: 'done' });
    }
    for (const p of (await db.prescriptions.toArray()).filter((p) => p.source === 'online' && p.webState && !webSent(p))) await pushState(k, fp, p);
    await tellGone(k, fp);
    if (added) void notifyOrders(added);
    return added;
  } catch { return 0; } finally { running = false; }
}

const sentTag = (p: Prescription) => (p.webState || '') + '|' + (p.webReason || '');
/** The server has the state and the answer that this order shows now. */
export const webSent = (p: Prescription) => sentTag(p) === p.webStateSent;
async function postState(k: Key, fp: string, id: string, state: WebState, reason?: string): Promise<'ok' | 'missing' | 'later'> {
  if (!k.token) return 'later'; // the token comes with the first store publish
  try {
    const r = await fetch('./api/orders/state', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fp, token: k.token, id: id.replace(/^web-/, ''), state, reason }) });
    return r.ok ? 'ok' : r.status === 404 ? 'missing' : 'later';
  } catch { return 'later'; }
}
/** True when the server accepted it. Otherwise it is tried again on every round. */
async function pushState(k: Key, fp: string, p: Prescription): Promise<boolean> {
  const reason = p.webReason && p.webKey ? await sealReply(p.webKey, p.webReason) : undefined; // only the customer can read it
  const r = await postState(k, fp, p.id, p.webState!, reason);
  if (r !== 'later') await db.prescriptions.update(p.id, { webStateSent: sentTag(p), webGone: r === 'missing' || undefined } as Partial<WebRx>);
  return r === 'ok';
}
/** The pharmacy changes an online order's state, with an optional answer (why something was refused). The customer sees both on the customer page.
 *  True when the server has it, so the customer can see it. */
export async function setWebState(pid: string, state: WebState, reason?: string): Promise<boolean> {
  await db.prescriptions.update(pid, { webState: state, webReason: reason || undefined });
  const k = (await db.shared.get('orderKey'))?.value as Key | undefined;
  const p = await db.prescriptions.get(pid);
  return !!p && !!k?.pub && canCrypt() && await pushState(k, await fingerprint(k.pub), p);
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
