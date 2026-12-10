#!/usr/bin/env python3
"""Excel -> sharded JSON (summary / tl / agent) + verification report.
Usage: python3 scripts/build_data.py KPI.xlsx [--out public/data] [--password XXXX]"""
import sys, os, re, json, gzip, io, datetime as dt, argparse, statistics
from collections import Counter, defaultdict
from openpyxl import load_workbook
from openpyxl.utils import range_boundaries, coordinate_to_tuple

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CFG = json.load(open(os.path.join(ROOT, "config/kpi_config.json")))
ALI = json.load(open(os.path.join(ROOT, "config/tl_aliases.json")))["aliases"]
TLID = json.load(open(os.path.join(ROOT, "config/tl_ids.json")))["extra"]   # EID -> team leader name, for TLs missing in the TL_ KPI sheet
TL_NAMES = ("team leader", "tl name", "tl")

class MissingColumn(Exception): pass

def norm(s): return re.sub(r"\s+", " ", re.sub(r"[.\u00a0]", " ", str(s or ""))).strip().lower()
def slug(s): return re.sub(r"[^a-z0-9]+", "-", norm(s)).strip("-")
def clean(v):
    if v is None: return None
    if isinstance(v, str):
        v = v.strip()
        return None if v in ("", "NA", "#N/A", "-") else v
    if isinstance(v, dt.timedelta): return round(v.total_seconds() / 3600, 4)   # hours
    if isinstance(v, (dt.datetime, dt.date)): return v.strftime("%Y-%m-%d")
    if isinstance(v, float): return round(v, 6)
    return v
def num(v): return v if isinstance(v, (int, float)) and not isinstance(v, bool) else None

def find_sheet(wb, names):
    low = {norm(n): n for n in wb.sheetnames}
    for n in names:
        if norm(n) in low: return wb[low[norm(n)]]
    raise MissingColumn(f"Sheet not found: {names}. Sheets in file: {wb.sheetnames}")

def read_table(ws):
    rows = list(ws.iter_rows(min_row=1, max_row=min(ws.max_row or 400, 400), values_only=True)) if ws.max_row and ws.max_row < 5000 else \
           list(ws.iter_rows(min_row=1, max_row=400, values_only=True))
    hdr = next((i for i, r in enumerate(rows[:20]) if r and "id" in [norm(c) for c in r] and "name" in [norm(c) for c in r]), None)
    if hdr is None: raise MissingColumn(f"Sheet '{ws.title}': header row with ID and Name not found")
    group, cur, cols = rows[hdr - 1], None, []
    for c, h in enumerate(rows[hdr]):
        if hdr and group[c] not in (None, ""): cur = str(group[c]).strip()
        cols.append((cur or "", str(h).strip() if h is not None else ""))
    allrows = list(ws.iter_rows(min_row=hdr + 2, values_only=True))
    return rows[:hdr], hdr + 1, cols, allrows

def find(cols, header, group=None, nth=0, req=True):
    hits = [i for i, (g, h) in enumerate(cols) if norm(h) == norm(header) and (group is None or norm(group) in norm(g))]
    if len(hits) > nth: return hits[nth]
    if req: raise MissingColumn(f"Missing column '{header}'" + (f" under '{group}'" if group else ""))
    return None

def cell(ws, addr):
    r, c = coordinate_to_tuple(addr); return ws.cell(r, c).value
def rng(ws, a):
    c1, r1, c2, r2 = range_boundaries(a); return [ws.cell(r, c1).value for r in range(r1, r2 + 1)]

def canon_tl(name):
    n = norm(name); n = ALI.get(n, n)
    return n

# ---------- metric definitions for the agent sheet ----------
# (id, label, group, value header, target header, score header, unit, lower_is_better)
AGENT_METRICS = [
 ("ce","Critical Error (CE)","Critical error","CE","Target","KPI Score","pct",True),
 ("fcr","FCR Accuracy","FCR Accuracy","Score","Target","KPI Score","pct",False),
 ("complaint","Valid Complaint (Customer Service)","Valid Complaint","Score","Target","KPI Score","count",True),
 ("adherence","Schedule Adherence","Schedule Adherence","Schedule Adherence","Target","KPI Score","pct",False),
 ("login","Login Hour Compliance","Login Hour","Achievement","Target Hour","KPI Score","pct",False),
 ("aht","AHT","AHT","AHT",None,"KPI Score","sec",True),
 ("empathy","Empathy","Empathy","Empathy",None,"KPI Score","pct",False),
 ("csat","CSAT","CSAT","CSAT",None,"KPI Score","pct",False),
 ("break","Break Time","Break Time","Break",None,"KPI Score","ratio",True),
]
BONUS = [("escalation","Complaint Escalation Accuracy","Complain escalation Accuracy"),
         ("dkb","DKB Attendance","DKB Attendance"), ("quiz","Quiz Score","Quiz Scores")]

