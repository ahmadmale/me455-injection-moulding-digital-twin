/* product.js - the thing the machine actually makes.

   A container lid: a flat wall of the thickness the solver uses, with a rim
   and stiffening ribs drawn round it. The flat wall is what physics.js
   calculates; the rim and ribs are there so that it is a real object.
   Local axes: x through the wall (rim towards -x, show side +x), y along the
   flow, z across. The geometry is one closed solid, so it can be cut. */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { inject } from './cut.js';

/* how many, how large and where in the mould, all in drawn metres */
export function layout(geo, n) {
  const disc = geo.type === 'disc', L = disc ? 2 * geo.R : geo.L, W = disc ? 2 * geo.R : geo.W;
  n = Math.min(4, Math.max(1, Math.round(n)));
  const rows = n > 1 ? 2 : 1, cols = n > 2 ? 2 : 1, mH = rows === 2 ? .30 : disc ? .48 : .34, mW = cols === 2 ? .25 : .46;
  const k = Math.min(2.5, mH / L, mW / W), H = L * k, B = W * k, T = Math.max(.0016, geo.h * k), D = Math.min(.05, Math.max(.2 * Math.min(H, B), 3.2 * T));
  const gap = .022, at = [];
  for (let i = 0; i < n; i++) {
    const row = rows === 2 ? (i % 2 ? -1 : 1) : 1, col = cols === 2 ? (i < 2 ? -1 : 1) : 0;
    at.push({ y: rows === 1 && disc ? 0 : row * (H / 2 + gap), z: col * (B / 2 + .02), dir: row });
  }
  return { disc, n, k, H, W: B, T, D, gap, at, r: disc ? H / 2 : Math.min(.022, B * .22, H * .22), key: [disc, n, H, B, T, D].map(v => +v === v ? v.toFixed(5) : v).join() };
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

export function lid(p, flash) {
  const { T, D } = p, f = Math.min(T * .9, .006), fi = Math.min(T * .5, .004), prof = [];
  prof.push([.0003, 0], [0, .0004]);
  for (let i = 0; i <= 5; i++) { const t = i / 5 * Math.PI / 2; prof.push([f * (1 - Math.cos(t)), D - f + f * Math.sin(t)]); }
  const inner = []; for (let i = 0; i <= 4; i++) { const t = i / 4 * Math.PI / 2; inner.push([T + fi - fi * Math.sin(t), D - T - fi + fi * Math.cos(t)]); }
  const pos = [], tri = (a, b, c) => pos.push(...a, ...b, ...c);
  const ring = ([d, x]) => outline(p, d).map(([y, z]) => [x, y, z]);
  const strip = (A, B, s) => { for (let i = 0; i < A.length; i++) { const j = (i + 1) % A.length; if (s) { tri(A[i], B[i], B[j]); tri(A[i], B[j], A[j]); } else { tri(A[i], B[j], B[i]); tri(A[i], A[j], B[j]); } } };
  const fan = (A, x, s) => { const c = [x, 0, 0]; for (let i = 0; i < A.length; i++) { const j = (i + 1) % A.length; s ? tri(c, A[i], A[j]) : tri(c, A[j], A[i]); } };
  const R = prof.map(ring); for (let i = 0; i < R.length - 1; i++) strip(R[i], R[i + 1], true); fan(R[R.length - 1], D, false);
  const I = inner.map(ring); fan(I[0], D - T, true); for (let i = 0; i < I.length - 1; i++) strip(I[i], I[i + 1], true);
  const rim = ring([T, 0]); strip(I[I.length - 1], rim, true); strip(rim, R[0], true);
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); smooth(g, .75);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  /* stiffening ribs under the wall, and the ring marks left by the ejector pins */
  const b = T * .3, h = Math.min(D * .4, D - T - .002), x0 = D - T - h, x1 = D - T * .7, a = p.H / 2 - T * 1.02, c = p.W / 2 - T * 1.02, add = [];
  if (h > .002) {
    const q = p.disc ? .84 : 1, w = p.W / 4; for (const z of [-w, w]) add.push(boxG(x0, x1, -a * q, a * q, z - b, z + b));
    for (const y of p.disc ? [-w, w] : [-a / 2, 0, a / 2]) add.push(boxG(x0, x1, y - b, y + b, -c * q, c * q));
  }
  for (const [y, z] of pinSpots(p)) { const m = new THREE.CylinderGeometry(.0075, .0075, .0012, 20); m.rotateZ(Math.PI / 2); m.translate(D - T - .0004, y, z); add.push(m.toNonIndexed()); }
  if (!p.disc) add.push(boxG(D * .02, T * .55, -p.H / 2 - .003, -p.H / 2 + .001, -.4 * p.W, .4 * p.W));     /* trimmed film gate */
  else { const m = new THREE.CylinderGeometry(.004, .006, .003, 20); m.rotateZ(-Math.PI / 2); m.translate(D + .001, 0, 0); add.push(m.toNonIndexed()); }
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
export const pinSpots = p => p.disc ? [[.27, .27], [.27, -.27], [-.27, .27], [-.27, -.27]].map(([a, b]) => [a * p.H, b * p.W]) : [-.34, .16].flatMap(a => [-.26, .26].map(b => [a * p.H, b * p.W]));

/* lettering moulded into the show side */
const bumps = {};
function bump(code) {
  if (bumps[code]) return bumps[code];
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, 512, 512); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = g.strokeStyle = '#fff'; g.save(); g.translate(256, 256); g.scale(1, .5); g.font = '800 92px Inter,Arial,sans-serif'; g.fillText('ME455', 0, -18); g.font = '700 58px Inter,Arial,sans-serif'; g.fillText(code, 0, 74); g.restore();
  g.lineWidth = 5; g.beginPath(); g.ellipse(256, 262, 205, 118, 0, 0, 7); g.stroke();
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return bumps[code] = t;
}

