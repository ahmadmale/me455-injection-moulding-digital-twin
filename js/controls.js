/* controls.js - the buttons you can really press.

   The touchscreen and push buttons on the machine's control panel, a service post in
   front of the machine, an inspection stand beside the conveyor and the switch on the
   conveyor. Nothing here knows any physics: a press calls one of the actions that
   game.js hands over, and lamps and screen show the state that game.js reports. */

import * as THREE from 'three';
import { rbox, cyl, merge } from './machine.js';
import { PRODUCTS, KEYS } from './catalog.js';
import { eqImage, EQ } from './equations.js';

const F = 'Inter,Arial,sans-serif';
const std = (color, metalness, roughness) => new THREE.MeshStandardMaterial({ color, metalness, roughness });
export const POSTS = { service: { x: 1.42, z: 1.95 }, check: { x: -2.5, z: 2.2 } };

/* a printed plate: w x h metres, 2000 px to the metre, drawn by paint(g) in metres from its middle */
function plate(w, h, paint, back = '#2b3038') {
  const c = document.createElement('canvas'), s = 2000; c.width = w * s; c.height = h * s; const g = c.getContext('2d'), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const draw = () => { g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = back; g.fillRect(0, 0, c.width, c.height); g.setTransform(1, 0, 0, 1, c.width / 2, c.height / 2); g.textAlign = 'center'; g.textBaseline = 'middle';
    paint({ g, text: (x, y, str, px = 15, col = '#f2f5f8', wt = 700) => { g.fillStyle = col; g.font = `${wt} ${px * 2}px ${F}`; g.fillText(str, x * s, -y * s); }, disc: (x, y, r, col) => { g.fillStyle = col; g.beginPath(); g.arc(x * s, -y * s, r * s, 0, 7); g.fill(); }, box: (x, y, bw, bh, col) => { g.fillStyle = col; g.fillRect((x - bw / 2) * s, (-y - bh / 2) * s, bw * s, bh * s); } }); t.needsUpdate = true; };
  draw(); const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: .55, metalness: .1 })); m.receiveShadow = true; m.redraw = draw; return m;
}

