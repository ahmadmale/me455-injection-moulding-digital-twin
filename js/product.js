/* product.js - the things the machine actually makes: lids and a phone case here,
   round products in revolve.js.

   A container lid: a flat wall of the thickness the solver uses, with a rim
   and stiffening ribs drawn round it. The flat wall is what physics.js
   calculates; the rim and ribs are there so that it is a real object.
   It carries the marks that this mould would leave on it, each where the
   gate, the ejector pins, the vents and the parting plane really are.
   Local axes: x through the wall (rim towards -x, show side +x), y along the
   flow, z across. The geometry is one closed solid, so it can be cut. */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { inject } from './cut.js';
import { shapeOf, roundPart, depthMap, engraving, pinsR, roundTraces, ROUND, ROUND_FACE, ROUND_COLOR, ROUND_ROUGH, ROUND_NORMAL } from './revolve.js';

/* how many, how large and where in the mould, all in drawn metres */
const NOUN = { strip: 'lid', disc: 'lid', case: 'phone case', cup: 'cup', cap: 'thermos cap', gear: 'gear' };
export function layout(geo, n) {
  const shape = geo.shape || geo.type;
  if (['cup', 'cap', 'gear'].includes(shape)) {
    const p = { shape, noun: NOUN[shape], round: true, disc: true, real: geo, n: Math.min(4, Math.max(1, Math.round(n))), gap: .022, at: [] }; shapeOf(p, geo);
    const rows = p.n > 1, cols = p.n > 2; for (let i = 0; i < p.n; i++) p.at.push({ y: rows ? (i % 2 ? -1 : 1) * (p.Rm + .022) : 0, z: cols ? (i < 2 ? -1 : 1) * (p.Rm + .020) : 0, dir: 1 });
    p.key = [shape, p.n, p.D, p.T, p.Rm].map(v => +v === v ? v.toFixed(5) : v).join(); return p;
  }
  const phone = shape === 'case';
  const disc = geo.type === 'disc', L = disc ? 2 * geo.R : geo.L, W = disc ? 2 * geo.R : geo.W;
  n = Math.min(4, Math.max(1, Math.round(n)));
  const rows = n > 1 ? 2 : 1, cols = n > 2 ? 2 : 1, mH = rows === 2 ? .30 : disc ? .48 : .34, mW = cols === 2 ? .25 : .46;
  const k = Math.min(2.5, mH / L, mW / W), H = L * k, B = W * k, T = Math.max(.0016, geo.h * k), D = Math.min(.05, Math.max((phone ? .13 : .2) * Math.min(H, B), 3.2 * T));
  const gap = .022, at = [];
  for (let i = 0; i < n; i++) {
    const row = rows === 2 ? (i % 2 ? -1 : 1) : 1, col = cols === 2 ? (i < 2 ? -1 : 1) : 0;
    at.push({ y: rows === 1 && disc ? 0 : row * (H / 2 + gap), z: col * (B / 2 + .02), dir: row });
  }
  return { shape, noun: NOUN[shape], ribs: !phone, gx: D, travel: Math.max(.085, D + .02), eject: 'pins', disc, n, k, H, W: B, T, D, gap, at, r: disc ? H / 2 : Math.min(.022, B * .22, H * .22), hole: phone ? { y: .365 * H, r: Math.min(.019, B * .15, H * .08) } : { y: (disc ? .34 : .36) * H, r: Math.min(.011, B * .09, H * .06) }, key: [shape, n, H, B, T, D].map(v => +v === v ? v.toFixed(5) : v).join() };
}

/* outline of the lid, moved inwards by d */
export function outline(p, d, seg = 10) {
  const a = p.H / 2 - d, b = p.W / 2 - d, r = Math.max(.0006, p.r - d), pts = [], n = p.disc ? 24 : seg;
  for (const [sy, sz, q] of [[1, 1, 0], [1, -1, 1], [-1, -1, 2], [-1, 1, 3]])
    for (let i = 0; i <= n; i++) {
      const t = (q + i / n) * Math.PI / 2, c = Math.cos(t), s = Math.sin(t);   /* z = cos, y = sin, turning from +z to +y */
      pts.push([sy * (a - r) + r * s, sz * (b - r) + r * c]);
    }
  return pts;
}

const boxG = (x0, x1, y0, y1, z0, z1) => { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return g.toNonIndexed(); };

