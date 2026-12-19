import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal } from './ui';
import { useSettings } from '../settings';

// Camera barcode scanning.
// - Inside the Android app (idea 3): Google's ML Kit scanner through the native plugin @capacitor-mlkit/barcode-scanning
//   (faster, works in poor light, and does not depend on the WebView having BarcodeDetector).
// - In the browser: BarcodeDetector (Chrome/Edge on Android, Windows, macOS).
// A USB/Bluetooth barcode gun needs nothing: it types into the search box and presses Enter.
// `continuous`: the camera stays open and every new code is passed on (stock count, one box per scan).
declare global { interface Window { BarcodeDetector?: new (o?: { formats: string[] }) => { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> } } }

type MLKit = {
  scan: (o?: { formats?: string[] }) => Promise<{ barcodes: { rawValue?: string; displayValue?: string }[] }>;
  isGoogleBarcodeScannerModuleAvailable?: () => Promise<{ available: boolean }>;
  installGoogleBarcodeScannerModule?: () => Promise<void>;
  requestPermissions?: () => Promise<{ camera: string }>;
};
type Cap = { isNativePlatform?: () => boolean; Plugins?: Record<string, unknown> };
/** The native scanner when this page runs inside the Android app and the app has the plugin, else null. */
export function nativeScanner(): MLKit | null {
  const c = (window as unknown as { Capacitor?: Cap }).Capacitor;
  if (!c?.isNativePlatform?.()) return null;
  const p = c.Plugins?.BarcodeScanner as MLKit | undefined;
  return p && typeof p.scan === 'function' ? p : null;
}

export function BarcodeScanner({ onCode, onClose, continuous, children }: { onCode: (c: string) => void; onClose: () => void; continuous?: boolean; children?: ReactNode }) {
  const { L } = useSettings();
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState('');
  const [native, setNative] = useState(false);
  const cb = useRef(onCode); cb.current = onCode;
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    let stream: MediaStream | undefined, stop = false; let last = '', lastAt = 0;
    const hit = (code: string) => { const now = Date.now(); if (code === last && now - lastAt < 1800) return false; last = code; lastAt = now; try { navigator.vibrate?.(60); } catch { /* */ } cb.current(code); return true; };
    (async () => {
      const ml = nativeScanner();
      if (ml) {
        setNative(true);
        try {
          await ml.requestPermissions?.();
          const av = await ml.isGoogleBarcodeScannerModuleAvailable?.();
          if (av && !av.available) await ml.installGoogleBarcodeScannerModule?.();
          do {
            const r = await ml.scan({ formats: [] });
            const code = r.barcodes[0]?.rawValue || r.barcodes[0]?.displayValue;
            if (!code) { if (!stop) close.current(); return; } // the person closed the native scanner
            hit(code);
          } while (continuous && !stop);
        } catch (e) { if (!stop) setErr(L('ما قدرنا نفتح الماسح: ', 'Could not open the scanner: ') + (e as Error).message); }
        return;
      }
      if (!window.BarcodeDetector) { setErr(L('هالمتصفح ما بيدعم مسح الباركود بالكاميرا. استعمل Chrome، أو تطبيق الأندرويد، أو قارئ باركود USB.', 'This browser cannot scan with the camera. Use Chrome, the Android app, or a USB barcode reader.')); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (!video.current) return;
        video.current.srcObject = stream; await video.current.play();
        const det = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'code_128', 'upc_a', 'upc_e', 'qr_code', 'data_matrix'] });
        const tick = async () => {
          if (stop || !video.current) return;
          try { const r = await det.detect(video.current); if (r[0]?.rawValue && hit(r[0].rawValue) && !continuous) return; } catch { /* keep trying */ }
          setTimeout(tick, 250);
        };
        tick();
      } catch (e) { setErr(L('ما قدرنا نفتح الكاميرا: ', 'Could not open the camera: ') + (e as Error).message); }
    })();
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal title={L('مسح الباركود', 'Scan barcode')} onClose={onClose}>
      {err ? <div className="alert r">{err}</div> : native ? <div className="muted small">{L('الماسح مفتوح…', 'The scanner is open…')}</div> : <video ref={video} className="thumb" playsInline muted />}
      {children}
    </Modal>
  );
}
