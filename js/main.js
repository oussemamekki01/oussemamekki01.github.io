import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SCENES, U } from './scenes.js?v=5';

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const canvas = document.getElementById('stage');
const calloutLayer = document.getElementById('callouts');
const leaders = document.getElementById('leaders');
const bootBar = document.querySelector('.boot-bar i'), bootPct = document.getElementById('boot-pct'), bootTxt = document.getElementById('boot-txt');
const hud = document.querySelector('.hud'), hudNo = document.getElementById('hud-no'), hudName = document.getElementById('hud-name'), hudFill = document.getElementById('hud-fill');

// links without a URL yet stay hidden instead of pointing nowhere
document.querySelectorAll('a.needs-url').forEach(a => { if (a.getAttribute('href') === '#') a.parentElement.hidden = true; });

/* ------------------------------------------------------------------ renderer */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
} catch (e) {
  document.body.classList.add('no-webgl');
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const pmrem = new THREE.PMREMGenerator(renderer);
const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 300);
let W = 1, H = 1, mobile = false;
function resize() {
  W = window.innerWidth; H = window.innerHeight; mobile = W <= 860;
  renderer.setSize(W, H, false);
  camera.aspect = W / H;
  // push the model to the right of the text column on desktop, upward on phones
  if (mobile) camera.setViewOffset(W, H, 0, H * 0.2, W, H);
  else camera.setViewOffset(W, H, -W * 0.17, 0, W, H);
  camera.updateProjectionMatrix();
  leaders.setAttribute('viewBox', `0 0 ${W} ${H}`);
}
window.addEventListener('resize', resize);
resize();

/* ------------------------------------------------------------------ load */
const gltfLoader = new GLTFLoader();
const files = [...new Set(Object.values(SCENES).map(s => s.model))];
const gltfs = {};
let done = 0;
await Promise.all(files.map(f => gltfLoader.loadAsync('assets/models/' + f + '?v=5').then(g => {
  gltfs[f] = g; done++;
  const p = Math.round(done / files.length * 100);
  bootBar.style.width = p + '%'; bootPct.textContent = p + '%'; bootTxt.textContent = `Loading 3D models ${done}/${files.length}`;
})));
bootTxt.textContent = 'Ready';
setTimeout(() => document.getElementById('boot').classList.add('gone'), 250);

/* ------------------------------------------------------------------ scenes */
const used = {};
const built = {};
const tmpV = new THREE.Vector3(), tmpBox = new THREE.Box3();

function buildScene(key) {
  const def = SCENES[key];
  const g = gltfs[def.model];
  const root = used[def.model] ? g.scene.clone(true) : g.scene;
  used[def.model] = true;
  const scene = new THREE.Scene();
  scene.environment = envTex;
  scene.add(root);
  root.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    const m = o.material;
    if (m && m.transparent) { o.castShadow = false; m.depthWrite = false; }
    if (m && m.name === 'glass') { m.envMapIntensity = 1.5; }
  });
  const ctx = { key, def, scene, root, camera, node: n => scene.getObjectByName(n), state: {}, U };
  def.setup && def.setup(ctx);

  const box = new THREE.Box3();
  root.traverse(o => { if (o.isMesh && o.visible && !o.userData.noFrame) { tmpBox.setFromObject(o); box.union(tmpBox); } });
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const R = Math.max(size.x, size.y, size.z);

  scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x1a2440, 0.9));
  // cyan rim from behind and a cool blue fill: reads well on the dark page
  const rim = new THREE.DirectionalLight(0x3ee6ff, 2.2);
  rim.position.copy(center).add(new THREE.Vector3(-1.2, 1.1, -1.6).multiplyScalar(R * 1.4));
  const fill = new THREE.DirectionalLight(0x4d7cff, 0.9);
  fill.position.copy(center).add(new THREE.Vector3(-1.5, 0.4, 1.2).multiplyScalar(R * 1.4));
  scene.add(rim, fill);
  const sun = new THREE.DirectionalLight(0xffffff, 1.9);
  sun.position.copy(center).add(new THREE.Vector3(0.9, 1.6, 1.1).multiplyScalar(R * 1.4));
  sun.target.position.copy(center);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera; sc.left = sc.bottom = -R * 1.1; sc.right = sc.top = R * 1.1; sc.near = 0.01; sc.far = R * 6;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 5;
  scene.add(sun, sun.target);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(R * 8, R * 8), new THREE.ShadowMaterial({ opacity: 0.5 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(center.x, box.min.y - 0.002, center.z);
  ground.receiveShadow = true; ground.userData.noFrame = true;
  scene.add(ground);
  if (def.groundY !== undefined) ground.position.y = def.groundY;
  // glowing floor grid that fades out with distance
  const gsize = R * 4, gtex = makeGridTexture();
  const gridMesh = new THREE.Mesh(new THREE.PlaneGeometry(gsize, gsize), new THREE.MeshBasicMaterial({ map: gtex, transparent: true, depthWrite: false, opacity: 0.9, toneMapped: false }));
  gridMesh.rotation.x = -Math.PI / 2; gridMesh.position.set(center.x, ground.position.y + 0.001, center.z); gridMesh.userData.noFrame = true;
  scene.add(gridMesh);
  const halo = new THREE.Mesh(new THREE.CircleGeometry(R * 0.9, 48), new THREE.MeshBasicMaterial({ map: haloTexture(), transparent: true, depthWrite: false, toneMapped: false }));
  halo.rotation.x = -Math.PI / 2; halo.position.set(center.x, ground.position.y + 0.002, center.z); halo.userData.noFrame = true;
  scene.add(halo);

  // callout DOM
  ctx.callouts = (def.callouts || []).map(c => {
    const el = document.createElement('div'); el.className = 'co'; el.style.opacity = 0;
    calloutLayer.appendChild(el);
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); dot.setAttribute('r', 3.5);
    line.style.opacity = dot.style.opacity = 0;
    leaders.append(line, dot);
    return { c, el, line, dot, last: '' };
  });
  built[key] = ctx;
  return ctx;
}