def rescore(kind, skill, v, slab_vals):
    s = slab_vals[kind]; th = s[("mass" if norm(skill) == "mass" else "premium")]; sc = s["score"]
    if v is None:
        # Excel quirk in the user's sheet: CSAT = "NA" (text) satisfies ">= target", so it earns FULL marks; all other NA earn 0
        return sc[0] if kind == "csat" else sc[-1]
    ok = (lambda x, t: x <= t) if s["dir"] == "low" else (lambda x, t: x >= t)
    for t, p in zip(th, sc):
        if t is not None and ok(v, t): return p
    return sc[-1]

def status_of(score, mx):
    if score is None or mx in (None, 0): return "na"
    return "good" if score >= mx - 1e-9 else ("bad" if score <= 1e-9 else "mid")

def build_agent_sheet(wb, ws_slab, report):
    ws = find_sheet(wb, CFG["sheets"]["agent"])
    top, hrow, cols, rows = read_table(ws)
    C = lambda *a, **k: find(cols, *a, **k)
    ix = {k: C(k2) for k, k2 in [("id","ID"),("name","Name"),("genex","Genex ID"),("status","Status"),("skill","Agent-Skill"),
          ("doj","DOJ"),("till","Till Date"),("tenure","Tenure"),("qual","Qualification"),("roster","Lock Roster"),
          ("present","Present"),("target95","Target/95%"),("ach","Achievement"),("ntr","NTR days"),
          ("achievable","Achievable"),("total_scorable","Total Scorable"),("total_score","Total Score"),("final","Final Score"),
          ("pct","% Age"),("rank","Rank"),("cat","Category"),("lag","Lag Hour"),("perf","Performance Achievement")]}
    tl_col = next((i for i, (g, h) in enumerate(cols) if norm(h) in TL_NAMES), None)
    if tl_col is None: raise MissingColumn("Missing team-leader column (Team Leader / TL Name / TL)")
    ix["tl"] = tl_col
    site_col = find(cols, "Site", req=False)
    mcols = {}
    for mid, lab, grp, vh, th, sh, unit, low in AGENT_METRICS:
        mcols[mid] = dict(v=C(vh, grp), t=(C(th, grp) if th else None), s=C(sh, grp))
    mcols["login"]["ready"] = C("Ready Hour", "Login Hour")
    for bid, lab, vh in BONUS: mcols[bid] = dict(v=C(vh), s=C(vh) + 1)
    # slab
    slab_vals = {}
    for k, s in CFG["slabs"].items():
        slab_vals[k] = {"dir": s["dir"], "mass": rng(ws_slab, s["mass"]), "premium": rng(ws_slab, s["premium"]), "score": rng(ws_slab, s["score"])}
    maxs = {k: cell(ws_slab, a) for k, a in CFG["max_score_cells"].items()}
    grades = {g: cell(ws_slab, a) for g, a in CFG["grade_cells"].items()}
    agents = []
    for r in rows:
        if not isinstance(r[ix["id"]], (int, float)): continue
        g = lambda k: clean(r[ix[k]])
        a = dict(eid=str(int(r[ix["id"]])), name=g("name"), genex=g("genex"), tl_raw=g("tl"), group="agent", status=g("status"), site=(clean(r[site_col]) if site_col is not None else None) or CFG["site"],
                 skill=g("skill"), doj=g("doj"), tenure_days=g("tenure"), qualification=g("qual"))
        a["att"] = dict(roster=g("roster"), present=g("present"), target95=g("target95"), achievement=g("ach"), ntr_days=g("ntr"))
        m = {}; skill_ = a["skill"]
        for mid, lab, grp, vh, th, sh, unit, low in AGENT_METRICS:
            mc = mcols[mid]
            m[mid] = dict(label=lab, unit=unit, lower_better=low, value=clean(r[mc["v"]]), target=clean(r[mc["t"]]) if mc["t"] is not None else None,
                          score=num(r[mc["s"]]), max=maxs[mid])
            if mid == "login": m[mid]["target_hours"] = clean(r[mc["t"]]); m[mid]["ready_hours"] = clean(r[mc["ready"]]); m[mid]["target"] = 1
            if m[mid]["target"] is None and mid in slab_vals and mid != "break":
                m[mid]["target"] = slab_vals[mid]["mass" if norm(skill_) == "mass" else "premium"][0]   # best slab step
            m[mid]["status"] = status_of(m[mid]["score"], m[mid]["max"])
        for bid, lab, vh in BONUS:
            mc = mcols[bid]; m[bid] = dict(label=lab, unit="pct", bonus=True, value=clean(r[mc["v"]]), score=num(r[mc["s"]]))
        a["metrics"] = m
        a["final_score"] = num(clean(r[ix["final"]])); a["total_scorable"] = num(clean(r[ix["total_scorable"]]))
        a["total_score"] = num(clean(r[ix["total_score"]])); a["achievable_bonus"] = num(clean(r[ix["achievable"]]))
        a["pct"] = num(clean(r[ix["pct"]])); a["rank"] = clean(r[ix["rank"]]); a["grade"] = clean(r[ix["cat"]])
        lag = clean(r[ix["lag"]]); a["lag_hours"] = lag if isinstance(lag, (int, float)) else (0 if lag == "No Lag" else None)
        a["till"] = g("till")
        agents.append(a)
    return agents, slab_vals, maxs, grades

