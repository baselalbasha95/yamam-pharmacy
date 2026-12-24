# The sell page and the drawer (v0.37.2): expired boxes, double tap, returns, prescriptions and controlled drugs, insurer, full names.
# Against the real Worker (wrangler dev, fresh state):   BASE=http://127.0.0.1:8787/ python3 scripts/fixes-sell-test.py
import json, os, tempfile, time, urllib.parse
from datetime import date, timedelta
from playwright.sync_api import sync_playwright
B = os.environ.get('BASE', 'http://127.0.0.1:8787/'); SHOTS = os.environ.get('SHOTS')
READ = """(s) => new Promise((res) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const q = r.result.transaction(s).objectStore(s).getAll(); q.onsuccess = () => { res(q.result); r.result.close(); }; }; })"""
PUT = """(d) => new Promise((res) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const t = r.result.transaction(Object.keys(d), 'readwrite'); for (const [s, rows] of Object.entries(d)) for (const x of rows) t.objectStore(s).put({ ...x, updatedAt: Date.now(), _dirty: 1 }); t.oncomplete = () => { r.result.close(); res(1); }; }; })"""
HOLD = """if (sessionStorage.hold) { const g = IDBObjectStore.prototype.getAll; IDBObjectStore.prototype.getAll = function (...a) { const r = g.apply(this, a); if (this.name === 'items') Object.defineProperty(r, 'onsuccess', { set() {}, get() { return null; } }); return r; }; }"""
PNG = bytes.fromhex('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63f8cfc0f01f0005000180fe5c9f3b0000000049454e44ae426082')
ok = []; bad = []; day = lambda n: (date.today() + timedelta(days=n)).isoformat(); now = int(time.time() * 1000)
def check(name, cond, info=''):
    (ok if cond else bad).append(name); print(('✓ ' if cond else '✗ ') + name, '' if cond else str(info)[:400], flush=True)
def close_tours(pg):
    for _ in range(10):
        pg.wait_for_timeout(400)
        b = pg.locator(".tour button:has-text('إنهاء الجولة'), .tour button:has-text('خلصنا'), .tour button:has-text('تمام'), .tour button:has-text('تخطّى')")
        if not b.count(): break
        b.first.click()

# ---- data: items with their batches (id, name, strength, price, [(qty, expiry, cost)], more)
ITEMS = [('exp', 'زنجبيلون', '10 mg', 1000, [(10, day(-300), 500)], {}), ('mix', 'مزيجول', '20 mg', 1000, [(2, day(400), 500), (3, day(-9), 500)], {}),
         ('two', 'دفعتينول', '5 mg', 1000, [(5, day(40), 100), (5, day(900), 700)], {}), ('p30', 'علبتينو', '30 حبة', 800, [(50, day(900), 100)], {}), ('p60', 'علبتينو', '60 حبة', 1500, [(50, day(900), 100)], {}),
         ('ctl', 'مخدّرينو', '50 mg', 2000, [(50, day(900), 100)], {'controlled': True}), ('night', 'ليلينو', '1 mg', 1000, [(5, '2026-12-24', 100), (5, '2028-01-01', 100)], {})]
line = lambda i, **k: {'name': 'دوا ' + i, 'itemId': i, 'qty': 1, **k}
RX = [('rx-ref', [line('p30'), line('p60', refused=True, reason='بدو وصفة'), {'name': 'مش عنا', 'qty': 1}], {'source': 'online', 'webState': 'ready', 'patient': 'سامر'}),
      ('rx-ctl', [line('ctl')], {'source': 'online', 'webState': 'ready', 'patient': 'ليلى'}), ('rx-full', [line('ctl')], {'patient': 'هدى', 'doctor': 'د. نزار', 'image': 'data:image/gif;base64,R0lGODlhAQABAAAAACw='}),
      ('rx-other', [line('p30')], {'patient': 'رنا', 'doctor': 'د. نزار', 'image': 'data:image/gif;base64,R0lGODlhAQABAAAAACw='})]
