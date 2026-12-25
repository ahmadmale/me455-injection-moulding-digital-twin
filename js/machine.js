/* machine.js - one injection moulding machine, modelled in metres.

   The machine axis is x, the operator stands on the +z side, y is up.
   Outside skins ("ext") get their look from painted elevations that are
   projected back onto this same geometry (see skin.js). Everything inside
   the covers is plain metal lit by the hall. Positions of the moving parts
   are set by pose(), which is only ever called with solver results. */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const AX = 1.6;            /* height of the machine axis          */
export const STROKE = 0.36;       /* mould opening                       */
export const PART_SCALE = 2.5;    /* moulded part is drawn 2.5x real size */

const X0 = -0.98;                 /* parting line, mould closed          */
const LINK = 0.80;                /* toggle link length                  */
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/* ---------- small geometry helpers, all returning placed geometry ---------- */
export function rbox(x0, x1, y0, y1, z0, z1, r = 0.012) {
  const w = x1 - x0, h = y1 - y0, d = z1 - z0, rr = Math.min(r, w / 2.1, h / 2.1, d / 2.1);
  const g = rr > 0.002 ? new RoundedBoxGeometry(w, h, d, 2, rr) : new THREE.BoxGeometry(w, h, d);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}
export function cyl(axis, r, a, b, c1, c2, seg = 28, r2 = r) {
  const g = new THREE.CylinderGeometry(r2, r, b - a, seg);      /* r at a, r2 at b */
  if (axis === 'x') { g.rotateZ(-Math.PI / 2); g.translate((a + b) / 2, c1, c2); }
  if (axis === 'y') g.translate(c1, (a + b) / 2, c2);
  if (axis === 'z') { g.rotateX(Math.PI / 2); g.translate(c1, c2, (a + b) / 2); }
  return g;
}
const lathe = (pts, x, z, seg = 40) => {
  const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg);
  g.translate(x, 0, z); return g;
};
export const tube = (pts, r, seg = 40) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V(...p))), seg, r, 8);

function clean(g) {
  let q = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k);
  return q;
}
export function merge(list) { return mergeGeometries(list.map(clean), false); }

/* geometry with the attributes the projected skin needs */
function skinned(list) {                       /* list of [geometry, colour] */
  const gs = list.map(([g, c]) => {
    const q = clean(g), n = q.attributes.position.count, col = new THREE.Color(c), a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[3 * i] = col.r; a[3 * i + 1] = col.g; a[3 * i + 2] = col.b; }
    q.setAttribute('aC', new THREE.BufferAttribute(a, 3));
    return q;
  });
  const m = mergeGeometries(gs, false);
  m.setAttribute('aP', m.attributes.position.clone());
  m.setAttribute('aN', m.attributes.normal.clone());
  return m;
}

const K = { white: 0xd9d7ce, dark: 0x353a46, yellow: 0xf2b90c, black: 0x17191d, steel: 0x9aa2ab,
            cap: 0x3f4650, vent: 0xb9bcbc, alu: 0xb9bec4, band: 0xa88f78, hose: 0xc9b99a };

