#!/usr/bin/env python3
"""v0.44 on a FRESH site (wrangler dev, clean state), after `npm run build`:  BASE=http://127.0.0.1:8787/ [SHOTS=dir] python3 scripts/v44-test.py
Every page in the same order: the sell page's four tabs with the invoice always beside, groups (add, delete, put back, move, suggest),
waiting orders and due refills onto the invoice, the panel beside the list, one job for a whole group, and the display size."""
import os, time
from datetime import date, timedelta
from playwright.sync_api import sync_playwright
B = os.environ.get('BASE', 'http://127.0.0.1:8787/'); SHOTS = os.environ.get('SHOTS'); bad = []; errs = []
READ = "(t) => new Promise((ok) => { const o = indexedDB.open('pharmacy'); o.onsuccess = () => { const d = o.result, q = d.transaction(t).objectStore(t).getAll(); q.onsuccess = () => { d.close(); ok(q.result); }; }; })"
PUT = "([t, l]) => new Promise((ok) => { const o = indexedDB.open('pharmacy'); o.onsuccess = () => { const d = o.result, x = d.transaction(t, 'readwrite'); l.forEach((r) => x.objectStore(t).put(r)); x.oncomplete = () => { d.close(); ok(1); }; }; })"
NOW = int(time.time() * 1000); S = {'updatedAt': NOW, '_dirty': 0}; day = lambda n: str(date.today() + timedelta(days=n))
def check(name, ok, info=''):
    print('OK  ' if ok else 'FAIL', name, '' if ok else str(info)[:500], flush=True)
    if not ok: bad.append(name)
def tours(pg):
    for _ in range(14):
        pg.wait_for_timeout(200); b = pg.locator(".tour button:has-text('إنهاء الجولة'), .tour button:has-text('خلصنا'), .tour button:has-text('تمام'), .tour button:has-text('تخطّى')")
        if not b.count(): break
        b.first.click()
