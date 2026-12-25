#!/usr/bin/env python3
"""v0.41: the looks. Static checks on any served build with sample data (npm run build:demo; npx vite preview --port 8941):
   BASE=http://127.0.0.1:8941/ python3 scripts/looks-test.py [classic|color|shop|night …]   (one look per process runs side by side)
For each look: chosen from the menu, kept after a reload, on this device only, text contrast and overflow on every page
(tablet and phone), a sale, a window, printing stays black on white, and back to the base look."""
import os, sys
from playwright.sync_api import sync_playwright
B = os.environ.get('BASE', 'http://127.0.0.1:8941/'); bad = []; SHOTS = os.environ.get('SHOTS')
GET = "([t, k]) => new Promise((ok) => { const o = indexedDB.open('pharmacy'); o.onsuccess = () => { const d = o.result, q = d.transaction(t).objectStore(t).get(k); q.onsuccess = () => { d.close(); ok(q.result?.value || {}); }; }; })"
AUDIT = r"""() => {
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); const memo = {};
  const rgba = (c) => memo[c] ||= (() => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; })();
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const lum = (c) => { const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const stops = (img) => (img.match(/(?:rgba?|color|oklab|oklch)\([^()]*\)/g) || []).map(rgba);
  // every background an element's text can lie on: its own and its parents' colours and gradient stops, composited
  const backs = (el) => { const cs = getComputedStyle(el), own = rgba(cs.backgroundColor), g = /gradient/.test(cs.backgroundImage) ? stops(cs.backgroundImage) : [];
    if (own[3] > .995 && !g.length) return [own]; const under = own[3] > .995 ? [own] : (el.parentElement ? backs(el.parentElement) : [[255, 255, 255, 1]]).map((b) => over(own, b));
    if (!g.length) return under; const all = under.flatMap((u) => g.map((s) => over(s, u))); return all.sort((a, b) => lum(a) - lum(b)).filter((_, i, l) => i === 0 || i === l.length - 1); };
  const out = [], W = innerWidth, m = document.querySelector('.main'); let n = 0;
  if (document.documentElement.scrollWidth > W + 1 || (m && m.scrollWidth > m.clientWidth + 1)) out.push('page wider than the screen');
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) { const t = w.currentNode.data.trim(), el = w.currentNode.parentElement; if (!t || !el || el.closest('svg,script,style,option,[aria-hidden=true],.ai-mark,.shop-pin,:disabled')) continue;
    const r = el.getBoundingClientRect(); if (!r.width || !r.height || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const cs = getComputedStyle(el), px = parseFloat(cs.fontSize), big = px >= 24 || (px >= 18.5 && +cs.fontWeight >= 700); let op = 1; for (let e = el; e; e = e.parentElement) op *= +getComputedStyle(e).opacity;
    if (op < .99 && el.closest('.rv,.done,[hidden]')) continue; const fg = rgba(cs.color); fg[3];
    const low = Math.min(...backs(el).map((b) => ratio(over([fg[0], fg[1], fg[2], fg[3] * op], b), b))); n++;
    if (low < (big ? 3 : 4.5) - .05) out.push(`${low.toFixed(2)} "${t.slice(0, 26)}" ${el.className || el.tagName}/${el.parentElement.className}`.slice(0, 110));
    if (r.right > W + 2 && !el.closest('.tabs,.held-list,.table-wrap,.tour')) out.push('off screen: ' + t.slice(0, 30)); }
  return { n, out: [...new Set(out)] };
}"""
def check(look, n, ok, info=''):
    print('OK  ' if ok else 'FAIL', look, n, '' if ok else str(info)[:1500], flush=True)
    if not ok: bad.append(f'{look} {n}')
def close_tours(pg, quiet=3):
    q = 0
    while q < quiet:
        pg.wait_for_timeout(200); q += 1; b = pg.locator(".tour button:has-text('إنهاء الجولة'), .tour button:has-text('خلصنا'), .tour button:has-text('تمام'), .tour button:has-text('تخطّى')")
        if b.count(): b.first.click(); q = 0
