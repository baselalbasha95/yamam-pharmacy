// Idea 2: print the receipt on a Bluetooth thermal printer, from inside the Android app.
// The native plugin @capacitor-community/bluetooth-le (BLE) is called directly (window.Capacitor.Plugins.BluetoothLe): the app
// opens the live site, so the page does not bundle the plugin's JS. The receipt is drawn as a picture (so Arabic prints right,
// whatever code pages the printer has) and sent as an ESC/POS raster image (GS v 0), 1 bit per dot.
// Most cheap 58/80 mm printers speak BLE; a printer that is only "classic" Bluetooth will not show in the list.
type Ble = {
  initialize: (o?: { androidNeverForLocation?: boolean }) => Promise<void>;
  requestDevice: (o?: Record<string, unknown>) => Promise<{ deviceId: string; name?: string }>;
  connect: (o: { deviceId: string; timeout?: number }) => Promise<void>;
  disconnect: (o: { deviceId: string }) => Promise<void>;
  getServices: (o: { deviceId: string }) => Promise<{ services: { uuid: string; characteristics: { uuid: string; properties: { write: boolean; writeWithoutResponse: boolean } }[] }[] }>;
  write: (o: { deviceId: string; service: string; characteristic: string; value: string }) => Promise<void>;
  writeWithoutResponse: (o: { deviceId: string; service: string; characteristic: string; value: string }) => Promise<void>;
};
type Cap = { isNativePlatform?: () => boolean; Plugins?: Record<string, unknown> };
function ble(): Ble | null {
  const c = (window as unknown as { Capacitor?: Cap }).Capacitor;
  if (!c?.isNativePlatform?.()) return null;
  const p = c.Plugins?.BluetoothLe as Ble | undefined;
  return p && typeof p.requestDevice === 'function' ? p : null;
}
/** True inside the Android app (with the Bluetooth plugin). */
export const btAvailable = () => !!ble();

export type Printer = { id: string; name: string; width: 384 | 576 /* dots: 58 mm or 80 mm paper */ };
export function savedPrinter(): Printer | null { try { return JSON.parse(localStorage.getItem('btPrinter') || 'null'); } catch { return null; } }
function savePrinter(p: Printer | null) { try { if (p) localStorage.setItem('btPrinter', JSON.stringify(p)); else localStorage.removeItem('btPrinter'); } catch { /* */ } }

/** Let the person pick the printer from the phone's Bluetooth list (once; it is remembered on this device). */
export async function choosePrinter(width: 384 | 576 = 384): Promise<Printer> {
  const b = ble(); if (!b) throw new Error('no-bluetooth');
  await b.initialize({ androidNeverForLocation: true });
  const d = await b.requestDevice({});
  const p: Printer = { id: d.deviceId, name: d.name || d.deviceId, width };
  savePrinter(p); return p;
}
export const forgetPrinter = () => savePrinter(null);

const hex = (a: Uint8Array) => Array.from(a, (n) => n.toString(16).padStart(2, '0')).join('');

/** A picture (canvas) → ESC/POS bytes: init, centre, raster image, feed and cut. */
export function rasterBytes(src: HTMLCanvasElement, width: number): Uint8Array {
  const k = width / src.width, h = Math.max(1, Math.round(src.height * k));
  const c = document.createElement('canvas'); c.width = width; c.height = h; const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, width, h); g.drawImage(src, 0, 0, width, h);
  const px = g.getImageData(0, 0, width, h).data, row = width / 8;
  const img = new Uint8Array(row * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < width; x++) { const i = (y * width + x) * 4; const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]; if (lum < 150) img[y * row + (x >> 3)] |= 0x80 >> (x & 7); }
  const head = [0x1b, 0x40, 0x1b, 0x61, 1, 0x1d, 0x76, 0x30, 0, row & 255, row >> 8, h & 255, h >> 8];
  const tail = [0x1b, 0x64, 4, 0x1d, 0x56, 0x42, 0];
  const out = new Uint8Array(head.length + img.length + tail.length); out.set(head); out.set(img, head.length); out.set(tail, head.length + img.length);
  return out;
}

/** Print a part of the page (the receipt) on the saved printer; asks for one first if there is none. */
export async function btPrint(node: HTMLElement): Promise<void> {
  const b = ble(); if (!b) throw new Error('no-bluetooth');
  const p = savedPrinter() || await choosePrinter();
  const { toCanvas } = await import('html-to-image');
  const canvas = await toCanvas(node, { backgroundColor: '#ffffff', pixelRatio: 2, style: { color: '#000', background: '#fff', width: '300px', padding: '6px' } });
  const bytes = rasterBytes(canvas, p.width);
  await b.initialize({ androidNeverForLocation: true });
  await b.connect({ deviceId: p.id, timeout: 12000 });
  try {
    const { services } = await b.getServices({ deviceId: p.id });
    // the printer's write channel: prefer the usual printer services, else the first writable characteristic
    const known = ['000018f0', 'e7810a71', '49535343', '0000ff00', '0000fee7'];
    const all = services.flatMap((s) => s.characteristics.filter((ch) => ch.properties.write || ch.properties.writeWithoutResponse).map((ch) => ({ s: s.uuid, ch })));
    const w = all.find((x) => known.some((k) => x.s.toLowerCase().startsWith(k))) || all[0];
    if (!w) throw new Error('no-write');
    const send = w.ch.properties.writeWithoutResponse ? b.writeWithoutResponse.bind(b) : b.write.bind(b);
    for (let i = 0; i < bytes.length; i += 180) {
      await send({ deviceId: p.id, service: w.s, characteristic: w.ch.uuid, value: hex(bytes.subarray(i, i + 180)) });
      if (w.ch.properties.writeWithoutResponse && i % 1800 === 0) await new Promise((r) => setTimeout(r, 20)); // let a slow printer keep up
    }
  } finally { await b.disconnect({ deviceId: p.id }).catch(() => {}); }
}
