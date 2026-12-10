"""Package checks: service-worker cache list matches real files, no secrets/xlsx, file count."""
import os, re, sys, json
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); bad = []
sw = open(R + "/sw.js").read(); core = re.search(r"CORE = \[(.*?)\]", sw).group(1)
for f in re.findall(r"'([^']+)'", core):
    if f != "./" and not os.path.exists(os.path.join(R, f)): bad.append("sw CORE missing file: " + f)
for dp, dn, fn in os.walk(R):
    if ".git" in dp or "__pycache__" in dp: continue
    for f in fn:
        p = os.path.join(dp, f)
        if f == "check_package.py": continue
        if f.lower().endswith((".xlsx", ".xls", ".xlsm")): bad.append("excel inside package: " + p)
        if f.endswith((".json", ".js", ".html", ".md", ".py", ".gs")) and re.search(r"Inbound\b.*password|Genex@123|ADMIN_KEY\s*=\s*['\"]", open(p, errors="ignore").read()): bad.append("possible secret in " + p)
n = sum(len(fn) for dp, dn, fn in os.walk(R) if "__pycache__" not in dp)
print("files in package:", n, "| data files:", sum(len(fn) for dp, dn, fn in os.walk(R + "/data")))
print("PROBLEMS:" if bad else "package checks OK", *bad, sep="\n  ")
sys.exit(1 if bad else 0)
