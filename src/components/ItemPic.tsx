import { useState } from 'react';
import type { Item } from '../db';

/** Item picture: the photo if it loads, else the AI icon (with an "AI" mark), else a plain placeholder. */
export function ItemPic({ item, size = 44 }: { item: Pick<Item, 'image' | 'icon' | 'name'>; size?: number }) {
  const [broken, setBroken] = useState(false);
  const photo = item.image && !broken ? item.image : '';
  const src = photo || item.icon;
  return (
    <span className="itempic" style={{ width: size, height: size }}>
      {src ? <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => photo && setBroken(true)} />
        : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="3" y="8" width="18" height="10" rx="5" /><path d="M12 8v10" /></svg>}
      {!photo && item.icon && !item.icon.includes('data-yp') && <span className="ai-mark" title="AI">AI</span>}
    </span>
  );
}
