/* game.js - you are standing on the factory floor.

   Walk to the machine, start it from its own control panel, open the guard,
   look into any part of it. Every number and every movement of the machine
   comes from physics.js; this file only turns solver results into motion. */

import * as THREE from 'three';
import * as P from './physics.js';
import { PART_BY_ID, PARTS } from './animation.js';
import { pose, AX, STROKE, PART_SCALE } from './machine.js';
import { HALL, BLOCKERS, loadTextures, buildHall, Floor, buildProps, buildMachines, crateGeo } from './world.js';

const $ = id => document.getElementById(id), Q = new URLSearchParams(location.search);
const TEST = Q.has('test'), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = x => x * x * (3 - 2 * x);
const touch = matchMedia('(pointer: coarse)').matches;

/* parts the older catalogue does not have */
const EXTRA = [
  { id: 'hmi', name: 'Control panel', group: 'Machine', what: 'Where the operator sets temperatures, times and pressures and starts the cycle. The screen shows the calculated cavity pressure and where the cycle is now.',
    fig: r => [['Cycle time', r.t_cycle.toFixed(2) + ' s'], ['Output', r.shotsPerHour.toFixed(0) + ' parts/h']] },
  { id: 'cover', name: 'Clamp cover', group: 'Machine', what: 'Sheet-metal housing over the toggle. Switch on X-ray to watch the links fold and lock behind it.', fig: r => [['Clamp force held', r.F_clamp_t.toFixed(1) + ' t']] },
  { id: 'cabinet', name: 'Power and hydraulics cabinet', group: 'Machine', what: 'Holds the drives, the pump and the control electronics behind louvred doors.', fig: r => [['Machine capacity', r.machine.tonnage + ' t']] },
  { id: 'carriage', name: 'Injection carriage', group: 'Injection unit', what: 'Slides the whole injection unit forward so that the nozzle seals against the sprue bush.', fig: r => [['Peak pressure', (r.p_gate / 1e6).toFixed(1) + ' MPa']] },
  { id: 'robot', name: 'Take-out robot', group: 'Machine', what: 'Three-axis picker used for parts that must not be dropped. It is parked here: this job drops its parts onto the conveyor.', fig: r => [['Ejection time', r.t_eject.toFixed(1) + ' s']] }
];
const INFO = { ...PART_BY_ID }; for (const p of EXTRA) INFO[p.id] = p;
const PHOTO = { hopper: 'hopper', barrel: 'barrel', heater: 'barrel', screw: 'screw', cushion: 'screw', nozzle: 'nozzle', sprue: 'nozzle', cool: 'cooling', pin: 'ejector', 'mould-core': 'ejector', 'mould-cav': 'cooling',
  'platen-fix': 'clamp', 'platen-mov': 'clamp', 'platen-end': 'clamp', tie: 'clamp', toggle: 'clamp', belt: 'conveyor', skin: 'skin', melt: 'part' };

/* where the camera goes to look at each part, and whether the covers fade */
const VIEW = {
  hopper: [[1.9, 2.55, 2.3], [1.42, 2.45, 0]], barrel: [[.75, 2.0, 1.75], [.6, 1.6, 0]], heater: [[.95, 1.95, 1.2], [.6, 1.62, 0]],
  screw: [[.55, 1.9, 1.25], [.62, 1.6, 0], 1], cushion: [[-.1, 1.85, .95], [.1, 1.6, 0], 1], nozzle: [[-.3, 1.95, 1.05], [-.4, 1.6, 0], 1], sprue: [[-.9, 1.95, .95], [-.78, 1.6, 0], 1],
  'mould-cav': [[-2.0, 1.75, 1.55], [-.95, 1.55, 0]], 'mould-core': [[-.55, 1.8, 1.5], [-1.2, 1.55, 0]], cool: [[-.75, 1.95, 1.25], [-.98, 1.55, .1], 1],
  melt: [[-.42, 1.98, .34], [-.98, 1.6, .05], 1], skin: [[-.90, 1.96, .33], [-.985, 1.745, .155], 1], pin: [[-.7, 1.85, .95], [-1.15, 1.58, 0], 1],
  'platen-fix': [[-1.25, 2.0, 1.75], [-.5, 1.6, 0]], 'platen-mov': [[-1.0, 2.0, 1.8], [-1.6, 1.6, 0]], 'platen-end': [[-2.7, 2.1, 1.9], [-3.3, 1.6, 0], 1],
  tie: [[-1.3, 2.35, 1.5], [-1.5, 1.9, 0]], toggle: [[-2.15, 1.72, 1.75], [-2.45, 1.58, 0], 1], drive: [[2.7, 2.2, 1.9], [2.3, 1.6, 0]], guard: [[-1.18, 1.75, 2.4], [-1.18, 1.6, 0]], guardframe: [[-.9, 1.75, 2.6], [-1.18, 1.6, 0]],
  bed: [[-2.0, 1.4, 3.0], [-1.2, .6, 0]], belt: [[-.2, 1.5, 3.1], [-1.0, .4, 1.2]], hmi: [[.02, 1.78, 1.62], [.01, 1.72, .9]], cover: [[-2.6, 2.0, 2.7], [-2.8, 1.6, 0]],
  cabinet: [[2.7, 1.5, 2.6], [2.4, .7, 0]], carriage: [[1.6, 1.7, 2.2], [1.5, 1.25, 0]], robot: [[-2.4, 2.6, 2.7], [-1.0, 2.75, -.6]]
};
const ORDER = ['hopper', 'barrel', 'heater', 'screw', 'cushion', 'nozzle', 'sprue', 'mould-cav', 'mould-core', 'cool', 'melt', 'skin', 'pin', 'platen-fix', 'platen-mov', 'platen-end', 'tie', 'toggle', 'guard', 'guardframe', 'drive', 'carriage', 'cabinet', 'bed', 'cover', 'belt', 'robot', 'hmi'];

