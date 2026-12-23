/* animation.js - schematic mould cross-section, driven by the calculated
   phase times. The GEOMETRY here is schematic (not to scale); the PHASE
   BOUNDARIES and the colour temperature come from the physics module. */
import { fit } from './charts.js';

const C = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

/** blue (mould) -> orange (melt) colour ramp */
function tempColor(T, Tmin, Tmax) {
  const f = Math.max(0, Math.min(1, (T - Tmin) / Math.max(Tmax - Tmin, 1)));
  const c0 = [56, 110, 190], c1 = [255, 138, 48];
  const m = [0, 1, 2].map(i => Math.round(c0[i] + (c1[i] - c0[i]) * f));
  return `rgb(${m[0]},${m[1]},${m[2]})`;
}

export function drawMould(cv, res, t) {
  const { g, w, h } = fit(cv, 250);
  g.clearRect(0, 0, w, h);
  const { t_fill, t_pack, t_cool, geo, mat, T_melt, T_mould } = res;
  const t_eject = res.t_eject;
  const tEnd = t_fill + t_pack + t_cool + t_eject;
  t = Math.max(0, Math.min(t, tEnd));

  let phase, f;
  if (t <= t_fill)                       { phase = 'FILLING';  f = t / Math.max(t_fill, 1e-9); }
  else if (t <= t_fill + t_pack)         { phase = 'PACKING';  f = (t - t_fill) / Math.max(t_pack, 1e-9); }
  else if (t <= t_fill + t_pack + t_cool){ phase = 'COOLING';  f = (t - t_fill - t_pack) / Math.max(t_cool, 1e-9); }
  else                                   { phase = 'EJECTION'; f = (t - t_fill - t_pack - t_cool) / Math.max(t_eject, 1e-9); }

  // --- layout -------------------------------------------------------
  const open = phase === 'EJECTION' ? f * 42 : 0;        // mould opening stroke
  const M = { x: 58, w: w - 110, y: 52, h: 110 };        // cavity envelope
  const wallT = 30;

  // mould steel
  const steel = '#39445c', steel2 = '#2b3346';
  g.fillStyle = steel;
  g.fillRect(M.x - 34, M.y - wallT - open, M.w + 68, wallT);              // top half
  g.fillRect(M.x - 34, M.y + M.h + open, M.w + 68, wallT);               // bottom half
  g.fillStyle = steel2;
  g.fillRect(M.x - 34, M.y - wallT - open, M.w + 68, 5);
  g.fillRect(M.x - 34, M.y + M.h + open + wallT - 5, M.w + 68, 5);

  // cavity void
  g.fillStyle = '#0b0f16';
  g.fillRect(M.x, M.y - open, M.w, M.h + 2 * open);

  // --- polymer ------------------------------------------------------
  const Tmean = res.meanTempAt(Math.max(0, t - t_fill - t_pack));
  const Tnow  = phase === 'FILLING' || phase === 'PACKING' ? T_melt : Tmean;
  let fillFrac = phase === 'FILLING' ? f : 1;

  if (phase === 'EJECTION') {
    // part leaves the cavity, pushed by ejector pins
    const dx = f * 26;
    g.save(); g.translate(0, dx * 0.6);
    paintPart(g, M, 1, Tnow, T_mould, T_melt, mat, res, phase, f);
    g.restore();
    // ejector pins
    g.fillStyle = '#9fb0cc';
    [0.3, 0.7].forEach(fr => {
      const px = M.x + M.w * fr;
      g.fillRect(px - 4, M.y + M.h + open - 2 + f * 20, 8, 44);
    });
  } else {
    paintPart(g, M, fillFrac, Tnow, T_mould, T_melt, mat, res, phase, f);
  }

  // --- sprue / gate --------------------------------------------------
  const gateX = geo.type === 'disc' ? M.x + M.w / 2 : M.x;
  g.fillStyle = (phase === 'FILLING' || phase === 'PACKING') ? '#ff8a30' : '#4b5570';
  if (geo.type === 'disc') {
    g.beginPath(); g.moveTo(gateX - 13, M.y - wallT - open); g.lineTo(gateX + 13, M.y - wallT - open);
    g.lineTo(gateX + 5, M.y - open); g.lineTo(gateX - 5, M.y - open); g.closePath(); g.fill();
  } else {
    g.beginPath(); g.moveTo(M.x - 34, M.y + M.h / 2 - 13); g.lineTo(M.x, M.y + M.h / 2 - 4);
    g.lineTo(M.x, M.y + M.h / 2 + 4); g.lineTo(M.x - 34, M.y + M.h / 2 + 13); g.closePath(); g.fill();
  }

  // melt-front arrows while filling
  if (phase === 'FILLING') {
    const fx = geo.type === 'disc' ? M.x + M.w / 2 + (M.w / 2) * fillFrac : M.x + M.w * fillFrac;
    g.strokeStyle = '#ffd089'; g.lineWidth = 2; g.fillStyle = '#ffd089';
    [-22, 0, 22].forEach(dy => arrow(g, fx - 26, M.y + M.h / 2 + dy, fx - 6, M.y + M.h / 2 + dy));
    g.fillStyle = '#ffd089'; g.font = '600 10px Inter,sans-serif'; g.textAlign = 'center';
    g.fillText('MELT FRONT', fx + 2, M.y - 8);
  }

  // --- labels ---------------------------------------------------------
  g.fillStyle = C('--dim'); g.font = '600 11px Inter,sans-serif'; g.textAlign = 'left';
  g.fillText('MOULD', 6, M.y - wallT - open + 18);
  g.fillText('MOULD', 6, M.y + M.h + open + 19);
  g.textAlign = 'right';
  g.fillStyle = C('--amber'); g.font = '700 13px Inter,sans-serif';
  g.fillText(phase, w - 8, 22);
  g.fillStyle = C('--dim'); g.font = '11px Inter,sans-serif';
  g.fillText(`t = ${t.toFixed(2)} s   ·   mean part T = ${Tnow.toFixed(0)} °C`, w - 8, 38);

  // temperature key
  const kx = 58, ky = h - 24;
  for (let i = 0; i <= 60; i++) {
    g.fillStyle = tempColor(T_mould + (T_melt - T_mould) * i / 60, T_mould, T_melt);
    g.fillRect(kx + i * 2, ky, 2, 8);
  }
  g.fillStyle = C('--dim'); g.font = '10px Inter,sans-serif'; g.textAlign = 'left';
  g.fillText(`${T_mould.toFixed(0)}°C`, kx, ky + 19);
  g.textAlign = 'right'; g.fillText(`${T_melt.toFixed(0)}°C`, kx + 122, ky + 19);
  g.textAlign = 'left'; g.fillStyle = C('--schem') || '#8da0bd';
  g.fillText('schematic cross-section — not to scale', kx + 140, ky + 7);
}

