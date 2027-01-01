#!/usr/bin/env python3
"""v0.40.1: the app colour belongs to the device, the customer page has its own. On a FRESH site:
   BASE=http://127.0.0.1:8787/ python3 scripts/colour-test.py"""
import os
from playwright.sync_api import sync_playwright
B = os.environ.get('BASE', 'http://127.0.0.1:8787/'); bad = []; errs = []
READ = "([t, k]) => new Promise((ok) => { const o = indexedDB.open('pharmacy'); o.onsuccess = () => { const d = o.result, q = d.transaction(t).objectStore(t).get(k); q.onsuccess = () => { d.close(); ok(q.result?.value || null); }; }; })"
OLD = "() => new Promise((ok) => { const o = indexedDB.open('pharmacy'); o.onsuccess = () => { const d = o.result, x = d.transaction(['shared', 'settings'], 'readwrite'); x.objectStore('shared').put({ key: 'app', value: { theme: 'rose' }, updatedAt: Date.now(), _dirty: 1 }); x.oncomplete = () => { d.close(); ok(); }; }; })"
def check(n, ok, info=''):
    print('OK  ' if ok else 'FAIL', n, '' if ok else str(info)[:300], flush=True)
    if not ok: bad.append(n)
def close_tours(pg):
    quiet = 0
    while quiet < 5:  # a second tour can open a moment after the first one closes
        pg.wait_for_timeout(300); quiet += 1; b = pg.locator(".tour button:has-text('إنهاء الجولة'), .tour button:has-text('خلصنا'), .tour button:has-text('تمام'), .tour button:has-text('تخطّى')")
        if b.count(): b.first.click(); quiet = 0
theme = lambda pg: pg.evaluate("document.documentElement.dataset.theme")
with sync_playwright() as p:
    br = p.chromium.launch()
    def device():
        pg = br.new_context(viewport={'width': 1180, 'height': 820}, locale='ar').new_page(); pg.set_default_timeout(9000)
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept()); pg.goto(B); pg.wait_for_timeout(2500); return pg
    def pin(pg):
        if pg.locator('input[type=password]').count(): pg.locator('input[type=password]').first.fill('1234'); pg.locator('button:has-text("دخول")').first.click(); pg.wait_for_timeout(1500)
        close_tours(pg)
    def pick(pg, name): close_tours(pg); pg.click('[data-tour="topbar-menu"]'); pg.locator(f'.top-menu-colors button[aria-label="{name}"]').click(); pg.wait_for_timeout(700); pg.mouse.click(300, 700); pg.wait_for_timeout(200)
    a = device(); ins = a.locator('input.in'); ins.nth(0).fill('يمام'); ins.nth(1).fill('1234'); ins.nth(2).fill('1234'); a.click('button.btn.pri'); close_tours(a); a.wait_for_timeout(1500)
    # an older version left a shared colour behind
    a.evaluate(OLD); a.reload(); a.wait_for_timeout(1800); pin(a)
    check('the old shared colour is where the device starts', theme(a) == 'rose', theme(a))
    a.wait_for_timeout(12000)
    b = device(); b.wait_for_timeout(1500); u = b.locator('button:has-text("يمام"), select')
    if u.count() and u.first.evaluate('e => e.tagName') == 'BUTTON': u.first.click(); b.wait_for_timeout(300)
    pin(b); b.wait_for_timeout(9000); close_tours(b)
    check('a second device starts with it too', theme(b) == 'rose', (theme(b), b.locator('body').inner_text()[:200]))
    pick(a, 'أزرق'); check('device one: blue at once', theme(a) == 'blue')
    sh = a.evaluate(READ, ['shared', 'app']); check('the choice is not in the shared settings', sh.get('theme') == 'rose', sh.get('theme'))
    check('it is on this device', a.evaluate(READ, ['settings', 'app']).get('theme') == 'blue')
    pick(b, 'كحلي')
    # the customer page's own colour
    a.evaluate("location.hash='settings'"); a.wait_for_timeout(700); close_tours(a); a.click('.page-tabs [data-tab="store"]'); a.wait_for_timeout(300)
    sw = a.locator('[data-tour="settings-store-colour"]'); check('the customer page kept the old colour', sw.locator('[aria-checked=true]').inner_text() == 'زهري')
    sw.locator('button:has-text("بنفسجي")').click(); check('choosing it leaves the app alone', theme(a) == 'blue', theme(a))
    a.click('[data-tour="settings-save"] button:has-text("حفظ")'); a.wait_for_timeout(1500)
    sh = a.evaluate(READ, ['shared', 'app']); check('saved for the customer page', sh['store'].get('theme') == 'violet', sh['store'].get('theme'))
    a.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); a.wait_for_timeout(9000)
    for pg, want in ((a, 'blue'), (b, 'navy')):
        pg.evaluate("location.hash='home'"); pg.reload(); pg.wait_for_timeout(1800); pin(pg); pg.wait_for_timeout(6000); check(f'after a reload and a sync: {want}', theme(pg) == want, theme(pg))
    check('the customer page colour reached the other device', b.evaluate(READ, ['shared', 'app'])['store'].get('theme') == 'violet')
    c = br.new_page(); c.goto(B + 'store'); c.wait_for_timeout(3000); check('the customer page is violet', theme(c) == 'violet', theme(c))
    check('no page errors', not errs, errs); br.close()
print('all passed' if not bad else f'{len(bad)} failed: {bad}'); raise SystemExit(bool(bad))
