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

const BASE    = [40, 46, 60];      /* machine base and bed - dark charcoal */
const STEEL   = [104, 116, 140];   /* platens                              */
const STEEL_L = [134, 146, 172];   /* moving platen                        */
const COVER   = [206, 211, 219];   /* sheet-metal covers, like the real ones */
const CHROME  = [208, 220, 238];   /* tie bars                             */
const AMBER   = [255, 150, 60];
const YELLOW  = [240, 190, 38];

/* How far each part travels in the exploded view, per unit of the slider. */
const EXPLODE = {
  'bed':         [0, -70, 0],
  'platen-end':  [-90, 0, 0],
  'platen-mov':  [-46, 0, 0],
  'platen-fix':  [26, 0, 0],
  'tie':         [0, 0, 120],
  'toggle':      [0, -80, -110],
  'mould-cav':   [52, 0, 0],
  'mould-core':  [-52, 0, 0],
  'cool':        [0, 110, 0],
  'melt':        [0, 0, 150],
  'skin':        [0, 0, 150],
  'sprue':       [0, 95, 0],
  'pin':         [-95, 0, 0],
  'nozzle':      [70, 0, 0],
  'barrel':      [110, 0, 0],
  'heater':      [110, 95, 0],
  'screw':       [110, 0, -130],
  'cushion':     [78, 0, 0],
  'hopper':      [110, 110, 0],
  'drive':       [185, 0, 0],
  'guard':       [0, 0, 165],
  'guardframe':  [0, 0, 165],
  'belt':        [0, 0, 120]
};

/* What the x-ray slider makes see-through. */
const COVERS = new Set(['guard', 'guardframe', 'drive', 'barrel', 'mould-cav', 'mould-core',
                        'platen-fix', 'platen-mov', 'bed']);

/**
 * Every part the machine is built from, with what it is for and the
 * quantity from the solver that it governs. This is what the inspector reads.
 */
