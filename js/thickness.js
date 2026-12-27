/* thickness.js - the thickness test: one input, one timer, the outputs side by side.

   Choose how thick the part is, press Start, and the machine makes one shot. The clock is the
   machine's own, and every number comes from the same solver as the rest of the page. The last
   run stays in the table, so the next one is compared with it. */

const $ = id => document.getElementById(id), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mm = h => (h * 1000).toFixed(1) + ' mm';
const near = (a, b) => Math.abs(a / b - 1) < .005;
const STAGES = [['Close', 't_close', '#8a96a6'], ['Fill', 't_fill', '#ffb020'], ['Pack', 't_pack', '#ff9a70'], ['Cool', 't_rest', '#66d3ff'], ['Eject', 't_eject', '#7fe59a']];

/* the table: name, unit, decimals, value of the finished shot, value t seconds into the cycle, words for more and less */
const ROWS = [
  ['Filling pressure', 'MPa', 1, r => r.p_gate / 1e6, (r, t) => r.p_gate / 1e6 * clamp((t - r.t_close) / r.t_fill, 0, 1), 'higher', 'lower'],
  ['Cooling time', 's', 2, r => r.t_cool, (r, t) => clamp(t - r.t_close - r.t_fill, 0, r.t_cool), 'longer', 'shorter'],
  ['Cycle time', 's', 2, r => r.t_cycle, (r, t) => t, 'longer', 'shorter'],
  ['Parts per hour', '', 0, r => r.shotsPerHour, () => null, 'more', 'fewer'],
  ['Clamp force', 't', 1, r => r.F_clamp_t, (r, t) => { const f = (t - r.t_close) / r.t_fill; return f <= 0 ? 0 : f < 1 ? r.F_fill_t * f : r.F_clamp_t; }, 'higher', 'lower']
];
const says = r => r.limit === 'screw' ? 'holding + screw' : 'cooling';

function why(a, b) {
  if (near(a.geo.h, b.geo.h)) return [];
  const up = b.geo.h > a.geo.h, l = [];
  l.push('<b>Cooling:</b> heat crosses the wall, so time follows thickness squared.');
  l.push(`<b>Filling:</b> a ${up ? 'wider' : 'narrower'} gap needs ${up ? 'less' : 'more'} pressure to push the melt.`);
  if (near(a.F_clamp_t, b.F_clamp_t)) l.push(`<b>Clamp force:</b> the ${(b.p_hold / 1e6).toFixed(0)} MPa holding pressure sets it, not the thickness.`);
  else l.push('<b>Clamp force:</b> in the thin part, filling now needs more force than holding.');
  return l;
}

