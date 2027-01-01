import { useSettings } from '../settings';
import { useAuth } from '../auth';
import { db } from '../db';
import type { Gender } from '../talk';

/** «اكتب» or «اكتبي»: each person chooses once how the app speaks to them (Arabic only). `ask` = the card on the home page, until they answer. */
export function TalkPick({ ask }: { ask?: boolean }) {
  const { L, s } = useSettings(), { user } = useAuth();
  if (s.lang !== 'ar' || (ask && user.gender)) return null;
  const seg = <div className="seg" data-tour={ask ? 'talk-ask' : 'talk-pick'} role="group" aria-label={L('كيف يحكي معك التطبيق', 'How the app speaks to you')}>{([['m', 'للمذكّر (اكتب)'], ['f', 'للمؤنّث (اكتبي)']] as [Gender, string][]).map(([g, t]) => <button key={g} data-talk={g} className={user.gender === g ? 'on' : ''} aria-pressed={user.gender === g} onClick={() => void db.users.update(user.id, { gender: g })}>{ask ? t : t.split(' ')[0]}</button>)}</div>;
  return ask ? <div className="alert g row" style={{ justifyContent: 'space-between' }}><span>{user.name}، كيف بدك يحكي معك التطبيق؟</span>{seg}</div>
    : <><span className="small muted">{L('كيف يحكي معك التطبيق', 'How the app speaks to you')}</span>{seg}</>;
}
