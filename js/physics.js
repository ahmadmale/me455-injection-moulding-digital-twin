/* =====================================================================
   ME455 - Simplified Physics-Based Digital Twin for Injection Molding
   physics.js - all engineering models. Pure functions, no DOM.

   Every exported function returns SI units unless the name says otherwise.
   Each model is tagged in the UI as CALCULATED; anything not computed here
   is SCHEMATIC and is labelled as such on screen.
   ===================================================================== */

export const PHASE = { FILL: 'filling', PACK: 'packing', COOL: 'cooling', EJECT: 'ejection' };

/* ---------------------------------------------------------------------
   1. MELT RHEOLOGY  (ME455 Ch.3)
   Power-law melt:      eta = m(T) * gammadot^(n-1)
   Temperature shift:   m(T) = m0 * exp(-a*(T - T0))        [T in degC]
   --------------------------------------------------------------------- */
export function consistency(mat, T_melt) {
  return mat.m0 * Math.exp(-mat.a * (T_melt - mat.T0));
}
export function viscosity(mat, T_melt, gammadot) {
  return consistency(mat, T_melt) * Math.pow(Math.max(gammadot, 1e-9), mat.n - 1);
}

/* ---------------------------------------------------------------------
   2. CAVITY GEOMETRY
   Two cavity types, both standard ME455 Ch.6b cases, and a cup made of the
   two in series: a disc (the base) and then a strip (the wall, unrolled).
   --------------------------------------------------------------------- */
export function cavity(geo) {
  if (geo.type === 'disc') {
    const R = geo.R, h = geo.h;
    return { V: Math.PI * R * R * h, A_proj: Math.PI * R * R, flowLength: R };
  }
  if (geo.type === 'cup') {                         // R = mean radius, H = height
    const { R, H, h } = geo;
    return { V: (Math.PI * R * R + 2 * Math.PI * R * H) * h, A_proj: Math.PI * R * R, flowLength: R + H };
  }
  const L = geo.L, W = geo.W, h = geo.h;
  return { V: L * W * h, A_proj: L * W, flowLength: L };
}

/* ---------------------------------------------------------------------
   3. FILLING  (ME455 Ch.6b - isothermal power-law filling pressure)

   Film-gated strip, width W, thickness h, flow length L:
       gammadot_w = [2(2n+1)/n] * Q / (W h^2)
       tau_w      = m * gammadot_w^n
       dp         = (2L/h) * tau_w
       F_clamp    = 1/2 * p_gate * A_proj        (linear pressure decay)

   Centre-gated disc, radius R, thickness h:
       gammadot_w(r) = (2n+1) Q / (n pi r h^2)
       p_gate        = (2m/h) * [(2n+1)Q/(n pi h^2)]^n * R^(1-n)/(1-n)
       F_clamp       = [(1-n)/(3-n)] * pi R^2 * p_gate

   Cup, gated in the centre of its base (radius R, wall height H):
       dp_base = the disc result,  dp_wall = the strip result with W = 2 pi R, L = H
       p_gate  = dp_base + dp_wall          (same Q through both; gammadot_w agrees at r = R)
       F_clamp = pi R^2 * { dp_wall + [(1-n)/(3-n)] * dp_base }
                 (only the base faces the clamp; the wall pressure acts sideways)
   --------------------------------------------------------------------- */
export function frozenLayer(mat, t_fill, Cf) {
  // s_f ~ Cf * sqrt(alpha * t_fill)  - growth of the solidified skin during filling
  return (Cf || 0) * Math.sqrt(mat.alpha * Math.max(t_fill, 0));
}

