/* Genex Infosys - Office Performance Portal. Plain JS, hash routing, lazy-loaded data shards. */
(function () {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = { sum: null, user: null, cache: {}, cfg: {}, users: null };
const ONLINE_LOGO = 'https://s3-us-west-2.amazonaws.com/cbi-image-service-prd/modified/5af4166a-e612-4632-a27c-9dc02ad91d0b.png?w=3840';
const LOGOS = ['logo.png', ONLINE_LOGO, 'logo.svg'];
window.logoFail = img => { const i = (+img.dataset.i || 0) + 1; if (i < LOGOS.length) { img.dataset.i = i; img.src = LOGOS[i]; } };
const logoHtml = () => `<img src="${LOGOS[0]}" data-i="0" alt="Genex Infosys Ltd" onerror="logoFail(this)">`;
const ORDER = { agent: ['ce', 'fcr', 'complaint', 'adherence', 'login', 'aht', 'empathy', 'csat', 'break', 'escalation', 'dkb', 'quiz'], ojt: ['ce', 'complaint', 'empathy', 'rtc', 'escalation', 'adherence', 'login', 'aht'] };
const GROUPS = { agent: 'Agents', ojt: 'OJT' };

/* ---------- helpers ---------- */
const sha = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
const ver = () => (S.sum ? S.sum.stamp : Date.now());
async function jget(p) { if (S.cache[p]) return S.cache[p]; const r = await fetch(p + (p.includes('?') ? '&' : '?') + 'v=' + ver(), { cache: 'no-cache' }); if (!r.ok) throw new Error('Could not load ' + p); return (S.cache[p] = await r.json()); }
function fmt(v, unit) {
  if (v == null || v === '') return '-';
  if (typeof v !== 'number') return esc(v);
  if (unit === 'pct') return (v * 100).toFixed(1) + '%';
  if (unit === 'sec') return Math.round(v) + ' s';
  if (unit === 'hours') return v.toFixed(1) + ' h';
  if (unit === 'count') return Number.isInteger(v) ? String(v) : v.toFixed(1);
  return v.toFixed(2);
}
const pts = (s, m) => s == null ? '-' : (+s).toFixed(2) + (m != null ? ' of ' + (+m).toFixed(2) : '') + ' pts';
const stCls = s => s === 'good' || s === 'mid' || s === 'bad' ? s : '';
const initials = n => (String(n || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('') || '?').toUpperCase();
const dhaka = (off = 0) => { const d = new Date(Date.now() + off * 864e5); return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(d); };
const dhakaHour = () => +new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', hour12: false }).format(new Date());
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600); }
function params() { const p = {}; new URLSearchParams(location.hash.slice(1)).forEach((v, k) => p[k] = v); return p; }
const href = o => '#' + new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== '')).toString();
function go(o) { location.hash = href(o).slice(1); }
const gradeColor = g => ({ A: '#22c55e', B: '#3b82f6', C: '#f59e0b', D: '#ef4444' }[g] || '#94a3b8');
const finalStatus = p => p == null ? 'na' : p >= .9 ? 'good' : p >= .5 ? 'mid' : 'bad';
const isAdmin = () => S.user && S.user.role === 'admin';
const isTl = () => S.user && S.user.role === 'tl';
const isStaff = () => isAdmin() || isTl();
const myTls = () => (isTl() ? S.user.tls : null);
const teamById = id => S.sum.teams.find(t => t.id === id);

/* ---------- login ---------- */
async function loadBase() {
  S.sum = await jget('data/summary.json');
  try { S.cfg = await (await fetch('config.json', { cache: 'no-cache' })).json(); } catch (e) { S.cfg = {}; }
  S.users = await (await fetch('config/users.json', { cache: 'no-cache' })).json();
}
async function tryLogin(u, p) {
  const un = u.trim().toLowerCase(), U = S.users;
  if (U.admins.includes(await sha(`${U.salt}|admin|${un}|${p}`))) return { role: 'admin', name: 'Admin', user: un };
  const teams = S.sum.teams.filter(t => t.eid && String(t.eid) === u.trim());
  if (teams.length) {
    const ind = U.tls && U.tls[un];
    const ok = ind ? (await sha(`${U.salt}|tl|${un}|${p}`)) === ind : (U.tl_common && (await sha(`${U.salt}|tl|*|${p}`)) === U.tl_common);
    if (ok) return { role: 'tl', name: teams[0].name, user: un, tls: teams.map(t => t.id), site: teams[0].site };
  }
  return null;
}
function showLogin() {
  $('#app').classList.add('hidden'); $('#welcome').classList.add('hidden'); $('#login').classList.remove('hidden');
  document.querySelectorAll('.brand-logo').forEach(e => { if (!e.firstChild) e.innerHTML = logoHtml(); });
  const sp = $('#splash'); sp.style.animation = 'none'; void sp.offsetWidth; sp.style.animation = ''; FX.set('space');
}
$('#lshow').onclick = () => { const i = $('#lp'); i.type = i.type === 'password' ? 'text' : 'password'; };
$('#loginForm').onsubmit = async e => {
  e.preventDefault(); $('#lerr').textContent = '';
  try {
    const r = await tryLogin($('#lu').value, $('#lp').value);
    if (!r) { $('#lerr').textContent = 'Wrong username or password.'; return; }
    S.user = r; sessionStorage.setItem('gx_sess', JSON.stringify(r)); $('#lp').value = '';
    showWelcome();
  } catch (err) { $('#lerr').textContent = 'Login problem: ' + err.message; }
};
$('#logout').onclick = () => { sessionStorage.removeItem('gx_sess'); S.user = null; location.hash = ''; showLogin(); };

