# Orders, notes, limits, the offline version and the currency conversion, with two devices.
# Needs the real Worker with a fresh state and the paging stand-in for GitHub (scripts/fake-github.mjs) on GH:
#   BASE=http://127.0.0.1:8787/ GH=http://127.0.0.1:8887 python3 scripts/fixes-server-test.py
import http.server, json, os, re, tempfile, threading, time, urllib.request, urllib.error
from playwright.sync_api import sync_playwright
B = os.environ.get('BASE', 'http://127.0.0.1:8787/'); PORT = int(re.search(r':(\d+)', B).group(1))
GH = os.environ.get('GH', f'http://127.0.0.1:{PORT + 100}') + '/repos/x/y'; SHOTS = os.environ.get('SHOTS')
READ = """(s) => new Promise((res) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const q = r.result.transaction(s).objectStore(s).getAll(); q.onsuccess = () => { res(q.result); r.result.close(); }; }; })"""
WRITE = """([s, rows]) => new Promise((res) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const t = r.result.transaction(s, 'readwrite'); for (const x of rows) t.objectStore(s).put({ ...x, updatedAt: Date.now(), _dirty: 1 }); t.oncomplete = () => { r.result.close(); res(1); }; }; })"""
SEAL = """async ([pub, text]) => { const C = crypto.subtle, P = { name: 'ECDH', namedCurve: 'P-256' }, un = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const e = await C.generateKey(P, true, ['deriveBits']), bits = await C.deriveBits({ name: 'ECDH', public: await C.importKey('raw', un(pub), P, false, []) }, e.privateKey, 256);
  const k = await C.importKey('raw', await C.digest('SHA-256', bits), 'AES-GCM', false, ['encrypt']), iv = crypto.getRandomValues(new Uint8Array(12)), raw = new Uint8Array(await C.exportKey('raw', e.publicKey));
  const ct = new Uint8Array(await C.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(text))); return btoa(String.fromCharCode(...raw, ...iv, ...ct)); }"""
PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
ok = []; bad = []
def check(name, cond, info=''):
    (ok if cond else bad).append(name); print(('✓ ' if cond else '✗ ') + name, '' if cond else str(info)[:400], flush=True)
def http_(url, body=None, headers={}, method=None):
    d = body if isinstance(body, (bytes, type(None))) else json.dumps(body).encode()
    try:
        with urllib.request.urlopen(urllib.request.Request(url, d, {'content-type': 'application/json', **headers}, method=method)) as r: return r.status, json.loads(r.read() or '{}')
    except urllib.error.HTTPError as e:
        t = e.read()
        try: return e.code, json.loads(t)
        except ValueError: return e.code, {}
def api(path, *a, **k): return http_(B + 'api/' + path, *a, **k)
def issue(n): return http_(f'{GH}/issues/{n}')[1]
def labels(i): return sorted(l['name'] for l in i['labels'])
def order_issue(oid): return next((i for i in http_(f'{GH}/issues?labels=order&state=all&per_page=500')[1] if f' id:{oid} ' in i['body']), None)
def close_tours(pg):
    for _ in range(10):
        pg.wait_for_timeout(500)
        b = pg.locator(".tour button:has-text('إنهاء الجولة'), .tour button:has-text('خلصنا'), .tour button:has-text('تمام'), .tour button:has-text('تخطّى')")
        if not b.count(): break
        b.first.click()
def nav(pg, h): pg.evaluate("location.hash='home'"); pg.wait_for_timeout(300); pg.evaluate(f"location.hash='{h}'"); pg.wait_for_timeout(700); close_tours(pg)
def until(pg, cond, secs=30):
    for _ in range(secs * 4):
        if cond(): return True
        pg.wait_for_timeout(250)
    return False