def old_sale(id, days): return {'id': id, 'no': id, 'at': now - days * 864 * 10**5, 'lines': [{'itemId': 'p30', 'name': 'علبتينو', 'qty': 1, 'price': 1000, 'cost': 0}], 'discount': 0, 'total': 1000, 'paid': 1000, 'method': 'cash'}
SEED = {'items': [{'id': i, 'name': n, 'strength': s, 'price': p, 'minStock': 1, 'rx': False, 'notDrug': True, 'createdAt': now, **m} for i, n, s, p, _, m in ITEMS],
        'batches': [{'id': f'{i}-{k}', 'itemId': i, 'qty': q, 'expiry': e, 'cost': c, 'createdAt': now} for i, _, _, _, bs, _ in ITEMS for k, (q, e, c) in enumerate(bs)],
        'moves': [{'id': f'm-{i}-{k}', 'at': now - 9 * 864 * 10**5, 'batchId': f'{i}-{k}', 'itemId': i, 'delta': q, 'ref': 'opening'} for i, _, _, _, bs, _ in ITEMS for k, (q, _, _) in enumerate(bs)],
        'insurers': [{'id': 'ins', 'name': 'تأمينكو', 'coverPct': 80, 'balance': 0, 'createdAt': now}], 'customers': [{'id': 'cu', 'name': 'مريض مؤمّن', 'phone': '0999', 'balance': 0, 'createdAt': now}],
        'prescriptions': [{'id': i, 'at': now, 'lines': ls, 'status': 'open', **m} for i, ls, m in RX], 'sales': [old_sale('OLD-1', 40)]}

