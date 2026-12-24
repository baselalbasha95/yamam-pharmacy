// Sends test notes straight to the developer (the site's Worker turns them into encrypted GitHub issues)
// and fetches back their status, so the tester sees "done, refresh the page".
// Works only on the hosted site (the Worker answers /api/feedback); elsewhere notes stay local and WhatsApp still works.
import { db, type Feedback } from './db';
import { getConfig, cloudUrl } from './sync';

const BUILD = (import.meta.env.VITE_BUILD_ID as string) || '';
let online = true; // set false when the endpoint is missing (e.g. pharmacy PC server)

/** Big screenshots (tablets, 2x screens) are shrunk before sending: the Worker refuses images over 1.5 MB and has little CPU time. */
function shrinkImage(src: string, max = 1280, q = 0.7): Promise<string> {
  if (src.length < 350_000) return Promise.resolve(src);
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); const out = c.toDataURL('image/jpeg', q); res(out.length < src.length ? out : src); };
    img.onerror = () => res(src); img.src = src;
  });
}
/** Why the last note could not be sent (shown small in the note window, to find setup problems). */
export let lastSendError = '';

export async function sendNote(f: Feedback, who: { name?: string; role?: string }) {
  if (!online || !navigator.onLine) return false;
  try {
    const sk = await siteKey().catch(() => ''); // shows that the note is the pharmacy's own
    const r = await fetch('./api/feedback', { method: 'POST', headers: { 'content-type': 'application/json', 'x-app': 'yamam', ...(sk ? { 'x-sync-key': sk } : {}) }, cache: 'no-store',
      body: JSON.stringify({ id: f.id, page: f.route, kind: f.kind, text: f.text, image: f.image ? await shrinkImage(f.image) : undefined, user: who.name, role: who.role, device: f.device, build: BUILD }) });
    if (r.status === 404 || r.status === 405) { online = false; return false; }
    if (!r.ok) { lastSendError = `${r.status} ${(await r.text().catch(() => '')).slice(0, 160)}`; await db.feedback.update(f.id, { remote: 'failed' }); return false; }
    lastSendError = '';
    const { issue } = await r.json() as { issue: number };
    await db.feedback.update(f.id, { issue, remote: 'sent', remoteState: 'open', status: 'sent' });
    return true;
  } catch (e) { lastSendError = (e as Error).message; await db.feedback.update(f.id, { remote: 'failed' }); return false; }
}

/** The site's sync key: only the site's own devices may list or close notes. */
export async function siteKey() {
  const c = await getConfig();
  return c.url && c.url === cloudUrl() && c.key.length >= 16 ? c.key : '';
}

/** Delete a note: one that reached the developer is closed on GitHub first (marked "deleted"), then removed here. */
export async function deleteNote(f: Feedback) {
  if (!f.issue) { await db.feedback.delete(f.id); return; }
  await db.feedback.update(f.id, { status: 'deleted' });
  void closeDeleted();
}
async function closeDeleted() {
  const key = await siteKey(); if (!key || !online || !navigator.onLine) return;
  for (const f of await db.feedback.where('status').equals('deleted').toArray()) {
    try {
      const r = await fetch('./api/feedback/close', { method: 'POST', headers: { 'content-type': 'application/json', 'x-sync-key': key }, cache: 'no-store', body: JSON.stringify({ n: f.issue }) });
      if (r.ok) await db.feedback.delete(f.id); else break;
    } catch { break; }
  }
}

/** Notes sent before this device joined (or from devices that were cleared) come back from the developer's list. */
async function importOld() {
  const key = await siteKey(); if (!key) return;
  try {
    const r = await fetch('./api/feedback/list', { headers: { 'x-sync-key': key }, cache: 'no-store' });
    if (!r.ok) return;
    const { items } = await r.json() as { items: { n: number; id: string; at: number; page: string; kind: Feedback['kind']; text: string; user: string; device: string; state: Feedback['remoteState']; reply: string }[] };
    const have = new Set((await db.feedback.toArray()).flatMap((f) => [f.id, 'n' + f.issue]));
    const users = await db.users.toArray();
    const add: Feedback[] = items.filter((it) => !have.has(it.id) && !have.has('n' + it.n)).map((it) => ({
      id: it.id, at: it.at || Date.now(), route: it.page || 'home', kind: it.kind || 'note', text: it.text, device: it.device || undefined,
      userId: users.find((u) => u.name === it.user)?.id, status: 'sent', issue: it.n, remote: 'sent', remoteState: it.state, reply: it.reply || undefined, seenDone: true,
    }));
    if (add.length) await db.feedback.bulkPut(add);
  } catch { /* offline */ }
}

