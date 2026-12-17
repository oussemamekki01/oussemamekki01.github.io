import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* --------------------------------------------------------------- helpers */
export const U = {
  clamp: (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)),
  lerp: (a, b, t) => a + (b - a) * t,
  ease: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  seg: (b, a, c) => Math.min(1, Math.max(0, (b - a) / (c - a))),
  bump: (b, a, c) => { const t = Math.min(1, Math.max(0, (b - a) / (c - a))); return Math.sin(t * Math.PI); },
};
const { clamp, lerp, ease, seg } = U;
const SFX = () => (window.SFX && window.SFX.on ? window.SFX : null);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// deterministic pseudo-random so the explosion looks the same on every visit
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// piecewise keyframes: [[b, v1, v2, ...], ...] -> eased interpolation
function track(keys, b) {
  if (b <= keys[0][0]) return keys[0].slice(1);
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], z = keys[i + 1];
    if (b < z[0]) { const t = ease((b - a[0]) / (z[0] - a[0])); return a.slice(1).map((v, j) => lerp(v, z[j + 1], t)); }
  }
  return keys[keys.length - 1].slice(1);
}

function cloneMat(obj) {
  obj.traverse(o => { if (o.isMesh) o.material = o.material.clone(); });
}
function eachMesh(obj, f) { obj.traverse(o => { if (o.isMesh) f(o); }); }

