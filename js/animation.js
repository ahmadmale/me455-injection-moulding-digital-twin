/* animation.js - the machine view.

   A whole injection moulding machine, drawn as real 3-D geometry on a 2-D
   canvas: bed, clamping unit with tie bars, the two mould halves, the
   injection barrel with its screw and hopper, the guard and the take-off
   conveyor.

   The SHAPES are schematic - a generic toggle-clamp machine, not to scale -
   but everything that MOVES is driven by the solver: which stage we are in,
   how far the melt has advanced, how far the screw has stroked, how thick
   the frozen skin is, when the clamp opens, when the pins push, and the
   colour of the plastic, which is the calculated mean part temperature. */

import { fit } from './charts.js';
import * as S from './scene3d.js';

const C = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

/* ---- the machine, in view units. x is the machine axis, y is up ---- */
const BED   = { x: 10, y: -120, w: 620, h: 54, d: 190 };
const PLAT  = { h: 196, d: 190, t: 26 };      /* platen face size + thickness */
const X_END = -268;                            /* clamp end plate            */
const X_FIX =  -16;                            /* fixed platen (mould line)  */
const X_MOV = -150;                            /* moving platen, closed      */
const TIE_R = 9;
const MOULD = { w: 62, h: 118, d: 126 };       /* each half                  */
const BAR   = { r: 21, x0: 10, x1: 232 };      /* injection barrel           */

const BASE    = [62, 70, 86];      /* machine base and bed - dark charcoal */
const STEEL   = [138, 150, 172];   /* platens                              */
const STEEL_L = [168, 180, 200];   /* moving platen                        */
const COVER   = [222, 226, 232];   /* sheet-metal covers, like the real ones */
const CHROME  = [208, 220, 238];   /* tie bars                             */
const AMBER   = [255, 150, 60];
const YELLOW  = [240, 190, 38];

function tempColor(T, Tmin, Tmax) {
  const f = Math.max(0, Math.min(1, (T - Tmin) / Math.max(Tmax - Tmin, 1)));
  const c0 = [60, 116, 196], c1 = [255, 136, 42];
  return [0, 1, 2].map(i => c0[i] + (c1[i] - c0[i]) * f);
}
const mix = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);

export function makeCamera() { return S.camera({ yaw: 0.54, pitch: 0.20, dist: 1420, fov: 1030, target: [-30, -6, 0] }); }
export function attachOrbit(canvas, cam, redraw) { S.orbit(canvas, cam, redraw); }

/** Which stage are we in, and how far through it. */
export function stage(res, t) {
  const { t_fill, t_pack, t_cool, t_eject } = res;
  const total = t_fill + t_pack + t_cool + t_eject;
  t = Math.max(0, Math.min(t, total));
  if (t <= t_fill)                   return { name: 'FILLING',  f: t / Math.max(t_fill, 1e-9), total };
  if (t <= t_fill + t_pack)          return { name: 'PACKING',  f: (t - t_fill) / Math.max(t_pack, 1e-9), total };
  if (t <= t_fill + t_pack + t_cool) return { name: 'COOLING',  f: (t - t_fill - t_pack) / Math.max(t_cool, 1e-9), total };
  return { name: 'EJECTION', f: (t - t_fill - t_pack - t_cool) / Math.max(t_eject, 1e-9), total };
}

/** Two plain-English lines for the stage, naming the number it drives. */
export function narration(res, t) {
  const st = stage(res, t);
  const mm = (res.geo.h * 1000).toFixed(1);
  switch (st.name) {
    case 'FILLING':
      return [`The screw strokes forward and pushes melt through the nozzle into the cavity.`,
        `Pressure climbs as the flow path gets longer - it peaks at <b>${(res.p_gate/1e6).toFixed(1)} MPa</b> the instant the cavity is full, and that peak sets the <b>${res.F_clamp_t.toFixed(1)} t</b> of clamp force the machine has to hold.`];
    case 'PACKING':
      return [`The cavity is full; now extra melt is fed in under holding pressure.`,
        `This is what pays for the volume the plastic loses as it cools. Raise the holding pressure and predicted shrinkage falls - right now <b>${(res.S_l*100).toFixed(2)}%</b> linear.`];
    case 'COOLING':
      return [`The gate has frozen, so no more melt can enter and the pressure decays.`,
        `A solid skin grows inwards from both mould walls. The ${mm} mm wall needs <b>${res.t_cool.toFixed(2)} s</b> to reach ${res.T_eject} &deg;C - cooling scales with thickness squared, so it dominates the <b>${res.t_cycle.toFixed(2)} s</b> cycle.`];
    default:
      return [`The clamp opens and the ejector pins push the part onto the conveyor.`,
        `The tool closes again and the next shot starts: <b>${res.shotsPerHour.toFixed(0)} parts per hour</b> at this setting.`];
  }
}

