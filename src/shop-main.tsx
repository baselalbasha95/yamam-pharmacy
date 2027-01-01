// Stand-alone public page (shop.html → /shop): the pharmacy in 3D, to send on WhatsApp. No login, no data, tiny bundle.
import { sayTo } from './talk';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import Shop3D from './components/Shop3D';
import ShopNotes, { ReviewTimes } from './components/ShopNotes';
import { APK_URL, inNativeApp } from './components/AppLinks';

function Page() {
  const [ar, setAr] = useState<boolean>(true);
  const L = (a: string, e: string) => (ar ? sayTo('m', a) : e); // anyone may open this page
  document.documentElement.dir = ar ? 'rtl' : 'ltr'; document.documentElement.lang = ar ? 'ar' : 'en';
  return (
    <div className="shop-page">
      <header className="spread"><div className="col" style={{ gap: 0 }}><h1>{L('صيدلية يمام الباشا', 'Yamam Al-Basha Pharmacy')}</h1><span className="muted small">{L('المحل بالـ 3D، بالقياسات الحقيقية', 'The shop in 3D, real measurements')}</span></div>
        <div className="row">{!inNativeApp() && <a className="btn sm" data-tour="shop-apk" href={APK_URL}>{L('تطبيق الأندرويد', 'Android app')}</a>}<ShopNotes L={L} src="public" /><button className="btn sm" onClick={() => setAr(!ar)}>{ar ? 'English' : 'عربي'}</button></div></header>
      <div className="card col"><Shop3D L={L} person="./owner-cut.webp" />
        <div className="small muted">{L('عندك ملاحظة أو بدك تعديل بالتصميم؟ اكبسي «ملاحظة أو تعديل» فوق، وفيكي ترفقي صور وفيديو. ', 'A remark, or a change you want in the design? Tap "Note or change" above; you can attach pictures and video. ')}<ReviewTimes L={L} /></div></div>
    </div>
  );
}
import('./update').then((u) => u.startAutoUpdate({ bar: true })); // always the latest version as soon as it opens
createRoot(document.getElementById('root')!).render(<StrictMode><Page /></StrictMode>);
