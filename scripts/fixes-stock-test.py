# Stock, suppliers, customers and the assistant: usable stock, double taps, invoice photos by strength, rising costs, AI payments,
# who sees profit, insured invoices in the history, full names.
#   BASE=http://127.0.0.1:8787/ SHOTS=/tmp/x python3 scripts/fixes-stock-test.py      (wrangler dev, fresh state)
import base64, json, os, re, time
from playwright.sync_api import sync_playwright
B = os.environ.get('BASE', 'http://127.0.0.1:8787/'); SHOTS = os.environ.get('SHOTS')
READ = """(s) => new Promise((res) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const q = r.result.transaction(s).objectStore(s).getAll(); q.onsuccess = () => { res(q.result); r.result.close(); }; }; })"""
PUT = """([s, rows]) => new Promise((res) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const t = r.result.transaction(s, 'readwrite'); for (const x of rows) t.objectStore(s).put(x); t.oncomplete = () => { r.result.close(); res(1); }; }; })"""
ok = []; bad = []; ASKED = []; ANSWER = {'chat': 'تمام.'}
def check(name, cond, info=''):
    (ok if cond else bad).append(name); print(('✓ ' if cond else '✗ ') + name, '' if cond else str(info)[:500], flush=True)
def close_tours(pg):
    for _ in range(10):
        pg.wait_for_timeout(400)
        b = pg.locator(".tour button:has-text('إنهاء الجولة'), .tour button:has-text('خلصنا'), .tour button:has-text('تمام'), .tour button:has-text('تخطّى')")
        if not b.count(): break
        b.first.click()
def nav(pg, h): pg.evaluate("location.hash='shop'"); pg.wait_for_timeout(200); pg.evaluate(f"location.hash='{h}'"); pg.wait_for_timeout(900); close_tours(pg)
def rows(pg, s): return pg.evaluate(READ, s)
def one(pg, s, id): return next((x for x in rows(pg, s) if x['id'] == id), None)
def shot(pg, n):
    if SHOTS: pg.wait_for_timeout(400); pg.screenshot(path=f'{SHOTS}/{n}.png')
def section(name, fn):
    try: fn()
    except Exception as e: shot(a, 'fail-' + name.replace(' ', '-')); check(name + ' (ran without crashing)', False, e)
def twice(loc): loc.evaluate('(b) => { b.click(); b.click(); }')  # two taps before the first save is finished

INVOICE = {"supplier": "مستودع تجربة", "invoiceNo": "77", "lines": [
    {"name": "ZZDRUG 500 mg", "no": 1, "qty": 10, "cost": 100, "expiry": "2099-01-31"},                 # the number points to the 1000 mg one
    {"name": "ZZDRUG", "strength": "500 mg", "no": None, "qty": 5, "cost": 100, "expiry": "2099-01-31"},
    {"name": "ZZDRUG", "no": 1, "qty": 3, "cost": 100, "expiry": "2099-01-31"}]}                          # no strength printed
def gemini(route):
    body = route.request.post_data_json; sysx = json.dumps(body['systemInstruction'], ensure_ascii=False); user = body['contents'][-1]['parts'][-1].get('text', '')
    ASKED.append({'sys': sysx, 'all': json.dumps(body['contents'], ensure_ascii=False), 'user': user})
    if 'warehouse purchase invoices' in sysx: txt = json.dumps(INVOICE, ensure_ascii=False)
    elif 'photo of pharmacy shelves' in sysx: txt = json.dumps({"names": [{"name": "ZZDRUG", "box_2d": [100, 100, 300, 400]}, {"name": "ZZDRUG", "strength": "1000 mg", "box_2d": [500, 100, 700, 400]}]})
    elif 'AI assistant built into' in sysx: txt = ANSWER['chat']
    else: txt = 'تمام.'
    route.fulfill(status=200, content_type='application/json', body=json.dumps({"candidates": [{"content": {"parts": [{"text": txt}]}}]}))

PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')
NOW = int(time.time() * 1000); DAY = 86400000
def item(id, name, **k): return {'id': id, 'name': name, 'price': 1000, 'minStock': 0, 'rx': False, 'form': 'مضغوطات', 'generic': 'Paracetamol', 'createdAt': 1, 'updatedAt': NOW, '_dirty': 1, **k}
ITEMS = [item('aa-1000', 'ZZDRUG', strength='1000 mg'), item('bb-500', 'ZZDRUG', strength='500 mg'),
         item('exp', 'بائتول', strength='20 mg', minStock=2), item('mix', 'مخلوطول', strength='30 tab', minStock=2), item('rise', 'غاليتول', strength='10 mg', price=1300), item('kept', 'ثابتول', price=1560)]
