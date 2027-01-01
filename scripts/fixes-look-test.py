# What is on the screen tells the truth and can be read: the customer page shows every medicine, services without delivery while it is off,
# dark mode on the customer screen, tabs hidden at the edge, the report chart's direction and names, and the "debt over a month" alert.
# Against the real Worker (wrangler dev, fresh state):   BASE=http://127.0.0.1:8787/ [SHOTS=dir] python3 scripts/fixes-look-test.py
import io, json, os
from PIL import Image
from playwright.sync_api import sync_playwright
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data-safety-test.py')).read()
exec(src[:src.index('with sync_playwright()')])  # helpers of the data safety test
PUT = """([s, list]) => new Promise((res) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const t = r.result.transaction(s, 'readwrite'); for (const x of list) t.objectStore(s).put(x); t.oncomplete = () => { r.result.close(); res(1); }; }; })"""
DAY = 864e5; SHOTS = os.environ.get('SHOTS')
def shot(pg, n):
    if SHOTS: os.makedirs(SHOTS, exist_ok=True); pg.screenshot(path=f'{SHOTS}/{n}.png')
def lum(c): f = [(v / 255 / 12.92 if v / 255 <= .03928 else ((v / 255 + .055) / 1.055) ** 2.4) for v in c[:3]]; return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]
def white_on(pg, sel):
    """Contrast of white writing on the lightest part of the element (its real pixels, writing hidden)."""
    pg.add_style_tag(content=f'{sel} *{{color:transparent!important;fill:transparent!important;stroke:transparent!important}}'); pg.wait_for_timeout(200)
    im = Image.open(io.BytesIO(pg.locator(sel).first.screenshot())).convert('RGB'); w, h = im.size
    return min(1.05 / (lum(im.getpixel((int(w * x), int(h * y)))) + .05) for x in (.03, .25, .5, .75, .97) for y in (.08, .3, .5, .7, .92))
def pin(pg):
    if pg.locator('input[type=password]').count(): pg.locator('input[type=password]').first.fill('1234'); pg.keyboard.press('Enter'); pg.wait_for_timeout(1200)
    close_tours(pg)
def fresh(pg): pg.reload(); pg.wait_for_timeout(1800); pin(pg)  # rows written past the app are read again
CARD = {'name': 'صيدلية تجربة', 'address': '', 'phone': '0999000111', 'lang': 'ar', 'about': '', 'opens': '09:00', 'closes': '23:00', 'closedDay': -1, 'hoursNote': '', 'mapUrl': '', 'whatsapp': '',
        'services': 'استشارة صيدلانية مجانية\nقياس الضغط والسكري وتوصيل للبيت\nتوصيل للبيت\nأدوية الأمراض المزمنة', 'showPrices': True,
        'products': [{'id': f'p{i}', 'name': f'دوا {i:03d}', 'strength': '500mg', 'price': 1000, 'cat': 'حبوب', 'inStock': True} for i in range(134)] + [{'id': 'zz', 'name': 'ياسمينال', 'price': 900, 'inStock': True}]}

