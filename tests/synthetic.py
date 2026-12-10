"""Large synthetic dataset (40 team leaders, 1,500 agents, 2 sites): shard sizes + browser load times.  Run: python3 tests/synthetic.py"""
import os, json, glob, os, random, shutil, subprocess, sys, time, gzip, importlib.util
from collections import defaultdict
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); T = "/tmp/synth"
spec = importlib.util.spec_from_file_location("bd", R + "/scripts/build_data.py"); bd = importlib.util.module_from_spec(spec); spec.loader.exec_module(bd)
shutil.rmtree(T, ignore_errors=True); os.makedirs(T + "/data/tl"); os.makedirs(T + "/data/agent")
for f in os.listdir(R):
    if f.endswith((".html", ".js", ".css", ".json", ".svg", ".png", ".webmanifest")): shutil.copy(R + "/" + f, T)
shutil.copytree(R + "/config", T + "/config")
base = [json.load(open(f)) for f in glob.glob(R + "/data/agent/*.json") if json.load(open(f))["group"] == "agent"]
random.seed(1); allag = []; 
for i in range(1500):
    b = json.loads(json.dumps(random.choice(base))); b["eid"] = str(9000000 + i); b["key"] = b["eid"]; b["genex"] = f"genex.syn{i}"; b["name"] = f"Synthetic Agent {i}"
    b["site"] = "CTG" if i % 2 else "DHK"; t = i % 40; b["tl_id"] = f'{b["site"].lower()}-tl{t}-{b["site"]}'; b["tl_name"] = f"TL {t} {b['site']}"
    for m in b["metrics"].values():
        if isinstance(m.get("value"), float) and m.get("unit") == "pct": m["value"] = max(0, min(1, m["value"] + random.uniform(-.05, .05)))
    allag.append(b)
tls = defaultdict(list)
for x in allag: tls[x["tl_id"]].append(x)
W = lambda p, o: open(T + "/data/" + p, "w").write(json.dumps(o, separators=(",", ":")))
teams = []
for tid, g in tls.items(): teams.append(dict(id=tid, name=g[0]["tl_name"], site=g[0]["site"], total=len(g), by_group={"agent": bd.agg(g)}, own_kpi=None)); W(f"tl/{tid}.json", dict(id=tid, name=g[0]["tl_name"], site=g[0]["site"], month="2026-11", own_kpi=None, agents=g))
for x in allag: W(f"agent/{x['key']}.json", x)
office = {"ALL": {"agent": bd.agg(allag)}}
for s in ("CTG", "DHK"): office[s] = {"agent": bd.agg([x for x in allag if x["site"] == s])}
light = [dict(key=x["key"], eid=x["eid"], name=x["name"], genex=x["genex"], tl=x["tl_id"], site=x["site"], group="agent", skill=x["skill"], status=x["status"], qualification=x["qualification"], pct=x["pct"], grade=x["grade"], rank=x["rank"]) for x in allag]
W("summary.json", dict(month="2026-11", stamp="synth", generated="synthetic", sites=["CTG", "DHK"], office=office, max_scores={}, teams=teams, agents=light, notes=[]))
gz = lambda p: len(gzip.compress(open(T + "/data/" + p, "rb").read())) / 1024
print(f"summary.json {gz('summary.json'):.1f} KB gz (budget 300) | biggest TL shard {max(gz('tl/'+f) for f in os.listdir(T+'/data/tl')):.1f} KB (500) | biggest agent shard {max(gz('agent/'+f) for f in os.listdir(T+'/data/agent')):.2f} KB (150) | files {1+len(tls)+len(allag)}")
shutil.copytree(R + "/backend", T + "/backend")
srv = subprocess.Popen(["node", "backend/dev_server.js"], cwd=T, env={"PORT": "8098", "PATH": "/usr/bin:/usr/local/bin:/bin"}); time.sleep(1)
from playwright.sync_api import sync_playwright
errs = []
with sync_playwright() as p:
    ctx = p.chromium.launch().new_context(viewport={"width": 390, "height": 800}); pg = ctx.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)))
    t0 = time.time(); pg.goto("http://localhost:8098/?fast=1"); pg.wait_for_selector("#lu"); t1 = time.time() - t0
    pg.fill("#lu", os.environ["GX_ADMIN_USER"]); pg.fill("#lp", os.environ["GX_ADMIN_PASS"]); pg.click("#loginForm button.gold"); pg.wait_for_selector("#wSkip", state="visible"); pg.click("#wSkip")
    t0 = time.time(); pg.wait_for_selector(".card"); t2 = time.time() - t0
    t0 = time.time(); pg.goto("http://localhost:8098/?fast=1#v=metric&k=ce&g=agent&s=ALL"); pg.wait_for_selector("#mt tbody tr"); t3 = time.time() - t0
    rows = pg.locator("#mt tbody tr").count()
    tl = teams[0]["id"]; t0 = time.time(); pg.goto(f"http://localhost:8098/?fast=1#v=team&tl={tl}&g=agent"); pg.wait_for_selector("#ag tbody tr"); t4 = time.time() - t0
    t0 = time.time(); pg.goto(f"http://localhost:8098/?fast=1#v=person&a={allag[0]['key']}"); pg.wait_for_selector(".phead"); t5 = time.time() - t0
    pg.click("#searchBtn"); pg.fill("#searchIn", "Synthetic Agent 12"); pg.wait_for_selector(".sres")
    ov = pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
print(f"login page ready {t1:.2f}s | login->overview cards {t2:.2f}s | TL table ({rows} rows, 40 TLs) {t3:.2f}s | team page {t4:.2f}s | agent page {t5:.2f}s | search ok | no overflow {ov} | JS errors {errs}")
srv.terminate(); sys.exit(0 if not errs and ov and max(t1, t2, t3, t4, t5) < 2 else 1)
