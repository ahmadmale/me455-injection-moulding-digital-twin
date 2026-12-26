/* revolve.js - round products: a drinking cup, a thermos cap and a gear.

   Each is one closed outline turned about the machine axis, so that the part,
   the steel round it and the core inside it all come from the same curve.
   Local axes as in product.js: x = 0 is the parting plane, the melt enters at
   +x, and the part comes off its core towards +x. Radius is measured in y-z. */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = 2 * Math.PI, TEETH = 24, sst = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const arc = (cx, cr, r, a0, a1, n = 7) => Array.from({ length: n }, (_, i) => { const a = a0 + (a1 - a0) * i / (n - 1); return [cr + r * Math.cos(a), cx + r * Math.sin(a)]; });

/* sizes in the mould, and the two curves that bound the part, as [radius, x] */
export function shapeOf(p, geo) {
  const s = p.shape;
  if (s === 'gear') {
    const k = Math.min(2.5, .072 / geo.R), R = geo.R * k, T = geo.h * k, D = Math.max(2.6 * T, .024), Rh = .27 * R, Ri = .70 * R, b = .12 * R, x0 = (D - T) / 2, x1 = x0 + T, f = Math.min(.0022, T * .3);
    Object.assign(p, { k, T, D, Rm: R, Rb: R, gx: D, xi: x0, teeth: [Ri, .87 * R, R, TEETH], web: [Rh, Ri], travel: .085, eject: 'pins' });
    p.outer = [[R, 0], [R + .0008, .0004], [R + .0008, .0012], [R, .0018], [R, D - f], [R - f, D], [Ri + f, D], [Ri, D - f], [Ri - .001, x1], [Rh + .001, x1], [Rh, D - f], [Rh - f, D], [0, D]];
    p.inner = [[0, .78 * D], [b, .78 * D], [b, 0], [Rh - f, 0], [Rh, f], [Rh + .001, x0], [Ri - .001, x0], [Ri, f], [Ri + f, 0]];
  } else if (s === 'cup') {
    const k = Math.min(2.2, .057 / geo.R, .155 / geo.H), T = Math.max(.0016, geo.h * k), D = geo.H * k, R = geo.R * k, Rt = 1.13 * R, Rb = .87 * R, gx = D - 1.5 * T, xi = gx - T;
    Object.assign(p, { k, T, D, Rm: Rt + 1.1 * T, Rb, gx, xi, travel: D * .9 + .02, eject: 'ring' });
    p.outer = [[Rt + 1.1 * T, 0], [Rt + 1.1 * T + .0007, .0004], [Rt + 1.1 * T + .0007, .0011], [Rt + 1.1 * T, .0016], [Rt + 1.1 * T, T * .8], [Rt + .8 * T, T * 1.15], [Rt, T * 1.3], ...arc(D - 1.6 * T, Rb - 1.6 * T, 1.6 * T, .05, Math.PI / 2, 6), [Rb - 1.9 * T, D - .15 * T], [Rb - 2.3 * T, gx], [0, gx]];
    p.inner = [[0, xi], [Rb - 3 * T, xi], [Rb - 1.9 * T, xi - .25 * T], [Rb - 1.15 * T, xi - 1.1 * T], [Rt - T, .4 * T], [Rt - .8 * T, 0]];
  } else {
    const k = Math.min(2.2, .061 / geo.R, .155 / geo.H), T = Math.max(.0018, geo.h * k), D = geo.H * k, R = geo.R * k, rf = .24 * R, Ri = R - T, xb = .34 * D;
    Object.assign(p, { k, T, D, Rm: R + .55 * T, Rb: R, gx: D, xi: D - T, travel: D * .62 + .03, eject: 'unscrew', band: xb });
    p.outer = [[R + .55 * T, 0], [R + .55 * T + .0007, .0004], [R + .55 * T + .0007, .0011], [R + .55 * T, .0016], [R + .55 * T, xb - .4 * T], [R + .3 * T, xb], [R, xb + .3 * T], ...arc(D - rf, R - rf, rf, 0, Math.PI / 2, 9), [0, D]];
    p.inner = [[0, D - T], ...arc(D - rf, R - rf, rf - T, Math.PI / 2, 0, 7), [Ri, .3 * T], [Ri + .25 * T, 0]];
    p.thread = { x0: .10 * D, pitch: Math.min(.0115, .16 * D), turns: 2.6, h: .8 * T, r: Ri };
  }
  p.poly = [...p.outer, ...p.inner];
  p.H = p.W = 2 * p.Rm; p.r = p.Rm;
}