export const partGeo = (p, flash) => p.round ? roundPart(p, flash) : lid(p, flash);
export function lid(p, flash) {
  const { T, D } = p, f = Math.min(T * .9, .006), fi = Math.min(T * .5, .004), prof = [];
  prof.push([-.0005, 0], [-.0010, .0004], [-.0010, .0012], [0, .0018]);              /* the bead is the parting line */
  for (let i = 0; i <= 5; i++) { const t = i / 5 * Math.PI / 2; prof.push([f * (1 - Math.cos(t)), D - f + f * Math.sin(t)]); }
  const inner = []; for (let i = 0; i <= 4; i++) { const t = i / 4 * Math.PI / 2; inner.push([T + fi - fi * Math.sin(t), D - T - fi + fi * Math.cos(t)]); }
  const pos = [], tri = (a, b, c) => pos.push(...a, ...b, ...c);
  const ring = ([d, x]) => outline(p, d).map(([y, z]) => [x, y, z]);
  const strip = (A, B, s) => { for (let i = 0; i < A.length; i++) { const j = (i + 1) % A.length; if (s) { tri(A[i], B[i], B[j]); tri(A[i], B[j], A[j]); } else { tri(A[i], B[j], B[i]); tri(A[i], A[j], B[j]); } } };
  /* flat faces, with the hanging hole through them */
  const hr = Array.from({ length: 28 }, (_, i) => [p.hole.y + p.hole.r * Math.sin(i / 28 * 2 * Math.PI), p.hole.r * Math.cos(i / 28 * 2 * Math.PI)]);
  const face = (A, x, s) => { const v = a => new THREE.Vector2(a[0], a[1]), c = A.map(q => v([q[2], q[1]])), h = hr.map(q => v([q[1], q[0]])).reverse(), all = [...c, ...h];
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(c, [h])) { const P = [all[i], all[j], all[k]].map(q => [x, q.y, q.x]), up = (P[1][1] - P[0][1]) * (P[2][2] - P[0][2]) - (P[1][2] - P[0][2]) * (P[2][1] - P[0][1]) > 0; up !== s ? tri(...P) : tri(P[0], P[2], P[1]); } };
  const R = prof.map(ring); for (let i = 0; i < R.length - 1; i++) strip(R[i], R[i + 1], true); face(R[R.length - 1], D, false);
  const I = inner.map(ring); face(I[0], D - T, true); for (let i = 0; i < I.length - 1; i++) strip(I[i], I[i + 1], true);
  const rim = ring([T, 0]); strip(I[I.length - 1], rim, true); strip(rim, R[0], true);
  for (let i = 0; i < 28; i++) { const a = hr[i], b = hr[(i + 1) % 28], q = (v, x) => [x, v[0], v[1]]; tri(q(a, D - T), q(b, D), q(a, D)); tri(q(a, D - T), q(b, D - T), q(b, D)); }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); smooth(g, .75);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  /* stiffening ribs under the wall, and the ring marks left by the ejector pins */
  const b = T * .3, h = Math.min(D * .4, D - T - .002), x0 = D - T - h, x1 = D - T * .7, a = p.H / 2 - T * 1.02, c = p.W / 2 - T * 1.02, add = [];
  if (h > .002 && p.ribs) {
    const q = p.disc ? .84 : 1, w = p.W / 4; for (const z of [-w, w]) add.push(boxG(x0, x1, -a * q, a * q, z - b, z + b));
    for (const y of p.disc ? [-w, w] : [-a / 2, 0, a / 2]) add.push(boxG(x0, x1, y - b, y + b, -c * q, c * q));
  }
  for (const [y, z] of pinSpots(p)) { const m = new THREE.CylinderGeometry(PIN, PIN + .0002, .0010, 32); m.rotateZ(Math.PI / 2); m.translate(D - T - .0003, y, z); add.push(m.toNonIndexed()); }
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  if (!p.disc) { /* film gate, broken off along the edge: a rough torn strip */
    const n = 46, w = .8 * p.W / n; for (let i = 0; i < n; i++) { const z = -.4 * p.W + i * w; add.push(boxG(.0012 + rnd() * .0006, Math.max(.0026, T * .5) - rnd() * .0008, -p.H / 2 - .0007 - rnd() * .0016, -p.H / 2 + .001, z, z + w * 1.02)); }
  } else { /* pin gate: a small crater with the torn stub in it */
    const m = new THREE.CylinderGeometry(.0022, .0034, .0030, 18, 1); const P = m.attributes.position; for (let i = 0; i < P.count; i++) if (P.getY(i) > 0) P.setY(i, P.getY(i) + (rnd() - .5) * .0016); m.rotateZ(-Math.PI / 2); m.translate(D + .0006, 0, 0); m.computeVertexNormals(); add.push(m.toNonIndexed()); }
  /* where the air left: thin tongues of plastic that crept into the vents */
  for (const [y, z, a] of ventSpots(p)) { const m = new THREE.BoxGeometry(.0007, .0052, .0085); m.rotateX(a); m.translate(.0007, y, z); add.push(m.toNonIndexed()); }
  if (flash) { const s = new THREE.Shape(); outline(p, 0).forEach(([y, z], i, A) => { const w = 1.05 + .05 * Math.sin(i * 1.7) + .035 * Math.sin(i * .6 + 1), Y = y * (1 + (w - 1) * p.W / p.H), Z = z * w; i ? s.lineTo(Z, Y) : s.moveTo(Z, Y); });
    const hole = new THREE.Path(); outline(p, T * .5).forEach(([y, z], i) => { i ? hole.lineTo(z, y) : hole.moveTo(z, y); }); s.holes.push(hole);
    const e = new THREE.ExtrudeGeometry(s, { depth: .0012, bevelEnabled: false }); e.rotateY(-Math.PI / 2); e.scale(1, 1, 1); e.translate(.0013, 0, 0); add.push(e.index ? e.toNonIndexed() : e); }
  for (const m of add) for (const k of Object.keys(m.attributes)) if (!['position', 'normal', 'uv'].includes(k)) m.deleteAttribute(k);
  g = mergeGeometries([g, ...add], false);
  const P = g.attributes.position, N = g.attributes.normal, uv = g.attributes.uv; for (let i = 0; i < P.count; i++) if (N.getX(i) < .5) uv.setXY(i, .01, .01); else uv.setXY(i, .5 - P.getZ(i) / p.W, .5 + P.getY(i) / p.H);
  g.computeBoundingSphere(); g.computeBoundingBox(); return g;
}
/* average normals only across shallow angles, so that corners stay crisp */
function smooth(g, lim) {
  const P = g.attributes.position, N = g.attributes.normal, m = new Map(), out = new Float32Array(N.count * 3), key = i => [P.getX(i), P.getY(i), P.getZ(i)].map(v => Math.round(v * 5e4)).join();
  for (let i = 0; i < P.count; i++) { const k = key(i); m.has(k) ? m.get(k).push(i) : m.set(k, [i]); }
  for (const l of m.values()) for (const i of l) { let x = 0, y = 0, z = 0; for (const j of l) { if (N.getX(i) * N.getX(j) + N.getY(i) * N.getY(j) + N.getZ(i) * N.getZ(j) > lim) { x += N.getX(j); y += N.getY(j); z += N.getZ(j); } } const s = Math.hypot(x, y, z) || 1; out.set([x / s, y / s, z / s], i * 3); }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
}
export const PIN = .0075;
export const pinSpots = p => p.round ? pinsR(p) : (p.disc ? [-.14, .14] : [-.34, .13]).flatMap(a => [-.365, .365].map(b => [a * p.H, b * p.W]));
export const ventSpots = p => p.disc ? [.5, 1.6, 2.64, 3.7, 4.78, 5.8].map(t => [Math.sin(t) * (p.r + .0014), Math.cos(t) * (p.r + .0014), -t + Math.PI / 2 + Math.PI]) : [-.32, -.16, 0, .16, .32].map(b => [p.H / 2 + .0014, b * p.W, 0]);

