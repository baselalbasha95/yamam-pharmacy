# Selling by the strip in the browser: item window, sell page, stock, return, count, invoice kept on reload.
#   BASE=http://127.0.0.1:8787/ SHOTS=/tmp/x python3 scripts/strips-test.py      (wrangler dev, fresh state)
import os, time
from playwright.sync_api import sync_playwright
B = os.environ.get('BASE', 'http://127.0.0.1:8787/'); SHOTS = os.environ.get('SHOTS')
READ = """(s) => new Promise((res) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const q = r.result.transaction(s).objectStore(s).getAll(); q.onsuccess = () => { res(q.result); r.result.close(); }; }; })"""
PUT = """(d) => new Promise((res) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const t = r.result.transaction(Object.keys(d), 'readwrite'); for (const [s, rows] of Object.entries(d)) for (const x of rows) t.objectStore(s).put({ ...x, updatedAt: Date.now(), _dirty: 1 }); t.oncomplete = () => { r.result.close(); res(1); }; }; })"""
ok = []; bad = []; now = int(time.time() * 1000)
def check(name, cond, info=''): (ok if cond else bad).append(name); print(('✓ ' if cond else '✗ ') + name, '' if cond else str(info)[:400], flush=True)
def close_tours(pg):
    for _ in range(10):
        pg.wait_for_timeout(300); b = pg.locator(".tour button:has-text('إنهاء الجولة'), .tour button:has-text('خلصنا'), .tour button:has-text('تمام'), .tour button:has-text('تخطّى')")
        if not b.count(): break
        b.first.click()
M = [('s', 'شرائطول', 10000, 3), ('b', 'علبينول', 500, 0)]
SEED = {'items': [{'id': i, 'name': n, 'price': p, 'minStock': 1, 'rx': False, 'notDrug': True, 'barcode': '62' + i * 5, 'createdAt': now} for i, n, p, _ in M],
        'batches': [{'id': i + '1', 'itemId': i, 'qty': q or 5, 'expiry': '2029-01-01', 'cost': 6000, 'createdAt': now} for i, _, _, q in M], 'moves': [{'id': 'm' + i, 'at': now, 'batchId': i + '1', 'itemId': i, 'delta': q or 5, 'ref': 'opening'} for i, _, _, q in M]}