def build_ojt(wb):
    ws = find_sheet(wb, CFG["sheets"]["ojt"])
    top, hrow, cols, rows = read_table(ws)
    C = lambda *a, **k: find(cols, *a, **k)
    tl_col = next((i for i, (g, h) in enumerate(cols) if norm(h) in TL_NAMES), None)
    if tl_col is None: raise MissingColumn("OJT: missing team-leader column")
    spec = [("ce","Critical Error (CE)","Critical error","CE","pct"),("complaint","Valid Complaint","Valid Complaint","CMP CE","count"),
            ("empathy","Empathy","Empathy","Empathy","pct"),("rtc","RTC / FCR Accuracy","FCR Accuracy","RTC","pct"),
            ("escalation","Complaint Escalation Accuracy","Complain Escalation","CMP Escalation","pct"),
            ("adherence","Schedule Adherence","Schedule Adherance","Adherence","pct"),("login","Login Hour Compliance","Login Hour","Achievement","pct"),
            ("aht","AHT","AHT","AHT","sec")]
    site_col = find(cols, "Site", req=False)
    mc = {k: dict(v=C(vh, grp), t=C("Target", grp, req=False) if k != "login" else C("Target Hour", grp), s=C("KPI Score", grp)) for k, lab, grp, vh, u in spec}
    ix = {k: C(h) for k, h in [("id","ID"),("name","Name"),("genex","Genex ID"),("status","Status"),("skill","Agent-Skill"),("process","Process"),
          ("doj","DOJ"),("tenure","Tenure"),("qual","Qualification"),("roster","Roster"),("present","Present"),("target95","Target/95%"),
          ("ntr","NTR"),("ach","Achievement"),("tscore","Total Scorable"),("score","Total Score"),("pct","% Age"),("rank","Rank"),("cat","Category"),("lag","Lag Hour")]}
    ix["ach"] = C("Achievement", "Attendance")
    out = []
    for r in rows:
        if not isinstance(r[ix["id"]], (int, float)): continue
        g = lambda k: clean(r[ix[k]])
        a = dict(eid=str(int(r[ix["id"]])), name=g("name"), genex=g("genex"), tl_raw=clean(r[tl_col]), group="ojt", status=g("status"), site=(clean(r[site_col]) if site_col is not None else None) or CFG["site"],
                 skill=g("skill"), process=g("process"), doj=g("doj"), tenure_days=g("tenure"), qualification=g("qual"))
        a["att"] = dict(roster=g("roster"), present=g("present"), target95=g("target95"), achievement=g("ach"), ntr_days=g("ntr"))
        m = {}
        for k, lab, grp, vh, u in spec:
            c = mc[k]; sc = num(r[c["s"]])
            m[k] = dict(label=lab, unit=u, value=clean(r[c["v"]]), target=clean(r[c["t"]]) if c["t"] is not None else None, score=sc, max=CFG["ojt_max_scores"].get(k))
            m[k]["status"] = status_of(sc, m[k]["max"])
        a["metrics"] = m
        a["total_scorable"] = num(g("tscore")); a["total_score"] = num(g("score")); a["final_score"] = a["total_score"]
        a["pct"] = num(g("pct")); a["rank"] = g("rank"); a["grade"] = g("cat")
        lag = g("lag"); a["lag_hours"] = lag if isinstance(lag, (int, float)) else (0 if lag == "No Lag" else None)
        a["till"] = g("tenure") and clean(r[find(cols, "Till Date")])
        out.append(a)
    # OJT max score per KPI column: highest score seen in sheet's slab block (row 2 of the slab) -> read from top rows
    return out

