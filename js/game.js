/* game.js - you are standing on the factory floor.

   Walk to the machine, start it from its own control panel, open the guard,
   look into any part of it. Every number and every movement of the machine
   comes from physics.js; this file only turns solver results into motion. */

import * as THREE from 'three';
import * as P from './physics.js';
import { PART_BY_ID, PARTS } from './animation.js';
import { pose, AX, STROKE, X0 } from './machine.js';
import { plastic, dress, warm, traces, layout, partGeo } from './product.js';
import { PRODUCTS, KEYS, FLOW } from './catalog.js';
import { Cut, cutTwin, Faces, CAP_LAYER } from './cut.js';
import { buildControls, Touch } from './controls.js';
import { thicknessTest } from './thickness.js';
import { buildPellets, HEAT, BOX, SHORT } from './pellets.js';
import { HALL, BLOCKERS, RACK, loadTextures, buildHall, Floor, buildProps, buildMachines, buildTooling, crateGeo } from './world.js';

const $ = id => document.getElementById(id), Q = new URLSearchParams(location.search);
const TEST = Q.has('test'), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = x => x * x * (3 - 2 * x);
const touch = matchMedia('(pointer: coarse)').matches;

/* parts the older catalogue does not have */
const EXTRA = [
  { id: 'hmi', name: 'Control panel', group: 'Machine', what: 'Where the operator sets temperatures, times and pressures and starts the cycle. The screen shows the calculated cavity pressure and where the cycle is now.',
    fig: r => [['Cycle time', r.t_cycle.toFixed(2) + ' s'], ['Output', r.shotsPerHour.toFixed(0) + ' parts/h']] },
  { id: 'cover', name: 'Clamp cover', group: 'Machine', what: 'Sheet-metal housing over the toggle. Switch on X-ray to watch the links fold and lock behind it.', fig: r => [['Clamp force held', r.F_clamp_t.toFixed(1) + ' t']] },
  { id: 'cabinet', name: 'Power and hydraulics cabinet', group: 'Machine', what: 'Holds the drives, the pump and the control electronics behind louvred doors.', fig: r => [['Machine capacity', r.machine.tonnage + ' t']] },
  { id: 'check', name: 'Check valve', group: 'Injection unit', what: 'A loose ring behind the screw tip. While the screw pushes, during filling and holding, the melt presses it back on its seat, so nothing leaks backwards. While the screw turns to load the next shot it moves forward and lets melt through.',
    fig: r => [['Holding time', r.t_pack.toFixed(1) + ' s'], ['Loading the next shot', r.t_rec.toFixed(2) + ' s']] },
  { id: 'carriage', name: 'Injection carriage', group: 'Injection unit', what: 'Slides the whole injection unit forward so that the nozzle seals against the sprue bush.', fig: r => [['Peak pressure', (r.p_gate / 1e6).toFixed(1) + ' MPa']] },
  { id: 'robot', name: 'Take-out robot', group: 'Machine', what: 'Three-axis picker used for parts that must not be dropped. It is parked here: this job drops its parts onto the conveyor.', fig: r => [['Ejection time', r.t_eject.toFixed(1) + ' s']] }
];
const INFO = { ...PART_BY_ID }; for (const p of EXTRA) INFO[p.id] = p;

/* where the camera goes to look at each part, and whether the covers fade */
const VIEW = {
  hopper: [[1.9, 2.55, 2.3], [1.42, 2.45, 0]], barrel: [[.75, 2.0, 1.75], [.6, 1.6, 0]], heater: [[.95, 1.95, 1.2], [.6, 1.62, 0]],
  screw: [[.55, 1.9, 1.25], [.62, 1.6, 0], 0], check: [[.12, 1.80, .62], [.20, 1.6, 0], 0], cushion: [[-.1, 1.85, .95], [.1, 1.6, 0], 0], nozzle: [[-.3, 1.95, 1.05], [-.4, 1.6, 0], 0], sprue: [[-.62, 1.86, .85], [-.80, 1.6, 0], 0],
  'mould-cav': [[-1.40, 1.80, 1.1], [-.92, 1.6, 0], .6], 'mould-core': [[-.62, 1.78, 1.2], [-1.2, 1.58, 0], .6], cool: [[-.72, 1.85, 1.15], [-.98, 1.6, 0], 0],
  melt: [[-.78, 1.90, .72], [-.96, 1.72, 0], 0], skin: [[-.93, 1.70, .17], [-.955, 1.665, 0], 0], pin: [[-.85, 1.85, .95], [-1.12, 1.6, 0], 0],
  'platen-fix': [[-1.25, 2.0, 1.75], [-.5, 1.6, 0]], 'platen-mov': [[-1.0, 2.0, 1.8], [-1.6, 1.6, 0]], 'platen-end': [[-2.7, 2.1, 1.9], [-3.3, 1.6, 0], .1],
  tie: [[-1.3, 2.35, 1.5], [-1.5, 1.9, 0]], toggle: [[-2.15, 1.72, 1.75], [-2.45, 1.58, 0], .45], drive: [[2.7, 2.2, 1.9], [2.3, 1.6, 0]], guard: [[-1.18, 1.75, 2.4], [-1.18, 1.6, 0]], guardframe: [[-.9, 1.75, 2.6], [-1.18, 1.6, 0]],
  bed: [[-2.0, 1.4, 3.0], [-1.2, .6, 0]], belt: [[-.2, 1.5, 3.1], [-1.0, .4, 1.2]], hmi: [[.01, 1.71, 1.56], [.01, 1.655, .93]], cover: [[-2.6, 2.0, 2.7], [-2.8, 1.6, 0]],
  cabinet: [[2.7, 1.5, 2.6], [2.4, .7, 0]], carriage: [[1.6, 1.7, 2.2], [1.5, 1.25, 0]], robot: [[-2.4, 2.6, 2.7], [-1.0, 2.75, -.6]],
  test: [[-.55, 1.95, 2.75], [-.95, 1.35, 0]], testIn: [[-.70, 1.84, .82], [-1.0, 1.6, 0]]
};
const ORDER = ['hopper', 'barrel', 'heater', 'screw', 'check', 'cushion', 'nozzle', 'sprue', 'mould-cav', 'mould-core', 'cool', 'melt', 'skin', 'pin', 'platen-fix', 'platen-mov', 'platen-end', 'tie', 'toggle', 'guard', 'guardframe', 'drive', 'carriage', 'cabinet', 'bed', 'cover', 'belt', 'robot', 'hmi'];

/* ------------------------------------------------------------ renderer */
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ antialias: true, canvas, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.localClippingEnabled = true;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xe8e8e4);
const camera = new THREE.PerspectiveCamera(68, 1, .04, 70); camera.rotation.order = 'YXZ'; camera.layers.enable(CAP_LAYER);
let ratio = TEST ? .6 : Math.min(devicePixelRatio || 1, touch ? 1.5 : 1.75), W = 0, H = 0;
function size() {
  W = innerWidth; H = innerHeight; renderer.setPixelRatio(ratio); renderer.setSize(W, H, false);
  camera.aspect = W / H; camera.fov = W < H ? 82 : 68; camera.updateProjectionMatrix();
}
addEventListener('resize', size);

/* ------------------------------------------------------------ settings and solver */
let DB = null, cached = null, key = '';
const IDS = ['prod', 'mat', 'L', 'W', 'Rd', 'Ht', 'h', 'Tm', 'Tw', 'Te', 'tf', 'ph', 'tp', 'tc', 'te', 'Cf', 'ncav', 'ton', 'pl'];
let color = new THREE.Color(0xd3261c);
const num = (id, lo, hi) => { const v = parseFloat($(id).value); return clamp(Number.isFinite(v) ? v : lo, lo, hi); };
/* the geometry the solver works with, and (shape) what is drawn round it */
function geoOf(k, g) {
  const v = (id, lo, hi) => (g ? clamp(g[id], lo, hi) : num(id, lo, hi)) / 1000, type = FLOW[k], h = v('h', .5, 6);
  return type === 'cup' ? { type, shape: k, R: v('Rd', 15, 200), H: v('Ht', 15, 250), h } : type === 'disc' ? { type, shape: k, R: v('Rd', 15, 200), h } : { type, shape: k, L: v('L', 20, 400), W: v('W', 10, 300), h };
}
const making = () => PRODUCTS[$('prod').value];
function solve() {
  const k = IDS.map(i => $(i).value).join('|');
  if (k !== key) {
    const mat = DB.materials[$('mat').value];
    cached = P.solve({ key: $('mat').value, mat, geo: geoOf($('prod').value),
      T_eject: num('Te', 40, 160),
      T_melt: num('Tm', 150, 300), T_mould: num('Tw', 10, 110), t_fill: num('tf', .1, 5), p_hold: num('ph', 0, 120) * 1e6, t_pack: num('tp', 0, 15),
      t_close: num('tc', .3, 10), t_eject: num('te', .5, 10), n_cav: Math.round(num('ncav', 1, 16)), Cf: num('Cf', 0, 2), machine: { tonnage: num('ton', 1, 800), plast: num('pl', 5, 200) * 1e-6 } });
    key = k; cached.key = $('mat').value; labels(); if (ME) build(cached);
  }
  return cached;
}
function labels() {
  $('hV').textContent = num('h', .5, 6).toFixed(1) + ' mm'; $('TmV').textContent = $('Tm').value + ' °C'; $('TwV').textContent = $('Tw').value + ' °C';
  $('tfV').textContent = num('tf', .1, 5).toFixed(2) + ' s'; $('phV').textContent = $('ph').value + ' MPa'; $('tpV').textContent = num('tp', 0, 15).toFixed(1) + ' s'; $('tonV').textContent = $('ton').value + ' t'; $('plV').textContent = $('pl').value + ' cm³/s';
  $('TeV').textContent = $('Te').value + ' °C'; $('CfV').textContent = num('Cf', 0, 2).toFixed(2); const d = FLOW[$('prod').value]; $('dStrip').hidden = d !== 'strip'; $('dRound').hidden = d === 'strip'; $('dHigh').hidden = d !== 'cup';
}
/* what the settings do to the part itself */
const shortOf = r => P.reach(r, 180e6);
const flashOf = r => r.F_clamp_t > r.machine.tonnage && shortOf(r) >= 1;   /* a short shot never pressurises the whole cavity */
const build = r => { ME.R.res = r; ME.R.parts.forEach((m, i) => { if (ME.R.p && ME.R.p.at[i]) dress(m.material, ME.R.p, r.key, i + 1, r); }); ME.R.setProduct(r.geo, r.n_cav, r.key, flashOf(r)); fitted(); };

/* ------------------------------------------------------------ the cycle */
const sim = { run: false, t: 0, shots: 0, made: 0, stage: 'IDLE', f: 0, door: 0, doorTo: 0, speed: 1, belt: 1, released: false, turn: 0, once: false, left: 0, mode: 'auto' };
const man = { open: 1, screw: 1, ej: 0, toOpen: 1, toScrew: 1, toEj: 0, fill: 0, cool: 0, hold: 0, hot: false, spent: false };
function stageAt(r, t) {
  let a = 0;
  for (const [n, d] of [['CLOSING', r.t_close], ['FILLING', r.t_fill], ['PACKING', r.t_pack], ['COOLING', r.t_rest], ['EJECTION', r.t_eject]]) {
    if (t < a + d) return { n, f: (t - a) / d }; a += d;
  }
  return { n: 'EJECTION', f: 1 };
}
const guardOpen = () => sim.door > .04 || sim.doorTo > 0;
function start() { if (estop && !sim.run) return toast('Release the emergency stop first.'); if (swap) return toast('Wait until the new mould is in, or press Skip.'); if (sim.mode === 'man') setMode('auto'); if (!cached.coolingValid) return toast('The part never cools to its demoulding temperature. Lower the mould temperature.'); if (guardOpen()) return toast('Guard is open. Close it first: the machine will not run.'); sim.run = !sim.run; if (sim.run && sim.stage === 'IDLE') sim.t = 0; sync(); }
function sync() { $('runBtn').textContent = sim.run ? 'Pause machine' : 'Start machine'; $('runBtn').classList.toggle('on', !sim.run); $('pStart').textContent = $('runBtn').textContent; }
function toggleDoor() {
  if (swap) return;
  sim.doorTo = sim.doorTo ? 0 : 1; if (sim.doorTo) sim.once = false; if (sim.doorTo && sim.run) { sim.run = false; toast('Guard opened: the interlock stopped the machine.'); } sync();
}

