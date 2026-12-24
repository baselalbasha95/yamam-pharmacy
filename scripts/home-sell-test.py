#!/usr/bin/env python3
"""v0.40: the calmer home and selling pages. On a FRESH site (wrangler dev, clean state, stand-in GitHub):
   BASE=http://127.0.0.1:8787/ python3 scripts/home-sell-test.py
Held invoices, the amount-given buttons, "same as last time", one search for everything, the to-do list, the short menu."""
import os, sys, re, time
from playwright.sync_api import sync_playwright
B = os.environ.get('BASE', 'http://127.0.0.1:8787/'); SHOTS = os.environ.get('SHOTS'); bad = []; errs = []
READ = "(t) => new Promise((ok) => { const o = indexedDB.open('pharmacy'); o.onsuccess = () => { const d = o.result, q = d.transaction(t).objectStore(t).getAll(); q.onsuccess = () => { d.close(); ok(q.result); }; }; })"
PUT = "([t, l]) => new Promise((ok) => { const o = indexedDB.open('pharmacy'); o.onsuccess = () => { const d = o.result, x = d.transaction(t, 'readwrite'); l.forEach((r) => x.objectStore(t).put(r)); x.oncomplete = () => { d.close(); ok(); }; }; })"
def check(name, ok, info=''):
    print('OK  ' if ok else 'FAIL', name, '' if ok else str(info)[:500], flush=True)
    if not ok: bad.append(name)
def close_tours(pg):
    for _ in range(10):
        pg.wait_for_timeout(250); b = pg.locator(".tour button:has-text('إنهاء الجولة'), .tour button:has-text('خلصنا'), .tour button:has-text('تمام'), .tour button:has-text('تخطّى')")
        if not b.count(): break
        b.first.click()