/* h: { setting(mm) -> result, get() -> mm, facts() -> text, begin() -> bool, stop(), clock() -> { t, shots, run }, warn(r) -> text, view(on), inside(), cut() -> bool } */
export function thicknessTest(h) {
  const runs = []; let on = false, live = null, shots0 = 0, last = '';
  $('tRows').innerHTML = ROWS.map(([n, u], i) => `<tr><th>${n}${u ? ` <i>${u}</i>` : ''}</th><td id="tA${i}"></td><td id="tB${i}"></td><td class="ch" id="tC${i}"></td></tr>`).join('') + '<tr class="by"><th>Cycle set by</th><td id="tAs"></td><td id="tBs"></td><td></td></tr>';
  const put = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };

  function choose(v) { if (live) return; h.setting(clamp(Math.round(v * 10) / 10, 1, 4)); draw(true); }
  function go() {
    if (live) return stop();
    const r = h.setting(h.get()); if (!h.begin()) return;
    if (runs.length > 1 || (runs.length && near(runs[runs.length - 1].geo.h, r.geo.h))) runs.splice(0, runs.length > 1 && !near(runs[1].geo.h, r.geo.h) ? 1 : runs.length);
    live = r; shots0 = h.clock().shots; draw(true);
  }
  function stop() { if (!live) return; live = null; h.stop(); draw(true); }

  function draw(force) {
    const c = h.clock(), now = live || h.setting(h.get()), t = live ? c.t : 0;
    if (live && c.shots > shots0) { runs.push(live); live = null; h.stop(); return draw(true); }
    /* which results stand in the two columns; what has not run yet is shown pale, as a forecast */
    const done = runs[runs.length - 1], fresh = live || !done || !near(done.geo.h, now.geo.h);
    const cols = fresh ? [...runs.slice(-1).map(r => [r, 'done']), [now, live ? 'live' : 'next']] : runs.slice(-2).map(r => [r, 'done']);
    const key = [cols.map(([r, k]) => r.t_cycle + k + r.geo.h).join(), live ? t.toFixed(2) : '', c.run].join('|'); if (!force && key === last) return; last = key;
    ['A', 'B'].forEach((L, j) => {
      const [r, k] = cols[j] || []; put('tH' + L, r ? mm(r.geo.h) : ''); $('tH' + L).className = k || '';
      ROWS.forEach(([, , d, end, at], i) => { const v = !r ? null : k === 'live' ? at(r, t) : end(r); put('t' + L + i, v === null ? (r ? '…' : '') : v.toFixed(d)); $('t' + L + i).className = k || ''; });
      put('t' + L + 's', !r ? '' : k === 'live' ? '…' : says(r)); $('t' + L + 's').className = k || '';
    });
    const both = cols.length > 1 && cols[1][1] === 'done', [a, b] = cols.map(x => x[0]);
    ROWS.forEach(([, , , end, , more, less], i) => { const q = both ? end(b) / end(a) : 1; put('tC' + i, !both ? '' : near(q, 1) ? 'same' : `${(q > 1 ? q : 1 / q).toFixed(1)}× ${q > 1 ? more : less}`); });
    const note = h.warn(now); $('tWhy').innerHTML = note ? `<p class="bad">${note}</p>` : both ? why(a, b).map(x => `<p>${x}</p>`).join('') : runs.length && !live && !fresh ? '<p>Now change the thickness and press Start again.</p>' : live ? '' : '<p>Pale numbers are the forecast. Press Start and watch them happen.</p>';
    const T = now.t_cycle, shown = live ? t : !fresh ? done.t_cycle : 0; put('tClock', shown.toFixed(2)); let s = 0;
    const st = STAGES.map(([n, k, col]) => { const x = [n, s, now[k], col]; s += now[k]; return x; }), cur = live ? st.find(x => t < x[1] + x[2]) || st[4] : null;
    put('tStage', cur ? { Close: 'Mould closing', Fill: 'Filling', Pack: 'Packing', Cool: now.limit === 'screw' && t - now.t_close - now.t_fill > now.t_cool ? 'Screw reloading' : 'Cooling', Eject: 'Ejection' }[cur[0]] + (c.run ? '' : ', paused') : !fresh ? 'One full cycle' : 'Ready'); $('tStage').style.color = cur ? cur[3] : '';
    $('tBar').innerHTML = st.map(([n, , d, col]) => `<span style="flex:${d.toFixed(3)};background:${col}">${d / T > .13 ? n : ''}</span>`).join('') + `<i style="left:${(shown / T * 100).toFixed(2)}%"></i>`;
    put('tVal', mm(now.geo.h)); $('tRange').value = now.geo.h * 1000; for (const id of ['tRange', 'tMinus', 'tPlus', 'tThin', 'tThick']) $(id).disabled = !!live;
    $('tThin').classList.toggle('on', near(now.geo.h, .0015)); $('tThick').classList.toggle('on', near(now.geo.h, .003));
    put('tGo', live ? 'Stop' : 'Start'); $('tGo').classList.toggle('red', !!live); put('tSame', 'Kept the same: ' + h.facts()); $('tInside').classList.toggle('on', h.cut());
  }

  $('tRange').oninput = () => choose(+$('tRange').value); $('tRange').onchange = () => $('tRange').blur();
  $('tMinus').onclick = () => choose(h.get() - .1); $('tPlus').onclick = () => choose(h.get() + .1); $('tThin').onclick = () => choose(1.5); $('tThick').onclick = () => choose(3);
  $('tGo').onclick = go; $('tInside').onclick = () => { h.inside(); draw(true); }; $('tClear').onclick = () => { if (live) stop(); runs.length = 0; draw(true); };
  $('test').querySelectorAll('button').forEach(b => b.addEventListener('click', () => b.blur()));
  const api = {
    get on() { return on; }, get live() { return !!live; }, runs, go, choose, tick: () => on && draw(false),
    open() { on = true; document.body.classList.add('test'); $('test').classList.add('on'); h.view(true); draw(true); },
    /* keep = something else has already taken over the camera */
    close(keep) { if (!on) return; on = false; live = null; document.body.classList.remove('test'); $('test').classList.remove('on'); if (!keep) h.view(false); }
  };
  $('testBtn').onclick = () => on ? api.close() : api.open(); $('tClose').onclick = () => api.close();
  return api;
}
