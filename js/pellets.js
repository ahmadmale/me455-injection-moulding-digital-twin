/* pellets.js - the plastic itself: the box it stands in, the hose, what is in the hopper, and changing it.

   A new mould is only half of a product change. The hopper and the barrel still hold the old plastic,
   so the old pellets run out, the new ones are sucked up from their own box, and the screw pushes the
   last of the old melt out before a good part can be made. */

import * as THREE from 'three';
import { PLASTIC } from './cut.js';
import { rbox, cyl, tube, merge } from './machine.js';

export const SHORT = { PP: 'PP', PS: 'PS', 'PE-HD': 'PE-HD', 'PE-LD': 'PE-LD', PVC: 'PVC' };
/* what an operator sets with each plastic: melt and mould temperature */
export const HEAT = { PP: [230, 30], PS: [220, 40], 'PE-HD': [230, 40], 'PE-LD': [215, 30], PVC: [190, 35] };
export const BOX = { x: 3.05, z: 1.42 };
const HX = 1.42, AX = 1.6, ease = f => f * f * (3 - 2 * f), clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function label(name, full, color) {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 512; c.height = 384;
  g.fillStyle = '#f4f1e8'; g.fillRect(0, 0, 512, 384); g.fillStyle = color; g.fillRect(0, 0, 512, 92); g.lineWidth = 6; g.strokeStyle = '#2a2d31'; g.strokeRect(3, 3, 506, 378);
  g.fillStyle = '#16191d'; g.textAlign = 'center'; g.font = '800 118px Inter,Arial,sans-serif'; g.fillText(name, 256, 214); g.font = '600 32px Inter,Arial,sans-serif'; g.fillText(full, 256, 272, 480); g.font = '500 27px Inter,Arial,sans-serif'; g.fillText('plastic pellets, dry, 500 kg', 256, 326);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function buildPellets(scene, hopper, names, blob) {
  /* the hopper's own pellets, lowest first, so that fewer of them is a lower level */
  const o = new THREE.Object3D(), m = new THREE.Matrix4(), all = []; for (let i = 0; i < hopper.count; i++) { hopper.getMatrixAt(i, m); all.push(m.clone()); }
  all.sort((a, b) => a.elements[13] - b.elements[13]); all.forEach((q, i) => hopper.setMatrixAt(i, q)); hopper.instanceMatrix.needsUpdate = true; const FULL = all.length;
  const grain = new THREE.CylinderGeometry(.011, .011, .02, 6), pel = () => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .42 });
  const g = new THREE.Group(); scene.add(g); const none = q => { q.raycast = () => {}; return q; };

  /* one box of plastic on its pallet: card walls, a label, pellets on top */
  function box() {
    const b = new THREE.Group(), card = new THREE.MeshStandardMaterial({ color: 0xc09a66, roughness: .92 }), wood = new THREE.MeshStandardMaterial({ color: 0xa88455, roughness: .95 }), W = .46, H = .86;
    const add = (l, mt) => { const q = none(new THREE.Mesh(Array.isArray(l) ? merge(l) : l, mt)); q.castShadow = q.receiveShadow = true; b.add(q); return q; };
    add([-.36, 0, .36].flatMap(z => [rbox(-.5, .5, .10, .125, z - .1, z + .1, 0)]).concat([-.42, 0, .42].map(x => rbox(x - .05, x + .05, 0, .10, -.46, .46, 0))), wood);
    add([rbox(-W, W, .125, H, W - .02, W, 0), rbox(-W, W, .125, H, -W, -W + .02, 0), rbox(-W, -W + .02, .125, H, -W, W, 0), rbox(W - .02, W, .125, H, -W, W, 0)], card);
    const mat = pel(), N = 900, I = none(new THREE.InstancedMesh(grain, mat, N)); let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < N; i++) { o.position.set((r() * 2 - 1) * (W - .04), H - .10 + r() * .035, (r() * 2 - 1) * (W - .04)); o.rotation.set(r() * 6, r() * 6, r() * 6); o.updateMatrix(); I.setMatrixAt(i, o.matrix); } b.add(I);
    const bed = add(rbox(-W + .02, W - .02, .13, H - .09, -W + .02, W - .02, 0), mat.clone()), sign = new THREE.MeshBasicMaterial(), p = none(new THREE.Mesh(new THREE.PlaneGeometry(.62, .465), sign)); p.position.set(0, .50, W + .003); b.add(p);
    const q = p.clone(); q.raycast = () => {}; q.position.set(-W - .003, .50, 0); q.rotation.y = -Math.PI / 2; b.add(q);
    b.fill = (k, c) => { mat.color.copy(c); bed.material.color.copy(c).multiplyScalar(.8); if (sign.map) sign.map.dispose(); sign.map = label(SHORT[k] || k, names[k].replace(/ \(.*/, ''), '#' + c.getHexString()); sign.needsUpdate = true; };
    g.add(b); return b;
  }
  const A = box(), B = box(); B.visible = false; const under = blob(BOX.x, BOX.z, .95, .95, .8);
  const hit = new THREE.Mesh(new THREE.BoxGeometry(.94, .95, .94), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); hit.position.set(BOX.x, .475, BOX.z); hit.userData.part = 'pellets'; g.add(hit);
  /* suction hose from the box to the loader on top of the hopper */
  const hose = none(new THREE.Mesh(tube([[BOX.x - .1, .97, BOX.z - .1], [BOX.x - .1, 1.7, BOX.z - .1], [BOX.x - .35, 2.75, BOX.z - .55], [2.1, 3.12, .42], [1.6, 3.10, .12], [HX, 2.92, 0], [HX, 2.72, 0]], .034), new THREE.MeshStandardMaterial({ color: 0x9fb2c2, roughness: .25, metalness: .1, transparent: true, opacity: .55, depthWrite: false }))); g.add(hose);
  const lance = none(new THREE.Mesh(merge([cyl('y', .042, .66, 1.12, BOX.x - .1, BOX.z - .1, 16), cyl('y', .10, 2.74, 2.90, HX, 0, 24)]), new THREE.MeshStandardMaterial({ color: 0x8d959e, roughness: .35, metalness: .7 }))); lance.castShadow = true; g.add(lance);
  /* the slide at the bottom of the hopper and the bin the old pellets run into */
  const BIN = { x: 1.42, z: 1.12 }, chute = none(new THREE.Mesh(tube([[HX, 1.99, .05], [HX, 1.93, .30], [HX, 1.60, .82], [HX, 1.42, BIN.z]], .05), new THREE.MeshStandardMaterial({ color: 0xaab2ba, roughness: .3, metalness: .6, transparent: true, opacity: .75 }))), bin = new THREE.Group();
  const bw = new THREE.MeshStandardMaterial({ color: 0x2d5c94, roughness: .5 }), heapM = pel(), heap = none(new THREE.Mesh(new THREE.CylinderGeometry(.19, .19, 1, 24), heapM)); bin.add(none(new THREE.Mesh(merge([cyl('y', .215, 0, .02, 0, 0, 28)]), bw)), none(new THREE.Mesh(new THREE.CylinderGeometry(.24, .205, .52, 28, 1, true).translate(0, .27, 0), Object.assign(bw.clone(), { side: THREE.DoubleSide })))); bin.add(heap); bin.position.set(BIN.x, 0, BIN.z); g.add(chute, bin); chute.visible = bin.visible = false;
  /* pellets on the move */
  const M = 260, mv = pel(), I = none(new THREE.InstancedMesh(grain, mv, M)); I.frustumCulled = false; I.visible = false; g.add(I); const seed = Array.from({ length: M }, (_, i) => [((i * 7919) % 997) / 997, ((i * 104729) % 991) / 991, ((i * 1299709) % 983) / 983]);
  const DOWN = new THREE.CatmullRomCurve3([[HX, 2.02, .03], [HX, 1.93, .30], [HX, 1.60, .82], [HX, 1.40, BIN.z], [HX, .9, BIN.z], [HX, .3, BIN.z]].map(p => new THREE.Vector3(...p))), v = new THREE.Vector3();
  const flow = (where, t, bottom) => { I.visible = true; for (let i = 0; i < M; i++) { const [a, b, c] = seed[i], u = (a + t * (where === 'in' ? 1.6 : .9)) % 1; if (where === 'out') { DOWN.getPoint(u, v); v.x += (b - .5) * .06; v.y += (c - .5) * .05; } else v.set(HX + (b - .5) * (.05 + u * .16), 2.72 - u * u * (2.72 - bottom), -.02 - c * .08); o.position.copy(v); o.rotation.set(b * 6 + t * 5, c * 6, a * 6); o.updateMatrix(); I.setMatrixAt(i, o.matrix); } I.instanceMatrix.needsUpdate = true; };
  /* the melt in the barrel, as a coloured band in the cut: old plastic to the left, new from the right */
  const X0 = .13, X1 = 1.36, band = (z) => { const q = none(new THREE.Mesh(new THREE.PlaneGeometry(1, .088), new THREE.MeshBasicMaterial({ transparent: true, opacity: .78, depthWrite: false, depthTest: false }))); q.renderOrder = 40; q.position.set(0, AX, z); q.visible = false; g.add(q); return q; }, oldB = band(.02), newB = band(.021);

  /* sight glass in the front of the hopper: the level can be read with the machine closed */
  const R = .316, AN = .62, Y0 = 2.42, Y1 = 2.655, seen = [], wg = new THREE.Group(); g.add(wg); const pane = (r, a, y0, y1) => new THREE.CylinderGeometry(r, r, y1 - y0, 24, 1, true, -a, 2 * a).translate(HX, (y0 + y1) / 2, 0);
  const back = none(new THREE.Mesh(pane(.3125, AN, Y0, Y1), new THREE.MeshStandardMaterial({ color: 0x2b3036, roughness: .8 }))), glass = none(new THREE.Mesh(pane(.330, AN, Y0, Y1), new THREE.MeshStandardMaterial({ color: 0xe6f3f8, transparent: true, opacity: .13, roughness: .05, depthWrite: false })));
  const frame = none(new THREE.Mesh(merge([[Y0 - .014, Y0 + .004], [Y1 - .004, Y1 + .014]].flatMap(([a, b]) => Array.from({ length: 12 }, (_, i) => { const t = -AN + (i + .5) / 12 * 2 * AN, q = rbox(-.019, .019, a, b, R - .006, R + .020, 0); q.rotateY(t); q.translate(HX, 0, 0); return q; })).concat([-AN, AN].map(t => { const q = rbox(-.009, .009, Y0 - .014, Y1 + .014, R - .006, R + .020, 0); q.rotateY(t); q.translate(HX, 0, 0); return q; }))), new THREE.MeshStandardMaterial({ color: 0x737b84, roughness: .35, metalness: .7 })));
  const wm = pel(), WN = 1500, W = none(new THREE.InstancedMesh(new THREE.CylinderGeometry(.0085, .0085, .016, 6), wm, WN)); { let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; const l = Array.from({ length: WN }, () => [Y0 + .004 + r() * (Y1 - Y0 - .012), (r() * 2 - 1) * (AN - .03), r()]).sort((a, b) => a[0] - b[0]); l.forEach(([y, a, c], i) => { const q = R + c * .006; o.position.set(HX + q * Math.sin(a), y, q * Math.cos(a)); o.rotation.set(c * 9, a * 20, y * 60); o.updateMatrix(); W.setMatrixAt(i, o.matrix); }); }
  wg.add(back, W, frame, glass);

  const now = { k: '', c: new THREE.Color(), level: 1 };
  const inH = new THREE.Color(); hopper.frustumCulled = false;
  const level = f => { now.level = f; hopper.count = Math.round(FULL * clamp(f, 0, 1)); W.count = Math.round(WN * clamp((f - .3) / .55, 0, 1)); };
  const top = f => 1.95 + (2.56 - 1.95) * Math.cbrt(clamp(f, .001, 1));
  const api = {
    now, box: hit,
    /* every frame: the colour goes on whichever twin of the material is in use; the glass goes when the front is cut away */
    tick(cut) { hopper.material.color.copy(inH); wm.color.copy(inH); PLASTIC.value.copy(inH).convertLinearToSRGB(); wg.visible = !cut; under.position.x = A.visible ? A.position.x : B.position.x; },
    /* what is in the machine at this moment, without any show */
    set(k, c) { if (now.k === k && now.c.equals(c)) return; now.k = k; now.c.copy(c); inH.copy(c); A.fill(k, c); A.position.set(BOX.x, 0, BOX.z); A.visible = true; level(1); },
    clear() { chute.visible = bin.visible = I.visible = oldB.visible = newB.visible = B.visible = false; A.position.set(BOX.x, 0, BOX.z); hose.visible = lance.visible = true; level(1); },
    /* 1: the old pellets run out of the hopper */
    drain(f, t) { lance.visible = true; chute.visible = bin.visible = true; heapM.color.copy(now.c); mv.color.copy(now.c); level(1 - f); heap.scale.y = Math.max(.01, .42 * f); heap.position.y = .02 + heap.scale.y / 2; if (f < .97) flow('out', t); else I.visible = false; },
    /* 2: its box is wheeled away and the new one comes in */
    boxes(f, k, c) { I.visible = false; chute.visible = false; bin.visible = f < .5; if (B.k !== k || !B.c.equals(c)) { B.k = k; B.c = c.clone(); B.fill(k, c); } const a = ease(clamp(f / .5, 0, 1)), b = ease(clamp((f - .45) / .5, 0, 1)); lance.visible = f < .02 || f > .96; A.position.set(BOX.x + 3.4 * a, 0, BOX.z); A.visible = f < .5; B.visible = f >= .5; B.position.set(BOX.x + 3.4 * (1 - b), 0, BOX.z); },
    /* 3: the new pellets are sucked up and fall into the hopper */
    fill(f, t, c) { bin.visible = false; lance.visible = B.visible = true; A.visible = false; B.position.set(BOX.x, 0, BOX.z); mv.color.copy(c); inH.copy(c); level(f); if (f < .98) flow('in', t, top(f)); else I.visible = false; },
    /* 4: the screw turns and the new melt pushes the old one out */
    purge(f, c) { I.visible = false; const x = X1 - (X1 - X0) * f; oldB.visible = f < .995; newB.visible = true; oldB.material.color.copy(now.c); newB.material.color.copy(c); oldB.scale.x = Math.max(.001, x - X0); oldB.position.x = (X0 + x) / 2; newB.scale.x = Math.max(.001, X1 - x); newB.position.x = (x + X1) / 2; }
  };
  return api;
}
