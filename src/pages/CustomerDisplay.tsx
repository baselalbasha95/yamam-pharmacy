// The customer display (idea 13): an old tablet on the counter, facing the customer, opened at #display.
// It shows the invoice being prepared on the sell page (any device of the pharmacy), the amount to pay and the wallet QR.
// With nothing to show: the pharmacy's name and a welcome. Full screen, no menus; tap the corner to go back.
import { useEffect, useState } from 'react';
import { useSettings } from '../settings';
import { DoveMark } from '../components/DoveMark';
import { Money, payLabel } from '../components/ui';
import { readCart, type LiveCart } from '../liveCart';

export default function CustomerDisplay() {
  const { L, s } = useSettings();
  const [cart, setCart] = useState<LiveCart | null>(null); const [ok, setOk] = useState(true);
  useEffect(() => {
    let on = true;
    const tick = async () => { const r = await readCart(); if (!on) return; setOk(r.ok); setCart(r.cart && r.cart.lines.length ? r.cart : null); };
    void tick(); const t = setInterval(tick, 1500);
    try { (navigator as Navigator & { wakeLock?: { request: (t: string) => Promise<unknown> } }).wakeLock?.request('screen').catch(() => { /* not allowed: fine */ }); } catch { /* no wake lock */ }
    return () => { on = false; clearInterval(t); };
  }, []);
  const qr = cart && (s.walletQR as Record<string, string | undefined> | undefined)?.[cart.method];
  return (
    <div className="cdisp" data-tour="display">
      <button className="cdisp-exit" onClick={() => { location.hash = '#pos'; }} aria-label={L('رجوع', 'Back')}>×</button>
      <header className="cdisp-head"><DoveMark size={56} /><div className="col" style={{ gap: 0 }}><b>{s.pharmacyName}</b><span>{s.phone}</span></div></header>
      {!cart ? (
        <div className="cdisp-idle"><DoveMark size={140} /><h1>{L('أهلاً وسهلاً', 'Welcome')}</h1><p>{L('نتمنّالكن الصحة والعافية', 'We wish you good health')}</p>
          {!ok && <p className="small" style={{ opacity: .7 }}>{L('شاشة الزبون بدها المزامنة السحابية ونت.', 'The customer display needs cloud sync and internet.')}</p>}</div>
      ) : (
        <div className="cdisp-body">
          <div className="cdisp-lines">{cart.lines.map((l, i) => <div key={i} className="cdisp-line"><span><span className="num">{l.qty}</span>× {l.name}</span><Money v={l.qty * l.price} /></div>)}</div>
          <div className="cdisp-sum">
            {cart.customer && <div className="cdisp-row"><span>{L('الزبون', 'Customer')}</span><b>{cart.customer}</b></div>}
            {cart.discount > 0 && <div className="cdisp-row"><span>{L('الخصم', 'Discount')}</span><Money v={-cart.discount} /></div>}
            {!!cart.fee && <div className="cdisp-row"><span>{L('أجرة التوصيل', 'Delivery fee')}</span><Money v={cart.fee} /></div>}
            <div className="cdisp-row big"><span>{L('المطلوب', 'To pay')}</span><Money v={cart.due} /></div>
            <div className="cdisp-row"><span>{L('طريقة الدفع', 'Payment')}</span><b>{payLabel(cart.method, L)}</b></div>
            {qr && <div className="cdisp-qr"><img src={qr} alt="" /><span>{L('امسح لتدفع', 'Scan to pay')}</span></div>}
          </div>
        </div>
      )}
    </div>
  );
}