/* ---------- welcome ---------- */
const QUOTES = [['Quality is never an accident.', 'গুণগত মান কখনো দুর্ঘটনা নয়।'], ['Every call is a chance to make someone smile.', 'প্রতিটি কল একটি হাসি ফোটানোর সুযোগ।'], ['Small improvements every day lead to big results.', 'প্রতিদিনের ছোট উন্নতিই বড় ফল আনে।'], ['Listen first, then solve.', 'আগে শোনো, তারপর সমাধান করো।']];
function showWelcome() {
  $('#login').classList.add('hidden'); const w = $('#welcome'); w.classList.remove('hidden'); FX.set('space');
  w.querySelector('.w-logo').innerHTML = logoHtml();
  const u = S.user, h = dhakaHour(), g = h < 12 ? ['Good morning', 'শুভ সকাল'] : h < 17 ? ['Good afternoon', 'শুভ অপরাহ্ন'] : ['Good evening', 'শুভ সন্ধ্যা'];
  $('#wGreet').textContent = g[0] + ' | ' + g[1];
  const title = u.role === 'tl' ? 'Welcome, ' + u.name : 'Welcome to Genex Infosys';
  const el = $('#wTitle'); el.textContent = ''; let i = 0; clearInterval(showWelcome.ty);
  showWelcome.ty = setInterval(() => { el.textContent = title.slice(0, ++i); if (i >= title.length) clearInterval(showWelcome.ty); }, FX.reduce ? 1 : 45);
  let qi = 0; const q = $('#wQuote'); const setQ = () => { q.style.opacity = 0; setTimeout(() => { const x = QUOTES[qi++ % QUOTES.length]; q.innerHTML = esc(x[0]) + '<br>' + esc(x[1]); q.style.opacity = 1; }, 300); }; setQ();
  clearInterval(showWelcome.qt); showWelcome.qt = setInterval(setQ, 3500);
  let stats = [], pwr = 0;
  if (u.role === 'tl') { const t = teamById(u.tls[0]), tg = t.by_group.agent || t.by_group.ojt || {}; pwr = (tg.final_pct || 0) * 100; stats = [['Agents', t.total], ['Team avg', tg.final_pct != null ? (tg.final_pct * 100).toFixed(1) + '%' : '-'], ['Site', t.site]]; }
  else { const o = S.sum.office.ALL; const ag = o.agent || o.ojt; pwr = (ag.final_pct || 0) * 100; stats = [['Agents', S.sum.agents.length], ['Team leaders', S.sum.teams.length], ['Avg final', ag.final_pct != null ? (ag.final_pct * 100).toFixed(1) + '%' : '-']]; }
  $('#wStats').innerHTML = stats.map(s => `<div><b>${esc(s[1])}</b>${esc(s[0])}</div>`).join('');
  $('#wBar').style.width = '0'; setTimeout(() => $('#wBar').style.width = Math.max(4, Math.min(100, pwr)) + '%', 100);
  const enter = () => { clearInterval(showWelcome.ty); clearInterval(showWelcome.qt); w.classList.add('hidden'); startApp(); };
  $('#wEnter').onclick = enter; $('#wSkip').onclick = enter;
}

/* ---------- app shell ---------- */
function startApp() {
  $('#app').classList.remove('hidden');
  $('#monthSel').innerHTML = `<option>${esc(S.sum.month)}</option>`;
  document.querySelectorAll('.top .brand-logo').forEach(e => e.innerHTML = logoHtml());
  buildNav();
  if (!location.hash || location.hash === '#') { const u = S.user; go(u.role === 'tl' ? { v: 'team', tl: u.tls[0] } : { v: 'home' }); } else route(true);
}
function buildNav() {
  const adm = isAdmin();
  const items = adm ? [['home', 'Overview', '&#x1F3E0;'], ['callback', 'Callbacks', '&#x1F4DE;'], ['observe', 'Observation', '&#x1F50E;'], ['requests', 'Requests', '&#x1F4CB;'], ['settings', 'Settings', '&#x2699;']]
    : [['team', 'My Team', '&#x1F465;'], ['callback', 'Callbacks', '&#x1F4DE;'], ['observe', 'Observation', '&#x1F50E;'], ['requests', 'Requests', '&#x1F4CB;']];
  $('#bottomNav').innerHTML = items.map(i => `<a data-v="${i[0]}"><b>${i[2]}</b>${i[1]}</a>`).join('');
  $('#bottomNav').onclick = e => { const a = e.target.closest('a'); if (!a) return; const v = a.dataset.v; go(v === 'team' ? { v, tl: S.user.tls[0] } : { v }); };
}
$('#themeBtn').onclick = () => { const b = document.body; const d = b.classList.contains('theme-dark'); b.classList.toggle('theme-dark', !d); b.classList.toggle('theme-light', d); localStorage.setItem('gx_theme', d ? 'light' : 'dark'); };
if (localStorage.getItem('gx_theme') === 'light') { document.body.classList.replace('theme-dark', 'theme-light'); }
$('#searchBtn').onclick = () => { $('#searchBox').classList.toggle('hidden'); $('#searchIn').focus(); };
let sT; $('#searchIn').oninput = e => { clearTimeout(sT); sT = setTimeout(() => doSearch(e.target.value), 200); };
function doSearch(q) {
  q = q.trim().toLowerCase(); const out = $('#searchRes'); if (q.length < 2) { out.innerHTML = ''; return; }
  const tn = id => (teamById(id) || {}).name || '';
  let list = S.sum.agents.filter(a => [a.name, a.eid, a.genex, tn(a.tl)].some(x => String(x || '').toLowerCase().includes(q)));
  if (isTl()) list = list.filter(a => S.user.tls.includes(a.tl));
  out.innerHTML = list.slice(0, 20).map(a => `<div class="sres" data-k="${esc(a.key)}"><span>${esc(a.name)} <span class="muted">${esc(a.genex || '')}</span></span><span class="muted">${esc(a.eid)} | ${esc(tn(a.tl))}</span></div>`).join('') || '<div class="muted" style="padding:.6rem">No match</div>';
  out.onclick = e => { const r = e.target.closest('.sres'); if (r) { $('#searchBox').classList.add('hidden'); $('#searchIn').value = ''; out.innerHTML = ''; go({ v: 'person', a: r.dataset.k }); } };
}

