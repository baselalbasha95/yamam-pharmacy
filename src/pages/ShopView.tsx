import { useSettings } from '../settings';
import { Help } from '../components/Help';
import { Icon } from '../components/ui';
import Shop3D from '../components/Shop3D';
import ShopNotes, { ReviewTimes } from '../components/ShopNotes';
import { useAuth } from '../auth';
import { siteKey } from '../feedbackRemote';

/** "المحل 3D": the pharmacy as a 3D model (from the AutoCAD plan). The same model is public at /shop, to send on WhatsApp. */
export default function ShopView() {
  const { L, s } = useSettings();
  const { user } = useAuth();
  const url = new URL('shop', location.href.split('#')[0]).href;
  const text = L(`${s.pharmacyName} بالـ 3D: `, `${s.pharmacyName} in 3D: `) + url;
  const share = async () => { try { if (navigator.share) { await navigator.share({ title: s.pharmacyName, text, url }); return; } } catch { /* cancelled */ } open('https://wa.me/?text=' + encodeURIComponent(text), '_blank'); };
  return (
    <>
      <div className="head"><h1>{L('المحل 3D', 'The shop in 3D')}<Help id="shop" /></h1>
        <div className="row"><ShopNotes L={L} src="app" siteKey={siteKey} who={{ name: user?.name, role: user?.role }} /><span className="row" data-tour="shop3d-share"><a className="btn" href={url} target="_blank" rel="noreferrer"><Icon n="upload" />{L('افتحي الصفحة العامة', 'Open the public page')}</a><button className="btn pri" onClick={share}><Icon n="send" />{L('ابعتيه واتساب', 'Send on WhatsApp')}</button></span></div>
      </div>
      <div className="card col"><Shop3D L={L} siteKey={siteKey} name={s.pharmacyName} person={s.store?.ownerCut || './owner-cut.webp'} />
        <div className="small muted">{L('بدك تغيّري شي بالتصميم؟ اكبسي «ملاحظة أو تعديل» فوق. ', 'Want to change something in the design? Tap "Note or change" above. ')}<ReviewTimes L={L} /></div></div>
    </>
  );
}
