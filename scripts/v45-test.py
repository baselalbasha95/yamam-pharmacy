#!/usr/bin/env python3
"""v0.45 on a FRESH site (wrangler dev, clean state), after `npm run build`:  BASE=http://127.0.0.1:8787/ [SHOTS=dir] python3 scripts/v45-test.py
The dollar window opens where she is, the medicines sort themselves into groups (and with the AI, a fake one here), and the faults found in the full check."""
import json, os, re
from playwright.sync_api import sync_playwright
B = os.environ.get('BASE', 'http://127.0.0.1:8787/'); SHOTS = os.environ.get('SHOTS'); bad = []; errs = []; asked = []; prompts = []
READ = "(t) => new Promise((ok) => { const o = indexedDB.open('pharmacy'); o.onsuccess = () => { const d = o.result, q = d.transaction(t).objectStore(t).getAll(); q.onsuccess = () => { d.close(); ok(q.result); }; }; })"
PUT = "([t, l]) => new Promise((ok) => { const o = indexedDB.open('pharmacy'); o.onsuccess = () => { const d = o.result, x = d.transaction(t, 'readwrite'); l.forEach((r) => x.objectStore(t).put(r)); x.oncomplete = () => { d.close(); ok(1); }; }; })"
def check(name, ok, info=''):
    print('OK  ' if ok else 'FAIL', name, '' if ok else str(info)[:500], flush=True)
    if not ok: bad.append(name)
def tours(pg):
    for _ in range(14):
        pg.wait_for_timeout(150); b = pg.locator(".tour button:has-text('إنهاء الجولة'), .tour button:has-text('خلصنا'), .tour button:has-text('تمام'), .tour button:has-text('تخطّى')")
        if not b.count(): break
        b.first.click()
def gemini(r):
    body = json.loads(r.request.post_data); text = body['contents'][-1]['parts'][-1]['text']; prompts.append(text); out = []
    for line in text.split('\n')[1:]:
        m = json.loads(line); g = {'GINKOROY': 'أعشاب', 'MELAROY': 'أعشاب', 'OPTIROY': 'فيتامينات', 'ROYFIT': 'الأسرع'}.get(m.get('latin'))
        if m.get('name') == 'دوا مجهول': g = 'مسكنات'
        if g: out.append({'i': m['i'], 'g': g})
    r.fulfill(json={'candidates': [{'content': {'parts': [{'text': json.dumps({'rows': out + [{'i': 999, 'g': 'x'}]}, ensure_ascii=False)}]}}]})
