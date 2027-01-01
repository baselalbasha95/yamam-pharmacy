# v0.39 in the browser: bonus and cheapest supplier, debt limit, pregnancy note, expired loss, daily count, duty nights, the dollar.
#   BASE=http://127.0.0.1:8787/ SHOTS=/tmp/x python3 scripts/v39-test.py      (wrangler dev, fresh state)
import os, time, json, datetime as D
from playwright.sync_api import sync_playwright
B = os.environ.get('BASE', 'http://127.0.0.1:8787/'); SHOTS = os.environ.get('SHOTS')
READ = """(s) => new Promise((res) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const q = r.result.transaction(s).objectStore(s).getAll(); q.onsuccess = () => { res(q.result); r.result.close(); }; }; })"""
PUT = """(d) => new Promise((res) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const t = r.result.transaction(Object.keys(d), 'readwrite'); for (const [s, rows] of Object.entries(d)) for (const x of rows) t.objectStore(s).put({ ...x, updatedAt: Date.now(), _dirty: 1 }); t.oncomplete = () => { r.result.close(); res(1); }; }; })"""
ok = []; bad = []; now = int(time.time() * 1000); day = 864 * 10**5
def check(name, cond, info=''): (ok if cond else bad).append(name); print(('✓ ' if cond else '✗ ') + name, '' if cond else str(info)[:500], flush=True)
def close_tours(pg):
    for _ in range(10):
        pg.wait_for_timeout(300); b = pg.locator(".tour button:has-text('إنهاء الجولة'), .tour button:has-text('خلصنا'), .tour button:has-text('تمام'), .tour button:has-text('تخطّى')")
        if not b.count(): break
        b.first.click()
N = {'a': ('ألفادول', 14400, 10, 10000), 'b': ('بيتافين', 7200, 4, 5000), 'c': ('سيتامول', 3000, 20, 2000)}
def line(i, q, c, **k): return {'itemId': i, 'name': N[i][0], 'qty': q, 'cost': c, 'expiry': '2029-01-01', **k}
batches = [{'id': i + '1', 'itemId': i, 'qty': n[2], 'expiry': '2029-01-01', 'cost': n[3], 'createdAt': now} for i, n in N.items()] + [{'id': 'x1', 'itemId': 'c', 'qty': 0, 'expiry': '2026-01-01', 'cost': 2000, 'createdAt': now}, {'id': 'x2', 'itemId': 'c', 'qty': 0, 'expiry': '2026-02-01', 'cost': 2500, 'createdAt': now}, {'id': 'x3', 'itemId': 'b', 'qty': 2, 'expiry': '2026-03-01', 'cost': 5000, 'createdAt': now}]
adj = [('x1', -3, 40), ('x2', -2, 2)]
SEED = {'items': [{'id': i, 'name': n[0], 'price': n[1], 'minStock': 1, 'rx': False, 'notDrug': True, 'barcode': '62' + i * 5, 'category': 'تجربة', 'createdAt': now, **({'officialPrice': 7500} if i == 'b' else {})} for i, n in N.items()], 'batches': batches,
        'moves': [{'id': 'm' + b['id'], 'at': now, 'batchId': b['id'], 'itemId': b['itemId'], 'delta': b['qty'], 'ref': 'opening'} for b in batches if b['qty']] + [y for bid, q, d in adj for y in ({'id': 'o' + bid, 'at': now - 90 * day, 'batchId': bid, 'itemId': 'c', 'delta': -q, 'ref': 'opening'}, {'id': 'e' + bid, 'at': now - d * day, 'batchId': bid, 'itemId': 'c', 'delta': q, 'ref': 'expired'})],
        'adjusts': [{'id': 'j' + bid, 'at': now - d * day, 'itemId': 'c', 'batchId': bid, 'delta': q, 'reason': 'expired'} for bid, q, d in adj],
        'suppliers': [{'id': 's1', 'name': 'مستودع الشام', 'balance': 0, 'createdAt': now}, {'id': 's2', 'name': 'مستودع حلب', 'balance': 0, 'createdAt': now}],
        'purchases': [{'id': 'p1', 'at': now - 9 * day, 'supplierId': 's1', 'supplierName': 'مستودع الشام', 'lines': [line('a', 5, 10000)], 'total': 50000, 'paid': 50000}, {'id': 'p2', 'at': now - 5 * day, 'supplierId': 's2', 'supplierName': 'مستودع حلب', 'lines': [line('a', 5, 12000)], 'total': 60000, 'paid': 60000}],
        'customers': [{'id': 'k', 'name': 'سعاد التجربة', 'phone': '0999', 'balance': 8000, 'createdAt': now}], 'ledger': [{'id': 'l1', 'at': now - 9 * day, 'party': 'customer', 'partyId': 'k', 'amount': 8000, 'ref': 'opening'}]}