/* radius of the real surface where the outline says r: teeth and grip ribs */
export const tooth = (p, a) => { const [, rr, rt, z] = p.teeth, t = Math.abs(((a / TAU * z) % 1 + 1) % 1 - .5) * 2; return rr + (rt - rr) * (1 - sst(.34, .66, t)); };
const surface = (p, r, x, a) => {
  if (p.teeth && r > p.teeth[0]) return p.teeth[0] + (r - p.teeth[0]) * (tooth(p, a) - p.teeth[0]) / (p.teeth[2] - p.teeth[0]);
  if (p.band && x < p.band - .3 * p.T && r > p.Rb + .4 * p.T) return r - .30 * p.T * sst(.15, .85, .5 + .5 * Math.cos(a * 44));
  return r;
};

/* turn a closed outline into a solid, outside facing out */
export function turn(poly, seg, at) {
  const pos = [], n = poly.length, P = (i, j) => { const [r, x] = poly[i % n], a = j / seg * TAU, q = at ? at(r, x, a) : r; return [x, q * Math.sin(a), q * Math.cos(a)]; };
  let ar = 0; for (let i = 0; i < n; i++) { const [r0, x0] = poly[i], [r1, x1] = poly[(i + 1) % n]; ar += r0 * x1 - r1 * x0; } const s = ar < 0;
  for (let i = 0; i < n; i++) { const r0 = poly[i][0], r1 = poly[(i + 1) % n][0]; if (r0 < 1e-7 && r1 < 1e-7) continue;
    for (let j = 0; j < seg; j++) { const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1); if (r1 > 1e-7) s ? pos.push(...a, ...c, ...b) : pos.push(...a, ...b, ...c); if (r0 > 1e-7) s ? pos.push(...a, ...d, ...c) : pos.push(...a, ...c, ...d); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); soften(g, .7);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); return g;
}
function soften(g, lim) {
  const P = g.attributes.position, N = g.attributes.normal, m = new Map(), out = new Float32Array(N.count * 3);
  for (let i = 0; i < P.count; i++) { const k = Math.round(P.getX(i) * 5e4) * 1e10 + Math.round(P.getY(i) * 5e4 + 5e4) * 1e5 + Math.round(P.getZ(i) * 5e4 + 5e4); const l = m.get(k); l ? l.push(i) : m.set(k, [i]); }
  for (const l of m.values()) for (const i of l) { let x = 0, y = 0, z = 0; const a = N.getX(i), b = N.getY(i), c = N.getZ(i); for (const j of l) { const u = N.getX(j), v = N.getY(j), w = N.getZ(j); if (a * u + b * v + c * w > lim) { x += u; y += v; z += w; } } const s = Math.hypot(x, y, z) || 1; out[3 * i] = x / s; out[3 * i + 1] = y / s; out[3 * i + 2] = z / s; }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
}
/* a screw ridge as a closed solid. r0: root (inside the wall), r1: crest */
export function ridge(t, r0, r1, wide, narrow, shift = 0, turns = t.turns) {
  const N = Math.round(turns * 56), pos = [], ring = i => { const a = (i / 56) * TAU, x = t.x0 + shift + t.pitch * a / TAU, e = Math.min(1, i / 7, (N - i) / 7), rc = r0 + (r1 - r0) * e; return [[r0, x - wide], [rc, x - narrow], [rc, x + narrow], [r0, x + wide]].map(([r, X]) => [X, r * Math.sin(a), r * Math.cos(a)]); };
  const q = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d); const inn = r1 > r0;
  for (let i = 0; i < N; i++) { const A = ring(i), B = ring(i + 1); for (let j = 0; j < 4; j++) { const k = (j + 1) % 4; inn ? q(A[j], A[k], B[k], B[j]) : q(A[j], B[j], B[k], A[k]); } }
  const A = ring(0), B = ring(N); inn ? (q(A[0], A[3], A[2], A[1]), q(B[0], B[1], B[2], B[3])) : (q(A[0], A[1], A[2], A[3]), q(B[0], B[3], B[2], B[1]));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); soften(g, .75); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); return g;
}
const plain = g => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k); return q; };
export const seg = p => p.teeth ? TEETH * 12 : p.band ? 264 : 112;
export const pinsR = p => p.eject === 'pins' ? [.6, 2.54, 3.74, 5.68].map(a => [Math.sin(a) * (p.web[0] + p.web[1]) / 2, Math.cos(a) * (p.web[0] + p.web[1]) / 2]) : [];
export const ventsR = p => p.teeth ? [0, 4, 8, 12, 16, 20].map(i => (i + .5) / TEETH * TAU) : [.5, 1.6, 2.64, 3.7, 4.78, 5.8];

