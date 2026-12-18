// The shop in 3D. Since v0.24 it is a real WebGL scene (three.js: src/shop3d/scene.ts) with 3D medicines, zoom to a
// medicine and a cinematic tour. three.js is big, so it is loaded with a dynamic import ONLY when this component is on
// screen (the #shop page, the public /shop page, the customer page hero when idle). Without hardware WebGL (old phones,
// software rendering, a lost context, the chunk failing to load offline) the CSS model (Shop3DCss.tsx) shows instead.
import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import Shop3DCss from './Shop3DCss';
import type { ShopItem } from '../shop3d/packs';

export interface Shop3DProps { /** the pharmacy's medicines for the shelves (app only), the one to fly to, a money formatter and what "open the item" does */ items?: ShopItem[]; focus?: string; money?: (v: number) => string; onOpenItem?: (id: string) => void; L: (ar: string, en: string) => string; counts?: Record<string, number>; onPick?: (id: string) => void; showcase?: boolean; person?: string; /** the name on the shop sign */ name?: string; /** the app's site key, so its people can save the look for everybody without a name */ siteKey?: () => Promise<string> }
const GL = lazy(() => import('../shop3d/Shop3DGL'));

let glOK: boolean | null = null;
/** Hardware WebGL2? Software renderers (SwiftShader, llvmpipe) count as "no": they would draw this scene at a few frames a second.
 *  For tests: `?gl=force` in the address or localStorage shop3dGL = force (or = off to always get the CSS model). */
export function webglOK(): boolean {
  if (glOK !== null) return glOK;
  let pref = ''; try { pref = /[?&]gl=(\w+)/.exec(location.search)?.[1] || localStorage.getItem('shop3dGL') || ''; } catch { /* private mode */ }
  if (pref === 'off') return (glOK = false);
  try {
    const gl = document.createElement('canvas').getContext('webgl2'); if (!gl) return (glOK = false);
    const ext = gl.getExtension('WEBGL_debug_renderer_info'), name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return (glOK = pref === 'force' || !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name));
  } catch { return (glOK = false); }
}
class Catch extends Component<{ onError: () => void; children: ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch() { this.props.onError(); }
  render() { return this.state.bad ? null : this.props.children; }
}

/** `showcase`: the model alone as a backdrop (customer page): no controls, no dragging (so the page still scrolls), a slow sway. */
export default function Shop3D(p: Shop3DProps) {
  const [css, setCss] = useState(() => !webglOK());
  const [start, setStart] = useState(!p.showcase); // the hero waits until it is on screen and the page is idle
  const [glReady, setGlReady] = useState(false);
  const mark = useRef<HTMLElement>(null);
  const fail = () => { glOK = false; setCss(true); };
  useEffect(() => {
    if (start || css) return; const el = mark.current?.parentElement; if (!el) { setStart(true); return; }
    let idle = 0, timer = 0;
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return; io.disconnect();
      if ('requestIdleCallback' in window) idle = requestIdleCallback(() => setStart(true), { timeout: 4000 }); else timer = setTimeout(() => setStart(true), 1500) as unknown as number;
    }); io.observe(el);
    return () => { io.disconnect(); if (idle) cancelIdleCallback(idle); clearTimeout(timer); };
  }, [start, css]);
  if (p.showcase) return (<>
    <i ref={mark} hidden />
    {(css || !glReady) && <Shop3DCss L={p.L} showcase />}
    {!css && start && <Catch onError={fail}><Suspense fallback={null}><GL {...p} onFail={fail} onReady={() => setTimeout(() => setGlReady(true), 450)} /></Suspense></Catch>}
  </>);
  if (css) return <Shop3DCss {...p} />;
  return (
    <Catch onError={fail}>
      <Suspense fallback={<div className="s3 sgl" data-tour="shop3d"><div className="s3-stage sgl-stage"><div className="sgl-load"><i />{p.L('عم يتحمّل المجسّم…', 'Loading the model…')}</div></div></div>}>
        <GL {...p} onFail={fail} />
      </Suspense>
    </Catch>
  );
}
