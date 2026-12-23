/* charts.js - dependency-free 2D plotting on <canvas>. */
const CSSV = (n, f) => (getComputedStyle(document.documentElement).getPropertyValue(n) || f).trim();

export function fit(cv, hCss) {
  const dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth || 600;
  cv.style.height = hCss + 'px';
  cv.width = Math.round(w * dpr); cv.height = Math.round(hCss * dpr);
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { g, w, h: hCss };
}

function nice(x, up) {
  if (x === 0) return 0;
  const e = Math.floor(Math.log10(Math.abs(x))), f = Math.abs(x) / 10 ** e;
  const steps = [1, 2, 2.5, 5, 10];
  let s = steps.find(v => (up ? f <= v : f < v)) ?? 10;
  if (!up) s = [...steps].reverse().find(v => v <= f) ?? 1;
  return Math.sign(x) * s * 10 ** e;
}

export function plot(cv, opts) {
  const { g, w, h } = fit(cv, opts.height || 190);
  const pad = { l: 56, r: 14, t: 16, b: 34 };
  const txt = CSSV('--txt', '#e8eef7'), dim = CSSV('--dim', '#8da0bd'), line = CSSV('--line', '#243049');
  g.clearRect(0, 0, w, h);

  const series = opts.series.filter(s => s.pts && s.pts.length);
  if (!series.length) return;
  let x0 = opts.xmin ?? Math.min(...series.flatMap(s => s.pts.map(p => p[0])));
  let x1 = opts.xmax ?? Math.max(...series.flatMap(s => s.pts.map(p => p[0])));
  let y0 = opts.ymin ?? Math.min(0, ...series.flatMap(s => s.pts.map(p => p[1])));
  let y1 = opts.ymax ?? Math.max(...series.flatMap(s => s.pts.map(p => p[1])));
  if (x1 === x0) x1 = x0 + 1;
  if (y1 === y0) y1 = y0 + 1;
  y1 = nice(y1 * 1.08, true); if (y0 < 0) y0 = nice(y0 * 1.08, true);
  const X = v => pad.l + (v - x0) / (x1 - x0) * (w - pad.l - pad.r);
  const Y = v => h - pad.b - (v - y0) / (y1 - y0) * (h - pad.t - pad.b);

  // shaded phase bands
  (opts.bands || []).forEach(b => {
    g.fillStyle = b.color; g.fillRect(X(b.from), pad.t, X(b.to) - X(b.from), h - pad.t - pad.b);
    if (b.label) {
      g.fillStyle = dim; g.font = '600 10px Inter,sans-serif'; g.textAlign = 'center';
      g.fillText(b.label.toUpperCase(), (X(b.from) + X(b.to)) / 2, pad.t + 12);
    }
  });

  // grid + ticks
  g.strokeStyle = line; g.lineWidth = 1; g.font = '11px Inter,sans-serif'; g.fillStyle = dim;
  const ny = 4;
  for (let i = 0; i <= ny; i++) {
    const v = y0 + (y1 - y0) * i / ny, yy = Math.round(Y(v)) + .5;
    g.beginPath(); g.moveTo(pad.l, yy); g.lineTo(w - pad.r, yy); g.stroke();
    g.textAlign = 'right'; g.textBaseline = 'middle';
    g.fillText(fmt(v), pad.l - 7, yy);
  }
  const nx = 5;
  for (let i = 0; i <= nx; i++) {
    const v = x0 + (x1 - x0) * i / nx, xx = Math.round(X(v)) + .5;
    g.textAlign = 'center'; g.textBaseline = 'top';
    g.fillText(fmt(v), xx, h - pad.b + 7);
  }
  g.fillStyle = dim; g.textAlign = 'center';
  if (opts.xlabel) g.fillText(opts.xlabel, (pad.l + w - pad.r) / 2, h - 12);
  if (opts.ylabel) { g.save(); g.translate(13, (pad.t + h - pad.b) / 2); g.rotate(-Math.PI / 2); g.fillText(opts.ylabel, 0, 0); g.restore(); }

  // zero line
  if (y0 < 0 && y1 > 0) { g.strokeStyle = dim; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(pad.l, Y(0)); g.lineTo(w - pad.r, Y(0)); g.stroke(); g.setLineDash([]); }

  // series
  series.forEach(s => {
    g.strokeStyle = s.color; g.lineWidth = s.width || 2.2;
    if (s.dash) g.setLineDash(s.dash);
    g.beginPath();
    s.pts.forEach((p, i) => i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])));
    g.stroke(); g.setLineDash([]);
    if (s.fill) {
      g.lineTo(X(s.pts[s.pts.length - 1][0]), Y(Math.max(y0, 0)));
      g.lineTo(X(s.pts[0][0]), Y(Math.max(y0, 0))); g.closePath();
      g.fillStyle = s.fill; g.fill();
    }
  });

  // marker (playhead)
  if (opts.marker != null && opts.marker >= x0 && opts.marker <= x1) {
    const mx = X(opts.marker);
    g.strokeStyle = CSSV('--amber', '#ffb020'); g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(mx, pad.t); g.lineTo(mx, h - pad.b); g.stroke();
    if (opts.markerY != null) {
      g.fillStyle = CSSV('--amber', '#ffb020');
      g.beginPath(); g.arc(mx, Y(opts.markerY), 4, 0, 7); g.fill();
    }
  }
  // annotations
  (opts.notes || []).forEach(nte => {
    g.fillStyle = nte.color || txt; g.font = '600 11px Inter,sans-serif'; g.textAlign = nte.align || 'left';
    g.fillText(nte.text, X(nte.x) + (nte.dx || 0), Y(nte.y) + (nte.dy || 0));
  });
}

function fmt(v) {
  const a = Math.abs(v);
  if (a >= 1000) return v.toFixed(0);
  if (a >= 100) return v.toFixed(0);
  if (a >= 10) return v.toFixed(1);
  if (a >= 1) return v.toFixed(1);
  if (a === 0) return '0';
  return v.toFixed(2);
}

/* Radial gauge used for the virtual cavity-pressure sensor. */
export function gauge(cv, value, max, label, unit) {
  const { g, w, h } = fit(cv, 150);
  g.clearRect(0, 0, w, h);
  const cx = w / 2, cy = h * 0.82, r = Math.min(w / 2 - 12, h * 0.68);
  const a0 = Math.PI, a1 = 2 * Math.PI;
  g.lineWidth = 11; g.lineCap = 'round';
  g.strokeStyle = CSSV('--panel2', '#182033');
  g.beginPath(); g.arc(cx, cy, r, a0, a1); g.stroke();
  const frac = Math.max(0, Math.min(1, value / max));
  g.strokeStyle = frac > .85 ? CSSV('--red', '#ff6b6b') : frac > .65 ? CSSV('--amber', '#ffb020') : CSSV('--cyan', '#35d6e8');
  g.beginPath(); g.arc(cx, cy, r, a0, a0 + frac * Math.PI); g.stroke();
  g.fillStyle = CSSV('--txt', '#fff'); g.textAlign = 'center';
  g.font = '700 25px Inter,sans-serif'; g.fillText(value.toFixed(1), cx, cy - 8);
  g.font = '11px Inter,sans-serif'; g.fillStyle = CSSV('--dim', '#8da0bd');
  g.fillText(unit, cx, cy + 9);
  g.fillText(label, cx, cy + 26);
}
