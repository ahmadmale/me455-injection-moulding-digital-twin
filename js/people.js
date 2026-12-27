/* people.js - the crew: people who walk through the hall and work at the other machines.

   The bodies, faces and recorded movements are Microsoft Rocketbox avatars (MIT licence, see
   assets/people/LICENSE.md), packed small for the web. Their clothes were repainted by Gemini.
   They load after the page is already usable, and the page works the same without them. */

import * as THREE from 'three';

const DIR = 'assets/people/', V = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
const TYPES = { Float32Array, Int16Array, Uint16Array, Int8Array, Uint8Array };

async function pack(name) {
  const r = await fetch(DIR + name); if (!r.ok) throw new Error(name + ' ' + r.status);
  const t = atob((await r.json()).b64), u8 = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u8[i] = t.charCodeAt(i);
  const b = u8.buffer, p = new DataView(b).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, p - 4))), a = {};
  for (const [n, k, off, len] of h.v) a[n] = new TYPES[k](b, p + off, len);
  return { h, a };
}

function clipsOf({ h, a }) {
  const out = {};
  for (const [id, c] of Object.entries(h.clips)) {
    const t = Float32Array.from({ length: c.n }, (_, i) => c.d * i / (c.n - 1)), q = a[id + 'q'], p = a[id + 'p'], w = c.n * 4;
    const tr = c.b.map((b, i) => new THREE.QuaternionKeyframeTrack(b + '.quaternion', t, Float32Array.from(q.subarray(i * w, (i + 1) * w), v => v / 32767)));
    tr.push(new THREE.VectorKeyframeTrack('B.position', t, Float32Array.from(p, v => v / 1e4)));
    out[id] = new THREE.AnimationClip(id, c.d, tr); out[id].v = c.v;
  }
  return out;
}

function body({ h, a }, map) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(a.pos, v => v / 1e4), 3)); g.setAttribute('normal', new THREE.BufferAttribute(a.nor, 3, true));
  g.setAttribute('uv', new THREE.BufferAttribute(a.uv, 2, true)); g.setAttribute('skinIndex', new THREE.BufferAttribute(a.si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(a.sw, 4, true)); g.setIndex(new THREE.BufferAttribute(a.ix, 1));
  const bones = h.bones.map(b => { const o = new THREE.Bone(); o.name = b.n; o.position.fromArray(b.t); o.quaternion.fromArray(b.q); return o; });
  h.bones.forEach((b, i) => { if (b.p >= 0) bones[b.p].add(bones[i]); });
  const m = new THREE.SkinnedMesh(g, new THREE.MeshStandardMaterial({ map, roughness: .82, metalness: 0, envMapIntensity: .95 })), o = new THREE.Group();
  o.add(bones[0], m); o.updateMatrixWorld(true); m.bind(new THREE.Skeleton(bones, bones.map((_, i) => new THREE.Matrix4().fromArray(a.inv, i * 16))), new THREE.Matrix4());
  m.castShadow = true; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .95, 0), 1.25);
  const bone = Object.fromEntries(bones.map(b => [b.name, b])); return { o, m, bone, hip: h.h };
}

/* a closed route with rounded corners, as evenly spaced points */
function route(pts, R = 1.1) {
  const l = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], ua = [a[0] - p[0], a[1] - p[1]], ub = [b[0] - p[0], b[1] - p[1]], la = Math.hypot(...ua), lb = Math.hypot(...ub), r = Math.min(R, la / 2, lb / 2);
    const s = [p[0] + ua[0] / la * r, p[1] + ua[1] / la * r], e = [p[0] + ub[0] / lb * r, p[1] + ub[1] / lb * r];
    for (let k = 0; k <= 10; k++) { const t = k / 10, u = 1 - t; l.push([u * u * s[0] + 2 * u * t * p[0] + t * t * e[0], u * u * s[1] + 2 * u * t * p[1] + t * t * e[1]]); }
  }
  const at = [0]; for (let i = 1; i <= l.length; i++) { const a = l[i - 1], b = l[i % l.length]; at.push(at[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const len = at[l.length];
  return { len, get(s) { s = ((s % len) + len) % len; let i = 0, j = l.length; while (j - i > 1) { const m = (i + j) >> 1; at[m] <= s ? i = m : j = m; } const f = (s - at[i]) / Math.max(1e-6, at[i + 1] - at[i]), a = l[i], b = l[(i + 1) % l.length]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; } };
}

/* who is where. Angles: 0 looks towards the front of the hall */
const CREW = [
  { id: 'm108', walk: 'walkA', path: [[-6.9, -3.8], [-6.9, 8.1], [9.8, 8.1], [9.8, 2.2], [5.7, 1.2], [5.7, -3.8]], s: 38 },
  { id: 'f101', walk: 'walkF', path: [[6.9, -5.0], [6.9, -20.4], [-7.4, -20.4], [-7.4, -5.0]], s: 2 },
  { id: 'm102', walk: 'walkB', path: [[5.6, -12.9], [-6.5, -12.9], [-6.5, -19.2], [5.6, -19.2]], s: 9, stops: [[6, 'look']] },
  { id: 'm104', at: [.12, -7.02, Math.PI], acts: ['work', 'look', 'work', 'read'] },
  { id: 'm107', at: [.12, -15.52, Math.PI], acts: ['work', 'idle', 'work', 'look'], t: 5 },
  { id: 'm101', at: [8.1, -7.4, -.45], acts: ['note', 'look', 'read', 'idle'], board: true }
];

export async function crew(scene, T, machines) {
  const moves = clipsOf(await pack('moves.json')), L = new THREE.TextureLoader(), g = new THREE.Group(), all = []; g.name = 'crew';
  await Promise.all(CREW.map(async c => {
    const [d, map] = await Promise.all([pack(c.id + '.json'), L.loadAsync(DIR + c.id + '.webp')]); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    const b = body(d, map), p = { ...c, ...b, mix: new THREE.AnimationMixer(b.o), act: null, act0: {}, k: 0, wait: 0, v: 0, yaw: 0, x: 0, z: 0 };
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(1.15, .95).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: T.blob, transparent: true, opacity: .55, depthWrite: false, toneMapped: false })); sh.position.y = .007; sh.renderOrder = 1; b.o.add(sh); if (c.board) clipboard(p, moves);
    if (c.path) { p.r = route(c.path); const [x, z] = p.r.get(p.s); p.x = x; p.z = z; const n = p.r.get(p.s + .3); p.yaw = Math.atan2(n[0] - x, n[1] - z); play(p, moves, c.walk, 0); p.act.time = Math.random() * moves[c.walk].duration; }
    else { [p.x, p.z, p.yaw] = c.at; play(p, moves, c.acts[0], 0); p.act.time = c.t || 0; }
        place(p); g.add(b.o); all.push(p);
  }));
  scene.add(g);
  const near = (x, z, r) => g.visible && all.some(p => Math.hypot(p.x - x, p.z - z) < r);
  return { g, all, moves, near, tick(dt, you) { if (!g.visible) return; for (const p of all) step(p, dt, you, moves, all); } };
}