quotes = {'list': [{'source': 'LiraScope', 'kind': 'market', 'rate': 144, 'date': '2026-12-24T10:00:00.000Z'}, {'source': 'currency-api', 'kind': 'approx', 'rate': 129.97}]}
with sync_playwright() as p:
    br = p.chromium.launch(); cx = br.new_context(viewport={'width': 1366, 'height': 900}, timezone_id='Asia/Damascus', service_workers='block'); pg = cx.new_page(); pg.set_default_timeout(8000); errs = []; asked = []; say = [True]
    cx.route('**/api/rate', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps(quotes)))
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: (asked.append(d.message), d.accept() if say[0] else d.dismiss()))
    rows = lambda s: pg.evaluate(READ, s); one = lambda s, i: next(x for x in rows(s) if x.get('id', x.get('key')) == i); flat = lambda sel: ' '.join(pg.locator(sel).first.inner_text().split())
    def nav(h): pg.evaluate("location.hash='home'"); pg.wait_for_timeout(300); h != 'home' and pg.evaluate(f"location.hash='{h}'"); pg.wait_for_timeout(700); close_tours(pg)
    def shot(n, sel=None):
        if SHOTS:
            for w in (1366, 390): pg.set_viewport_size({'width': w, 'height': 900}); pg.wait_for_timeout(400); sel and pg.locator(sel).first.scroll_into_view_if_needed(); pg.screenshot(path=f'{SHOTS}/{n}-{w}.png')
            pg.set_viewport_size({'width': 1366, 'height': 900})
    def close(): pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    def start():
        pg.reload(); pg.wait_for_timeout(1500)
        if pg.locator('button:text-is("OK")').count(): pg.keyboard.type('1234'); pg.keyboard.press('Enter')
        pg.wait_for_timeout(2000); close_tours(pg); pg.wait_for_timeout(700); close_tours(pg)
    pg.goto(B); pg.wait_for_timeout(2500); pg.evaluate("localStorage.homeMore = '1'"); ins = pg.locator('input.in'); ins.nth(0).fill('يمام'); ins.nth(1).fill('1234'); ins.nth(2).fill('1234'); pg.click('button.btn.pri'); close_tours(pg); pg.wait_for_timeout(1200)
    pg.evaluate(PUT, SEED); start()

    # 2: the bonus and who is cheaper
    nav('suppliers'); pg.locator('[data-tour="suppliers-receive"]').first.click(); pg.wait_for_timeout(700); m = pg.locator('.modal'); m.locator('select').first.select_option('s2')
    m.locator('button:has-text("سطر")').click(); pg.wait_for_timeout(300); fld = lambda t: m.locator(f'label:has-text("{t}")').locator('input, select').first
    fld('الصنف').select_option('a'); fld('الكمية').fill('12'); fld('منها هدية').fill('2'); fld('كلفة الوحدة').fill('13,200'); fld('الانتهاء').fill('2029-06-01'); pg.wait_for_timeout(500); t = ' '.join(m.inner_text().split())
    check('12 boxes, 2 free: 11,000 each, invoice 132,000', '11,000' in t and '132,000' in t, t[-500:]); check('says it is cheaper elsewhere', 'مستودع الشام' in flat('[data-tour="receive-cheaper"]') and '10,000' in flat('[data-tour="receive-cheaper"]')); shot('receive', '[data-tour="receive-cheaper"]')
    m.locator('.modal-foot button.pri').click(); pg.wait_for_timeout(900); check('received: 12 boxes at the real cost, debt for the 10 paid ones', any(x['qty'] == 12 and x['cost'] == 11000 for x in rows('batches')) and one('suppliers', 's2')['balance'] == 132000, one('suppliers', 's2'))
    nav('suppliers'); pg.click('[data-tour="suppliers-more"]'); pg.click('[data-tour="suppliers-find"]'); pg.wait_for_timeout(400); pg.locator('.main input.in').first.fill('ألفادول'); pg.wait_for_timeout(700); t = flat('.main'); check('who has it: the cheapest is first and marked', pg.locator('[data-tour="find-best"]').count() == 1 and t.index('مستودع الشام') < t.index('مستودع حلب'), t[-600:]); shot('find', '[data-tour="find-best"]')
    # 3 + 7: limit and care
    close(); nav('customers'); pg.locator('text=سعاد التجربة').first.click(); pg.wait_for_timeout(700); pg.locator('[data-tour="cust-limit"] input').first.fill('20,000'); pg.locator('select[data-tour="cust-care"]').first.select_option('pregnant'); pg.wait_for_timeout(300); shot('customer', '[data-tour="cust-care"]')
    pg.locator('.modal-foot button:has-text("حفظ")').first.click(); pg.wait_for_timeout(700); c = one('customers', 'k'); check('limit and note saved', c.get('debtLimit') == 20000 and c.get('care') == 'pregnant', c); close()
    nav('pos'); pg.locator('.prod:has-text("ألفادول")').first.click(); pg.wait_for_timeout(300); sel = pg.locator('#cart select').filter(has=pg.locator('option:has-text("سعاد")')); sel.first.select_option('k') if sel.count() else (pg.locator('#cart input').first.fill('سعاد'), pg.locator('text=سعاد التجربة').first.click()); pg.wait_for_timeout(700)
    check('the pregnancy note is on the invoice', pg.locator('[data-tour="pos-care"], [data-safety="care"]').count() > 0, flat('#cart')); shot('pos', '#cart')
    pg.click('[data-paid="other"]'); paid = pg.locator('#cart label:has-text("المدفوع") input, #cart .field:has-text("المدفوع") input'); check('paid box found', paid.count() > 0, pg.locator('#cart').inner_text())
    if paid.count():
        paid.first.fill('0'); n = len(rows('sales')); asked.clear(); say[0] = False; pg.click('#cart button:text-is("إتمام البيع")'); pg.wait_for_timeout(800)
        check('over the limit: asks, and No sells nothing', len(asked) == 1 and '20' in asked[0] and len(rows('sales')) == n, asked); say[0] = True; pg.click('#cart button:text-is("إتمام البيع")'); pg.wait_for_timeout(1200)
        check('Yes sells and is logged', one('customers', 'k')['balance'] == 22400 and any(a.get('action') == 'debt-limit' for a in rows('audit')), (one('customers', 'k'), asked)); close()

    # 5: what expired cost
    nav('reports'); pg.click('.page-tabs [data-tab="items"]'); pg.wait_for_timeout(400); t = flat('[data-tour="rep-loss"]'); check('loss: 3×2000 + 2×2500', '11,000' in t and 'أكتر من مرة' in t and '10,000' in t, t); shot('loss', '[data-tour="rep-loss"]')
    pg.locator('[data-tour="rep-loss"] .bars button').last.click(); pg.wait_for_timeout(300); t2 = flat('[data-tour="rep-loss"]'); exp = sum(-q * (2000 if b == 'x1' else 2500) for b, q, d in adj if time.strftime('%Y-%m', time.localtime(now / 1000 - d * 86400)) == time.strftime('%Y-%m')); check('one month alone', f'{exp:,}' in t2, t2)

    # 6: the daily count
    nav('home'); hour = D.datetime.now(D.timezone(D.timedelta(hours=3))).hour
    if hour >= 8: pg.locator('[data-tour="home-daily"]').click(); pg.wait_for_timeout(600)
    else: nav('items/count')
    pg.locator('[data-tour="count-daily"] button.pri').click(); pg.wait_for_timeout(700); L = pg.locator('[data-daily]'); check('three to count, stock not shown', L.count() == 3 and 'التطبيق' not in flat('[data-tour="count-daily"]').split('قديش')[0][60:], flat('[data-tour="count-daily"]'))
    stock = lambda i: sum(b['qty'] for b in rows('batches') if b['itemId'] == i)
    for i, v in (('a', stock('a')), ('b', 5), ('c', stock('c'))): r = pg.locator(f'[data-daily="{i}"]'); r.locator('input').first.fill(str(v)); r.locator('button').first.click(); pg.wait_for_timeout(400)
    check('a match is ticked, a difference is shown and nothing changed yet', 'مطابق' in flat('[data-daily="a"]') and '6' in flat('[data-daily="b"]') and stock('b') == 6, (flat('[data-daily="b"]'), stock('b'))); shot('daily', '[data-tour="count-daily"]')
    pg.locator('[data-daily="b"] button:has-text("صلّحي")').click(); pg.wait_for_timeout(700); check('corrected, and the day is done', stock('b') == 5 and 'خلص' in flat('[data-tour="count-daily"]'), (stock('b'), flat('[data-tour="count-daily"]'))); check('not among the full counts', 'daily' not in pg.locator('.main').inner_text()); nav('home'); check('the home button is gone', not pg.locator('[data-tour="home-daily"]').count())

    # 8: duty nights
    nav('settings'); pg.click('.page-tabs [data-tab="store"]'); d = pg.locator('[data-tour="settings-duty"]'); d.scroll_into_view_if_needed(); d.locator('input[type=time]').fill('02:30'); d.locator('button:has-text("ضيفي")').click(); d.locator('button:has-text("ضيفي")').click(); pg.wait_for_timeout(300); check('two nights listed', d.locator('.chip').count() == 2, d.inner_text()); shot('duty', '[data-tour="settings-duty"]')
    pg.locator('[data-tour="settings-save"] button.pri, [data-tour="settings-save"].pri').first.click(); pg.wait_for_timeout(700); st = one('shared', 'app')['value']['store']; check('saved', len(st['duty']) == 2 and st['duty'][0]['until'] == '02:30', st.get('duty'))

    # 4: the dollar
    nav('items'); pg.click('.page-tabs [data-tab="prices"]'); pg.click('[data-tour="items-dollar"]'); pg.wait_for_timeout(1500); r = one('shared', 'usd')['value']; check('market rate taken, in the lira of the prices (old)', r['rate'] == 14400 and r['old'] and r['auto'], r); t = flat('.modal'); check('shows market and approximate', '14,400' in t and '12,997' in t, t); shot('dollar')
    pg.locator('[data-tour="dollar-link"] button').first.click(); pg.wait_for_timeout(600); it = one('items', 'a'); check('linked: 14400 = 1 $', it['usd'] == 1, it); check('nothing to change yet', not pg.locator('[data-tour="dollar-list"]').count())
    inp = pg.locator('[data-tour="dollar-rate"] input[inputmode]').first; inp.fill('15840'); pg.locator('[data-tour="dollar-rate"] button:has-text("احفظي")').click(); pg.wait_for_timeout(700); rw = [' '.join(x.split()) for x in pg.locator('[data-tour="dollar-list"] tbody tr').all_inner_texts()]
    check('+10%: 15,850 and the one above the official price is not ticked', any('15,850' in x for x in rw) and any('فوق الرسمي' in x for x in rw) and pg.locator('[data-tour="dollar-list"] input:checked').count() == len(rw) - 1, rw); check('no price moved by itself', one('items', 'a')['price'] == 14400); shot('dollar2', '[data-tour="dollar-list"]')
    pg.click('[data-tour="dollar-apply"]'); pg.wait_for_timeout(900); a, b = one('items', 'a'), one('items', 'b'); check('approved ones changed, the dollar price stays', a['price'] == 15850 and a['usd'] == 1 and b['price'] == 7200, (a, b)); close()
    pg.click('[data-tour="items-pricechange"]'); pg.wait_for_timeout(500); pg.click('[data-tour="price-undo"] button'); pg.wait_for_timeout(800); a = one('items', 'a'); check('undo gives the old price back', a['price'] == 14400 and a['usd'] == 1, a); close(); nav('home'); check('home says the dollar moved', pg.locator('[data-tour="auto-dollar"]').count() == 1, flat('.main')); shot('home', '[data-tour="auto-dollar"]')
    pg.locator('[data-tour="auto-dollar"] button').click(); pg.wait_for_timeout(900); check('opens the window', pg.locator('[data-tour="dollar-rate"]').count() == 1); pg.locator('[data-tour="dollar-rate"] select').last.select_option('new'); pg.wait_for_timeout(700); a = one('items', 'a'); check('other lira: rate and dollar price move together', one('shared', 'usd')['value']['rate'] == 158.4 and abs(a['usd'] - 100) < 1e-6 and a['price'] == 14400, (one('shared', 'usd'), a)); pg.locator('[data-tour="dollar-rate"] select').last.select_option('old'); pg.wait_for_timeout(500); close()
    pg.click('.page-tabs [data-tab="items"]') if pg.locator('.page-tabs [data-tab="items"]').count() else None; pg.locator('td b:has-text("ألفادول")').first.click(); pg.wait_for_timeout(600); u = pg.locator('[data-tour="item-usd"]'); u.locator('input:not([type=checkbox])').fill('2'); pg.wait_for_timeout(200); shot('itemusd', '[data-tour="item-usd"]'); pg.click('.modal button:text-is("حفظ")'); pg.wait_for_timeout(600); a = one('items', 'a'); check('typing dollars in the item window', a['usd'] == 2 and a['price'] == 31700, a)

    # typed key by key: a limit or a rejected half number must not spoil what is typed
    def type_in(loc, t): loc.click(); loc.press('Control+a'); loc.press('Backspace'); loc.press_sequentially(t, delay=20); pg.wait_for_timeout(100)
    def open_a(): pg.click('.page-tabs [data-tab="items"]'); pg.wait_for_timeout(300); pg.locator('td b:has-text("ألفادول")').first.click(); pg.wait_for_timeout(600)
    def save_a(): pg.click('.modal button:text-is("حفظ")'); pg.wait_for_timeout(600); return one('items', 'a')
    open_a(); u = pg.locator('[data-tour="item-usd"] input:not([type=checkbox])'); type_in(u, '0.75'); a = save_a(); check('0.75 dollars', a['usd'] == 0.75 and a['price'] == 11900, a)
    open_a(); type_in(pg.locator('.modal label:has-text("سعر المبيع") input').first, '31680'); a = save_a(); check('price emptied and typed again: still linked', a['price'] == 31680 and abs(a['usd'] - 2) < 1e-9, a)
    open_a(); bx = pg.locator('[data-tour="item-parts"]'); bx.locator('input[type=checkbox]').check(); f = bx.locator('input:not([type=checkbox])'); type_in(f.nth(0), '10'); type_in(f.nth(1), '6000'); a = save_a(); check('10 strips, 6000 each', a['parts'] == 10 and abs(a['partRatio'] * 31680 / 10 - 6000) < 1, a)
    open_a(); type_in(bx.locator('input:not([type=checkbox])').nth(0), '1'); pg.keyboard.press('Tab'); pg.wait_for_timeout(200); check('1 becomes 2 when she leaves the box', bx.locator('input:not([type=checkbox])').nth(0).input_value() == '2', bx.locator('input:not([type=checkbox])').nth(0).input_value()); close()

    # the customer page, at night on a duty night
    sp = cx.new_page(); card = {'name': 'صيدلية التجربة', 'phone': '011', 'address': 'دمشق', 'opens': '09:00', 'closes': '23:00', 'closedDay': -1, 'services': '', 'about': '', 'theme': 'green', 'duty': [{'d': '2026-12-24', 'until': '02:30'}, {'d': '2026-12-30', 'until': '02:30'}], 'items': []}
    sp.on('pageerror', lambda e: errs.append('store: ' + str(e))); sp.route('**/api/store*', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps(card))); sp.clock.set_fixed_time(D.datetime(2026, 12, 24, 22, 30, tzinfo=D.timezone.utc)); sp.goto(B + 'store'); sp.wait_for_timeout(2500)
    t = ' '.join(sp.locator('body').inner_text().split()); check('customers see: open now, on duty until 02:30, and the next night', 'مناوبين الليلة' in t and '02:30' in t and sp.locator('[data-tour="store-nights"]').count() == 1, t[:600])
    if SHOTS:
        for w in (1366, 390): sp.set_viewport_size({'width': w, 'height': 900}); sp.wait_for_timeout(500); sp.screenshot(path=f'{SHOTS}/store-{w}.png')
    check('no page errors', not errs, errs)
print(f'{len(ok)} ok, {len(bad)} bad: {bad}')