/* ------------------------------------------------------------------ build */
function buildMachine(res, st, t) {
  const { geo, T_melt, T_mould } = res;
  const disc = geo.type === 'disc';
  const s = [];

  const open = st.name === 'EJECTION' ? Math.sin(Math.min(1, st.f * 1.25) * Math.PI / 2) * 118 : 0;
  const xMov = X_MOV - open;

  /* ---- bed ---- */
  s.push(S.box(BED.x, BED.y, 0, BED.w, BED.h, BED.d, BASE, 1, 'bed'));
  s.push(S.box(BED.x, BED.y - BED.h / 2 - 7, 0, BED.w - 40, 14, BED.d - 30, [44, 50, 62], 1, 'bed'));

  /* ---- clamping unit ---- */
  s.push(S.box(X_END, -8, 0, PLAT.t, PLAT.h, PLAT.d, COVER, 1, 'platen'));       /* end plate   */
  s.push(S.box(X_FIX, -8, 0, PLAT.t, PLAT.h, PLAT.d, STEEL, 0.62, 'platen'));    /* fixed platen*/
  s.push(S.box(xMov,  -8, 0, PLAT.t, PLAT.h, PLAT.d, STEEL_L, 0.62, 'platen'));  /* moving      */

  for (const dy of [62, -62]) for (const dz of [62, -62])
    s.push(S.tubeX((X_END + X_FIX) / 2, -8 + dy, dz, TIE_R, X_FIX - X_END, 14, CHROME, 1, 'tie'));

  /* toggle links, folded as the clamp opens */
  const link = 1 - open / 150;
  for (const dz of [48, -48]) {
    s.push(S.box(X_END + 44 * link + 10, -8 + 26 * (1 - link), dz, 78, 15, 15, STEEL, 1, 'toggle'));
    s.push(S.box(X_END + 92 * link + 20, -8 - 26 * (1 - link), dz, 78, 15, 15, STEEL, 1, 'toggle'));
  }

  /* ---- mould: the fixed half sits on the fixed platen, the moving half
         travels with the moving platen. The near half is translucent so
         the cavity is visible, which is what the whole view is for. ---- */
  const xMouldFix = X_FIX - PLAT.t / 2 - MOULD.w / 2;
  const xMouldMov = xMov + PLAT.t / 2 + MOULD.w / 2;
  s.push(S.box(xMouldFix, -8, 0, MOULD.w, MOULD.h, MOULD.d, [150, 162, 186], 0.30, 'mould'));
  s.push(S.box(xMouldMov, -8, 0, MOULD.w, MOULD.h, MOULD.d, [138, 150, 176], 0.30, 'mould'));

  /* cooling channels - the reason cooling dominates the cycle */
  const chCol = mix([70, 150, 230], [120, 180, 240], 0.3);
  for (const half of [xMouldFix, xMouldMov])
    for (const dy of [34, -34]) for (const dz of [40, 0, -40])
      s.push(S.tubeX(half, -8 + dy, dz, 5.5, MOULD.w - 8, 10, chCol, 0.85, 'cool'));

  /* ---- the part, in the parting plane ---- */
  const hv   = Math.max(9, Math.min(26, geo.h * 1000 * 5));
  const Lz   = disc ? 0 : 108, R = disc ? 56 : 0, Ly = disc ? 0 : 96;
  const frac = st.name === 'FILLING' ? Math.max(0.03, st.f) : 1;
  let skin = 0.07;
  if (st.name === 'COOLING')       skin = 0.07 + 0.38 * Math.sqrt(st.f);
  else if (st.name === 'EJECTION') skin = 0.45;

  const Tnow = (st.name === 'FILLING' || st.name === 'PACKING')
    ? T_melt : res.meanTempAt(Math.max(0, t - res.t_fill - res.t_pack));
  const hot  = tempColor(Tnow, T_mould, T_melt);
  const cold = mix(tempColor(T_mould, T_mould, T_melt), [214, 228, 246], 0.38);
  const glow = st.name === 'FILLING' || st.name === 'PACKING';

  const xPart = X_FIX - PLAT.t / 2 - MOULD.w;      /* the parting line */
  const push  = st.name === 'EJECTION' ? Math.max(0, st.f - 0.45) / 0.55 : 0;
  const drop  = push * 96;
  const xP    = xPart + (open > 40 ? push * 30 : 0);

  const core = hv * (1 - 2 * skin), sk = hv * skin;
  if (disc) {
    const rr = R * frac;
    if (rr > 1) {
      s.push(S.tubeX(xP, -8 - drop, 0, rr, core, 40, hot, 1, 'melt'));
      if (sk > 0.4) s.push(S.tubeX(xP, -8 - drop, 0, rr * 0.999, hv, 40, cold, 0.42, 'skin'));
    }
  } else {
    const len = Ly * frac;                            /* flow runs upward  */
    if (len > 1) {
      const yc = -8 - Ly / 2 + len / 2 - drop;
      s.push(S.box(xP, yc, 0, core, len, Lz, hot, 1, 'melt'));
      if (sk > 0.4) s.push(S.box(xP, yc, 0, hv, len, Lz * 1.001, cold, 0.42, 'skin'));
    }
  }
  if (glow) s.push({ faces: [{ p: [[xP, -8 - Ly/2, -Lz/2],[xP, -8 - Ly/2, Lz/2],[xP, -8 + Ly/2, Lz/2],[xP, -8 + Ly/2, -Lz/2]], col: AMBER, a: 0.10, glow: true, edge: false }] });

  /* sprue / runner down from the nozzle to the gate */
  const feeding = st.name === 'FILLING' || st.name === 'PACKING';
  s.push(S.tubeX(X_FIX - PLAT.t / 2 - MOULD.w / 2, -8 - Ly / 2 - 6, 0, 5,
    MOULD.w + PLAT.t, 12, feeding ? AMBER : [96, 106, 132], 1, 'sprue'));

  /* ejector pins */
  if (st.name === 'EJECTION' && push > 0) {
    for (const dz of [34, -34])
      s.push(S.tubeX(xMouldMov + MOULD.w / 2 - 26 + push * 34, -8, dz, 4.5, 58, 12, CHROME, 1, 'pin'));
  }

  /* ---- injection unit ---- */
  const stroke = st.name === 'FILLING' ? st.f * 46 : (st.name === 'PACKING' ? 46 + st.f * 6 : 0);
  s.push(S.coneX(BAR.x0 - 24, -8 - Ly / 2 - 6, 0, 13, 7, 34, 16, feeding ? AMBER : STEEL, 1, 'nozzle'));
  s.push(S.tubeX((BAR.x0 + BAR.x1) / 2, -8 - Ly / 2 - 6, 0, BAR.r, BAR.x1 - BAR.x0, 22, STEEL, 0.42, 'barrel'));
  /* heater bands */
  for (let i = 0; i < 5; i++)
    s.push(S.tubeX(BAR.x0 + 24 + i * 44, -8 - Ly / 2 - 6, 0, BAR.r + 3.5, 16, 22, [152, 96, 76], 1, 'heater'));
  /* screw, visible through the barrel */
  s.push(S.tubeX(BAR.x0 + 52 - stroke + 56, -8 - Ly / 2 - 6, 0, BAR.r - 7, 150, 18,
    feeding ? mix(STEEL_L, AMBER, 0.35) : STEEL_L, 1, 'screw'));
  /* melt cushion ahead of the screw */
  const cushion = 52 - stroke;
  if (cushion > 2)
    s.push(S.tubeX(BAR.x0 + cushion / 2, -8 - Ly / 2 - 6, 0, BAR.r - 7.5, cushion, 18, AMBER, 1, 'cushion'));
  /* hopper */
  s.push(S.cone(BAR.x1 - 36, -8 - Ly / 2 + 34, 0, 34, 11, 62, 16, CHROME, 1, 'hopper'));
  s.push(S.box(BAR.x1 + 42, -8, 0, 54, 150, 110, COVER, 1, 'drive'));

  /* ---- guard door over the clamp area ---- */
  const gx = (X_END + X_FIX) / 2;
  s.push(S.box(gx, -8, PLAT.d / 2 + 16, 226, 150, 4, [190, 215, 240], 0.07, 'guard'));
  for (const [dy, dz] of [[76, 0], [-76, 0]])
    s.push(S.box(gx, -8 + dy, PLAT.d / 2 + 16 + dz, 232, 10, 10, YELLOW, 1, 'guardframe'));
  for (const dx of [-116, 116])
    s.push(S.box(gx + dx, -8, PLAT.d / 2 + 16, 10, 162, 10, YELLOW, 1, 'guardframe'));

  /* ---- take-off conveyor ---- */
  s.push(S.box(-100, BED.y + 14, 168, 240, 9, 72, [92, 150, 110], 1, 'belt'));
  for (const dx of [-170, -40, 70])
    s.push(S.box(dx, BED.y + 24, 168, 22, 11, 26, [92, 140, 205], 1, 'parts'));

  return { solids: s, xPart, Ly, Lz, R, disc, open, xMov, Tnow, drop, hv, frac, push };
}