function paintPart(g, M, fillFrac, Tnow, T_mould, T_melt, mat, res, phase, f) {
  const wpx = M.w * fillFrac;
  const x0 = res.geo.type === 'disc' ? M.x + M.w / 2 - wpx / 2 : M.x;
  if (wpx <= 0) return;
  g.fillStyle = tempColor(Tnow, T_mould, T_melt);
  g.fillRect(x0, M.y, wpx, M.h);

  // solidified skin: grows during cooling, drawn from both walls inwards
  let skinFrac = 0;
  if (phase === 'COOLING') skinFrac = 0.5 * Math.min(1, Math.sqrt(f));
  else if (phase === 'EJECTION') skinFrac = 0.5;
  else skinFrac = 0.06;
  const sk = M.h * skinFrac;
  if (sk > 0.5) {
    g.fillStyle = tempColor(T_mould + (Tnow - T_mould) * 0.25, T_mould, T_melt);
    g.fillRect(x0, M.y, wpx, sk);
    g.fillRect(x0, M.y + M.h - sk, wpx, sk);
    if (skinFrac > 0.1) {
      g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x0, M.y + sk); g.lineTo(x0 + wpx, M.y + sk);
      g.moveTo(x0, M.y + M.h - sk); g.lineTo(x0 + wpx, M.y + M.h - sk); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.55)'; g.font = '9px Inter,sans-serif'; g.textAlign = 'left';
      g.fillText('frozen skin', x0 + 6, M.y + sk - 4);
    }
  }
}

function arrow(g, x1, y1, x2, y2) {
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
  const a = Math.atan2(y2 - y1, x2 - x1);
  g.beginPath(); g.moveTo(x2, y2);
  g.lineTo(x2 - 7 * Math.cos(a - .4), y2 - 7 * Math.sin(a - .4));
  g.lineTo(x2 - 7 * Math.cos(a + .4), y2 - 7 * Math.sin(a + .4));
  g.closePath(); g.fill();
}
