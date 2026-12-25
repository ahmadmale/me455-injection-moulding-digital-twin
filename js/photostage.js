/* photostage.js - the photographic stage.

   The machine you watch is a real-looking injection moulding machine
   photographed on a factory floor (AI-generated plates, see README). Four
   plates of the SAME machine in the SAME framing are cross-faded by the
   solver - idle, injecting, cooling, ejecting - and the live quantities are
   drawn over the picture, anchored to fixed points on the machine.

   Nothing here is measured from the picture: the plates are scenery, and
   every number, bar and glow on top of them comes from physics.js. */

import { fit } from './charts.js';

const C = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

export const PLATES = {
  idle: 'assets/stage-idle.jpg',
  fill: 'assets/stage-fill.jpg',
  cool: 'assets/stage-cool.jpg',
  eject: 'assets/stage-eject.jpg'
};

/* Anchors in normalised plate coordinates (the plates are all 16:9 and
   identically framed, so one set of anchors serves all four). */
const A = {
  cavity:  [0.503, 0.515],
  cavityR: [0.452, 0.448, 0.562, 0.588],   /* x0,y0,x1,y1 - the guard window */
  mould:   [0.481, 0.466, 0.531, 0.566],   /* the mould block inside it      */
  barrel0: [0.600, 0.531],
  barrel1: [0.780, 0.531],
  hopper:  [0.706, 0.392],
  belt:    [0.283, 0.556],
  crates:  [0.247, 0.672]
};

/* Pickable regions on the photographed machine, front-most first. The plates
   are identically framed, so one set of boxes serves all four. */
const HOTSPOTS = [
  ['mould-cav',  [0.474, 0.458, 0.512, 0.574]],
  ['mould-core', [0.512, 0.458, 0.545, 0.574]],
  ['sprue',      [0.474, 0.430, 0.545, 0.460]],
  ['guardframe', [0.440, 0.436, 0.570, 0.610]],
  ['platen-fix', [0.326, 0.450, 0.440, 0.600]],
  ['hopper',     [0.672, 0.280, 0.740, 0.415]],
  ['barrel',     [0.590, 0.495, 0.790, 0.565]],
  ['drive',      [0.684, 0.592, 0.862, 0.742]],
  ['belt',       [0.200, 0.515, 0.335, 0.610]],
  ['bed',        [0.366, 0.598, 0.866, 0.752]]
];

/* The machine itself inside the plate. The stage frames THIS, not the whole
   photograph, so the machine fills the screen instead of floating in a hall. */
const MACHINE = [0.305, 0.275, 0.885, 0.775];

let LASTP = null;      /* the mapping used by the last frame, for picking */

/** Which part of the photographed machine is at this canvas point? */
export function pickPhoto(x, y) {
  if (!LASTP) return null;
  for (const [id, r] of HOTSPOTS) {
    const b = LASTP.rect(r);
    if (x >= b[0] && x <= b[0] + b[2] && y >= b[1] && y <= b[1] + b[3]) return id;
  }
  return null;
}

export function loadPlates(onReady) {
  const imgs = {}; let left = Object.keys(PLATES).length;
  for (const [k, src] of Object.entries(PLATES)) {
    const im = new Image();
    im.onload = im.onerror = () => { if (--left === 0) onReady(imgs); };
    im.src = src; imgs[k] = im;
  }
  return imgs;
}

/* A blurred, darkened copy of the plate, cached per canvas size, so the
   whole machine can be shown without leaving bands at the edges. */
let BLUR = { key: '', cv: null };
function backdrop(img, w, h) {
  const key = w + 'x' + h + ':' + (img && img.src);
  if (BLUR.key === key && BLUR.cv) return BLUR.cv;
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(w)); cv.height = Math.max(1, Math.round(h));
  const g = cv.getContext('2d');
  if (img && img.naturalWidth) {
    const sc = Math.max(w / img.naturalWidth, h / img.naturalHeight) * 1.1;
    const dw = img.naturalWidth * sc, dh = img.naturalHeight * sc;
    g.filter = 'blur(26px) saturate(70%)';
    g.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
    g.filter = 'none';
  } else { g.fillStyle = '#7f8b9c'; g.fillRect(0, 0, w, h); }
  g.fillStyle = 'rgba(8,12,20,0.52)'; g.fillRect(0, 0, w, h);
  BLUR = { key, cv };
  return cv;
}