ROUTES = ['home', 'pos', 'items', 'customers', 'rx', 'cash', 'suppliers', 'reports', 'ai', 'settings', 'guide']
with sync_playwright() as p:
    br = p.chromium.launch()
    for look in sys.argv[1:] or ['classic', 'color', 'shop', 'night']:
        c = lambda n, ok, info='': check(look, n, ok, info); errs = []
        ctx = br.new_context(viewport={'width': 1180, 'height': 820}, locale='ar', timezone_id='Asia/Damascus'); a = ctx.new_page(); a.set_default_timeout(9000)
        a.on('pageerror', lambda e: errs.append(str(e))); a.on('dialog', lambda d: d.accept()); a.on('response', lambda r: errs.append(f'{r.status} {r.url}') if r.status >= 400 and '/api/' not in r.url else None)
        a.goto(B); a.wait_for_timeout(2200); ins = a.locator('input.in')
        for i, v in enumerate(('يمام', '1234', '1234')): ins.nth(i).fill(v)
        a.check('input[type=checkbox]'); a.click('button.btn.pri'); a.wait_for_timeout(1000); close_tours(a, 5)
        ds = lambda k: a.evaluate(f'document.documentElement.dataset.{k}')
        def audit():  # the base look's colours have their own check (design-check.py): here only what falls off the screen
            x = a.evaluate(AUDIT); return x if look != 'classic' else {**x, 'out': [o for o in x['out'] if 'screen' in o]}
        c('starts with the base look', ds('look') == 'classic' and ds('theme') == 'green', (ds('look'), ds('theme')))
        c('nothing of the looks is downloaded before one is chosen', not a.evaluate("performance.getEntriesByType('resource').some((r) => /\\/looks\\/|(?:color|shop|night|base)-[\\w-]+\\.css/.test(r.name) && !/Shop3D/.test(r.name))"))
        if look != 'classic':
            a.click('[data-tour="topbar-menu"]'); a.locator(f'.top-menu [data-look-k="{look}"]').click(); a.wait_for_function(f"document.documentElement.dataset.look === '{look}'"); a.wait_for_timeout(900)
            c('chosen from the menu, at once', ds('theme') == 'look' and ds('scheme') == ('dark' if look == 'night' else 'light') and not a.locator('.top-menu-colors').count()); a.locator('.top-menu-bg').click()
            c('kept on this device, not shared', a.evaluate(GET, ['settings', 'app']).get('look') == look and 'look' not in a.evaluate(GET, ['shared', 'app']))
            a.reload(); a.wait_for_timeout(1500)
            close_tours(a); a.click('[data-tour="topbar-menu"]'); a.locator('.top-menu button:text-is("قفل")').click(); a.wait_for_timeout(600)
            c('the lock screen has it too', ds('look') == look); x = a.evaluate(AUDIT); c('lock screen contrast', not x['out'], x['out']); a.locator('input[type=password]').first.fill('1234'); a.locator('button:has-text("دخول")').first.click(); a.wait_for_timeout(1000)
            close_tours(a); c('still there after a reload', ds('look') == look)
        for size in ((1180, 820), (390, 844)):
            a.set_viewport_size({'width': size[0], 'height': size[1]}); found = {}
            for r in ROUTES:
                a.evaluate(f"location.hash='{r}'"); a.wait_for_timeout(450)
                if r == 'pos' and not a.locator('.cart-line').count():
                    for k in (0, 0, 1, 2): a.locator('.prod').nth(k).click()
                    a.locator('.pay-q button').nth(1).click(); a.wait_for_timeout(300)
                a.wait_for_timeout(350); x = audit()
                if x['out']: found[r] = x['out'][:6]
                if SHOTS: a.screenshot(path=f'{SHOTS}/{look}-{r}-{size[0]}.png')
            c(f'{size[0]}px: text readable and nothing off the screen on {len(ROUTES)} pages', not found, '\n   '.join([''] + [f'{k}: {v}' for k, v in found.items()]))
        a.set_viewport_size({'width': 1180, 'height': 820}); a.evaluate("location.hash='pos'"); a.wait_for_timeout(500)
        c('the tile shows how many are on the invoice', a.locator('.prod[data-in="2"]').count() == 1)
        if look != 'classic': c('packs load and carry the names', a.evaluate("[...document.querySelectorAll('.prod .pack')].slice(0, 6).every((e) => e.querySelector('img').naturalWidth > 0 && e.querySelector('text')?.textContent)"))
        a.locator('#cart button:text-is("إتمام البيع")').click(); a.wait_for_timeout(900)
        c('a sale goes through', a.locator('.modal').count() == 1); x = audit(); c('the receipt window is readable', not x['out'], x['out'])
        a.emulate_media(media='print'); pr = a.evaluate("(() => { const m = document.querySelector('.receipt') || document.querySelector('.modal'), s = getComputedStyle(m); return [s.color, s.backgroundColor, getComputedStyle(document.body).backgroundColor, getComputedStyle(document.body).backgroundImage]; })()")
        c('it prints dark on white', pr[2] in ('rgb(255, 255, 255)', 'rgba(0, 0, 0, 0)') and pr[3] == 'none' and sum(int(v) for v in pr[0][4:-1].split(',')[:3]) < 120, pr); a.emulate_media(media='screen'); a.keyboard.press('Escape'); a.wait_for_timeout(300)
        if look != 'classic':
            a.evaluate("location.hash='settings'"); a.wait_for_timeout(700); close_tours(a); a.locator('[data-tour="settings-looks"] [data-look-k="classic"]').click(); a.wait_for_timeout(1000)
            c('back to the base look with its colour', ds('look') == 'classic' and ds('theme') == 'green' and not a.evaluate("document.documentElement.classList.contains('lk')"))
            c('nothing left to save', a.locator('[data-tour="settings-save"]').count() == 0)
        c('no page errors', not errs, errs); ctx.close()
    br.close()
print('all passed' if not bad else f'{len(bad)} failed: {bad}'); raise SystemExit(bool(bad))