export const PARTS = [
  { id: 'hopper', name: 'Hopper', group: 'Injection unit',
    photo: 'assets/parts/hopper.jpg',
    what: 'Holds the dried granulate and feeds it by gravity into the first flight of the screw.',
    fig: r => [['Shot volume', (r.V_shot * 1e6).toFixed(1) + ' cm³']] },
  { id: 'barrel', name: 'Injection barrel', group: 'Injection unit',
    photo: 'assets/parts/barrel.jpg',
    what: 'The heated cylinder the screw turns inside. Granulate is melted here by the heater bands and, mostly, by shear from the screw itself.',
    fig: r => [['Melt temperature', r.T_melt + ' °C'], ['Melt viscosity', r.eta.toFixed(0) + ' Pa·s']] },
  { id: 'heater', name: 'Heater bands', group: 'Injection unit',
    photo: 'assets/parts/barrel.jpg',
    what: 'Resistance bands clamped round the barrel in zones. They set the melt temperature, which is what the consistency index m(T) = m₀·exp(−a(T−T₀)) responds to.',
    fig: r => [['T_melt', r.T_melt + ' °C'], ['m(T)', r.m.toExponential(2) + ' Pa·sⁿ']] },
  { id: 'screw', name: 'Reciprocating screw', group: 'Injection unit',
    photo: 'assets/parts/screw.jpg',
    what: 'Turns to plasticise and meter the shot, then stops turning and strokes forward as a ram to inject it. Its forward speed is what sets the volumetric flow rate Q.',
    fig: r => [['Flow rate Q', (r.Q * 1e6).toFixed(1) + ' cm³/s'], ['Fill time', r.t_fill.toFixed(2) + ' s'],
               ['Wall shear rate', r.gammadot_w.toFixed(0) + ' 1/s']] },
  { id: 'cushion', name: 'Melt cushion', group: 'Injection unit',
    photo: 'assets/parts/screw.jpg',
    what: 'The small volume of melt deliberately left in front of the screw at the end of filling, so the screw can still transmit holding pressure instead of bottoming out.',
    fig: r => [['Holding pressure', (r.p_hold / 1e6).toFixed(0) + ' MPa'], ['Holding time', r.t_pack.toFixed(1) + ' s']] },
  { id: 'nozzle', name: 'Nozzle', group: 'Injection unit',
    photo: 'assets/parts/nozzle.jpg',
    what: 'Seals against the sprue bush in the fixed platen and carries the melt into the mould. It is pressed up with enough force not to leak at peak pressure.',
    fig: r => [['Peak pressure', (r.p_gate / 1e6).toFixed(1) + ' MPa']] },
  { id: 'drive', name: 'Screw drive and hydraulics', group: 'Injection unit',
    photo: 'assets/stage-idle.jpg',
    what: 'The motor and cylinder that rotate the screw and drive it forward. Its pressure capacity is the real ceiling on what the machine can fill.',
    fig: r => [['Peak filling pressure', (r.p_gate / 1e6).toFixed(1) + ' MPa']] },

  { id: 'sprue', name: 'Sprue, runner and gate', group: 'Mould',
    photo: 'assets/parts/nozzle.jpg',
    what: 'The feed path from the nozzle into the cavity. The gate is the smallest section, so it is where shear rate is highest and where the melt freezes first — once it does, packing stops.',
    fig: r => [['Gate pressure', (r.p_gate / 1e6).toFixed(1) + ' MPa'], ['Shear rate', r.gammadot_w.toFixed(0) + ' 1/s']] },
  { id: 'mould-cav', name: 'Cavity half (fixed)', group: 'Mould',
    photo: 'assets/mould-bay.jpg',
    what: 'The half bolted to the fixed platen, holding the outer shape. It carries the sprue bush and takes the full clamp load across its parting face.',
    fig: r => [['Projected area', (r.A_proj * 1e4).toFixed(1) + ' cm²'], ['Clamp force', r.F_clamp_t.toFixed(1) + ' t']] },
  { id: 'mould-core', name: 'Core half (moving)', group: 'Mould',
    photo: 'assets/mould-bay.jpg',
    what: 'The half on the moving platen, forming the inside of the part. The part shrinks onto the core as it cools, which is why the ejectors are on this side.',
    fig: r => [['Linear shrinkage', (r.S_l * 100).toFixed(2) + ' %']] },
  { id: 'cool', name: 'Cooling channels', group: 'Mould',
    photo: 'assets/parts/cooling.jpg',
    what: 'Drilled water lines a few millimetres behind the cavity surface. They hold the steel near the mould temperature, and they are the reason cooling time scales with the square of wall thickness.',
    fig: r => [['Mould temperature', r.T_mould + ' °C'], ['Cooling time', r.t_cool.toFixed(2) + ' s'],
               ['Share of cycle', (100 * r.t_cool / r.t_cycle).toFixed(0) + ' %']] },
  { id: 'melt', name: 'The part — molten core', group: 'Mould',
    photo: 'assets/parts/part.jpg',
    what: 'What you are actually making. While the core is above the no-flow temperature it can still be packed; below it, only shrinkage and stress are left.',
    fig: r => [['Wall thickness', (r.geo.h * 1000).toFixed(2) + ' mm'],
               ['No-flow temperature', r.mat.T_nf + ' °C'],
               ['Demould temperature', r.T_eject + ' °C']] },
  { id: 'skin', name: 'Frozen skin', group: 'Mould',
    photo: 'assets/parts/skin.jpg',
    what: 'The solid layer that forms against the cold steel the instant melt touches it. It narrows the channel the rest of the shot has to flow through, which is what the C_f correction accounts for.',
    fig: r => [['Skin at end of fill', (r.s_f * 1000).toFixed(2) + ' mm'],
               ['Effective thickness', (r.h_eff * 1000).toFixed(2) + ' mm'],
               ['Surface stress', (r.residual.surface / 1e6).toFixed(1) + ' MPa']] },
  { id: 'pin', name: 'Ejector pins', group: 'Mould',
    photo: 'assets/parts/ejector.jpg',
    what: 'Hardened pins pushed through the core half by the ejector plate to strip the part off. They mark the part — those round witness discs are how you tell an injection moulded part from a blow moulded one.',
    fig: r => [['Ejection time', r.t_eject.toFixed(1) + ' s']] },

  { id: 'platen-fix', name: 'Fixed platen', group: 'Clamping unit',
    photo: 'assets/parts/clamp.jpg',
    what: 'Does not move. It carries the cavity half and the locating ring the nozzle seals against, and reacts the whole clamp force.',
    fig: r => [['Clamp force', r.F_clamp_t.toFixed(1) + ' t'], ['Machine capacity', r.machine.tonnage + ' t']] },
  { id: 'platen-mov', name: 'Moving platen', group: 'Clamping unit',
    photo: 'assets/parts/clamp.jpg',
    what: 'Slides along the tie bars carrying the core half, and houses the ejector plate behind it.',
    fig: r => [['Mould close time', r.t_close.toFixed(1) + ' s']] },
  { id: 'platen-end', name: 'Clamp end plate', group: 'Clamping unit',
    photo: 'assets/parts/clamp.jpg',
    what: 'The back plate that anchors the toggle linkage or the clamp cylinder. The tie bars run between it and the fixed platen.',
    fig: r => [['Clamp force', r.F_clamp_t.toFixed(1) + ' t']] },
  { id: 'tie', name: 'Tie bars (×4)', group: 'Clamping unit',
    photo: 'assets/parts/clamp.jpg',
    what: 'Four steel columns held in pure tension while the mould is shut. They carry the entire clamp force, so the machine is rated by what they can take.',
    fig: r => [['Total clamp force', r.F_clamp_t.toFixed(1) + ' t'],
               ['Per tie bar', (r.F_clamp_t / 4).toFixed(2) + ' t'],
               ['Capacity used', (100 * r.F_clamp_t / r.machine.tonnage).toFixed(0) + ' %']] },
  { id: 'toggle', name: 'Toggle linkage', group: 'Clamping unit',
    photo: 'assets/parts/clamp.jpg',
    what: 'A knuckle mechanism that multiplies the clamp cylinder force enormously near full extension, then locks on dead centre so no pressure is needed to hold the mould shut.',
    fig: r => [['Clamp force held', r.F_clamp_t.toFixed(1) + ' t']] },
  { id: 'guard', name: 'Safety guard', group: 'Machine' ,
    photo: 'assets/stage-idle.jpg',
    what: 'Interlocked door over the clamp area. The clamp cannot build force while it is open, and the cycle will not start until it is shut.',
    fig: r => [['Cycle time', r.t_cycle.toFixed(2) + ' s']] },
  { id: 'guardframe', name: 'Guard frame', group: 'Machine',
    photo: 'assets/stage-idle.jpg',
    what: 'The yellow frame carrying the guard window and its interlock switches.',
    fig: r => [] },
  { id: 'bed', name: 'Machine bed', group: 'Machine',
    photo: 'assets/stage-idle.jpg',
    what: 'The base casting. It keeps the injection axis and the clamp axis aligned while the frame is being stretched by the clamp force.',
    fig: r => [['Clamp force', r.F_clamp_t.toFixed(1) + ' t']] },
  { id: 'belt', name: 'Take-off conveyor', group: 'Machine',
    photo: 'assets/parts/conveyor.jpg',
    what: 'Carries the shots away as they drop. What comes off it per hour is the number the whole model exists to predict.',
    fig: r => [['Output', r.shotsPerHour.toFixed(0) + ' parts/h'],
               ['Cavities', r.n_cav], ['Cycle time', r.t_cycle.toFixed(2) + ' s']] }
];

