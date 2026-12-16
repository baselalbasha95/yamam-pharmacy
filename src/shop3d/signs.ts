// The shop's street sign (الآرمة): several shapes, any colour. Built apart from the merged furniture so it can be swapped at once.
// One extruded body per shape + one face plane whose picture is drawn on a canvas (name, crosses, the bowl-and-snake symbol);
// a second canvas says which parts light up at night.
import * as THREE from 'three';
import { HYGIEIA } from './hygieia';

export type SignShape = 'band' | 'white' | 'dark' | 'wood' | 'box' | 'pill' | 'logo' | 'arch';
export const SIGN_SHAPES: SignShape[] = ['band', 'white', 'dark', 'wood', 'box', 'pill', 'logo', 'arch'];

export interface SignOpts { shape: SignShape; color: THREE.Color; name: string; W: number /* width (m) */; y: number /* bottom (m) */; cx: number; z: number /* the wall face */; oak: THREE.Texture | null; glow: number /* 0…2, the lighting mood */ }

const WHITE = '#fbfaf5', DARK = '#1d2321', BAND = 0.6, TOP = 0.42 /* room above the band for a hump or a disc */, DEPTH = 0.14;
const font = (p: number) => `800 ${p}px Cairo, "Noto Sans Arabic", "Segoe UI", sans-serif`;

