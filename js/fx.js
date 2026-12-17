// Visual effects that sit around the 3D: panel headers, reveals, counters,
// text scramble, typing, spotlight, the app showcase and the animated intro backgrounds.
document.documentElement.classList.add('js');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const sfx = (name, ...a) => { const S = window.SFX; if (S && S.on) S[name](...a); };

/* ---------------------------------------------------------------- panel headers */
for (const story of $$('.story')) {
  const panels = $$('.panel', story);
  panels.forEach((p, i) => {
    const h = document.createElement('div');
    h.className = 'ph';
    h.innerHTML = `<i></i><span></span><em>${String(i + 1).padStart(2, '0')} / ${String(panels.length).padStart(2, '0')}</em>`;
    h.querySelector('span').textContent = p.dataset.label || '';
    p.prepend(h);
  });
}

/* ---------------------------------------------------------------- counters */
function runCount(el) {
  if (el.dataset.done) return; el.dataset.done = 1;
  const to = parseFloat(el.dataset.count), dec = +(el.dataset.dec || 0), suf = el.dataset.suffix || '';
  const fmt = v => (dec ? v.toFixed(dec) : Math.round(v).toLocaleString('en-US')) + suf;
  if (reduce) { el.textContent = fmt(to); return; }
  const t0 = performance.now(), dur = 1400;
  const step = now => {
    const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(to * e);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ---------------------------------------------------------------- text scramble */
const GLYPHS = '01<>/\\[]{}=+*#%&ABCDEFGHJKLMNPQRSTUVWXYZ';
function scramble(el) {
  if (el.dataset.done || reduce) return; el.dataset.done = 1;
  const nodes = [];
  const walk = n => n.childNodes.forEach(c => c.nodeType === 3 ? nodes.push(c) : walk(c));
  walk(el);
  const finals = nodes.map(n => n.textContent);
  const t0 = performance.now(), dur = 900;
  const tick = now => {
    const k = Math.min(1, (now - t0) / dur);
    nodes.forEach((n, i) => {
      const f = finals[i], reveal = Math.floor(f.length * k);
      let s = f.slice(0, reveal);
      for (let j = reveal; j < f.length; j++) s += f[j] === ' ' ? ' ' : GLYPHS[(Math.random() * GLYPHS.length) | 0];
      n.textContent = s;
    });
    if (k < 1) requestAnimationFrame(tick); else nodes.forEach((n, i) => (n.textContent = finals[i]));
  };
  requestAnimationFrame(tick);
}

/* ---------------------------------------------------------------- typing */
function typeOut(el, speed = 22) {
  if (el.dataset.done || reduce) return; el.dataset.done = 1;
  const target = el.querySelector('code') || el;
  const full = target.textContent; target.textContent = '';
  let i = 0;
  const go = () => { target.textContent = full.slice(0, ++i) + (i < full.length ? '▍' : ''); if (i < full.length) setTimeout(go, speed); };
  go();
}

/* ---------------------------------------------------------------- reveal observer */
const io = new IntersectionObserver(entries => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    const el = e.target;
    el.classList.add('in');
    if (el.classList.contains('intro')) sfx('whoosh'); else if (el.querySelector(':scope > .panel')) sfx('tick');
    // panels are clipped while hidden, so their step is observed and passes the class on
    $$(':scope > .panel', el).forEach(p => p.classList.add('in'));
    $$('[data-count]', el).forEach(runCount);
    $$('[data-scramble]', el).forEach(scramble);
    $$('[data-typed]', el).forEach(c => typeOut(c, 14));
    io.unobserve(el);
  }
}, { threshold: 0.12 });
$$('.step, .intro, .reveal, .hero, .mini, .contact').forEach(el => io.observe(el));
// hero starts right away
const role = document.querySelector('[data-type]');
if (role) setTimeout(() => typeOut(role, 28), 400);

/* ---------------------------------------------------------------- spotlight */
const spot = document.getElementById('spot');
if (!reduce) {
  addEventListener('pointermove', e => {
    if (spot) spot.style.transform = `translate(${e.clientX - 260}px, ${e.clientY - 260}px)`;
    const p = e.target.closest && e.target.closest('.panel');
    if (p) { const r = p.getBoundingClientRect(); p.style.setProperty('--mx', `${e.clientX - r.left}px`); p.style.setProperty('--my', `${e.clientY - r.top}px`); }
  }, { passive: true });
}

/* ---------------------------------------------------------------- hover sounds */
document.addEventListener('pointerover', e => {
  const el = e.target.closest && e.target.closest('.tiles div, .icons div, .chips li, .mini, .links a, .topbar nav a, .fbs span, .kpis div, .couple div, .tri figure, .gallery figure');
  if (el && !el.contains(e.relatedTarget)) sfx('blip', 1500 + Math.random() * 400);
});
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('[role=tab], .seg button')) sfx('blip', 900); });