export const PART_BY_ID = Object.fromEntries(PARTS.map(p => [p.id, p]));

/** Which part is under the cursor, from the last drawn frame. */
export function hitTest(x, y) { return S.pick(x, y); }

function tempColor(T, Tmin, Tmax) {
  const f = Math.max(0, Math.min(1, (T - Tmin) / Math.max(Tmax - Tmin, 1)));
  const c0 = [60, 116, 196], c1 = [255, 136, 42];
  return [0, 1, 2].map(i => c0[i] + (c1[i] - c0[i]) * f);
}
const mix = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);

export function makeCamera() {
  return S.camera({ yaw: 0.54, pitch: 0.20, dist: 1420, fov: 1030,
                    target: [-30, -6, 0], min: 240, max: 2600 });
}
export function attachOrbit(canvas, cam, redraw, isActive) { S.controls(canvas, cam, redraw, isActive); }
export { settle, focus, home } from './scene3d.js';

/* Where each part sits, so the camera can fly to it when it is selected. */
let ANCHORS = {};
export function partAnchor(tag) { return ANCHORS[tag] || null; }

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
function buildMachine(res, st, t, opts) {
  const O = opts || {};
  const { geo, T_melt, T_mould } = res;
  const disc = geo.type === 'disc';
  const s = [];

  const open = st.name === 'EJECTION' ? Math.sin(Math.min(1, st.f * 1.25) * Math.PI / 2) * 118 : 0;
  const xMov = X_MOV - open;

  /* ---- floor: a faint grid so the machine sits in a room ---- */
  const fy = BED.y - BED.h / 2 - 10;
  for (let i = -5; i <= 5; i++) {
    s.push(S.box(10, fy, i * 86, 940, 1.5, 1.5, [150, 168, 196], 0.17, 'floor'));
    s.push(S.box(10 + i * 94, fy, 0, 1.5, 1.5, 860, [150, 168, 196], 0.17, 'floor'));
  }

  /* ---- bed ---- */
  s.push(S.box(BED.x, BED.y, 0, BED.w, BED.h, BED.d, BASE, 1, 'bed'));
  s.push(S.box(BED.x, BED.y - BED.h / 2 - 7, 0, BED.w - 40, 14, BED.d - 30, [30, 35, 46], 1, 'bed'));

  /* ---- clamping unit ---- */
  s.push(S.box(X_END, -8, 0, PLAT.t, PLAT.h, PLAT.d, COVER, 1, 'platen-end'));       /* end plate   */
  s.push(S.box(X_FIX, -8, 0, PLAT.t, PLAT.h, PLAT.d, STEEL, 1, 'platen-fix'));       /* fixed platen*/
  s.push(S.box(xMov,  -8, 0, PLAT.t, PLAT.h, PLAT.d, STEEL_L, 1, 'platen-mov'));     /* moving      */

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
  s.push(S.box(xMouldFix, -8, 0, MOULD.w, MOULD.h, MOULD.d, [150, 162, 186], 0.46, 'mould-cav'));
  s.push(S.box(xMouldMov, -8, 0, MOULD.w, MOULD.h, MOULD.d, [138, 150, 176], 0.46, 'mould-core'));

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
  s.push(S.box(gx, -8, PLAT.d / 2 + 16, 226, 150, 4, [190, 215, 240], 0.10, 'guard'));
  for (const [dy, dz] of [[76, 0], [-76, 0]])
    s.push(S.box(gx, -8 + dy, PLAT.d / 2 + 16 + dz, 232, 10, 10, YELLOW, 1, 'guardframe'));
  for (const dx of [-116, 116])
    s.push(S.box(gx + dx, -8, PLAT.d / 2 + 16, 10, 162, 10, YELLOW, 1, 'guardframe'));

  /* ---- take-off conveyor ---- */
  s.push(S.box(-100, BED.y + 14, 168, 240, 9, 72, [92, 150, 110], 1, 'belt'));
  for (const dx of [-170, -40, 70])
    s.push(S.box(dx, BED.y + 24, 168, 22, 11, 26, [92, 140, 205], 1, 'belt'));

  const e = O.explode || 0, xr = O.xray || 0;
  ANCHORS = {};
  for (const sol of s) {
    const tag = sol.faces[0].tag;
    if (!tag || ANCHORS[tag]) continue;
    let n = 0; const c = [0, 0, 0];
    for (const f of sol.faces) for (const p of f.p) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; n++; }
    ANCHORS[tag] = [c[0] / n, c[1] / n, c[2] / n];
  }
  const solids = s.map(sol => {
    const tag = sol.faces[0].tag;
    let out = sol;
    const v = EXPLODE[tag];
    if (e > 0 && v) out = S.offset(out, v[0] * e, v[1] * e, v[2] * e);
    if (xr > 0 && COVERS.has(tag)) out = S.fade(out, 1 - 0.9 * xr);
    return out;
  });
  return { solids, xPart, Ly, Lz, R, disc, open, xMov, Tnow, drop, hv, frac, push };
}

