/**
 * Genex Office Performance Portal - shared storage (Google Apps Script bound to a Google Sheet).
 * Kinds: cb (callbacks), ob (observations), ro (roster requirement), adj (adjustment forms).
 * POST text/plain JSON: {action:"add"|"list"|"del"|"ping", kind, row, id, eid, adminKey, since, tl, offset, limit}
 * Script property ADMIN_KEY (admin: everything) must be set; without it admin actions are refused.
 * Optional script property TL_KEY: lets team leaders list and delete ONLY rows of the team leader named in the request (field tl).
 */
var KINDS = {
  cb:  {tab: 'callbacks', cols: ['id','createdAt','eid','name','tl','site','type','customerNumber','customerName','issue','dueAt','supervisor','notes'],
        required: ['eid','type','customerNumber','issue','dueAt'], enums: {type: ['24 Hours Callback','Supervisor Callback']}, agentList: false},
  ob:  {tab: 'observations', cols: ['id','createdAt','updatedAt','eid','name','tl','site','month','option','itemKey','itemText','observation'],
        required: ['eid','month','option','itemKey','observation'], enums: {option: ['CE Observation','Empathy Fail Call Observation','Invalid Complaint Observation','DKB Absent Observation']}, agentList: true, upsert: ['eid','month','option','itemKey']},
  ro:  {tab: 'roster_requirements', cols: ['id','createdAt','updatedAt','eid','name','tl','site','forDate','shift'],
        required: ['eid','forDate','shift'], enums: {}, agentList: true, upsert: ['eid','forDate']},
  adj: {tab: 'adjustments', cols: ['id','createdAt','eid','name','tl','site','date','shift','adjType','punchIn','login','punchOut','logout','minutes','fromTime','toTime','supervisor'],
        required: ['eid','date','adjType','supervisor'],
        enums: {adjType: ['Only Login Adjustment','Only Logout Adjustment','Only Lag Adjustment','Login Adherence + Lag Adjustment','Logout Adjustment + Lag Adjustment']}, agentList: true}
};
var MAXLEN = 1500;

function doPost(e) {
  var out;
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '');
    out = handle_(body);
  } catch (err) {
    out = {ok: false, error: 'Bad request: ' + (err && err.message ? err.message : err)};
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
function doGet() { return ContentService.createTextOutput(JSON.stringify({ok: true, service: 'genex-portal'})).setMimeType(ContentService.MimeType.JSON); }

function isAdmin_(b) {
  var key = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY');
  return !!key && b.adminKey === key;
}
function isTl_(b) {
  var key = PropertiesService.getScriptProperties().getProperty('TL_KEY');
  return !!key && b.adminKey === key;
}
function handle_(b) {
  if (b.action === 'ping') return {ok: true, adminConfigured: !!PropertiesService.getScriptProperties().getProperty('ADMIN_KEY'), admin: isAdmin_(b), teamLeader: isTl_(b)};
  var k = KINDS[b.kind];
  if (!k) return {ok: false, error: 'Unknown kind'};
  if (b.action === 'add') return add_(k, b);
  if (b.action === 'list') return list_(k, b);
  if (b.action === 'del') return del_(k, b);
  return {ok: false, error: 'Unknown action'};
}
function clean_(v) {
  v = (v === null || v === undefined) ? '' : String(v);
  if (v.length > MAXLEN) v = v.substring(0, MAXLEN);
  return v;
}
function sheet_(k) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(k.tab);
  if (!sh) { sh = ss.insertSheet(k.tab); sh.appendRow(k.cols); sh.getRange(1, 1, 1, k.cols.length).setNumberFormat('@'); }
  return sh;
}
function rowObj_(k, arr) { var o = {}; for (var i = 0; i < k.cols.length; i++) o[k.cols[i]] = arr[i] === undefined ? '' : String(arr[i]); return o; }

function add_(k, b) {
  var r = b.row || {};
  for (var i = 0; i < k.required.length; i++) if (!clean_(r[k.required[i]]).trim()) return {ok: false, error: 'Missing field: ' + k.required[i]};
  for (var f in k.enums) if (r[f] !== undefined && k.enums[f].indexOf(r[f]) < 0) return {ok: false, error: 'Invalid value for ' + f};
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = sheet_(k), now = new Date().toISOString();
    var vals = null, last = sh.getLastRow();
    if (k.upsert && last > 1) {
      vals = sh.getRange(2, 1, last - 1, k.cols.length).getValues();
      for (var j = 0; j < vals.length; j++) {
        var o = rowObj_(k, vals[j]), same = true;
        for (var u = 0; u < k.upsert.length; u++) if (o[k.upsert[u]] !== clean_(r[k.upsert[u]])) same = false;
        if (same) {
          var arr = k.cols.map(function (c) { return c === 'id' || c === 'createdAt' ? o[c] : (c === 'updatedAt' ? now : clean_(r[c] !== undefined ? r[c] : o[c])); });
          sh.getRange(j + 2, 1, 1, k.cols.length).setNumberFormat('@').setValues([arr]);
          return {ok: true, id: o.id, updated: true};
        }
      }
    }
    var id = Utilities.getUuid();
    var row = k.cols.map(function (c) { return c === 'id' ? id : (c === 'createdAt' || c === 'updatedAt' ? now : clean_(r[c])); });
    var rg = sh.getRange(last + 1, 1, 1, k.cols.length); rg.setNumberFormat('@'); rg.setValues([row]);
    return {ok: true, id: id};
  } finally { lock.releaseLock(); }
}
function list_(k, b) {
  var admin = isAdmin_(b), tlKey = isTl_(b);
  if (!admin) {
    if (tlKey) { if (!b.tl) return {ok: false, error: 'Team leader filter required'}; }
    else if (!k.agentList || !b.eid) return {ok: false, error: 'Admin key required'};
  }
  var sh = sheet_(k), last = sh.getLastRow();
  if (last < 2) return {ok: true, rows: [], total: 0};
  var vals = sh.getRange(2, 1, last - 1, k.cols.length).getValues(), rows = [];
  for (var i = 0; i < vals.length; i++) {
    var o = rowObj_(k, vals[i]);
    if (!admin && !tlKey && o.eid !== String(b.eid)) continue;
    if (tlKey && !admin && o.tl !== b.tl) continue;
    if (b.eid && o.eid !== String(b.eid)) continue;
    if (b.tl && o.tl !== b.tl) continue;
    if (b.since && (o.updatedAt || o.createdAt) <= b.since) continue;
    rows.push(o);
  }
  var total = rows.length, off = Math.max(0, parseInt(b.offset || 0, 10)), lim = Math.min(1000, parseInt(b.limit || 500, 10));
  return {ok: true, rows: rows.slice(off, off + lim), total: total, serverTime: new Date().toISOString()};
}
function del_(k, b) {
  if (!isAdmin_(b) && !(isTl_(b) && b.tl)) return {ok: false, error: 'Admin key required'};
  var sh = sheet_(k), last = sh.getLastRow();
  if (last < 2) return {ok: false, error: 'Not found'};
  var ids = sh.getRange(2, 1, last - 1, k.cols.length).getValues();
  for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(b.id)) {
    if (!isAdmin_(b) && rowObj_(k, ids[i]).tl !== b.tl) return {ok: false, error: 'Not your team'};
    sh.deleteRow(i + 2); return {ok: true};
  }
  return {ok: false, error: 'Not found'};
}