with sync_playwright() as p:
    pg = p.chromium.launch().new_context(viewport={'width': 1366, 'height': 900}, timezone_id='Asia/Damascus').new_page(); pg.set_default_timeout(8000); errs = []; asked = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: (asked.append(d.message), d.accept()))
    rows = lambda s: pg.evaluate(READ, s); stock = lambda: next(b['qty'] for b in rows('batches') if b['id'] == 's1'); last = lambda: max(rows('sales'), key=lambda s: s['at'])
    def nav(h): pg.evaluate("location.hash='home'"); pg.wait_for_timeout(200); pg.evaluate(f"location.hash='{h}'"); pg.wait_for_timeout(600); close_tours(pg)
    def shot(n):
        if SHOTS:
            for w in (1366, 390): pg.set_viewport_size({'width': w, 'height': 900}); pg.wait_for_timeout(400); w == 390 and pg.locator('.cart-line').count() and pg.evaluate("document.querySelector('#cart').scrollIntoView()"); pg.screenshot(path=f'{SHOTS}/{n}-{w}.png')
            pg.set_viewport_size({'width': 1366, 'height': 900})
    cart = pg.locator('#cart'); line = lambda: cart.locator('.cart-line').first.inner_text().replace('\n', ' ')
    def sell(): pg.click('#cart button:text-is("إتمام البيع")'); pg.wait_for_timeout(900)
    def close(): pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    def start():
        pg.reload(); pg.wait_for_timeout(1500)
        if pg.locator('button:text-is("OK")').count(): pg.keyboard.type('1234'); pg.keyboard.press('Enter')
        pg.wait_for_timeout(2000); close_tours(pg); pg.wait_for_timeout(700); close_tours(pg)
    pg.goto(B); pg.wait_for_timeout(2500); ins = pg.locator('input.in'); ins.nth(0).fill('يمام'); ins.nth(1).fill('1234'); ins.nth(2).fill('1234'); pg.click('button.btn.pri'); close_tours(pg); pg.wait_for_timeout(1200)
    pg.evaluate(PUT, SEED); start()
    # the item window
    nav('items'); pg.locator('td b:has-text("شرائطول")').first.click(); pg.wait_for_timeout(700); box = pg.locator('[data-tour="item-parts"]'); box.locator('input[type=checkbox]').check(); f = box.locator('input:not([type=checkbox])'); f.nth(0).fill('3'); pg.wait_for_timeout(200)
    check('the strip price is worked out', f.nth(1).input_value().replace(',', '') == '3333', f.nth(1).input_value()); f.nth(1).fill('3500'); pg.wait_for_timeout(200); box.scroll_into_view_if_needed(); shot('item'); pg.click('.modal button:text-is("حفظ")'); pg.wait_for_timeout(600)
    it = next(i for i in rows('items') if i['id'] == 's'); check('saved with the typed price', it['parts'] == 3 and abs(it['partRatio'] - 1.05) < 1e-9, it)
    # one strip
    nav('pos'); pg.locator('[data-tour="pos-strip"]').click(); pg.wait_for_timeout(500); check('one strip on the invoice', '3,500' in line() and '1 ظرف' in line(), line()); check('only the split medicine offers strips', pg.locator('[data-tour="pos-strip"]').count() == 1)
    shot('strip'); start(); nav('pos'); check('the invoice keeps the strip after a reload', '3,500' in line(), line())
    sell(); s = last(); t = pg.locator('.modal').inner_text(); check('sold: 3500 taken, one third of a box gone', s['total'] == 3500 and abs(stock() - 8 / 3) < 1e-5 and s['lines'][0]['part'] == {'k': 1, 'n': 3, 'name': 'strip'}, (s, stock())); check('the receipt says a strip', '1 ظرف' in t, t); check('cost of a third', abs(s['lines'][0]['cost'] * s['lines'][0]['qty'] - 2000) < 1, s['lines']); close()
    t = pg.locator('.prod:has-text("شرائطول")').inner_text().replace('\n', ' '); check('stock shows boxes and strips', '2 و 2 ظرف' in ' '.join(t.split()), t)
    # switch the unit; seven strips = two boxes and one strip; then more than there is
    pg.locator('.prod:has-text("شرائطول")').first.click(); pg.wait_for_timeout(300); check('a tap adds a box', '10,000' in line(), line())
    pg.click('[data-tour="pos-unit"] button:has-text("ظرف")'); pg.wait_for_timeout(200); check('box → strip', '3,500' in line(), line()); cart.locator('.qty input').fill('7'); pg.wait_for_timeout(300); check('7 strips = 2 boxes + 1', '23,500' in line() and '2 و 1 ظرف' in ' '.join(line().split()), line()); shot('seven')
    cart.locator('.qty input').fill('9'); pg.wait_for_timeout(300); check('more than in stock is said', 'أكتر' in line() or 'المتوفر' in line() or 'المخزون' in line(), line()); cart.locator('.qty input').fill('8'); pg.wait_for_timeout(300); t = line(); check('exactly what is there is fine', 'أكتر' not in t, t)
    sell(); check('sold to the last strip: stock is exactly 0', stock() == 0 and last()['total'] == 27000, (stock(), last()['total'])); pg.click('.modal button:text-is("مرتجع")'); pg.wait_for_timeout(900); check('a return brings back the strips', abs(stock() - 8 / 3) < 1e-5, stock()); close()
    # count: boxes and strips
    nav('items'); pg.click('.page-tabs [data-tab="count"]'); pg.wait_for_timeout(400); pg.click('button:text-is("ابدأ جرد")'); pg.wait_for_timeout(500); pg.locator('tr:has-text("شرائطول")').click(); pg.wait_for_timeout(300); q = pg.locator('.alert input'); q.nth(0).fill('1'); q.nth(1).fill('2'); shot('count'); pg.click('.alert button:has-text("سجّل")'); pg.wait_for_timeout(300)
    t = ' '.join(pg.locator('tr:has-text("شرائطول")').inner_text().split()); check('count: 1 box 2 strips, one box short', '1 و 2 ظرف' in t and '-1' in t, t); pg.click('button:has-text("طبّق الفروقات")'); pg.wait_for_timeout(800); check('applied', abs(stock() - 5 / 3) < 1e-5, stock())
    moves = sum(m['delta'] for m in rows('moves') if m['itemId'] == 's'); check('the log adds up to the stock', abs(moves - stock()) < 1e-4, (moves, stock()))
    for h in ('home', 'reports', 'items', 'suppliers', 'rx', 'cash', 'shop'): nav(h); t = pg.locator('.main').inner_text(); check(f'no long fractions on {h}', not __import__('re').search(r'\d\.\d{3,}', t), __import__('re').findall(r'.{20}\d\.\d{3,}', t))
    check('no page errors', not errs, errs)
print(f'{len(ok)} ok, {len(bad)} bad: {bad}')