/* =============================================================== 01 EXOSKELETON */
const exo = {
  model: 'exo.glb',
  cam: [
    { b: 0, pos: [1.3, 1.62, 1.85], tgt: [0, 1.31, 0] },
    { b: 1, pos: [1.45, 1.55, 1.55], tgt: [0, 1.32, 0] },
    { b: 2.2, pos: [1.15, 1.66, 1.25], tgt: [0, 1.33, 0] },
    { b: 3.2, pos: [1.15, 1.7, 1.05], tgt: [0.16, 1.4, 0] },
    { b: 4.2, pos: [1.0, 1.45, 0.98], tgt: [0.16, 1.3, 0] },
    { b: 5.2, pos: [1.3, 1.42, 1.45], tgt: [0.12, 1.22, 0.08] },
    { b: 6.2, pos: [1.0, 1.6, -1.35], tgt: [0, 1.3, -0.08] },
    { b: 7.2, pos: [1.2, 1.5, 0.2], tgt: [0, 1.3, -0.05] },
    { b: 8.2, pos: [1.15, 1.44, 1.3], tgt: [0, 1.3, 0.05] },
    { b: 9.2, pos: [1.35, 1.5, 1.15], tgt: [0, 1.3, 0] },
    { b: 10.2, pos: [-1.2, 1.52, 1.3], tgt: [0, 1.3, 0] },
    { b: 12, pos: [-1.3, 1.55, 1.4], tgt: [0, 1.3, 0] },
  ],
  steps: { 1: [1.5, 2.3], 2: [2.0, 2.7], 3: [2.85, 3.7], 4: [3.85, 4.65], 5: [4.85, 5.3], 6: [5.2, 5.85], 7: [5.9, 6.7] },
  setup(ctx) {
    const r = rng(7);
    const parts = [];
    const center = V(0, 1.33, 0);
    ctx.root.updateMatrixWorld(true);
    ctx.root.traverse(o => {
      const m = /^p(\d)-/.exec(o.name);
      if (!m) return;
      const wc = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
      const dir = wc.clone().sub(center);
      dir.z *= 1.6; // spread toward the viewer a little more
      if (dir.length() < 0.03) dir.set(r() - 0.5, r() - 0.2, r() - 0.5);
      dir.normalize();
      const off = dir.multiplyScalar(0.24 + r() * 0.22).add(V((r() - 0.5) * 0.1, (r() - 0.3) * 0.12, (r() - 0.5) * 0.1));
      const ax = V(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
      const q0 = o.quaternion.clone();
      const qx = new THREE.Quaternion().setFromAxisAngle(ax, 0.7 + r() * 0.9).multiply(q0);
      parts.push({ o, step: +m[1], base: o.position.clone(), q0, qx, off, phase: r() * 6.28 });
    });
    // stagger inside each step
    const count = {};
    parts.forEach(p => { p.j = count[p.step] = (count[p.step] || 0) + 1; });
    ctx.state.parts = parts;
    ctx.state.piv = ['R', 'L'].map(s => ({ sh: ctx.node('piv-shoulder-' + s), el: ctx.node('piv-elbow-' + s) }));
    const led = [];
    ctx.root.traverse(o => { if (o.isMesh && o.material.name === 'led_cyan') led.push(o.material); });
    ctx.state.led = led;
  },
  update(ctx, b, t) {
    const S = exo.steps;
    let assembled = 0;
    for (const p of ctx.state.parts) {
      const [s0, s1] = S[p.step];
      const k = ease(clamp((b - s0 - (p.j - 1) * 0.05) / (s1 - s0)));
      assembled += k;
      if (k > 0.98 && !p.snapped) { p.snapped = true; SFX()?.snap(); } else if (k < 0.5) p.snapped = false;
      const e = 1 - k;
      const bob = Math.sin(t * 0.8 + p.phase) * 0.012 * e;
      p.o.position.copy(p.base).addScaledVector(p.off, e);
      p.o.position.y += bob;
      p.o.quaternion.slerpQuaternions(p.qx, p.q0, k);
    }
    ctx.state.done = assembled / ctx.state.parts.length;
    ctx.root.rotation.y = Math.sin(t * 0.12) * 0.08 * (1 - ctx.state.done);
    // EMG demo: the arm flexes once assembled
    const flex = U.bump(b, 7.9, 9.0) * 1.0 + U.bump(b, 8.9, 10.0) * (0.35 + 0.35 * Math.sin(t * 1.3)) * 0.8;
    // only the elbow moves: the shoulder stays fixed so the arm never pulls away from
    // the shoulder joint, motors and harness that are mounted on the back frame
    const locked = ctx.state.done > 0.999;
    for (const pv of ctx.state.piv) {
      if (pv.el) pv.el.rotation.x = locked ? -1.0 * flex : 0;
      if (pv.sh) pv.sh.rotation.x = 0;
    }
    const pulse = 2 + 6 * Math.max(0, Math.sin(t * 6)) * U.bump(b, 7.8, 9.2);
    ctx.state.led.forEach(m => { m.emissiveIntensity = pulse; });
  },
  callouts: [
    { node: 'p1-rail-top', n: 1, text: 'Back frame on aluminium rods', b: [2.0, 2.95], dx: 70, dy: -70 },
    { node: 'p2-shoulder-link-R', n: 2, text: 'Shoulder joint', b: [2.3, 2.95], dx: 90, dy: 40 },
    { node: 'p3-motor-sh-side-R', n: 1, text: 'NEMA 17 stepper', b: [3.35, 3.95], dx: 70, dy: -60 },
    { node: 'p3-gear-sh-R', n: 2, text: '5:1 planetary gearbox', b: [3.45, 3.95], dx: 80, dy: 60 },
    { node: 'p4-upperarm-slider-R', n: 1, text: 'Arm-length adjustment', b: [4.5, 4.95], dx: 80, dy: -40 },
    { node: 'p4-upperarm-cuff-R', n: 2, text: 'Upper-arm cuff', b: [4.55, 4.95], dx: -90, dy: 40 },
    { node: 'p5-motor-elbow-R', n: 1, text: 'Elbow actuator', b: [5.3, 5.95], dx: 70, dy: -50 },
    { node: 'p6-wrist-module-R', n: 2, text: 'Wrist module and grip', b: [5.55, 5.95], dx: 70, dy: 50 },
    { node: 'p7-ebox', n: 1, text: 'Arduino Mega + ESP32', b: [6.45, 6.97], dx: 80, dy: -60 },
    { node: 'p7-wiring-L', n: 2, text: 'Harness to six motors', b: [6.55, 6.97], dx: 70, dy: 70 },
    { node: 'p5-elbow-joint-R', n: 1, text: 'Flexes on muscle contraction', b: [8.25, 8.95], dx: 80, dy: -60 },
  ],
};

/* =============================================================== 02 GREENHOUSE */
const greenhouse = {
  model: 'greenhouse.glb',
  cam: [
    { b: 0, pos: [2.75, 1.75, 3.1], tgt: [0.2, 0.5, 0] },
    { b: 1, pos: [1.75, 1.15, 1.95], tgt: [0.25, 0.38, -0.05] },
    { b: 2, pos: [1.8, 1.3, 2.0], tgt: [0.38, 0.36, 0] },
    { b: 3, pos: [2.0, 1.8, 2.15], tgt: [0.15, 0.68, 0] },
    { b: 4, pos: [3.3, 2.35, 3.9], tgt: [0.5, 1.0, -0.2] },
    { b: 6, pos: [3.5, 2.45, 4.1], tgt: [0.5, 1.0, -0.2] },
  ],
  setup(ctx) {
    const s = ctx.state;
    s.soil = ctx.node('soil'); cloneMat(s.soil);
    s.vent = ctx.node('vent'); s.water = ctx.node('water'); s.alarm = ctx.node('alarm'); cloneMat(s.alarm);
    s.plants = [0, 1, 2, 3, 4, 5].map(i => ctx.node('plant-' + i)).filter(Boolean);
    s.plantBase = s.plants.map(p => ({ q: p.quaternion.clone(), s: p.scale.clone() }));
    s.wet = new THREE.Color('#3b2618'); s.dry = new THREE.Color('#a8865e');
    // water drops along the drip line
    const dropMat = new THREE.MeshStandardMaterial({ color: '#2fa6ff', roughness: 0.1, transparent: true, opacity: 0.9 });
    const dg = new THREE.SphereGeometry(0.008, 10, 8);
    s.drops = [];
    for (const x of [-0.34, 0, 0.34]) for (let k = 0; k < 4; k++) {
      const d = new THREE.Mesh(dg, dropMat); d.userData.noFrame = true; d.position.set(x, 0.23, 0); d.userData.ph = k / 4;
      ctx.scene.add(d); s.drops.push(d);
    }
    // MQTT broker node and dashboard panel (built here, not in Blender)
    const broker = new THREE.Group(); broker.name = 'broker';
    const ico = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), new THREE.MeshBasicMaterial({ color: '#1f4fd6', wireframe: true, transparent: true, opacity: 0.8 }));
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 2), new THREE.MeshStandardMaterial({ color: '#1f4fd6', emissive: '#1f4fd6', emissiveIntensity: 0.6, roughness: 0.3 }));
    broker.add(ico, core); broker.position.set(0.15, 1.75, -0.45); broker.userData.noFrame = true;
    ctx.scene.add(broker); s.broker = broker; s.ico = ico;
    const cv = document.createElement('canvas'); cv.width = 640; cv.height = 400;
    s.dctx = cv.getContext('2d'); s.dtex = new THREE.CanvasTexture(cv); s.dtex.colorSpace = THREE.SRGBColorSpace;
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.6), new THREE.MeshBasicMaterial({ map: s.dtex, transparent: true, toneMapped: false }));
    panel.name = 'dashpanel'; panel.position.set(1.15, 1.2, -0.55); panel.rotation.y = -0.45; panel.userData.noFrame = true;
    const frameM = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.64, 0.02), new THREE.MeshStandardMaterial({ color: '#151b26', roughness: 0.5 }));
    frameM.position.z = -0.012; panel.add(frameM);
    ctx.scene.add(panel); s.panel = panel;
    // packets
    const pg = new THREE.SphereGeometry(0.018, 12, 10);
    const up = new THREE.MeshBasicMaterial({ color: '#1f4fd6' }), dn = new THREE.MeshBasicMaterial({ color: '#e2462f' });
    s.packets = [];
    const esp = new THREE.Box3().setFromObject(ctx.node('esp32box')).getCenter(new THREE.Vector3());
    const bp = broker.position.clone(), pp = panel.position.clone();
    const curve = (a, c, h) => new THREE.QuadraticBezierCurve3(a, a.clone().lerp(c, 0.5).add(V(0, h, 0)), c);
    const routes = [{ c: curve(esp, bp, 0.5), m: up }, { c: curve(bp, pp, 0.3), m: up }, { c: curve(pp, bp, 0.45), m: dn }, { c: curve(bp, esp, 0.2), m: dn }];
    routes.forEach((r, i) => { for (let k = 0; k < 3; k++) { const m = new THREE.Mesh(pg, r.m); m.userData = { r: r.c, ph: k / 3 + i * 0.13, noFrame: true }; ctx.scene.add(m); s.packets.push(m); } });
    s.ventA = 0;
  },
  update(ctx, b, t) {
    const s = ctx.state;
    // soil moisture, pump and tank
    const m = b < 1.3 ? 68 : b < 2.02 ? lerp(68, 27, seg(b, 1.3, 2.02)) : b < 2.75 ? lerp(27, 62, seg(b, 2.02, 2.75)) : 62;
    const pump = b > 1.98 && b < 2.72;
    const tank = lerp(82, 64, seg(b, 2.0, 2.72));
    const T = b < 2.9 ? 24 : b < 3.25 ? lerp(24, 28.5, seg(b, 2.9, 3.25)) : b < 3.55 ? lerp(28.5, 31.5, seg(b, 3.25, 3.55))
      : b < 3.85 ? lerp(31.5, 40.6, seg(b, 3.55, 3.85)) : lerp(40.6, 25.5, seg(b, 3.85, 4.4));
    Object.assign(s, { m: Math.round(m), pump, tank: Math.round(tank), T, H: 58 + Math.round(4 * Math.sin(t * 0.3)) });
    eachMesh(s.soil, o => o.material.color.copy(s.wet).lerp(s.dry, clamp((70 - m) / 45)));
    const wilt = clamp((52 - m) / 25);
    s.plants.forEach((p, i) => {
      p.quaternion.copy(s.plantBase[i].q).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(wilt * 0.35 * (i % 2 ? 1 : -1), 0, wilt * 0.2)));
      p.scale.set(1, 1 - wilt * 0.18, 1);
    });
    s.water.scale.y = tank / 82;
    s.drops.forEach(d => {
      const ph = (t * 1.6 + d.userData.ph) % 1;
      d.visible = pump; d.position.y = 0.228 - ph * 0.025; d.scale.setScalar(1 - ph * 0.5);
    });
    const target = T >= 30 ? 0.78 : T >= 27 ? 0.4 : 0;
    s.ventA += (target - s.ventA) * 0.08;
    s.vent.rotation.x = -s.ventA;
    s.ventLabel = target > 0.6 ? 'fully open' : target > 0.2 ? 'half open' : 'closed';
    const alarm = T >= 40;
    SFX()?.level('pump', 'pump', pump ? 1 : 0, 95);
    if (alarm && Math.sin(t * 12) > 0.9) SFX()?.beep(1800);
    eachMesh(s.alarm, o => { o.material.emissiveIntensity = alarm ? (Math.sin(t * 12) > 0 ? 7 : 1) : 0; });
    // MQTT layer
    const vis = seg(b, 3.75, 4.25);
    s.broker.visible = s.panel.visible = vis > 0.01;
    s.broker.scale.setScalar(Math.max(0.001, vis)); s.panel.scale.setScalar(Math.max(0.001, vis));
    s.ico.rotation.y = t * 0.4; s.ico.rotation.x = t * 0.2;
    s.packets.forEach(p => {
      p.visible = vis > 0.5;
      const u = (t * 0.45 + p.userData.ph) % 1;
      p.position.copy(p.userData.r.getPoint(u));
    });
    if (vis > 0.01) drawDash(s);
  },
  callouts: [
    { node: 'dht22', n: 1, text: 'DHT22 air sensor', b: [0.8, 1.95], dx: 70, dy: -70 },
    { node: 'soilprobe', n: 2, text: 'Soil moisture probe', b: [0.85, 1.95], dx: 90, dy: 50 },
    { node: 'hcsr04', n: 3, text: 'HC-SR04 on the tank', b: [0.9, 1.95], dx: 60, dy: -60 },
    { node: 'soil', n: 1, text: s => `Soil moisture ${s.m}%`, b: [1.55, 2.95], dx: -120, dy: -90 },
    { node: 'pump', n: 2, text: s => (s.pump ? 'Pump on' : 'Pump off'), b: [1.6, 2.95], dx: 70, dy: 60 },
    { node: 'water', n: 3, text: s => `Tank ${s.tank}%`, b: [1.65, 2.95], dx: 70, dy: -50 },
    { node: 'vent', n: 1, text: s => `Roof window ${s.ventLabel}`, b: [2.9, 3.95], dx: 70, dy: -60 },
    { node: 'dht22', n: 2, text: s => `${s.T.toFixed(1)} °C`, b: [2.95, 3.95], dx: -90, dy: -40 },
    { node: 'alarm', n: 3, text: 'Alarm LED at 40 °C', b: [3.65, 3.98], dx: -80, dy: 60 },
    { node: 'broker', n: 1, text: 'Cedalo broker, TLS 8883', b: [4.0, 5.6], dx: 70, dy: -40 },
    { node: 'dashpanel', n: 2, text: 'Node-RED dashboard', b: [4.05, 5.6], dx: 30, dy: -150 },
    { node: 'esp32box', n: 3, text: 'ESP32 on the greenhouse', b: [4.1, 5.6], dx: -90, dy: 70 },
  ],
};