let ME = null, crateBox = null; const free = [], parts = { geo: null, n: 0 };
const Xp = -.98;                                            /* parting line */
function verdict(r, o) {
  const l = []; if (o.fill < .995) l.push(['bad', `Short shot: only ${(o.fill * 100).toFixed(0)} % full`]); if (o.flash) l.push(['bad', 'Flash: the clamp could not hold the mould shut']);
  if (o.T > r.T_eject + 1.5) l.push(['bad', `Taken out too hot, at ${o.T.toFixed(0)} °C`]); if (o.S > P.shrinkLimit(r.mat)) l.push(['warn', 'High shrinkage for this plastic: it needs more holding pressure']);
  return l.length ? l : [['good', 'Good part']];
}
function release(r, q = {}) {
  const R = ME.R, S = q.S ?? r.S_l, T = q.T ?? r.T_out, fill = Math.min(q.fill ?? 1, shortOf(r)); let lane = 0;
  R.parts.forEach(p => {
    if (!p.visible) return; p.updateWorldMatrix(true, false); const u = p.material.u, mt = plastic(FREE, R.p.round);
    dress(mt, R.p, r.key, p.userData.cav, r, S, 1); mt.u.uSgn.value = u.uSgn.value; mt.u.uFill.value = u.uFill.value; mt.u.uTau.value = 9;
    const m = new THREE.Mesh(p.geometry, mt); m.castShadow = m.receiveShadow = true; m.position.setFromMatrixPosition(p.matrixWorld); m.userData.part = 'made'; scene.add(m);
    const f = { m, v: new THREE.Vector3(.2, 0, 0), a: 0, st: 0, p: R.p, r, T, S, fill, color: color.clone(), cav: p.userData.cav, dir: u.uSgn.value, flashed: flashOf(r), no: ++sim.made, age: 0, shape: R.p.shape, lane: (lane++ - (R.p.n - 1) / 2) * Math.max(.1, R.p.W * (R.p.round ? 1.03 : .62)), hot: clamp((T - 25) / 230, 0, 1) }; f.verdict = verdict(r, { fill, flash: flashOf(r), T, S }); warm(mt, f.color, f.hot); m.userData.free = f; free.push(f);
  });
  if (lane && R.sprue.visible) { const m = new THREE.Mesh(R.sprue.geometry, scrap); R.sprue.updateWorldMatrix(true, false); m.position.setFromMatrixPosition(R.sprue.matrixWorld); scene.add(m); free.push({ m, st: 9, v: new THREE.Vector3(.15, 0, 0) }); }
  parts.n++; if (watch) { watch.f = free.filter(x => x.no)[free.filter(x => x.no).length - 1]; watch.t = 0; }
}
function drop(p) { scene.remove(p.m); if (p.m.material !== scrap) p.m.material.dispose(); free.splice(free.indexOf(p), 1); }
function moveFree(dt) {
  const R = ME.R, go = .42 * sim.belt;
  for (const p of [...free]) {
    const o = p.m.position; if (p.held || !free.includes(p)) continue;
    if (p.st === 9) { p.v.y -= 9.81 * dt; o.addScaledVector(p.v, dt); p.m.rotation.x += dt * 1.5; if (o.y < -1.25) drop(p); continue; }
    if (p.age < 12) { p.age += dt; warm(p.m.material, p.color, p.hot * Math.exp(-p.age / 3.5)); }
    if (p.st === 0) { p.v.y -= 9.81 * dt; p.v.x *= 1 - 2 * dt; o.addScaledVector(p.v, dt); o.x += (clamp(o.x, Xp - .1, Xp + .08) - o.x) * Math.min(1, dt * 9); o.z += (p.lane - o.z) * Math.min(1, dt * 7); p.a = Math.min(Math.PI / 2, p.a + dt * 5.2); p.m.rotation.set(0, 0, p.a);
      const y = R.beltY(o.z) + .003; if (o.y < y) { o.y = y; p.a = Math.PI / 2; p.m.rotation.set(-.08, 0, p.a, 'YXZ'); p.st = 1; } }
    else if (p.st === 1) { o.z += go * dt; o.y = R.beltY(o.z) + .003; o.x += (Xp - o.x) * Math.min(1, dt * 2); if (o.z > R.beltEnd + p.p.W * .3) { p.st = 2; p.v.set(0, 0, .45);
      const nx = Math.max(1, Math.floor(.55 / p.p.H)), nz = Math.max(1, Math.floor(.37 / p.p.W)), k = crateBox.n++, lay = Math.floor(k / (nx * nz)); p.to = [Xp + ((k % nx) - (nx - 1) / 2) * p.p.H * 1.02, .034 + lay * p.p.D * NEST[p.shape], 2.13 + ((Math.floor(k / nx) % nz) - (nz - 1) / 2) * p.p.W * 1.03, (Math.random() - .5) * .09]; p.full = p.to[1] > Math.min(.27, .42 - p.p.D); } }
    else if (p.st === 2) { p.v.y -= 9.81 * dt; o.y += p.v.y * dt; const k = Math.min(1, dt * 6); o.x += (p.to[0] - o.x) * k; o.z += (p.to[2] - o.z) * k; p.m.rotation.set(p.m.rotation.x * (1 - k), p.to[3], Math.PI / 2, 'YXZ'); if (o.y < p.to[1]) { o.set(p.to[0], p.to[1], p.to[2]); p.m.rotation.set(0, p.to[3], Math.PI / 2, 'YXZ'); p.st = 3; if (p.full) emptyCrate(); } }
  }
}
const NEST = { strip: .72, disc: .72, case: .8, cup: .2, cap: .55, gear: 1.02 };      /* how far apart they sit when stacked */
function emptyCrate() { free.filter(p => p.st === 3 && !p.held).forEach(drop); crateBox.n = 0; toast('Crate full: ' + sim.made + ' parts made so far. An empty crate is in place.'); }

const FREE = new Cut(), scrap = new THREE.MeshStandardMaterial({ color: 0xe8541e, roughness: .4 });
const st = { open: 1, eject: 0, fill: 0, screwX: .2, turn: 0, showPart: false };
function drive(r, dt) {
  const T = r.t_cycle;
  sim.door += clamp(sim.doorTo - sim.door, -dt * 1.1, dt * 1.1); ME.door(ease(sim.door));
  if (sim.run) { sim.t += dt * sim.speed * (watch && sim.stage === 'FILLING' ? .4 : 1); if (sim.t >= T) { sim.shots++; sim.released = false; if (sim.left && !--sim.left) sim.once = true; if (sim.once) { sim.once = false; sim.run = false; sim.t = 0; sim.stage = 'IDLE'; sync(); } else sim.t = sim.t % T; } }
  if (swap) swapping(dt); else if (sim.mode === 'man') return byHand(r, dt);
  if (sim.run || sim.stage !== 'IDLE') { const s = stageAt(r, sim.t); sim.stage = s.n; sim.f = s.f; }
  const { stage: n, f } = sim; let Tn = r.T_mould;
  st.eject = 0; st.fill = shortOf(r); st.showPart = true; let tau = 0; const pi2 = Math.PI ** 2 * r.mat.alpha / r.geo.h ** 2;
  if (n === 'IDLE') { st.open = swap ? swap.open : 1; st.showPart = false; st.screwX = .22; }
  if (n === 'CLOSING') { st.open = 1 - ease(f); st.showPart = false; st.screwX = .22; }
  if (n === 'FILLING') { st.open = 0; st.fill *= f; Tn = r.T_melt; tau = pi2 * f * r.t_fill * .12; st.screwX = .22 - .17 * f; }
  if (n === 'PACKING') { st.open = 0; Tn = r.meanTempAt(f * r.t_pack); tau = pi2 * Math.max(f * r.t_pack, r.t_fill * .12); st.screwX = .05 - .02 * f; }
  if (n === 'COOLING') { const c = r.t_pack + f * r.t_rest, back = f * r.t_rest / r.t_rec; st.open = 0; Tn = r.meanTempAt(c); tau = pi2 * Math.max(c, r.t_fill * .12); st.screwX = .03 + .19 * Math.min(1, back); if (sim.run && back < 1) sim.turn -= dt * sim.speed * 9; }
  if (n === 'EJECTION') { Tn = r.T_out; tau = pi2 * r.t_set; st.open = ease(clamp(f / .5, 0, 1)); st.eject = f < .5 ? 0 : f < .75 ? ease((f - .5) / .25) : 1 - ease((f - .75) / .25); st.screwX = .22;
    if (f > .72 && !sim.released && sim.run) { sim.released = true; pose(ME.R, st); release(r); } st.showPart = !sim.released; }
  if (n !== 'EJECTION' && n !== 'CLOSING') sim.released = false;
  const feed = n === 'FILLING' || n === 'PACKING'; paint(r, Tn, tau, feed || n === 'COOLING' || (n === 'EJECTION' && !sim.released), feed, dt);
  return Tn;
}

/* put the state on the machine: position, colour and inner temperature of the parts */
function paint(r, Tn, tau, fed, feed, dt) {
  st.turn = sim.turn; ME.R.sprue.visible = !!fed; pose(ME.R, st); const q = clamp((Tn - r.T_mould) / Math.max(1, r.T_melt - r.T_mould), 0, 1);
  for (const p of ME.R.parts) { warm(p.material, color, q); p.material.u.uTau.value = tau; p.material.u.uMode.value = 0; }
  { const c = ME.R.sprue.material.color.setRGB(1, .27, .02); if (!feed) c.lerp(color, 1 - q * .8); scrap.color.copy(color); } sim.T = Tn; ME.light.color.setRGB(1, 1 - .16 * (feed ? 1 : 0), 1 - .32 * (feed ? 1 : 0)); moveFree(sim.run ? dt * sim.speed : dt);
}

/* ------------------------------------------------------------ driving it by hand
   Three levers. The mould will not inject open, will not close on the pins, and the
   part keeps cooling by the same equation for as long as you leave it in there. */
function setMode(m) {
  if (sim.mode === m) return; sim.mode = m; sim.run = false; sim.once = false; sim.t = 0; sim.stage = m === 'man' ? 'BY HAND' : 'IDLE'; sim.released = false;
  Object.assign(man, { open: 1, screw: 1, ej: 0, toOpen: 1, toScrew: 1, toEj: 0, fill: 0, cool: 0, hold: 0, spent: false }); levers();
  $('mAuto').classList.toggle('on', m === 'auto'); $('mMan').classList.toggle('on', m === 'man'); $('byHand').hidden = m !== 'man'; $('pStart').hidden = m === 'man'; sync();
}
function levers() { $('lvMould').value = 100 - man.toOpen * 100; $('lvScrew').value = 100 - man.toScrew * 100; $('lvPin').value = man.toEj * 100; }
function lever() {
  const o = 1 - $('lvMould').value / 100, c = 1 - $('lvScrew').value / 100, e = $('lvPin').value / 100;
  if (guardOpen()) { toast('Close the guard first. Nothing moves while it is open.'); return levers(); }
  if (c < man.toScrew && man.open > .01) { toast('Close the mould completely before you inject.'); return levers(); }
  if (e > man.toEj && man.open < .6) { toast('Open the mould before you push the ejector pins out.'); return levers(); }
  if (o < man.toOpen && man.ej > .05) { toast('Pull the ejector pins back before you close the mould.'); return levers(); }
  if (o > man.toOpen && man.fill > 0 && !man.warned && handT(cached) > cached.T_eject + 1.5) { man.warned = true; toast(`Early: the part is still ${handT(cached).toFixed(0)} °C and should be ${cached.T_eject} °C.`); }
  man.toOpen = o; man.toScrew = c; man.toEj = e;
}
const handT = r => man.fill <= 0 ? r.T_mould : man.cool <= 0 ? r.T_melt : Math.min(r.T_melt, r.meanTempAt(man.cool));
function byHand(r, dt) {
  const d = dt * sim.speed, to = (a, b, v) => a + clamp(b - a, -v, v); if (!guardOpen()) {
    man.open = to(man.open, man.toOpen, d / r.t_close); const was = man.screw; man.screw = to(man.screw, man.toScrew, d / (man.toScrew > man.screw ? 1.2 : r.t_fill)); man.ej = to(man.ej, man.toEj, d / .35);
    if (man.screw < was && man.open < .01 && !man.spent) man.fill = Math.max(man.fill, Math.min(1, (1 - man.screw) / .97));
    if (man.fill >= 1 && man.screw < .1) man.hold += d; if (man.fill > 0 && man.screw > was) man.spent = true; if (man.screw > was) sim.turn -= d * 9;
    if (man.fill >= 1 || (man.fill > 0 && man.spent)) man.cool += d;
  }
  const full = Math.min(man.fill, shortOf(r)), Tn = handT(r), pi2 = Math.PI ** 2 * r.mat.alpha / r.geo.h ** 2;
  Object.assign(st, { open: ease(man.open), eject: man.ej, fill: full, showPart: man.fill > 0, screwX: .03 + .19 * man.screw });
  const feeding = man.fill > 0 && !man.spent; paint(r, Tn, pi2 * Math.max(man.cool, r.t_fill * .12), man.fill > 0, feeding, dt);
  if (man.fill > 0 && man.ej > .92 && man.open > .6) { const held = clamp(man.hold / Math.max(.1, r.t_pack), 0, 1); release(r, { fill: man.fill, T: Tn, S: P.shrinkage(r.mat, r.p_hold * held).S_l }); Object.assign(man, { fill: 0, cool: 0, hold: 0, spent: false, warned: false }); sim.shots++; toast('Out it comes. Pick it up from the conveyor to check it.'); }
  return Tn;
}
function hint(r) {
  if (man.fill <= 0) return man.ej > .05 ? 'Pull the ejector pins back.' : man.open > .01 ? 'Close the mould.' : man.screw < .9 ? 'Pull the screw back to load a new shot.' : 'Push the screw forward to inject.';
  if (man.open < .5 && man.fill < 1 && !man.spent) return `Filling: ${(man.fill * 100).toFixed(0)} %. Keep the screw going forward.`;
  if (!man.spent && man.hold < r.t_pack) return `Holding ${(r.p_hold / 1e6).toFixed(0)} MPa: ${man.hold.toFixed(1)} of ${r.t_pack.toFixed(1)} s.`;
  const T = handT(r); if (man.open < .5) return T > r.T_eject ? `Cooling: ${T.toFixed(0)} °C now, ready at ${r.T_eject} °C.` : 'Cold enough. Open the mould.';
  return 'Push the ejector pins out.';
}