with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={'width': 980, 'height': 760}, locale='ar', timezone_id='Asia/Damascus'); a = ctx.new_page(); a.set_default_timeout(8000)
    ctx.route('**/api/rate*', lambda r: r.fulfill(json={'list': []})); asked = []
    a.on('pageerror', lambda e: errs.append(str(e))); a.on('dialog', lambda d: (asked.append(d.message), d.accept()))
    a.goto(B); a.wait_for_timeout(2500); i = a.locator('input.in'); i.nth(0).fill('يمام'); i.nth(1).fill('1234'); i.nth(2).fill('1234'); a.click('button.btn.pri'); tours(a); a.wait_for_timeout(900); tours(a)
    rows = lambda t: a.evaluate(READ, t); one = lambda t, k: next((r for r in rows(t) if r.get('id', r.get('key')) == k), None)
    def nav(r, pg=None): pg = pg or a; pg.evaluate(f"location.hash='{r}'"); pg.wait_for_timeout(600); tours(pg)
    def tab(k, pg=None): (pg or a).click(f'.page-tabs [data-tab="{k}"]'); (pg or a).wait_for_timeout(350)
    def shot(n, pg=None):
        if SHOTS: (pg or a).wait_for_timeout(350); (pg or a).screenshot(path=f'{SHOTS}/v44-{n}.png')
    meds = [('سيتامول', 'paracetamol'), ('بروفين', 'ibuprofen'), ('نيكسيوم', 'esomeprazole'), ('كونجستال', 'شراب رشح'), ('زيرتك', 'cetirizine'), ('كالبول أطفال', 'paracetamol'), ('توبرادكس', 'قطرة عين'), ('سنتروم', 'vitamin'), ('بيبانتين', 'كريم'), ('ديابو', 'metformin')] + [(f'دوا {k}', '') for k in range(12)]
    a.evaluate(PUT, ['items', [{'id': f'm{k}', 'name': n, 'generic': g, 'price': 1000 + k * 100, 'minStock': 2, 'form': 'tablet', 'strength': '', 'rx': False, 'createdAt': k + 1, **S} for k, (n, g) in enumerate(meds)]])
    bs = [{'id': f'b{k}', 'itemId': f'm{k}', 'qty': 20, 'expiry': '2099-01-01', 'cost': 500, 'createdAt': 1, **S} for k in range(len(meds))] + [{'id': 'old', 'itemId': 'm2', 'qty': 3, 'expiry': '2020-01-01', 'cost': 500, 'createdAt': 1, **S}]
    a.evaluate(PUT, ['batches', bs]); a.evaluate(PUT, ['moves', [{'id': 'mv' + b['id'], 'batchId': b['id'], 'itemId': b['itemId'], 'delta': b['qty'], 'at': 1, 'ref': 'test', **S} for b in bs]])
    a.evaluate(PUT, ['customers', [{'id': 'c1', 'name': 'أبو محمد', 'phone': '0933000000', 'balance': 0, 'createdAt': 1, 'refills': [{'itemId': 'm9', 'name': 'ديابو', 'everyDays': 30, 'last': day(-29)}], **S}, {'id': 'c2', 'name': 'أم أحمد', 'balance': 2500, 'createdAt': 1, **S}, {'id': 'c3', 'name': 'هدى', 'balance': 9000, 'createdAt': 1, **S}]])
    a.evaluate(PUT, ['ledger', [{'id': 'l2', 'at': 1, 'partyId': 'c2', 'party': 'customer', 'delta': 2500, 'ref': 'x', **S}, {'id': 'l3', 'at': 1, 'partyId': 'c3', 'party': 'customer', 'delta': 9000, 'ref': 'x', **S}]])
    a.evaluate(PUT, ['prescriptions', [{'id': 'r1', 'at': NOW, 'patient': 'سامر', 'customerId': 'c2', 'status': 'open', 'lines': [{'name': 'بروفين', 'itemId': 'm1', 'qty': 2}], **S}, {'id': 'r2', 'at': NOW - 5, 'patient': 'ليلى', 'status': 'open', 'lines': [{'name': 'دوا غريب', 'qty': 1}], **S}, {'id': 'r3', 'at': NOW - 9, 'patient': 'مرفوض', 'status': 'open', 'webState': 'unavailable', 'lines': [], **S}]])
    a.reload(); a.wait_for_timeout(1800)
    if a.locator('input[type=password]').count(): a.locator('input[type=password]').fill('1234'); a.locator('button:has-text("دخول")').click(); a.wait_for_timeout(1500)
    tours(a); nav('cash'); a.locator('.main input.in').first.fill('5000'); a.locator('.main button:has-text("افتح الصندوق")').last.click(); a.wait_for_timeout(600)
    nav('pos'); cart = a.locator('#cart'); lines = lambda: [x.split('\n')[0] for x in cart.locator('.cl-name').all_inner_texts()]; pins = lambda: {g['id']: g for g in (one('shared', 'posPins') or {'value': []})['value']}
    # ---- display size
    Z = lambda pg=None: (pg or a).evaluate("parseFloat(document.documentElement.style.zoom) || 1")
    check('auto: 80% on a 980 screen', Z() == .8, Z()); check('the page fills the screen height', abs(a.evaluate("document.querySelector('.main').getBoundingClientRect().bottom") - 760) < 2)
    a.click('[data-tour="topbar-menu"]'); a.locator('.top-menu [data-zoom="100"]').click(); a.wait_for_timeout(300); check('100% from the menu, at once', Z() == 1); a.mouse.click(620, 650); a.wait_for_timeout(300); check('a tap outside only closes the menu', not a.locator('.top-menu').count() and not lines(), lines())
    check('kept on this device, not shared', one('settings', 'app')['value'].get('zoom') == '100' and 'zoom' not in (one('shared', 'app') or {'value': {}})['value']); a.click('[data-tour="topbar-menu"]'); a.locator('.top-menu [data-zoom="auto"]').click(); a.keyboard.press('Escape'); a.wait_for_timeout(300)
    # ---- medicines tab
    check('medicines first, as before', a.locator('.results .prod').count() == 18); a.click('[data-tour="pos-all"]'); check('and all of them on request', a.locator('.results .prod').count() == 22)
    beside = lambda: (lambda r, c: c['x'] + c['width'] <= r['x'] + 2 and c['y'] < 200)(a.locator('.pos-left').bounding_box(), cart.bounding_box())
    for k in ('sell', 'groups', 'orders', 'invoices'): tab(k); check(f'the invoice is beside: {k}', beside())
    # ---- groups: suggest, sell, edit
    tab('groups'); check('no groups yet: an invitation', a.locator('[data-tour="grp-start"]').is_visible()); a.click('[data-tour="grp-suggest"]'); a.wait_for_timeout(500); g = pins()
    want = {'pain': {'m0', 'm1'}, 'stomach': {'m2'}, 'cold': {'m3'}, 'allergy': {'m4'}, 'kids': {'m5'}, 'eyes': {'m6'}, 'vitamins': {'m7'}, 'skin': {'m8'}}
    check('each medicine went to the group it is for', all(set(g[k]['ids']) == v for k, v in want.items()), {k: x['ids'] for k, x in g.items()}); check('what has no known use stays out', not any('m10' in x['ids'] for x in g.values()))
    a.click('[data-group="pain"]'); a.wait_for_timeout(200); a.locator('[data-pin="m0"]').click(); a.locator('[data-pin="m0"]').click(); a.wait_for_timeout(200); check('two taps = two on the invoice, and the card says so', a.locator('[data-pin="m0"]').get_attribute('data-in') == '2' and len(lines()) == 1, (a.locator('[data-pin="m0"]').get_attribute('data-in'), lines())); shot('groups')
    a.fill('[data-tour="pos-search"] input', 'دوا 1'); a.wait_for_timeout(300); check('search looks in everything', a.locator('.results .prod').count() == 3 and not a.locator('.pin-g').count(), a.locator('.results .prod').count()); a.click('.find-x'); a.wait_for_timeout(200)
    check('no × while selling', not a.locator('.grp-x').count()); a.click('[data-tour="grp-edit"]'); a.wait_for_timeout(300); shot('edit'); asked.clear()
    before = [x['id'] for x in one('shared', 'posPins')['value']]; a.locator('.grp', has=a.locator('[data-group="cold"]')).locator('.grp-x').click(); a.wait_for_timeout(400); check('a group goes in one tap, no question', 'cold' not in pins() and not asked)
    a.click('[data-tour="grp-undo"] button'); a.wait_for_timeout(400); check('and comes back to its place', [x['id'] for x in one('shared', 'posPins')['value']] == before and pins()['cold']['ids'] == ['m3'])
    a.click('[data-group="pain"]'); a.wait_for_timeout(150); a.locator('.pin-w', has=a.locator('[data-pin="m0"]')).locator('.grp-x').click(); a.wait_for_timeout(300); check('a medicine is taken out in one tap', pins()['pain']['ids'] == ['m1'] and one('items', 'm0')); a.click('[data-tour="grp-undo"] button'); a.wait_for_timeout(300); check('and put back first', pins()['pain']['ids'] == ['m0', 'm1'], pins()['pain'])
    a.click('[data-tour="grp-add"]'); a.wait_for_timeout(300); a.locator('.modal input').fill('أسنان'); a.locator('.pin-forms button').nth(3).click(); a.click('[data-tour="grp-save"]'); a.wait_for_timeout(600); check('a new group asks for its medicines at once', 'أسنان' in a.locator('.modal').inner_text())
    a.fill('[data-tour="pins-search"]', 'سيتامول'); a.wait_for_timeout(200); a.locator('[data-pin-add]').first.click(); a.fill('[data-tour="pins-search"]', 'نيكسيوم'); a.wait_for_timeout(200); a.locator('[data-pin-add]').first.click(); a.wait_for_timeout(200); a.click('[data-tour="pins-done"]'); a.wait_for_timeout(300)
    n = one('shared', 'posPins')['value'][-1]; check('with the two, and its picture', n['name'] == 'أسنان' and n['ids'] == ['m0', 'm2'] and n['pic'].startswith('gel'), n); check('one medicine can be in two groups', 'm0' in pins()['pain']['ids'])
    a.locator('.grp', has=a.locator(f'[data-group="{n["id"]}"]')).locator('.grp-pen').click(); a.wait_for_timeout(300); a.locator('.modal input').fill('الفم'); a.click('[data-tour="grp-save"]'); a.wait_for_timeout(400); check('renamed', pins()[n['id']]['name'] == 'الفم')
    x0, x1 = a.locator('[data-pin="m0"]').bounding_box(), a.locator('[data-pin="m2"]').bounding_box(); c = lambda b: (b['x'] + b['width'] / 2, b['y'] + b['height'] / 2); (sx, sy), (ex, ey) = c(x0), c(x1)
    a.mouse.move(sx, sy); a.mouse.down(); a.wait_for_timeout(200); gh = a.locator('.drag-ghost')
    for k in range(1, 9): a.mouse.move(sx + (ex - sx) * k / 8, sy + (ey - sy) * k / 8); a.wait_for_timeout(30)
    q = gh.bounding_box(); check('the held card follows the finger, also at 80%', q and abs(q['x'] + q['width'] / 2 - ex) < 14 and abs(q['y'] + q['height'] / 2 - ey) < 14, (q, ex, ey)); a.mouse.up(); a.wait_for_timeout(700); check('dropped and saved', pins()[n['id']]['ids'] == ['m2', 'm0'], pins()[n['id']])
    g1, g2 = c(a.locator('[data-group="pain"]').bounding_box()), c(a.locator('[data-group="kids"]').bounding_box()); a.mouse.move(*g1); a.mouse.down(); a.wait_for_timeout(200); a.mouse.move(*g2, steps=8); a.wait_for_timeout(200); a.mouse.up(); a.wait_for_timeout(700); o = [x['id'] for x in one('shared', 'posPins')['value']]; check('groups move too', o != before and sorted(o) == sorted(before + [n['id']]), o)
    a.click('[data-tour="grp-edit"]'); a.wait_for_timeout(200); check('Done closes editing', not a.locator('.grp-x').count()); a.reload(); a.wait_for_timeout(1500)
    if a.locator('input[type=password]').count(): a.locator('input[type=password]').fill('1234'); a.locator('button:has-text("دخول")').click(); a.wait_for_timeout(1200)
    tours(a); nav('pos'); check('the device remembers it was on groups, and the invoice is still there', a.locator('.page-tabs [data-tab="groups"].on').count() == 1 and len(lines()) == 1, lines())
    a.locator('[data-pin]').first.click(button='right'); a.wait_for_timeout(500); check('a medicine\'s details can make a group', a.locator('[data-tour="pos-pin-item"] button:has-text("مجموعة جديدة")').count() == 1); a.keyboard.press('Escape'); a.wait_for_timeout(200)
    if a.locator('.modal').count(): a.locator('.modal button[aria-label]').first.click()
    # ---- orders
    check('the tab shows how many wait', a.locator('.page-tabs [data-tab="orders"] .tab-n').inner_text() == '2'); tab('orders'); check('refused ones are not listed', a.locator('[data-order]').count() == 2); check('nothing to put when no medicine is known', a.locator('[data-order="r2"] button').count() == 1); shot('orders')
    a.locator('[data-order="r1"] .btn.pri').click(); a.wait_for_timeout(700); check('with an invoice open, it asks first', a.locator('.modal').count() == 1 and len(lines()) == 1); shot('ask'); a.keyboard.press('Escape'); a.wait_for_timeout(200); a.locator('.modal button[aria-label]').first.click() if a.locator('.modal').count() else None
    a.click('[data-tour="pos-clear"]'); a.wait_for_timeout(300); a.locator('[data-order="r1"] .btn.pri').click(); a.wait_for_timeout(700); check('on the invoice, with its customer', lines() == ['بروفين'] and 'أم أحمد' in cart.inner_text(), (lines(), cart.inner_text()[:200])); check('and marked in the list', 'بالفاتورة' in a.locator('[data-order="r1"]').inner_text())
    a.locator('[data-tour="pos-due"] .btn.pri').click(); a.wait_for_timeout(900); held = (one('settings', 'held') or {'value': []})['value']; check('another customer\'s medicine: the open invoice is put aside, not mixed', lines() == ['ديابو'] and 'أبو محمد' in cart.inner_text() and len(held) == 1, (lines(), held))
    tab('invoices'); check('it waits in Invoices', a.locator('[data-tour="pos-waiting"] .ord').count() == 1); a.locator('[data-tour="pos-waiting"] .btn.pri').click(); a.wait_for_timeout(700); check('Continue brings it back', lines() == ['بروفين'], lines()); cart.locator('button:text-is("إتمام البيع")').click(); a.wait_for_timeout(900); a.keyboard.press('Escape'); a.wait_for_timeout(300)
    if a.locator('.modal').count(): a.locator('.modal button[aria-label], .modal button:has-text("إغلاق")').first.click()
    check('sold: the prescription is dispensed', one('prescriptions', 'r1')['status'] == 'dispensed' and len(rows('sales')) == 1); a.wait_for_timeout(400); check('and today\'s invoice is in the list', a.locator('[data-tour="pos-day"] + .scroll tbody tr').count() == 1)
    tab('orders'); a.locator('[data-order="r2"] button').click(); a.wait_for_timeout(700); check('Open shows that prescription', a.evaluate('location.hash') == '#pos' and a.locator('.modal').count() == 1 and a.locator('.modal input').evaluate_all('e => e.some((x) => x.value === "ليلى")'))
    # ---- the panel beside the list
    nav('items'); r = a.locator('.item-rows tbody tr'); r.nth(0).click(); a.wait_for_timeout(500); m = a.locator('.modal'); n1 = m.locator('h2').first.inner_text(); mb, tb = m.bounding_box(), a.locator('[data-tour="items-list"]').bounding_box(); check('the details are beside the list, not over it', mb['x'] + mb['width'] <= tb['x'] + 2, (mb, tb)); shot('panel')
    r.nth(3).click(); a.wait_for_timeout(400); check('another row is one tap', m.count() == 1 and m.locator('h2').first.inner_text() != n1); nm = m.locator('input.in').first; was = nm.input_value(); nm.fill(was + 'X'); a.wait_for_timeout(150); box = r.nth(1).bounding_box(); a.mouse.click(box['x'] + 30, box['y'] + 10); a.wait_for_timeout(300)
    check('after typing, a tap on the list does not lose the change', m.count() == 1 and m.locator('input.in').first.input_value() == was + 'X'); m.locator('button:has-text("إلغاء")').click(); a.wait_for_timeout(300); check('cancelled: nothing saved', not any(x['name'].endswith('X') for x in rows('items')))
    a.select_option('[data-tour="items-filter"]', 'expired'); a.wait_for_timeout(300); check('the filter is a list', r.count() == 1); a.click('[data-tour="items-more"]'); a.wait_for_timeout(200); check('the rest is behind ⋯', a.locator('.pos-menu button').count() >= 5); a.click('[data-tour="items-ref"]'); a.wait_for_timeout(300); check('and a choice closes it', not a.locator('.pos-menu').count())
    # ---- one job for a group
    tab('groups'); a.click('[data-group="pain"]'); a.wait_for_timeout(200); T = a.locator('[data-tour="items-group-tools"] button'); T.nth(0).click(); a.wait_for_timeout(400); m.locator('input[inputmode=decimal]').first.fill('10'); a.wait_for_timeout(300); shot('group-price'); pr = {x['id']: x['price'] for x in rows('items')}; m.locator('.modal-foot .btn.pri').click(); a.wait_for_timeout(700); now = {x['id']: x['price'] for x in rows('items')}
    check('the group\'s prices changed, and only they', {k for k in pr if pr[k] != now[k]} == {'m0', 'm1'}, {k: (pr[k], now[k]) for k in pr if pr[k] != now[k]}); a.keyboard.press('Escape'); a.wait_for_timeout(300)
    if m.count(): m.locator('button[aria-label]').first.click()
    T.nth(1).click(); a.wait_for_timeout(400); m.locator('input[inputmode=decimal], input[type=number]').first.fill('10'); m.locator('.modal-foot .btn.pri').click(); a.wait_for_timeout(500); of = rows('offers'); check('an offer on exactly the group', len(of) == 1 and sorted(of[0]['itemIds']) == ['m0', 'm1'], of)
    if m.count(): a.keyboard.press('Escape'); a.wait_for_timeout(200)
    T.nth(2).click(); a.wait_for_timeout(400); a.click('[data-tour="count-group"]'); a.wait_for_timeout(500); cn = [x for x in rows('counts') if x['status'] == 'open']; check('a count of exactly the group', len(cn) == 1 and sorted(l['itemId'] for l in cn[0]['lines']) == ['m0', 'm1'], cn)
    # ---- the other pages
    nav('customers'); tab('debts'); t = a.locator('tbody tr b').all_inner_texts(); check('debts: only who owes, largest first', t == ['هدى', 'أم أحمد'], t); nav('rx/logs')
    for route, tabs in (('rx', ['open', 'delivery', 'dispensed', 'logs']), ('suppliers', ['sup', 'order', 'pur', 'ex']), ('reports', ['sales', 'items', 'staff', 'audit']), ('settings', ['look', 'pharmacy', 'store', 'staff', 'devices'])):
        nav(route); got = a.locator('.page-tabs .tab').evaluate_all('e => e.map((x) => x.dataset.tab)'); ok = got == tabs and a.locator('.main .tabs').count() == 1
        for k in tabs: tab(k); ok = ok and a.locator('.main .card').count() + a.locator('.main .empty').count() > 0
        check(f'{route}: one row of tabs, every one opens', ok, got)
    nav('settings'); tab('pharmacy'); a.locator('.main input.in').first.fill('اسم تاني'); tab('store'); a.locator('[data-tour="settings-save"] .btn.pri, [data-tour="settings-save"] button:has-text("حفظ")').first.click(); a.wait_for_timeout(900); check('settings: a change survives moving between tabs, and is saved', one('shared', 'app')['value']['pharmacyName'] == 'اسم تاني')
    # ---- phone
    ph = br.new_context(viewport={'width': 390, 'height': 780}, locale='ar', is_mobile=True, has_touch=True, storage_state=ctx.storage_state(indexed_db=True)).new_page(); ph.set_default_timeout(8000); ph.on('pageerror', lambda e: errs.append('phone ' + str(e))); ph.goto(B); ph.wait_for_timeout(2500)
    if ph.locator('input[type=password]').count(): ph.locator('input[type=password]').fill('1234'); ph.locator('button:has-text("دخول")').click(); ph.wait_for_timeout(1500)
    tours(ph); nav('pos', ph); check('phone: normal size', Z(ph) == 1)
    w = ph.locator('.page-tabs').evaluate('e => e.scrollWidth - e.clientWidth'); check('phone: the four tabs fit', w <= 1, w); tab('groups', ph); ph.locator('.pin-g').first.click(); ph.wait_for_timeout(200); ph.locator('.pin').first.click(); ph.wait_for_timeout(300); ph.locator('.cartbar').click(); ph.wait_for_timeout(1000); check('phone: one tap to the invoice', 0 <= ph.locator('#cart').bounding_box()['y'] < 400, ph.locator('#cart').bounding_box()); shot('phone', ph)
    for r in ('pos', 'items', 'customers', 'rx', 'suppliers', 'reports', 'settings'):
        nav(r, ph); n = ph.locator('.page-tabs .tab').count(); wide = []
        for k in range(n): ph.locator('.page-tabs .tab').nth(k).click(); ph.wait_for_timeout(250); wide += [k] if ph.evaluate('document.documentElement.scrollWidth') > 391 else []
        check(f'phone: {r} fits', n >= 3 and not wide, wide)
    nav('items', ph); ph.click('[data-tour="items-more"]'); ph.wait_for_timeout(300); mb = ph.locator('.pos-menu').bounding_box(); check('phone: the ⋯ menu is on the screen', mb['x'] >= 0 and mb['x'] + mb['width'] <= 390 and ph.evaluate("(() => { const b = [...document.querySelectorAll('.pos-menu button')].pop(), r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })()"), mb); shot('phone-more', ph)
    br.close()
check('no page errors', not errs, errs)
print('FAILED: ' + '; '.join(bad) if bad else 'ALL GOOD'); raise SystemExit(bool(bad))