/* ---------- router ---------- */
let routing = 0;
window.addEventListener('hashchange', () => route());
function crumbs(p) {
  const parts = [], u = S.user; const siteTxt = p.s && p.s !== 'ALL' ? p.s : 'All sites';
  if (isAdmin()) parts.push(['Genex Infosys (' + siteTxt + ')', href({ v: 'home', s: p.s, g: p.g })]);
  if (p.tl) { const t = teamById(p.tl); parts.push([t ? t.name : p.tl, href({ v: 'team', tl: p.tl, g: p.g })]); }
  return parts;
}
async function route(first) {
  if (!S.user) return; const my = ++routing; const p = params(); const v = p.v || 'home';
  // role guard: a team leader can only ever see their own team
  if (isTl()) {
    const mine = S.user.tls; let bad = !['team', 'metric', 'person', 'pmetric', 'callback', 'observe', 'requests'].includes(v);
    if (v === 'team' && !mine.includes(p.tl)) bad = true;
    if (v === 'metric' && !(p.tl && mine.includes(p.tl))) bad = true;
    if (v === 'person' || v === 'pmetric') { const a = S.sum.agents.find(x => x.key === p.a); if (!a || !mine.includes(a.tl)) bad = true; }
    if (bad) { go({ v: 'team', tl: mine[0] }); return; }
  } else if (!isAdmin()) { showLogin(); return; }
  else if (v === 'require') { go({ v: 'home' }); return; }
  FX.glow(async () => {
    if (my !== routing) return;
    const view = $('#view'); view.innerHTML = '<div class="grid"><div class="skel"></div><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    document.querySelectorAll('#bottomNav a').forEach(a => a.classList.toggle('on', a.dataset.v === v || ((a.dataset.v === 'home' || a.dataset.v === 'team') && ['metric', 'team', 'person', 'pmetric'].includes(v))));
    FX.set(bgFor(v, p)); window.scrollTo(0, 0);
    try {
      const fn = VIEWS[v]; if (!fn) throw new Error('Unknown page');
      const r = await fn(p); if (my !== routing) return;
      $('#crumbs').innerHTML = (r.crumbs || []).map((c, i, a) => i < a.length - 1 ? `<a href="${c[1]}">${esc(c[0])}</a><span class="sep">&gt;</span>` : `<b>${esc(c[0])}</b>`).join('');
      view.innerHTML = r.html; if (r.bind) r.bind(view); countUp(view);
    } catch (err) { view.innerHTML = `<div class="panel glass">Something went wrong: ${esc(err.message)}</div>`; console.error(err); }
  });
}
function bgFor(v, p) {
  const k = p.k || '';
  if (v === 'callback') return 'ripples'; if (v === 'observe') return 'lens'; if (v === 'require' || v === 'requests') return 'digit'; if (v === 'settings') return 'honey';
  if (['ce', 'empathy', 'rtc', 'complaint'].includes(k)) return 'aurora'; if (['adherence', 'login', 'dkb', 'quiz'].includes(k)) return 'digit'; if (['aht', 'fcr', 'csat', 'escalation'].includes(k)) return 'waves'; if (k === 'break') return 'honey';
  return 'space';
}
function countUp(root) {
  root.querySelectorAll('[data-count]').forEach(el => {
    const to = +el.dataset.count, u = el.dataset.unit, t0 = performance.now(), D = FX.reduce ? 1 : 700;
    const f = t => { const x = Math.min(1, (t - t0) / D); el.textContent = fmt(to * (1 - Math.pow(1 - x, 3)), u); if (x < 1) requestAnimationFrame(f); }; requestAnimationFrame(f);
  });
}