/* the machine's own touchscreen, and what the buttons do */
let scrT = -1, tp = null, CT = null, estop = false, beltAt = 1; const live = {};
function screen(r, Tn, now) { live.Tn = Tn; const far = Math.hypot(camera.position.x, camera.position.z - .9) > 2.6; if (now - scrT < (far ? .5 : test && test.live && tp && tp.page === 'trial' ? .05 : .12)) return; scrT = now; if (tp && ME.screen.mesh.visible) tp.draw(thumbs); }
const NAMES = ['red', 'blue', 'green', 'yellow', 'natural', 'black'];
const A = {
  start() { if (estop) return toast('Release the emergency stop first.'); if (sim.mode === 'man') return toast('The switch is on HAND. Use the screen, or turn the switch to AUTO.'); if (!sim.run) { if (tp.page === 'trial' && !test.live) test.go(); else start(); } else toast('It is already running.'); },
  stop() { if (sim.run) { start(); toast('Stopped. START carries on from here.'); } },
  door: () => toggleDoor(), mode: () => { setMode(sim.mode === 'man' ? 'auto' : 'man'); if (tp) tp.page = 'run'; toast(sim.mode === 'man' ? 'By hand: use the buttons on the screen.' : 'Automatic: press START.'); },
  estop() { estop = !estop; if (estop && sim.run) start(); toast(estop ? 'Emergency stop. Press the red button again to release it.' : 'Emergency stop released.'); },
  cut: () => toggleCut(), xray: () => setX(!ME.isX), watch: () => estop ? A.start() : watchOne(), last: () => $('lastBtn').onclick(), parts: () => openCard('mould-core'),
  belt() { beltAt = (beltAt + 1) % 3; $('belt').value = beltAt; $('belt').oninput(); }, change: k => changeTo(k), pellets: k => changePellets(k), settings: () => openPanel(true), trial: { choose: v => test.choose(v), thicker: d => test.thicker(d), amount: n => test.amount(n), step: d => test.step(d), go: () => test.go(), clear: () => test.clear(), show: m => test.show(m) }, model: () => { location.href = 'dashboard.html'; },
  hand(id, v) { if (estop) return toast('Release the emergency stop first.'); $(id).value = v; lever(); },
  set(id, d) { const e = $(id), v = clamp(Math.round(((parseFloat(e.value) || 0) + d) / Math.abs(d)) * Math.abs(d), +e.min, +e.max); e.value = +v.toFixed(2); e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); },
  value: id => id === 'ncav' ? $('ncav').value : $(id + 'V').textContent,
  state: () => ({ run: sim.run, stage: sim.stage, made: sim.made, guard: guardOpen(), mode: sim.mode, cut: cutTo !== null, x: ME.isX, watch: !!watch, belt: sim.belt, estop, swap: swap && swapName(), mat: $('mat').value, mats: Object.keys(DB.materials), r: cached, Tn: live.Tn ?? 25, say: live.say || '', trial: test && test.view(), prod: $('prod').value, thumb: thumbs[$('prod').value],
    now: sim.stage === 'IDLE' || sim.mode === 'man' ? undefined : sim.t - cached.t_close, hand: ['lvMould', 'lvScrew', 'lvPin'].map(i => +$(i).value), colors: [...document.querySelectorAll('#swatch button')].map((b, i) => ({ hex: b.dataset.c, name: NAMES[i], act: () => b.click() })) })
};
const atPanel = () => !!focus && focus.id === 'hmi' && !panel && !$('card').classList.contains('on');


/* ------------------------------------------------------------ the visitor */
const EYE = 1.68, me = { x: 1.9, z: 6.6, yaw: .2, pitch: -.045, yT: .2, pT: -.045, bob: 0, vx: 0, vz: 0 };
const keys = new Set(); let locked = false, drag = null, entered = false, mouse = null, focus = null, panel = false;
const look = (dx, dy, k = .0023) => { if (held) { held.ry += dx * k * -2.2; held.rx = clamp(held.rx - dy * k * 2.2, -3.1, 3.1); held.spin = 0; held.turn = undefined; held.aim = null; return; } if (focus) { focus.oy = clamp(focus.oy - dx * k, -1.2, 1.2); focus.op = clamp(focus.op + dy * k, -.5, .8); return; } me.yT -= dx * k; me.pT = clamp(me.pT - dy * k, -1.35, 1.35); };
/* Two ways to look, no button held in either. If the browser lets the page capture the
   mouse, it works like any first-person game. If not (some embedded pages forbid it), the
   view follows the visible cursor: sideways movement turns you, height sets how far up or
   down you look, and resting near the left or right edge keeps you turning. */
let canLock = !touch && !!canvas.requestPointerLock, everLocked = false, edge = 0;
/* with the menu open the cursor is needed for its buttons, so the mouse is not captured then */
const lock = ask => { if (!canLock || locked || (ask !== true && document.body.classList.contains('menu'))) return; try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(noLock); } catch { noLock(); } };
const noLock = () => { if (!everLocked) { canLock = false; $('lookBtn').hidden = true; } };
document.addEventListener('pointerlockerror', noLock);
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; if (locked) { everLocked = true; edge = 0; } mouse = null; document.body.classList.toggle('locked', locked); });
document.addEventListener('mousemove', e => { if (locked) look(clamp(e.movementX, -250, 250), clamp(e.movementY, -250, 250)); });
canvas.addEventListener('pointerdown', e => { canvas.focus({ preventScroll: true }); if (!entered || e.pointerType === 'touch') return; drag = { x: e.clientX, y: e.clientY, d: 0 }; });
addEventListener('pointermove', e => {
  if (e.pointerType === 'touch' || locked) return; const ui = e.target !== canvas, old = mouse; mouse = { x: e.clientX, y: e.clientY, ui };
  if (drag) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.d += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY; if (focus || held) look(-dx, -dy, .0034); }
  edge = 0; if (!entered || focus || held || panel || ui) return;
  if (old && !old.ui) me.yT -= clamp(e.clientX - old.x, -120, 120) * 2.6 / Math.max(500, W);
  me.pT = -.03 + (.5 - e.clientY / H) * 1.7;
  const u = e.clientX / W * 2 - 1, q = clamp((Math.abs(u) - .6) / .38, 0, 1); edge = -Math.sign(u) * q * q * 2.1;
});
document.documentElement.addEventListener('pointerleave', () => { mouse = null; edge = 0; });
addEventListener('pointerup', e => { if (drag && drag.d < 12) { if (!locked) mouse = { x: e.clientX, y: e.clientY, ui: e.target !== canvas }; hover(true); const h = hov; act(); if (!h && !focus && !held && !panel && e.target === canvas) lock(); } drag = null; });
canvas.addEventListener('wheel', e => { if (held) held.zoom = clamp(held.zoom * (1 + e.deltaY * .0011), .45, 1.7); else if (focus) focus.zoom = clamp(focus.zoom * (1 + e.deltaY * .0011), .35, 1.8); e.preventDefault(); }, { passive: false });
/* physical keys, so W A S D also work with an Arabic or Turkish keyboard selected */
const keyOf = e => { const c = e.code || ''; return c.startsWith('Key') ? c.slice(3).toLowerCase() : c.startsWith('Shift') ? 'shift' : (e.key || '').toLowerCase(); };
addEventListener('keydown', e => {
  if (e.target.matches && e.target.matches('input,select')) return; const k = keyOf(e);
  if (e.ctrlKey || e.metaKey || e.altKey) return; if (!entered) { if (k === 'enter' || k === ' ') enter(); return; }
  if (atPanel()) { if ((k === 'e' || k === 'enter') && hov) { hover(true); act(); e.preventDefault(); return; } if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'escape', 'e'].includes(k)) { closeCard(); if (k !== 'escape' && k !== 'e') keys.add(k); e.preventDefault(); return; } }
  if (test && test.on) { if (k === 'tab' || (e.target.matches && e.target.matches('button') && (k === 'enter' || k === ' '))) return; if (k === 'escape' || k === 't') test.close(); else if (k === 'p' || k === 'enter' || k === ' ') test.go(); else if (k === 'c') testHooks.inside(); e.preventDefault(); return; }
  if (k === 't' && !swap && test) { test.open(); e.preventDefault(); return; }
  if (!swap && (k === 'e' || k === 'enter')) { if (focus || held) closeCard(); else { hover(true); act(); } } else if (k === 'x') setX(!ME.isX); else if (k === 'c') toggleCut(); else if (k === 'v') watchOne(); else if (k === 'g') toggleDoor(); else if (k === 'm') $('menuBtn').onclick(); else if (k === 'p') start();
  else if (k === 'tab') openPanel(!panel); else if (k === 'escape') { if (swap) endSwap(); else panel ? openPanel(false) : closeCard(); } else if (!swap && focus && (k === 'arrowright' || k === 'arrowleft')) step(k === 'arrowright' ? 1 : -1);
  else { keys.add(k); if (!k.startsWith('arrow')) return; } e.preventDefault();
});
addEventListener('keyup', e => keys.delete(keyOf(e))); addEventListener('blur', () => { keys.clear(); edge = 0; });
let stick = null, swipe = null;
canvas.addEventListener('touchstart', e => { for (const t of e.changedTouches) { if (t.clientX < W * .42 && !stick && !focus && !held) { stick = { id: t.identifier, x: t.clientX, y: t.clientY, dx: 0, dy: 0 }; const s = $('stick'); s.style.left = t.clientX + 'px'; s.style.top = t.clientY + 'px'; s.classList.add('on'); } else if (!swipe) swipe = { id: t.identifier, x: t.clientX, y: t.clientY, d: 0 }; } }, { passive: true });
canvas.addEventListener('touchmove', e => { for (const t of e.changedTouches) { if (stick && t.identifier === stick.id) { stick.dx = clamp((t.clientX - stick.x) / 52, -1, 1); stick.dy = clamp((t.clientY - stick.y) / 52, -1, 1); $('knob').style.transform = `translate(${stick.dx * 34}px,${stick.dy * 34}px)`; }
  if (swipe && t.identifier === swipe.id) { const dx = t.clientX - swipe.x, dy = t.clientY - swipe.y; swipe.d += Math.abs(dx) + Math.abs(dy); look(-dx, -dy, .0052); swipe.x = t.clientX; swipe.y = t.clientY; } } e.preventDefault(); }, { passive: false });
const tend = e => { for (const t of e.changedTouches) { if (stick && t.identifier === stick.id) { stick = null; $('stick').classList.remove('on'); $('knob').style.transform = ''; } if (swipe && t.identifier === swipe.id) { if (swipe.d < 9) { mouse = { x: swipe.x, y: swipe.y }; hover(true); act(); } swipe = null; } } };
canvas.addEventListener('touchend', tend); canvas.addEventListener('touchcancel', tend);

const hit = (x, z) => Math.abs(x) > HALL.x - .75 || z < HALL.z0 + .9 || z > HALL.z1 - .9 || BLOCKERS.some(b => x > b.x0 - .3 && x < b.x1 + .3 && z > b.z0 - .3 && z < b.z1 + .3) || !!(folk && folk.near(x, z, .5) && !folk.near(me.x, me.z, .5));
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
  if (watch) film(dt); if (swap) swapCam(dt);
  if (focus) focus.b = Math.min(1, focus.b + dt * 1.5);
  if (focus) {
    const [p, t] = focus.v; tv.set(p[0] - t[0], p[1] - t[1], p[2] - t[2]); const r = tv.length() * focus.zoom * (W >= H ? 1 : focus.id === 'hmi' ? H / 2 / Math.tan(camera.fov * Math.PI / 360) * Math.max(.44 / (W * .96), .82 / (H * .84)) / tv.length() : 1.55), a = Math.atan2(tv.x, tv.z) + focus.oy, e = clamp(Math.asin(tv.y / tv.length()) + focus.op, -.15, 1.35);
    tmp.position.set(t[0] + r * Math.sin(a) * Math.cos(e), Math.max(.15, t[1] + r * Math.sin(e)), t[2] + r * Math.cos(a) * Math.cos(e)); tmp.up.set(0, 1, 0); tmp.lookAt(...t); tq.copy(tmp.quaternion);
    const b = ease(focus.b); camera.position.lerpVectors(focus.p0, tmp.position, b); camera.quaternion.slerpQuaternions(focus.q0, tq, b);
    if (W > 720) camera.setViewOffset(W, H, ((watch || swap) && !held) || atPanel() ? 0 : (focus.id === 'test' ? $('test').getBoundingClientRect().width / 2 + 8 : W * (W > 900 ? .14 : .2)) * b, 0, W, H); else camera.setViewOffset(W, H, 0, ((watch || swap) && !held) || atPanel() ? 0 : H * .2 * b, W, H); blend = 1;
  } else if (blend > 0) { if (camera.view) { camera.clearViewOffset(); camera.updateProjectionMatrix(); } const j = 1 - Math.exp(-dt * 7); camera.position.lerp(cpos, j); camera.quaternion.slerp(cq, j); blend = camera.position.distanceTo(cpos) < .02 ? 0 : 1; }
  else { camera.position.copy(cpos); camera.quaternion.copy(cq); }
  if (held) carry(dt);
}