/** Retry notes that never reached the developer, then refresh the state of the ones that did. */
export async function syncFeedback() {
  if (!online || !navigator.onLine) return;
  await closeDeleted();
  await importOld();
  const all = await db.feedback.toArray();
  const users = await db.users.toArray();
  for (const f of all.filter((x) => !x.issue && x.status === 'new')) {
    const u = users.find((x) => x.id === f.userId);
    if (!(await sendNote(f, { name: u?.name, role: u?.role }))) break;
  }
  const open = all.filter((x) => x.issue && x.remoteState !== 'done' && x.status !== 'deleted');
  if (!open.length) return;
  try {
    const r = await fetch(`./api/feedback/status?n=${open.map((x) => x.issue).join(',')}`, { cache: 'no-store' });
    if (!r.ok) return;
    const { items } = await r.json() as { items: { n: number; state: Feedback['remoteState'] | 'missing'; reply?: string; replies?: { at: number; text: string }[] }[] };
    for (const it of items) {
      const f = open.find((x) => x.issue === it.n);
      if (f && it.state !== 'missing' && (it.state !== f.remoteState || (it.reply || '') !== (f.reply || '') || (it.replies?.length || 0) !== (f.replies?.length || 0))) {
        const asked = it.state === 'ask' && ((it.replies?.length || 0) > (f.replies?.length || 0) || f.remoteState !== 'ask');
        await db.feedback.update(f.id, { remoteState: it.state, reply: it.reply || undefined, replies: it.replies });
        if (it.state === 'done') void notifyDone(it.reply); else if (asked) void notifyDone(it.reply, true);
      }
    }
  } catch { /* offline */ }
}

/** The sender answers under their own note (a clarification the developer asked for, or something to add). Stored encrypted as a
 *  comment on the issue; the note goes back to the reviewer's queue. */
export async function replyNote(f: Feedback, text: string, who: { name?: string }) {
  if (!f.issue || !text.trim() || !navigator.onLine) return false;
  try {
    const sk = await siteKey().catch(() => '');
    const r = await fetch('./api/feedback/reply', { method: 'POST', headers: { 'content-type': 'application/json', 'x-app': 'yamam', ...(sk ? { 'x-sync-key': sk } : {}) }, cache: 'no-store', body: JSON.stringify({ n: f.issue, id: f.id, text: text.trim(), user: who.name }) });
    if (!r.ok) { lastSendError = `${r.status} ${(await r.text().catch(() => '')).slice(0, 160)}`; return false; }
    await db.feedback.update(f.id, { myReplies: [...(f.myReplies || []), { at: Date.now(), text: text.trim() }], remoteState: 'open', seenDone: true });
    return true;
  } catch (e) { lastSendError = (e as Error).message; return false; }
}

/** Phone notification "your note was applied" (works while the app is open or running in the background; needs permission). */
async function notifyDone(reply?: string, ask = false) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const ar = ((await db.settings.get('lang'))?.value ?? 'ar') === 'ar';
  const title = ask ? (ar ? 'بدنا توضيح عن ملاحظتك' : 'A question about your note') : ar ? 'انعمل التعديل ✓' : 'Your note was applied ✓';
  const body = (reply || '').split('\n').map((x) => x.trim()).find(Boolean) || (ar ? 'حدّثي الصفحة لتشوفي الجديد.' : 'Refresh to see it.');
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, { body, icon: './icon-192.png', tag: 'feedback-done' });
    else new Notification(title, { body, icon: './icon-192.png' });
  } catch { /* not allowed */ }
}

export function startFeedbackSync() {
  const run = () => { void syncFeedback(); };
  setTimeout(run, 4000);
  setInterval(run, 10 * 60 * 1000);
  addEventListener('online', run);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); });
}
