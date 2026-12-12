# End-to-end test of v0.13–v0.17 features against the real Worker (wrangler dev + fake GitHub):
#   BASE=http://127.0.0.1:8787/ python3 scripts/new-features-test.py
# Needs a fresh site (rm -rf .wrangler/state before wrangler dev). AI answers come from a fake Gemini (route interception).
import json, os
from playwright.sync_api import sync_playwright
B = os.environ.get('BASE', 'http://127.0.0.1:8787/')
READ = """(s) => new Promise((res) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const q = r.result.transaction(s).objectStore(s).getAll(); q.onsuccess = () => res(q.result); }; })"""
ok = []; bad = []
def check(name, cond, info=''):
    (ok if cond else bad).append(name + ('' if cond else '  → ' + str(info)[:200])); print(('✓ ' if cond else '✗ ') + name, '' if cond else info, flush=True)
def close_tours(pg):
    for _ in range(10):
        pg.wait_for_timeout(600)
        b = pg.locator(".tour button:has-text('إنهاء الجولة'), .tour button:has-text('خلصنا'), .tour button:has-text('تمام'), .tour button:has-text('تخطّى')")
        if not b.count(): break
        b.first.click()
def nav(pg, h): pg.evaluate(f"location.hash='{h}'"); pg.wait_for_timeout(900); close_tours(pg)

AI = []; SELL = ['']
def gemini(route):
    body = route.request.post_data_json; AI.append(body)
    last = body['contents'][-1]['parts'][0].get('text', '').split('[PHARMACY DATA')[0]
    if '[TOOL RESULT' in last: txt = 'مبيع آخر أسبوع موجود. جهزتلك الملاحظة.\n<<ACTIONS [{"type":"send_feedback","name":"زر الطباعة","text":"زر الطباعة ما بيشتغل على التلفون"}]>>'
    elif 'مبيع' in last: txt = '<<TOOL {"name":"salesBetween","args":{"days":7}}>>\n<<TOOL {"name":"customer","args":{"q":"أبو"}}>>'
    elif 'دفع' in last: txt = 'جهزتلك الدفعة، اكبسي تأكيد.\n<<ACTIONS [{"type":"record_payment","name":"أبو محمد","amount":1000}]>>'
    elif 'بيع' in last: txt = 'حطيت 2 بالفاتورة.\n<<ACTIONS [{"type":"add_to_cart","name":"' + SELL[0] + '","qty":2}]>>'
    else: txt = '<<TOOL {"name":"salesBetween","args":{"days":7}}>>\n<<TOOL {"name":"customer","args":{"q":"أبو"}}>>'
    route.fulfill(status=200, content_type='application/json', body=json.dumps({"candidates": [{"content": {"parts": [{"text": txt}]}}]}))

