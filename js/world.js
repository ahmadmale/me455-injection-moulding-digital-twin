/* world.js - the factory hall and the line of machines standing in it.

   Walls, roof, floor, plants, crates and the machine's outside are painted
   surfaces (Gemini) laid on real geometry: pillars, radiators, cabinets,
   pipes and ducts stand out from the wall that they are painted on. */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { exterior, interior, pose, rbox, cyl, merge, toolBlock, TOOL_X, AX } from './machine.js';
import { depthMaps, skinMaterial } from './skin.js';
import { Cut, cutTwin, Faces } from './cut.js';

export const HALL = { x: 11, z0: -30.24, z1: 15.12, h: 8.505 };
const BAY = 5.04, REP = 15.12;

/* which inspectable part each outside group belongs to */
const PART_OF = { bed: 'bed', drive: 'cabinet', cover: 'cover', post: 'guardframe', rear: 'guardframe', door: 'guardframe',
  hmi: 'hmi', carriage: 'carriage', barrel: 'barrel', heater: 'heater', throat: 'hopper', hopper: 'hopper', motor: 'drive', robot: 'robot' };
const SEE_THROUGH = ['cover', 'post', 'door', 'barrel', 'heater', 'throat', 'motor'];

export async function loadTextures(onStep) {
  const names = ['front', 'back', 'ends', 'wallL', 'wallR', 'endwall', 'roof', 'floor', 'cav', 'core', 'ficus', 'palm', 'pot1', 'pot2', 'crate', 'blob', 'steel', 'bench'];
  const L = new THREE.TextureLoader(); let n = 0; const T = {};
  await Promise.all(names.map(async k => {
    const t = await L.loadAsync('assets/world/' + k + '.webp');
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; T[k] = t; onStep(++n / names.length);
  }));
  for (const k of ['floor', 'steel']) T[k].wrapS = T[k].wrapT = THREE.RepeatWrapping;
  return T;
}

/* a box standing out of a painted wall, textured by the paint it covers.
   u0..u1, y0..y1 are metres on the wall image; P maps (u, y, depth) to the hall */
