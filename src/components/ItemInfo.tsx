// The item's barcode drawn as bars (scannable from the screen) and a small details window for the sell page.
import type { ReactNode } from 'react';
import { code128Svg } from './barcode';
import { Modal, Money, Qty } from './ui';
import { ItemPic } from './ItemPic';
import { useSettings } from '../settings';
import { SHELF_PLACES } from '../shop3d/packs';
import type { Item } from '../db';
import { fullName } from '../util';
import { ShelfSpot } from './ShelfPicture';

/** The barcode as bars with its number under it; nothing when the item has no barcode. */
export function ItemBarcode({ code, small }: { code?: string; small?: boolean }) {
  const c = (code || '').trim();
  if (!c || !/^[\x20-\x7e]+$/.test(c)) return null;
  return (
    <div className={'item-bc' + (small ? ' sm' : '')} data-tour="item-barcode">
      <span className="item-bc-bars" dangerouslySetInnerHTML={{ __html: code128Svg(c, small ? 40 : 56, 2) }} />
      <span className="num" dir="ltr">{c}</span>
    </div>
  );
}

/** Details of one medicine (opened from the "i" on a sell card). */
export function ItemInfoModal({ item, stock, expired = 0, onClose, onAdd, on3D, onSubs, extra }: { extra?: ReactNode; onSubs?: () => void; item: Item; /** can be sold (not expired) */ stock: number; expired?: number; onClose: () => void; onAdd: () => void; on3D: () => void }) {
  const { L } = useSettings();
  const place = SHELF_PLACES.find((p) => p[0] === item.shelf);
  const rows: [string, string | undefined][] = [
    [L('المادة الفعالة', 'Active ingredient'), item.generic], [L('التركيز', 'Strength'), item.strength], [L('الشكل', 'Form'), item.form],
    [L('الشركة', 'Company'), item.company], [L('التصنيف', 'Category'), item.category], [L('مكانه', 'Shelf'), place ? L(place[1], place[2]) : undefined],
  ];
  return (
    <Modal title={fullName(item)} onClose={onClose} footer={<>
      <button className="btn" onClick={on3D}>3D</button>
      <button className="btn pri" onClick={onAdd}>{L('أضف للفاتورة', 'Add to invoice')}</button>
    </>}>
      <div className="row" style={{ gap: 12, alignItems: 'flex-start' }} data-tour="pos-info">
        <ItemPic item={item} size={64} />
        <div className="col" style={{ gap: 4, flex: 1 }}>
          {item.nameEn && <span className="muted" dir="ltr">{item.nameEn}</span>}
          <span className="row" style={{ gap: 8, flexWrap: 'wrap' }}><Money v={item.price} /><span className={'pill ' + (stock <= 0 ? 'r' : stock <= item.minStock ? 'a' : 'g')}>{L('متوفر', 'Stock')} <Qty v={stock} i={item} /></span>{expired > 0 && <span className="pill r">{L('منتهي', 'Expired')} <Qty v={expired} i={item} /></span>}
            {item.rx && <span className="pill a">{L('بوصفة', 'Rx')}</span>}{item.controlled && <span className="pill r">{L('مخدّر', 'Controlled')}</span>}</span>
        </div>
      </div>
      <div className="col small" style={{ gap: 4 }}>{rows.filter((r) => r[1]).map(([k, v]) => <div key={k} className="spread"><span className="muted">{k}</span><b>{v}</b></div>)}</div>
      {onSubs && <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={onSubs}>{L('بدائل موجودة عندك (نفس المادة والتركيز)', 'Substitutes in stock (same ingredient and strength)')}</button>}
      {extra}
      <ShelfSpot item={item} />
      {item.barcode ? <ItemBarcode code={item.barcode} /> : <span className="small muted">{L('هالدوا ما إلو باركود.', 'This item has no barcode.')}</span>}
    </Modal>
  );
}
