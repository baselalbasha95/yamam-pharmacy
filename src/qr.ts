// QR code maker (byte mode, error correction L, versions 1–10), no library. Used to connect a phone to the pharmacy PC:
// the phone's own camera reads it, so nothing has to be typed. Checked against a reader in scripts/pc-test.py.
const BLOCKS: [ec: number, sizes: number[]][] = [ // data bytes per block, by version
  [7, [19]], [10, [34]], [15, [55]], [20, [80]], [26, [108]], [18, [68, 68]], [20, [78, 78]], [24, [97, 97]], [30, [116, 116]], [18, [68, 68, 69, 69]],
];
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

const EXP: number[] = [], LOG: number[] = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
const mul = (a: number, b: number) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
function errorBytes(data: number[], n: number) {
  let gen = [1];
  for (let i = 0; i < n; i++) { const g = Array<number>(gen.length + 1).fill(0); gen.forEach((c, j) => { g[j] ^= c; g[j + 1] ^= mul(c, EXP[i]); }); gen = g; }
  const r = [...data, ...Array<number>(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const f = r[i]; if (f) gen.forEach((c, j) => { r[i + j] ^= mul(c, f); }); }
  return r.slice(data.length);
}
const check = (v: number, poly: number, bits: number) => { let r = v << bits; const top = poly.toString(2).length; while (r.toString(2).length >= top && r) r ^= poly << (r.toString(2).length - top); return (v << bits) | r; };

/** The squares of the code, row by row (true = dark), without the white border around it. */
export function qrMatrix(text: string): boolean[][] {
  const bytes = [...new TextEncoder().encode(text)];
  const v = BLOCKS.findIndex(([, s], i) => bytes.length + (i >= 9 ? 3 : 2) <= s.reduce((a, b) => a + b, 0)) + 1;
  if (!v) throw new Error('too long for a QR code');
  const [ecLen, sizes] = BLOCKS[v - 1], total = sizes.reduce((a, b) => a + b, 0);
  let bits = '0100' + bytes.length.toString(2).padStart(v >= 10 ? 16 : 8, '0') + bytes.map((b) => b.toString(2).padStart(8, '0')).join('');
  bits += '0'.repeat(Math.min(4, total * 8 - bits.length)); bits += '0'.repeat((8 - (bits.length % 8)) % 8);
  const data = bits.match(/.{8}/g)!.map((b) => parseInt(b, 2));
  for (let i = 0; data.length < total; i++) data.push(i % 2 ? 0x11 : 0xec);
  let at = 0; const blocks = sizes.map((n) => data.slice(at, (at += n))), ecs = blocks.map((b) => errorBytes(b, ecLen));
  const out: number[] = [];
  for (let i = 0; i < Math.max(...sizes); i++) for (const b of blocks) if (i < b.length) out.push(b[i]);
  for (let i = 0; i < ecLen; i++) for (const e of ecs) out.push(e[i]);

  const n = 17 + 4 * v, m = Array.from({ length: n }, () => Array<boolean>(n).fill(false)), fixed = Array.from({ length: n }, () => Array<boolean>(n).fill(false));
  const put = (r: number, c: number, d: boolean) => { if (r >= 0 && c >= 0 && r < n && c < n) { m[r][c] = d; fixed[r][c] = true; } };
  for (let i = 0; i < n; i++) { put(6, i, i % 2 === 0); put(i, 6, i % 2 === 0); }
  for (const [r0, c0] of [[3, 3], [3, n - 4], [n - 4, 3]]) for (let r = -4; r <= 4; r++) for (let c = -4; c <= 4; c++) { const d = Math.max(Math.abs(r), Math.abs(c)); put(r0 + r, c0 + c, d !== 2 && d !== 4); }
  const al = ALIGN[v - 1], last = al[al.length - 1];
  for (const r0 of al) for (const c0 of al) if (!((r0 === 6 && c0 === 6) || (r0 === 6 && c0 === last) || (r0 === last && c0 === 6))) for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) put(r0 + r, c0 + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
  const format = (mask: number) => { // level L = 01
    const f = check((1 << 3) | mask, 0x537, 10) ^ 0x5412, bit = (i: number) => !!((f >> i) & 1);
    for (let i = 0; i < 6; i++) put(i, 8, bit(i));
    put(7, 8, bit(6)); put(8, 8, bit(7)); put(8, 7, bit(8));
    for (let i = 9; i < 15; i++) put(8, 14 - i, bit(i));
    for (let i = 0; i < 8; i++) put(8, n - 1 - i, bit(i));
    for (let i = 8; i < 15; i++) put(n - 15 + i, 8, bit(i));
    put(n - 8, 8, true);
  };
  format(0);
  if (v >= 7) { const f = check(v, 0x1f25, 12); for (let i = 0; i < 18; i++) { const d = !!((f >> i) & 1), a = n - 11 + (i % 3), b = Math.floor(i / 3); put(a, b, d); put(b, a, d); } }
  let k = 0;
  for (let right = n - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right = 5;
    for (let i = 0; i < n; i++) for (const c of [right, right - 1]) { const r = up ? n - 1 - i : i; if (!fixed[r][c]) { m[r][c] = !!((out[k >> 3] >> (7 - (k & 7))) & 1); k++; } }
  }
  const MASKS: ((r: number, c: number) => boolean)[] = [(r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (_r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0, (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0];
  const flip = (x: number) => { for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (!fixed[r][c] && MASKS[x](r, c)) m[r][c] = !m[r][c]; };
  let best = 0, low = Infinity;
  for (let x = 0; x < 8; x++) { flip(x); format(x); const p = penalty(m); if (p < low) { low = p; best = x; } flip(x); }
  flip(best); format(best);
  return m;
}

function penalty(m: boolean[][]) {
  const n = m.length; let p = 0, dark = 0;
  const cols = m[0].map((_, c) => m.map((row) => row[c]));
  for (const line of [...m, ...cols]) {
    const s = line.map((d) => (d ? '1' : '0')).join('');
    for (const run of s.match(/0{5,}|1{5,}/g) || []) p += run.length - 2;
    for (let i = 0; i + 11 <= n; i++) { const w = s.slice(i, i + 11); if (w === '10111010000' || w === '00001011101') p += 40; }
  }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { if (m[r][c]) dark++; if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) p += 3; }
  return p + Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
}

/** The code as an SVG path in a square of (size + 8) units: the white border is part of it (readers need it). */
export function qrPath(text: string) {
  const m = qrMatrix(text);
  return { size: m.length + 8, d: m.map((row, r) => row.map((d, c) => (d ? `M${c + 4} ${r + 4}h1v1h-1z` : '')).join('')).join('') };
}