/* ------------------------------------------------------------ outside skins */
export function exterior() {
  const E = {};
  const put = (id, ...items) => { (E[id] ||= []).push(...items); };
  const Z = 0.75;

  /* base frame, with the chute the parts fall through */
  put('bed',
    [rbox(-2.88, -1.57, 0.10, 0.86, -Z, Z), K.dark], [rbox(-1.60, -0.37, 0.50, 0.86, -Z, Z), K.dark],
    [rbox(-1.60, -0.37, 0.10, 0.16, -Z, Z), K.dark], [rbox(-0.40, 1.26, 0.10, 0.90, -Z, Z), K.dark],
    [rbox(-3.60, -1.58, 0.86, 1.07, -Z - .02, Z + .02), K.dark], [rbox(-0.40, 1.28, 0.86, 1.07, -Z - .02, Z + .02), K.dark],
    [rbox(-1.60, -0.38, 0.86, 1.07, Z - .12, Z + .02), K.dark], [rbox(-1.60, -0.38, 0.86, 1.07, -Z - .02, -Z + .12), K.dark],
    [rbox(-2.94, 1.26, 0.06, 0.13, -Z - .015, Z + .015), K.black]);
  put('drive', [rbox(1.27, 3.60, 0.08, 1.05, -Z, Z), K.dark], [rbox(1.24, 3.62, 1.05, 1.085, -Z - .02, Z + .02), K.steel]);
  for (const s of [1, -1]) {
    const f = (a, b, c, d, p, q, r) => rbox(a, b, c, d, Math.min(s * p, s * q), Math.max(s * p, s * q), r);
    for (const [a, b] of [[1.30, 1.90], [1.92, 2.48], [2.50, 3.04], [3.06, 3.57]])
      put('drive', [f(a, b, 0.11, 1.02, Z - .01, Z + .02, .01), K.dark], [f(b - .05, b - .03, .5, .66, Z + .01, Z + .045, .006), K.black]);
    for (const [a, b] of [[1.46, .76], [1.46, .20], [2.10, .76]]) {
      put('drive', [f(a, a + .24, b, b + .2, Z + .01, Z + .032, .004), K.vent]);
      for (let i = 0; i < 6; i++) put('drive', [f(a + .02, a + .22, b + .02 + i * .029, b + .032 + i * .029, Z + .025, Z + .04, 0), K.cap]);
    }
    for (const [a, b] of [[-2.78, -1.66], [-.32, .42], [.46, 1.2]])
      put('bed', [f(a, b, .2, .8, Z - .01, Z + .014, .008), K.dark]);
  }
  for (const x of [-2.7, -1.2, -.2, 1.45, 3.4]) for (const z of [-.62, .62])
    put('bed', [cyl('y', .085, 0, .03, x, z, 20), K.steel], [cyl('y', .035, .02, .1, x, z, 12), K.steel]);

  /* clamp cover: a hollow shell over the toggle */
  const shell = (x0, x1, y1, z, t = .03) => [
    [rbox(x0, x1, 1.07, y1, z - t, z), K.white], [rbox(x0, x1, 1.07, y1, -z, -z + t), K.white],
    [rbox(x0, x1, y1 - t, y1, -z, z), K.white]];
  put('cover', ...shell(-3.60, -2.78, 2.25, .735), ...shell(-2.77, -2.0, 2.25, .735),
    [rbox(-3.60, -3.57, 1.07, 2.25, -.735, .735), K.white],
    [rbox(-2.80, -2.75, 1.09, 2.23, -.715, .715, .004), K.black], [rbox(-2.03, -1.98, 1.09, 2.23, -.72, -.62, .004), K.black], [rbox(-2.03, -1.98, 1.09, 2.23, .62, .72, .004), K.black],
    [rbox(-3.57, -2.79, 2.10, 2.17, .72, .742, .004), K.cap], [rbox(-2.76, -2.02, 2.10, 2.17, .72, .742, .004), K.cap],
    [rbox(-3.57, -2.79, 2.10, 2.17, -.742, -.72, .004), K.cap]);

  /* posts, top rails and rear guard */
  const frame = (x0, x1, y0, y1, z0, z1, w = .17) => [
    [rbox(x0, x0 + w, y0, y1, z0, z1), K.yellow], [rbox(x1 - w, x1, y0, y1, z0, z1), K.yellow],
    [rbox(x0 + w - .01, x1 - w + .01, y1 - w, y1, z0, z1), K.yellow], [rbox(x0 + w - .01, x1 - w + .01, y0, y0 + w, z0, z1), K.yellow]];
  put('post', [rbox(-.37, -.20, 1.07, 2.28, .55, .75), K.white], [rbox(-.37, -.20, 1.07, 2.28, -.75, -.55), K.white],
    [rbox(-.37, -.20, 2.12, 2.28, -.6, .6), K.white], [rbox(-2.02, -.2, 2.25, 2.31, .70, .76, .006), K.cap],
    [rbox(-2.02, -.2, 2.25, 2.31, -.76, -.70, .006), K.cap]);
  put('rear', ...frame(-2.0, -.37, 1.0, 2.24, -.80, -.755));
  put('door', ...frame(-2.0, -.37, .99, 2.24, .762, .812),
    [rbox(-.50, -.465, 1.40, 1.82, .83, .87, .012), K.black], [rbox(-.50, -.465, 1.42, 1.46, .80, .85, .005), K.black],
    [rbox(-.50, -.465, 1.76, 1.80, .80, .85, .005), K.black]);

  /* operator panel housing; its screen is drawn live in game.js */
  put('hmi', [rbox(-.19, .21, 1.28, 2.05, .80, .92, .02), K.white], [rbox(-.06, .08, 1.45, 1.75, .70, .81), K.cap],
    [rbox(-.165, .185, 1.60, 2.01, .915, .925, .004), K.black], [rbox(-.165, .185, 1.31, 1.565, .915, .927, .004), K.vent]);

  /* injection unit */
  for (const z of [-.33, .33]) put('carriage', [cyl('x', .032, -.2, 3.3, 1.17, z, 16), K.steel]);
  put('carriage', [rbox(1.15, 3.15, 1.13, 1.30, -.46, .46), K.cap]);
  put('barrel', [cyl('x', .125, .02, 1.3, AX, 0, 40), K.steel]);
  for (let i = 0; i < 5; i++) put('heater', [cyl('x', .15, .10 + i * .225, .26 + i * .225, AX, 0, 40), K.band],
    [rbox(.15 + i * .225, .21 + i * .225, AX + .13, AX + .19, -.03, .03, .006), K.vent]);
  put('heater', [tube([[.18, 1.78, 0], [.3, 1.83, .06], [.7, 1.83, .06], [1.1, 1.83, .06], [1.28, 1.76, .08]], .014), K.steel]);
  put('throat', [rbox(1.2, 1.64, 1.30, 1.88, -.24, .24, .02), K.cap], [cyl('y', .13, 1.86, 1.95, 1.42, 0), K.steel]);
  put('hopper', [lathe([[.0, 1.94], [.075, 1.94], [.075, 2.02], [.31, 2.40], [.31, 2.68], [.325, 2.69], [.325, 2.72], [.17, 2.76], [.0, 2.76]], 1.42, 0), K.alu],
    [lathe([[.0, 2.74], [.06, 2.75], [.15, 2.88], [.15, 3.16], [.12, 3.2], [.0, 3.21]], 1.42, 0), K.alu],
    [rbox(1.365, 1.475, 2.44, 2.64, .285, .318, .01), K.black], [cyl('y', .05, 3.18, 3.3, 1.42, 0, 16), K.steel],
    [tube([[1.5, 3.12, 0], [1.72, 3.2, 0], [1.92, 2.95, -.1], [2.05, 2.4, -.25], [2.2, 1.95, -.3]], .032), K.hose]);
  put('motor', [rbox(1.62, 2.58, 1.28, 1.94, -.43, .43, .03), K.white], [rbox(1.90, 2.5, 1.50, 1.985, -.445, .445, .025), K.yellow],
    [rbox(2.56, 3.2, 1.32, 1.90, -.40, .40, .035), K.cap], [rbox(2.05, 2.36, 1.60, 1.64, .43, .452, .004), K.black]);
  for (let i = 0; i < 3; i++) put('motor', [tube([[3.18, 1.45 + i * .08, .2 - i * .1], [3.4, 1.5 + i * .08, .22 - i * .1], [3.52, 1.3, .24 - i * .1], [3.5, 1.06, .25 - i * .1]], .022), K.black]);

  /* the picker robot standing on the fixed platen */
  put('robot', [rbox(-.52, -.2, 2.28, 2.98, -.26, .1, .02), K.white], [rbox(-.56, -.18, 2.98, 3.28, -2.2, .32, .025), K.white],
    [rbox(-1.05, -.55, 3.02, 3.22, -1.15, -.9, .02), K.cap], [rbox(-1.12, -.96, 2.42, 3.95, -1.1, -.95, .015), K.alu],
    [rbox(-1.16, -.92, 2.36, 2.44, -1.16, -.89, .01), K.cap], [cyl('y', .03, 2.28, 2.37, -1.1, -1.1, 16), K.black], [cyl('y', .03, 2.28, 2.37, -.98, -.95, 16), K.black],
    [tube([[-.9, 3.9, -1.02], [-.75, 4.1, -1.02], [-.6, 3.95, -1.02], [-.55, 3.3, -1.02]], .035), K.black]);

  return Object.fromEntries(Object.entries(E).map(([k, l]) => [k, skinned(l)]));
}

