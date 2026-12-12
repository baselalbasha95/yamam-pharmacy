from playwright.sync_api import sync_playwright
def close_tours(pg):
    """First run shows the full tour, then the notes tour, sometimes "what's new": close them all."""
    for _ in range(8):
        pg.wait_for_timeout(700)
        b = pg.locator(".tour button:has-text('إنهاء الجولة'), .tour button:has-text('خلصنا'), .tour button:has-text('تمام')")
        if not b.count(): break
        b.first.click()

errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1366,'height':900}); pg.on("pageerror",lambda e:errs.append(str(e)))
    pg.goto("http://127.0.0.1:8090/"); pg.wait_for_timeout(1200)
    ins=pg.locator("input.in"); ins.nth(0).fill("يمام"); ins.nth(1).fill("1234"); ins.nth(2).fill("1234"); pg.check("input[type=checkbox]"); pg.click("button.btn.pri"); pg.wait_for_timeout(1500); close_tours(pg); pg.wait_for_timeout(300)
    pg.screenshot(path="/home/claude/shots/v3-home.jpg",type="jpeg",quality=70)
    pg.evaluate("location.hash='cash'"); pg.wait_for_timeout(600)
    pg.fill("input.in","1000"); pg.click("button:has-text('افتح الصندوق')"); pg.wait_for_timeout(600)
    # cash sale
    pg.evaluate("location.hash='pos'"); pg.wait_for_timeout(600)
    pg.fill("input.in >> nth=0","كاليروي"); pg.wait_for_timeout(300); pg.click(".prod >> nth=0"); pg.fill(".qty input","2")
    pg.click("#cart >> text=إتمام البيع"); pg.wait_for_timeout(600); pg.click(".modal button:text-is('تم')")
    # debt sale of glucophage to abu mohammad -> refill resets
    pg.fill("input.in >> nth=0","ديابو روي"); pg.wait_for_timeout(300); pg.click(".prod >> nth=0")
    pg.locator("#cart select").nth(0).select_option(label="أبو محمد"); pg.locator("#cart select").nth(1).select_option("debt")
    pg.click("#cart >> text=إتمام البيع"); pg.wait_for_timeout(600); pg.click(".modal button:text-is('تم')")
    pg.evaluate("location.hash='cash'"); pg.wait_for_timeout(1000)
    pg.screenshot(path="/home/claude/shots/dbg-cash.jpg",type="jpeg",quality=60)
    pg.click("text=مصروف من الصندوق", timeout=5000); pg.fill(".modal input.in >> nth=0","50"); pg.click(".modal >> text=مواصلات"); pg.click(".modal >> text=سجّل"); pg.wait_for_timeout(600)
    pg.screenshot(path="/home/claude/shots/v3-cash.jpg",type="jpeg",quality=70)
    print(pg.locator("table.tbl").first.inner_text())
    pg.click("text=إغلاق الصندوق >> nth=-1"); pg.wait_for_timeout(300)
    pg.fill(".modal input.in","1080"); pg.wait_for_timeout(300)
    print("alert:", pg.locator(".modal .alert").inner_text())
    pg.click(".modal >> text=أغلق وطبّع التقرير"); pg.wait_for_timeout(800)
    pg.screenshot(path="/home/claude/shots/v3-report.jpg",type="jpeg",quality=70)
    pg.click(".modal button:text-is('تم')"); pg.wait_for_timeout(300)
    pg.evaluate("location.hash='customers'"); pg.wait_for_timeout(500); pg.click("text=تذكير الأدوية المزمنة"); pg.wait_for_timeout(500)
    pg.screenshot(path="/home/claude/shots/v3-refills.jpg",type="jpeg",quality=70)
    print("refills:", pg.locator(".cart-line b").all_inner_texts())
    print("wa:", pg.locator("a.btn.pri").first.get_attribute("href")[:200])
    pg.click("text=اقترح من سجل المشتريات"); pg.wait_for_timeout(800); print("suggest:", pg.locator(".modal").inner_text()[:200])
    b.close()
print(errs)
