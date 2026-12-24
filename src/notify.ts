// Morning summary notification on this device (expired, low stock, refills due, arrived requests).
// Works while the app is installed/open in the background; browsers need https (or localhost) for notifications.
import { db, usableMap } from './db';
import { today, daysUntil } from './util';
import { dueRefills } from './pages/Refills';
import type { AppSettings } from './settings';
import { fridgeState } from './fridge';

export async function morningCheck(s: AppSettings, L: (a: string, e: string) => string, force = false) {
  const on = (await db.settings.get('dailyNotify'))?.value === true;
  if (!force && (!on || typeof Notification === 'undefined' || Notification.permission !== 'granted')) return;
  const last = (await db.settings.get('notifiedOn'))?.value;
  if (!force && (last === today() || new Date().getHours() < 8)) return;
  const [items, sm, batches, customers, arrived] = await Promise.all([db.items.toArray(), usableMap(), db.batches.toArray(), db.customers.toArray(), db.requests.where('status').equals('arrived').count()]);
  const expired = batches.filter((b) => b.qty > 0 && daysUntil(b.expiry) < 0).length;
  const soon = batches.filter((b) => b.qty > 0 && daysUntil(b.expiry) >= 0 && daysUntil(b.expiry) <= s.expiryWarnDays).length;
  const low = items.filter((i) => (sm.get(i.id) || 0) <= i.minStock).length;
  const refills = dueRefills(customers, s.refillDaysBefore).length;
  const fr = await fridgeState();
  const parts = [
    fr.bad && `${L('حرارة البراد', 'fridge')}: ${fr.bad.temp}°C`, fr.used && !fr.bad && (fr.due || new Date().getHours() < 9) && L('سجّلي حرارة البراد', 'record the fridge temperature'),
    expired && `${L('منتهي', 'expired')}: ${expired}`, soon && `${L('قرب ينتهي', 'expiring')}: ${soon}`, low && `${L('ناقص', 'low stock')}: ${low}`,
    refills && `${L('تذكير أدوية', 'refills due')}: ${refills}`, arrived && `${L('طلبات وصلت', 'requests arrived')}: ${arrived}`,
  ].filter(Boolean) as string[];
  const body = parts.length ? parts.join(' · ') : L('كل شي تمام اليوم', 'All good today');
  const title = `${s.pharmacyName}: ${L('صباح الخير', 'Good morning')}`;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, { body, icon: './icon-192.png', tag: 'morning', lang: s.lang, dir: s.lang === 'ar' ? 'rtl' : 'ltr' });
    else new Notification(title, { body, icon: './icon-192.png' });
  } catch { /* not allowed here */ }
  await db.settings.put({ key: 'notifiedOn', value: today() });
  return body;
}