/* ------------------------------------------------------------ renderer */
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ antialias: true, canvas, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xe8e8e4);
const camera = new THREE.PerspectiveCamera(68, 1, .04, 70); camera.rotation.order = 'YXZ';
let ratio = TEST ? .6 : Math.min(devicePixelRatio || 1, touch ? 1.5 : 1.75), W = 0, H = 0;
function size() {
  W = innerWidth; H = innerHeight; renderer.setPixelRatio(ratio); renderer.setSize(W, H, false);
  camera.aspect = W / H; camera.fov = W < H ? 82 : 68; camera.updateProjectionMatrix();
}
addEventListener('resize', size);

/* ------------------------------------------------------------ settings and solver */
let DB = null, cached = null, key = '';
const IDS = ['mat', 'L', 'W', 'h', 'Tm', 'Tw', 'tf', 'ph', 'tp', 'ncav', 'ton'];
const num = (id, lo, hi) => { const v = parseFloat($(id).value); return clamp(Number.isFinite(v) ? v : lo, lo, hi); };
function solve() {
  const k = IDS.map(i => $(i).value).join('|');
  if (k !== key) {
    const mat = DB.materials[$('mat').value];
    cached = P.solve({ key: $('mat').value, mat, geo: { type: 'strip', L: num('L', 20, 400) / 1000, W: num('W', 10, 300) / 1000, h: num('h', .5, 6) / 1000 },
      T_melt: num('Tm', 150, 300), T_mould: num('Tw', 10, 110), t_fill: num('tf', .1, 5), p_hold: num('ph', 0, 120) * 1e6, t_pack: num('tp', 0, 15),
      t_close: 1, t_eject: 1, n_cav: Math.round(num('ncav', 1, 16)), Cf: 1, machine: { tonnage: num('ton', 25, 800) } });
    key = k; labels();
  }
  return cached;
}
function labels() {
  $('hV').textContent = num('h', .5, 6).toFixed(1) + ' mm'; $('TmV').textContent = $('Tm').value + ' °C'; $('TwV').textContent = $('Tw').value + ' °C';
  $('tfV').textContent = num('tf', .1, 5).toFixed(2) + ' s'; $('phV').textContent = $('ph').value + ' MPa'; $('tpV').textContent = num('tp', 0, 15).toFixed(1) + ' s'; $('tonV').textContent = $('ton').value + ' t';
}

/* ------------------------------------------------------------ the cycle */
const sim = { run: false, t: 0, shots: 0, made: 0, stage: 'IDLE', f: 0, door: 0, doorTo: 0, speed: 1, released: false, turn: 0 };
function stageAt(r, t) {
  let a = 0;
  for (const [n, d] of [['CLOSING', r.t_close], ['FILLING', r.t_fill], ['PACKING', r.t_pack], ['COOLING', r.t_cool], ['EJECTION', r.t_eject]]) {
    if (t < a + d) return { n, f: (t - a) / d }; a += d;
  }
  return { n: 'EJECTION', f: 1 };
}
const guardOpen = () => sim.door > .04 || sim.doorTo > 0;
function start() { if (!cached.coolingValid) return toast('The part never cools to its demoulding temperature. Lower the mould temperature.'); if (guardOpen()) return toast('Guard is open. Close it first: the machine will not run.'); sim.run = !sim.run; if (sim.run && sim.stage === 'IDLE') sim.t = 0; sync(); }
function sync() { $('runBtn').textContent = sim.run ? 'Pause machine' : 'Start machine'; $('runBtn').classList.toggle('on', !sim.run); $('pStart').textContent = $('runBtn').textContent; }
function toggleDoor() {
  sim.doorTo = sim.doorTo ? 0 : 1; if (sim.doorTo && sim.run) { sim.run = false; toast('Guard opened: the interlock stopped the machine.'); } sync();
}