export function buildControls(ME, scene, blob, A) {
  const hits = [], btns = [], ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), collar = std(0xd6dade, 1, .22), dark = std(0x2b3038, .4, .5), light = std(0xc9cdd1, .3, .45);
  const add = (g, l, m) => { const q = new THREE.Mesh(Array.isArray(l) ? merge(l) : l, m); q.castShadow = q.receiveShadow = true; g.add(q); return q; };
  /* a push button that faces +z of its group */
  const button = (g, x, y, r, color, o) => {
    const b = new THREE.Group(); b.position.set(x, y, 0); g.add(b); add(b, cyl('z', r * 1.25, 0, .006, 0, 0, 32), collar);
    const cap = new THREE.Group(); b.add(cap); const m = new THREE.MeshStandardMaterial({ color, roughness: .32, emissive: color, emissiveIntensity: .05 });
    if (o.kind === 'mushroom') { add(cap, [cyl('z', r * .62, .004, .022, 0, 0, 28), cyl('z', r * 1.35, .020, .034, 0, 0, 36, r * 1.1)], m); }
    else if (o.kind === 'knob') { add(cap, cyl('z', r, .004, .014, 0, 0, 32), m); add(cap, rbox(-r * .24, r * .24, -r * .95, r * .95, .012, .026, .003), std(0xf2f4f6, .1, .4)); }
    else add(cap, cyl('z', r, .004, .015, 0, 0, 32, r * .93), m);
    const h = new THREE.Mesh(new THREE.BoxGeometry(r * 3.1, r * 3.1, .06), ghost); h.position.z = .02; b.add(h); const q = { ...o, cap, mat: m, down: 0, turn: 0, group: g }; h.userData = { part: 'btn', b: q }; hits.push(h); btns.push(q); return q;
  };

  /* ---- on the machine: screen and push buttons ---- */
  const hmi = new THREE.Group(); hmi.position.set(.01, 1.432, .9305); ME.g.add(hmi); const { screen } = ME;
  screen.mesh.geometry.dispose(); screen.mesh.geometry = new THREE.PlaneGeometry(.362, .430); screen.mesh.position.set(.01, 1.800, .9362); screen.cv.width = 880; screen.cv.height = 1046; screen.mesh.userData.part = 'screen';
  add(hmi, rbox(-.187, .187, .146, .590, 0, .0045, .002), dark); hits.push(screen.mesh);
  const pl = plate(.366, .272, ({ text, disc, box }) => {
    text(-.118, .020, 'START', 15); text(-.012, .020, 'STOP', 15); text(.112, .020, 'GUARD DOOR', 13);
    text(-.112, -.022, 'AUTO', 12, '#c8d0d9'); text(-.044, -.022, 'HAND', 12, '#c8d0d9'); disc(.095, -.078, .050, '#f2b90c'); text(.095, -.123, 'EMERGENCY STOP', 9.5, '#1c1500', 800); box(-.02, .0, .001, .001, '#2b3038');
  }); pl.position.z = .003; hmi.add(pl);
  const front = new THREE.Group(); front.position.z = .0035; hmi.add(front);
  button(front, -.118, .074, .026, 0x1fa352, { name: 'Start the machine', act: A.start, lit: s => s.run }); button(front, -.012, .074, .026, 0xc8281e, { name: 'Stop the machine', act: A.stop, lit: s => !s.run && s.stage !== 'IDLE' });
  button(front, .112, .074, .024, 0x1f62c4, { name: s => s.guard ? 'Close the guard door' : 'Open the guard door', act: A.door, lit: s => s.guard });
  button(front, -.078, -.074, .024, 0x3a414b, { kind: 'knob', name: s => s.mode === 'man' ? 'Switch to automatic' : 'Switch to driving by hand', act: A.mode, turnTo: s => s.mode === 'man' ? -.75 : .75 });
  button(front, .095, -.078, .026, 0xd3221a, { kind: 'mushroom', name: s => s.estop ? 'Release the emergency stop' : 'Emergency stop', act: A.estop, hold: s => s.estop, lit: s => s.estop });

  /* ---- signal tower: what every shop floor looks at first ---- */
  { const g = new THREE.Group(), down = new THREE.Raycaster(new THREE.Vector3(-2.35, 4, .45), new THREE.Vector3(0, -1, 0)); ME.g.updateMatrixWorld(true); const top = down.intersectObject(ME.X.cover, false)[0]; g.position.set(-2.35, top ? top.point.y : 2.05, .45); ME.g.add(g); g.traverse(o => { o.raycast = () => {}; });
    add(g, [cyl('y', .045, 0, .014, 0, 0, 32), cyl('y', .011, .01, .15, 0, 0, 20), cyl('y', .034, .15, .166, 0, 0, 32), cyl('y', .034, .394, .408, 0, 0, 32), ...[.236, .315].map(y => cyl('y', .0335, y, y + .006, 0, 0, 32))], light);
    [[0x1fae54, s => s.run], [0xf59a0b, s => !s.guard && !s.estop && (s.swap || (!s.run && s.stage !== 'IDLE') || s.mode === 'man')], [0xe0241b, s => s.guard || s.estop]].forEach(([c, lit], i) => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: .25, emissive: c, emissiveIntensity: .05 }); add(g, cyl('y', .031, .166 + i * .079, .240 + i * .079, 0, 0, 36), m); btns.push({ cap: new THREE.Group(), mat: m, lit, down: 0, glow: 1.5 }); }); }

  /* ---- a post with a sloping desk ---- */
  const posts = [], post = (x, z, w, h, title, paint) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g); posts.push(g); add(g, [rbox(-.17, .17, 0, .016, -.14, .14, .006), rbox(-.045, -.012, .016, .97, -.04, .04, .004), rbox(.012, .045, .016, .97, -.04, .04, .004), rbox(-.075, .075, .016, .03, -.075, .075, .004)], light); add(g, [rbox(-.013, .013, .016, .965, -.034, .034, 0)], dark);
    add(g, [-.135, .135].flatMap(a => [-.105, .105].map(b => cyl('y', .013, .016, .026, a, b, 6))), collar);                       /* bolted to the floor */
    { const e = z - .97, pts = [[0, .90, -.05], [0, .55, -.075], [0, .10, -.09], [0, .022, -.17], [.03, .018, -e * .55], [-.02, .018, -e]].map(p => new THREE.Vector3(...p)); add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, .012, 10), dark); add(g, rbox(-.075, .075, 0, .03, -e + .14, -.20, .012), std(0xe9b60f, .05, .7)); add(g, [-.05, .05].map(q => rbox(q - .006, q + .006, .0295, .0312, -e + .15, -.21, 0)), dark); }      /* cable, under a ramp so that nobody trips */
    const d = new THREE.Group(); d.position.set(0, 1.02, .02); d.rotation.x = -.62; g.add(d); add(d, rbox(-w / 2 - .012, w / 2 + .012, -h / 2 - .012, h / 2 + .012, -.075, -.002, .012), light);
    add(d, [-1, 1].flatMap(a => [-1, 1].map(b => cyl('z', .0055, 0, .003, a * (w / 2 - .011), b * (h / 2 - .011) - (b > 0 ? .040 : 0), 12))), collar);
    const p = plate(w, h, k => { k.box(0, h / 2 - .021, w, .042, '#f2b90c'); k.text(0, h / 2 - .022, title, 16, '#1c1500', 800); paint(k); }); d.add(p); blob(x, z, .5, .42, .6); return d;
  };
  const sv = post(POSTS.service.x, POSTS.service.z, .50, .34, 'SERVICE POST', ({ text }) => {
    text(-.165, .008, 'START', 15); text(-.055, .008, 'STOP', 15); text(.125, .008, 'WATCH A PART', 13.5); text(-.12, -.140, 'CUT OPEN', 15); text(.12, -.140, 'X-RAY', 15);
  });
  button(sv, -.165, .060, .027, 0x1fa352, { name: 'Start the machine', act: A.start, lit: s => s.run }); button(sv, -.055, .060, .027, 0xc8281e, { name: 'Stop the machine', act: A.stop, lit: s => !s.run && s.stage !== 'IDLE' });
  button(sv, .125, .060, .027, 0xf0f2f4, { name: 'Watch a part being made', act: A.watch, lit: s => s.watch }); button(sv, -.12, -.084, .030, 0xe07a16, { name: s => s.cut ? 'Close the machine up' : 'Cut the machine open', act: A.cut, lit: s => s.cut }); button(sv, .12, -.084, .030, 0x2a78d6, { name: s => s.x ? 'Covers back to normal' : 'See through the covers', act: A.xray, lit: s => s.x });
  const ck = post(POSTS.check.x, POSTS.check.z, .50, .34, 'INSPECTION', ({ text, box }) => { text(-.125, -.095, 'CHECK', 15); text(-.125, -.120, 'THE LAST PART', 13); box(.125, -.022, .170, .222, '#1d2127'); });
  button(ck, -.125, -.005, .040, 0x1fa352, { name: 'Check the last part', act: A.last, lit: s => s.made > 0 });
  { /* ring lamp with a magnifier on a jointed arm */
    const g = new THREE.Group(); ck.add(g); add(g, [cyl('z', .020, 0, .045, -.232, .120, 24)], dark); const tube = (a, b) => new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(...a), new THREE.Vector3(...b)), 1, .0075, 12);
    add(g, [tube([-.232, .120, .04], [-.30, .20, .26]), tube([-.30, .20, .26], [-.215, .20, .33]), new THREE.SphereGeometry(.014, 16, 12).translate(-.30, .20, .26), new THREE.SphereGeometry(.014, 16, 12).translate(-.215, .20, .33)], light);
    const r = new THREE.Group(); r.position.set(-.175, .150, .30); r.rotation.x = -.25; g.add(r); add(r, new THREE.TorusGeometry(.055, .012, 14, 48), std(0xf1f2f0, .05, .4)); const led = add(r, new THREE.TorusGeometry(.053, .006, 10, 48).translate(0, 0, -.008), new THREE.MeshBasicMaterial({ color: 0xffffff })); led.castShadow = false;
    const gl = add(r, new THREE.CircleGeometry(.046, 40), new THREE.MeshPhysicalMaterial({ color: 0xe8f4ff, transparent: true, opacity: .16, roughness: 0, metalness: 0, side: THREE.DoubleSide, depthWrite: false })); gl.castShadow = false; }
  { /* the manual lies on the stand */
    const b = new THREE.Group(); b.position.set(.125, -.022, 0); b.rotation.z = -.05; ck.add(b); add(b, rbox(-.074, .074, -.100, .100, .001, .017, .002), std(0xe9e6dc, 0, .8)); add(b, rbox(-.078, .078, -.104, .104, .016, .019, .001), std(0x1b3f73, .05, .5));
    const c = plate(.152, .204, ({ text, box }) => { box(0, .060, .152, .034, '#f2b90c'); text(0, .059, 'MANUAL', 15, '#1c1500', 800); text(0, .006, 'Machine', 15); text(0, -.018, 'parts', 15); text(0, -.076, '29 parts', 10.5, '#b9c9e2', 500); }, '#1b3f73'); c.position.z = .0196; b.add(c);
    const h = new THREE.Mesh(new THREE.BoxGeometry(.16, .21, .05), ghost); h.position.z = .02; b.add(h); h.userData = { part: 'btn', b: { name: 'Machine parts manual', act: A.parts, group: ck, down: 0 } }; hits.push(h);
  }

  /* ---- the conveyor's own switch ---- */
  const bz = 1.724, by = ME.R.beltY(1.6) - .037, cv = new THREE.Group(); cv.position.set(-.515, by, bz); ME.g.add(cv);
  const bp = plate(.150, .128, ({ text }) => { text(0, .044, 'CONVEYOR', 11.5); text(.032, -.008, A.state().belt ? A.state().belt + '×' : 'OFF', 17); }); bp.position.z = .001; cv.add(bp); button(cv, -.036, -.010, .019, 0x1f62c4, { name: 'Change the conveyor speed', act: () => { A.belt(); bp.redraw(); }, lit: s => s.belt > 0 });

  /* lamps, travel and what is there to press now */
  let shown = true;
  return {
    hits, posts, get pickable() { return hits.filter(h => h === screen.mesh ? screen.mesh.visible && shown : shown && up(h)); },
    show(on, face) { shown = on; posts.forEach(p => { p.visible = on; }); hmi.visible = screen.mesh.visible = face; cv.visible = on; },
    press(b) { b.down = 1; b.act(); },
    tick(dt) { const s = A.state(); for (const b of btns) { b.down = Math.max(0, b.down - dt * 5); const k = Math.max(b.down > .35 ? 1 : b.down / .35, b.hold && b.hold(s) ? 1 : 0); b.cap.position.z = -.0055 * k; if (b.turnTo) { b.turn += (b.turnTo(s) - b.turn) * Math.min(1, dt * 10); b.cap.rotation.z = b.turn; } if (b.lit) b.mat.emissiveIntensity += ((b.lit(s) ? b.glow || .85 : .04) - b.mat.emissiveIntensity) * Math.min(1, dt * 9); } }
  };
  function up(o) { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }
}

