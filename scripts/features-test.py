from playwright.sync_api import sync_playwright
def close_tours(pg):
    """First run shows the full tour, then the notes tour, sometimes "what's new": close them all."""
    for _ in range(8):
        pg.wait_for_timeout(700)
        b = pg.locator(".tour button:has-text('إنهاء الجولة'), .tour button:has-text('خلصنا'), .tour button:has-text('تمام')")
        if not b.count(): break
        b.first.click()

READ = """async (store) => new Promise((res, rej) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const db = r.result; const tx = db.transaction(store); const q = tx.objectStore(store).getAll(); q.onsuccess = () => res(q.result); q.onerror = rej; }; r.onerror = rej; })"""
errs=[]
def nav(pg,h): pg.evaluate(f"location.hash='{h}'"); pg.wait_for_timeout(600)
def btn(pg,t,scope=""): pg.click(f"{scope} button:has-text('{t}')".strip())
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1366,'height':900}); pg.on("pageerror",lambda e:errs.append(str(e)))
    pg.goto("http://127.0.0.1:8090/"); pg.wait_for_timeout(1200)
    ins=pg.locator("input.in"); ins.nth(0).fill("يمام"); ins.nth(1).fill("1234"); ins.nth(2).fill("1234"); pg.check("input[type=checkbox]"); pg.click("button.btn.pri"); pg.wait_for_timeout(1500); close_tours(pg); pg.wait_for_timeout(300)
    # loyalty on
    nav(pg,'settings'); pg.click('.page-tabs [data-tab="pharmacy"]'); sec=pg.locator("section",has_text="نقاط الولاء"); sec.locator("input[type=checkbox]").check(); pg.click("div.head button:has-text('حفظ')"); pg.wait_for_timeout(500)
    # offer
    nav(pg,'items'); pg.click('.page-tabs [data-tab="prices"]'); pg.wait_for_timeout(300); btn(pg,'عرض جديد'); m=pg.locator(".modal")
    m.locator("input.in").nth(0).fill("عرض سيناروي"); m.locator("select").last.select_option(label="سيناروي 20 مضغوطة"); btn(pg,'حفظ','.modal'); pg.wait_for_timeout(400)
    # insurer
    nav(pg,'suppliers'); pg.click('[data-tour="suppliers-more"]'); btn(pg,'شركات التأمين'); pg.wait_for_timeout(300); btn(pg,'شركة'); pg.locator(".modal input.in").nth(0).fill("الضمان"); btn(pg,'حفظ','.modal'); pg.wait_for_timeout(400)
    # sale: 3 panadol to abu mohammad with insurer, cash
    nav(pg,'pos'); pg.fill("input.in >> nth=0","سيناروي"); pg.wait_for_timeout(300); pg.locator(".prod",has_text="سيناروي").filter(has_not_text="إكسترا").first.click(); pg.fill(".qty input","3")
    pg.locator("#cart select").nth(0).select_option(label="أبو محمد"); pg.wait_for_timeout(300)
    pg.click('[data-tour="pos-insurance"]'); pg.locator("#cart select").last.select_option(label="الضمان (80%)"); pg.wait_for_timeout(300)
    print("cart:", pg.locator("#cart").inner_text().replace("\n"," | ")[-400:])
    btn(pg,'إتمام البيع','#cart'); pg.wait_for_timeout(700); print("receipt:", pg.locator(".modal").inner_text().replace("\n"," | ")[:400]); pg.click(".modal button:text-is('تم')")
    # shortages: request then purchase
    nav(pg,'customers'); pg.click('.page-tabs [data-tab="shortages"]'); pg.wait_for_timeout(300); btn(pg,'دوا ناقص'); m=pg.locator(".modal"); m.locator("input.in").nth(0).fill("زيرتيك"); m.locator("input.in").nth(1).fill("سعاد"); m.locator("input.in").nth(2).fill("0955111222"); btn(pg,'سجّل','.modal'); pg.wait_for_timeout(400)
    nav(pg,'suppliers'); btn(pg,'استلام بضاعة'); pg.wait_for_timeout(300); btn(pg,'سطر','.modal'); m=pg.locator(".modal")
    m.locator(".card.form select").first.select_option(label="روزينك 100 مل"); m.locator("input.in").nth(2).fill("10"); m.locator("input.in").nth(3).fill("60"); m.locator("input[type=date]").fill("2028-01-31"); btn(pg,'أضف للمخزون','.modal'); pg.wait_for_timeout(600)
    print("requests:", [(r['name'], r['status']) for r in pg.evaluate(READ,"requests")])
    # count
    nav(pg,'items'); pg.click('.page-tabs [data-tab="count"]'); pg.wait_for_timeout(300); btn(pg,'ابدأ جرد'); pg.wait_for_timeout(500)
    pg.fill("input[placeholder*='امسح الباركود']","كاليروي"); pg.keyboard.press("Enter"); pg.wait_for_timeout(300); pg.locator(".alert input.in").fill("5"); pg.keyboard.press("Enter"); pg.wait_for_timeout(400)
    pg.once("dialog", lambda d: d.accept()); btn(pg,'طبّق الفروقات'); pg.wait_for_timeout(800)
    items=pg.evaluate(READ,"items"); bat=pg.evaluate(READ,"batches"); bro=[i for i in items if i['name']=='كاليروي'][0]
    print("brufen stock after count:", sum(x['qty'] for x in bat if x['itemId']==bro['id']))
    # price list
    pg.click('.page-tabs [data-tab="prices"]'); pg.wait_for_timeout(300); btn(pg,'نشرة الأسعار'); pg.set_input_files(".modal input[type=file]","scripts/prices-sample.csv"); pg.wait_for_timeout(600)
    print("prices:", pg.locator(".modal").inner_text().replace("\n"," | ")[:300]); btn(pg,'طبّق','.modal'); pg.wait_for_timeout(500); pg.keyboard.press("Escape")
    # labels
    pg.click('[data-tour="items-more"]'); btn(pg,'ملصقات'); pg.wait_for_timeout(300); pg.locator(".modal tbody input").first.fill("2"); pg.wait_for_timeout(300); pg.screenshot(path="/home/claude/shots/v4-labels.jpg",type="jpeg",quality=70); pg.keyboard.press("Escape")
    # audit
    nav(pg,'reports'); btn(pg,'سجل النشاط'); pg.wait_for_timeout(500); print("audit:", pg.locator("tbody").inner_text().replace("\n"," | ")[:400])
    c=[x for x in pg.evaluate(READ,"customers") if x['name']=='أبو محمد'][0]; ins_=pg.evaluate(READ,"insurers")[0]
    print("abu points", c.get('points'), "balance", c['balance'], "insurer owes", ins_['balance'])
    b.close()
print("errors", errs)