export function roundPart(p, flash) {
  const L = [turn(p.poly, seg(p), (r, x, a) => surface(p, r, x, a))]; let sd = 11; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  if (p.thread) { const t = p.thread; L.push(ridge(t, t.r + .3 * p.T, t.r - t.h, .36 * t.pitch, .16 * t.pitch)); }
  { const m = new THREE.CylinderGeometry(.0022, .0034, .0030, 18, 1), P = m.attributes.position; for (let i = 0; i < P.count; i++) if (P.getY(i) > 0) P.setY(i, P.getY(i) + (rnd() - .5) * .0016); m.rotateZ(-Math.PI / 2); m.translate(p.gx + .0006, 0, 0); m.computeVertexNormals(); L.push(plain(m)); }
  for (const a of ventsR(p)) { const m = new THREE.BoxGeometry(.0005, .0036, p.teeth ? .0042 : .0062); m.rotateX(Math.PI / 2 - a + Math.PI); m.translate(.0007, Math.sin(a) * (p.Rm + .0004), Math.cos(a) * (p.Rm + .0004)); L.push(plain(m)); }
  for (const [y, z] of pinsR(p)) { const m = new THREE.CylinderGeometry(.0065, .0067, .0010, 28); m.rotateZ(Math.PI / 2); m.translate(p.xi - .0003, y, z); L.push(plain(m)); }
  if (flash) L.push(turn([[p.Rm - .001, .0001], [p.Rm + .007, .0001], [p.Rm + .007, .0013], [p.Rm - .001, .0013]], 160, (r, x, a) => r > p.Rm ? r + .0035 * Math.sin(a * 7 + 1) + .002 * Math.sin(a * 17) : r));
  const g = mergeGeometries(L.map(plain), false); g.computeBoundingBox(); g.computeBoundingSphere(); return g;
}
/* steel: the block round the part, and the core inside it */
export const pocketR = p => p.Rm + .010;
export const cavitySteel = p => turn([...p.outer.filter((_, i) => i < 1 || i > 2), [0, p.D + .0006], [pocketR(p) + .0002, p.D + .0006], [pocketR(p) + .0002, 0]], seg(p), (r, x, a) => r > p.Rm + .004 ? r : surface(p, r, x, a));
export function coreSteel(p) {
  const e = p.inner[p.inner.length - 1], t = p.thread, L = [];
  if (!t) return turn([...p.inner, [e[0], -.02], [0, -.02]], seg(p));
  const m = p.inner.map(([r, x]) => [x < t.x0 + t.pitch * (t.turns + .6) ? Math.min(r, t.r - t.h) : r, x]); L.push(turn([...m, [t.r - t.h, -.02], [0, -.02]], 112)); L.push(ridge(t, t.r - t.h * 1.3, t.r - .0002, .33 * t.pitch, .13 * t.pitch, t.pitch / 2)); return mergeGeometries(L.map(plain), false);
}

