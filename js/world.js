/* world.js - the factory you walk into.

   A real 3-D scene: the hall, and one injection moulding machine modelled
   to scale out of the parts the course cares about. Nothing here knows any
   physics; game.js moves it from the solver's numbers. */

import * as THREE from 'three';

export const PARTS = {};          /* part id -> the object you can look at */

/* ------------------------------------------------------------- textures
   Seamless surfaces so the hall and the machine read as real materials
   rather than coloured boxes. They are AI-generated (Gemini), tiled here. */
const TL = new THREE.TextureLoader();
/* a matching normal map, so a flat face catches light like real relief */
function nrm(name, rx = 1, ry = 1) {
  const t = TL.load('assets/nrm/' + name + '_n.jpg');
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  return t;
}

function tex(file, rx, ry, aniso = 8) {
  const t = TL.load('assets/tex/' + file);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}
/* The photographs, mapped straight onto the metal they are photographs of. */
function photo(file, rx = 1, ry = 1) {
  const t = TL.load('assets/' + file);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const TX = {
  floor:  () => tex('floor.jpg', 14, 9),
  wallX:  () => tex('wall.jpg', 9, 2),
  wallZ:  () => tex('wall.jpg', 6, 2),
  paint:  r => tex('paint.jpg', r, r),
  steel:  r => tex('steel.jpg', r, r),
  yellow: r => tex('yellow.jpg', r, r)
};

const add = (parent, mesh, part) => {
  if (part) { mesh.userData.part = part; (PARTS[part] ||= []).push(mesh); }
  mesh.castShadow = true; mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
};

const mat = (color, metalness, roughness, o = {}) =>
  new THREE.MeshStandardMaterial({ color, metalness, roughness, ...o });

const M = {
  base:    mat(0xe6eaf0, 0.45, 0.58, { map: TX.paint(3), normalMap: nrm('paint', 3, 3), normalScale: new THREE.Vector2(0.7, 0.7) }),
  steel:   mat(0xb9c2cf, 0.82, 0.30, { map: TX.steel(2), normalMap: nrm('steel', 2, 2), normalScale: new THREE.Vector2(0.4, 0.4) }),
  chrome:  mat(0xdfe6f0, 0.95, 0.11, { map: TX.steel(1) }),
  cover:   mat(0xf0f2f5, 0.22, 0.46, { map: TX.paint(2), color: 0xd8dde3 }),
  yellow:  mat(0xffffff, 0.30, 0.40, { map: TX.yellow(1), normalMap: nrm('yellow'), normalScale: new THREE.Vector2(0.5, 0.5) }),
  dark:    mat(0xc8ced8, 0.52, 0.54, { map: TX.paint(1.5) }),
  heater:  mat(0x8a5a46, 0.50, 0.60),
  /* photographic skins */
  pBarrel: mat(0xffffff, 0.55, 0.42, { map: photo('parts/barrel.jpg', 2, 1) , normalMap: nrm('barrel', 2, 1), normalScale: new THREE.Vector2(1.5, 1.5) }),
  pClamp:  mat(0xffffff, 0.45, 0.48, { map: photo('parts/clamp.jpg') , normalMap: nrm('clamp', 1, 1), normalScale: new THREE.Vector2(1.5, 1.5) }),
  pCool:   mat(0xffffff, 0.45, 0.45, { map: photo('parts/cooling.jpg') , normalMap: nrm('cooling', 1, 1), normalScale: new THREE.Vector2(1.5, 1.5) }),
  pEject:  mat(0xffffff, 0.45, 0.45, { map: photo('parts/ejector.jpg') , normalMap: nrm('ejector', 1, 1), normalScale: new THREE.Vector2(1.5, 1.5) }),
  pHopper: mat(0xffffff, 0.70, 0.30, { map: photo('parts/hopper.jpg', 2, 1) , normalMap: nrm('hopper', 2, 1), normalScale: new THREE.Vector2(1.5, 1.5) }),
  pBelt:   mat(0xffffff, 0.15, 0.70, { map: photo('parts/conveyor.jpg') , normalMap: nrm('conveyor', 1, 1), normalScale: new THREE.Vector2(1.5, 1.5) }),
  pBay:    new THREE.MeshBasicMaterial({ map: photo('mould-bay.jpg') }),
  glass:   new THREE.MeshPhysicalMaterial({ color: 0xbfe0f0, metalness: 0, roughness: 0.08,
             transmission: 0.88, transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
  belt:    mat(0x2f7d4f, 0.10, 0.80),
  crate:   mat(0x2f62a8, 0.05, 0.70),
  part:    mat(0xe8e2d4, 0.05, 0.55),
  floor:   mat(0xc9ced3, 0.06, 0.74, { map: TX.floor(), normalMap: nrm('floor', 14, 9), normalScale: new THREE.Vector2(0.5, 0.5) }),
  wall:    mat(0xf2f3f5, 0.02, 0.92, { map: TX.wallX(), normalMap: nrm('wall', 9, 2), normalScale: new THREE.Vector2(0.6, 0.6) }),
  wallZ:   mat(0xf2f3f5, 0.02, 0.92, { map: TX.wallZ(), normalMap: nrm('wall', 6, 2), normalScale: new THREE.Vector2(0.6, 0.6) }),
  sky:     new THREE.MeshBasicMaterial({ color: 0xf2f6fb })
};

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r, h, s = 24) => new THREE.CylinderGeometry(r, r, h, s);

/* ---------------------------------------------------------------- the hall */
export function buildHall(scene, backdropTexture) {
  const hall = new THREE.Group();
  const W = 34, D = 22, H = 7.5;

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), M.floor);
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  hall.add(floor);

  /* yellow walkway lines, like the photographs */
  const line = new THREE.MeshBasicMaterial({ color: 0xe3b61c });
  for (const [x, z, w, d] of [[0, 7.4, W - 4, 0.14], [0, -7.4, W - 4, 0.14], [-12.6, 0, 0.14, 14.6]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), line);
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.012, z);
    hall.add(m);
  }

  const wallGeom = [[0, H / 2, -D / 2, W, H, 0], [0, H / 2, D / 2, W, H, Math.PI],
                    [-W / 2, H / 2, 0, D, H, Math.PI / 2], [W / 2, H / 2, 0, D, H, -Math.PI / 2]];
  for (const [x, y, z, w, h, ry] of wallGeom) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), ry === 0 || ry === Math.PI ? M.wall : M.wallZ);
    m.position.set(x, y, z); m.rotation.y = ry; m.receiveShadow = true;
    hall.add(m);
  }
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), M.wall);
  ceil.rotation.x = Math.PI / 2; ceil.position.y = H;
  hall.add(ceil);

  /* bright window bands down the long wall, and a skylight strip */
  const glow = new THREE.MeshBasicMaterial({ color: 0xf4f8ff });
  for (let i = -2; i <= 2; i++) {
    for (const sx of [-1, 1]) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 3.8), glow);
      win.position.set(sx * (W / 2 - 0.04), 3.7, i * 3.9);
      win.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
      hall.add(win);
    }
  }
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(W - 6, 5), glow);
  sky.rotation.x = Math.PI / 2; sky.position.set(0, H - 0.04, 0);
  hall.add(sky);

  /* roof trusses, so the ceiling is not a blank sheet */
  const truss = mat(0xc3c8ce, 0.4, 0.6);
  for (let i = -4; i <= 4; i++) {
    const beam = new THREE.Mesh(box(W - 1, 0.22, 0.22), truss);
    beam.position.set(0, H - 0.5, i * 2.3);
    hall.add(beam);
    for (const x of [-W / 3, 0, W / 3]) {
      const post = new THREE.Mesh(box(0.18, 1.0, 0.18), truss);
      post.position.set(x, H - 1.0, i * 2.3);
      hall.add(post);
    }
  }
  /* service pipes along the long wall */
  for (const [y, c] of [[5.6, 0xb9c3cf], [5.25, 0xc9a07a]]) {
    const pipe = new THREE.Mesh(cyl(0.09, W - 2, 12), mat(c, 0.7, 0.4));
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(0, y, -D / 2 + 0.5);
    hall.add(pipe);
  }

  /* a second machine further down the line, simplified */
  const far = new THREE.Group();
  for (const [g_, m_, x_, y_] of [[box(6.2, 0.8, 1.6), M.base, 0, 0.4],
                                  [box(2.2, 1.5, 1.5), M.cover, -1.6, 1.55],
                                  [box(2.0, 1.4, 1.4), M.yellow, 0.6, 1.5],
                                  [box(2.0, 1.1, 1.1), M.cover, 2.6, 1.6]]) {
    const mesh = new THREE.Mesh(g_, m_);
    mesh.position.set(x_, y_, 0);
    far.add(mesh);
  }
  far.position.set(-1, 0, -7.2);
  far.traverse(o => { o.castShadow = o.receiveShadow = true; });
  hall.add(far);

  /* a few pallets of crates for scale */
  for (const [x, z] of [[-9, 4], [-9, 5.6], [-7.4, 4]]) {
    const c = new THREE.Mesh(box(1.1, 0.75, 1.1), M.crate);
    c.position.set(x, 0.45, z); c.castShadow = c.receiveShadow = true;
    hall.add(c);
  }

  scene.add(hall);
  return hall;
}

