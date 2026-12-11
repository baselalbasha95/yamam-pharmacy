import { useEffect, useState } from 'react';
import { useSettings } from '../settings';
import { canPrompt, isInstalled, isIOS, onInstallChange, promptInstall } from '../install';
import { Modal } from './ui';

/** One-tap install where the browser allows it; step-by-step help on iPhone and other browsers. */
export function InstallButton({ banner = false }: { banner?: boolean }) {
  const { L } = useSettings();
  const [, force] = useState(0);
  const [help, setHelp] = useState(false);
  const [hidden, setHidden] = useState(() => { try { return banner && localStorage.getItem('installBannerHidden') === '1'; } catch { return false; } });
  useEffect(() => onInstallChange(() => force((n) => n + 1)), []);
  if (isInstalled() || hidden) return null;
  const ios = isIOS();
  if (banner && !canPrompt() && !ios) return null; // on a banner, only show when it can work right away
  const click = async () => { if (canPrompt()) await promptInstall(); else setHelp(true); };
  const btn = <button className="btn pri" onClick={click}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M5 21h14" /></svg>{L('ثبّت التطبيق', 'Install the app')}</button>;
  return (
    <>
      {banner ? (
        <div className="card spread" style={{ background: 'var(--green-2)', borderColor: 'transparent' }}>
          <div className="col" style={{ gap: 2 }}><b>{L('ثبّت التطبيق على هالجهاز', 'Install the app on this device')}</b><span className="small muted">{L('بيصير إلو أيقونة، وبيفتح بشاشة كاملة، وبيشتغل بدون إنترنت.', 'It gets an icon, opens full screen and works offline.')}</span></div>
          <div className="row" style={{ gap: 6 }}>{btn}<button className="btn ghost sm" onClick={() => { setHidden(true); try { localStorage.setItem('installBannerHidden', '1'); } catch { /* */ } }} aria-label={L('إخفاء', 'Hide')}>✕</button></div>
        </div>
      ) : btn}
      {help && (
        <Modal title={L('تثبيت التطبيق', 'Install the app')} onClose={() => setHelp(false)}>
          {ios ? (
            <ol style={{ margin: 0, paddingInlineStart: 22, lineHeight: 2 }}>
              <li>{L('افتح الرابط بـ Safari (مش من جوّا واتساب).', 'Open the link in Safari (not inside WhatsApp).')}</li>
              <li>{L('اكبس زر المشاركة (المربع مع السهم لفوق) تحت الشاشة.', 'Tap the Share button (square with an up arrow).')}</li>
              <li>{L('اختار "إضافة إلى الشاشة الرئيسية" وبعدين "إضافة".', 'Choose "Add to Home Screen", then "Add".')}</li>
            </ol>
          ) : (
            <ol style={{ margin: 0, paddingInlineStart: 22, lineHeight: 2 }}>
              <li>{L('افتح الرابط بـ Chrome. إذا فتح من جوّا واتساب، اكبس النقاط التلاتة وبعدين "فتح في Chrome".', 'Open the link in Chrome. If it opened inside WhatsApp, use ⋮ › "Open in Chrome".')}</li>
              <li>{L('من قائمة Chrome (النقاط التلاتة) اختار "تثبيت التطبيق" أو "إضافة إلى الشاشة الرئيسية".', 'From the Chrome menu (⋮) choose "Install app" or "Add to Home screen".')}</li>
              <li>{L('إذا ما طلع الخيار، حدّث Chrome وارجع افتح الرابط.', 'If the option is missing, update Chrome and open the link again.')}</li>
            </ol>
          )}
        </Modal>
      )}
    </>
  );
}