let ME = null, crateBox = null; const free = [], parts = { geo: null, n: 0 };
const Xp = -.98;                                            /* parting line */
function release(r) {
  const R = ME.R, s = 1;
  R.parts.forEach(p => {
    if (!p.visible) return; p.updateWorldMatrix(true, false);
    const m = new THREE.Mesh(p.geometry, new THREE.MeshStandardMaterial({ color: 0xf3ecdd, roughness: .35 })); m.castShadow = m.receiveShadow = true;
    m.position.setFromMatrixPosition(p.matrixWorld); const { H: h, W: w, T: t } = p.userData; m.scale.set(t, h, w); scene.add(m);
    free.push({ m, v: new THREE.Vector3(.25, 0, 0), a: 0, st: 0, h, w, t }); m.userData.part = 'melt';
  });
  sim.made += Math.round(r.n_cav); parts.n++;
}
function moveFree(dt) {
  const R = ME.R;
  for (let i = free.length - 1; i >= 0; i--) {
    const p = free[i], o = p.m.position;
    if (p.st === 0) { p.v.y -= 9.81 * dt; p.v.x *= 1 - 2 * dt; o.addScaledVector(p.v, dt); o.x = clamp(o.x, Xp - .12, Xp + .1); p.a = Math.min(Math.PI / 2, p.a + dt * 5.2); p.m.rotation.z = p.a;
      const y = R.beltY(o.z) + p.t / 2 + .003; if (o.y < y) { o.y = y; p.a = Math.PI / 2; p.m.rotation.set(-.08, 0, p.a, 'YXZ'); p.st = 1; } }
    else if (p.st === 1) { o.z += .42 * dt; o.y = R.beltY(o.z) + p.t / 2 + .003; o.x += (Xp - o.x) * dt; if (o.z > R.beltEnd + p.w * .35) { p.st = 2; p.v.set(0, 0, .5); } }
    else if (p.st === 2) { p.v.y -= 9.81 * dt; o.addScaledVector(p.v, dt); p.m.rotation.x -= dt * 2; const lvl = .03 + Math.min(.25, crateBox.n * .006); if (o.y < lvl) { o.y = lvl; o.z = Math.min(o.z, 2.24); p.st = 3; crateBox.n++; p.m.rotation.set((Math.random() - .5) * .3, (Math.random() - .5) * .7, Math.PI / 2 + (Math.random() - .5) * .25, 'YXZ'); o.x = Xp + (Math.random() - .5) * .14; o.z = 2.12 + (Math.random() - .5) * .08; } }
  }
  const rest = free.filter(p => p.st === 3); if (rest.length > 34) { rest.forEach(p => { scene.remove(p.m); p.m.material.dispose(); free.splice(free.indexOf(p), 1); }); crateBox.n = 0; toast('Crate full: ' + sim.made + ' parts made. An empty crate is in place.'); }
}

const hotC = new THREE.Color(0xff7a1c), coolC = new THREE.Color(0xf3ecdd);
const st = { open: 1, eject: 0, fill: 0, skin: .07, screwX: .2, turn: 0, n: 2, showPart: false };
function drive(r, dt) {
  const T = r.t_close + r.t_fill + r.t_pack + r.t_cool + r.t_eject;
  sim.door += clamp(sim.doorTo - sim.door, -dt * 1.1, dt * 1.1); ME.door(ease(sim.door));
  if (sim.run) { sim.t += dt * sim.speed; if (sim.t >= T) { sim.t = sim.t % T; sim.shots++; sim.released = false; } }
  if (sim.run || sim.stage !== 'IDLE') { const s = stageAt(r, sim.t); sim.stage = s.n; sim.f = s.f; }
  const { stage: n, f } = sim; let Tn = r.T_mould;
  st.n = r.n_cav; st.L = r.geo.L; st.W = r.geo.W; st.h = r.geo.h; st.eject = 0; st.skin = .07; st.fill = 1; st.showPart = true;
  if (n === 'IDLE') { st.open = 1; st.showPart = false; st.screwX = .22; }
  if (n === 'CLOSING') { st.open = 1 - ease(f); st.showPart = false; st.screwX = .22; }
  if (n === 'FILLING') { st.open = 0; st.fill = f; Tn = r.T_melt; st.screwX = .22 - .17 * f; }
  if (n === 'PACKING') { st.open = 0; Tn = r.T_melt; st.screwX = .05 - .02 * f; }
  if (n === 'COOLING') { st.open = 0; st.skin = .07 + .4 * Math.sqrt(f); Tn = r.meanTempAt(f * r.t_cool); st.screwX = .03 + .19 * Math.min(1, f * 1.4); if (sim.run && f < .72) sim.turn -= dt * sim.speed * 9; }
  if (n === 'EJECTION') { st.skin = .48; Tn = r.meanTempAt(r.t_cool); st.open = ease(clamp(f / .5, 0, 1)); st.eject = f < .5 ? 0 : f < .75 ? ease((f - .5) / .25) : 1 - ease((f - .75) / .25); st.screwX = .22;
    if (f > .72 && !sim.released && sim.run) { sim.released = true; pose(ME.R, st); release(r); } st.showPart = !sim.released; }
  if (n !== 'EJECTION' && n !== 'CLOSING') sim.released = false;
  st.turn = sim.turn; pose(ME.R, st);
  const q = clamp((Tn - r.T_mould) / Math.max(1, r.T_melt - r.T_mould), 0, 1);
  for (const p of ME.R.parts) { p.material.color.copy(coolC).lerp(hotC, q * .8); p.material.emissive.copy(hotC); p.material.emissiveIntensity = q * q * .75; }
  const feed = n === 'FILLING' || n === 'PACKING'; ME.R.sprue.visible = feed || n === 'COOLING'; ME.R.sprue.material.color.setRGB(1, feed ? .42 : .3, .06);
  sim.T = Tn; ME.light.color.setRGB(1, 1 - .16 * (feed ? 1 : 0), 1 - .32 * (feed ? 1 : 0));
  moveFree(sim.run ? dt * sim.speed : dt);
  return Tn;
}