/* ------------------------------------------------------------ looking and touching */
const ray = new THREE.Raycaster(); ray.far = 6; let watch = null, swap = null, held = null, hov = null, hovM = null, hT = 0;
const outline = new THREE.Color(0x2fb8e0); let hovZ = null;
const reachable = () => atPanel() || camera.position.distanceTo(ME.screen.mesh.getWorldPosition(tv)) < 1.45;
const nameOf = o => { if (o.userData.part === 'screen') return !reachable() ? 'Step up to the screen' : hovZ ? hovZ.name : 'Touchscreen'; const n = o.userData.b.name; return typeof n === 'function' ? n(A.state()) : n; };
function hover(force) {
  if (!force && performance.now() - hT < 90) return; hT = performance.now();
  if ((focus && !(atPanel() && focus.b > .8)) || held || panel || !entered || swap) return setHover(null);
  const c = locked || !mouse ? { x: 0, y: 0 } : { x: mouse.x / W * 2 - 1, y: 1 - mouse.y / H * 2 }; if (!locked && mouse && mouse.ui) return setHover(null);
  camera.updateMatrixWorld(); ray.setFromCamera(c, camera); let o = null;
  const near = CT ? ray.intersectObjects(CT.pickable, false)[0] : null, zone = near && near.object.userData.part === 'screen' ? tp.at(near.uv) : null; if (tp) tp.over = zone ? zone.id : null; hovZ = zone;
  for (const h of ray.intersectObjects([ME.g, PEL.box, ...TOOLS.hits.filter(x => x.parent.visible), ...free.filter(f => f.no).map(f => f.m)], true)) { const p = h.object.userData.part; if (near && near.distance < h.distance + .03) { o = near.object; break; } if (p === 'screen' || p === 'btn') continue; if (p === 'made' || p === 'rack' || p === 'pellets') { o = h.object; break; } if (ME.cutZ !== null && h.point.z > ME.cutZ + .002 && !ME.whole(h.object)) continue; if (!h.object.visible || !p || p === 'guard' || !INFO[p]) continue; if (ME.isX && h.object.userData.group && h.object.material.transparent) continue; o = h.object; break; }
  if (!o && near) o = near.object; if (atPanel() && o && !['btn', 'screen'].includes(o.userData.part)) o = null; setHover(o); if (o && (o.userData.part === 'screen' || o.userData.part === 'btn')) $('look').textContent = nameOf(o);
  if (atPanel() && hov === 'screen') $('prompt').classList.remove('on');   /* the buttons on the screen carry their own names */
}
function setHover(m) {
  if (m && !locked && mouse && !touch) { $('prompt').style.left = clamp(mouse.x, 110, W - 110) + 'px'; $('prompt').style.top = Math.min(mouse.y + 28, H - 46) + 'px'; }
  if (m === hovM) return; if (hovM && hovM.material.emissive && hovM.userData.e) { hovM.material.emissive.copy(hovM.userData.e); hovM.material.emissiveIntensity = hovM.userData.ei; }
  hovM = m; hov = m ? m.userData.part : null;
  if (m && m.material.emissive && hov !== 'melt' && hov !== 'made' && hov !== 'btn') { m.userData.e = m.material.emissive.clone(); m.userData.ei = m.material.emissiveIntensity; m.material.emissive.copy(outline); m.material.emissiveIntensity = .16; }
  const pr = $('prompt').style, free = !locked && mouse && !touch; pr.left = free ? clamp(mouse.x, 110, W - 110) + 'px' : ''; pr.top = free ? Math.min(mouse.y + 28, H - 46) + 'px' : ''; $('prompt').classList.toggle('on', !!hov); if (hov && hov !== 'btn' && hov !== 'screen') { $('look').textContent = hov === 'pellets' ? `${kind(PEL.now.k)} pellets: change the plastic` : hov === 'rack' ? 'Fit this mould: ' + PRODUCTS[m.userData.k].name : hov === 'made' ? `Pick up part no. ${m.userData.free.no}` : hov === 'hmi' ? 'Use the control panel' : hov === 'guardframe' && m.userData.group === 'door' ? (sim.doorTo ? 'Close the guard door' : 'Open the guard door') : INFO[hov].name; }
  canvas.style.cursor = hov ? 'pointer' : 'grab';
}
function act() {
  if ((focus && !atPanel()) || panel || held) return; if (!hov) return; if (hov === 'btn') { click(); return CT.press(hovM.userData.b); } if (hov === 'screen') { if (!reachable()) return stepUp(); if (hovZ) { click(); tp.press(hovZ); scrT = -1; } return; } if (hov === 'made') return hold(hovM.userData.free); if (hov === 'rack') return changeTo(hovM.userData.k); if (hov === 'pellets') { tp.page = 'set'; return stepUp(); } if (hov === 'hmi') return stepUp();
  if (hovM.userData.group === 'door') return toggleDoor(); openCard(hov);
}
function stepUp() { fly('hmi'); if (document.pointerLockElement) document.exitPointerLock(); document.body.classList.add('atpanel'); }
/* a short tick, so that a button feels like one */
let snd = null; function click() { try { snd = snd || new (window.AudioContext || window.webkitAudioContext)(); const t = snd.currentTime, o = snd.createOscillator(), v = snd.createGain(); o.type = 'square'; o.frequency.setValueAtTime(1500, t); o.frequency.exponentialRampToValueAtTime(260, t + .03); v.gain.setValueAtTime(.05, t); v.gain.exponentialRampToValueAtTime(.0005, t + .05); o.connect(v).connect(snd.destination); o.start(t); o.stop(t + .06); } catch { /* no sound then */ } }
function fly(id) {
  document.body.classList.remove('atpanel');
  const v = VIEW[id]; const o = focus; focus = { id, v, p0: camera.position.clone(), q0: camera.quaternion.clone(), b: 0, oy: 0, op: 0, zoom: 1, z0: o ? o.z0 : ME.cutZ }; setHover(null);
}
/* front and back of a part, so that the slider cuts through it from face to face */
function depthOf(id) {
  const b = new THREE.Box3(), q = new THREE.Box3(); ME.g.traverse(o => { if (o.isMesh && !o.userData.inst && o.userData.part === (id === 'skin' ? 'melt' : id) && (o.visible || ME.R.xrayOnly.includes(o)) && o.geometry.attributes.position) { q.setFromObject(o); if (!q.isEmpty()) b.union(q); } });
  return b.isEmpty() ? [.4, -.4] : [b.max.z + .004, Math.max(-.78, b.min.z)];
}
let under = [], cutTo = null, cutNow = null, span = [.4, -.4];
function openCard(id) {
  if (swap) return; if (held) letGo(); if (watch) endWatch(); if (document.pointerLockElement) document.exitPointerLock(); fly(id); const p = INFO[id]; $('card').dataset.id = id; if (ME.isX) setX(false);
  $('cGroup').textContent = p.group; $('cName').textContent = p.name; $('cWhat').textContent = p.what; $('cVerdict').hidden = true; $('cTake').hidden = false; $('cTake').textContent = 'Take it out and turn it'; $('cModes').hidden = true; $('cStressL').hidden = true; $('cStep').hidden = false; $('cHeat').hidden = !['melt', 'skin'].includes(id);
  if (id === 'skin' || id === 'melt') aimAtWall(id); span = depthOf(id); const z = /^mould/.test(id) && st.open < .3 ? 0 : VIEW[id][2]; cutIt(z === undefined ? null : clamp(z, span[1], span[0])); $('cTip').textContent = TIP;
  figs(); $('card').classList.add('on'); document.body.classList.add('focus'); if ((id === 'melt' || id === 'skin') && !ME.R.parts[0].visible) toast('The mould is empty now. Start the machine and the part appears here.');
}
/* the wall sits somewhere else in every product */
const LIDVIEW = { skin: VIEW.skin, melt: VIEW.melt };
function aimAtWall(id) {
  const p = ME.R.p, c = p.at[0], v = LIDVIEW[id]; if (!p.round) { VIEW[id] = v; focus.v = v; return; }
  const x = X0 + (p.teeth ? p.D * .5 : p.D * .55), y = AX + Math.abs(c.y) + (p.teeth ? .5 * p.Rm : p.Rb - p.T * .3); VIEW[id] = id === 'skin' ? [[x + .03, y + .04, .20], [x, y, 0], 0] : [[X0 + p.D * .5 + .24, y + .28, .62], [X0 + p.D * .5, AX + Math.abs(c.y), 0], 0]; focus.v = VIEW[id];
}
const TIP = 'Drag to look round it, scroll to go closer.';
function cutIt(z) {                                          /* z = null closes it again */
  cutTo = z; if (z !== null && cutNow === null) cutNow = span[0]; const f = z === null ? 0 : (span[0] - z) / (span[0] - span[1]); $('cCut').value = Math.round(f * 100); $('cOpen').textContent = z === null ? 'Open it' : 'Close it'; $('cOpen').classList.toggle('on', z === null);
}
function moveCut(dt) {
  $('cutBtn').classList.toggle('on', cutTo !== null); if (cutNow === null) return; const goal = cutTo === null ? span[0] + .25 : cutTo; cutNow += clamp(goal - cutNow, -dt * 1.5, dt * 1.5); if (cutTo === null && Math.abs(goal - cutNow) < .01) cutNow = null;
  ME.solid(cutNow === null ? null : cutNow + .0011); const open = cutNow !== null && cutNow < .7; under.forEach(([m, o]) => { m.opacity = o * (open ? .35 : 1); });
}
function toggleCut() { if (swap) return; if (held) return $('cOpen').onclick(); if (ME.isX) setX(false); if (!focus) span = [.95, -.78]; cutIt(cutTo === null ? (focus ? (span[0] + span[1]) / 2 : 0) : null); }