NOW = int(time.time() * 1000); S = {'updatedAt': NOW, '_dirty': 0}
def item(i, name, price, **k): return {'id': i, 'name': name, 'price': price, 'minStock': 2, 'unit': 'علبة', 'rx': False, 'createdAt': 1, 'generic': '', **k, **S}
with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={'width': 1180, 'height': 820}, locale='ar', timezone_id='Asia/Damascus'); a = ctx.new_page(); a.set_default_timeout(8000)
    say = {'yes': True}; asked = []
    a.on('pageerror', lambda e: errs.append(str(e))); a.on('dialog', lambda d: (asked.append(d.message), d.accept() if say['yes'] else d.dismiss()))
    a.goto(B); a.wait_for_timeout(2500); ins = a.locator('input.in'); ins.nth(0).fill('يمام'); ins.nth(1).fill('1234'); ins.nth(2).fill('1234'); a.click('button.btn.pri'); close_tours(a); a.wait_for_timeout(1000)
    rows = lambda t: a.evaluate(READ, t)
    def nav(r): a.evaluate(f"location.hash='{r}'"); a.wait_for_timeout(500); close_tours(a)
    def shot(n):
        if SHOTS: a.wait_for_timeout(400); a.screenshot(path=f'{SHOTS}/hs-{n}.png')
    a.evaluate(PUT, ['items', [item('one', 'واحدول', 2550, barcode='6210000000011'), item('two', 'اتنينول', 1000), item('three', 'تلاتينول', 500), item('few', 'قليلول', 700)]])
    a.evaluate(PUT, ['batches', [{'id': 'b' + i, 'itemId': i, 'qty': q, 'expiry': '2099-01-01', 'cost': 100, 'createdAt': 1, **S} for i, q in (('one', 50), ('two', 50), ('three', 50), ('few', 1))]])
    a.evaluate(PUT, ['customers', [{'id': 'sam', 'name': 'أم سامر', 'phone': '0944123456', 'balance': 0, 'createdAt': 1, **S}]])
    a.reload(); a.wait_for_timeout(2000)
    if a.locator('input[type=password]').count(): a.locator('input[type=password]').fill('1234'); a.locator('button:has-text("دخول")').click(); a.wait_for_timeout(1500)
    close_tours(a); cart = a.locator('#cart'); held = a.locator('[data-held]')
    def look(n): a.fill('[data-tour="pos-search"] input', n); a.wait_for_timeout(350); return a.locator('.prod', has_text=n).first
    def add(n): look(n).click(); a.wait_for_timeout(200)
    total = lambda: int(re.sub(r'\D', '', cart.locator('.total').inner_text()) or 0)
    lines = lambda: [x.split('\n')[0] for x in cart.locator('.cl-name').all_inner_texts()]
    def done(): cart.locator('button:text-is("إتمام البيع")').click(); a.wait_for_timeout(900); a.keyboard.press('Escape'); a.wait_for_timeout(300); return max(rows('sales'), key=lambda s: s['at'])
    # ---- the menu
    side = a.locator('.side .nav'); check('the side menu has 7 rows and the assistant', side.count() == 8, side.all_inner_texts())
    a.wait_for_timeout(1200); close_tours(a); a.click('.side [data-tour="nav-more"]'); a.wait_for_timeout(400); t = a.locator('.modal').inner_text(); check('the other pages are behind More', all(x in t for x in ('الموردين', 'التقارير', '3D', 'الإعدادات', 'المساعدة')), t)
    a.click('.modal [data-tour="nav-reports"]'); a.wait_for_timeout(500); check('and open from there', a.evaluate('location.hash') == '#reports')
    # ---- to-do list
    nav('home'); td = a.locator('[data-tour="home-todo"]'); t = td.inner_text(); check('the closed drawer is the first job', td.locator('.todo-r').first.get_attribute('data-job') == 'cash', t)
    check('the details are folded', not a.locator('.home-details').is_visible()); shot('home')
    td.locator('[data-job="cash"] button').click(); a.wait_for_timeout(500); check('its button opens the cash page', a.evaluate('location.hash') == '#cash')
    a.locator('.main input.in').first.fill('5000'); a.locator('.main button:has-text("افتح الصندوق")').last.click(); a.wait_for_timeout(700); nav('home'); a.wait_for_timeout(2500)
    check('once open it is crossed out with the time', td.locator('.todo-r.done[data-job="cash"]').count() == 1 and re.search(r'\d:\d\d', td.locator('[data-job="cash"]').inner_text()), td.inner_text())
    a.click('.home-more'); a.wait_for_timeout(300); check('details open', a.locator('.home-details').is_visible()); a.click('.home-more')
    # ---- selling: amount given
    nav('pos'); check('no floating buttons on the sell page', a.locator('.fab').count() == 0); add('واحدول')
    q = cart.locator('[data-tour="pos-paid"] button'); check('the likely amounts are offered', [x.replace(',', '') for x in q.all_inner_texts()] == ['بالزبط', '2600', '3000', '5000', 'غيرو'], q.all_inner_texts())
    q.nth(2).click(); a.wait_for_timeout(200); check('3,000 for 2,550: give back 450', '450' in cart.locator('[data-tour="pos-change"]').inner_text()); shot('pos')
    add('اتنينول'); check('the smaller amount is dropped when the total passes it', cart.locator('[data-tour="pos-change"]').count() == 0 and q.first.get_attribute('aria-pressed') == 'true', cart.inner_text())
    s = done(); check('paid exactly', s['total'] == 3550 and s['paid'] == 3550, s)
    add('واحدول'); q.last.click(); cart.locator('label.field', has_text='المدفوع').locator('input').fill('٣٠٠٠'); a.wait_for_timeout(200); check('a typed amount works too', '450' in cart.locator('[data-tour="pos-change"]').inner_text()); a.click('[data-tour="pos-clear"]'); a.wait_for_timeout(300)
    # ---- customer: what they usually take, same as last time
    cs = cart.locator('select').first; add('واحدول'); add('اتنينول'); add('اتنينول'); cs.select_option('sam'); done()
    cs.select_option('sam'); a.wait_for_timeout(500); check('what they took last shows under the name', 'واحدول' in cart.locator('.cust').inner_text(), cart.inner_text())
    add('واحدول'); a.click('[data-tour="pos-again"]'); a.wait_for_timeout(300); check('same as last time adds the rest without repeating', sorted(lines()) == ['اتنينول', 'واحدول'] and total() == 4550, (lines(), total()))
    check('and the button goes when nothing is left to add', a.locator('[data-tour="pos-again"]').count() == 0)
    # ---- held invoices
    stock0 = {b['id']: b['qty'] for b in rows('batches')}; cart.locator('[data-pay="debt"]').click(); a.click('[data-tour="pos-hold"]'); a.wait_for_timeout(500)
    check('held: a chip with name and amount, and an empty invoice', held.count() == 1 and 'أم سامر' in held.inner_text() and '4,550' in held.inner_text() and not lines(), held.all_inner_texts())
    check('holding is not selling', {b['id']: b['qty'] for b in rows('batches')} == stock0)
    add('تلاتينول'); a.evaluate(PUT, ['items', [item('two', 'اتنينول', 1200)]]); held.first.click(); a.wait_for_timeout(700)
    check('back with its customer, payment and today\'s price', cs.input_value() == 'sam' and total() == 4950 and cart.locator('[data-pay="debt"]').get_attribute('aria-pressed') == 'true', (cs.input_value(), total()))
    check('the open one took its place', held.count() == 1 and '500' in held.inner_text(), held.all_inner_texts()); shot('held')
    a.reload(); a.wait_for_timeout(2000)
    if a.locator('input[type=password]').count(): a.locator('input[type=password]').fill('1234'); a.locator('button:has-text("دخول")').click(); a.wait_for_timeout(1500)
    close_tours(a); nav('pos'); check('both survive a reload', held.count() == 1 and len(lines()) == 2, (held.count(), lines()))
    n = len(rows('sales')); done(); held.first.dblclick(); a.wait_for_timeout(700); check('two quick taps bring one invoice back', lines() == ['تلاتينول'] and held.count() == 0 and len(rows('sales')) == n + 1, (lines(), held.count()))
    # a prescription on a held invoice: opening it again brings that invoice, never a second one
    a.click('[data-tour="pos-clear"]'); a.evaluate(PUT, ['prescriptions', [{'id': 'rx1', 'at': NOW, 'patient': 'مريضة', 'status': 'open', 'lines': [{'name': 'اتنينول', 'itemId': 'two', 'qty': 1}], **S}]])
    def rx(): nav('rx'); a.wait_for_timeout(500); a.locator('text=مريضة').first.click(); a.wait_for_timeout(400); a.locator('.modal-foot button', has_text='اصرف').click(); a.wait_for_timeout(1000)
    rx(); check('the prescription is on the invoice', lines() == ['اتنينول'], lines()); a.click('[data-tour="pos-hold"]'); a.wait_for_timeout(400); rx()
    check('dispensing it again brings the held invoice back', lines() == ['اتنينول'] and held.count() == 0, (lines(), held.count()))
    a.click('[data-tour="pos-hold"]'); a.wait_for_timeout(300); add('تلاتينول'); r = [x for x in rows('prescriptions') if x['id'] == 'rx1'][0]; a.evaluate(PUT, ['prescriptions', [{**r, 'status': 'dispensed'}]]); asked.clear(); held.first.click(); a.wait_for_timeout(800)
    check('if it was dispensed meanwhile she is told', any('انصرفت' in x for x in asked), asked); a.click('[data-tour="pos-clear"]'); a.wait_for_timeout(300)
    while held.count(): held.first.click(); a.wait_for_timeout(500); a.click('[data-tour="pos-clear"]'); a.wait_for_timeout(300)
    # ---- cards and options
    look('واحدول').click(button='right'); a.wait_for_timeout(400); check('right click opens the details and sells nothing', a.locator('.modal').count() == 1 and not lines()); a.keyboard.press('Escape'); a.wait_for_timeout(300)
    b = a.locator('.prod', has_text='واحدول').first.bounding_box(); a.mouse.move(b['x'] + 30, b['y'] + 30); a.mouse.down(); a.wait_for_timeout(750); a.mouse.up(); a.wait_for_timeout(300); check('so does holding it', a.locator('.modal').count() == 1 and not lines(), lines()); a.keyboard.press('Escape'); a.wait_for_timeout(300)
    a.click('[data-tour="pos-more"]'); a.click('[data-tour="pos-history"]'); a.wait_for_timeout(500); check('invoices and returns are in the options', a.locator('[data-tour="pos-day"]').count() == 1); a.click('[data-tour="pos-back"]')
    # ---- one search
    nav('home'); f = a.locator('[data-tour="home-find"] input'); ls = a.locator('.find-list')
    def find(x): f.fill(x); a.wait_for_timeout(500)
    find('واحد'); check('a medicine with price and stock', '2,550' in ls.inner_text() and 'واحدول' in ls.inner_text(), ls.inner_text()); shot('find')
    find('0944123'); ls.locator('button').first.click(); a.wait_for_timeout(700); check('a customer by phone opens the card', a.evaluate('location.hash') == '#customers' and a.locator('.modal').count() == 1); a.keyboard.press('Escape')
    nav('home'); no = rows('sales')[0]['no']; find(no.split('-')[-1]); ls.locator('button', has_text=no).click(); a.wait_for_timeout(500); check('an invoice by its number', no in a.locator('.modal').inner_text()); a.keyboard.press('Escape'); a.wait_for_timeout(300)
    find('6210000000011'); f.press('Enter'); a.wait_for_timeout(500); a.locator('.modal button', has_text='فاتورة').first.click(); a.wait_for_timeout(1000); check('a scanned barcode, then straight onto the invoice', a.evaluate('location.hash') == '#pos' and lines() == ['واحدول'], (a.evaluate('location.hash'), lines()))
    # ---- phone
    a.set_viewport_size({'width': 390, 'height': 844}); nav('home'); check('phone: five buttons at the bottom', a.locator('.bottom .nav').count() == 5, a.locator('.bottom').inner_text())
    for r in ('home', 'pos'): nav(r); w = a.evaluate('document.documentElement.scrollWidth'); check(f'phone {r}: nothing wider than the screen', w <= 390, w); shot('ph-' + r)
    a.locator('.cartbar').click(); a.wait_for_timeout(1200); y = cart.bounding_box()['y']; check('the invoice bar goes to the invoice', y < 500, y)
    check('no page errors', not errs, errs); br.close()
print('FAILED:' if bad else 'all passed', bad or ''); sys.exit(1 if bad else 0)