/* the machine's own screen */
let scrT = -1;
function screen(r, Tn, now) {
  if (now - scrT < .1) return; scrT = now;
  const { cv, tex } = ME.screen, g = cv.getContext('2d'), w = cv.width, h = cv.height, open = guardOpen();
  const col = { IDLE: '#8fa3bd', CLOSING: '#8fd0ff', FILLING: '#ffb020', PACKING: '#ff8b5e', COOLING: '#4fd2ff', EJECTION: '#6be08a' }[sim.stage];
  g.fillStyle = '#0c1420'; g.fillRect(0, 0, w, h); g.fillStyle = open ? '#a3231c' : '#16273b'; g.fillRect(0, 0, w, 62);
  g.fillStyle = '#fff'; g.font = '700 26px Inter,Arial,sans-serif'; g.textBaseline = 'middle'; g.fillText(open ? 'GUARD OPEN' : sim.stage === 'IDLE' ? 'READY TO START' : sim.run ? 'AUTOMATIC' : 'PAUSED', 20, 32);
  g.textAlign = 'right'; g.font = '600 22px Inter,Arial,sans-serif'; g.fillText('shot ' + sim.shots, w - 20, 32); g.textAlign = 'left';
  g.fillStyle = col; g.font = '800 40px Inter,Arial,sans-serif'; g.fillText(sim.stage, 20, 100);
  const row = (x, y, a, b) => { g.fillStyle = '#8ea4bf'; g.font = '500 19px Inter,Arial,sans-serif'; g.fillText(a, x, y); g.fillStyle = '#f2f6fb'; g.font = '700 27px Inter,Arial,sans-serif'; g.fillText(b, x, y + 28); };
  row(20, 146, 'Part', Tn.toFixed(0) + ' °C'); row(165, 146, 'Clamp', r.F_clamp_t.toFixed(1) + ' t'); row(300, 146, 'Cycle', r.t_cycle.toFixed(1) + ' s');
  const x0 = 20, y0 = 408, gw = w - 40, gh = 178, pts = r.trace.pts, te = r.trace.t_end, pm = Math.max(...pts.map(p => p.p)) || 1;
  g.fillStyle = '#101d2d'; g.fillRect(x0, y0 - gh, gw, gh + 8); g.strokeStyle = '#ffb020'; g.lineWidth = 3; g.beginPath();
  for (let i = 0; i < pts.length; i += 4) { const X = x0 + pts[i].t / te * gw, Y = y0 - pts[i].p / pm * (gh - 34); i ? g.lineTo(X, Y) : g.moveTo(X, Y); } g.stroke();
  g.fillStyle = '#8ea4bf'; g.font = '500 17px Inter,Arial,sans-serif'; g.textAlign = 'right'; g.fillText('cavity pressure, max ' + (pm / 1e6).toFixed(1) + ' MPa', x0 + gw - 6, y0 - gh + 16); g.textAlign = 'left';
  const tp = sim.t - r.t_close; if (sim.stage !== 'IDLE' && tp > 0) { const X = x0 + Math.min(1, tp / te) * gw; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(X, y0 - gh + 30); g.lineTo(X, y0 + 6); g.stroke(); }
  g.fillStyle = sim.run ? '#8c3b22' : '#1f9d4d'; g.beginPath(); g.roundRect ? g.roundRect(20, 432, w - 40, 64, 12) : g.rect(20, 432, w - 40, 64); g.fill();
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '800 28px Inter,Arial,sans-serif'; g.fillText(sim.run ? 'PAUSE' : 'START', w / 2, 465); g.textAlign = 'left'; tex.needsUpdate = true;
}

/* ------------------------------------------------------------ the visitor */
const EYE = 1.68, me = { x: 1.9, z: 6.6, yaw: .2, pitch: -.045, yT: .2, pT: -.045, bob: 0, vx: 0, vz: 0 };
const keys = new Set(); let locked = false, drag = null, entered = false, mouse = null, focus = null, panel = false;
const look = (dx, dy, k = .0023) => { if (focus) { focus.oy = clamp(focus.oy - dx * k, -1.2, 1.2); focus.op = clamp(focus.op + dy * k, -.5, .8); return; } me.yT -= dx * k; me.pT = clamp(me.pT - dy * k, -1.35, 1.35); };
/* Two ways to look, no button held in either. If the browser lets the page capture the
   mouse, it works like any first-person game. If not (some embedded pages forbid it), the
   view follows the visible cursor: sideways movement turns you, height sets how far up or
   down you look, and resting near the left or right edge keeps you turning. */