function relief(P, W, H, u0, u1, y0, y1, d, pos, uv, idx) {
  const quad = (a, b, c, e, ta, tb, tc, te) => {
    const i = pos.length / 3;
    for (const v of [a, b, c, e]) pos.push(...v);
    for (const t of [ta, tb, tc, te]) uv.push(t[0] / W, t[1] / H);
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  const e = .025, m = Math.min;
  quad(P(u0, y0, d), P(u1, y0, d), P(u1, y1, d), P(u0, y1, d), [u0, y0], [u1, y0], [u1, y1], [u0, y1]);
  quad(P(u0, y0, 0), P(u0, y0, d), P(u0, y1, d), P(u0, y1, 0), [u0 + e, y0], [u0 + e + .01, y0], [u0 + e + .01, y1], [u0 + e, y1]);
  quad(P(u1, y0, d), P(u1, y0, 0), P(u1, y1, 0), P(u1, y1, d), [u1 - e - .01, y0], [u1 - e, y0], [u1 - e, y1], [u1 - e - .01, y1]);
  quad(P(u0, y1, d), P(u1, y1, d), P(u1, y1, 0), P(u0, y1, 0), [u0, y1 - e - .01], [u1, y1 - e - .01], [u1, y1 - e], [u0, y1 - e]);
  quad(P(u0, y0, 0), P(u1, y0, 0), P(u1, y0, d), P(u0, y0, d), [u0, y0 + e], [u1, y0 + e], [u1, y0 + e + .01], [u0, y0 + e + .01]);
}
function reliefMesh(mat, W, H, list) {
  const pos = [], uv = [], idx = [];
  for (const [P, ...a] of list) relief(P, W, H, ...a, pos, uv, idx);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return new THREE.Mesh(g, mat);
}

export function buildHall(T) {
  const g = new THREE.Group(), { x: X, z0, z1, h: H } = HALL;
  const basic = (map, o = {}) => new THREE.MeshBasicMaterial({ map, ...o });
  const mL = basic(T.wallL), mR = basic(T.wallR), mE = basic(T.endwall), mRoof = basic(T.roof);
  const left = k => (u, y, d) => [-X + d, y, z1 - k * REP - u], right = k => (u, y, d) => [X - d, y, z0 + k * REP + u];
  const L = [], R = [], IH = REP * 9 / 16;
  for (let k = 0; k < 3; k++) {
    const a = left(k), b = right(k);
    L.push([a, 0, REP, 0, IH, 0]); R.push([b, 0, REP, 0, IH, 0]);
    for (const [u0, u1] of [[0, .33], [4.69, 5.39], [9.73, 10.43], [14.78, REP]]) { L.push([a, u0, u1, 0, IH, .38]); R.push([b, u0, u1, 0, IH, .38]); }
    L.push([a, 0, REP, 4.68, 4.83, .52]); R.push([b, 0, REP, 4.68, 4.82, .52]);
    for (let i = 0; i < 3; i++) L.push([a, 1.36 + i * BAY, 3.69 + i * BAY, .27, .95, .13]);
    for (const [u0, u1, y0, y1, d] of [[1.19, 2.10, 1.08, 2.40, .32], [2.41, 2.99, 1.30, 2.11, .22], [11.40, 12.80, 1.0, 2.6, .36], [1.58, 1.70, 2.42, 4.68, .07],
      [2.63, 2.75, 2.12, 4.68, .07], [11.99, 12.13, 2.62, 4.68, .07], [8.06, 8.39, 1.15, 1.92, .17], [6.31, 7.45, 0, 2.17, .05]]) R.push([b, u0, u1, y0, y1, d]);
  }
  g.add(reliefMesh(mL, REP, IH, L), reliefMesh(mR, REP, IH, R));

  /* round pipes and the wall duct, wearing the strip of wall painting they came from */
  const pipe = (y0, y1, off, r) => {
    const c = new THREE.CylinderGeometry(r, r, z1 - z0, 20, 1, true); c.rotateX(Math.PI / 2);
    const p = c.attributes.position, uv = c.attributes.uv;
    for (let i = 0; i < p.count; i++) { const f = .08 + .84 * (p.getY(i) / r * .5 + .5); uv.setXY(i, 0, (y0 + f * (y1 - y0)) / IH); }
    /* repeat along the wall in whole paintings */
    const parts = []; for (let k = 0; k < 3; k++) { const q = new THREE.CylinderGeometry(r, r, REP, 20, 1, true); q.rotateX(Math.PI / 2);
      const pp = q.attributes.position, u2 = q.attributes.uv;
      for (let i = 0; i < pp.count; i++) u2.setXY(i, pp.getZ(i) / REP + .5, (y0 + (.08 + .84 * (pp.getY(i) / r * .5 + .5)) * (y1 - y0)) / IH);
      q.translate(X - off, (y0 + y1) / 2, z0 + (k + .5) * REP); parts.push(q); }
    g.add(new THREE.Mesh(mergeGeometries(parts), mR));
  };
  pipe(6.58, 6.95, .62, .2); pipe(5.99, 6.14, .5, .065); pipe(5.64, 5.78, .5, .07); pipe(5.29, 5.43, .5, .07);

  /* end walls */
  const W = 22, EH = W * 9 / 16, E = [];
  for (const P of [(u, y, d) => [-X + u, y, z0 + d], (u, y, d) => [X - u, y, z1 - d]]) {
    E.push([P, 0, W, 0, EH, 0], [P, 7.6, 7.99, 0, 5.2, .28], [P, 14.02, 14.4, 0, 5.2, .28], [P, 7.6, 14.4, 5.17, 5.57, .42], [P, 16.38, 17.62, 0, 2.2, .05]);
  }
  g.add(reliefMesh(mE, W, EH, E));

  /* roof: four paintings along the hall, every other one mirrored */
  const rl = (z1 - z0) / 4, rp = [], ru = [], ri = [];
  for (let k = 0; k < 4; k++) { const a = z0 + k * rl, b = a + rl, i = k * 4; rp.push(-X, H, a, X, H, a, X, H, b, -X, H, b);
    const [p, q] = k % 2 ? [1, 0] : [0, 1]; ru.push(0, p, 1, p, 1, q, 0, q); ri.push(i, i + 1, i + 2, i, i + 2, i + 3); }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rg.setAttribute('uv', new THREE.Float32BufferAttribute(ru, 2)); rg.setIndex(ri);
  g.add(new THREE.Mesh(rg, mRoof));

  /* steel trusses on every pillar pair */
  const st = [], bar = (a, b, r) => { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], 0), l = d.length(); const c = new THREE.BoxGeometry(l, r, r);
    c.rotateZ(Math.atan2(d.y, d.x)); c.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0); return c; };
  const one = [bar([-X + .3, 7.35], [X - .3, 7.35], .15), bar([-X + .3, 8.38], [X - .3, 8.38], .15)];
  for (let i = 0; i < 12; i++) { const a = -X + .5 + i * 1.75, b = a + 1.75; if (b < X) one.push(bar(i % 2 ? [a, 7.4] : [a, 8.35], i % 2 ? [b, 8.35] : [b, 7.4], .075)); }
  const tr = merge(one);
  for (let z = z1; z > z0 - .1; z -= BAY) { const c = tr.clone(); c.translate(0, 0, z); st.push(c); }
  for (const x of [-7.4, -3.4, 3.4, 7.4]) { const b = new THREE.BoxGeometry(.1, .16, z1 - z0); b.translate(x, 8.3, (z0 + z1) / 2); st.push(b); }
  g.add(new THREE.Mesh(merge(st), new THREE.MeshLambertMaterial({ color: 0xd9d8d3, emissive: 0x55544f })));

  /* overhead ducts and bay lamps */
  const mDuct = mR.clone(), dg = [];
  for (const x of [-5.4, 5.4]) for (let k = 0; k < 3; k++) { const q = new THREE.CylinderGeometry(.34, .34, REP, 28, 1, true); q.rotateX(Math.PI / 2);
    const p = q.attributes.position, u = q.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getZ(i) / REP + .5, (6.6 + .33 * (p.getY(i) / .68 + .5)) / IH);
    q.translate(x, 6.92, z0 + (k + .5) * REP); dg.push(q); }
  g.add(new THREE.Mesh(mergeGeometries(dg), mDuct));
  const lamp = [], bulb = [];
  for (let z = z1 - BAY / 2; z > z0; z -= BAY) for (const x of [-2.9, 2.9]) {
    lamp.push(cyl('y', .16, 6.62, 6.95, x, z, 24), cyl('y', .3, 6.42, 6.64, x, z, 28, .16), cyl('y', .012, 6.95, 7.6, x, z, 6)); bulb.push(cyl('y', .27, 6.41, 6.425, x, z, 28)); }
  g.add(new THREE.Mesh(merge(lamp), new THREE.MeshLambertMaterial({ color: 0x8d9296, emissive: 0x2a2b2c })), new THREE.Mesh(merge(bulb), new THREE.MeshBasicMaterial({ color: 0xfff6e2 })));
  return g;
}

