import { zoom } from './zoom';
// Phones: track the visible height (it shrinks when the keyboard opens) so sheets and buttons stay above the keyboard,
// and mark <body class="kb"> while the keyboard is up so the bottom bar and floating buttons get out of the way.
export function watchViewport() {
  const vv = window.visualViewport;
  if (!vv) return;
  const apply = () => {
    document.documentElement.style.setProperty('--vvh', `${vv.height / zoom()}px`);
    const kb = vv.height < window.innerHeight * 0.78 && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
    document.body.classList.toggle('kb', kb);
  };
  vv.addEventListener('resize', apply);
  vv.addEventListener('scroll', apply);
  window.addEventListener('focusin', () => setTimeout(apply, 300));
  window.addEventListener('focusout', () => setTimeout(apply, 300));
  apply();
}
