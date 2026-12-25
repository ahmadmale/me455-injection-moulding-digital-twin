/* =====================================================================
   scene3d.js - a very small 3-D engine for the mould view.

   No dependencies and no WebGL: convex solids are projected by hand and
   painted back to front onto a normal 2-D canvas. That is enough for the
   handful of boxes and cylinders a mould is made of, it runs anywhere,
   and it keeps the whole project dependency-free.
   ===================================================================== */

export function camera(o = {}) {
  const c = {
    yaw: o.yaw ?? 0.62, pitch: o.pitch ?? 0.34,
    dist: o.dist ?? 540, fov: o.fov ?? 600,
    target: (o.target ?? [0, 0, 0]).slice(),
    min: o.min ?? 220, max: o.max ?? 2600
  };
  c.home = { yaw: c.yaw, pitch: c.pitch, dist: c.dist, target: c.target.slice() };
  c.t = { yaw: c.yaw, pitch: c.pitch, dist: c.dist, target: c.target.slice() };
  return c;
}

/** Ease the camera towards where the controls have asked it to be.
 *  Returns true while it is still moving, so the loop knows to redraw. */
export function settle(c, k = 0.20) {
  if (!c.t) return false;
  const d = [c.t.yaw - c.yaw, c.t.pitch - c.pitch, (c.t.dist - c.dist) / 400,
             (c.t.target[0] - c.target[0]) / 400, (c.t.target[1] - c.target[1]) / 400,
             (c.t.target[2] - c.target[2]) / 400];
  const mag = Math.max(...d.map(Math.abs));
  if (mag < 2e-4) {
    c.yaw = c.t.yaw; c.pitch = c.t.pitch; c.dist = c.t.dist;
    c.target = c.t.target.slice();
    return false;
  }
  c.yaw   += (c.t.yaw   - c.yaw)   * k;
  c.pitch += (c.t.pitch - c.pitch) * k;
  c.dist  += (c.t.dist  - c.dist)  * k;
  for (let i = 0; i < 3; i++) c.target[i] += (c.t.target[i] - c.target[i]) * k;
  return true;
}

/** Fly the camera to look at a point from a sensible angle. */
export function focus(c, p, dist) {
  c.t.target = p.slice();
  if (dist) c.t.dist = Math.max(c.min, Math.min(c.max, dist));
}

export function home(c) {
  c.t.yaw = c.home.yaw; c.t.pitch = c.home.pitch;
  c.t.dist = c.home.dist; c.t.target = c.home.target.slice();
}

/* world -> camera space */
function toCam(cam, p) {
  const x = p[0] - cam.target[0], y = p[1] - cam.target[1], z = p[2] - cam.target[2];
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
  const X = x * cy - z * sy, Z1 = x * sy + z * cy;
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const Y = y * cp - Z1 * sp, Z = y * sp + Z1 * cp;
  return [X, Y, Z + cam.dist];
}

/** Project a world point to screen pixels. Returns [x, y, depth]. */
export function project(cam, p, w, h) {
  const c = toCam(cam, p);
  const z = Math.max(c[2], 1);
  return [w / 2 + (cam.shiftX || 0) + cam.fov * c[0] / z,
          h / 2 + (cam.shiftY || 0) - cam.fov * c[1] / z, z];
}

/* ---------------------------------------------------------------- solids */
/** Axis-aligned box centred on (cx,cy,cz). */
export function box(cx, cy, cz, sx, sy, sz, col, a = 1, tag) {
  const X = sx / 2, Y = sy / 2, Z = sz / 2;
  const v = [
    [cx - X, cy - Y, cz - Z], [cx + X, cy - Y, cz - Z], [cx + X, cy + Y, cz - Z], [cx - X, cy + Y, cz - Z],
    [cx - X, cy - Y, cz + Z], [cx + X, cy - Y, cz + Z], [cx + X, cy + Y, cz + Z], [cx - X, cy + Y, cz + Z]
  ];
  const q = [[0,1,2,3],[5,4,7,6],[4,0,3,7],[1,5,6,2],[3,2,6,7],[4,5,1,0]];
  return { faces: q.map(f => ({ p: f.map(i => v[i]), col, a, tag })) };
}

