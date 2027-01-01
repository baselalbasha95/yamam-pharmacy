# End-to-end test of v0.37 (instant check, substitutes, ingredients, medicine sheet, fridge, group prices, shelf photo boxes)
# against the real Worker (wrangler dev, fresh state):   BASE=http://127.0.0.1:8787/ python3 scripts/safety-test.py
import base64, json, os, struct, urllib.parse, zlib
from playwright.sync_api import sync_playwright
B = os.environ.get('BASE', 'http://127.0.0.1:8787/'); SHOTS = os.environ.get('SHOTS', '')
READ = """(s) => new Promise((res) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const q = r.result.transaction(s).objectStore(s).getAll(); q.onsuccess = () => { res(q.result); r.result.close(); }; }; })"""
# written like a normal edit, so it is marked for sync
PUT = """([s, rows]) => new Promise((res) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const t = r.result.transaction(s, 'readwrite'); for (const x of rows) t.objectStore(s).put({ ...x, updatedAt: Date.now(), _dirty: 1 }); t.oncomplete = () => { r.result.close(); res(1); }; }; })"""
ok = []; bad = []
def check(name, cond, info=''):
    (ok if cond else bad).append(name); print(('✓ ' if cond else '✗ ') + name, '' if cond else str(info)[:300], flush=True)
def close_tours(pg):
    for _ in range(10):
        pg.wait_for_timeout(500)
        b = pg.locator(".tour button:has-text('إنهاء الجولة'), .tour button:has-text('خلصنا'), .tour button:has-text('تمام'), .tour button:has-text('تخطّى')")
        if not b.count(): break
        b.first.click()
def nav(pg, h): pg.evaluate("location.hash='home'"); pg.wait_for_timeout(300); pg.evaluate(f"location.hash='{h}'"); pg.wait_for_timeout(900); close_tours(pg)
def until(pg, cond, secs=20):
    for _ in range(secs * 4):
        if cond(): return True
        pg.wait_for_timeout(250)
    return False
def shot(pg, n):
    if SHOTS: pg.screenshot(path=f'{SHOTS}/{n}.png')
def section(name, fn):
    try: fn()
    except Exception as e: check(name + ' (ran without crashing)', False, e)
