# Opens every "new / add / receive…" window on every page and checks it shows on top, inside the screen.
# Effects forced on (glass = backdrop-filter, which traps position:fixed inside a card: Basel's "new employee" bug).
#   BASE=http://127.0.0.1:8787/ python3 scripts/modal-audit.py      (fresh site: rm -rf .wrangler/state)
import os
from playwright.sync_api import sync_playwright
B = os.environ.get('BASE', 'http://127.0.0.1:8787/')
ROUTES = ['dashboard', 'pos', 'items', 'customers', 'rx', 'suppliers', 'reports', 'cash', 'refills', 'shortages', 'insurers', 'settings', 'feedback', 'audit', 'start', 'guide']
WORDS = ['جديد', 'موظف', 'إضافة', 'أضف', 'ضيف', 'استلام', 'تبديل', 'دفعة', 'سجّل', 'مصروف', 'عرض جديد', 'استيراد', 'نشرة', 'جرد', 'ملصقات', 'طلب', 'زبون']
SKIP = ['حذف', 'إغلاق', 'سكّر', 'فكّي', 'امسح', 'خروج', 'قفل']
bad = []; seen = 0
def close_tours(pg):
    for _ in range(10):
        pg.wait_for_timeout(500)
        b = pg.locator(".tour button:has-text('إنهاء الجولة'), .tour button:has-text('خلصنا'), .tour button:has-text('تمام'), .tour button:has-text('تخطّى')")
        if not b.count(): break
        b.first.click()
with sync_playwright() as p:
    br = p.chromium.launch()
    for (w, h, touch, tag) in [(1180, 820, True, 'tablet'), (390, 844, True, 'phone'), (1366, 860, False, 'pc')]:
        if os.environ.get('ONLY', tag) != tag: continue
        pg = br.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch).new_page(); pg.on('dialog', lambda d: d.dismiss())
        pg.goto(B); pg.wait_for_timeout(3000)
        if pg.locator('input.in').count() >= 3:
            ins = pg.locator('input.in'); ins.nth(0).fill('يمام'); ins.nth(1).fill('1234'); ins.nth(2).fill('1234'); pg.check('input[type=checkbox]'); pg.click('button.btn.pri'); pg.wait_for_timeout(4000)
        else:  # second device: sign in with the owner's PIN
            pg.locator('input[type=password]').fill('1234'); pg.locator('button:has-text("دخول")').click(); pg.wait_for_timeout(16000)
        close_tours(pg)
        pg.evaluate("document.documentElement.dataset.fx='on'; document.documentElement.dataset.motion='on'")
        for r in ROUTES:
            pg.evaluate(f"location.hash='{r}'"); pg.wait_for_timeout(900); close_tours(pg)
            pg.evaluate("document.documentElement.dataset.fx='on'")
            keys = dict.fromkeys(pg.locator('.main .page-tabs button').evaluate_all('e => e.map((x) => x.dataset.tab)')) or {None: 0}
            if pg.locator('.main .more-btn').count(): keys['⋯'] = 0
            keys.pop(None, None) if len(keys) > 1 else None
            def show(k):
                if pg.locator('.modal').count(): pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
                if pg.locator('.modal').count(): pg.locator('.modal button[aria-label]').first.click(); pg.wait_for_timeout(200)
                if pg.evaluate("location.hash.split('/')[0]") != '#' + r: pg.evaluate(f"location.hash='{r}'"); pg.wait_for_timeout(600)
                if k and not pg.locator('.main .more-btn' if k == '⋯' else f'.main .page-tabs [data-tab="{k}"]').count(): pg.evaluate("location.hash='cash'"); pg.wait_for_timeout(400); pg.evaluate(f"location.hash='{r}'"); pg.wait_for_timeout(800)
                # the tab, or the menu behind ⋯ (its buttons close it, so it is opened again each time)
                if k == '⋯':
                    if not pg.locator('.main .pos-menu').count(): pg.locator('.main .more-btn').first.click(); pg.wait_for_timeout(200)
                elif k and not pg.locator(f'.main .page-tabs [data-tab="{k}"].on').count(): pg.locator(f'.main .page-tabs [data-tab="{k}"]').click(); pg.wait_for_timeout(500)
            for k in keys:
                show(k); scope = '.main .pos-menu button' if k == '⋯' else '.main button:not(.tab):not(.pos-menu button)'; n = pg.locator(scope).count()
                for i in range(n):
                    try: show(k)
                    except Exception: pass
                    b = pg.locator(scope).nth(i)
                    try:
                        if not b.is_visible(): continue
                        t = b.inner_text().strip()
                    except Exception: continue
                    if not t or any(s in t for s in SKIP) or not (t.startswith('+') or any(x in t for x in WORDS)): continue
                    try: b.scroll_into_view_if_needed(timeout=1500); b.click(timeout=1500)
                    except Exception: continue
                    pg.wait_for_timeout(700)
                    if pg.locator('.modal').count():
                        seen += 1
                        res = pg.evaluate("""() => { const m = document.querySelector('.modal'); const r = m.getBoundingClientRect();
                          const x = r.left + r.width / 2, y = r.top + Math.min(40, r.height / 2); const top = document.elementFromPoint(x, y);
                          return { inside: r.top >= -1 && r.left >= -1 && r.right <= innerWidth + 1 && r.top < innerHeight - 60, onTop: !!top && m.contains(top), parent: m.parentElement.parentElement === document.body } }""")
                        if not (res['inside'] and res['onTop'] and res['parent']): bad.append(f'{tag} #{r} "{t[:30]}" {res}'); print('✗', bad[-1], flush=True)
                        pg.keyboard.press('Escape'); pg.wait_for_timeout(400)
                        if pg.locator('.modal').count(): pg.locator('.modal button[aria-label]').first.click(); pg.wait_for_timeout(300)
                    if not pg.evaluate("location.hash").endswith(r): pg.evaluate(f"location.hash='{r}'"); pg.wait_for_timeout(700)
        pg.context.close()
    br.close()
print(f'{seen} windows opened, {len(bad)} wrong')
