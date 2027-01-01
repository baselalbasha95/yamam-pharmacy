# Data that must never get lost (v0.37.1): restoring a backup with sync on, edits of the same customer on two devices with one
# offline, unlinking a device from the cloud, and amounts typed as ٥٠٠ or 5,000.
# Against the real Worker (wrangler dev, fresh state):   BASE=http://127.0.0.1:8787/ python3 scripts/data-safety-test.py
import json, os, tempfile
from playwright.sync_api import sync_playwright
B = os.environ.get('BASE', 'http://127.0.0.1:8787/')
READ = """(s) => new Promise((res) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const q = r.result.transaction(s).objectStore(s).getAll(); q.onsuccess = () => { res(q.result); r.result.close(); }; }; })"""
ADMIN = """() => new Promise((res) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const t = r.result.transaction('users', 'readwrite'), s = t.objectStore('users'); s.getAll().onsuccess = (e) => { for (const u of e.target.result) s.put({ ...u, role: 'admin', updatedAt: Date.now(), _dirty: 1 }); }; t.oncomplete = () => { r.result.close(); res(1); }; }; })""" # the sync settings are for the admin
ok = []; bad = []
def check(name, cond, info=''):
    (ok if cond else bad).append(name); print(('✓ ' if cond else '✗ ') + name, '' if cond else str(info)[:400], flush=True)
def close_tours(pg):
    for _ in range(10):
        pg.wait_for_timeout(500)
        b = pg.locator(".tour button:has-text('إنهاء الجولة'), .tour button:has-text('خلصنا'), .tour button:has-text('تمام'), .tour button:has-text('تخطّى')")
        if not b.count(): break
        b.first.click()
def nav(pg, h): pg.evaluate("location.hash='home'"); pg.wait_for_timeout(300); pg.evaluate(f"location.hash='{h}'"); pg.wait_for_timeout(900); close_tours(pg)
def until(pg, cond, secs=30):
    for _ in range(secs * 2):
        if cond(): return True
        pg.wait_for_timeout(500)
    return False
def section(name, fn):
    try: fn()
    except Exception as e:
        for i, pg in enumerate(c for x in br.contexts for c in x.pages): pg.screenshot(path=f'{tempfile.gettempdir()}/ds-{name}-{i}.png')
        check(name + ' (ran without crashing)', False, e)
def sync(pg): nav(pg, 'settings'); pg.click('.page-tabs [data-tab="devices"]'); pg.wait_for_timeout(300); pg.locator('[data-tour="sync-cloud"] button:has-text("زامن هلق")').click(); pg.wait_for_timeout(2500)
def rows(pg, s): return pg.evaluate(READ, s)
def one(pg, s, id): return next((x for x in rows(pg, s) if x['id'] == id), None)
def cust(pg, name): return next((c for c in rows(pg, 'customers') if c['name'] == name), None)
def counts(pg): return {t: len(rows(pg, t)) for t in ('items', 'moves', 'sales', 'customers', 'users')}
def pin(pg):
    if pg.locator('button:text-is("OK")').count(): pg.keyboard.type('1234'); pg.keyboard.press('Enter'); pg.wait_for_timeout(1500)
    close_tours(pg)