/** Cylinder about the Y axis, centred on (cx,cy,cz). */
export function cylinder(cx, cy, cz, r, hh, seg, col, a = 1, tag) {
  const faces = [], top = [], bot = [];
  for (let i = 0; i < seg; i++) {
    const t0 = 2 * Math.PI * i / seg, t1 = 2 * Math.PI * (i + 1) / seg;
    const p0 = [cx + r * Math.cos(t0), cy - hh / 2, cz + r * Math.sin(t0)];
    const p1 = [cx + r * Math.cos(t1), cy - hh / 2, cz + r * Math.sin(t1)];
    const p2 = [cx + r * Math.cos(t1), cy + hh / 2, cz + r * Math.sin(t1)];
    const p3 = [cx + r * Math.cos(t0), cy + hh / 2, cz + r * Math.sin(t0)];
    faces.push({ p: [p0, p1, p2, p3], col, a, tag });
    top.push(p3); bot.push(p0);
  }
  faces.push({ p: top, col, a, tag });
  faces.push({ p: bot.slice().reverse(), col, a, tag });
  return { faces };
}

/** Truncated cone about Y - used for the sprue. */
export function cone(cx, cy, cz, rTop, rBot, hh, seg, col, a = 1, tag) {
  const faces = [];
  for (let i = 0; i < seg; i++) {
    const t0 = 2 * Math.PI * i / seg, t1 = 2 * Math.PI * (i + 1) / seg;
    faces.push({ p: [
      [cx + rBot * Math.cos(t0), cy - hh / 2, cz + rBot * Math.sin(t0)],
      [cx + rBot * Math.cos(t1), cy - hh / 2, cz + rBot * Math.sin(t1)],
      [cx + rTop * Math.cos(t1), cy + hh / 2, cz + rTop * Math.sin(t1)],
      [cx + rTop * Math.cos(t0), cy + hh / 2, cz + rTop * Math.sin(t0)]
    ], col, a, tag });
  }
  return { faces };
}


/** Cylinder about the X axis (the machine axis), centred on (cx,cy,cz). */
export function tubeX(cx, cy, cz, r, len, seg, col, a = 1, tag) {
  const faces = [], capA = [], capB = [];
  for (let i = 0; i < seg; i++) {
    const t0 = 2 * Math.PI * i / seg, t1 = 2 * Math.PI * (i + 1) / seg;
    const p0 = [cx - len / 2, cy + r * Math.cos(t0), cz + r * Math.sin(t0)];
    const p1 = [cx - len / 2, cy + r * Math.cos(t1), cz + r * Math.sin(t1)];
    const p2 = [cx + len / 2, cy + r * Math.cos(t1), cz + r * Math.sin(t1)];
    const p3 = [cx + len / 2, cy + r * Math.cos(t0), cz + r * Math.sin(t0)];
    faces.push({ p: [p0, p1, p2, p3], col, a, tag });
    capA.push(p0); capB.push(p3);
  }
  faces.push({ p: capA, col, a, tag });
  faces.push({ p: capB.slice().reverse(), col, a, tag });
  return { faces };
}

/** Truncated cone about the X axis - the machine nozzle. */
export function coneX(cx, cy, cz, rBack, rFront, len, seg, col, a = 1, tag) {
  const faces = [];
  for (let i = 0; i < seg; i++) {
    const t0 = 2 * Math.PI * i / seg, t1 = 2 * Math.PI * (i + 1) / seg;
    faces.push({ p: [
      [cx - len / 2, cy + rBack * Math.cos(t0), cz + rBack * Math.sin(t0)],
      [cx - len / 2, cy + rBack * Math.cos(t1), cz + rBack * Math.sin(t1)],
      [cx + len / 2, cy + rFront * Math.cos(t1), cz + rFront * Math.sin(t1)],
      [cx + len / 2, cy + rFront * Math.cos(t0), cz + rFront * Math.sin(t0)]
    ], col, a, tag });
  }
  return { faces };
}

/** Flat quad in the y = yv plane - floor patches and guards. */
export function quadY(x0, z0, x1, z1, yv, col, a = 1, tag) {
  return { faces: [{ p: [[x0,yv,z0],[x1,yv,z0],[x1,yv,z1],[x0,yv,z1]], col, a, tag, flat: true }] };
}

/** Shift a built solid - used for the exploded view. */
export function offset(solid, dx, dy, dz) {
  return { faces: solid.faces.map(f => ({ ...f,
    p: f.p.map(q => [q[0] + dx, q[1] + dy, q[2] + dz]) })) };
}

/** Change a built solid's opacity - used for the x-ray slider. */
export function fade(solid, k) {
  return { faces: solid.faces.map(f => ({ ...f, a: Math.max(0, Math.min(1, (f.a ?? 1) * k)) })) };
}

