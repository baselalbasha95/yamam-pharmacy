import { useState } from 'react';
import { GUIDE, HELP } from '../help';
import { useSettings } from '../settings';
import { norm } from '../util';
import { GettingStarted } from '../components/GettingStarted';

/** Full user guide built from the same texts as the "?" buttons, with search. */
export default function Guide({ onTour }: { onTour: () => void }) {
  const { L, s } = useSettings();
  const [q, setQ] = useState(''); const [start, setStart] = useState(false);
  const pick = (t: [string, string]) => (s.lang === 'ar' ? t[0] : L(t[0], t[1]));
  const nq = norm(q);
  return (
    <>
      <div className="head"><h1>{L('دليل الاستخدام', 'User guide')}</h1><div className="row" style={{ gap: 8 }}><button className="btn" onClick={() => setStart((x) => !x)}>{L('كيف تبلّشي', 'How to start')}</button><button className="btn pri" onClick={onTour}>{L('ابدأ الجولة التعريفية', 'Start the guided tour')}</button></div></div>
      {start && <GettingStarted force onClose={() => setStart(false)} />}
      <input className="in" placeholder={L('دوّر بالشرح… (مثلاً: دين، باركود، نسخة احتياطية)', 'Search the guide… (e.g. debt, barcode, backup)')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={L('بحث', 'Search')} />
      {GUIDE.map((g) => {
        const topics = g.topics.filter((id) => HELP[id] && (!nq || norm(pick(HELP[id].t) + ' ' + pick(HELP[id].b)).includes(nq)));
        if (!topics.length) return null;
        return (
          <section key={g.title[0]} className="card col">
            <h2>{pick(g.title)}</h2>
            {topics.map((id) => (
              <details key={id} open={!!nq} style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
                <summary style={{ cursor: 'pointer', fontWeight: 700, minHeight: 32 }}>{pick(HELP[id].t)}</summary>
                <p style={{ margin: '6px 0 4px', lineHeight: 1.9 }}>{pick(HELP[id].b)}</p>
              </details>
            ))}
          </section>
        );
      })}
    </>
  );
}