/* polished concrete: painted slab plus a soft mirror image of the hall */
export class Floor {
  constructor(T, mirror) {
    const w = HALL.x * 2, l = HALL.z1 - HALL.z0, geo = new THREE.PlaneGeometry(w, l); geo.rotateX(-Math.PI / 2); geo.translate(0, 0, (HALL.z0 + HALL.z1) / 2);
    T.floor.repeat.set(w / 6, l / 6);
    this.on = mirror; this.m = new THREE.Matrix4(); this.cam = new THREE.PerspectiveCamera();
    this.rt = new THREE.WebGLRenderTarget(768, 512, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, type: THREE.HalfFloatType, samples: 0 });
    const mat = new THREE.MeshStandardMaterial({ map: T.floor, roughness: .62, metalness: 0, envMapIntensity: .9 });
    this.u = { tR: { value: this.rt.texture }, mR: { value: this.m }, kR: { value: mirror ? 1 : 0 } };
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, this.u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 mR; varying vec4 vR; varying vec3 vW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvec4 wp=modelMatrix*vec4(position,1.); vW=wp.xyz; vR=mR*wp;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tR; uniform float kR; varying vec4 vR; varying vec3 vW;')
        .replace('#include <opaque_fragment>', `
          vec3 V=normalize(cameraPosition-vW); float c=max(V.y,0.); float F=(.07+.62*pow(1.-c,3.2))*kR;
          float wear=dot(diffuseColor.rgb,vec3(.333)); vec2 ru=vR.xy/vR.w+(wear-.45)*vec2(.012,.03);
          vec3 r=vec3(0.); float lod=2.0+1.6*c; vec2 px=vec2(.0035,.011)*(1.+c);
          r+=textureLod(tR,ru,lod).rgb*.3; r+=textureLod(tR,ru+px,lod).rgb*.175; r+=textureLod(tR,ru-px,lod).rgb*.175;
          r+=textureLod(tR,ru+vec2(0.,2.2*px.y),lod+.7).rgb*.175; r+=textureLod(tR,ru-vec2(0.,2.2*px.y),lod+.7).rgb*.175;
          outgoingLight=mix(outgoingLight,r,clamp(F*(.75+.5*wear),0.,.8));
          #include <opaque_fragment>`);
    };
    this.mesh = new THREE.Mesh(geo, mat); this.mesh.receiveShadow = true;
  }
  update(renderer, scene, cam) {
    if (!this.on) return;
    const v = this.cam, p = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    v.position.set(p.x, -p.y, p.z); v.up.set(up.x, -up.y, up.z).negate(); v.up.set(-up.x, up.y, -up.z);
    v.up.set(up.x, -up.y, up.z); v.lookAt(p.x + dir.x, -p.y - dir.y, p.z + dir.z);
    v.projectionMatrix.copy(cam.projectionMatrix); v.projectionMatrixInverse.copy(cam.projectionMatrixInverse); v.updateMatrixWorld();
    this.m.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    const su = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; this.mesh.visible = false;
    renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(scene, v); renderer.setRenderTarget(null);
    this.mesh.visible = true; renderer.shadowMap.autoUpdate = su;
  }
}

