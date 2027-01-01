# The pharmacy PC without internet, from start to finish: an empty server, the data from a backup file, a phone that connects by
# reading the code from the screen, a sale that arrives, and the instructions file. Everything outside this PC is blocked.
#   PC_DIR=<folder with pocketbase, start-server.sh, pb_migrations, pb_public (npm run server:build)> python3 scripts/pc-test.py
# Needs opencv-python-headless (reads the QR). Uses port 8090, and 8942 for the "old" app.
import os, re, shutil, subprocess, sys, time, urllib.request, json, pathlib
import cv2, numpy as np
from playwright.sync_api import sync_playwright
D = os.environ['PC_DIR']; SHOTS = os.environ.get('SHOTS', ''); bad = 0; errs = []
def ok(name, v):
    global bad; print(('ok    ' if v else 'FAIL  ') + name, flush=True); bad += 0 if v else 1
def wait(url):
    for _ in range(60):
        try: return urllib.request.urlopen(url, timeout=2).status
        except Exception: time.sleep(.3)
def start(): p = subprocess.Popen(['sh', D + '/start-server.sh'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); wait('http://127.0.0.1:8090/api/health'); return p
READ = "(store) => new Promise((res) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const q = r.result.transaction(store).objectStore(store).getAll(); q.onsuccess = () => res(q.result); }; })"
ADMIN = "() => new Promise((res) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const t = r.result.transaction('users', 'readwrite'), s = t.objectStore('users'); s.getAll().onsuccess = (e) => { for (const u of e.target.result) { u.role = 'admin'; s.put(u); } }; t.oncomplete = () => res(1); }; })"
def tours(pg):
    for _ in range(8):
        pg.wait_for_timeout(600); b = pg.locator(".tour button:has-text('إنهاء الجولة'), .tour button:has-text('خلصنا'), .tour button:has-text('تمام')")
        if not b.count(): break
        b.first.click()
def pin(pg, p='1234'):
    pg.wait_for_selector('input[type=password]', timeout=45000); pg.fill('input[type=password]', p); pg.keyboard.press('Enter'); pg.wait_for_timeout(1500); tours(pg)
def shot(pg, n):
    if SHOTS: pg.screenshot(path=f'{SHOTS}/{n}.png')
shutil.rmtree(D + '/pb_data', ignore_errors=True)
srv = start(); old = subprocess.Popen([sys.executable, '-m', 'http.server', '8942', '-d', D + '/pb_public'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); wait('http://127.0.0.1:8942/')
key = open(D + '/sync-key.txt').read().strip(); ip = json.load(open(D + '/pb_public/pc.json'))['ips'][0]
import base64
start_link = 'http://localhost:8090/#join=' + base64.urlsafe_b64encode(json.dumps({'u': 'http://localhost:8090', 'k': key}, separators=(',', ':')).encode()).decode().rstrip('=') # what start.ps1 opens
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    def ctx(w, h, **k):
        c = b.new_context(viewport={'width': w, 'height': h}, **k)
        c.route(lambda u: not re.match(rf'(http|ws)s?://(localhost|127\.0\.0\.1|{re.escape(ip)})[:/]|blob:|data:', u), lambda r: r.abort()) # no internet
        pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); return pg
    A = ctx(1366, 900, accept_downloads=True) # the app as it is today, with its data
    A.goto('http://127.0.0.1:8942/'); A.wait_for_selector('input.in'); i = A.locator('input.in'); i.nth(0).fill('باسل'); i.nth(1).fill('1234'); i.nth(2).fill('1234'); A.check('input[type=checkbox]'); A.click('button.btn.pri'); A.wait_for_timeout(2500); tours(A)
    A.evaluate(ADMIN); A.reload(); A.wait_for_timeout(1500); A.evaluate("location.hash='pc'"); A.wait_for_timeout(500)
    ok('on the website: the page, without the code', A.locator('.pc-part').count() == 12 and not A.locator('[data-tour=pc-code]').count()); shot(A, 'web')
    with A.expect_download() as d: A.click('[data-tour=pc-file] .btn >> nth=0')
    f = pathlib.Path(d.value.path()).read_text(); ok('instructions file', '<bdi>2-START</bdi>' in f and 'yamam-pc.zip' in f and key not in f and f.count('<article>') > 40)
    A.evaluate("location.hash='settings'"); A.wait_for_timeout(600); A.click('.page-tabs [data-tab="devices"]'); A.wait_for_timeout(300)
    with A.expect_download() as d: A.click("[data-tour=settings-backup] .btn.pri")
    backup = d.value.path(); before = len(A.evaluate(READ, 'items')), len(A.evaluate(READ, 'sales')), sum(c['balance'] for c in A.evaluate(READ, 'customers'))

    early = ctx(390, 844, has_touch=True, is_mobile=True); early.goto(f'http://{ip}:8090/'); early.wait_for_selector('text=اربط هالجهاز بكمبيوتر الصيدلية')
    ok('address without the code: asks to connect, no second pharmacy', True); shot(early, 'phone-typed')
    early.fill('input.in', 'wrong-key'); early.click('button.btn.pri'); early.wait_for_timeout(1500); ok('wrong key refused', early.locator('text=المفتاح غلط').count() == 1)
    early.fill('input.in', key); early.click('button.btn.pri'); early.wait_for_selector('text=كمّل على الكمبيوتر أول', timeout=15000); ok('phone before the data: told to finish on the PC', not early.locator('input[type=file]').count())

    P = ctx(1366, 900); P.goto(start_link); P.wait_for_selector('text=رجّع بيانات الصيدلية من ملف', timeout=15000); ok('PC: ready and empty', True); shot(P, 'pc-empty')
    P.set_input_files('input[type=file]', {'name': 'x.json', 'mimeType': 'application/json', 'buffer': b'{"a":1}'}); P.wait_for_timeout(800); ok('a wrong file changes nothing', P.locator('text=مش نسخة احتياطية').count() == 1)
    P.set_input_files('input[type=file]', backup); pin(P)
    after = len(P.evaluate(READ, 'items')), len(P.evaluate(READ, 'sales')), sum(c['balance'] for c in P.evaluate(READ, 'customers')); ok(f'PC has it all {after}', after == before and after[0] > 0)
    asked = []; P.on('dialog', lambda x: (asked.append(x.message), x.dismiss()))
    P.goto('about:blank'); P.goto(start_link); P.wait_for_timeout(2500); ok('opening it again asks nothing and keeps the data', not asked and len(P.evaluate(READ, 'items')) == before[0] and '#join' not in P.url)
    if P.locator('input[type=password]').count(): pin(P)
    P.wait_for_timeout(4000); P.evaluate("location.hash='pc'"); P.wait_for_timeout(800)
    ok('status: connected', P.locator('[data-tour=pc-status].g').count() == 1)
    P.click('[data-tour=pc-code] button'); P.wait_for_timeout(300); shot(P, 'pc-code')
    img = cv2.imdecode(np.frombuffer(P.locator('.pc-qr > svg').screenshot(), 'uint8'), 1); link = cv2.QRCodeDetector().detectAndDecode(img)[0]
    P.click('[data-tour=pc-code] button:has-text("خبّيه")'); ok('the code on the screen can be read', link.startswith(f'http://{ip}:8090/#join='))

    F = ctx(390, 844, has_touch=True, is_mobile=True); F.goto(link); pin(F)
    ok('phone connected by the code alone', len(F.evaluate(READ, 'items')) == before[0]); shot(F, 'phone')
    early.wait_for_selector('input[type=password]', timeout=30000); ok('the early phone went on by itself', True)
    F.evaluate("location.hash='pos'"); F.wait_for_timeout(900); F.locator('.prod').first.click(); F.wait_for_timeout(400); F.locator('text=إتمام البيع').first.scroll_into_view_if_needed(); F.locator('button:has-text("إتمام البيع")').first.click(); F.wait_for_timeout(1500)
    n = 0
    for _ in range(30):
        P.wait_for_timeout(1500); n = len(P.evaluate(READ, 'sales'))
        if n == before[1] + 1: break
    ok('a sale on the phone arrives on the PC', n == before[1] + 1)
    nos = [x['no'] for x in P.evaluate(READ, 'sales')]; ok('invoice numbers stay different', len(nos) == len(set(nos)))

    # the page checks its own steps
    DONE = lambda pg, i: pg.locator(f'[data-step={i}].done').count() == 1
    ok('checks itself on opening: router, server, data', all(DONE(P, i) for i in ('router', 'unzip', 'start', 'restore')))
    ok('only titles until one is pressed', P.locator('.pc-more').count() == 0 and P.locator('.pc-list details[open]').count() == 0)
    ok('an older package is said, not passed', not DONE(P, 'setup')); P.locator('[data-step=setup] .pc-tick').click(); P.wait_for_timeout(800); ok('and says why', P.locator('[data-step=setup] .alert.r').count() == 1)
    INFO = lambda **k: open(D + '/pb_public/pc.json', 'w').write(json.dumps({'ips': [ip], 'setup': True, 'printer': False, 'ram': 16, 'usb': '', **k}))
    INFO(); P.locator('[data-tour=pc-now] button:has-text("افحص كل شي")').click(); P.wait_for_function("!document.querySelector('.pc-now .spin')", timeout=60000)
    ok('set up, memory, a phone: found', all(DONE(P, i) for i in ('setup', 'ram', 'qr', 'try'))); ok('no stick copy, no printer, no AI: not passed', not any(DONE(P, i) for i in ('usb', 'printer', 'aiset', 'aipull', 'aiuse')))
    ok('internet unplugged, a phone just worked: passed', DONE(P, 'offline'))
    INFO(usb='2026-12-25', printer=True); P.locator('[data-step=usb] .pc-tick').click(); P.wait_for_timeout(900); ok('after the copy: passed', DONE(P, 'usb'))
    for i in ('pins', 'backup', 'wifi', 'home', 'ip', 'clock', 'restart'):
        if P.locator(f'[data-step={i}]').count(): P.locator(f'[data-step={i}] .pc-tick').click()
    P.wait_for_timeout(300); ok('100% only when everything required is done: ' + P.locator('.pc-bar .num').inner_text(), P.locator('.pc-now.ok').count() == 1 and P.locator('.pc-bar .num').inner_text() == '100%'); shot(P, 'pc-100')
    P.locator('[data-step=clock] .pc-tick').click(); P.wait_for_timeout(200); ok('one undone: not 100%', P.locator('.pc-now.ok').count() == 0)

    subprocess.run(['pkill', '-f', D + '/pocketbase'], check=False); subprocess.run(['pkill', '-x', 'pocketbase'], check=False); time.sleep(1) # the PC goes off
    F.click('.modal .btn:has-text("تم")') if F.locator('.modal').count() else None; F.evaluate("location.hash='home'"); F.wait_for_timeout(500); F.evaluate("location.hash='pos'"); F.wait_for_timeout(900); F.locator('.prod').first.click(); F.wait_for_timeout(400); F.locator('button:has-text("إتمام البيع")').first.click(); F.wait_for_timeout(1500)
    ok('PC off: the open phone goes on selling', len(F.evaluate(READ, 'sales')) == before[1] + 2)
    srv = start()
    for _ in range(40):
        P.wait_for_timeout(1500); n = len(P.evaluate(READ, 'sales'))
        if n == before[1] + 2: break
    ok('PC back: that sale arrives too', n == before[1] + 2)
    b.close()
finally:
    old.kill(); subprocess.run(['pkill', '-x', 'pocketbase'], check=False)
print('page errors:', [e for e in errs][:5]); print('ALL OK' if not bad and not errs else f'{bad} FAILED'); sys.exit(1 if bad or errs else 0)