/* ------------------------------------------------------------ holding something in your hand */
const dim = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ color: 0x2b333d, transparent: true, opacity: 0, depthWrite: false })); dim.visible = false; dim.renderOrder = 50; dim.raycast = () => {}; scene.add(dim);
const handLamp = new THREE.PointLight(0xffffff, 0, 1.2, 1); scene.add(handLamp);
const HOLD = new Cut(), HB = new THREE.Box3(), HV = new THREE.Vector3(), HQ = new THREE.Quaternion();
function hand(g, size, o) {
  scene.add(g); held = { g, k: .108 / size, cut: 0, to: 0, rx: o.rx ?? .35, ry: o.ry ?? 0, p: 0, pan: new THREE.Vector3(), base: o.base || new THREE.Quaternion(), spin: 1, zoom: 1, half: o.half, b: 0, ...o };
  handLamp.intensity = 1.5; document.body.classList.add('focus'); $('card').classList.add('on'); $('cCut').value = 0; $('cOpen').textContent = 'Open it'; $('cOpen').classList.add('on'); $('cTip').textContent = 'Drag to turn it any way you like, scroll to bring it closer.'; if (document.pointerLockElement) document.exitPointerLock(); setHover(null);
}
/* which way up a product is held: lids and gears show their face, cups and caps stand */
const stand = (p, dir = 1) => { const q = new THREE.Quaternion(), e = (x, y, z) => q.setFromEuler(new THREE.Euler(x, y, z)); return p.shape === 'cup' ? e(0, 0, -Math.PI / 2) : p.shape === 'cap' ? e(0, 0, Math.PI / 2) : e(0, -Math.PI / 2, 0).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(dir < 0 ? Math.PI : 0, 0, 0))); };
function hold(f) {                                           /* a finished part */
  if (!f || !f.no) return; const w = watch; if (held) letGo(); if (focus && !w) { focus = null; $('card').classList.remove('on'); } endWatch(true); if (cutTo !== null) cutIt(null);
  const mt = plastic(HOLD, f.p.round); dress(mt, f.p, f.r.key, f.cav, f.r, f.S, 1); Object.assign(mt.u.uSgn, { value: f.m.material.u.uSgn.value }); mt.u.uFill.value = f.m.material.u.uFill.value; warm(mt, f.color, 0); mt.envMapIntensity = .55; mt.color.multiplyScalar(.82);
  const g = new THREE.Group(), m = new THREE.Mesh(f.m.geometry, mt); m.position.x = -f.p.D / 2; g.add(m); f.held = true; f.m.visible = false;
  hand(g, f.p.round ? Math.max(f.p.D * .62, f.p.Rm) * 1.12 : Math.max(f.p.H, f.p.W) / 2 * 1.08, { f, m, half: f.p.W / 2, open: f.p.shape === 'cup' || f.p.shape === 'cap' ? .3 : 1.0, base: stand(f.p, f.dir), rx: .35, ry: -.35, spin: 0, axis: new THREE.Vector3(0, 0, f.dir) });
  $('card').dataset.id = 'made'; $('cGroup').textContent = 'Made by your machine'; $('cName').textContent = `Part no. ${f.no}`; $('cWhat').textContent = `${PRODUCTS[f.shape].name} in ${f.r.mat.name}. Tap a mark to see where it is and what made it.`;
  tagUp(f); $('cVerdict').hidden = false; $('cVerdict').innerHTML = f.verdict.map(([l, t]) => `<span class="${l}">${t}</span>`).join(''); $('cTake').hidden = false; $('cTake').textContent = 'Put it back'; $('cModes').hidden = false; $('cStep').hidden = true; mode(1); figs();
}
function takeOut() {                                         /* a machine component, on its own */
  if (held) { const id = held.id; letGo(); if (id && focus) { $('cTake').textContent = 'Take it out and turn it'; $('cTip').textContent = TIP; cutIt(null); } else closeCard(); return; }
  const id = focus.id, want = id === 'skin' ? 'melt' : id, g = new THREE.Group(), list = [];
  if (want === 'melt' && !ME.R.parts[0].visible) { const f = [...free].reverse().find(x => x.no); return f ? hold(f) : toast('Nothing has been moulded yet. Start the machine first.'); }
  cutIt(null); cutNow = null; ME.solid(null); ME.g.updateMatrixWorld(true);
  ME.g.traverse(o => { if (!o.isMesh || o.userData.part !== want || !(o.visible || ME.R.xrayOnly.includes(o)) || (want === 'melt' && o !== ME.R.parts[0])) return; list.push(o); });
  HB.makeEmpty(); const q = new THREE.Box3(); list.forEach(o => { q.setFromObject(o); HB.union(q); }); HB.getCenter(HV); const c = HV.clone(), size = HB.getSize(new THREE.Vector3());
  const caps = [];
  for (const o of list) {
    let mt, opt = null; if (want === 'melt') { mt = plastic(HOLD, ME.R.p.round); dress(mt, ME.R.p, cached.key, 1, cached); const a = o.material.u, b = mt.u; b.uTau.value = a.uTau.value; b.uFill.value = a.uFill.value; b.uSgn.value = a.uSgn.value; mt.color.copy(o.material.color); mt.emissive.copy(o.material.emissive); mt.emissiveIntensity = o.material.emissiveIntensity; }
    else { const src = o.userData.m0 || o.material, c = ME.capOf.get(src); mt = cutTwin(src, HOLD); if (!(c && c.open) && !o.userData.inst) opt = [src, c && !c.never ? c : { cap: 0xc9ced3, lvl: 3 }]; }
    let m; if (o.userData.inst) { m = new THREE.InstancedMesh(o.geometry, mt, o.count); m.instanceMatrix = o.instanceMatrix; m.frustumCulled = false; } else m = new THREE.Mesh(o.geometry, mt);
    o.matrixWorld.decompose(m.position, m.quaternion, m.scale); m.position.sub(c); g.add(m); if (opt) caps.push([m, ...opt]);
  }
  const fc = new Faces(HOLD, g), R2 = size.length() * .6; fc.show(caps, [-R2, R2, -R2, R2], c);
  hand(g, size.length() / 2 * .92, { id, half: size.z / 2, rx: .3, ry: want === 'melt' ? -1.0 : .5, axis: new THREE.Vector3(0, 0, 1), fc }); $('cTake').textContent = 'Put it back'; $('cCut').value = 0;
}
function letGo() { if (!held) return; const h = held; held = null; handLamp.intensity = 0; dim.visible = false; scene.remove(h.g); tagDown(); if (h.fc) h.fc.dispose(); h.g.traverse(o => { if (o.isMesh) o.material.dispose(); }); if (h.f) { h.f.held = false; h.f.m.visible = true; } }
function carry(dt) {
  const h = held; h.b = Math.min(1, h.b + dt * 3); h.cut += clamp(h.to - h.cut, -dt * 1.3, dt * 1.3); if (h.aim) { const k = 1 - Math.exp(-dt * 5), T = Math.PI * 2, d = ((h.aim[1] - h.ry + Math.PI) % T + T) % T - Math.PI; h.ry += d * k; h.rx += (h.aim[0] - h.rx) * k; h.zoom += (h.aim[2] - h.zoom) * k; } else if (h.turn !== undefined) { h.spin = 0; const T = Math.PI * 2, d = ((h.turn - h.ry + Math.PI) % T + T) % T - Math.PI; h.ry += d * (1 - Math.exp(-dt * 5)); h.rx += (.3 - h.rx) * (1 - Math.exp(-dt * 5)); } else if (h.spin) h.ry += dt * .35;
  dim.visible = true; dim.material.opacity = .62 * h.b; dim.quaternion.copy(camera.quaternion); dim.position.set(0, 0, -(.27 * h.zoom + .125 + .13 * h.p)).applyQuaternion(camera.quaternion).add(camera.position);
  handLamp.position.set(-.36, .27, -.20).applyQuaternion(camera.quaternion).add(camera.position);
  const s = h.k * ease(h.b), d = .27 * h.zoom; h.g.scale.setScalar(Math.max(1e-4, s)); HQ.setFromEuler(new THREE.Euler(h.rx, h.ry, 0, 'XYZ')); h.g.quaternion.copy(camera.quaternion).multiply(HQ).multiply(h.base); h.g.position.set(W >= 720 && !focus ? -.278 * d * Math.min(1.25, W / H / 1.8) : 0, W < 720 && !focus ? .33 * d : -.015 * d, -d).applyQuaternion(camera.quaternion).add(camera.position);
  /* a mark is lit so that the lamp just misses being mirrored into the eye: that is how you find them on a real part */
  const on = h.sel && h.tags.find(t => t.id === h.sel), kp = 1 - Math.exp(-dt * 5); h.p += ((on ? 1 : 0) - h.p) * kp; if (on) h.pan.lerp(tv.set(on.at[0] - h.f.p.D / 2, h.f.dir * on.at[1], h.f.dir * on.at[2]), h.p < .1 ? 1 : kp); if (h.p > .001) h.g.position.sub(tv.copy(h.pan).multiplyScalar(s * h.p * .92).applyQuaternion(h.g.quaternion)); h.g.updateMatrixWorld(true);
  if (on) { const s = h.f.dir, at = h.m.localToWorld(new THREE.Vector3(on.at[0], s * on.at[1], s * on.at[2])), n = new THREE.Vector3(on.n[0], s * on.n[1], s * on.n[2]).transformDirection(h.m.matrixWorld), v = camera.position.clone().sub(at).normalize(), t = new THREE.Vector3(on.n[1] ? 1 : 0, on.n[1] ? 0 : s, 0).transformDirection(h.m.matrixWorld); handLamp.position.lerp(at.addScaledVector(n, .6 * n.dot(v)).addScaledVector(v, -.3).addScaledVector(t, on.id === 'sink' ? .07 : .17), h.p); }
  handLamp.intensity = 1.5 - 1.08 * h.p;
  HV.copy(h.axis).applyQuaternion(h.g.quaternion).negate(); const at = h.cut <= 0 ? 9 : (h.half * (1 - 2 * h.cut) + .0011) * s; HOLD.set(HV, at - HV.dot(h.g.position)); if (h.fc) h.fc.at(h.cut <= 0 ? h.half * 3 : h.half * (1 - 2 * h.cut) + .0011); if (h.tags) tagMove(dt);
}
/* names of the marks, tied to the part with a thin line */
let names = true;
function tagUp(f) {
  tagDown(); held.tags = traces(f.p, f.r, f).map(t => { const el = document.createElement('button'); el.className = 'tag'; el.textContent = t.name; el.onclick = () => pick(t.id); $('tags').append(el); const ln = document.createElementNS('http://www.w3.org/2000/svg', 'g'); ln.innerHTML = '<path/><circle r="4"/>'; $('lines').append(ln); return { ...t, el, ln, y: null }; });
  $('cTraces').hidden = false; $('cChips').innerHTML = held.tags.map(t => `<button data-t="${t.id}">${t.name}</button>`).join(''); $('cChips').querySelectorAll('button').forEach(b => { b.onclick = () => pick(b.dataset.t); }); $('cTell').hidden = true; $('cNames').textContent = names ? 'Hide names' : 'Show names';
}
function tagDown() { $('tags').replaceChildren(); $('lines').replaceChildren(); $('cTraces').hidden = true; }
function pick(id) {
  const h = held; if (!h || !h.tags) return; const t = h.tags.find(x => x.id === id), on = h.sel !== id; h.sel = on ? id : null; h.spin = 0; h.turn = undefined; h.aim = on ? t.aim : [.35, -.35, 1];
  if (on && h.to) { h.to = 0; $('cCut').value = 0; $('cOpen').textContent = 'Open it'; $('cOpen').classList.add('on'); }
  $('cChips').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.t === h.sel)); $('cTell').hidden = !on; if (on) $('cTell').textContent = t.what;
}
/* is the mark hidden behind another wall of the same part? checked for one name per frame */
const eye = new THREE.Raycaster(); function behind(h, at) { const d = tv.copy(at).sub(camera.position), l = d.length(); eye.set(camera.position, d.divideScalar(l)); eye.far = l - .004; return eye.intersectObject(h.m, false).some(x => !(h.cut > 0 && HOLD.plane.distanceToPoint(x.point) < 0)); }
const TV = new THREE.Vector3(), TN = new THREE.Vector3(), TC = new THREE.Vector3();
function tagMove(dt) {
  const h = held, m = h.m, s = h.f.dir, show = []; h.look = (h.look || 0) + 1; const small = W < 720; TC.setFromMatrixPosition(h.g.matrixWorld).project(camera); const cx = (TC.x + 1) * W / 2, cy = (1 - TC.y) * H / 2, R = h.k / h.zoom / .27 * H / 2 / Math.tan(camera.fov * Math.PI / 360) * h.f.p.W * .62;
  for (const t of h.tags) {
    TV.set(t.at[0], s * t.at[1], s * t.at[2]).applyMatrix4(m.matrixWorld); TN.set(t.n[0], s * t.n[1], s * t.n[2]).transformDirection(m.matrixWorld); const f = TN.dot(tv.copy(camera.position).sub(TV).normalize()); if (h.tags[h.look % h.tags.length] === t) t.hid = behind(h, TV); const cutOff = h.cut > 0 && HOLD.plane.distanceToPoint(TV) < 0;
    TV.project(camera); t.x = (TV.x + 1) * W / 2; t.py = (1 - TV.y) * H / 2; const on = h.b > .9 && !cutOff && (h.sel ? h.sel === t.id : names && !small && f > .22 && !t.hid); t.el.classList.toggle('on', on); t.el.classList.toggle('sel', h.sel === t.id); t.ln.style.display = on ? '' : 'none'; if (on) show.push(t); else t.y = null;
  }
  /* two columns, in the order in which the marks lie, never on top of each other */
  const right = W > 720 ? W - 372 : W, top = small ? 84 : 176, foot = small ? H * .44 : H - 74; for (const side of [-1, 1]) {
    const l = show.filter(t => (t.side ??= t.x < cx ? -1 : 1) === side || (Math.abs(t.x - cx) > 40 && (t.side = t.x < cx ? -1 : 1) === side)).filter(t => t.side === side).sort((a, b) => a.py - b.py); let y = -1e9; const gap = 40; l.forEach(t => { t.ty = Math.max(t.py, y + gap, top); y = t.ty; }); let lim = foot; for (let i = l.length - 1; i >= 0; i--) { l[i].ty = Math.min(l[i].ty, lim); lim = l[i].ty - gap; }
    for (const t of l) { t.y = t.y === null ? t.ty : t.y + (t.ty - t.y) * (1 - Math.exp(-dt * 12)); const w = t.el.offsetWidth, X = side < 0 ? Math.max(12, Math.min(cx - R, t.x - 40) - 34 - w) : Math.min(right - w, Math.max(cx + R, t.x + 40) + 34); t.el.style.transform = `translate(${X.toFixed(1)}px,${(t.y - 15).toFixed(1)}px)`; const e = side < 0 ? X + w : X;
      t.ln.firstChild.setAttribute('d', `M${e},${t.y} L${e - side * 16},${t.y} L${t.x},${t.py}`); t.ln.lastChild.setAttribute('cx', t.x); t.ln.lastChild.setAttribute('cy', t.py); }
  }
}
function mode(i) { if (held && held.m) held.m.material.u.uMode.value = i; ['mTemp', 'mStress', 'mPlain'].forEach((k, j) => $(k).classList.toggle('on', j === i)); if (held && held.m) held.m.material.u.uTau.value = Math.PI ** 2 * held.f.r.mat.alpha * held.f.r.t_cool / held.f.r.geo.h ** 2; $('cHeat').hidden = i !== 0; $('cStressL').hidden = i !== 1; }

/* ------------------------------------------------------------ changing the mould
   Every product has its own mould. The old one is closed, lifted out by the crane and put
   in the rack; the new one takes its place and brings its own settings. */