/** Rounded translucent plate behind on-canvas text. */
function chip(g, x, y, w, h) {
  const r = 9;
  g.save();
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
  g.fillStyle = 'rgba(8,13,22,0.62)';
  g.fill();
  g.strokeStyle = 'rgba(140,170,215,0.20)'; g.lineWidth = 1; g.stroke();
  g.restore();
}

/* ------------------------------------------------------------------ draw */
export function drawMould(cv, res, t, cam, bgImg, ins) {
  const IN = Object.assign({ left: 0, right: 0, top: 54, bottom: 0 }, ins || {});
  const hCss = Math.max(300, Math.round(cv.parentElement ? cv.parentElement.clientHeight : 420));
  const { g, w, h } = fit(cv, hCss);
  g.clearRect(0, 0, w, h);

  const st = stage(res, t);
  const M  = buildMachine(res, st, t);

  /* backdrop: the photographed hall, dimmed and parallaxed with the camera */
  if (bgImg && bgImg.complete && bgImg.naturalWidth) {
    const sc = Math.max(w / bgImg.naturalWidth, h / bgImg.naturalHeight) * 1.16;
    const bw = bgImg.naturalWidth * sc, bh = bgImg.naturalHeight * sc;
    const px = (cam.yaw - 0.54) * 150, py = (cam.pitch - 0.20) * 120;
    g.drawImage(bgImg, (w - bw) / 2 - px, (h - bh) / 2 + py, bw, bh);
  } else {
    g.fillStyle = '#cfd8e4'; g.fillRect(0, 0, w, h);
  }
  /* only a light vignette - the hall is meant to read as daylight */
  const vig = g.createRadialGradient(w / 2, h * 0.48, Math.min(w, h) * 0.28,
                                     w / 2, h * 0.48, Math.max(w, h) * 0.78);
  vig.addColorStop(0, 'rgba(6,10,18,0)');
  vig.addColorStop(1, 'rgba(6,10,18,0.42)');
  g.fillStyle = vig; g.fillRect(0, 0, w, h);

  S.shadow(g, w, h, cam, 10, 0, 330, 120, BED.y - BED.h / 2 - 10);
  S.render(g, w, h, cam, M.solids);

  /* ---------------- callouts ---------------- */
  const labels = [];
  const yTopPart = -8 - M.Ly / 2;
  if (st.name === 'FILLING') {
    labels.push(['SCREW STROKE', [120, -8 - M.Ly / 2 - 6 + 26, 0], '--amber']);
    labels.push(['MELT FRONT', [M.xPart, -8 - M.Ly / 2 + M.Ly * M.frac, 0], '--amber']);
  } else if (st.name === 'PACKING') {
    labels.push(['HOLDING PRESSURE', [M.xPart - 20, yTopPart, 0], '--amber']);
    labels.push(['CAVITY FULL', [M.xPart, -8, 0], '--cyan']);
  } else if (st.name === 'COOLING') {
    labels.push(['COOLING CHANNELS', [M.xPart - 30, -8 + 34, 44], '--cyan']);
    labels.push(['FROZEN SKIN', [M.xPart, -8 + 18, 0], '--cyan']);
  } else {
    labels.push(['CLAMP OPEN', [M.xMov + 30, 86, 0], '--green']);
    if (M.push > 0) labels.push(['EJECTOR PINS', [M.xPart + 24, -8, 34], '--green']);
  }

  g.font = '600 11.5px Inter, sans-serif';
  const placed = [];
  for (const [text, p3, cvar] of labels) {
    const [sx, sy] = S.project(cam, p3, w, h);
    if (!(sx > -40 && sx < w + 40 && sy > -30 && sy < h + 30)) continue;
    const col = C(cvar) || '#ffb020';
    let ty = sy + (sy > h * 0.52 ? 30 : -30);
    ty = Math.max(IN.top + 24, Math.min(h - IN.bottom - 24, ty));
    while (placed.some(p => Math.abs(p - ty) < 26)) ty += 26;
    placed.push(ty);
    const tx = Math.max(IN.left + 76, Math.min(w - IN.right - 76, sx));
    g.strokeStyle = col; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(sx, sy); g.lineTo(tx, ty); g.stroke();
    g.fillStyle = col;
    g.beginPath(); g.arc(sx, sy, 3.6, 0, 7); g.fill();
    const tw = g.measureText(text).width;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(6,10,18,0.84)';
    g.fillRect(tx - tw / 2 - 7, ty - 10, tw + 14, 20);
    g.strokeStyle = col; g.lineWidth = 1; g.strokeRect(tx - tw / 2 - 7, ty - 10, tw + 14, 20);
    g.fillStyle = '#f2f5fa'; g.fillText(text, tx, ty + 0.5);
  }

  /* ---------------- corner readouts ---------------- */
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  chip(g, IN.left + 6, 8, 272, 104);
  g.fillStyle = C('--amber'); g.font = '700 16px Inter, sans-serif';
  g.fillText(st.name, IN.left + 16, 28);
  g.fillStyle = C('--dim'); g.font = '11.5px Inter, sans-serif';
  g.fillText(`t = ${t.toFixed(2)} s   ·   mean part temperature ${M.Tnow.toFixed(0)} °C`, IN.left + 16, 46);

  const kx = IN.left + 16, ky = 70;
  for (let i = 0; i <= 70; i++) {
    const c = tempColor(res.T_mould + (res.T_melt - res.T_mould) * i / 70, res.T_mould, res.T_melt);
    g.fillStyle = `rgb(${c[0]|0},${c[1]|0},${c[2]|0})`;
    g.fillRect(kx + i * 1.9, ky, 2, 8);
  }
  g.fillStyle = C('--dim'); g.font = '10px Inter, sans-serif';
  g.fillText(`${res.T_mould.toFixed(0)} °C`, kx, ky + 19);
  g.textAlign = 'right'; g.fillText(`${res.T_melt.toFixed(0)} °C`, kx + 140, ky + 19);
  const hint = 'drag to orbit · shift + scroll to zoom · schematic machine, not to scale';
  g.font = '10px Inter, sans-serif';
  const hw = g.measureText(hint).width;
  chip(g, w - IN.right - 22 - hw, 16, hw + 16, 22);
  g.fillStyle = C('--dim'); g.textAlign = 'right';
  g.fillText(hint, w - IN.right - 14, 32);
}