/* distance to the nearest skin, inside positive, on a grid over (x, radius) */
const maps = new Map();
export function depthMap(p) {
  if (maps.has(p.key)) return maps.get(p.key); const NX = 192, NR = 128, x0 = -.004, dx = p.D + .008, dr = p.Rm + .004, P = p.poly, n = P.length, A = new Uint16Array(NX * NR);
  for (let j = 0; j < NR; j++) for (let i = 0; i < NX; i++) { const x = x0 + (i + .5) / NX * dx, r = (j + .5) / NR * dr; let d = 9, c = false;
    for (let k = 0; k < n; k++) { const [r0, X0] = P[k], [r1, X1] = P[(k + 1) % n]; if (!(r0 < 1e-7 && r1 < 1e-7)) { const ex = X1 - X0, er = r1 - r0, t = Math.min(1, Math.max(0, ((x - X0) * ex + (r - r0) * er) / (ex * ex + er * er || 1))); d = Math.min(d, Math.hypot(x - X0 - ex * t, r - r0 - er * t)); }
      if ((r0 > r) !== (r1 > r) && x < (X1 - X0) * (r - r0) / (r1 - r0) + X0) c = !c; }
    A[j * NX + i] = THREE.DataUtils.toHalfFloat((c ? d : -d) * 100); }
  const t = new THREE.DataTexture(A, NX, NR, THREE.RedFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; const o = { t, v: new THREE.Vector4(x0, dx, dr, 0) };
  maps.set(p.key, o); if (maps.size > 20) maps.delete(maps.keys().next().value); return o;
}

/* lettering: base (outside), base (inside), wall */
const pics = new Map();
export function engraving(p, code, cav, where) {
  const k = [p.key, code, cav, where].join(); if (pics.has(k)) return pics.get(k);
  const side = where === 'side', c = document.createElement('canvas'), X = side ? 1024 : 768, Y = side ? 512 : 768; c.width = X; c.height = Y; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, X, Y); g.fillStyle = g.strokeStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineCap = g.lineJoin = 'round'; g.filter = 'blur(1.1px)';
  const f = (t, x, y, s, w = 700) => { g.font = `${w} ${s}px Inter,Arial,sans-serif`; g.fillText(t, x, y); }, circ = (x, y, a, w) => { g.lineWidth = w; g.beginPath(); g.arc(x, y, a, 0, 7); g.stroke(); };
  const clock = (x, y, a) => { circ(x, y, a, a * .045); circ(x, y, a * .56, a * .04); for (let i = 1; i <= 12; i++) { const t = i / 12 * TAU; f(i, x + Math.sin(t) * a * .79, y - Math.cos(t) * a * .79, a * .24); } f('2', x - a * .27, y, a * .42); f('6', x + a * .27, y, a * .42); g.lineWidth = a * .055; g.beginPath(); g.moveTo(x, y + a * .3); g.lineTo(x, y - a * .46); g.moveTo(x - a * .13, y - a * .28); g.lineTo(x, y - a * .46); g.lineTo(x + a * .13, y - a * .28); g.stroke(); };
  const tri = (x, y, b) => { g.lineWidth = b * .09; for (let i = 0; i < 3; i++) { const P = q => [x + Math.cos(q) * b, y + Math.sin(q) * b], A = P(i * TAU / 3 - Math.PI / 2), B = P((i + 1) * TAU / 3 - Math.PI / 2); g.beginPath(); g.moveTo(A[0] + (B[0] - A[0]) * .16, A[1] + (B[1] - A[1]) * .16); g.lineTo(A[0] + (B[0] - A[0]) * .84, A[1] + (B[1] - A[1]) * .84); g.stroke(); } f({ PP: 5, PS: 6, 'PE-HD': 2, 'PE-LD': 4, PVC: 3 }[code] || 7, x, y + b * .06, b * .72); };
  if (side) {                                                        /* 1024 x 512 over 2.2 rad and the full height */
    if (p.shape === 'cup') { f('ME455', 512, 262, 118, 800); g.lineWidth = 6; const t = p.real.h, a = 1.13 * p.real.R - t, b = .87 * p.real.R - t, ml = Math.max(50, Math.floor(Math.PI / 3 * (p.real.H - 2.5 * t) * (a * a + a * b + b * b) * 1e6 / 50) * 50); g.beginPath(); g.moveTo(400, 118); g.lineTo(624, 118); g.stroke(); f(ml + ' ml', 512, 86, 46); }
  } else if (where === 'out') {
    if (p.shape === 'cup') { clock(384, 548, 128); tri(300, 214, 78); f(code, 300, 296, 40); circ(462, 214, 48, 8); f(cav, 462, 218, 56, 800); }
    else if (p.shape === 'cap') { circ(384, 384, 236, 8); f('ME455', 384, 262, 88, 800); f(code, 384, 514, 62); }
    else { f('ME455', 384, 188, 62, 800); f('Z' + TEETH, 384, 584, 62, 800); }
  } else if (p.shape === 'cap') { clock(384, 536, 130); tri(306, 222, 78); f(code, 306, 306, 40); circ(470, 222, 48, 8); f(cav, 470, 226, 56, 800); }
  else if (p.shape === 'gear') { clock(384, 578, 70); tri(346, 178, 46); circ(438, 178, 34, 6); f(cav, 438, 181, 42, 800); }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; pics.set(k, t); if (pics.size > 40) pics.delete(pics.keys().next().value); return t;
}

