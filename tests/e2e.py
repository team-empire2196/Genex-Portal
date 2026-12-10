"""End-to-end test in headless Chromium against backend/dev_server.js.
Run with env: GX_ADMIN_USER GX_ADMIN_PASS GX_TL_PASS   ->  python3 tests/e2e.py"""
import subprocess, time, json, sys, os
from playwright.sync_api import sync_playwright
AU, AP, TP = os.environ["GX_ADMIN_USER"], os.environ["GX_ADMIN_PASS"], os.environ["GX_TL_PASS"]
srv = subprocess.Popen(["node", "backend/dev_server.js"], env={"PORT": "8099", "ADMIN_KEY": "k123", "TL_KEY": "t456", "PATH": "/usr/bin:/usr/local/bin:/bin"}); time.sleep(1.2)
B = "http://localhost:8099"; errs = []; res = []
def ok(name, cond, extra=""): res.append((name, bool(cond))); print(("PASS " if cond else "FAIL ") + name, extra)
summ = json.load(open("data/summary.json")); teams = summ["teams"]
tl = next(t for t in teams if t["eid"]); tl2 = next(t for t in teams if t["eid"] and t["id"] != tl["id"])
mine = next(a for a in summ["agents"] if a["tl"] == tl["id"]); foreign = next(a for a in summ["agents"] if a["tl"] == tl2["id"])
def new(p, w=390, h=800):
    pg = p.chromium.launch().new_context(viewport={"width": w, "height": h}).new_page()
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: m.type == "error" and "logo" not in m.text.lower() and "Failed to load resource" not in m.text and errs.append(m.text)); return pg
def login(pg, u, pw, wait=".card"):
    pg.goto(B + "/?fast=1"); pg.fill("#lu", u); pg.fill("#lp", pw); pg.click("#loginForm button.gold"); pg.wait_for_selector("#wEnter", state="visible"); pg.click("#wSkip"); pg.wait_for_selector(wait)