def rows(pg, s): return pg.evaluate(READ, s)
def one(pg, s, id): return next((x for x in rows(pg, s) if x.get('id', x.get('key')) == id), None)
def shot(pg, name, at=None):
    if not SHOTS: return
    for w, h in ((1366, 900), (390, 844)):
        for dark in (False, True):
            pg.set_viewport_size({'width': w, 'height': h}); pg.evaluate(f"document.documentElement.dataset.scheme='{'dark' if dark else 'light'}'"); at and at.evaluate("(e) => e.scrollIntoView({ block: 'center' })"); pg.wait_for_timeout(500); pg.screenshot(path=f"{SHOTS}/{name}-{w}{'-d' if dark else ''}.png")
    pg.set_viewport_size({'width': 1366, 'height': 900})
def section(name, fn):
    try: fn()
    except Exception as e:
        for i, pg in enumerate(c for x in br.contexts for c in x.pages): pg.screenshot(path=f'{tempfile.gettempdir()}/fs-{name}-{i}.png')
        check(name + ' (ran without crashing)', False, e)
def poke(pg): pg.evaluate("dispatchEvent(new Event('online'))")  # look for orders and sync now

AI = []
def gemini(route):
    AI.append(route.request.post_data)
    route.fulfill(json={'candidates': [{'content': {'parts': [{'text': json.dumps({'patient': 'سامر', 'lines': [{'name': 'Testcod', 'strength': '1000 mg'}, {'name': 'Testcod'}]})}]}}]})