/* what the plastic shader needs for round parts: the same function names as for lids */
export const ROUND = `
uniform float uFill,uMode,uTau,uD,uT,uSgn; uniform vec4 uSz,uRv,uTh,uGr,uMk; uniform vec3 uPlastic; uniform vec2 uPn[4]; uniform float uThT; uniform sampler2D uTa,uTb,uTs,uSdf; uniform mat3 normalMatrix; varying vec3 cN;
vec3 heat(float v){ v=clamp(v,0.,1.); vec3 a=vec3(.10,.22,.62),b=vec3(.12,.66,.84),c=vec3(.99,.86,.28),d=vec3(.98,.45,.09),e=vec3(.80,.08,.05);
  return v<.25?mix(a,b,v*4.):v<.5?mix(b,c,v*4.-1.):v<.75?mix(c,d,v*4.-2.):mix(d,e,v*4.-3.); }
/* uSz: largest radius, base radius, gate height, shape (0 cup, 1 cap, 2 gear) */
float turnOf(vec3 L){ return atan(L.y,L.z)/6.2831853; }
float rOf(vec3 L){ float r=length(L.yz); if(uGr.w>0.&&r>uGr.x){ float t=abs(fract(turnOf(L)*uGr.w)-.5)*2.; float q=uGr.y+(uGr.z-uGr.y)*(1.-smoothstep(.34,.66,t)); r=uGr.x+(r-uGr.x)*(uGr.z-uGr.x)/(q-uGr.x); } return r; }
float screwAt(vec3 L){ return (fract((L.x-uTh.x)/uTh.y-turnOf(L)+.5)-.5)*uTh.y; }
float wall(vec3 L){ float r=rOf(L), d=texture2D(uSdf,vec2((L.x-uRv.x)/uRv.y,r/uRv.z)).r*.01;
  if(uTh.y>0.&&L.x>uTh.x-.3*uTh.y&&L.x<uTh.x+(uThT+.3)*uTh.y&&r<uTh.w+.0004){ float c=clamp((.36*uTh.y-abs(screwAt(L)))/(.2*uTh.y),0.,1.); d=max(d,min(r-(uTh.w-uTh.z*c),uTh.z*.6)); }
  return d/uT; }
float rib(vec3 L){ return 0.; }
float front(vec3 L){ return uSz.w>1.5 ? rOf(L)/uSz.x : (min(length(L.yz),uSz.y)+max(uSz.z-L.x,0.))/(uSz.y+uSz.z); }
float waves(float d,float s){ return sin(d*430.+2.2*sin(s*38.+d*9.)+1.3*sin(s*97.))*(.35+.65*smoothstep(0.,.05,d)); }
float pinAt(vec2 q){ float d=9.; for(int i=0;i<4;i++) d=min(d,length(q-uPn[i])); return d; }
float hOut(vec2 q){ float g=length(q), h=texture2D(uTa,vec2(.5-q.y/(2.*uSz.y),.5+q.x/(2.*uSz.y))).r*5.5e-4+uMk.y*3.0e-5*waves(g,q.y);
  h-=4.5e-4*exp(-pow((g-.0052)/.0013,2.)); if(uSz.w>1.5) h-=uMk.x*1.6*exp(-pow(g/(uGr.x*.26),2.)); return h; }
float hIn(vec2 q){ float g=length(q), h=texture2D(uTb,vec2(.5+q.y/(2.*uSz.y),.5+q.x/(2.*uSz.y))).r*4.5e-4;
  if(uSz.w<.5) h-=4.e-4*exp(-pow((g-.36*uSz.y)/.0007,2.)); if(uSz.w>1.5){ float d=pinAt(q); h-=5.e-4*exp(-pow((d-.0074)/.0007,2.)); h+=d<.0062?1.4e-5*sin(d*5200.):0.; } return h; }
float hSide(vec2 s){ /* angle, x */ float u=s.x/2.2; vec2 t=uSz.w<.5?vec2(.5+u,1.-s.y/uD):vec2(.5-u,s.y/uD); float h=0.; if(abs(u)<.49) h=texture2D(uTs,t).r*5.5e-4; h+=uMk.y*3.0e-5*waves(uSz.y+uSz.z-s.y,s.x*.06);
  if(uTh.y>0.&&s.y>uTh.x&&s.y<uTh.x+uThT*uTh.y){ float e=(fract((s.y-uTh.x)/uTh.y-s.x/6.2831853+.5)-.5)*uTh.y; h-=uMk.x*exp(-e*e/(uT*uT*.22)); } return h; }
float white(vec3 l){ float w=0., g=length(l.yz); if(l.x>uSz.z-uT*.5) w+=(.34*exp(-pow(g/.011,2.))+.5*step(g,.0036)*step(uSz.z+.0002,l.x))*uMk.w;
  if(uSz.w>1.5&&cN.x<-.8){ float d=pinAt(l.yz); w+=uMk.w*(.20*exp(-pow((d-.0076)/.0022,2.))+.07*step(d,.0064)); }
  if(l.x<.0014&&rOf(l)>uSz.x+.0012) w+=.30*uMk.w; if(l.x<.0016&&rOf(l)>uSz.x-.0002) w+=.16*uMk.w; if(cN.x<-.8&&l.x<.0006&&uSz.w<1.5) w+=.10*uMk.w; return w; }`;