/* --------------------------------------------------------------- shading */
function normal(p) {
  const a = [p[1][0]-p[0][0], p[1][1]-p[0][1], p[1][2]-p[0][2]];
  const b = [p[2][0]-p[0][0], p[2][1]-p[0][1], p[2][2]-p[0][2]];
  const n = [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  return [n[0]/l, n[1]/l, n[2]/l];
}

/**
 * Paint a list of solids. Faces are sorted far-to-near, so translucent
 * mould halves read like glass and the melt inside stays visible.
 */
let PICK = [];

/** Which part is under the cursor? Walks nearest-first through the last frame. */
export function pick(x, y) {
  for (let i = PICK.length - 1; i >= 0; i--) {
    const f = PICK[i];
    if (f.a < 0.10 || !f.tag) continue;
    if (inside(f.s, x, y)) return f.tag;
  }
  return null;
}
function inside(p, x, y) {
  let hit = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const xi = p[i][0], yi = p[i][1], xj = p[j][0], yj = p[j][1];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-9) + xi)) hit = !hit;
  }
  return hit;
}

export function render(g, w, h, cam, solids, opts = {}) {
  const light = opts.light || [-0.55, 0.78, 0.45];
  const hl = opts.highlight || null;
  const sel = opts.selected || null;
  const L = (() => { const l = Math.hypot(...light); return light.map(v => v / l); })();
  const all = [];
  for (const s of solids) {
    for (const f of s.faces) {
      let d = 0;
      for (const p of f.p) d += toCam(cam, p)[2];
      d /= f.p.length;
      all.push({ f, d });
    }
  }
  all.sort((p, q) => q.d - p.d);
  PICK = [];

  for (const { f } of all) {
    const scr = f.p.map(p => project(cam, p, w, h));
    PICK.push({ tag: f.tag, s: scr, a: f.a ?? 1 });
    const lit = (hl && f.tag === hl) || (sel && f.tag === sel);
    const n = normal(f.p);
    const lam = Math.max(0, n[0]*L[0] + n[1]*L[1] + n[2]*L[2]);
    const amb = 0.34 + 0.24 * (n[1] * 0.5 + 0.5);
    const rim = Math.pow(1 - Math.abs(n[2]), 3) * 0.18;
    const k = Math.min(1.66, amb + 0.98 * lam + rim);
    const spec = Math.pow(lam, 18) * (f.glow ? 0 : 0.62);
    const c = f.col;
    const kk = f.glow ? 1.0 : (f.flat ? 1.0 : k) * (lit ? 1.22 : 1);
    const tint = lit ? (sel && f.tag === sel ? [255, 176, 32] : [120, 220, 240]) : null;
    const cc = tint ? [c[0] * 0.45 + tint[0] * 0.55, c[1] * 0.45 + tint[1] * 0.55, c[2] * 0.45 + tint[2] * 0.55] : c;
    const r = Math.min(255, cc[0] * kk + 255 * spec + (f.glow ? 40 : 0));
    const gg = Math.min(255, cc[1] * kk + 255 * spec + (f.glow ? 24 : 0));
    const b = Math.min(255, cc[2] * kk + 255 * spec);

    g.beginPath();
    g.moveTo(scr[0][0], scr[0][1]);
    for (let i = 1; i < scr.length; i++) g.lineTo(scr[i][0], scr[i][1]);
    g.closePath();
    g.fillStyle = `rgba(${r|0},${gg|0},${b|0},${lit ? Math.max(f.a, 0.55) : f.a})`;
    g.fill();
    if (f.glow) {
      g.save(); g.globalCompositeOperation = 'lighter';
      g.fillStyle = `rgba(${c[0]|0},${c[1]|0},${c[2]|0},0.22)`;
      g.filter = 'blur(6px)'; g.fill(); g.restore();
    }
    if (f.edge !== false) {
      g.strokeStyle = lit ? (sel && f.tag === sel ? 'rgba(255,200,90,0.95)' : 'rgba(150,235,255,0.85)')
                          : (f.a > 0.5 ? 'rgba(255,255,255,0.13)' : 'rgba(190,210,240,0.26)');
      g.lineWidth = lit ? 1.6 : 0.8;
      g.stroke();
    }
  }
}