let TOOLS = null, PEL = null; const thumbs = {}, away = []; const HIGH = 3.42;
function fitted() { if (!TOOLS) return; for (const k of KEYS) if (!swap) { TOOLS.blocks[k].visible = k !== $('prod').value; TOOLS.blocks[k].position.copy(TOOLS.slot(k)); TOOLS.blocks[k].rotation.y = Math.PI / 2; } document.querySelectorAll('#prods button').forEach(b => { b.classList.toggle('on', b.dataset.k === $('prod').value); }); const q = making(); $('prodInfo').innerHTML = `<p>${q.flow}</p><p><b>Mould:</b> ${q.tool}</p><p><b>Getting it out:</b> ${q.eject}</p>`; }
function apply(k) {                                          /* load the settings that belong to the mould */
  const q = PRODUCTS[k]; keepSample(); $('prod').value = k; for (const [id, v] of Object.entries({ ...q.geo, ...q.set })) $(id).value = v;
  color = new THREE.Color(q.color); document.querySelectorAll('#swatch button').forEach(x => x.classList.toggle('sel', x.dataset.c === q.color)); sim.t = 0; sim.stage = 'IDLE'; sim.released = false; st.showPart = false; solve();
}
function keepSample() {                                      /* one of the old parts goes on the table, the crate is cleared */
  const l = free.filter(f => f.no && f.st >= 1 && f.st !== 5 && !f.held), f = l.filter(x => x.shape === $('prod').value).pop(); if (f) { free.filter(x => x.st === 5 && x.shape === f.shape).forEach(drop); f.st = 5; f.age = 12; warm(f.m.material, f.color, 0); f.m.position.copy(TOOLS.spot(f.shape)); f.m.rotation.set(0, f.p.round ? 0 : Math.PI / 2, Math.PI / 2, 'YXZ'); if (!f.p.round) f.m.scale.setScalar(.92); }
  for (const x of [...free]) if (x !== f && x.st !== 5 && !x.held) drop(x); crateBox.n = 0;
}
function hoses(on) { ME.R.g.traverse(o => { if (o.isMesh && o.userData.part === 'cool' && !ME.R.lines.includes(o)) o.visible = on; }); }
function tool(on) { if (on) { away.forEach(o => { o.visible = true; }); away.length = 0; return; } ME.R.g.traverse(o => { if (o.isMesh && o.visible && ['mould-cav', 'mould-core', 'cool', 'pin', 'sprue'].includes(o.userData.part)) { o.visible = false; away.push(o); } }); }
function clearForSwap() { if (sim.mode === 'man') setMode('auto'); if (held) letGo(); if (watch) endWatch(); if (panel) openPanel(false); if (focus) closeCard(); if (ME.isX) setX(false); cutTo = cutNow = null; ME.solid(null); under.forEach(([m, o]) => { m.opacity = o; }); if (document.pointerLockElement) document.exitPointerLock(); }
function changeTo(k) {
  if (swap || !PRODUCTS[k]) return; if (k === $('prod').value) return toast(PRODUCTS[k].name + ' is already in the machine.');
  clearForSwap();
  const q = PRODUCTS[k], open = sim.stage === 'IDLE' ? 1 : st.open; sim.run = false; sim.once = false; sim.t = 0; sim.stage = 'IDLE'; sim.released = false; sync(); swap = { from: $('prod').value, to: k, i: 0, t: 0, clock: 0, open, o0: open, say: '', done: 0, mould: 1, k0: PEL.now.k, k1: q.set.mat, T0: +$('Tm').value, T1: q.set.Tm, ...plan([...MOULD, ...(PEL.now.k === q.set.mat && PEL.now.c.equals(new THREE.Color(q.color)) ? SAME : PELLETS), ...READY]) }; sim.doorTo = 1; document.body.classList.add('film', 'swap'); fly('tie'); focus.v = [[.5, 2.25, 2.7], [-.99, 1.65, 0]];
}
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
/* where a mould is on its way: 0 in the rack, 1 pulled out, 2 up, 3 over the machine, 4 in it */
function along(k, u) {
  const s = TOOLS.slot(k), h = TOOLS.home, P = [s, V3(s.x + 1.15, s.y, s.z), V3(s.x + 1.15, HIGH, s.z), V3(h.x, HIGH, h.z), h], i = Math.min(3, Math.floor(u)), f = ease(u - i), b = TOOLS.blocks[k];
  b.position.lerpVectors(P[i], P[i + 1], f); b.rotation.y = i < 2 ? Math.PI / 2 : i > 2 ? 0 : Math.PI / 2 * (1 - f); b.visible = true; const out = u > .97; TOOLS.crane(b.position.x, out ? b.position.y + .87 : Math.max(b.position.y + .87, 3.3), b.position.z, b.rotation.y, out); return b.position;
}
const hookTo = (a, b, f) => { const q = V3().lerpVectors(a, b, ease(f)); TOOLS.crane(q.x, q.y, q.z, Math.PI / 2 * (b.x < -3 ? ease(f) : 1 - ease(f)), false); return q; };
const MOULD = [
  [1.1, w => `Taking out the ${PRODUCTS[w.from].name.toLowerCase()} mould. First it is closed, so that it travels as one block.`, (w, f) => { w.open = w.o0 * (1 - ease(f)); hookTo(V3(RACK.x + 1.15, 4.4, RACK.z), V3(-.99, 4.2, 0), f); }],
  [1.0, () => 'Water hoses off, crane hooked on.', (w, f) => { if (!w.h) { w.h = 1; hoses(false); } hookTo(V3(-.99, 4.2, 0), V3(-.99, AX + .87, 0), f); }],
  [1.5, () => 'The crane lifts the old mould out between the tie bars.', (w, f) => { if (!w.b) { w.b = 1; tool(false); } w.at = along(w.from, 4 - f); }],
  [2.2, () => 'Across the hall to the rack.', (w, f) => { w.at = along(w.from, 3 - f); }],
  [1.7, () => 'Back on its shelf.', (w, f) => { w.at = along(w.from, 2 - 2 * f); }],
  [.8, w => `Next: the ${PRODUCTS[w.to].name.toLowerCase()} mould.`, (w, f) => { const a = TOOLS.slot(w.from), b = TOOLS.slot(w.to); w.at = V3().lerpVectors(a, b, ease(f)); hookTo(V3(a.x + 1.15, 3.3, a.z), V3(b.x + 1.15, 3.3, b.z), f); }],
  [1.7, w => PRODUCTS[w.to].tool, (w, f) => { w.at = along(w.to, 2 * f); }],
  [2.2, w => PRODUCTS[w.to].eject, (w, f) => { w.at = along(w.to, 2 + f); }],
  [1.6, () => 'Down between the tie bars and bolted to both platens.', (w, f) => { w.at = along(w.to, 3 + f); }],
  [1.1, () => 'Hoses on, crane away. The settings for this mould are loaded.', (w, f) => { if (!w.n) { w.n = 1; tool(true); TOOLS.blocks[w.to].visible = false; apply(w.to); hoses(false); } if (f > .5 && !w.k) { w.k = 1; hoses(true); } hookTo(V3(-.99, AX + .87, 0), V3(-.99, 4.4, 0), f); }]
];
/* the second half of a product change: the plastic. The old pellets run out, a new box is brought,
   the new ones are sucked up, and the screw pushes the last of the old melt out of the barrel. */