function drawDash(s) {
  const c = s.dctx, W = 640, H = 400;
  c.fillStyle = '#f7f9fb'; c.fillRect(0, 0, W, H);
  c.fillStyle = '#151b26'; c.font = '600 26px "Space Grotesk", sans-serif'; c.fillText('Serre v2', 28, 46);
  c.fillStyle = '#30a46c'; c.beginPath(); c.arc(W - 44, 38, 8, 0, 7); c.fill();
  c.fillStyle = '#56606e'; c.font = '16px Inter, sans-serif'; c.fillText('online', W - 112, 44);
  const g = [['Temp', s.T, 50, '°C'], ['Air', s.H, 100, '%'], ['Soil', s.m, 100, '%'], ['Tank', s.tank, 100, '%']];
  g.forEach(([lbl, v, max, u], i) => {
    const x = 90 + i * 152, y = 190, r = 52;
    c.lineWidth = 12; c.strokeStyle = '#dfe4ea'; c.beginPath(); c.arc(x, y, r, Math.PI * 0.75, Math.PI * 2.25); c.stroke();
    const col = lbl === 'Temp' && v >= 30 ? '#e2462f' : lbl === 'Soil' && v < 30 ? '#f2b705' : '#1f4fd6';
    c.strokeStyle = col; c.beginPath(); c.arc(x, y, r, Math.PI * 0.75, Math.PI * (0.75 + 1.5 * Math.min(1, v / max))); c.stroke();
    c.fillStyle = '#151b26'; c.font = '600 24px "Space Grotesk", sans-serif'; c.textAlign = 'center';
    c.fillText((lbl === 'Temp' ? v.toFixed(1) : Math.round(v)) + u, x, y + 8);
    c.fillStyle = '#56606e'; c.font = '15px Inter, sans-serif'; c.fillText(lbl, x, y + 80); c.textAlign = 'left';
  });
  c.fillStyle = '#56606e'; c.font = '15px Inter, sans-serif';
  c.fillText(`Pump ${s.pump ? 'on' : 'off'}    Window ${s.ventLabel}`, 28, 350);
  s.dtex.needsUpdate = true;
}

