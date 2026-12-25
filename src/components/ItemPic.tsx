import { useState } from 'react';
import type { Item } from '../db';
import { useSettings } from '../settings';
import { lookLabel, lookPack } from '../lookPacks';

/** Item picture: the photo if it loads, else the AI icon (with an "AI" mark), else a plain placeholder.
 *  In the extra looks a 3D pack of the item's form, with its name on the label, stands in for the icon. */
export function ItemPic({ item, size = 44 }: { item: Pick<Item, 'image' | 'icon' | 'name'> & Partial<Pick<Item, 'form' | 'category' | 'strength'>>; size?: number }) {
  const { s } = useSettings();
  const [broken, setBroken] = useState(false);
  const photo = item.image && !broken ? item.image : '';
  if (!photo && s.look !== 'classic') {
    const p = lookPack(item), l = lookLabel(p.form, item.name);
    return <span className="itempic pack" data-tone={p.color} style={{ width: size, height: size }}>
      <img src={p.src} alt="" width={280} height={280} loading="lazy" decoding="async" />
      {l && <svg className="pack-label" viewBox="0 0 280 280" aria-hidden="true"><g transform={l.matrix}>{l.lines.map((t, i) => <text key={i} x={l.w / 2} y={l.h / 2 + (i - (l.lines.length - 1) / 2) * l.size * 1.12} fontSize={l.size} textAnchor="middle" dominantBaseline="central">{t}</text>)}</g></svg>}
    </span>;
  }
  const src = photo || item.icon;
  return (
    <span className="itempic" style={{ width: size, height: size }}>
      {src ? <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => photo && setBroken(true)} />
        : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="3" y="8" width="18" height="10" rx="5" /><path d="M12 8v10" /></svg>}
      {!photo && item.icon && !item.icon.includes('data-yp') && <span className="ai-mark" title="AI">AI</span>}
    </span>
  );
}