export const ROUND_FACE = `float s=min(wall(L),.5), v=0.; s=max(s,0.);`;
export const ROUND_COLOR = `#include <color_fragment>
  vec3 l0=cL; float g0=length(l0.yz), an=atan(l0.y,l0.z); bool sOut=cN.x>.8, sIn=cN.x<-.8&&l0.x>.001, sSide=abs(cN.x)<.6&&dot(cN.yz,l0.yz)>0.&&l0.x<uSz.z;
  float wh=clamp(white(l0),0.,1.), scuff=0., wv=0.; if(sSide&&g0>uSz.y*.8){ float c=an*uSz.y; scuff=smoothstep(.84,1.,rnd(vec2(floor(c*1300.),3.)))*smoothstep(uD*.95,uD*.35,l0.x+uD*.25*rnd(vec2(floor(c*1300.),7.)))*clamp(1.6-fwidth(c)*900.,0.,1.); wv=waves(uSz.y+uSz.z-l0.x,an*.06); } if(sOut) wv=waves(g0,l0.z);
  diffuseColor.rgb=mix(diffuseColor.rgb,mix(diffuseColor.rgb,vec3(1.),.72),wh+scuff*.09*uMk.w); diffuseColor.rgb*=1.+.18*uMk.y*wv;`;
export const ROUND_ROUGH = `#include <roughnessmap_fragment>
  roughnessFactor+=.10*uMk.y*wv; if(sIn) roughnessFactor+=.12; roughnessFactor=clamp(roughnessFactor+wh*.45+scuff*.2,.05,1.);`;