with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={'width': 1366, 'height': 768}, locale='ar', timezone_id='Asia/Damascus'); a = ctx.new_page(); a.set_default_timeout(8000)
    ctx.route('**/api/rate*', lambda r: r.fulfill(json={'list': []})); ctx.route('**/generativelanguage.googleapis.com/**', gemini)
    a.on('pageerror', lambda e: errs.append(str(e))); say = {'yes': True}; a.on('dialog', lambda d: (asked.append(d.message), d.accept() if say['yes'] else d.dismiss()))
    a.goto(B); a.wait_for_timeout(2000); i = a.locator('input.in'); i.nth(0).fill('يمام'); i.nth(1).fill('1234'); i.nth(2).fill('1234')
    box = a.locator('input[type=checkbox]'); box.count() and not box.first.is_checked() and box.first.check()
    a.click('button.btn.pri'); tours(a); a.wait_for_timeout(900); tours(a)
    rows = lambda t: a.evaluate(READ, t); one = lambda t, k: next((r for r in rows(t) if r.get('id', r.get('key')) == k), None)
    def nav(r): a.evaluate(f"location.hash='{r}'"); a.wait_for_timeout(500); tours(a)
    def tab(k): a.click(f'.page-tabs [data-tab="{k}"]'); a.wait_for_timeout(300)
    def shot(n, pg=None):
        if SHOTS: (pg or a).wait_for_timeout(350); (pg or a).screenshot(path=f'{SHOTS}/v45-{n}.png')
    pins = lambda: {g['id']: g for g in (one('shared', 'posPins') or {'value': []})['value']}; route = lambda: a.evaluate('location.hash')
    its = rows('items'); idof = lambda en, s='': next(x['id'] for x in its if x['nameEn'] == en and s in x['strength'])
    check('74 sample medicines', len(its) == 74, len(its))
    for _ in range(90):
        if one('shared', 'pinsSorted'): break
        a.wait_for_timeout(1000)
    g = pins(); loose = [x['name'] for x in its if not any(x['id'] in v['ids'] for k, v in g.items() if k != 'quick')]
    check('all sorted without asking, each in one group', not loose and sum(len(v['ids']) for k, v in g.items() if k != 'quick') == 74, (loose, {k: len(v['ids']) for k, v in g.items()}))
    check('the right places', idof('DICLOROY') in g['pain']['ids'] and idof('SENAROY') in g['stomach']['ids'] and idof('JOINTA ROY') in g['bones']['ids'] and idof('MULTROY') in g['kids']['ids'] and idof('DIABOROY') in g['heart']['ids'])
    nav('pos'); tab('groups'); shot('groups'); check('she is told, and can put it back', a.locator('[data-tour="grp-made"]').count() == 1)
    a.locator('[data-tour="grp-made"] button').nth(1).click(); a.wait_for_timeout(400); check('put back: as before', not pins() and a.locator('[data-tour="grp-start"]').count() == 1, pins()); check('and it does not come again by itself', one('shared', 'pinsSorted') and 'was' not in one('shared', 'pinsSorted')['value'])
    a.click('[data-tour="grp-suggest"]'); a.wait_for_timeout(400); check('the button does the same', len(pins()) == len(g), len(pins()))
    # ---- what has no group: by hand, and with the AI
    a.evaluate(PUT, ['items', [{'id': 'x1', 'name': 'دوا مجهول', 'price': 100, 'minStock': 0, 'rx': False, 'createdAt': 1, 'updatedAt': 1, '_dirty': 0}, {'id': 'x2', 'name': 'كونكور', 'generic': 'Bisoprolol', 'price': 100, 'minStock': 0, 'rx': False, 'createdAt': 1, 'updatedAt': 1, '_dirty': 0}]]); a.reload(); a.wait_for_timeout(1500)
    if a.locator('input[type=password]').count(): a.locator('input[type=password]').fill('1234'); a.locator('button:has-text("دخول")').click(); a.wait_for_timeout(1200)
    tours(a); nav('pos'); tab('groups'); check('two with no group', '2' in a.locator('[data-tour="grp-sort"]').inner_text()); a.click('[data-tour="grp-sort"]'); a.wait_for_timeout(300)
    sel = lambda k: a.locator(f'[data-sort-item="{k}"] select'); check('one is known, one is not', sel('x2').input_value() == 'heart' and sel('x1').input_value() == '', (sel('x1').input_value(), sel('x2').input_value())); shot('sort')
    check('no AI chosen: no AI button', a.locator('[data-tour="sort-ai"]').count() == 0); a.keyboard.press('Escape')
    ap = one('shared', 'app') or {'key': 'app', 'value': {}}; ap['value']['ai'] = {**(ap['value'].get('ai') or {}), 'provider': 'gemini', 'apiKey': 'x', 'model': 'gemini-3.5-flash-lite'}; a.evaluate(PUT, ['shared', [ap]]); a.reload(); a.wait_for_timeout(1500)
    if a.locator('input[type=password]').count(): a.locator('input[type=password]').fill('1234'); a.locator('button:has-text("دخول")').click(); a.wait_for_timeout(1200)
    tours(a); nav('pos'); tab('groups'); before = pins(); a.click('[data-tour="grp-sort"]'); a.wait_for_timeout(300); prompts.clear(); a.locator('.modal .check input').check(); a.click('[data-tour="sort-ai"]'); a.wait_for_timeout(1500); shot('sort-ai')
    check('the AI saw every medicine, in parts', sum(len(t.split('\n')) - 1 for t in prompts) == 76 and len(prompts) == 2, [len(t) for t in prompts]); check('nothing changed yet', pins() == before)
    check('its suggestion, and where the medicine was', sel('x1').input_value() == 'pain' and 'عيون' in a.locator(f'[data-sort-item="{idof("OPTIROY")}"]').inner_text()); check('"fastest" is not a use', a.locator(f'[data-sort-item="{idof("ROYFIT")}"]').count() == 0)
    a.click('[data-tour="sort-apply"]'); a.wait_for_timeout(500); n = pins(); herbs = [v for v in n.values() if v.get('name') == 'أعشاب']
    check('applied: moved, and the new group made', 'x1' in n['pain']['ids'] and 'x2' in n['heart']['ids'] and idof('OPTIROY') in n['vitamins']['ids'] and idof('OPTIROY') not in n['eyes']['ids'] and len(herbs) == 1 and len(herbs[0]['ids']) == 3, herbs)
    a.click('[data-tour="grp-undo"] button'); a.wait_for_timeout(400); check('and put back in one tap', pins() == before)
    # ---- the dollar window, where she is
    a.locator('[data-tab="sell"]').click(); a.wait_for_timeout(300); a.locator('.results .prod').first.click(); a.wait_for_timeout(200); a.click('[data-tour="pos-usd"]'); a.wait_for_timeout(500)
    check('the dollar window opens over the sell page', route() == '#pos' and a.locator('.modal [data-tour="dollar-rate"]').count() == 1 and a.locator('#cart .cl-name').count() == 1, route()); shot('dollar'); a.locator('.modal input.in').first.fill('120'); a.locator('.modal [data-tour="dollar-rate"] button:has-text("احفظي")').click(); a.wait_for_timeout(300); a.locator('.modal-foot .btn').first.click(); a.wait_for_timeout(300)
    check('closed: still selling, with the new rate', route() == '#pos' and not a.locator('.modal').count() and '120' in a.locator('[data-tour="pos-usd"]').inner_text() and a.locator('#cart .cl-name').count() == 1)
    # ---- a banknote tapped, then a longer invoice after another page
    note = a.locator('[data-tour="pos-cart"] .pay-quick button, #cart button:has(.num)').filter(has_text=re.compile(r'^[\d,]+$'))
    if note.count():
        note.first.click(); a.wait_for_timeout(200); nav('items'); nav('pos'); a.locator('.results .prod').nth(1).click(); a.locator('.results .prod').nth(1).click(); a.locator('.results .prod').nth(1).click(); a.wait_for_timeout(300); check('the note does not turn into a debt', not a.locator('.pay-back.debt').count())
    else: check('banknotes shown', False)
    # ---- leaving while the sale is being saved does not leave the invoice behind
    before_n = len(rows('sales')); a.evaluate("() => { document.querySelector('.pos-end .btn.pri').click(); location.hash = 'items'; }"); a.wait_for_timeout(900); tours(a); nav('pos'); check('sold once, and the invoice is gone', len(rows('sales')) == before_n + 1 and not a.locator('#cart .cl-name').count(), (len(rows('sales')) - before_n, a.locator('#cart .cl-name').count()))
    # ---- held, and left while it is coming back
    a.locator('.results .prod').first.click(); a.wait_for_timeout(200); a.click('[data-tour="pos-hold"]'); a.wait_for_timeout(400); a.evaluate("() => { document.querySelector('[data-tour=\"pos-held\"] button, .held button').click(); location.hash = 'items'; }"); a.wait_for_timeout(700); nav('pos'); h = (one('settings', 'held') or {'value': []})['value']
    check('a held invoice is never lost', len(h) + a.locator('#cart .cl-name').count() == 1, (len(h), a.locator('#cart .cl-name').count()))
    a.evaluate("sessionStorage.removeItem('posDraft')")
    # ---- a prescription dispensed on another device meanwhile
    a.evaluate(PUT, ['prescriptions', [{'id': 'r1', 'at': 1, 'patient': 'سامر', 'status': 'open', 'lines': [{'name': 'x', 'itemId': its[3]['id'], 'qty': 1}], 'updatedAt': 1, '_dirty': 0}]]); a.reload(); a.wait_for_timeout(1500)
    if a.locator('input[type=password]').count(): a.locator('input[type=password]').fill('1234'); a.locator('button:has-text("دخول")').click(); a.wait_for_timeout(1200)
    tours(a); nav('pos'); tab('orders'); a.locator('[data-order="r1"] button').first.click(); a.wait_for_timeout(500); check('"open" shows the order here', route() == '#pos' and a.locator('.modal').count() == 1); a.keyboard.press('Escape'); a.wait_for_timeout(200)
    a.locator('[data-order="r1"] .btn.pri').click(); a.wait_for_timeout(600); a.evaluate(PUT, ['prescriptions', [{**one('prescriptions', 'r1'), 'status': 'dispensed'}]]); say['yes'] = False; asked.clear(); k = len(rows('sales')); a.locator('.pos-end .btn.pri').click(); a.wait_for_timeout(600); check('asked before selling it a second time', any('انصرفت' in x for x in asked) and len(rows('sales')) == k, asked); say['yes'] = True
    # ---- links and windows
    nav('home'); a.evaluate(PUT, ['customers', [{'id': 'c9', 'name': 'زبون بدين', 'balance': 700, 'createdAt': 1, 'updatedAt': 1, '_dirty': 0}]]); nav('customers'); a.locator('.main input.in').first.fill('بدين'); a.wait_for_timeout(200); tab('debts'); tot = a.locator('.card.spread .big').inner_text(); a.locator('.main input.in').first.fill(''); a.wait_for_timeout(200); check('the total of debts does not follow the search', tot == a.locator('.card.spread .big').inner_text(), tot)
    nav('items'); a.locator('.item-rows tbody tr').nth(2).click(); a.wait_for_timeout(300); nm = a.locator('.modal input.in').first.input_value(); it = next(x for x in rows('items') if x['name'] == nm); a.evaluate(PUT, ['items', [{**it, 'price': 4321}]]); a.locator('.modal input.in').nth(4).fill('شركة جديدة'); a.locator('.modal-foot .btn.pri').click(); a.wait_for_timeout(500); now = one('items', it['id']); check('saving a window keeps a price changed meanwhile', now['price'] == 4321 and now['company'] == 'شركة جديدة', (now['price'], now.get('company')))
    nav('suppliers'); a.locator('.head .btn.pri').click(); a.wait_for_timeout(300); m = a.locator('.modal input.in'); m.nth(0).fill('123') if m.count() else None; a.mouse.click(8, 400); a.wait_for_timeout(200); check('a tap outside does not throw typed things away', a.locator('.modal').count() == 1)
    a.locator('.modal .btn.ghost.sm').first.click(); nav('guide'); a.locator('.main input.in').first.fill('جرد'); a.wait_for_timeout(300); a.evaluate("window.dispatchEvent(new Event('online'))"); a.wait_for_timeout(6000); check('the guide keeps the search', a.locator('.main input.in').first.input_value() == 'جرد')
    nav('items'); tab('groups'); a.locator('[data-tour="items-group-tools"] button:has-text("اجرديهن")').click(); a.wait_for_timeout(300); tab('items'); tab('count'); check('counting a group does not stick', a.locator('[data-tour="count-group"]').count() == 0)
    # ---- windows in place, and the Back button
    nav('items'); nav('home'); a.locator('[data-tour="home-quick"] .btn').nth(1).click(); a.wait_for_timeout(400); check('receiving goods opens over the home page', route() == '#home' and a.locator('.modal').count() == 1); a.go_back(); a.wait_for_timeout(500); check('Back closes the window, the page stays', route() == '#home' and not a.locator('.modal').count(), (route(), a.locator('.modal').count())); a.go_back(); a.wait_for_timeout(500); check('and the next Back goes back', route() == '#items', route())
    nav('settings'); a.click('[data-tour="topbar-menu"]'); a.locator('.top-menu .seg button:has-text("غامق")').first.click(); a.wait_for_timeout(900); a.keyboard.press('Escape'); a.mouse.click(600, 700); a.wait_for_timeout(400); check('dark chosen in the menu: nothing to save in Settings', not a.locator('[data-tour="settings-save"]').count()); a.evaluate("[...document.querySelectorAll('.topbar-user')][0].click()"); a.locator('.top-menu .seg button:has-text("فاتح")').first.click(); a.wait_for_timeout(700); a.mouse.click(600, 700); a.wait_for_timeout(300)
    a.click('.page-tabs [data-tab="pharmacy"]'); a.wait_for_timeout(300); a.locator('.main input.in').first.fill('اسم جديد'); nav('home'); nav('settings'); a.wait_for_timeout(300); check('settings left without saving are still there', a.locator('[data-tour="settings-save"]').count() == 1); a.locator('[data-tour="settings-save"] button:has-text("تراجعي")').click(); a.wait_for_timeout(300)
    # ---- said to a man or to a woman
    nav('home'); check('asked once how to speak', a.locator('[data-tour="talk-ask"]').count() == 1); shot('talk-ask'); me = rows('users')[0]['id']
    a.click('[data-tour="talk-ask"] [data-talk="m"]'); a.wait_for_timeout(500); check('answered: the question is gone, and kept with the person', not a.locator('[data-tour="talk-ask"]').count() and one('users', me)['gender'] == 'm')
    FEM = re.compile(r'(?<![ء-ْ])(?:و?انتي|[وفلب]?ت?(?:اكبسي|كبسي|اختاري|ختاري|اكتبي|كتبي|شوفي|ضيفي|راجعي|راجعيها|افتحي|رتّبي|عدّي|حطّيه|فيكي|صوّري|رجّعيها))(?![ء-ْ])'); left = {}
    for r in ('home', 'pos', 'cash', 'items', 'customers', 'rx', 'suppliers', 'dispose', 'guide', 'start', 'shop', 'settings', 'reports', 'ai'):
        nav(r); f = FEM.findall(a.locator('#root').inner_text() + ' '.join(a.locator('#root [placeholder]').evaluate_all('e => e.map((x) => x.placeholder)')))
        if f: left[r] = f[:5]
    check('a man is not spoken to as a woman on any page', not left, left); nav('pos'); shot('talk-m'); a.click('[data-tour="pos-tabs"] .help-btn, .help-btn >> nth=0') if a.locator('.help-btn').count() else None; a.wait_for_timeout(200); a.keyboard.press('Escape')
    a.reload(); a.wait_for_timeout(1500); nav('home'); a.click('[data-tour="topbar-menu"]'); a.wait_for_timeout(300); shot('talk-menu'); a.click('[data-tour="talk-pick"] [data-talk="f"]'); a.wait_for_timeout(400); a.keyboard.press('Escape'); nav('items'); a.click('.page-tabs [data-tab="count"]'); a.wait_for_timeout(300); tt = a.locator('.main').inner_text(); check('to a woman: also the texts that were written to a man', 'ابدئي جرد' in tt and 'ابدأ جرد' not in tt, tt[:300])
    # ---- phone
    ph = br.new_context(viewport={'width': 390, 'height': 844}, locale='ar', is_mobile=True, has_touch=True, storage_state=ctx.storage_state(indexed_db=True)).new_page(); ph.set_default_timeout(8000); ph.on('pageerror', lambda e: errs.append('phone ' + str(e))); ph.goto(B + '#pos'); ph.wait_for_timeout(2500)
    if ph.locator('input[type=password]').count():
        ph.locator('input[type=password]').fill('1234'); ph.locator('button:has-text("دخول")').click(); ph.wait_for_timeout(1500)
    tours(ph); ph.locator('.page-tabs [data-tab="groups"]').click(); ph.wait_for_timeout(500); shot('ph-groups', ph); check('phone: nothing wider than the screen', ph.evaluate('document.documentElement.scrollWidth') <= 390); ph.locator('[data-tour="grp-sort"]').click(); ph.wait_for_timeout(400); shot('ph-sort', ph); w = ph.locator('.sort-list').evaluate('e => e.scrollWidth - e.clientWidth'); check('phone: the sort list fits', w <= 1, w)
    check('no errors on any page', not errs, errs); br.close()
print('FAILED: ' + ', '.join(bad) if bad else 'ALL GOOD'); raise SystemExit(1 if bad else 0)
