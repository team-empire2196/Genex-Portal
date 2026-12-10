#!/usr/bin/env python3
"""Generate config/users.json (SHA-256 hashes only; no plain passwords are stored).
Roles: admin (everything) and team leader (own team only; user ID = Employee ID).
Examples:
  python3 scripts/make_users.py --admin-user "ADMIN NAME" --admin-pass "ADMIN PASSWORD" --tl-pass "COMMON TL PASSWORD"
  python3 scripts/make_users.py --extra-tl 20305765:HisOwnPassword --extra-admin boss:BossPass
The salt is kept inside the file so older hashes stay valid."""
import argparse, hashlib, json, os, secrets
P = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "config", "users.json")
def H(salt, role, user, pw): return hashlib.sha256(f"{salt}|{role}|{user.strip().lower()}|{pw}".encode()).hexdigest()
ap = argparse.ArgumentParser()
ap.add_argument("--admin-user"); ap.add_argument("--admin-pass"); ap.add_argument("--tl-pass")
ap.add_argument("--extra-admin", action="append", default=[], help="user:password"); ap.add_argument("--extra-tl", action="append", default=[], help="employeeid:password")
a = ap.parse_args()
cur = json.load(open(P)) if os.path.exists(P) else {}
salt = cur.get("salt") or secrets.token_hex(8)
admins = cur.get("admins", []); tls = cur.get("tls", {}); common = cur.get("tl_common")
if a.admin_user and a.admin_pass:
    h = H(salt, "admin", a.admin_user, a.admin_pass)
    if h not in admins: admins.append(h)
for x in a.extra_admin:
    u, p = x.split(":", 1); h = H(salt, "admin", u, p)
    if h not in admins: admins.append(h)
if a.tl_pass: common = H(salt, "tl", "*", a.tl_pass)
for x in a.extra_tl:
    u, p = x.split(":", 1); tls[u.strip().lower()] = H(salt, "tl", u, p)
json.dump({"_note": "SHA-256 hashes only. This is a screen gate, not real security.", "salt": salt, "admins": admins, "tl_common": common, "tls": tls}, open(P, "w"), indent=1)
print("wrote", P, "| admins:", len(admins), "| individual TL passwords:", len(tls), "| common TL password set:", bool(common))
