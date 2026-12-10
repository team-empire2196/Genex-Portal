# Genex Infosys – Office Performance Portal (CTG + DHK)

One repository: static site (GitHub Pages) + Python data build + Google Apps Script backend.
Bangla step-by-step guide: **docs/GUIDE_BN.md**.

- `index.html, app.js, forms.js, fx.js, style.css, sw.js, manifest.webmanifest, config.json` – the portal
- `data/` – generated shards (`summary.json`, `tl/`, `agent/`) · `reports/verification_report.txt`
- `scripts/build_data.py` (Excel -> shards, verification) · `scripts/make_users.py` (admin + team-leader login hashes)
- `backend/Code.gs` (+ `test_code.js`, `dev_server.js`) · `tests/` (browser, synthetic-scale, package checks)
- `input/` – drop the monthly Excel files here · `.github/workflows/build-data.yml`