/* ---------------------------------------------------------------- confusion matrix */
for (const cm of $$('[data-cm]')) {
  const cells = [];
  for (let i = 0; i < 25; i++) { const c = document.createElement('i'); cm.appendChild(c); cells.push(c); }
  const paint = t => cells.forEach((c, k) => {
    const r = Math.floor(k / 5), q = k % 5, diag = r === q;
    const v = diag ? 0.62 + 0.3 * (0.5 + 0.5 * Math.sin(t + r)) : 0.04 + 0.16 * (0.5 + 0.5 * Math.sin(t * 1.3 + k * 1.7));
    c.style.background = diag ? `rgba(62,230,255,${v})` : `rgba(255,90,60,${v})`;
    c.textContent = r === 0 && q === 0 ? 'OK' : '';
  });
  paint(0);
  if (!reduce) setInterval(() => paint(performance.now() / 900), 600);
}

/* ---------------------------------------------------------------- app showcase */
for (const sc of $$('[data-showcase]')) {
  const tabs = $$('[role=tab]', sc), imgs = $$('.screen img', sc);
  let cur = 0, timer = null, visible = false;
  const show = i => {
    cur = i;
    tabs.forEach((t, j) => { t.setAttribute('aria-selected', j === i); if (j === i) { t.style.animation = 'none'; t.offsetHeight; t.style.animation = ''; } });
    imgs.forEach((im, j) => im.classList.toggle('on', j === i));
    // restart the progress line
    const sel = tabs[i]; sel.classList.remove('rs'); void sel.offsetWidth; sel.classList.add('rs');
  };
  const loop = () => { clearInterval(timer); if (!reduce && visible) timer = setInterval(() => show((cur + 1) % tabs.length), 4000); };
  tabs.forEach((t, i) => t.addEventListener('click', () => { show(i); loop(); }));
  sc.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { show((cur + 1) % tabs.length); tabs[cur].focus(); loop(); e.preventDefault(); }
    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { show((cur + tabs.length - 1) % tabs.length); tabs[cur].focus(); loop(); e.preventDefault(); }
  });
  new IntersectionObserver(es => { visible = es[0].isIntersecting; loop(); }, { threshold: 0.3 }).observe(sc);
}

/* ---------------------------------------------------------------- sensor console */
for (const con of $$('[data-console]')) {
  const tabs = $$('[role=tab]', con);
  const pick = t => {
    tabs.forEach(x => { const on = x === t; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; document.getElementById(x.getAttribute('aria-controls')).hidden = !on; });
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => pick(t));
    t.addEventListener('keydown', e => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (d) { const n = tabs[(i + d + tabs.length) % tabs.length]; pick(n); n.focus(); e.preventDefault(); }
    });
  });
  pick(tabs[0]);
}
for (const ba of $$('[data-ba]')) {
  const range = ba.querySelector('input');
  const set = () => ba.style.setProperty('--pos', range.value + '%');
  range.addEventListener('input', set); set();
  // a short sweep the first time it is seen, to show it can be dragged
  new IntersectionObserver((es, ob) => {
    if (!es[0].isIntersecting || reduce) return; ob.disconnect();
    const t0 = performance.now();
    const go = now => { const k = Math.min(1, (now - t0) / 1800); range.value = 50 + 32 * Math.sin(k * Math.PI * 2) * (1 - k); set(); if (k < 1) requestAnimationFrame(go); };
    requestAnimationFrame(go);
  }, { threshold: 0.5 }).observe(ba);
  const seg = ba.parentElement.querySelector('.seg');
  if (seg) $$('button', seg).forEach(b => b.addEventListener('click', () => {
    $$('button', seg).forEach(x => x.setAttribute('aria-pressed', x === b));
    $$('img', ba).forEach(im => { im.src = im.dataset[b.dataset.state]; });
    const lbl = b.dataset.state === 'rest' ? 'at rest' : 'during a contraction';
    ba.querySelector('.ba-before').alt = `Raw EMG from the Arduino serial plotter ${lbl}`;
    ba.querySelector('.ba-after img').alt = `Filtered EMG and RMS envelope in Python ${lbl}`;
  }));
}

/* ---------------------------------------------------------------- rack slot map */
for (const box of $$('[data-slots]')) {
  let seed = 9; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const cells = Array.from({ length: 54 }, () => { const i = document.createElement('i'); box.appendChild(i); return i; });
  const full = cells.map(() => r() < 0.45);
  const paint = () => cells.forEach((c, i) => c.classList.toggle('full', full[i]));
  paint();
  let scan = 0, phase = 0;
  setInterval(() => {
    if (reduce) return;
    cells.forEach(c => c.classList.remove('target'));
    // walk the table like the PLC: bottom row first, left to right
    const order = []; for (let row = 5; row >= 0; row--) for (let col = 0; col < 9; col++) order.push(row * 9 + col);
    const idx = order[scan % 54];
    cells[idx].classList.add('target');
    if (!full[idx]) { full[idx] = true; phase++; paint(); scan = 0; if (phase > 12) { full.forEach((_, i) => (full[i] = r() < 0.45)); phase = 0; paint(); } }
    else scan++;
  }, 140);
}