with sync_playwright() as p:
    br = p.chromium.launch(); errs = []; asked = []; sent = []; say = {'yes': True}
    pg = br.new_context(viewport={'width': 1366, 'height': 900}, timezone_id='Asia/Damascus').new_page(); pg.set_default_timeout(8000)
    pg.add_init_script(HOLD); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: (asked.append(d.message), d.accept() if say['yes'] else d.dismiss()))
    pg.on('request', lambda r: sent.append((r.url, r.post_data or '')) if ('/api/site/cart' in r.url or r.url.endswith('/api/store')) and r.method != 'GET' else None)
    def nav(h): pg.evaluate("location.hash='home'"); pg.wait_for_timeout(200); pg.evaluate(f"location.hash='{h}'"); pg.wait_for_timeout(600); close_tours(pg)
    def rows(s): return pg.evaluate(READ, s)
    def one(s, id): return next((x for x in rows(s) if x.get('id') == id), None)
    def qty(i): return {b['id'][len(i) + 1:]: b['qty'] for b in rows('batches') if b['itemId'] == i}
    cart = pg.locator('#cart'); done = pg.locator('#cart button:text-is("إتمام البيع")')
    def find(name): pg.fill('[data-tour="pos-search"] input', name); pg.wait_for_timeout(350); return pg.locator('.prod')
    def add(name, n=0): find(name).nth(n).click(); pg.wait_for_timeout(250)
    def last(): return max(rows('sales'), key=lambda s: s['at'])
    def close():
        for _ in range(4):
            if not pg.locator('.modal').count(): break
            pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    def clear():
        close()
        if pg.locator('[data-tour="pos-clear"]').count(): pg.click('[data-tour="pos-clear"]'); pg.wait_for_timeout(200)
        asked.clear()
    def shot(name):
        if not SHOTS: return
        for w, h, dark in ((1366, 900, ''), (390, 844, ''), (390, 844, 'dark')):
            pg.set_viewport_size({'width': w, 'height': h})
            if dark: pg.evaluate("document.documentElement.dataset.scheme = 'dark'")
            pg.wait_for_timeout(500); pg.screenshot(path=f'{SHOTS}/{name}-{w}{dark}.png', full_page=False)
            if w == 390 and not pg.locator('.modal').count() and pg.locator('.cart-line').count():
                pg.locator('#cart').scroll_into_view_if_needed(); pg.evaluate("document.querySelector('#cart').scrollIntoView()"); pg.wait_for_timeout(300); pg.screenshot(path=f'{SHOTS}/{name}-cart-{w}{dark}.png')
        pg.evaluate("document.documentElement.dataset.scheme = 'light'"); pg.set_viewport_size({'width': 1366, 'height': 900}); pg.wait_for_timeout(300)
    def dispense(who):
        nav('rx'); pg.locator(f'tr:has-text("{who}"), .card:has-text("{who}") tr, button:has-text("{who}")').first.click(); pg.wait_for_timeout(400)
        pg.click('.modal button:has-text("اصرف للبيع")'); pg.wait_for_timeout(900); close_tours(pg)
    def section(name, fn):
        try: fn()
        except Exception as e: pg.screenshot(path=f'{tempfile.gettempdir()}/fs-{name}.png'); check(name + ' (ran without crashing)', False, e)
        try: clear()
        except Exception as e: check(name + ' (cleaned up)', False, e)

    pg.goto(B); pg.wait_for_timeout(2500)
    ins = pg.locator('input.in'); ins.nth(0).fill('يمام'); ins.nth(1).fill('1234'); ins.nth(2).fill('1234'); pg.click('button.btn.pri'); close_tours(pg); pg.wait_for_timeout(1500)
    dev = pg.evaluate("localStorage.getItem('deviceId')"); SEED['shifts'] = [{'id': 'sh', 'device': dev, 'openedAt': now - 6 * 10**5, 'openingCash': 5000}]
    SEED['purchases'] = [{'id': f'pu{k}', 'at': now, 'lines': [], 'total': 9, **x} for k, x in enumerate(({'paid': 700, 'method': 'cash', 'device': dev}, {'paid': 90, 'method': 'shamcash', 'device': dev}, {'paid': 8000, 'method': 'cash', 'device': 'OTHER'}, {'paid': 9000}))]
    def reload():
        pg.reload(); pg.wait_for_timeout(2000)
        if pg.locator('button:text-is("OK")').count(): pg.keyboard.type('1234'); pg.keyboard.press('Enter')
        pg.wait_for_timeout(2500); close_tours(pg); pg.wait_for_timeout(1000); close_tours(pg)
    pg.evaluate(PUT, SEED); reload()

    def loading():
        # hold the reading of the medicines (HOLD), as on a slow phone
        pg.evaluate("sessionStorage.hold = 1; location.hash = 'pos'"); reload(); t = pg.locator('.results').inner_text()
        check('while the medicines load it does not say "no results"', 'ما في نتائج' not in t and 'دفتر النواقص' not in t and pg.locator('.prod').count() == 0 and pg.locator('.results .skel').count() == 1, t[:200])
        pg.evaluate("delete sessionStorage.hold"); reload()
        nav('pos'); find('شي مش موجود'); check('a search with no result still offers the shortages book', pg.locator('.results button:has-text("دفتر النواقص")').count() == 1); find('')
    section('loading', loading)

    def expired():
        t = find('زنجبيلون').first.inner_text(); check('an all-expired medicine shows 0 available and 10 expired', find('زنجبيلون').first.locator('[title="متوفر"]').inner_text() == '0' and '10' in t and 'منتهي' in t, t)
        pg.locator('.prod').first.click(button='right'); pg.wait_for_timeout(300); t = pg.locator('.modal').inner_text().replace('\n', ' '); check('so does its window, with the full name', 'متوفر 0' in t and 'منتهي' in t and 'زنجبيلون 10 mg' in t, t); close()
        add('زنجبيلون'); check('and the invoice line', 'منتهي' in cart.locator('.cart-line').inner_text(), cart.locator('.cart-line').inner_text()); find('زنجبيلون'); shot('expired')
        n = len(rows('sales')); say['yes'] = False; done.click(); pg.wait_for_timeout(500); say['yes'] = True
        check('selling it asks first, and "no" sells nothing', len(rows('sales')) == n and any('منتهية' in a for a in asked), asked); asked.clear()
        done.click(); pg.wait_for_timeout(900); check('"yes" sells it', len(rows('sales')) == n + 1 and qty('exp') == {'0': 9}, qty('exp')); clear()
        add('مزيجول'); pg.fill('.qty input', '2'); done.click(); pg.wait_for_timeout(900); check('no question when the valid boxes are enough', not asked and qty('mix') == {'0': 0, '1': 3}, (asked, qty('mix')))
    section('expired', expired)

    def returned():
        add('دفعتينول'); pg.fill('.qty input', '7'); done.click(); pg.wait_for_timeout(900); check('sold from the nearest expiry first', qty('two') == {'0': 0, '1': 3}, qty('two'))
        pg.click('.modal button:text-is("مرتجع")'); pg.wait_for_timeout(900); check('a return goes back to the batches it was sold from', qty('two') == {'0': 5, '1': 5}, qty('two'))
        clear(); add('دفعتينول'); n = len(rows('sales')); done.evaluate('(b) => { b.click(); b.click(); }'); pg.wait_for_timeout(1200)
        check('two quick taps save one sale', len(rows('sales')) == n + 1 and qty('two') == {'0': 4, '1': 5}, (len(rows('sales')) - n, qty('two')))
    section('returned', returned)

    def names():
        sent.clear(); add('علبتينو', 1); t = cart.locator('.cart-line').inner_text().replace('\n', ' '); full = 'علبتينو 60 حبة' if '60' in t else 'علبتينو 30 حبة'
        check('the invoice line says which pack', full in t, t); pg.wait_for_timeout(1200); check('so does the customer screen', any(full in json.loads(b)['cart']['lines'][0]['name'] for u, b in sent if 'site/cart' in u and '"lines"' in b), sent)
        done.click(); pg.wait_for_timeout(900); check('and the saved sale and its receipt', last()['lines'][0]['name'] == full and full in pg.locator('.print-area').inner_text(), last()['lines'])
        close(); pg.click('[data-tour="pos-more"]'); pg.click('[data-tour="pos-history"]'); pg.wait_for_timeout(500); check('and the invoice list', full in pg.locator('[data-tour="pos-day"] + .scroll').inner_text()); pg.click('[data-tour="pos-back"]')
    section('names', names)

    def insurer():
        ins = lambda: (pg.click('[data-tour="pos-insurance"]'), sel.select_option('ins'))  # the field opens from its button, and is gone again when nothing is chosen
        add('علبتينو'); sel = cart.locator('label.field', has_text='تأمين صحي').locator('select'); ins(); clear(); add('علبتينو')
        check('a cancelled invoice leaves no insurer behind', sel.count() == 0 or sel.input_value() == '', cart.inner_text())
        ins(); cart.locator('.qty button[aria-label="حذف"]').click(); pg.wait_for_timeout(200); add('علبتينو'); check('nor does removing the last line', sel.count() == 0 or sel.input_value() == '', cart.inner_text())
        ins(); cart.locator('select').first.select_option('cu'); done.click(); pg.wait_for_timeout(900)
        msg = urllib.parse.unquote(pg.locator('.modal a[href*="wa.me"]').get_attribute('href')); s = last()
        check('the WhatsApp invoice puts the insurer\'s part on the insurer', s['insurerShare'] > 0 and 'على التأمين' in msg and 'على الحساب' not in msg, msg)
    section('insurer', insurer)

    def refused():
        dispense('سامر'); lines = cart.locator('.cart-line'); t = pg.locator('[data-tour="pos-left"]').inner_text() if pg.locator('[data-tour="pos-left"]').count() else ''
        check('a refused medicine stays off the invoice', lines.count() == 1 and '30 حبة' in lines.inner_text(), lines.all_inner_texts())
        check('and the invoice says what was left out', 'علبتينو 60 حبة' in t and 'مش عنا' in t, t); shot('left')
        nav('rx'); nav('pos'); check('the invoice and the note survive changing page', lines.count() == 1 and pg.locator('[data-tour="pos-left"]').count() == 1)
    section('refused', refused)

    def busy():
        add('دفعتينول'); add('علبتينو'); dispense('رنا'); m = pg.locator('.modal'); check('an invoice in progress: she is asked', m.locator('[data-tour="pos-ask-rx"]').count() == 1)
        lines = cart.locator('.cart-line'); shot('ask'); m.locator('button:has-text("خلّي الفاتورة")').click(); pg.wait_for_timeout(300); check('keep: nothing changed', lines.count() == 2 and 'من وصفة' not in cart.inner_text())
        dispense('رنا'); m.locator('button:has-text("ضيفي الوصفة")').click(); pg.wait_for_timeout(300); check('add: both are there', lines.count() in (2, 3) and 'دفعتينول' in cart.inner_text() and '30 حبة' in cart.inner_text() and 'من وصفة' in cart.inner_text(), lines.all_inner_texts())
        dispense('هدى'); check('an invoice from one prescription cannot take a second', m.locator('button:has-text("ضيفي الوصفة")').count() == 0 and m.locator('button:has-text("ابدليها")').count() == 1)
        m.locator('button:has-text("ابدليها")').click(); pg.wait_for_timeout(300); check('replace: only the new prescription', lines.count() == 1 and 'مخدّرينو' in lines.inner_text(), lines.all_inner_texts())
        n = len(rows('sales')); done.click(); pg.wait_for_timeout(900); check('a complete prescription sells a controlled drug without asking again', len(rows('sales')) == n + 1 and last()['prescriptionId'] == 'rx-full' and one('prescriptions', 'rx-full')['status'] == 'dispensed')
    section('busy', busy)

    def controlled():
        dispense('ليلى'); n = len(rows('sales')); done.click(); pg.wait_for_timeout(700); m = pg.locator('.modal:has([data-tour="pos-controlled"])')
        check('an order without doctor and photo opens the controlled-drug window', m.count() == 1 and len(rows('sales')) == n); check('filled from the order', m.locator('label.field', has_text='اسم المريض').locator('input').input_value() == 'ليلى'); shot('ctl')
        m.locator('label.field', has_text='اسم الطبيب').locator('input').fill('د. سمير'); m.locator('input[type=file]').last.set_input_files({'name': 'r.png', 'mimeType': 'image/png', 'buffer': PNG}); pg.wait_for_timeout(500)
        k = len(rows('prescriptions')); m.locator('button:has-text("سجّلي وكمّلي")').evaluate('(b) => { b.click(); b.click(); }'); pg.wait_for_timeout(1200); r = one('prescriptions', 'rx-ctl')
        check('it is recorded on the same order, and sold once', len(rows('sales')) == n + 1 and len(rows('prescriptions')) == k and last()['prescriptionId'] == 'rx-ctl' and r['doctor'] == 'د. سمير' and r['image'] and r['status'] == 'dispensed', (r, last()))
        clear(); pg.evaluate(PUT, {'prescriptions': [{**one('prescriptions', 'rx-other'), 'status': 'open'}]}); dispense('رنا'); add('مخدّرينو'); n = len(rows('sales')); done.click(); pg.wait_for_timeout(700)
        check('a controlled drug that is not on the prescription is asked about too', m.count() == 1 and len(rows('sales')) == n)
        m.locator('input[type=file]').last.set_input_files({'name': 'r.png', 'mimeType': 'image/png', 'buffer': PNG}); pg.wait_for_timeout(500); m.locator('button:has-text("سجّلي وكمّلي")').click(); pg.wait_for_timeout(1200)
        o = one('prescriptions', 'rx-other'); check('its own paper is added, the first one keeps its photo, both are dispensed', last()['prescriptionId'] not in ('rx-other', None) and o['image'].startswith('data:image/gif') and o['status'] == 'dispensed', (o, last().get('prescriptionId')))
    section('controlled', controlled)

    def drawer():
        nav('cash'); t = pg.locator('.main').inner_text().replace(',', ''); cash = sum(s['paid'] for s in rows('sales') if s.get('device') == dev and s['method'] == 'cash'); refunds = sum(s['paid'] for s in rows('sales') if s.get('returned') and s['method'] == 'cash')
        check('cash paid to a supplier on this device comes off the drawer', str(5000 + cash - refunds - 700) in t, (5000 + cash - refunds - 700, t[:600]))
        pg.evaluate("location.hash='pos'"); pg.wait_for_timeout(500); close_tours(pg); pg.click('[data-tour="pos-more"]'); pg.click('[data-tour="pos-history"]'); pg.fill('[data-tour="pos-day"] input', day(-40)); pg.wait_for_timeout(500); pg.click('tr:has-text("OLD-1")'); pg.wait_for_timeout(300); pg.click('.modal button:text-is("مرتجع")'); pg.wait_for_timeout(800)
        nav('cash'); t = pg.locator('.main').inner_text().replace(',', ''); check('so does the refund of an invoice 40 days old', str(5000 + cash - refunds - 700 - 1000) in t, (5000 + cash - refunds - 1700, t[:600])); nav('pos')
    section('drawer', drawer)

    def store():
        sent.clear(); reload()
        for _ in range(30):
            if any(u.endswith('/api/store') for u, _ in sent): break
            pg.wait_for_timeout(500)
        c = next((json.loads(b)['card'] for u, b in sent if u.endswith('/api/store')), {}); st = {x['id']: x['inStock'] for x in c.get('products', [])}
        check('the customer page does not offer expired medicine', st.get('exp') is False and st.get('mix') is False and st.get('p30') is True, st); close_tours(pg); nav('pos')
    section('store', store)

    def night():
        pg.clock.set_fixed_time('2026-12-24T22:30:00Z') # 01:30 on the 25th in Damascus
        nav('home'); nav('pos'); t = find('ليلينو').first.inner_text(); add('ليلينو'); done.click(); pg.wait_for_timeout(900)
        check('after midnight, yesterday\'s expiry is expired', qty('night') == {'0': 5, '1': 4}, (qty('night'), t)); close()
        nav('items'); pg.locator('input.in').first.fill('ليلينو'); pg.wait_for_timeout(500); pg.click('tr:has-text("ليلينو") >> nth=0'); pg.wait_for_timeout(500)
        pg.locator('button:has-text("إتلاف المنتهي")').first.click(); pg.wait_for_timeout(800); check('and it can be thrown out then', qty('night') == {'0': 0, '1': 4}, qty('night')); close(); nav('pos')
    section('night', night)
    check('no page errors', not errs, errs)
print(f'\n{len(ok)} good, {len(bad)} wrong', bad)
raise SystemExit(1 if bad else 0)
