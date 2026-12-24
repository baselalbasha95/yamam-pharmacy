// Like useLiveQuery, but a read always finishes. A live query starts over at every write to its tables, so a long one shows nothing
// while a device uploads or downloads thousands of rows (first sync, restore). This one reads to the end, then again at most every 1.5 s.
import { Dexie } from 'dexie';
import { useEffect, useState } from 'react';

export function useCalmQuery<T>(read: () => Promise<T>, deps: unknown[]): T | undefined {
  const [v, setV] = useState<T>();
  useEffect(() => {
    let on = true, busy = false, again = false, timer = 0;
    const run = async () => {
      if (!on) return;
      if (busy) { again = true; return; }
      busy = true;
      try { const x = await read(); if (on) setV(x); } catch (e) { console.warn('read failed', e); }
      timer = window.setTimeout(() => { busy = false; if (again) { again = false; void run(); } }, 1500);
    };
    const changed = () => void run();
    Dexie.on('storagemutated', changed); void run();
    return () => { on = false; clearTimeout(timer); Dexie.on('storagemutated').unsubscribe(changed); };
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}