BATCHES = [('exp', 10, '2020-01-31', 100, 1), ('mix', 4, '2099-01-01', 100, 1), ('mix', 3, '2020-01-31', 100, 2),
           ('rise', 5, '2099-01-01', 1000, NOW - 20 * DAY), ('rise', 5, '2099-02-01', 1200, NOW - 2 * DAY), ('kept', 5, '2099-01-01', 1000, NOW - 20 * DAY), ('kept', 5, '2099-02-01', 1200, NOW - 2 * DAY)]
def sale(id, no, at, item, **k): return {'id': id, 'no': no, 'at': at, 'lines': [{'itemId': item, 'name': item, 'qty': 1, 'price': 1300, 'cost': 1000}], 'discount': 0, 'total': 1300, 'paid': 1300, 'method': 'cash', 'updatedAt': NOW, '_dirty': 1, **k}
SALES = [sale('s-kept', 'T-1', NOW - 5 * DAY, 'kept'), sale('s-ins', 'T-2', NOW - DAY, 'mix', customerId='c-ins', total=3000, paid=600, insurerShare=2400), sale('s-back', 'T-3', NOW - DAY, 'mix', customerId='c-ins', total=777, paid=0, returned=True)]
CUST = [{'id': i, 'name': n, 'phone': f, 'balance': 0, 'createdAt': 1, 'updatedAt': NOW, '_dirty': 1} for i, n, f in (('c-ali', 'سمير علي', '0944000111'), ('c-has', 'سمير حسن', '0944000222'), ('c-om', 'أم سمير', '0944000333'), ('c-one', 'وحيد التجربة', '0944000444'), ('c-ins', 'مؤمّن تجربة', ''))]
LEDGER = [{'id': 'l-' + c['id'], 'at': 1, 'partyId': c['id'], 'party': 'customer', 'delta': 90000, 'ref': 'opening', 'updatedAt': NOW, '_dirty': 1} for c in CUST[:4]]
for c in CUST[:4]: c['balance'] = 90000

