#!/usr/bin/env python3
"""v0.43 on a FRESH site (wrangler dev, clean state), after `npm run build`:  BASE=http://127.0.0.1:8787/ [SHOTS=dir] python3 scripts/v43-test.py
Pinned groups on the sell page, net price, dollar rate without linked medicines, disposal paper, the held card while arranging."""
import os, re, time
from datetime import date
from playwright.sync_api import sync_playwright
B = os.environ.get('BASE', 'http://127.0.0.1:8787/'); SHOTS = os.environ.get('SHOTS'); bad = []; errs = []
READ = "(t) => new Promise((ok) => { const o = indexedDB.open('pharmacy'); o.onsuccess = () => { const d = o.result, q = d.transaction(t).objectStore(t).getAll(); q.onsuccess = () => { d.close(); ok(q.result); }; }; })"
PUT = "([t, l]) => new Promise((ok) => { const o = indexedDB.open('pharmacy'); o.onsuccess = () => { const d = o.result, x = d.transaction(t, 'readwrite'); l.forEach((r) => x.objectStore(t).put(r)); x.oncomplete = () => { d.close(); ok(1); }; }; })"
NOW = int(time.time() * 1000); S = {'updatedAt': NOW, '_dirty': 0}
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
    rate = {'rate': 144}; asked = []
    ctx.route('**/api/rate*', lambda r: r.fulfill(json={'list': [{'kind': 'market', 'rate': rate['rate'], 'date': str(date.today())}]}))
    a.on('pageerror', lambda e: errs.append(str(e))); a.on('dialog', lambda d: (asked.append(d.message), d.accept()))
    a.goto(B); a.wait_for_timeout(2500); i = a.locator('input.in'); i.nth(0).fill('يمام'); i.nth(1).fill('1234'); i.nth(2).fill('1234'); a.click('button.btn.pri'); tours(a); a.wait_for_timeout(900); tours(a)
    rows = lambda t: a.evaluate(READ, t); one = lambda t, k: next((r for r in rows(t) if r.get('id', r.get('key')) == k), None)
    def nav(r): a.evaluate(f"location.hash='{r}'"); a.wait_for_timeout(600); tours(a)
    def shot(n, pg=None):
        if SHOTS: (pg or a).wait_for_timeout(350); (pg or a).screenshot(path=f'{SHOTS}/v43-{n}.png')
    names = ['سيتامول', 'بروفين', 'فولتارين', 'أوغمنتين', 'كلاريتين', 'نيكسيوم', 'كونجستال', 'فيتامين سي', 'باندول اكسترا', 'زيرتك', 'موتيليوم', 'أسبرين', 'بيبانتين', 'رينوستوب', 'كالبول', 'أوميغا', 'سنتروم', 'توبرادكس', 'أنتينال', 'ديكلون', 'سبازمو', 'لوراتان', 'ميوكوسولفان', 'سودوكريم', 'دالاسين', 'زيثروماكس']
    a.evaluate(PUT, ['items', [{'id': f'm{k}', 'name': n, 'price': 1000 + k * 250, 'minStock': 2, 'unit': 'علبة', 'form': ['tablet', 'syrup', 'capsule', 'cream'][k % 4], 'strength': '500 mg' if k % 2 else '', 'rx': False, 'generic': '', 'createdAt': k, **({'parts': 2, 'partName': 'strip'} if k == 0 else {}), **S} for k, n in enumerate(names)]])
    a.evaluate(PUT, ['batches', [{'id': f'b{k}', 'itemId': f'm{k}', 'qty': 0 if k == 5 else 20, 'expiry': '2099-01-01', 'cost': 600 + k * 100 if k != 3 else 0, 'createdAt': 1, **S} for k in range(len(names))]
        + [{'id': 'near', 'itemId': 'm1', 'qty': 1, 'expiry': '2098-01-01', 'cost': 500, 'createdAt': 1, **S}, {'id': 'old1', 'itemId': 'm2', 'qty': 3, 'expiry': '2020-01-01', 'cost': 700, 'batchNo': 'X9', 'createdAt': 1, **S}, {'id': 'old2', 'itemId': 'm4', 'qty': 2, 'expiry': '2021-01-01', 'cost': 100, 'createdAt': 1, **S}]])
    a.evaluate(PUT, ['moves', [{'id': 'mv' + b['id'], 'batchId': b['id'], 'itemId': b['itemId'], 'delta': b['qty'], 'at': 1, 'ref': 'test', **S} for b in rows('batches')]])
    a.reload(); a.wait_for_timeout(2000)
    if a.locator('input[type=password]').count(): a.locator('input[type=password]').fill('1234'); a.locator('button:has-text("دخول")').click(); a.wait_for_timeout(1500)
    tours(a); nav('cash'); a.locator('.main input.in').first.fill('5000'); a.locator('.main button:has-text("افتح الصندوق")').last.click(); a.wait_for_timeout(600); nav('pos'); cart = a.locator('#cart')
    lines = lambda: [x.split('\n')[0] for x in cart.locator('.cl-name').all_inner_texts()]
    # ---- pins
    check('no pins yet: the page as before, with an invitation', a.locator('.results .prod').count() == 18 and a.locator('[data-tour="pos-pin-start"]').count() == 1 and not a.locator('.pins').count())
    r, c = a.locator('.results').bounding_box(), cart.bounding_box(); check('at 980 px the invoice is beside the medicines', c['x'] + c['width'] <= r['x'] + 2 and c['y'] < 300, (r, c))
    a.click('[data-tour="pos-pin-start"]'); a.wait_for_timeout(400)
    for n in range(18): a.locator(f'[data-pin-add]').first.click(); a.wait_for_timeout(60)
    a.locator('.modal .chip', has_text='مسكنات').click()
    for n in ('سيتامول', 'بروفين'): a.fill('[data-tour="pins-search"]', n); a.wait_for_timeout(150); a.locator('[data-pin-add]').first.click(); a.wait_for_timeout(150)
    a.fill('[data-tour="pins-search"]', ''); a.wait_for_timeout(200); shot('pins-window')
    v = one('shared', 'posPins')['value']; check('saved, and shared between devices', [len(g['ids']) for g in v[:2]] == [18, 2] and v[1]['ids'] == ['m0', 'm1'] and one('shared', 'posPins').get('_dirty') in (0, 1), v[:2])
    a.locator('.modal details summary').click(); a.locator('.pin-forms button').nth(3).click(); a.wait_for_timeout(250); check('the group picture changes', one('shared', 'posPins')['value'][1]['pic'] == 'gel-red')
    a.locator('.modal input[maxlength]').fill('وجع'); a.click('[data-tour="pins-done"]'); a.wait_for_timeout(500)
    g = a.locator('.pin-g'); check('only filled groups show, with the new name', g.count() == 2 and 'وجع' in g.nth(1).inner_text(), g.all_inner_texts())
    check('the first group is open with its cards; the long list is folded', a.locator('.pin').count() == 18 and not a.locator('.results').is_visible())
    last = a.locator('.pin').last.bounding_box(); check('18 medicines fit on a 980 screen without scrolling', last['y'] + last['height'] <= 760, last)
    a.locator('.pin').nth(1).click(); a.locator('.pin').nth(1).click(); a.wait_for_timeout(200); check('two taps = two on the invoice, and the card says so', a.locator('.pin').nth(1).get_attribute('data-in') == '2' and len(lines()) == 1, lines()); shot('pins-980')
    g.nth(1).click(); a.wait_for_timeout(200); check('the other group', a.locator('.pin').count() == 2); a.locator('[data-pin="m0"]').locator('xpath=..').locator('.pin-part').click(); a.wait_for_timeout(200); check('a strip from a pinned card', a.locator('[data-pin="m0"]').get_attribute('data-in') in ('½', '0.5', '1/2') or 'ظرف' in cart.inner_text(), (a.locator('[data-pin="m0"]').get_attribute('data-in')))
    a.click('[data-tour="pos-all"]'); a.wait_for_timeout(300); check('"All medicines" shows every one', a.locator('.results .prod').count() == 26); a.click('[data-tour="pos-all"]')
    a.fill('[data-tour="pos-search"] input', 'ين'); a.wait_for_timeout(300); check('search looks in everything and hides the groups', a.locator('.results').is_visible() and not a.locator('.pins').count()); a.fill('[data-tour="pos-search"] input', ''); a.wait_for_timeout(200)
    a.click('[data-tour="pos-all"]'); a.locator('.results .prod', has_text='زيثروماكس').click(button='right'); a.wait_for_timeout(500); a.locator('[data-tour="pos-pin-item"] .chip', has_text='عيون').click(); a.wait_for_timeout(300); check('pinned from the medicine details', [x['ids'] for x in one('shared', 'posPins')['value'] if x['id'] == 'eyes'] == [['m25']]); a.keyboard.press('Escape'); a.wait_for_timeout(200)
    a.locator('.modal button[aria-label]').first.click() if a.locator('.modal').count() else None
    a.click('[data-tour="pos-all"]'); a.click('[data-tour="pos-clear"]'); a.wait_for_timeout(300)
    a.evaluate(PUT, ['items', [{**one('items', k), 'generic': 'ibuprofen', 'form': 'tablet', 'strength': '400 mg'} for k in ('m5', 'm6')]]); a.evaluate(PUT, ['shared', [{'key': 'posPins', 'value': [*one('shared', 'posPins')['value'][:2], {'id': 'cold', 'pic': 'syrup-orange', 'ids': ['m5']}], **S}]]); a.reload(); a.wait_for_timeout(1800)
    if a.locator('input[type=password]').count(): a.locator('input[type=password]').fill('1234'); a.locator('button:has-text("دخول")').click(); a.wait_for_timeout(1200)
    tours(a); nav('pos'); a.click('[data-group="cold"]'); a.wait_for_timeout(300); a.locator('.pin-w button:text-is("بديل")').click(); a.wait_for_timeout(400); check('an empty pinned medicine offers its substitute', 'كونجستال' in a.locator('.modal').inner_text()); a.keyboard.press('Escape'); a.wait_for_timeout(200)
    if a.locator('.modal').count(): a.locator('.modal button[aria-label]').first.click()
    # ---- net price
    g.nth(0).click(); g.nth(1).click(); a.locator('[data-pin="m1"]').click(); a.locator('[data-pin="m1"]').click(); g.nth(0).click(); a.wait_for_timeout(150); a.locator('[data-pin="m3"]').click() if a.locator('[data-pin="m3"]').count() else None; a.wait_for_timeout(200)
    check('no net price until the eye is tapped', not cart.locator('.cl-net').count()); a.click('[data-tour="pos-net"]'); a.wait_for_timeout(400); t = cart.locator('[data-net="m1"]').inner_text(); check('net of 2 = the near batch (500) + the next (700)', '1,200' in t and '600' in t, t)
    if 'm3' in [x for x in a.evaluate("[...document.querySelectorAll('[data-net]')].map(e=>e.dataset.net)")]: check('no cost recorded is said, not guessed', 'بلا كلفة' in cart.locator('[data-net="m3"]').inner_text()); check('and the total says it is without it', 'ما عدا' in cart.locator('[data-net="all"]').inner_text())
    shot('net'); cart.locator('button:text-is("إتمام البيع")').click(); a.wait_for_timeout(900); check('the receipt has no net price', 'النت' not in a.locator('.modal').inner_text()); a.keyboard.press('Escape'); a.wait_for_timeout(300)
    if a.locator('.modal-bg').count(): a.locator('.modal button:has-text("إغلاق"), .modal [aria-label="إغلاق"]').first.click()
    a.locator('.pin').first.click(); a.wait_for_timeout(200); check('hidden again after the sale', not cart.locator('.cl-net').count()); a.click('[data-tour="pos-net"]'); a.wait_for_timeout(300); check('on again', cart.locator('.cl-net').count() > 0); a.wait_for_timeout(20600); check('and it hides by itself', not cart.locator('.cl-net').count())
    a.click('[data-tour="pos-clear"]'); a.wait_for_timeout(200)
    # ---- the card in the hand while arranging
    a.click('[data-tour="pos-more"]'); a.locator('.pos-menu [data-tour="pos-arrange"], .pos-menu button:has-text("رتّبي بالسحب")').first.click(); a.wait_for_timeout(500)
    cards = a.locator('.results .prod'); ids = lambda: a.evaluate("[...document.querySelectorAll('.results [data-sort-id]')].map(e=>e.dataset.sortId)"); before = ids(); b0, b3 = cards.nth(0).bounding_box(), cards.nth(5).bounding_box()
    x0, y0 = b0['x'] + b0['width'] / 2, b0['y'] + b0['height'] / 2; x1, y1 = b3['x'] + b3['width'] / 2, b3['y'] + b3['height'] / 2
    a.mouse.move(x0, y0); a.mouse.down(); a.wait_for_timeout(250); gh = a.locator('.drag-ghost'); check('the held card is lifted, its place stays marked', gh.count() == 1 and a.locator('.results .prod.drag').count() == 1 and names[int(before[0][1:])] in gh.inner_text())
    for k in range(1, 13): a.mouse.move(x0 + (x1 - x0) * k / 12, y0 + (y1 - y0) * k / 12); a.wait_for_timeout(25)
    sl = a.evaluate("[...document.querySelectorAll('.results .prod')].filter(e=>e.getAnimations().some(x=>x.effect.getKeyframes().some(k=>k.translate))).length"); q = gh.bounding_box(); shot('drag'); a.wait_for_timeout(350)
    check('it follows the pointer', abs(q['x'] + q['width'] / 2 - x1) < 14 and abs(q['y'] + q['height'] / 2 - y1) < 14, (q, x1, y1)); check('the others slide to their new places', sl > 0, sl)
    mid = ids(); check('the order changes while dragging', mid.index(before[0]) in (4, 5, 6), mid[:8]); a.mouse.up(); a.wait_for_timeout(60); check('no jump back after the drop', ids() == mid, ids()[:8]); a.wait_for_timeout(700)
    check('landed: nothing left over, order saved', gh.count() == 0 and not a.locator('.prod.drag').count() and one('shared', 'posOrder')['value'] == mid and ids() == mid, (gh.count(), one('shared', 'posOrder'), mid))
    a.mouse.move(x0, y0); a.mouse.down(); a.mouse.move(x1, y1, steps=4); a.evaluate("location.hash='home'"); a.wait_for_timeout(500); check('leaving the page drops the held card', gh.count() == 0); a.mouse.up()
    # ---- dollar without any linked medicine
    a.evaluate("localStorage.removeItem('x')"); a.wait_for_timeout(200); u = one('shared', 'usd')
    if not u: a.wait_for_timeout(9000); u = one('shared', 'usd')
    check('the rate comes by itself with no linked medicine', bool(u) and not any(x.get('usd') for x in rows('items')), u); check('and no price changed', one('items', 'm1')['price'] == 1250)
    # ---- disposal paper
    nav('home'); row = a.locator('.todo-r[data-job="expired"]'); row.scroll_into_view_if_needed(); row.locator('button').last.click(); a.wait_for_timeout(700); tours(a); check('opens from the home list', a.evaluate('location.hash') == '#dispose')
    d = a.locator('.disp-row'); check('both expired batches are ready and ticked', d.count() == 2 and a.locator('.disp-row input[type=checkbox]:checked').count() == 2, a.locator('.main').inner_text())
    a.fill('[data-tour="dispose-add"]', 'بروفين'); a.wait_for_timeout(250); a.locator('.pin-list button').first.click(); a.wait_for_timeout(200); m = a.locator('.disp-row[data-batch="b1"]')
    check('the valid batch of it is added', m.count() == 1, a.locator('.disp-row').evaluate_all('e=>e.map(x=>x.dataset.batch)')); m.locator('input.in').fill('99'); a.wait_for_timeout(150); check('more than the stock is refused', a.locator('[data-tour="dispose-save"]').is_disabled()); m.locator('input.in').fill('٢'); m.locator('select').last.select_option('damaged'); a.wait_for_timeout(150)
    a.locator('.disp-row[data-batch="old2"] input[type=checkbox]').uncheck(); stock = lambda: {b['id']: b['qty'] for b in rows('batches')}; s0 = stock(); shot('dispose'); a.locator('[data-tour="dispose-save"]').dblclick(); a.wait_for_timeout(900)
    s1 = stock(); check('exactly those left the stock, once', s0['b1'] - s1['b1'] == 2 and s1['old1'] == 0 and s1['old2'] == 2, s1); adj = [x for x in rows('adjusts') if x.get('doc')]
    check('one paper with a number, reasons and cost', len(adj) == 2 and len({x['doc'] for x in adj}) == 1 and sorted(x['reason'] for x in adj) == ['damaged', 'expired'] and all(x['docNo'] for x in adj) and {x['cost'] for x in adj} == {700}, adj)
    t = a.locator('.disp-paper').inner_text(); check('the paper: name, batch number, reason, total at cost (2×700 + 3×700)', all(x in t for x in ('بروفين', 'X9', 'تالف', '3,500', 'التوقيع')), t)
    a.emulate_media(media='print'); a.wait_for_timeout(200); shot('paper-print'); check('it prints', a.locator('.print-area .disp-paper').is_visible()); a.emulate_media(media='screen')
    a.locator('.modal button:text-is("إغلاق")').click(); a.wait_for_timeout(300); check('kept in the earlier papers', a.locator('.disp-doc').count() == 1)
    nav('pos'); a.locator('.pin').first.click(); a.wait_for_timeout(300)
    state = ctx.storage_state()
    # ---- phone
    a.set_viewport_size({'width': 390, 'height': 780}); a.wait_for_timeout(600); tours(a); gb, cb = a.locator('.pin-groups').bounding_box(), cart.bounding_box(); check('phone: no cards on the page, the invoice is right under the groups', not a.locator('.pin').count() and cb['y'] - (gb['y'] + gb['height']) < 130, (gb, cb)); shot('phone')
    a.locator('.pin-g').first.click(); a.wait_for_timeout(600); w = a.locator('.modal'); lb = w.locator('.pin').last.bounding_box(); fb = w.locator('.modal-foot').bounding_box(); check('phone: a group opens as a window with its 18 cards, no scrolling', w.locator('.pin').count() == 18 and lb['y'] + lb['height'] <= fb['y'] + 1, (lb, fb)); w.locator('.pin').nth(2).click(); a.wait_for_timeout(200); check('it stays open after a tap', w.count() == 1 and w.locator('.pin[data-in]').count() >= 1); shot('phone-group'); w.locator('[data-tour="pos-pins-done"]').click(); a.wait_for_timeout(300); check('two on the invoice', len(lines()) == 2, lines())
    check('no page is wider than the phone', a.evaluate('document.documentElement.scrollWidth') <= 390)
    nav('dispose'); check('disposal page fits the phone', a.evaluate('document.documentElement.scrollWidth') <= 390); shot('phone-dispose')
    br.close()
check('no page errors', not errs, errs)
print('FAILED: ' + '; '.join(bad) if bad else 'ALL GOOD'); raise SystemExit(bool(bad))