/**
 * Frame the machine, not the photograph, and show ALL of it: the plate is
 * scaled so the whole MACHINE box fits inside the area the HUD rails leave
 * free, as large as it will go, and centred there. Whatever the plate does
 * not cover is filled by the blurred backdrop above.
 */
function mapper(img, w, h, IN) {
  const iw = img && img.naturalWidth ? img.naturalWidth : 1456;
  const ih = img && img.naturalHeight ? img.naturalHeight : 819;

  const pad = 14;
  const bx = IN.left + pad, by = IN.top + pad;
  const bw = Math.max(80, w - IN.left - IN.right - 2 * pad);
  const bh = Math.max(80, h - IN.top - IN.bottom - 2 * pad);

  const mw = MACHINE[2] - MACHINE[0], mh = MACHINE[3] - MACHINE[1];
  /* widest plate for which the machine still fits the free box both ways */
  const dw = Math.min(bw / mw, (bh / mh) * (iw / ih));
  const dh = dw * ih / iw;

  const cx = bx + bw / 2, cy = by + bh / 2;
  const ox = cx - (MACHINE[0] + mw / 2) * dw;
  const oy = cy - (MACHINE[1] + mh / 2) * dh;

  const P = (u, v) => [ox + u * dw, oy + v * dh];
  P.rect = r => { const a = P(r[0], r[1]), b = P(r[2], r[3]); return [a[0], a[1], b[0] - a[0], b[1] - a[1]]; };
  P.draw = (g, im) => g.drawImage(im, ox, oy, dw, dh);
  P.s = dw / iw;
  return P;
}

/** Which plate, and how strongly, for the stage we are in. */
function blend(name, f) {
  switch (name) {
    case 'FILLING':  return { plate: 'fill',  a: Math.min(1, 0.45 + f * 0.75) };
    case 'PACKING':  return { plate: 'fill',  a: 1 - f * 0.25 };
    case 'COOLING':  return { plate: 'cool',  a: Math.min(1, 0.5 + f) };
    default:         return { plate: 'eject', a: Math.min(1, f * 3) };
  }
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
function chip(g, x, y, w, h) {
  g.save(); roundRect(g, x, y, w, h, 9);
  g.fillStyle = 'rgba(8,13,22,0.62)'; g.fill();
  g.strokeStyle = 'rgba(140,170,215,0.20)'; g.lineWidth = 1; g.stroke(); g.restore();
}

function glow(g, x, y, r, col, a) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, `rgba(${col},${a})`);
  gr.addColorStop(1, `rgba(${col},0)`);
  g.save(); g.globalCompositeOperation = 'lighter';
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.restore();
}

/**
 * @param cv     the stage canvas
 * @param res    solver result
 * @param t      time in the cycle
 * @param st     {name, f} from animation.stage()
 * @param imgs   the loaded plates
 * @param ins    HUD insets so overlays stay clear of the panels
 */