/* lettering cut into the steel, so raised on the part. One picture for the show
   side, one for the underside (date clock, cavity number, material code) */
const pics = new Map();
function picture(p, code, cav, under) {
  const k = [under ? cav : 0, code, p.H.toFixed(4), p.W.toFixed(4), under].join(); if (pics.has(k)) return pics.get(k);
  const c = document.createElement('canvas'), X = 768, Y = Math.min(1536, Math.round(768 * p.H / p.W)); c.width = X; c.height = Y; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, X, Y);
  const m = X / p.W * 1e-3; g.setTransform(m, 0, 0, Y / p.H * 1e-3, X / 2, Y / 2); g.fillStyle = g.strokeStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineCap = 'round'; g.filter = 'blur(1.1px)';   /* now in drawn millimetres */
  const f = (t, x, y, s, w = 700) => { g.font = `${w} ${s}px Inter,Arial,sans-serif`; g.fillText(t, x, y); }, circ = (x, y, a, w) => { g.lineWidth = w; g.beginPath(); g.arc(x, y, a, 0, 7); g.stroke(); };
  if (!under) { const a = .38 * Math.min(p.W, p.H * .56) * 1e3; if (p.disc) { circ(0, 0, a * 1.02, 1.1); f('ME455', 0, -a * .52, a * .36, 800); f(code, 0, a * .54, a * .26); } else { circ(0, 0, a, 1.1); f('ME455', 0, -a * .1, a * .46, 800); f(code, 0, a * .42, a * .28); } }
  else { const a = Math.min(20, 72 * p.H, 170 * p.W), y = .12 * p.H * 1e3;
    /* date clock: months round the edge, arrow at the month, year in the middle */
    circ(0, y, a, .7); circ(0, y, a * .56, .6); for (let i = 1; i <= 12; i++) { const t = i / 12 * 2 * Math.PI; f(i, Math.sin(t) * a * .79, y - Math.cos(t) * a * .79, a * .24); }
    f('2', -a * .27, y, a * .42); f('6', a * .27, y, a * .42); g.lineWidth = .9; g.beginPath(); g.moveTo(0, y + a * .3); g.lineTo(0, y - a * .46); g.moveTo(-a * .13, y - a * .28); g.lineTo(0, y - a * .46); g.lineTo(a * .13, y - a * .28); g.stroke();
    /* material triangle and cavity number */
    const b = a * .62, x0 = -a * .55; g.lineWidth = 1; g.lineJoin = 'round'; for (let i = 0; i < 3; i++) { const t = i * 2 * Math.PI / 3 - Math.PI / 2, u = t + 2 * Math.PI / 3, P = (q, e) => [x0 + Math.cos(q) * e, -y + Math.sin(q) * e], A = P(t, b), B = P(u, b); g.beginPath(); g.moveTo(A[0] + (B[0] - A[0]) * .16, A[1] + (B[1] - A[1]) * .16); g.lineTo(A[0] + (B[0] - A[0]) * .84, A[1] + (B[1] - A[1]) * .84); g.stroke(); }
    f({ PP: 5, PS: 6, 'PE-HD': 2, 'PE-LD': 4, PVC: 3 }[code] || 7, x0, -y + 1, b * .72); f(code, x0, -y + b * .95, b * .42); circ(a * .72, -y, a * .36, .8); f(cav, a * .72, -y + .4, a * .42, 800); }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; pics.set(k, t); if (pics.size > 40) pics.delete(pics.keys().next().value); return t;
}

