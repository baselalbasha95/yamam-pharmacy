# The 3D shop (review fixes): the model on the first screen with its buttons, the tour without motion, a shared look that arrives
# before the model, the whole sign in the front view, real sizes, the corner shelves' name, and where the pharmacist stands.
# Against the Worker (fresh state):   BASE=http://127.0.0.1:8787/ python3 scripts/fixes-shop3d-test.py      (SHOTS=dir keeps pictures)
import json, os, re
from playwright.sync_api import sync_playwright
B = os.environ.get('BASE', 'http://127.0.0.1:8787/'); SHOTS = os.environ.get('SHOTS', '')
ok = []; bad = []
def check(name, cond, info=''):
    (ok if cond else bad).append(name); print(('✓ ' if cond else '✗ ') + name, '' if cond else str(info)[:300], flush=True)
def section(name, fn):
    try: fn()
    except Exception as e: check(name + ' (ran without crashing)', False, e)
def shot(pg, name):
    if SHOTS: pg.screenshot(path=os.path.join(SHOTS, name + '.png'))
LOOK = {'counter': 'k13', 'shelf': 's1', 'layout': 'back', 'wood': 'light', 'wall': 'wood', 'accent': 'theme', 'light': 'day', 'sign': 'flex', 'signColor': 'accent', 'signMark': 'bowl', 'nook': 'std', 'inj': 'none'}
SEEN = """(sels) => sels.map((q) => { const e = document.querySelector(q); if (!e) return false; const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1 && r.width > 0; })"""
# where a point of the shop (metres) falls on the picture: x, y from -1 to 1
AT = "([x, y, z]) => { const c = window.__shop3d.cam; c.updateMatrixWorld(); const v = c.position.clone().set(x, y, z).project(c); return [v.x, v.y]; }"
PERSON = "(() => { const p = window.__shop3d.person; return p ? p.material.opacity : -1; })()"