def build_tl_sheet(wb):
    ws = find_sheet(wb, CFG["sheets"]["tl"])
    top, hrow, cols, rows = read_table(ws)
    res = []
    for r in rows:
        if not isinstance(r[0], (int, float)): continue
        d = {}
        for i, (g, h) in enumerate(cols):
            v = clean(r[i])
            if v is not None and h: d[f"{g} | {h}" if g else h] = v
        res.append(d)
    return res


def verify_workbook(label, agents, ojt, slab, maxs, grades, rep):
    bad = defaultdict(list); n_q = 0
    for x in agents:
        m = x["metrics"]; skill = x["skill"]
        for k in slab:
            v = m[k]["value"]; v = v if isinstance(v, (int, float)) else None
            exp = rescore(k, skill, v, slab)
            if m[k]["score"] is None or abs(exp - m[k]["score"]) > 1e-6: bad[f"rescore_{k}"].append((x["eid"], v, m[k]["score"], exp))
        if x["status"] == "Inactive" or x["qualification"] != "Qualified": continue
        n_q += 1
        kp = sum((m[z[0]]["score"] or 0) for z in AGENT_METRICS)
        if abs(kp - (x["total_score"] or 0)) > 1e-6: bad["total_score_sum"].append((x["eid"], kp, x["total_score"]))
        if abs(kp + (x["achievable_bonus"] or 0) - (x["final_score"] or 0)) > 1e-6: bad["final_score"].append((x["eid"],))
        if abs(sum(maxs.values()) - (x["total_scorable"] or 0)) > 1e-6: bad["total_scorable"].append((x["eid"],))
        if x["total_scorable"] and abs(x["final_score"] / x["total_scorable"] - x["pct"]) > 1e-6: bad["pct"].append((x["eid"],))
        g = "A" if x["pct"] >= grades["A"] else "B" if x["pct"] >= grades["B"] else "C" if x["pct"] >= grades["C"] else "D"
        if g != x["grade"]: bad["grade"].append((x["eid"], g, x["grade"]))
    rep.append(f"\n[{label}] AGENT KPI sheet: {len(agents)} agents, {n_q} Qualified & active re-calculated from the slab table.")
    rep.append(f"  max score per parameter: {maxs} (sum {sum(maxs.values()):.2f})")
    for k in ["total_score_sum","final_score","total_scorable","pct","grade"]: rep.append(f"  check {k:16s}: mismatches = {len(bad[k])}")
    for k in slab: rep.append(f"  re-score KPI '{k:9s}' for all {len(agents)} agents: mismatches = {len(bad['rescore_'+k])} {bad['rescore_'+k][:3]}")
    ob = sum(1 for x in ojt if x["status"] != "Inactive" and x["total_scorable"] and x["pct"] is not None and x["total_score"] is not None and abs(x["total_score"] / x["total_scorable"] - x["pct"]) > 1e-6)
    osum = sum(CFG["ojt_max_scores"].values()); omis = sum(1 for x in ojt if x["status"] != "Inactive" and x["qualification"] == "Qualified" and abs(osum - (x["total_scorable"] or 0)) > 1e-6)
    ob += omis
    rep.append(f"  OJT KPI sheet: {len(ojt)} agents; %=Total/Scorable mismatches = {ob - omis}; sum of OJT max points {osum} vs sheet Total Scorable mismatches = {omis}")
    csat_na = sum(1 for x in agents if x["metrics"]["csat"]["value"] is None and x["status"] != "Inactive")
    rep.append(f"  FINDING: {csat_na} active agents have CSAT = NA; the sheet gives them FULL CSAT marks (Excel text-vs-number comparison). Followed as-is.")
    return sum(len(v) for v in bad.values()) + ob

