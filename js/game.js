/* game.js - first person: you walk into the hall, look at the machine,
   inspect any part of it, and run the cycle. Everything the machine does
   comes from physics.js; nothing here invents a number. */

import * as THREE from 'three';
import * as P from './physics.js';
import { PART_BY_ID } from './animation.js';
import { buildHall, buildMachine, BLOCKERS } from './world.js';

const $ = id => document.getElementById(id);

/* ------------------------------------------------------------- the world */
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xd3dce6);
scene.fog = new THREE.Fog(0xd3dce6, 30, 62);

const camera = new THREE.PerspectiveCamera(72, 1, 0.1, 120);
const renderer = new THREE.WebGLRenderer({ antialias: true, canvas: $('view') });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

scene.add(new THREE.HemisphereLight(0xe6f0ff, 0x8d949c, 1.55));
const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
sun.position.set(-9, 12, -7);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -12; sun.shadow.camera.right = 12;
sun.shadow.camera.top = 12;   sun.shadow.camera.bottom = -12;
sun.shadow.bias = -0.0006;
scene.add(sun);
scene.add(new THREE.PointLight(0xffd9a8, 18, 14, 2).translateY(4).translateX(4));

buildHall(scene, null);
const MC = buildMachine(scene);

/* ------------------------------------------------------------ the player */
const EYE = 1.68;
/* you come in from the aisle, already looking at the machine */
const player = { pos: new THREE.Vector3(5.8, EYE, 4.8), yaw: 0.88, pitch: -0.02, vel: new THREE.Vector3() };
const keys = new Set();
let locked = false, dragging = false, lx = 0, ly = 0;

const canvas = $('view');
canvas.addEventListener('click', () => {
  if (cardOpen) return;
  if (canvas.requestPointerLock) canvas.requestPointerLock();
});
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  $('hint').classList.toggle('on', !locked);
});
document.addEventListener('mousemove', e => {
  if (locked) { look(e.movementX, e.movementY); return; }
  if (dragging) { look(e.clientX - lx, e.clientY - ly); lx = e.clientX; ly = e.clientY; }
});
canvas.addEventListener('mousedown', e => { if (!locked) { dragging = true; lx = e.clientX; ly = e.clientY; } });
window.addEventListener('mouseup', () => { dragging = false; });

function look(dx, dy) {
  player.yaw   -= dx * 0.0024;
  player.pitch  = Math.max(-1.2, Math.min(1.2, player.pitch - dy * 0.0024));
}

addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (k === 'e') { toggleInspect(); e.preventDefault(); return; }
  if (k === 'tab') { togglePanel(); e.preventDefault(); return; }
  if (k === 'escape') { closeCard(); return; }
  keys.add(k);
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));

/* touch: left half walks, right half looks */
let tLook = null, tMove = null;
canvas.addEventListener('touchstart', e => {
  for (const t of e.changedTouches) {
    if (t.clientX < innerWidth / 2 && tMove === null) tMove = { id: t.identifier, x: t.clientX, y: t.clientY, dx: 0, dy: 0 };
    else if (tLook === null) tLook = { id: t.identifier, x: t.clientX, y: t.clientY };
  }
}, { passive: true });
canvas.addEventListener('touchmove', e => {
  for (const t of e.changedTouches) {
    if (tMove && t.identifier === tMove.id) { tMove.dx = t.clientX - tMove.x; tMove.dy = t.clientY - tMove.y; }
    else if (tLook && t.identifier === tLook.id) { look(t.clientX - tLook.x, t.clientY - tLook.y); tLook.x = t.clientX; tLook.y = t.clientY; }
  }
  if (e.cancelable) e.preventDefault();
}, { passive: false });
canvas.addEventListener('touchend', e => {
  for (const t of e.changedTouches) {
    if (tMove && t.identifier === tMove.id) tMove = null;
    if (tLook && t.identifier === tLook.id) tLook = null;
  }
}, { passive: true });

function blocked(x, z) {
  for (const b of BLOCKERS)
    if (Math.abs(x - b.x) < b.w / 2 + 0.34 && Math.abs(z - b.z) < b.d / 2 + 0.34) return true;
  return Math.abs(x) > 16.2 || Math.abs(z) > 10.2;
}

function movePlayer(dt) {
  let f = 0, s = 0;
  if (keys.has('w') || keys.has('arrowup'))    f += 1;
  if (keys.has('s') || keys.has('arrowdown'))  f -= 1;
  if (keys.has('a') || keys.has('arrowleft'))  s -= 1;
  if (keys.has('d') || keys.has('arrowright')) s += 1;
  if (tMove) { f += Math.max(-1, Math.min(1, -tMove.dy / 60)); s += Math.max(-1, Math.min(1, tMove.dx / 60)); }
  const run = keys.has('shift') ? 1.9 : 1;
  const speed = 2.9 * run;
  const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
  const vx = (-sin * f + cos * s) * speed;
  const vz = (-cos * f - sin * s) * speed;
  const nx = player.pos.x + vx * dt, nz = player.pos.z + vz * dt;
  if (!blocked(nx, player.pos.z)) player.pos.x = nx;
  if (!blocked(player.pos.x, nz)) player.pos.z = nz;
  /* a little head bob while walking, so it feels like feet on concrete */
  const moving = Math.hypot(vx, vz) > 0.1;
  bob = moving ? bob + dt * 9 * run : 0;
  player.pos.y = EYE + (moving ? Math.sin(bob) * 0.028 : 0);
}
let bob = 0;

