/* thickness.js - the mould trial: how thick, how many, and how long it takes.

   Choose the thickness of the part and the number of parts, press Start, and the machine makes
   the order in real time: one second on the timer is one second on your watch. The timer is the
   machine's own clock, and every number comes from the same solver as the rest of the page. The
   last order stays in the table, so the next one is compared with it. The same trial is shown in
   two places: the TRIAL page of the machine's own touchscreen, and the large panel (T). */

const $ = id => document.getElementById(id), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mm = h => (h * 1000).toFixed(1) + ' mm', many = n => n + (n === 1 ? ' part' : ' parts');
const near = (a, b) => Math.abs(a / b - 1) < .005;
const STAGES = [['Close', 't_close', '#8a96a6'], ['Fill', 't_fill', '#ffb020'], ['Pack', 't_pack', '#ff9a70'], ['Cool', 't_rest', '#66d3ff'], ['Eject', 't_eject', '#7fe59a']];
const MAX = 1000;

/* an order: the solved case, the shots, and the parts they make. Every shot fills all cavities at once,
   so the smallest order is one shot and any other number is rounded up to whole shots. */
const whole = (n, k) => Math.ceil(n / k) * k, order = (r, n) => ({ r, n: whole(n, r.n_cav), shots: Math.ceil(n / r.n_cav), h: r.geo.h });
const total = o => o.shots * o.r.t_cycle, same = (a, b) => near(a.h, b.h) && a.n === b.n;

/* the table: name, unit, decimals, value when finished, value t seconds into the first shot, words for more and less */
const ROWS = [
  ['Filling pressure', 'MPa', 1, r => r.p_gate / 1e6, (r, t) => r.p_gate / 1e6 * clamp((t - r.t_close) / r.t_fill, 0, 1), 'higher', 'lower'],
  ['Clamp force', 't', 1, r => r.F_clamp_t, (r, t) => { const f = (t - r.t_close) / r.t_fill; return f <= 0 ? 0 : f < 1 ? r.F_fill_t * f : r.F_clamp_t; }, 'higher', 'lower'],
  ['Cooling time', 's', 2, r => r.t_cool, (r, t) => clamp(t - r.t_close - r.t_fill, 0, r.t_cool), 'longer', 'shorter'],
  ['Cycle time', 's', 2, r => r.t_cycle, (r, t) => t, 'longer', 'shorter'],
  ['Parts per hour', '', 0, r => r.shotsPerHour, () => null, 'more', 'fewer'],
  ['Total time', 's', 2, (r, o) => total(o), null, 'longer', 'shorter']
];
const says = r => r.limit === 'screw' ? 'holding + screw' : 'cooling';

function why(a, b) {
  const l = [];
  if (!near(a.h, b.h)) {
    const up = b.h > a.h;
    l.push('<b>Cooling:</b> heat crosses the wall, so time follows thickness squared.');
    l.push(`<b>Filling:</b> a ${up ? 'wider' : 'narrower'} gap needs ${up ? 'less' : 'more'} pressure to push the melt.`);
    l.push(near(a.r.F_clamp_t, b.r.F_clamp_t) ? `<b>Clamp force:</b> the ${(b.r.p_hold / 1e6).toFixed(0)} MPa holding pressure sets it, not the thickness.` : '<b>Clamp force:</b> in the thin part, filling now needs more force than holding.');
  }
  if (a.n !== b.n) l.push(`<b>Order:</b> ${b.shots} ${b.shots === 1 ? 'shot' : 'shots'} of ${b.r.t_cycle.toFixed(2)} s, against ${a.shots} of ${a.r.t_cycle.toFixed(2)} s.`);
  return l;
}

/* h: { setting(mm) -> result, get() -> mm, facts() -> text, rest() -> the other settings as a key, mine() -> may the trial go on,
        begin(shots) -> bool, stop(), clock() -> { t, shots, run, out }, warn(r) -> text, view(on), leave(), inside(), cut() -> bool } */