with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    a = br.new_context(viewport={'width': 1366, 'height': 900}).new_page()
    a.on('pageerror', lambda e: errs.append(str(e))); a.on('dialog', lambda d: d.accept()); a.route('**/generativelanguage.googleapis.com/**', gemini)
    a.goto(B); a.wait_for_timeout(2500)
    a.evaluate("localStorage.homeMore = '1'"); ins = a.locator('input.in'); ins.nth(0).fill('يمام'); ins.nth(1).fill('1234'); ins.nth(2).fill('1234'); a.check('input[type=checkbox]'); a.click('button.btn.pri'); close_tours(a); a.wait_for_timeout(5000); close_tours(a)
    a.evaluate(PUT, ['items', ITEMS])
    bs = [{'id': f'b{n}', 'itemId': i, 'qty': q, 'expiry': e, 'cost': c, 'createdAt': at, 'updatedAt': NOW, '_dirty': 1} for n, (i, q, e, c, at) in enumerate(BATCHES)]
    a.evaluate(PUT, ['batches', bs]); a.evaluate(PUT, ['moves', [{'id': 'm' + b['id'], 'at': 1, 'batchId': b['id'], 'itemId': b['itemId'], 'delta': b['qty'], 'ref': 'opening', 'updatedAt': NOW, '_dirty': 1} for b in bs]])
    a.evaluate(PUT, ['sales', SALES]); a.evaluate(PUT, ['customers', CUST]); a.evaluate(PUT, ['ledger', LEDGER])
    owner = rows(a, 'users')[0]; a.evaluate(PUT, ['users', [{**owner, 'id': 'u-ph', 'name': 'صيدلي تجربة', 'role': 'pharmacist', 'updatedAt': NOW, '_dirty': 1}]])
    app = next((x for x in rows(a, 'shared') if x['key'] == 'app'), {'key': 'app', 'value': {}}); app['value'] = {**app['value'], 'ai': {'provider': 'gemini', 'apiKey': 'x', 'model': 'gemini-3.5-flash-lite', 'baseUrl': ''}}
    a.evaluate(PUT, ['shared', [{**app, 'updatedAt': NOW, '_dirty': 1}]]); a.evaluate(PUT, ['chats', [{'id': 'old', 'at': 1, 'thread': 'main', 'role': 'assistant', 'text': 'ربحك القديم 999'}]])
    a.reload(); a.wait_for_timeout(3000); close_tours(a)

    def medicines():
        nav(a, 'items')
        first = a.locator('[data-tour="items-tools"] button').first; check('new item is the first button', 'صنف جديد' in first.inner_text())
        def row(q): a.locator('input[placeholder="بحث…"]').fill(q); a.wait_for_timeout(400); return a.locator('table.item-rows tbody tr').first.locator('td').nth(2).inner_text().split()
        r = row('بائتول'); check('only expired boxes: 0 available, 10 expired', r[0] == '0' and r[-1] == '10', r)
        r = row('مخلوطول'); check('4 good + 3 expired: 4 available, 3 expired', r[0] == '4' and r[-1] == '3', r); shot(a, 'items-pc')
        a.set_viewport_size({'width': 390, 'height': 844}); a.wait_for_timeout(500); x = first.bounding_box(); check('on the phone the button is on the screen', x['x'] >= 0 and x['x'] + x['width'] <= 390, x); shot(a, 'items-ph')
        a.set_viewport_size({'width': 1366, 'height': 900}); a.locator('input[placeholder="بحث…"]').fill('')
        a.locator('.tab', has_text='ناقص').click(); a.wait_for_timeout(300); check('the low filter has the expired one', a.locator('table.item-rows tr', has_text='بائتول').count() == 1)
        nav(a, 'items'); a.locator('button:has-text("صنف جديد")').first.click(); f = a.locator('.modal'); f.locator('input.in').first.fill('كبستينول')
        f.locator('label.field', has_text='الكمية').locator('input').last.fill('7'); twice(f.locator('.modal-foot button:text-is("حفظ")')); a.wait_for_timeout(700)
        it = next(i for i in rows(a, 'items') if i['name'] == 'كبستينول'); check('a new item saved with two taps gets its stock once', sum(b['qty'] for b in rows(a, 'batches') if b['itemId'] == it['id']) == 7)
    section('medicines', medicines)

    def order():
        nav(a, 'suppliers'); a.locator('.tab', has_text='اقتراح طلبية').click(); a.wait_for_timeout(500)
        r = a.locator('table.tbl tr', has_text='بائتول'); t = r.inner_text() if r.count() else ''; check('expired boxes do not stop a reorder; strength shown', '20 mg' in t and r.locator('td b.num').inner_text() == '2', t); shot(a, 'order-pc')
    section('order', order)

    def payment():
        nav(a, 'customers'); a.click('td:has-text("وحيد التجربة")'); a.wait_for_timeout(400); m = a.locator('.modal'); m.locator('label.field', has_text='استلام دفعة').locator('input').fill('1000'); twice(m.locator('button:text-is("سجّل")')); a.wait_for_timeout(700)
        check('two taps = one customer payment', one(a, 'customers', 'c-one')['balance'] == 89000, one(a, 'customers', 'c-one')); a.keyboard.press('Escape')
        a.click('td:has-text("مؤمّن تجربة")'); a.wait_for_timeout(500); h = a.locator('.modal table.tbl').last; tr = h.locator('tr')
        t = [tr.nth(i).inner_text() for i in range(tr.count())]; ins = next(x for x in t if 'T-2' in x); back = next(x for x in t if 'T-3' in x)
        check('the insurer share is not a debt of the patient', '2,400' not in ins, ins); check('a returned invoice is marked and owes nothing', 'مرتجعة' in back and '777' not in back, back); shot(a, 'history-pc'); a.keyboard.press('Escape')
    section('payment', payment)

    def receive():
        nav(a, 'suppliers'); a.click('[data-tour="suppliers-receive"]'); m = a.locator('.modal'); m.locator('input[type=file]').last.set_input_files({'name': 'i.png', 'mimeType': 'image/png', 'buffer': PNG}); a.wait_for_timeout(1800)
        lines = m.locator('.card.form'); sel = [lines.nth(i).locator('select').input_value() for i in range(3)]
        ask = next(x for x in ASKED if 'warehouse purchase' in x['sys']); check('the AI gets numbered items and is asked for the strength', re.search(r'\d+\. ZZDRUG \| 500 mg', ask['user']) and '\\"strength\\"' in ask['sys'], ask['sys'][:300])
        check('a clear strength is linked to that item', sel[1] == 'bb-500', sel); check('the AI number never wins over the written strength', sel[0] != 'aa-1000', sel); check('no strength on the invoice: nothing chosen', sel[2] == '', sel)
        check('the printed words stay visible', 'ZZDRUG 500 mg' in lines.nth(0).inner_text() and lines.nth(2).locator('[data-tour="receive-printed"]').count() == 1); shot(a, 'receive-pc')
        a.set_viewport_size({'width': 390, 'height': 844}); lines.nth(2).scroll_into_view_if_needed(); shot(a, 'receive-ph'); a.set_viewport_size({'width': 1366, 'height': 900})
        n = len(rows(a, 'purchases')); save = m.locator('.modal-foot button:has-text("أضف للمخزون")'); save.click(); a.wait_for_timeout(500); check('it cannot be saved before choosing', len(rows(a, 'purchases')) == n and 'ما اخترتي' in m.inner_text())
        for i in range(3):
            if sel[i] == '': lines.nth(i).locator('select').select_option('bb-500')
        m.locator('label.field', has_text='المدفوع الآن').locator('input').fill('500'); m.locator('[data-tour="receive-method"]').select_option('shamcash'); twice(save); a.wait_for_timeout(1000)
        ps = rows(a, 'purchases'); check('two taps = one purchase', len(ps) == n + 1, len(ps) - n); pur = max(ps, key=lambda x: x['at']); check('the payment method is kept with it', pur.get('method') == 'shamcash' and pur['paid'] == 500, pur)
        check('all boxes went to the 500 mg one', sum(b['qty'] for b in rows(a, 'batches') if b['itemId'] == 'bb-500') == 18 and pur['lines'][0]['name'] == 'ZZDRUG 500 mg', pur['lines'])
    section('receive', receive)

    def shelf():
        nav(a, 'shop'); a.locator('button:has-text("صوّري رف")').first.click(); a.wait_for_timeout(400); m = a.locator('.modal'); m.locator('input[type=file]').last.set_input_files({'name': 'i.png', 'mimeType': 'image/png', 'buffer': PNG}); a.wait_for_timeout(1800)
        c = m.locator('[data-tour="shelf-choose"]'); check('shelf photo: same name, no strength = she chooses', c.count() == 1 and c.input_value() == ''); check('shelf photo: written strength is linked', 'ZZDRUG 1000 mg' in m.inner_text()); c.select_option('bb-500'); shot(a, 'shelf-pc')
        m.locator('.modal-foot button.pri').click(); a.wait_for_timeout(900); check('shelf photo: both saved', all(one(a, 'items', i).get('shelf') for i in ('aa-1000', 'bb-500')))
    section('shelf', shelf)

    def rises():
        nav(a, 'home'); c = a.locator('[data-tour="auto-prices"]'); c.wait_for(timeout=8000); t = c.inner_text()
        check('the rise is suggested once, with the strength', 'غاليتول 10 mg' in t and '1,600' in t, t); check('a price that already keeps the margin is not suggested', 'ثابتول' not in t, t)
        c.locator('.spread', has_text='غاليتول').locator('button').click(); a.wait_for_timeout(1200)
        check('applied once and not suggested again', one(a, 'items', 'rise')['price'] == 1600 and a.locator('[data-tour="auto-prices"]', has_text='غاليتول').count() == 0, one(a, 'items', 'rise')['price']); shot(a, 'home-pc')
    section('rises', rises)

    def ask(text, answer):
        ANSWER['chat'] = answer; a.locator('.chat-page textarea').fill(text); a.locator('.chat-page button[aria-label="إرسال"]').click(); a.wait_for_timeout(1500)
    pay = lambda n: 'جاهزة.\n<<ACTIONS [{"type":"record_payment","name":"%s","amount":1000}]>>' % n
    def assistant():
        nav(a, 'ai'); check('the owner keeps the old conversation', 'ربحك القديم 999' in a.locator('.chat').inner_text())
        ask('سمير دفع 1000', pay('سمير')); c = a.locator('.action-card').last; t = c.inner_text(); go = c.locator('button:text-is("تأكيد")')
        check('similar names: three choices with phone and debt, no confirm yet', all(x in t for x in ('سمير علي', 'سمير حسن', 'أم سمير', '0944000222', '90,000')) and go.is_disabled(), t); shot(a, 'pay-pc')
        c.locator('label', has_text='سمير حسن').locator('input').check(); twice(go); a.wait_for_timeout(900)
        check('the chosen one paid, once', [one(a, 'customers', i)['balance'] for i in ('c-ali', 'c-has', 'c-om')] == [90000, 89000, 90000], [one(a, 'customers', i)['balance'] for i in ('c-ali', 'c-has', 'c-om')])
        ask('وحيد دفع 1000', pay('وحيد')); t = a.locator('.action-card').last.inner_text(); check('one match: the card shows the real customer', 'وحيد التجربة' in t and '0944000444' in t, t)
        check('the owner gets profit in the data', any('grossProfitLast30Days' in x['all'] for x in ASKED))
        ask('بيع ZZDRUG', 'تمام.\n<<ACTIONS [{"type":"add_to_cart","name":"ZZDRUG","qty":2}]>>'); check('selling: two strengths = she chooses', a.locator('.action-card').last.locator('[data-tour="ai-pick-item"] button').count() == 2); shot(a, 'cart-choice-pc')
        a.set_viewport_size({'width': 390, 'height': 844}); a.locator('.action-card').nth(-2).scroll_into_view_if_needed(); shot(a, 'pay-ph'); a.set_viewport_size({'width': 1366, 'height': 900})
        ASKED.clear(); a.locator('[data-tour="topbar-menu"]').click(); a.wait_for_timeout(300); a.locator('.top-menu button:has-text("قفل")').click(); a.wait_for_timeout(600)
        a.locator('button', has_text='صيدلي تجربة').first.click(); a.wait_for_timeout(400); a.keyboard.type('1234'); a.keyboard.press('Enter'); a.wait_for_timeout(1500); close_tours(a); nav(a, 'ai')
        t = a.locator('.chat').inner_text(); check('the pharmacist does not see the owner conversation', '999' not in t and 'سمير' not in t, t); check('and is not offered a profit question', 'ربحاً' not in t, t)
        ask('كيف الشغل؟', 'منيح.'); q = ASKED[-1]['all']; check('nor is it sent to the AI', 'ربحك القديم' not in q and 'grossProfit' not in q and 'recentActivity' not in q and 'pharmacistPrice' not in q and 'revenueLast30Days' in q, q[:300])
        check('expired boxes are not stock for the AI', re.search(r'بائتول[^}]*?stock\\*": *0', q), q[q.find('بائتول'):][:300])
    section('assistant', assistant)
    def looks():
        a.evaluate("document.documentElement.dataset.scheme = 'dark'; for (const e of document.querySelectorAll('.tour')) e.remove()")
        for w, h, n in ((1366, 900, 'pc'), (390, 844, 'ph')):
            a.set_viewport_size({'width': w, 'height': h})
            nav(a, 'items'); a.locator('input[placeholder="بحث…"]').fill('مخلوطول'); shot(a, f'dark-items-{n}')
            nav(a, 'suppliers'); a.locator('.tab', has_text='اقتراح طلبية').click(); a.wait_for_timeout(400); shot(a, f'dark-order-{n}')
            nav(a, 'suppliers'); a.click('[data-tour="suppliers-receive"]'); m = a.locator('.modal'); m.locator('input[type=file]').last.set_input_files({'name': 'i.png', 'mimeType': 'image/png', 'buffer': PNG}); a.wait_for_timeout(1500); m.locator('.card.form').last.scroll_into_view_if_needed(); shot(a, f'dark-receive-{n}')
            check(f'nothing wider than the screen ({n})', a.evaluate('document.querySelector(".modal").scrollWidth <= document.querySelector(".modal").clientWidth + 1')); a.keyboard.press('Escape')
            nav(a, 'ai'); ask('سمير دفع 1000', pay('سمير')); a.locator('.action-card').last.scroll_into_view_if_needed(); shot(a, f'dark-pay-{n}')
    if SHOTS: section('looks', looks)  # pictures only
    check('no page errors', not errs, errs); br.close()
print(f'\n{len(ok)} passed, {len(bad)} failed', bad); raise SystemExit(1 if bad else 0)