/* ------------------------------------------------------------- the machine */
export function buildMachine(scene) {
  const g = new THREE.Group();
  g.position.set(0, 0, 0);

  const BEDY = 0.42, AX = 1.55;            /* bed height, machine axis height */

  /* bed and base */
  add(g, new THREE.Mesh(box(7.0, 0.84, 1.7), M.base), 'bed').position.set(0, BEDY, 0);
  add(g, new THREE.Mesh(box(6.4, 0.16, 1.4), M.dark), 'bed').position.set(0, 0.08, 0);

  /* ---- clamping unit (negative x) ---- */
  const platen = (x, m, part) => {
    const skin = m === M.steel ? [M.pClamp, M.pClamp, m, m, M.pClamp, M.pClamp] : m;
    const p = add(g, new THREE.Mesh(box(0.30, 1.50, 1.50), skin), part);
    p.position.set(x, AX, 0);
    return p;
  };
  const endPlate = platen(-3.05, M.cover, 'platen-end');
  const fixedPl  = platen(-0.55, M.steel, 'platen-fix');
  const movingPl = platen(-1.95, M.steel, 'platen-mov');

  const ties = [];
  for (const dy of [0.52, -0.52]) for (const dz of [0.52, -0.52]) {
    const t = add(g, new THREE.Mesh(cyl(0.075, 2.5, 16), M.chrome), 'tie');
    t.rotation.z = Math.PI / 2;
    t.position.set(-1.8, AX + dy, dz);
    ties.push(t);
  }

  /* toggle linkage behind the moving platen */
  const toggle = new THREE.Group();
  for (const dz of [0.4, -0.4]) {
    for (const [dx, dy] of [[0.45, 0.16], [0.95, -0.16]]) {
      const l = add(toggle, new THREE.Mesh(box(0.85, 0.16, 0.16), M.steel), 'toggle');
      l.position.set(-3.05 + dx, AX + dy, dz);
    }
  }
  g.add(toggle);

  /* ---- the mould, between the platens ---- */
  const faces = (sides, ends) => [sides, sides, sides, sides, ends, ends];
  const mouldFix = add(g, new THREE.Mesh(box(0.50, 1.05, 1.05), faces(M.pCool, M.steel)), 'mould-cav');
  mouldFix.position.set(-0.95, AX, 0);
  const mouldMov = add(g, new THREE.Mesh(box(0.50, 1.05, 1.05), faces(M.pEject, M.steel)), 'mould-core');
  mouldMov.position.set(-1.55, AX, 0);

  /* cooling lines along both halves */
  const cools = [];
  for (const host of [[-0.95], [-1.55]]) for (const dy of [0.3, -0.3]) for (const dz of [0.32, -0.32]) {
    const c = add(g, new THREE.Mesh(cyl(0.045, 0.56, 10), M.chrome), 'cool');
    c.rotation.z = Math.PI / 2;
    c.position.set(host[0], AX + dy, dz);
    cools.push(c);
  }

  /* the part itself, in the parting plane */
  const partMesh = add(g, new THREE.Mesh(box(0.06, 0.62, 0.62),
    new THREE.MeshStandardMaterial({ color: 0xff8a2a, emissive: 0xff6a10,
      emissiveIntensity: 0.9, metalness: 0.05, roughness: 0.45 })), 'melt');
  partMesh.position.set(-1.25, AX, 0);

  /* ejector pins */
  const pins = [];
  for (const dy of [0.2, -0.2]) for (const dz of [0.2, -0.2]) {
    const p = add(g, new THREE.Mesh(cyl(0.028, 0.5, 10), M.chrome), 'pin');
    p.rotation.z = Math.PI / 2;
    p.position.set(-1.85, AX + dy, dz);
    pins.push(p);
  }

  /* a photograph of a real open mould, standing inside the clamp area, so
     looking through the guard shows real tooling behind the modelled parts */
  const bay = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.46), M.pBay);
  bay.position.set(-1.7, AX, -0.78);
  g.add(bay);

  /* ---- guard over the clamp ---- */
  const guard = new THREE.Group();
  const pane = add(guard, new THREE.Mesh(box(2.3, 1.5, 0.04), M.glass), 'guard');
  pane.position.set(-1.7, AX, 0.9);
  for (const [dx, dy, w, h] of [[0, 0.78, 2.4, 0.1], [0, -0.78, 2.4, 0.1],
                                [-1.2, 0, 0.1, 1.66], [1.2, 0, 0.1, 1.66]]) {
    const f = add(guard, new THREE.Mesh(box(w, h, 0.1), M.yellow), 'guardframe');
    f.position.set(-1.7 + dx, AX + dy, 0.9);
  }
  g.add(guard);

  /* ---- injection unit (positive x) ---- */
  const barrel = add(g, new THREE.Mesh(cyl(0.19, 2.3, 32), M.pBarrel), 'barrel');
  barrel.rotation.z = Math.PI / 2; barrel.position.set(1.0, AX, 0);
  for (let i = 0; i < 5; i++) {
    const b = add(g, new THREE.Mesh(cyl(0.225, 0.18, 24), M.heater), 'heater');
    b.rotation.z = Math.PI / 2; b.position.set(0.1 + i * 0.45, AX, 0);
  }
  const nozzle = add(g, new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.42, 20), M.steel), 'nozzle');
  nozzle.rotation.z = Math.PI / 2; nozzle.position.set(-0.32, AX, 0);

  const hopper = add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.1, 0.8, 28), M.pHopper), 'hopper');
  hopper.position.set(2.0, AX + 0.78, 0);

  const drive = add(g, new THREE.Mesh(box(0.9, 1.5, 1.2), M.cover), 'drive');
  drive.position.set(2.75, AX, 0);

  /* control panel you can walk up to */
  const panel = add(g, new THREE.Mesh(box(0.5, 0.65, 0.1), M.dark), 'drive');
  panel.position.set(-0.1, AX + 0.1, 0.92);
  panel.rotation.y = -0.25;

  /* ---- take-off conveyor ---- */
  const belt = add(g, new THREE.Mesh(box(2.6, 0.1, 0.7),
    [M.belt, M.belt, M.pBelt, M.belt, M.belt, M.belt]), 'belt');
  belt.position.set(-4.3, 0.95, 0);
  for (const dx of [-0.9, 0.9]) for (const dz of [-0.3, 0.3]) {
    const leg = add(g, new THREE.Mesh(box(0.07, 0.95, 0.07), M.chrome), 'belt');
    leg.position.set(-4.3 + dx, 0.48, dz);
  }
  const crate = add(g, new THREE.Mesh(box(1.0, 0.6, 0.9), M.crate), 'belt');
  crate.position.set(-5.9, 0.3, 0);

  scene.add(g);
  return { group: g, AX, fixedPl, movingPl, mouldFix, mouldMov, partMesh, pins, ties,
           cools, barrel, nozzle, hopper, belt, crate, toggle, guard };
}

/* a flat footprint the player cannot walk through */
export const BLOCKERS = [
  { x: 0,    z: 0,   w: 7.4, d: 2.1 },   /* the machine */
  { x: -4.3, z: 0,   w: 2.8, d: 1.0 },   /* conveyor    */
  { x: -5.9, z: 0,   w: 1.2, d: 1.1 },   /* crate       */
  { x: -8.6, z: 4.8, w: 3.4, d: 2.6 }    /* pallets     */
];
