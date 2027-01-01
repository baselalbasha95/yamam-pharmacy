import json, sys, os
BASE=os.environ.get('BASE','http://127.0.0.1:8090/')
LANGS=os.environ.get('LANGS','ar').split(',')
from playwright.sync_api import sync_playwright
def close_tours(pg):
    """First run shows the full tour, then the notes tour, sometimes "what's new": close them all."""
    for _ in range(8):
        pg.wait_for_timeout(700)
        b = pg.locator(".tour button:has-text('إنهاء الجولة'), .tour button:has-text('خلصنا'), .tour button:has-text('تمام'), .tour button:has-text('End tour'), .tour button:has-text('Done')")
        if not b.count(): break
        b.first.click()

ROUTES=['home','pos','cash','items','customers','rx','suppliers','reports','ai','settings','feedback','guide']
CHECK = r"""() => {
  const W = innerWidth, H = innerHeight, out = {overflow: [], covered: [], wide: []};
  const de = document.documentElement, main = document.querySelector('.main');
  if (de.scrollWidth > W + 1) out.overflow.push('document ' + de.scrollWidth);
  if (main && main.scrollWidth > main.clientWidth + 1) out.overflow.push('main ' + main.scrollWidth + '>' + main.clientWidth);
  const inScrollX = (el) => { for (let p = el.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if ((s.overflowX === 'auto' || s.overflowX === 'scroll' || s.overflowX === 'hidden') && p !== main && p !== document.body) return true; } return false; };
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const s = getComputedStyle(el); if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity === 0) continue;
    if ((r.right > W + 2 || r.left < -2) && r.bottom > 0 && r.top < H && !inScrollX(el) && !el.closest('.sheet,.shop3d,.hero3d,.ripple,.fly-dot,canvas')) out.wide.push((el.className && el.className.baseVal === undefined ? el.className : el.tagName) + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
  }
  const sel = 'button, a.btn, label.btn, input, select, textarea';
  for (const el of document.querySelectorAll(sel)) {
    const r = el.getBoundingClientRect(); if (r.width < 8 || r.height < 8) continue;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if (cx < 0 || cy < 0 || cx > W || cy > H) continue;
    const s = getComputedStyle(el); if (s.visibility === 'hidden' || +s.opacity === 0 || el.closest('[aria-hidden=true]')) continue;
    const top = document.elementFromPoint(cx, cy);
    if (el.closest('details:not([open])')) continue; // hidden inside a closed <details>
    const layer = top && top.closest('.topbar,.bottom,.modal-bg,.ai-menu-bg,.modal,.tour');
    if (layer && !layer.contains(el)) continue; // page content scrolled under the sticky bars, or behind an open window: expected
    if (top && top !== el && !el.contains(top) && !top.contains(el) && !top.closest('label')?.contains(el)) {
      const who = (top.closest('.fab,.cartbar,.topbar,.bottom,.callbar,.aipanel,.modal,.tour,.sheet,.store-bar,.modal-foot') || top);
      out.covered.push(((el.textContent || el.getAttribute('aria-label') || el.placeholder || el.tagName) + '').trim().slice(0, 24) + ' ⟵ ' + (who.className || who.tagName).toString().slice(0, 30));
    }
  }
  out.wide = [...new Set(out.wide)].slice(0, 6); out.covered = [...new Set(out.covered)].slice(0, 8);
  return out;
}"""
errs=[]; report=[]
OPENERS={'items':['صنف جديد'],'customers':['زبون جديد'],'suppliers':['مورد جديد','استلام بضاعة','تبديل جديد'],'rx':['وصفة جديدة'],'cash':['مصروف من الصندوق','افتح الصندوق'],'settings':['موظف جديد'],'home':['كيف تبلّشي']}
def login(m):
    m.goto(BASE); m.wait_for_timeout(3500)
    if m.locator("input.in").count()>=3:
        ins=m.locator("input.in"); ins.nth(0).fill("يمام"); ins.nth(1).fill("1234"); ins.nth(2).fill("1234"); m.check("input[type=checkbox]"); m.click("button.btn.pri"); m.wait_for_timeout(1500)
    elif m.locator('[data-tour="cloud-login"]').count():   # a new device on a site that already has the pharmacy
        m.locator('[data-tour="cloud-login"] button:has-text("يمام")').first.click(); m.locator('input[type=password]').fill('1234'); m.locator('button:has-text("دخول")').click(); m.wait_for_timeout(15000)
    close_tours(m)
def check(m,label):
    m.evaluate("document.documentElement.dataset.fx='on';document.documentElement.dataset.motion='on'")
    m.wait_for_timeout(250)
    r=m.evaluate(CHECK)
    bad={k:v for k,v in r.items() if v}
    if bad: report.append((label,bad)); print(label, json.dumps(bad,ensure_ascii=False), flush=True)