/* =============================================================== 03 WAREHOUSE */
const WH = [
  [1.00, 6.12, 0.20, 0], [1.55, 6.12, 0.20, 0], [1.68, 6.12, 0.20, 0.45], [1.80, 6.12, 0.32, 0.45], [1.92, 6.12, 0.32, 0],
  [2.45, 4.02, 1.32, 0], [2.62, 4.02, 1.32, -0.80], [2.74, 4.02, 1.20, -0.80], [2.86, 4.02, 1.20, 0],
  [3.10, 4.02, 1.20, 0], [3.22, 4.02, 1.20, -0.80], [3.32, 4.02, 1.32, -0.80], [3.42, 4.02, 1.32, 0],
  [3.80, 6.12, 0.32, 0], [3.90, 6.12, 0.32, 0.45], [3.98, 6.12, 0.20, 0.45], [4.06, 6.12, 0.20, 0],
];
const warehouse = {
  model: 'warehouse.glb',
  cam: [
    { b: 0, pos: [12.2, 5.2, 11.0], tgt: [3.4, 1.5, 0.4] },
    { b: 1, pos: [8.8, 2.5, 5.0], tgt: [5.6, 0.9, 1.1] },
    { b: 2, pos: [8.4, 3.8, 7.6], tgt: [4.2, 1.5, 0] },
    { b: 3, pos: [2.4, 3.2, 7.8], tgt: [4.0, 1.4, 0.2] },
    { b: 4, pos: [10.8, 2.9, 6.0], tgt: [6.4, 1.0, 1.4] },
    { b: 5, pos: [11.0, 3.0, 6.2], tgt: [6.4, 1.0, 1.4] },
  ],
  setup(ctx) {
    const s = ctx.state;
    s.crane = ctx.node('crane'); s.lift = ctx.node('lift'); s.fork = ctx.node('fork'); s.crate = ctx.node('crate');
    s.c0 = s.crane.position.clone(); s.l0 = s.lift.position.clone(); s.f0 = s.fork.position.clone();
    const r = rng(11);
    for (let col = 0; col < 9; col++) for (let lv = 0; lv < 6; lv++) {
      if ((col === 6 && lv === 3) || r() > 0.42) continue;
      const c = s.crate.clone(); c.position.set(col * 0.6 + 0.3, 0.2 + lv * 0.5 + 0.04 + 0.15, -0.25);
      c.rotation.y = (r() - 0.5) * 0.08; ctx.root.add(c);
    }
  },
  update(ctx, b) {
    const s = ctx.state;
    const [cx, h, e] = track(WH, b);
    const mv = Math.abs(cx - (s.pcx ?? cx)) + Math.abs(h - (s.ph ?? h)) * 2 + Math.abs(e - (s.pe ?? e)) * 2;
    s.pcx = cx; s.ph = h; s.pe = e;
    s.speed = lerp(s.speed || 0, Math.min(1, mv * 40), 0.2);
    SFX()?.level('crane', 'motor', s.speed, 60 + s.speed * 90);
    s.crane.position.x = s.c0.x + cx; s.lift.position.y = s.l0.y + h; s.fork.position.z = s.f0.z + e;
    s.cx = cx;
    const cr = s.crate.position;
    const carry = (b >= 1.7125 && b < 2.6775) || (b >= 3.2725 && b < 3.958);
    if (carry) cr.set(cx - 0.12, 0.4775 + h + 0.15, 0.55 + e);
    else if (b < 1.7125) cr.set(6.0, 0.71 + 0.15, lerp(2.6, 1.0, ease(seg(b, 1.0, 1.5))));
    else if (b < 3.2725) cr.set(3.9, 1.74 + 0.15, -0.25);
    else cr.set(6.0, 0.71 + 0.15, lerp(1.0, 2.6, ease(seg(b, 3.96, 4.4))));
    s.phase = b < 1.7 ? 'Crate detected at pick-up' : b < 2.68 ? 'Storing in column 7, level 4' : b < 3.27 ? 'Slot marked full' : 'Retrieving on request';
  },
  callouts: [
    { node: 'conveyor', n: 1, text: 'In-feed conveyor', b: [0.75, 1.95], dx: 70, dy: 60 },
    { node: 'crane', n: 2, text: s => `Stacker crane, X ${s.cx.toFixed(2)} m`, b: [0.85, 2.95], dx: 80, dy: -80 },
    { node: 'crate', n: 3, text: s => s.phase, b: [1.2, 3.95], dx: -100, dy: -70 },
    { node: 'hmi', n: 1, text: 'HMI with three user levels', b: [4.0, 5.2], dx: -100, dy: -60 },
    { node: 'cabinet', n: 2, text: 'E-stop with acknowledged reset', b: [4.05, 5.2], dx: 70, dy: 70 },
  ],
};

