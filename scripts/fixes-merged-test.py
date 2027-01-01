# What only shows once the v0.38 areas are together: cash at receiving and the drawer, expired boxes on the home page, another paper for a
# controlled drug, an order with nothing left to sell, price steps after a conversion, arrived requests, the assistant's item tools.
#   BASE=http://127.0.0.1:8787/ SHOTS=/tmp/x python3 scripts/fixes-merged-test.py      (wrangler dev, fresh state)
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

PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')
NOW = int(time.time() * 1000); DAY = 86400000; S = {'updatedAt': NOW, '_dirty': 1}
def item(id, name, **k): return {'id': id, 'name': name, 'price': 1000, 'minStock': 0, 'rx': False, 'form': 'مضغوطات', 'generic': 'Paracetamol', 'createdAt': 1, **S, **k}
ITEMS = [item('q5', 'ZZDRUG', strength='500 mg'), item('q10', 'ZZDRUG', strength='1000 mg'), item('exp', 'بائتول', strength='20 mg', minStock=5), item('ctl', 'مخدّرينو', strength='10 mg', controlled=True), item('low', 'رخيصول', price=12.3)]
BATCHES = [('q5', 9, '2099-01-01', 100, 1), ('exp', 20, '2020-01-31', 100, 1), ('ctl', 9, '2099-01-01', 100, 1), ('low', 5, '2099-01-01', 10, NOW - 20 * DAY), ('low', 5, '2099-02-01', 12, NOW - 2 * DAY)]
RX = [{'id': 'rx-typed', 'at': NOW, 'patient': 'أحمد', 'doctor': 'د. أول', 'status': 'open', 'lines': [{'name': 'ZZDRUG', 'itemId': 'q5', 'qty': 1}], **S},
      {'id': 'rx-none', 'at': NOW, 'patient': 'مرفوض', 'status': 'open', 'lines': [{'name': 'ZZDRUG', 'itemId': 'q5', 'qty': 1, 'refused': True}], **S},
      {'id': 'rx-gone', 'at': NOW, 'patient': 'صنفو انحذف', 'status': 'open', 'lines': [{'name': 'محذوفول', 'itemId': 'no-such', 'qty': 1}], **S}]
DEL = """([s, k]) => new Promise((res) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const t = r.result.transaction(s, 'readwrite'); t.objectStore(s).delete(k); t.oncomplete = () => { r.result.close(); res(1); }; }; })"""
WAKE = "() => dispatchEvent(new CustomEvent('x-storagemutated-1', { detail: { all: { from: -Infinity, to: [[]], d: 1 } } }))"  # tells Dexie that the rows written above changed, as a pull from the cloud does
REQ = [{'id': 'r-500', 'at': 1, 'name': 'ZZDRUG 500 ملغ', 'qty': 1, 'status': 'open', **S}, {'id': 'r-1000', 'at': 1, 'name': 'ZZDRUG 1 g', 'qty': 1, 'status': 'open', **S}]
SAID = []
def gemini(route):
    b = route.request.post_data_json; last = b['contents'][-1]['parts'][-1].get('text', ''); SAID.append(last)
    route.fulfill(status=200, content_type='application/json', body=json.dumps({"candidates": [{"content": {"parts": [{"text": 'تمام.' if 'TOOL RESULT' in last else ANSWER['chat']}]}}]}))