/* ---------------------------------------------------------------- canvases */
const DPR = Math.min(devicePixelRatio || 1, 1.5);
const live = new Set();
const canvases = [];
function register(cv, kind) {
  const item = { cv, kind, ctx: cv.getContext('2d'), w: 0, h: 0, t: Math.random() * 10, seed: {} };
  canvases.push(item);
  new IntersectionObserver(es => { es[0].isIntersecting ? live.add(item) : live.delete(item); }, { rootMargin: '100px' }).observe(cv);
}
$$('.intro').forEach(s => { const c = s.querySelector('.fxbg'); if (c) register(c, s.dataset.fx); });
$$('canvas[data-fx]').forEach(c => register(c, c.dataset.fx));
$$('canvas[data-scope]').forEach(c => register(c, 'scope'));
$$('canvas[data-sensor]').forEach(c => register(c, c.dataset.sensor));

function fit(it) {
  const w = it.cv.clientWidth, h = it.cv.clientHeight;
  if (w !== it.w || h !== it.h) { it.w = w; it.h = h; it.cv.width = w * DPR; it.cv.height = h * DPR; it.ctx.setTransform(DPR, 0, 0, DPR, 0, 0); it.seed = {}; }
}
const C = { cyan: '#3ee6ff', blue: '#4d7cff', line: 'rgba(120,175,255,.14)', mark: '#ff5a3c', amber: '#ffbe4a', green: '#35d39a', violet: '#b07bff' };
const rnd = s => () => ((s = (s * 16807) % 2147483647) / 2147483647);

function grid(c, w, h, step = 48) {
  c.strokeStyle = C.line; c.lineWidth = 1; c.beginPath();
  for (let x = (w % step) / 2; x < w; x += step) { c.moveTo(x, 0); c.lineTo(x, h); }
  for (let y = (h % step) / 2; y < h; y += step) { c.moveTo(0, y); c.lineTo(w, y); }
  c.stroke();
}
function jet(t) {
  const r = Math.min(1, Math.max(0, 1.5 - Math.abs(4 * t - 3))), g = Math.min(1, Math.max(0, 1.5 - Math.abs(4 * t - 2))), b = Math.min(1, Math.max(0, 1.5 - Math.abs(4 * t - 1)));
  return [r * 255 | 0, g * 255 | 0, b * 255 | 0];
}