export function filling(mat, geo, T_melt, t_fill, Cf) {
  const c = cavity(geo);
  const Q = c.V / Math.max(t_fill, 1e-6);          // volumetric flow rate, m^3/s
  const m = consistency(mat, T_melt);
  const n = mat.n;
  // Melt flows only through the still-molten core: h_eff = h - 2 s_f
  const s_f = frozenLayer(mat, t_fill, Cf);
  const h = Math.max(geo.h - 2 * s_f, 0.3 * geo.h);
  let gammadot_w, p_gate, F_clamp, profile, dp_base = 0, dp_wall = 0;

  if (geo.type === 'disc') {
    const R = geo.R;
    const K = (2 * n + 1) * Q / (n * Math.PI * h * h);   // = gammadot_w * r
    gammadot_w = K / R;
    p_gate = (2 * m / h) * Math.pow(K, n) * Math.pow(R, 1 - n) / (1 - n);
    F_clamp = ((1 - n) / (3 - n)) * Math.PI * R * R * p_gate;
    // p(r) = p_gate * [1 - (r/R)^(1-n)]
    profile = (x) => p_gate * (1 - Math.pow(Math.max(x, 1e-9), 1 - n) / Math.pow(R, 1 - n));
  } else if (geo.type === 'cup') {
    const { R, H } = geo;
    const K = (2 * n + 1) * Q / (n * Math.PI * h * h);
    gammadot_w = K / R;
    dp_base = (2 * m / h) * Math.pow(K, n) * Math.pow(R, 1 - n) / (1 - n);
    dp_wall = (2 * H / h) * m * Math.pow(gammadot_w, n);
    p_gate = dp_base + dp_wall;
    F_clamp = Math.PI * R * R * (dp_wall + ((1 - n) / (3 - n)) * dp_base);
    profile = (x) => x < R ? dp_wall + dp_base * (1 - Math.pow(Math.max(x, 1e-9) / R, 1 - n)) : dp_wall * (1 - (x - R) / H);
  } else {
    const W = geo.W, L = geo.L;
    gammadot_w = (2 * (2 * n + 1) / n) * Q / (W * h * h);
    const tau_w = m * Math.pow(gammadot_w, n);
    p_gate = (2 * L / h) * tau_w;
    F_clamp = 0.5 * p_gate * c.A_proj;
    profile = (x) => p_gate * (1 - x / L);
  }

  return {
    Q, m, gammadot_w, s_f, h_eff: h,
    eta: m * Math.pow(gammadot_w, n - 1),
    tau_w: m * Math.pow(gammadot_w, n),
    p_gate, F_clamp, dp_base, dp_wall,
    A_proj: c.A_proj, V: c.V, flowLength: c.flowLength,
    pressureAlongFlow: profile
  };
}

/* Pressure needed at the gate when a fraction f of the volume is in (constant Q), and
   the other way round: how much of the part a limited pressure can fill.
   In a disc r ~ sqrt(volume), so p ~ f^((1-n)/2). */
export function pressureAtFill(res, f) {
  const n = res.mat.n; f = Math.min(1, Math.max(0, f));
  if (res.geo.type === 'disc') return res.p_gate * Math.pow(f, (1 - n) / 2);
  if (res.geo.type === 'cup') {
    const b = res.geo.R / (res.geo.R + 2 * res.geo.H);      // share of the volume that is base
    return f < b ? res.dp_base * Math.pow(f / b, (1 - n) / 2) : res.dp_base + res.dp_wall * (f - b) / (1 - b);
  }
  return res.p_gate * f;
}
export function reach(res, p_max) {
  if (res.p_gate <= p_max) return 1;
  const n = res.mat.n, e = 2 / (1 - n);
  if (res.geo.type === 'disc') return Math.pow(p_max / res.p_gate, e);
  if (res.geo.type === 'cup') {
    const b = res.geo.R / (res.geo.R + 2 * res.geo.H);
    return p_max < res.dp_base ? b * Math.pow(p_max / res.dp_base, e) : b + (1 - b) * (p_max - res.dp_base) / res.dp_wall;
  }
  return p_max / res.p_gate;
}