function makeGridTexture() {
  // grid lines baked with a radial fade so the floor dissolves into the page
  const N = 1024, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(62,230,255,0.5)'; g.lineWidth = 1.5;
  for (let i = 0; i <= N; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, N); g.moveTo(0, i); g.lineTo(N, i); g.stroke(); }
  g.globalCompositeOperation = 'destination-in';
  const gr = g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
  gr.addColorStop(0, 'rgba(0,0,0,0.9)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, N, N);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function haloTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'), gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, 'rgba(62,230,255,0.22)'); gr.addColorStop(0.5, 'rgba(77,124,255,0.08)'); gr.addColorStop(1, 'rgba(77,124,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/* ------------------------------------------------------------------ camera path */
function camAt(keys, b, out) {
  let i = 0;
  while (i < keys.length - 2 && b >= keys[i + 1].b) i++;
  const a = keys[i], z = keys[Math.min(i + 1, keys.length - 1)];
  const t = z.b === a.b ? 0 : U.ease(U.clamp((b - a.b) / (z.b - a.b)));
  out.pos.set(...a.pos).lerp(tmpV.set(...z.pos), t);
  out.tgt.set(...a.tgt).lerp(tmpV.set(...z.tgt), t);
  out.fov = U.lerp(a.fov || 32, z.fov || 32, t);
}
const camState = { pos: new THREE.Vector3(), tgt: new THREE.Vector3(), fov: 32 };
const camSmooth = { pos: new THREE.Vector3(), tgt: new THREE.Vector3(), fov: 32, init: false };

/* ------------------------------------------------------------------ scroll state */
const stories = [...document.querySelectorAll('.story')].map(el => ({
  el, id: el.id, key: el.dataset.scene, name: el.dataset.name, no: el.dataset.no,
  steps: [...el.querySelectorAll(':scope > .step:not(.intro)')], intros: [...el.querySelectorAll(':scope > .intro')]
}));
const railLinks = [...document.querySelectorAll('.rail a')];
const compact = document.getElementById('more');

function readScroll() {
  const c = window.innerHeight * 0.5;
  for (const s of stories) {
    const r = s.el.getBoundingClientRect();
    if (c >= r.top && c < r.bottom) {
      for (const it of s.intros) { const ir = it.getBoundingClientRect(); if (c >= ir.top && c < ir.bottom) return { story: s, b: 0, dim: true, intro: true }; }
      for (let i = 0; i < s.steps.length; i++) {
        const sr = s.steps[i].getBoundingClientRect();
        if (c >= sr.top && c < sr.bottom) {
          return { story: s, b: i + (c - sr.top) / sr.height, dim: s.steps[i].hasAttribute('data-dim') };
        }
      }
      return { story: s, b: 0, dim: false };
    }
  }
  return null;
}

/* ------------------------------------------------------------------ plots (antenna) */
const zeta = 0.7, wn = 9, wd = wn * Math.sqrt(1 - zeta * zeta);
const PLOTS = {
  ramp: t => Math.min(t * 1.35, 1.45),
  sf: t => 1 - Math.exp(-zeta * wn * t) * (Math.cos(wd * t) + zeta / Math.sqrt(1 - zeta * zeta) * Math.sin(wd * t)),
};
U.step2 = PLOTS.sf;
const plotEls = [...document.querySelectorAll('svg.plot')].map(svg => {
  const f = PLOTS[svg.dataset.plot];
  const X = t => 28 + t * 280, Y = v => 104 - v / 1.5 * 92;
  let d = '';
  for (let i = 0; i <= 120; i++) { const t = i / 120; d += (i ? 'L' : 'M') + X(t).toFixed(1) + ' ' + Y(f(t)).toFixed(1); }
  svg.innerHTML = `<line class="ax" x1="28" y1="104" x2="312" y2="104"/><line class="ax" x1="28" y1="8" x2="28" y2="104"/>
    <line class="ref" x1="28" y1="${Y(1)}" x2="312" y2="${Y(1)}"/><text x="4" y="${Y(1) + 3}">1.0</text><text x="290" y="117">t</text>
    <path class="cv" d="${d}"/><circle class="dot" r="4" cx="${X(0)}" cy="${Y(0)}"/>`;
  const step = svg.closest('.step');
  return { svg, f, X, Y, dot: svg.querySelector('.dot'), story: svg.closest('.story'), idx: [...step.parentElement.querySelectorAll(':scope > .step:not(.intro)')].indexOf(step) };
});

/* ------------------------------------------------------------------ loop */
let activeKey = null, ctx = null, bShown = 0, switching = false;
const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
window.addEventListener('pointermove', e => { mouse.x = e.clientX / W - 0.5; mouse.y = e.clientY / H - 0.5; });
const clock = new THREE.Clock();
let time = 0;

function updateCallouts(cx, b) {
  for (const k of cx.callouts) {
    const { c, el, line, dot } = k;
    const [b0, b1] = c.b;
    let o = U.clamp(Math.min((b - b0) / 0.12, (b1 - b) / 0.12));
    let anchor = null;
    if (o > 0.001) {
      const obj = cx.node(c.node);
      if (obj && obj.visible !== false) {
        if (c.at) {
          let mesh = null; obj.traverse(m => { if (!mesh && m.isMesh) mesh = m; });
          if (mesh) {
            if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
            const bb = mesh.geometry.boundingBox;
            tmpV.set(U.lerp(bb.min.x, bb.max.x, c.at[0]), U.lerp(bb.min.y, bb.max.y, c.at[1]), U.lerp(bb.min.z, bb.max.z, c.at[2])).applyMatrix4(mesh.matrixWorld);
            anchor = tmpV;
          }
        } else {
          tmpBox.setFromObject(obj); anchor = tmpBox.getCenter(tmpV);
        }
      }
    }
    if (!anchor) o = 0;
    if (o > 0.001) {
      anchor.project(camera);
      if (anchor.z > 1) o = 0;
      const x = (anchor.x * 0.5 + 0.5) * W, y = (-anchor.y * 0.5 + 0.5) * H;
      const txt = typeof c.text === 'function' ? c.text(cx.state) : c.text;
      const html = (c.n ? `<span class="n">${c.n}</span>` : '') + txt;
      if (html !== k.last) { el.innerHTML = html; k.last = html; k.w = el.offsetWidth || 160; }
      let dx = c.dx ?? 80;
      const minX = W * 0.36, maxX = W - 70;
      if (dx > 0 && x + dx + k.w > maxX) dx = -Math.abs(dx);
      if (dx < 0 && x + dx - k.w < minX) dx = Math.abs(dx);
      const lx = x + dx, ly = U.clamp(y + (c.dy ?? -50), 70, H - 40);
      const left = dx < 0;
      el.style.transform = `translate(${lx}px, ${ly}px) translate(${left ? '-100%' : '0'}, -50%)`;
      line.setAttribute('x1', x); line.setAttribute('y1', y); line.setAttribute('x2', lx); line.setAttribute('y2', ly);
      dot.setAttribute('cx', x); dot.setAttribute('cy', y);
    }
    el.style.opacity = o; line.style.opacity = o; dot.style.opacity = o;
  }
}
function hideCallouts(cx) { if (!cx) return; for (const k of cx.callouts) k.el.style.opacity = k.line.style.opacity = k.dot.style.opacity = 0; }

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  time += reduceMotion ? 0 : dt;
  const st = readScroll();

  // rail highlight
  const cur = st ? st.story.id : (compact.getBoundingClientRect().top < H * 0.5 && compact.getBoundingClientRect().bottom > H * 0.5 ? 'more' : null);
  railLinks.forEach(a => a.classList.toggle('active', a.dataset.for === cur));
  if (st) {
    hud.classList.add('on'); hudNo.textContent = st.story.no; hudName.textContent = st.story.name;
    hudFill.style.width = (st.intro ? 2 : Math.min(100, (st.b + 1) / st.story.steps.length * 100)) + '%';
  } else hud.classList.remove('on');

  const wantKey = st ? st.story.key : null;
  if (wantKey !== activeKey && !switching) {
    window.SFX && window.SFX.stopLoops();
    if (activeKey && wantKey) {
      // quick dip between two adjacent 3D projects
      switching = true; canvas.classList.remove('on'); hideCallouts(ctx);
      setTimeout(() => { activeKey = wantKey; ctx = built[wantKey] || buildScene(wantKey); bShown = readScroll()?.b ?? 0; camSmooth.init = false; switching = false; }, 260);
    } else {
      hideCallouts(ctx);
      activeKey = wantKey;
      if (wantKey) { ctx = built[wantKey] || buildScene(wantKey); bShown = st.b; camSmooth.init = false; }
      else ctx = null;
    }
  }
  if (!switching) {
    canvas.classList.toggle('on', !!(st && ctx && !st.dim));
    canvas.classList.toggle('dim', !!(st && ctx && st.dim));
  }

  // antenna plot markers
  for (const p of plotEls) {
    if (st && st.story.el === p.story) {
      const t = U.clamp(st.b - p.idx);
      p.dot.setAttribute('cx', p.X(t)); p.dot.setAttribute('cy', p.Y(p.f(t)));
    }
  }

  if (!ctx || switching || !st || st.story.key !== activeKey) return;
  bShown += (st.b - bShown) * Math.min(1, dt * 7);
  const b = bShown;

  ctx.def.update && ctx.def.update(ctx, b, time, dt);
  camAt(ctx.def.cam, b, camState);
  mouse.sx += (mouse.x - mouse.sx) * Math.min(1, dt * 3); mouse.sy += (mouse.y - mouse.sy) * Math.min(1, dt * 3);
  if (!camSmooth.init) { camSmooth.pos.copy(camState.pos); camSmooth.tgt.copy(camState.tgt); camSmooth.fov = camState.fov; camSmooth.init = true; }
  const k = Math.min(1, dt * 5);
  camSmooth.pos.lerp(camState.pos, k); camSmooth.tgt.lerp(camState.tgt, k); camSmooth.fov += (camState.fov - camSmooth.fov) * k;
  camera.position.copy(camSmooth.pos);
  // portrait screens need the camera further back to fit the same model
  const aspect = W / H;
  if (aspect < 1.25) camera.position.sub(camSmooth.tgt).multiplyScalar(Math.min(2.1, 1.25 / Math.max(aspect, 0.4)) * (mobile ? 1 : 0.85) + (mobile ? 0 : 0.15)).add(camSmooth.tgt);
  const dist = camera.position.distanceTo(camSmooth.tgt);
  if (!mobile && !reduceMotion) { camera.position.x += mouse.sx * dist * 0.06; camera.position.y -= mouse.sy * dist * 0.04; }
  camera.lookAt(camSmooth.tgt);
  if (camera.fov !== camSmooth.fov) { camera.fov = camSmooth.fov; camera.updateProjectionMatrix(); }
  ctx.scene.updateMatrixWorld();
  renderer.render(ctx.scene, camera);
  if (!mobile && !st.intro) updateCallouts(ctx, b); else hideCallouts(ctx);
}
// build the first scene right away so the hero appears without a hitch
ctx = buildScene('exo'); activeKey = null;
requestAnimationFrame(frame);
document.title = document.title; // keep
window.__ready = true;