export function drawPhotoStage(cv, res, t, st, imgs, ins, view) {
  const IN = Object.assign({ left: 0, right: 0, top: 54, bottom: 0 }, ins || {});
  const V = view || {};
  const hCss = Math.max(300, Math.round(cv.parentElement ? cv.parentElement.clientHeight : 420));
  const { g, w, h } = fit(cv, hCss);
  g.clearRect(0, 0, w, h);

  const base = imgs.idle;
  g.drawImage(backdrop(base, w, h), 0, 0);
  const P = mapper(base, w, h, IN);
  LASTP = P;
  if (base && base.naturalWidth) P.draw(g, base);

  const b = blend(st.name, st.f);
  const top = imgs[b.plate];
  if (top && top.naturalWidth && b.a > 0.01) {
    g.save(); g.globalAlpha = Math.min(1, b.a); P.draw(g, top); g.restore();
  }

  /* --------- live overlays, all driven by the solver --------- */
  const feeding = st.name === 'FILLING' || st.name === 'PACKING';
  const [cx, cy] = P(A.cavity[0], A.cavity[1]);
  const cav = P.rect(A.mould);
  const pulse = 0.82 + 0.18 * Math.sin(t * 7);

  if (feeding) {
    /* melt front climbing through the cavity, at the solver's fill fraction */
    const frac = st.name === 'FILLING' ? Math.max(0.04, st.f) : 1;
    const fh = cav[3] * frac;
    g.save();
    g.globalCompositeOperation = 'lighter';
    const gr = g.createLinearGradient(0, cav[1] + cav[3], 0, cav[1] + cav[3] - fh);
    gr.addColorStop(0, 'rgba(255,146,42,0.60)');
    gr.addColorStop(1, 'rgba(255,208,120,0.22)');
    g.fillStyle = gr;
    roundRect(g, cav[0], cav[1] + cav[3] - fh, cav[2], fh, 5); g.fill();
    g.restore();
    glow(g, cx, cy, cav[2] * 2.6, '255,150,60', 0.34 * pulse);

    /* flow streak from the barrel forward into the clamp */
    const [bx0, by0] = P(A.barrel0[0], A.barrel0[1]);
    const [bx1, by1] = P(A.barrel1[0], A.barrel1[1]);
    const seg = 1 - ((t * 1.4) % 1);
    g.save(); g.globalCompositeOperation = 'lighter';
    g.strokeStyle = 'rgba(255,170,70,0.55)'; g.lineWidth = Math.max(2, 5 * P.s * 1.2);
    g.setLineDash([18, 26]); g.lineDashOffset = seg * 44;
    g.beginPath(); g.moveTo(bx1, by1); g.lineTo(bx0, by0); g.stroke();
    g.restore();
  } else if (st.name === 'COOLING') {
    const prog = st.f;
    glow(g, cx, cy, cav[2] * 2.2, '70,180,235', (0.26 - 0.10 * prog) * pulse);
    /* the wall section: skin closing in from both mould faces */
    g.save();
    g.globalAlpha = 0.9;
    g.strokeStyle = 'rgba(150,215,245,0.75)'; g.lineWidth = 1.2;
    roundRect(g, cav[0], cav[1], cav[2], cav[3], 4); g.stroke();
    const skin = (0.07 + 0.38 * Math.sqrt(prog)) * cav[2];
    g.fillStyle = 'rgba(205,230,250,0.62)';
    g.fillRect(cav[0] + 1, cav[1] + 1, skin, cav[3] - 2);
    g.fillRect(cav[0] + cav[2] - skin - 1, cav[1] + 1, skin, cav[3] - 2);
    const coreW = Math.max(0, cav[2] - 2 * skin - 2);
    g.fillStyle = `rgba(255,150,60,${0.30 * (1 - prog)})`;
    g.fillRect(cav[0] + skin + 1, cav[1] + 1, coreW, cav[3] - 2);
    g.restore();
  } else {
    const [lx, ly] = P(A.belt[0], A.belt[1]);
    glow(g, lx, ly, 70 * P.s * 1.4, '91,224,122', 0.26 * pulse);
  }

  /* --------- hovered / selected part --------- */
  for (const [id, colv, lw] of [[V.hover, '--cyan', 1.6], [V.selected, '--amber', 2.2]]) {
    if (!id) continue;
    const hs = HOTSPOTS.find(q => q[0] === id);
    if (!hs) continue;
    const b = P.rect(hs[1]);
    const col = C(colv) || '#ffb020';
    g.save();
    g.strokeStyle = col; g.lineWidth = lw;
    g.setLineDash(id === V.selected ? [] : [7, 5]);
    roundRect(g, b[0], b[1], b[2], b[3], 6); g.stroke();
    g.globalAlpha = 0.12; g.fillStyle = col; g.fill();
    g.restore();
  }

  /* --------- callouts anchored to the machine --------- */
  const L = [];
  if (st.name === 'FILLING') {
    L.push(['SCREW FORWARD', A.barrel1, '--amber']);
    L.push([`MELT FRONT ${(st.f * 100).toFixed(0)}%`, A.cavity, '--amber']);
  } else if (st.name === 'PACKING') {
    L.push([`HOLDING ${(res.p_hold / 1e6).toFixed(0)} MPa`, A.barrel0, '--amber']);
    L.push(['CAVITY FULL', A.cavity, '--cyan']);
  } else if (st.name === 'COOLING') {
    L.push([`${res.t_cool.toFixed(2)} s TO DEMOULD`, A.cavity, '--cyan']);
    L.push(['COOLING CHANNELS', A.mould.slice(0, 2), '--cyan']);
  } else {
    L.push(['MOULD OPEN', A.cavity, '--green']);
    L.push([`${res.shotsPerHour.toFixed(0)} PARTS/H`, A.belt, '--green']);
  }

  g.font = '600 11.5px Inter, sans-serif';
  const used = [];
  for (const [text, p, cvar] of L) {
    const [sx, sy] = P(p[0], p[1]);
    const col = C(cvar) || '#ffb020';
    let ty = sy - 44;
    ty = Math.max(IN.top + 24, Math.min(h - IN.bottom - 24, ty));
    while (used.some(u => Math.abs(u - ty) < 26)) ty -= 26;
    used.push(ty);
    const tx = Math.max(IN.left + 80, Math.min(w - IN.right - 80, sx));
    g.strokeStyle = col; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(sx, sy); g.lineTo(tx, ty + 10); g.stroke();
    g.fillStyle = col; g.beginPath(); g.arc(sx, sy, 3.8, 0, 7); g.fill();
    const tw = g.measureText(text).width;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(6,10,18,0.84)';
    g.fillRect(tx - tw / 2 - 7, ty - 10, tw + 14, 20);
    g.strokeStyle = col; g.lineWidth = 1; g.strokeRect(tx - tw / 2 - 7, ty - 10, tw + 14, 20);
    g.fillStyle = '#f2f5fa'; g.fillText(text, tx, ty + 0.5);
  }

  /* --------- corner readouts --------- */
  const Tnow = (st.name === 'FILLING' || st.name === 'PACKING')
    ? res.T_melt : res.meanTempAt(Math.max(0, t - res.t_fill - res.t_pack));
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  chip(g, IN.left + 6, 8, 272, 104);
  g.fillStyle = C('--amber'); g.font = '700 16px Inter, sans-serif';
  g.fillText(st.name, IN.left + 16, 28);
  g.fillStyle = C('--dim'); g.font = '11.5px Inter, sans-serif';
  g.fillText(`t = ${t.toFixed(2)} s   ·   mean part temperature ${Tnow.toFixed(0)} °C`, IN.left + 16, 46);

  const kx = IN.left + 16, ky = 70;
  for (let i = 0; i <= 70; i++) {
    const f = i / 70, c = [60 + (255 - 60) * f, 116 + (136 - 116) * f, 196 + (42 - 196) * f];
    g.fillStyle = `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
    g.fillRect(kx + i * 1.9, ky, 2, 8);
  }
  g.fillStyle = C('--dim'); g.font = '10px Inter, sans-serif';
  g.fillText(`${res.T_mould.toFixed(0)} °C`, kx, ky + 19);
  g.textAlign = 'right'; g.fillText(`${res.T_melt.toFixed(0)} °C`, kx + 140, ky + 19);

  const hint = 'photographic stage · overlays and numbers are calculated';
  g.font = '10px Inter, sans-serif';
  const hw = g.measureText(hint).width;
  chip(g, w - IN.right - 22 - hw, 16, hw + 16, 22);
  g.fillStyle = C('--dim'); g.textAlign = 'right';
  g.fillText(hint, w - IN.right - 14, 32);
}