/* The plastic. On a cut face it shows what the solver knows about the inside:
   the temperature through the wall, or the stress frozen into it. */
const HEAT = `
uniform float uFill,uMode,uTau,uD,uT,uDisc,uSgn; uniform vec4 uSz; uniform vec3 uPlastic; uniform vec4 uRib,uHole,uMk; uniform vec2 uPn[4]; uniform sampler2D uTa,uTb; uniform mat3 normalMatrix; varying vec3 cN;
vec3 heat(float v){ v=clamp(v,0.,1.); vec3 a=vec3(.10,.22,.62),b=vec3(.12,.66,.84),c=vec3(.99,.86,.28),d=vec3(.98,.45,.09),e=vec3(.80,.08,.05);
  return v<.25?mix(a,b,v*4.):v<.5?mix(b,c,v*4.-1.):v<.75?mix(c,d,v*4.-2.):mix(d,e,v*4.-3.); }
float wall(vec3 L){ float s; if(uDisc>.5) s=uSz.x-length(L.yz); else { vec2 q=abs(L.yz)-(uSz.xy-uSz.z); s=-(length(max(q,0.))+min(max(q.x,q.y),0.)-uSz.z); } s=min(s,length(uSgn*L.yz-uHole.xy)-uHole.z); return min(uD-L.x,s)/uT; }
float rib(vec3 L){ if(L.x<uD-uT-uRib.x) return 9.; float d=abs(abs(L.z)-uRib.w); d=uDisc>.5?min(d,abs(abs(L.y)-uRib.w)):min(d,min(abs(L.y),abs(abs(L.y)-uRib.z))); return d/uRib.y; }
float front(vec3 L){ return uDisc>.5 ? length(L.yz)/uSz.x : ((uSgn*L.y+uSz.x)/(2.*uSz.x)+.09*L.z*L.z/(uSz.y*uSz.y))/1.09; }`;
/* The marks, as heights above the skin in metres. q = (along the flow, across).
   uMk: depth of the sinks, strength of flow marks and weld line, -, gate torn off */
