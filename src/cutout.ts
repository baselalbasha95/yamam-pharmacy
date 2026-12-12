// Removes the background from the pharmacist's photo (Settings › Customer page), so the customer page shows her standing
// in front of the pharmacy like the default picture (Basel: "if she changes the photo, do the same to it").
// Runs on the device: U²-Net small (public/models/u2netp.onnx, 4.6 MB, the model rembg uses) with onnxruntime-web
// (public/ort, copied from node_modules by scripts/copy-ort.mjs). Both load only when a photo is picked.
// Output: the person, trimmed; a full-body photo is cut at the thighs with a soft fade (like the default), as a small WebP.

const SIZE = 320;
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}

/** Photo (data URL) → the person without background (WebP data URL), or null if no person was found. */
export async function cutPerson(photo: string): Promise<string | null> {
  const ort = await import('onnxruntime-web/wasm');
  const base = new URL('./', location.href.split('#')[0]).href;
  ort.env.wasm.wasmPaths = base + 'ort/';
  ort.env.wasm.numThreads = 1; // no cross-origin isolation on this site
  const session = await ort.InferenceSession.create(base + 'models/u2netp.onnx', { executionProviders: ['wasm'] });

  const img = await loadImage(photo);
  // model input: 320×320, scaled to 0..1 by the brightest value, then mean/std per channel (as rembg does)
  const c = document.createElement('canvas'); c.width = SIZE; c.height = SIZE;
  const x = c.getContext('2d')!; x.drawImage(img, 0, 0, SIZE, SIZE);
  const px = x.getImageData(0, 0, SIZE, SIZE).data;
  let max = 1; for (let i = 0; i < px.length; i += 4) max = Math.max(max, px[i], px[i + 1], px[i + 2]);
  const input = new Float32Array(3 * SIZE * SIZE);
  for (let i = 0, p = 0; i < px.length; i += 4, p++) for (let ch = 0; ch < 3; ch++) input[ch * SIZE * SIZE + p] = (px[i + ch] / max - MEAN[ch]) / STD[ch];
  const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, SIZE, SIZE]) });
  const m = out[session.outputNames[0]].data as Float32Array;
  let lo = Infinity, hi = -Infinity; for (const v of m) { if (v < lo) lo = v; if (v > hi) hi = v; }
  if (!(hi > lo)) return null;

  // mask 320×320 → full size, used as alpha
  const mc = document.createElement('canvas'); mc.width = SIZE; mc.height = SIZE;
  const mx = mc.getContext('2d')!; const md = mx.createImageData(SIZE, SIZE);
  for (let p = 0; p < m.length; p++) { const v = (m[p] - lo) / (hi - lo); const a = Math.round(Math.min(1, Math.max(0, (v - 0.18) / 0.64)) * 255); md.data[p * 4 + 3] = a; } // drop the faint halo, keep soft edges
  mx.putImageData(md, 0, 0);
  const W = img.naturalWidth, H = img.naturalHeight;
  const fc = document.createElement('canvas'); fc.width = W; fc.height = H;
  const fx = fc.getContext('2d')!;
  fx.drawImage(mc, 0, 0, W, H);
  fx.globalCompositeOperation = 'source-in';
  fx.drawImage(img, 0, 0);
  fx.globalCompositeOperation = 'source-over';

  // trim to the person
  const all = fx.getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y += 2) for (let xx = 0; xx < W; xx += 2) if (all[(y * W + xx) * 4 + 3] > 40) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0 || (x1 - x0) * (y1 - y0) < W * H * 0.02) return null; // nothing that looks like a person
  const bw = x1 - x0, bh = y1 - y0;
  const full = bh > bw * 1.9; // standing, full body: keep head to thighs, like the default picture
  const pad = Math.round(bw * 0.04);
  const sx = Math.max(0, x0 - pad), sy = Math.max(0, y0 - pad);
  const sw = Math.min(W, x1 + pad) - sx, sh = Math.min(H, (full ? y0 + bh * 0.66 : y1) + pad) - sy;
  const scale = Math.min(1, 560 / sw, 1100 / sh);
  const oc = document.createElement('canvas'); oc.width = Math.round(sw * scale); oc.height = Math.round(sh * scale);
  const ox = oc.getContext('2d')!;
  ox.drawImage(fc, sx, sy, sw, sh, 0, 0, oc.width, oc.height);
  if (full) { // soft fade at the bottom so she stands "behind the counter"
    const g = ox.createLinearGradient(0, oc.height * 0.88, 0, oc.height);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ox.globalCompositeOperation = 'destination-in'; ox.fillStyle = g; ox.fillRect(0, 0, oc.width, oc.height);
    ox.globalCompositeOperation = 'source-over'; // (a gradient pads with its first stop, so the top stays fully opaque)
  }
  const webp = oc.toDataURL('image/webp', 0.85);
  return webp.startsWith('data:image/webp') ? webp : oc.toDataURL('image/png');
}
