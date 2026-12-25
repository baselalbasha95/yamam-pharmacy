// The pharmacy PC as the server (server/, PocketBase on port 8090, no internet): connecting a device to it.
import { db } from './db';
import { saveConfig, testConnection } from './sync';

export const onPc = () => location.port === '8090';
/** Written by the server's start script (server/tools/start.ps1): the PC's addresses. null: not the ready-made package. */
export interface PcInfo { ips: string[]; setup?: boolean; printer?: boolean; ram?: number; usb?: string }
export async function pcInfo(): Promise<PcInfo | null> {
  if (!onPc()) return null;
  try { const j = await fetch('./pc.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)); return Array.isArray(j?.ips) ? { ...j, ips: (j.ips as unknown[]).map(String) } : null; } catch { return null; }
}
/** What the connect code holds: open the app from the PC, already connected. The key opens the whole pharmacy. */
export const pcLink = (address: string, key: string) => `${address}/#join=${btoa(JSON.stringify({ u: address, k: key })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;

/** Connect this new device with a typed key. false: the key is wrong. */
export async function connectPc(key: string): Promise<boolean> {
  const c = { enabled: true, url: location.origin, key: key.trim(), intervalSec: 20 };
  try { await testConnection(c); } catch (e) { if (/^(Server )?40[0-4]/.test((e as Error).message)) return false; throw e; }
  await db.settings.bulkPut([{ key: 'sampleLoaded', value: true }, { key: 'joining', value: true }, { key: 'devicePrefix', value: [0, 0].map(() => 'BCDEFGHJKLMNPRSTUVWXYZ'[Math.floor(Math.random() * 22)]).join('') }]);
  await saveConfig(c);
  return true;
}