const MARKS = `
float ribAt(vec2 q){ float d=abs(abs(q.y)-uRib.w); return uDisc>.5?min(d,abs(abs(q.x)-uRib.w)):min(d,min(abs(q.x),abs(abs(q.x)-uRib.z))); }
float along(vec2 q){ return uDisc>.5?length(q):(q.x+uSz.x)+.22*q.y*q.y/uSz.y; }
float weldAt(vec2 q){ float w=q.y+.0007*sin(q.x*260.)+.0004*sin(q.x*610.), e=uSz.x-uHole.x-uHole.z; float a=smoothstep(uHole.x+uHole.z*.75,uHole.x+uHole.z*1.02,q.x)*(1.-.55*smoothstep(0.,e,q.x-uHole.x-uHole.z)); return exp(-w*w/(5.5e-4*5.5e-4))*a; }
float waves(vec2 q){ float d=along(q); return sin(d*430.+2.2*sin(q.y*38.+d*9.)+1.3*sin(q.y*97.))*(.35+.65*smoothstep(.0,.05,d)); }
float hTop(vec2 q){ float h=texture2D(uTa,vec2(.5-q.y/(2.*uSz.y),.5+q.x/(2.*uSz.x))).r*5.5e-4;
  if(uRib.x>0.){ float d=ribAt(q); h-=uMk.x*exp(-d*d/(uT*uT*1.1)); }
  h+=uMk.y*3.6e-5*waves(q); h-=(.55+uMk.y)*1.9e-4*weldAt(q);
  if(uDisc>.5){ float g=length(q); h-=4.5e-4*exp(-pow((g-.0052)/.0013,2.)); }
  return h; }
float pinAt(vec2 q){ float d=9.; for(int i=0;i<4;i++) d=min(d,length(q-uPn[i])); return d; }
float hBot(vec2 q){ float h=texture2D(uTb,vec2(.5+q.y/(2.*uSz.y),.5+q.x/(2.*uSz.x))).r*4.5e-4, d=pinAt(q);
  h-=5.e-4*exp(-pow((d-.0084)/.0007,2.)); h+=d<.0072?1.4e-5*sin(d*5200.):0.; h-=(.45+uMk.y)*1.2e-4*weldAt(q); return h; }
float white(vec3 l){ float w=0.; vec2 q=l.yz; bool top=l.x>uD-uT*.6;
  if(uDisc>.5){ float g=length(q); if(top) w+=(.34*exp(-pow(g/.011,2.))+.5*step(g,.0036)*step(uD+.0002,l.x))*uMk.w; }
  else { float a=smoothstep(.43,.38,abs(q.y)/(2.*uSz.y)), y=q.x+uSz.x; w+=uMk.w*a*(.75*step(y,.0001)*step(l.x,max(.0032,uT*.6))*step(.0005,l.x)+.26*exp(-y/.010)); }
  if(!top&&l.x>uD-uT-.002){ float d=pinAt(q); w+=uMk.w*(.20*exp(-pow((d-.0086)/.0022,2.))+.07*step(d,.0074)); }
  if(l.x<.0014&&wall(vec3(uD*.5,uSgn*l.yz))<-.0014/uT) w+=.30*uMk.w;
  if(l.x<.0016&&wall(vec3(uD*.5,uSgn*l.yz))<.02) w+=.16*uMk.w;
  return w; }`;
const EDGE = `float s=wall(L), v=0.; if(s>1.) s=.5+.5*rib(L); s=clamp(s,0.,1.);`;
const PAINT = `
  if(uMode<.5){ for(int i=0;i<9;i++){ float k=float(2*i+1); v+=4./(k*3.14159)*sin(k*3.14159*s)*exp(-k*k*uTau); } cap=heat(v); }
  else if(uMode<1.5){ float z=2.*s-1., g=1./3.-z*z; cap=g>0.?mix(vec3(.96),vec3(.82,.12,.10),min(1.,g*3.)):mix(vec3(.96),vec3(.10,.30,.78),min(1.,-g*1.5)); }
  else cap=uPlastic*(1.04+.12*(rnd(floor(L.xy*900.))-.5)*clamp(1.-fwidth(L.y)*500.,0.,1.));`;
