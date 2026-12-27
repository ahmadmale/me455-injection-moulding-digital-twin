/* app.js - UI wiring for the ME455 injection-moulding digital twin. */
import { eq } from './equations.js';
import * as P from './physics.js';
import { plot, gauge, fit } from './charts.js';
import { drawMould, makeCamera, attachOrbit, narration, stage, PARTS, PART_BY_ID, hitTest,
         settle, focus, home, partAnchor } from './animation.js';
import { loadPlates, drawPhotoStage, pickPhoto } from './photostage.js';

const $ = id => document.getElementById(id);
const C = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
let DB, MAT, caseA = null, caseB = null, playing = true, tNow = 0, lastFrame = 0, lastSlow = 0;
const BG = new Image(); BG.src = 'assets/hall.jpg';
let MODE = 'photo';                     // 'photo' = the machine plates, '3d' = the built model
const VIEW = { xray: 0, explode: 0, hover: null, selected: null };
const PLATES = loadPlates(() => render());
const CAM = makeCamera();

const PRESETS = {
  'Thin-wall lid (PP)':      { mat:'PP',   cav:'disc',  R:60, h:1.2, Tm:245, Tw:30, tf:0.6, ph:45, tp:1,  ncav:4, ton:250 },
  'Thick plate (PP)':        { mat:'PP',   cav:'strip', L:150, W:80, h:4.0, Tm:230, Tw:40, tf:2.0, ph:30, tp:6, ncav:1, ton:150 },
  'PS housing':              { mat:'PS',   cav:'strip', L:120, W:60, h:2.0, Tm:220, Tw:45, tf:1.0, ph:40, tp:4, ncav:2, ton:200 },
  'PE-HD container':         { mat:'PE-HD',cav:'disc',  R:70, h:2.5, Tm:240, Tw:25, tf:1.2, ph:50, tp:2, ncav:2, ton:250 },
  'PVC (narrow window)':     { mat:'PVC',  cav:'strip', L:100, W:50, h:2.0, Tm:195, Tw:40, tf:1.5, ph:50, tp:5, ncav:1, ton:200 },
  'Short-shot risk':         { mat:'PS',   cav:'strip', L:200, W:60, h:0.8, Tm:185, Tw:20, tf:0.3, ph:20, tp:2, ncav:1, ton:150 }
};

document.querySelectorAll('[data-eq]').forEach(e => { e.innerHTML = eq(e.dataset.eq, +e.dataset.px || 17); });
init();

async function init() {
  DB = await (await fetch('data/materials.json')).json();
  const sel = $('mat');
  Object.entries(DB.materials).forEach(([k, v]) => sel.add(new Option(v.name, k)));
  sel.value = 'PP';

  $('presets').innerHTML = Object.keys(PRESETS).map(k => `<button data-p="${k}">${k}</button>`).join('');
  $('presets').onclick = e => { const k = e.target.dataset.p; if (k) applyPreset(PRESETS[k]); };

  ['mat','cav','L','W','R','h','ncav','Tm','Tw','tf','ph','tp','tc','te','ton','pl','cf']
    .forEach(id => { $(id).addEventListener('input', () => { if (id==='cav') toggleGeo(); render(); }); });

  $('play').onclick = () => { playing = !playing; $('play').classList.toggle('on', playing);
    $('play').textContent = playing ? '▶ Play cycle' : '❚❚ Paused'; };
  $('scrub').addEventListener('input', () => { playing = false; $('play').classList.remove('on');
    $('play').textContent = '❚❚ Paused'; tNow = (+$('scrub').value/1000) * totalTime(solveNow()); render(); });

  const R = solveNow();
  $('toFill').onclick = () => jump(r => r.t_fill * 0.45);
  $('toPack').onclick = () => jump(r => r.t_fill);
  $('toCool').onclick = () => jump(r => r.t_fill + r.t_pack);
  $('toEnd').onclick  = () => jump(r => r.t_fill + r.t_set);

  $('saveA').onclick = () => { caseA = snapshot(); render(); };
  $('saveB').onclick = () => { caseB = snapshot(); render(); };
  $('clearAB').onclick = () => { caseA = caseB = null; render(); };

  $('tglCtl').onclick = () => $('ctl').classList.toggle('open');
  $('mode').onclick = () => setMode(MODE === 'photo' ? '3d' : 'photo');
  $('xray').addEventListener('input', () => { VIEW.xray = +$('xray').value; drawScene(); });
  $('expl').addEventListener('input', () => { VIEW.explode = +$('expl').value; drawScene(); });
  $('partsBtn').onclick = () => select(VIEW.selected || 'mould-cav');
  $('inspClose').onclick = () => select(null);
  $('resetCam').onclick = () => { home(CAM); select(null); };
  wireInspect($('mould'));
  BG.onload = () => render();
  attachOrbit($('mould'), CAM, () => { if (MODE === '3d') drawScene(); }, () => MODE === '3d');
  window.addEventListener('resize', render);
  toggleGeo(); setMode(MODE);
  requestAnimationFrame(loop);
}