def overflow(pg): return pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
def seed(pg, kind, row): return pg.evaluate("([u,b]) => fetch(u,{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify(b)}).then(r=>r.json())", [B + "/api", {"action": "add", "kind": kind, "row": row}])
with sync_playwright() as p:
    pg = new(p); pg.goto(B + "/?fast=1")
    pg.fill("#lu", AU); pg.fill("#lp", "wrong"); pg.click("#loginForm button.gold"); pg.wait_for_timeout(400); ok("wrong admin password refused", "Wrong" in pg.inner_text("#lerr"))
    pg.fill("#lu", tl["eid"]); pg.fill("#lp", "wrong"); pg.click("#loginForm button.gold"); pg.wait_for_timeout(400); ok("wrong TL password refused", "Wrong" in pg.inner_text("#lerr"))
    pg.fill("#lu", "genex.anyagent"); pg.fill("#lp", TP); pg.click("#loginForm button.gold"); pg.wait_for_timeout(400); ok("agent login no longer possible", "Wrong" in pg.inner_text("#lerr"))
    login(pg, AU.upper(), AP); n = pg.locator(".card").count(); ok("admin overview KPI cards", n >= 10, n); ok("admin overview no overflow", overflow(pg))
    ok("admin bottom nav", pg.locator("#bottomNav a").count() == 5)
    pg.locator(".card").nth(1).click(); pg.wait_for_selector("#mt tbody tr"); ok("admin card -> TL table", pg.locator("#mt tbody tr").count() >= 5)
    with pg.expect_download() as d: pg.click("[data-csv=mt]")
    ok("CSV export", d.value.suggested_filename == "mt.csv")
    pg.locator("#mt tbody a").first.click(); pg.wait_for_selector("#ag tbody tr"); ok("admin team page breadcrumb", "Genex Infosys" in pg.inner_text("#crumbs"))
    pg.locator("#ag tbody a").first.click(); pg.wait_for_selector(".phead"); ok("admin agent page (3 crumbs)", pg.locator("#crumbs a").count() == 2)
    pg.locator(".card", has_text="KPI breakdown").click(); pg.wait_for_selector("table tbody tr"); ok("KPI breakdown", pg.locator("table tbody tr").count() >= 9)
    pg.goto(B + "/?fast=1#v=home&g=ojt&s=ALL"); pg.wait_for_selector(".card"); ok("OJT group", pg.locator(".chip[data-g=ojt].on").count() == 1 and pg.locator(".card").count() >= 8)
    # ---- team leader ----
    t = new(p); login(t, tl["eid"], TP, ".phead, #ag")
    t.wait_for_selector("#ag tbody tr"); ok("TL lands on own team page", tl["name"] in t.inner_text("h2.pt")); ok("TL nav = 4 items (no Overview/Settings)", t.locator("#bottomNav a").count() == 4 and "Overview" not in t.inner_text("#bottomNav") and "Settings" not in t.inner_text("#bottomNav"))
    ok("TL crumbs start at own team", t.inner_text("#crumbs").strip() == tl["name"], t.inner_text("#crumbs")); ok("TL page no overflow", overflow(t))
    ok("TL sees only own agents", t.locator("#ag tbody tr").count() == len([a for a in summ["agents"] if a["tl"] == tl["id"] and a["group"] == "agent"]))
    for h, name in [("#v=home", "overview"), ("#v=team&tl=" + tl2["id"], "other team"), ("#v=person&a=" + foreign["key"], "other team's agent"), ("#v=metric&k=ce&s=ALL&g=agent", "site-wide metric table"), ("#v=metric&k=ce&tl=" + tl2["id"], "other team's metric"), ("#v=settings", "settings"), ("#v=require", "agent forms")]:
        t.goto(B + "/?fast=1" + h); t.wait_for_selector("#ag tbody tr"); ok(f"TL cannot open {name}", tl["name"] in t.inner_text("h2.pt"))
    t.goto(B + "/?fast=1#v=person&a=" + mine["key"]); t.wait_for_selector(".phead"); ok("TL opens own agent", mine["name"] in t.inner_text(".phead")); ok("TL agent crumbs = team > agent", t.locator("#crumbs a").count() == 1)
    t.locator(".card").first.click(); t.wait_for_selector("h2.pt"); ok("TL agent metric detail", "Target" in t.inner_text("main"))
    t.click("#searchBtn"); t.fill("#searchIn", foreign["name"][:6]); t.wait_for_timeout(500); ok("TL search hides other teams", all(foreign["name"] != x for x in t.locator(".sres span:first-child").all_inner_texts()))
    t.goto(B + "/?fast=1#v=team&tl=" + tl["id"]); t.wait_for_selector("#ag"); t.locator(".card").nth(2).click(); t.wait_for_selector("#mt tbody tr"); ok("TL card -> own agents table", "Agent" in t.inner_text("#mt thead"))
    # shared storage as TL (key tiers)
    for who, row in [(tl, tl["name"]), (tl2, tl2["name"])]: seed(t, "cb", {"eid": "1", "name": "A", "tl": who["name"], "site": "CTG", "type": "24 Hours Callback", "customerNumber": "017" + who["eid"][-8:], "issue": "issue of " + who["name"], "dueAt": "2026-12-10T10:00"})
    t.evaluate("localStorage.setItem('gx_backend','%s/api')" % B); t.goto(B + "/?fast=1#v=callback"); t.wait_for_selector("#savekey"); ok("TL asked for access key", True)
    t.fill("#tlkey", "t456"); t.click("#savekey"); t.wait_for_selector("#cblist .panel"); txt = t.inner_text("#cblist"); ok("TL sees own team's callbacks only", tl["name"] in txt and tl2["name"] not in txt)
    t.click("[data-id]"); t.wait_for_timeout(500); ok("TL can Done-Delete own team's callback", "No pending" in t.inner_text("#cblist"))
    t.goto(B + "/?fast=1#v=requests"); t.wait_for_selector("#rob .panel"); ok("TL requests page (own team)", "not yet" in t.inner_text("#rob"))
    t.goto(B + "/?fast=1#v=observe"); t.wait_for_selector("#cov"); t.click("#cov"); t.wait_for_selector("#covt table"); ok("TL observation coverage = own team only", tl["name"] in t.inner_text("#covt") and tl2["name"] not in t.inner_text("#covt"))
    # admin forms/settings
    pg.goto(B + "/?fast=1#v=settings"); pg.wait_for_selector("#burl"); pg.fill("#burl", B + "/api"); pg.fill("#bkey", "k123"); pg.click("#btest"); pg.wait_for_function("document.querySelector('#bres').textContent.includes('accepted')"); ok("admin: backend test connection", True)
    pg.evaluate("localStorage.setItem('gx_backend','%s/api')" % B); pg.goto(B + "/?fast=1#v=callback"); pg.wait_for_selector("#cblist .panel"); ok("admin sees all teams' callbacks", tl2["name"] in pg.inner_text("#cblist"))
    pg.click("#themeBtn"); ok("light theme toggle", pg.evaluate("document.body.classList.contains('theme-light')"))
    d = new(p, 1280, 800); login(d, AU, AP); ok("desktop overview", d.locator(".card").count() >= 10)
ok("zero JS errors", not errs, errs[:3])
srv.terminate(); f = [n for n, c in res if not c]; print(f"\n{len(res)-len(f)}/{len(res)} passed"); sys.exit(1 if f else 0)