def png(w=600, h=800):
    raw = b''.join(b'\0' + bytes([200, 180 + (y // 100) * 8 % 70, 150]) * w for y in range(h))
    c = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    return b'\x89PNG\r\n\x1a\n' + c(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + c(b'IDAT', zlib.compress(raw)) + c(b'IEND', b'')
def gemini(route):
    body = route.request.post_data_json; sysx = json.dumps(body.get('systemInstruction', body.get('system_instruction', '')), ensure_ascii=False)
    user = body['contents'][-1]['parts'][0].get('text', '')
    if 'photo of pharmacy shelves' in sysx: txt = json.dumps({"names": [{"name": "Testadol", "box_2d": [100, 100, 300, 400]}, {"name": "Paramax", "box_2d": [900, 5, 20, 7]}, {"name": "Unknownium", "box_2d": [1, 2, 300, 400]}]})
    elif 'active ingredient of pharmacy products' in sysx:
        first = json.loads(user.split('\n')[0]); txt = json.dumps({"rows": [{"i": first['i'], "generic": "Glucosamine + Chondroitin"}, {"i": 1, "generic": "لتعزيز الصحة"}, {"i": 999, "generic": "Nothing"}]}, ensure_ascii=False)
    else: txt = 'تمام.'
    route.fulfill(status=200, content_type='application/json', body=json.dumps({"candidates": [{"content": {"parts": [{"text": txt}]}}]}))

def item(id, name, generic, **k): return {'id': id, 'name': name, 'generic': generic, 'price': 1000, 'minStock': 1, 'rx': False, 'form': 'مضغوطات', 'createdAt': 1, **k}
ITEMS = [item('t-a', 'Testadol', 'Paracetamol', strength='500mg', category='تجربة', officialPrice=1050), item('t-b', 'Paramax', 'باراسيتامول', strength='500 ملغ', category='تجربة', price=1200, officialPrice=1000),
         item('t-c', 'Paraforte', 'Paracetamol', strength='1000mg', category='تجربة', price=30), item('t-d', 'Expiradol', 'Paracetamol', strength='500mg'), item('t-m', 'Moxitest', 'Amoxicillin 500mg', strength='500mg', category='غيرها')]
def batch(i, q, exp): return {'id': 'tb-' + i, 'itemId': i, 'qty': q, 'expiry': exp, 'cost': 1, 'createdAt': 1}
def move(i, q): return {'id': 'tm-' + i, 'at': 1, 'batchId': 'tb-' + i, 'itemId': i, 'delta': q, 'ref': 'opening'}
Q = {'t-b': (9, '2099-01-01'), 't-c': (9, '2099-01-01'), 't-d': (9, '2020-01-01'), 't-m': (9, '2099-01-01')}

with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    def page(w, h, touch=False):
        pg = br.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch).new_page()
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept()); pg.route('**/generativelanguage.googleapis.com/**', gemini); return pg
    a = page(390, 844, True); a.goto(B); a.wait_for_timeout(3000)  # the phone
    a.evaluate("localStorage.homeMore = '1'"); ins = a.locator('input.in'); ins.nth(0).fill('يمام'); ins.nth(1).fill('1234'); ins.nth(2).fill('1234'); a.check('input[type=checkbox]'); a.click('button.btn.pri'); close_tours(a); a.wait_for_timeout(9000); close_tours(a)
    a.evaluate(PUT, ['items', ITEMS]); a.evaluate(PUT, ['batches', [batch(i, *v) for i, v in Q.items()]]); a.evaluate(PUT, ['moves', [move(i, v[0]) for i, v in Q.items()]])
    a.evaluate(PUT, ['customers', [{'id': 't-cust', 'name': 'زبون تجربة', 'phone': '0944123456', 'allergies': 'بنسلين', 'balance': 0, 'createdAt': 1, 'refills': [{'itemId': 't-a', 'name': 'Testadol', 'everyDays': 30}]}]])
    app = next((x for x in a.evaluate(READ, 'shared') if x['key'] == 'app'), {'key': 'app', 'value': {}}); app['value'] = {**app['value'], 'ai': {'provider': 'gemini', 'apiKey': 'x', 'model': 'gemini-3.5-flash-lite', 'baseUrl': ''}}
    a.evaluate(PUT, ['shared', [app]]); a.reload(); a.wait_for_timeout(3500); close_tours(a)
    get = lambda pg, s, id: next((x for x in pg.evaluate(READ, s) if x['id'] == id), None)
    def sell(pg, name): pg.fill('[data-tour="pos-search"] input', name); pg.wait_for_timeout(500); pg.locator('.prod', has_text=name).first.click(position={'x': 30, 'y': 45}); pg.wait_for_timeout(300)

    def t_sub():
        nav(a, 'pos'); a.fill('[data-tour="pos-search"] input', 'Testadol'); a.wait_for_timeout(700); shot(a, 'sub-card')
        check('out-of-stock card offers a substitute', a.locator('[data-tour="pos-substitute"]').count() == 1)
        a.locator('[data-tour="pos-substitute"]').click(); a.wait_for_timeout(400); shot(a, 'sub-window')
        got = a.locator('[data-sub]').evaluate_all('(x) => x.map((e) => e.dataset.sub)')
        check('only the same strength, not expired', got == ['t-b'], got)
        a.locator('[data-sub="t-b"] button').click(); a.wait_for_timeout(400)
        check('substitute is on the invoice', a.locator('.cart-line', has_text='Paramax').count() == 1 and a.locator('.modal').count() == 0)
    section('substitutes', t_sub)
    def t_check():
        check('one medicine: no warning', a.locator('[data-safety="duplicate:high"]').count() == 0)
        check('no customer: says allergies were not checked', 'ما في زبون' in a.locator('[data-safety="noallergy"]').inner_text())
        sell(a, 'Paraforte'); check('same ingredient twice (Arabic + Latin spelling)', a.locator('[data-safety="duplicate:high"]').count() == 1)
        sell(a, 'Moxitest'); check('no allergy warning for a walk-in', a.locator('[data-safety^="allergy"]').count() == 0)
        a.locator('#cart select').first.select_option('t-cust'); a.wait_for_timeout(300)
        check('penicillin allergy → amoxicillin', 'Moxitest' in a.locator('[data-safety="allergy:high"]').inner_text()); a.locator('[data-tour="pos-safety"]').scroll_into_view_if_needed(); shot(a, 'safety')
        sell(a, 'Testadol'); a.locator('.cart-line', has_text='Testadol').locator('[data-tour="pos-swap"]').click(); a.wait_for_timeout(400); a.locator('[data-sub="t-b"] button').click(); a.wait_for_timeout(300)
        check('swap merges with the line already there', a.locator('.cart-line', has_text='Testadol').count() == 0 and a.locator('.cart-line', has_text='Paramax').locator('input').input_value() == '2')
        n = len(a.evaluate(READ, 'sales')); a.locator('.pos-end button.pri').click(); a.wait_for_timeout(1200)
        check('the warning does not block the sale', len(a.evaluate(READ, 'sales')) == n + 1); a.keyboard.press('Escape')
    section('instant check', t_check)
    def t_generic():
        nav(a, 'items'); a.select_option('[data-tour="items-filter"]', 'nogeneric'); a.wait_for_timeout(500)
        n = a.locator('[data-fill]').count(); check('missing list is not empty and skips written ones', n > 20 and a.locator('[data-fill="t-a"]').count() == 0, n)
        first = a.locator('[data-fill]').first.get_attribute('data-fill'); second = a.locator('[data-fill]').nth(1).get_attribute('data-fill'); old = get(a, 'items', first)['generic']
        a.locator('button:has-text("اقترح المواد الفعالة")').click(); a.wait_for_timeout(2500); shot(a, 'generic')
        check('AI suggestion waits unticked', a.locator(f'[data-fill="{first}"] input.in').input_value() == 'Glucosamine + Chondroitin' and not a.locator(f'[data-fill="{first}"] input[type=checkbox]').is_checked())
        check('a description from the AI is refused', a.locator(f'[data-fill="{second}"] input.in').input_value() == '')
        check('nothing saved before confirming', get(a, 'items', first)['generic'] == old)
        a.locator(f'[data-fill="{first}"] input[type=checkbox]').check(); a.locator('button:has-text("احفظي المعلّم")').click(); a.wait_for_timeout(700)
        g = get(a, 'items', first)['generic']; check('saved, old text kept in brackets, row gone', g == f'Glucosamine + Chondroitin ({old})' and a.locator(f'[data-fill="{first}"]').count() == 0, g)
        a.locator(f'[data-fill="{second}"] button', has_text='مش دوا').click(); a.wait_for_timeout(500); check('"not a medicine" leaves the list', a.locator(f'[data-fill="{second}"]').count() == 0)
    section('ingredients', t_generic)
    def t_prices():
        nav(a, 'items'); a.click('.page-tabs [data-tab="prices"]'); a.click('[data-tour="items-pricechange"]'); a.wait_for_timeout(600)
        m = a.locator('.modal'); m.locator('select').nth(0).select_option('category'); m.locator('select').nth(1).select_option('تجربة'); m.locator('input[inputmode=decimal]').fill('10'); a.wait_for_timeout(400); shot(a, 'prices')
        rows = m.locator('tbody tr').all_inner_texts(); check('preview: 3 rows, one already above official stays', len(rows) == 3 and sum('بلا تغيير' in r for r in rows) == 1, rows)
        m.locator('[data-tour="price-apply"]').click(); a.wait_for_timeout(900)
        pr = {i: get(a, 'items', i)['price'] for i in ('t-a', 't-b', 't-c', 't-m')}; check('capped at official, others in the group +10%, others untouched', pr == {'t-a': 1050, 't-b': 1200, 't-c': 33, 't-m': 1000}, pr)
        x = get(a, 'items', 't-c'); a.evaluate(PUT, ['items', [{**x, 'price': 44}]])
        a.wait_for_timeout(300); a.locator('[data-tour="price-undo"] button').click(); a.wait_for_timeout(900)
        check('undo puts it back, keeps a price edited since', get(a, 'items', 't-a')['price'] == 1000 and get(a, 'items', 't-c')['price'] == 44); check('undo is offered once', a.locator('[data-tour="price-undo"]').count() == 0)
    section('group prices', t_prices)
    def t_fridge():
        nav(a, 'home'); check('no fridge reminder before it is used', a.locator('[data-tour="home-fridge"]').count() == 0)
        nav(a, 'items'); a.click('[data-tour="items-more"]'); a.click('[data-tour="items-fridge"]'); a.wait_for_timeout(400)
        t = a.locator('[data-tour="fridge-temp"]'); go = a.locator('[data-tour="fridge-log"] form button.pri')
        t.fill('abc'); go.click(); a.wait_for_timeout(300); check('nonsense is refused', len(a.evaluate(READ, 'temps')) == 0 and a.locator('[data-tour="fridge-log"] .alert.r').count() == 1)
        t.fill('٤٫٥'); go.click(); a.wait_for_timeout(500); check('Arabic digits work', [x['temp'] for x in a.evaluate(READ, 'temps')] == [4.5] and a.locator('[data-fridge="bad"]').count() == 0, a.evaluate(READ, 'temps'))
        t.fill('1.5'); a.locator('[data-tour="fridge-log"] form button', has_text='+/−').click(); go.click(); a.wait_for_timeout(500); shot(a, 'fridge')
        check('−1.5 is out of range', a.locator('[data-fridge="bad"]').count() == 1 and any(x['temp'] == -1.5 for x in a.evaluate(READ, 'temps')))
        nav(a, 'home'); a.wait_for_timeout(1500); check('Home shows the bad reading', '-1.5' in a.locator('[data-tour="home-fridge"]').inner_text())
        a.evaluate(PUT, ['temps', [{**x, 'temp': 4, 'at': x['at'] - 864e5} for x in a.evaluate(READ, 'temps')]])
        # the hour is faked on that page only: playwright's clock would freeze the whole profile, and two photos then get the same time
        for h, want in ((10, 'الصبح'), (15, None), (18, 'المسا')):
            b = a.context.new_page(); b.on('pageerror', lambda e: errs.append(str(e))); b.add_init_script('{ const R = Date, d = new R().setHours(%d, 0, 0, 0) - R.now(); window.Date = class extends R { constructor(...a) { a.length ? super(...a) : super(R.now() + d); } static now() { return R.now() + d; } }; }' % h); b.goto(B + '#home'); b.wait_for_timeout(3000)
            if b.locator('input[type=password]').count(): b.locator('input[type=password]').fill('1234'); b.locator('button:has-text("دخول")').click(); b.wait_for_timeout(2000)
            close_tours(b); e = b.locator('[data-tour="home-fridge"]'); check(f'{h}:00 reminder: {want}', (e.count() == 0) if want is None else (e.count() == 1 and want in e.inner_text()), b.locator('body').inner_text()[:200]); b.close()
    section('fridge', t_fridge)
    def t_meds():
        nav(a, 'customers'); a.locator('tr', has_text='زبون تجربة').click(); a.wait_for_timeout(700)
        a.locator('[data-tour="cust-meds-btn"]').click(); a.wait_for_timeout(600); m = a.locator('.modal').last
        m.locator('button', has_text='جيبي أسماء أدويتو').click(); a.wait_for_timeout(500); n = m.locator('[data-med]').count(); check('brings names (chronic + just sold), no doses', n >= 4 and m.locator('.meds-times input').evaluate_all('(x) => x.every((e) => !e.value)'), n)
        check('cannot send without times', m.locator('[data-tour="meds-wa"]').count() == 0)
        while m.locator('[data-med]').count() > 1: m.locator('[data-med] button', has_text='حذف').last.click()
        m.locator('.meds-times input').nth(0).fill('حبة'); m.locator('.meds-times input').nth(2).fill('حبتين'); m.locator('select').select_option('after'); a.wait_for_timeout(200); shot(a, 'meds')
        url = urllib.parse.unquote(m.locator('[data-tour="meds-wa"]').get_attribute('href')); check('WhatsApp text', '963944123456' in url and 'Testadol 500mg: حبة (بعد الأكل)' in url and 'حبتين' in url, url)
        a.evaluate('window.print = () => { window.__p = (window.__p || 0) + 1; }; 0'); m.locator('button', has_text='اطبعي').click(); a.wait_for_timeout(500); check('print', a.evaluate('window.__p') == 1)
        a.emulate_media(media='print'); a.wait_for_timeout(200); bx = a.locator('.meds-print').bounding_box(); check('sheet prints at the top of the page', bx and bx['y'] < 60 and bx['width'] > 200, bx); shot(a, 'meds-print'); a.emulate_media(media='screen')
        m.locator('button[aria-label]').first.click(); a.wait_for_timeout(300); check('closing the sheet leaves the customer window open', a.locator('.modal').count() == 1)
        a.locator('.modal button.pri', has_text='حفظ').last.click(); a.wait_for_timeout(600); c = get(a, 'customers', 't-cust')
        check('saving the customer afterwards keeps the sheet', len(c.get('meds') or []) == 1 and c['meds'][0]['morning'] == 'حبة' and len(c['refills']) == 1, c)
    section('medicine sheet', t_meds)
    def t_shelf():
        nav(a, 'shop'); a.wait_for_timeout(1500); a.locator('[data-tour="shop3d-shelfcam"]').click(); a.wait_for_timeout(500); m = a.locator('.modal')
        m.locator('input[type=file]').last.set_input_files({'name': 's.png', 'mimeType': 'image/png', 'buffer': png()}); a.wait_for_timeout(2500)
        check('a sensible box is drawn, a broken one is dropped', m.locator('.shelf-box').count() == 1)
        m.locator('label', has_text='Paramax').locator('button').click(); a.wait_for_timeout(200); m.locator('[data-tour="shelf-box"]').click(); m.locator('.shelf-pic').scroll_into_view_if_needed(); a.wait_for_timeout(300)
        r = m.locator('.shelf-pic').bounding_box(); a.mouse.move(r['x'] + r['width'] * .5, r['y'] + r['height'] * .5); a.mouse.down(); a.mouse.move(r['x'] + r['width'] * .8, r['y'] + r['height'] * .7, steps=5); a.mouse.up(); a.wait_for_timeout(300); shot(a, 'shelf')
        check('box drawn by hand', m.locator('.shelf-box').count() == 2)
        m.locator('.modal-foot button.pri, button:has-text("ثبّتي المختار")').first.click(); a.wait_for_timeout(1500); s = a.evaluate(READ, 'shelfpics')
        check('photo kept with both boxes, items pinned', len(s) == 1 and len(s[0]['boxes']) == 2 and get(a, 'items', 't-a')['shelf'] == 'A' and len(s[0]['image']) < 400_000, [len(s), s and s[0]['boxes']])
        b = next((x['box'] for x in s[0]['boxes'] if x['itemId'] == 't-b'), None); check('drawn box is where the finger was', b and all(abs(x - y) < 25 for x, y in zip(b, [500, 500, 700, 800])), b)
        m.locator('input[type=file]').last.set_input_files({'name': 's.png', 'mimeType': 'image/png', 'buffer': png()}); until(a, lambda: m.locator('button:has-text("ثبّتي المختار")').count() == 1 and m.locator('button:has-text("ثبّتي المختار")').is_enabled()); m.locator('button:has-text("ثبّتي المختار")').click()
        check('second photo without Paramax box keeps the first for it', until(a, lambda: len(a.evaluate(READ, 'shelfpics')) == 2), [len(a.evaluate(READ, 'shelfpics')), m.inner_text()[-260:]])
    section('shelf photo', t_shelf)
    def t_pc():
        c = page(1366, 860); c.goto(B); c.wait_for_timeout(4000)  # the PC: sign in with the same name and PIN
        c.locator('[data-tour="cloud-login"] button:has-text("يمام")').first.click(); c.locator('input[type=password]').fill('1234'); c.locator('button:has-text("دخول")').click(); c.wait_for_timeout(16000); close_tours(c)
        for _ in range(20):
            if len(c.evaluate(READ, 'shelfpics')) == 2 and len(c.evaluate(READ, 'temps')) == 2: break
            c.wait_for_timeout(3000)
        check('PC received the shelf photos and the readings', len(c.evaluate(READ, 'shelfpics')) == 2 and len(c.evaluate(READ, 'temps')) == 2)
        nav(c, 'pos'); c.fill('[data-tour="pos-search"] input', 'Paramax'); c.wait_for_timeout(600); c.locator('.prod', has_text='Paramax').first.click(button='right'); c.wait_for_timeout(800); shot(c, 'pc-spot')
        check('PC: the medicine window shows its box on the photo', c.locator('[data-tour="shelf-spot"] .shelf-box.on').count() == 1 and c.locator('[data-tour="shelf-spot"] img').evaluate('(i) => i.naturalWidth > 0'))
        x = {k: next((y.get('meds') for y in pg.evaluate(READ, 'customers') if y['id'] == 't-cust'), 0) for k, pg in (('phone', a), ('pc', c))}; check('PC has the medicine sheet', bool(x['pc']) and x['phone'] == x['pc'], x)
    section('phone → PC', t_pc)
    check('no page errors', not errs, errs)
    br.close()
print(f'{len(ok)} ok, {len(bad)} failed'); raise SystemExit(1 if bad else 0)