function rounded(w: number, h: number, r: number) {
  const s = new THREE.Shape(); const x = -w / 2, y = 0; r = Math.min(r, h / 2, w / 2);
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

/** Build (or rebuild) the sign into `g`. Everything it made before is thrown away. */
export function buildSign(g: THREE.Group, o: SignOpts) {
  for (const c of [...g.children]) { g.remove(c); const m = c as THREE.Mesh; m.geometry?.dispose(); for (const mat of (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshStandardMaterial[]) { if (mat?.map && mat.userData.own) mat.map.dispose(); if (mat?.emissiveMap && mat.userData.own) mat.emissiveMap.dispose(); mat?.dispose(); } }
  const { shape, W } = o, col = '#' + o.color.getHexString(), H = BAND + TOP;
  const r = shape === 'pill' ? BAND / 2 : shape === 'box' ? 0.09 : shape === 'logo' || shape === 'white' ? 0.03 : 0;
  const bw = shape === 'pill' ? W - 0.3 : shape === 'box' ? W - 0.16 : W; // the band's own width
  const discR = 0.46, discX = W / 2 - discR - 0.12, humpR = 0.44;        // 'logo': a disc at the right end; 'arch': a hump in the middle

  // ---- the body ----
  const side = shape === 'white' || shape === 'box' || shape === 'pill' || shape === 'logo' ? 0xe9e6dc : shape === 'dark' ? 0x141917 : shape === 'wood' ? 0xffffff : o.color.clone().multiplyScalar(0.8).getHex();
  const bodyMat = new THREE.MeshStandardMaterial({ color: side, roughness: 0.55 });
  if (shape === 'wood' && o.oak) { const t = o.oak.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(0.5, 1.6); t.rotation = Math.PI / 2; t.needsUpdate = true; bodyMat.map = t; bodyMat.userData.own = true; bodyMat.color.setHex(0xf2e2c8); }
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(o.cx + x, o.y + y, o.z + z); m.castShadow = false; g.add(m); return m; };
  add(new THREE.ExtrudeGeometry(rounded(bw, BAND, r), { depth: DEPTH, bevelEnabled: false, curveSegments: 10 }), bodyMat);
  if (shape === 'logo') { const c = new THREE.CylinderGeometry(discR, discR, DEPTH + 0.03, 40); c.rotateX(Math.PI / 2); add(c, new THREE.MeshStandardMaterial({ color: o.color.clone().multiplyScalar(0.8), roughness: 0.5 }), discX, BAND / 2 + 0.1, (DEPTH + 0.03) / 2); }
  if (shape === 'arch') { const c = new THREE.CylinderGeometry(humpR, humpR, DEPTH, 40, 1, false, 0, Math.PI); c.rotateX(Math.PI / 2); c.rotateZ(Math.PI / 2); add(c, bodyMat, 0, BAND - 0.02, DEPTH / 2); }
  if (shape !== 'wood') add(new THREE.BoxGeometry(bw - 2 * r, 0.018, DEPTH + 0.01), new THREE.MeshStandardMaterial({ color: 0xb8894a, roughness: 0.3, metalness: 0.8 }), 0, -0.009, (DEPTH + 0.01) / 2);

  // ---- the face (what is painted, and what glows) ----
  const px = 2048 / W, cw = 2048, ch = Math.round(H * px);
  const face = document.createElement('canvas'), lit = document.createElement('canvas'); face.width = lit.width = cw; face.height = lit.height = ch;
  const paint = (g2: CanvasRenderingContext2D, glowPass: boolean) => {
    const X = (m: number) => cw / 2 + m * px, Y = (m: number) => ch - m * px;                       // metres (x from the centre, y from the band's bottom) → pixels
    const rr = (x: number, y: number, w: number, h: number, rad: number) => { g2.beginPath(); g2.roundRect(X(x), Y(y + h), w * px, h * px, rad * px); };
    const cross = (x: number, y: number, s: number, c: string) => { g2.fillStyle = c; const a = s * px, t = a * 0.36; g2.fillRect(X(x) - a / 2, Y(y) - t / 2, a, t); g2.fillRect(X(x) - t / 2, Y(y) - a / 2, t, a); };
    const bowl = (x: number, y: number, s: number, c: string) => { g2.fillStyle = c; g2.beginPath(); for (const poly of HYGIEIA) { poly.forEach(([u, v], i) => { const qx = X(x) + u * s * px, qy = Y(y) - v * s * px; if (i) g2.lineTo(qx, qy); else g2.moveTo(qx, qy); }); g2.closePath(); } g2.fill('evenodd'); };
    const text = (x: number, maxW: number, c: string, size = 0.34) => { let p = size * px; g2.font = font(p); while (g2.measureText(o.name).width > maxW * px && p > 20) { p -= 4; g2.font = font(p); } g2.fillStyle = c; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.fillText(o.name, X(x), Y(BAND / 2) + p * 0.04); };
    const base = (c: string) => { g2.fillStyle = glowPass ? '#000' : c; rr(-bw / 2, 0, bw, BAND, r); g2.fill(); };
    const on = (c: string) => c; // a part that lights up keeps its colour in the glow pass; everything else is painted dark there
    if (glowPass) { g2.fillStyle = '#000'; g2.fillRect(0, 0, cw, ch); } else g2.clearRect(0, 0, cw, ch);
    if (shape === 'band') { g2.fillStyle = glowPass ? '#55504a' : col; rr(-bw / 2, 0, bw, BAND, 0); g2.fill(); text(0, W * 0.6, on(WHITE)); cross(-W / 2 + 0.5, BAND / 2, 0.34, on(WHITE)); cross(W / 2 - 0.5, BAND / 2, 0.34, on(WHITE)); }
    if (shape === 'white') { g2.fillStyle = glowPass ? '#6a6862' : WHITE; rr(-bw / 2, 0, bw, BAND, r); g2.fill(); g2.fillStyle = on(col); g2.fillRect(X(-bw / 2), Y(0.05), bw * px, 0.05 * px); text(0, W * 0.6, on(col)); cross(-W / 2 + 0.5, BAND / 2 + 0.02, 0.32, on(col)); cross(W / 2 - 0.5, BAND / 2 + 0.02, 0.32, on(col)); }
    if (shape === 'dark') { base(DARK); g2.fillStyle = on(col); g2.fillRect(X(-bw / 2), Y(0.04), bw * px, 0.04 * px); text(0, W * 0.6, on('#fff4e2')); cross(-W / 2 + 0.5, BAND / 2 + 0.02, 0.34, on(col)); cross(W / 2 - 0.5, BAND / 2 + 0.02, 0.34, on(col)); }
    if (shape === 'wood') { text(0.25, W * 0.58, on(WHITE)); g2.fillStyle = on(WHITE); g2.beginPath(); g2.arc(X(-W / 2 + 0.55), Y(BAND / 2), 0.22 * px, 0, 6.3); g2.fill(); cross(-W / 2 + 0.55, BAND / 2, 0.26, glowPass ? '#000' : col); cross(W / 2 - 0.5, BAND / 2, 0.3, on(WHITE)); }
    if (shape === 'box') { g2.fillStyle = glowPass ? '#c9c6bd' : WHITE; rr(-bw / 2, 0, bw, BAND, r); g2.fill(); g2.fillStyle = on(col); rr(-bw / 2 + 0.07, 0.07, BAND - 0.14, BAND - 0.14, 0.05); g2.fill(); cross(-bw / 2 + BAND / 2, BAND / 2, 0.28, on(WHITE)); g2.fillStyle = on(col); rr(bw / 2 - BAND + 0.07, 0.07, BAND - 0.14, BAND - 0.14, 0.05); g2.fill(); bowl(bw / 2 - BAND / 2, BAND / 2, 0.36, on(WHITE)); text(0, bw - 2 * BAND - 0.3, on(col)); }
    if (shape === 'pill') { g2.save(); rr(-bw / 2, 0, bw, BAND, r); g2.clip(); g2.fillStyle = glowPass ? '#c9c6bd' : WHITE; g2.fillRect(0, 0, cw, ch); g2.fillStyle = on(col); g2.fillRect(X(-bw / 2), Y(BAND), bw * 0.24 * px, BAND * px); g2.restore(); cross(-bw / 2 + bw * 0.13, BAND / 2, 0.32, on(WHITE)); text(bw * 0.12, bw * 0.62, on(col)); }
    if (shape === 'logo') { g2.fillStyle = glowPass ? '#6a6862' : WHITE; rr(-bw / 2, 0, bw, BAND, r); g2.fill(); g2.fillStyle = on(col); g2.fillRect(X(-bw / 2), Y(0.05), bw * px, 0.05 * px);
      g2.beginPath(); g2.arc(X(discX), Y(BAND / 2 + 0.1), discR * px, 0, 6.3); g2.fillStyle = on(col); g2.fill(); g2.lineWidth = 0.035 * px; g2.strokeStyle = on(WHITE); g2.beginPath(); g2.arc(X(discX), Y(BAND / 2 + 0.1), (discR - 0.05) * px, 0, 6.3); g2.stroke(); bowl(discX, BAND / 2 + 0.1, 0.6, on(WHITE));
      text(-discR - 0.1, W - 2 * discR - 1.2, on(col)); cross(-W / 2 + 0.5, BAND / 2 + 0.02, 0.3, on(col)); }
    if (shape === 'arch') { g2.fillStyle = glowPass ? '#55504a' : col; rr(-bw / 2, 0, bw, BAND, 0); g2.fill(); g2.beginPath(); g2.arc(X(0), Y(BAND - 0.02), humpR * px, Math.PI, 0); g2.fill(); cross(0, BAND + 0.14, 0.3, on(WHITE)); text(0, W * 0.62, on(WHITE), 0.3); g2.fillStyle = on(WHITE); g2.fillRect(X(-W / 2 + 0.3), Y(BAND / 2) - 0.012 * px, 0.7 * px, 0.024 * px); g2.fillRect(X(W / 2 - 1.0), Y(BAND / 2) - 0.012 * px, 0.7 * px, 0.024 * px); }
  };
  paint(face.getContext('2d')!, false); paint(lit.getContext('2d')!, true);
  const tex = new THREE.CanvasTexture(face), em = new THREE.CanvasTexture(lit); tex.colorSpace = em.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = em.anisotropy = 8;
  const whole = shape === 'box' || shape === 'pill';
  const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.5, roughness: 0.5, emissive: 0xffffff, emissiveMap: em, emissiveIntensity: (whole ? 0.55 : shape === 'dark' || shape === 'wood' ? 1.1 : 0.42) * o.glow });
  mat.userData.own = true; mat.userData.base = whole ? 0.55 : shape === 'dark' || shape === 'wood' ? 1.1 : 0.42;
  const plane = add(new THREE.PlaneGeometry(W, H), mat, 0, H / 2, DEPTH + (shape === 'logo' ? 0.034 : 0.004)); plane.userData.face = true;
}
/** The lighting mood changed: only the glow strength. */
export function signGlow(g: THREE.Group, glow: number) { for (const c of g.children) { const m = (c as THREE.Mesh).material as THREE.MeshStandardMaterial; if (c.userData.face && m) m.emissiveIntensity = (m.userData.base || 0.4) * glow; } }
