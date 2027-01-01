# End-to-end test of the 14 ideas (v0.35) against the real Worker (wrangler dev + fake GitHub, fresh state):
#   BASE=http://127.0.0.1:8787/ python3 scripts/ideas-test.py
# Each feature is checked on its own; AI answers come from a fake Gemini (route interception).
import json, os, base64
from playwright.sync_api import sync_playwright
B = os.environ.get('BASE', 'http://127.0.0.1:8787/')
PHOTO = os.environ.get('PHOTO', '/mnt/user-data/uploads/498b79c8-image.jpg')
READ = """(s) => new Promise((res) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const q = r.result.transaction(s).objectStore(s).getAll(); q.onsuccess = () => res(q.result); }; })"""
ok = []; bad = []
def check(name, cond, info=''):
    (ok if cond else bad).append(name + ('' if cond else '  → ' + str(info)[:200])); print(('✓ ' if cond else '✗ ') + name, '' if cond else info, flush=True)
def close_tours(pg):
    for _ in range(10):
        pg.wait_for_timeout(500)
        b = pg.locator(".tour button:has-text('إنهاء الجولة'), .tour button:has-text('خلصنا'), .tour button:has-text('تمام'), .tour button:has-text('تخطّى')")
        if not b.count(): break
        b.first.click()
def nav(pg, h): pg.evaluate(f"location.hash='{h}'"); pg.wait_for_timeout(900); close_tours(pg)
def close_modals(pg):
    for _ in range(4):
        x = pg.locator('.modal .modal-x, .modal button:has-text("إغلاق"), .modal button:has-text("إلغاء")')
        if not x.count(): break
        x.first.click(); pg.wait_for_timeout(300)
def section(name, fn):
    try: fn()
    except Exception as e: check(name + ' (ran without crashing)', False, e)

NAMES = []; SHELF = []
def gemini(route):
    body = route.request.post_data_json
    sysx = json.dumps(body.get('systemInstruction', body.get('system_instruction', '')), ensure_ascii=False)
    if 'photo of pharmacy shelves' in sysx: txt = json.dumps({"names": [{"name": n} for n in SHELF] + [{"name": "Unknownium"}]}, ensure_ascii=False)
    else: txt = 'تمام.'
    route.fulfill(status=200, content_type='application/json', body=json.dumps({"candidates": [{"content": {"parts": [{"text": txt}]}}]}))