export function thicknessTest(h) {
  let runs = [], on = false, live = null, shots0 = 0, last = '', want = 0, rest = '', vm = null, mode = 'cool';   /* what the big timer shows: 'cool' or 'total' */
  $('tRows').innerHTML = ROWS.map(([n, u], i) => `<tr${i === 5 ? ' class="ord"' : ''}><th>${n}${u ? ` <i>${u}</i>` : ''}</th><td id="tA${i}"></td><td id="tB${i}"></td><td class="ch" id="tC${i}"></td></tr>`).join('') + '<tr class="by"><th>Cycle set by</th><td id="tAs"></td><td id="tBs"></td><td></td></tr>';
  const put = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
  const plan = () => { const r = h.setting(h.get()); return order(r, want || r.n_cav); };

  function choose(v) { if (live) return; h.setting(clamp(Math.round(v * 10) / 10, 1, 4)); update(true); }
  function amount(n) { if (live) return; want = Number.isFinite(n) ? clamp(Math.round(n), 1, MAX) : 0; update(true); }
  const step = d => { const o = plan(), k = o.r.n_cav; amount(Math.max(k, o.n + d * k)); };
  function go() {
    if (live) return stop();
    const o = plan(); if (!h.begin(o.shots)) return;
    if (runs.length && same(runs[runs.length - 1], o)) runs.pop(); runs = runs.slice(-1);
    live = o; shots0 = h.clock().shots; update(true);
  }
  function stop() { if (!live) return; live = null; h.stop(); update(true); }
  function clear() { if (live) stop(); runs = []; update(true); }

  function show(m) { mode = m; update(true); }

  /* everything there is to show, as text: the panel and the touchscreen only draw it */
  function model() {
    const c = h.clock(), done = live ? c.shots - shots0 : 0, now = live || plan(), t = live ? c.t : 0, r0 = now.r;
    /* which results stand in the two columns; what has not run yet is shown pale, as a forecast */
    const prev = runs[runs.length - 1], fresh = live || !prev || !same(prev, now), first = live && !done;
    const cols = fresh ? [...runs.slice(-1).map(o => [o, 'done']), [now, live ? 'live' : 'next']] : runs.slice(-2).map(o => [o, 'done']);
    const time = live ? done * r0.t_cycle + t : fresh ? 0 : total(prev), both = cols.length > 1 && cols[1][1] === 'done', [a, b] = cols.map(x => x[0]);
    const cell = ([o, k], [, , d, end, at]) => { const v = k === 'live' && !at ? time : k === 'live' && first ? at(o.r, t) : end(o.r, o); return v === null ? '…' : v.toFixed(d); };
    let s = 0; const seg = STAGES.map(([n, k, col]) => { const x = { n, from: s, d: r0[k], col, share: r0[k] / r0.t_cycle }; s += r0[k]; return x; }), cur = live ? seg.find(x => t < x.from + x.d) || seg[4] : null;
    return {
      live: !!live, picks: [whole(10, r0.n_cav), whole(50, r0.n_cav)], h: now.h, mm: mm(now.h), n: now.n, bad: h.warn(r0), both, seg, mark: live ? t / r0.t_cycle : fresh ? 0 : 1, facts: 'Kept the same: ' + h.facts(),
      mode, clock: (x => x.toFixed(x < 100 ? 2 : 1))(mode === 'total' ? time : live ? clamp(t - r0.t_close - r0.t_fill, 0, r0.t_cool) : fresh ? 0 : r0.t_cool), time: time.toFixed(time < 100 ? 2 : 1), made: live ? Math.min(now.n, (done + (c.out ? 1 : 0)) * r0.n_cav) : fresh ? 0 : now.n, of: 'of ' + many(now.n), color: cur ? cur.col : '',
      stage: cur ? { Close: 'Mould closing', Fill: 'Filling', Pack: 'Packing', Cool: r0.limit === 'screw' && t - r0.t_close - r0.t_fill > r0.t_cool ? 'Screw reloading' : 'Cooling', Eject: 'Ejection' }[cur.n] + (c.run ? now.shots > 1 ? `, shot ${done + 1}/${now.shots}` : '' : ', paused') : fresh ? `${now.shots} ${now.shots === 1 ? 'shot' : 'shots'} × ${many(r0.n_cav)}` : mode === 'cool' ? 'Cooling, each shot' : time >= 60 ? `Finished: ${Math.floor(time / 60)} min ${Math.round(time % 60)} s` : 'Order finished',
      cols: cols.map(([o, k]) => ({ mm: mm(o.h), parts: many(o.n), k, by: k === 'live' && first ? '…' : says(o.r) })),
      rows: ROWS.map(R => { const [n, u, , end, , more, less] = R, q = both ? end(b.r, b) / end(a.r, a) : 1; return { n, u, v: cols.map(c => cell(c, R)), ch: !both ? '' : near(q, 1) ? 'same' : `${(q > 1 ? q : 1 / q).toFixed(1)}× ${q > 1 ? more : less}` }; }),
      why: both ? why(a, b) : live ? [] : fresh ? [`Pale numbers are the forecast. ${r0.n_cav > 1 ? `The mould has ${r0.n_cav} cavities, so each shot makes ${r0.n_cav} parts at once.` : 'The mould has 1 cavity, so each shot makes 1 part.'}`] : ['Now change the thickness or the number of parts and press Start again.']
    };
  }
  /* once a frame, whether anyone is looking or not: the order goes on while you walk about */
  function update(force) {
    if (live && !h.mine(live.r)) { live = null; h.leave(); }
    if (live && h.clock().shots - shots0 >= live.shots) { runs.push(live); live = null; h.stop(); }
    if (!live && rest !== h.rest()) { runs = []; rest = h.rest(); }
    vm = null; if (on) draw(force);
  }
  const view = () => vm || (vm = model());

  function draw(force) {
    const v = view(), key = [v.cols.map(c => c.mm + c.parts + c.k).join(), v.time, v.mode, v.stage, v.rows[0].v[0]].join('|'); if (!force && key === last) return; last = key;
    ['A', 'B'].forEach((L, j) => {
      const c = v.cols[j], k = c ? c.k : ''; $('tH' + L).innerHTML = c ? `${c.mm}<i>${c.parts}</i>` : ''; $('tH' + L).className = k;
      v.rows.forEach((r, i) => { put('t' + L + i, c ? r.v[j] : ''); $('t' + L + i).className = k; }); put('t' + L + 's', c ? c.by : ''); $('t' + L + 's').className = k;
    });
    v.rows.forEach((r, i) => put('tC' + i, r.ch)); $('tWhy').innerHTML = v.bad ? `<p class="bad">${v.bad}</p>` : v.why.map(x => `<p>${x}</p>`).join('');
    put('tClock', v.clock); $('tClock').parentElement.classList.toggle('cool', v.mode === 'cool'); $('tCool').classList.toggle('on', v.mode === 'cool'); $('tTotal').classList.toggle('on', v.mode === 'total'); put('tMade', String(v.made)); put('tOf', v.of); put('tStage', v.stage); $('tStage').style.color = v.color;
    $('tBar').innerHTML = v.seg.map(x => `<span style="flex:${x.d.toFixed(3)};background:${x.col}">${x.share > .13 ? x.n : ''}</span>`).join('') + `<i style="left:${(v.mark * 100).toFixed(2)}%"></i>`;
    put('tVal', v.mm); $('tRange').value = v.h * 1000; if (document.activeElement !== $('tNum')) $('tNum').value = v.n;
    for (const id of ['tRange', 'tMinus', 'tPlus', 'tThin', 'tThick', 'tNum', 'tLess', 'tMore', 'tTen', 'tFifty']) $(id).disabled = v.live;
    $('tThin').classList.toggle('on', near(v.h, .0015)); $('tThick').classList.toggle('on', near(v.h, .003)); put('tTen', String(v.picks[0])); put('tFifty', String(v.picks[1])); $('tTen').classList.toggle('on', v.n === v.picks[0]); $('tFifty').classList.toggle('on', v.n === v.picks[1]);
    put('tGo', v.live ? 'Stop' : 'Start'); $('tGo').classList.toggle('red', v.live); put('tSame', v.facts); $('tInside').classList.toggle('on', h.cut());
  }

  $('tRange').oninput = () => choose(+$('tRange').value); $('tRange').onchange = () => $('tRange').blur();
  $('tMinus').onclick = () => choose(h.get() - .1); $('tPlus').onclick = () => choose(h.get() + .1); $('tThin').onclick = () => choose(1.5); $('tThick').onclick = () => choose(3);
  $('tNum').oninput = () => amount(parseInt($('tNum').value, 10)); $('tNum').onblur = () => update(true); $('tNum').onkeydown = e => { if (e.key === 'Enter') { $('tNum').blur(); go(); } else if (e.key === 'Escape') $('tNum').blur(); };
  $('tLess').onclick = () => step(-1); $('tMore').onclick = () => step(1); $('tTen').onclick = () => amount(10); $('tFifty').onclick = () => amount(50);
  $('tCool').onclick = () => show('cool'); $('tTotal').onclick = () => show('total');
  $('tGo').onclick = go; $('tInside').onclick = () => { h.inside(); update(true); }; $('tClear').onclick = clear;
  $('test').querySelectorAll('button').forEach(b => b.addEventListener('click', () => b.blur()));
  const api = {
    get on() { return on; }, get live() { return !!live; }, get runs() { return runs; }, go, clear, choose, show, thicker: d => choose(h.get() + d), amount, step, view, tick: () => update(false),
    open() { on = true; document.body.classList.add('test'); $('test').classList.add('on'); h.view(true); update(true); },
    /* keep = something else has already taken over the camera */
    close(keep) { if (!on) return; on = false; if (live) { live = null; h.leave(); } document.body.classList.remove('test'); $('test').classList.remove('on'); if (document.activeElement) document.activeElement.blur(); if (!keep) h.view(false); }
  };
  $('testBtn').onclick = () => on ? api.close() : api.open(); $('tClose').onclick = () => api.close();
  return api;
}