export function crateGeo(w = .6, h = .42, d = .4, t = .022) {
  const p = [], u = [], c = [], ix = [];
  const q = (a, b, cc, e, uv, s) => { const i = p.length / 3; p.push(...a, ...b, ...cc, ...e); u.push(...uv); for (let k = 0; k < 4; k++) c.push(s, s, s); ix.push(i, i + 1, i + 2, i, i + 2, i + 3); };
  const F = [0, 0, 1, 0, 1, .93, 0, .93], x = w / 2, z = d / 2, X = x - t, Z = z - t, B = [.25, .3, .3, .3, .3, .35, .25, .35];
  q([-x, 0, z], [x, 0, z], [x, h, z], [-x, h, z], F, 1); q([x, 0, -z], [-x, 0, -z], [-x, h, -z], [x, h, -z], F, .8);
  q([x, 0, z], [x, 0, -z], [x, h, -z], [x, h, z], F, .9); q([-x, 0, -z], [-x, 0, z], [-x, h, z], [-x, h, -z], F, .9);
  q([X, .03, -Z], [-X, .03, -Z], [-X, h, -Z], [X, h, -Z].map((v, i) => v), F, .45);
  const inn = [[-X, -Z, X, -Z], [X, -Z, X, Z], [X, Z, -X, Z], [-X, Z, -X, -Z]];
  for (const [a, b, e, f] of inn) q([a, .03, b], [e, .03, f], [e, h, f], [a, h, b], F, .42);
  q([-X, .03, Z], [X, .03, Z], [X, .03, -Z], [-X, .03, -Z], B, .35);
  for (const [a, b, e, f] of [[-x, x, Z, z], [-x, x, -z, -Z], [-x, -X, -Z, Z], [X, x, -Z, Z]]) q([a, h, f], [b, h, f], [b, h, e], [a, h, e], B, 1.15);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}