const kind = k => SHORT[k] || k, PELLETS = [
  [1.5, w => w.k0 === w.k1 ? `Now the pellets. The new part is ${kind(w.k1)} too, but in another colour, so the old ones must come out.` : `Now the pellets. The machine still holds ${kind(w.k0)}, and the new part needs ${kind(w.k1)}.`, (w, f) => { if (!w.p) { w.p = 1; span = [.95, -.78]; cutIt(0); sim.doorTo = 0; } if (w.mould) hookTo(V3(-.99, 4.4, 0), V3(RACK.x + 1.15, 4.4, RACK.z), f); }],
  [3.0, w => `The slide under the hopper opens and the old ${kind(w.k0)} pellets run out into a bin.`, (w, f) => PEL.drain(f, w.clock)],
  [2.8, w => `The old box goes back to the store. A box of ${DB.materials[w.k1].name} pellets takes its place.`, (w, f) => PEL.boxes(f, w.k1, color)],
  [3.2, w => `The hose sucks the new ${kind(w.k1)} pellets up into the hopper.`, (w, f) => PEL.fill(f, w.clock, color)],
  [3.2, w => `The screw turns. The new plastic pushes the old melt out through the nozzle as waste. ${w.T0 === w.T1 ? `The barrel stays at ${w.T1} °C.` : `The barrel goes from ${w.T0} to ${w.T1} °C.`}`, (w, f) => { sim.turn -= .05 * Math.max(1, sim.speed); PEL.purge(f, color); }],
  [1.4, w => w.k0 === w.k1 ? `New colour in. The plastic is still ${kind(w.k1)}, so the model keeps the same material data.` : `${kind(w.k1)} is in. The model now calculates with the ${kind(w.k1)} data.`, (w, f) => { if (!w.q) { w.q = 1; PEL.set(w.k1, color); PEL.clear(); cutIt(null); } }]
], SAME = [[2.2, w => `The pellets stay: this part is also ${kind(w.k1)} in the same colour.`, (w, f) => { if (w.mould) hookTo(V3(-.99, 4.4, 0), V3(RACK.x + 1.15, 4.4, RACK.z), f); }]];
const READY = [[1.3, w => `Ready to make: ${making().name.toLowerCase()}, in ${kind($('mat').value)}.`, (w, f) => { if (w.mould) w.open = ease(f); sim.doorTo = 0; }]];
const plan = l => ({ list: l, long: l.reduce((a, s) => a + s[0], 0) });
/* the same change without a new mould: only the plastic, with the temperatures that suit it */
function changePellets(k) {
  if (swap || !DB.materials[k] || !PEL) return; if (k === PEL.now.k) return toast(`${kind(k)} pellets are already in the hopper.`);
  if (test && test.on) test.close(true); clearForSwap(); sim.run = false; sim.once = false; sim.t = 0; sim.stage = 'IDLE'; sim.released = false; sync(); const T0 = +$('Tm').value; loadPellets(k);
  swap = { from: $('prod').value, to: $('prod').value, k0: PEL.now.k, k1: k, T0, T1: +$('Tm').value, i: 0, t: 0, clock: 0, open: 1, o0: 1, say: '', done: 0, ...plan([...PELLETS, ...READY]) }; document.body.classList.add('film', 'swap'); fly('hopper'); focus.v = PVIEW.map(q => [...q]);
}
function loadPellets(k) { const own = '#' + { PP: 'd3261c', PS: 'f2b20a', 'PE-HD': 'efeade', 'PE-LD': '26282c', PVC: '1457c8' }[k]; color = new THREE.Color(own); document.querySelectorAll('#swatch button').forEach(x => x.classList.toggle('sel', x.dataset.c === own)); $('mat').value = k; $('Tm').value = HEAT[k][0]; $('Tw').value = HEAT[k][1]; $('Te').value = DB.materials[k].T_eject; solve(); }
const PVIEW = [[3.1, 2.25, 4.9], [1.95, 1.45, .4]], BVIEW = [[1.1, 2.15, 3.0], [.95, 1.72, 0]];
function swapping(dt) {
  const w = swap, L = w.list, v = dt * Math.max(1, sim.speed); w.t += v; w.clock += v; let [d, say, go] = L[w.i]; w.say = say(w);
  while (w.t >= d) { go(w, 1); w.t -= d; if (++w.i >= L.length) return endSwap(); [d, say, go] = L[w.i]; w.say = say(w); }
  go(w, w.t / d); w.pel = PELLETS.includes(L[w.i]) || SAME.includes(L[w.i]); let a = w.t; for (let i = 0; i < w.i; i++) a += L[i][0]; w.done = a / w.long;
}
const swapName = () => swap.pel || !swap.mould ? 'PELLET CHANGE' : 'MOULD CHANGE';
function swapCam(dt) {
  const w = swap, v = focus && focus.v; if (!v) return; const a = w.i < 2 || w.i > 8 || !w.at ? TOOLS.home : w.at, q = clamp((a.x + .99) / -4.6, 0, 1), k = 1 - Math.exp(-dt * 2.6);
  let p = [.55 - 2.2 * q, 2.35 + .1 * q, 2.75 + 2.6 * q], t = [a.x, a.y + (q > .02 && q < .98 ? .1 : 0), a.z];
  if (w.pel || !w.mould) [p, t] = PELLETS.indexOf(w.list[w.i]) === 4 ? BVIEW : PVIEW;
  for (let i = 0; i < 3; i++) { v[0][i] += (p[i] - v[0][i]) * k; v[1][i] += (t[i] - v[1][i]) * k * 1.5; }
}
function endSwap() {                                         /* also what Skip does: everything where it belongs */
  const w = swap; if (!w) return; tool(true); swap = null; if ($('prod').value !== w.to) apply(w.to); PEL.set($('mat').value, color); PEL.clear(); if (cutTo !== null) cutIt(null); hoses(true); fitted(); sim.door = sim.doorTo = 0; TOOLS.crane(RACK.x + 1.15, 4.4, RACK.z, Math.PI / 2, false); document.body.classList.remove('film', 'swap'); focus = null; document.body.classList.remove('focus'); back(); me.pitch = me.pT = -.06; me.yT = me.yaw + Math.atan2(Math.sin(Math.atan2(me.x + .6, me.z) - me.yaw), Math.cos(Math.atan2(me.x + .6, me.z) - me.yaw)); toast(w.mould ? `${PRODUCTS[w.to].name}: mould fitted, ${kind($('mat').value)} pellets in, settings loaded. Press Start, or watch one being made.` : `${kind(w.k1)} pellets in: melt ${$('Tm').value} °C, cooling now ${cached.t_cool.toFixed(1)} s. Press Start.`);
}
/* small pictures of the products, rendered from the same solids the machine makes */
function portraits() {
  const s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, 220 / 160, .05, 5), c = new Cut(), lamp = new THREE.DirectionalLight(0xffffff, 1.5); s.environment = scene.environment; s.background = new THREE.Color(0x253040); lamp.position.set(-.6, 1.1, 1.2); s.add(lamp, new THREE.HemisphereLight(0xffffff, 0x8a8f98, .5)); cam.position.z = 1; renderer.setPixelRatio(1); renderer.setSize(220, 160, false);
  for (const k of KEYS) {
    const q = PRODUCTS[k], p = layout(geoOf(k, { ...q.geo, h: q.set.h }), 1), m = new THREE.Mesh(partGeo(p), plastic(c, p.round)), g = new THREE.Group(); dress(m.material, p, q.set.mat, 1, null, .004, 1); m.material.u.uFill.value = 9; warm(m.material, new THREE.Color(q.color), 0); m.position.x = -p.D / 2; g.add(m); s.add(g); g.quaternion.setFromEuler(new THREE.Euler(.42, k === 'strip' || k === 'case' ? -.45 : -.35, 0)).multiply(stand(p));
    const z = Math.max(p.D * (p.round ? 1 : 0), p.H); g.scale.setScalar(.355 / z * (p.shape === 'cup' ? .92 : p.round ? .88 : 1)); renderer.render(s, cam); const cv = document.createElement('canvas'); cv.width = 220; cv.height = 160; cv.getContext('2d').drawImage(canvas, 0, 0); thumbs[k] = cv; s.remove(g); m.geometry.dispose(); m.material.dispose();
    const b = document.createElement('button'); b.dataset.k = k; b.append(cv, Object.assign(document.createElement('span'), { textContent: q.name })); b.onclick = () => changeTo(k); $('prods').append(b);
  }
  size();
}
const signOf = k => { const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#253040'; g.fillRect(0, 0, 512, 256); g.drawImage(thumbs[k], 18, 48, 220, 160); g.fillStyle = PRODUCTS[k].color; g.fillRect(0, 0, 512, 22); g.fillStyle = '#fff'; g.font = '700 46px Inter,Arial,sans-serif'; g.textBaseline = 'middle'; PRODUCTS[k].name.split(' ').forEach((t, i, a) => g.fillText(t, 254, 138 + (i - (a.length - 1) / 2) * 56, 246)); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

/* ------------------------------------------------------------ watch one part from pellet to hand */
function watchOne() {
  if (swap) return;
  if (watch) return endWatch(); if (!cached.coolingValid) return start(); if (sim.mode === 'man') setMode('auto'); if (held) letGo(); if (focus) closeCard(); if (panel) openPanel(false); if (sim.doorTo) { sim.doorTo = 0; } if (document.pointerLockElement) document.exitPointerLock();
  sim.door = 0; ME.door(0); if (ME.isX) setX(false); sim.t = 0; sim.stage = 'CLOSING'; sim.released = false; sim.once = true; sim.run = true; sync(); watch = { t: 0, f: null };
  fly('melt'); focus.v = [[-.45, 1.92, 1.25], [-.98, 1.6, 0]]; span = [.95, -.78]; cutIt(0); document.body.classList.add('film'); if (sim.speed > 1) setSpeed(1);
}
/* take the front half of the mould and what stands before it out of the picture */
let gone = [];
function ghost(on) {
  gone.forEach(o => { o.visible = true; }); gone = []; if (!on) return;
  const G = ['mould-cav', 'platen-fix', 'guardframe', 'guard', 'hmi', 'nozzle', 'barrel', 'heater', 'robot']; ME.g.traverse(o => { if (o.isMesh && o.visible && (G.includes(o.userData.part) || (o.userData.part === 'cool' && o.parent === ME.R.g))) { o.visible = false; gone.push(o); } });
}
function film(dt) {
  const w = watch, v = focus && focus.v; if (!v) return endWatch(); w.t += dt; let p, t;
  if (!w.f) { const s = sim.stage; if (s === 'CLOSING' && w.shut) return closeCard(); if (s !== 'CLOSING' && !w.shut) { w.shut = true; cutIt(null); cutNow = null; ME.solid(null); under.forEach(([m, o]) => { m.opacity = o; }); ghost(true); }
    [p, t] = s === 'CLOSING' ? [[-.45, 1.92, 1.25], [-1.05, 1.6, 0]] : s === 'EJECTION' ? [[-.30, 1.86, 1.0], [-1.12, 1.55, 0]] : [[-.30, 1.80, .62], [-.97, 1.60, 0]]; }
  else { const o = w.f.m.position; t = [o.x, o.y + .02, o.z]; p = [o.x + .5, o.y + (o.z > .7 ? .5 : .35), o.z + .8]; if (w.f.st >= 1 && o.z > 1.25) return hold(w.f); if (w.t > 9) return hold(w.f); }
  const k = 1 - Math.exp(-dt * (w.f ? 5 : 2.2)); for (let i = 0; i < 3; i++) { v[0][i] += (p[i] - v[0][i]) * k; v[1][i] += (t[i] - v[1][i]) * k; }
}
function endWatch(keep) { if (!watch) return; watch = null; ghost(false); document.body.classList.remove('film'); if (!keep) closeCard(); }

function figs() {
  const id = $('card').dataset.id, row = ([a, b]) => `<div class="fg"><span>${a}</span><b>${b}</b></div>`;
  if (id === 'made') { if (!held || !held.f) return; const f = held.f, r = f.r, s = 1 - f.S, o = r.geo, mm = v => (v * 1000 * s).toFixed(2), a = o.type === 'cup' ? `Ø ${mm(2 * o.R)} × ${mm(o.H)} mm` : o.type === 'disc' ? `Ø ${mm(2 * o.R)} mm` : `${mm(o.L)} × ${mm(o.W)} mm`, w = f.shape === 'gear' ? 'Web' : o.type === 'cup' ? 'Wall' : 'Flat wall';
    $('cFigs').innerHTML = [...(f.fill < .995 ? [] : [[o.type === 'cup' ? 'Mean size once cold' : 'Size once cold', a]]), [w, (r.geo.h * 1000).toFixed(1) + ' mm'], ['Linear shrinkage', (f.S * 100).toFixed(2) + ' %'], ['Weight of the ' + w.toLowerCase(), (r.V * 1e6 * f.fill / r.mat.v25).toFixed(1) + ' g'], ['Left the mould at', f.T.toFixed(0) + ' °C'], ['Stress at the surface', (r.residual.surface / 1e6).toFixed(1) + ' MPa'], ['Stress in the middle', '+' + (r.residual.core / 1e6).toFixed(1) + ' MPa']].map(row).join('') + `<div class="src"><b>Calculated</b> from your settings. ${{ cup: 'The taper, rim and lettering are drawn', cap: 'The thread, grip and lettering are drawn', gear: 'Only the web is calculated: the teeth and the thicker hub are drawn, and a real hub cools slower', case: 'The rim, camera opening and lettering are drawn' }[f.shape] || 'The rim, ribs and lettering are drawn'}, at ${f.p.k.toFixed(1)}× real size.</div>`; return; }
  const p = INFO[id]; if (p) $('cFigs').innerHTML = [...(p.fig(cached) || []), ...(id === 'melt' || id === 'skin' ? [['Shown at', ME.R.p.k.toFixed(1) + '× real size']] : [])].map(row).join('') + '<div class="src"><b>Calculated</b> values. The shape of the part is schematic.</div>';
}
const step = d => { if (!focus) return; const i = ORDER.indexOf(focus.id); openCard(ORDER[(i + d + ORDER.length) % ORDER.length]); };
function closeCard() { const was = held; letGo(); if (watch) { watch = null; ghost(false); document.body.classList.remove('film'); } if (!focus && !was) return; const z = focus ? focus.z0 : null; focus = null; if (z === null) { if (cutTo !== null) cutIt(null); } else { span = [.95, -.78]; cutIt(z); } $('card').classList.remove('on'); document.body.classList.remove('focus', 'atpanel'); back(); }
/* hand the keyboard and mouse back to walking after a menu */
function back() { if (document.activeElement && document.activeElement !== canvas) document.activeElement.blur(); canvas.focus({ preventScroll: true }); mouse = null; edge = 0; if (everLocked) lock(); }
function openPanel(on) { if (swap && on) return; panel = on; $('panel').classList.toggle('on', on); document.body.classList.toggle('panel', on); if (on && document.pointerLockElement) document.exitPointerLock(); if (!on && atPanel()) canvas.focus({ preventScroll: true }); else if (!on && !focus) back(); }
function setX(on) { if (swap && on) return; if (on && cutTo !== null) { cutIt(null); cutNow = null; } ME.xray(on); $('xBtn').classList.toggle('on', on); }
let tt = 0; function toast(s) { $('toast').textContent = s; $('toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(() => $('toast').classList.remove('on'), 3600); }
function enter() { entered = true; $('intro').classList.add('gone'); document.body.classList.add('in'); canvas.focus({ preventScroll: true }); lock(); }

$('skipBtn').onclick = endSwap; $('backBtn').onclick = closeCard; $('menuBtn').onclick = () => { const m = document.body.classList.toggle('menu'); $('menuBtn').textContent = m ? 'Hide menu' : 'Menu (M)'; if (m && document.pointerLockElement) document.exitPointerLock(); }; if (touch) document.body.classList.add('menu', 'touch'); $('cClose').onclick = closeCard; $('cPrev').onclick = () => step(-1); $('cNext').onclick = () => step(1);
$('runBtn').onclick = start; $('pStart').onclick = start; $('panelBtn').onclick = () => openPanel(!panel); $('prodBtn').onclick = () => { openPanel(true); $('panel').scrollTop = 0; }; $('panelClose').onclick = () => openPanel(false);
$('xBtn').onclick = () => setX(!ME.isX); $('doorBtn').onclick = toggleDoor; $('partsBtn').onclick = () => openCard(focus ? focus.id : 'mould-core'); $('cutBtn').onclick = toggleCut; $('watchBtn').onclick = watchOne; $('cTake').onclick = takeOut;
$('lastBtn').onclick = () => { const f = [...free].reverse().find(x => x.no); f ? hold(f) : toast('No part yet. Press "Watch a part being made" or start the machine.'); };
$('cOpen').onclick = () => { if (held) { held.to = held.to > 0 ? 0 : .5; if (held.to) { held.aim = null; if (held.sel) pick(held.sel); held.aim = null; held.turn = held.open || .45; } $('cCut').value = held.to * 100; $('cOpen').textContent = held.to ? 'Close it' : 'Open it'; $('cOpen').classList.toggle('on', !held.to); } else cutIt(cutTo === null ? (span[0] + span[1]) / 2 : null); };
$('cCut').oninput = () => { const v = $('cCut').value / 100; if (held) { if (v && !held.to) { if (held.sel) pick(held.sel); held.aim = null; held.turn = held.open || .45; } held.to = held.cut = v; $('cOpen').textContent = v ? 'Close it' : 'Open it'; $('cOpen').classList.toggle('on', !v); } else { const z = span[0] + (span[1] - span[0]) * v; cutIt(v ? z : null); if (v) cutNow = z; } };
$('cNames').onclick = () => { names = !names; $('cNames').textContent = names ? 'Hide names' : 'Show names'; if (held && held.sel) pick(held.sel); }; $('mTemp').onclick = () => mode(0); $('mStress').onclick = () => mode(1); $('mPlain').onclick = () => mode(2);
$('mAuto').onclick = () => setMode('auto'); $('mMan').onclick = () => setMode('man'); for (const k of ['lvMould', 'lvScrew', 'lvPin']) $(k).oninput = lever;
$('belt').oninput = () => { sim.belt = +$('belt').value; $('beltV').textContent = sim.belt ? sim.belt + '×' : 'stopped'; }; $('mat').addEventListener('change', () => { const k = $('mat').value; $('mat').value = PEL.now.k; changePellets(k); });
document.querySelectorAll('#swatch button').forEach(b => { b.onclick = () => { color = new THREE.Color(b.dataset.c); document.querySelectorAll('#swatch button').forEach(x => x.classList.toggle('sel', x === b)); }; }); $('lookBtn').onclick = () => lock(true);
function setSpeed(v) { sim.speed = v; $('speed').value = v; $('spV').textContent = v + '×'; } $('speed').oninput = () => setSpeed(+$('speed').value); $('go').onclick = enter;
document.querySelectorAll('#bar button').forEach(b => b.addEventListener('click', () => { b.blur(); if (!focus && !panel) canvas.focus({ preventScroll: true }); }));

/* ------------------------------------------------------------ status text */
const SAY = {
  IDLE: () => 'Walk up to the control panel beside the yellow door and press the green START button.', CLOSING: () => 'The toggle straightens and locks the mould shut.',
  FILLING: r => `The screw pushes melt into the cavity. Pressure climbs to ${(r.p_gate / 1e6).toFixed(1)} MPa.`, PACKING: r => `${(r.p_hold / 1e6).toFixed(0)} MPa is held to make up for shrinkage.`,
  COOLING: r => r.limit === 'screw' && sim.f * r.t_rest + r.t_pack > r.t_cool ? 'Cold enough, but the mould waits: the screw is still loading the next shot.' : `The ${(r.geo.h * 1000).toFixed(1)} mm wall needs ${r.t_cool.toFixed(2)} s from the end of filling to reach ${r.T_eject} °C. The screw loads the next shot meanwhile.`, EJECTION: () => 'The mould opens. ' + making().eject
};
let hudT = -1;
function hud(r, Tn, now) {
  if (now - hudT < .12) return; hudT = now; $('stage').textContent = swap ? swapName() : guardOpen() ? 'GUARD OPEN' : sim.stage === 'IDLE' ? 'READY' : sim.stage + (sim.run || sim.mode === 'man' ? '' : ' (paused)'); $('stage').dataset.s = swap ? 'SWAP' : guardOpen() ? 'GUARD' : sim.stage;
  const say = swap ? swap.say : guardOpen() ? 'The machine cannot run until the door is closed.' : sim.mode === 'man' ? hint(r) : watch && watch.f ? 'Following your part along the conveyor.' : watch && watch.shut ? { FILLING: 'The front half of the mould is hidden here. Melt runs in from the centre, shown slowed down.', PACKING: SAY.PACKING(r), COOLING: `The heat leaves through the steel: ${sim.T.toFixed(0)} °C now, out at ${r.T_eject} °C.`, EJECTION: making().eject }[sim.stage] || SAY[sim.stage](r) : SAY[sim.stage](r); $('clock').textContent = say; $('mHint').textContent = say; const T = r.t_cycle; $('prog').style.width = (swap ? 100 * swap.done : sim.stage === 'IDLE' || sim.mode === 'man' ? 0 : 100 * sim.t / T) + '%'; $('hT0').textContent = r.T_mould + ' °C'; $('hT1').textContent = r.T_melt + ' °C';
  live.say = say; $('doorBtn').textContent = sim.doorTo ? 'Close guard' : 'Open guard';
  $('readout').innerHTML = [['Part temperature', Tn.toFixed(0), '°C'], ['Filling pressure', (r.p_gate / 1e6).toFixed(1), 'MPa'], ['Clamp force', r.F_clamp_t.toFixed(1), 't'], ['Cooling time', r.t_cool.toFixed(2), 's'], ['Cycle time', r.t_cycle.toFixed(2), 's'], ['Output', r.shotsPerHour.toFixed(0), '/h'], ['Shrinkage', (r.S_l * 100).toFixed(2), '%'], ['Filling time', r.t_fill.toFixed(2), 's'], ['Parts made', sim.made, '']].map(([a, b, c]) => `<div class="rd"><span>${a}</span><b>${b}<i>${c}</i></b></div>`).join('') + '<div class="src"><b>Calculated</b> by the solver. The machine and hall are a schematic model.</div>';
  const bad = r.flags.filter(f => f.level === 'bad' || f.level === 'warn'); $('alarm').innerHTML = bad.slice(0, 2).map(b => `<div class="al ${b.level}">${b.msg}</div>`).join(''); if (focus && $('card').classList.contains('on')) figs();
}

/* ------------------------------------------------------------ boot */
let floor = null, last = 0, slow = 0, frames = 0;
/* the crew, and the two machines behind yours, which run on their own */
let folk = null, clock = 0;

/* the mould trial: see thickness.js. It borrows the machine for one order at a time. */
let test = null;
const testHooks = {
  /* the trial ends if the machine is taken over by something else, or a setting is changed under it */
  mine: r => !swap && !watch && sim.mode === 'auto' && solve() === r,
  get: () => num('h', .5, 6), cut: () => cutTo !== null,
  inside() { if (ME.isX) setX(false); const on = cutTo === null, z = focus.z0; fly('test'); focus.z0 = z; if (on) focus.v = VIEW.testIn; cutIt(on ? 0 : null); }, clock: () => ({ t: sim.t, shots: sim.shots, run: sim.run, out: sim.released }),
  setting(v) { const s = String(+v.toFixed(1)); if (+$('h').value !== +s) $('h').value = s; return solve(); },
  rest: () => IDS.filter(i => i !== 'h').map(i => $(i).value).join('|'), leave() { sim.left = 0; if (sim.run) sim.once = true; },
  facts: () => { const r = cached; return `${r.mat.name.replace(/ \(.*/, '').toLowerCase()}, melt ${r.T_melt} °C, mould ${r.T_mould} °C, hold ${(r.p_hold / 1e6).toFixed(0)} MPa`; },
  warn: r => !r.coolingValid ? 'The part never cools to its demoulding temperature with these settings.' : shortOf(r) < 1 ? `Too thin: the melt freezes when the mould is only ${(shortOf(r) * 100).toFixed(0)} % full.` : flashOf(r) ? 'The clamp cannot hold the mould shut: plastic squeezes out as flash.' : '',
  begin(n) {
    if (estop) { toast('Release the emergency stop first.'); return false; } if (swap || !cached.coolingValid) return false; if (sim.mode === 'man') setMode('auto');
    sim.doorTo = sim.door = 0; ME.door(0); setSpeed(1); sim.t = 0; sim.stage = 'CLOSING'; sim.released = false; sim.once = false; sim.left = n; sim.run = true; sync(); return true;
  },
  stop() { sim.run = sim.once = false; sim.left = 0; sim.t = 0; sim.stage = 'IDLE'; sim.released = false; sync(); },
  view(on) {
    if (on) { if (sim.run && !test.live) sim.once = true; if (held || focus || watch) closeCard(); if (panel) openPanel(false); if (document.pointerLockElement) document.exitPointerLock(); span = [.95, -.78]; fly('test'); }
    else if (focus && focus.id === 'test') { const z = cutTo; focus = null; if (z !== null) cutIt(null); back(); }
  }
};
function around(dt) {
  if (!entered) return; clock += dt; if (folk) folk.tick(dt, me);
  if (folk && folk.g.visible) ME.others.forEach((o, i) => { const t = (clock + i * 6.5) % 15, s = o.st ||= { open: 1, eject: 0, fill: 1, screwX: .22, turn: 0, showPart: false };
    s.open = t < 2 ? 1 - ease(t / 2) : t < 10.5 ? 0 : t < 12.5 ? ease((t - 10.5) / 2) : 1; s.eject = t < 13 ? 0 : t < 13.6 ? ease((t - 13) / .6) : 1 - ease((t - 13.6) / 1.4); s.showPart = t > 3 && t < 13.5; s.screwX = t < 2 ? .22 : t < 3.2 ? .22 - .17 * (t - 2) / 1.2 : t < 6 ? .05 : Math.min(.22, .05 + .17 * (t - 6) / 3); if (t > 6 && t < 9) s.turn -= dt * 9; pose(o.R, s); });
}
function showFolk(on) { if (!folk) return; folk.g.visible = on; $('folkBtn').textContent = on ? 'Hide people' : 'Show people'; }
/* an order runs on real seconds: if the picture stutters, or the tab was in the background, the machine catches up */
function onTime(r, s) { let Tn, left = Math.min(s, 3600); do { const d = Math.min(.05, left); Tn = drive(r, d); left -= d; } while (left > 1e-6); return Tn; }
function frame(ts, once) {
  const raw = last ? (ts - last) / 1000 : 0, dt = Math.min(.09, raw); last = ts; const now = ts / 1000, r = solve();
  if (entered && !focus && !panel && !held) walk(dt); const Tn = test && test.live ? onTime(r, raw) : drive(r, dt); if (test && test.on && (held || panel || swap || watch || !focus || focus.id !== 'test')) test.close(true); moveCut(dt); if (!swap) PEL.set($('mat').value, color); PEL.tick(cutNow !== null && cutNow < .34); place(dt); around(dt); if (test) test.tick(); hover(); if (CT) { const open = !focus || focus.id === 'hmi'; CT.show(open && !watch && !held, ME.cutZ === null && !watch); CT.tick(dt); } screen(r, Tn, now); hud(r, Tn, now);
  camera.updateMatrixWorld(); floor.update(renderer, scene, camera); renderer.render(scene, camera);
  if (!once) { frames++; slow += raw; if (frames === 50) { const a = slow / 50; if (a > .034 && ratio > .7) { ratio = Math.max(.7, ratio * .78); size(); } else if (a > .034 && floor.on) { floor.on = false; floor.u.kR.value = 0; } else if (a > .045 && folk && folk.g.visible) showFolk(false); frames = 0; slow = 0; } requestAnimationFrame(frame); }
}
async function boot() {
  size(); const [T, db] = await Promise.all([loadTextures(f => { $('load').style.width = f * 100 + '%'; }), fetch('data/materials.json').then(x => x.json())]);
  DB = db; for (const [k, v] of Object.entries(db.materials)) $('mat').add(new Option(v.name, k)); $('mat').value = 'PP'; $('Te').value = db.materials.PP.T_eject; solve();
  const hall = buildHall(T); scene.add(hall); floor = new Floor(T, !touch); 
  /* the hall lights the machines: capture it from where the machine stands */
  const es = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer); es.add(hall); const fl = new THREE.Mesh(floor.mesh.geometry, new THREE.MeshBasicMaterial({ map: T.floor })); es.add(fl);
  const grp = new THREE.Group(); grp.add(hall, fl); grp.position.set(0, -1.7, -2.5); es.add(grp); const env = pm.fromScene(es, 0, .1, 60).texture; scene.add(hall); scene.environment = env;
  scene.add(floor.mesh); const props = buildProps(T, scene); ME = buildMachines(T, renderer, scene); build(cached); portraits(); TOOLS = buildTooling(ME.M, scene, KEYS, Object.fromEntries(KEYS.map(k => [k, signOf(k)])), props.blob); fitted(); { let hp = null; ME.R.g.traverse(o => { if (o.isInstancedMesh && o.userData.part === 'hopper') hp = o; }); PEL = buildPellets(scene, hp, Object.fromEntries(Object.entries(DB.materials).map(([k, v]) => [k, v.name])), props.blob); PEL.set($('mat').value, color); BLOCKERS.push({ x0: BOX.x - .48, x1: BOX.x + .48, z0: BOX.z - .48, z1: BOX.z + .48 }); } tp = new Touch(ME.screen.cv, ME.screen.tex, A); CT = buildControls(ME, scene, props.blob, A);
  for (const z of [0, -8.5, -17]) { const l = [props.blob(-.7, z, 6.3, 1.75, .95), props.blob(2.4, z, 2.7, 1.75, .8)]; props.blob(-.98, z + 1.4, .9, 1.4, .5); if (!z) under = l.map(m => [m.material, m.material.opacity]); }
  crateBox = new THREE.Mesh(crateGeo(.6, .3, .42), props.crateMat); crateBox.position.set(Xp, .004, 2.13); crateBox.castShadow = crateBox.receiveShadow = true; crateBox.n = 0; scene.add(crateBox); props.blob(Xp, 2.13, .7, .5, .8);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xc9c5bd, .55)); const sun = new THREE.DirectionalLight(0xfff3e0, 1.15); sun.position.set(-7, 11, 7.5); sun.target.position.set(0, 0, -1); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 7, bottom: -7, near: 1, far: 30 }); sun.shadow.bias = -.0004; sun.shadow.normalBias = .02; sun.shadow.radius = 5; scene.add(sun, sun.target);
  setX(false); sync(); ME.solid(0); camera.position.set(0, 1.7, 3); camera.updateMatrixWorld(); renderer.compile(scene, camera); ME.solid(null);
  const h = new URLSearchParams(location.hash.slice(1)).get('part'); if (h && VIEW[h]) $('go').addEventListener('click', () => setTimeout(() => openCard(h), 60)); $('go').disabled = false; $('go').textContent = 'Walk in'; $('intro').classList.add('ready');
  test = thicknessTest(testHooks);
  if (Q.has('test')) { window.T = { get test() { return test; }, sim, me, st, ME, frame, enter, openCard, closeCard, start, toggleDoor, openPanel, setX, camera, renderer, solve, scene, free, step: (n, d = 33) => { for (let i = 0; i < n; i++) frame(last + d, true); }, man, setMode, lever, changeTo, changePellets, get PEL() { return PEL; }, endSwap, get swap() { return swap; }, get TOOLS() { return TOOLS; }, A, get CT() { return CT; }, get tp() { return tp; }, stepUp, act, get hovZ() { return hovZ; }, watchOne, hold, takeOut, toggleCut, cutIt, mode, pick, get held() { return held; }, get watch() { return watch; }, get cutNow() { return cutNow; }, get focus() { return focus; }, get hov() { return hov; }, get locked() { return locked; }, get edge() { return edge; }, setMouse: (x, y) => { mouse = { x, y }; }, get folk() { return folk; } }; frame(16, true); window.ready = 1; }
  else requestAnimationFrame(frame);
  /* people come in once the hall is ready; without them everything else works the same */
  import('./people.js').then(m => m.crew(scene, T, ME.others)).then(f => { folk = f; $('folkBtn').hidden = false; $('folkBtn').onclick = () => showFolk(!f.g.visible); if (window.T) window.T.crewReady = 1; }).catch(e => console.warn('people not loaded', e));
}
boot().catch(e => { console.error(e); $('go').textContent = 'Could not load'; $('err').textContent = String(e.message || e); });