def agg(group):
    out = {}
    act = [x for x in group if x["status"] != "Inactive"]
    out["agents_total"] = len(group); out["agents_active"] = len(act)
    out["agents_qualified"] = sum(1 for x in act if x["qualification"] == "Qualified")
    pc = [x["pct"] for x in act if x["pct"] is not None and x["qualification"] == "Qualified"]
    out["final_pct"] = round(statistics.mean(pc), 6) if pc else None; out["final_n"] = len(pc)
    out["grades"] = dict(Counter(x["grade"] for x in act))
    mm = {}
    for k in (set().union(*[set(x["metrics"]) for x in group]) if group else set()):
        vals = [x["metrics"][k] for x in act if isinstance(x["metrics"][k].get("value"), (int, float))]
        sc = [v["score"] for v in vals if v.get("score") is not None]
        mxv = next((v.get("max") for v in vals if v.get("max") is not None), None)
        tg = [v["target"] for v in vals if isinstance(v.get("target"), (int, float))]
        d = dict(n=len(vals), value=round(statistics.mean([v["value"] for v in vals]), 6) if vals else None,
                 score=round(statistics.mean(sc), 6) if sc else None, max=mxv,
                 target=round(statistics.mean(tg), 6) if tg else None, label=group[0]["metrics"][k].get("label"), unit=group[0]["metrics"][k].get("unit"),
                 lower_better=group[0]["metrics"][k].get("lower_better"), bonus=group[0]["metrics"][k].get("bonus", False))
        d["status"] = status_of(d["score"], mxv) if mxv else "na"
        mm[k] = d
    out["metrics"] = mm
    return out

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("xlsx", nargs="+", help="one or more KPI workbooks (e.g. CTG and DHK)")
    ap.add_argument("--out", default=os.path.join(ROOT, "data")); ap.add_argument("--password"); a = ap.parse_args()
    rep = ["VERIFICATION REPORT", "==================="]; allag, tl_own_all, total_bad = [], [], 0
    for path in a.xlsx:
        src = path
        if a.password:
            import msoffcrypto
            buf = io.BytesIO()
            with open(path, "rb") as f:
                of = msoffcrypto.OfficeFile(f); of.load_key(password=a.password); of.decrypt(buf)
            src = buf
        wb = load_workbook(src, data_only=True)
        try:
            ws_slab = find_sheet(wb, [CFG["sheets"]["slab_sheet"]])
            agents, slab, maxs, grades = build_agent_sheet(wb, ws_slab, rep)
            ojt = build_ojt(wb); tl_own = build_tl_sheet(wb)
        except MissingColumn as e:
            print("ERROR in", os.path.basename(path), ":", e); sys.exit(2)
        total_bad += verify_workbook(os.path.basename(path), agents, ojt, slab, maxs, grades, rep)
        allag += agents + ojt; tl_own_all += tl_own
    months = Counter((x["till"] or "")[:7] for x in allag if x.get("till"))
    month = months.most_common(1)[0][0]
    rep.append(f"\nMonth (from 'Till Date'): {dict(months)} -> using {month}" + ("  WARNING: more than one month found" if len(months) > 1 else ""))
    cnt = Counter(x["eid"] for x in allag); dup = {k for k, v in cnt.items() if v > 1}
    rep.append(f"Agents total {len(allag)}; sites {dict(Counter(x['site'] for x in allag))}; EIDs in more than one sheet: {len(dup)}")
    tlname = {}
    for x in allag:
        x["key"] = x["eid"] if x["eid"] not in dup else f'{x["eid"]}-{x["group"]}'
        x["tl_id"] = (slug(x["site"]) + "-" + slug(canon_tl(x["tl_raw"]))).strip("-") or "unassigned"
        tlname.setdefault(x["tl_id"], x["tl_raw"] or "Unassigned")
    sites = sorted({x["site"] for x in allag})
    office = {}
    for sc in ["ALL"] + sites:
        base = [x for x in allag if sc == "ALL" or x["site"] == sc]
        office[sc] = {g: agg([x for x in base if x["group"] == g]) for g in ("agent", "ojt") if any(x["group"] == g for x in base)}
    tls = {}
    for x in allag: tls.setdefault(x["tl_id"], []).append(x)
    own = {}
    for d in tl_own_all:
        nm = next((v for k, v in d.items() if k.endswith("Name")), "")
        own.setdefault(slug(canon_tl(nm)), d)
    tl_list = []
    for tid, grp in sorted(tls.items(), key=lambda kv: (grp_site(kv[1]), tlname[kv[0]])):
        e = dict(id=tid, name=tlname[tid], site=grp[0]["site"], total=len(grp),
                 by_group={g: agg([x for x in grp if x["group"] == g]) for g in ("agent", "ojt") if any(x["group"] == g for x in grp)})
        e["own_kpi"] = own.get(slug(canon_tl(tlname[tid])))
        eid = next((v for k, v in (e["own_kpi"] or {}).items() if k.endswith("| ID")), None) or next((k for k, v in TLID.items() if slug(canon_tl(v)) == slug(canon_tl(tlname[tid]))), None)
        e["eid"] = str(int(eid)) if eid else None; tl_list.append(e)
    rep.append(f"Team leaders: {len(tl_list)} -> " + ", ".join(f'{t["site"]}:{t["name"]}={t["total"]}' for t in tl_list))
    noid = [t["name"] for t in tl_list if not t["eid"]]
    rep.append(f"Team leader login IDs (Employee ID): {len(tl_list) - len(noid)} found; WITHOUT an ID (cannot log in until added to config/tl_ids.json): {noid}")
    rep.append("Aggregation: mean of agents with data (no raw call counts in the file); Inactive agents excluded; final score = mean of '% Age' of Qualified active agents.")
    chk = 0
    for t in tl_list:
        g = [x for x in tls[t["id"]] if x["group"] == "agent" and x["status"] != "Inactive" and x["qualification"] == "Qualified" and x["pct"] is not None]
        if g and "agent" in t["by_group"] and abs(sum(x["pct"] for x in g) / len(g) - t["by_group"]["agent"]["final_pct"]) > 1e-6: chk += 1
    rep.append(f"Independent re-calculation of every TL final %: mismatches = {chk}"); total_bad += chk
    out = a.out
    for d in ("tl", "agent"):
        os.makedirs(os.path.join(out, d), exist_ok=True)
        for f in os.listdir(os.path.join(out, d)): os.remove(os.path.join(out, d, f))
    W = lambda p, o: open(os.path.join(out, p), "w", encoding="utf-8").write(json.dumps(o, ensure_ascii=False, separators=(",", ":")))
    light = [dict(key=x["key"], eid=x["eid"], name=x["name"], genex=x["genex"], tl=x["tl_id"], site=x["site"], group=x["group"], skill=x["skill"], status=x["status"],
                  qualification=x["qualification"], pct=x["pct"], grade=x["grade"], rank=x["rank"]) for x in allag]
    stamp = dt.datetime.now().strftime("%Y%m%d%H%M")
    W("summary.json", dict(month=month, stamp=stamp, generated=dt.datetime.now().strftime("%Y-%m-%d %H:%M"), sites=sites, office=office, max_scores={}, teams=tl_list, agents=light,
        notes=["Averages are means of agents that have data (counts shown).", "Team targets are the mean of agent targets (Mass and Premium differ)."]))
    for tid, grp in tls.items():
        W(f"tl/{tid}.json", dict(id=tid, name=tlname[tid], site=grp[0]["site"], month=month, own_kpi=own.get(slug(canon_tl(tlname[tid]))), agents=[{k: v for k, v in x.items() if k != "tl_raw"} for x in grp]))
    for x in allag: W(f"agent/{x['key']}.json", dict(month=month, tl_name=tlname[x["tl_id"]], **{k: v for k, v in x.items() if k != "tl_raw"}))
    gz = lambda p: len(gzip.compress(open(p, "rb").read()))
    sz = gz(os.path.join(out, "summary.json")); tlmax = max(gz(os.path.join(out, "tl", f)) for f in os.listdir(os.path.join(out, "tl")))
    agmax = max(gz(os.path.join(out, "agent", f)) for f in os.listdir(os.path.join(out, "agent")))
    rep.append(f"SHARDS: summary {sz/1024:.1f} KB gz (budget 300), biggest TL shard {tlmax/1024:.1f} KB (500), biggest agent shard {agmax/1024:.1f} KB (150); files 1+{len(tls)}+{len(allag)}; budgets met: {sz<=300*1024 and tlmax<=500*1024 and agmax<=150*1024}")
    rep.append("NOT IN THESE WORKBOOKS (so not built): quality call lists, date-wise attendance/DKB, lag/overbreak days, CFS/AHT day-wise, escalation tickets, service complaints, salary, punch data.")
    txt = "\n".join(rep); open(os.path.join(ROOT, "reports/verification_report.txt"), "w").write(txt); print(txt)
    sys.exit(0 if total_bad == 0 else 1)

def grp_site(g): return g[0]["site"]
if __name__ == "__main__":
    main()