export function buildProps(T, scene) {
  const g = new THREE.Group(); scene.add(g);
  const crate = new THREE.MeshStandardMaterial({ map: T.crate, alphaTest: .5, roughness: .55, vertexColors: true, side: THREE.DoubleSide });
  const wood = new THREE.MeshStandardMaterial({ color: 0xb08a5c, roughness: .9 }), cg = crateGeo();
  const pallet = merge([...[-.36, -.18, 0, .18, .36].map(z => rbox(-.6, .6, .122, .144, z - .05, z + .05, 0)), ...[-.52, 0, .52].flatMap(x => [rbox(x - .07, x + .07, .022, .122, -.4, .4, 0)]), rbox(-.6, .6, 0, .022, -.4, -.3, 0), rbox(-.6, .6, 0, .022, .3, .4, 0), rbox(-.6, .6, 0, .022, -.05, .05, 0)]);
  const blob = (x, z, w, d, o = .75) => { const p = new THREE.PlaneGeometry(w * 1.68, d * 1.68); p.rotateX(-Math.PI / 2); const m = new THREE.Mesh(p, new THREE.MeshBasicMaterial({ map: T.blob, transparent: true, opacity: o, depthWrite: false, toneMapped: false })); m.position.set(x, .006, z); m.renderOrder = 1; g.add(m); return m; };
  const put = (geo, m, x, y, z, ry = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const stack = (x, z, ry, n) => { put(pallet, wood, x, 0, z, ry); blob(x, z, ry ? 1 : 1.4, ry ? 1.4 : 1, .8); const c = Math.cos(ry), s = Math.sin(ry);
    for (let i = 0; i < n; i++) { const a = (i % 4), px = a % 2 ? .305 : -.305, pz = a > 1 ? .205 : -.205; put(cg, crate, x + px * c + pz * s, .144 + Math.floor(i / 4) * .405, z - px * s + pz * c, ry); } };
  stack(-4.9, 1.7, 0, 12); stack(-5.0, -7.2, 0, 8); stack(-5.1, -15.4, 0, 12); stack(6.6, 4.8, 1.57, 10); stack(8.4, 4.9, 1.57, 12); stack(8.3, -11.5, 1.57, 12);
  /* plants by the windows */
  const leaf = t => new THREE.MeshLambertMaterial({ map: t, alphaTest: .42, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: .28 });
  const lf = leaf(T.ficus), lp = leaf(T.palm), p1 = new THREE.MeshStandardMaterial({ map: T.pot1, roughness: .9 }), p2 = new THREE.MeshStandardMaterial({ map: T.pot2, roughness: .8 }), pot = new THREE.BoxGeometry(.62, .62, .62);
  const soil = new THREE.MeshStandardMaterial({ color: 0x33271c, roughness: 1 }), sg = new THREE.PlaneGeometry(.55, .55).rotateX(-Math.PI / 2);
  const plant = (x, z, f, s) => { put(pot, f ? p1 : p2, x, .31, z, .1); put(sg, soil, x, .622, z, .1); blob(x, z, .8, .8, .7);
    const w = (f ? 1.52 : 1.66) * s, h = 1.75 * s; for (let i = 0; i < 4; i++) { const q = put(new THREE.PlaneGeometry(w, h), f ? lf : lp, x, .6 + h / 2 - .02, z, i * Math.PI / 4 + .3); q.castShadow = i === 0; } };
  plant(-9.6, 5.0, 1, 1.1); plant(-9.5, 3.9, 0, .85); plant(-9.6, .2, 0, 1.15); plant(-9.5, -5.2, 1, 1); plant(-9.6, -10.2, 0, 1); plant(9.6, 9.8, 1, 1.15); plant(-9.6, -15.4, 1, 1.1); plant(4.3, -29.2, 0, 1.1);
  /* painted walkways */
  const lines = []; const ln = (x0, x1, z0, z1) => { const p = new THREE.PlaneGeometry(x1 - x0, z1 - z0); p.rotateX(-Math.PI / 2); p.translate((x0 + x1) / 2, .004, (z0 + z1) / 2); lines.push(p); };
  for (const z of [0, -8.5, -17]) { ln(-6.2, 6.0, z + 2.75, z + 2.85); ln(-6.2, 6.0, z - 1.95, z - 1.85); ln(-6.2, -6.1, z - 1.9, z + 2.8); ln(5.9, 6.0, z - 1.9, z + 2.8); }
  ln(-6.2, 6.0, 4.55, 4.65); ln(-7.6, -7.5, HALL.z0 + 1, HALL.z1 - 1); ln(7.4, 7.5, HALL.z0 + 1, HALL.z1 - 1);
  const lm = new THREE.Mesh(mergeGeometries(lines), new THREE.MeshStandardMaterial({ color: 0xe3b01d, roughness: .7, transparent: true, opacity: .82, depthWrite: false })); lm.receiveShadow = true; g.add(lm);
  return { g, blob, crateMat: crate };
}

/* ---------------------------------------------------------------- machines */
export function buildMachines(T, renderer, scene) {
  const ext = exterior(), depth = depthMaps(renderer, Object.values(ext));
  const std = (color, metalness, roughness, o = {}) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...o });
  const C = new Cut(), basic = c => new THREE.MeshBasicMaterial({ color: c });
  const M = { cut: C, chrome: std(0xe2e6ea, 1, .13), dark: std(0x3b424d, .35, .45), platen: std(0x565d66, .55, .42), cast: std(0x6d747d, .6, .42), link: std(0xa6adb4, .75, .34), tool: std(0xd0d4d8, .85, .34), tool2: std(0xe8ecef, .9, .27), tool2b: std(0xeef1f3, .92, .2), tool2a: std(0xe8ecef, .9, .27), insert: std(0xd4d8db, .95, .14),
    faceCav: std(0xffffff, .35, .32, { map: T.cav }), faceCore: std(0xffffff, .35, .32, { map: T.core }), brass: std(0xc79c4e, .95, .28), steel: std(0x9a9ea3, .9, .35), screw: std(0xc4c8cc, .95, .24), pin: std(0xe2e6ea, 1, .13), pinB: std(0xe2e6ea, 1, .13), ring: std(0xc08a45, .9, .3), yellow: std(0xf2b90c, .1, .45),
    hoseBlue: std(0x1f5fc4, 0, .38), hoseRed: std(0xc02418, 0, .38), belt: std(0x256b45, 0, .75), alu: std(0xc3c7ca, .8, .38), cAlu: std(0xc3c7ca, .8, .38), cDark: std(0x3b424d, .35, .45), lamp: basic(0xffffff),
    water: basic(0x3fa9ff), glass: std(0xdfeef2, 0, .04, { transparent: true, opacity: .1, depthWrite: false, envMapIntensity: 1.6 }),
    melt: basic(0xff8a2a), runny: basic(0xff8a2a), bore: basic(0xff8a2a), throat: basic(0xefe9dc), pellet: std(0xf1ece0, 0, .4), copper: std(0xc4713a, .85, .35), steelB: std(0x8f959b, .85, .4), cast2: std(0x7d848c, .5, .45), red: std(0xb8281e, .1, .4), blue: std(0x2d5c94, .15, .45), oil: std(0x9a6a1c, 0, .15), grey: std(0xc9ccd0, .15, .5), panel: std(0xe6e7e4, .05, .6), blackS: std(0x24272c, .1, .5), led: basic(0x37e08a), pcb: std(0x14663f, .1, .45) };
  for (const k of ['tool', 'tool2', 'tool2a', 'tool2b']) { M[k].map = T.steel; M[k].ground = true; } M.bench = T.bench;
  /* how each of them looks where it is cut. A higher level wins where solids overlap */
  const NO = { never: true }, OPEN = { open: true }, CAPS = { chrome: { cap: 0xdfe3e7 }, dark: { cap: 0x6a7380 }, platen: { cap: 0x8b939c }, cast: { cap: 0x949ba3 }, link: { cap: 0xb9c0c7 }, tool: { cap: 0xb4bbc2 }, tool2: { cap: 0xc9cfd5 }, tool2b: { cap: 0xc4cad1 }, tool2a: { cap: 0xc4cad1, nat: true }, insert: { cap: 0xa9bccd, lvl: 2 },
    faceCav: OPEN, faceCore: OPEN, brass: { cap: 0xd9b463, lvl: 3 }, steel: { cap: 0xb0a99a, lvl: 1 }, screw: NO, pin: NO, belt: NO, cAlu: NO, cDark: NO, lamp: OPEN, glass: OPEN, pinB: { cap: 0xe6eaee, lvl: 5 }, ring: { cap: 0xd9a45c, lvl: 3 },
    hoseBlue: { cap: 0x4a86e0, mode: 'flat', lvl: 2 }, hoseRed: { cap: 0xe05548, mode: 'flat', lvl: 2 }, alu: { cap: 0xcfd3d6 }, water: { cap: 0x4db4ff, mode: 'flat', lvl: 4 }, pellet: OPEN, melt: { cap: 0xff8a2a, mode: 'flat', lvl: 6 }, runny: { cap: 0xff8a2a, mode: 'flat', lvl: 6 }, bore: { mode: 'bore', lvl: 3 }, throat: { mode: 'bore', lvl: 2 }, copper: { cap: 0xd98a50, lvl: 3 }, steelB: { cap: 0xa9afb5, lvl: 4 }, cast2: { cap: 0x9aa1a8, lvl: 2 }, red: { cap: 0xd4564c, lvl: 2 }, blue: { cap: 0x6f97c4, lvl: 1 }, oil: { cap: 0xb98a35, mode: 'flat', lvl: 2 }, grey: { cap: 0xd5d8db, lvl: 1 }, panel: { cap: 0xe6e7e4, mode: 'flat' }, blackS: { cap: 0x3a3e44, mode: 'flat', lvl: 1 }, led: { cap: 0x37e08a, mode: 'flat' }, pcb: { cap: 0x1f7d50, mode: 'flat' } };
  const capOf = new Map(Object.entries(CAPS).map(([k, o]) => [M[k], o]));
  const tex = T, all = [];
  const mats = {}; const look = { hopper: { roughness: .3, metalness: .25 }, barrel: { roughness: .35, metalness: .3 }, heater: { roughness: .4, metalness: .25 }, carriage: { roughness: .4, metalness: .15 } };
  for (const z of [0, -8.5, -17]) {
    const g = new THREE.Group(); g.position.z = z; const main = z === 0, X = {};
    for (const [k, geo] of Object.entries(ext)) {
      const m = new THREE.Mesh(geo, main ? skinMaterial(tex, depth, look[k]) : (mats[k] ||= skinMaterial(tex, depth, look[k])));
      m.castShadow = m.receiveShadow = true; m.userData.part = PART_OF[k]; m.userData.group = k; g.add(m); X[k] = m;
    }
    const R = interior(M); g.add(R.g); scene.add(g); all.push({ g, X, R, z });
    R.setProduct({ type: 'strip', L: .12, W: .06, h: .002 }, 2, 'PP');
    pose(R, { open: main ? 1 : (z === -17 ? 1 : 0), eject: 0, fill: 1, screwX: 0, turn: 0, showPart: false });
    R.xrayOnly.forEach(m => { m.visible = false; });
  }
  const me = all[0]; me.others = all.slice(1); me.M = M; me.C = C; me.cutZ = null;
  /* swap every material for its cuttable twin while the machine is open */
  const SK = { barrel: { nat: false, cap: 0xa7aeb6, lvl: 2 }, heater: { nat: false, cap: 0xc99a6c, lvl: 1 }, throat: { nat: false, cap: 0x8d959e }, cover: { cap: 0xdad8cf }, motor: { cap: 0xdad8cf }, hopper: { cap: 0xd3d7db }, hmi: { cap: 0xdad8cf, mode: 'flat' } };
  const twins = new Map(); for (const k of Object.keys(me.X)) capOf.set(me.X[k].material, { nat: true, cap: 0x9aa2ad, ...SK[k] });
  const twin = m => { const o = capOf.get(m); if (!o || o.never) return m; if (!twins.has(m)) twins.set(m, cutTwin(m, C)); return twins.get(m); };
  const faces = new Faces(C, me.g), cap = () => { const l = []; me.g.traverse(o => { const k = o.isMesh && !o.userData.inst && o.userData.m0, c = k && capOf.get(k); if (c && !c.never && !c.open) l.push([o, k, c]); }); faces.show(l, [-4, 4, 0, 4.4]); };
  me.capOf = capOf; me.R.g.traverse(o => { if (o.isMesh) o.userData.m0 = o.material; }); for (const m of Object.values(me.X)) m.userData.m0 = m.material;
  me.solid = z => { const on = z !== null, was = me.cutZ !== null; me.cutZ = z; C.z(on ? z : 99); if (on) faces.at(z); if (on === was) return;
    me.g.traverse(o => { if (o.isMesh && o.userData.m0) o.material = on ? twin(o.userData.m0) : o.userData.m0; }); on ? cap() : faces.hide(); inner(); };
  me.whole = o => o.material && !(o.material.clippingPlanes && o.material.clippingPlanes.length);
  me.R.g.traverse(o => { if (o.isInstancedMesh) o.userData.m0 = o.material; });
  me.R.onBuild = list => { list.forEach(o => { o.userData.m0 = o.material; if (me.cutZ !== null) o.material = twin(o.material); if (me.isX) thin(o, true); }); if (me.cutZ !== null) cap(); };
  const inner = () => { const on = me.isX || me.cutZ !== null; me.R.xrayOnly.forEach(m => { m.visible = on; }); me.R.lines.forEach(m => { m.visible = on; }); };
  const thin = (o, on) => { if (o.isMesh && ['mould-cav', 'mould-core'].includes(o.userData.part)) {
    if (!o.userData.thin) { o.userData.thin = o.userData.m0.clone(); Object.assign(o.userData.thin, { transparent: true, opacity: .2, depthWrite: false }); }
    o.material = on ? o.userData.thin : o.userData.m0; o.renderOrder = on ? 4 : 0; } };
  me.xray = on => {
    for (const k of SEE_THROUGH) { const m = me.X[k].material; m.transparent = on; m.opacity = on ? .13 : 1; m.depthWrite = !on; m.needsUpdate = true; me.X[k].castShadow = !on; me.X[k].renderOrder = on ? 5 : 0; }
    if (on && me.cutZ !== null) me.solid(null);
    me.isX = on; me.R.g.traverse(o => thin(o, on)); inner();
  };
  me.door = f => { me.X.door.position.x = me.R.glass.position.x = -1.58 * f; };
  /* live screen */
  const cv = document.createElement('canvas'); cv.width = 440; cv.height = 512; const st = new THREE.CanvasTexture(cv); st.colorSpace = THREE.SRGBColorSpace; st.anisotropy = 8;
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(.318, .378), new THREE.MeshBasicMaterial({ map: st })); scr.position.set(.01, 1.805, .9285); scr.userData.part = 'hmi'; me.g.add(scr);
  me.screen = { cv, tex: st, mesh: scr };
  const light = new THREE.PointLight(0xfff4e4, 1.1, 2.6, 1.6); light.position.set(-1.1, 2.1, .5); me.g.add(light); me.light = light;
  return me;
}

