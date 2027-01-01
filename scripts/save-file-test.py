"""Saving files (src/saveFile.ts): browser, the Android app (fake native plugin), and an Android app too old to save.
BASE=http://127.0.0.1:8787/ python3 scripts/save-file-test.py   (fresh state)"""
import base64, json, os, tempfile
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data-safety-test.py')).read()
exec(src.split('with sync_playwright() as p:')[0])  # check(), nav(), counts(), close_tours(), until()
BASE = os.environ.get('BASE', 'http://127.0.0.1:8787/')
_nav = nav
def nav(pg, h):
    for _ in range(4):  # closing a late tour goes back to the first page
        _nav(pg, h)
        if pg.evaluate('location.hash') == '#' + h: return
FAKE = """window.__w=[];window.__s=[];window.__mode='ok';window.Capacitor={isNativePlatform:()=>true,Plugins:%s};"""
PLUGIN = """{FileSaver:{write:async(o)=>{if(window.__mode==='full')throw new Error('no space');window.__w.push(o)},save:async(o)=>{window.__s.push(o);return {saved:window.__mode!=='back'}}}}"""

def content(pg):
    w = pg.evaluate('window.__w'); out = b''
    for x in w: out = (b'' if x['first'] else out) + base64.b64decode(x['data'])
    return out, len(w)

with sync_playwright() as p:
    br = p.chromium.launch(); errs = []; said = []
    def device(init=None):
        pg = br.new_context(viewport={'width': 1180, 'height': 820}, accept_downloads=True).new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('dialog', lambda d: (said.append((d.type, d.message)), d.accept() if yes[0] else d.dismiss()))
        if init: pg.add_init_script(init)
        return pg
    yes = [True]
    def owner(pg):
        pg.goto(BASE); pg.wait_for_timeout(2500)
        ins = pg.locator('input.in'); ins.nth(0).fill('يمام'); ins.nth(1).fill('1234'); ins.nth(2).fill('1234')
        box = pg.locator('label:has-text("تجريبية") input[type=checkbox]')
        if box.count() and not box.first.is_checked(): box.first.check()
        pg.locator('button.btn.pri').click(); close_tours(pg); until(pg, lambda: counts(pg)['sales'] > 200); pg.wait_for_timeout(3000)
    BTN = '[data-tour="settings-backup"] button.pri'

    print('— the app with the new native part —')
    a = device(FAKE % PLUGIN); owner(a); c = counts(a)
    nav(a, 'settings'); a.click('.page-tabs [data-tab="devices"]'); a.wait_for_timeout(300); a.locator(BTN).click(); a.wait_for_timeout(1500)
    data, pieces = content(a); j = json.loads(data)
    check('the whole backup arrives, in pieces', pieces > 0 and len(j['data']['items']) == c['items'] and len(j['data']['sales']) == c['sales'], (pieces, len(data)))
    check('Arabic text is intact', any('؀' <= ch <= 'ۿ' for i in j['data']['items'] for ch in i['name']))
    sv = a.evaluate('window.__s'); check('Android gets the name and type', sv[-1]['name'].startswith('pharmacy-backup-') and sv[-1]['type'] == 'application/json', sv)
    check('it says that it was saved', any('انحفظت النسخة' in m for _, m in said), said)
    said.clear(); a.evaluate("window.__mode='back';window.__w=[]"); a.locator(BTN).click(); a.wait_for_timeout(1200)
    check('going back without choosing: no false "saved"', not said, said)
    a.evaluate("window.__mode='full'"); a.locator(BTN).click(); a.wait_for_timeout(1200)
    check('an error is shown', any('ما انحفظ الملف' in m for _, m in said), said)

    print('— restoring needs the copy first —')
    j['data']['items'] = j['data']['items'][:1]; f = os.path.join(tempfile.mkdtemp(), 'b.json'); open(f, 'w').write(json.dumps(j))
    pick = a.locator('[data-tour="settings-backup"] input[type=file]')
    for mode in ('back', 'full'):
        said.clear(); a.evaluate(f"window.__mode='{mode}'"); pick.set_input_files([]); pick.set_input_files(f); a.wait_for_timeout(1800)
        check(f'no copy ({mode}): nothing restored', counts(a) == c and any('ما انعملت الاستعادة' in m for _, m in said), (counts(a), said))
    a.evaluate("window.__mode='ok'"); pick.set_input_files([]); pick.set_input_files(f); a.wait_for_timeout(4000)
    check('copy saved: restored', counts(a)['items'] == 1, counts(a))

    print('— an app installed before —')
    b = device(FAKE % '{}'); b.goto(BASE); b.wait_for_timeout(3000)
    b.locator('[data-tour="cloud-login"] button', has_text='يمام').first.click(); b.wait_for_timeout(400); b.locator('input[type=password]').first.fill('1234'); b.keyboard.press('Enter')
    close_tours(b); nav(b, 'settings'); b.click('.page-tabs [data-tab="devices"]'); b.wait_for_timeout(300); said.clear(); yes[0] = False; b.locator(BTN).click(); b.wait_for_timeout(1200)
    check('it says the app is old and nothing was saved', len(said) == 1 and said[0][0] == 'confirm' and 'قديم' in said[0][1], said)
    yes[0] = True; b.evaluate("window.open=(u)=>{window.__o=u}"); b.locator(BTN).click(); b.wait_for_timeout(800)
    check('OK opens the new app', str(b.evaluate('window.__o')).endswith('yamam-pharmacy.apk'), b.evaluate('window.__o'))

    print('— a browser —')
    d = device(); d.goto(BASE); d.wait_for_timeout(3000)
    d.locator('[data-tour="cloud-login"] button', has_text='يمام').first.click(); d.wait_for_timeout(400); d.locator('input[type=password]').first.fill('1234'); d.keyboard.press('Enter')
    close_tours(d); nav(d, 'settings'); d.click('.page-tabs [data-tab="devices"]'); d.wait_for_timeout(300); said.clear()
    with d.expect_download() as dl: d.locator(BTN).click()
    check('normal download, no message', json.load(open(dl.value.path()))['app'] == 'pharmacy' and not said, said)
    check('no page errors', not errs, errs); print(len(ok), 'good,', len(bad), 'wrong', bad)
