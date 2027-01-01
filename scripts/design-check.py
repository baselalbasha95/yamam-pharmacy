# Design check of the v0.37 screens: contrast, tap size, small text and clipped text, on phone and computer, light and dark.
#   BASE=http://127.0.0.1:8787/ SHOTS=dir [ONLY=ph,ph-dark,pc,pc-dark] python3 scripts/design-check.py      (wrangler dev, fresh state)
import os, re
from playwright.sync_api import sync_playwright
src = open(os.path.join(os.path.dirname(__file__), 'safety-test.py')).read()
exec(src[:src.index('with sync_playwright()')])  # data, fake AI and helpers of the test
MEASURE = r"""(root) => {
  const rgb = (s) => { const m = s.match(/[\d.]+/g)?.map(Number) || [0,0,0,0]; if (s.startsWith('color(')) return [m[0]*255, m[1]*255, m[2]*255, m[3] ?? 1]; return [m[0], m[1], m[2], m[3] ?? 1]; };
  const lum = (c) => { const f = c.slice(0,3).map((v) => { v /= 255; return v <= .03928 ? v/12.92 : ((v+.055)/1.055)**2.4; }); return .2126*f[0]+.7152*f[1]+.0722*f[2]; };
  const bg = (el) => { const st = []; for (let p = el; p; p = p.parentElement) { const s = getComputedStyle(p); if (s.backgroundImage !== 'none' && s.backgroundImage.includes('gradient')) return null; const c = rgb(s.backgroundColor); if (c[3] > 0) st.push(c); if (c[3] >= 1) break; } let o = [255,255,255]; for (const c of st.reverse()) o = o.map((v,i) => v*(1-c[3]) + c[i]*c[3]); return o; };
  const out = new Set(), name = (e) => (e.innerText || e.getAttribute('aria-label') || e.placeholder || e.tagName).trim().replace(/\s+/g,' ').slice(0, 34);
  for (const box of document.querySelectorAll(root)) for (const e of [box, ...box.querySelectorAll('*')]) {
    const r = e.getBoundingClientRect(), s = getComputedStyle(e); if (r.width < 2 || r.height < 2 || s.visibility === 'hidden' || e.disabled || e.closest('[aria-hidden=true],svg')) continue;
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (own) { const f = parseFloat(s.fontSize), b = bg(e); if (f < 12) out.add(`text ${f}px: ${name(e)}`);
      let op = 1; for (let p = e; p; p = p.parentElement) op *= +getComputedStyle(p).opacity;
      if (b && op > .99) { const c = rgb(s.color), a = lum(c), d = lum(b), k = (Math.max(a,d)+.05)/(Math.min(a,d)+.05), big = f >= 24 || (f >= 18.6 && +s.fontWeight >= 700); if (k < (big ? 3 : 4.5)) out.add(`contrast ${k.toFixed(1)}: ${name(e)}`); }
      if (e.scrollWidth > e.clientWidth + 2 && s.display !== 'inline' && !['auto','scroll'].includes(s.overflowX)) out.add(`clipped: ${name(e)}`); }
    if (innerWidth < 500 && e.matches('button, a[href], select, input:not([type=checkbox]):not([type=file]), [role=button]')) { if (r.height < 36 || r.width < 30) out.add(`tap ${Math.round(r.width)}x${Math.round(r.height)}: ${name(e)}`); }
  }
  return [...out]; }"""