const DRAW = {
  emg(c, w, h, t) {
    grid(c, w, h);
    const y0 = h * 0.58, A = h * 0.2;
    const burst = u => { const s = Math.sin(u * 0.9) * 0.5 + 0.5; return s > 0.55 ? Math.pow((s - 0.55) / 0.45, 0.7) : 0; };
    c.lineWidth = 1.2; c.strokeStyle = 'rgba(62,230,255,.75)'; c.shadowColor = C.cyan; c.shadowBlur = 6; c.beginPath();
    for (let x = 0; x <= w; x += 2) {
      const u = x / w * 9 + t * 0.9, b = burst(u);
      const n = (Math.sin(u * 97.1) + Math.sin(u * 53.7 + 1) + Math.sin(u * 211.3 + 2) + Math.sin(u * 151.9)) / 4;
      const y = y0 + n * (A * b + 3);
      x ? c.lineTo(x, y) : c.moveTo(x, y);
    }
    c.stroke();
    c.lineWidth = 3; c.strokeStyle = C.blue; c.shadowColor = C.blue; c.shadowBlur = 14; c.beginPath();
    for (let x = 0; x <= w; x += 4) { const u = x / w * 9 + t * 0.9, y = y0 - A * 0.85 * burst(u) - 2; x ? c.lineTo(x, y) : c.moveTo(x, y); }
    c.stroke(); c.shadowBlur = 0;
    c.setLineDash([6, 6]); c.strokeStyle = 'rgba(255,90,60,.6)'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, y0 - A * 0.3); c.lineTo(w, y0 - A * 0.3); c.stroke(); c.setLineDash([]);
  },
  scope(c, w, h, t) { DRAW.emg(c, w, h, t * 1.4); },
  mqtt(c, w, h, t, S) {
    if (!S.n) {
      const r = rnd(5); S.n = Array.from({ length: 26 }, () => ({ x: w * (0.35 + r() * 0.62), y: h * (0.1 + r() * 0.8), p: r() * 6 }));
      S.e = []; S.n.forEach((a, i) => { const d = S.n.map((b, j) => [j, (a.x - b.x) ** 2 + (a.y - b.y) ** 2]).sort((x, y) => x[1] - y[1]); S.e.push([i, d[1][0]], [i, d[2][0]]); });
      S.hub = { x: w * 0.68, y: h * 0.42 };
    }
    grid(c, w, h, 64);
    c.strokeStyle = 'rgba(77,124,255,.28)'; c.lineWidth = 1; c.beginPath();
    for (const [a, b] of S.e) { c.moveTo(S.n[a].x, S.n[a].y); c.lineTo(S.n[b].x, S.n[b].y); }
    for (const n of S.n) { c.moveTo(n.x, n.y); c.lineTo(S.hub.x, S.hub.y); }
    c.stroke();
    S.n.forEach((n, i) => {
      const k = ((t * 0.35 + n.p) % 1);
      const px = n.x + (S.hub.x - n.x) * k, py = n.y + (S.hub.y - n.y) * k;
      c.fillStyle = i % 4 ? C.cyan : C.mark; c.shadowColor = c.fillStyle; c.shadowBlur = 10;
      c.beginPath(); c.arc(px, py, 2.4, 0, 7); c.fill();
      c.shadowBlur = 0; c.fillStyle = 'rgba(233,241,255,.8)'; c.beginPath(); c.arc(n.x, n.y, 2, 0, 7); c.fill();
    });
    const pr = 18 + Math.sin(t * 2) * 3;
    c.strokeStyle = C.cyan; c.lineWidth = 1.5; c.shadowColor = C.cyan; c.shadowBlur = 20;
    c.beginPath(); c.arc(S.hub.x, S.hub.y, pr, 0, 7); c.stroke();
    c.beginPath(); c.arc(S.hub.x, S.hub.y, pr + 14, t, t + 2); c.stroke(); c.shadowBlur = 0;
    c.fillStyle = C.cyan; c.font = '11px "JetBrains Mono", monospace'; c.fillText('broker :8883', S.hub.x + 30, S.hub.y + 4);
  },
  ladder(c, w, h, t) {
    const x0 = w * 0.42, x1 = w * 0.95, n = Math.max(5, Math.floor(h / 80));
    c.lineWidth = 3; c.strokeStyle = 'rgba(120,175,255,.35)';
    c.beginPath(); c.moveTo(x0, 40); c.lineTo(x0, h - 40); c.moveTo(x1, 40); c.lineTo(x1, h - 40); c.stroke();
    const active = Math.floor(t * 1.2) % n;
    for (let i = 0; i < n; i++) {
      const y = 60 + i * (h - 120) / (n - 1), on = i === active || i === (active + n - 1) % n;
      c.strokeStyle = on ? C.cyan : 'rgba(120,175,255,.28)'; c.shadowColor = C.cyan; c.shadowBlur = on ? 14 : 0; c.lineWidth = 2;
      const a = x0 + (x1 - x0) * 0.18, b = a + 18, d = x0 + (x1 - x0) * 0.42, e = d + 18, cx = x1 - (x1 - x0) * 0.12;
      c.beginPath(); c.moveTo(x0, y); c.lineTo(a, y); c.moveTo(b, y); c.lineTo(d, y); c.moveTo(e, y); c.lineTo(cx - 14, y); c.moveTo(cx + 14, y); c.lineTo(x1, y); c.stroke();
      c.beginPath(); c.moveTo(a, y - 12); c.lineTo(a, y + 12); c.moveTo(b, y - 12); c.lineTo(b, y + 12); c.moveTo(d, y - 12); c.lineTo(d, y + 12); c.moveTo(e, y - 12); c.lineTo(e, y + 12); c.stroke();
      c.beginPath(); c.arc(cx, y, 13, 0, 7); c.stroke(); c.shadowBlur = 0;
      c.fillStyle = on ? C.cyan : 'rgba(143,164,196,.7)'; c.font = '10px "JetBrains Mono", monospace';
      c.fillText(['%I0.0', '%I0.3', '%M10.1', '%I1.2', '%M2.0', '%I0.6', '%M4.4'][i % 7], a - 6, y - 18);
      c.fillText(['%Q0.0', '%Q0.2', '%Q1.1', '%M3.0', '%Q0.5', '%Q2.0', '%M7.1'][i % 7], cx - 18, y - 18);
    }
  },
  kpi(c, w, h, t) {
    grid(c, w, h);
    const n = 28, bw = (w * 0.55) / n, x0 = w * 0.4, base = h * 0.78;
    for (let i = 0; i < n; i++) {
      const v = 0.35 + 0.5 * (0.5 + 0.5 * Math.sin(i * 0.7 + t * 0.8)) * (0.6 + 0.4 * Math.sin(i * 1.3 + t * 0.3));
      const bad = (i + Math.floor(t * 2)) % 9 === 0;
      c.fillStyle = bad ? 'rgba(255,90,60,.8)' : 'rgba(62,230,255,.55)';
      c.fillRect(x0 + i * bw, base - v * h * 0.45, bw * 0.65, v * h * 0.45);
    }
    const cx = w * 0.82, cy = h * 0.28, r = Math.min(w, h) * 0.1, a = 0.86 + 0.06 * Math.sin(t * 0.6);
    c.lineWidth = 8; c.strokeStyle = 'rgba(120,175,255,.18)'; c.beginPath(); c.arc(cx, cy, r, 0, 7); c.stroke();
    c.strokeStyle = C.cyan; c.shadowColor = C.cyan; c.shadowBlur = 16; c.beginPath(); c.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + a * 6.283); c.stroke(); c.shadowBlur = 0;
    c.fillStyle = '#e9f1ff'; c.font = '600 22px "Space Grotesk", sans-serif'; c.textAlign = 'center'; c.fillText('A', cx, cy + 8); c.textAlign = 'left';
  },
  heat(c, w, h, t, S) {
    const cs = 22, cols = Math.ceil(w / cs), rows = Math.ceil(h / cs);
    const blobs = [[0.7, 0.4, 0.22], [0.85, 0.7, 0.16], [0.55, 0.75, 0.14], [0.9, 0.25, 0.12]];
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const x = i / cols, y = j / rows; let v = 0;
      blobs.forEach(([bx, by, br], k) => { const dx = x - bx - 0.05 * Math.sin(t * 0.5 + k), dy = y - by - 0.05 * Math.cos(t * 0.4 + k); v += Math.exp(-(dx * dx + dy * dy) / (br * br)); });
      v = Math.min(1, v * 0.9);
      const [r, g, b] = jet(v);
      c.fillStyle = `rgba(${r},${g},${b},${0.08 + v * 0.55})`;
      c.fillRect(i * cs, j * cs, cs - 1, cs - 1);
    }
  },
  step(c, w, h, t) {
    grid(c, w, h);
    const x0 = w * 0.4, x1 = w * 0.95, y1 = h * 0.3, yb = h * 0.8;
    c.setLineDash([5, 6]); c.strokeStyle = 'rgba(143,164,196,.5)'; c.beginPath(); c.moveTo(x0, y1); c.lineTo(x1, y1); c.stroke(); c.setLineDash([]);
    const prog = (t * 0.25) % 1.3;
    [[0.3, C.mark], [0.7, C.cyan], [1.2, C.blue]].forEach(([z, col]) => {
      const wn = 9, wd = wn * Math.sqrt(Math.max(1e-3, 1 - z * z));
      c.strokeStyle = col; c.lineWidth = 2; c.shadowColor = col; c.shadowBlur = 10; c.beginPath();
      for (let k = 0; k <= 160; k++) {
        const u = k / 160; if (u > prog) break;
        const y = z < 1 ? 1 - Math.exp(-z * wn * u) * (Math.cos(wd * u) + z / Math.sqrt(1 - z * z) * Math.sin(wd * u)) : 1 - Math.exp(-wn * u * 0.6) * (1 + wn * u * 0.6);
        const px = x0 + u * (x1 - x0), py = yb - y * (yb - y1);
        k ? c.lineTo(px, py) : c.moveTo(px, py);
      }
      c.stroke(); c.shadowBlur = 0;
    });
    c.fillStyle = 'rgba(143,164,196,.8)'; c.font = '11px "JetBrains Mono", monospace';
    c.fillText('ζ = 0.3', x1 - 60, y1 - 30); c.fillStyle = C.cyan; c.fillText('ζ = 0.7', x1 - 60, y1 - 14);
  },
  bom(c, w, h, t) {
    const nodes = [['Bicyclette', 0.68, 0.16], ['Cadre', 0.48, 0.42], ['Roue', 0.62, 0.42], ['Transmission', 0.76, 0.42], ['Direction', 0.9, 0.42],
      ['Jante', 0.5, 0.72], ['Pneu', 0.6, 0.72], ['Chambre', 0.7, 0.72], ['Moyeu', 0.8, 0.72]];
    const edges = [[0, 1], [0, 2], [0, 3], [0, 4], [2, 5], [2, 6], [2, 7], [2, 8]];
    const k = (t * 0.3) % 1.6;
    edges.forEach(([a, b], i) => {
      const p = Math.min(1, Math.max(0, (k * 8 - i) / 1));
      const A = nodes[a], B = nodes[b];
      c.strokeStyle = 'rgba(62,230,255,.5)'; c.lineWidth = 1.5; c.beginPath();
      c.moveTo(A[1] * w, A[2] * h + 14); const mx = A[1] * w + (B[1] - A[1]) * w * p, my = A[2] * h + 14 + (B[2] * h - 14 - A[2] * h - 14) * p;
      c.lineTo(mx, my); c.stroke();
    });
    nodes.forEach(([lbl, x, y], i) => {
      const on = i === 0 || k * 8 > edges.findIndex(e => e[1] === i);
      c.fillStyle = on ? 'rgba(62,230,255,.12)' : 'rgba(120,175,255,.05)'; c.strokeStyle = on ? C.cyan : 'rgba(120,175,255,.25)';
      c.lineWidth = 1; const bw = 96, bh = 28;
      c.beginPath(); c.roundRect(x * w - bw / 2, y * h - bh / 2, bw, bh, 4); c.fill(); c.stroke();
      c.fillStyle = on ? '#e9f1ff' : 'rgba(143,164,196,.6)'; c.font = '12px Inter, sans-serif'; c.textAlign = 'center'; c.fillText(lbl, x * w, y * h + 4); c.textAlign = 'left';
    });
  },
  matrix(c, w, h, t) {
    const n = 5, s = Math.min(h * 0.12, w * 0.07), x0 = w * 0.88 - n * s, y0 = h * 0.5 - n * s / 2;
    const lab = ['OK', 'SCR', 'DEF', 'INC', 'POR'];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const diag = i === j, base = diag ? 0.7 + 0.25 * Math.sin(t + i) : 0.05 + 0.12 * (0.5 + 0.5 * Math.sin(t * 1.3 + i * 2 + j));
      c.fillStyle = diag ? `rgba(62,230,255,${base})` : `rgba(255,90,60,${base})`;
      c.fillRect(x0 + j * s + 2, y0 + i * s + 2, s - 4, s - 4);
      c.fillStyle = 'rgba(233,241,255,.85)'; c.font = '11px "JetBrains Mono", monospace'; c.textAlign = 'center';
      c.fillText((base * (diag ? 99 : 30)).toFixed(0), x0 + j * s + s / 2, y0 + i * s + s / 2 + 4);
    }
    c.fillStyle = 'rgba(143,164,196,.8)';
    lab.forEach((l, i) => { c.fillText(l, x0 + i * s + s / 2, y0 - 10); c.textAlign = 'right'; c.fillText(l, x0 - 8, y0 + i * s + s / 2 + 4); c.textAlign = 'center'; });
    c.textAlign = 'left';
  },
  swarm(c, w, h, t, S) {
    if (!S.b) {
      S.b = [];
      for (let k = 0; k < 46; k++) S.b.push({ x: Math.random() * w, y: h * (0.55 + Math.random() * 0.4), vx: 0, vy: 0, wait: Math.random() * 90, s: 0.7 + Math.random() * 0.8, tr: [] });
    }
    c.globalCompositeOperation = 'lighter';
    for (const b of S.b) {
      const ground = h * 0.92;
      if (b.wait > 0) { b.wait--; if (b.wait <= 0) { b.vx = (1.5 + Math.random() * 3) * b.s; b.vy = -(5 + Math.random() * 4) * b.s; } }
      else { b.x += b.vx; b.y += b.vy; b.vy += 0.22; if (b.y >= ground - Math.random() * 60) { b.vy = 0; b.vx = 0; b.wait = 30 + Math.random() * 90; } }
      if (b.x > w + 20) { b.x = -20; }
      b.tr.push([b.x, b.y]); if (b.tr.length > 14) b.tr.shift();
      c.strokeStyle = 'rgba(255,190,74,.22)'; c.lineWidth = 1; c.beginPath();
      b.tr.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
      const ang = b.wait > 0 ? 0 : Math.atan2(b.vy, b.vx);
      c.save(); c.translate(b.x, b.y); c.rotate(ang);
      c.fillStyle = b.wait > 0 ? 'rgba(160,200,90,.8)' : 'rgba(62,230,255,.95)';
      c.beginPath(); c.ellipse(0, 0, 7 * b.s, 2.2 * b.s, 0, 0, 7); c.fill();
      c.strokeStyle = c.fillStyle; c.lineWidth = 1.2; c.beginPath();
      c.moveTo(-2 * b.s, 0); c.lineTo(-8 * b.s, -5 * b.s); c.lineTo(-11 * b.s, 2 * b.s); c.stroke();
      c.restore();
    }
    c.globalCompositeOperation = 'source-over';
  },
  sparks(c, w, h, t, S) {
    if (!S.p) { S.p = []; S.src = { x: w * 0.72, y: h * 0.52 }; }
    for (let k = 0; k < 7; k++) { const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6, v = 3 + Math.random() * 6; S.p.push({ x: S.src.x, y: S.src.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 1 }); }
    c.globalCompositeOperation = 'lighter';
    S.p = S.p.filter(p => p.l > 0);
    for (const p of S.p) {
      const ox = p.x, oy = p.y; p.vy += 0.18; p.x += p.vx; p.y += p.vy; p.l -= 0.018;
      c.strokeStyle = `rgba(255,${150 + p.l * 100 | 0},${60 * p.l | 0},${p.l})`; c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(ox, oy); c.lineTo(p.x, p.y); c.stroke();
    }
    if (Math.random() < 0.35) sfx('crackle');
    const fl = 0.7 + Math.random() * 0.3, g = c.createRadialGradient(S.src.x, S.src.y, 0, S.src.x, S.src.y, 110 * fl);
    g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.15, 'rgba(160,210,255,.6)'); g.addColorStop(1, 'rgba(77,124,255,0)');
    c.fillStyle = g; c.beginPath(); c.arc(S.src.x, S.src.y, 110 * fl, 0, 7); c.fill();
    c.globalCompositeOperation = 'source-over';
    c.strokeStyle = 'rgba(200,210,230,.5)'; c.lineWidth = 6; c.beginPath(); c.moveTo(S.src.x - 220, S.src.y + 8); c.lineTo(S.src.x + 160, S.src.y + 8); c.stroke();
  },
  imu(c, w, h, t, S) {
    grid(c, w, h, 40);
    const roll = 0.6 * Math.sin(t * 0.7), pitch = 0.45 * Math.sin(t * 0.5 + 1), yaw = 0.8 * Math.sin(t * 0.3);
    const cx = w * 0.27, cy = h * 0.52, sc = Math.min(w, h) * 0.2;
    const V = [[-1.6, -.45, -.45], [1.6, -.45, -.45], [1.6, .45, -.45], [-1.6, .45, -.45], [-1.6, -.45, .45], [1.6, -.45, .45], [1.6, .45, .45], [-1.6, .45, .45]];
    const rot = ([x, y, z]) => {
      let a = [x, y * Math.cos(roll) - z * Math.sin(roll), y * Math.sin(roll) + z * Math.cos(roll)];
      a = [a[0] * Math.cos(pitch) + a[2] * Math.sin(pitch), a[1], -a[0] * Math.sin(pitch) + a[2] * Math.cos(pitch)];
      a = [a[0] * Math.cos(yaw) - a[1] * Math.sin(yaw), a[0] * Math.sin(yaw) + a[1] * Math.cos(yaw), a[2]];
      const p = 4 / (4 + a[2]); return [cx + a[0] * sc * p, cy + a[1] * sc * p];
    };
    const P = V.map(rot);
    c.strokeStyle = C.cyan; c.lineWidth = 1.6; c.shadowColor = C.cyan; c.shadowBlur = 10; c.beginPath();
    [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]].forEach(([a, b]) => { c.moveTo(...P[a]); c.lineTo(...P[b]); });
    c.stroke(); c.shadowBlur = 0;
    const ax = [[[0,0,0],[1,0,0],C.mark],[[0,0,0],[0,1,0],C.green],[[0,0,0],[0,0,1],C.blue]];
    ax.forEach(([o, d, col]) => { const a = rot(o), b = rot(d.map(v => v * 1.2)); c.strokeStyle = col; c.lineWidth = 2; c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.stroke(); });
    c.fillStyle = '#e9f1ff'; c.font = '12px "JetBrains Mono", monospace';
    const deg = v => (v * 57.3).toFixed(1).padStart(6) + '°';
    c.fillText('roll ' + deg(roll), 14, 22); c.fillText('pitch' + deg(pitch), 14, 40); c.fillText('yaw  ' + deg(yaw), 14, 58);
    const n = Math.floor(w * 0.42 / 2), dt = 0.02;
    const sig = tt => [Math.sin(tt * 2.1) * 0.5 + 0.08 * Math.sin(tt * 17), Math.cos(tt * 1.4) * 0.6, 1 + 0.15 * Math.sin(tt * 3.3), Math.cos(tt * 0.7) * 0.42];
    const H = Array.from({ length: n }, (_, i) => sig(t - (n - i) * dt));
    const x0 = w * 0.55, x1 = w - 14;
    [['ax', 0, C.cyan, h * 0.2], ['ay', 1, C.blue, h * 0.42], ['az', 2, C.amber, h * 0.64], ['gx', 3, C.mark, h * 0.86]].forEach(([lbl, k, col, y]) => {
      c.strokeStyle = 'rgba(120,175,255,.18)'; c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.stroke();
      c.strokeStyle = col; c.lineWidth = 1.5; c.beginPath();
      H.forEach((v, i) => { const px = x0 + i / n * (x1 - x0), py = y - (v[k] - (k === 2 ? 1 : 0)) * h * 0.09; i ? c.lineTo(px, py) : c.moveTo(px, py); });
      c.stroke(); c.fillStyle = col; c.fillText(lbl, x0 - 26, y + 4);
    });
  },
  optical(c, w, h, t, S) {
    grid(c, w, h, 40);
    const N = 36, cx = w * 0.27, cy = h * 0.5, R = Math.min(h * 0.38, w * 0.22), th = t * 0.6;
    c.fillStyle = 'rgba(20,33,60,.9)'; c.strokeStyle = 'rgba(120,175,255,.5)'; c.lineWidth = 1.2;
    c.beginPath(); c.arc(cx, cy, R, 0, 7); c.fill(); c.stroke();
    c.fillStyle = '#04070e';
    for (let i = 0; i < N; i++) {
      const a = th + i * 2 * Math.PI / N;
      c.save(); c.translate(cx + Math.cos(a) * R * 0.86, cy + Math.sin(a) * R * 0.86); c.rotate(a); c.fillRect(-R * 0.08, -R * 0.035, R * 0.16, R * 0.07); c.restore();
    }
    c.beginPath(); c.arc(cx, cy, R * 0.18, 0, 7); c.strokeStyle = C.cyan; c.stroke();
    const phase = ((th * N / (2 * Math.PI)) % 1 + 1) % 1;
    const A = phase < 0.5 ? 1 : 0, B = ((phase + 0.25) % 1) < 0.5 ? 1 : 0;
    const bx = cx + R * 0.86, by = cy;
    c.fillStyle = '#2b3550'; c.fillRect(bx - 10, by - R * 0.5, 20, R * 0.22); c.fillRect(bx - 10, by + R * 0.28, 20, R * 0.22);
    if (A) { c.strokeStyle = C.mark; c.lineWidth = 3; c.shadowColor = C.mark; c.shadowBlur = 16; c.beginPath(); c.moveTo(bx, by - R * 0.28); c.lineTo(bx, by + R * 0.28); c.stroke(); c.shadowBlur = 0; }
    const n = Math.floor(w * 0.4 / 2), dt = 0.006;
    const ab = tt => { const ph = (((tt * 0.6) * N / (2 * Math.PI)) % 1 + 1) % 1; return [ph < 0.5 ? 1 : 0, ((ph + 0.25) % 1) < 0.5 ? 1 : 0]; };
    const Hs = Array.from({ length: n }, (_, i) => ab(t - (n - i) * dt));
    const x0 = w * 0.56, x1 = w - 14;
    [['A', 0, C.cyan, h * 0.38], ['B', 1, C.blue, h * 0.68]].forEach(([lbl, k, col, y]) => {
      c.strokeStyle = col; c.lineWidth = 2; c.beginPath();
      Hs.forEach((v, i) => { const px = x0 + i / n * (x1 - x0), py = y - v[k] * h * 0.14; i ? c.lineTo(px, py) : c.moveTo(px, py); });
      c.stroke(); c.fillStyle = col; c.font = '12px "JetBrains Mono", monospace'; c.fillText(lbl, x0 - 20, y - 4);
    });
    const count = Math.floor(th * N / (2 * Math.PI) * 4);
    c.fillStyle = '#e9f1ff'; c.fillText(`count ${count}`, x0, h * 0.12); c.fillText(`angle ${((th * 57.3) % 360).toFixed(1)}°`, x0 + 130, h * 0.12);
  },
  rotary(c, w, h, t, S) {
    grid(c, w, h, 40);
    const th = 2.2 * Math.sin(t * 0.55), vel = Math.cos(t * 0.55), PPR = 20;
    const cx = w * 0.26, cy = h * 0.5, R = Math.min(h * 0.32, w * 0.18);
    for (let i = 0; i < PPR; i++) { const a = i * 2 * Math.PI / PPR; c.strokeStyle = 'rgba(120,175,255,.5)'; c.lineWidth = 2; c.beginPath(); c.moveTo(cx + Math.cos(a) * R * 1.12, cy + Math.sin(a) * R * 1.12); c.lineTo(cx + Math.cos(a) * R * 1.25, cy + Math.sin(a) * R * 1.25); c.stroke(); }
    const g = c.createRadialGradient(cx - R * 0.3, cy - R * 0.3, 2, cx, cy, R);
    g.addColorStop(0, '#3a4a6e'); g.addColorStop(1, '#141d33');
    c.fillStyle = g; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.fill(); c.strokeStyle = C.cyan; c.lineWidth = 1.5; c.stroke();
    c.strokeStyle = C.cyan; c.lineWidth = 4; c.shadowColor = C.cyan; c.shadowBlur = 12; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(th - Math.PI / 2) * R * 0.85, cy + Math.sin(th - Math.PI / 2) * R * 0.85); c.stroke(); c.shadowBlur = 0;
    const steps = th * PPR * 4 / (2 * Math.PI), q = ((Math.floor(steps) % 4) + 4) % 4;
    const A = q === 1 || q === 2 ? 1 : 0, B = q === 2 || q === 3 ? 1 : 0;
    const n = Math.floor(w * 0.4 / 2), dt = 0.01;
    const ab = tt => { const st = 2.2 * Math.sin(tt * 0.55) * PPR * 4 / (2 * Math.PI), qq = ((Math.floor(st) % 4) + 4) % 4; return [qq === 1 || qq === 2 ? 1 : 0, qq === 2 || qq === 3 ? 1 : 0]; };
    const Hs = Array.from({ length: n }, (_, i) => ab(t - (n - i) * dt));
    const x0 = w * 0.56, x1 = w - 14;
    [['A', 0, C.cyan, h * 0.4], ['B', 1, C.amber, h * 0.7]].forEach(([lbl, k, col, y]) => {
      c.strokeStyle = col; c.lineWidth = 2; c.beginPath();
      Hs.forEach((v, i) => { const px = x0 + i / n * (x1 - x0), py = y - v[k] * h * 0.14; i ? c.lineTo(px, py) : c.moveTo(px, py); });
      c.stroke(); c.fillStyle = col; c.font = '12px "JetBrains Mono", monospace'; c.fillText(lbl, x0 - 20, y - 4);
    });
    c.fillStyle = '#e9f1ff';
    c.fillText(`count ${Math.round(steps)}`, x0, h * 0.12);
    c.fillStyle = vel > 0 ? C.green : C.mark; c.fillText(vel > 0 ? 'CW  (A leads)' : 'CCW (B leads)', x0 + 120, h * 0.12);
  },
  net(c, w, h, t, S) {
    if (!S.p) { const r = rnd(3); S.p = Array.from({ length: 60 }, () => ({ x: r() * w, y: r() * h, vx: (r() - 0.5) * 0.3, vy: (r() - 0.5) * 0.3 })); }
    for (const p of S.p) { p.x = (p.x + p.vx + w) % w; p.y = (p.y + p.vy + h) % h; }
    c.lineWidth = 1;
    for (let i = 0; i < S.p.length; i++) for (let j = i + 1; j < S.p.length; j++) {
      const a = S.p[i], b = S.p[j], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < 130) { c.strokeStyle = `rgba(62,230,255,${0.25 * (1 - d / 130)})`; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); }
    }
    c.fillStyle = 'rgba(62,230,255,.8)'; for (const p of S.p) { c.beginPath(); c.arc(p.x, p.y, 1.6, 0, 7); c.fill(); }
  },
};

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  for (const it of live) {
    fit(it);
    if (!it.w) continue;
    const c = it.ctx;
    if (it.kind === 'sparks') { c.fillStyle = 'rgba(4,7,14,.28)'; c.fillRect(0, 0, it.w, it.h); }
    else c.clearRect(0, 0, it.w, it.h);
    if (!reduce) it.t += dt;
    (DRAW[it.kind] || DRAW.net)(c, it.w, it.h, it.t, it.seed);
  }
}
requestAnimationFrame(frame);
