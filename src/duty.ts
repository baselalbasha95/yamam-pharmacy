// Opening hours of the customer page, with the nights the pharmacy is on duty (v0.39). No imports, so it can be tested alone.
/** `d` = the evening it starts (YYYY-MM-DD); `until` = HH:MM, after midnight when it is not later than opening time. It begins at closing time, or at `from` when `d` is the weekly day off. */
export interface DutyNight { d: string; until: string; from?: string }
export interface Hours { opens: string; closes: string; closedDay: number; duty?: DutyNight[] }
const mins = (t: string) => { const [h, m] = (t || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const shift = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Open at this moment? `until` = when it closes ('' = 24 hours). `duty` = open now because of a duty night. */
export function openNow(h: Hours, now: Date): { open: boolean; until: string; duty: boolean } {
  const a = mins(h.opens), b = mins(h.closes), all = a === b, close = b > a ? b : b + 1440, m = now.getHours() * 60 + now.getMinutes();
  if (all && now.getDay() !== h.closedDay) return { open: true, until: '', duty: false };
  let regular = false, night: DutyNight | undefined;
  for (const back of [0, 1]) { // what began today, and what began yesterday and goes past midnight
    const day = shift(now, -back), t = m + back * 1440;
    const normal = !all && day.getDay() !== h.closedDay && t >= a && t < close; regular ||= normal;
    const n = h.duty?.find((x) => x.d === iso(day)); if (!n) continue;
    const off = day.getDay() === h.closedDay, start = off ? mins(n.from || h.opens) : close, end = mins(n.until) + (mins(n.until) <= (off ? start : a) ? 1440 : 0);
    if (end <= start) continue; // not later than the normal closing time: adds nothing
    if (t >= start && t < end) night = n; // the duty part
    else if (normal) night ??= n; // still the normal hours of a duty day: it closes later tonight
  }
  return { open: regular || !!night, until: night ? night.until : h.closes, duty: !!night && !regular };
}
/** The duty nights still to come, tonight first (one that began yesterday and is not over counts as tonight). */
export function comingNights(h: Hours, now: Date): (DutyNight & { tonight: boolean })[] {
  const t = iso(now), y = iso(shift(now, -1)), running = openNow(h, now);
  return [...(h.duty || [])].filter((n) => n.d >= t || (n.d === y && running.duty)).sort((p, q) => p.d.localeCompare(q.d)).map((n) => ({ ...n, tonight: n.d === t || n.d === y }));
}
