(() => {
  const D = JSON.parse(document.getElementById('data').textContent);
  const tab = (t) => t.rows.map((r) => Object.fromEntries(t.cols.map((c, i) => [c, r[i]])));
  const P = tab(D.pitchers), A = tab(D.arsenal);
  const PBY = new Map(P.map((p) => [p.pid, p]));
  const ABY = new Map();
  for (const a of A) { if (!ABY.has(a.pid)) ABY.set(a.pid, []); ABY.get(a.pid).push(a); }
  for (const v of ABY.values()) v.sort((x, y) => (y.usage ?? 0) - (x.usage ?? 0));
  const SIT = new Map(Object.entries(D.sit).map(([k, v]) => [+k, v.map((x) => ({ sit: D.sits[x[0]], pt: x[1], model: x[2], actual: x[3], nm: x[4], na: x[5] }))]));
  const COLORS = { FF: '#d22d49', SI: '#fe9d00', FC: '#933f2c', SL: '#cbc317', ST: '#ddb33a', SV: '#93afd4', CU: '#00b8d4', KC: '#6236cd',
    CS: '#0068ff', CH: '#1dbe3a', FS: '#3bacac', FO: '#55ccab', SC: '#60db33', KN: '#3c44cd' };
  const NAMES = { FF: 'Four-seamer', SI: 'Sinker', FC: 'Cutter', SL: 'Slider', ST: 'Sweeper', SV: 'Slurve', CU: 'Curveball', KC: 'Knuckle curve',
    CS: 'Slow curve', CH: 'Changeup', FS: 'Splitter', FO: 'Forkball', SC: 'Screwball', KN: 'Knuckleball' };
  const col = (t) => COLORS[t] || '#8a8a8a';
  const ink = (hex) => { const c = d3.rgb(hex); return (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) > 150 ? '#1a1a1a' : '#ffffff'; };
  const num = (v) => (v === null || v === undefined || v === '' || Number.isNaN(+v)) ? null : +v;
  const fx = (k) => (v) => num(v) === null ? '—' : num(v).toFixed(k);
  const f0 = (v) => num(v) === null ? '—' : Math.round(num(v)).toLocaleString('en-US');
  const f1 = fx(1), f2 = fx(2), f3 = fx(3);
  const pc = (v, k = 0) => num(v) === null ? '—' : (100 * num(v)).toFixed(k).replace('-', '−') + '%';
  const sg = (v, k = 2) => num(v) === null ? '—' : (num(v) > 0 ? '+' : num(v) < 0 ? '−' : '') + Math.abs(num(v)).toFixed(k);
  const lastName = (n) => { const p = String(n || '').split(' '); return (p.length > 1 ? p.slice(1).join(' ') : p[0]) + ' ' + p[0]; };
  const $ = (id) => document.getElementById(id);
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (v === null || v === undefined || v === false) continue; if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else e.setAttribute(k, v); }
    for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return e;
  }
  const cssv = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  // ---- tooltip ----
  const TIP = $('tip');
  const tip = {
    show(ev, title, lines) {
      TIP.replaceChildren(h('b', null, title), ...lines.filter(Boolean).map((l) => h('span', null, l)));
      TIP.hidden = false;
      const w = TIP.offsetWidth, ht = TIP.offsetHeight;
      let x = ev.clientX + 14, y = ev.clientY + 14;
      if (x + w > window.innerWidth - 8) x = ev.clientX - w - 14;
      if (y + ht > window.innerHeight - 8) y = ev.clientY - ht - 14;
      TIP.style.left = Math.max(4, x) + 'px'; TIP.style.top = Math.max(4, y) + 'px';
    },
    hide() { TIP.hidden = true; }
  };
  window.addEventListener('scroll', () => tip.hide(), { passive: true });

  // ---- shared cells ----
  const td = (text, cls) => h('td', { class: cls }, text);
  const pitchCell = (pt, name) => h('td', { class: 'l' }, h('span', { class: 'pt' }, h('span', { class: 'dot', style: `background:${col(pt)}` }), name || NAMES[pt] || pt));
  function barCell(v) {
    const x = num(v), c = h('td', { class: 'barcell' }, h('span', { class: 'm' }));
    if (x !== null) {
      const w = Math.abs(Math.max(60, Math.min(140, x)) - 100) / 80 * 100;
      c.append(h('span', { class: 'b ' + (x >= 100 ? 'up' : 'dn'), style: `left:${x >= 100 ? 50 : 50 - w}%;width:${w}%` }));
    }
    c.append(h('span', { class: 'v' }, f1(v)));
    return c;
  }
  const tone = (v) => num(v) === null ? '' : num(v) >= 110 ? 'hi' : num(v) < 90 ? 'lo' : '';
  const signTone = (v, fmt) => { const c = td(fmt(v)); const x = num(v); if (x) c.classList.add(x > 0 ? 'hi' : 'lo'); return c; };
  const thead = (cols) => h('thead', null, h('tr', null, cols.map(([lab, cls]) => h('th', { class: cls }, lab))));

  // ---- grader checks ----
  (function checks() {
    const rows = [['rpitching_plus', 'Pitching+ with results (this grader)'], ['fg_pitching', 'FanGraphs Pitching+'], ['rstuff_plus', 'Stuff+ with results (this grader)'],
      ['stuff_plus', 'Stuff+ (this grader)'], ['fg_stuff', 'FanGraphs Stuff+'], ['pitch_plus', 'Pitch+ (this grader)'], ['k_bb', 'Same-season K−BB%'],
      ['runs_saved_100', 'Same-season runs saved']];
    const get = (w, p) => D.checks.find((r) => r.window === w && r.predictor === p) || {};
    const t = $('checks-table');
    t.append(h('thead', null,
      h('tr', null, h('th', { class: 'l', rowspan: 2 }, 'Predictor'), h('th', { colspan: 2 }, '2025 → 2026 (held out)'), h('th', { colspan: 2 }, '2022–2025')),
      h('tr', null, h('th', null, 'Next runs saved'), h('th', null, 'Next K−BB%'), h('th', null, 'Next runs saved'), h('th', null, 'Next K−BB%'))));
    const tb = h('tbody');
    for (const [k, lab] of rows) {
      const a = get('2025 -> 2026', k), b = get('2022-2025', k);
      const ours = lab.includes('this grader');
      tb.append(h('tr', null, td(lab, 'l' + (k === 'rpitching_plus' ? ' em' : '')),
        td(f2(a.next_runs_saved_100), ours && k === 'rpitching_plus' ? 'em' : ''), td(f2(a.next_k_bb), k === 'rpitching_plus' ? 'em' : ''),
        td(f2(b.next_runs_saved_100)), td(f2(b.next_k_bb))));
    }
    t.append(tb);
    $('checks-n').textContent = f0(get('2025 -> 2026', 'stuff_plus').pairs);
  })();

  // ================= EXPLORER =================
  const S = { pid: null, q: '', view: 'pitch', type: '', hand: '', role: '', min: 250, lq: '', limit: 50, sort: { key: 'pitch_plus', dir: -1 }, psort: { key: 'pitch_plus', dir: -1 } };
  const shown = (pid) => (ABY.get(pid) || []);
  (function initPid() {
    const sp = P.filter((r) => r.role === 'SP' && r.n >= 1500).sort((a, b) => b.pitch_plus - a.pitch_plus);
    S.pid = (sp[0] || P[0]).pid;
  })();
  const matches = (r, q) => !q || String(r.name || '').toLowerCase().includes(q) || String(r.teams || '').toLowerCase().includes(q);

  function drawSelect() {
    const sel = $('ex-pitcher'), q = S.q.trim().toLowerCase();
    const list = P.filter((r) => matches(r, q)).sort((a, b) => lastName(a.name).localeCompare(lastName(b.name)));
    if (!list.some((r) => r.pid === S.pid)) { const cur = PBY.get(S.pid); if (cur) list.unshift(cur); }
    sel.replaceChildren(...list.map((r) => new Option(`${r.name} · ${r.teams} · ${r.role}`, String(r.pid))));
    sel.value = String(S.pid);
  }
  function selectPitcher(pid) { S.pid = pid; drawSelect(); drawPitcher(); }

  function drawPitcher() {
    const p = PBY.get(S.pid); if (!p) return;
    $('ex-name').textContent = p.name;
    $('ex-meta').textContent = `Throws ${p.hand} · ${p.role} · ${p.teams} · ${f0(p.n)} pitches · ${f0(p.pa)} batters faced`;
    const st = [['Stuff+', p.stuff_plus, f1, true], ['Stuff+ with results', p.rstuff_plus, f1, true], ['Location+', p.location_plus, f1, true],
      ['Pitch+', p.pitch_plus, f1, true], ['Pitching+ with results', p.rpitching_plus, f1, true], ['Expected runs saved /100', p.x_rs100, f2],
      ['Actual runs saved /100', p.act_rs100, f2], ['K−BB%', p.k_bb, f1], ['FanGraphs Stuff+', p.fg_stuff, f1], ['Selection+', p.sel_plus, f1, true]];
    $('ex-stats').replaceChildren(...st.map(([k, v, f, t]) => h('div', { class: 'stat' }, h('span', { class: 'k' }, k), h('span', { class: 'v ' + (t ? tone(v) : '') }, f(v)))));
    const ars = shown(S.pid);
    // grades
    const g = $('ex-grades');
    g.replaceChildren(thead([['Pitch', 'l'], ['Pitches'], ['Usage %'], ['Stuff+'], ['Pctile'], ['Stuff+ w/ results'], ['Location+'], ['Pitch+'], ['Pctile'],
      ['Pitching+ w/ results'], ['Exp. runs saved /100'], ['Actual /100'], ['±'], ['FanGraphs Stuff+']]),
      h('tbody', null, ars.map((r) => h('tr', null, pitchCell(r.pitch_type, r.pitch), td(f0(r.n)), td(f1(r.usage)), barCell(r.stuff_plus), td(f0(r.stuff_pct), 'pct'),
        barCell(r.rstuff_plus), barCell(r.location_plus), barCell(r.pitch_plus), td(f0(r.pitch_pct), 'pct'), barCell(r.rpitching_plus),
        td(f2(r.x_rs100)), td(f2(r.act_rs100)), td(f2(r.act_se100), 'pct'), td(f1(r.fg_stuff))))));
    // selection
    const has = num(p.ctx_n) !== null;
    $('ex-selstats').hidden = !has; $('ex-mix').parentElement.hidden = !has; $('ex-selnote').hidden = !has; $('ex-selnone').hidden = has; $('ex-sit').hidden = !has;
    if (has) {
      const ss = [['Selection+', p.sel_plus, f1, true], ['Runs vs average calling, season', p.sel_runs, f1], ['Runs lost to the model mix /100 pitches', p.sel_lost100, f2],
        ['± standard error', p.sel_se, f2], ['Pitches evaluated', p.ctx_n, f0]];
      $('ex-selstats').replaceChildren(...ss.map(([k, v, f, t]) => h('div', { class: 'stat' }, h('span', { class: 'k' }, k), h('span', { class: 'v ' + (t ? tone(v) : '') }, f(v)))));
      const mixRows = ars.filter((r) => num(r.model_pct) !== null).sort((a, b) => b.mix_pct - a.mix_pct);
      $('ex-mix').replaceChildren(thead([['Pitch', 'l'], ['Mix %'], ['Model %'], ['Gap (pts)'], ['Value vs his mix /100'], ['Actual runs saved /100'], ['±']]),
        h('tbody', null, mixRows.map((r) => h('tr', null, pitchCell(r.pitch_type, r.pitch), td(f1(r.mix_pct)), td(f1(r.model_pct)), td(sg(r.gap, 1)),
          signTone(r.value100, f2), signTone(r.act_rs100, f2), td(f2(r.act_se100), 'pct')))));
      drawSits();
    }
    const leg = ars.map((r) => h('span', { class: 'k' }, h('span', { class: 'dot', style: `background:${col(r.pitch_type)}` }), r.pitch || r.pitch_type));
    $('ex-legend1').replaceChildren(...leg.map((n) => n.cloneNode(true))); $('ex-legend2').replaceChildren(...leg);
    drawMv(); drawLoc(); drawRel();
    $('ex-traits').replaceChildren(thead([['Pitch', 'l'], ['Velo'], ['Top velo'], ['IVB'], ['HB'], ['Spin'], ['Spin eff %'], ['Tilt'], ['Ext'], ['Rel height'], ['Rel side'],
      ['Arm angle'], ['VAA'], ['Whiff %'], ['CSW %'], ['Zone %'], ['Chase %']]),
      h('tbody', null, ars.map((r) => h('tr', null, pitchCell(r.pitch_type, r.pitch), td(f1(r.velo)), td(f1(r.velo_top)), td(f1(r.ivb)), td(f1(r.hb)), td(f0(r.spin)),
        td(f0(r.spin_eff)), td(r.tilt ?? '—'), td(f1(r.ext)), td(f2(r.rel_z)), td(f2(r.rel_x)), td(f0(r.arm_angle)), td(f1(r.vaa)), td(f1(r.whiff_pct)),
        td(f1(r.csw_pct)), td(f1(r.zone_pct)), td(f1(r.chase_pct))))));
  }

  // ---- charts in the explorer ----
  function frame(el, xd, yd, maxH, aspect, mg = { t: 8, r: 10, b: 24, l: 34 }) {
    el.replaceChildren();
    const W = Math.max(260, el.clientWidth || 300), pw = W - mg.l - mg.r, ph = Math.min(maxH, pw * aspect);
    const x = d3.scaleLinear(xd, [mg.l, mg.l + pw]), y = d3.scaleLinear(yd, [mg.t + ph, mg.t]);
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${ph + mg.t + mg.b}`);
    return { svg, x, y, W };
  }
  function axes(f, nx, ny) {
    const grid = f.svg.append('g');
    grid.selectAll('line.a').data(f.x.ticks(nx)).join('line').attr('class', 'gridline').attr('x1', (d) => f.x(d)).attr('x2', (d) => f.x(d)).attr('y1', f.y.range()[0]).attr('y2', f.y.range()[1]);
    if (ny) grid.selectAll('line.b').data(f.y.ticks(ny)).join('line').attr('class', 'gridline').attr('y1', (d) => f.y(d)).attr('y2', (d) => f.y(d)).attr('x1', f.x.range()[0]).attr('x2', f.x.range()[1]);
    f.svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${f.y.range()[0]})`).call(d3.axisBottom(f.x).ticks(nx).tickSizeOuter(0));
    if (ny) f.svg.append('g').attr('class', 'axis').attr('transform', `translate(${f.x.range()[0]},0)`).call(d3.axisLeft(f.y).ticks(ny).tickSizeOuter(0));
  }
  const LT = new Map(D.league_types.map((r) => [r.pitch_type, r]));
  function drawMv() {
    const el = $('ex-mv'), list = shown(S.pid); if (!list.length) return el.replaceChildren();
    const f = frame(el, [-25, 25], [-25, 25], 420, 1); axes(f, 5, 5);
    f.svg.attr('role', 'img').attr('aria-label', 'Movement chart: induced vertical break against horizontal break by pitch type');
    const cl = (v) => Math.max(-25, Math.min(25, v));
    f.svg.append('g').selectAll('circle').data(list.flatMap((r) => (r.mv || []).map((p) => ({ t: r.pitch_type, x: p[0], y: p[1] })))).join('circle')
      .attr('cx', (d) => f.x(cl(d.x))).attr('cy', (d) => f.y(cl(d.y))).attr('r', 2.4).style('fill', (d) => col(d.t)).style('opacity', 0.45);
    f.svg.append('g').selectAll('circle').data(list.filter((r) => LT.has(r.pitch_type))).join('circle')
      .attr('cx', (r) => f.x(LT.get(r.pitch_type).hb)).attr('cy', (r) => f.y(LT.get(r.pitch_type).ivb)).attr('r', 8)
      .style('fill', 'none').style('stroke', (r) => col(r.pitch_type)).style('stroke-width', 1.5).style('stroke-dasharray', '3 2');
    const m = f.svg.append('g').selectAll('g').data(list).join('g').attr('transform', (r) => `translate(${f.x(cl(r.hb ?? 0))},${f.y(cl(r.ivb ?? 0))})`);
    m.append('circle').attr('r', 8).style('fill', (r) => col(r.pitch_type)).style('stroke', cssv('--panel')).style('stroke-width', 2);
    m.append('text').text((r) => r.pitch_type).attr('x', 11).attr('dy', '0.35em').style('fill', cssv('--ink')).style('font-size', '12px').style('font-weight', 600);
    m.append('circle').attr('r', 16).style('fill', 'transparent').style('cursor', 'pointer')
      .on('pointerenter pointermove', (ev, r) => { const L = LT.get(r.pitch_type); tip.show(ev, r.pitch || r.pitch_type, [
        `${f1(r.velo)} mph · ${f0(r.spin)} rpm · ${f0(r.spin_eff)}% eff`, `IVB ${f1(r.ivb)} in · HB ${f1(r.hb)} in · tilt ${r.tilt ?? '—'}`,
        L ? `League ${r.pitch_type}: IVB ${f1(L.ivb)} · HB ${f1(L.hb)} · ${f1(L.velo)} mph` : '', `Stuff+ ${f1(r.stuff_plus)} · Pitch+ ${f1(r.pitch_plus)}`]); })
      .on('pointerleave', tip.hide);
  }
  function drawLoc() {
    const el = $('ex-loc'), list = shown(S.pid); if (!list.length) return el.replaceChildren();
    const ZH = 1.9, HW = 17 / 24 + 0.12;
    const f = frame(el, [-2.2, 2.2], [-0.8 * ZH, 1.8 * ZH], 420, (2.6 * ZH) / 4.4); axes(f, 5, 0);
    f.svg.attr('role', 'img').attr('aria-label', "Pitch locations from the catcher's view with the ABS zone");
    const zx0 = f.x(-HW), zx1 = f.x(HW), zy0 = f.y(ZH), zy1 = f.y(0);
    f.svg.append('rect').attr('x', zx0).attr('y', zy0).attr('width', zx1 - zx0).attr('height', zy1 - zy0).style('fill', 'none').style('stroke', cssv('--ink2')).style('stroke-width', 1.5);
    for (const k of [1, 2]) {
      f.svg.append('line').attr('class', 'gridline').attr('x1', zx0 + (zx1 - zx0) * k / 3).attr('x2', zx0 + (zx1 - zx0) * k / 3).attr('y1', zy0).attr('y2', zy1);
      f.svg.append('line').attr('class', 'gridline').attr('y1', zy0 + (zy1 - zy0) * k / 3).attr('y2', zy0 + (zy1 - zy0) * k / 3).attr('x1', zx0).attr('x2', zx1);
    }
    f.svg.append('g').selectAll('circle').data(list.flatMap((r) => (r.loc || []).map((p) => ({ r, x: p[0], z: p[1] })))).join('circle')
      .attr('cx', (d) => f.x(Math.max(-2.2, Math.min(2.2, d.x)))).attr('cy', (d) => f.y(Math.max(-0.8, Math.min(1.8, d.z)) * ZH)).attr('r', 4)
      .style('fill', (d) => col(d.r.pitch_type)).style('opacity', 0.8).style('stroke', cssv('--panel')).style('stroke-width', 0.8)
      .on('pointerenter pointermove', (ev, d) => tip.show(ev, d.r.pitch || d.r.pitch_type, [`Zone ${f1(d.r.zone_pct)}% · chase ${f1(d.r.chase_pct)}%`, `Location+ ${f1(d.r.location_plus)}`]))
      .on('pointerleave', tip.hide);
  }
  function drawRel() {
    const el = $('ex-rel'), list = shown(S.pid).filter((r) => num(r.rel_x) !== null && num(r.rel_z) !== null); if (!list.length) return el.replaceChildren();
    const cx = d3.mean(list, (r) => r.rel_x), cy = d3.mean(list, (r) => r.rel_z);
    const f = frame(el, [cx - 1.25, cx + 1.25], [cy - 1, cy + 1], 300, 0.8); axes(f, 5, 4);
    f.svg.attr('role', 'img').attr('aria-label', 'Average release point by pitch type');
    const m = f.svg.append('g').selectAll('g').data(list).join('g').attr('transform', (r) => `translate(${f.x(r.rel_x)},${f.y(r.rel_z)})`);
    m.append('circle').attr('r', 8).style('fill', (r) => col(r.pitch_type)).style('stroke', cssv('--panel')).style('stroke-width', 2).style('opacity', 0.9);
    m.append('circle').attr('r', 15).style('fill', 'transparent').style('cursor', 'pointer')
      .on('pointerenter pointermove', (ev, r) => tip.show(ev, r.pitch || r.pitch_type, [`Height ${f2(r.rel_z)} ft · side ${f2(r.rel_x)} ft`, `Extension ${f1(r.ext)} ft · arm angle ${f0(r.arm_angle)}°`]))
      .on('pointerleave', tip.hide);
  }
  const SIT_LABEL = { all: 'All pitches', c00: 'First pitch (0-0)', cneu: '0-1 and 1-1', cbeh: 'Behind in the count', c2s: 'Two strikes',
    bsame: 'Same-handed batters', bopp: 'Opposite-handed batters', pfb: 'After a fastball', pbrk: 'After a breaking ball', poff: 'After an offspeed pitch' };
  const SIT_GROUP = { count: ['all', 'c00', 'cneu', 'cbeh', 'c2s'], batter: ['bsame', 'bopp'], prev: ['pfb', 'pbrk', 'poff'] };
  function drawSits() {
    const rows = SIT.get(S.pid) || [];
    const order = shown(S.pid).map((r) => r.pitch_type);
    for (const r of rows) if (!order.includes(r.pt)) order.push(r.pt);
    for (const [grp, id] of [['count', 'ex-sit-count'], ['batter', 'ex-sit-batter'], ['prev', 'ex-sit-prev']]) {
      const el = $(id); el.replaceChildren();
      const sits = SIT_GROUP[grp].filter((s) => rows.some((r) => r.sit === s));
      if (!sits.length) { el.append(h('p', { class: 'msg' }, 'Too few pitches in these situations')); continue; }
      const at = new Map(rows.map((r) => [r.sit + '|' + r.pt, r]));
      const W = Math.max(260, el.clientWidth || 300), lab = 50, bh = 17, rowH = 18 + 2 * bh + 4 + 14;
      const x = d3.scaleLinear([0, 100], [lab, W - 2]);
      const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${sits.length * rowH}`).attr('role', 'img')
        .attr('aria-label', 'Recommended and actual pitch mix: ' + sits.map((s) => SIT_LABEL[s]).join(', '));
      sits.forEach((s, i) => {
        const y0 = i * rowH;
        svg.append('text').text(SIT_LABEL[s]).attr('x', 0).attr('y', y0 + 12).style('fill', cssv('--ink')).style('font-size', '12.5px').style('font-weight', 600);
        [['model', 'Model'], ['actual', 'Actual']].forEach(([fld, name], j) => {
          const y = y0 + 18 + j * (bh + 4);
          svg.append('text').text(name).attr('x', 0).attr('y', y + bh / 2).attr('dy', '0.35em').style('fill', cssv('--ink2')).style('font-size', '12px');
          let acc = 0;
          for (const t of order) {
            const r = at.get(s + '|' + t); const v = r ? (num(r[fld]) ?? 0) : 0;
            if (!r || v <= 0) continue;
            const x0 = x(acc), w = Math.max(0, x(Math.min(100, acc + v)) - x0);
            const g = svg.append('g').style('cursor', 'pointer');
            g.append('rect').attr('x', x0).attr('y', y).attr('width', w).attr('height', bh).style('fill', col(t)).style('stroke', cssv('--panel')).style('stroke-width', 1.5);
            if (w >= 40) g.append('text').text(`${t} ${Math.round(v)}`).attr('x', x0 + 5).attr('y', y + bh / 2).attr('dy', '0.35em').style('fill', ink(col(t))).style('font-size', '11.5px').style('pointer-events', 'none');
            g.on('pointerenter pointermove', (ev) => tip.show(ev, `${NAMES[t] || t} · ${SIT_LABEL[s]}`, [`Model ${f1(r.model)}% · actual ${f1(r.actual)}%`, `${f0(r.nm)} evaluated · ${f0(r.na)} thrown`]))
              .on('pointerleave', tip.hide);
            acc += v;
          }
        });
      });
    }
  }

  // ---- leaderboard ----
  const TEXT = ['name', 'teams', 'pitch', 'hand', 'role'];
  function cmp(key, dir) {
    if (TEXT.includes(key)) { const k = (v) => String(key === 'name' ? lastName(v) : v ?? ''); return (a, b) => dir * k(a[key]).localeCompare(k(b[key])); }
    return (a, b) => { const x = num(a[key]), y = num(b[key]); if (x === null || y === null) return (x === null) - (y === null); return dir * (x - y); };
  }
  const PCOLS = [['name', 'Pitcher', 'l'], ['teams', 'Team', 'l'], ['pitch', 'Pitch', 'l'], ['n', 'Pitches'], ['usage', 'Usage %'], ['velo', 'Velo'], ['ivb', 'IVB'],
    ['hb', 'HB'], ['whiff_pct', 'Whiff %'], ['stuff_plus', 'Stuff+'], ['rstuff_plus', 'Stuff+ w/ res'], ['location_plus', 'Location+'], ['pitch_plus', 'Pitch+'],
    ['rpitching_plus', 'Pitching+ w/ res'], ['x_rs100', 'Exp. RS /100'], ['act_rs100', 'Act. RS /100'], ['fg_stuff', 'FG Stuff+'], ['mix_pct', 'Mix %'], ['model_pct', 'Model %'], ['gap', 'Gap']];
  const RCOLS = [['name', 'Pitcher', 'l'], ['teams', 'Team', 'l'], ['hand', 'Throws', 'l'], ['role', 'Role', 'l'], ['n', 'Pitches'], ['n_pitches', 'Types'],
    ['stuff_plus', 'Stuff+'], ['rstuff_plus', 'Stuff+ w/ res'], ['location_plus', 'Location+'], ['pitch_plus', 'Pitch+'], ['rpitching_plus', 'Pitching+ w/ res'],
    ['x_rs100', 'Exp. RS /100'], ['act_rs100', 'Act. RS /100'], ['k_bb', 'K−BB%'], ['fg_stuff', 'FG Stuff+'], ['sel_plus', 'Selection+']];
  const BAR = new Set(['stuff_plus', 'rstuff_plus', 'location_plus', 'pitch_plus', 'rpitching_plus', 'sel_plus']);
  const FMT = { n: f0, n_pitches: f0, usage: f1, velo: f1, ivb: f1, hb: f1, whiff_pct: f1, x_rs100: f2, act_rs100: f2, fg_stuff: f1, mix_pct: f1, model_pct: f1, gap: f1, k_bb: f1 };
  const APL = A.map((a) => { const p = PBY.get(a.pid) || {}; return { ...a, name: p.name, teams: p.teams, hand: p.hand, role: p.role }; });
  function drawLb() {
    const t = $('lb-table'), isP = S.view === 'pitch', cols = isP ? PCOLS : RCOLS, s = isP ? S.sort : S.psort, q = S.lq.trim().toLowerCase();
    const src = isP ? APL : P;
    const list = src.filter((r) => (r.n ?? 0) >= S.min && (!isP || !S.type || r.pitch_type === S.type) && (!S.hand || r.hand === S.hand) && (!S.role || r.role === S.role) && matches(r, q))
      .sort(cmp(s.key, s.dir));
    const head = h('tr', null, cols.map(([k, lab, cls]) => {
      const th = h('th', { class: cls, 'aria-sort': s.key === k ? (s.dir < 0 ? 'descending' : 'ascending') : null }, h('button', { type: 'button' }, lab));
      th.onclick = () => { if (s.key === k) s.dir = -s.dir; else { s.key = k; s.dir = TEXT.includes(k) ? 1 : -1; } drawLb(); };
      return th;
    }));
    const body = h('tbody', null, list.slice(0, S.limit).map((r) => {
      const tr = h('tr', { tabindex: 0 }, cols.map(([k, , cls]) => k === 'pitch' ? pitchCell(r.pitch_type, r.pitch) : BAR.has(k) ? barCell(r[k]) : td(FMT[k] ? FMT[k](r[k]) : (r[k] ?? '—'), cls)));
      const go = () => { selectPitcher(r.pid); showView('p'); $('ex-app').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
      tr.onclick = go; tr.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
      return tr;
    }));
    t.replaceChildren(h('thead', null, head), body);
    $('lb-more').hidden = list.length <= S.limit;
  }
  (function lbTypes() {
    const sel = $('lb-type');
    const counts = d3.rollups(A, (v) => d3.sum(v, (r) => r.n), (r) => r.pitch_type).sort((x, y) => y[1] - x[1]);
    sel.replaceChildren(new Option('All pitch types', ''), ...counts.map(([t]) => new Option(NAMES[t] || t, t)));
  })();
  function showView(v) {
    $('ex-p').hidden = v !== 'p'; $('ex-l').hidden = v !== 'l';
    $('ex-tab-p').setAttribute('aria-selected', String(v === 'p')); $('ex-tab-l').setAttribute('aria-selected', String(v === 'l'));
    if (v === 'l') drawLb(); else drawPitcher();
  }
  $('ex-tab-p').onclick = () => showView('p'); $('ex-tab-l').onclick = () => showView('l');
  $('ex-pitcher').onchange = (e) => selectPitcher(+e.target.value);
  $('ex-q').oninput = (e) => {
    S.q = e.target.value; const q = S.q.trim().toLowerCase();
    if (q) { const hits = P.filter((r) => matches(r, q)).sort((a, b) => lastName(a.name).localeCompare(lastName(b.name))); if (hits.length && !hits.some((r) => r.pid === S.pid)) { selectPitcher(hits[0].pid); return; } }
    drawSelect();
  };
  const lbRe = () => { S.limit = 50; drawLb(); };
  $('lb-view').onchange = (e) => { S.view = e.target.value; $('lb-type').disabled = S.view !== 'pitch'; lbRe(); };
  $('lb-type').onchange = (e) => { S.type = e.target.value; lbRe(); };
  $('lb-hand').onchange = (e) => { S.hand = e.target.value; lbRe(); };
  $('lb-role').onchange = (e) => { S.role = e.target.value; lbRe(); };
  $('lb-min').oninput = (e) => { S.min = Math.max(0, +e.target.value || 0); lbRe(); };
  $('lb-q').oninput = (e) => { S.lq = e.target.value; lbRe(); };
  $('lb-more').onclick = () => { S.limit += 50; drawLb(); };

  // ================= TEAMS =================
  function drawTeams() {
    const el = $('teams-chart'); el.replaceChildren();
    const rows = D.teams.slice().sort((a, b) => a.gap - b.gap);
    const W = Math.max(320, el.clientWidth), mg = { t: 22, r: 16, b: 40, l: 44 }, rh = 17;
    const H = mg.t + rows.length * rh + mg.b;
    const x = d3.scaleLinear([-0.2, 1.2], [mg.l, W - mg.r]);
    const y = d3.scaleBand(rows.map((r) => r.team), [mg.t, mg.t + rows.length * rh]).padding(0.22);
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`);
    svg.append('g').selectAll('line').data(x.ticks(7)).join('line').attr('class', 'gridline').attr('x1', (d) => x(d)).attr('x2', (d) => x(d)).attr('y1', mg.t - 4).attr('y2', H - mg.b);
    svg.append('line').attr('x1', x(0)).attr('x2', x(0)).attr('y1', mg.t - 4).attr('y2', H - mg.b).style('stroke', cssv('--ink2'));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - mg.b})`).call(d3.axisBottom(x).ticks(7).tickSizeOuter(0));
    svg.append('text').text('Runs per 100 pitches').attr('x', W - mg.r).attr('y', H - 2).attr('text-anchor', 'end').style('fill', cssv('--muted')).style('font-size', '12px');
    svg.append('text').text('fewest runs lost').attr('x', mg.l).attr('y', 12).style('fill', cssv('--muted')).style('font-size', '12px');
    const g = svg.append('g').selectAll('g').data(rows).join('g').attr('transform', (r) => `translate(0,${y(r.team)})`);
    g.append('text').text((r) => r.team).attr('x', mg.l - 8).attr('y', y.bandwidth() / 2).attr('dy', '0.35em').attr('text-anchor', 'end').style('fill', cssv('--ink2')).style('font-size', '12px');
    g.append('rect').attr('x', x(0)).attr('width', (r) => x(r.mix) - x(0)).attr('height', y.bandwidth()).attr('rx', 2).style('fill', cssv('--accent'));
    g.append('rect').attr('x', (r) => x(r.calling)).attr('width', (r) => x(0) - x(r.calling)).attr('height', y.bandwidth()).attr('rx', 2).style('fill', cssv('--accent2'));
    g.append('line').attr('x1', (r) => x(r.calling - r.se_calling)).attr('x2', (r) => x(Math.min(0.02, r.calling + r.se_calling))).attr('y1', y.bandwidth() / 2).attr('y2', y.bandwidth() / 2).style('stroke', cssv('--ink2')).style('stroke-width', 1);
    g.append('rect').attr('x', mg.l).attr('width', W - mg.l - mg.r).attr('y', -2).attr('height', y.bandwidth() + 4).style('fill', 'transparent')
      .on('pointerenter pointermove', (ev, r) => tip.show(ev, r.team, [`Runs lost to the best pitch: ${f2(r.gap)} per 100 pitches`, `Pitch mix part: ${f2(r.mix)}`,
        `Calling part: ${sg(r.calling, 3)} (± ${f3(r.se_calling)})`, `${f0(r.pitches)} pitches`]))
      .on('pointerleave', tip.hide);
  }

  // ================= LADDER =================
  const LAD = new Map(D.ladder.map((r) => [r.rung, r]));
  const LMETA = {
    plan: ['One mix per pitcher side', 'o', [8, 4, 'start']], tree_d1: ['Tree on dugout information, depth 1', 'o'], tree_d2: ['Trees on dugout information, depths 1–5', 'o', [-9, 4, 'end']],
    tree_d3: ['Tree, depth 3', 'o'], tree_d4: ['Tree, depth 4', 'o'], tree_d5: ['Tree on dugout information, depth 5', 'o'],
    count: ['Count tree', 'o'], card8_digits: ['Averaged count card', 'd', [10, 24, 'start']], card8_k10_digits: ['Averaged card, heavier shrinkage', 'o'],
    card12_digits: ['Card with a cell per count', 'o'], hitter_d3: ['Tree on hitter traits', 'o'], card8_batter_digits: ['Averaged card + pre-game batter rows', 'd', [-10, 18, 'end']],
    card8_opt_digits: ['Value-optimized count card', 'd', [-12, -10, 'end']], card8_game_digits: ['One line per game (in-game)', 'i', [10, 4, 'start']],
    card8_matchup_digits: ["Rows from the game's own situations (in-game)", 'i', [-12, 4, 'end']]
  };
  function drawLadder() {
    const el = $('ladder-chart'); el.replaceChildren();
    const W = Math.max(300, el.clientWidth), mg = { t: 16, r: 18, b: 44, l: 44 }, ph = Math.min(430, Math.max(280, W * 0.5));
    const x = d3.scaleLog([0.8, 70], [mg.l, W - mg.r]), y = d3.scaleLinear([0, 84], [mg.t + ph, mg.t]);
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${ph + mg.t + mg.b}`);
    const xt = [1, 2, 5, 10, 20, 50];
    svg.append('g').selectAll('line').data(y.ticks(6)).join('line').attr('class', 'gridline').attr('x1', mg.l).attr('x2', W - mg.r).attr('y1', (d) => y(d)).attr('y2', (d) => y(d));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${mg.t + ph})`).call(d3.axisBottom(x).tickValues(xt).tickFormat(d3.format('d')).tickSizeOuter(0));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(${mg.l},0)`).call(d3.axisLeft(y).ticks(6).tickFormat((d) => d + '%').tickSizeOuter(0));
    svg.append('text').text('Printed lines per pitcher and batter side (log scale)').attr('x', (mg.l + W - mg.r) / 2).attr('y', mg.t + ph + 36).attr('text-anchor', 'middle').style('fill', cssv('--muted')).style('font-size', '12.5px');
    const narrow = W < 640;
    const MOB = { plan: ['One mix per side', [8, 4, 'start']], card8_digits: ['Averaged card', [8, 20, 'start']], card8_opt_digits: ['Optimized card', [-9, -9, 'end']],
      card8_matchup_digits: ['In-game rows', [-10, 4, 'end']] };
    const pts = Object.entries(LMETA).filter(([k]) => LAD.has(k)).map(([k, m]) => ({ k, ...LAD.get(k), lab: m[0], kind: m[1],
      ann: narrow ? (MOB[k] ? MOB[k][1] : null) : m[2], short: narrow && MOB[k] ? MOB[k][0] : m[0] }));
    const c = (d) => d.kind === 'd' ? cssv('--accent') : cssv('--gray');
    const show = (ev, d) => tip.show(ev, d.lab, [`Keeps ${pc(d.kept)} of the live model's value (${pc(d.kept_lo)}–${pc(d.kept_hi)})`,
      `${f1(d.leaves)} printed lines per side`, d.gain !== undefined ? `Realized: ${sg(d.gain)} runs per 100 PA (${sg(d.lo)} to ${sg(d.hi)})` : '']);
    const order = pts.slice().sort((a, b) => (a.kind === 'd') - (b.kind === 'd'));
    svg.append('g').selectAll('line').data(order).join('line').attr('x1', (d) => x(d.leaves)).attr('x2', (d) => x(d.leaves)).attr('y1', (d) => y(100 * d.kept_lo)).attr('y2', (d) => y(100 * d.kept_hi)).style('stroke', c).style('stroke-width', 2);
    svg.append('g').selectAll('circle').data(order).join('circle').attr('cx', (d) => x(d.leaves)).attr('cy', (d) => y(100 * d.kept)).attr('r', (d) => d.kind === 'o' && !d.ann ? 4.5 : 6.5)
      .style('fill', (d) => d.kind === 'i' ? cssv('--panel') : c(d)).style('stroke', (d) => d.kind === 'i' ? cssv('--gray') : cssv('--panel')).style('stroke-width', (d) => d.kind === 'i' ? 2 : 1.5);
    const lab = svg.append('g').selectAll('text').data(pts.filter((d) => d.ann)).join('text').text((d) => d.short)
      .attr('x', (d) => x(d.leaves) + d.ann[0]).attr('y', (d) => y(100 * d.kept) + d.ann[1]).attr('text-anchor', (d) => d.ann[2])
      .style('fill', (d) => d.kind === 'd' ? cssv('--ink') : cssv('--ink2')).style('font-size', '12px').style('font-weight', (d) => d.kind === 'd' ? 600 : 400);
    const bt = D.backtest.find((r) => r.rung === 'binder');
    if (bt) {
      const bx = x(41.18 * 1.18), by = y(100 * bt.kept);
      svg.append('line').attr('x1', bx).attr('x2', bx).attr('y1', y(100 * bt.kept_lo)).attr('y2', y(100 * bt.kept_hi)).style('stroke', cssv('--accent')).style('stroke-width', 2);
      svg.append('path').attr('d', d3.symbol(d3.symbolDiamond, 130)()).attr('transform', `translate(${bx},${by})`).style('fill', cssv('--accent')).style('stroke', cssv('--panel')).style('stroke-width', 1.5);
      svg.append('text').text(narrow ? 'Binder (backtest)' : 'Binder as printed, rebuilt each morning (backtest)').attr('x', bx - 12).attr('y', by - 4).attr('text-anchor', 'end').style('fill', cssv('--ink')).style('font-size', '12px').style('font-weight', 600);
      svg.append('rect').attr('x', bx - 12).attr('y', by - 12).attr('width', 24).attr('height', 24).style('fill', 'transparent')
        .on('pointerenter pointermove', (ev) => tip.show(ev, 'Binder as printed (backtest)', [`Keeps ${pc(bt.kept)} (${pc(bt.kept_lo)}–${pc(bt.kept_hi)}) on 12 games`, 'A different sample from the league-wide ladder']))
        .on('pointerleave', tip.hide);
    }
    svg.append('g').selectAll('circle').data(pts).join('circle').attr('cx', (d) => x(d.leaves)).attr('cy', (d) => y(100 * d.kept)).attr('r', 12).style('fill', 'transparent')
      .on('pointerenter pointermove', show).on('pointerleave', tip.hide);
  }

  // ================= BACKTEST TABLE =================
  (function backtest() {
    const lab = { live: 'Live model (what an in-game screen could run)', binder: 'Binder as printed, rebuilt each morning', card8_matchup_digits: "Rows from the game's own situations (in-game comparison)",
      card8_opt_digits: 'Value-optimized count card', card8_digits: 'Averaged count card', card8_batter_digits: 'Averaged card + pre-game batter rows', count: 'Count tree', plan: 'One mix per pitcher side' };
    const rows = Object.keys(lab).map((k) => D.backtest.find((r) => r.rung === k)).filter(Boolean);
    const t = $('bt-table');
    t.append(thead([['Design', 'l'], ['Model value, runs /100 PA'], ['Share of live kept (95% CI)'], ["Binder's lead, runs /100 PA (95% CI)"]]));
    t.append(h('tbody', null, rows.map((r) => {
      const lead = r.vs === null ? '—' : `${sg(-r.vs)} (${sg(-r.vs_hi)} to ${sg(-r.vs_lo)})`;
      return h('tr', null, td(lab[r.rung], 'l' + (r.rung === 'binder' ? ' em' : '')), td(f2(r.model), r.rung === 'binder' ? 'em' : ''),
        td(r.rung === 'live' ? '100%' : `${pc(r.kept)} (${pc(r.kept_lo)}–${pc(r.kept_hi)})`, r.rung === 'binder' ? 'em' : ''), td(r.rung === 'binder' || r.rung === 'live' ? '—' : lead));
    })));
  })();

  // ================= BINDER VIEWER =================
  const BV = { g: 0, p: 0, side: '0' };
  const games = D.binders.slice().sort((a, b) => a.date.localeCompare(b.date) || a.game_pk - b.game_pk);
  const mdy = (s) => new Date(s + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  function gameLabel(g, i) {
    const dh = games.filter((x) => x.date === g.date).length > 1 ? ` (game ${games.filter((x) => x.date === g.date).indexOf(g) + 1})` : '';
    return `${mdy(g.date)}${dh} · BAL ${g.home === 'BAL' ? 'vs' : 'at'} ${g.opp}`;
  }
  const sideName = (hand, side) => (side === '1') === (hand === 'R') ? 'vs RHB' : 'vs LHB';
  const digitsOf = (rng) => { const [a, b] = String(rng).split('-').map(Number); return (b === undefined ? a : b) - a + 1; };
  function strip(cells) {
    return h('div', { class: 'strip' }, cells.map(([pt, rng]) => {
      const n = digitsOf(rng);
      const seg = h('div', { class: 'seg', style: `flex:${n} 1 0;background:${col(pt)};color:${ink(col(pt))}`, title: `${NAMES[pt] || pt}: digits ${rng.replace('-', '–')} (${n * 10}%)` },
        n >= 2 ? `${pt} ${rng.replace('-', '–')}` : pt);
      return seg;
    }));
  }
  function cardEl(cells) {
    return h('div', { class: 'card' }, h('div', { class: 'digits' }, h('span'), ...d3.range(10).map((d) => h('span', null, d))),
      cells.map((c, i) => h('div', { class: 'crow' }, h('span', { class: 'cl' }, D.cells[i]), strip(c))));
  }
  function drawBinder() {
    const g = games[BV.g]; const p = g.pitchers[BV.p];
    $('bv-head').textContent = `${games.length} games · September 11–23, 2026`;
    const sel = $('bv-pitcher');
    sel.replaceChildren(...g.pitchers.map((q, i) => new Option(`${q.name} · ${q.role} · ${f1(q.xbf)} expected batters`, String(i))));
    sel.value = String(BV.p);
    const sides = Object.keys(p.cards).sort();
    if (!sides.includes(BV.side)) BV.side = sides[0] || '0';
    $('bv-side').replaceChildren(...['0', '1'].filter((s) => sides.includes(s)).map((s) => {
      const b = h('button', { type: 'button', role: 'tab', 'aria-selected': String(s === BV.side) }, sideName(p.hand, s));
      b.onclick = () => { BV.side = s; drawBinder(); }; return b;
    }));
    const kept = g.bt.binder / g.bt.live;
    const st = [['Binder kept, this game', pc(kept), `of the live model's value on ${g.bt.npa} PA`], ['Optimized card, same PA', pc(g.bt.card_opt / g.bt.live), 'card alone, no hitter rows'],
      ['Averaged card, same PA', pc(g.bt.card / g.bt.live), 'the first card design'], ['Pitches graded', f0(g.grade.pitches), `${pc(g.grade.covered)} from a pitcher with a page`],
      ['Ranges hit', pc(g.grade.in_card), 'of pitches thrown had a range in their cell']];
    $('bv-stats').replaceChildren(...st.map(([k, v, s]) => h('div', { class: 'stat' }, h('span', { class: 'k' }, k), h('span', { class: 'v' }, v), h('span', { class: 'k' }, s))));
    const card = p.cards[BV.side];
    $('bv-cardtitle').textContent = `${p.name} · ${p.hand}HP · count card ${sideName(p.hand, BV.side)}`;
    $('bv-card').replaceChildren(card ? cardEl(card.cells) : h('p', { class: 'msg' }, 'No card for this side.'));
    const rows = p.rows.filter((r) => String(r.side) === BV.side);
    const rowIds = new Set(rows.map((r) => r.batter));
    const lu = new Map(g.lineup.map((b) => [b.id, b]));
    $('bv-lineup').replaceChildren(...(card ? card.batters : []).map((id) => lu.get(id)).filter(Boolean).sort((a, b) => a.slot - b.slot)
      .map((b) => h('span', { class: 'chip' + (rowIds.has(b.id) ? ' row' : '') }, `${b.slot}. ${b.name} (${b.bats})`)));
    $('bv-rows').replaceChildren(...rows.map((r) => {
      const b = lu.get(r.batter) || { name: String(r.batter), bats: '' };
      return h('details', { class: 'rowd' }, h('summary', null, `${b.name} · own row, ${sg(r.gain)} runs per 100 pitches over the card`), cardEl(r.cells));
    }));
    if (!rows.length) $('bv-rows').append(h('p', { class: 'msg' }, 'Every hitter on this side uses the card.'));
  }
  (function initBinder() {
    const gs = $('bv-game');
    gs.replaceChildren(...games.map((g, i) => new Option(gameLabel(g, i), String(i))));
    const start = games.findIndex((g) => g.game_pk === 824785);
    BV.g = start >= 0 ? start : 0;
    const sp = games[BV.g].pitchers.findIndex((p) => p.role === 'SP'); BV.p = sp >= 0 ? sp : 0;
    gs.value = String(BV.g);
    gs.onchange = (e) => { BV.g = +e.target.value; const s = games[BV.g].pitchers.findIndex((p) => p.role === 'SP'); BV.p = s >= 0 ? s : 0; drawBinder(); };
    $('bv-pitcher').onchange = (e) => { BV.p = +e.target.value; drawBinder(); };
    drawBinder();
  })();

  // ================= ROBUSTNESS SPLITS =================
  const RGROUPS = [['', [['all', 'All plate appearances']]], ['Role', [['starter', 'Starters'], ['reliever', 'Relievers']]],
    ['Batter side', [['same_hand', 'Same hand'], ['opposite_hand', 'Opposite hand']]],
    ['Times through the order', [['tto_1', 'First'], ['tto_2', 'Second'], ['tto_3plus', 'Third or more']]],
    ['Runners', [['bases_empty', 'Bases empty'], ['runners_on', 'Runners on']]],
    ['Leverage', [['late_close', 'Late and close'], ['not_late_close', 'Everything else']]],
    ['Date', [['before_aug15', 'Before Aug 15'], ['from_aug15', 'From Aug 15']]]];
  const RB = new Map(D.robust.map((r) => [r.split + '|' + r.policy, r]));
  const ci = (v, lo, hi) => `${sg(v)} (${sg(lo)} to ${sg(hi)})`;
  function drawRobust() {
    const el = $('robust-chart'); el.replaceChildren();
    const W = Math.max(320, el.clientWidth), narrow = W < 560;
    const mg = { t: 8, r: 14, b: 40, l: narrow ? 118 : 190 }, rh = 26, gh = 22;
    const items = [];
    let yy = mg.t;
    for (const [g, list] of RGROUPS) {
      if (g) { items.push({ head: g, y: yy + gh - 7 }); yy += gh; }
      for (const [k, lab] of list) { items.push({ k, lab, y: yy + rh / 2, c: RB.get(k + '|card'), l: RB.get(k + '|live') }); yy += rh; }
    }
    const H = yy + mg.b;
    const x = d3.scaleLinear([-2.5, 4.2], [mg.l, W - mg.r]);
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`);
    svg.append('g').selectAll('line').data(x.ticks(7)).join('line').attr('class', 'gridline').attr('x1', (d) => x(d)).attr('x2', (d) => x(d)).attr('y1', mg.t).attr('y2', H - mg.b);
    svg.append('line').attr('x1', x(0)).attr('x2', x(0)).attr('y1', mg.t).attr('y2', H - mg.b).style('stroke', cssv('--ink2'));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - mg.b})`).call(d3.axisBottom(x).ticks(7).tickSizeOuter(0));
    svg.append('text').text('Runs saved per 100 PA').attr('x', W - mg.r).attr('y', H - 4).attr('text-anchor', 'end').style('fill', cssv('--muted')).style('font-size', '12px');
    const heads = items.filter((d) => d.head), rows = items.filter((d) => d.k);
    svg.append('g').selectAll('text').data(heads).join('text').text((d) => d.head.toUpperCase()).attr('x', 0).attr('y', (d) => d.y)
      .style('fill', cssv('--muted')).style('font-size', '10.5px').style('letter-spacing', '.06em');
    const g = svg.append('g').selectAll('g').data(rows).join('g').attr('transform', (d) => `translate(0,${d.y})`);
    g.append('text').text((d) => d.lab).attr('x', narrow ? 0 : 12).attr('dy', '0.35em').style('fill', cssv('--ink')).style('font-size', '12.5px');
    [['c', -4.5, '--accent'], ['l', 4.5, '--accent2']].forEach(([f, dy, cv]) => {
      g.append('line').attr('x1', (d) => x(d[f].lo)).attr('x2', (d) => x(d[f].hi)).attr('y1', dy).attr('y2', dy).style('stroke', cssv(cv)).style('stroke-width', 2).style('stroke-linecap', 'round');
      g.append('circle').attr('cx', (d) => x(d[f].dr)).attr('cy', dy).attr('r', 4.5).style('fill', cssv(cv)).style('stroke', cssv('--panel')).style('stroke-width', 2);
    });
    g.append('rect').attr('x', 0).attr('width', W).attr('y', -rh / 2).attr('height', rh).style('fill', 'transparent')
      .on('pointerenter pointermove', (ev, d) => tip.show(ev, d.lab + (d.k === 'all' ? '' : ` · ${(RGROUPS.find((q) => q[1].some((z) => z[0] === d.k)) || [''])[0].toLowerCase()}`), [
        `${f0(d.c.pas)} plate appearances`, `Count card: ${ci(d.c.dr, d.c.lo, d.c.hi)} · model ${f2(d.c.model)}`, `Live model: ${ci(d.l.dr, d.l.lo, d.l.hi)} · model ${f2(d.l.model)}`,
        `Card minus live: ${ci(d.c.vs, d.c.vs_lo, d.c.vs_hi)}`]))
      .on('pointerleave', tip.hide);
  }

  // ================= GAME PLANS: REALIZED =================
  const PLAB = { card: 'Count card (frozen, τ 0.01)', card_sharp: 'Sharper card (τ 0.0025)', card_sharper: 'Sharper card (τ 0.001)',
    hybrid70: 'Hybrid: top pitch outright where card ≥70%', blend_tree: 'Half game-plan pitch, half card', tree_top: 'Game-plan tree: one pitch per leaf',
    card_top: "Card's top pitch in every count", best_pitch: "Model's best pitch in every situation", tree_matched: 'Calls matched to the mix per leaf (binder v1)' };
  function drawPlans() {
    const el = $('plans-chart'); el.replaceChildren();
    const W = Math.max(320, el.clientWidth), narrow = W < 700;
    const rh = narrow ? 46 : 30, mg = { t: 22, r: 58, b: 40, l: narrow ? 10 : 340 };
    const rows = D.plans.map((r, i) => ({ ...r, lab: PLAB[r.plan], y: mg.t + i * rh + (narrow ? 30 : rh / 2) }));
    const H = mg.t + rows.length * rh + mg.b;
    const x = d3.scaleLinear([-3, 4], [mg.l, W - mg.r]);
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`);
    svg.append('g').selectAll('line').data(x.ticks(7)).join('line').attr('class', 'gridline').attr('x1', (d) => x(d)).attr('x2', (d) => x(d)).attr('y1', mg.t - 6).attr('y2', H - mg.b);
    svg.append('line').attr('x1', x(0)).attr('x2', x(0)).attr('y1', mg.t - 6).attr('y2', H - mg.b).style('stroke', cssv('--ink2'));
    const card = rows.find((r) => r.plan === 'card');
    svg.append('line').attr('x1', x(card.dr)).attr('x2', x(card.dr)).attr('y1', mg.t - 6).attr('y2', H - mg.b).style('stroke', cssv('--gray')).style('stroke-dasharray', '5 3');
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - mg.b})`).call(d3.axisBottom(x).ticks(7).tickSizeOuter(0));
    svg.append('text').text('Runs saved per 100 PA').attr('x', W - mg.r).attr('y', H - 4).attr('text-anchor', 'end').style('fill', cssv('--muted')).style('font-size', '12px');
    svg.append('text').text('One pitch').attr('x', W).attr('y', 12).attr('text-anchor', 'end').style('fill', cssv('--muted')).style('font-size', '11.5px');
    const g = svg.append('g').selectAll('g').data(rows).join('g').attr('transform', (d) => `translate(0,${d.y})`);
    g.append('text').text((d) => d.lab).attr('x', narrow ? 0 : mg.l - 12).attr('y', narrow ? -15 : 0).attr('dy', '0.35em').attr('text-anchor', narrow ? 'start' : 'end')
      .style('fill', cssv('--ink')).style('font-size', '12.5px').style('font-weight', (d) => d.plan === 'card' ? 600 : 400);
    g.append('line').attr('x1', (d) => x(d.dr_lo)).attr('x2', (d) => x(d.dr_hi)).style('stroke', cssv('--accent')).style('stroke-width', 2).style('stroke-linecap', 'round');
    g.append('circle').attr('cx', (d) => x(d.ips)).attr('r', 4.5).style('fill', cssv('--panel')).style('stroke', cssv('--ink2')).style('stroke-width', 1.5);
    g.append('circle').attr('cx', (d) => x(d.dr)).attr('r', 5.5).style('fill', cssv('--accent')).style('stroke', cssv('--panel')).style('stroke-width', 2);
    g.append('text').text((d) => pc(d.concrete)).attr('x', W).attr('dy', '0.35em').attr('text-anchor', 'end').style('fill', cssv('--ink2')).style('font-size', '12px').style('font-variant-numeric', 'tabular-nums');
    g.append('rect').attr('x', 0).attr('width', W).attr('y', narrow ? -30 : -rh / 2).attr('height', rh).style('fill', 'transparent')
      .on('pointerenter pointermove', (ev, d) => tip.show(ev, d.lab, [
        `Doubly robust: ${ci(d.dr, d.dr_lo, d.dr_hi)}`, `Model-free: ${ci(d.ips, d.ips_lo, d.ips_hi)}`,
        d.plan === 'card' ? 'The reference design' : `Over the card: ${ci(d.dr_vs_card, d.dr_vs_card_lo, d.dr_vs_card_hi)}; model-free ${ci(d.ips_vs_card, d.ips_vs_card_lo, d.ips_vs_card_hi)}`,
        `First half ${sg(d.dr_h1)} · second half ${sg(d.dr_h2)}`, `Model's own value ${sg(d.model)} · effective sample ${pc(d.ess)}`,
        `Names one pitch in ${pc(d.concrete)} of situations`]))
      .on('pointerleave', tip.hide);
  }

  // ================= GAME PLANS: SIMULATION =================
  const SIMS = [['card', 'Count card (frozen)', 'Count card', '--accent'], ['hybrid70', 'Hybrid: top pitch outright where the card ≥70%', 'Hybrid', '--accent2'],
    ['tree_top', 'Game-plan tree', 'Game-plan tree', '--s3'], ['card_top', "Card's top pitch in every count", "Card's top pitch", '--s4'],
    ['best_pitch', 'Best pitch in every situation', 'Best pitch', '--s5']];
  const SIM_LIVE = ['live', 'Live model (needs a screen)', 'Live model', '--gray'];
  const WLAB = { perpitch_post: 'Calibrated after the ban (0.47)', perpitch_pre: 'Calibrated before the ban (0.26)', model: 'Model at face value' };
  let SIMW = 'perpitch_post';
  (function simTabs() {
    $('sim-world').replaceChildren(...Object.entries(WLAB).map(([k, lab]) => {
      const b = h('button', { type: 'button', role: 'tab', 'aria-selected': String(k === SIMW) }, lab);
      b.onclick = () => { SIMW = k; [...$('sim-world').children].forEach((c) => c.setAttribute('aria-selected', String(c === b))); drawSim(); };
      return b;
    }));
    $('sim-legend').replaceChildren(...[...SIMS, SIM_LIVE].map(([k, lab, , cv]) => h('span', { class: 'k' },
      h('span', { class: 'sw' + (k === 'live' ? ' dash' : ''), style: `background:var(${cv})` }), lab)));
  })();
  function drawSim() {
    const el = $('sim-chart'); el.replaceChildren();
    const W = Math.max(320, el.clientWidth), narrow = W < 640;
    const mg = { t: 14, r: narrow ? 14 : 128, b: 44, l: 44 }, ph = Math.min(380, Math.max(240, W * 0.42));
    const S = D.sim[SIMW], A = D.adj, all = [...SIMS, SIM_LIVE].flatMap(([k]) => S[k]);
    const x = d3.scaleLinear([0, 2], [mg.l, W - mg.r]), y = d3.scaleLinear(d3.extent([0, ...all]), [mg.t + ph, mg.t]).nice();
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${ph + mg.t + mg.b}`);
    svg.append('g').selectAll('line').data(y.ticks(6)).join('line').attr('class', 'gridline').attr('x1', mg.l).attr('x2', W - mg.r).attr('y1', (d) => y(d)).attr('y2', (d) => y(d));
    svg.append('line').attr('x1', mg.l).attr('x2', W - mg.r).attr('y1', y(0)).attr('y2', y(0)).style('stroke', cssv('--ink2'));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${mg.t + ph})`).call(d3.axisBottom(x).tickValues([0, 0.25, 0.5, 1, 1.5, 2]).tickFormat(d3.format('~g')).tickSizeOuter(0));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(${mg.l},0)`).call(d3.axisLeft(y).ticks(6).tickSizeOuter(0));
    svg.append('text').text(narrow ? 'Hitter adjustment' : 'Hitter adjustment (1 = they know the plan like today’s tendencies)').attr('x', (mg.l + W - mg.r) / 2).attr('y', mg.t + ph + 36).attr('text-anchor', 'middle').style('fill', cssv('--muted')).style('font-size', '12.5px');
    const line = d3.line().x((d, i) => x(A[i])).y((d) => y(d));
    const series = [SIM_LIVE, ...SIMS];
    svg.append('g').selectAll('path').data(series).join('path').attr('d', ([k]) => line(S[k])).style('fill', 'none').style('stroke', ([, , , cv]) => cssv(cv))
      .style('stroke-width', 2).style('stroke-dasharray', ([k]) => k === 'live' ? '5 3' : null);
    svg.append('g').selectAll('g').data(SIMS).join('g').selectAll('circle').data(([k, , , cv]) => S[k].map((v, i) => ({ v, i, cv }))).join('circle')
      .attr('cx', (d) => x(A[d.i])).attr('cy', (d) => y(d.v)).attr('r', 4).style('fill', (d) => cssv(d.cv)).style('stroke', cssv('--panel')).style('stroke-width', 2);
    if (!narrow) {                                                     // direct labels at the right end, pushed apart
      const ends = series.map(([k, , short, cv]) => ({ k, short, cv, y: y(S[k][S[k].length - 1]) })).sort((a, b) => a.y - b.y);
      for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
      svg.append('g').selectAll('text').data(ends).join('text').text((d) => d.short).attr('x', W - mg.r + 8).attr('y', (d) => d.y).attr('dy', '0.35em')
        .style('fill', cssv('--ink')).style('font-size', '12px');
    }
    const cross = svg.append('line').attr('y1', mg.t).attr('y2', mg.t + ph).style('stroke', cssv('--ink2')).style('stroke-dasharray', '3 3').style('opacity', 0);
    svg.append('rect').attr('x', mg.l).attr('y', mg.t).attr('width', W - mg.l - mg.r).attr('height', ph).style('fill', 'transparent')
      .on('pointerenter pointermove', (ev) => {
        const [mx] = d3.pointer(ev); const i = d3.leastIndex(A, (a) => Math.abs(x(a) - mx));
        cross.attr('x1', x(A[i])).attr('x2', x(A[i])).style('opacity', 1);
        tip.show(ev, `Adjustment ${A[i]}`, [...SIMS, SIM_LIVE].map(([k, lab]) => `${lab}: ${sg(S[k][i])}`));
      })
      .on('pointerleave', () => { cross.style('opacity', 0); tip.hide(); });
    const BR = [['tree_top', 'Game-plan tree'], ['card_top', "Card's top pitch in every count"], ['blend_tree', 'Half game-plan pitch, half card'],
      ['hybrid70', 'Hybrid: top pitch where the card ≥70%'], ['best_pitch', 'Best pitch in every situation'], ['card_sharp', 'Sharper card (τ 0.0025)']];
    const ws = Object.keys(WLAB);
    $('be-table').replaceChildren(h('thead', null, h('tr', null, h('th', { class: 'l' }, 'Plan'), ...ws.map((w) => h('th', { class: w === SIMW ? 'sel' : null }, WLAB[w])))),
      h('tbody', null, BR.map(([k, lab]) => h('tr', null, td(lab, 'l'), ...ws.map((w) => td(f2(D.breakeven[w][k]), w === SIMW ? 'sel em' : null))))));
  }

  // ================= LEARNING SPEED =================
  const LBIN = { '(150,300]': '150–300', '(300,600]': '300–600', '(600,1.2e+03]': '600–1,200', '(1.2e+03,Inf]': '1,200+' };
  function drawLearn() {
    const el = $('learn-chart'); el.replaceChildren();
    const rows = D.learning.filter((r) => r.clock === 'league').map((r) => ({ ...r, lab: LBIN[r.bin] || r.bin }));
    const W = Math.max(300, el.clientWidth), mg = { t: 12, r: 14, b: 44, l: 44 }, ph = Math.min(300, Math.max(220, W * 0.42));
    const x = d3.scaleBand(rows.map((r) => r.lab), [mg.l, W - mg.r]).padding(0.5), y = d3.scaleLinear([-2.75, 1.25], [mg.t + ph, mg.t]);
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${ph + mg.t + mg.b}`);
    svg.append('g').selectAll('line').data(y.ticks(6)).join('line').attr('class', 'gridline').attr('x1', mg.l).attr('x2', W - mg.r).attr('y1', (d) => y(d)).attr('y2', (d) => y(d));
    const [r0, r1] = D.learning_ref;
    svg.append('rect').attr('x', mg.l).attr('width', W - mg.l - mg.r).attr('y', y(r1) - 1).attr('height', Math.max(3, y(r0) - y(r1) + 2)).style('fill', cssv('--accent2')).style('opacity', 0.35);
    svg.append('text').text(`Full learning at the model's slope (+${r0.toFixed(2)} to +${r1.toFixed(2)})`).attr('x', W - mg.r - 4).attr('y', y(r1) - 7).attr('text-anchor', 'end').style('fill', cssv('--ink2')).style('font-size', '12px');
    svg.append('line').attr('x1', mg.l).attr('x2', W - mg.r).attr('y1', y(0)).attr('y2', y(0)).style('stroke', cssv('--ink2'));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${mg.t + ph})`).call(d3.axisBottom(x).tickSizeOuter(0));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(${mg.l},0)`).call(d3.axisLeft(y).ticks(6).tickSizeOuter(0));
    svg.append('text').text('Pitches to that side since the change was set').attr('x', (mg.l + W - mg.r) / 2).attr('y', mg.t + ph + 36).attr('text-anchor', 'middle').style('fill', cssv('--muted')).style('font-size', '12.5px');
    const g = svg.append('g').selectAll('g').data(rows).join('g').attr('transform', (d) => `translate(${x(d.lab) + x.bandwidth() / 2},0)`);
    g.append('line').attr('y1', (d) => y(d.lo)).attr('y2', (d) => y(d.hi)).style('stroke', cssv('--accent')).style('stroke-width', 2).style('stroke-linecap', 'round');
    g.append('circle').attr('cy', (d) => y(d.est)).attr('r', 5.5).style('fill', cssv('--accent')).style('stroke', cssv('--panel')).style('stroke-width', 2);
    g.append('rect').attr('x', -x.bandwidth()).attr('width', 2 * x.bandwidth()).attr('y', mg.t).attr('height', ph).style('fill', 'transparent')
      .on('pointerenter pointermove', (ev, d) => tip.show(ev, `${d.lab} pitches since`, [`${ci(d.est, d.lo, d.hi)} runs per 100 pitches`, 'per unit of usage change, relative to the first 150']))
      .on('pointerleave', tip.hide);
  }

  // ================= RECALIBRATION TABLE =================
  (function recal() {
    const lab = { live: 'Live model (current)', live_cal: 'Live, calibrated before the ban (pitcher 0.50, count 0, situation 0.30)', live_uni: 'Live, one slope for every level (0.26)',
      live_cal_post: 'Live, calibrated after the ban (in sample)', live_cell: 'Live without situation detail', card: 'Count card (current)',
      card_cal: 'Card from calibrated values', card_cell: 'Card without situation detail' };
    const t = $('recal-table');
    t.append(thead([['Rule', 'l'], ['Realized, runs /100 PA'], ['vs current (95% CI)'], ['Usage moved']]));
    t.append(h('tbody', null, D.recal.map((r) => h('tr', null, td(lab[r.policy], 'l' + (r.vs === undefined ? ' em' : '')), td(sg(r.dr), r.vs === undefined ? 'em' : ''),
      td(r.vs === undefined ? '—' : ci(r.vs, r.vs_lo, r.vs_hi)), td(pc(r.moved))))));
  })();

  // ---- boot and resize ----
  const drawNew = () => { drawRobust(); drawPlans(); drawSim(); drawLearn(); };
  drawSelect(); drawPitcher(); drawTeams(); drawLadder(); drawNew();
  let rt = null, lastW = window.innerWidth;
  window.addEventListener('resize', () => {
    if (Math.abs(window.innerWidth - lastW) < 4) return; lastW = window.innerWidth;
    clearTimeout(rt); rt = setTimeout(() => { drawTeams(); drawLadder(); drawNew(); if (!$('ex-p').hidden) { drawMv(); drawLoc(); drawRel(); if (!$('ex-sit').hidden) drawSits(); } }, 150);
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { drawTeams(); drawLadder(); drawNew(); drawPitcher(); });
  new MutationObserver(() => { drawTeams(); drawLadder(); drawNew(); drawPitcher(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
})();
