// The medicine fridge (v0.37): is a reading due, and was the last one outside 2–8 °C? Used by the log, the home page and the morning notification.
import { db } from './db';
import { fmtDate, startOfDay, today } from './util';

export const T_MIN = 2, T_MAX = 8;
export const badTemp = (t: number) => t < T_MIN || t > T_MAX;
/** What was typed as a temperature: Arabic digits, a comma, a minus on either side. null when it is not a sensible number. */
export function readTemp(v: string): number | null {
  const t = v.trim().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[,٫]/g, '.').replace(/[−–]/g, '-').replace(/\s|°|c$/gi, '');
  const m = /^(-?)(\d{1,2}(?:\.\d{1,2})?)(-?)$/.exec(t); if (!m) return null;
  const n = Number(m[2]) * (m[1] || m[3] ? -1 : 1); return n >= -30 && n <= 60 ? n : null;
}
export interface FridgeState { used: boolean; due: 'morning' | 'evening' | null; bad: { temp: number; at: number } | null }
/** Two readings a day: before 2 pm and after. The reminder is only for a pharmacy that keeps the log (a reading in the last 14 days). */
export async function fridgeState(now = new Date()): Promise<FridgeState> {
  const last = await db.temps.orderBy('at').last();
  if (!last || now.getTime() - last.at > 14 * 864e5) return { used: false, due: null, bad: last && badTemp(last.temp) ? { temp: last.temp, at: last.at } : null };
  const h = now.getHours(), d0 = startOfDay(today()), readings = await db.temps.where('at').aboveOrEqual(d0).toArray();
  const has = (evening: boolean) => readings.some((r) => fmtDate(r.at) === fmtDate(now.getTime()) && (new Date(r.at).getHours() >= 14) === evening);
  return { used: true, due: h >= 9 && h < 14 && !has(false) ? 'morning' : h >= 17 && !has(true) ? 'evening' : null, bad: badTemp(last.temp) ? { temp: last.temp, at: last.at } : null };
}
