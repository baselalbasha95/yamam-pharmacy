// "A question is waiting for your answer": the design notes a person sent from this device live in localStorage ('shopNotes', see
// ShopNotes.tsx). When the reviewer asked something under one of them (state 'ask'), the next time she opens the shop page (or the
// app) a bar reminds her. No Dexie, no login: it also runs on the public /shop page.
type Note = { n: number; state?: string; at: number };
const read = (): Note[] => { try { return JSON.parse(localStorage.getItem('shopNotes') || '[]') as Note[]; } catch { return []; } };
/** How many of this device's design notes wait for her answer (asks the server; falls back to what was last known). */
export async function waitingAsks(): Promise<number> {
  const list = read().filter((m) => m.n).slice(0, 30); if (!list.length) return 0;
  const known = list.filter((m) => m.state === 'ask').length;
  if (!navigator.onLine) return known;
  try {
    const r = await fetch(`./api/feedback/status?n=${list.map((m) => m.n).join(',')}`, { cache: 'no-store' }); if (!r.ok) return known;
    const { items } = await r.json() as { items: { n: number; state: string }[] };
    return items.filter((x) => x.state === 'ask').length;
  } catch { return known; }
}