with sync_playwright() as p:
    br = p.chromium.launch()
    def ready(ctx):
        pg = ctx.new_page(); pg.on('dialog', lambda d: d.accept()); pg.route('**/generativelanguage.googleapis.com/**', gemini); return pg
    c0 = br.new_context(); a = ready(c0); a.goto(B); a.wait_for_timeout(3000)
    ins = a.locator('input.in'); ins.nth(0).fill('يمام'); ins.nth(1).fill('1234'); ins.nth(2).fill('1234'); a.check('input[type=checkbox]'); a.click('button.btn.pri'); close_tours(a); a.wait_for_timeout(6000); close_tours(a)
    a.evaluate(PUT, ['items', ITEMS]); a.evaluate(PUT, ['batches', [batch(i, *v) for i, v in Q.items()]]); a.evaluate(PUT, ['moves', [move(i, v[0]) for i, v in Q.items()]])
    a.evaluate(PUT, ['customers', [{'id': 't-cust', 'name': 'زبون تجربة', 'phone': '0944123456', 'allergies': 'بنسلين', 'balance': 0, 'createdAt': 1, 'meds': [{'name': 'Testadol 500mg', 'morning': 'حبة', 'evening': 'حبتين', 'food': 'after', 'note': '7 أيام'}]}]])
    now = a.evaluate('Date.now()'); a.evaluate(PUT, ['temps', [{'id': 'x1', 'at': now - 864e5, 'temp': 4.5}, {'id': 'x2', 'at': now, 'temp': 9.5}]])
    app = next((x for x in a.evaluate(READ, 'shared') if x['key'] == 'app'), {'key': 'app', 'value': {}}); app['value'] = {**app['value'], 'ai': {'provider': 'gemini', 'apiKey': 'x', 'model': 'gemini-3.5-flash-lite', 'baseUrl': ''}}; a.evaluate(PUT, ['shared', [app]])
    state = c0.storage_state(indexed_db=True); c0.close()
    for tag, w, h, scheme in (('ph', 360, 780, 'light'), ('ph-dark', 390, 844, 'dark'), ('pc', 1366, 860, 'light'), ('pc-dark', 1366, 860, 'dark')):
        if os.environ.get('ONLY') and tag not in os.environ['ONLY'].split(','): continue
        ctx = br.new_context(viewport={'width': w, 'height': h}, has_touch=w < 500, is_mobile=w < 500, color_scheme=scheme, storage_state=state); a = ready(ctx); a.goto(B); a.wait_for_timeout(2500)
        if a.locator('input[type=password]').count(): a.locator('input[type=password]').fill('1234'); a.locator('button:has-text("دخول")').click(); a.wait_for_timeout(1500)
        close_tours(a)
        def look(n, root):
            a.wait_for_timeout(500)
            for x in a.evaluate(MEASURE, root): print(f'{tag} {n} | {x}', flush=True)
            shot(a, f'd-{tag}-{n}')
        def sell(name): a.fill('[data-tour="pos-search"] input', name); a.wait_for_timeout(400); a.locator('.prod', has_text=name).first.click(position={'x': 30, 'y': 30}); a.wait_for_timeout(200)
        try:
            look('home', '.main'); a.click('.home-more'); a.wait_for_timeout(400); look('home-more', '.home-details')
            nav(a, 'pos'); a.fill('[data-tour="pos-search"] input', 'Testadol'); a.wait_for_timeout(500); look('card', '.prod')
            a.locator('[data-tour="pos-substitute"]').click(); look('subs', '.modal'); a.locator('.modal button[aria-label]').first.click(); a.wait_for_timeout(300)
            for x in ('Testadol', 'Paraforte', 'Moxitest'): sell(x)
            a.locator('#cart select').first.select_option('t-cust'); a.locator('[data-tour="pos-safety"]').scroll_into_view_if_needed(); look('safety', '[data-tour="pos-safety"], [data-tour="pos-swap"]'); a.locator('[data-tour="pos-paid"] button').nth(1).click(); a.wait_for_timeout(300); look('pos', '.main')
            nav(a, 'items'); a.select_option('[data-tour="items-filter"]', 'nogeneric'); a.wait_for_timeout(400); a.locator('button:has-text("اقترح المواد الفعالة")').click(); a.wait_for_timeout(1500); look('fill', '[data-tour="items-nogeneric"]')
            a.click('.page-tabs [data-tab="prices"]'); a.click('[data-tour="items-pricechange"]'); m = a.locator('.modal'); m.locator('select').nth(0).select_option('category'); m.locator('select').nth(1).select_option('تجربة'); m.locator('input[inputmode=decimal]').fill('10'); look('prices', '.modal'); a.keyboard.press('Escape')
            nav(a, 'items'); a.click('[data-tour="items-more"]'); a.click('[data-tour="items-fridge"]'); look('fridge', '[data-tour="fridge-log"]')
            nav(a, 'customers'); a.locator('tr', has_text='زبون تجربة').click(); a.wait_for_timeout(400); a.locator('[data-tour="cust-meds-btn"]').click(); look('meds', '.modal:has([data-tour="meds-sheet"])')
            nav(a, 'shop'); a.wait_for_timeout(1000); a.locator('[data-tour="shop3d-shelfcam"]').click(); a.locator('.modal input[type=file]').last.set_input_files({'name': 's.png', 'mimeType': 'image/png', 'buffer': png()}); a.wait_for_timeout(2000); a.locator('.modal label', has_text='Testadol').locator('button').click(); look('shelf', '.modal')
        except Exception as e: print(f'{tag} STOPPED {str(e)[:300]}', flush=True)
        ctx.close()
    br.close()