/* ------------------------------------------------------------------ inside */
export function interior(M) {
  const g = new THREE.Group(), R = {};
  const mesh = (geo, mat, part, parent = g) => {
    const m = new THREE.Mesh(Array.isArray(geo) ? merge(geo) : geo, mat);
    m.userData.part = part; m.castShadow = m.receiveShadow = true; parent.add(m); return m;
  };
  const bolts = (x, dir, ys, zs, r = .026) => ys.flatMap(y => zs.flatMap(z => [
    cyl('x', r, Math.min(x, x + dir * .03), Math.max(x, x + dir * .03), y, z, 14)]));

  /* tie bars with nuts */
  const ty = [AX - .49, AX + .49], tz = [-.48, .48];
  mesh(ty.flatMap(y => tz.map(z => cyl('x', .05, -3.52, -.30, y, z, 32))), M.chrome, 'tie');
  mesh(ty.flatMap(y => tz.flatMap(z => [cyl('x', .085, -3.56, -3.46, y, z, 6), cyl('x', .085, -.36, -.27, y, z, 28)])), M.dark, 'tie');

  /* platens: thick plates with a T-slot grid of tapped holes */
  const plate = (x0, x1, hole) => {
    const s = new THREE.Shape(); const a = .61, b = .60, c = .09;
    s.moveTo(-b + c, -a); s.lineTo(b - c, -a); s.lineTo(b, -a + c); s.lineTo(b, a - c); s.lineTo(b - c, a);
    s.lineTo(-b + c, a); s.lineTo(-b, a - c); s.lineTo(-b, -a + c); s.closePath();
    const ring = (y, z, r) => { const p = new THREE.Path(); p.absarc(z, y, r, 0, Math.PI * 2, true); s.holes.push(p); };
    if (hole) ring(0, 0, hole);
    for (const y of [-.5, -.42, .42, .5]) for (const z of [-.3, -.15, 0, .15, .3]) ring(y, z, .013);
    for (const y of [-.24, -.08, .08, .24]) for (const z of [-.5, .5]) ring(y, z, .013);
    const e = new THREE.ExtrudeGeometry(s, { depth: x1 - x0 - .02, bevelEnabled: true, bevelSize: .01, bevelThickness: .01, bevelSegments: 2, curveSegments: 20 });
    e.rotateY(Math.PI / 2); e.translate(x0 + .01, AX, 0); return e;
  };
  mesh(plate(-.62, -.36, .12), M.platen, 'platen-fix');
  mesh([plate(-3.46, -3.22), cyl('x', .13, -3.57, -3.46, AX, 0, 32)], M.platen, 'platen-end');
  const mov = new THREE.Group(); g.add(mov); R.mov = mov;
  mesh(plate(-1.62, -1.36), M.platen, 'platen-mov', mov);
  mesh([rbox(-1.72, -1.61, AX - .3, AX + .3, -.5, .5, .02), ...ty.flatMap(y => tz.map(z => cyl('x', .085, -1.70, -1.28, y, z, 28)))], M.dark, 'platen-mov', mov);

  /* mould: each half is a stack of plates, as a real tool is */
  const mz = .37, my = .40;
  const half = (xs, mat, part, parent) => xs.map(([a, b, m, k]) =>
    mesh(rbox(a, b, AX - my * k, AX + my * k, -mz * k, mz * k, .006), m, part, parent));
  half([[-.655, -.62, M.tool2, 1.06], [-.79, -.655, M.tool, 1], [X0, -.79, M.tool2, 1]], 0, 'mould-cav', g);
  half([[-1.36, -1.325, M.tool2, 1.06], [-1.15, -1.10, M.tool, 1], [-1.10, X0, M.tool2, 1]], 0, 'mould-core', mov);
  mesh([rbox(-1.325, -1.15, AX - my, AX + my, -mz, -mz + .09, .004), rbox(-1.325, -1.15, AX - my, AX + my, mz - .09, mz, .004)], M.tool, 'mould-core', mov);
  R.plate = mesh([rbox(-1.315, -1.275, AX - my + .03, AX + my - .03, -.26, .26, .004), rbox(-1.27, -1.235, AX - my + .03, AX + my - .03, -.26, .26, .004)], M.tool2, 'pin', mov);
  /* machined faces at the parting line */
  const face = (x, dir, mat, part, parent) => {
    const p = new THREE.PlaneGeometry(2 * mz - .02, 2 * my - .02); p.rotateY(dir * Math.PI / 2); p.translate(x + dir * .0015, AX, 0);
    return mesh(p, mat, part, parent);
  };
  face(X0, -1, M.faceCav, 'mould-cav', g); face(X0, 1, M.faceCore, 'mould-core', mov);
  mesh([-.33, .33].flatMap(y => [-.3, .3].map(z => cyl('x', .024, -1.12, X0 + .15, AX + y, z, 20))), M.chrome, 'mould-core', mov);

  /* cooling circuits: fittings and hoses on the operator side of each half */
  const cool = (x, parent, sgn) => {
    const f = [], blue = [], red = [];
    [-.26, -.1, .06, .22].forEach((y, i) => {
      f.push(cyl('z', .022, mz, mz + .05, x, AX + y, 6), cyl('z', .016, mz + .05, mz + .085, x, AX + y, 14));
      const h = tube([[x, AX + y, mz + .08], [x + sgn * .03, AX + y - .01, mz + .15], [x + sgn * .12, AX + y - .16, mz + .17], [x + sgn * .16, 1.12, mz + .12], [x + sgn * .16, .95, mz + .1]], .014, 30);
      (i % 2 ? red : blue).push(h);
    });
    mesh(f, M.brass, 'cool', parent); mesh(blue, M.hoseBlue, 'cool', parent); mesh(red, M.hoseRed, 'cool', parent);
  };
  cool(-.86, g, 1); cool(-1.06, mov, -1);
  /* the drilled lines themselves, seen in x-ray */
  R.lines = [-.26, -.1, .06, .22].flatMap(y => [[-.86, g], [-1.06, mov]].map(([x, p]) => {
    const m = mesh(cyl('z', .013, -mz + .02, mz, x, AX + y, 14), M.water, 'cool', p); m.visible = false; m.castShadow = false; return m; }));

  /* ejector pins, driven by the ejector plate */
  R.pins = mesh([-.14, 0, .14].flatMap(y => [-.2, -.1, .1, .2].map(z => cyl('x', .0065, -1.27, X0 - .002, AX + y, z, 12))), M.chrome, 'pin', mov);
  mesh(cyl('x', .03, -1.62, -1.30, AX, 0, 20), M.chrome, 'pin', mov);

  /* toggle: two link pairs top and bottom, each side */
  R.links = [];
  const linkGeo = () => { const L = LINK, gs = [rbox(0, L, -.045, .045, -.035, .035, .02), cyl('z', .075, -.05, .05, 0, 0, 24), cyl('z', .075, -.05, .05, L, 0, 24), cyl('z', .03, -.07, .07, 0, 0, 16), cyl('z', .03, -.07, .07, L, 0, 16)]; return merge(gs); };
  const lg = linkGeo(), sg = merge([rbox(0, 1, -.028, .028, -.022, .022, .012)]);
  for (const s of [1, -1]) for (const z of [-.27, .27]) {
    const a = mesh(lg, M.link, 'toggle'), b = mesh(lg, M.link, 'toggle');
    const c = mesh(sg, M.link, 'toggle'); R.links.push({ a, b, c, s, z });
  }
  R.cross = mesh([rbox(-.07, .07, AX - .1, AX + .1, -.36, .36, .02)], M.cast, 'toggle');
  R.rod = mesh(cyl('x', .035, 0, 1, AX, 0, 20), M.chrome, 'toggle');

  /* sprue, nozzle, screw and the melt in front of it */
  mesh([cyl('x', .075, -.36, .03, AX, 0, 32, .115), cyl('x', .028, -.62, -.36, AX, 0, 24, .07)], M.steel, 'nozzle');
  mesh(cyl('x', .085, -.30, -.18, AX, 0, 32), M.brass, 'nozzle');
  R.sprue = mesh(cyl('x', .012, X0, -.60, AX, 0, 16, .007), M.melt, 'sprue');
  R.sprue.castShadow = false;
  const sc = [cyl('x', .052, .16, 1.30, AX, 0, 24), cyl('x', .078, .10, .16, AX, 0, 24), cyl('x', .012, .02, .10, AX, 0, 24, .05)];
  const flight = [], N = 13 * 20;
  { /* helical flight */
    const pos = [], idx = [];
    for (let i = 0; i <= N; i++) { const th = i / 20 * 2 * Math.PI, x = .17 + i / N * 1.12;
      for (const [r, dx] of [[.05, -.012], [.085, -.007], [.085, .007], [.05, .012]]) pos.push(x + dx, AX + r * Math.cos(th), r * Math.sin(th)); }
    for (let i = 0; i < N; i++) for (let j = 0; j < 3; j++) { const a = i * 4 + j, b = a + 4; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); f.setIndex(idx); f.computeVertexNormals();
    f.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); flight.push(f);
  }
  R.screw = new THREE.Group(); R.screw.position.set(0, AX, 0); g.add(R.screw);
  const scm = mesh([...sc, ...flight], M.screw, 'screw', R.screw); scm.geometry.translate(0, -AX, 0);
  R.cushion = mesh(cyl('x', .084, 0, 1, AX, 0, 28), M.melt, 'cushion'); R.cushion.castShadow = false;
  R.xrayOnly = [scm, R.cushion];

  /* moulded parts: made at unit size, scaled by pose() */
  R.parts = []; R.free = [];
  for (let i = 0; i < 4; i++) {
    const u = new THREE.BoxGeometry(1, 1, 1);
    const p = mesh(u, M.part.clone(), 'melt', mov); p.material.color.set(0xffffff); R.parts.push(p);
    p.userData.skin = mesh(u, M.skin, 'skin', mov); p.userData.skin.castShadow = false;
  }

  /* take-off conveyor under the tool, out through the chute */
  const cv = new THREE.Group(); g.add(cv); R.conv = cv;
  const by = z => .23 + (z + .55) * .08, L0 = -.55, L1 = 1.75;
  const beltGeo = new THREE.PlaneGeometry(.62, Math.hypot(L1 - L0, by(L1) - by(L0)));
  beltGeo.rotateX(-Math.PI / 2 - Math.atan2(by(L1) - by(L0), L1 - L0)); beltGeo.translate(X0, (by(L0) + by(L1)) / 2 + .036, (L0 + L1) / 2);
  mesh(beltGeo, M.belt, 'belt', cv);
  const slope = (o) => { const a = Math.atan2(by(L1) - by(L0), L1 - L0); o.rotateX(-a); o.translate(0, (by(L0) + by(L1)) / 2, (L0 + L1) / 2); return o; };
  const LL = Math.hypot(L1 - L0, by(L1) - by(L0)) / 2;
  mesh([slope(rbox(X0 - .36, X0 - .315, -.05, .075, -LL, LL, .006)), slope(rbox(X0 + .315, X0 + .36, -.05, .075, -LL, LL, .006)),
    slope(rbox(X0 - .3, X0 + .3, -.03, .025, -LL, LL, .02)), rbox(X0 - .355, X0 - .315, .02, by(1.5), 1.45, 1.5, .004), rbox(X0 + .315, X0 + .355, .02, by(1.5), 1.45, 1.5, .004),
    rbox(X0 - .34, X0 + .34, .18, .22, 1.455, 1.495, .004), rbox(X0 - .4, X0 - .27, 0, .02, 1.4, 1.55, .004), rbox(X0 + .27, X0 + .4, 0, .02, 1.4, 1.55, .004)], M.alu, 'belt', cv);
  mesh([cyl('x', .045, X0 - .31, X0 + .31, by(L1), L1, 24), rbox(X0 + .36, X0 + .52, by(1.6) - .07, by(1.6) + .07, 1.5, 1.72, .02)], M.dark, 'belt', cv);
  R.beltY = z => by(z) + .037; R.beltEnd = L1;

  /* guard glass, front pane rides with the door */
  R.glassRear = mesh(rbox(-1.85, -.52, 1.16, 2.08, -.785, -.775, 0), M.glass, 'guard'); R.glassRear.castShadow = false;
  R.glass = mesh(rbox(-1.85, -.52, 1.16, 2.08, .782, .790, 0), M.glass, 'guard'); R.glass.castShadow = false;

  /* light inside the tool area */
  mesh(rbox(-1.7, -.6, 2.17, 2.20, .56, .62, .006), M.lamp, 'guard').castShadow = false;
  R.g = g;
  return R;
}