with sync_playwright() as p:
    b=p.chromium.launch()
    SIZES=[(390,844,'ph','dark',True),(360,740,'ph-s','light',True),(820,1180,'tab','light',True),(1366,860,'pc','light',False),(1366,860,'pc-d','dark',False),(1024,700,'lap','light',False)]
    if 'en' in LANGS: SIZES=[(390,844,'ph-en','light',True),(1366,860,'pc-en','light',False)]
    ONLY=os.environ.get('ONLY')
    if ONLY: SIZES=[x for x in SIZES if x[2] in ONLY.split(',')]
    for vw,vh,tag,scheme,touch in SIZES:
        print('== size', tag, flush=True)
        ctx=b.new_context(viewport={'width':vw,'height':vh},color_scheme=scheme,has_touch=touch,is_mobile=touch and vw<500,device_scale_factor=1)
        m=ctx.new_page(); m.on("pageerror",lambda e,t=tag:errs.append(t+": "+str(e)))
        login(m)
        if 'en' in LANGS:
            m.evaluate("location.hash='settings'"); m.wait_for_timeout(800); close_tours(m); m.click('.page-tabs [data-tab="pharmacy"]'); m.wait_for_timeout(300)
            m.locator('select:has(option[value=en])').first.select_option('en'); m.wait_for_timeout(300)
            m.locator('button:has-text("حفظ")').first.click(); m.wait_for_timeout(1500); close_tours(m)
        for r in ROUTES:
            m.evaluate(f"location.hash='{r}'"); m.wait_for_timeout(500); check(m,f"{tag}/{r}")
            m.evaluate("(document.querySelector('.main')||document.scrollingElement).scrollTo(0,99999)"); m.wait_for_timeout(350); check(m,f"{tag}/{r}/bottom")
            if tag in ('ph','pc'): m.screenshot(path=f"/tmp/au-{tag}-{r}.jpg",type="jpeg",quality=45)
            # every tab of the page
            m.evaluate("(document.querySelector('.main')||document.scrollingElement).scrollTo(0,0)")
            tabs=m.locator('.main .tabs button')
            for i in range(tabs.count()):
                try:
                    t=tabs.nth(i)
                    if not t.count(): break
                    name=t.inner_text(timeout=3000).strip()[:14]; t.click(timeout=3000); m.wait_for_timeout(450); check(m,f"{tag}/{r}/tab:{name}")
                    if tag in ('ph',): m.screenshot(path=f"/tmp/au-{tag}-{r}-t{i}.jpg",type="jpeg",quality=40)
                except Exception as e: errs.append(f"{tag}/{r} tab {i}: {str(e)[:80]}")
            # the "⋯" menu, and a row open beside the list
            if m.locator('.main .more-btn').count(): m.locator('.main .more-btn').first.click(); m.wait_for_timeout(300); check(m,f"{tag}/{r}/more"); m.keyboard.press('Escape'); m.wait_for_timeout(200)
            if m.locator('.main .page-tabs button').count(): m.locator('.main .page-tabs button').first.click(); m.wait_for_timeout(400)
            if r!='pos' and m.locator('.main tr.click').count(): m.locator('.main tr.click').first.click(); m.wait_for_timeout(500); check(m,f"{tag}/{r}/open-row"); m.locator('.modal button[aria-label]').first.click(); m.wait_for_timeout(300)
            # the page's "new …" windows
            for lab in OPENERS.get(r,[]):
                bt=m.locator(f".main button:has-text('{lab}')")
                if not bt.count(): continue
                try:
                    bt.first.click(); m.wait_for_timeout(600); check(m,f"{tag}/{r}/modal:{lab}")
                    if tag in ('ph','pc'): m.screenshot(path=f"/tmp/au-{tag}-{r}-{lab[:6]}.jpg",type="jpeg",quality=40)
                    m.keyboard.press('Escape'); m.wait_for_timeout(300)
                    x=m.locator('.modal .modal-x, .modal button[aria-label="سكّر"], .modal button[aria-label="Close"]')
                    if m.locator('.modal').count() and x.count(): x.first.click(); m.wait_for_timeout(300)
                    if m.locator('.modal').count(): m.evaluate("location.hash='home'"); m.wait_for_timeout(300); m.evaluate(f"location.hash='{r}'"); m.wait_for_timeout(400)
                except Exception as e: errs.append(f"{tag}/{r} open {lab}: {str(e)[:80]}")
        # floating AI + call bar on top of the home page
        m.evaluate("location.hash='home'"); m.wait_for_timeout(500)
        if m.locator(".ai-fab").count():
            m.click(".ai-fab"); m.wait_for_timeout(400); check(m,f"{tag}/aipanel")
            if tag in ('ph','pc'): m.screenshot(path=f"/tmp/au-{tag}-aipanel.jpg",type="jpeg",quality=45)
        ctx.close()
    b.close()
print("errors",errs, flush=True)
