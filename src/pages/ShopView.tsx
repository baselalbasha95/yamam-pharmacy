import { qtyText } from '../parts';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import { useNav } from '../App';
import type { ShopItem } from '../shop3d/packs';
import { useSettings } from '../settings';
import { Help } from '../components/Help';
import { Icon } from '../components/ui';
import Shop3D from '../components/Shop3D';
import ShopNotes, { ReviewTimes } from '../components/ShopNotes';
import { useAuth } from '../auth';
import { siteKey } from '../feedbackRemote';
import { useState } from 'react';
import { ShelfPhotoModal } from '../components/ShelfPhoto';
import { APK_URL, inNativeApp } from '../components/AppLinks';

/** "المحل 3D": the pharmacy as a 3D model (from the AutoCAD plan). The same model is public at /shop, to send on WhatsApp. */
export default function ShopView() {
  const { L, s, money } = useSettings();
  const { user, can } = useAuth();
  const { param, go } = useNav();
  // the pharmacy's own medicines stand on the shelves: grouped by category, so a category stays together
  const items = useLiveQuery(async () => {
    const stock = new Map<string, number>(); for (const b of await db.batches.toArray()) stock.set(b.itemId, (stock.get(b.itemId) || 0) + b.qty);
    return (await db.items.toArray()).sort((a, b) => (a.category || '').localeCompare(b.category || '', 'ar') || a.name.localeCompare(b.name, 'ar'))
      .map((i): ShopItem => ({ id: i.id, name: i.name, nameEn: i.nameEn, form: i.form, strength: i.strength, category: i.category, image: i.image, shelf: i.shelf, stock: stock.get(i.id) || 0, stockText: qtyText(stock.get(i.id) || 0, i, L), price: i.price }));
  }, [s.lang]);
  const url = new URL('shop', location.href.split('#')[0]).href; const [shelfCam, setShelfCam] = useState(false);
  const text = L(`${s.pharmacyName} بالـ 3D: `, `${s.pharmacyName} in 3D: `) + url;
  const share = async () => { try { if (navigator.share) { await navigator.share({ title: s.pharmacyName, text, url }); return; } } catch { /* cancelled */ } open('https://wa.me/?text=' + encodeURIComponent(text), '_blank'); };
  return (
    <>
      <div className="head"><h1>{L('المحل 3D', 'The shop in 3D')}<Help id="shop" /></h1>
        <div className="row">{can('items.edit') && <button className="btn" data-tour="shop3d-shelfcam" onClick={() => setShelfCam(true)}><Icon n="camera" />{L('صوّري رف', 'Photograph a shelf')}</button>}{!inNativeApp() && <a className="btn" data-tour="shop-apk" href={APK_URL} target="_blank" rel="noreferrer"><Icon n="download" />{L('تطبيق الأندرويد', 'Android app')}</a>}<ShopNotes L={L} src="app" siteKey={siteKey} who={{ name: user?.name, role: user?.role }} /><span className="row" data-tour="shop3d-share"><a className="btn" href={url} target="_blank" rel="noreferrer"><Icon n="upload" />{L('افتحي الصفحة العامة', 'Open the public page')}</a><button className="btn pri" onClick={share}><Icon n="send" />{L('ابعتيه واتساب', 'Send on WhatsApp')}</button></span></div>
      </div>
      <div className="card col"><Shop3D L={L} siteKey={siteKey} items={items} focus={param?.startsWith('item:') ? param.slice(5) : undefined} money={money} onOpenItem={can('items.edit') ? (id) => go('items', 'edit:' + id) : undefined} name={s.pharmacyName} person={s.store?.ownerCut || './owner-cut.webp'} />
        {shelfCam && <ShelfPhotoModal onClose={() => setShelfCam(false)} />}
        <div className="small muted">{L('بدك تغيّري شي بالتصميم؟ اكبسي «ملاحظة أو تعديل» فوق. ', 'Want to change something in the design? Tap "Note or change" above. ')}<ReviewTimes L={L} /></div></div>
    </>
  );
}