export function plastic(cut, round = false, lvl = 6) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: .36, clearcoat: .45, clearcoatRoughness: .22, side: THREE.DoubleSide, shadowSide: THREE.BackSide });
  m.clippingPlanes = [cut.plane]; m.clipShadows = true;
  const u = m.u = { uPl: cut.u, uLvl: { value: lvl }, uDir: { value: 1 }, uNat: { value: 0 }, uRib: { value: new THREE.Vector4() }, uCap: { value: new THREE.Color(1, .5, .1) }, uFill: { value: 1.1 }, uMode: { value: 0 }, uTau: { value: 0 }, uD: { value: .03 }, uT: { value: .005 }, uDisc: { value: 0 }, uSgn: { value: 1 }, uSz: { value: new THREE.Vector4(.1, .1, .01, 0) }, uPlastic: { value: new THREE.Color() }, uHole: { value: new THREE.Vector4() }, uMk: { value: new THREE.Vector4() }, uPn: { value: [0, 1, 2, 3].map(() => new THREE.Vector2()) }, uTa: { value: null }, uTb: { value: null } };
  if (round) { Object.assign(u, { uRv: { value: new THREE.Vector4() }, uTh: { value: new THREE.Vector4() }, uThT: { value: 0 }, uGr: { value: new THREE.Vector4() }, uTs: { value: null }, uSdf: { value: null } }); m.round = true; }
  m.onBeforeCompile = sh => { inject(sh, u, round ? ROUND_FACE + PAINT : EDGE + PAINT, round ? ROUND : HEAT + MARKS);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 cN;').replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\ncN=objectNormal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif(front(cL)>uFill) discard;')
      .replace('bool onCut=t>0.&&t<1.;', 'bool onCut=t>0.&&t<1.; if(onCut){ vec3 l=cC+(cL-cC)*t; if(front(l)>uFill||wall(l)<-.01||(wall(l)>1.01&&rib(l)>1.02)) onCut=false; } if(!onCut&&uFill<1.) gl_FragColor=vec4(1.,.52,.12,1.);')
      .replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\nclearcoatNormal=normal;');
    if (round) { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', ROUND_COLOR).replace('#include <roughnessmap_fragment>', ROUND_ROUGH).replace('#include <normal_fragment_maps>', ROUND_NORMAL); return; }
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 l0=vec3(cL.x,uSgn*cL.yz); vec2 q0=l0.yz; bool sTop=cN.x>.9&&l0.x>uD-.0006, sBot=cN.x<-.9&&l0.x>uD-uT-.0016, sRim=abs(cN.x)<.5&&l0.x<uD-.001;
        float wh=clamp(white(l0),0.,1.), scuff=0.; if(sRim&&wall(vec3(uD*.5,cL.yz))<.5){ float c=abs(cN.z)>.6?q0.x:q0.y; scuff=smoothstep(.80,1.,rnd(vec2(floor(c*1300.),3.)))*smoothstep(uD*.95,uD*.35,l0.x+uD*.25*rnd(vec2(floor(c*1300.),7.)))*clamp(1.6-fwidth(c)*900.,0.,1.); }
        diffuseColor.rgb=mix(diffuseColor.rgb,mix(diffuseColor.rgb,vec3(1.),.72),wh+scuff*.20*uMk.w); if(sTop) diffuseColor.rgb*=1.+.20*uMk.y*waves(q0); if(sTop||sBot) diffuseColor.rgb*=1.-(.12+.18*uMk.y)*weldAt(q0);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        if(sTop) roughnessFactor+=.10*uMk.y*waves(q0)+.12*weldAt(q0); if(sBot) roughnessFactor+=.16+.05*rnd(floor(q0*2600.)); roughnessFactor=clamp(roughnessFactor+wh*.45+scuff*.3,.05,1.);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if(sTop||sBot){ const float e=2.6e-4; vec2 ex=vec2(e,0.), ey=vec2(0.,e); vec2 gr=sTop?vec2(hTop(q0+ex)-hTop(q0-ex),hTop(q0+ey)-hTop(q0-ey)):vec2(hBot(q0+ex)-hBot(q0-ex),hBot(q0+ey)-hBot(q0-ey)); gr*=uSgn*2.1/(2.*e);
          normal=normalize(normal-normalMatrix*vec3(0.,gr)/length(normalMatrix*vec3(1.,0.,0.))); }
        else if(wh>.6){ vec2 k=floor(cL.yz*2400.+cL.x*1700.); normal=normalize(normal+.5*(vec3(rnd(k),rnd(k+3.),rnd(k+7.))-.5)); }`); };
  m.customProgramCacheKey = () => round ? 'plasticR' : 'plastic'; return m;
}
/* tell the plastic which part it is on. r: solver result; S: linear shrinkage; torn: off the gate */
export function dress(m, p, code, cav = 1, r = null, S = r ? r.S_l : 0, torn = 0) {
  const u = m.u; u.uD.value = p.D; u.uT.value = p.T;
  if (p.round) {
    const d = depthMap(p), t = p.thread, g = p.teeth; u.uSz.value.set(p.Rm, p.Rb, p.gx, { cup: 0, cap: 1, gear: 2 }[p.shape]); u.uRv.value.copy(d.v); u.uSdf.value = d.t; u.uTh.value.set(t ? t.x0 : 0, t ? t.pitch : 0, t ? t.h : 0, t ? t.r : 0); u.uThT.value = t ? t.turns : 0; u.uGr.value.set(g ? g[0] : 0, g ? g[1] : 0, g ? g[2] : 0, g ? g[3] : 0); u.uSgn.value = 1;
    pinsR(p).forEach((q, i) => u.uPn.value[i].set(...q)); u.uTa.value = engraving(p, code, cav, 'out'); u.uTb.value = engraving(p, code, cav, 'in'); u.uTs.value = engraving(p, code, 0, 'side'); u.uMk.value.set(p.T * Math.min(.13, .012 + S * 2.2), skinShare(r), 0, torn); return;
  }
  u.uDisc.value = p.disc ? 1 : 0; u.uSz.value.set(p.H / 2, p.W / 2, p.r, 0); const h = Math.min(p.D * .4, p.D - p.T - .002); u.uRib.value.set(h > .002 && p.ribs ? h : -1, p.T * .3, (p.H / 2 - p.T * 1.02) / 2, p.W / 4);
  u.uHole.value.set(p.hole.y, 0, p.hole.r, 0); pinSpots(p).forEach((q, i) => u.uPn.value[i].set(...q)); u.uTa.value = picture(p, code, cav, false); u.uTb.value = picture(p, code, cav, true);
  u.uMk.value.set(p.T * Math.min(.13, .012 + S * 2.2), skinShare(r), 0, torn);
}
/* how much of the wall was already frozen when the cavity was full: it is what makes flow marks and weld lines show */
export const skinShare = r => r ? Math.min(1, 2 * r.s_f / r.geo.h) : .3;

/* the marks a visitor can ask for: name, what it is, where it is on the part and how to hold the part to see it */
export function traces(p, r, f) {
  const all = p.round ? roundTraces(p, r, f, skinShare(r)) : flatTraces(p, r, f); if (!(f.fill < 1)) return all;
  /* a short shot only carries the marks that the melt reached: the same front as in the shader */
  const e = frontAt(p, f.fill), at = ([x, y, z]) => p.round ? (p.teeth ? Math.hypot(y, z) / p.Rm : (Math.min(Math.hypot(y, z), p.Rb) + Math.max(p.gx - x, 0)) / (p.Rb + p.gx)) : p.disc ? Math.hypot(y, z) / p.r : ((y + p.H / 2) / p.H + .09 * (2 * z / p.W) ** 2) / 1.09;
  return all.filter(t => t.id === 'gate' || at(t.at) < e);
}
/* how far along its path the melt front is when a share f of the volume is in */
export function frontAt(p, f) {
  if (!p.round || p.shape === 'gear') return p.disc ? Math.sqrt(f) : f;
  const b = p.Rb / (p.Rb + 2 * p.gx), l = f < b ? p.Rb * Math.sqrt(f / b) : p.Rb + p.gx * (f - b) / (1 - b); return l / (p.Rb + p.gx);
}
function flatTraces(p, r, f) {
  const { D, T, H, W } = p, pin = pinSpots(p), v = ventSpots(p), pc = x => Math.round(x * 100) + ' %', L = [];
  const add = (id, name, what, at, n, aim) => L.push({ id, name, what, at, n, aim });
  if (p.disc) add('gate', 'Gate mark', 'The melt came in here, through a pin-sized gate in the centre. The runner tore off when the mould opened and left this small rough stub in a crater.', [D + .001, 0, 0], [1, 0, 0], [.75, .4, .34]);
  else add('gate', 'Gate mark', 'The melt came in along this edge, through a thin film gate. The runner was broken off here, so the strip is rough and pale where the plastic tore.', [T * .3, -H / 2, 0], [0, -1, 0], [-1.85, .30, .42]);
  add('pin', 'Ejector pin marks', `Four round marks where the ejector pins pushed the ${p.noun} off the core. They are always on the inside. This is the surest sign of injection moulding.`, [D - T, ...pin[0]], [-1, 0, 0], [.42, Math.PI + .1, .46]);
  add('part', 'Parting line', 'The fine raised line right round the rim, where the two halves of the mould met.', [.0006, p.disc ? 0 : H * .12, W / 2], [0, 0, 1], [.35, 2.15, .34]);
  add('flow', 'Flow lines', `Faint ripples in the gloss that follow the melt front away from the gate. They show more when the skin freezes early: here ${pc(skinShare(r))} of the wall was frozen when the mould was full.`, [D, -H * (p.disc ? .3 : .33), W * (p.disc ? .12 : .1)], [1, 0, 0], [.75, .35, .55]);
  if (p.ribs) add('sink', 'Sink marks', `Shallow dips on the show side, exactly behind the ribs. The thicker plastic there shrinks more. They follow the shrinkage, ${(f.S * 100).toFixed(2)} % here: more holding pressure makes them fade.`, [D, p.disc ? -W / 4 : -(H / 2 - T) / 2, -W * .12], [1, 0, 0], [.95, -.5, .62]);
  add('weld', 'Weld line', `The melt split to go round the ${p.ribs ? 'hole' : 'camera opening'} and met again behind it. The two cold fronts did not mix fully, so a fine line is left. It is a weak spot.`, [D, Math.min(H / 2 - T, p.hole.y + p.hole.r + .011), 0], [1, 0, 0], [.55, .45, .36]);
  add('vent', 'Vent marks', 'Small thin tongues at the end of the flow path, where the air escaped and a little plastic crept into the vents. Real vents are only 0.01 to 0.03 mm deep, so these are drawn much thicker.', [.0007, v[p.disc ? 0 : 2][0] + .001, v[p.disc ? 0 : 2][1]], [0, 1, 0], [2.05, .12, .34]);
  add('drag', 'Drag marks', `Fine scratches on the outside of the rim, made as the ${p.noun} slid out of the steel.`, [D * .45, -H * (p.disc ? .1 : .2), W / 2], [0, 0, 1], [.2, 1.4, .46]);
  add('date', 'Date clock', 'An insert in the mould stamps the date: the arrow points to month 12, between the 2 and the 6 for 2026.', [D - T, -.12 * H, 0], [-1, 0, 0], [.45, Math.PI + .2, .36]);
  add('cav', 'Cavity number', `Each cavity stamps its own number, so a bad part can be traced to it. This ${p.noun} is from cavity ${f.cav}. The triangle shows the plastic.`, [D - T, .12 * H, 0], [-1, 0, 0], [.45, Math.PI + .2, .36]);
  if (f.flashed) add('flash', 'Flash', 'Thin plastic squeezed out between the mould halves, because the clamp could not hold them shut.', [.0008, H * .28, -W / 2], [0, 0, -1], [.35, -2.3, .42]);
  return L;
}
const HOT = new THREE.Color(0xff7414), SOFT = new THREE.Color(0xff9a4a);
export function warm(m, color, q) {             /* q = 0 mould-cold, 1 melt-hot */
  const g = Math.max(0, Math.min(1, (q - .32) / .6)), k = g * g * (3 - 2 * g); m.color.copy(color).lerp(SOFT, k * .9); m.emissive.copy(HOT); m.emissiveIntensity = k * .6; m.u.uPlastic.value.copy(color).convertLinearToSRGB();
}
