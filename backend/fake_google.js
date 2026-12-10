// Fake Google Apps Script environment (in memory) used by tests and the local dev server.
const fs = require('fs'), vm = require('vm'), crypto = require('crypto');
module.exports = function load(opts) {
  opts = opts || {};
  const sheets = {}, props = {}; if (opts.adminKey) props.ADMIN_KEY = opts.adminKey; if (opts.tlKey) props.TL_KEY = opts.tlKey;
  function mkSheet(name) {
    const s = { name, rows: [], getLastRow() { return this.rows.length; },
      appendRow(r) { this.rows.push(r.slice()); },
      getRange(r, c, nr, nc) { const sh = this; return { setNumberFormat() { return this; },
        getValues() { return sh.rows.slice(r - 1, r - 1 + nr).map(x => x.slice(c - 1, c - 1 + nc)); },
        setValues(v) { v.forEach((row, i) => { sh.rows[r - 1 + i] = sh.rows[r - 1 + i] || []; row.forEach((x, j) => { if (typeof x === 'string' && /^[=+@-]/.test(x) === false) {} sh.rows[r - 1 + i][c - 1 + j] = x; }); }); return this; } }; },
      deleteRow(n) { this.rows.splice(n - 1, 1); } };
    return s;
  }
  const ctx = { console,
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = mkSheet(n)) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { getUuid: () => crypto.randomUUID() },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ text: t, setMimeType() { return this; } }) } };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(__dirname + '/Code.gs', 'utf8'), ctx);
  return { post(body, raw) { const r = ctx.doPost({ postData: { contents: raw !== undefined ? raw : JSON.stringify(body) } }); return JSON.parse(r.text); }, sheets, props };
};
