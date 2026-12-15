// Stand-alone public page (shop.html → /shop): the pharmacy in 3D, to send on WhatsApp. No login, no data, tiny bundle.
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import Shop3D from './components/Shop3D';

function Page() {
  const [ar, setAr] = useState<boolean>(true);
  const L = (a: string, e: string) => (ar ? a : e);
  document.documentElement.dir = ar ? 'rtl' : 'ltr'; document.documentElement.lang = ar ? 'ar' : 'en';
  return (
    <div className="shop-page">
      <header className="spread"><div className="col" style={{ gap: 0 }}><h1>{L('صيدلية يمام الباشا', 'Yamam Al-Basha Pharmacy')}</h1><span className="muted small">{L('المحل بالـ 3D، بالقياسات الحقيقية', 'The shop in 3D, real measurements')}</span></div>
        <button className="btn sm" onClick={() => setAr(!ar)}>{ar ? 'English' : 'عربي'}</button></header>
      <div className="card col"><Shop3D L={L} person="./owner-cut.webp" /></div>
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<StrictMode><Page /></StrictMode>);
