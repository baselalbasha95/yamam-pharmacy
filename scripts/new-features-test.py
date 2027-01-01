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
    for _ in range(20):
        pg.wait_for_timeout(600)
        b = pg.locator(".tour button:has-text('إنهاء الجولة'), .tour button:has-text('خلصنا'), .tour button:has-text('تمام'), .tour button:has-text('تخطّى')")
        if not b.count(): break
        b.first.click()
def nav(pg, h): pg.evaluate(f"location.hash='{h}'"); pg.wait_for_timeout(900); close_tours(pg)


# Basel (v0.21.1): AI and sync/server settings are for the admin only. Tests act as Basel: the owner made into an admin.
MAKE_ADMIN = """() => new Promise((res) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const t = r.result.transaction('users', 'readwrite'); const s = t.objectStore('users'); s.getAll().onsuccess = (e) => { for (const u of e.target.result) if (u.role === 'owner') { u.role = 'admin'; s.put(u); } }; t.oncomplete = () => res(true); }; })"""
def make_admin(pg):
    pg.evaluate(MAKE_ADMIN); pg.reload(); pg.wait_for_timeout(3500)

AI = []; SELL = ['']
def gemini(route):
    body = route.request.post_data_json; AI.append(body)
    last = body['contents'][-1]['parts'][0].get('text', '').split('[PHARMACY DATA')[0]
    sysx = json.dumps(body.get('systemInstruction', body.get('system_instruction', '')), ensure_ascii=False)
    if 'prescriptions from Syria' in sysx: txt = json.dumps({"patient": "سامر", "doctor": "د. علي", "lines": [{"name": SELL[0] or 'x', "qty": 1}]}, ensure_ascii=False)
    elif 'end-of-day note' in sysx: txt = 'يوم منيح. FAKEDAY'
    elif '[TOOL RESULT' in last: txt = 'مبيع آخر أسبوع موجود. جهزتلك الملاحظة.\n<<ACTIONS [{"type":"send_feedback","name":"زر الطباعة","text":"زر الطباعة ما بيشتغل على التلفون"}]>>'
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
    a.evaluate("localStorage.homeMore = '1'"); ins = a.locator("input.in"); ins.nth(0).fill("يمام"); ins.nth(1).fill("1234"); ins.nth(2).fill("1234"); a.check("input[type=checkbox]"); a.click("button.btn.pri"); close_tours(a); a.wait_for_timeout(9000); close_tours(a)
    for _ in range(45):
        site = a.evaluate("fetch('./api/site').then(r=>r.json())")
        if site.get('users'): break
        a.wait_for_timeout(2000)
    check('site claimed by first owner device', site.get('claimed') and site['users'][0]['name'] == 'يمام', site)
    nav(a, 'settings'); a.click('.page-tabs [data-tab="devices"]'); a.wait_for_timeout(300)
    check('owner does not see AI or server settings', a.locator('[data-tour="settings-ai"]').count() == 0 and a.locator('[data-tour="sync-cloud"]').count() == 0)
    make_admin(a); close_tours(a)
    # AI key so the assistant works (fake Gemini answers)
    nav(a, 'settings'); a.click('.page-tabs [data-tab="devices"]'); a.wait_for_timeout(300)
    a.locator('select:has(option[value=gemini])').first.select_option('gemini'); a.wait_for_timeout(200)
    a.locator('label:has-text("API key") input').first.fill('test-key'); a.locator('button:has-text("حفظ")').first.click(); a.wait_for_timeout(1200)
    check('cloud sync box says on', 'شغّالة' in a.locator('[data-tour="sync-cloud"]').inner_text())
    # v0.21: a new pharmacist photo gets its background removed on the device (U²-Net + onnxruntime-web)
    a.click('.page-tabs [data-tab="store"]'); a.wait_for_timeout(300)
    a.locator('[data-tour="owner-photo"] input[type=file]').set_input_files(os.environ.get('PHOTO', '/mnt/user-data/uploads/498b79c8-image.jpg'))
    for _ in range(60):
        a.wait_for_timeout(1000)
        if a.locator('[data-tour="owner-photo"] img[alt="بلا خلفية"]').count(): break
    cut_src = a.locator('[data-tour="owner-photo"] img[alt="بلا خلفية"]').first.get_attribute('src') if a.locator('[data-tour="owner-photo"] img[alt="بلا خلفية"]').count() else ''
    check('new photo: background removed by itself', cut_src.startswith('data:image/') and len(cut_src) > 5000, len(cut_src))
    a.locator('button:has-text("حفظ")').first.click(); a.wait_for_timeout(1200)
    a.click('.page-tabs [data-tab="staff"]'); a.wait_for_timeout(300); a.locator('[data-tour="settings-users"] button:has-text("موظف")').click(); a.wait_for_timeout(500)
    check('admin role can be given', a.locator('.modal select option[value=admin]').count() == 1)
    a.keyboard.press('Escape'); a.wait_for_timeout(300)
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
    ns = [i['name'] for i in a.evaluate(READ, 'items')]; SELL[0] = next(n for n in ns if not any(n in m or m in n for m in ns if m is not n))  # one pack only: with two, the assistant asks which
    ask('بيع حبتين ' + SELL[0]); a.wait_for_timeout(1500)
    a.screenshot(path='/tmp/nf-sell.png')
    check('sell via assistant opens till with item', a.evaluate("location.hash") == '#pos' and SELL[0] in a.locator('.main').inner_text(), (a.evaluate("location.hash"), a.locator('.main').inner_text()[:200]))
    # ---- 3. wallet QR at the till
    close_tours(a); nav(a, 'settings'); a.click('.page-tabs [data-tab="pharmacy"]'); a.wait_for_timeout(300)
    a.locator('[data-tour="wallet-qr"] input[type=file]').first.set_input_files('public/icon-192.png'); a.wait_for_timeout(700)
    a.locator('button:has-text("حفظ")').first.click(); a.wait_for_timeout(1000)
    nav(a, 'pos')
    if not a.locator('[data-pay="shamcash"]').count():  # cart emptied: add the item again
        a.locator('.main input').first.fill(SELL[0]); a.wait_for_timeout(700); a.locator('.prod', has_text=SELL[0]).first.click(); a.wait_for_timeout(700)
    a.screenshot(path='/tmp/nf-pos.png')
    a.locator('[data-pay="shamcash"]').click(timeout=5000); a.wait_for_timeout(500)
    check('wallet QR shows at the till', a.locator('[data-tour="pos-qr"] img').count() == 1)
    a.locator('button:has-text("إتمام البيع")').first.click(); a.wait_for_timeout(1500)
    rc = a.locator('.modal').inner_text() if a.locator('.modal').count() else ''
    check('sale completes with wallet', 'شام كاش' in rc, rc[:120]); a.keyboard.press('Escape')
    # ---- 4. supplier exchange from a purchase
    nav(a, 'suppliers')
    a.click('.page-tabs [data-tab="pur"]'); a.wait_for_timeout(800)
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
    # ---- 5b. v0.18: ready-for-you card, cost rise → price, day summary
    nav(a, 'home')
    check('ready-for-you card with today\'s order', a.locator('[data-tour="auto-order"]').count() == 1, a.locator('.main').inner_text()[:150])
    it = a.evaluate(READ, 'items')[1]
    a.evaluate('''async (id) => { const r = indexedDB.open('pharmacy'); await new Promise(x => r.onsuccess = x); const d = r.result;
      const it = await new Promise(x => { const q = d.transaction('items').objectStore('items').get(id); q.onsuccess = () => x(q.result); });
      delete it.officialPrice; await new Promise(x => { const t = d.transaction('items', 'readwrite'); t.objectStore('items').put(it); t.oncomplete = x; }); }''', it['id'])
    a.evaluate('''async ([id, up]) => { const r = indexedDB.open('pharmacy'); await new Promise(x => r.onsuccess = x); const d = r.result;
      await new Promise(x => { const t = d.transaction('batches', 'readwrite'); const s = t.objectStore('batches');
        s.put({ id: 'b-old', itemId: id, qty: 0, expiry: '2029-01-01', cost: 100, createdAt: Date.now() - 9e6, updatedAt: Date.now(), _dirty: 1 });
        s.put({ id: 'b-new', itemId: id, qty: 0, expiry: '2029-06-01', cost: up, createdAt: Date.now(), updatedAt: Date.now(), _dirty: 1 }); t.oncomplete = x; }); }''', [it['id'], it['price'] * 10])  # the medicine is a random one: dearer than any cost it already has
    a.reload(); a.wait_for_timeout(3000); close_tours(a)
    pr = a.locator('[data-tour="auto-prices"]')
    check('cost rise suggests a new price', pr.count() == 1 and it['name'] in pr.inner_text(), pr.inner_text()[:150] if pr.count() else 'none')
    if pr.count():
        pr.locator('button').first.click(); a.wait_for_timeout(800)
        np_ = [x for x in a.evaluate(READ, 'items') if x['id'] == it['id']][0]['price']
        check('apply sets the higher price', np_ > it['price'], (it['price'], np_))
    ex = a.locator('[data-tour="auto-expiry"] button.pri')
    if ex.count():
        ex.click(); a.wait_for_timeout(800)
        check('expiry offer created', any(o['name'] for o in a.evaluate(READ, 'offers') if o.get('pct') == 20))
    else: print('· nothing expiring slowly in the sample data', flush=True)
    nav(a, 'cash')
    if a.locator('.main input').count():
        a.locator('.main input').first.fill('1000'); a.locator('button:has-text("افتح الصندوق")').first.click(); a.wait_for_timeout(1000)
    a.locator('button:has-text("إغلاق الصندوق")').first.click(); a.wait_for_timeout(600)
    a.locator('.modal input').first.fill('1000'); a.locator('.modal button:has-text("أغلق")').click(); a.wait_for_timeout(5000)
    dsum = a.locator('[data-tour="day-summary"]')
    check('day summary after closing the drawer', dsum.count() == 1 and 'المبيع' in dsum.inner_text() and 'FAKEDAY' in dsum.inner_text(), dsum.inner_text()[:200] if dsum.count() else 'none')
    a.keyboard.press('Escape')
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
    for _ in range(20):
        nb = c.locator('.tour-card button.pri')
        if not nb.count(): break
        nb.click(); c.wait_for_timeout(600)
    c.wait_for_timeout(1000); c.locator('[data-tour="store-ask"] input').fill('عندكن هالدوا؟'); c.locator('[data-tour="store-ask"] button').first.click(); c.wait_for_timeout(3500)
    t1 = c.locator('[data-tour="store-ask"]').inner_text()
    check('ask the pharmacy: AI answer with an item to add', 'FAKEAI' in t1 and c.locator('[data-tour="store-ask"] button:has-text("ضيف")').count() >= 1, t1[:200])
    name = SELL[0].split(' ')[0]
    c.locator('[data-tour="store-ask"] input').fill('LOCAL ' + name); c.locator('[data-tour="store-ask"] button').first.click()
    for _ in range(20):
        c.wait_for_timeout(500); t2 = c.locator('[data-tour="store-ask"]').inner_text()
        if name in t2: break
    check('ask the pharmacy: local answer when AI is off', 'FAKEAI' not in t2 and name in t2, t2[:200])
    c.locator('.shop-add:not([disabled])').first.click(); c.wait_for_timeout(400); c.locator('#cart').click(); c.wait_for_timeout(700)
    sh = c.locator('.sheet.on'); sh.locator('input').nth(0).fill('سامر'); sh.locator('input').nth(1).fill('0944123456')
    sh.locator('button:has-text("ابعت")').first.click(); c.wait_for_timeout(3000)
    check('my orders shows the order as sent', 'انبعت' in c.locator('[data-tour="store-myorders"]').inner_text())
    c.reload(); c.wait_for_timeout(3000)
    check('tour not shown again, name remembered', c.locator('.tour-card').count() == 0)
    # prescription photo order → read by the AI on arrival
    c.locator('.store-bar-btn[aria-label*="وصفة"]').first.click(); c.wait_for_timeout(700)
    c.locator('.rx-sheet.on input[type=file]').first.set_input_files('public/icon-192.png'); c.wait_for_timeout(800)
    c.locator('.rx-sheet.on button:has-text("ابعت")').first.click(); c.wait_for_timeout(3000)
    nav(b, 'rx')
    for _ in range(8):
        if b.locator('[data-tour="rx-online"]').count(): break
        b.reload(); b.wait_for_timeout(5000); close_tours(b)
    check('online order reaches the phone (other device)', b.locator('[data-tour="rx-online"]').count() > 0)
    b.locator('[data-tour="rx-online"]').first.click(); b.wait_for_timeout(800)
    b.locator('button:has-text("جاهز للاستلام")').click(); b.wait_for_timeout(2500)
    c.reload(); c.wait_for_timeout(5000)
    check('customer sees ready', 'جاهز' in c.locator('[data-tour="store-myorders"]').inner_text())
    rxs = [r for r in b.evaluate(READ, 'prescriptions') + a.evaluate(READ, 'prescriptions') if r.get('source') == 'online' and r.get('image')]
    check('photo order read by AI on arrival', any(r['lines'] and r['lines'][0].get('itemId') for r in rxs), [(len(r['lines']), r.get('notes')) for r in rxs])
    # ---- 7b. v0.19: refuse a medicine with a reason; the next order for it gets the same reason ready
    def order_basket():
        c.goto(B + 'store'); c.wait_for_timeout(3500)
        c.locator('.shop-add:not([disabled])').first.click(); c.wait_for_timeout(400); c.locator('#cart').click(); c.wait_for_timeout(700)
        try: c.locator('.sheet.on button:has-text("ابعت")').first.click(timeout=8000)
        except Exception: c.screenshot(path='/tmp/nf-basket.png'); raise
        c.wait_for_timeout(2500)
    def open_new_order(pg):
        for _ in range(2):
            if pg.locator('.modal').count(): pg.keyboard.press('Escape'); pg.wait_for_timeout(400)
        nav(pg, 'rx')
        for _ in range(8):
            cards = pg.locator('.main .grid > button:has([data-tour="rx-online"])')
            fresh = [i for i in range(cards.count()) if 'ما انقبل' not in cards.nth(i).inner_text() and 'جاهز' not in cards.nth(i).inner_text()]
            if fresh:
                try: cards.nth(fresh[0]).click(timeout=8000)
                except Exception: pg.screenshot(path='/tmp/nf-open.png'); raise
                pg.wait_for_timeout(900); return True
            pg.reload(); pg.wait_for_timeout(5000); close_tours(pg)
        return False
    order_basket()
    check('new basket order arrives', open_new_order(b))
    b.locator('[data-tour="rx-answer"] input[type=checkbox]').first.check(); b.wait_for_timeout(300)
    b.locator('[data-tour="rx-answer"] input.in').first.fill('هالدوا خالص هلق، بيوصل الأسبوع الجاي'); b.wait_for_timeout(200)
    b.locator('[data-tour="rx-answer"] button:has-text("ارفضي")').click(); b.wait_for_timeout(2500)
    check('refusal sent', 'انبعت' in b.locator('[data-tour="rx-answer"]').inner_text())
    b.keyboard.press('Escape')
    c.goto(B + 'store'); c.wait_for_timeout(6000)
    mo = c.locator('[data-tour="store-myorders"]').inner_text()
    check('customer reads the reason', 'بيوصل الأسبوع الجاي' in mo and 'ما انقبل' in mo, mo[:300])
    order_basket()
    check('second order arrives', open_new_order(b))
    b.locator('[data-tour="rx-answer"] input[type=checkbox]').first.check(); b.wait_for_timeout(500)
    check('same reason ready for the same medicine', b.locator('[data-tour="rx-answer"] input.in').first.input_value() == 'هالدوا خالص هلق، بيوصل الأسبوع الجاي', b.locator('[data-tour="rx-answer"] input.in').first.input_value())
    b.keyboard.press('Escape')
    # doctors, who-brings-it, recall, installable customer page
    nav(a, 'rx'); a.click('.page-tabs [data-tab="logs"]'); a.click('[data-log="doctors"]'); a.wait_for_timeout(800)
    check('doctors tab lists the doctor read from the photo order', 'د. علي' in a.locator('[data-tour="rx-doctors"]').inner_text() or 'علي' in a.locator('[data-tour="rx-doctors"]').inner_text(), a.locator('[data-tour="rx-doctors"]').inner_text()[:200])
    nav(a, 'suppliers'); a.click('[data-tour="suppliers-more"]'); a.locator('.pos-menu button:has-text("مورد جديد")').click(); a.wait_for_timeout(500)
    a.locator('.modal label:has-text("الاسم") input').fill('مستودع لبنان'); a.locator('.modal label:has-text("الهاتف") input').fill('+9611234567')
    a.locator('.modal [data-tour="supplier-abroad"] input').check(); a.locator('.modal label:has-text("البلد") input').fill('لبنان'); a.locator('.modal button:has-text("حفظ")').click(); a.wait_for_timeout(700)
    a.click('[data-tour="suppliers-more"]'); a.click('[data-tour="suppliers-find"]'); a.wait_for_timeout(500)
    a.locator('[data-tour="find-supplier"] input').first.fill('أوغمنتين'); a.wait_for_timeout(900)
    fs = a.locator('[data-tour="find-supplier"]').inner_text()
    check('who-brings-it lists the abroad supplier with a WhatsApp order', 'مستودع لبنان' in fs and a.locator('[data-tour="find-supplier"] a:has-text("واتساب")').count() >= 1, fs[:250])
    nav(a, 'items'); a.locator('.main tbody tr').first.click(); a.wait_for_timeout(800)
    a.locator('[data-tour="item-recall"]').click(); a.wait_for_timeout(500)
    a.locator('.modal select').last.select_option(index=1); a.wait_for_timeout(800)
    check('batch recall window shows what is left', 'باقي من هالدفعة' in a.locator('.modal').last.inner_text())
    a.keyboard.press('Escape'); a.keyboard.press('Escape')
    man = c.evaluate("fetch('./store.webmanifest').then(r=>r.json())")
    check('customer page has its own install manifest', man.get('start_url') == './store' and c.evaluate("!!document.querySelector('link[rel=manifest]')"))
    # ---- 7c. v0.20: original files kept with what was made from them, opened on another device from the cloud
    open('/tmp/nf-items.csv', 'w').write('name,price,qty\nدوا من ملف,1234,7\n')
    nav(a, 'items'); a.click('[data-tour="items-more"]'); a.locator('.main button:has-text("استيراد")').first.click(); a.wait_for_timeout(600)
    a.locator('.modal input[type=file]').first.set_input_files('/tmp/nf-items.csv'); a.wait_for_timeout(1500)
    a.locator('.modal button:has-text("استورد")').last.click(); a.wait_for_timeout(2500); a.keyboard.press('Escape')
    imp = [x for x in a.evaluate(READ, 'items') if x['name'] == 'دوا من ملف']
    check('imported item keeps its source file', bool(imp) and bool(imp[0].get('docId')), imp[:1])
    a.wait_for_timeout(4000)
    docs = a.evaluate(READ, 'docs')
    check('file uploaded to the cloud (encrypted)', any(d.get('remote') for d in docs), docs)
    for _ in range(40):  # wait until the file's record has synced to this device
        if any(d.get('remote') for d in b.evaluate(READ, 'docs')): break
        b.wait_for_timeout(1000)
    nav(b, 'items'); b.wait_for_timeout(1000)
    b.locator('.main input').first.fill('دوا من ملف'); b.wait_for_timeout(800); b.locator('.main tbody tr, .main .card', has_text='دوا من ملف').first.locator('b', has_text='دوا من ملف').first.click(); b.wait_for_timeout(1000)  # on the name: the row also has a print-barcode button
    b.locator('.modal [data-tour="doc-link"]').first.click(); b.wait_for_timeout(3000)
    vt = b.locator('.modal').last.inner_text()
    check('other device opens the original file from the cloud', 'نزّل الملف' in vt and 'مش موجود' not in vt, vt[:200])
    b.keyboard.press('Escape'); b.keyboard.press('Escape')
    nav(a, 'settings'); a.click('.page-tabs [data-tab="devices"]'); a.wait_for_timeout(500)
    check('original files listed in settings', 'nf-items.csv' in a.locator('[data-tour="settings-docs"]').inner_text())
    # ---- grouped menu, getting started on its own page
    check('side menu is short, the rest behind More', a.locator('.side .nav').count() == 8 and a.locator('.side [data-tour="nav-more"]').count() == 1, a.locator('.side').inner_text())
    nav(a, 'start'); check('getting started is its own page', a.locator('[data-tour="getting-started"] li').count() >= 8)
    nav(a, 'home'); check('home has no getting-started list', a.locator('[data-tour="getting-started"]').count() == 0)
    b.locator('.bottom .nav').last.click(); b.wait_for_timeout(600)
    check('phone "More" shows every other page', b.locator('.modal .more-tile').count() >= 7, b.locator('.modal').inner_text())
    b.keyboard.press('Escape')
    # ---- 7d. v0.20.1: a separate (old test) device is cleared and must sign in with an account of the site's pharmacy
    e = page(390, 844, True); e.goto(B); e.wait_for_timeout(4000)
    e.evaluate('''async () => { const r = indexedDB.open('pharmacy'); await new Promise(x => r.onsuccess = x); const d = r.result;
      await new Promise(x => { const t = d.transaction('users', 'readwrite'); t.objectStore('users').put({ id: 'test-basel', name: 'باسل', role: 'owner', pinHash: 'x', salt: 'y', active: true, createdAt: Date.now(), updatedAt: Date.now() }); t.oncomplete = x; }); }''')
    e.reload(); e.wait_for_timeout(9000)
    check('separate test device is cleared and shows the sign-in with the pharmacy\'s staff', len(e.evaluate(READ, 'users')) == 0 and e.locator('[data-tour="cloud-login"]').count() == 1 and 'باسل' not in e.locator('body').inner_text(), (len(e.evaluate(READ, 'users')), e.locator('body').inner_text()[:120]))
    bad_pub = e.evaluate("fetch('./api/store', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-app': 'yamam', 'x-sync-key': 'not-the-site-key-123456' }, body: '{}' }).then(r => r.status)")
    check('only the site pharmacy can publish the customer page', bad_pub == 403, bad_pub)
    # ---- 8. lockout
    d = page(390, 844, True); d.goto(B); d.wait_for_timeout(4000)
    for _ in range(6):
        d.locator('input[type=password]').fill('0000'); d.locator('button:has-text("دخول")').click(); d.wait_for_timeout(800)
    check('lockout after wrong PINs', 'دقيقة' in d.locator('.alert').inner_text())
    check('no page errors', not errs, errs)
    br.close()
print(f'\n{len(ok)} passed, {len(bad)} failed'); [print('FAIL', x) for x in bad]