/* ---------------------------------------------------------------------
   4. COOLING  (ME455 Ch.6 - 1-D slab, full wall thickness h)

       t_cool = h^2/(pi^2 alpha) * ln[ (8/pi^2) (T_M - T_W)/(T_D - T_W) ]
       Tbar(t) = T_W + (T_M - T_W) * sum 8/(k^2 pi^2) exp(-k^2 pi^2 alpha t / h^2),  k = 1, 3, 5 ...
       The clock starts at the end of filling. t_cool keeps the first term, as in the course.

   NOTE: the course convention uses the FULL wall thickness h with the
   8/pi^2 pre-factor. Some textbook printings use half-thickness with
   4/pi - that differs by about a factor of 4 and is NOT used here.
   --------------------------------------------------------------------- */
export function coolingTime(mat, h, T_melt, T_mould, T_eject) {
  const num = (8 / (Math.PI * Math.PI)) * (T_melt - T_mould);
  const den = (T_eject - T_mould);
  if (den <= 0 || num <= den) return { t_cool: NaN, valid: false };
  const t = (h * h / (Math.PI * Math.PI * mat.alpha)) * Math.log(num / den);
  return { t_cool: t, valid: true };
}
export function meanTemperature(mat, h, T_melt, T_mould, t) {
  const b = Math.PI * Math.PI * mat.alpha * Math.max(t, 0) / (h * h); let s = 0;
  for (let k = 1; k < 80; k += 2) s += 8 / (k * k * Math.PI * Math.PI) * Math.exp(-k * k * b);
  return T_mould + (T_melt - T_mould) * (b < 1e-4 ? 1 - 4 * Math.sqrt(b / Math.PI ** 3) : s);
}

/* ---------------------------------------------------------------------
   5. CYCLE  (ME455 Ch.6)
       t_cycle = t_close + t_fill + t_set + t_eject
       t_set   = max(t_cool, t_pack + t_rec)
       t_rec   = V_shot / plasticating rate       (screw recovery)
       parts/h = 3600 * n_cav / t_cycle

   Cooling is counted from the end of filling. Holding and screw recovery run
   inside it and only set the cycle when together they take longer.
   --------------------------------------------------------------------- */
export function cycle(p) {
  const t_set = Math.max(p.t_cool, p.t_pack + p.t_rec), t_cycle = p.t_close + p.t_fill + t_set + p.t_eject;
  return { t_set, t_rest: t_set - p.t_pack, t_cycle, limit: p.t_cool >= p.t_pack + p.t_rec ? 'cooling' : 'screw', shotsPerHour: 3600 * p.n_cav / t_cycle };
}

/* ---------------------------------------------------------------------
   6. SHRINKAGE  (ME455 Ch.6c - simplified PvT)

   Linearised two-branch specific volume at ambient pressure:
       v(T) = v25 + beta_s (T-25)                       T < T_t
       v(T) = v25 + beta_s (T_t-25) + dv_t + beta_m (T-T_t)   T >= T_t

   Volumetric shrinkage = free thermal contraction from the no-flow
   temperature, still as a melt, down to 25 degC (so for PP and PE it includes the
   step dv_t where the crystals form), less the volume packed in by the holding
   pressure (linear compressibility):

       S_v = [v(T_nf) - v(25)]/v(T_nf) - kappa * p_hold
       S_l ~ S_v / 3        (isotropic)

   This is a teaching simplification: it reproduces the two trends that
   matter (more holding pressure -> less shrinkage; hotter no-flow
   temperature -> more shrinkage) without a full Tait fit.
   --------------------------------------------------------------------- */
export function specificVolume(mat, T) {
  if (T < mat.T_t) return mat.v25 + mat.beta_s * (T - 25);
  return mat.v25 + mat.beta_s * (mat.T_t - 25) + mat.dv_t + mat.beta_m * (T - mat.T_t);
}
export function shrinkage(mat, p_hold) {
  const v_nf = specificVolume(mat, mat.T_nf);
  const v_25 = specificVolume(mat, 25);
  const thermal = (v_nf - v_25) / v_nf;
  const packed = mat.kappa * p_hold;
  const S_v = Math.max(0, thermal - packed);
  return { S_v, S_l: S_v / 3, thermal, packed, v_nf, v_25 };
}