/* ------------------------------------------------------- looking at parts */
const ray = new THREE.Raycaster();
ray.far = 9.0;
let hovered = null, hoveredMesh = null, cardOpen = false;
const HI = new THREE.Color(0x6fe4ff);
const originalEmissive = new Map();

function updateHover() {
  ray.setFromCamera({ x: 0, y: 0 }, camera);
  const hits = ray.intersectObjects(MC.group.children, false);
  let id = null, mesh = null;
  for (const h of hits) {
    const p = h.object.userData.part;
    if (p && PART_BY_ID[p]) { id = p; mesh = h.object; break; }
  }
  if (id === hovered) return;
  if (hoveredMesh && originalEmissive.has(hoveredMesh)) {
    hoveredMesh.material.emissive.copy(originalEmissive.get(hoveredMesh));
    originalEmissive.delete(hoveredMesh);
  }
  hovered = id; hoveredMesh = mesh;
  if (mesh && mesh.material.emissive && hovered !== 'melt') {
    originalEmissive.set(mesh, mesh.material.emissive.clone());
    mesh.material.emissive.copy(HI).multiplyScalar(0.33);
  }
  $('look').textContent = id ? PART_BY_ID[id].name : '';
  $('prompt').classList.toggle('on', !!id && !cardOpen);
}

function toggleInspect() {
  if (cardOpen) { closeCard(); return; }
  if (!hovered) return;
  openCard(hovered);
}

function openCard(id) {
  const p = PART_BY_ID[id];
  if (!p) return;
  cardOpen = true;
  if (document.pointerLockElement) document.exitPointerLock();
  const r = solve();
  $('cGroup').textContent = p.group;
  $('cName').textContent = p.name;
  $('cWhat').textContent = p.what;
  const ph = $('cPhoto');
  if (p.photo) { ph.onerror = () => { ph.hidden = true; }; ph.onload = () => { ph.hidden = false; }; ph.src = p.photo; }
  else ph.hidden = true;
  $('cFigs').innerHTML = (p.fig(r) || []).map(([k, v]) =>
    `<div class="fg"><span>${k}</span><b>${v}</b></div>`).join('');
  $('card').classList.add('on');
  $('prompt').classList.remove('on');
}
function closeCard() {
  cardOpen = false;
  $('card').classList.remove('on');
}
$('cClose').onclick = closeCard;

/* ----------------------------------------------------------- the machine */
let DB = null, tCycle = 0, running = true;

function inputs() {
  const mat = DB.materials[$('mat').value];
  return {
    key: $('mat').value, mat,
    geo: { type: 'strip', L: +$('L').value / 1000, W: +$('W').value / 1000, h: +$('h').value / 1000 },
    T_melt: +$('Tm').value, T_mould: +$('Tw').value,
    t_fill: +$('tf').value, p_hold: +$('ph').value * 1e6, t_pack: +$('tp').value,
    t_close: 1, t_eject: 1, n_cav: +$('ncav').value, Cf: 1,
    machine: { tonnage: +$('ton').value }
  };
}
let cached = null, cachedKey = '';
function solve() {
  const k = ['mat','L','W','h','Tm','Tw','tf','ph','tp','ncav','ton'].map(i => $(i).value).join('|');
  if (k !== cachedKey) { cached = P.solve(inputs()); cachedKey = k; }
  return cached;
}

function stageOf(r, t) {
  const tot = r.t_fill + r.t_pack + r.t_cool + r.t_eject;
  t = ((t % tot) + tot) % tot;
  if (t <= r.t_fill) return { n: 'FILLING', f: t / r.t_fill, t, tot };
  if (t <= r.t_fill + r.t_pack) return { n: 'PACKING', f: (t - r.t_fill) / r.t_pack, t, tot };
  if (t <= r.t_fill + r.t_pack + r.t_cool) return { n: 'COOLING', f: (t - r.t_fill - r.t_pack) / r.t_cool, t, tot };
  return { n: 'EJECTION', f: (t - r.t_fill - r.t_pack - r.t_cool) / r.t_eject, t, tot };
}