with sync_playwright() as p:
    br = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    def shop(w, h, gl='force', shared=None, slow=0, **kw):
        cx = br.new_context(viewport={'width': w, 'height': h}, **kw); pg = cx.new_page(); pg.set_default_timeout(20000); pg.errs = []; pg.on('pageerror', lambda e: pg.errs.append(str(e)))
        pg.route('**/api/shop/style', lambda r: r.fulfill(json=shared or {}))
        if slow: pg.add_init_script("{ const d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src'); Object.defineProperty(HTMLImageElement.prototype, 'src', { get() { return d.get.call(this); }, set(v) { if (/oak\\.jpg/.test(v)) setTimeout(() => d.set.call(this, v), %d); else d.set.call(this, v); } }); }" % slow)
        pg.goto(B + 'shop?gl=' + gl)
        if gl == 'force': pg.wait_for_function('window.__shop3d && window.__shop3d.ready', timeout=60000); pg.wait_for_timeout(1500)
        else: pg.wait_for_selector('.s3-world'); pg.wait_for_timeout(500)
        return pg
    def tap(pg, id): pg.evaluate("(id) => window.__shop3d.focusFurn(id)", id); pg.wait_for_timeout(1500); return pg.locator('.s3-info').inner_text()

    STAGE = lambda pg: pg.evaluate("document.querySelector('.s3-stage').scrollIntoView({ block: 'center' })")  # the model sleeps while it is off the screen
    def screen():
        for w, h in ((390, 780), (1366, 768)):
            for gl in ('force', 'off'):
                pg = shop(w, h, gl); tag = f'{w}px, ' + ('3D' if gl == 'force' else 'simple model')
                seen = pg.evaluate(SEEN, ['.s3-stage', '.s3-bar .seg', '[data-tour="shop3d-mode"]', '[data-tour="shop3d-zoom"]'] + (['.sgl-play', '[data-tour="shop3d-look"]'] if gl == 'force' else []))
                check(f'model and its buttons on the first screen ({tag})', all(seen), seen); shot(pg, f'first-{w}-{gl}')
                if gl == 'force': c = [pg.evaluate(AT, q) for q in ([0, 3.3, 0.2], [5.3, 4.4, 0.2])]; check(f'… and the whole sign is inside the picture ({w}px)', all(abs(x) <= 1 and abs(y) <= 1.02 for x, y in c), c)
                if gl == 'force':
                    b = pg.locator('[data-tour="shop3d-look"]'); b.scroll_into_view_if_needed(); b.click(); pg.wait_for_timeout(700)
                    pick = pg.locator('.sgl-thumbs button', has_text='13 ·'); pick.scroll_into_view_if_needed(); pick.click(); pg.wait_for_timeout(2500); shot(pg, f'look-{w}')
                    check(f'the model stays in sight while a counter is picked ({w}px)', all(pg.evaluate(SEEN, ['.s3-stage'])) and pg.evaluate("window.__shop3d.style.counter") == 'k13')
                    sel = pg.locator('.sgl-sel select').last; sel.scroll_into_view_if_needed(); pg.wait_for_timeout(300)
                    check(f'… and at the last list too ({w}px)', all(pg.evaluate(SEEN, ['.s3-stage']))); shot(pg, f'look-end-{w}')
                    check(f'nothing sticks out of the page ({w}px)', pg.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'))
                check(f'no page errors ({tag})', not pg.errs, pg.errs); pg.context.close()

    def still_tour():
        pg = shop(500, 700, reduced_motion='reduce'); pg.locator('.sgl-play').click(); caps = []; end = False
        for _ in range(130):
            pg.wait_for_timeout(250); t = pg.evaluate("document.querySelector('.sgl-cap')?.textContent ?? null")
            if t is None: end = True; break
            if t and (not caps or caps[-1] != t): caps.append(t)
        check('tour without motion runs to its end', end and not pg.errs, (caps, pg.errs)); check('… and shows every stage', len(caps) >= 8 and caps[-1] == 'المحل كلو', caps)
        check('… and the model can be dragged afterwards', pg.evaluate('window.__shop3d.controls.enabled')); pg.context.close()

    def early_look():
        pg = shop(900, 700, shared={'style': LOOK, 'at': 1700000000000, 'by': 'x'}, slow=1500)
        check('a shared look that comes before the model is kept', pg.evaluate("localStorage.getItem('shop3dSharedAt')") == '1700000000000' and json.loads(pg.evaluate("localStorage.getItem('shop3dStyle2')") or '{}').get('counter') == 'k13')
        k = pg.evaluate("(() => { const s = window.__shop3d, q = s.proxies.find((m) => m.userData.id === 'K'); return [s.style.counter, q.position.z]; })()")
        check('… and the model is built from it, counter place included', k[0] == 'k13' and abs(k[1] + 3.48) < 0.01, k)
        pg.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); pg.wait_for_timeout(800)
        check('… and no notice offers the look already on screen', pg.locator('[data-tour="shop3d-newlook"]').count() == 0); check('… without page errors', not pg.errs, pg.errs); pg.context.close()

    def sign_sizes_tour():
        pg = shop(1366, 768)
        for w, h in ((1366, 768), (800, 900), (390, 780)):
            pg.set_viewport_size({'width': w, 'height': h}); pg.wait_for_timeout(500); pg.locator('.s3-bar button:has-text("من الواجهة")').click(); STAGE(pg); pg.wait_for_timeout(2500)
            top = [pg.evaluate(AT, [x, 4.44, 0.25]) for x in (0.05, 2.65, 5.25)]; check(f'the whole sign is in the front view ({w}px)', all(abs(x) <= 1 and abs(y) <= 0.98 for x, y in top), top); shot(pg, f'front-{w}')
        pg.set_viewport_size({'width': 1366, 'height': 768}); pg.wait_for_timeout(500)
        a, k, c = tap(pg, 'A'), tap(pg, 'K'), tap(pg, 'P')
        check('shelves on a side wall: width along the wall, then depth', '225×40×220' in a, a); check('a straight piece keeps its size', '148×34×195' in c, c); check('the counter tells its return leg', '279×60×95' in k and '80' in k.split('95')[-1], k)
        pg.evaluate("(s) => { localStorage.setItem('shop3dStyle2', JSON.stringify(s)); }", {**LOOK, 'layout': 'window'}); pg.reload(); pg.wait_for_function('window.__shop3d && window.__shop3d.ready', timeout=60000); pg.wait_for_timeout(1500)
        k = tap(pg, 'K'); check('counter 13 is 125 high', '279×60×125' in k, k)
        STAGE(pg); seek = lambda f: (pg.evaluate('(f) => window.__shop3d.seek(f)', f), pg.wait_for_timeout(1000))
        seek(0); top = pg.evaluate(AT, [2.65, 4.44, 0.25]); check('the tour opens on the whole sign', abs(top[1]) <= 0.98, top); shot(pg, 'tour-0')
        seek(0.2); seen = pg.evaluate(PERSON); seek(0.33); shot(pg, 'tour-33'); check('she shows from the front of the counter', seen > 0.95 and pg.evaluate(PERSON) > 0.95, seen)
        T = pg.evaluate("(() => { const t = window.__shop3d.tour, i = t.keys.findIndex((k) => Math.abs(k.t.x - 4.3) < 0.01); return [t.times[2 * i] / t.total, t.times[2 * i + 2] / t.total]; })()")
        seek(T[0]); check('at the corner shelves the tour says so', pg.locator('.sgl-cap').inner_text() == 'رفوف الزاوية', pg.locator('.sgl-cap').inner_text()); shot(pg, 'tour-corner')
        check('from behind the counter her flat picture is gone', pg.evaluate(PERSON) < 0.05, pg.evaluate(PERSON)); seek(T[1]); check('then come shelves B', 'رفوف ب' in pg.locator('.sgl-cap').inner_text()); seek(0.45); shot(pg, 'tour-45'); seek(0.5); shot(pg, 'tour-50'); seek(1); shot(pg, 'tour-end')
        pg.evaluate('window.__shop3d.stop(true)'); pg.wait_for_timeout(2500); check('she shows in the whole-shop view', pg.evaluate(PERSON) > 0.9, pg.evaluate(PERSON)); shot(pg, 'whole')
        if SHOTS: pg.evaluate("(() => { const s = window.__shop3d; s.cam.position.set(0.6, 2.6, -0.4); s.controls.target.set(1.5, 1.0, -2.3); s.controls.update(); s.invalidate(); })()"); pg.wait_for_timeout(1200); shot(pg, 'her')
        check('no page errors in the tour', not pg.errs, pg.errs); pg.context.close()

    def simple_model():
        pg = shop(1366, 768, 'off'); xy = lambda q: [float(v) for v in re.findall(r'-?[\d.]+', pg.evaluate("(q) => document.querySelector(q).style.transform.split(')')[0]", q).split('(')[1])[:2]]
        scr, her = xy('.s3-screen'), xy('.s3-person') # the plan's y = 720 minus the model's y
        check('simple model: the screen stands on the laptop', scr[0] == 37 and 174 <= 720 - scr[1] <= 200, scr); check('simple model: she stands right behind the counter', 210 < 720 - her[1] < 260 and 1 <= her[0] <= 180, her)
        for id_, want in (('رفوف أ', '225×40×220'),):
            pg.evaluate("(t) => [...document.querySelectorAll('.s3-label')].find((e) => e.textContent === t).closest('.s3-box').click()", id_); check('simple model: the same sizes', want in pg.locator('.s3-info').inner_text(), pg.locator('.s3-info').inner_text())
        shot(pg, 'css'); pg.locator('.s3-bar button:has-text("من فوق")').click(); pg.wait_for_timeout(800); shot(pg, 'css-top'); pg.context.close()

    for f in [x for x in (screen, still_tour, early_look, sign_sizes_tour, simple_model) if x.__name__ in os.environ.get("ONLY", x.__name__)]: section(f.__name__, f)
    br.close()
print(f'\n{len(ok)} ok, {len(bad)} failed', bad); raise SystemExit(1 if bad else 0)