function play(p, moves, id, fade = .35) {
  const a = p.act0[id] ||= p.mix.clipAction(moves[id]); if (a === p.act) return;
  a.reset(); a.enabled = true; a.setEffectiveWeight(1); a.play(); if (p.act && fade) a.crossFadeFrom(p.act, fade, false); p.act = a; p.now = id;
}
function place(p) { p.o.position.set(p.x, 0, p.z); p.o.rotation.y = p.yaw; }

function step(p, dt, you, moves, all) {
  if (p.r) {
    /* give way: to you, and to anyone standing or walking just ahead */
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), ahead = (x, z, d) => { const dx = x - p.x, dz = z - p.z, f = dx * fx + dz * fz, s = Math.abs(dx * fz - dz * fx); return f > -.1 && f < d && s < .62; };
    const stop = (you && ahead(you.x, you.z, 1.5)) || all.some(o => o !== p && o.r && Math.cos(o.yaw - p.yaw) > .3 && ahead(o.x, o.z, 1.3));
    if (p.wait > 0) { p.wait -= dt; if (p.wait <= 0) p.now = ''; }
    const go = !stop && !(p.wait > 0), full = moves[p.walk].v;
    if (go && p.now !== p.walk) play(p, moves, p.walk, .4); else if (!go && p.now === p.walk) play(p, moves, 'idle', .35);
    p.v += ((go ? full : 0) - p.v) * (1 - Math.exp(-dt * 7)); const s0 = p.s; p.s += p.v * dt;
    const a = p.r.get(p.s), n = p.r.get(p.s + .25); p.x = a[0]; p.z = a[1]; const want = Math.atan2(n[0] - a[0], n[1] - a[1]); let d = want - p.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); p.yaw += d * (1 - Math.exp(-dt * 8));
    for (const [at, id] of p.stops || []) { const m = p.r.len, u = ((s0 % m) + m) % m, w = ((p.s % m) + m) % m; if (u < at && w >= at && w - u < 1) { p.wait = moves[id].duration; play(p, moves, id, .4); } }
    place(p);
  } else if (p.act.time > p.act.getClip().duration - .45) { p.k = (p.k + 1) % p.acts.length; const id = p.acts[p.k]; if (id === p.now) p.now = ''; if (p.act.getClip().name !== id) play(p, moves, id, .4); }
  p.mix.update(dt);
}

function clipboard(p, moves) {
  const m = (c, r) => new THREE.MeshStandardMaterial({ color: c, roughness: r }), b = new THREE.Group();
  const add = (g, k) => { const q = new THREE.Mesh(g, k); q.castShadow = true; b.add(q); return q; };
  add(new THREE.BoxGeometry(.23, .006, .32), m(0x6b4a2b, .7)); add(new THREE.BoxGeometry(.205, .003, .285).translate(0, .0042, .008), m(0xf6f5ef, .9)); add(new THREE.BoxGeometry(.09, .012, .03).translate(0, .007, -.145), m(0xb9bec4, .35));
  /* held the way a person reads: top edge away and up, face towards the eyes, resting on the left hand */
  const a = p.mix.clipAction(moves.note); a.play(); a.time = 5; p.mix.update(0); p.o.updateMatrixWorld(true);
  const L = p.bone.B_L_Hand, R = p.bone.B_R_Hand, l = L.getWorldPosition(new THREE.Vector3()), r = R.getWorldPosition(new THREE.Vector3());
  const y = new THREE.Vector3(0, .82, -.57), z = new THREE.Vector3(0, -.57, -.82), x = new THREE.Vector3().crossVectors(y, z), W = new THREE.Matrix4().makeBasis(x, y, z);
  W.setPosition(l.x * .72 + r.x * .28, l.y - .015, l.z + .075); b.matrixAutoUpdate = false; b.matrix.copy(L.matrixWorld).invert().multiply(W); L.add(b); a.stop();
}