let shots = 0, lastStage = '';
function driveMachine(r, st) {
  const open = st.n === 'EJECTION' ? Math.sin(Math.min(1, st.f * 1.3) * Math.PI / 2) * 0.85 : 0;
  MC.movingPl.position.x = -1.95 - open;
  MC.mouldMov.position.x = -1.55 - open;
  for (const p of MC.pins) p.position.x = -1.85 - open + (st.n === 'EJECTION' ? Math.max(0, st.f - 0.5) * 0.5 : 0);

  /* the part: colour is the calculated mean temperature */
  const Tn = (st.n === 'FILLING' || st.n === 'PACKING')
    ? r.T_melt : r.meanTempAt(Math.max(0, st.t - r.t_fill - r.t_pack));
  const f = Math.max(0, Math.min(1, (Tn - r.T_mould) / Math.max(r.T_melt - r.T_mould, 1)));
  const m = MC.partMesh.material;
  m.color.setRGB(0.24 + 0.76 * f, 0.45 - 0.12 * f, 0.78 - 0.62 * f);
  m.emissive.setRGB(f * 0.95, f * 0.34, 0.02);
  m.emissiveIntensity = 0.25 + 1.0 * f;
  const grow = st.n === 'FILLING' ? Math.max(0.05, st.f) : 1;
  MC.partMesh.scale.set(1, grow, 1);
  MC.partMesh.position.y = MC.AX - 0.31 * (1 - grow);
  MC.partMesh.visible = !(st.n === 'EJECTION' && st.f > 0.72);
  MC.partMesh.position.x = -1.25 - open * 0.5;

  /* hot barrel while melt is being pushed */
  const feeding = st.n === 'FILLING' || st.n === 'PACKING';
  MC.nozzle.material.emissive.setRGB(feeding ? 0.55 : 0, feeding ? 0.2 : 0, 0);

  if (st.n === 'EJECTION' && lastStage !== 'EJECTION') shots++;
  lastStage = st.n;
  return Tn;
}

/* --------------------------------------------------------------- the HUD */
function hud(r, st, Tn) {
  $('stage').textContent = st.n;
  $('clock').textContent = `t = ${st.t.toFixed(2)} s  ·  part ${Tn.toFixed(0)} °C  ·  shot ${shots}`;
  $('readout').innerHTML = [
    ['Peak pressure', (r.p_gate / 1e6).toFixed(1), 'MPa'],
    ['Clamp force', r.F_clamp_t.toFixed(1), 't'],
    ['Cooling time', r.t_cool.toFixed(2), 's'],
    ['Cycle time', r.t_cycle.toFixed(2), 's'],
    ['Output', r.shotsPerHour.toFixed(0), '/h'],
    ['Shrinkage', (r.S_l * 100).toFixed(2), '%']
  ].map(([k, v, u]) => `<div class="rd"><span>${k}</span><b>${v}<i>${u}</i></b></div>`).join('');
  const bad = r.flags.filter(f => f.level !== 'ok');
  $('alarm').innerHTML = bad.length
    ? `<div class="al ${bad[0].level}">${bad[0].msg}</div>` : '';
}

/* ------------------------------------------------------- parameter panel */
function togglePanel() { $('panel').classList.toggle('on'); }
$('panelBtn').onclick = togglePanel;
$('panelClose').onclick = togglePanel;
$('runBtn').onclick = () => {
  running = !running;
  $('runBtn').textContent = running ? '⏸ Stop the machine' : '▶ Start the machine';
  $('runBtn').classList.toggle('on', running);
};

/* ------------------------------------------------------------- main loop */
let last = 0;
function frame(ts) {
  const dt = Math.min(0.05, last ? (ts - last) / 1000 : 0);
  last = ts;

  const w = innerWidth, h = innerHeight;
  if (renderer.domElement.width !== Math.floor(w * renderer.getPixelRatio())) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }

  if (!cardOpen) movePlayer(dt);
  camera.position.copy(player.pos);
  camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');

  const r = solve();
  if (running) tCycle += dt;
  const st = stageOf(r, tCycle);
  const Tn = driveMachine(r, st);
  updateHover();
  hud(r, st, Tn);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

/* ------------------------------------------------------------------ boot */
fetch('data/materials.json').then(x => x.json()).then(db => {
  DB = db;
  const sel = $('mat');
  Object.entries(db.materials).forEach(([k, v]) => sel.add(new Option(v.name, k)));
  sel.value = 'PP';
  for (const id of ['mat','L','W','h','Tm','Tw','tf','ph','tp','ncav','ton'])
    $(id).addEventListener('input', () => {
      $('hV').textContent = (+$('h').value).toFixed(2) + ' mm';
      $('TmV').textContent = $('Tm').value + ' °C';
      $('TwV').textContent = $('Tw').value + ' °C';
      $('tfV').textContent = (+$('tf').value).toFixed(2) + ' s';
      $('phV').textContent = $('ph').value + ' MPa';
      $('tpV').textContent = (+$('tp').value).toFixed(1) + ' s';
      $('tonV').textContent = $('ton').value + ' t';
    });
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  requestAnimationFrame(frame);
});