let canLock = !touch && !!canvas.requestPointerLock, everLocked = false, edge = 0;
const lock = () => { if (!canLock || locked) return; try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(noLock); } catch { noLock(); } };
const noLock = () => { if (!everLocked) { canLock = false; $('lookBtn').hidden = true; } };
document.addEventListener('pointerlockerror', noLock);
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; if (locked) { everLocked = true; edge = 0; } mouse = null; document.body.classList.toggle('locked', locked); });
document.addEventListener('mousemove', e => { if (locked) look(clamp(e.movementX, -250, 250), clamp(e.movementY, -250, 250)); });
canvas.addEventListener('pointerdown', e => { canvas.focus({ preventScroll: true }); if (!entered || e.pointerType === 'touch') return; drag = { x: e.clientX, y: e.clientY, d: 0 }; });
addEventListener('pointermove', e => {
  if (e.pointerType === 'touch' || locked) return; const ui = e.target !== canvas, old = mouse; mouse = { x: e.clientX, y: e.clientY, ui };
  if (drag) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.d += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY; if (focus) look(-dx, -dy, .0034); }
  edge = 0; if (!entered || focus || panel || ui) return;
  if (old && !old.ui) me.yT -= clamp(e.clientX - old.x, -120, 120) * 2.6 / Math.max(500, W);
  me.pT = -.03 + (.5 - e.clientY / H) * 1.7;
  const u = e.clientX / W * 2 - 1, q = clamp((Math.abs(u) - .6) / .38, 0, 1); edge = -Math.sign(u) * q * q * 2.1;
});
document.documentElement.addEventListener('pointerleave', () => { mouse = null; edge = 0; });
addEventListener('pointerup', e => { if (drag && drag.d < 12) { const h = hov; act(); if (!h && !focus && !panel && e.target === canvas) lock(); } drag = null; });
canvas.addEventListener('wheel', e => { if (focus) focus.zoom = clamp(focus.zoom * (1 + e.deltaY * .0011), .35, 1.8); e.preventDefault(); }, { passive: false });
/* physical keys, so W A S D also work with an Arabic or Turkish keyboard selected */
const keyOf = e => { const c = e.code || ''; return c.startsWith('Key') ? c.slice(3).toLowerCase() : c.startsWith('Shift') ? 'shift' : (e.key || '').toLowerCase(); };
addEventListener('keydown', e => {
  if (e.target.matches && e.target.matches('input,select')) return; const k = keyOf(e);
  if (e.ctrlKey || e.metaKey || e.altKey) return; if (!entered) { if (k === 'enter' || k === ' ') enter(); return; }
  if (k === 'e' || k === 'enter') { focus ? closeCard() : act(); } else if (k === 'x') setX(!ME.isX); else if (k === 'g') toggleDoor(); else if (k === 'p') start();
  else if (k === 'tab') openPanel(!panel); else if (k === 'escape') { panel ? openPanel(false) : closeCard(); } else if (focus && (k === 'arrowright' || k === 'arrowleft')) step(k === 'arrowright' ? 1 : -1);
  else { keys.add(k); if (!k.startsWith('arrow')) return; } e.preventDefault();
});
addEventListener('keyup', e => keys.delete(keyOf(e))); addEventListener('blur', () => { keys.clear(); edge = 0; });
let stick = null, swipe = null;
canvas.addEventListener('touchstart', e => { for (const t of e.changedTouches) { if (t.clientX < W * .42 && !stick && !focus) { stick = { id: t.identifier, x: t.clientX, y: t.clientY, dx: 0, dy: 0 }; const s = $('stick'); s.style.left = t.clientX + 'px'; s.style.top = t.clientY + 'px'; s.classList.add('on'); } else if (!swipe) swipe = { id: t.identifier, x: t.clientX, y: t.clientY, d: 0 }; } }, { passive: true });
canvas.addEventListener('touchmove', e => { for (const t of e.changedTouches) { if (stick && t.identifier === stick.id) { stick.dx = clamp((t.clientX - stick.x) / 52, -1, 1); stick.dy = clamp((t.clientY - stick.y) / 52, -1, 1); $('knob').style.transform = `translate(${stick.dx * 34}px,${stick.dy * 34}px)`; }
  if (swipe && t.identifier === swipe.id) { const dx = t.clientX - swipe.x, dy = t.clientY - swipe.y; swipe.d += Math.abs(dx) + Math.abs(dy); look(-dx, -dy, .0052); swipe.x = t.clientX; swipe.y = t.clientY; } } e.preventDefault(); }, { passive: false });
const tend = e => { for (const t of e.changedTouches) { if (stick && t.identifier === stick.id) { stick = null; $('stick').classList.remove('on'); $('knob').style.transform = ''; } if (swipe && t.identifier === swipe.id) { if (swipe.d < 9) { mouse = { x: swipe.x, y: swipe.y }; hover(true); act(); } swipe = null; } } };
canvas.addEventListener('touchend', tend); canvas.addEventListener('touchcancel', tend);