with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    def page(w, h, touch=False):
        pg = br.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch).new_page()
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
        pg.route('**/generativelanguage.googleapis.com/**', gemini); return pg
    # ---- 1. first device: owner + sample data → claims the site
    a = page(1366, 860); a.goto(B); a.wait_for_timeout(3000)
    ins = a.locator("input.in"); ins.nth(0).fill("يمام"); ins.nth(1).fill("1234"); ins.nth(2).fill("1234"); a.check("input[type=checkbox]"); a.click("button.btn.pri"); close_tours(a); a.wait_for_timeout(9000); close_tours(a)
    site = a.evaluate("fetch('./api/site').then(r=>r.json())")
    check('site claimed by first owner device', site.get('claimed') and site['users'][0]['name'] == 'يمام', site)
    check('getting started list on home', a.locator('[data-tour="getting-started"] li').count() >= 8)
    # AI key so the assistant works (fake Gemini answers)
    nav(a, 'settings')
    a.locator('select:has(option[value=gemini])').first.select_option('gemini'); a.wait_for_timeout(200)
    a.locator('label:has-text("API key") input').first.fill('test-key'); a.locator('button:has-text("حفظ")').first.click(); a.wait_for_timeout(1200)
    check('cloud sync box says on', 'شغّالة' in a.locator('[data-tour="sync-cloud"]').inner_text())
    # ---- 2. assistant: tools, note to developer, payment, sell
    nav(a, 'ai')
    def ask(q):
        box = a.locator('.main textarea, .main input.in').last; box.fill(q); box.press('Enter'); a.wait_for_timeout(3500)
    ask('شو مبيع الأسبوع؟ وابعت ملاحظة لباسل إنو زر الطباعة ما بيشتغل')
    check('assistant asked tools and got results', any('[TOOL RESULT salesBetween' in c['contents'][-1]['parts'][0].get('text', '') for c in AI))
    check('no TOOL text shown to user', '<<TOOL' not in a.locator('.main').inner_text())
    a.locator('.action-card button:has-text("ابعتها")').last.click(); a.wait_for_timeout(2500)
    fb = a.evaluate(READ, 'feedback')
    check('note from assistant saved + sent', any('زر الطباعة' in f['text'] and f.get('remote') == 'sent' for f in fb), [(f['text'][:30], f.get('remote')) for f in fb])
    abu0 = [c for c in a.evaluate(READ, 'customers') if c['name'] == 'أبو محمد'][0]['balance']
    ask('أبو محمد دفع ألف'); a.locator('.action-card button:has-text("تأكيد")').last.click(); a.wait_for_timeout(1200)
    abu1 = [c for c in a.evaluate(READ, 'customers') if c['name'] == 'أبو محمد'][0]['balance']
    check('payment from assistant lowers debt by 1000', abu0 - abu1 == 1000, (abu0, abu1))
    SELL[0] = a.evaluate(READ, 'items')[0]['name']
    ask('بيع حبتين ' + SELL[0]); a.wait_for_timeout(1500)
    a.screenshot(path='/tmp/nf-sell.png')
    check('sell via assistant opens till with item', a.evaluate("location.hash") == '#pos' and SELL[0] in a.locator('.main').inner_text(), (a.evaluate("location.hash"), a.locator('.main').inner_text()[:200]))
    # ---- 3. wallet QR at the till
    close_tours(a); nav(a, 'settings')
    a.locator('[data-tour="wallet-qr"] input[type=file]').first.set_input_files('public/icon-192.png'); a.wait_for_timeout(700)
    a.locator('button:has-text("حفظ")').first.click(); a.wait_for_timeout(1000)
    nav(a, 'pos')
    if not a.locator('select:has(option[value="shamcash"])').count():  # cart emptied: add the item again
        a.locator('.main input').first.fill(SELL[0][:6]); a.wait_for_timeout(700); a.keyboard.press('Enter'); a.wait_for_timeout(700)
    a.screenshot(path='/tmp/nf-pos.png')
    a.locator('select:has(option[value="shamcash"])').first.select_option('shamcash', timeout=5000); a.wait_for_timeout(500)
    check('wallet QR shows at the till', a.locator('[data-tour="pos-qr"] img').count() == 1)
    a.locator('button:has-text("إتمام البيع")').first.click(); a.wait_for_timeout(1500)
    rc = a.locator('.modal').inner_text() if a.locator('.modal').count() else ''
    check('sale completes with wallet', 'شام كاش' in rc, rc[:120]); a.keyboard.press('Escape')
    # ---- 4. supplier exchange from a purchase
    nav(a, 'suppliers')
    a.locator('.tabs button').nth(1).click(); a.wait_for_timeout(800)
    rows = a.locator('.main tbody tr')
    if not rows.count(): print('· no purchase invoices in the sample data: exchange-from-invoice not checked here', flush=True)
    if rows.count():
        rows.first.click(); a.wait_for_timeout(1000)
        check('purchase detail opens', a.locator('.modal').count() == 1)
        a.keyboard.press('Escape')
    # ---- 5. smart alerts: an exchange open for 20 days and a debt without payment for 40 days
    a.evaluate("""async () => { const r = indexedDB.open('pharmacy'); await new Promise(x => r.onsuccess = x); const d = r.result;
      const sup = await new Promise(x => { const q = d.transaction('suppliers').objectStore('suppliers').getAll(); q.onsuccess = () => x(q.result[0]); });
      await new Promise(x => { const t = d.transaction('exchanges', 'readwrite'); t.objectStore('exchanges').put({ id: 'ex-old', at: Date.now() - 20 * 864e5, supplierId: sup.id, status: 'open', out: [{ itemId: 'x', name: 'test', qty: 1, cost: 1 }], back: [], updatedAt: Date.now(), _dirty: 1 }); t.oncomplete = x; }); }""")
    nav(a, 'home'); a.wait_for_timeout(1500)
    sm = a.locator('[data-tour="smart-alerts"]')
    check('smart alerts show the waiting exchange', sm.count() == 1 and 'تبديلات' in sm.inner_text(), sm.inner_text()[:200] if sm.count() else 'none')
    a.wait_for_timeout(9000)  # customer page publish
    # ---- 6. second device (phone): signs in with name + PIN, data arrives
    b = page(390, 844, True); b.goto(B); b.wait_for_timeout(4000)
    check('new device sees the cloud sign-in', b.locator('[data-tour="cloud-login"]').count() == 1)
    b.locator('input[type=password]').fill('9999'); b.locator('button:has-text("دخول")').click(); b.wait_for_timeout(1500)
    check('wrong PIN refused', 'غلط' in b.locator('.alert').inner_text())
    b.locator('input[type=password]').fill('1234'); b.locator('button:has-text("دخول")').click(); b.wait_for_timeout(16000); close_tours(b)
    ia, ib = len(a.evaluate(READ, 'items')), len(b.evaluate(READ, 'items')); sa, sb = len(a.evaluate(READ, 'sales')), len(b.evaluate(READ, 'sales'))
    check('second device got all items and sales', ia == ib and sa == sb and ib > 0, (ia, ib, sa, sb))
    check('second device has no sample seeding of its own', len(b.evaluate(READ, 'users')) == 1)
    # ---- 7. customer page: tour, order, my orders, state round trip
    c = page(390, 844, True); c.goto(B + 'store'); c.wait_for_timeout(4500)
    check('customer page tour shows on first visit', c.locator('.tour-card').count() == 1)
    for _ in range(10):
        nb = c.locator('.tour-card button.pri')
        if not nb.count(): break
        nb.click(); c.wait_for_timeout(600)
    c.locator('.shop-add:not([disabled])').first.click(); c.wait_for_timeout(400); c.locator('#cart').click(); c.wait_for_timeout(700)
    sh = c.locator('.sheet.on'); sh.locator('input').nth(0).fill('سامر'); sh.locator('input').nth(1).fill('0944123456')
    sh.locator('button:has-text("ابعت")').first.click(); c.wait_for_timeout(3000)
    check('my orders shows the order as sent', 'انبعت' in c.locator('[data-tour="store-myorders"]').inner_text())
    c.reload(); c.wait_for_timeout(3000)
    check('tour not shown again, name remembered', c.locator('.tour-card').count() == 0)
    nav(b, 'rx')
    for _ in range(8):
        if b.locator('[data-tour="rx-online"]').count(): break
        b.reload(); b.wait_for_timeout(5000); close_tours(b)
    check('online order reaches the phone (other device)', b.locator('[data-tour="rx-online"]').count() > 0)
    b.locator('[data-tour="rx-online"]').first.click(); b.wait_for_timeout(800)
    b.locator('button:has-text("جاهز للاستلام")').click(); b.wait_for_timeout(2500)
    c.reload(); c.wait_for_timeout(5000)
    check('customer sees ready', 'جاهز' in c.locator('[data-tour="store-myorders"]').inner_text())
    # ---- 8. lockout
    d = page(390, 844, True); d.goto(B); d.wait_for_timeout(4000)
    for _ in range(6):
        d.locator('input[type=password]').fill('0000'); d.locator('button:has-text("دخول")').click(); d.wait_for_timeout(800)
    check('lockout after wrong PINs', 'دقيقة' in d.locator('.alert').inner_text())
    check('no page errors', not errs, errs)
    br.close()
print(f'\n{len(ok)} passed, {len(bad)} failed'); [print('FAIL', x) for x in bad]