/** Small reminder of the controls, bottom-left of the 3-D view. */
function drawCompass(g, w, h, IN, cam) {
  g.save();
  g.font = '10px Inter, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.fillStyle = 'rgba(190,210,240,0.55)';
  g.fillText('drag look · right-drag pan · wheel zoom · W A S D · Q E · R reset',
    IN.left + 16, h - IN.bottom - 14);
  g.restore();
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
export function drawMould(cv, res, t, cam, bgImg, ins, view) {
  const IN = Object.assign({ left: 0, right: 0, top: 54, bottom: 0 }, ins || {});
  const V = view || {};
  const hCss = Math.max(300, Math.round(cv.parentElement ? cv.parentElement.clientHeight : 420));
  const { g, w, h } = fit(cv, hCss);
  g.clearRect(0, 0, w, h);

  const st = stage(res, t);
  const M  = buildMachine(res, st, t, V);
  const e  = V.explode || 0;
  /* the HUD covers the bottom of the stage, so centre the machine in what is
     actually visible rather than in the whole canvas */
  cam = { ...cam,
          dist: cam.dist * (1 + 0.52 * e),
          shiftX: (IN.left - IN.right) / 2,
          shiftY: -(IN.bottom - IN.top) / 2 };

  /* backdrop: the photographed hall, dimmed and parallaxed with the camera */
  if (bgImg && bgImg.complete && bgImg.naturalWidth) {
    const sc = Math.max(w / bgImg.naturalWidth, h / bgImg.naturalHeight) * 1.16;
    const bw = bgImg.naturalWidth * sc, bh = bgImg.naturalHeight * sc;
    const px = (cam.yaw - 0.54) * 150, py = (cam.pitch - 0.20) * 120;
    g.save(); g.globalAlpha = 0.80;
    g.drawImage(bgImg, (w - bw) / 2 - px, (h - bh) / 2 + py, bw, bh);
    g.restore();
    g.fillStyle = 'rgba(96,116,148,0.20)'; g.fillRect(0, 0, w, h);
  } else {
    g.fillStyle = '#cfd8e4'; g.fillRect(0, 0, w, h);
  }
  /* only a light vignette - the hall is meant to read as daylight */
  const vig = g.createRadialGradient(w / 2, h * 0.48, Math.min(w, h) * 0.28,
                                     w / 2, h * 0.48, Math.max(w, h) * 0.78);
  vig.addColorStop(0, 'rgba(6,10,18,0)');
  vig.addColorStop(1, 'rgba(6,10,18,0.58)');
  g.fillStyle = vig; g.fillRect(0, 0, w, h);

  S.shadow(g, w, h, cam, 10, 0, 330, 120, BED.y - BED.h / 2 - 10);
  S.render(g, w, h, cam, M.solids, { highlight: V.hover, selected: V.selected });

  /* ---------------- callouts ---------------- */
  const labels = [];
  const yTopPart = -8 - M.Ly / 2;
  if (V.selected) {
    /* the inspector panel is doing the talking - keep the view clean */
  } else if (st.name === 'FILLING') {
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
  const hint = 'schematic machine, not to scale';
  g.font = '10px Inter, sans-serif';
  const hw = g.measureText(hint).width;
  chip(g, w - IN.right - 22 - hw, 16, hw + 16, 22);
  g.fillStyle = C('--dim'); g.textAlign = 'right';
  g.fillText(hint, w - IN.right - 14, 32);
}