const hit = (x, z) => Math.abs(x) > HALL.x - .75 || z < HALL.z0 + .9 || z > HALL.z1 - .9 || BLOCKERS.some(b => x > b.x0 - .3 && x < b.x1 + .3 && z > b.z0 - .3 && z < b.z1 + .3);
function walk(dt) {
  const on = (...a) => a.some(k => keys.has(k)); let f = (on('w', 'arrowup') ? 1 : 0) - (on('s', 'arrowdown') ? 1 : 0), s = (on('d', 'arrowright') ? 1 : 0) - (on('a', 'arrowleft') ? 1 : 0);
  me.yT += edge * dt; if (stick) { f = -stick.dy; s = stick.dx; }
  const l = Math.hypot(f, s); if (l > 1) { f /= l; s /= l; } const v = 2.9 * (on('shift') ? 1.8 : 1), sn = Math.sin(me.yaw), cs = Math.cos(me.yaw), k = 1 - Math.exp(-dt * 9);
  me.vx += ((-sn * f + cs * s) * v - me.vx) * k; me.vz += ((-cs * f - sn * s) * v - me.vz) * k;
  if (!hit(me.x + me.vx * dt, me.z)) me.x += me.vx * dt; else me.vx = 0; if (!hit(me.x, me.z + me.vz * dt)) me.z += me.vz * dt; else me.vz = 0;
  const sp = Math.hypot(me.vx, me.vz); me.bob += sp * dt * 3.6; me.amp = (me.amp || 0) + ((sp > .2 ? 1 : 0) - (me.amp || 0)) * k;
}
const cpos = new THREE.Vector3(), cq = new THREE.Quaternion(), tq = new THREE.Quaternion(), tmp = new THREE.PerspectiveCamera(), tv = new THREE.Vector3(); let blend = 0;
function place(dt) {
  const k = 1 - Math.exp(-dt * (locked || swipe ? 26 : 13)); me.yaw += (me.yT - me.yaw) * k; me.pitch += (me.pT - me.pitch) * k;
  cpos.set(me.x, EYE + Math.sin(me.bob) * .022 * (me.amp || 0), me.z); cq.setFromEuler(new THREE.Euler(me.pitch, me.yaw, 0, 'YXZ'));
  if (focus) focus.b = Math.min(1, focus.b + dt * 1.5);
  if (focus) {
    const [p, t] = focus.v; tv.set(p[0] - t[0], p[1] - t[1], p[2] - t[2]); const r = tv.length() * focus.zoom * (W < H ? 1.55 : 1), a = Math.atan2(tv.x, tv.z) + focus.oy, e = clamp(Math.asin(tv.y / tv.length()) + focus.op, -.15, 1.35);
    tmp.position.set(t[0] + r * Math.sin(a) * Math.cos(e), Math.max(.15, t[1] + r * Math.sin(e)), t[2] + r * Math.cos(a) * Math.cos(e)); tmp.up.set(0, 1, 0); tmp.lookAt(...t); tq.copy(tmp.quaternion);
    const b = ease(focus.b); camera.position.lerpVectors(focus.p0, tmp.position, b); camera.quaternion.slerpQuaternions(focus.q0, tq, b);
    if (W > 720) camera.setViewOffset(W, H, W * (W > 900 ? .14 : .2) * b, 0, W, H); else camera.setViewOffset(W, H, 0, H * .2 * b, W, H); blend = 1;
  } else if (blend > 0) { if (camera.view) { camera.clearViewOffset(); camera.updateProjectionMatrix(); } const j = 1 - Math.exp(-dt * 7); camera.position.lerp(cpos, j); camera.quaternion.slerp(cq, j); blend = camera.position.distanceTo(cpos) < .02 ? 0 : 1; }
  else { camera.position.copy(cpos); camera.quaternion.copy(cq); }
}