/* =============================================================== production line (MES + ML) */
function lineSetup(ctx, ml) {
  const s = ctx.state;
  const tpl = ctx.node('part'); tpl.visible = false;
  s.parts = [];
  const r = rng(ml ? 5 : 3);
  for (let k = 0; k < 8; k++) {
    const p = tpl.clone(); cloneMat(p); p.visible = true; ctx.root.add(p);
    const cls = ml ? (r() < 0.58 ? 0 : 1 + Math.floor(r() * 4)) : (k % 4 === 2 ? 1 : 0);
    s.parts.push({ p, k, cls });
  }
  s.lamps = ['g', 'a', 'r'].map(c => { const o = ctx.node('lamp-' + c); cloneMat(o); return o; });
  if (ml) {
    ['bin-ok', 'bin-ng'].forEach(n => { const o = ctx.node(n); if (o) o.visible = false; });
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(0.02, 0.44), new THREE.MeshBasicMaterial({ color: '#e2462f', transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
    beam.rotation.x = -Math.PI / 2; beam.position.set(0, 0.79, 0); beam.userData.noFrame = true;
    const fan = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.38, 4, 1, true), new THREE.MeshBasicMaterial({ color: '#e2462f', transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide }));
    fan.position.set(0, 0.97, 0); fan.scale.set(0.12, 1, 1); fan.userData.noFrame = true;
    ctx.scene.add(beam, fan); s.beam = beam; s.fan = fan;
  }
}
const CLS = [['OK', '#2f9e63'], ['scratch', '#f2b705'], ['deformation', '#1f4fd6'], ['inclusion', '#8e44ad'], ['porosity', '#e2462f']];
function lineUpdate(ctx, b, t, ml) {
  const s = ctx.state;
  const L = 3.0, sp = 0.375;
  const off = ml ? 1.5 * b : 2.0 * b - 2.0 * clamp(b - 2.15, 0, 0.45);
  const stopped = !ml && b > 2.15 && b < 2.6;
  let nearest = null;
  for (const it of s.parts) {
    const u = ((it.k * sp + off) % L + L) % L;
    const x = -1.5 + u;
    it.p.position.set(x, 0.773, 0);
    const sc = Math.min(1, (x + 1.5) / 0.15, (1.5 - x) / 0.15);
    it.p.scale.setScalar(Math.max(0.001, sc));
    const passed = x > 0.02;
    eachMesh(it.p, o => {
      if (ml) { o.material.emissive.set(CLS[it.cls][1]); o.material.emissiveIntensity = passed ? 0.9 : 0; }
      else { o.material.emissive.set(it.cls ? '#e2462f' : '#2f9e63'); o.material.emissiveIntensity = passed ? 0.55 : 0; }
    });
    if (passed && (!nearest || x < nearest.x)) nearest = { x, cls: it.cls };
  }
  if (nearest) s.cls = CLS[nearest.cls][0];
  const passedCount = Math.floor((off + 1.5) / sp);
  s.good = 1180 + passedCount - Math.floor(passedCount / 4); s.bad = 37 + Math.floor(passedCount / 4);
  if (stopped && !s.stopped) SFX()?.beep(520, 3);
  if (!stopped && s.stopped) SFX()?.beep(880, 1);
  s.stopped = stopped;
  const amber = !ml && (Math.abs(b - 2.15) < 0.05 || Math.abs(b - 2.6) < 0.05);
  const [g, a, r] = s.lamps;
  eachMesh(g, o => { o.material.emissiveIntensity = ml ? 0 : (stopped || amber ? 0.1 : 4); });
  eachMesh(a, o => { o.material.emissiveIntensity = amber ? 5 : 0.1; });
  eachMesh(r, o => { o.material.emissiveIntensity = stopped ? (Math.sin(t * 9) > 0 ? 6 : 1.5) : 0.1; });
  if (ml) { s.beam.position.x = Math.sin(t * 3) * 0.01; s.beam.material.opacity = 0.35 + 0.25 * Math.sin(t * 10); }
}
const mes = {
  model: 'line.glb',
  cam: [
    { b: 0, pos: [2.7, 1.95, 3.1], tgt: [0.25, 0.82, 0] },
    { b: 1, pos: [1.3, 1.45, 1.8], tgt: [0, 0.86, 0] },
    { b: 2, pos: [3.0, 1.65, 1.7], tgt: [1.6, 1.0, -0.3] },
    { b: 3, pos: [3.3, 1.65, 2.3], tgt: [1.7, 0.88, -0.2] },
    { b: 4, pos: [3.4, 1.7, 2.4], tgt: [1.7, 0.88, -0.2] },
  ],
  setup: ctx => lineSetup(ctx, false),
  update: (ctx, b, t) => lineUpdate(ctx, b, t, false),
  callouts: [
    { node: 'gate', n: 1, text: s => `Good ${s.good}, defective ${s.bad}`, b: [0.8, 1.95], dx: 80, dy: -60 },
    { node: 'cabinet', n: 2, text: 'Acquisition board to WinDev', b: [0.85, 1.95], dx: 70, dy: 60 },
    { node: 'lamp-r', n: 1, text: s => (s.stopped ? 'Stop: pressure fault, logged' : 'Running'), b: [1.95, 2.95], dx: 70, dy: -50 },
    { node: 'screen', n: 1, text: 'MTTR, MTBF, availability', b: [2.95, 4.1], dx: 70, dy: -60 },
  ],
};
const ml = {
  model: 'inspect.glb',
  cam: [
    { b: 0, pos: [2.35, 2.15, 2.6], tgt: [-0.1, 0.98, 0] },
    { b: 1, pos: [1.55, 1.7, 1.6], tgt: [0.1, 1.0, -0.1] },
    { b: 2, pos: [-0.2, 1.8, 2.9], tgt: [-0.3, 1.1, -0.05] },
    { b: 3, pos: [-0.25, 1.85, 3.0], tgt: [-0.3, 1.1, -0.05] },
  ],
  setup(ctx) {
    const s = ctx.state;
    s.tt = ctx.node('turntable');
    const tpl = ctx.node('part'); tpl.visible = false;
    s.parts = [];
    const r = rng(17);
    for (let k = 0; k < 8; k++) {
      const p = tpl.clone(); cloneMat(p); p.visible = true;
      const a = k * Math.PI / 4;
      p.position.set(Math.cos(a) * 0.28, 0.012, -Math.sin(a) * 0.28);
      s.tt.add(p);
      s.parts.push({ p, a, cls: r() < 0.55 ? 0 : 1 + Math.floor(r() * 4), lit: 0 });
    }
    s.ring = ctx.node('ringlight'); cloneMat(s.ring);
    s.bins = [0, 1, 2, 3, 4].map(i => { const o = ctx.node('bin-' + i); cloneMat(o); return o; });
    // measuring beam under the head
    const beam = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.44, 32, 1, true), new THREE.MeshBasicMaterial({ color: '#3ee6ff', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.set(0.28, 1.1, -0.14); beam.userData.noFrame = true; ctx.scene.add(beam); s.beam = beam;
    // a small neural network floating beside the cell
    const net = new THREE.Group(); net.name = 'nnet';
    const layers = [6, 8, 8, 5], nodes = [];
    const ng = new THREE.SphereGeometry(0.018, 14, 10);
    layers.forEach((n, li) => {
      const col = [];
      for (let i = 0; i < n; i++) {
        const m = new THREE.Mesh(ng, new THREE.MeshBasicMaterial({ color: li === 3 ? CLS[i][1] : '#9fc4ff' }));
        m.position.set(li * 0.2, (i - (n - 1) / 2) * 0.07, 0); m.userData.noFrame = true; net.add(m); col.push(m);
      }
      nodes.push(col);
    });
    const pos = [], edges = [];
    for (let li = 0; li < 3; li++) for (const a of nodes[li]) for (const b of nodes[li + 1]) { pos.push(...a.position.toArray(), ...b.position.toArray()); edges.push(li); }
    const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const colors = new Float32Array(edges.length * 6); eg.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const lines = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 }));
    lines.userData.noFrame = true; net.add(lines);
    net.position.set(-0.95, 1.22, -0.05); net.rotation.y = 0.35; net.scale.setScalar(0.8); net.userData.noFrame = true;
    ctx.scene.add(net);
    Object.assign(s, { net, nodes, lines, edges, colors });
    s.cls = 'OK';
  },
  update(ctx, b, t) {
    const s = ctx.state;
    const th = b * 2.0 + 0.3;
    s.tt.rotation.y = th;
    let scanning = 0;
    for (const it of s.parts) {
      // world angle of this fixture, measured from the measuring head (+x)
      let wa = ((it.a + th) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      const d = Math.min(wa, Math.PI * 2 - wa);
      if (d < 0.18) { scanning = 1 - d / 0.18; s.cls = CLS[it.cls][0]; s.last = it.cls; }
      // lit after passing the head (just under the head going round), cleared on the far side
      const after = wa > 0.05 && wa < Math.PI;
      eachMesh(it.p, o => { o.material.emissive.set(CLS[it.cls][1]); o.material.emissiveIntensity = after ? 0.9 : 0; });
    }
    if (scanning > 0.85 && !s.beeped) { s.beeped = true; SFX()?.scan(); } else if (scanning < 0.2) s.beeped = false;
    s.beam.material.opacity = 0.05 + 0.3 * scanning;
    eachMesh(s.ring, o => { o.material.emissiveIntensity = 2 + 6 * scanning; });
    s.bins.forEach((o, i) => eachMesh(o, m => { m.material.emissiveIntensity = i === s.last ? 0.9 + 0.4 * Math.sin(t * 6) : 0.05; }));
    // forward pass pulse through the network
    const ph = (t * 0.7) % 1, active = Math.floor(ph * 3);
    for (let e = 0; e < s.edges.length; e++) {
      const on = s.edges[e] === active ? 1 : 0.18;
      for (let v = 0; v < 2; v++) { s.colors[e * 6 + v * 3] = 0.24 * on; s.colors[e * 6 + v * 3 + 1] = 0.9 * on; s.colors[e * 6 + v * 3 + 2] = 1.0 * on; }
    }
    s.lines.geometry.attributes.color.needsUpdate = true;
    s.nodes[3].forEach((m, i) => m.scale.setScalar(i === s.last ? 1.8 + 0.3 * Math.sin(t * 8) : 1));
    s.net.position.y = 1.22 + Math.sin(t * 0.8) * 0.015;
    s.scanning = scanning;
  },
  callouts: [
    { node: 'camera', n: 1, text: 'Measuring head: roughness, dimensions', b: [0.2, 1.95], dx: 70, dy: -70 },
    { node: 'turntable', n: 2, text: s => `Predicted: ${s.cls}`, b: [0.3, 3.2], dx: -110, dy: 80 },
    { node: 'nnet', n: 1, text: '20 process variables in, 5 classes out', b: [1.6, 3.2], dx: 60, dy: -110 },
  ],
};

