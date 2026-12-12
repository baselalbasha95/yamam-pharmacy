// Copies the onnxruntime-web WebAssembly runtime into public/ort (not in git: 15 MB, comes from node_modules).
// Used only by the "remove the photo background" step in Settings (src/cutout.ts), loaded on demand.
import fs from 'node:fs';
const src = 'node_modules/onnxruntime-web/dist/';
fs.mkdirSync('public/ort', { recursive: true });
for (const f of ['ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs']) fs.copyFileSync(src + f, 'public/ort/' + f);