with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    a = br.new_context(viewport={'width': 1366, 'height': 900}).new_page()
    a.on('pageerror', lambda e: errs.append(str(e))); a.on('dialog', lambda d: d.accept()); a.route('**/generativelanguage.googleapis.com/**', gemini)
    a.goto(B); a.wait_for_timeout(2500)
    a.evaluate("localStorage.homeMore = '1'"); ins = a.locator('input.in'); ins.nth(0).fill('يمام'); ins.nth(1).fill('1234'); ins.nth(2).fill('1234'); a.check('input[type=checkbox]'); a.click('button.btn.pri'); close_tours(a); a.wait_for_timeout(5000); close_tours(a)
    bs = [{'id': f'b{n}', 'itemId': i, 'qty': q, 'expiry': e, 'cost': c, 'createdAt': at, **S} for n, (i, q, e, c, at) in enumerate(BATCHES)]
    app = next((x for x in rows(a, 'shared') if x['key'] == 'app'), {'key': 'app', 'value': {}}); app['value'] = {**app['value'], 'ai': {'provider': 'gemini', 'apiKey': 'x', 'model': 'gemini-3.5-flash-lite', 'baseUrl': ''}, 'currency': {'code': 'SYP', 'symbol': 'ل.س', 'decimals': 2, 'symbolAfter': True}}
    for t, r in (('items', ITEMS), ('batches', bs), ('moves', [{'id': 'm' + b['id'], 'at': 1, 'batchId': b['id'], 'itemId': b['itemId'], 'delta': b['qty'], 'ref': 'opening', **S} for b in bs]), ('prescriptions', RX), ('requests', REQ), ('shared', [{**app, **S}])): a.evaluate(PUT, [t, r])
    a.reload(); a.wait_for_timeout(3000); close_tours(a)
    pay = a.locator('#cart button.pri:text-is("إتمام البيع")')
    def add(q): a.locator('[data-tour="pos-search"] input').fill(q); a.wait_for_timeout(500); a.locator('.prod', has_text=q).first.click(); a.wait_for_timeout(300)
    def dispense(who): nav(a, 'rx'); a.locator('.grid .card', has_text=who).first.click(); a.wait_for_timeout(500)
    newest = lambda: max(rows(a, 'sales'), key=lambda x: x['at'])

    def home():
        nav(a, 'home'); a.locator('[data-tour="auto-prices"]').wait_for(); t = a.locator('.main').inner_text(); shot(a, 'home'); check('only expired boxes left: the home page says it is running out', 'بائتول' in t, t[:300])
        b = a.locator('[data-tour="auto-prices"] .spread', has_text='رخيصول').inner_text(); check('a cheap medicine gets a price step of its size, not 50', '15.00' in b, b)
    section('home', home)

    def drawer():
        nav(a, 'cash'); a.locator('.main input.in').first.fill('5000'); a.locator('.main button:has-text("افتح")').first.click(); a.wait_for_timeout(700)
        exp = lambda: a.locator('.main').inner_text().replace(',', '')
        check('drawer opened with 5000', '5000' in exp()); nav(a, 'suppliers'); a.click('[data-tour="suppliers-receive"]'); m = a.locator('.modal'); a.wait_for_timeout(400)
        if not m.locator('.card.form').count(): m.locator('button:has-text("سطر"), button:has-text("صنف")').first.click(); a.wait_for_timeout(300)
        l = m.locator('.card.form').first; l.locator('select').first.select_option('q5')
        for lab, v in (('الكمية', '3'), ('كلفة الوحدة', '400')): l.locator('label.field', has_text=lab).first.locator('input').fill(v)
        l.locator('input[type=date], input[type=month]').first.fill('2099-01-31'); m.locator('label.field', has_text='المدفوع الآن').locator('input').fill('700'); m.locator('[data-tour="receive-method"]').select_option('cash'); shot(a, 'receive')
        m.locator('.modal-foot button:has-text("أضف للمخزون")').click(); a.wait_for_timeout(1000); pur = max(rows(a, 'purchases'), key=lambda x: x['at'])
        check('received with cash', pur.get('method') == 'cash' and pur['paid'] == 700 and pur.get('device'), pur); nav(a, 'cash'); check('the cash comes off the drawer (4300)', '4300' in exp(), exp()[:500])
        r = {x['id']: x['status'] for x in rows(a, 'requests')}; check('the request for the strength that came has arrived, the other still waits', r == {'r-500': 'arrived', 'r-1000': 'open'}, r)
    section('drawer', drawer)

    def controlled():
        dispense('أحمد'); a.locator('.modal-foot button', has_text='اصرف').click(); a.wait_for_timeout(900); add('مخدّرينو'); pay.click(); a.wait_for_timeout(700); m = a.locator('.modal:has([data-tour="pos-controlled"])')
        m.locator('label.field', has_text='اسم الطبيب').locator('input').fill('د. تاني'); m.locator('label.field', has_text='اسم المريض').locator('input').fill('سامر'); m.locator('input[type=file]').last.set_input_files({'name': 'r.png', 'mimeType': 'image/png', 'buffer': PNG}); a.wait_for_timeout(500)
        m.locator('button:has-text("سجّلي وكمّلي")').click(); a.wait_for_timeout(1200); o = one(a, 'prescriptions', 'rx-typed'); n = one(a, 'prescriptions', newest()['prescriptionId'])
        check('another doctor and patient: a prescription of its own', o['patient'] == 'أحمد' and o['doctor'] == 'د. أول' and not o.get('image') and len(o['lines']) == 1 and n['patient'] == 'سامر' and n['doctor'] == 'د. تاني', (o, n)); check('both are dispensed', o['status'] == n['status'] == 'dispensed'); a.keyboard.press('Escape')
    section('controlled', controlled)

    def refused():
        dispense('مرفوض'); check('nothing left to sell: the button is off', a.locator('.modal-foot button', has_text='اصرف').is_disabled()); a.keyboard.press('Escape')
        dispense('صنفو انحذف'); a.locator('.modal-foot button', has_text='اصرف').click(); a.wait_for_timeout(900); check('it says what was left out', 'محذوفول' in a.locator('[data-tour="pos-left"]').inner_text()); add('ZZDRUG'); pay.click(); a.wait_for_timeout(1000)
        check('the next sale is not linked to it', not newest().get('prescriptionId') and one(a, 'prescriptions', 'rx-gone')['status'] == 'open', newest()); a.keyboard.press('Escape')
    section('refused', refused)

    def tools():
        nav(a, 'ai')
        def tool(fn, **args):
            ANSWER['chat'] = '<<TOOL ' + json.dumps({'name': fn, 'args': args}, ensure_ascii=False) + '>>'; SAID.clear(); a.locator('.chat-page textarea').fill('سؤال'); a.locator('.chat-page button[aria-label="إرسال"]').click(); a.wait_for_timeout(2500)
            return next((x for x in SAID if 'TOOL RESULT' in x), '')
        r = tool('itemDetail', name='ZZDRUG 500 mg'); check('a full name finds that strength', '"strength":"500 mg"' in r and 'sold90' in r, r[:400])
        r = tool('itemDetail', name='ZZDRUG'); check('two strengths: both are offered', 'ZZDRUG 500 mg' in r and 'ZZDRUG 1000 mg' in r and 'sold90' not in r, r[:400]); r = tool('searchItems', q='بائتول 20 mg'); check('search by full name', '"expired":20' in r, r[:400])
    section('tools', tools)
    def small():  # after two zeros were removed: amounts such as 1.10
        a.evaluate(PUT, ['items', [item('tiny', 'سنتيمول', price=1.1)]]); a.evaluate(PUT, ['batches', [{'id': 'bt', 'itemId': 'tiny', 'qty': 50, 'expiry': '2099-01-01', 'cost': 0.8, 'createdAt': 1, **S}]])
        a.evaluate(PUT, ['insurers', [{'id': 'ins', 'name': 'تأمين تجربة', 'coverPct': 80, 'balance': 0, 'createdAt': 1, **S}]]); a.evaluate(WAKE); nav(a, 'pos')
        paid = a.locator('#cart label.field', has_text='المدفوع').locator('input')
        for _ in range(3): add('سنتيمول')
        n = len(rows(a, 'sales')); a.click('[data-paid="other"]'); paid.fill('3.3'); pay.click(); a.wait_for_timeout(900); x = newest(); check('3 × 1.10 paid with 3.3 is paid in full', len(rows(a, 'sales')) == n + 1 and x['total'] == 3.3 and x['paid'] == 3.3, x); a.keyboard.press('Escape')
        add('سنتيمول'); a.click('[data-tour="pos-insurance"]'); a.locator('#cart select').filter(has=a.locator('option[value="ins"]')).select_option('ins'); a.wait_for_timeout(300); pay.click(); a.wait_for_timeout(900); x = newest(); check('the insurer pays 0.88 of 1.10', x.get('insurerShare') == 0.88 and x['paid'] == 0.22, x); a.keyboard.press('Escape')
    section('small', small)

    def converted():  # another device converts while an invoice is open here
        nav(a, 'pos'); a.evaluate(PUT, ['items', [item('big', 'مليونول', price=50000)]]); a.evaluate(WAKE); a.wait_for_timeout(500); add('مليونول')
        a.click('[data-tour="pos-discount"]'); a.locator('#cart label.field', has_text='خصم').first.locator('input').fill('2000'); a.wait_for_timeout(300); was = a.locator('#cart').inner_text()
        mark = {'device': 'other', 'factor': 0.01, 'total': 0.01, 'at': int(time.time() * 1000)}
        a.evaluate(PUT, ['shared', [{'key': 'convert', 'value': mark, **S}]]); a.evaluate(WAKE); a.wait_for_timeout(600); n = len(rows(a, 'sales')); pay.click(); a.wait_for_timeout(600); check('no sale while the amounts are being converted', len(rows(a, 'sales')) == n)
        a.evaluate(PUT, ['items', [item('big', 'مليونول', price=500)]]); a.evaluate(PUT, ['shared', [{'key': 'convert', 'value': {**mark, 'done': True, 'at': mark['at'] + 500}, **S}]]); a.evaluate(WAKE); a.wait_for_timeout(1200)
        check('the open invoice says that amounts were converted', a.locator('[data-tour="pos-converted"]').count() == 1, a.locator('#cart').inner_text()[:300]); shot(a, 'converted'); pay.click(); a.wait_for_timeout(900); x = newest(); check('it is sold in the new unit (500 − 20)', len(rows(a, 'sales')) == n + 1 and x['total'] == 480 and x['discount'] == 20, (was[:200], x)); a.keyboard.press('Escape')
    section('converted', converted)

    def gone():
        a.evaluate(PUT, ['prescriptions', [{'id': 'rx-del', 'at': NOW, 'patient': 'رح تنحذف', 'status': 'open', 'lines': [{'name': 'ZZDRUG', 'itemId': 'q5', 'qty': 1}], **S}]]); dispense('رح تنحذف')
        a.evaluate(DEL, ['prescriptions', 'rx-del']); a.locator('.modal label.field', has_text='الطبيب').locator('input').fill('د. متأخر'); a.locator('.modal-foot button', has_text='حفظ').click(); a.wait_for_timeout(800)
        check('a prescription deleted on another device does not come back', not one(a, 'prescriptions', 'rx-del') and a.locator('.modal').count() == 0)
    section('gone', gone)

    def hidden():
        a.evaluate(PUT, ['users', [{**rows(a, 'users')[0], 'role': 'pharmacist', 'updatedAt': int(time.time() * 1000), '_dirty': 1}]]); a.reload(); a.wait_for_timeout(2500)
        if a.locator('input[type=password]').count(): a.locator('input[type=password]').first.fill('1234'); a.keyboard.press('Enter'); a.wait_for_timeout(1000)
        close_tours(a); nav(a, 'home'); a.wait_for_timeout(1500); check('a pharmacist does not see costs on the home page', not re.search(r'كلفة\s+[\d.]', a.locator('.main').inner_text()) and a.locator('[data-tour="auto-prices"]').count() == 1)
        nav(a, 'items')
        with a.expect_download() as d: (a.click('[data-tour="items-more"]'), a.locator('.pos-menu button:has-text("تصدير")').first.click())
        head = open(d.value.path(), encoding='utf-8-sig').readline(); check('nor in the exported medicines', 'price' in head and 'cost' not in head, head)
        a.locator('table.item-rows tbody tr').first.click(); a.wait_for_timeout(600); check('nor in the boxes of a medicine', a.locator('.modal th:has-text("الكلفة")').count() == 0 and a.locator('.modal th').count() > 0)
    section('hidden', hidden)
    check('no page errors', not errs, errs); br.close()
print(f'\n{len(ok)} passed, {len(bad)} failed', bad)
raise SystemExit(1 if bad else 0)