/* ---------------------------------------------------------------------
   7. FROZEN-IN RESIDUAL STRESS  (ME455 Ch.6c)
       sigma(z) = E alpha_L dT (1/3 - z^2/s^2),  s = h/2
       surface  = -2/3 E alpha_L dT   (compression)
       core     = +1/3 E alpha_L dT   (tension)      ratio exactly 2:1
   --------------------------------------------------------------------- */
export function residualStress(mat, h, T_nf, T_mould) {
  const dT = T_nf - T_mould;
  const s = h / 2;
  const k = mat.E * mat.alpha_L * dT;
  return {
    dT, s,
    sigma: (z) => k * (1 / 3 - (z * z) / (s * s)),
    surface: -2 / 3 * k,
    core: 1 / 3 * k
  };
}

/* ---------------------------------------------------------------------
   8. CAVITY-PRESSURE TRACE  p(t)
   Assembles the four-stage trace shown on every cavity-pressure plot:
     filling   0 -> t_fill          p rises to p_gate  (constant Q)
     switchover                     step to p_hold
     packing   -> t_fill+t_pack     p held, slow decay
     gate frozen -> t_fill+t_set    exponential decay to ambient
   The SHAPE of the packing decay is schematic; the LEVELS (p_gate,
   p_hold) and the TIMES (t_fill, t_pack, t_set) are calculated.
   --------------------------------------------------------------------- */
export function pressureTrace(res, nPoints = 420) {
  const { t_fill, t_pack, t_rest, p_hold } = res;
  const t_end = t_fill + t_pack + t_rest;
  const pts = [];
  const tau = Math.max(t_rest / 4, 1e-3);     // near zero when the mould opens
  for (let i = 0; i < nPoints; i++) {
    const t = t_end * i / (nPoints - 1);
    let p, phase;
    if (t <= t_fill) {
      p = pressureAtFill(res, t / Math.max(t_fill, 1e-9));   // constant Q: time = share of the volume
      phase = PHASE.FILL;
    } else if (t <= t_fill + t_pack) {
      const x = (t - t_fill) / Math.max(t_pack, 1e-9);
      p = p_hold * (1 - 0.2 * x);
      phase = PHASE.PACK;
    } else {
      const x = t - t_fill - t_pack;
      p = p_hold * 0.8 * Math.exp(-x / tau);
      phase = PHASE.COOL;
    }
    pts.push({ t, p: Math.max(p, 0), phase });
  }
  return { pts, t_end };
}

/* ---------------------------------------------------------------------
   9. PROCESS WINDOW CHECKS
   Flags that turn the numbers into engineering judgement.
   --------------------------------------------------------------------- */
