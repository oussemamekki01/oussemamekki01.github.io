// Synthesized sound effects (Web Audio, no files). Off until the visitor turns them on.
const S = { on: false, ctx: null, master: null, loops: {}, last: {} };

function ensure() {
  if (!S.ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    S.ctx = new AC();
    S.master = S.ctx.createGain(); S.master.gain.value = 0.4;
    const comp = S.ctx.createDynamicsCompressor(); comp.threshold.value = -18;
    S.master.connect(comp); comp.connect(S.ctx.destination);
  }
  if (S.ctx.state === 'suspended') S.ctx.resume();
  return true;
}
function throttle(key, ms) {
  const now = performance.now();
  if (S.last[key] && now - S.last[key] < ms) return false;
  S.last[key] = now; return true;
}
function tone(f, dur, type = 'sine', vol = 0.15, f2 = null, delay = 0) {
  if (!S.on || !ensure()) return;
  const t = S.ctx.currentTime + delay, o = S.ctx.createOscillator(), g = S.ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(S.master); o.start(t); o.stop(t + dur + 0.02);
}
let noiseBuf = null;
function noise(dur, vol, f1, f2, q = 1, type = 'bandpass') {
  if (!S.on || !ensure()) return;
  if (!noiseBuf) { noiseBuf = S.ctx.createBuffer(1, S.ctx.sampleRate * 1.5, S.ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const t = S.ctx.currentTime, src = S.ctx.createBufferSource(), fl = S.ctx.createBiquadFilter(), g = S.ctx.createGain();
  src.buffer = noiseBuf; fl.type = type; fl.Q.value = q;
  fl.frequency.setValueAtTime(f1, t); fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(fl); fl.connect(g); g.connect(S.master); src.start(t); src.stop(t + dur + 0.05);
}
// continuous sounds whose level and pitch follow the scene (pump, crane motor)
function loop(name, kind) {
  if (S.loops[name] || !ensure()) return S.loops[name];
  const g = S.ctx.createGain(); g.gain.value = 0;
  const fl = S.ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = kind === 'pump' ? 420 : 900;
  const o = S.ctx.createOscillator(); o.type = kind === 'pump' ? 'triangle' : 'sawtooth'; o.frequency.value = kind === 'pump' ? 95 : 70;
  const o2 = S.ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = (kind === 'pump' ? 95 : 70) * 2.01;
  const g2 = S.ctx.createGain(); g2.gain.value = 0.3;
  o.connect(fl); o2.connect(g2); g2.connect(fl); fl.connect(g); g.connect(S.master); o.start(); o2.start();
  return (S.loops[name] = { g, o, o2, fl });
}

export const SFX = {
  get on() { return S.on; },
  set(v) {
    S.on = v;
    if (v) { ensure(); tone(660, 0.12, 'sine', 0.12, 990); tone(990, 0.18, 'sine', 0.08, 1320, 0.08); }
    else SFX.stopLoops();
  },
  blip(f = 1200) { if (throttle('blip', 60)) tone(f, 0.05, 'triangle', 0.06); },
  tick() { if (throttle('tick', 80)) { tone(1800, 0.025, 'square', 0.025); tone(900, 0.06, 'sine', 0.05, 1400); } },
  whoosh() { if (throttle('whoosh', 600)) { noise(0.8, 0.22, 250, 3500, 0.7); tone(110, 0.9, 'sine', 0.12, 220); tone(165, 1.0, 'sine', 0.06, 330, 0.1); } },
  snap() { if (throttle('snap', 55)) { noise(0.05, 0.25, 2500, 1800, 4); tone(220, 0.07, 'triangle', 0.12, 110); } },
  beep(f = 1000, n = 1) { if (!throttle('beep' + f, 250)) return; for (let i = 0; i < n; i++) tone(f, 0.11, 'square', 0.045, null, i * 0.16); },
  scan() { if (throttle('scan', 400)) { tone(1320, 0.08, 'sine', 0.07); tone(1760, 0.1, 'sine', 0.05, null, 0.08); } },
  crackle() { if (throttle('crackle', 35)) noise(0.03 + Math.random() * 0.04, 0.12 + Math.random() * 0.1, 3000 + Math.random() * 3000, 6000, 1.2, 'highpass'); },
  level(name, kind, lvl, pitch) {
    if (!S.on) return;
    const L = loop(name, kind); if (!L) return;
    const t = S.ctx.currentTime;
    L.g.gain.setTargetAtTime(Math.max(0, Math.min(1, lvl)) * (kind === 'pump' ? 0.22 : 0.12), t, 0.08);
    if (pitch) { L.o.frequency.setTargetAtTime(pitch, t, 0.1); L.o2.frequency.setTargetAtTime(pitch * 2.01, t, 0.1); }
  },
  stopLoops() {
    if (!S.ctx) return;
    for (const k in S.loops) { const L = S.loops[k]; L.g.gain.setTargetAtTime(0, S.ctx.currentTime, 0.05); }
  },
};
window.SFX = SFX;

// toggle button in the top bar
const btn = document.getElementById('snd');
if (btn) {
  const lbl = btn.querySelector('span');
  const apply = v => { btn.setAttribute('aria-pressed', v); if (lbl) lbl.textContent = v ? 'Sound on' : 'Sound off'; };
  btn.addEventListener('click', () => { const v = !S.on; SFX.set(v); apply(v); try { localStorage.setItem('om-sound', v ? '1' : '0'); } catch (e) {} });
  // remember the choice, but browsers only allow audio after a click, so it starts on the first interaction
  let saved = false; try { saved = localStorage.getItem('om-sound') === '1'; } catch (e) {}
  if (saved) {
    apply(true);
    const arm = () => { SFX.set(true); removeEventListener('pointerdown', arm); removeEventListener('keydown', arm); };
    addEventListener('pointerdown', arm); addEventListener('keydown', arm);
  }
}