/* the mould rack, the overhead crane that carries the moulds, and the table where one
   sample of every product ends up. signs: one picture per product */
export const RACK = { x: -5.6, z: 4.3 }, TABLE = { x: 4.55, z: 3.75, h: .86 };
export function buildTooling(M, scene, keys, signs, blob) {
  const g = new THREE.Group(); scene.add(g); const std = (color, metalness, roughness) => new THREE.MeshStandardMaterial({ color, metalness, roughness });
  const add = (l, m, to = g) => { const q = new THREE.Mesh(Array.isArray(l) ? merge(l) : l, m); q.castShadow = q.receiveShadow = true; to.add(q); return q; };
  const blue = std(0x1f4f9c, .2, .45), orange = std(0xe06a1b, .1, .5), steel = std(0x9ba1a8, .7, .4), yellow = std(0xf0b400, .1, .5), dark = std(0x2c3138, .4, .5), black = std(0x1b1e22, .3, .6), wood = std(0xb98f5d, 0, .7);
  /* rack: two shelves, three bays, facing the machine */
  const { x: rx, z: rz } = RACK, zs = [-1.52, -.51, .51, 1.52], hs = [.20, 1.34];
  add(zs.flatMap(z => [-.42, .42].map(x => rbox(rx + x - .04, rx + x + .04, 0, 2.5, rz + z - .035, rz + z + .035, .006))), blue);
  add([...hs, 2.42].flatMap(y => [-.42, .42].map(x => rbox(rx + x - .03, rx + x + .03, y - .13, y - .02, rz - 1.5, rz + 1.5, .006))), orange);
  add(hs.map(y => rbox(rx - .43, rx + .43, y - .02, y, rz - 1.5, rz + 1.5, 0)), steel);
  add(hs.flatMap(y => Array.from({ length: 15 }, (_, i) => cyl('z', .012, rz - 1.47, rz + 1.47, rx - .40 + i * .057, y + .002, 8))), steel);
  blob(rx, rz, 1.1, 3.4, .85);
  const slot = k => { const i = keys.indexOf(k); return new THREE.Vector3(rx, hs[i < 3 ? 1 : 0] + .012 + .424, rz + (1 - i % 3) * 1.015); };
  const blocks = {}, hits = [], hm = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  for (const k of keys) { const b = toolBlock(M, new THREE.MeshBasicMaterial({ map: signs[k] })); b.position.copy(slot(k)); b.rotation.y = Math.PI / 2; g.add(b); blocks[k] = b; const h = new THREE.Mesh(new THREE.BoxGeometry(.8, .9, .8), hm); h.userData.part = 'rack'; h.userData.k = k; b.add(h); hits.push(h); }
  /* overhead travelling crane */
  add([-10.05, 10.05].map(x => rbox(x - .11, x + .11, 5.62, 5.92, HALL.z0 + .3, HALL.z1 - .3, .01)), yellow);
  const bridge = new THREE.Group(), cart = new THREE.Group(); g.add(bridge); bridge.add(cart);
  add([rbox(-10.1, 10.1, 5.98, 6.34, -.15, .15, .01)], yellow, bridge); add([-10.05, 10.05].map(x => rbox(x - .14, x + .14, 5.93, 6.12, -.8, .8, .02)), dark, bridge);
  add([rbox(-.34, .34, 5.62, 5.96, -.24, .24, .03), cyl('x', .13, -.52, -.34, 5.8, 0, 24)], dark, cart); add([rbox(-.12, .16, 5.70, 5.88, .24, .262, .01)], yellow, cart);
  const rope = add([cyl('y', .008, 0, 1, -.05, 0, 8), cyl('y', .008, 0, 1, .05, 0, 8)], black, cart), hook = new THREE.Group(); cart.add(hook);
  add([rbox(-.09, .09, 0, .16, -.05, .05, .02)], yellow, hook); add(new THREE.TorusGeometry(.045, .013, 10, 24, 4.6).rotateZ(-.7).translate(0, -.05, 0), steel, hook);
  const sling = add([-1, 1].map(s => { const c = new THREE.CylinderGeometry(.008, .008, .40, 8); c.rotateZ(s * .415); c.translate(s * .08, -.25, 0); return c; }), black, hook);
  /* y: height of the hook; loaded: the slings show */
  const crane = (x, y, z, turn, loaded) => { bridge.position.z = z; cart.position.x = x; hook.position.y = y; hook.rotation.y = turn; sling.visible = loaded; rope.position.y = y + .15; rope.scale.y = Math.max(.01, 5.65 - y - .15); };
  crane(rx + 1.1, 4.4, rz, Math.PI / 2, false);
  /* sample table */
  const T = TABLE; add([rbox(T.x - 1.0, T.x + 1.0, T.h - .035, T.h, T.z - .28, T.z + .28, .008)], wood); { const q = add(new THREE.PlaneGeometry(1.984, .544).rotateX(-Math.PI / 2).translate(T.x, T.h + .0008, T.z), new THREE.MeshStandardMaterial({ map: M.bench, roughness: .6 })); q.castShadow = false; } add([-.94, .94].flatMap(x => [-.23, .23].map(z => rbox(T.x + x - .025, T.x + x + .025, 0, T.h - .035, T.z + z - .025, T.z + z + .025, .004))), steel); add([rbox(T.x - .94, T.x + .94, .2, .23, T.z - .22, T.z + .22, .004)], steel); blob(T.x, T.z, 2.1, .8, .7);
  const c = document.createElement('canvas'); c.width = 512; c.height = 64; const q = c.getContext('2d'); q.fillStyle = '#16273b'; q.fillRect(0, 0, 512, 64); q.fillStyle = '#fff'; q.font = '700 32px Inter,Arial,sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText('One sample of every product', 256, 34); const ct = new THREE.CanvasTexture(c); ct.colorSpace = THREE.SRGBColorSpace;
  const sg = new THREE.Mesh(new THREE.PlaneGeometry(.72, .09), new THREE.MeshBasicMaterial({ map: ct })); sg.position.set(T.x, T.h - .10, T.z + .284); g.add(sg); add(rbox(T.x - .37, T.x + .37, T.h - .15, T.h - .05, T.z + .27, T.z + .282, 0), dark);
  const spot = k => new THREE.Vector3(T.x + (keys.indexOf(k) - 2.5) * .325, T.h + .002, T.z);
  return { g, slot, blocks, hits, crane, spot, home: new THREE.Vector3(TOOL_X, AX, 0) };
}

export const BLOCKERS = [
  { x0: 1.18, x1: 1.66, z0: 1.8, z1: 2.1 }, { x0: -2.74, x1: -2.26, z0: 2.05, z1: 2.35 },
  { x0: RACK.x - .5, x1: RACK.x + .5, z0: RACK.z - 1.6, z1: RACK.z + 1.6 }, { x0: TABLE.x - 1, x1: TABLE.x + 1, z0: TABLE.z - .3, z1: TABLE.z + .3 },
  ...[0, -8.5, -17].flatMap(z => [{ x0: -3.75, x1: 3.75, z0: z - .95, z1: z + .97 }, { x0: -1.42, x1: -.44, z0: z + .9, z1: z + 2.55 }]),
  { x0: -5.6, x1: -4.2, z0: 1.2, z1: 2.2 }, { x0: -5.7, x1: -4.3, z0: -7.7, z1: -6.7 }, { x0: -5.8, x1: -4.4, z0: -15.9, z1: -14.9 },
  { x0: 6.1, x1: 7.1, z0: 4.1, z1: 5.5 }, { x0: 7.9, x1: 8.9, z0: 4.2, z1: 5.6 }, { x0: 7.8, x1: 8.8, z0: -12.2, z1: -10.8 }
];
