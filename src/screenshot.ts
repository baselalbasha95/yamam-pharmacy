// Screenshot of what the tester is looking at right now (the visible part of the page, where she has scrolled to),
// taken when she opens the note window. html-to-image is loaded only at that moment, so the app itself stays small.
import { zoom } from './zoom';
export async function captureView(): Promise<string | undefined> {
  try {
    const { toJpeg } = await import('html-to-image');
    const main = document.querySelector<HTMLElement>('.main');
    const wrap = main?.querySelector<HTMLElement>('.wrap');
    const top = main?.scrollTop || 0;
    // the clone would start at the top of the page, so shift the content by how far she scrolled
    const prev = wrap?.style.transform || '';
    if (wrap && top) wrap.style.transform = `translateY(${-top}px)`;
    try {
      return await toJpeg(document.body, {
        quality: 0.72, pixelRatio: 1, skipFonts: true, cacheBust: false,
        width: Math.round(innerWidth / zoom()), height: Math.round(innerHeight / zoom()), backgroundColor: getComputedStyle(document.body).backgroundColor || '#fff',
        filter: (n) => !(n instanceof HTMLElement && (n.classList.contains('modal-bg') || n.classList.contains('tour') || n.classList.contains('ai-menu') || n.classList.contains('ai-menu-bg') || n.classList.contains('ripple'))),
      });
    } finally { if (wrap) wrap.style.transform = prev; }
  } catch { return undefined; }
}
