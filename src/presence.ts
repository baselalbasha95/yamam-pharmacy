// "Who is online now": every open device of the site's pharmacy says hello to the cloud once a minute
// (worker: POST /api/site/presence, needs the sync key) and gets the list back. Nothing is stored in the database.
// Only the cloud sync has it; on the pharmacy-PC server (PocketBase) or offline the list stays empty.
import { useEffect, useSyncExternalStore } from 'react';
import { cloudUrl, getConfig } from './sync';
import { siteCapable } from './site';

export type Online = { id: string; name: string; role: string; page: string; ago: number };
let list: Online[] = []; let known = false; const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export const myPresenceId = () => { try { let v = localStorage.getItem('presId'); if (!v) { v = Math.random().toString(36).slice(2, 12); localStorage.setItem('presId', v); } return v; } catch { return 'x'; } };
export const ONLINE_MS = 150_000;

let me: { name: string; role: string; page: string } | null = null;
async function beat(away = false) {
  if (!siteCapable() || !navigator.onLine) return;
  const c = await getConfig(); if (!c.enabled || c.url !== cloudUrl() || c.key.length < 16) return;
  if (!me && !away) return;
  try {
    const r = await fetch('./api/site/presence', { method: 'POST', keepalive: true, cache: 'no-store', headers: { 'content-type': 'application/json', 'x-sync-key': c.key }, body: JSON.stringify({ id: myPresenceId(), ...(me || { name: '', role: '', page: '' }), away }) });
    if (!r.ok) return;
    list = ((await r.json()) as { list: Online[] }).list || []; known = true; emit();
  } catch { /* offline: keep the last list */ }
}

/** Mounted once in the app shell: reports this device while a user is signed in and the app is on screen. */
export function usePresenceBeat(user: { name: string; role: string } | null | undefined, page: string) {
  useEffect(() => {
    me = user ? { name: user.name, role: user.role, page } : null;
    if (!user) { void beat(true); return; }
    void beat();
    const t = setInterval(() => { if (!document.hidden) void beat(); }, 60_000);
    const vis = () => void beat(document.hidden);
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, [user?.name, user?.role, page]);
}
export function useOnline(): { list: Online[]; known: boolean } {
  const snap = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => list);
  return { list: snap, known };
}
