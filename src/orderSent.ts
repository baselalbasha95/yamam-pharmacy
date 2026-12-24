// Which suppliers already got today's order, so the home page stops asking (v0.40). Shared by every device.
import { db } from './db';
import { today } from './util';

interface Sent { date: string; at: number; ids: string[] }
export async function sentToday(): Promise<Sent | undefined> { const v = (await db.shared.get('orderSent'))?.value as Sent | undefined; return v?.date === today() ? v : undefined; }
/** 'all' = the whole list went to one supplier. */
export async function markSent(id: string) { const v = await sentToday(); await db.shared.put({ key: 'orderSent', value: { date: today(), at: Date.now(), ids: [...new Set([...(v?.ids || []), id])] } }); }