/** Soft elliptical contact shadow on the ground plane. */
export function shadow(g, w, h, cam, cx, cz, rx, rz, y) {
  const c = project(cam, [cx, y, cz], w, h);
  const ex = project(cam, [cx + rx, y, cz], w, h);
  const ez = project(cam, [cx, y, cz + rz], w, h);
  const a = Math.hypot(ex[0] - c[0], ex[1] - c[1]);
  const b = Math.hypot(ez[0] - c[0], ez[1] - c[1]);
  const grd = g.createRadialGradient(c[0], c[1], 0, c[0], c[1], Math.max(a, b));
  grd.addColorStop(0, 'rgba(0,0,0,0.42)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.save();
  g.translate(c[0], c[1]); g.scale(1, b / Math.max(a, 1)); g.translate(-c[0], -c[1]);
  g.fillStyle = grd;
  g.beginPath(); g.arc(c[0], c[1], Math.max(a, b), 0, 7); g.fill();
  g.restore();
}

/**
 * Game-style controls: drag to look round, right-drag or shift-drag to pan,
 * wheel to zoom, W/S or arrows to move in and out, A/D to swing round,
 * Q/E to rise and fall, R to reset, and pinch to zoom on a touch screen.
 * Everything moves the camera's TARGET; settle() eases the camera to it,
 * so the motion is smooth instead of snapping.
 */
export function controls(canvas, cam, onChange, isActive = () => true) {
  let mode = null, lx = 0, ly = 0;
  const T = cam.t;
  const clampPitch = v => Math.max(-0.55, Math.min(1.35, v));
  const clampDist  = v => Math.max(cam.min, Math.min(cam.max, v));

  /* pan along the camera's own right/up axes, scaled by how far away we are */
  const pan = (dx, dy) => {
    const k = cam.dist / 900;
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const right = [cy, 0, sy];
    const up    = [-sy * sp, cp, cy * sp];
    for (let i = 0; i < 3; i++) T.target[i] += (-dx * right[i] + dy * up[i]) * k;
  };

  const pt = e => (e.touches ? e.touches[0] : e);
  const down = e => {
    if (!isActive()) return;
    mode = (e.button === 2 || e.button === 1 || e.shiftKey) ? 'pan' : 'orbit';
    const p = pt(e); lx = p.clientX; ly = p.clientY;
    canvas.style.cursor = mode === 'pan' ? 'move' : 'grabbing';
  };
  const move = e => {
    if (!mode || !isActive()) return;
    const p = pt(e), dx = p.clientX - lx, dy = p.clientY - ly;
    lx = p.clientX; ly = p.clientY;
    if (mode === 'pan') pan(dx, dy);
    else { T.yaw += dx * 0.0085; T.pitch = clampPitch(T.pitch + dy * 0.006); }
    onChange(); if (e.cancelable) e.preventDefault();
  };
  const up = () => { mode = null; canvas.style.cursor = isActive() ? 'grab' : 'default'; };

  canvas.addEventListener('mousedown', down);
  canvas.addEventListener('contextmenu', e => { if (isActive()) e.preventDefault(); });
  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', up);

  /* --- touch: one finger looks, two fingers pinch --- */
  let pinch = 0;
  canvas.addEventListener('touchstart', e => {
    if (!isActive()) return;
    if (e.touches.length === 2) {
      pinch = Math.hypot(e.touches[0].clientX - e.touches[1].clientX,
                         e.touches[0].clientY - e.touches[1].clientY);
      mode = null;
    } else down(e);
  }, { passive: true });
  canvas.addEventListener('touchmove', e => {
    if (!isActive()) return;
    if (e.touches.length === 2) {
      const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX,
                           e.touches[0].clientY - e.touches[1].clientY);
      if (pinch) { T.dist = clampDist(T.dist * (pinch / d)); onChange(); }
      pinch = d;
      if (e.cancelable) e.preventDefault();
    } else move(e);
  }, { passive: false });
  canvas.addEventListener('touchend', () => { pinch = 0; up(); });

  /* --- wheel zooms while the 3-D view is live; otherwise the page scrolls --- */
  canvas.addEventListener('wheel', e => {
    if (!isActive()) return;
    T.dist = clampDist(T.dist * (1 + e.deltaY * 0.0012));
    onChange(); e.preventDefault();
  }, { passive: false });

  /* --- keyboard --- */
  window.addEventListener('keydown', e => {
    if (!isActive()) return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const step = cam.dist * 0.10;
    switch (e.key.toLowerCase()) {
      case 'w': case 'arrowup':    T.dist = clampDist(T.dist - step); break;
      case 's': case 'arrowdown':  T.dist = clampDist(T.dist + step); break;
      case 'a': case 'arrowleft':  T.yaw -= 0.14; break;
      case 'd': case 'arrowright': T.yaw += 0.14; break;
      case 'q': T.target[1] += 24; break;
      case 'e': T.target[1] -= 24; break;
      case 'r': home(cam); break;
      default: return;
    }
    onChange(); e.preventDefault();
  });

  canvas.style.cursor = 'grab';
}

/* kept for callers that only want the old behaviour */
export const orbit = controls;