/* ---------- shared components ---------- */
function card(lbl, valHtml, sub, st, go_, extra) { return `<div class="card glass st-${stCls(st) || 'na'} ${extra || ''}" data-go="${esc(go_ || '')}"><div class="lbl">${esc(lbl)}</div><div class="val">${valHtml}</div><div class="sub">${sub}</div></div>`; }
function bindCards(root) { root.querySelectorAll('[data-go]').forEach(c => { if (c.dataset.go) c.onclick = () => { location.hash = c.dataset.go; }; }); }
function chips(root, p) {
  return `<div class="chips">${[['ALL', 'All sites'], ...S.sum.sites.map(s => [s, s])].map(s => `<span class="chip ${(p.s || 'ALL') === s[0] ? 'on' : ''}" data-s="${s[0]}">${esc(s[1])}</span>`).join('')}</div>
  <div class="chips">${Object.keys(GROUPS).map(g => `<span class="chip ${(p.g || 'agent') === g ? 'on' : ''}" data-g="${g}">${GROUPS[g]}</span>`).join('')}</div>`;
}
function bindChips(root, p) { root.querySelectorAll('.chip[data-s]').forEach(c => c.onclick = () => go({ ...p, s: c.dataset.s })); root.querySelectorAll('.chip[data-g]').forEach(c => c.onclick = () => go({ ...p, g: c.dataset.g })); }
function table(id, cols, rows, opt = {}) {
  return `<div class="tools"><input data-f="${id}" placeholder="Filter..."><button class="btn ghost sm" data-csv="${id}">CSV</button></div><div class="tw"><table id="${id}"></table></div><div class="help" id="${id}-info"></div>`;
}
function mountTable(root, id, cols, rows, opt = {}) {
  const t = root.querySelector('#' + id); let sort = opt.sort || null, q = '', lim = 100;
  const val = (c, r) => c.val ? c.val(r) : (c.html ? c.html(r) : '');
  function draw() {
    let rs = rows.filter(r => !q || cols.some(c => String(val(c, r)).toLowerCase().includes(q)));
    if (sort) { const c = cols[sort.i]; rs = rs.slice().sort((a, b) => { const x = val(c, a), y = val(c, b); const nx = x == null || x === '-', ny = y == null || y === '-'; if (nx || ny) return nx - ny; return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * sort.d; }); }
    const shown = rs.slice(0, lim);
    t.innerHTML = `<thead><tr>${cols.map((c, i) => `<th data-i="${i}">${esc(c.label)}${sort && sort.i === i ? (sort.d > 0 ? ' &#9650;' : ' &#9660;') : ''}</th>`).join('')}</tr></thead><tbody>${shown.map(r => `<tr>${cols.map(c => { const cl = c.cls ? c.cls(r) : ''; return `<td class="${cl || ''}">${c.html ? c.html(r) : esc(val(c, r) == null ? '-' : val(c, r))}</td>`; }).join('')}</tr>`).join('')}</tbody>`;
    $('#' + id + '-info', root).innerHTML = `${rs.length} rows` + (rs.length > lim ? ` - <a class="lnk" id="${id}-more">show more</a>` : '');
    const m = $('#' + id + '-more', root); if (m) m.onclick = () => { lim += 100; draw(); };
    t.querySelectorAll('th').forEach(th => th.onclick = () => { const i = +th.dataset.i; sort = sort && sort.i === i ? { i, d: -sort.d } : { i, d: 1 }; draw(); });
  }
  root.querySelector(`[data-f="${id}"]`).oninput = e => { q = e.target.value.toLowerCase(); lim = 100; draw(); };
  root.querySelector(`[data-csv="${id}"]`).onclick = () => {
    const csv = [cols.map(c => c.label), ...rows.map(r => cols.map(c => { const v = val(c, r); return v == null ? '' : v; }))].map(r => r.map(x => '"' + String(x).replace(/"/g, '""') + '"').join(',')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })); a.download = id + '.csv'; a.click();
  };
  draw();
}
function metricCard(k, m, p, extra) {
  const hasMax = m.max != null;
  return card(m.label || k, `<span data-count="${m.value == null ? '' : m.value}" data-unit="${m.unit}">${m.value == null ? '-' : fmt(m.value, m.unit)}</span>`.replace('data-count=""', ''),
    `Target ${fmt(m.target, m.unit)}<br>${m.bonus ? (m.score != null ? 'Bonus ' + (m.score * 100).toFixed(0) + '%' : '') : pts(m.score, m.max)}${m.n != null ? '<br>Avg of ' + m.n + ' agents' : ''}`, m.status, extra || href({ ...p, v: 'metric', k }));
}

/* ---------- views ---------- */
const VIEWS = {};
VIEWS.home = async p => {
  const site = p.s || 'ALL', g = p.g || 'agent', o = (S.sum.office[site] || {})[g];
  const base = { v: 'home', s: site, g };
  let h = `<h2 class="pt">Office overview</h2>` + chips(null, base);
  if (!o) return { crumbs: [['Genex Infosys', '#']], html: h + '<div class="panel glass">No data for this selection.</div>', bind: v => bindChips(v, base) };
  const mp = { s: site, g };
  h += `<div class="grid">` + card('Final score', `<span data-count="${o.final_pct == null ? 0 : o.final_pct}" data-unit="pct">-</span>`, `Avg of ${o.final_n} qualified agents<br>${o.agents_active} active / ${o.agents_total} agents<br>${S.sum.teams.filter(t => (site === 'ALL' || t.site === site) && t.by_group[g]).length} team leaders`, finalStatus(o.final_pct), href({ ...mp, v: 'metric', k: 'final' }), 'blue');
  h += ORDER[g].filter(k => o.metrics[k]).map(k => metricCard(k, o.metrics[k], mp)).join('') + '</div>';
  const gr = o.grades || {}, tot = Object.values(gr).reduce((a, b) => a + b, 0) || 1;
  h += `<h3>Grade distribution (active agents)</h3><div class="panel glass"><div class="dist">${['A', 'B', 'C', 'D', 'Non-Qualified'].filter(x => gr[x]).map(x => `<i style="width:${gr[x] / tot * 100}%;background:${gradeColor(x)}">${esc(x === 'Non-Qualified' ? 'NQ' : x)} ${gr[x]}</i>`).join('')}</div><div class="help">NQ = Non-Qualified (final score not awarded by the sheet)</div></div>`;
  const tl = S.sum.teams.filter(t => (site === 'ALL' || t.site === site) && t.by_group[g] && t.by_group[g].final_pct != null).sort((a, b) => b.by_group[g].final_pct - a.by_group[g].final_pct);
  const row = (t, i) => `<div class="lb"><span class="n">${i}</span><div class="avatar s">${esc(initials(t.name))}</div><a class="grow lnk" href="${href({ v: 'team', tl: t.id, g, s: site })}">${esc(t.name)} <span class="muted">(${esc(t.site)})</span></a><b>${(t.by_group[g].final_pct * 100).toFixed(1)}%</b></div>`;
  h += `<h3>Team leader leaderboard</h3><div class="panel glass">${tl.slice(0, 5).map((t, i) => row(t, i + 1)).join('')}${tl.length > 8 ? '<div class="help">Bottom</div>' + tl.slice(-3).map((t, i) => row(t, tl.length - 2 + i)).join('') : tl.slice(5).map((t, i) => row(t, i + 6)).join('')}</div>`;
  h += `<h3>All team leaders</h3>` + table('tl-all', [], []);
  const cols = [{ label: 'Team leader', val: r => r.name, html: r => `<a href="${href({ v: 'team', tl: r.id, g, s: site })}">${esc(r.name)}</a>` }, { label: 'Site', val: r => r.site }, { label: 'Agents', val: r => r.by_group[g].agents_total }, { label: 'Final %', val: r => r.by_group[g].final_pct == null ? null : +(r.by_group[g].final_pct * 100).toFixed(1), cls: r => finalStatus(r.by_group[g].final_pct) }];
  const teams = S.sum.teams.filter(t => (site === 'ALL' || t.site === site) && t.by_group[g]);
  return { crumbs: [['Genex Infosys (' + (site === 'ALL' ? 'All sites' : site) + ')', '#']], html: h + `<div class="help">Method: mean of agents that have data; inactive agents excluded.</div>`, bind: v => { bindChips(v, base); bindCards(v); mountTable(v, 'tl-all', cols, teams, { sort: { i: 3, d: -1 } }); } };
};

function rankRows(rows, lower) { const r = rows.filter(x => x.score != null).sort((a, b) => b.score - a.score || (lower ? a.value - b.value : b.value - a.value)); r.forEach((x, i) => x.rank = i + 1); return rows; }
VIEWS.metric = async p => {
  const site = p.s || 'ALL', g = p.g || 'agent', k = p.k, base = { s: site, g };
  const baseCrumb = [['Genex Infosys (' + (site === 'ALL' ? 'All sites' : site) + ')', href({ v: 'home', ...base })]];
  const label = k === 'final' ? 'Final score' : ((S.sum.office.ALL[g] || {}).metrics || {})[k]?.label || k;
  if (p.tl) {
    const sh = await jget(`data/tl/${p.tl}.json`), t = teamById(p.tl);
    const ag = sh.agents.filter(a => a.group === g && a.status !== 'Inactive');
    const cr = [...(isAdmin() ? baseCrumb : []), [sh.name, href({ v: 'team', tl: p.tl, ...base })], [label, '#']];
    let rows, cols;
    if (k === 'final') { rows = ag.map(a => ({ a, pct: a.pct })); rows.sort((x, y) => (y.pct || 0) - (x.pct || 0)); rows.forEach((r, i) => r.rank = i + 1);
      cols = [{ label: 'Rank', val: r => r.rank }, { label: 'Agent', val: r => r.a.name, html: r => `<a href="${href({ v: 'person', a: r.a.key, tl: p.tl, g })}">${esc(r.a.name)}</a>` }, { label: 'EID', val: r => r.a.eid }, { label: 'Final %', val: r => r.pct == null ? null : +(r.pct * 100).toFixed(1), cls: r => finalStatus(r.pct) }, { label: 'Grade', val: r => r.a.grade }]; }
    else { rows = ag.map(a => { const m = a.metrics[k] || {}; return { a, m, value: typeof m.value === 'number' ? m.value : null, score: m.score }; }); rankRows(rows, (ag[0] && ag[0].metrics[k] || {}).lower_better);
      const u = (ag[0] && ag[0].metrics[k] || {}).unit;
      cols = [{ label: 'Rank', val: r => r.rank }, { label: 'Agent', val: r => r.a.name, html: r => `<a href="${href({ v: 'person', a: r.a.key, tl: p.tl, g })}">${esc(r.a.name)}</a>` }, { label: 'Skill', val: r => r.a.skill }, { label: 'Value', val: r => r.value, html: r => fmt(r.value, u) }, { label: 'Target', val: r => r.m.target, html: r => fmt(r.m.target, u) }, { label: 'KPI pts', val: r => r.score, html: r => r.score == null ? '-' : r.score.toFixed(2) }, { label: 'Max', val: r => r.m.max, html: r => r.m.max == null ? '-' : r.m.max.toFixed(2) }, { label: 'Status', val: r => r.m.status || 'na', html: r => `<span class="pill ${stCls(r.m.status)}">${esc(r.m.status || 'n/a')}</span>` }]; }
    return { crumbs: cr, html: `<h2 class="pt">${esc(label)} - ${esc(sh.name)}</h2>` + table('mt', cols, rows) + `<div class="help">Agents with no data for this metric are listed without value and rank.</div>`, bind: v => mountTable(v, 'mt', cols, rows, { sort: { i: 0, d: 1 } }) };
  }
  const teams = S.sum.teams.filter(t => (site === 'ALL' || t.site === site) && t.by_group[g]);
  let rows, cols;
  const tlink = r => `<a href="${href({ v: 'team', tl: r.t.id, ...base })}">${esc(r.t.name)}</a>`;
  if (k === 'final') {
    const keys = ORDER[g].filter(x => (S.sum.office[site][g].metrics[x] || {}).max != null);
    rows = teams.map(t => ({ t })); rows.sort((a, b) => (b.t.by_group[g].final_pct || 0) - (a.t.by_group[g].final_pct || 0)); rows.forEach((r, i) => r.rank = i + 1);
    cols = [{ label: 'Rank', val: r => r.rank }, { label: 'Team leader', val: r => r.t.name, html: tlink }, { label: 'Agents', val: r => r.t.by_group[g].agents_total }, { label: 'Final %', val: r => r.t.by_group[g].final_pct == null ? null : +(r.t.by_group[g].final_pct * 100).toFixed(1), cls: r => finalStatus(r.t.by_group[g].final_pct) },
      ...keys.map(x => ({ label: (S.sum.office[site][g].metrics[x].label || x) + ' pts', val: r => { const m = r.t.by_group[g].metrics[x]; return m && m.score != null ? +m.score.toFixed(3) : null; }, cls: r => (r.t.by_group[g].metrics[x] || {}).status }))];
  } else {
    rows = teams.map(t => { const m = t.by_group[g].metrics[k] || {}; return { t, m, value: m.value, score: m.score }; });
    const lb = ((S.sum.office[site][g].metrics || {})[k] || {}).lower_better; rankRows(rows, lb); const u = ((S.sum.office[site][g].metrics || {})[k] || {}).unit;
    cols = [{ label: 'Rank', val: r => r.rank }, { label: 'Team leader', val: r => r.t.name, html: tlink }, { label: 'Agents', val: r => r.t.by_group[g].agents_total }, { label: 'With data', val: r => r.m.n }, { label: 'Value', val: r => r.value, html: r => fmt(r.value, u) }, { label: 'Target', val: r => r.m.target, html: r => fmt(r.m.target, u) }, { label: 'KPI pts', val: r => r.score, html: r => r.score == null ? '-' : r.score.toFixed(2) }, { label: 'Max', val: r => r.m.max, html: r => r.m.max == null ? '-' : r.m.max.toFixed(2) }, { label: 'Status', val: r => r.m.status || 'na', html: r => `<span class="pill ${stCls(r.m.status)}">${esc(r.m.status || 'n/a')}</span>` }, { label: 'Trend', val: () => 'n/a' }];
  }
  return { crumbs: [...baseCrumb, [label, '#']], html: `<h2 class="pt">${esc(label)} - by team leader</h2>` + table('mt', cols, rows) + `<div class="help">Trend vs previous month: not available (only one month in the data). Averages = mean of agents with data.</div>`, bind: v => mountTable(v, 'mt', cols, rows, { sort: { i: 0, d: 1 } }) };
};

VIEWS.team = async p => {
  const g = p.g || 'agent', site = p.s || 'ALL', sh = await jget(`data/tl/${p.tl}.json`), t = teamById(p.tl), tg = t.by_group[g];
  const base = { v: 'team', tl: p.tl, g, s: site };
  const crumbs = (isAdmin() ? [['Genex Infosys (' + (site === 'ALL' ? 'All sites' : site) + ')', href({ v: 'home', s: site, g })]] : []).concat([[sh.name, '#']]);
  let h = `<h2 class="pt">${esc(sh.name)} <span class="muted">(${esc(sh.site)})</span></h2><div class="chips">${Object.keys(t.by_group).map(x => `<span class="chip ${x === g ? 'on' : ''}" data-g="${x}">${GROUPS[x]} (${t.by_group[x].agents_total})</span>`).join('')}</div>`;
  if (!tg) return { crumbs, html: h + '<div class="panel glass">No agents in this group.</div>', bind: v => bindChips(v, base) };
  const o = (S.sum.office[sh.site] || S.sum.office.ALL)[g], mp = { tl: p.tl, g, s: site };
  h += `<div class="grid">` + card('Final score', `<span data-count="${tg.final_pct || 0}" data-unit="pct">-</span>`, `Team vs site avg ${o.final_pct != null ? (o.final_pct * 100).toFixed(1) + '%' : '-'}<br>${tg.agents_active} active agents`, finalStatus(tg.final_pct), href({ ...mp, v: 'metric', k: 'final' }), 'blue');
  h += ORDER[g].filter(k => tg.metrics[k]).map(k => { const m = tg.metrics[k], om = o.metrics[k] || {}; return card(m.label, `<span data-count="${m.value == null ? 0 : m.value}" data-unit="${m.unit}">-</span>`, `Site avg ${fmt(om.value, m.unit)}<br>${m.bonus ? '' : pts(m.score, m.max)}<br>Avg of ${m.n} agents`, m.status, href({ ...mp, v: 'metric', k })); }).join('') + '</div>';
  const ag = sh.agents.filter(a => a.group === g);
  const top = ag.filter(a => a.status !== 'Inactive' && a.pct != null && a.qualification === 'Qualified').sort((a, b) => b.pct - a.pct).slice(0, 5);
  h += `<h3>Team leaderboard</h3><div class="panel glass">${top.map((a, i) => `<div class="lb"><span class="n">${i + 1}</span><div class="avatar s">${esc(initials(a.name))}</div><a class="grow lnk" href="${href({ v: 'person', a: a.key, tl: p.tl, g })}">${esc(a.name)}</a><b>${(a.pct * 100).toFixed(1)}%</b></div>`).join('') || '<div class="muted">No qualified agents.</div>'}</div>`;
  const keys = ORDER[g].filter(k => tg.metrics[k] && !tg.metrics[k].bonus);
  h += `<h3>Needs attention</h3><div class="panel glass">${keys.map(k => { const bad = ag.filter(a => a.status !== 'Inactive' && a.metrics[k] && a.metrics[k].status === 'bad').length; return bad ? `<div class="lb"><span class="grow">${esc(tg.metrics[k].label)}</span><a class="lnk" href="${href({ ...mp, v: 'metric', k })}">${bad} agents with zero points</a></div>` : ''; }).join('') || '<div class="muted">Nothing flagged.</div>'}</div>`;
  h += `<h3>Agents</h3>` + table('ag', [], []);
  const cols = [{ label: 'Agent', val: r => r.name, html: r => `<a href="${href({ v: 'person', a: r.key, tl: p.tl, g })}">${esc(r.name)}</a>` }, { label: 'EID', val: r => r.eid }, { label: 'Skill', val: r => r.skill }, { label: 'Status', val: r => r.status }, { label: 'Qualified', val: r => r.qualification }, { label: 'Final %', val: r => r.pct == null ? null : +(r.pct * 100).toFixed(1), cls: r => finalStatus(r.pct) }, { label: 'Grade', val: r => r.grade },
    ...keys.map(k => ({ label: tg.metrics[k].label, val: r => { const v = r.metrics[k] && r.metrics[k].value; return typeof v === 'number' ? +v.toFixed(4) : null; }, html: r => fmt(r.metrics[k] && r.metrics[k].value, tg.metrics[k].unit), cls: r => r.metrics[k] && r.metrics[k].status }))];
  return { crumbs, html: h, bind: v => { bindChips(v, base); bindCards(v); mountTable(v, 'ag', cols, ag, { sort: { i: 5, d: -1 } }); } };
};

VIEWS.person = async p => {
  const a = await jget(`data/agent/${p.a}.json`); const g = a.group, site = p.s || 'ALL', tlId = a.tl_id;
  const crumbs = []; if (isAdmin()) crumbs.push(['Genex Infosys (' + (site === 'ALL' ? 'All sites' : site) + ')', href({ v: 'home', s: site, g })]); crumbs.push([a.tl_name, href({ v: 'team', tl: tlId, g })]);
  crumbs.push([a.name, '#']);
  const mp = { a: p.a, tl: p.tl || tlId, g };
  let h = '';
  h += `<button class="btn ghost sm" onclick="history.back()">&#x2190; Back to team</button>`;
  h += `<div class="phead glass"><div class="avatar">${esc(initials(a.name))}</div><div style="flex:1;min-width:0"><h2>${esc(a.name)}</h2><div class="meta">EID ${esc(a.eid)} | ${esc(a.genex || '')}<br>TL: <a class="lnk" href="${href({ v: 'team', tl: tlId, g })}">${esc(a.tl_name)}</a> | ${esc(a.site)}${a.skill ? ' | ' + esc(a.skill) : ''}<br>${esc(a.status)} | ${esc(a.qualification)} | Month ${esc(a.month)}</div></div><div style="text-align:right"><div class="big">${a.pct != null ? (a.pct * 100).toFixed(1) + '%' : '-'}</div><span class="pill" style="background:${gradeColor(a.grade)}">${esc(a.grade || '-')}</span><div class="help">Rank ${esc(a.rank == null ? '-' : a.rank)}</div></div></div>`;
  if (a.qualification !== 'Qualified' && a.status !== 'Inactive') h += `<div class="banner">Final score is not awarded for this month by the KPI sheet (Non-Qualified).</div>`;
  h += `<div class="grid">` + ORDER[g].filter(k => a.metrics[k]).map(k => { const m = a.metrics[k]; return card(m.label, m.value == null ? '-' : fmt(m.value, m.unit), `Target ${fmt(m.target, m.unit)}<br>${m.bonus ? (m.score != null ? 'Bonus ' + (m.score * 100).toFixed(0) + '%' : '') : pts(m.score, m.max)}`, m.status, href({ ...mp, v: 'pmetric', k }), 'blue'); }).join('');
  h += card('Attendance', `${a.att.present == null ? '-' : a.att.present}/${a.att.roster == null ? '-' : a.att.roster}`, `Target ${fmt(a.att.target95, 'count')} days<br>Achievement ${fmt(a.att.achievement, 'pct')}`, a.att.achievement >= .95 ? 'good' : 'mid', href({ ...mp, v: 'pmetric', k: 'att' }), 'blue');
  h += card('Lag hours', a.lag_hours == null ? '-' : fmt(a.lag_hours, 'hours'), 'Target ready - system ready', a.lag_hours === 0 ? 'good' : a.lag_hours == null ? 'na' : 'mid', href({ ...mp, v: 'pmetric', k: 'lag' }), 'blue');
  h += card('KPI breakdown', '&#x1F4CB;', 'Every parameter', '', href({ ...mp, v: 'pmetric', k: 'all' }), 'blue') + '</div>';
  return { crumbs, html: h, bind: v => bindCards(v) };
};

VIEWS.pmetric = async p => {
  const a = await jget(`data/agent/${p.a}.json`), k = p.k, g = a.group, tlId = a.tl_id;
  const crumbs = []; if (isAdmin()) crumbs.push(['Genex Infosys', href({ v: 'home', g })]); crumbs.push([a.tl_name, href({ v: 'team', tl: tlId, g })]);
  crumbs.push([a.name, href({ v: 'person', a: p.a, tl: p.tl, g })]);
  const back = `<button class="btn ghost sm" onclick="history.back()">&#x2190; Back</button>`;
  let title, body;
  const row = (l, v, cl) => `<tr><td>${esc(l)}</td><td class="${cl || ''}">${v}</td></tr>`;
  if (k === 'all') {
    title = 'KPI breakdown';
    body = `<div class="tw"><table><thead><tr><th>Parameter</th><th>Actual</th><th>Target</th><th>KPI score</th><th>Max</th><th>Status</th></tr></thead><tbody>${ORDER[g].filter(x => a.metrics[x]).map(x => { const m = a.metrics[x]; return `<tr><td>${esc(m.label)}</td><td>${fmt(m.value, m.unit)}</td><td>${fmt(m.target, m.unit)}</td><td>${m.score == null ? '-' : m.bonus ? (m.score * 100).toFixed(0) + '% bonus' : m.score.toFixed(2)}</td><td>${m.max == null ? '-' : m.max.toFixed(2)}</td><td class="${stCls(m.status)}">${esc(m.status || (m.bonus ? 'bonus' : 'n/a'))}</td></tr>`; }).join('')}</tbody></table></div><div class="panel glass"><div class="kv"><span>Total score</span><b>${a.total_score == null ? '-' : a.total_score.toFixed(2)}</b><span>Total scorable</span><b>${a.total_scorable == null ? '-' : a.total_scorable}</b><span>Bonus (achievable)</span><b>${a.achievable_bonus == null ? '-' : a.achievable_bonus.toFixed(3)}</b><span>Final score</span><b>${a.final_score == null ? '-' : a.final_score.toFixed(3)}</b><span>Final %</span><b>${a.pct == null ? '-' : (a.pct * 100).toFixed(1) + '%'}</b><span>Grade</span><b>${esc(a.grade || '-')}</b></div></div>`;
  } else if (k === 'att') {
    title = 'Attendance'; body = `<div class="panel glass"><div class="kv"><span>Roster days</span><b>${esc(a.att.roster == null ? '-' : a.att.roster)}</b><span>Present</span><b>${esc(a.att.present == null ? '-' : a.att.present)}</b><span>Target (95%)</span><b>${esc(a.att.target95 == null ? '-' : a.att.target95)}</b><span>Achievement</span><b>${fmt(a.att.achievement, 'pct')}</b><span>NTR days</span><b>${esc(a.att.ntr_days == null ? '-' : a.att.ntr_days)}</b></div><p class="help">Per-date attendance is not in this workbook.</p></div>`;
  } else if (k === 'lag') {
    title = 'Lag'; const l = a.metrics.login || {}; body = `<div class="panel glass"><div class="kv"><span>Target login hours</span><b>${fmt(l.target_hours, 'hours')}</b><span>Ready hours</span><b>${fmt(l.ready_hours, 'hours')}</b><span>Lag hours</span><b>${a.lag_hours == null ? '-' : fmt(a.lag_hours, 'hours')}</b></div><p class="help">Day-by-day lag is not in this workbook.</p></div>`;
  } else {
    const m = a.metrics[k]; if (!m) throw new Error('Unknown metric'); title = m.label;
    body = `<div class="panel glass"><div class="big">${fmt(m.value, m.unit)}</div><span class="pill ${stCls(m.status)}">${esc(m.status || 'n/a')}</span><table><tbody>${row('Actual', fmt(m.value, m.unit))}${row('Target', fmt(m.target, m.unit))}${m.bonus ? row('Bonus / penalty', m.score == null ? '-' : (m.score * 100).toFixed(0) + '%') : row('KPI score', m.score == null ? '-' : m.score.toFixed(2)) + row('Maximum', m.max == null ? '-' : m.max.toFixed(2))}${k === 'login' ? row('Target hours', fmt(m.target_hours, 'hours')) + row('Ready hours', fmt(m.ready_hours, 'hours')) : ''}</tbody></table><p class="help">Call-level / day-level details for this parameter are not in this workbook.</p></div>`;
  }
  return { crumbs: [...crumbs, [title, '#']], html: `${back}<h2 class="pt">${esc(title)}</h2>${body}` };
};

/* forms / admin pages come from forms.js */
['callback', 'observe', 'require', 'requests', 'settings'].forEach(n => VIEWS[n] = async p => window.Forms[n](p, { S, esc, go, href, toast, fmt, ORDER, teamById, dhaka, isAdmin, jget, initials, myTls }));

/* ---------- boot ---------- */
(async function boot() {
  FX.set('space');
  document.querySelectorAll('.brand-logo').forEach(e => e.innerHTML = logoHtml());
  try { await loadBase(); } catch (e) { $('#lerr').textContent = 'Data not found. Run scripts/build_data.py first. (' + e.message + ')'; }
  const sess = sessionStorage.getItem('gx_sess');
  $('#login').classList.remove('hidden');
  if (sess && S.sum) { S.user = JSON.parse(sess); $('#login').classList.add('hidden'); startApp(); }
  else showLogin();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
document.addEventListener('click', e => { if (e.target.id === 'savekey') { sessionStorage.setItem('gx_adminkey', $('#tlkey').value); route(); } });
window.GX = { S };
})();
