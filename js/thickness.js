/* thickness.js - the thickness test: how thick, how many, and how long it takes.

   Choose the thickness of the part and the number of parts, press Start, and the machine makes
   the order in real time: one second on the timer is one second on your watch. The timer is the
   machine's own clock, and every number comes from the same solver as the rest of the page. The
   last order stays in the table, so the next one is compared with it. */

const $ = id => document.getElementById(id), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mm = h => (h * 1000).toFixed(1) + ' mm', many = n => n + (n === 1 ? ' part' : ' parts');
const near = (a, b) => Math.abs(a / b - 1) < .005;
const STAGES = [['Close', 't_close', '#8a96a6'], ['Fill', 't_fill', '#ffb020'], ['Pack', 't_pack', '#ff9a70'], ['Cool', 't_rest', '#66d3ff'], ['Eject', 't_eject', '#7fe59a']];
const MAX = 1000;

/* an order: the solved case, the parts wanted, and the shots that takes */
const order = (r, n) => ({ r, n, shots: Math.ceil(n / r.n_cav), h: r.geo.h });
const total = o => o.shots * o.r.t_cycle, same = (a, b) => near(a.h, b.h) && a.n === b.n;

/* the table: name, unit, decimals, value when finished, value t seconds into the first shot, words for more and less */
const ROWS = [
  ['Filling pressure', 'MPa', 1, r => r.p_gate / 1e6, (r, t) => r.p_gate / 1e6 * clamp((t - r.t_close) / r.t_fill, 0, 1), 'higher', 'lower'],
  ['Clamp force', 't', 1, r => r.F_clamp_t, (r, t) => { const f = (t - r.t_close) / r.t_fill; return f <= 0 ? 0 : f < 1 ? r.F_fill_t * f : r.F_clamp_t; }, 'higher', 'lower'],
  ['Cooling time', 's', 2, r => r.t_cool, (r, t) => clamp(t - r.t_close - r.t_fill, 0, r.t_cool), 'longer', 'shorter'],
  ['Cycle time', 's', 2, r => r.t_cycle, (r, t) => t, 'longer', 'shorter'],
  ['Parts per hour', '', 0, r => r.shotsPerHour, () => null, 'more', 'fewer'],
  ['Time for the order', 's', 2, (r, o) => total(o), null, 'longer', 'shorter']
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

/* h: { setting(mm) -> result, get() -> mm, facts() -> text, rest() -> the other settings as a key,
        begin(shots) -> bool, stop(), clock() -> { t, shots, run, out }, warn(r) -> text, view(on), leave(), inside(), cut() -> bool } */
export function thicknessTest(h) {
  let runs = [], on = false, live = null, shots0 = 0, last = '', want = 0, rest = '';
  $('tRows').innerHTML = ROWS.map(([n, u], i) => `<tr${i === 5 ? ' class="ord"' : ''}><th>${n}${u ? ` <i>${u}</i>` : ''}</th><td id="tA${i}"></td><td id="tB${i}"></td><td class="ch" id="tC${i}"></td></tr>`).join('') + '<tr class="by"><th>Cycle set by</th><td id="tAs"></td><td id="tBs"></td><td></td></tr>';
  const put = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
  const plan = () => { const r = h.setting(h.get()); return order(r, want || r.n_cav); };

  function choose(v) { if (live) return; h.setting(clamp(Math.round(v * 10) / 10, 1, 4)); draw(true); }
  function amount(n) { if (live) return; want = Number.isFinite(n) ? clamp(Math.round(n), 1, MAX) : 0; draw(true); }
  const step = d => { const o = plan(), k = o.r.n_cav; amount(Math.max(1, d > 0 ? (Math.floor(o.n / k) + 1) * k : (Math.ceil(o.n / k) - 1) * k)); };
  function go() {
    if (live) return stop();
    const o = plan(); if (!h.begin(o.shots)) return;
    if (runs.length && same(runs[runs.length - 1], o)) runs.pop(); runs = runs.slice(-1);
    live = o; shots0 = h.clock().shots; draw(true);
  }
  function stop() { if (!live) return; live = null; h.stop(); draw(true); }

  function draw(force) {
    const c = h.clock(), done = live ? c.shots - shots0 : 0;
    if (live && done >= live.shots) { runs.push(live); live = null; h.stop(); return draw(true); }
    const now = live || plan(), t = live ? c.t : 0, r0 = now.r;
    /* which results stand in the two columns; what has not run yet is shown pale, as a forecast */
    const prev = runs[runs.length - 1], fresh = live || !prev || !same(prev, now);
    const cols = fresh ? [...runs.slice(-1).map(o => [o, 'done']), [now, live ? 'live' : 'next']] : runs.slice(-2).map(o => [o, 'done']);
    const time = live ? done * r0.t_cycle + t : fresh ? 0 : total(prev);
    const key = [cols.map(([o, k]) => o.r.t_cycle + k + o.h + '/' + o.n).join(), time.toFixed(2), c.run].join('|'); if (!force && key === last) return; last = key;
    ['A', 'B'].forEach((L, j) => {
      const [o, k] = cols[j] || [], first = k === 'live' && !done; $('tH' + L).innerHTML = o ? `${mm(o.h)}<i>${many(o.n)}</i>` : ''; $('tH' + L).className = k || '';
      ROWS.forEach(([, , d, end, at], i) => { const v = !o ? null : k === 'live' && !at ? time : first ? at(o.r, t) : end(o.r, o); put('t' + L + i, v === null ? (o ? '…' : '') : v.toFixed(d)); $('t' + L + i).className = k || ''; });
      put('t' + L + 's', !o ? '' : first ? '…' : says(o.r)); $('t' + L + 's').className = k || '';
    });
    const both = cols.length > 1 && cols[1][1] === 'done', [a, b] = cols.map(x => x[0]);
    ROWS.forEach(([, , , end, , more, less], i) => { const q = both ? end(b.r, b) / end(a.r, a) : 1; put('tC' + i, !both ? '' : near(q, 1) ? 'same' : `${(q > 1 ? q : 1 / q).toFixed(1)}× ${q > 1 ? more : less}`); });
    const note = h.warn(r0); $('tWhy').innerHTML = note ? `<p class="bad">${note}</p>` : both ? why(a, b).map(x => `<p>${x}</p>`).join('') : live ? '' : fresh ? `<p>Pale numbers are the forecast. The order needs ${now.shots} ${now.shots === 1 ? 'shot' : 'shots'} of ${many(r0.n_cav)}. Press Start.</p>` : '<p>Now change the thickness or the number of parts and press Start again.</p>';
    put('tClock', time.toFixed(time < 100 ? 2 : 1)); put('tMade', String(live ? Math.min(now.n, (done + (c.out ? 1 : 0)) * r0.n_cav) : fresh ? 0 : now.n)); put('tOf', 'of ' + many(now.n));
    let s = 0; const st = STAGES.map(([n, k, col]) => { const x = [n, s, r0[k], col]; s += r0[k]; return x; }), cur = live ? st.find(x => t < x[1] + x[2]) || st[4] : null;
    put('tStage', cur ? { Close: 'Mould closing', Fill: 'Filling', Pack: 'Packing', Cool: r0.limit === 'screw' && t - r0.t_close - r0.t_fill > r0.t_cool ? 'Screw reloading' : 'Cooling', Eject: 'Ejection' }[cur[0]] + (c.run ? '' : ', paused') : fresh ? 'Ready' : time >= 60 ? `Finished: ${Math.floor(time / 60)} min ${Math.round(time % 60)} s` : 'Order finished'); $('tStage').style.color = cur ? cur[3] : '';
    const x = live ? t : fresh ? 0 : r0.t_cycle; $('tBar').innerHTML = st.map(([n, , d, col]) => `<span style="flex:${d.toFixed(3)};background:${col}">${d / r0.t_cycle > .13 ? n : ''}</span>`).join('') + `<i style="left:${(x / r0.t_cycle * 100).toFixed(2)}%"></i>`;
    put('tVal', mm(now.h)); $('tRange').value = now.h * 1000; if (document.activeElement !== $('tNum')) $('tNum').value = now.n;
    for (const id of ['tRange', 'tMinus', 'tPlus', 'tThin', 'tThick', 'tNum', 'tLess', 'tMore', 'tTen', 'tFifty']) $(id).disabled = !!live;
    $('tThin').classList.toggle('on', near(now.h, .0015)); $('tThick').classList.toggle('on', near(now.h, .003)); $('tTen').classList.toggle('on', now.n === 10); $('tFifty').classList.toggle('on', now.n === 50);
    put('tGo', live ? 'Stop' : 'Start'); $('tGo').classList.toggle('red', !!live); put('tSame', 'Kept the same: ' + h.facts()); $('tInside').classList.toggle('on', h.cut());
  }

  $('tRange').oninput = () => choose(+$('tRange').value); $('tRange').onchange = () => $('tRange').blur();
  $('tMinus').onclick = () => choose(h.get() - .1); $('tPlus').onclick = () => choose(h.get() + .1); $('tThin').onclick = () => choose(1.5); $('tThick').onclick = () => choose(3);
  $('tNum').oninput = () => amount(parseInt($('tNum').value, 10)); $('tNum').onblur = () => draw(true); $('tNum').onkeydown = e => { if (e.key === 'Enter') { $('tNum').blur(); go(); } else if (e.key === 'Escape') $('tNum').blur(); };
  $('tLess').onclick = () => step(-1); $('tMore').onclick = () => step(1); $('tTen').onclick = () => amount(10); $('tFifty').onclick = () => amount(50);
  $('tGo').onclick = go; $('tInside').onclick = () => { h.inside(); draw(true); }; $('tClear').onclick = () => { if (live) stop(); runs = []; draw(true); };
  $('test').querySelectorAll('button').forEach(b => b.addEventListener('click', () => b.blur()));
  const api = {
    get on() { return on; }, get live() { return !!live; }, get runs() { return runs; }, go, choose, amount, tick: () => on && draw(false),
    open() { on = true; if (rest !== h.rest()) { runs = []; rest = h.rest(); } document.body.classList.add('test'); $('test').classList.add('on'); h.view(true); draw(true); },
    /* keep = something else has already taken over the camera */
    close(keep) { if (!on) return; on = false; if (live) { live = null; h.leave(); } document.body.classList.remove('test'); $('test').classList.remove('on'); if (document.activeElement) document.activeElement.blur(); if (!keep) h.view(false); }
  };
  $('testBtn').onclick = () => on ? api.close() : api.open(); $('tClose').onclick = () => api.close();
  return api;
}