with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    def page(w=1366, h=860, **k):
        pg = br.new_context(viewport={'width': w, 'height': h}, **({'has_touch': True, 'is_mobile': True} if w < 500 else {}), **k).new_page()
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept()); return pg
    a = page(); a.goto(B); a.wait_for_timeout(3000)
    a.evaluate("localStorage.homeMore = '1'"); ins = a.locator('input.in'); ins.nth(0).fill('يمام'); ins.nth(1).fill('1234'); ins.nth(2).fill('1234'); a.check('input[type=checkbox]'); a.click('button.btn.pri'); close_tours(a); a.wait_for_timeout(5000); fresh(a)

    def store(w=1366, **k):
        card = {**CARD, **k.pop('card', {})}; pg = page(w, 844, **k)
        pg.add_init_script(f"localStorage.setItem('storePreview', {json.dumps(json.dumps(card))}); localStorage.setItem('storeTour', '1')")
        pg.goto(B + 'store#preview'); pg.wait_for_selector('.shop-grid'); pg.wait_for_timeout(800); return pg

    def catalogue():
        for w in (1366, 390):
            s = store(w); n = lambda: s.locator('.shop-card').count(); hint = lambda: s.inner_text('.shop-hint'); more = s.locator('[data-tour="store-more"]')
            check(f'{w}: 60 first, and the line says how many there really are', n() == 60 and '135' in hint() and '60' in hint(), (n(), hint()))
            more.scroll_into_view_if_needed(); s.wait_for_timeout(500); shot(s, f'store-more-{w}')
            box, grid = more.bounding_box(), s.locator('.shop-grid').bounding_box()
            check(f'{w}: the button is in view at the end of the list', '75' in more.inner_text() and box['y'] + box['height'] <= grid['y'] + grid['height'] and box['height'] >= 40, (box, grid))
            more.click(); s.wait_for_timeout(200); two = n(); more.click(); s.wait_for_timeout(200)
            check(f'{w}: "show more" reaches the last medicine', two == 120 and n() == 135 and not more.count() and s.locator('.shop-name', has_text='ياسمينال').count() == 1, (two, n()))
            s.fill('.store-search', 'ياسمينال'); s.wait_for_timeout(300); check(f'{w}: search covers all of them', n() == 1, n())
            s.fill('.store-search', '500mg'); s.wait_for_timeout(300); check(f'{w}: a new search starts from its first 60 and tells its own count', n() == 60 and '134' in hint(), (n(), hint())); s.context.close()
        s = store(); s.locator('.shop-add').first.click(); s.click('#cart'); s.wait_for_timeout(500)
        check('the basket shows the strength', '500mg' in s.inner_text('.sheet-line'), s.inner_text('.sheet-line')); s.context.close()
    section('catalogue', catalogue)

    def delivery():
        s = store(); t = s.inner_text('.ss'); check('delivery off: nothing about it, also in a saved text', 'توصيل' not in s.inner_text('.store') and 'قياس الضغط والسكري' in t and s.locator('.ss-item').count() == 3, t); s.context.close()
        s = store(card={'delivery': {'fee': 0}}); check('delivery on: listed', 'توصيل للبيت' in s.inner_text('.ss')); s.context.close()
        s = store(card={'delivery': {'fee': 0}, 'services': 'قياس الضغط'}); check('delivery on: added when the text does not have it', 'توصيل للبيت' in s.inner_text('.ss')); s.context.close()
        nav(a, 'settings'); a.click('.page-tabs [data-tab="store"]'); v = a.locator('label.field', has_text='الخدمات (كل').locator('textarea').input_value(); check('the ready-made services text has no delivery', 'توصيل' not in v and 'قياس الضغط' in v, v)
    section('delivery', delivery)

    st = a.context.storage_state(indexed_db=True)
    def dark():
        for theme in ('green', 'amber', 'charcoal'):
            s = store(color_scheme='dark', card={'theme': theme}); s.locator('.ss').scroll_into_view_if_needed(); s.wait_for_timeout(900); shot(s, f'services-dark-{theme}')
            k = [white_on(s, x) for x in ('.ss', '.sf')]; check(f'dark {theme}: services and footer are readable', min(k) >= 4.5, k); s.context.close()
        cart = {'lines': [{'name': 'بريفكتاروي 60 حبة', 'qty': 2, 'price': 1500}], 'discount': 0, 'total': 3000, 'due': 3000, 'method': 'cash', 'at': 1}
        def display(w, theme, os_dark, scheme):
            pg = page(w, 844, storage_state=st, color_scheme='dark' if os_dark else 'light'); pg.route('**/api/site/cart', lambda r: r.fulfill(json={'cart': {'data': json.dumps(cart), 'ago': 0}}))
            pg.goto(B); pg.wait_for_timeout(1800); pin(pg)
            for s, k, v in (('shared', 'theme', theme), ('settings', 'scheme', scheme)): r = next((x for x in rows(pg, s) if x['key'] == 'app'), {'key': 'app', 'value': {}}); pg.evaluate(PUT, [s, [{**r, 'value': {**r['value'], k: v}}]])
            pg.goto(B + '#display'); fresh(pg); pg.wait_for_selector('.cdisp-line'); pg.wait_for_timeout(600); shot(pg, f'display-{w}-{theme}-{scheme}-{"dark" if os_dark else "light"}'); k = white_on(pg, '.cdisp'); pg.context.close(); return k
        for w, theme, os_dark, scheme in ((1366, 'green', True, 'auto'), (1366, 'amber', False, 'dark'), (390, 'charcoal', True, 'auto')):
            k = display(w, theme, os_dark, scheme); check(f'customer screen, {theme}, {scheme}, device {"dark" if os_dark else "light"}: readable', k >= 4.5, k)
    section('dark', dark)

    def tabs():
        EDGE = "(e) => ['::before', '::after'].map((x) => +getComputedStyle(e, x).opacity)"
        for lang, scheme in (('ar', 'light'), ('en', 'dark')):
            pg = page(300, 700, storage_state=st, color_scheme=scheme); pg.goto(B); pg.wait_for_timeout(1800); pin(pg)
            r = next((x for x in rows(pg, 'settings') if x['key'] == 'app'), {'key': 'app', 'value': {}}); pg.evaluate(PUT, ['settings', [{**r, 'value': {**r['value'], 'lang': lang}}]]); fresh(pg)
            nav(pg, 'settings'); t = pg.locator('[data-tour="settings-tabs"]'); more = t.evaluate('(e) => e.scrollWidth - e.clientWidth'); e0 = t.evaluate(EDGE); shot(pg, f'tabs-{lang}-start')
            t.evaluate(f"(e) => {{ e.scrollLeft = {'-' if lang == 'ar' else ''}{more // 2}; }}"); pg.wait_for_timeout(300); e1 = t.evaluate(EDGE); shot(pg, f'tabs-{lang}-middle')
            t.evaluate(f"(e) => {{ e.scrollLeft = {'-' if lang == 'ar' else ''}9999; }}"); pg.wait_for_timeout(300); e2 = t.evaluate(EDGE); shot(pg, f'tabs-{lang}-end')
            check(f'{lang}: an arrow only where more tabs are hidden', more > 50 and e0 == [0, 1] and e1 == [1, 1] and e2 == [1, 0], (more, e0, e1, e2))
            pg.set_viewport_size({'width': 390, 'height': 844}); nav(pg, 'reports'); check(f'{lang}: no arrow when every tab is in view', pg.locator('.tabs').first.evaluate(EDGE) == [0, 0], pg.locator('.tabs').first.evaluate(EDGE)); pg.context.close()
    section('tabs', tabs)

    now = a.evaluate('Date.now()')
    def reports():
        a.evaluate(PUT, ['items', [{'id': i, 'name': 'بريفكتجربة', 'strength': n, 'price': 5e6, 'minStock': 0, 'rx': False, 'createdAt': 1} for i, n in (('k60', '60 حبة'), ('k30', '30 حبة'))]])
        a.evaluate(PUT, ['sales', [{'id': 's-' + i, 'no': 'T-' + i, 'at': now - d * DAY, 'lines': [{'itemId': i, 'name': 'بريفكتجربة', 'qty': 1, 'price': 5e6, 'cost': 1}], 'discount': 0, 'total': 5e6, 'paid': 5e6, 'method': 'cash'} for i, d in (('k60', 0), ('k30', 3))]])
        a.evaluate(PUT, ['batches', [{'id': 'b-k60', 'itemId': 'k60', 'qty': 3, 'cost': 1, 'expiry': '2020-01-01', 'createdAt': 1}]])
        fresh(a); nav(a, 'reports'); a.wait_for_timeout(1200); shot(a, 'reports-1366'); a.locator('.bars').first.scroll_into_view_if_needed(); a.click('.page-tabs [data-tab="items"]'); a.wait_for_timeout(400); top = a.locator('.card', has=a.locator('h2:text-is("الأكثر مبيعاً")')).inner_text()
        check('top sellers name both packs', '60 حبة' in top and '30 حبة' in top, top); check('the expiry report too', '60 حبة' in a.inner_text('[data-tour="rep-expiry"]'))
        a.click('.page-tabs [data-tab="sales"]'); a.wait_for_timeout(400)
        x = [a.locator('.bars').first.locator('.b').nth(i).bounding_box()['x'] for i in (0, -1)]; d = a.locator('.bars + .spread').first.locator('span').evaluate_all('(l) => l.map((e) => [e.innerText, e.getBoundingClientRect().x])'); s = a.locator('.dash-strip i.on').evaluate_all('(l) => l.map((e) => e.getBoundingClientRect().x)')
        check('chart, dates and day strip all run the same way', x[0] < x[1] and d[0][0] < d[1][0] and d[0][1] < d[1][1] and s[0] < s[-1], (x, d))
        with a.expect_download() as f: (a.click('[data-tour="rep-more"]'), a.click('button:has-text("تصدير المبيعات")'))
        check('the export too', 'بريفكتجربة 60 حبة x1' in open(f.value.path(), encoding='utf-8-sig').read())
    section('reports', reports)

    def debts():
        rowsL = [('new', 200, 1000, 'sale:1'), ('new', 150, -1000, 'payment:1'), ('new', 1, 500, 'sale:2'), ('part', 60, 1000, 'sale:3'), ('part', 40, 500, 'sale:4'), ('part', 5, -1200, 'payment:2'),
                 ('ret', 50, 400, 'sale:5'), ('ret', 2, 700, 'sale:6'), ('ret', 1, -700, 'return:6'), ('cover', 90, 1000, 'sale:7'), ('cover', 10, 300, 'sale:8'), ('cover', 3, -1000, 'payment:3')]
        a.evaluate(PUT, ['ledger', [{'id': f'l{i}', 'at': now - d * DAY - 1000, 'partyId': c, 'party': 'customer', 'delta': v, 'ref': r} for i, (c, d, v, r) in enumerate(rowsL)]])
        a.evaluate(PUT, ['customers', [{'id': c, 'name': 'زبون-' + c, 'balance': sum(v for x, _, v, _ in rowsL if x == c), 'createdAt': 1} for c in ('new', 'part', 'ret', 'cover')]])
        fresh(a); nav(a, 'home'); a.wait_for_timeout(1200); t = a.locator('[data-tour="smart-alerts"] button.r'); t.scroll_into_view_if_needed(); a.wait_for_timeout(900 if SHOTS else 0); shot(a, 'home-debts'); t = t.inner_text()
        check('an old debt that was cleared does not count against a new one', 'زبون-new' not in t and 'زبون-cover' not in t, t)
        check('part payments cover the oldest first: 40 days', 'زبون-part' in t and '40' in t.split('زبون-part')[1].split('زبون-')[0], t)
        check('a returned new invoice does not hide the old debt', 'زبون-ret' in t and '50' in t.split('زبون-ret')[1], t)
    section('debts', debts)
    check('no page errors', not errs, errs); br.close()
print(f'\n{len(ok)}/{len(ok) + len(bad)}'); raise SystemExit(1 if bad else 0)
