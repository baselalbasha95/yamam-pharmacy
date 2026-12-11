// Flowing wireframe surface on a <canvas> (no libraries). Perspective-projected grid, waves from a few sines,
// drawn with additive blending for the glow. Pauses when off screen or the tab is hidden; one still frame when motion is off.
export function startMesh(cv: HTMLCanvasElement, opts: { still?: boolean; hue?: [number, number] } = {}) {
  const ctx = cv.getContext('2d');
  if (!ctx) return () => {};
  const [h1, h2] = opts.hue || [158, 265]; // green → violet
  const NX = 44, NZ = 30;
  let w = 0, h = 0, dpr = 1, raf = 0, visible = true, t0 = performance.now();
  let mx = 0, my = 0, tx = 0, ty = 0, scroll = 0;
  const pts = new Float32Array(NX * NZ * 3);
  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const r = cv.getBoundingClientRect(); w = r.width; h = r.height;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  };
  const frame = (now: number) => {
    raf = 0;
    const t = (now - t0) / 1000;
    mx += (tx - mx) * 0.05; my += (ty - my) * 0.05;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    const rot = t * 0.06 + mx * 0.5 + scroll * 0.8;
    const tilt = 0.55 + my * 0.15 - scroll * 0.25;
    const cr = Math.cos(rot), sr = Math.sin(rot), ct = Math.cos(tilt), st = Math.sin(tilt);
    const f = Math.min(w, h) * 1.15, cx = w / 2, cy = h * 0.55;
    for (let i = 0; i < NX; i++) for (let k = 0; k < NZ; k++) {
      const x = (i / (NX - 1) - 0.5) * 3.2, z = (k / (NZ - 1) - 0.5) * 2.2;
      const y = 0.32 * Math.sin(x * 1.7 + t * 0.9) * Math.cos(z * 2.1 - t * 0.6) + 0.22 * Math.sin((x + z) * 2.6 + t * 1.3) + 0.12 * Math.cos(Math.hypot(x, z) * 4 - t * 1.6);
      const X = x * cr - z * sr, Z0 = x * sr + z * cr;
      const Y = y * ct - Z0 * st, Z = y * st + Z0 * ct + 3.1;
      const o = (i * NZ + k) * 3;
      pts[o] = cx + (X * f) / Z; pts[o + 1] = cy + (Y * f) / Z; pts[o + 2] = Z;
    }
    ctx.lineWidth = 0.7;
    const seg = (a: number, b: number, mix: number) => {
      const z = (pts[a + 2] + pts[b + 2]) / 2;
      const alpha = Math.max(0, Math.min(1, (4.6 - z) / 2.6)) * 0.55;
      if (alpha < 0.02) return;
      ctx.strokeStyle = `hsla(${h1 + (h2 - h1) * mix},85%,62%,${alpha.toFixed(3)})`;
      ctx.beginPath(); ctx.moveTo(pts[a], pts[a + 1]); ctx.lineTo(pts[b], pts[b + 1]); ctx.stroke();
    };
    for (let i = 0; i < NX; i++) for (let k = 0; k < NZ; k++) {
      const o = (i * NZ + k) * 3, mix = i / NX;
      if (i < NX - 1) seg(o, o + NZ * 3, mix);
      if (k < NZ - 1) seg(o, o + 3, mix);
      if (i < NX - 1 && k < NZ - 1 && (i + k) % 2 === 0) seg(o, o + NZ * 3 + 3, mix);
    }
    if (!opts.still && visible) raf = requestAnimationFrame(frame);
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
  const onMove = (e: PointerEvent) => { tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5; if (opts.still) kick(); };
  const onScroll = () => { scroll = Math.min(1, scrollY / Math.max(1, h)); if (opts.still) kick(); };
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting && !document.hidden; if (visible) kick(); });
  const onVis = () => { visible = !document.hidden; if (visible) kick(); };
  resize(); kick();
  io.observe(cv);
  addEventListener('resize', () => { resize(); kick(); });
  addEventListener('pointermove', onMove, { passive: true });
  addEventListener('scroll', onScroll, { passive: true });
  document.addEventListener('visibilitychange', onVis);
  return () => { cancelAnimationFrame(raf); io.disconnect(); removeEventListener('pointermove', onMove); removeEventListener('scroll', onScroll); document.removeEventListener('visibilitychange', onVis); };
}