export const ROUND_NORMAL = `#include <normal_fragment_maps>
  { const float e=2.6e-4; vec3 g3=vec3(0.); vec2 q=l0.yz, ex=vec2(e,0.), ey=vec2(0.,e);
    if(sOut&&g0<uSz.y) g3=vec3(0.,hOut(q+ex)-hOut(q-ex),hOut(q+ey)-hOut(q-ey))/(2.*e); else if(sIn&&g0<uSz.y) g3=vec3(0.,hIn(q+ex)-hIn(q-ex),hIn(q+ey)-hIn(q-ey))/(2.*e);
    else if(sSide&&uSz.w<1.5){ float ea=e/max(g0,.01); float da=(hSide(vec2(an+ea,l0.x))-hSide(vec2(an-ea,l0.x)))/(2.*e), dx=(hSide(vec2(an,l0.x+e))-hSide(vec2(an,l0.x-e)))/(2.*e); g3=vec3(dx,da*cos(an),-da*sin(an)); }
    normal=normalize(normal-2.1*(normalMatrix*g3)/length(normalMatrix*vec3(1.,0.,0.)));
    if(wh>.6){ vec2 k=floor(cL.yz*2400.+cL.x*1700.); normal=normalize(normal+.5*(vec3(rnd(k),rnd(k+3.),rnd(k+7.))-.5)); } }`;