/* ------------------------------------------------------------ the touchscreen */
const TABS = [['run', 'RUN'], ['product', 'PRODUCT'], ['set', 'SET'], ['charts', 'CHARTS'], ['model', 'MODEL'], ['trial', 'MOULD TRIAL']];
const COLS = { IDLE: '#8fa3bd', CLOSING: '#8fd0ff', FILLING: '#ffb020', PACKING: '#ff8b5e', COOLING: '#4fd2ff', EJECTION: '#6be08a', 'BY HAND': '#c6b4ff' };
export const SETTINGS = [['Tm', 'Melt temperature', 5], ['Tw', 'Mould temperature', 5], ['h', 'Wall thickness', .1], ['tf', 'Filling time', .1], ['ph', 'Holding pressure', 5], ['tp', 'Holding time', .5], ['ncav', 'Cavities', 1], ['pl', 'Screw recovery', 5]];

export class Touch {
  constructor(cv, tex, A) { this.cv = cv; this.tex = tex; this.A = A; this.page = 'run'; this.zones = []; this.over = null; this.flash = null; }
  at(uv) { const x = uv.x * 880, y = (1 - uv.y) * 1046; return this.zones.find(z => x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) || null; }
  press(z) { this.flash = z.id; setTimeout(() => { this.flash = null; }, 160); z.act(); }
  draw(thumbs) {
    const { cv, A } = this, g = this.g = cv.getContext('2d', { willReadFrequently: true }), s = A.state(); this.zones = []; g.textBaseline = 'middle';
    g.fillStyle = '#0c1420'; g.fillRect(0, 0, 880, 1046); g.fillStyle = s.guard || s.estop ? '#a3231c' : '#16273b'; g.fillRect(0, 0, 880, 92);
    this.t(34, 47, s.estop ? 'EMERGENCY STOP' : s.guard ? 'GUARD OPEN' : s.swap ? s.swap : s.stage === 'IDLE' ? 'READY TO START' : s.mode === 'man' ? 'BY HAND' : s.run ? 'AUTOMATIC' : 'STOPPED', 38, '#fff', 700); this.t(846, 47, 'parts ' + s.made, 32, '#c9d6e6', 600, 'right');
    this[this.page](s, thumbs);
    TABS.forEach(([k, n], i) => { const on = this.page === k; this.b('tab' + k, 14 + i * 143, 950, 137, 82, k === 'trial' ? '' : n, () => { this.page = k; }, { on, px: 24, name: n, col: k === 'trial' && !on ? (this.over === 'tabtrial' ? '#2b8fd0' : '#1b74b3') : 0 }); if (k === 'trial') ['MOULD', 'TRIAL'].forEach((w, j) => this.t(14 + i * 143 + 68, 976 + j * 30, w, 25, on ? '#1c1500' : '#fff', 700, 'center')); }); this.tex.needsUpdate = true;
  }
  t(x, y, str, px, col = '#f2f6fb', w = 600, al = 'left') { const g = this.g; g.fillStyle = col; g.font = `${w} ${px}px ${F}`; g.textAlign = al; g.fillText(str, x, y); g.textAlign = 'left'; }
  b(id, x, y, w, h, label, act, o = {}) {
    const g = this.g, hot = this.over === id, dn = this.flash === id; this.zones.push({ id, x, y, w, h, act, name: o.name || label }); g.fillStyle = dn ? '#fff' : o.col || (o.on ? '#f2b90c' : hot ? '#35506f' : '#22364d'); g.beginPath(); g.roundRect(x, y, w, h, 14); g.fill();
    if (hot) { g.strokeStyle = '#6fd0f5'; g.lineWidth = 4; g.stroke(); } if (label) this.t(x + w / 2, y + h / 2 + 2, label, o.px || 32, dn || o.on ? '#1c1500' : '#f2f6fb', 700, 'center');
  }
  lines(str, x, y, w, px, col, max = 2) { const g = this.g; g.font = `500 ${px}px ${F}`; const out = []; let l = ''; for (const k of str.split(' ')) { if (g.measureText(l + k).width > w && l) { out.push(l.trim()); l = ''; } l += k + ' '; } out.push(l.trim()); out.slice(0, max).forEach((q, i) => this.t(x, y + i * px * 1.32, q, px, col, 500)); }
  chart(x, y, w, h, title, series, o) {
    const g = this.g, all = series.flatMap(q => q.pts), x1 = o.x1 ?? Math.max(...all.map(p => p[0])), x0 = o.x0 ?? 0, lo = Math.min(o.y0 ?? 0, ...all.map(p => p[1])), hi = Math.max(...all.map(p => p[1])) * 1.12 || 1, X = v => x + 78 + (v - x0) / (x1 - x0) * (w - 98), Y = v => y + h - 44 - (v - lo) / (hi - lo) * (h - 96);
    g.fillStyle = '#101d2d'; g.beginPath(); g.roundRect(x, y, w, h, 12); g.fill(); (o.bands || []).forEach(([a, b, c]) => { g.fillStyle = c; g.fillRect(X(a), y + 46, X(b) - X(a), h - 90); }); this.t(x + 20, y + 25, title, 24, '#c9d6e6', 600); if (o.note) this.t(x + w - 18, y + 25, o.note, 24, '#ffce5a', 700, 'right');
    for (let i = 0; i < 4; i++) { const v = lo + (hi - lo) / 1.12 * i / 3; g.strokeStyle = '#22364d'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(x0), Y(v)); g.lineTo(X(x1), Y(v)); g.stroke(); this.t(x + 68, Y(v), Math.abs(v) < 9.95 && v ? v.toFixed(1) : v.toFixed(0), 20, '#8ea4bf', 500, 'right'); }
    this.t(X(x0), y + h - 20, x0 ? x0.toFixed(1) : '0', 20, '#8ea4bf', 500, 'center'); this.t(X(x1), y + h - 20, x1.toFixed(1), 20, '#8ea4bf', 500, 'center'); this.t((X(x0) + X(x1)) / 2, y + h - 20, o.xl, 20, '#8ea4bf', 500, 'center');
    if (o.level !== undefined) { g.setLineDash([10, 8]); g.strokeStyle = '#ffb020'; g.beginPath(); g.moveTo(X(x0), Y(o.level)); g.lineTo(X(x1), Y(o.level)); g.stroke(); g.setLineDash([]); }
    for (const q of series) { g.strokeStyle = q.col; g.lineWidth = 5; g.lineJoin = 'round'; g.beginPath(); q.pts.forEach((p, i) => i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1]))); g.stroke(); }
    if (o.now !== undefined && o.now >= x0) { const k = X(Math.min(o.now, x1)); g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.moveTo(k, y + 48); g.lineTo(k, y + h - 44); g.stroke(); }
  }
  pressure(x, y, w, h, s) { const r = s.r, a = r.trace.pts, e = r.trace.t_end; this.chart(x, y, w, h, 'Cavity pressure, calculated (MPa)', [{ pts: a.filter((_, i) => i % 3 === 0).map(p => [p.t, p.p / 1e6]), col: '#ffb020' }], { xl: 's since the start of filling', x1: e, now: s.now, note: 'max ' + (Math.max(...a.map(p => p.p)) / 1e6).toFixed(1), bands: [[0, r.t_fill, 'rgba(255,176,32,.12)'], [r.t_fill, r.t_fill + r.t_pack, 'rgba(255,139,94,.14)'], [r.t_fill + r.t_pack, e, 'rgba(79,210,255,.09)']] }); }
  run(s) {
    const r = s.r, thumb = s.thumb; this.t(34, 138, s.swap ? (s.swap === 'PELLET CHANGE' ? 'NEW PELLETS' : 'NEW MOULD') : s.stage, 56, COLS[s.stage] || '#fff', 800); if (thumb) this.g.drawImage(thumb, 706, 104, 146, 106); this.lines(s.say, 34, 194, 650, 25, '#c9d6e6');
    [['Part', s.Tn.toFixed(0) + ' °C'], ['Filling', (r.p_gate / 1e6).toFixed(1) + ' MPa'], ['Clamp', r.F_clamp_t.toFixed(1) + ' t'], ['Shrinkage', (r.S_l * 100).toFixed(2) + ' %'], ['Cooling', r.t_cool.toFixed(2) + ' s'], ['Cycle', r.t_cycle.toFixed(2) + ' s'], ['Output', r.shotsPerHour.toFixed(0) + ' /h'], ['Shot', (r.V_shot * 1e6).toFixed(1) + ' cm³']].forEach(([a, b], i) => { const x = 14 + i % 4 * 214, y = 262 + (i >> 2) * 104; this.g.fillStyle = '#101d2d'; this.g.beginPath(); this.g.roundRect(x, y, 206, 94, 12); this.g.fill(); this.t(x + 16, y + 28, a, 23, '#8ea4bf', 500); this.t(x + 16, y + 65, b, 33, '#f2f6fb', 700); });
    if (s.mode === 'man') [['lvMould', 'MOULD', 'OPEN', 'CLOSE'], ['lvScrew', 'SCREW', 'BACK', 'FORWARD'], ['lvPin', 'PINS', 'IN', 'OUT']].forEach(([id, n, a, b], i) => { const y = 484 + i * 150; this.t(34, y + 62, n, 36, '#f2f6fb', 700); this.b(id + 0, 250, y, 298, 126, a, () => this.A.hand(id, 0), { on: s.hand[i] === 0, name: `${n}: ${a}`.toLowerCase() }); this.b(id + 1, 564, y, 298, 126, b, () => this.A.hand(id, 100), { on: s.hand[i] === 100, name: `${n}: ${b}`.toLowerCase() }); });
    else this.pressure(14, 476, 852, 460, s);
  }
  /* trial shots before production: choose the thickness, start, and watch the results come in (see thickness.js) */
  trial(s) {
    const v = s.trial, T = this.A.trial, g = this.g, off = v.live, AM = '#ffce5a', K = { done: '#f2f6fb', live: AM, next: '#73869d' }, plain = x => x.replace(/<[^>]+>/g, '');
    const row = (y, name, val, id, less, more, picks) => { this.t(34, y + 36, name, 30, '#c9d6e6', 600); this.t(424, y + 36, val, 42, AM, 800, 'right'); g.globalAlpha = off ? .4 : 1;
      this.b(id + '-', 446, y, 78, 72, '−', less, { px: 46, name: name + ' down' }); this.b(id + '+', 532, y, 78, 72, '+', more, { px: 46, name: name + ' up' }); picks.forEach(([l, on, act], i) => this.b(id + i, 626 + i * 120, y, 112, 72, l, act, { on, px: 28 })); g.globalAlpha = 1; };
    row(104, 'Part thickness', v.mm, 'th', () => T.thicker(-.1), () => T.thicker(.1), [['1.5 mm', v.mm === '1.5 mm', () => T.choose(1.5)], ['3.0 mm', v.mm === '3.0 mm', () => T.choose(3)]]);
    row(186, 'Parts to make', String(v.n), 'tn', () => T.step(-1), () => T.step(1), v.picks.map(q => [String(q), v.n === q, () => T.amount(q)]));
    this.b('tgo', 14, 272, 184, 100, v.live ? 'STOP' : 'START', T.go, { px: 40, col: v.live ? (this.over === 'tgo' ? '#cf4036' : '#b3342b') : this.over === 'tgo' ? '#27b45c' : '#1f9d4d', name: v.live ? 'Stop the trial' : 'Start the trial' });
    const cool = v.mode === 'cool'; this.t(214, 310, v.clock, 74, cool ? '#66d3ff' : '#fff', 800); const w = g.measureText(v.clock).width; this.t(224 + w, 322, 's', 36, '#c9d6e6', 600); this.t(214, 358, v.stage, v.stage.length > 26 ? 21 : 25, v.color || '#8ea4bf', 700);
    this.b('tcool', 552, 272, 152, 47, 'COOLING', () => T.show('cool'), { on: cool, px: 23, name: 'Timer shows the cooling time' }); this.b('ttot', 552, 325, 152, 47, 'TOTAL', () => T.show('total'), { on: !cool, px: 23, name: 'Timer shows the total time' }); this.t(862, 310, String(v.made), v.made > 99 ? 58 : 74, '#6be08a', 800, 'right'); this.t(862, 358, v.of, 27, '#8ea4bf', 700, 'right');
    let x = 14; for (const q of v.seg) { const d = q.share * 848; g.fillStyle = q.col; g.fillRect(x + 1, 388, d - 2, 34); if (q.share > .13) this.t(x + d / 2, 406, q.n, 23, '#14181f', 700, 'center'); x += d; } g.fillStyle = '#fff'; g.fillRect(14 + v.mark * 848 - 2.5, 382, 5, 46);
    const X = [486, 640]; v.cols.forEach((c, j) => { this.t(X[j], 452, c.mm, 30, K[c.k], 700, 'right'); this.t(X[j], 482, c.parts, 21, K[c.k], 600, 'right'); }); this.t(862, 466, v.both ? 'Change' : '', 24, '#8ea4bf', 600, 'right'); this.t(34, 466, 'Results', 26, '#8ea4bf', 600);
    v.rows.forEach((r, i) => { const y = 500 + i * 50; g.fillStyle = i % 2 ? '#0c1420' : '#101d2d'; g.fillRect(14, y, 852, 50); this.t(34, y + 27, r.n + (r.u ? ', ' + r.u : ''), 27, '#c9d6e6', 600); v.cols.forEach((c, j) => this.t(X[j], y + 27, r.v[j], 36, K[c.k], 700, 'right')); this.t(862, y + 27, r.ch, 25, '#8fe0a8', 700, 'right'); });
    this.t(34, 826, 'Cycle set by', 25, '#c9d6e6', 600); v.cols.forEach((c, j) => this.t(X[j], 826, c.by.replace('holding + ', 'hold + '), 22, K[c.k], 600, 'right'));
    if (v.bad) this.lines(v.bad, 34, 868, 820, 26, '#ffb3ab', 2); else if (v.why.length === 1) this.lines(plain(v.why[0]), 34, 868, 820, 25, '#c9d6e6', 2); else v.why.slice(0, 3).forEach((q, i) => this.t(34, 862 + i * 31, plain(q), 23, '#c9d6e6', 500)); if (!v.live && v.both) this.b('tclr', 742, 804, 120, 44, 'CLEAR', T.clear, { px: 22, name: 'Clear the results' });
  }
  product(s, thumbs) {
    this.t(34, 132, 'What should the machine make?', 34, '#f2f6fb', 700); KEYS.forEach((k, i) => { const x = 14 + i % 2 * 430, y = 172 + (i >> 1) * 254, on = s.prod === k; this.b('p' + k, x, y, 420, 240, '', () => this.A.change(k), { on, name: 'Make: ' + PRODUCTS[k].name.toLowerCase() }); this.g.fillStyle = '#253040'; this.g.beginPath(); this.g.roundRect(x + 10, y + 10, 400, 168, 8); this.g.fill(); if (thumbs[k]) this.g.drawImage(thumbs[k], x + 95, y + 12, 226, 164); this.t(x + 210, y + 209, PRODUCTS[k].name, 32, on ? '#1c1500' : '#f2f6fb', 700, 'center'); });
  }
  set(s) {
    SETTINGS.forEach(([id, n, d], i) => { const y = 104 + i * 76; this.t(34, y + 35, n, 30, '#c9d6e6', 600); this.t(588, y + 35, this.A.value(id), 34, '#f2f6fb', 700, 'right'); this.b(id + '-', 616, y, 118, 68, '−', () => this.A.set(id, -d), { px: 46, name: n + ' down' }); this.b(id + '+', 744, y, 118, 68, '+', () => this.A.set(id, d), { px: 46, name: n + ' up' }); });
    this.t(34, 752, 'Pellets', 30, '#c9d6e6', 600); s.mats.forEach((m, i) => this.b('m' + m, 186 + i * 137, 716, 129, 72, m, () => this.A.pellets(m), { on: s.mat === m, px: 27, name: 'Fill the hopper with ' + m + ' pellets' }));
    this.t(34, 836, 'Colour', 30, '#c9d6e6', 600); s.colors.forEach((c, i) => this.b('c' + i, 186 + i * 114, 800, 100, 60, '', c.act, { col: c.hex, name: 'Colour: ' + c.name })); this.b('all', 14, 868, 848, 68, 'ALL SETTINGS', this.A.settings, { px: 29 });
  }
  charts(s) {
    const r = s.r, T = r.t_set || 1, P = [], Z = [], h = r.geo.h * 500; for (let i = 0; i <= 60; i++) { P.push([T * i / 60, r.meanTempAt(T * i / 60)]); const z = -h + 2 * h * i / 60; Z.push([z, r.residual.sigma(z / 1000) / 1e6]); }
    this.pressure(14, 104, 852, 284, s); this.chart(14, 398, 852, 232, 'Mean part temperature (°C)', [{ pts: P, col: '#4fd2ff' }], { xl: 's since the end of filling', now: s.now - r.t_fill, level: r.T_eject, note: `out at ${r.T_eject} °C` }); this.chart(14, 640, 852, 222, 'Stress frozen in the wall (MPa)', [{ pts: Z, col: '#ff7a70' }], { xl: 'mm from the middle of the wall', x0: -h, x1: h, note: `skin ${(r.residual.surface / 1e6).toFixed(1)}, core +${(r.residual.core / 1e6).toFixed(1)}` });
    this.b('full', 14, 872, 852, 66, 'FULL CHARTS PAGE', this.A.model, { px: 29 });
  }
  /* the model behind the numbers: typeset equations with the value each one gives now */
  model(s) {
    const r = s.r, g = this.g, d = r.geo.type, set = [[d === 'disc' ? 'discP' : d === 'cup' ? 'cupP' : 'stripDp', 'Filling pressure', (r.p_gate / 1e6).toFixed(1) + ' MPa'], ['clamp', 'Clamp force', r.F_clamp_t.toFixed(1) + ' t'], ['cool', 'Cooling time', r.t_cool.toFixed(2) + ' s'], ['cycle', 'Cycle time', r.t_cycle.toFixed(2) + ' s'], ['shrinkV', 'Volume shrinkage', (r.S_v * 100).toFixed(1) + ' %'], ['stress', 'Stress at the skin', (r.residual.surface / 1e6).toFixed(1) + ' MPa']];
    set.forEach(([k, n, v], i) => { const y = 104 + i * 126, e = EQ[k], f = Math.min(31, 812000 / e.v[2], 70000 / e.v[3]) / 1000, im = (this.pics = this.pics || {})[k] || (this.pics[k] = eqImage(k, 64, '#ffffff')); g.fillStyle = '#101d2d'; g.beginPath(); g.roundRect(14, y, 852, 118, 12); g.fill(); this.t(34, y + 24, n, 23, '#8ea4bf', 600); this.t(846, y + 24, v, 27, '#ffce5a', 700, 'right'); if (im.complete && im.naturalWidth) g.drawImage(im, 34, y + 42 + (70 - e.v[3] * f) / 2, e.v[2] * f, e.v[3] * f); });
    this.b('full', 14, 872, 852, 66, 'FULL CHARTS PAGE', this.A.model, { px: 29 });
  }
}