/* Put every moving part where the solver says it is. s has:
   open 0..1, eject 0..1, fill 0..1, skin 0..0.5, screwX, turn, hot[r,g,b], glow */
export function pose(R, s) {
  const dx = -STROKE * s.open;
  R.mov.position.x = dx;
  const D = 1.60 + dx, h = .78 * Math.sqrt(Math.max(0, LINK * LINK - D * D / 4)), a = Math.atan2(h, D / 2), kl = Math.hypot(h, D / 2) / LINK;
  const cx = -3.22 + D / 2 - .16 - .16 * s.open;
  for (const { a: A, b: B, c: C, s: sg, z } of R.links) {
    const y = AX + sg * .40;
    A.position.set(-3.22, y, z); A.rotation.z = -sg * a; A.scale.x = B.scale.x = kl;
    B.position.set(-3.22 + D / 2, y - sg * h, z); B.rotation.z = sg * a;
    const ky = y - sg * h, kx = -3.22 + D / 2, y1 = AX + sg * .06, dy = ky - y1, ddx = kx - cx, zz = z * .72;
    C.position.set(cx, y1, zz); C.scale.x = Math.hypot(ddx, dy); C.rotation.z = Math.atan2(dy, ddx);
  }
  R.cross.position.x = cx;
  R.rod.position.x = -3.46; R.rod.scale.x = Math.max(.05, cx + 3.46);
  const e = .085 * s.eject; R.pins.position.x = e; R.plate.position.x = e;
  R.screw.position.x = s.screwX; R.screw.rotation.x = s.turn;
  R.cushion.position.x = .03; R.cushion.scale.x = Math.max(.001, s.screwX + .06);

  const n = Math.min(4, Math.max(1, s.n)), k = PART_SCALE;
  const H = Math.min(.62, s.L * k), W = Math.min(n > 2 ? .15 : .3, s.W * k), T = Math.max(.003, s.h * k);
  R.parts.forEach((p, i) => {
    const on = i < n && s.showPart; p.visible = p.userData.skin.visible = on; if (!on) return;
    const z = n === 1 ? 0 : (i - (n - 1) / 2) * (n > 2 ? .17 : .31);
    const len = Math.max(.02, s.fill) * H, y = AX - H / 2 + len / 2;
    p.position.set(X0 + T / 2 + .002 + e, y, z); p.scale.set(T * (1 - 2 * s.skin) + .0005, len, W);
    p.userData.skin.position.copy(p.position); p.userData.skin.scale.set(T, len + .0015, W + .0015);
    p.userData.H = H; p.userData.W = W; p.userData.T = T;
  });
}