with sync_playwright() as p:
    br = p.chromium.launch(); errs = []; asked = []
    def page():
        pg = br.new_context(viewport={'width': 1366, 'height': 900}, accept_downloads=True, service_workers='block').new_page()
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: (asked.append(d.message), d.accept())); pg.route('**/generativelanguage.googleapis.com/**', gemini); return pg
    a = page(); a.goto(B); a.wait_for_timeout(2500)
    ins = a.locator('input.in'); ins.nth(0).fill('يمام'); ins.nth(1).fill('1234'); ins.nth(2).fill('1234'); a.check('input[type=checkbox]'); a.click('button.btn.pri'); close_tours(a)
    until(a, lambda: a.evaluate("fetch('./api/site').then((r) => r.json())").get('users'))
    until(a, lambda: api('store')[0] == 200, 40)
    key = next(x for x in rows(a, 'settings') if x['key'] == 'sync')['value']['key']; ok_ = one(a, 'shared', 'orderKey')['value']
    card = api('store')[1]; fp = __import__('hashlib').sha256(__import__('base64').urlsafe_b64decode(card['orderKey'] + '==')).hexdigest()[:12]
    mk = lambda id, name, **k: a.evaluate(WRITE, ['items', [{'id': id, 'name': name, 'price': 1000, 'minStock': 0, 'rx': False, 'createdAt': 1, **k}]])
    mk('t5', 'Testcod', strength='500 mg', officialPrice=900); mk('t10', 'Testcod', strength='1000 mg')
    app = one(a, 'shared', 'app') or {'key': 'app', 'value': {}}
    app['value'].update({'ai': {'provider': 'gemini', 'apiKey': 'k', 'model': 'gemini-3.5-flash-lite', 'baseUrl': ''}, 'store': {**app['value'].get('store', {}), 'deliveryFee': 5000}, 'loyalty': {'enabled': True, 'earnPer': 100, 'pointValue': 1, 'minRedeem': 50}}); a.evaluate(WRITE, ['shared', [app]]); a.reload(); a.wait_for_timeout(2500); close_tours(a)
    n = [0]
    def order(lines=(), image=None, name='زبون', at=None, to=None, direct=False):
        n[0] += 1; oid = f'test-order-{n[0]}'
        blob = a.evaluate(SEAL, [ok_['pub'], json.dumps({'id': oid, 'at': int(time.time() * 1000), 'name': name, 'phone': '0933' + str(100000 + n[0]), 'lines': [{'name': l, 'qty': 1} for l in lines], 'kind': 'basket', 'hasImage': bool(image), 'rk': 'secret-for-test'})])
        if direct: http_(f'{GH}/issues', {'title': 'x', 'body': f'```order\n{blob}\n```\n<!-- to:{fp} id:{oid} -->', 'labels': ['order'], 'created_at': at}); return oid
        r = api('orders', {'to': to or fp, 'id': oid, 'blob': blob, **({'image': a.evaluate(SEAL, [ok_['pub'], image])} if image else {})}, {'x-app': 'yamam-store', 'cf-connecting-ip': f'10.0.0.{n[0]}'})
        return oid if not to else r
    def arrived(pg, oid): poke(pg); return until(pg, lambda: one(pg, 'prescriptions', 'web-' + oid), 25)
    def open_rx(pg, name): nav(pg, 'rx'); pg.locator('.grid .card', has_text=name).first.click(); pg.wait_for_timeout(500)

    def notes():
        note = {'id': 'note-stranger', 'page': 'home and more words', 'kind': 'x y', 'text': 'hello', 'user': 'يمام', 'role': 'owner', 'build': 'a b`c'}
        st, r = api('feedback', note, {'x-app': 'yamam'}); i = issue(r['issue'])
        check('a note without the site key is labelled public', st == 200 and labels(i) == ['feedback', 'public'], i['labels'])
        check('only known words of it stand outside the encrypted part', 'more words' not in i['title'] + i['body'] and 'x y' not in i['title'], i['title'])
        nav(a, 'items'); a.locator('button.fab[aria-label*="ملاحظة"]').click(); a.wait_for_timeout(800); a.locator('.modal textarea').fill('من التطبيق'); a.locator('.modal-foot button.pri').click()
        until(a, lambda: any(f.get('issue') for f in rows(a, 'feedback'))); mine = next(f for f in rows(a, 'feedback') if f.get('issue')); a.keyboard.press('Escape')
        check('a note from the app is the pharmacy\'s own', labels(issue(mine['issue'])) == ['feedback'], issue(mine['issue'])['labels'])
        got = {x['n']: x for x in api('feedback/list', headers={'x-sync-key': key})[1]['items']}
        check('the list names the sender only for the pharmacy\'s own notes', got[mine['issue']]['user'] == 'يمام' and got[r['issue']]['user'] == '', got)
        rep = {'n': mine['issue'], 'id': mine['id'], 'text': 'x', 'user': 'يمام'}
        check('answering under it needs the site key', api('feedback/reply', rep, {'x-app': 'yamam'})[0] == 403 and api('feedback/reply', rep, {'x-app': 'yamam', 'x-sync-key': key})[0] == 200)
        check('the old backup upload is gone', api('backup?fp=0123456789ab&d=2026-01-01', b'AAAA', {'x-backup-token': 'a' * 64}, 'PUT')[0] == 404 and api('backup?fp=0123456789ab')[0] == 404)
    section('notes', notes)

    def strength():
        nav(a, 'rx'); a.locator('[data-tour="rx-new"]').click(); a.locator('.modal input[type=file]').first.set_input_files({'name': 'r.png', 'mimeType': 'image/png', 'buffer': __import__('base64').b64decode(PNG)})
        a.locator('[data-tour="rx-strength"]').wait_for(timeout=8000); sel = a.locator('.modal label.field', has_text='الصنف من المخزون').locator('select')
        check('the written strength picks the box', sel.nth(0).input_value() == 't10', sel.nth(0).input_value())
        box = a.locator('[data-tour="rx-strength"]')
        check('without a strength nothing is linked, and both are offered', sel.nth(1).input_value() == '' and box.count() == 1 and box.locator('button').count() == 2, box.all_inner_texts())
        check('the AI is asked for the strength and told ours', '\\"strength\\"' in AI[-1] and 'Testcod 500 mg|' in AI[-1])
        shot(a, 'strength', box); box.locator('button', has_text='500').click(); check('one tap links it', sel.nth(1).input_value() == 't5'); a.keyboard.press('Escape')
    section('strength', strength)

    def photo():
        a.route('**/api/orders/file*', lambda r: r.fulfill(status=502, body='{}')); oid = order(image='data:image/png;base64,' + PNG, name='أم الصورة')
        check('an order arrives also when its photo does not', arrived(a, oid)); open_rx(a, 'أم الصورة'); w = a.locator('[data-tour="rx-photo-pending"]')
        check('and says that a photo is missing', w.count() == 1 and 'صورة' in w.inner_text()); shot(a, 'photo')
        a.unroute('**/api/orders/file*'); w.locator('button').click(); got = until(a, lambda: a.locator('.modal img.thumb').count(), 20)
        check('trying again brings the photo into the open window', got and w.count() == 0); check('and into the order', bool(one(a, 'prescriptions', 'web-' + oid).get('image')))
        until(a, lambda: one(a, 'prescriptions', 'web-' + oid)['lines'], 10); check('then it is read by itself', len(one(a, 'prescriptions', 'web-' + oid)['lines']) == 2); a.keyboard.press('Escape')
    section('photo', photo)

    def sent():
        oid = order(['Testcod 500 mg'], name='أبو النت'); arrived(a, oid); check('an online order finds its strength', one(a, 'prescriptions', 'web-' + oid)['lines'][0].get('itemId') == 't5')
        open_rx(a, 'أبو النت'); a.wait_for_timeout(1500); a.context.set_offline(True); a.locator('[data-tour="rx-answer"] button', has_text='جاهز').click(); a.wait_for_timeout(1500); t = a.locator('[data-tour="rx-answer"]').inner_text()
        check('offline it does not say "sent"', 'انبعت للزبون' not in t and 'ناطر النت' in t, t); a.locator('[data-tour="rx-unsent"]').scroll_into_view_if_needed(); check('and the order is marked as waiting', a.locator('[data-tour="rx-unsent"]').count() == 1); shot(a, 'unsent')
        a.context.set_offline(False); poke(a); check('back online it goes by itself', until(a, lambda: 'st-ready' in labels(order_issue(oid)), 20)); check('and the mark goes away', until(a, lambda: a.locator('[data-tour="rx-unsent"]').count() == 0, 10))
        a.wait_for_timeout(500); a.locator('[data-tour="rx-answer"] button', has_text='جاهز').click(); check('online it says "sent"', until(a, lambda: 'انبعت للزبون' in a.locator('[data-tour="rx-answer"]').inner_text(), 10)); a.keyboard.press('Escape')
    section('sent', sent)

    def deleted():
        oid = order(['Testcod 500 mg'], name='للحذف'); arrived(a, oid); open_rx(a, 'للحذف'); k = len(asked); a.locator('[data-tour="rx-delete"]').click(); a.wait_for_timeout(800)
        check('deleting an order asks first', len(asked) == k + 1); check('the customer is told', until(a, lambda: 'st-unavailable' in labels(order_issue(oid)), 15), order_issue(oid)['labels'])
        for _ in range(3): poke(a); a.wait_for_timeout(1500)
        check('a deleted order stays deleted', not one(a, 'prescriptions', 'web-' + oid))
    section('deleted', deleted)

    # deleted by an older version, or by "delete all data": only the ordinary deletion record is left
    was_deleted = order(['Testcod 500 mg'], name='محذوف قديم'); arrived(a, was_deleted); poke(a); a.wait_for_timeout(3000)
    a.evaluate("""(k) => new Promise((res) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const t = r.result.transaction(['prescriptions', 'tombstones'], 'readwrite'); t.objectStore('prescriptions').delete(k); t.objectStore('tombstones').put({ id: 'prescriptions:' + k, table: 'prescriptions', key: k, at: Date.now() }); t.oncomplete = () => { r.result.close(); res(1); }; }; })""", 'web-' + was_deleted)
    poke(a); until(a, lambda: not rows(a, 'tombstones'), 20)

    b = page(); b.goto(B); b.wait_for_timeout(2500); b.locator('[data-tour="cloud-login"] button', has_text='يمام').first.click(); b.wait_for_timeout(500); b.locator('input[type=password]').first.fill('1234'); b.keyboard.press('Enter')
    until(b, lambda: len(rows(b, 'sales')) >= len(rows(a, 'sales')), 40); b.reload(); b.wait_for_timeout(2500)
    if b.locator('button:text-is("OK")').count(): b.keyboard.type('1234'); b.keyboard.press('Enter'); b.wait_for_timeout(1000)
    close_tours(b)

    for _ in range(3): poke(b); b.wait_for_timeout(1500)
    check('a new device does not bring back an order deleted before', any(x['key'] == 'ordersSince' for x in rows(b, 'settings')) and not one(b, 'prescriptions', 'web-' + was_deleted) and not one(a, 'prescriptions', 'web-' + was_deleted))

    def sold():
        b.context.set_offline(True); oid = order(['Testcod 500 mg'], name='انباع'); arrived(a, oid); open_rx(a, 'انباع'); a.locator('.modal-foot button', has_text='اصرف').click(); a.wait_for_timeout(1000); a.locator('#cart button:has-text("إتمام البيع")').click()
        until(a, lambda: one(a, 'prescriptions', 'web-' + oid)['status'] == 'dispensed', 10); a.keyboard.press('Escape'); poke(a); until(a, lambda: 'st-done' in labels(order_issue(oid)), 15)
        b.route('**/records/records?*', lambda r: (time.sleep(1.5), r.continue_()))  # sync slower than the order list
        b.context.set_offline(False); poke(b); until(b, lambda: one(b, 'prescriptions', 'web-' + oid), 20); b.unroute('**/records/records?*')
        for _ in range(3): poke(b); b.wait_for_timeout(1200); poke(a); a.wait_for_timeout(1200)
        st = [(one(x, 'prescriptions', 'web-' + oid) or {}).get('status') for x in (a, b)]; check('a device coming back does not reopen a sold order', st == ['dispensed'] * 2, st); check('nor does the customer see it as new', 'st-done' in labels(order_issue(oid)))
    section('sold', sold)

    def money():
        a.wait_for_timeout(500); nav(a, 'settings'); a.click('.page-tabs [data-tab="store"]'); t = a.locator('[data-tour="settings-store"]').inner_text(); check('the store link text: it stays the same', 'الرابط ثابت' in t and 'ابعت الرابط الجديد' not in t)
        T = ('items', 'batches', 'sales', 'ledger', 'payments', 'purchases', 'expenses', 'shifts', 'customers', 'suppliers', 'drugref'); idle = lambda x: not [r for t_ in (*T, 'shared', 'audit') for r in rows(x, t_) if r.get('_dirty')]
        a.evaluate(WRITE, ['drugref', [{'id': 'd1', 'name': 'R', 'price': 2000, 'pharmacistPrice': 1800, 'source': 'x', 'updatedOn': '2026-01-01'}]]); a.evaluate(WRITE, ['expenses', [{'id': 'e1', 'at': 1, 'amount': 700, 'reason': 'x', 'device': 'D'}]])
        a.evaluate(WRITE, ['ledger', [{'id': 'pt', 'at': 1, 'partyId': rows(a, 'customers')[0]['id'], 'party': 'points', 'delta': 40, 'ref': 'x'}]]); a.evaluate(WRITE, ['shifts', [{'id': 's1', 'device': 'D', 'openedAt': 1, 'closedAt': 2, 'openingCash': 1000, 'counted': 5000, 'expected': 4500}]])
        for x in (a, b, a): poke(x); x.wait_for_timeout(1500)
        until(a, lambda: idle(a)); until(b, lambda: one(b, 'expenses', 'e1')); old = {t_: {r['id']: r for r in rows(a, t_)} for t_ in T}
        def openc(x, f='0.01'): nav(x, 'settings'); x.click('.page-tabs [data-tab="pharmacy"]'); x.locator('[data-tour="settings-convert"] input').fill(f); x.locator('[data-tour="settings-convert"] button').first.click(); x.locator('[data-tour="convert-go"]').wait_for(timeout=5000)
        openc(a); m = a.locator('.modal').inner_text(); check('the window shows the debts before and after', 'ديون الزبائن' in m and 'ما حدا يبيع' in m, m); shot(a, 'convert')
        a.route('**/records/records*', lambda r: r.abort()); a.locator('[data-tour="convert-go"]').click(); no = until(a, lambda: a.locator('.modal .alert.r').count(), 20)
        check('without the cloud it refuses and changes nothing', no and one(a, 'items', 't5')['price'] == 1000, a.locator('.modal').inner_text()); a.unroute('**/records/records*')
        # both devices at the same moment
        openc(b); a.locator('[data-tour="convert-go"]').click(); b.locator('[data-tour="convert-go"]').click()
        done = lambda x: x.locator('.modal').count() == 0 or x.locator('.modal .alert.r').count() > 0
        until(a, lambda: done(a), 60); until(b, lambda: done(b), 60); until(a, lambda: idle(a) and idle(b), 60)
        for x in (a, b, a, b): poke(x); x.wait_for_timeout(1500)
        t0 = time.time(); until(b, lambda: all((one(b, s_, k) or {}).get('updatedAt') == one(a, s_, k)['updatedAt'] for s_, k in (('items', 't5'), ('expenses', 'e1'), ('shifts', 's1'), ('shared', 'convert'))) and idle(a) and idle(b), 60); print(f'  (on both devices after {time.time() - t0:.0f} s)')
        info = [rows(x, 'shared') and one(x, 'shared', 'convert')['value'] for x in (a, b)]; check('both devices know the same conversion', info[0] == info[1] and info[0].get('done'), info)
        logs = [r for r in rows(a, 'audit') if r['action'] == 'convert']; check('two devices at once: converted once', len(logs) == 1, logs)
        for who, x in (('here', a), ('on the other device', b)):
            now = {t_: {r['id']: r for r in rows(x, t_)} for t_ in T}; near = lambda u, v: abs((u or 0) - (v or 0) * 0.01) < 1e-4
            i = now['items']['t5']; check('price and official price ' + who, (i['price'], i['officialPrice']) == (10, 9), i)
            wrong = [(t_, k) for t_, fs in {'batches': ['cost'], 'sales': ['total', 'paid', 'discount'], 'payments': ['amount'], 'purchases': ['total', 'paid'], 'expenses': ['amount'], 'shifts': ['openingCash', 'counted', 'expected'], 'customers': ['balance'], 'suppliers': ['balance'], 'drugref': ['price', 'pharmacistPrice']}.items() for k, r in old[t_].items() for f in fs if not near(now[t_][k].get(f), r.get(f))]
            check('every other amount ' + who, not wrong, wrong[:5]); check('invoice lines ' + who, all(near(l['price'], o['price']) and near(l['cost'], o['cost']) and l['qty'] == o['qty'] for k, r in old['sales'].items() for l, o in zip(now['sales'][k]['lines'], r['lines'])))
            check('points are not money ' + who, now['ledger']['pt']['delta'] == 40); v = one(x, 'shared', 'app')['value']; check('delivery fee and points value ' + who, (v['store']['deliveryFee'], v['loyalty']['earnPer'], v['loyalty']['pointValue']) == (50, 1, 0.01), (v['store'].get('deliveryFee'), v['loyalty']))
        nav(a, 'settings'); check('no unsaved settings afterwards', a.locator('[data-tour="settings-save"]').count() == 0); openc(a); check('a second conversion is warned about', 'انعمل تحويل قبل' in a.locator('.modal').inner_text()); a.keyboard.press('Escape')
        a.evaluate("sessionStorage.setItem('posDraft', '1')"); openc(a); a.locator('[data-tour="convert-go"]').click(); a.wait_for_timeout(800); check('not while an invoice is being prepared', 'فاتورة عم تتجهّز' in a.locator('.modal').inner_text() and one(a, 'items', 't5')['price'] == 10, a.locator('.modal').inner_text()); a.evaluate("sessionStorage.removeItem('posDraft')")
    section('money', money)

    def limits():
        old = order(['x'], direct=True, at='2026-01-01T00:00:00.000Z')
        for i in range(210): http_(f'{GH}/issues', {'title': 'x', 'body': f'<!-- to:{fp} id:other-order-{i} -->', 'labels': ['order'], 'created_at': f'2026-02-01T00:{i // 60:02d}:{i % 60:02d}.000Z'})
        got = [i['id'] for i in api('orders?to=' + fp)[1]['items']]; check('an order behind 200 others is still listed', old in got, len(got))
        check('it can be answered', api('orders/state', {'fp': fp, 'token': ok_.get('token') or one(a, 'shared', 'orderKey')['value']['token'], 'id': old, 'state': 'ready'})[0] == 200); check('and its customer sees that', api('orders/state?ids=' + old)[1]['states'] == {old: 'ready'})
        check('an order for another pharmacy is not taken', order(['x'], to='0123456789ab')[0] == 400)
        blob = a.evaluate(SEAL, [ok_['pub'], '{}']); send = lambda i, ip: api('orders', {'to': fp, 'id': f'many-orders-{i}', 'blob': blob}, {'x-app': 'yamam-store', 'cf-connecting-ip': ip}); r = [send(i, '10.1.0.1') for i in range(21)]
        check('one visitor stops at 20 orders an hour, with a clear message', r[19][0] == 200 and r[20][0] == 429 and 'واتساب' in r[20][1]['ar'] and r[20][1]['en'], r[-1]); check('and the others can still order', all(send(100 + i, f'10.2.0.{i}')[0] == 200 for i in range(50)))
        ask = lambda ip: api('store/ask', {'q': 'x', 'catalog': ''}, {'cf-connecting-ip': ip}); q = [ask('10.3.0.1') for _ in range(41)]; check('one visitor stops at 40 questions an hour', q[39][0] != 429 and q[40][0] == 429 and q[40][1]['ar'], (q[39][0], q[40])); check('and the others can still ask', ask('10.3.0.2')[0] != 429)
    section('limits', limits)

    def offline():
        S = {'v': 1, 'fail': 0, 'noasset': False}; SW = open(os.path.join(os.path.dirname(__file__), '..', 'public', 'sw.js'), 'rb').read()
        class H(http.server.BaseHTTPRequestHandler):
            def log_message(self, *x): pass
            def do_GET(self):
                pth = self.path.split('?')[0]; c, t, d = 200, 'text/html', b''
                if pth == '/sw.js': t, d = 'text/javascript', SW
                elif pth == '/version.json': t, d = 'application/json', b'{}'
                elif pth.startswith('/assets/'): t = 'text/javascript'; c, d = (404, b'') if S['noasset'] else (200, f"document.title='app {pth[9:-3]}'".encode())
                elif pth == '/': c, d = (S['fail'], b'<title>error page</title>') if S['fail'] else (200, f"<script src=\"./assets/m{S['v']}.js\"></script><script>navigator.serviceWorker.register('./sw.js')</script>".encode())
                self.send_response(c); self.send_header('content-type', t); self.send_header('content-length', str(len(d))); self.end_headers(); self.wfile.write(d)
        srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT + 200), H); threading.Thread(target=srv.serve_forever, daemon=True).start(); u = f'http://127.0.0.1:{PORT + 200}/'
        c = br.new_context(); pg = c.new_page(); pg.goto(u); pg.wait_for_timeout(1500)
        def off():
            c.set_offline(True); pg.goto(u); pg.wait_for_timeout(300); t = pg.title(); c.set_offline(False); return t
        check('offline works after the very first visit', off() == 'app 1', pg.title())
        for S['v'] in (2, 3): pg.goto(u); pg.wait_for_timeout(700)
        t = off(); check('offline opens the newest version', t == 'app 3', t)
        S['fail'] = 502; pg.goto(u); pg.wait_for_timeout(300); check('a server error shows the app', pg.title() == 'app 3', pg.title()); S['fail'] = 0; t = off(); check('and is not stored', t == 'app 3', t)
        S['v'] = 4; S['noasset'] = True; pg.goto(u); pg.wait_for_timeout(700); t = off(); check('a version whose files did not come down is not stored', t == 'app 3', t)
        pg.evaluate("Promise.all([1,2,3].map((i) => fetch('./version.json?t=' + i)))"); pg.wait_for_timeout(300)
        k = pg.evaluate("caches.keys().then((ks) => Promise.all(ks.map((k) => caches.open(k).then((c) => c.keys())))).then((x) => x.flat().map((r) => r.url))"); check('version checks are not stored', not [x for x in k if 'version.json' in x], k); srv.shutdown()
    section('offline', offline)
    check('no page errors', not errs, errs); br.close()
print(f'\n{len(ok)} ok, {len(bad)} failed', *bad, sep='\n  ')
raise SystemExit(bool(bad))