/* ------------------------------------------------------------ looking and touching */
const ray = new THREE.Raycaster(); ray.far = 6; let hov = null, hovM = null, hT = 0;
const outline = new THREE.Color(0x2fb8e0);
function hover(force) {
  if (!force && performance.now() - hT < 90) return; hT = performance.now();
  if (focus || panel || !entered) return setHover(null);
  const c = locked || !mouse ? { x: 0, y: 0 } : { x: mouse.x / W * 2 - 1, y: 1 - mouse.y / H * 2 }; if (!locked && mouse && mouse.ui) return setHover(null);
  camera.updateMatrixWorld(); ray.setFromCamera(c, camera); let o = null;
  for (const h of ray.intersectObject(ME.g, true)) { const p = h.object.userData.part; if (!h.object.visible || !p || p === 'guard' || !INFO[p]) continue; if (ME.isX && h.object.userData.group && h.object.material.transparent) continue; o = h.object; break; }
  setHover(o);
}
function setHover(m) {
  if (m === hovM) return; if (hovM && hovM.material.emissive && hovM.userData.e) { hovM.material.emissive.copy(hovM.userData.e); hovM.material.emissiveIntensity = hovM.userData.ei; }
  hovM = m; hov = m ? m.userData.part : null;
  if (m && m.material.emissive && hov !== 'melt') { m.userData.e = m.material.emissive.clone(); m.userData.ei = m.material.emissiveIntensity; m.material.emissive.copy(outline); m.material.emissiveIntensity = .16; }
  $('prompt').classList.toggle('on', !!hov); if (hov) { $('look').textContent = hov === 'hmi' ? 'Use the control panel' : hov === 'guardframe' && m.userData.group === 'door' ? (sim.doorTo ? 'Close the guard door' : 'Open the guard door') : INFO[hov].name; }
  canvas.style.cursor = hov ? 'pointer' : 'grab';
}
function act() {
  if (focus || panel) return; if (!hov) return; if (hov === 'hmi') { fly('hmi', false); openPanel(true); return; }
  if (hovM.userData.group === 'door') return toggleDoor(); openCard(hov);
}
function fly(id, x) {
  const v = VIEW[id]; const o = focus; focus = { id, v, p0: camera.position.clone(), q0: camera.quaternion.clone(), b: 0, oy: 0, op: 0, zoom: 1, x0: o ? o.x0 : !!ME.isX }; setHover(null); if (x !== undefined) setX(x || focus.x0);
}
function openCard(id) {
  if (document.pointerLockElement) document.exitPointerLock(); fly(id, !!VIEW[id][2]); const p = INFO[id]; $('card').dataset.id = id;
  $('cGroup').textContent = p.group; $('cName').textContent = p.name; $('cWhat').textContent = p.what; const f = PHOTO[id], ph = $('cPhoto'); ph.hidden = !f; if (f) { ph.src = 'assets/parts/' + f + '.jpg'; ph.alt = p.name; }
  figs(); $('card').classList.add('on'); document.body.classList.add('focus');
}
function figs() { const id = $('card').dataset.id, p = INFO[id]; if (p) $('cFigs').innerHTML = [...(p.fig(cached) || []), ...(id === 'melt' || id === 'skin' ? [['Shown at', PART_SCALE + '× real size']] : [])].map(([a, b]) => `<div class="fg"><span>${a}</span><b>${b}</b></div>`).join(''); }
const step = d => { const i = ORDER.indexOf(focus.id); openCard(ORDER[(i + d + ORDER.length) % ORDER.length]); };
function closeCard() { if (!focus) return; const x = focus.x0; focus = null; setX(x); $('card').classList.remove('on'); document.body.classList.remove('focus'); back(); }
/* hand the keyboard and mouse back to walking after a menu */
function back() { if (document.activeElement && document.activeElement !== canvas) document.activeElement.blur(); canvas.focus({ preventScroll: true }); mouse = null; edge = 0; if (everLocked) lock(); }
function openPanel(on) { panel = on; $('panel').classList.toggle('on', on); document.body.classList.toggle('panel', on); if (on && document.pointerLockElement) document.exitPointerLock(); if (!on && focus && focus.id === 'hmi' && !$('card').classList.contains('on')) closeCard(); else if (!on && !focus) back(); }
function setX(on) { ME.xray(on); if (focus) ME.R.lines.forEach(m => { m.visible = on && focus.id === 'cool'; }); $('xBtn').classList.toggle('on', on); }
let tt = 0; function toast(s) { $('toast').textContent = s; $('toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(() => $('toast').classList.remove('on'), 3600); }
function enter() { entered = true; $('intro').classList.add('gone'); document.body.classList.add('in'); canvas.focus({ preventScroll: true }); lock(); }

$('cClose').onclick = closeCard; $('cPrev').onclick = () => step(-1); $('cNext').onclick = () => step(1);
$('runBtn').onclick = start; $('pStart').onclick = start; $('panelBtn').onclick = () => openPanel(!panel); $('panelClose').onclick = () => openPanel(false);
$('xBtn').onclick = () => setX(!ME.isX); $('doorBtn').onclick = toggleDoor; $('partsBtn').onclick = () => openCard(focus ? focus.id : 'mould-core'); $('lookBtn').onclick = lock;
$('speed').oninput = () => { sim.speed = +$('speed').value; $('spV').textContent = sim.speed + '×'; }; $('go').onclick = enter;
document.querySelectorAll('#bar button').forEach(b => b.addEventListener('click', () => { b.blur(); if (!focus && !panel) canvas.focus({ preventScroll: true }); }));

/* ------------------------------------------------------------ status text */
const SAY = {
  IDLE: () => 'Walk to the control panel beside the yellow door and press START.', CLOSING: () => 'The toggle straightens and locks the mould shut.',
  FILLING: r => `The screw pushes melt into the cavity. Pressure climbs to ${(r.p_gate / 1e6).toFixed(1)} MPa.`, PACKING: r => `${(r.p_hold / 1e6).toFixed(0)} MPa is held to make up for shrinkage.`,
  COOLING: r => `The ${(r.geo.h * 1000).toFixed(1)} mm wall needs ${r.t_cool.toFixed(2)} s to reach ${r.T_eject} °C.`, EJECTION: () => 'The mould opens and the pins push the parts onto the conveyor.'
};
let hudT = -1;
function hud(r, Tn, now) {
  if (now - hudT < .12) return; hudT = now; $('stage').textContent = guardOpen() ? 'GUARD OPEN' : sim.stage === 'IDLE' ? 'READY' : sim.stage + (sim.run ? '' : ' (paused)'); $('stage').dataset.s = guardOpen() ? 'GUARD' : sim.stage;
  $('clock').textContent = guardOpen() ? 'The machine cannot run until the door is closed.' : SAY[sim.stage](r); const T = r.t_cycle; $('prog').style.width = (sim.stage === 'IDLE' ? 0 : 100 * sim.t / T) + '%';
  $('doorBtn').textContent = sim.doorTo ? 'Close guard' : 'Open guard';
  $('readout').innerHTML = [['Part temperature', Tn.toFixed(0), '°C'], ['Filling pressure', (r.p_gate / 1e6).toFixed(1), 'MPa'], ['Clamp force', r.F_clamp_t.toFixed(1), 't'], ['Cooling time', r.t_cool.toFixed(2), 's'], ['Cycle time', r.t_cycle.toFixed(2), 's'], ['Output', r.shotsPerHour.toFixed(0), '/h'], ['Shrinkage', (r.S_l * 100).toFixed(2), '%'], ['Parts made', sim.made, '']].map(([a, b, c]) => `<div class="rd"><span>${a}</span><b>${b}<i>${c}</i></b></div>`).join('');
  const bad = r.flags.filter(f => f.level === 'bad' || f.level === 'warn'); $('alarm').innerHTML = bad.slice(0, 2).map(b => `<div class="al ${b.level}">${b.msg}</div>`).join(''); if (focus && $('card').classList.contains('on')) figs();
}

/* ------------------------------------------------------------ boot */
let floor = null, last = 0, slow = 0, frames = 0;
function frame(ts, once) {
  const raw = last ? (ts - last) / 1000 : 0, dt = Math.min(.09, raw); last = ts; const now = ts / 1000, r = solve();
  if (entered && !focus && !panel) walk(dt); const Tn = drive(r, dt); place(dt); hover(); screen(r, Tn, now); hud(r, Tn, now);
  camera.updateMatrixWorld(); floor.update(renderer, scene, camera); renderer.render(scene, camera);
  if (!once) { frames++; slow += raw; if (frames === 50) { const a = slow / 50; if (a > .034 && ratio > .7) { ratio = Math.max(.7, ratio * .78); size(); } else if (a > .034 && floor.on) { floor.on = false; floor.u.kR.value = 0; } frames = 0; slow = 0; } requestAnimationFrame(frame); }
}
async function boot() {
  size(); const [T, db] = await Promise.all([loadTextures(f => { $('load').style.width = f * 100 + '%'; }), fetch('data/materials.json').then(x => x.json())]);
  DB = db; for (const [k, v] of Object.entries(db.materials)) $('mat').add(new Option(v.name, k)); $('mat').value = 'PP'; solve();
  const hall = buildHall(T); scene.add(hall); floor = new Floor(T, !touch); 
  /* the hall lights the machines: capture it from where the machine stands */
  const es = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer); es.add(hall); const fl = new THREE.Mesh(floor.mesh.geometry, new THREE.MeshBasicMaterial({ map: T.floor })); es.add(fl);
  const grp = new THREE.Group(); grp.add(hall, fl); grp.position.set(0, -1.7, -2.5); es.add(grp); const env = pm.fromScene(es, 0, .1, 60).texture; scene.add(hall); scene.environment = env;
  scene.add(floor.mesh); const props = buildProps(T, scene); ME = buildMachines(T, renderer, scene);
  for (const z of [0, -8.5, -17]) { props.blob(-.7, z, 6.3, 1.75, .95); props.blob(2.4, z, 2.7, 1.75, .8); props.blob(-.98, z + 1.4, .9, 1.4, .5); }
  crateBox = new THREE.Mesh(crateGeo(.6, .3, .42), props.crateMat); crateBox.position.set(Xp, .004, 2.13); crateBox.castShadow = crateBox.receiveShadow = true; crateBox.n = 0; scene.add(crateBox); props.blob(Xp, 2.13, .7, .5, .8);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xc9c5bd, .55)); const sun = new THREE.DirectionalLight(0xfff3e0, 1.15); sun.position.set(-7, 11, 7.5); sun.target.position.set(0, 0, -1); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 7, bottom: -7, near: 1, far: 30 }); sun.shadow.bias = -.0004; sun.shadow.normalBias = .02; sun.shadow.radius = 5; scene.add(sun, sun.target);
  setX(false); sync(); $('go').disabled = false; $('go').textContent = 'Walk in'; $('intro').classList.add('ready');
  if (Q.has('test')) { window.T = { sim, me, st, ME, frame, enter, openCard, closeCard, start, toggleDoor, openPanel, setX, camera, renderer, solve, scene, free, step: (n, d = 33) => { for (let i = 0; i < n; i++) frame(last + d, true); }, get focus() { return focus; }, get hov() { return hov; }, get locked() { return locked; }, get edge() { return edge; }, setMouse: (x, y) => { mouse = { x, y }; } }; frame(16, true); window.ready = 1; }
  else requestAnimationFrame(frame);
}
boot().catch(e => { console.error(e); $('go').textContent = 'Could not load'; $('err').textContent = String(e.message || e); });