with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    def page(w, h, touch=False, ctx=None, ua=None):
        c = ctx or br.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch, **({'user_agent': ua} if ua else {}))
        pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
        pg.route('**/generativelanguage.googleapis.com/**', gemini); return pg
    a = page(1366, 860); a.goto(B); a.wait_for_timeout(3000)
    a.evaluate("localStorage.homeMore = '1'"); ins = a.locator("input.in"); ins.nth(0).fill("يمام"); ins.nth(1).fill("1234"); ins.nth(2).fill("1234"); a.check("input[type=checkbox]"); a.click("button.btn.pri"); close_tours(a); a.wait_for_timeout(9000); close_tours(a)
    items = a.evaluate(READ, 'items'); NAMES += [i['name'] for i in items]; SHELF = [i['name'] + ' ' + i['strength'] for i in items[:2]]
    check('setup: sample items', len(items) > 20, len(items))
    # admin (AI settings) + a fake key
    a.evaluate("""() => new Promise((res) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const t = r.result.transaction('users', 'readwrite'); const s = t.objectStore('users'); s.getAll().onsuccess = (e) => { for (const u of e.target.result) { u.role = 'admin'; s.put(u); } t.oncomplete = res; }; }; })""")
    a.reload(); a.wait_for_timeout(3000); close_tours(a)
    nav(a, 'settings'); a.click('.page-tabs [data-tab="devices"]'); a.wait_for_timeout(300)
    a.locator('select:has(option[value=gemini])').first.select_option('gemini'); a.wait_for_timeout(200)
    a.locator('label:has-text("API key") input').first.fill('test-key'); a.locator('button:has-text("حفظ")').first.click(); a.wait_for_timeout(1200)
    with_bc = next(i for i in items if i.get('barcode') and not i.get('rx'))

    # --- barcode in item details (Sell and Medicines)
    def t_barcode():
        nav(a, 'pos'); a.fill('[data-tour="pos-search"] input', with_bc['name']); a.wait_for_timeout(600)
        a.locator('.prod', has_text=with_bc['name']).first.click(button='right'); a.wait_for_timeout(500)
        check('sell: "i" opens details with barcode bars', a.locator('.modal [data-tour="item-barcode"] svg').count() == 1)
        close_modals(a)
        nav(a, 'items'); a.fill('input.in >> nth=0', with_bc['name']); a.wait_for_timeout(500)
        a.locator('[data-tour="items-list"] tbody tr', has_text=with_bc['name']).first.click(); a.wait_for_timeout(600)
        check('medicines: item window shows barcode bars', a.locator('.modal [data-tour="item-barcode"] svg').count() >= 1)
    section('barcode', t_barcode)

    # --- 12 controlled drugs: tick, then a sale needs the prescription
    def t_controlled():
        cb = a.locator('[data-tour="item-controlled"] input[type=checkbox]')
        check('item window: controlled checkbox', cb.count() == 1)
        cb.check(); a.locator('.modal button.btn.pri').last.click(); a.wait_for_timeout(800); close_modals(a)
        it = next(i for i in a.evaluate(READ, 'items') if i['id'] == with_bc['id'])
        check('item saved as controlled', it.get('controlled') is True, it.get('controlled'))
        nav(a, 'pos'); a.fill('[data-tour="pos-search"] input', with_bc['name']); a.wait_for_timeout(500)
        a.locator('.prod', has_text=with_bc['name']).first.click(); a.wait_for_timeout(400)
        a.locator('button:has-text("إتمام البيع")').first.click(); a.wait_for_timeout(700)
        m = a.locator('[data-tour="pos-controlled"]')
        check('checkout asks for the prescription', m.count() == 1)
        n0 = len(a.evaluate(READ, 'sales'))
        a.locator('.modal button:has-text("سجّلي وكمّلي البيع")').click(); a.wait_for_timeout(500)
        check('no sale without doctor/patient/photo', len(a.evaluate(READ, 'sales')) == n0)
        a.locator('.modal label:has-text("اسم الطبيب") input').fill('د. سمير'); a.locator('.modal label:has-text("اسم المريض") input').fill('خالد')
        a.locator('.modal input[type=file]').last.set_input_files(PHOTO); a.wait_for_timeout(1500)
        a.locator('.modal button:has-text("سجّلي وكمّلي البيع")').click(); a.wait_for_timeout(1500); close_modals(a)
        check('controlled sale done', len(a.evaluate(READ, 'sales')) == n0 + 1)
        nav(a, 'rx'); a.click('.page-tabs [data-tab="logs"]'); a.click('[data-log="controlled"]'); a.wait_for_timeout(700)
        t = a.locator('[data-tour="rx-controlled"]').inner_text()
        check('controlled log shows patient and doctor', 'خالد' in t and 'سمير' in t, t[:200])
    section('controlled', t_controlled)

    # --- 9 staff stats, 8 delivery settings
    def t_settings():
        nav(a, 'settings'); a.click('.page-tabs [data-tab="staff"]'); a.wait_for_timeout(500)
        check('staff: invoices and sales per employee', a.locator('[data-tour="staff-stats"]').count() >= 1)
        a.click('.page-tabs [data-tab="store"]'); a.wait_for_timeout(300); d = a.locator('[data-tour="settings-delivery"]'); d.locator('input[type=checkbox]').first.check(); a.wait_for_timeout(200)
        d.locator('input[inputmode], input[type=number]').first.fill('5000'); a.wait_for_timeout(200)
        a.locator('[data-tour="settings-save"] button:has-text("حفظ"), button:has-text("حفظ")').first.click(); a.wait_for_timeout(1200)
        st = next((x for x in a.evaluate(READ, 'shared') if x.get('key') == 'app'), {})
        store = (st.get('value') or st).get('store', {}) if isinstance(st, dict) else {}
        check('delivery fee saved', store.get('deliveryOn') and store.get('deliveryFee') == 5000, store)
        a.click('.page-tabs [data-tab="devices"]'); a.wait_for_timeout(300); check('settings: Android app links', a.locator('[data-tour="settings-apk"] a[href$="yamam-pharmacy.apk"]').count() == 1 and a.locator('[data-tour="settings-apk"] a[href$="yamam-store.apk"]').count() == 1)
    section('settings', t_settings)

    # --- 10 profit by supplier
    def t_reports():
        nav(a, 'reports'); a.wait_for_timeout(800)
        a.click('.page-tabs [data-tab="items"]'); a.wait_for_timeout(400); check('reports: profit by supplier', a.locator('[data-tour="rep-suppliers"]').count() == 1)
    section('reports', t_reports)

    # --- 6 customer card → scan at the till
    def t_card():
        nav(a, 'customers'); a.locator('[data-tour="customers-list"] tbody tr, .tbl tbody tr').first.click(); a.wait_for_timeout(700)
        a.locator('[data-tour="cust-card-btn"]').click(); a.wait_for_timeout(600)
        card = a.locator('[data-tour="cust-card"]')
        txt = card.inner_text(); import re; code = (re.search(r'C[A-Z0-9]{9}', txt) or [None])[0]
        check('customer card with code and barcode', bool(code) and card.locator('svg').count() >= 1, txt[:120])
        close_modals(a); close_modals(a)
        nav(a, 'pos'); a.fill('[data-tour="pos-search"] input', NAMES[6]); a.wait_for_timeout(400); a.locator('.prod').first.click(); a.wait_for_timeout(300)
        a.fill('[data-tour="pos-search"] input', code); a.press('[data-tour="pos-search"] input', 'Enter'); a.wait_for_timeout(600)
        sel = a.evaluate("[...document.querySelectorAll('select')].map(s=>s.value).join(',')")
        cust = a.evaluate(READ, 'customers'); cid = next(c['id'] for c in cust if 'C' + ''.join(ch for ch in c['id'] if ch.isalnum())[:9].upper() == code)
        check('scanning the card picks the customer', cid in sel, sel[:120])
    section('card', t_card)

    # --- 14 injections
    def t_inj():
        nav(a, 'rx'); a.click('.page-tabs [data-tab="logs"]'); a.click('[data-log="injections"]'); a.wait_for_timeout(500)
        a.locator('[data-tour="inj-new"]').click(); a.wait_for_timeout(500)
        a.locator('.modal label:has-text("المريض") input').fill('ريم'); a.locator('.modal label:has-text("الدوا") input').fill(NAMES[3]); a.locator('.modal label:has-text("الجرعة") input').fill('1 أمبولة')
        a.locator('.modal button.btn.pri').last.click(); a.wait_for_timeout(800)
        inj = a.evaluate(READ, 'injections')
        check('injection recorded and listed', len(inj) == 1 and 'ريم' in a.locator('[data-tour="rx-injections"]').inner_text(), inj)
    section('injections', t_inj)

    # --- 4 count by camera (button only: no camera headless)
    def t_count():
        nav(a, 'items'); a.locator('button:has-text("الجرد")').first.click(); a.wait_for_timeout(600)
        b = a.locator('button:has-text("جرد جديد"), button:has-text("ابدأ جرد")')
        if b.count(): b.first.click(); a.wait_for_timeout(800)
        check('count: camera counting button', a.locator('[data-tour="count-boxscan"]').count() == 1)
    section('count', t_count)

    # --- 1 shelf photo → AI names → places saved
    def t_shelf():
        nav(a, 'shop'); a.wait_for_timeout(1500)
        a.locator('[data-tour="shop3d-shelfcam"]').click(); a.wait_for_timeout(500)
        a.locator('.modal select').first.select_option('B')
        a.locator('.modal input[type=file]').last.set_input_files(PHOTO); a.wait_for_timeout(3500)
        rows = a.locator('.modal input[type=checkbox]').count()
        check('shelf photo: names read and matched', rows >= 2, rows)
        a.locator('.modal button.btn.pri').last.click(); a.wait_for_timeout(800)
        on = [i['name'] for i in a.evaluate(READ, 'items') if i.get('shelf') == 'B']
        check('shelf photo: medicines placed on shelf B', set(NAMES[:2]) <= set(on), on)
        close_modals(a)
        check('shop page: Android app link', a.locator('[data-tour="shop-apk"]').count() == 1)
    section('shelf', t_shelf)

    # --- 13 customer display: a second device shows the till live
    def t_display():
        b = page(1024, 700); b.goto(B + '#display'); b.wait_for_timeout(3000)
        locked = b.locator('input[inputmode=numeric], input[type=password]').count() > 0
        if locked:
            b.locator('input[inputmode=numeric], input[type=password]').first.fill('1234'); b.keyboard.press('Enter'); b.wait_for_timeout(2500)
            b.evaluate("location.hash='display'"); b.wait_for_timeout(1500)
        check('display page opens', b.locator('[data-tour="display"]').count() == 1, b.url)
        nav(a, 'pos'); a.fill('[data-tour="pos-search"] input', NAMES[5][:6]); a.wait_for_timeout(500); a.locator('.prod').first.click()
        found = False
        for _ in range(12):
            b.wait_for_timeout(1000)
            if NAMES[5][:6] in b.locator('[data-tour="display"]').inner_text(): found = True; break
        check('display shows the item being sold', found, b.locator('[data-tour="display"]').inner_text()[:200])
        a.click('[data-tour="pos-clear"]'); a.wait_for_timeout(800)
        a.locator('[data-tour="topbar-menu"]').click(); a.wait_for_timeout(400)
        check('user menu: install the app', a.locator('[data-tour="topbar-install"]').count() == 1)
        a.keyboard.press('Escape'); a.locator('.top-menu-bg').click() if a.locator('.top-menu-bg').count() else None
    section('display', t_display)

    # --- 7/8 store: offers, delivery, dove, reorder link, apps
    def t_store():
        for _ in range(20):
            card = a.evaluate("fetch('./api/store').then(r=>r.ok?r.json():{})")
            if card.get('delivery'): break
            a.wait_for_timeout(2000)
            if _ == 3: a.evaluate("dispatchEvent(new Event('focus'))")
        check('customer page card has the delivery fee', (card.get('delivery') or {}).get('fee') == 5000, card.get('delivery'))
        android = 'Mozilla/5.0 (Linux; Android 14; SM-T970) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'
        c = page(390, 844, touch=True, ua=android)
        it = items[8]
        link = B + 'store#reorder=' + base64.urlsafe_b64encode(json.dumps([{"i": it['id'], "n": it['name'], "q": 1}], ensure_ascii=False).encode()).decode().rstrip('=')
        c.goto(B + 'store'); c.evaluate("localStorage.setItem('storeTour','1')"); c.goto(link); c.wait_for_timeout(4000)
        for _ in range(8):
            x = c.locator('.store-tour button, .tour button')
            if not x.count(): break
            x.last.click(); c.wait_for_timeout(300)
        check('store: 3D dove instead of the cross', c.locator('[data-tour="store-dove"]').count() == 1)
        check('store: install notice floats at the top', c.locator('.store-install-float').count() == 1 and c.locator('.store-install-float').bounding_box()['y'] < 40)
        check('store: Android app download on Android', c.locator('[data-tour="store-apk"][href$="yamam-store.apk"]').count() == 1)
        txt = c.locator('body').inner_text()
        check('store: reorder link puts the medicine in the basket', it['name'] in txt and 'reorder' not in c.url, c.url)
        dl = c.locator('[data-tour="store-delivery"] input[type=checkbox]')
        check('store: delivery option in the basket', dl.count() == 1)
        dl.check(); c.wait_for_timeout(200)
        c.locator('[data-tour="store-delivery"] input.in').first.fill('المزة، بناية 4')
        c.locator('input[autocomplete=name]:visible').first.fill('سامي'); c.locator('input[autocomplete=tel]:visible').first.fill('0933123456')
        c.locator('button:visible:has-text("ابعت الطلب"), button:visible:has-text("اطلب")').last.click(); c.wait_for_timeout(3000)
        c.keyboard.press('Escape'); c.wait_for_timeout(300)
        if c.locator('.sheet-bg.on').count(): c.locator('.sheet-bg.on').click(position={'x': 5, 'y': 5}); c.wait_for_timeout(400)
        c.locator('.store-install-float .sheet-x').click(); c.wait_for_timeout(300)
        check('store: × hides the install notice', c.locator('.store-install-float').count() == 0)
        got = False
        for _ in range(30):
            a.wait_for_timeout(3000)
            rx = a.evaluate(READ, 'prescriptions')
            if any((r.get('delivery') or {}).get('address', '').startswith('المزة') for r in rx): got = True; break
        check('online order arrives with the delivery address', got)
        nav(a, 'rx'); a.click('.page-tabs [data-tab="delivery"]'); a.wait_for_timeout(600)
        check('delivery tab lists it', 'المزة' in a.locator('body').inner_text())
        # dispensing it: the delivery fee goes on the invoice and into the total
        a.locator('.card', has_text='المزة').last.click(); a.wait_for_timeout(700)
        a.locator('.modal button:has-text("اصرف للبيع")').click(); a.wait_for_timeout(1500); close_tours(a)
        fv = a.locator('[data-tour="pos-fee"] input').input_value() if a.locator('[data-tour="pos-fee"]').count() else ''
        check('dispensing puts the delivery fee on the invoice', fv == '5000', fv)
        n0 = len(a.evaluate(READ, 'sales'))
        a.locator('button:has-text("إتمام البيع")').first.click(); a.wait_for_timeout(1500)
        if a.locator('[data-tour="pos-controlled"]').count(): close_modals(a)
        sales = sorted(a.evaluate(READ, 'sales'), key=lambda x: x['at'])
        last = sales[-1] if len(sales) > n0 else {}
        check('sale total includes the fee', last.get('fee') == 5000 and abs(last['total'] - (sum(l['qty'] * l['price'] for l in last['lines']) - last['discount'] + 5000)) < 1, {k: last.get(k) for k in ('fee', 'total', 'discount')})
        check('receipt shows the delivery fee', 'أجرة التوصيل' in a.locator('.modal').inner_text() if a.locator('.modal').count() else False)
        close_modals(a)
        # weekly offers: make one, then the published page shows it
        it2 = items[10]
        a.evaluate("""(id) => new Promise((res) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const t = r.result.transaction('offers', 'readwrite'); t.objectStore('offers').put({ id: 'o-test', name: 'عرض الأسبوع', kind: 'pct', pct: 15, itemIds: [id], active: true, from: '', to: '', updatedAt: Date.now(), _dirty: 1 }); t.oncomplete = res; }; })""", it2['id'])
        a.reload(); a.wait_for_timeout(12000); close_tours(a)
        card = a.evaluate("fetch('./api/store').then(r=>r.json())")
        check('weekly offers published to the customer page', any(o.get('name') == 'عرض الأسبوع' for o in card.get('offers') or []), card.get('offers'))
    section('store', t_store)

    # --- dove logo in the app
    def t_logo():
        nav(a, 'home')
        check('app brand shows the dove', a.locator('.side svg path[d^="M48.5 56"], header svg path[d^="M48.5 56"], svg path[d^="M48.5 56"]').count() >= 1)
    section('logo', t_logo)

    check('no page errors', not errs, errs[:3])
    br.close()
print(f'\n{len(ok)} ✓   {len(bad)} ✗'); [print('✗', b) for b in bad]
