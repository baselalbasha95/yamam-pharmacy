import { useEffect, useRef, useState } from 'react';
import { Modal } from './ui';
import { useSettings } from '../settings';

// Camera barcode scanning with the browser's BarcodeDetector (Chrome/Edge on Android, Windows, macOS).
// A USB/Bluetooth barcode gun needs nothing: it types into the search box and presses Enter.
declare global { interface Window { BarcodeDetector?: new (o?: { formats: string[] }) => { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> } } }

export function BarcodeScanner({ onCode, onClose }: { onCode: (c: string) => void; onClose: () => void }) {
  const { L } = useSettings();
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState('');
  const cb = useRef(onCode); cb.current = onCode;
  useEffect(() => {
    let stream: MediaStream | undefined, stop = false;
    (async () => {
      if (!window.BarcodeDetector) { setErr(L('هالمتصفح ما بيدعم مسح الباركود بالكاميرا. استعمل Chrome، أو قارئ باركود USB.', 'This browser cannot scan with the camera. Use Chrome, or a USB barcode reader.')); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (!video.current) return;
        video.current.srcObject = stream; await video.current.play();
        const det = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'code_128', 'upc_a', 'upc_e', 'qr_code', 'data_matrix'] });
        const tick = async () => {
          if (stop || !video.current) return;
          try { const r = await det.detect(video.current); if (r[0]?.rawValue) { cb.current(r[0].rawValue); return; } } catch { /* keep trying */ }
          setTimeout(tick, 250);
        };
        tick();
      } catch (e) { setErr(L('ما قدرنا نفتح الكاميرا: ', 'Could not open the camera: ') + (e as Error).message); }
    })();
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal title={L('مسح الباركود', 'Scan barcode')} onClose={onClose}>
      {err ? <div className="alert r">{err}</div> : <video ref={video} className="thumb" playsInline muted />}
    </Modal>
  );
}
