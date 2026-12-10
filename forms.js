/* Forms: callbacks, observations, roster requirement, adjustment, requests, settings.  Storage = Google Apps Script (config.json backendUrl) or this device. */
(function () {
'use strict';
const KEYS = { cb: ['createdAt'], ob: ['eid', 'month', 'option', 'itemKey'], ro: ['eid', 'forDate'], adj: [] };
let X = null; const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = () => window.GX.S;

/* ---------- storage layer ---------- */
const Store = {
  url() { return (localStorage.getItem('gx_backend') || (S().cfg && S().cfg.backendUrl) || '').trim(); },
  key() { return sessionStorage.getItem('gx_adminkey') || ''; },
  remote() { return !!this.url(); },
  async call(body) {
    let r;
    try { r = await fetch(this.url(), { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body) }); }
    catch (e) { throw new Error('Failed to fetch - the Google Script access must be "Anyone" and the link must end with /exec.'); }
    let j; try { j = await r.json(); } catch (e) { throw new Error('The backend did not answer with JSON - check the /exec link.'); }
    if (!j.ok) throw new Error(j.error === 'Unknown kind' ? 'Unknown kind - deploy a NEW version of the Apps Script.' : (j.error || 'Backend error'));
    return j;
  },
  loc(kind) { try { return JSON.parse(localStorage.getItem('gx_local_' + kind) || '[]'); } catch (e) { return []; } },
  saveLoc(kind, a) { localStorage.setItem('gx_local_' + kind, JSON.stringify(a)); },
  async add(kind, row) {
    if (this.remote()) return this.call({ action: 'add', kind, row });
    const a = this.loc(kind), up = KEYS[kind], now = new Date().toISOString();
    const i = up.length && kind !== 'cb' ? a.findIndex(o => up.every(k => String(o[k]) === String(row[k]))) : -1;
    if (i >= 0) { a[i] = { ...a[i], ...row, updatedAt: now }; this.saveLoc(kind, a); return { ok: true, updated: true, id: a[i].id }; }
    const id = 'l' + Date.now() + Math.random().toString(36).slice(2, 6); a.push({ id, createdAt: now, updatedAt: now, ...row }); this.saveLoc(kind, a); return { ok: true, id };
  },
  async list(kind, o = {}) {
    if (this.remote()) { const j = await this.call({ action: 'list', kind, adminKey: this.key(), ...o }); return j.rows; }
    let a = this.loc(kind); if (o.eid) a = a.filter(r => String(r.eid) === String(o.eid)); if (o.tl) a = a.filter(r => r.tl === o.tl); return a;
  },
  async del(kind, id) { if (this.remote()) return this.call({ action: 'del', kind, id, adminKey: this.key(), ...scopeOpt() }); this.saveLoc(kind, this.loc(kind).filter(r => r.id !== id)); return { ok: true }; }
};
const scopeNames = () => { const t = X && X.myTls && X.myTls(); return t ? t.map(id => (X.teamById(id) || {}).name) : null; };
const scopeOpt = () => { const n = scopeNames(); return n ? { tl: n[0] } : {}; };
const inScope = r => { const n = scopeNames(); return !n || n.includes(r.tl); };
const keyBox = msg => `<div class="panel glass">${esc(msg)}${Store.remote() ? `<label>Access key (ask the admin)<input id="tlkey" type="password" value="${esc(Store.key())}"></label><button id="savekey" class="btn gold sm" style="margin-top:.5rem">Save key</button>` : ''}</div>`;
const banner = () => Store.remote() ? '' : '<div class="banner">Shared storage is not connected: entries are saved on <b>this device only</b>. An admin can connect it in Settings (see the Google Script guide).</div>';
const me = () => { const u = S().user; return { eid: u.eid, name: u.name, tl: (X.teamById(u.tl) || {}).name || '', site: u.site }; };
const rosterShifts = () => (S().cfg && S().cfg.rosterShifts && S().cfg.rosterShifts.length) ? S().cfg.rosterShifts : ['DayOff'];
const supervisors = () => (S().cfg && S().cfg.supervisors && S().cfg.supervisors.length) ? S().cfg.supervisors : [...new Set(S().sum.teams.map(t => t.name))];
const opts = (a, ph) => (ph ? `<option value="">${esc(ph)}</option>` : '') + a.map(x => `<option>${esc(x)}</option>`).join('');
const need = (root, ids) => { let ok = true; ids.forEach(id => { const el = $('#' + id, root); const bad = !el || !String(el.value).trim(); if (el) el.classList.toggle('fieldbad', bad); if (bad) ok = false; }); return ok; };

/* ---------- callback input ---------- */
async function callback(p, x) {
  X = x; const adm = true;   // agents no longer log in: only admin / team leader reach these pages
  if (!adm) {
    const html = `<h2 class="pt">Pending Callback Input</h2>${banner()}<div class="panel glass"><div class="chips"><span class="chip on" data-t="24 Hours Callback">24 Hours Callback</span><span class="chip" data-t="Supervisor Callback">Supervisor Callback</span></div>
    <label>Customer number *<input id="cn" inputmode="tel"></label><label>Customer name<input id="cname"></label><label>Issue *<textarea id="cissue"></textarea></label>
    <label>Due date-time *<input id="cdue" type="datetime-local"></label><div id="sup" class="hidden"><label>Supervisor name *<select id="csup">${opts(supervisors(), 'Select supervisor')}</select></label></div>
    <label>Notes<textarea id="cnotes"></textarea></label><button id="csend" class="btn gold" style="margin-top:.8rem;width:100%">Submit callback</button></div>`;
    return { crumbs: [['Callback Input', '#']], html, bind: v => {
      let type = '24 Hours Callback'; const due = () => { const d = new Date(Date.now() + 864e5 + 6 * 3600e3); $('#cdue', v).value = d.toISOString().slice(0, 16); }; // Dhaka (UTC+6) wall clock +24h
      due();
      v.querySelectorAll('.chip').forEach(c => c.onclick = () => { type = c.dataset.t; v.querySelectorAll('.chip').forEach(y => y.classList.toggle('on', y === c)); $('#sup', v).classList.toggle('hidden', type !== 'Supervisor Callback'); });
      $('#csend', v).onclick = async () => {
        const ids = ['cn', 'cissue', 'cdue'].concat(type === 'Supervisor Callback' ? ['csup'] : []); if (!need(v, ids)) return x.toast('Please fill the required fields');
        try { await Store.add('cb', { ...me(), type, customerNumber: $('#cn', v).value, customerName: $('#cname', v).value, issue: $('#cissue', v).value, dueAt: $('#cdue', v).value, supervisor: type === 'Supervisor Callback' ? $('#csup', v).value : '', notes: $('#cnotes', v).value }); x.toast('Callback saved'); ['cn', 'cname', 'cissue', 'cnotes'].forEach(i => $('#' + i, v).value = ''); due(); } catch (e) { x.toast(e.message); }
      }; } };
  }
  let rows; try { rows = (await Store.list('cb', scopeOpt())).filter(inScope); } catch (e) { return { crumbs: [['Callbacks', '#']], html: `<h2 class="pt">Pending callbacks</h2>${banner()}${keyBox(e.message)}` }; }
  const tls = [...new Set(rows.map(r => r.tl).filter(Boolean))], ags = [...new Set(rows.map(r => r.name).filter(Boolean))];
  const html = `<h2 class="pt">Pending callbacks</h2>${banner()}<div class="row"><select id="f1"><option value="">All types</option><option>24 Hours Callback</option><option>Supervisor Callback</option></select><select id="f2">${opts(tls, 'All team leaders')}</select><select id="f3">${opts(ags, 'All agents')}</select></div><div id="cblist"></div>`;
  return { crumbs: [['Callbacks', '#']], html, bind: v => {
    const draw = () => { const f1 = $('#f1', v).value, f2 = $('#f2', v).value, f3 = $('#f3', v).value, now = new Date().toISOString().slice(0, 16);
      const rs = rows.filter(r => (!f1 || r.type === f1) && (!f2 || r.tl === f2) && (!f3 || r.name === f3)).sort((a, b) => String(a.dueAt).localeCompare(b.dueAt));
      $('#cblist', v).innerHTML = rs.map(r => `<div class="panel glass"><div class="row"><b>${esc(r.customerName || 'Customer')}</b> <a class="lnk" href="tel:${esc(r.customerNumber)}">${esc(r.customerNumber)}</a>${String(r.dueAt) < now ? '<span class="pill bad">Overdue</span>' : ''}<span class="pill">${esc(r.type)}</span></div><div>${esc(r.issue)}</div><div class="help">Due ${esc(r.dueAt)} | ${esc(r.name)} (${esc(r.eid)}) | TL ${esc(r.tl)}${r.supervisor ? ' | Sup: ' + esc(r.supervisor) : ''}${r.notes ? '<br>' + esc(r.notes) : ''}</div><button class="btn danger sm" data-id="${esc(r.id)}" style="margin-top:.4rem">Done - Delete</button></div>`).join('') || '<div class="panel glass muted">No pending callbacks.</div>';
      v.querySelectorAll('[data-id]').forEach(b => b.onclick = async () => { try { await Store.del('cb', b.dataset.id); rows = rows.filter(r => r.id !== b.dataset.id); draw(); } catch (e) { x.toast(e.message); } }); };
    ['f1', 'f2', 'f3'].forEach(i => $('#' + i, v).onchange = draw); draw(); } };
}

/* ---------- observation ---------- */
const OPT = { 'CE Observation': 'ce', 'Empathy Fail Call Observation': 'empathy', 'Invalid Complaint Observation': 'complaint', 'DKB Absent Observation': 'dkb' };
function itemsFor(a) {
  const out = [], m = a.metrics || {};
  const lab = (k, text) => out.push({ option: Object.keys(OPT).find(o => OPT[o] === k), key: k, text });
  if (m.ce && m.ce.value > 0) lab('ce', `Critical error ${(m.ce.value * 100).toFixed(1)}% (target ${(m.ce.target * 100).toFixed(1)}%)`);
  if (m.empathy && typeof m.empathy.value === 'number' && m.empathy.score != null && m.empathy.score < m.empathy.max - 1e-9) lab('empathy', `Empathy ${(m.empathy.value * 100).toFixed(1)}% (target ${(m.empathy.target * 100).toFixed(1)}%)`);
  if (m.complaint && m.complaint.value > 0) lab('complaint', `Valid complaints: ${m.complaint.value}`);
  if (m.dkb && typeof m.dkb.value === 'number' && m.dkb.value < 0.95) lab('dkb', `DKB attendance ${(m.dkb.value * 100).toFixed(1)}% (target 95%)`);
  return out;
}
async function observe(p, x) {
  X = x; const month = x.S.sum.month;
  if (S().user.role === 'agent') {
    const a = await x.jget('data/agent/' + x.S.user.key + '.json'), items = itemsFor(a); let mine = []; try { mine = await Store.list('ob', { eid: a.eid }); } catch (e) { }
    mine = mine.filter(r => r.month === month);
    const html = `<h2 class="pt">Agent Observation</h2>${banner()}<div class="help">Month ${esc(month)}. Only your own items are shown (the KPI sheet marks these parameters as missed).</div><div class="chips">${Object.keys(OPT).map((o, i) => `<span class="chip ${i ? '' : 'on'}" data-o="${esc(o)}">${esc(o)}</span>`).join('')}</div><div id="obl"></div>`;
    return { crumbs: [['Observation', '#']], html, bind: v => {
      let cur = Object.keys(OPT)[0];
      const draw = () => { const its = items.filter(i => i.option === cur); $('#obl', v).innerHTML = its.map(i => { const ex = mine.find(r => r.option === cur && r.itemKey === i.key); return `<div class="panel glass"><b>${esc(i.text)}</b><textarea data-k="${i.key}" placeholder="Write your observation">${esc(ex ? ex.observation : '')}</textarea>${ex ? '<div class="help">Submitted - you can update it.</div>' : ''}</div>`; }).join('') + (its.length ? '<button id="obs" class="btn gold" style="width:100%">Submit</button>' : '<div class="panel glass muted">Nothing to observe for this option.</div>');
        const b = $('#obs', v); if (b) b.onclick = async () => { let n = 0; try { for (const t of v.querySelectorAll('textarea')) { if (!t.value.trim()) { t.classList.add('fieldbad'); continue; } const i = its.find(z => z.key === t.dataset.k); await Store.add('ob', { ...me(), month, option: cur, itemKey: i.key, itemText: i.text, observation: t.value }); n++; mine = mine.filter(r => !(r.option === cur && r.itemKey === i.key)).concat([{ option: cur, itemKey: i.key, observation: t.value }]); } x.toast(n ? n + ' observation(s) saved' : 'Write an observation first'); } catch (e) { x.toast(e.message); } }; };
      v.querySelectorAll('.chip').forEach(c => c.onclick = () => { cur = c.dataset.o; v.querySelectorAll('.chip').forEach(y => y.classList.toggle('on', y === c)); draw(); }); draw(); } };
  }
  const html = `<h2 class="pt">Observations (admin)</h2>${banner()}<button id="cov" class="btn gold sm">Load coverage table</button><div id="covt"></div><h3>Submitted observations</h3><div id="oblist" class="muted">Loading...</div>`;
  return { crumbs: [['Observation', '#']], html, bind: async v => {
    let rows = []; try { rows = (await Store.list('ob', scopeOpt())).filter(inScope); } catch (e) { $('#oblist', v).innerHTML = keyBox(e.message); return; }
    $('#oblist', v).innerHTML = rows.filter(r => r.month === month).map(r => `<div class="panel glass"><b>${esc(r.name)}</b> <span class="muted">${esc(r.eid)} | TL ${esc(r.tl)}</span><div class="pill">${esc(r.option)}</div><div class="help">${esc(r.itemText)}</div><div>${esc(r.observation)}</div></div>`).join('') || 'None yet.';
    $('#cov', v).onclick = async () => { $('#covt', v).innerHTML = 'Loading team files...'; const per = {}, byTl = {};
      for (const t of x.S.sum.teams.filter(t => !x.myTls() || x.myTls().includes(t.id))) { const sh = await x.jget('data/tl/' + t.id + '.json'); for (const a of sh.agents.filter(z => z.status !== 'Inactive')) { const n = itemsFor(a).length; if (!n) continue; const o = rows.filter(r => r.eid === a.eid && r.month === month).length; per[a.key] = { a, n, o: Math.min(o, n), tl: t.name }; byTl[t.name] = byTl[t.name] || { n: 0, o: 0 }; byTl[t.name].n += n; byTl[t.name].o += Math.min(o, n); } }
      $('#covt', v).innerHTML = `<h3>By team leader</h3><div class="tw"><table><thead><tr><th>Team leader</th><th>Items</th><th>Observed</th><th>Pending</th></tr></thead><tbody>${Object.entries(byTl).map(([k, z]) => `<tr><td>${esc(k)}</td><td>${z.n}</td><td>${z.o}</td><td class="${z.n - z.o ? 'bad' : 'good'}">${z.n - z.o}</td></tr>`).join('')}</tbody></table></div><h3>By agent</h3><div class="tw"><table><thead><tr><th>Agent</th><th>EID</th><th>Team leader</th><th>Items</th><th>Observed</th><th>Pending</th></tr></thead><tbody>${Object.values(per).map(z => `<tr><td><a href="#v=person&a=${esc(z.a.key)}">${esc(z.a.name)}</a></td><td>${esc(z.a.eid)}</td><td>${esc(z.tl)}</td><td>${z.n}</td><td>${z.o}</td><td class="${z.n - z.o ? 'bad' : 'good'}">${z.n - z.o}</td></tr>`).join('')}</tbody></table></div>`; }; } };
}

/* ---------- requirement (roster + adjustment) ---------- */
function mins(from, to) { if (!from || !to) return ''; const [a, b] = from.split(':').map(Number), [c, d] = to.split(':').map(Number); let m = (c * 60 + d) - (a * 60 + b); if (m < 0) m += 1440; return m; }
async function require_(p, x) {
  X = x; const u = x.S.user;
  const html = `<h2 class="pt">Requirement</h2>${banner()}<div class="tiles"><div class="tile glass" data-t="ro">Next Day Roster Requirement</div><div class="tile glass" data-t="adj">Lag &amp; Adherence Adjustment</div></div><div id="rform"></div>`;
  return { crumbs: [['Requirement', '#']], html, bind: v => {
    const tiles = v.querySelectorAll('.tile'), box = $('#rform', v);
    const open = t => { tiles.forEach(y => y.classList.toggle('on', y.dataset.t === t)); (t === 'ro' ? rosterForm : adjForm)(box, x); };
    tiles.forEach(t => t.onclick = () => open(t.dataset.t)); if (p.t) open(p.t); } };
}
async function rosterForm(box, x) {
  const forDate = x.dhaka(1); let mine = []; try { mine = await Store.list('ro', { eid: x.S.user.eid }); } catch (e) { }
  const today = mine.find(r => r.forDate === forDate);
  box.innerHTML = `<div class="panel glass"><h3 style="margin-top:0">আগামীকালের রোস্টার রিকোয়ারমেন্ট</h3><p>তোমার আগামীকাল রোস্টার রিকোয়ারমেন্ট সাবমিট করো</p><div class="help">Roster for ${esc(forDate)}${today ? ' - already submitted: <b>' + esc(today.shift) + '</b> (you can change it)' : ''}</div><label>Shift<select id="rshift">${opts(rosterShifts(), 'Select')}</select></label><button id="rsend" class="btn gold" style="width:100%;margin-top:.7rem">Submit</button></div><h3>History</h3><div class="panel glass">${mine.slice().sort((a, b) => String(b.forDate).localeCompare(a.forDate)).slice(0, 10).map(r => `<div class="lb"><span class="grow">${esc(r.forDate)}</span><b>${esc(r.shift)}</b></div>`).join('') || '<span class="muted">No submissions yet.</span>'}</div>`;
  if (today) $('#rshift', box).value = today.shift;
  $('#rsend', box).onclick = async () => { if (!need(box, ['rshift'])) return x.toast('Select a shift'); try { await Store.add('ro', { ...me(), forDate, shift: $('#rshift', box).value }); x.toast('Roster requirement saved'); rosterForm(box, x); } catch (e) { x.toast(e.message); } };
}
const ADJ = ['Only Login Adjustment', 'Only Logout Adjustment', 'Only Lag Adjustment', 'Login Adherence + Lag Adjustment', 'Logout Adjustment + Lag Adjustment'];
const ADJ_REQ = { 'Only Login Adjustment': ['atPunchIn', 'atLogin'], 'Only Logout Adjustment': ['atPunchOut', 'atLogout'], 'Only Lag Adjustment': ['atFrom', 'atTo'], 'Login Adherence + Lag Adjustment': ['atPunchIn', 'atLogin', 'atFrom', 'atTo'], 'Logout Adjustment + Lag Adjustment': ['atPunchOut', 'atLogout', 'atFrom', 'atTo'] };
async function adjForm(box, x) {
  const u = x.S.user, dates = [x.dhaka(0), x.dhaka(-1), x.dhaka(-2)]; let mine = []; try { mine = await Store.list('adj', { eid: u.eid }); } catch (e) { }
  box.innerHTML = `<div class="panel glass"><h3 style="margin-top:0">Lag &amp; Adherence Adjustment</h3>
  <label>Date<select id="adate">${dates.map((d, i) => `<option value="${d}">${['Today', 'Today-1', 'Today-2'][i]} (${d})</option>`).join('')}</select></label>
  <label>Employee ID<input id="aeid" value="${esc(u.eid)}" readonly></label><label>Name<input id="aname" value="${esc(u.name)}" readonly></label>
  <label>Which shift you did<select id="ashift">${opts(rosterShifts().filter(s => s !== 'DayOff'), 'Select')}</select></label>
  <label>What kind of Adjustment you Needed<select id="atype">${opts(ADJ, 'Select')}</select></label>
  <label>Punch In<input id="atPunchIn" type="time"></label><label>Login<input id="atLogin" type="time"></label><label>Punch Out<input id="atPunchOut" type="time"></label><label>Logout<input id="atLogout" type="time"></label>
  <label>কোন টাইম থেকে কোন টাইম পর্যন্ত এডজাস্টমেন্ট লাগবে / From which time to which time adjustment needed</label><div class="row"><input id="atFrom" type="time" style="flex:1"><span>to</span><input id="atTo" type="time" style="flex:1"></div>
  <label>কতটুকু এডজাস্টমেন্ট লাগবে / How much adjustment needed (minutes)<input id="amin" readonly></label>
  <label>Floor Supervisor<select id="asup">${opts(supervisors(), 'Select')}</select></label><button id="asend" class="btn gold" style="width:100%;margin-top:.7rem">Submit</button></div>
  <h3>My recent submissions</h3><div class="panel glass">${mine.slice().sort((a, b) => String(b.createdAt).localeCompare(a.createdAt)).slice(0, 8).map(r => `<div class="lb"><span class="grow">${esc(r.date)} - ${esc(r.adjType)}</span><b>${esc(r.minutes || '')}${r.minutes ? ' min' : ''}</b></div>`).join('') || '<span class="muted">None yet.</span>'}</div>`;
  const upd = () => { $('#amin', box).value = mins($('#atFrom', box).value, $('#atTo', box).value); };
  ['atFrom', 'atTo'].forEach(i => $('#' + i, box).oninput = upd);
  $('#asend', box).onclick = async () => {
    const t = $('#atype', box).value; const ids = ['ashift', 'atype', 'asup', ...(ADJ_REQ[t] || [])]; if (!need(box, ids)) return x.toast('Please fill the highlighted fields');
    try { await Store.add('adj', { ...me(), date: $('#adate', box).value, shift: $('#ashift', box).value, adjType: t, punchIn: $('#atPunchIn', box).value, login: $('#atLogin', box).value, punchOut: $('#atPunchOut', box).value, logout: $('#atLogout', box).value, minutes: $('#amin', box).value, fromTime: $('#atFrom', box).value, toTime: $('#atTo', box).value, supervisor: $('#asup', box).value }); x.toast('Adjustment saved'); adjForm(box, x); } catch (e) { x.toast(e.message); }
  };
}

/* ---------- requests (admin) ---------- */
async function requests(p, x) {
  X = x; const html = `<h2 class="pt">Requests</h2>${banner()}<div class="tabs"><span class="chip on" data-t="ro">Roster Requirements</span><span class="chip" data-t="adj">Adjustment Forms</span></div><div id="rq"></div>`;
  return { crumbs: [['Requests', '#']], html, bind: v => {
    const box = $('#rq', v);
    const showRo = async () => { const d = x.dhaka(1); box.innerHTML = `<label>Date<input id="rdate" type="date" value="${d}"></label><div id="rob">Loading...</div>`;
      let rows; try { rows = (await Store.list('ro', scopeOpt())).filter(inScope); } catch (e) { $('#rob', box).innerHTML = keyBox(e.message); return; }
      const draw = () => { const dd = $('#rdate', box).value, r = rows.filter(z => z.forDate === dd), cnt = {}; r.forEach(z => cnt[z.shift] = (cnt[z.shift] || 0) + 1); const done = new Set(r.map(z => String(z.eid)));
        const missing = x.S.sum.agents.filter(a => a.status === 'Active' && (!x.myTls() || x.myTls().includes(a.tl)) && !done.has(String(a.eid))), by = {}; missing.forEach(a => (by[(x.teamById(a.tl) || {}).name || '?'] = by[(x.teamById(a.tl) || {}).name || '?'] || []).push(a));
        $('#rob', box).innerHTML = `<div class="panel glass"><b>${r.length}</b> submitted, <b>${missing.length}</b> not yet.<div class="kv" style="margin-top:.5rem">${Object.entries(cnt).map(([k, n]) => `<span>${esc(k)}</span><b>${n}</b>`).join('')}</div></div><h3>Not submitted (per team leader)</h3>${Object.entries(by).map(([k, l]) => `<div class="panel glass"><b>${esc(k)}</b> <span class="muted">(${l.length})</span><div class="help">${l.map(a => esc(a.name)).join(', ')}</div></div>`).join('')}`; };
      $('#rdate', box).onchange = draw; draw(); };
    const showAdj = async () => { box.innerHTML = '<div id="aqb">Loading...</div>'; let rows; try { rows = (await Store.list('adj', scopeOpt())).filter(inScope); } catch (e) { box.innerHTML = keyBox(e.message); return; }
      const ds = [x.dhaka(0), x.dhaka(-1), x.dhaka(-2)], sup = [...new Set(rows.map(r => r.supervisor))], tl = [...new Set(rows.map(r => r.tl))], ag = [...new Set(rows.map(r => r.name))];
      box.innerHTML = `<div class="row"><select id="q1"><option value="">All dates</option>${ds.map((d, i) => `<option value="${d}">${['Today', 'Today-1', 'Today-2'][i]}</option>`).join('')}</select><select id="q2">${opts(sup, 'All supervisors')}</select><select id="q3">${opts(tl, 'All team leaders')}</select><select id="q4">${opts(ag, 'All agents')}</select></div><div id="aql"></div>`;
      const draw = () => { const f = ['q1', 'q2', 'q3', 'q4'].map(i => $('#' + i, box).value); const r = rows.filter(z => (!f[0] || z.date === f[0]) && (!f[1] || z.supervisor === f[1]) && (!f[2] || z.tl === f[2]) && (!f[3] || z.name === f[3]));
        $('#aql', box).innerHTML = r.map(z => `<div class="panel glass"><b>${esc(z.name)}</b> <span class="muted">${esc(z.eid)} | TL ${esc(z.tl)}</span><div class="pill">${esc(z.adjType)}</div><div class="help">${esc(z.date)} | shift ${esc(z.shift)} | Sup ${esc(z.supervisor)}<br>In ${esc(z.punchIn)} Login ${esc(z.login)} Out ${esc(z.punchOut)} Logout ${esc(z.logout)} | ${esc(z.fromTime)}-${esc(z.toTime)} = ${esc(z.minutes)} min</div></div>`).join('') || '<div class="panel glass muted">No forms.</div>'; };
      ['q1', 'q2', 'q3', 'q4'].forEach(i => $('#' + i, box).onchange = draw); draw(); };
    v.querySelectorAll('.tabs .chip').forEach(c => c.onclick = () => { v.querySelectorAll('.tabs .chip').forEach(y => y.classList.toggle('on', y === c)); c.dataset.t === 'ro' ? showRo() : showAdj(); });
    showRo(); } };
}

/* ---------- settings (admin) ---------- */
async function settings(p, x) {
  X = x; const s = x.S.sum;
  const html = `<h2 class="pt">Settings</h2><div class="panel glass"><h3 style="margin-top:0">Shared storage (Google Apps Script)</h3><label>Backend URL (ends with /exec)<input id="burl" value="${esc(Store.url())}" placeholder="https://script.google.com/macros/s/.../exec"></label><label>Admin key (kept only for this browser session)<input id="bkey" type="password" value="${esc(Store.key())}"></label><div class="row" style="margin-top:.7rem"><button id="bsave" class="btn gold">Save</button><button id="btest" class="btn ghost">Test connection</button></div><div id="bres" class="help"></div></div>
  <div class="panel glass"><h3 style="margin-top:0">Data</h3><div class="kv"><span>Month</span><b>${esc(s.month)}</b><span>Built</span><b>${esc(s.generated)}</b><span>Sites</span><b>${esc(s.sites.join(', '))}</b><span>Agents</span><b>${s.agents.length}</b><span>Team leaders</span><b>${s.teams.length}</b></div><p class="help">To update the data: upload the new Excel file(s) into the <code>input</code> folder of the GitHub repository; the build runs automatically (see the monthly update guide).</p></div>`;
  return { crumbs: [['Settings', '#']], html, bind: v => {
    $('#bsave', v).onclick = () => { localStorage.setItem('gx_backend', $('#burl', v).value.trim()); sessionStorage.setItem('gx_adminkey', $('#bkey', v).value); x.toast('Saved'); };
    $('#btest', v).onclick = async () => { $('#bsave', v).click(); const r = $('#bres', v); if (!Store.remote()) { r.textContent = 'No backend URL - using this device only.'; return; } r.textContent = 'Testing...';
      try { const j = await Store.call({ action: 'ping', adminKey: Store.key() }); r.textContent = j.adminConfigured ? (j.admin ? 'Connected. Admin key accepted.' : 'Connected, but the admin key is wrong.') : 'Connected, but ADMIN_KEY is not set in Script Properties.'; } catch (e) { r.textContent = e.message; } }; } };
}
async function rosterReminder(el) {
  if (!el) return; const u = S().user; if (u.role !== 'agent') return;
  try { const d = (window.GX && new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date(Date.now() + 864e5))); const mine = await Store.list('ro', { eid: u.eid });
    if (!mine.some(r => r.forDate === d)) el.innerHTML = `<div class="banner">আগামীকালের রোস্টার রিকোয়ারমেন্ট এখনো সাবমিট করোনি. <a class="lnk" href="#v=require&t=ro">Submit now</a></div>`; } catch (e) { }
}
window.Forms = { callback, observe, require: require_, requests, settings, rosterReminder, Store, itemsFor, mins };
})();