/* =============================================================== 05 FEA */
const feaVert = `
uniform float uDef; uniform vec3 uMin; uniform vec3 uMax;
varying vec3 vN; varying float vT; varying float vS; varying vec3 vW;
void main(){
  vec3 p = position;
  float u = clamp((p.x - uMin.x) / (uMax.x - uMin.x), 0.0, 1.0);
  float T = 1.0 - smoothstep(0.0, 1.05, u);
  T = clamp(T + 0.06 * sin(p.z * 40.0) * (1.0 - u), 0.0, 1.0);
  float S = 0.9 * exp(-pow((u - 0.58) / 0.11, 2.0)) + 0.75 * exp(-pow(u / 0.07, 2.0)) + 0.25 * exp(-pow((u - 0.85) / 0.06, 2.0));
  S = clamp(S, 0.0, 1.0);
  p += normal * uDef * (0.6 * T + 0.4 * S) * 0.02;
  vT = T; vS = S;
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const feaFrag = `
uniform float uHeat; uniform float uStress;
varying vec3 vN; varying float vT; varying float vS; varying vec3 vW;
vec3 jet(float t){ return clamp(vec3(1.5 - abs(4.0*t - 3.0), 1.5 - abs(4.0*t - 2.0), 1.5 - abs(4.0*t - 1.0)), 0.0, 1.0); }
void main(){
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 L = normalize(vec3(0.4, 0.85, 0.5));
  float d = max(dot(n, L), 0.0);
  vec3 Vd = normalize(cameraPosition - vW);
  float sp = pow(max(dot(reflect(-L, n), Vd), 0.0), 28.0);
  float h = 0.5 + 0.5 * n.y;
  vec3 base = vec3(0.60, 0.64, 0.69) * (0.32 + 0.6 * d) + vec3(0.10, 0.11, 0.13) * h + sp * 0.45;
  float f = mix(vT, vS, uStress);
  vec3 c = jet(f) * (0.5 + 0.5 * d) + sp * 0.18;
  gl_FragColor = vec4(mix(base, c, uHeat), 1.0);
}`;
const fea = {
  model: 'manifold.glb',
  cam: [
    { b: 0, pos: [1.35, 0.8, 1.5], tgt: [0.02, -0.04, 0] },
    { b: 1, pos: [0.95, 0.6, 1.1], tgt: [-0.02, -0.03, 0] },
    { b: 2, pos: [1.25, 0.85, 1.4], tgt: [0.02, -0.04, 0] },
    { b: 3, pos: [1.4, 0.7, 1.5], tgt: [0.04, -0.05, 0] },
    { b: 4, pos: [1.45, 0.75, 1.55], tgt: [0.04, -0.05, 0] },
  ],
  setup(ctx) {
    const s = ctx.state;
    s.mf = ctx.node('manifold');
    s.uni = { uHeat: { value: 0 }, uStress: { value: 0 }, uDef: { value: 0 }, uMin: { value: new THREE.Vector3() }, uMax: { value: new THREE.Vector3() } };
    const mat = new THREE.ShaderMaterial({ uniforms: s.uni, vertexShader: feaVert, fragmentShader: feaFrag, side: THREE.DoubleSide });
    s.wire = new THREE.MeshBasicMaterial({ color: '#1b2330', wireframe: true, transparent: true, opacity: 0 });
    const meshes = []; eachMesh(s.mf, o => meshes.push(o));
    meshes.forEach(o => {
      o.geometry.computeBoundingBox();
      s.uni.uMin.value.copy(o.geometry.boundingBox.min); s.uni.uMax.value.copy(o.geometry.boundingBox.max);
      o.material = mat;
      const w = new THREE.Mesh(o.geometry, s.wire); w.userData.noFrame = true; o.add(w);
    });
  },
  update(ctx, b, t) {
    const s = ctx.state;
    s.wire.opacity = 0.55 * seg(b, 0.65, 1.05) * (1 - 0.75 * seg(b, 1.7, 2.2));
    s.uni.uHeat.value = ease(seg(b, 1.65, 2.25));
    s.uni.uStress.value = ease(seg(b, 2.7, 3.15));
    s.uni.uDef.value = ease(seg(b, 2.7, 3.3)) * (0.8 + 0.2 * Math.sin(t * 2));
    s.mf.rotation.y = -0.5 + b * 0.32;
  },
  callouts: [
    { node: 'manifold', at: [0.03, 0.75, 0.5], n: 1, text: 'Inlet flange', b: [0.2, 0.95], dx: -60, dy: -70 },
    { node: 'manifold', at: [0.98, 0.3, 0.5], n: 2, text: 'Collector outlet', b: [0.25, 0.95], dx: 60, dy: 60 },
    { node: 'manifold', at: [0.3, 0.7, 0.5], n: 1, text: 'Element mesh', b: [0.9, 1.9], dx: 60, dy: -80 },
    { node: 'manifold', at: [0.03, 0.75, 0.5], n: 1, text: 'Hot inlets', b: [2.0, 2.9], dx: -60, dy: -70 },
    { node: 'manifold', at: [0.98, 0.3, 0.5], n: 2, text: 'Cooler collector', b: [2.05, 2.9], dx: 60, dy: 60 },
    { node: 'manifold', at: [0.58, 0.6, 0.5], n: 1, text: 'Stress peaks where runners merge', b: [3.1, 4.1], dx: 60, dy: -80 },
  ],
};

/* =============================================================== 06 ANTENNA */
const antenna = {
  model: 'antenna.glb',
  cam: [
    { b: 0, pos: [3.4, 1.9, 3.6], tgt: [0, 0.85, 0] },
    { b: 1, pos: [3.9, 2.2, 3.0], tgt: [0, 0.9, 0] },
    { b: 2, pos: [3.8, 2.0, 3.4], tgt: [0.25, 1.0, 0.25] },
    { b: 3, pos: [3.2, 1.8, 3.9], tgt: [0.1, 0.95, 0.1] },
    { b: 4, pos: [3.3, 1.85, 4.0], tgt: [0.1, 0.95, 0.1] },
  ],
  setup(ctx) {
    const s = ctx.state;
    s.az = ctx.node('az'); s.el = ctx.node('el');
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 3, 6), new THREE.MeshBasicMaterial({ color: '#1f4fd6', transparent: true, opacity: 0.45 }));
    beam.rotation.x = Math.PI / 2; beam.position.z = 1.6; beam.userData.noFrame = true; s.el.add(beam);
    const tgt = new THREE.Group(); tgt.name = 'target';
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.006, 8, 32), new THREE.MeshBasicMaterial({ color: '#e2462f' }));
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.015, 10, 8), new THREE.MeshBasicMaterial({ color: '#e2462f' }));
    tgt.add(ring, dot); tgt.userData.noFrame = true; ring.userData.noFrame = dot.userData.noFrame = true;
    ctx.scene.add(tgt); s.tgt = tgt;
    s.piv = new THREE.Vector3(0, 1.12, 0);
  },
  update(ctx, b, t) {
    const s = ctx.state, f = U.step2;
    let az, el, ta = 0.95, te = 0.55;
    if (b < 1) { az = 0.2 + Math.sin(t * 0.3) * 0.03; el = 0.12; }
    else if (b < 1.9) { az = 0.2 + (b - 1) * 1.3; el = 0.12 + (b - 1) * 0.25; }
    else if (b < 2.05) { const k = ease(seg(b, 1.9, 2.05)); az = lerp(0.2 + 0.9 * 1.3, 0.2, k); el = lerp(0.12 + 0.9 * 0.25, 0.12, k); }
    else if (b < 3) { const y = f(seg(b, 2.05, 2.95)); az = lerp(0.2, 0.95, y); el = lerp(0.12, 0.55, y); }
    else { const y = f(seg(b, 3.0, 3.9)); ta = 0.35; te = 0.32; az = lerp(0.95, ta, y); el = lerp(0.55, te, y); }
    s.az.rotation.y = az; s.el.rotation.x = -el;
    const d = V(Math.sin(ta) * Math.cos(te), Math.sin(te), Math.cos(ta) * Math.cos(te));
    s.tgt.position.copy(s.piv).addScaledVector(d, 2.4); s.tgt.lookAt(s.piv);
    s.tgt.visible = b > 1.95;
    s.theta = (az * 180 / Math.PI).toFixed(1);
  },
  callouts: [
    { node: 'az', n: 1, text: 'Azimuth stage: amplifier and motor', b: [0.1, 0.95], dx: 80, dy: 60 },
    { node: 'el', n: 2, text: 'Dish position θ, the output', b: [0.15, 0.95], dx: 80, dy: -80 },
    { node: 'el', n: 1, text: s => `θ = ${s.theta}°`, b: [1.1, 3.95], dx: 80, dy: -80 },
    { node: 'target', n: 2, text: 'Setpoint', b: [2.1, 3.95], dx: 50, dy: -40 },
  ],
};

/* =============================================================== 07 BICYCLE BOM */
const L1OFF = { 'bom1-CAD': [0, 0.2, 0], 'bom1-DIR': [0.55, 0.35, -0.1], 'bom1-TRA': [-0.05, -0.22, 0.6], 'bom1-FRE': [0.05, 0.55, -0.5], 'bom1-ROU-F': [0.62, -0.02, 0.35], 'bom1-ROU-R': [-0.62, -0.02, 0.35] };
const L2OFF = { JAN: [0, 0, 0], PNE: [0, 0, 0.34], CHA: [0, 0, 0.18], MOY: [0, 0, -0.24] };
const bike = {
  model: 'bike.glb',
  cam: [
    { b: 0, pos: [0.7, 1.5, 5.3], tgt: [0.05, 0.5, 0] },
    { b: 1, pos: [1.25, 0.85, 2.3], tgt: [0.55, 0.42, 0.15] },
    { b: 2, pos: [-0.7, 1.05, 3.2], tgt: [0, 0.5, 0] },
    { b: 3, pos: [0.7, 1.0, 2.6], tgt: [0, 0.5, 0] },
    { b: 4, pos: [0.8, 1.05, 2.7], tgt: [0, 0.5, 0] },
  ],
  setup(ctx) {
    const s = ctx.state;
    s.l1 = Object.keys(L1OFF).map((n, i) => { const o = ctx.node(n); return { o, base: o.position.clone(), off: V(...L1OFF[n]), i }; });
    s.l2 = [];
    ctx.root.traverse(o => { const m = /^bom2-(\w+)-([FR])$/.exec(o.name); if (m) s.l2.push({ o, base: o.position.clone(), off: V(...L2OFF[m[1]]) }); });
    s.wheels = [ctx.node('bom1-ROU-F'), ctx.node('bom1-ROU-R')];
  },
  update(ctx, b) {
    const s = ctx.state;
    const k2 = ease(seg(b, 0.9, 1.75));
    s.l2.forEach(p => p.o.position.copy(p.base).addScaledVector(p.off, 1 - k2));
    s.l1.forEach(p => { const k = ease(seg(b, 2.6 + p.i * 0.08, 3.3 + p.i * 0.08)); p.o.position.copy(p.base).addScaledVector(p.off, 1 - k); });
    const spin = ease(seg(b, 3.4, 4.0)) * 7;
    s.wheels.forEach(w => { w.rotation.z = -spin; });
    ctx.root.rotation.y = 0.15 * Math.sin(b * 0.8);
  },
  callouts: [
    { node: 'bom1-CAD', n: 1, text: 'Cadre (MP)', b: [0, 0.95], dx: 60, dy: -90 },
    { node: 'bom2-PNE-F', n: 2, text: 'Pneu (MP)', b: [0, 0.95], dx: 70, dy: 70 },
    { node: 'bom1-ROU-F', n: 1, text: 'Roue (SF) from 4 raw parts', b: [1.4, 2.4], dx: 60, dy: -110 },
    { node: 'bom1-TRA', n: 1, text: 'Transmission, bought from BikeDrive', b: [2.0, 2.7], dx: 70, dy: 70 },
    { node: 'bom1-CAD', n: 1, text: 'Bicyclette complète (PF)', b: [3.35, 4.1], dx: 60, dy: -110 },
  ],
};

/* =============================================================== 09 WELDING POSITIONER */
const jig = {
  model: 'jig.glb',
  cam: [
    { b: 0, pos: [2.4, 1.95, 2.7], tgt: [0.1, 0.72, 0] },
    { b: 1, pos: [1.35, 1.65, 1.5], tgt: [-0.1, 0.98, 0] },
    { b: 2, pos: [2.7, 1.45, 1.7], tgt: [0.35, 0.88, 0] },
    { b: 3, pos: [2.8, 1.5, 1.8], tgt: [0.35, 0.88, 0] },
  ],
  setup(ctx) {
    const s = ctx.state;
    s.frame = ctx.node('frame'); s.hw = ctx.node('handwheel');
    ctx.root.updateMatrixWorld(true);
    s.clamps = [0, 1, 2, 3].map(i => { const o = ctx.node('clamp-' + i); const wp = new THREE.Vector3(); o.getWorldPosition(wp); return { o, sgn: wp.z < 0 ? -1 : 1 }; });
  },
  update(ctx, b) {
    const s = ctx.state;
    const open = 1 - ease(seg(b, 0.85, 1.55));
    s.clamps.forEach(c => { c.o.rotation.x = c.sgn * 0.95 * open; });
    const r = -ease(seg(b, 1.9, 2.8)) * 1.05;
    s.frame.rotation.x = r; s.hw.rotation.x = r * 9;
  },
  callouts: [
    { node: 'handwheel', n: 1, text: 'Handwheel, no motor', b: [0.1, 0.95], dx: 60, dy: -80 },
    { node: 'clamp-0', n: 1, text: 'Toggle clamps', b: [1.0, 1.95], dx: 70, dy: -70 },
    { node: 'work', n: 2, text: 'Workpiece', b: [1.05, 1.95], dx: -80, dy: 70 },
    { node: 'stand-R', n: 1, text: 'Lock pin holds the angle', b: [2.2, 3.1], dx: 60, dy: -90 },
  ],
};


/* =============================================================== HACKATHON: LOCUST COLLECTION */
const locust = {
  model: 'locust.glb',
  cam: [
    { b: 0, pos: [3.7, 2.6, 4.0], tgt: [0.25, 0.8, 0] },
    { b: 1, pos: [2.0, 2.05, 3.3], tgt: [0.25, 0.85, 0] },
    { b: 2, pos: [3.1, 1.7, 2.8], tgt: [0.75, 0.6, 0] },
    { b: 3, pos: [3.9, 2.5, 3.7], tgt: [0.3, 0.8, 0] },
  ],
  setup(ctx) {
    const s = ctx.state;
    const CX = [-0.6, 0, 0.6];
    s.CX = CX;
    s.gates = CX.map((_, i) => ctx.node('gate-' + i));
    s.hops = CX.map((_, i) => { const o = ctx.node('hopper-' + i); return { o, x: o.position.x, y: o.position.y }; });
    s.leds = CX.map((_, i) => { const o = ctx.node('led-' + i); cloneMat(o); return o; });
    s.rollers = [0, 1].map(i => ctx.node('roller-' + i));
    s.fill = ctx.node('fill');
    // a locust: long body, head, two big hind legs
    const body = new THREE.CapsuleGeometry(0.007, 0.03, 4, 8); body.rotateZ(Math.PI / 2);
    const head = new THREE.SphereGeometry(0.008, 8, 6); head.translate(0.022, 0.002, 0);
    const legL = new THREE.BoxGeometry(0.03, 0.003, 0.003); legL.rotateZ(0.6); legL.translate(-0.006, 0.008, 0.008);
    const legR = legL.clone(); legR.translate(0, 0, -0.016);
    const g = mergeGeometries([body, head, legL, legR]);
    const N = 60;
    const im = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: '#8a9a3a', roughness: 0.6 }), N);
    im.castShadow = true; im.userData.noFrame = true; im.frustumCulled = false;
    ctx.scene.add(im);
    const r = rng(42);
    s.bugs = [];
    for (let k = 0; k < N; k++) {
      const c = k % 3;
      s.bugs.push({
        c, x: CX[c] + (r() - 0.5) * 0.38, z: (r() - 0.5) * 0.38, yaw: r() * 6.28,
        ph: r() * 6.28, f: 1.5 + r() * 2.5, j: r(), bx: (r() - 0.5) * 0.26, bz: (r() - 0.5) * 0.26, lane: (r() - 0.5) * 0.12,
      });
    }
    s.im = im; s.N = N; s.m = new THREE.Matrix4(); s.q = new THREE.Quaternion(); s.e = new THREE.Euler();
    s.p = new THREE.Vector3(); s.sc = new THREE.Vector3(1, 1, 1);
    s.count = 0; s.lev = 0;
  },
  update(ctx, b, t) {
    const s = ctx.state;
    const open = s.CX.map((_, i) => { const a = 0.95 + i * 0.4; return ease(seg(b, a, a + 0.18)) * (1 - ease(seg(b, a + 0.85, a + 1.05))); });
    s.gates.forEach((g, i) => { g.rotation.z = -1.3 * open[i]; });
    s.hops.forEach((h, i) => { const v = open[i] > 0.05 ? 0.004 * Math.sin(t * 90 + i) : 0; h.o.position.x = h.x + v; });
    s.leds.forEach((o, i) => eachMesh(o, m => { m.material.emissiveIntensity = open[i] > 0.05 ? 3 + 2 * Math.sin(t * 10) : 0.15; }));
    const belt = seg(b, 0.95, 2.9) > 0 && b < 3.0 ? 1 : 0;
    s.rollers.forEach(o => { o.rotation.z -= belt * 0.12; });
    let arrived = 0;
    for (let k = 0; k < s.N; k++) {
      const it = s.bugs[k];
      const rel = 0.95 + it.c * 0.4 + 0.04 + it.j * 0.42;
      const u = U.clamp((b - rel) / 0.95);
      let x, y, z, yaw = it.yaw, pitch = 0;
      const gx = s.CX[it.c];
      if (u <= 0) {
        // inside the cage: crawl and hop
        const hop = Math.max(0, Math.sin(t * it.f + it.ph)); 
        x = it.x + Math.sin(t * 0.3 + it.ph) * 0.03; z = it.z + Math.cos(t * 0.27 + it.ph) * 0.03;
        y = 1.065 + Math.pow(hop, 6) * 0.09; yaw = it.yaw + Math.sin(t * 0.2 + it.ph) * 0.8;
      } else if (u < 0.2) {
        const v = ease(u / 0.2); x = lerp(it.x, gx, v); z = lerp(it.z, 0, v); y = lerp(1.065, 0.83, v); pitch = -0.8 * v;
      } else if (u < 0.32) {
        const v = (u - 0.2) / 0.12; x = gx; z = it.lane * v; y = lerp(0.83, 0.57, v * v); pitch = -1.2;
      } else if (u < 0.86) {
        const v = (u - 0.32) / 0.54; x = lerp(gx, 1.16, v); z = it.lane; y = 0.565; yaw = 0;
      } else if (u < 1) {
        const v = (u - 0.86) / 0.14; x = lerp(1.16, 1.42 + it.bx, v); z = lerp(it.lane, it.bz, v);
        y = lerp(0.57, 0.06 + s.lev * 0.36, v) + Math.sin(v * Math.PI) * 0.06; pitch = 1.2 * v;
      } else {
        arrived++; x = 1.42 + it.bx; z = it.bz; y = 0.03 + (s.lev || 0) * 0.37 + 0.008;
      }
      s.p.set(x, y, z); s.e.set(0, yaw, pitch, 'YZX'); s.q.setFromEuler(s.e);
      s.m.compose(s.p, s.q, s.sc); s.im.setMatrixAt(k, s.m);
    }
    s.im.instanceMatrix.needsUpdate = true;
    s.lev = arrived / s.N;
    s.fill.scale.y = Math.max(0.02, s.lev * 0.9);
    s.fill.visible = s.lev > 0;
    if (arrived > s.count && arrived % 5 === 0) SFX()?.tick();
    s.count = arrived;
    SFX()?.level('belt', 'motor', belt * (b > 0.95 && b < 2.95 ? 0.7 : 0), 70);
    open.forEach((o, i) => { if (o > 0.5 && !s['g' + i]) { s['g' + i] = 1; SFX()?.beep(660 + i * 120, 1); } else if (o < 0.1) s['g' + i] = 0; });
  },
  callouts: [
    { node: 'cage-0', n: 1, text: 'Rearing cages', b: [0.05, 0.9], dx: -80, dy: -90 },
    { node: 'gate-1', n: 1, text: 'Gate opens, hopper vibrates', b: [1.0, 1.9], dx: -90, dy: 80 },
    { node: 'belt', n: 2, text: 'Conveyor to the bin', b: [1.2, 2.2], dx: 40, dy: 90 },
    { node: 'bin', n: 1, text: s => `Collected: ${s.count} / ${s.N}`, b: [1.9, 3.2], dx: 70, dy: -90 },
  ],
};

export const SCENES = { exo, locust, greenhouse, warehouse, mes, fea, antenna, bike, ml, jig };