with sync_playwright() as p:
    br = p.chromium.launch(); errs = []; asked = []
    def page(answer=True):
        pg = br.new_context(viewport={'width': 1366, 'height': 900}, accept_downloads=True).new_page()
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: (asked.append(d.message), d.accept() if answer else d.dismiss())); return pg
    a = page(); a.goto(B); a.wait_for_timeout(3000)
    ins = a.locator('input.in'); ins.nth(0).fill('يمام'); ins.nth(1).fill('1234'); ins.nth(2).fill('1234'); a.check('input[type=checkbox]'); a.click('button.btn.pri'); close_tours(a)
    until(a, lambda: a.evaluate("fetch('./api/site').then((r) => r.json())").get('users')); a.evaluate(ADMIN); a.wait_for_timeout(8000); a.reload(); a.wait_for_timeout(3000); close_tours(a)
    b = page(); b.goto(B); b.wait_for_timeout(3000); b.locator('[data-tour="cloud-login"] button', has_text='يمام').first.click(); b.wait_for_timeout(500)
    b.locator('input[type=password]').first.fill('1234'); b.keyboard.press('Enter')
    until(b, lambda: len(rows(b, 'sales')) >= len(rows(a, 'sales')), 60); b.reload(); b.wait_for_timeout(3000); pin(b)
    check('second device has everything', counts(a) == counts(b), (counts(a), counts(b)))

    def sell(pg, name, qty, customer, paid=None):
        nav(pg, 'pos'); pg.fill('input.in >> nth=0', name); pg.wait_for_timeout(400); pg.click('.prod >> nth=0'); pg.wait_for_timeout(300)
        pg.fill('.qty input', str(qty)); cart = pg.locator('#cart'); cart.locator('select').nth(0).select_option(label=customer)
        if paid is None: cart.locator('[data-pay="debt"]').click()
        else: cart.locator('[data-paid="other"]').click(); cart.locator('label.field', has_text='المدفوع').locator('input').fill(paid)
        cart.locator('button:has-text("إتمام البيع")').click(); pg.wait_for_timeout(1200)
        if pg.locator('.modal').count(): pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
        return max(rows(pg, 'sales'), key=lambda s: s['at'])

    def allergy():
        before = cust(b, 'أبو محمد')['balance']
        b.context.set_offline(True); a.wait_for_timeout(300)
        nav(a, 'customers'); a.click('td:has-text("أبو محمد")'); a.wait_for_timeout(500)
        a.locator('.modal label.field', has_text='تحسس').locator('input,textarea').first.fill('سلفا'); a.click('.modal-foot button:text-is("حفظ")'); a.wait_for_timeout(800); sync(a)
        s = sell(b, 'سيناروي', 2, 'أبو محمد')
        nav(b, 'customers'); b.click('td:has-text("أبو محمد")'); b.wait_for_timeout(500)
        b.locator('.modal label.field', has_text='الهاتف').locator('input').fill('0999111222'); b.click('.modal-foot button:text-is("حفظ")'); b.wait_for_timeout(800)
        b.context.set_offline(False); sync(b); sync(a); sync(b)
        ca, cb = cust(a, 'أبو محمد'), cust(b, 'أبو محمد')
        check('allergy added on one device survives an offline sale and edit on the other', ca['allergies'] == cb['allergies'] == 'سلفا', (ca, cb))
        check('the offline phone number edit arrived too', ca['phone'] == cb['phone'] == '0999111222', (ca, cb))
        check('the debt is the same on both', ca['balance'] == cb['balance'] == before + s['total'], (before, s['total'], ca['balance'], cb['balance']))
        sa, sb = [{x['id']: x['qty'] for x in rows(pg, 'batches')} for pg in (a, b)]
        check('stock is the same on both', sa == sb)
        check('nothing left waiting', not [x for pg in (a, b) for x in rows(pg, 'customers') if x.get('_dirty') or x.get('_base')])
    section('allergy', allergy)

    def amounts():
        for typed, n in (('٥٠٠', 500), ('1,000', 1000)):
            before = cust(a, 'أم أحمد')['balance']; s = sell(a, 'سيناروي', 5, 'أم أحمد', typed)
            check(f'paid {typed} is read as {n}', s['paid'] == n and s['total'] > n, s)
            check(f'the rest of {typed} went on the account', cust(a, 'أم أحمد')['balance'] == before + s['total'] - n, cust(a, 'أم أحمد'))
        nav(a, 'pos'); a.fill('input.in >> nth=0', 'سيناروي'); a.wait_for_timeout(400); a.click('.prod >> nth=0'); q = a.locator('.qty input'); q.fill('٣'); a.wait_for_timeout(200)
        check('quantity ٣ is 3', q.input_value() == '3'); q.fill(''); a.wait_for_timeout(200); check('the quantity box can be emptied', q.input_value() == '')
        a.locator('[data-tour="pos-clear"]').click(); a.wait_for_timeout(400)
        nav(a, 'customers'); a.click('td:has-text("أم أحمد")'); a.wait_for_timeout(500); before = cust(a, 'أم أحمد')['balance']
        a.locator('.modal input[inputmode=decimal]').last.fill('١٬٠٠٠'); a.locator('.modal button:has-text("سجّل")').last.click(); a.wait_for_timeout(800)
        check('customer payment ١٬٠٠٠', cust(a, 'أم أحمد')['balance'] == before - 1000, (before, cust(a, 'أم أحمد')['balance'])); a.keyboard.press('Escape')
    section('amounts', amounts)

    def restore():
        sync(a); sync(b); nav(a, 'settings'); a.click('.page-tabs [data-tab="devices"]'); a.wait_for_timeout(300)
        with a.expect_download() as d: a.locator('button:has-text("نسخة")', has_text='نزّل').first.click()
        f = os.path.join(tempfile.mkdtemp(), 'b.json'); d.value.save_as(f); saved = json.load(open(f)); before = counts(a)
        check('the backup file does not hold the sync key', not [x for x in saved['data']['settings'] if x['key'] == 'sync'])
        late = sell(a, 'سيناروي', 1, 'أم أحمد'); sync(a); sync(b)
        check('a sale after the backup is on both', bool(one(a, 'sales', late['id']) and one(b, 'sales', late['id'])))
        nav(a, 'settings'); a.click('.page-tabs [data-tab="devices"]'); a.wait_for_timeout(300); a.locator('input[type=file][accept="application/json,.json"]').set_input_files({'name': 'x.json', 'mimeType': 'application/json', 'buffer': b'{"version":2,"data":{"items":[]}}'}); a.wait_for_timeout(1000)
        check('a wrong file changes nothing', counts(a)['sales'] == before['sales'] + 1, counts(a))
        a.locator('input[type=file][accept="application/json,.json"]').set_input_files(f); a.wait_for_timeout(6000); pin(a)
        until(a, lambda: not [x for t in ('items', 'moves', 'sales', 'customers', 'users') for x in rows(a, t) if x.get('_dirty')] and not rows(a, 'tombstones'), 90); a.wait_for_timeout(1000)
        for _ in range(2): sync(a); sync(b)
        until(b, lambda: counts(b) == before, 40)
        check('after restoring, this device has what the backup had', counts(a) == before, (before, counts(a)))
        check('and so has the other device', counts(b) == before, (before, counts(b)))
        check('the later sale is gone from both', not one(a, 'sales', late['id']) and not one(b, 'sales', late['id']))
        check('balances follow', cust(a, 'أم أحمد')['balance'] == cust(b, 'أم أحمد')['balance'] == next(c for c in saved['data']['customers'] if c['name'] == 'أم أحمد')['balance'], (cust(a, 'أم أحمد'), cust(b, 'أم أحمد')))
        b.reload(); b.wait_for_timeout(3000); pin(b); check('the other device still opens', counts(b) == before and not b.locator('[data-tour="cloud-login"]').count(), counts(b))
    section('restore', restore)

    def unlink():
        before = counts(a); nav(a, 'settings'); a.click('.page-tabs [data-tab="devices"]'); a.wait_for_timeout(300); a.locator('button:has-text("فكّي هالجهاز")').click(); a.wait_for_timeout(5000); pin(a); a.reload(); a.wait_for_timeout(3000); pin(a)
        check('unlinked device keeps its data and stays off the cloud', counts(a)['sales'] == before['sales'] and not next(x for x in rows(a, 'settings') if x['key'] == 'sync')['value']['key'], counts(a))
        b.reload(); b.wait_for_timeout(5000); pin(b)
        check('the other device keeps everything', counts(b)['sales'] == before['sales'] and counts(b)['users'] == before['users'], counts(b))
        site = b.evaluate("fetch('./api/site').then((r) => r.json())"); check('and is now the site\'s pharmacy, with its staff', site['claimed'] and len(site['users']) == before['users'], site)
        late = sell(a, 'سيناروي', 1, 'أم أحمد'); nav(a, 'settings'); a.click('.page-tabs [data-tab="devices"]'); a.wait_for_timeout(300); a.locator('button:has-text("اربطي هالجهاز")').click(); a.wait_for_timeout(5000); pin(a); sync(a); sync(b)
        check('linked again, a sale made meanwhile reaches the other device', bool(one(b, 'sales', late['id'])))
        check('and nothing was lost', counts(a)['sales'] == counts(b)['sales'] == before['sales'] + 1, (counts(a), counts(b)))
    section('unlink', unlink)

    def separate():
        c = page(False); c.route('**/api/**', lambda r: r.abort()); c.goto(B); c.wait_for_timeout(3000)
        ins = c.locator('input.in'); ins.nth(0).fill('جهاز تاني'); ins.nth(1).fill('1234'); ins.nth(2).fill('1234'); c.check('input[type=checkbox]'); c.click('button.btn.pri'); close_tours(c); c.wait_for_timeout(5000); close_tours(c)
        sell(c, 'سيناروي', 1, 'أم أحمد'); n = counts(c); c.unroute('**/api/**'); asked.clear(); c.reload(); c.wait_for_timeout(5000)
        check('a device with its own work is asked before it is cleared', any('حفظلك نسخة' in m or 'منحفظلك' in m for m in asked), asked)
        check('and keeps its data when the answer is no', counts(c) == n, (n, counts(c)))
    section('separate', separate)
    check('no page errors', not errs, errs)
print(f'\n{len(ok)} good, {len(bad)} wrong', bad)
raise SystemExit(1 if bad else 0)