function setMode(m) {
  MODE = m;
  $('mode').textContent = MODE === 'photo' ? '◳ Schematic 3-D' : '▣ Back to the machine';
  $('mould').style.cursor = MODE === '3d' ? 'grab' : 'default';
  const only3d = MODE !== '3d';
  $('xray').disabled = $('expl').disabled = only3d;
  $('tools').classList.toggle('flat', only3d);
  $('resetCam').disabled = only3d;
  $('toolHint').textContent = only3d
    ? 'hover the machine and click any part to inspect it · X-ray, explode and free look need the 3-D view'
    : 'drag to look round · right-drag to pan · wheel to zoom · W A S D · click any part to inspect it';
  VIEW.hover = null;
  render();
}

/* ---------------- part inspection ---------------- */
function wireInspect(cv) {
  let dx = 0, dy = 0, downAt = null;
  const at = e => {
    const r = cv.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const probe = (x, y) => {
    const tag = MODE === '3d' ? hitTest(x, y) : pickPhoto(x, y);
    return tag && PART_BY_ID[tag] ? tag : null;
  };
  cv.addEventListener('mousemove', e => {
    if (downAt) { dx = Math.abs(e.clientX - downAt[0]); dy = Math.abs(e.clientY - downAt[1]); return; }
    const [x, y] = at(e);
    const known = probe(x, y);
    cv.style.cursor = known ? 'pointer' : (MODE === '3d' ? 'grab' : 'default');
    if (known !== VIEW.hover) {
      VIEW.hover = known;
      $('hoverTip').textContent = known ? PART_BY_ID[known].name : '';
      if (!playing) drawScene();
    }
  });
  cv.addEventListener('mouseleave', () => {
    if (VIEW.hover) { VIEW.hover = null; $('hoverTip').textContent = ''; if (!playing) drawScene(); }
  });
  cv.addEventListener('mousedown', e => { downAt = [e.clientX, e.clientY]; dx = dy = 0; });
  window.addEventListener('mouseup', e => {
    if (!downAt) return;
    const moved = dx > 4 || dy > 4;
    downAt = null;
    if (moved) return;
    const [x, y] = at(e);
    if (x < 0 || y < 0 || x > cv.clientWidth || y > cv.clientHeight) return;
    const tag = probe(x, y);
    if (tag) select(tag);
  });
}

function select(id) {
  VIEW.selected = id;
  const panel = $('insp');
  if (!id) { panel.hidden = true; drawScene(); return; }
  if (MODE === '3d') {
    const a = partAnchor(id);
    if (a) focus(CAM, a, Math.max(CAM.min, Math.min(760, CAM.t.dist)));
  }
  panel.hidden = false;
  renderInspector(solveNow());
  drawScene();
}

function renderInspector(r) {
  const p = PART_BY_ID[VIEW.selected];
  if (!p) return;
  $('insp3d').href = 'index.html#part=' + p.id;
  $('inspGroup').textContent = p.group;
  $('inspTitle').textContent = p.name;
  $('inspWhat').textContent = p.what;
  const figs = p.fig(r) || [];
  $('inspFigs').innerHTML = figs.map(([k, v]) =>
    `<div class="fg"><span>${k}</span><b>${v}</b></div>`).join('');

  const groups = [];
  for (const q of PARTS) {
    let g = groups.find(x => x[0] === q.group);
    if (!g) { g = [q.group, []]; groups.push(g); }
    g[1].push(q);
  }
  $('inspList').innerHTML = groups.map(([name, items]) =>
    `<div class="gh">${name}</div>` + items.map(q =>
      `<button data-id="${q.id}" class="${q.id === p.id ? 'sel' : ''}">${q.name}</button>`).join('')
  ).join('');
  $('inspList').onclick = e => { const id = e.target.dataset.id; if (id) select(id); };
}

function jump(fn) { playing = false; $('play').classList.remove('on'); $('play').textContent = '❚❚ Paused';
  tNow = fn(solveNow()); render(); }

function toggleGeo() {
  const d = $('cav').value === 'disc';
  $('discGeo').style.display = d ? '' : 'none';
  $('stripGeo').style.display = d ? 'none' : '';
}

function inputs() {
  const key = $('mat').value;
  MAT = DB.materials[key];
  const type = $('cav').value;
  const geo = type === 'disc'
    ? { type, R: +$('R').value / 1000, h: +$('h').value / 1000 }
    : { type, L: +$('L').value / 1000, W: +$('W').value / 1000, h: +$('h').value / 1000 };
  return {
    key, mat: MAT, geo,
    T_melt: +$('Tm').value, T_mould: +$('Tw').value,
    t_fill: +$('tf').value, p_hold: +$('ph').value * 1e6, t_pack: +$('tp').value,
    t_close: +$('tc').value, t_eject: +$('te').value,
    n_cav: Math.max(1, +$('ncav').value), Cf: +$('cf').value,
    machine: { tonnage: +$('ton').value, plast: +$('pl').value * 1e-6 }
  };
}
const solveNow = () => P.solve(inputs());
const totalTime = r => r.t_fill + r.t_set + r.t_eject;

function applyPreset(p) {
  $('mat').value = p.mat; $('cav').value = p.cav; toggleGeo();
  if (p.L) $('L').value = p.L; if (p.W) $('W').value = p.W; if (p.R) $('R').value = p.R;
  $('h').value = p.h; $('Tm').value = p.Tm; $('Tw').value = p.Tw; $('tf').value = p.tf;
  $('ph').value = p.ph; $('tp').value = p.tp; $('ncav').value = p.ncav; $('ton').value = p.ton;
  tNow = 0; render();
}

function snapshot() {
  const r = solveNow();
  return { label: `${r.key}, wall ${(r.geo.h*1000).toFixed(1)} mm, melt ${r.T_melt} °C, mould ${r.T_mould} °C, filling ${r.t_fill} s, holding ${(r.p_hold/1e6).toFixed(0)} MPa for ${r.t_pack} s`, r };
}

function loop(ts) {
  const moving = MODE === '3d' ? settle(CAM) : false;
  if (moving && !playing) drawScene();
  if (playing) {
    const r = solveNow(), T = totalTime(r);
    const dt = lastFrame ? (ts - lastFrame) / 1000 : 0;
    tNow = (tNow + dt * (T / 7)) % T;              // one cycle animates in ~7 s
    drawScene();                                   // the 3-D view, every frame
    if (ts - lastSlow > 110) { lastSlow = ts; renderSlow(); }   // charts, less often
  }
  lastFrame = ts;
  requestAnimationFrame(loop);
}

/** Just the machine and the things that must track it frame by frame. */
function insets() {
  const vis = el => el && el.offsetParent !== null ? el.getBoundingClientRect() : null;
  const c = vis($('ctl'));
  const ip = $('insp');
  const rp = (ip && !ip.hidden && ip.offsetParent !== null) ? ip : document.querySelector('.hud.read');
  const rr = rp && rp.offsetParent !== null ? rp.getBoundingClientRect() : null;
  const bar = document.querySelector('.hud.bar');
  const bb = bar ? bar.getBoundingClientRect() : null;
  const stage = $('stage').getBoundingClientRect();
  return {
    left:  c  ? c.right - stage.left + 10 : 0,
    right: rr ? stage.right - rr.left + 10 : 0,
    top:   54,
    bottom: bb ? stage.bottom - bb.top + 10 : 0
  };
}

function drawScene() {
  const r = solveNow();
  if (MODE === 'photo') drawPhotoStage($('mould'), r, tNow, stage(r, tNow), PLATES, insets(), VIEW);
  else                  drawMould($('mould'), r, tNow, CAM, BG, insets(), VIEW);
  const [lead, body] = narration(r, tNow);
  $('narr').innerHTML = `<span class="lead">${lead}</span>${body}`;
  $('scrub').value = Math.round(1000 * tNow / totalTime(r));
}

/** Charts and tiles - correct, but they do not need 60 fps. */
function renderSlow() {
  const r = solveNow();
  if (VIEW.selected) renderInspector(r);
  renderTiles(r);
  renderPressure(r);
  renderTemp(r);
}

/* ------------------------------------------------------------------ */
function render() {
  if (!DB) return;                      // a picture can finish loading before the material data
  const r = solveNow();
  const T = totalTime(r);
  tNow = Math.min(tNow, T);
  $('hV').textContent = (+$('h').value).toFixed(2) + ' mm';
  $('TmV').textContent = $('Tm').value + ' °C';
  $('TwV').textContent = $('Tw').value + ' °C';
  $('tfV').textContent = (+$('tf').value).toFixed(2) + ' s';
  $('phV').textContent = $('ph').value + ' MPa';
  $('tpV').textContent = (+$('tp').value).toFixed(1) + ' s';
  $('tonV').textContent = $('ton').value + ' t'; $('plV').textContent = $('pl').value + ' cm³/s';
  $('cfV').textContent = (+$('cf').value).toFixed(2);
  $('scrub').value = Math.round(1000 * tNow / T);
  $('matNote').innerHTML = `Power law m₀ = ${r.mat.m0.toLocaleString('en')} Pa·sⁿ, n = ${r.mat.n},
    a=${r.mat.a} 1/K, T₀=${r.mat.T0} °C · α=${r.mat.alpha.toExponential(1)} m²/s ·
    no-flow ${r.mat.T_nf} °C · demould ${r.mat.T_eject} °C`;

  renderTiles(r);
  if (MODE === 'photo') drawPhotoStage($('mould'), r, tNow, stage(r, tNow), PLATES, insets(), VIEW);
  else                  drawMould($('mould'), r, tNow, CAM, BG, insets(), VIEW);
  const [lead, body] = narration(r, tNow);
  $('narr').innerHTML = `<span class="lead">${lead}</span>${body}`;
  renderPhaseBar(r);
  renderPressure(r);
  renderTemp(r);
  renderFlow(r);
  renderStress(r);
  renderFlags(r);
  renderCompare(r);
  renderAssumptions(r);
}

function tile(k, v, u, cls, badge) {
  return `<div class="tile ${cls||''}"><span class="badge ${badge||'b-calc'}">${badge==='b-schem'?'schematic':'calculated'}</span>
    <div class="k">${k}</div><div class="v">${v}<span class="u">${u||''}</span></div></div>`;
}
function renderTiles(r) {
  const pNow = traceAt(r, tNow);
  $('tiles').innerHTML =
    tile('Cavity pressure (live)', (pNow/1e6).toFixed(1), 'MPa', 'sensor') +
    tile('Polymer temperature (live)', tempAt(r, tNow).toFixed(0), '°C', 'sensor') +
    tile('Peak filling pressure', (r.p_gate/1e6).toFixed(1), 'MPa') +
    tile('Filling time', r.t_fill.toFixed(2), 's') +
    tile('Clamp force', r.F_clamp_t.toFixed(1), 't') +
    tile('Cooling time', r.coolingValid ? r.t_cool.toFixed(2) : '—', 's') +
    tile('Cycle time', r.t_cycle.toFixed(2), 's') +
    tile('Output', r.shotsPerHour.toFixed(0), 'parts/h') +
    tile('Shot volume', (r.V_shot*1e6).toFixed(1), 'cm³') +
    tile('Wall shear rate', r.gammadot_w.toFixed(0), '1/s') +
    tile('Melt viscosity', r.eta.toFixed(0), 'Pa·s') +
    tile('Linear shrinkage', (r.S_l*100).toFixed(2), '%');
}

/* mean temperature of the plastic now: melt temperature while filling, then the cooling solution */
const tempAt = (r, t) => t <= r.t_fill ? r.T_melt : r.meanTempAt(Math.min(t - r.t_fill, r.t_set));
function traceAt(r, t) {
  const pts = r.trace.pts;
  if (t >= r.trace.t_end) return 0;
  const i = Math.min(pts.length - 1, Math.max(0, Math.round(t / r.trace.t_end * (pts.length - 1))));
  return pts[i].p;
}

function renderPhaseBar(r) {
  const T = totalTime(r);
  const seg = [['Filling', r.t_fill, '#ffb020'], ['Packing', r.t_pack, '#ff7a59'],
               ['Cooling, gate frozen', r.t_rest, '#35d6e8'], ['Ejection', r.t_eject, '#5be07a']];
  $('phasebar').innerHTML = seg.map(([n, d, c]) =>
    `<div title="${n} ${d.toFixed(2)} s" style="width:${100*d/T}%;background:${c}"></div>`).join('');
}

function renderPressure(r) {
  const s = [{ pts: r.trace.pts.map(p => [p.t, p.p/1e6]), color: C('--amber'), width: 2.4,
               fill: 'rgba(255,176,32,.10)' }];
  if (caseA) s.push({ pts: caseA.r.trace.pts.map(p => [p.t, p.p/1e6]), color: C('--cyan'), width: 1.6, dash: [5,4] });
  if (caseB) s.push({ pts: caseB.r.trace.pts.map(p => [p.t, p.p/1e6]), color: C('--violet'), width: 1.6, dash: [5,4] });
  plot($('chP'), {
    height: 210, series: s, xlabel: 'time (s)', ylabel: 'cavity pressure (MPa)',
    marker: tNow, markerY: traceAt(r, tNow)/1e6,
    bands: [
      { from: 0, to: r.t_fill, color: 'rgba(255,176,32,.09)', label: 'fill' },
      { from: r.t_fill, to: r.t_fill + r.t_pack, color: 'rgba(255,122,89,.09)', label: 'pack' },
      { from: r.t_fill + r.t_pack, to: r.trace.t_end, color: 'rgba(53,214,232,.07)', label: 'cool' }
    ]
  });
}

function renderTemp(r) {
  const T = r.t_cool * 1.15 || 1;
  const pts = []; for (let i = 0; i <= 120; i++) { const t = T*i/120; pts.push([t, r.meanTempAt(t)]); }
  const s = [{ pts, color: C('--cyan'), width: 2.4, fill: 'rgba(53,214,232,.09)' }];
  plot($('chT'), {
    height: 210, series: s, xlabel: 'time since the end of filling (s)', ylabel: 'mean part T (°C)',
    ymin: r.T_mould - 5,
    notes: [{ text: `demould ${r.T_eject} °C`, x: T*0.52, y: r.T_eject + 6, color: C('--amber') },
            { text: `cooling time ${r.t_cool.toFixed(2)} s`, x: 0, y: r.T_melt*0.92, color: C('--dim'), dx: 6 }],
    marker: Math.max(0, tNow - r.t_fill)
  });
}

function renderFlow(r) {
  const n = 80, Lp = r.flowLength, pts = [];
  for (let i = 0; i <= n; i++) {
    const x = Lp * i / n;
    pts.push([x*1000, Math.max(0, r.pressureAlongFlow(r.geo.type === 'disc' ? Math.max(x, Lp*0.02) : x))/1e6]);
  }
  if (r.geo.type === 'disc') pts.reverse();
  plot($('chX'), { height: 190, series: [{ pts, color: C('--green'), width: 2.4, fill: 'rgba(91,224,122,.10)' }],
    xlabel: r.geo.type === 'disc' ? 'radius from gate (mm)' : 'distance from gate (mm)',
    ylabel: 'melt pressure (MPa)' });
}

function renderStress(r) {
  const s = r.residual, n = 60, pts = [];
  for (let i = 0; i <= n; i++) { const z = -s.s + 2*s.s*i/n; pts.push([z*1000, s.sigma(z)/1e6]); }
  plot($('chS'), { height: 190, series: [{ pts, color: C('--red'), width: 2.4 }],
    xlabel: 'position through wall z (mm)', ylabel: 'σ (MPa)',
    notes: [{ text: `surface ${(s.surface/1e6).toFixed(1)} MPa`, x: -s.s*1000, y: s.surface/1e6, dx: 4, dy: -8, color: C('--dim') },
            { text: `core +${(s.core/1e6).toFixed(1)} MPa`, x: 0, y: s.core/1e6, dy: -9, align: 'center', color: C('--dim') }] });
}

function renderFlags(r) {
  $('flags').innerHTML = r.flags.map(f => `<li class="${f.level}">${f.msg}</li>`).join('');
}

function renderCompare(r) {
  const panel = $('cmpPanel');
  if (!caseA && !caseB) { panel.style.display = 'none'; return; }
  panel.style.display = '';
  const rows = [
    ['Peak filling pressure (MPa)', x => (x.p_gate/1e6).toFixed(1)],
    ['Clamp force (t)',             x => x.F_clamp_t.toFixed(1)],
    ['Wall shear rate (1/s)',       x => x.gammadot_w.toFixed(0)],
    ['Melt viscosity (Pa·s)',       x => x.eta.toFixed(0)],
    ['Cooling time (s)',            x => x.t_cool.toFixed(2)],
    ['Holding + screw recovery (s)', x => (x.t_pack + x.t_rec).toFixed(2)],
    ['Cycle set by',                x => x.limit === 'cooling' ? 'cooling' : 'hold + screw'],
    ['Cycle time (s)',              x => x.t_cycle.toFixed(2)],
    ['Output (parts/h)',            x => x.shotsPerHour.toFixed(0)],
    ['Linear shrinkage (%)',        x => (x.S_l*100).toFixed(2)],
    ['Surface residual stress (MPa)', x => (x.residual.surface/1e6).toFixed(1)]
  ];
  const cols = [['Current', r], caseA && ['Case A', caseA.r], caseB && ['Case B', caseB.r]].filter(Boolean);
  $('cmp').innerHTML =
    `<tr><th>Quantity</th>${cols.map(c => `<th>${c[0]}</th>`).join('')}</tr>` +
    rows.map(([lab, fn]) => `<tr><td>${lab}</td>${cols.map((c,i) =>
      `<td class="${i?'':'d'}">${fn(c[1])}</td>`).join('')}</tr>`).join('');
  $('cmpNote').innerHTML = [caseA && `<b>Case A:</b> ${caseA.label}`, caseB && `<b>Case B:</b> ${caseB.label}`]
    .filter(Boolean).join('<br>');
}

const block = (...k) => `<div class="eq">${k.map(q => eq(q, 19)).join('')}</div>`;
function renderAssumptions(r) {
  const g = r.geo.type === 'disc' ? block('discRate', 'discP', 'discF') : block('stripRate', 'stripDp', 'stripF');
  $('assume').innerHTML = `
    <b>What the twin calculates</b> — filling pressure, wall shear rate, viscosity, clamp force,
    cooling time, cycle time, output, shrinkage and frozen-in residual stress. These are marked
    <span style="color:var(--calc)">calculated</span>. The mould cross-section and the shape of the
    packing-pressure decay are <span style="color:var(--schem)">schematic</span>.
    <h4>Melt and filling</h4>${block('visc', 'heff')}${g}
    <h4>Clamp force and cycle</h4>${block('clamp')}${block('cycle', 'screw')}
    <h4>Cooling</h4>${block('cool', 'mean')}
    <h4>Shrinkage and residual stress</h4>${block('shrinkV', 'shrinkL')}${block('stress')}
    <b>Assumptions</b>
    <ul style="margin:6px 0 0 0;padding-left:18px">
      <li>Isothermal power-law flow in a thin channel; inertia and elasticity neglected.</li>
      <li>The solidified skin is handled only through the effective channel: now a skin of ${(r.s_f*1000).toFixed(2)} mm
          on each side leaves ${(r.h_eff*1000).toFixed(2)} mm open.</li>
      <li>During holding the mean cavity pressure is taken as the holding pressure, with no loss along the part.</li>
      <li>Holding and screw recovery run inside the cooling time, which starts at the end of filling.</li>
      <li>Cooling is one-dimensional through the wall, with constant α and a constant mould-wall temperature.</li>
      <li>Shrinkage uses a linearised two-branch specific-volume curve with a constant compressibility,
          not a Tait PvT fit; it is an indication of trend, not a dimensional prediction.</li>
      <li>Residual stress assumes a fully constrained parabolic temperature profile and elastic response.</li>
      <li>No runner system, no fountain-flow or fibre-orientation effects, no mould deflection, single material.</li>
    </ul>
    <b>What they do to the results</b> — the filling pressure is the least certain number: it depends strongly on the
    skin coefficient, and with no skin it is the plain isothermal value, which is on the low side. A mould wall that warms up
    makes real cooling slower. Pressure lost along the part would lower the clamp force and raise the shrinkage.<br>
    <b>Limitations</b> — the model cannot predict weld lines, air traps, sink marks or warpage direction.
    It is an educational process-monitoring aid, not a replacement for a full 3-D filling simulation.`;
}
