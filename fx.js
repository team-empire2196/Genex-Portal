/* Backgrounds (canvas), page-change logo glow, lite mode. */
(function () {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) document.documentElement.classList.add('reduce');
  const lite = (navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) || reduce;
  const cv = document.getElementById('bg'), cx = cv.getContext('2d');
  let W = 0, H = 0, raf = 0, mode = '', st = {}, t0 = 0;
  function size() { W = cv.width = innerWidth; H = cv.height = innerHeight; }
  addEventListener('resize', size); size();
  const R = (a, b) => a + Math.random() * (b - a);
  const dark = () => document.body.classList.contains('theme-dark');
  const N = n => Math.round(n * (lite ? 0.35 : 1));
  const init = {
    space() { st.stars = Array.from({ length: N(110) }, () => ({ x: R(0, W), y: R(0, H), r: R(.3, 1.6), s: R(.05, .4), p: R(0, 6) }));
      st.planets = [{ x: W * .8, y: H * .22, r: 16, c: '#4aa3ff' }, { x: W * .12, y: H * .72, r: 10, c: '#f2c14e' }, { x: W * .55, y: H * .9, r: 7, c: '#ff7a7a' }];
      st.meteor = null; st.nextMeteor = 1000; st.hole = { x: W * .9, y: H * .85 }; },
    aurora() { st.b = Array.from({ length: 4 }, (_, i) => ({ y: H * (.2 + i * .15), h: R(60, 140), p: R(0, 6), c: ['#22d3ee', '#34d399', '#818cf8', '#f472b6'][i] })); },
    digit() { st.cols = Array.from({ length: N(Math.ceil(W / 18)) }, (_, i) => ({ x: i * (W / N(Math.ceil(W / 18))), y: R(-H, 0), v: R(1.5, 4) })); },
    waves() { st.p = 0; },
    ripples() { st.rip = []; st.next = 0; },
    lens() { st.y = 0; st.lines = Array.from({ length: N(26) }, () => ({ x: R(0, W), y: R(0, H), w: R(60, 220) })); },
    honey() { st.p = 0; }
  };
  const draw = {
    space(t) { cx.fillStyle = dark() ? '#06112a' : '#dfe9ff'; cx.fillRect(0, 0, W, H);
      st.stars.forEach(s => { s.y += s.s; if (s.y > H) s.y = 0; cx.globalAlpha = .4 + .6 * Math.abs(Math.sin(t / 900 + s.p)); cx.fillStyle = dark() ? '#fff' : '#3a5fa8'; cx.beginPath(); cx.arc(s.x, s.y, s.r, 0, 7); cx.fill(); });
      cx.globalAlpha = .85; st.planets.forEach(p => { const g = cx.createRadialGradient(p.x - p.r / 3, p.y - p.r / 3, 1, p.x, p.y, p.r); g.addColorStop(0, '#fff'); g.addColorStop(1, p.c); cx.fillStyle = g; cx.beginPath(); cx.arc(p.x, p.y, p.r, 0, 7); cx.fill(); });
      const h = st.hole; cx.globalAlpha = .7; cx.strokeStyle = '#f2c14e'; cx.lineWidth = 2; cx.beginPath(); cx.ellipse(h.x, h.y, 14, 5, t / 2000, 0, 7); cx.stroke(); cx.fillStyle = '#000'; cx.beginPath(); cx.arc(h.x, h.y, 4, 0, 7); cx.fill();
      if (!st.meteor && t > st.nextMeteor) { st.meteor = { x: R(W * .3, W), y: R(0, H * .3), l: 0 }; }
      if (st.meteor) { const m = st.meteor; m.x -= 9; m.y += 5; m.l++; cx.globalAlpha = 1; cx.strokeStyle = '#ffe9ad'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(m.x, m.y); cx.lineTo(m.x + 60, m.y - 33); cx.stroke(); if (m.l > 70) { st.meteor = null; st.nextMeteor = t + 5000; } }
      cx.globalAlpha = 1; },
    aurora(t) { cx.fillStyle = dark() ? '#06112a' : '#e6f4ff'; cx.fillRect(0, 0, W, H); st.b.forEach(b => { cx.beginPath(); cx.moveTo(0, b.y); for (let x = 0; x <= W; x += 20) cx.lineTo(x, b.y + Math.sin(x / 120 + t / 1500 + b.p) * 40); cx.lineTo(W, b.y + b.h); cx.lineTo(0, b.y + b.h); cx.closePath(); cx.globalAlpha = dark() ? .18 : .22; cx.fillStyle = b.c; cx.fill(); }); cx.globalAlpha = 1; },
    digit() { cx.fillStyle = dark() ? 'rgba(6,17,42,.18)' : 'rgba(234,241,255,.25)'; cx.fillRect(0, 0, W, H); cx.font = '14px monospace'; cx.fillStyle = dark() ? '#22d3ee' : '#0e7490';
      st.cols.forEach(c => { cx.globalAlpha = .75; cx.fillText(Math.random() > .5 ? '1' : '0', c.x, c.y); c.y += c.v; if (c.y > H) c.y = R(-100, 0); }); cx.globalAlpha = 1; },
    waves(t) { cx.fillStyle = dark() ? '#06112a' : '#e6f0ff'; cx.fillRect(0, 0, W, H); ['#22d3ee', '#a855f7', '#f2c14e'].forEach((c, i) => { cx.strokeStyle = c; cx.lineWidth = 2; cx.shadowColor = c; cx.shadowBlur = 8; cx.beginPath(); for (let x = 0; x <= W; x += 8) { const y = H * (.35 + i * .15) + Math.sin(x / 90 + t / 700 + i) * 26; x ? cx.lineTo(x, y) : cx.moveTo(x, y); } cx.stroke(); }); cx.shadowBlur = 0; },
    ripples(t) { cx.fillStyle = dark() ? '#06112a' : '#e8efff'; cx.fillRect(0, 0, W, H); if (t > st.next) { st.rip.push({ x: R(W * .2, W * .8), y: R(H * .2, H * .8), r: 0 }); st.next = t + 900; }
      st.rip = st.rip.filter(r => r.r < 160); st.rip.forEach(r => { r.r += 1.6; cx.strokeStyle = `rgba(242,193,78,${1 - r.r / 160})`; cx.lineWidth = 2; cx.beginPath(); cx.arc(r.x, r.y, r.r, 0, 7); cx.stroke(); }); },
    lens(t) { cx.fillStyle = dark() ? '#06112a' : '#e8efff'; cx.fillRect(0, 0, W, H); cx.strokeStyle = 'rgba(150,180,255,.25)'; st.lines.forEach(l => { cx.beginPath(); cx.moveTo(l.x, l.y); cx.lineTo(l.x + l.w, l.y); cx.stroke(); });
      st.y = (st.y + 1.6) % H; cx.fillStyle = 'rgba(242,193,78,.18)'; cx.fillRect(0, st.y, W, 3); const x = W / 2 + Math.sin(t / 1200) * W * .3; cx.strokeStyle = '#f2c14e'; cx.lineWidth = 3; cx.beginPath(); cx.arc(x, H * .4, 34, 0, 7); cx.stroke(); cx.beginPath(); cx.moveTo(x + 24, H * .4 + 24); cx.lineTo(x + 46, H * .4 + 46); cx.stroke(); },
    honey(t) { cx.fillStyle = dark() ? '#06112a' : '#e8efff'; cx.fillRect(0, 0, W, H); const s = 30; for (let y = 0, row = 0; y < H + s; y += s * .88, row++) for (let x = (row % 2) * s * .86; x < W + s; x += s * 1.73) { const a = .06 + .1 * Math.max(0, Math.sin(t / 900 - (x + y) / 160)); cx.strokeStyle = `rgba(242,193,78,${a})`; cx.beginPath(); for (let k = 0; k < 6; k++) cx.lineTo(x + s * .86 * Math.cos(k * 1.047 + .52), y + s * .86 * Math.sin(k * 1.047 + .52)); cx.closePath(); cx.stroke(); } }
  };
  function loop(t) { raf = requestAnimationFrame(loop); (draw[mode] || draw.space)(t); }
  function set(name) { name = init[name] ? name : (name === 'digit' ? 'digit' : 'space'); if (name === mode) return; mode = name; st = {}; init[name]({}) ; cancelAnimationFrame(raf); if (reduce) { (draw[mode])(0); return; } raf = requestAnimationFrame(loop); }
  // fix: init functions use st directly
  function glow(fn) {
    const g = document.getElementById('glow'); if (reduce || location.search.includes('fast')) { fn(); return; }
    g.classList.remove('on'); void g.offsetWidth; g.querySelectorAll('.glow-logo,.ring').forEach(e => { e.style.animation = 'none'; void e.offsetWidth; e.style.animation = ''; });
    g.classList.add('on'); setTimeout(() => { fn(); setTimeout(() => g.classList.remove('on'), 250); }, 800);
  }
  window.FX = { set, glow, lite, reduce };
})();
