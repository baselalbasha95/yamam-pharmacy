import type { ReactNode } from 'react';
import wide from '../looks/img/shop-wide.webp';
import phone from '../looks/img/shop-phone.webp';
import { useSettings } from '../settings';
import { Icon } from './ui';

export interface ShopPin { k: string; label: string; n?: ReactNode; done?: boolean; run?: () => void }
/** Where each job lives in the picture: [x, y] in %, on the wide picture and on the phone one. Jobs not here have a row only. */
const SPOTS: Record<string, [number, number, number, number]> = { order: [27, 47, 22, 47], expired: [57, 52, 46, 50], daily: [67.5, 63, 89, 52], refills: [62, 74, 60, 86], arrived: [80, 73, 78, 80], cash: [13, 60, 9, 60], online: [33, 58, 31, 66] };

/** "Living shop" look: a picture of the shop with today's jobs standing where they are done. A pin opens its job. */
export default function LookShop({ pins }: { pins: ShopPin[] }) {
  const { L } = useSettings();
  return <div className="look-shop" data-tour="home-shop">
    <picture><source media="(max-width:860px)" srcSet={phone} /><img src={wide} alt={L('المحل من جوّا', 'Inside the shop')} /></picture>
    {pins.map((p) => { const at = SPOTS[p.k]; return at && <button key={p.k} data-pin={p.k} className={'shop-pin' + (p.done ? ' done' : '')} style={{ '--x': at[0], '--y': at[1], '--px': at[2], '--py': at[3] } as React.CSSProperties} disabled={!p.run} aria-label={p.label} title={p.label} onClick={p.run}><span>{p.done ? <Icon n="check" /> : p.n}</span></button>; })}
  </div>;
}