/* upper end of the usual linear shrinkage (Ch.6c): amorphous 0.4-0.8 %, semicrystalline 1-3 % */
export const shrinkLimit = mat => mat.dv_t > 0 ? 0.03 : 0.008;
export function checks(res) {
  const out = [];
  const { mat, geo, T_melt, T_mould, p_gate, F_clamp_t, gammadot_w, S_l, machine } = res;

  if (T_melt < mat.T_melt_range[0])
    out.push({ level: 'bad', msg: `Melt temperature below the recommended window (${mat.T_melt_range[0]}-${mat.T_melt_range[1]} degC): risk of short shot and high filling pressure.` });
  else if (T_melt > mat.T_melt_range[1])
    out.push({ level: 'bad', msg: `Melt temperature above the recommended window (${mat.T_melt_range[0]}-${mat.T_melt_range[1]} degC): risk of thermal degradation.` });
  if (mat.T_degrade && T_melt > mat.T_degrade)
    out.push({ level: 'bad', msg: `Above the degradation temperature of this material (${mat.T_degrade} degC).` });

  if (T_mould < mat.T_mould_range[0] || T_mould > mat.T_mould_range[1])
    out.push({ level: 'warn', msg: `Mould temperature outside the usual range (${mat.T_mould_range[0]}-${mat.T_mould_range[1]} degC).` });
  if (T_mould >= mat.T_eject)
    out.push({ level: 'bad', msg: `Mould temperature is at or above the demoulding temperature (${mat.T_eject} degC): the part never cools enough to eject.` });

  if (p_gate > 180e6)
    out.push({ level: 'bad', msg: 'Gate pressure above ~180 MPa: beyond what a standard machine can deliver. Raise melt temperature, thicken the wall or slow the fill.' });
  else if (p_gate > 120e6)
    out.push({ level: 'warn', msg: 'Gate pressure above ~120 MPa: close to the practical machine limit.' });

  if (machine && F_clamp_t > machine.tonnage)
    out.push({ level: 'bad', msg: `Required clamp force (${F_clamp_t.toFixed(0)} t) exceeds the selected machine (${machine.tonnage} t): the mould will flash.` });

  if (gammadot_w > 1e5)
    out.push({ level: 'warn', msg: 'Wall shear rate above 1e5 1/s: risk of shear heating and melt fracture at the gate.' });

  if (res.limit === 'screw')
    out.push({ level: 'warn', msg: `Holding plus screw recovery (${(res.t_pack + res.t_rec).toFixed(1)} s) take longer than cooling (${res.t_cool.toFixed(1)} s), so they set the cycle. Shorten the holding time or use a faster screw.` });

  if (S_l > shrinkLimit(mat))
    out.push({ level: 'warn', msg: `Predicted linear shrinkage ${(S_l * 100).toFixed(2)}%: raise the holding pressure or the part will be undersized and may warp.` });

  if (geo.h > 0.006)
    out.push({ level: 'warn', msg: 'Wall thicker than 6 mm: cooling time grows with h^2 and sink marks become likely.' });

  if (out.length === 0) out.push({ level: 'good', msg: 'All checked quantities are inside their usual process windows.' });
  return out;
}

/* ---------------------------------------------------------------------
   10. TOP-LEVEL SOLVE - the digital twin itself
   --------------------------------------------------------------------- */
export function solve(input) {
  const { mat, geo, T_melt, T_mould, t_fill, p_hold, t_pack, t_close, t_eject, n_cav, machine } = input;

  const f = filling(mat, geo, T_melt, t_fill, input.Cf ?? 1.0);
  const T_eject = input.T_eject ?? mat.T_eject;
  const c = coolingTime(mat, geo.h, T_melt, T_mould, T_eject);
  const t_cool = c.valid ? c.t_cool : 0;
  const V_shot = f.V * n_cav, t_rec = V_shot / ((machine && machine.plast) || 30e-6);
  const cy = cycle({ t_close, t_fill, t_pack, t_cool, t_rec, t_eject, n_cav });
  /* the mould must stay shut against the mean cavity pressure on all cavities, at the end of
     filling and during holding (Ch.6, F = mean cavity pressure x projected area) */
  const F_fill = n_cav * f.F_clamp, F_hold = n_cav * p_hold * f.A_proj;
  const sh = shrinkage(mat, p_hold);
  const rs = residualStress(mat, geo.h, mat.T_nf, T_mould);

  const res = {
    ...input, ...f,
    T_eject, t_cool, coolingValid: c.valid,
    t_rec, t_set: cy.t_set, t_rest: cy.t_rest, limit: cy.limit, t_cycle: cy.t_cycle, shotsPerHour: cy.shotsPerHour,
    T_out: meanTemperature(mat, geo.h, T_melt, T_mould, cy.t_set),
    F_fill_t: F_fill / 9810, F_hold_t: F_hold / 9810, F_clamp_t: Math.max(F_fill, F_hold) / 9810,   // N -> tonne-force (1 tf = 9.81 kN)
    V_shot,
    m_shot: f.V * n_cav * mat.rho_melt,
    S_v: sh.S_v, S_l: sh.S_l, shrinkDetail: sh,
    residual: rs,
    meanTempAt: (t) => meanTemperature(mat, geo.h, T_melt, T_mould, t)
  };
  res.trace = pressureTrace({ ...res, geo, mat });
  res.flags = checks(res);
  return res;
}