/* the marks on a round part. Directions are for the way it is held: see p.stand */
export function roundTraces(p, r, f, skin) {
  const { D, T, Rm, Rb, gx, xi } = p, L = [], pc = x => Math.round(x * 100) + ' %', s = p.shape, add = (id, name, what, at, n, aim) => L.push({ id, name, what, at, n, aim });
  const on = (a, rad, x) => [x, Math.sin(a) * rad, Math.cos(a) * rad], out = a => [0, Math.sin(a), Math.cos(a)], cup = s === 'cup', cap = s === 'cap', gear = s === 'gear', v = ventsR(p), up = cup ? -1 : 1;
  add('gate', 'Gate mark', `The melt came in here, through a pin-sized gate in the centre of the ${cup ? 'base. It sits in a small recess so that the cup does not rock on it' : gear ? 'hub' : 'top'}. The runner tore off and left this rough stub.`, [gx + .001, 0, 0], [1, 0, 0], cup ? [-1.15, .25, .36] : cap ? [1.0, .3, .36] : [.7, .4, .36]);
  if (gear) add('pin', 'Ejector pin marks', 'Four round marks on the web, where the pins pushed the gear out. They are never on the teeth, because that would spoil the running surface.', [xi, ...pinsR(p)[0]], [-1, 0, 0], [.42, Math.PI + .1, .42]);
  if (cup) add('ring', 'Stripper ring mark', 'A pale ring right round the rim. A steel ring pushed the cup off its core here, so there are no pin marks anywhere.', [0, 0, Rm - T * .7], [-1, 0, 0], [.95, .3, .42]);
  if (cup) add('valve', 'Air valve ring', 'A fine circle inside the base. A valve in the core let air in here, so that the cup was not held by vacuum.', [xi, 0, -.36 * Rb], [-1, 0, 0], [1.42, 0, .62]);
  if (cap) add('thread', 'Screw thread', 'The core had this thread cut into it and turned itself out before the cap could leave the mould. That is why there are no pin marks inside.', [p.thread.x0 + 1.5 * p.thread.pitch, 0, -(p.thread.r - p.thread.h)], [0, 0, 1], [-.62, 0, .5]);
  add('part', 'Parting line', gear ? 'The fine raised line round the tips of the teeth, where the two halves of the mould met.' : 'The fine raised line round the rim, where the two halves of the mould met.', [.0008, 0, Rm + .0006], [0, 0, 1], gear ? [.3, 2.1, .34] : [.35 * -up, .3, .30]);
  add('flow', 'Flow lines', `Faint ripples that follow the melt front away from the gate. They show more when the skin freezes early: here ${pc(skin)} of the wall was frozen when the mould was full.`, gear ? [xi + T, .28 * Rm, .4 * Rm] : on(-.75, Rb + (Rm - Rb) * .4, D * .5), gear ? [1, 0, 0] : out(-.75), gear ? [.7, .35, .42] : [.12, cup ? .55 : -.55, .55]);
  if (cap) add('sink', 'Sink marks', `Faint spiral dips on the outside, exactly behind the thread, where the wall is thicker and shrinks more. They follow the shrinkage, ${(f.S * 100).toFixed(2)} % here.`, on(.35, Rm, p.thread.x0 + 1.9 * p.thread.pitch), out(.35), [.15, .2, .46]);
  if (gear) add('sink', 'Sink mark', `The hub is thicker than the web, so it cools last and its face is pulled in slightly. It follows the shrinkage, ${(f.S * 100).toFixed(2)} % here.`, [D, .13 * Rm, .1 * Rm], [1, 0, 0], [.95, -.4, .36]);
  add('vent', 'Vent marks', `Small thin tongues ${gear ? 'at the tips of some teeth' : 'at the rim'}, the last place to fill, where the air escaped. Real vents are only 0.01 to 0.03 mm deep, so these are drawn much thicker.`, gear ? on(v[0], Rm + .0014, .0007) : on(v[0], Rm + .0014, .0007), gear ? out(v[0]) : [-1, 0, 0], gear ? [2.05, .12, .32] : [cup ? .8 : -.8, cup ? -.5 : .5, .32]);
  if (!gear) add('drag', 'Drag marks', `Fine scratches along the wall, made as the ${p.noun} slid out of the steel.`, on(1.15, Rm * .97, D * .32), out(1.15), [.08, cup ? -1.1 : 1.1, .46]);
  const face = cup ? gx : xi, n = cup ? [1, 0, 0] : [-1, 0, 0], aim = cup ? [-1.25, 0, .40] : cap ? [-1.3, 0, .5] : [.45, Math.PI + .1, .38], ry = gear ? .52 : .42;
  add('date', 'Date clock', 'An insert in the mould stamps the date: the arrow points to month 12, between the 2 and the 6 for 2026.', [face, -ry * Rb, 0], n, aim);
  add('cav', 'Cavity number', `Each cavity stamps its own number, so a bad part can be traced to it. This ${p.noun} is from cavity ${f.cav}. The triangle shows the plastic.`, [face, (gear ? .53 : .44) * Rb, 0], n, aim);
  if (f.flashed) add('flash', 'Flash', 'Thin plastic squeezed out between the mould halves, because the clamp could not hold them shut.', on(-.5, Rm + .004, .0008), gear ? [-1, 0, 0] : [-1, 0, 0], gear ? [.35, 2.6, .42] : [cup ? .8 : -.8, .3, .42]);
  return L;
}
