from playwright.sync_api import sync_playwright
def close_tours(pg):
    """First run shows the full tour, then the notes tour, sometimes "what's new": close them all."""
    for _ in range(8):
        pg.wait_for_timeout(700)
        b = pg.locator(".tour button:has-text('إنهاء الجولة'), .tour button:has-text('خلصنا'), .tour button:has-text('تمام')")
        if not b.count(): break
        b.first.click()

import os
# SYNC_URL / SYNC_KEY: test the PocketBase server (default) or the cloud database (`npx wrangler dev`, key ≥ 16 chars)
URL=os.environ.get("SYNC_URL", "http://127.0.0.1:8090/")
KEY=os.environ.get("SYNC_KEY", "test123")
READ = """async (store) => new Promise((res, rej) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const db = r.result; const tx = db.transaction(store); const q = tx.objectStore(store).getAll(); q.onsuccess = () => res(q.result); q.onerror = rej; }; r.onerror = rej; })"""
errs=[]

# Basel (v0.21.1): AI and sync/server settings are for the admin only. Tests act as Basel: the owner made into an admin.
MAKE_ADMIN = """() => new Promise((res) => { const r = indexedDB.open('pharmacy'); r.onsuccess = () => { const t = r.result.transaction('users', 'readwrite'); const s = t.objectStore('users'); s.getAll().onsuccess = (e) => { for (const u of e.target.result) if (u.role === 'owner') { u.role = 'admin'; s.put(u); } }; t.oncomplete = () => res(true); }; })"""
def make_admin(pg):
    pg.evaluate(MAKE_ADMIN); pg.reload(); pg.wait_for_timeout(3500)

def setup(pg, name, sample, prefix):
    pg.goto(URL); pg.wait_for_timeout(1200)
    ins = pg.locator("input.in")
    ins.nth(0).fill(name); ins.nth(1).fill("1234"); ins.nth(2).fill("1234")
    if sample: pg.check("input[type=checkbox]")
    pg.click("button.btn.pri"); pg.wait_for_timeout(1500); close_tours(pg); pg.wait_for_timeout(300)
    make_admin(pg); close_tours(pg)
    pg.evaluate("location.hash='settings'"); pg.wait_for_timeout(700); pg.click('.page-tabs [data-tab="devices"]'); pg.wait_for_timeout(300)
    if not pg.locator("input[placeholder='http://192.168.1.10:8090']").is_visible(): pg.click("summary:has-text('PocketBase')")  # folded where the cloud is available
    pg.fill("input[placeholder='http://192.168.1.10:8090']", URL.rstrip('/'))
    sec = pg.locator("section", has_text="المزامنة بين الأجهزة")
    sec.locator("input[type=password]").fill(KEY)
    sec.locator("input[placeholder='A']").fill(prefix)
    sec.locator("input[type=checkbox]").check()
    sec.locator("text=جرّب الاتصال").click(); pg.wait_for_timeout(1500)
    print(name, "test:", sec.locator(".small").first.inner_text()[:80])
    sec.locator("text=احفظ وشغّل").click(); pg.wait_for_timeout(5000)

def sell(pg, item, qty, customer):
    pg.evaluate("location.hash='pos'"); pg.wait_for_timeout(700)
    pg.fill("input.in >> nth=0", item); pg.wait_for_timeout(300)
    pg.click(".prod >> nth=0"); pg.wait_for_timeout(200)
    pg.fill(".qty input", str(qty))
    cart = pg.locator("#cart")
    cart.locator("select").nth(0).select_option(label=customer)
    cart.locator('[data-pay="debt"]').click()
    cart.locator("text=إتمام البيع").click(); pg.wait_for_timeout(800)
    no = pg.locator(".modal h2").inner_text()
    pg.click(".modal >> text=تم"); return no

def snapshot(pg):
    items = pg.evaluate(READ, "items"); batches = pg.evaluate(READ, "batches"); custs = pg.evaluate(READ, "customers"); users = pg.evaluate(READ, "users"); sales = pg.evaluate(READ, "sales")
    pan = [i for i in items if i['name']=='سيناروي'][0]
    st = sum(b['qty'] for b in batches if b['itemId']==pan['id'])
    abu = [c for c in custs if c['name']=='أبو محمد']
    return dict(items=len(items), panadol=st, abu=abu[0]['balance'] if abu else None, customers=len(custs), users=len(users), sales=len(sales))

with sync_playwright() as p:
    b = p.chromium.launch()
    A = b.new_context(viewport={'width':1366,'height':900}).new_page(); B = b.new_context(viewport={'width':1366,'height':900}).new_page()
    for pg in (A,B): pg.on("pageerror", lambda e: errs.append(str(e)))
    setup(A, "يمام", True, "A")
    print("A after setup", snapshot(A))
    setup(B, "مؤقت", False, "B")
    B.wait_for_timeout(3000)
    print("B after setup", snapshot(B))
    # concurrent sales without syncing in between
    print("A sold", sell(A, "سيناروي", 2, "أبو محمد"))
    print("B sold", sell(B, "سيناروي", 3, "أبو محمد"))
    print("A local", snapshot(A)); print("B local", snapshot(B))
    A.on("response", lambda r: print("A>", r.status, [(i['table'], i['updated'], (i['data'] or {}).get('no')) for i in r.json()['items']][:6]) if '/api/' in r.url and r.request.method=='GET' else None)
    for _ in range(2):
        for pg in (A,B):
            pg.evaluate("location.hash='settings'"); pg.wait_for_timeout(400); pg.click('.page-tabs [data-tab="devices"]'); pg.wait_for_timeout(300)
            pg.locator("text=زامن هلق").click(); pg.wait_for_timeout(2500)
    print("A since", [x for x in A.evaluate(READ,"settings") if x['key']=='syncSince'], "B since", [x for x in B.evaluate(READ,"settings") if x['key']=='syncSince'])
    print("A synced", snapshot(A)); print("B synced", snapshot(B))
    # delete propagation
    A.evaluate("location.hash='customers'"); A.wait_for_timeout(500)
    A.click("text=أم أحمد"); A.wait_for_timeout(300)
    A.once("dialog", lambda d: d.accept()); A.click(".modal button.btn.danger:text-is('حذف') >> nth=-1"); A.wait_for_timeout(500)
    for pg in (A,B,A,B):
        pg.evaluate("location.hash='settings'"); pg.wait_for_timeout(400); pg.click('.page-tabs [data-tab="devices"]'); pg.wait_for_timeout(300); pg.locator("text=زامن هلق").click(); pg.wait_for_timeout(2500)
    A.evaluate("location.hash='settings'"); A.wait_for_timeout(500); A.click('.page-tabs [data-tab="devices"]'); A.wait_for_timeout(300)
    print("A sync box:", A.locator("section", has_text="المزامنة بين الأجهزة").locator(".alert").all_inner_texts())
    print("B sync box:", B.locator("section", has_text="المزامنة بين الأجهزة").locator(".alert").all_inner_texts())
    print("after delete A", snapshot(A)["customers"], "B", snapshot(B)["customers"])
    B.evaluate("location.hash='pos'"); B.wait_for_timeout(500); B.click('.page-tabs [data-tab="invoices"]'); B.wait_for_timeout(500)
    B.screenshot(path="/home/claude/shots/sync-B-history.jpg", type="jpeg", quality=70)
    A.evaluate("location.hash='home'"); A.wait_for_timeout(800); A.screenshot(path="/home/claude/shots/sync-A-home.jpg", type="jpeg", quality=70)
    b.close()
print("errors", errs[:5])