/* The plastic. On a cut face it shows what the solver knows about the inside:
   the temperature through the wall, or the stress frozen into it. */
const HEAT = `
uniform float uFill,uMode,uTau,uD,uT,uDisc,uSgn; uniform vec4 uSz; uniform vec3 uPlastic; uniform vec4 uRib;
vec3 heat(float v){ v=clamp(v,0.,1.); vec3 a=vec3(.10,.22,.62),b=vec3(.12,.66,.84),c=vec3(.99,.86,.28),d=vec3(.98,.45,.09),e=vec3(.80,.08,.05);
  return v<.25?mix(a,b,v*4.):v<.5?mix(b,c,v*4.-1.):v<.75?mix(c,d,v*4.-2.):mix(d,e,v*4.-3.); }
float wall(vec3 L){ float s; if(uDisc>.5) s=uSz.x-length(L.yz); else { vec2 q=abs(L.yz)-(uSz.xy-uSz.z); s=-(length(max(q,0.))+min(max(q.x,q.y),0.)-uSz.z); } return min(uD-L.x,s)/uT; }
float rib(vec3 L){ if(L.x<uD-uT-uRib.x) return 9.; float d=abs(abs(L.z)-uRib.w); d=uDisc>.5?min(d,abs(abs(L.y)-uRib.w)):min(d,min(abs(L.y),abs(abs(L.y)-uRib.z))); return d/uRib.y; }
float front(vec3 L){ return uDisc>.5 ? length(L.yz)/uSz.x : ((uSgn*L.y+uSz.x)/(2.*uSz.x)+.09*L.z*L.z/(uSz.y*uSz.y))/1.09; }`;
const FACE = `float s=wall(L), v=0.; if(s>1.) s=.5+.5*rib(L); s=clamp(s,0.,1.);
  if(uMode<.5){ for(int i=0;i<9;i++){ float k=float(2*i+1); v+=4./(k*3.14159)*sin(k*3.14159*s)*exp(-k*k*uTau); } cap=heat(v); }
  else if(uMode<1.5){ float z=2.*s-1., g=1./3.-z*z; cap=g>0.?mix(vec3(.96),vec3(.82,.12,.10),min(1.,g*3.)):mix(vec3(.96),vec3(.10,.30,.78),min(1.,-g*1.5)); }
  else cap=uPlastic*(1.04+.12*(rnd(floor(L.xy*900.))-.5)*clamp(1.-fwidth(L.y)*500.,0.,1.));`;
export function plastic(cut, lvl = 6) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: .36, clearcoat: .45, clearcoatRoughness: .22, side: THREE.DoubleSide, shadowSide: THREE.BackSide, bumpScale: 1.6 });
  m.clippingPlanes = [cut.plane]; m.clipShadows = true;
  const u = m.u = { uPl: cut.u, uLvl: { value: lvl }, uDir: { value: 1 }, uNat: { value: 0 }, uRib: { value: new THREE.Vector4() }, uCap: { value: new THREE.Color(1, .5, .1) }, uFill: { value: 1.1 }, uMode: { value: 0 }, uTau: { value: 0 }, uD: { value: .03 }, uT: { value: .005 }, uDisc: { value: 0 }, uSgn: { value: 1 }, uSz: { value: new THREE.Vector4(.1, .1, .01, 0) }, uPlastic: { value: new THREE.Color() } };
  m.onBeforeCompile = sh => { inject(sh, u, FACE, HEAT);
    sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif(front(cL)>uFill) discard;')
      .replace('bool onCut=t>0.&&t<1.;', 'bool onCut=t>0.&&t<1.; if(onCut){ vec3 l=cC+(cL-cC)*t; if(front(l)>uFill||wall(l)<-.01||(wall(l)>1.01&&rib(l)>1.02)) onCut=false; } if(!onCut&&uFill<1.) gl_FragColor=vec4(1.,.52,.12,1.);'); };
  m.customProgramCacheKey = () => 'plastic'; return m;
}
export function dress(m, p, code) {             /* tell the plastic which part it is on */
  const u = m.u; u.uD.value = p.D; u.uT.value = p.T; u.uDisc.value = p.disc ? 1 : 0; u.uSz.value.set(p.H / 2, p.W / 2, p.r, 0); const h = Math.min(p.D * .4, p.D - p.T - .002); u.uRib.value.set(h > .002 ? h : -1, p.T * .3, (p.H / 2 - p.T * 1.02) / 2, p.W / 4); const b = bump(code); if (m.bumpMap !== b) { const first = !m.bumpMap; m.bumpMap = b; if (first) m.needsUpdate = true; }
}
const HOT = new THREE.Color(0xff7414), SOFT = new THREE.Color(0xff9a4a);
export function warm(m, color, q) {             /* q = 0 mould-cold, 1 melt-hot */
  const g = Math.max(0, Math.min(1, (q - .32) / .6)), k = g * g * (3 - 2 * g); m.color.copy(color).lerp(SOFT, k * .9); m.emissive.copy(HOT); m.emissiveIntensity = k * .6; m.u.uPlastic.value.copy(color).convertLinearToSRGB();
}
