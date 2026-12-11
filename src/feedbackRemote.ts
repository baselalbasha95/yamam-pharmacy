// Sends test notes straight to the developer (the site's Worker turns them into encrypted GitHub issues)
// and fetches back their status, so the tester sees "done, refresh the page".
// Works only on the hosted site (the Worker answers /api/feedback); elsewhere notes stay local and WhatsApp still works.
import { db, type Feedback } from './db';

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
    const r = await fetch('./api/feedback', { method: 'POST', headers: { 'content-type': 'application/json', 'x-app': 'yamam' }, cache: 'no-store',
      body: JSON.stringify({ id: f.id, page: f.route, kind: f.kind, text: f.text, image: f.image ? await shrinkImage(f.image) : undefined, user: who.name, role: who.role, device: f.device, build: BUILD }) });
    if (r.status === 404 || r.status === 405) { online = false; return false; }
    if (!r.ok) { lastSendError = `${r.status} ${(await r.text().catch(() => '')).slice(0, 160)}`; await db.feedback.update(f.id, { remote: 'failed' }); return false; }
    lastSendError = '';
    const { issue } = await r.json() as { issue: number };
    await db.feedback.update(f.id, { issue, remote: 'sent', remoteState: 'open', status: 'sent' });
    return true;
  } catch (e) { lastSendError = (e as Error).message; await db.feedback.update(f.id, { remote: 'failed' }); return false; }
}

/** Retry notes that never reached the developer, then refresh the state of the ones that did. */
export async function syncFeedback() {
  if (!online || !navigator.onLine) return;
  const all = await db.feedback.toArray();
  const users = await db.users.toArray();
  for (const f of all.filter((x) => !x.issue && x.status === 'new')) {
    const u = users.find((x) => x.id === f.userId);
    if (!(await sendNote(f, { name: u?.name, role: u?.role }))) break;
  }
  const open = all.filter((x) => x.issue && x.remoteState !== 'done');
  if (!open.length) return;
  try {
    const r = await fetch(`./api/feedback/status?n=${open.map((x) => x.issue).join(',')}`, { cache: 'no-store' });
    if (!r.ok) return;
    const { items } = await r.json() as { items: { n: number; state: Feedback['remoteState'] | 'missing'; reply?: string }[] };
    for (const it of items) {
      const f = open.find((x) => x.issue === it.n);
      if (f && it.state !== 'missing' && (it.state !== f.remoteState || (it.reply || '') !== (f.reply || ''))) {
        await db.feedback.update(f.id, { remoteState: it.state, reply: it.reply || undefined });
        if (it.state === 'done') void notifyDone(it.reply);
      }
    }
  } catch { /* offline */ }
}

/** Phone notification "your note was applied" (works while the app is open or running in the background; needs permission). */
async function notifyDone(reply?: string) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const ar = ((await db.settings.get('lang'))?.value ?? 'ar') === 'ar';
  const title = ar ? 'انعمل التعديل ✓' : 'Your note was applied ✓';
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
