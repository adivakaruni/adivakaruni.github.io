/* Interactive figures for the compendium. Each widget recomputes its model in the browser.
   Register a new figure as CompWidgets['name'] = mount => { ... } and place it in an entry with
   :::widget{type="name"} ... ::: */
{
  const W = window.CompWidgets = {};
  const NS = 'http://www.w3.org/2000/svg';
  const pct = (x, d = 2) => Number.isFinite(x) ? (100 * x).toFixed(d) + '%' : '–';
  const fx = (x, d = 2) => Number.isFinite(x) ? x.toFixed(d) : '–';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mtx = s => String(s).replace(/\$([^$]+)\$/g, (_, t) => window.CompTex ? window.CompTex(t, false) : t);

  function niceTicks(lo, hi, n = 5) {
    const span = hi - lo || 1, raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(s => s * mag).find(s => span / s <= n) || 10 * mag;
    const out = [];
    for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
    return out;
  }

  /* builds the controls column; returns {values, set, onChange} */
  function controls(host, spec, onChange) {
    const vals = {};
    host.innerHTML = spec.sliders.map(s => `
      <label for="${s.id}"><span class="lv"><span>${mtx(s.label)}</span><output id="${s.id}-o"></output></span>
      <input type="range" id="${s.id}" min="${s.min}" max="${s.max}" step="${s.step}" value="${s.value}"></label>`).join('') +
      `<dl class="readout" id="${spec.prefix}-ro"></dl><button type="button" class="w-reset">Reset</button>`;
    const sync = () => {
      for (const s of spec.sliders) { const el = host.querySelector('#' + s.id); vals[s.key] = +el.value; host.querySelector('#' + s.id + '-o').textContent = s.fmt(+el.value); }
    };
    let raf = 0;
    host.addEventListener('input', () => { sync(); cancelAnimationFrame(raf); raf = requestAnimationFrame(() => onChange(vals)); });
    host.querySelector('.w-reset').addEventListener('click', () => { for (const s of spec.sliders) host.querySelector('#' + s.id).value = s.value; sync(); onChange(vals); });
    sync();
    return { vals, readout: rows => { host.querySelector(`#${spec.prefix}-ro`).innerHTML = rows.map(([k, v, hi]) => `<dt>${mtx(k)}</dt><dd${hi ? ' class="hi"' : ''}>${v}</dd>`).join(''); } };
  }

  function shell(mount, title, sub, legend) {
    mount.innerHTML = `<div class="w-title">${title}</div><p class="w-sub">${mtx(sub)}</p>
      <div class="w-grid"><div class="fig"><svg role="img" aria-label="${title.replace(/<[^>]+>/g, '')}"></svg></div><div class="w-ctl"></div></div>
      ${legend ? `<div class="w-legend">${mtx(legend)}</div>` : ''}`;
    return { svg: mount.querySelector('.fig > svg'), ctl: mount.querySelector('.w-ctl'), fig: mount.querySelector('.fig') };
  }

  /* axes on an svg at its real pixel size; returns scales */
  function axes(svg, xd, yd, o = {}) {
    const Wd = svg.clientWidth || 600, Hd = svg.clientHeight || 340, narrow = Wd < 520;
    const m = { l: o.l ?? 56, r: o.r ?? 18, t: 28, b: 44 };
    const X = v => m.l + (v - xd[0]) / (xd[1] - xd[0]) * (Wd - m.l - m.r);
    const Y = v => Hd - m.b - (v - yd[0]) / (yd[1] - yd[0]) * (Hd - m.t - m.b);
    let xt = niceTicks(xd[0], xd[1], narrow ? 4 : 6), yt = niceTicks(yd[0], yd[1], 5);
    let s = '';
    for (const t of yt) s += `<line x1="${m.l}" x2="${Wd - m.r}" y1="${Y(t)}" y2="${Y(t)}" stroke="var(--grid)" stroke-width="1"/><text x="${m.l - 8}" y="${Y(t) + 4}" text-anchor="end">${(o.yf || String)(t)}</text>`;
    for (const t of xt) s += `<text x="${X(t)}" y="${Hd - m.b + 18}" text-anchor="middle">${(o.xf || String)(t)}</text>`;
    s += `<line x1="${m.l}" x2="${Wd - m.r}" y1="${Hd - m.b}" y2="${Hd - m.b}" stroke="var(--axis)" stroke-width="1"/>`;
    if (o.xl) s += `<text x="${(m.l + Wd - m.r) / 2}" y="${Hd - 6}" text-anchor="middle" class="lab">${o.xl}</text>`;
    if (o.yl) s += `<text x="${m.l}" y="${m.t - 14}" text-anchor="start" class="lab" transform="translate(-${m.l - 4},0)">${o.yl}</text>`;
    return { X, Y, Wd, Hd, m, s, inv: px => xd[0] + (px - m.l) / (Wd - m.l - m.r) * (xd[1] - xd[0]) };
  }
  const path = (pts, X, Y) => pts.reduce((a, p, i) => { if (!p || !Number.isFinite(p[1])) return a + ''; const prev = pts[i - 1]; return a + `${(i === 0 || !prev || !Number.isFinite(prev[1])) ? 'M' : 'L'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`; }, '');

  function hover(svg, fig, onMove) {
    const leave = () => { window.CompTip.hide(); const g = svg.querySelector('.cross'); if (g) g.remove(); };
    svg.addEventListener('pointermove', ev => { const r = svg.getBoundingClientRect(); onMove(ev.clientX - r.left, ev.clientY - r.top, ev.clientX, ev.clientY); });
    svg.addEventListener('pointerleave', leave);
  }
  function observe(fig, draw) { const ro = new ResizeObserver(() => draw()); ro.observe(fig); return ro; }

  /* ---------- II.2.2  Lucas tree: price–dividend ratio against risk aversion ---------- */
  W['lucas-pd'] = mount => {
    const { svg, ctl, fig } = shell(mount, 'Price–dividend ratio of the Lucas tree as risk aversion varies',
      'Power utility and i.i.d. lognormal dividend growth: $v=\\tilde\\beta/(1-\\tilde\\beta)$ with $\\tilde\\beta=\\delta\\, e^{(1-\\gamma)\\mu+\\frac12(1-\\gamma)^2\\sigma^2}$. Where $\\tilde\\beta\\ge 1$ no finite price exists.');
    const C = controls(ctl, { prefix: 'lpd', sliders: [
      { id: 'lpd-g', key: 'g', label: 'Risk aversion γ (marker)', min: 0, max: 10, step: 0.05, value: 3, fmt: v => v.toFixed(2) },
      { id: 'lpd-d', key: 'd', label: 'Discount factor δ', min: 0.90, max: 0.999, step: 0.001, value: 0.97, fmt: v => v.toFixed(3) },
      { id: 'lpd-m', key: 'm', label: 'Mean log growth μ', min: -0.02, max: 0.06, step: 0.001, value: 0.02, fmt: v => pct(v, 1) },
      { id: 'lpd-s', key: 's', label: 'Volatility of log growth σ', min: 0, max: 0.2, step: 0.001, value: 0.05, fmt: v => pct(v, 1) }] }, () => draw());
    const bt = (g, p) => p.d * Math.exp((1 - g) * p.m + 0.5 * (1 - g) ** 2 * p.s ** 2);
    const vOf = (g, p) => { const b = bt(g, p); return b < 1 ? b / (1 - b) : Infinity; };
    function draw() {
      const p = C.vals, gs = [];
      for (let g = 0; g <= 10.0001; g += 0.02) gs.push([g, vOf(g, p)]);
      const fin = gs.filter(q => Number.isFinite(q[1])).map(q => q[1]);
      const cap = 120, ymax = Math.min(cap, Math.max(10, ...fin) * 1.08);
      const A = axes(svg, [0, 10], [0, ymax], { xl: 'Relative risk aversion γ', yl: 'Price–dividend ratio P/D', yf: v => v.toFixed(0) });
      // shade gamma ranges without a finite price
      let shade = '', run = null;
      gs.forEach(([g, v], i) => { if (!Number.isFinite(v) && run === null) run = g; if ((Number.isFinite(v) || i === gs.length - 1) && run !== null) { const g2 = Number.isFinite(v) ? g : 10; shade += `<rect x="${A.X(run)}" y="${A.m.t}" width="${Math.max(1, A.X(g2) - A.X(run))}" height="${A.Hd - A.m.b - A.m.t}" fill="var(--mark-wash)"/><text x="${(A.X(run) + A.X(g2)) / 2}" y="${A.m.t + 18}" text-anchor="middle" class="lab">No finite price</text>`; run = null; } });
      const clipped = gs.map(([g, v]) => [g, Number.isFinite(v) ? Math.min(v, ymax) : NaN]);
      const vg = vOf(p.g, p), logv = p.d / (1 - p.d);
      const vy = Number.isFinite(vg) ? Math.min(vg, ymax) : null;
      svg.innerHTML = shade + A.s +
        `<path d="${path(clipped, A.X, A.Y)}" fill="none" stroke="var(--series1)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>` +
        (logv <= ymax ? `<circle cx="${A.X(1)}" cy="${A.Y(logv)}" r="4" fill="var(--paper)" stroke="var(--ink)" stroke-width="1.5"/><text class="halo lab" x="${A.X(1) + 8}" y="${A.Y(logv) - 8}">log utility: δ/(1−δ) = ${logv.toFixed(1)}</text>` : '') +
        `<line x1="${A.X(p.g)}" x2="${A.X(p.g)}" y1="${A.m.t}" y2="${A.Hd - A.m.b}" stroke="var(--ink2)" stroke-dasharray="0" stroke-width="1" opacity=".5"/>` +
        (vy !== null ? `<circle cx="${A.X(p.g)}" cy="${A.Y(vy)}" r="5" fill="var(--series1)" stroke="var(--paper)" stroke-width="2"/>` : '');
      const b = bt(p.g, p), lnRf = -Math.log(p.d) + p.g * p.m - 0.5 * p.g ** 2 * p.s ** 2;
      C.readout([['$\\tilde\\beta$ at marker', fx(b, 4)], ['P/D at marker', Number.isFinite(vg) ? fx(vg, 2) : 'infinite', true], ['Log risk-free rate', pct(lnRf)], ['Log equity premium $\\gamma\\sigma^2$', pct(p.g * p.s ** 2, 3)]]);
      svg._A = A;
    }
    hover(svg, fig, (px, py, cx, cy) => {
      const A = svg._A; if (!A) return;
      const g = clamp(A.inv(px), 0, 10), v = vOf(g, C.vals);
      window.CompTip.show(`γ = <b>${g.toFixed(2)}</b><br>P/D = <b>${Number.isFinite(v) ? v.toFixed(2) : 'no finite price'}</b>`, cx, cy + 14);
    });
    observe(fig, draw);
  };

  /* ---------- II.2.3  CCAPM: decomposition of the log risk-free rate ---------- */
  W['ccapm-rf'] = mount => {
    const { svg, ctl, fig } = shell(mount, 'What sets the riskless rate in the consumption model',
      'Log risk-free rate $r^f=-\\ln\\delta+\\gamma\\mu-\\tfrac12\\gamma^2\\sigma^2$ with power utility and lognormal consumption growth. Impatience, intertemporal substitution and precautionary saving pull in different directions.',
      `<span><i style="background:var(--ink)"></i>Risk-free rate r<sup>f</sup></span><span><i style="background:var(--series1)"></i>Impatience −ln δ</span><span><i style="background:var(--series2)"></i>Intertemporal substitution γμ</span><span><i style="background:var(--series3)"></i>Precaution −½γ²σ²</span>`);
    const C = controls(ctl, { prefix: 'crf', sliders: [
      { id: 'crf-g', key: 'g', label: 'Risk aversion γ (marker)', min: 0, max: 30, step: 0.1, value: 10, fmt: v => v.toFixed(1) },
      { id: 'crf-d', key: 'd', label: 'Discount factor δ', min: 0.90, max: 1.0, step: 0.001, value: 0.99, fmt: v => v.toFixed(3) },
      { id: 'crf-m', key: 'm', label: 'Mean log consumption growth μ', min: 0, max: 0.04, step: 0.0005, value: 0.018, fmt: v => pct(v, 2) },
      { id: 'crf-s', key: 's', label: 'Volatility of consumption growth σ', min: 0.005, max: 0.08, step: 0.0005, value: 0.036, fmt: v => pct(v, 2) }] }, () => draw());
    function draw() {
      const p = C.vals, G = 30, comp = g => [-Math.log(p.d), g * p.m, -0.5 * g * g * p.s * p.s];
      const series = [[], [], [], []];
      for (let g = 0; g <= G + 1e-9; g += 0.1) { const c = comp(g); series[0].push([g, c[0] + c[1] + c[2]]); series[1].push([g, c[0]]); series[2].push([g, c[1]]); series[3].push([g, c[2]]); }
      const all = series.flat().map(q => q[1]);
      let lo = Math.min(...all), hi = Math.max(...all);
      lo = Math.max(lo, -0.6); hi = Math.min(hi, 0.6);
      const pad = (hi - lo) * 0.06;
      const A = axes(svg, [0, G], [lo - pad, hi + pad], { xl: 'Relative risk aversion γ', yl: 'Contribution to the riskless rate, per year', yf: v => (100 * v).toFixed(0) + '%' });
      const cl = s => s.map(([g, v]) => [g, v < lo - pad || v > hi + pad ? NaN : v]);
      const cols = ['var(--ink)', 'var(--series1)', 'var(--series2)', 'var(--series3)'];
      let s = A.s;
      s += `<line x1="${A.m.l}" x2="${A.Wd - A.m.r}" y1="${A.Y(0)}" y2="${A.Y(0)}" stroke="var(--axis)" stroke-width="1"/>`;
      series.forEach((ser, i) => { s += `<path d="${path(cl(ser), A.X, A.Y)}" fill="none" stroke="${cols[i]}" stroke-width="${i === 0 ? 2.5 : 2}" stroke-linejoin="round" stroke-linecap="round"/>`; });
      const c = comp(p.g), rf = c[0] + c[1] + c[2];
      s += `<line x1="${A.X(p.g)}" x2="${A.X(p.g)}" y1="${A.m.t}" y2="${A.Hd - A.m.b}" stroke="var(--ink2)" stroke-width="1" opacity=".5"/>`;
      if (rf >= lo - pad && rf <= hi + pad) s += `<circle cx="${A.X(p.g)}" cy="${A.Y(rf)}" r="5" fill="var(--ink)" stroke="var(--paper)" stroke-width="2"/>`;
      svg.innerHTML = s;
      C.readout([['Impatience', pct(c[0])], ['Substitution', pct(c[1])], ['Precaution', pct(c[2])], ['Risk-free rate', pct(rf), true], ['Observed mean, 1889–1978', '0.80%'], ['EIS = 1/γ', p.g > 0 ? fx(1 / p.g, 3) : '∞']]);
      svg._A = A;
    }
    hover(svg, fig, (px, py, cx, cy) => {
      const A = svg._A; if (!A) return; const p = C.vals, g = clamp(A.inv(px), 0, 30);
      const a = -Math.log(p.d), b = g * p.m, c = -0.5 * g * g * p.s * p.s;
      window.CompTip.show(`γ = <b>${g.toFixed(1)}</b><br>r<sup>f</sup> = <b>${pct(a + b + c)}</b><br>impatience ${pct(a)} · substitution ${pct(b)} · precaution ${pct(c)}`, cx, cy + 14);
    });
    observe(fig, draw);
  };

  /* ---------- II.1.5  Hansen–Jagannathan: the volatility hurdle for power utility ---------- */
  W['hj-bound'] = mount => {
    const { svg, ctl, fig } = shell(mount, 'How much risk aversion clears the Hansen–Jagannathan hurdle',
      'For power utility with lognormal consumption growth, $\\sigma(M)/\\mathbb E[M]=\\sqrt{e^{\\gamma^2\\sigma^2}-1}$. The bound requires this ratio to be at least the highest Sharpe ratio available in the market.',
      `<span><i style="background:var(--series1)"></i>Volatility ratio of the power-utility discount factor σ(M)/E[M]</span><span><i style="background:var(--mark);height:0;border-top:1.5px dashed var(--mark)"></i>Sharpe ratio to be priced</span>`);
    const C = controls(ctl, { prefix: 'hjb', sliders: [
      { id: 'hjb-sr', key: 'sr', label: 'Sharpe ratio of the market', min: 0.05, max: 1.0, step: 0.005, value: 0.37, fmt: v => v.toFixed(3) },
      { id: 'hjb-s', key: 's', label: 'Volatility of consumption growth σ', min: 0.005, max: 0.06, step: 0.0001, value: 0.0357, fmt: v => pct(v, 2) },
      { id: 'hjb-m', key: 'm', label: 'Mean log consumption growth μ', min: 0, max: 0.04, step: 0.0001, value: 0.018, fmt: v => pct(v, 2) },
      { id: 'hjb-d', key: 'd', label: 'Discount factor δ', min: 0.90, max: 1.0, step: 0.001, value: 0.99, fmt: v => v.toFixed(3) }] }, () => draw());
    const ratio = (g, s) => Math.sqrt(Math.expm1(g * g * s * s));
    function draw() {
      const p = C.vals;
      const gmin = Math.sqrt(Math.log1p(p.sr * p.sr)) / p.s;
      const G = Math.max(20, Math.min(200, Math.ceil(gmin * 1.6 / 10) * 10));
      const pts = []; for (let i = 0; i <= 400; i++) { const g = G * i / 400; pts.push([g, ratio(g, p.s)]); }
      const ymax = Math.max(p.sr * 1.8, 0.2);
      const A = axes(svg, [0, G], [0, ymax], { xl: 'Relative risk aversion γ', yl: 'σ(M)/E[M]', yf: v => v.toFixed(2) });
      const cl = pts.map(([g, v]) => [g, v > ymax ? NaN : v]);
      let s = `<rect x="${A.X(gmin)}" y="${A.m.t}" width="${Math.max(0, A.X(G) - A.X(gmin))}" height="${A.Hd - A.m.b - A.m.t}" fill="var(--accent-wash)" opacity=".7"/>` + A.s;
      s += `<text class="halo lab" x="${A.X(gmin) + 8}" y="${A.m.t + 18}">Bound satisfied</text>`;
      s += `<line x1="${A.m.l}" x2="${A.Wd - A.m.r}" y1="${A.Y(p.sr)}" y2="${A.Y(p.sr)}" stroke="var(--mark)" stroke-width="1.5" stroke-dasharray="5 4"/>`;
      s += `<path d="${path(cl, A.X, A.Y)}" fill="none" stroke="var(--series1)" stroke-width="2" stroke-linecap="round"/>`;
      s += `<circle cx="${A.X(gmin)}" cy="${A.Y(p.sr)}" r="5" fill="var(--series1)" stroke="var(--paper)" stroke-width="2"/><text class="halo val" x="${A.X(gmin) + 8}" y="${A.Y(p.sr) + 18}">γ = ${gmin.toFixed(1)}</text>`;
      svg.innerHTML = s;
      const rf = -Math.log(p.d) + gmin * p.m - 0.5 * gmin * gmin * p.s * p.s;
      C.readout([['Smallest γ, exact', fx(gmin, 2), true], ['Approximation $SR/\\sigma$', fx(p.sr / p.s, 2)], ['Log $r^f$ at that $\\gamma$', pct(rf)]]);
      svg._A = A;
    }
    hover(svg, fig, (px, py, cx, cy) => {
      const A = svg._A; if (!A) return; const p = C.vals; const G = A.inv(A.Wd - A.m.r);
      const g = clamp(A.inv(px), 0, G), r = ratio(g, p.s);
      window.CompTip.show(`γ = <b>${g.toFixed(1)}</b><br>σ(M)/E[M] = <b>${r.toFixed(3)}</b> ${r >= p.sr ? '(clears the bound)' : '(fails the bound)'}`, cx, cy + 14);
    });
    observe(fig, draw);
  };

  /* ---------- IV.1.1  Mehra–Prescott admissible region ---------- */
  function mpMoments(beta, alpha, mu, d, phi) {
    const l1 = 1 + mu + d, l2 = 1 + mu - d;
    const a1 = Math.pow(l1, 1 - alpha), a2 = Math.pow(l2, 1 - alpha);
    const k11 = beta * phi * a1, k12 = beta * (1 - phi) * a2, k21 = beta * (1 - phi) * a1, k22 = beta * phi * a2;
    // spectral radius of K (2x2, nonnegative)
    const tr = k11 + k22, det = k11 * k22 - k12 * k21, disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
    if (tr / 2 + disc >= 1) return null;
    const m11 = 1 - k11, m12 = -k12, m21 = -k21, m22 = 1 - k22, D = m11 * m22 - m12 * m21;
    const b1 = k11 + k12, b2 = k21 + k22;
    const w1 = (m22 * b1 - m12 * b2) / D, w2 = (m11 * b2 - m21 * b1) / D;
    const Re1 = phi * l1 * (w1 + 1) / w1 + (1 - phi) * l2 * (w2 + 1) / w1 - 1;
    const Re2 = (1 - phi) * l1 * (w1 + 1) / w2 + phi * l2 * (w2 + 1) / w2 - 1;
    const q1 = beta * (phi * Math.pow(l1, -alpha) + (1 - phi) * Math.pow(l2, -alpha));
    const q2 = beta * ((1 - phi) * Math.pow(l1, -alpha) + phi * Math.pow(l2, -alpha));
    const Re = 0.5 * (Re1 + Re2), Rf = 0.5 * (1 / q1 - 1 + 1 / q2 - 1);
    return { Re, Rf, prem: Re - Rf };
  }
  W.mpMoments = mpMoments;
  W['mp-region'] = mount => {
    const { svg, ctl, fig } = shell(mount, 'Every economy Mehra and Prescott allowed, and the data',
      'Each dot is one pair (γ, δ) with γ up to the chosen bound and δ below one, in the two-state economy calibrated to US consumption growth. The data point lies far above the cloud.',
      `<span><i class="dotk" style="background:var(--series1);opacity:.55"></i>Model economies (γ ≤ bound, δ &lt; 1)</span><span><i class="dotk" style="background:var(--series2)"></i>US data, 1889–1978</span><span><i class="dotk" style="border:2px solid var(--ink);background:transparent;width:10px;height:10px"></i>Largest premium with r<sup>f</sup> ≤ 4%</span>`);
    const C = controls(ctl, { prefix: 'mpr', sliders: [
      { id: 'mpr-a', key: 'a', label: 'Upper bound on risk aversion γ', min: 1, max: 20, step: 0.5, value: 10, fmt: v => v.toFixed(1) },
      { id: 'mpr-m', key: 'mu', label: 'Mean consumption growth μ', min: 0, max: 0.04, step: 0.001, value: 0.018, fmt: v => pct(v, 1) },
      { id: 'mpr-d', key: 'dd', label: 'Growth deviation (≈ s.d.)', min: 0.005, max: 0.08, step: 0.001, value: 0.036, fmt: v => pct(v, 1) },
      { id: 'mpr-p', key: 'phi', label: 'Probability of staying in state φ', min: 0.05, max: 0.95, step: 0.01, value: 0.43, fmt: v => v.toFixed(2) + ` (ρ = ${(2 * v - 1).toFixed(2)})` }] }, () => draw());
    function draw() {
      const p = C.vals;
      const dots = [];
      let best = null;
      const NA = 400, NB = 1200;
      for (let i = 0; i < NA; i++) {
        const a = 0.05 + (p.a - 0.05) * i / (NA - 1);
        for (let j = 0; j < NB; j++) {
          const b = 0.01 + (0.9999 - 0.01) * j / (NB - 1);
          const r = mpMoments(b, a, p.mu, p.dd, p.phi);
          if (!r) continue;
          if (r.Rf >= 0 && r.Rf <= 0.04 && (!best || r.prem > best.prem)) best = { ...r, a, b };
          if (i % 8 === 0 && j % 12 === 0) dots.push([r.Rf, r.prem, a, b]);
        }
      }
      const A = axes(svg, [-0.02, 0.15], [-0.005, 0.07], { xl: 'Average risk-free rate', yl: 'Average equity premium', xf: v => (100 * v).toFixed(0) + '%', yf: v => (100 * v).toFixed(0) + '%' });
      let s = `<rect x="${A.X(0)}" y="${A.m.t}" width="${A.X(0.04) - A.X(0)}" height="${A.Hd - A.m.b - A.m.t}" fill="var(--panel)"/>` + A.s;
      s += `<text x="${A.X(0.02)}" y="${A.Hd - A.m.b - 8}" text-anchor="middle">r<tspan dy="-4" font-size="9">f</tspan><tspan dy="4"> ≤ 4%</tspan></text>`;
      for (const [x, y] of dots) if (x >= -0.02 && x <= 0.15 && y >= -0.005 && y <= 0.07) s += `<circle cx="${A.X(x).toFixed(1)}" cy="${A.Y(y).toFixed(1)}" r="2" fill="var(--series1)" opacity=".45"/>`;
      if (best) s += `<circle cx="${A.X(best.Rf)}" cy="${A.Y(best.prem)}" r="7" fill="none" stroke="var(--ink)" stroke-width="2"/>`;
      s += `<circle cx="${A.X(0.008)}" cy="${A.Y(0.0618)}" r="6" fill="var(--series2)" stroke="var(--paper)" stroke-width="2"/><text class="halo val" x="${A.X(0.008) + 12}" y="${A.Y(0.0618) + 4}">US data: r<tspan dy="-4" font-size="9">f</tspan><tspan dy="4"> 0.80%, premium 6.18%</tspan></text>`;
      svg.innerHTML = s;
      svg._A = A; svg._dots = dots;
      C.readout(best ? [['Largest premium, $r^f\\le 4\\%$', pct(best.prem, 2), true], ['at γ', fx(best.a, 2)], ['at δ', fx(best.b, 4)], ['Risk-free rate there', pct(best.Rf, 2)], ['Data premium', '6.18%']] : [['No economy with $r^f\\le 4\\%$', '–']]);
    }
    hover(svg, fig, (px, py, cx, cy) => {
      const A = svg._A, dots = svg._dots; if (!A) return;
      let bestd = 1e9, hit = null;
      for (const d of dots) { const dx = A.X(d[0]) - px, dy = A.Y(d[1]) - py, dd = dx * dx + dy * dy; if (dd < bestd) { bestd = dd; hit = d; } }
      if (hit && bestd < 150) window.CompTip.show(`γ = <b>${hit[2].toFixed(2)}</b>, δ = <b>${hit[3].toFixed(3)}</b><br>r<sup>f</sup> = ${pct(hit[0])}, premium = <b>${pct(hit[1], 3)}</b>`, cx, cy + 14);
      else window.CompTip.hide();
    });
    observe(fig, draw);
  };

  /* ---------- VII.3.5  Holmström–Tirole financing threshold ---------- */
  W['ht-threshold'] = mount => {
    const { svg, ctl, fig } = shell(mount, 'Who gets funded: pledgeable income against what investors must put in',
      'Investors lend $I-A$ and can be promised at most the pledgeable income $p_H(R-B/\\Delta p)$. The project is financed when the first line is below the second, that is when net worth $A$ is at least $\\bar A$.',
      `<span><i style="background:var(--series1)"></i>Outside funds needed I − A</span><span><i style="background:var(--series2)"></i>Pledgeable income p<sub>H</sub>(R − B/Δp)</span><span><i style="background:var(--mark-wash);height:10px"></i>Positive NPV but not funded</span>`);
    const C = controls(ctl, { prefix: 'ht', sliders: [
      { id: 'ht-A', key: 'A', label: 'Entrepreneur’s net worth A (marker)', min: 0, max: 150, step: 1, value: 10, fmt: v => v.toFixed(0) },
      { id: 'ht-I', key: 'I', label: 'Investment cost I', min: 40, max: 150, step: 1, value: 100, fmt: v => v.toFixed(0) },
      { id: 'ht-R', key: 'R', label: 'Return if the project succeeds R', min: 60, max: 250, step: 1, value: 150, fmt: v => v.toFixed(0) },
      { id: 'ht-B', key: 'B', label: 'Private benefit from shirking B', min: 0, max: 60, step: 0.5, value: 15, fmt: v => v.toFixed(1) },
      { id: 'ht-pH', key: 'pH', label: 'Success probability if diligent $p_H$', min: 0.3, max: 0.99, step: 0.01, value: 0.8, fmt: v => v.toFixed(2) },
      { id: 'ht-pL', key: 'pL', label: 'Success probability if shirking $p_L$', min: 0.0, max: 0.95, step: 0.01, value: 0.5, fmt: v => v.toFixed(2) }] }, () => draw());
    function draw() {
      const p = C.vals, pL = Math.min(p.pL, p.pH - 0.01), dp = p.pH - pL;
      const P = p.pH * (p.R - p.B / dp), Abar = p.I - P, NPV = p.pH * p.R - p.I, shirk = pL * p.R + p.B - p.I;
      const xmax = p.I, ylo = Math.min(0, P) - 5, yhi = Math.max(p.I, P) + 10;
      const A = axes(svg, [0, xmax], [ylo, yhi], { xl: 'Entrepreneur’s net worth A', yl: 'Amount', yf: v => v.toFixed(0) });
      let s = '';
      const ab = clamp(Abar, 0, xmax);
      if (NPV > 0 && Abar > 0) s += `<rect x="${A.X(0)}" y="${A.m.t}" width="${A.X(ab) - A.X(0)}" height="${A.Hd - A.m.b - A.m.t}" fill="var(--mark-wash)"/><text class="lab" x="${(A.X(0) + A.X(ab)) / 2}" y="${A.m.t + 18}" text-anchor="middle">${A.X(ab) - A.X(0) > 110 ? 'Credit rationed' : ''}</text>`;
      s += A.s;
      s += `<path d="M${A.X(0)},${A.Y(p.I)}L${A.X(xmax)},${A.Y(0)}" stroke="var(--series1)" stroke-width="2" fill="none"/>`;
      s += `<path d="M${A.X(0)},${A.Y(P)}L${A.X(xmax)},${A.Y(P)}" stroke="var(--series2)" stroke-width="2" fill="none"/>`;
      if (Abar > 0 && Abar < xmax) s += `<line x1="${A.X(Abar)}" x2="${A.X(Abar)}" y1="${A.Y(P)}" y2="${A.Hd - A.m.b}" stroke="var(--ink2)" stroke-width="1" stroke-dasharray="3 3"/><text class="halo val" x="${A.X(Abar) + 6}" y="${A.Hd - A.m.b - 8}">Ā = ${Abar.toFixed(1)}</text>`;
      const a = Math.min(p.A, xmax), funded = NPV > 0 && shirk < 0 && a >= Abar;
      s += `<circle cx="${A.X(a)}" cy="${A.Y(p.I - a)}" r="6" fill="${funded ? 'var(--series1)' : 'var(--paper)'}" stroke="var(--series1)" stroke-width="2"/>`;
      svg.innerHTML = s;
      svg._A = A;
      const rows = [['NPV if diligent', fx(NPV, 1)], ['Pledgeable income', fx(P, 1)], ['Threshold $\\bar A$', fx(Abar, 1), true], ['Agency rent $p_H B/\\Delta p$', fx(p.pH * p.B / dp, 1)], ['Funded at A = ' + a.toFixed(0) + '?', NPV <= 0 ? 'no: NPV ≤ 0' : shirk >= 0 ? 'check: shirking viable' : funded ? 'yes' : 'no']];
      C.readout(rows);
    }
    hover(svg, fig, (px, py, cx, cy) => {
      const A = svg._A; if (!A) return; const p = C.vals, pL = Math.min(p.pL, p.pH - 0.01), dp = p.pH - pL;
      const a = clamp(A.inv(px), 0, p.I), P = p.pH * (p.R - p.B / dp);
      window.CompTip.show(`A = <b>${a.toFixed(1)}</b><br>needed from investors ${(p.I - a).toFixed(1)} · pledgeable ${P.toFixed(1)}<br>${P >= p.I - a ? 'can be financed' : 'cannot be financed'}`, cx, cy + 14);
    });
    observe(fig, draw);
  };

  /* ---------- II.1.1  State prices: physical and risk-neutral probabilities ---------- */
  W['state-prices'] = mount => {
    const { svg, ctl, fig } = shell(mount, 'Physical and risk-neutral probabilities across states of consumption growth',
      'Nine states on a binomial grid for log consumption growth. Each state price is $q_s=\\delta\\,\\pi_s\\,g_s^{-\\gamma}$; the risk-neutral probability is $q_s/\\sum_k q_k$.',
      `<span><i style="background:var(--series1)"></i>Physical probability π<sub>s</sub></span><span><i style="background:var(--series2)"></i>Risk-neutral probability q<sub>s</sub>/Σq</span>`);
    const C = controls(ctl, { prefix: 'sp', sliders: [
      { id: 'sp-g', key: 'g', label: 'Risk aversion γ', min: 0, max: 10, step: 0.1, value: 4, fmt: v => v.toFixed(1) },
      { id: 'sp-d', key: 'd', label: 'Discount factor δ', min: 0.90, max: 0.999, step: 0.001, value: 0.98, fmt: v => v.toFixed(3) },
      { id: 'sp-m', key: 'm', label: 'Mean log growth μ', min: -0.02, max: 0.06, step: 0.001, value: 0.02, fmt: v => pct(v, 1) },
      { id: 'sp-s', key: 's', label: 'Volatility of log growth σ', min: 0.01, max: 0.2, step: 0.0001, value: 0.10, fmt: v => pct(v, 2) }] }, () => draw());
    const n = 8, binom = [1, 8, 28, 56, 70, 56, 28, 8, 1];
    function model(p) {
      const st = binom.map((b, k) => { const g = Math.exp(p.m + p.s * (2 * k - n) / Math.sqrt(n)); const pi = b / 256; return { k, g, pi, q: pi * p.d * Math.pow(g, -p.g) }; });
      const Q = st.reduce((a, x) => a + x.q, 0);
      st.forEach(x => { x.rn = x.q / Q; });
      return { st, Q };
    }
    function draw() {
      const p = C.vals, { st, Q } = model(p);
      const ymax = Math.max(...st.map(x => Math.max(x.pi, x.rn))) * 1.12;
      const A = axes(svg, [-0.5, 8.5], [0, ymax], { xl: 'Gross consumption growth in the state, g', yl: 'Probability', yf: v => (100 * v).toFixed(0) + '%', xf: () => '' });
      const slot = A.X(1) - A.X(0), bw = Math.max(3, Math.min(22, slot * 0.36));
      let s = A.s;
      const narrow = A.Wd < 520;
      st.forEach(x => {
        const x0 = A.X(x.k);
        for (const [val, col, off] of [[x.pi, 'var(--series1)', -bw - 1], [x.rn, 'var(--series2)', 1]]) {
          const y = A.Y(val), h = A.Y(0) - y;
          s += `<path d="M${x0 + off},${A.Y(0)}V${y + Math.min(3, h)}q0,-3 3,-3h${bw - 6}q3,0 3,3V${A.Y(0)}Z" fill="${col}"/>`;
        }
        if (!narrow || x.k % 2 === 0) s += `<text x="${x0}" y="${A.Hd - A.m.b + 18}" text-anchor="middle">${x.g.toFixed(2)}</text>`;
      });
      svg.innerHTML = s; svg._A = A; svg._st = st;
      const pg = st.reduce((a, x) => a + x.pi * x.g, 0), qg = st.reduce((a, x) => a + x.q * x.g, 0);
      const Rf = 1 / Q, ER = pg / qg;
      C.readout([['Riskless rate $R^f-1$', pct(Rf - 1)], ['Expected return on the consumption claim', pct(ER - 1)], ['Premium', pct(ER - Rf), true],
        ['Worst state: risk-neutral ÷ physical', fx(st[0].rn / st[0].pi, 2)], ['Best state: risk-neutral ÷ physical', fx(st[8].rn / st[8].pi, 2)]]);
    }
    hover(svg, fig, (px, py, cx, cy) => {
      const A = svg._A, st = svg._st; if (!A) return;
      const k = clamp(Math.round(A.inv(px)), 0, 8), x = st[k];
      window.CompTip.show(`State ${k + 1} of 9: g = <b>${x.g.toFixed(3)}</b><br>π = ${(100 * x.pi).toFixed(2)}% · risk-neutral ${(100 * x.rn).toFixed(2)}%<br>state price q = ${x.q.toFixed(4)} · q/π = ${(x.q / x.pi).toFixed(3)}`, cx, cy + 14);
    });
    observe(fig, draw);
  };

  /* ---------- II.1.2  Law of one price and arbitrage in the plane of state prices ---------- */
  W['lop-geometry'] = mount => {
    const { svg, ctl, fig } = shell(mount, 'Each security is a line in the plane of state prices',
      'Bond: $q_1+q_2=p_b$. Stock: $u\\,q_1+d\\,q_2=S$. The lines meet at the state prices implied by the market; the law of one price holds if they meet, and there is no arbitrage if they meet inside the positive quadrant.',
      `<span><i style="background:var(--series1)"></i>Bond's pricing line</span><span><i style="background:var(--series2)"></i>Stock's pricing line</span><span><i style="background:var(--accent-wash);height:10px"></i>Positive state prices</span>`);
    const C = controls(ctl, { prefix: 'lop', sliders: [
      { id: 'lop-S', key: 'S', label: 'Stock price S', min: 50, max: 140, step: 0.5, value: 95, fmt: v => v.toFixed(1) },
      { id: 'lop-u', key: 'u', label: 'Stock payoff in state 1, u', min: 40, max: 160, step: 1, value: 120, fmt: v => v.toFixed(0) },
      { id: 'lop-d', key: 'd', label: 'Stock payoff in state 2, d', min: 40, max: 160, step: 1, value: 80, fmt: v => v.toFixed(0) },
      { id: 'lop-b', key: 'b', label: 'Bond price $p_b$', min: 0.8, max: 1.05, step: 0.005, value: 0.96, fmt: v => v.toFixed(3) }] }, () => draw());
    const lo = -0.6, hi = 1.4;
    function solve(p) {
      const det = p.d - p.u;                       // X'q=p with rows [1,1],[u,d]
      if (Math.abs(det) < 1e-9) return null;
      const q1 = (p.b * p.d - p.S) / det, q2 = p.b - q1;
      return [q1, q2];
    }
    function seg(a1, a2, c, A) {                    // line a1 q1 + a2 q2 = c clipped to the box
      const pts = [];
      for (const x of [lo, hi]) if (Math.abs(a2) > 1e-12) { const y = (c - a1 * x) / a2; if (y >= lo - 1e-9 && y <= hi + 1e-9) pts.push([x, y]); }
      for (const y of [lo, hi]) if (Math.abs(a1) > 1e-12) { const x = (c - a2 * y) / a1; if (x >= lo - 1e-9 && x <= hi + 1e-9) pts.push([x, y]); }
      if (pts.length < 2) return '';
      pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const [P, Q] = [pts[0], pts[pts.length - 1]];
      return `M${A.X(P[0]).toFixed(1)},${A.Y(P[1]).toFixed(1)}L${A.X(Q[0]).toFixed(1)},${A.Y(Q[1]).toFixed(1)}`;
    }
    function draw() {
      const p = C.vals;
      const A = axes(svg, [lo, hi], [lo, hi], { xl: 'State price of state 1, q₁', yl: 'State price of state 2, q₂', yf: v => v.toFixed(1), xf: v => v.toFixed(1) });
      let s = `<rect x="${A.X(0)}" y="${A.Y(hi)}" width="${A.X(hi) - A.X(0)}" height="${A.Y(0) - A.Y(hi)}" fill="var(--accent-wash)"/>` + A.s;
      s += `<line x1="${A.X(0)}" x2="${A.X(0)}" y1="${A.Y(lo)}" y2="${A.Y(hi)}" stroke="var(--axis)"/><line x1="${A.X(lo)}" x2="${A.X(hi)}" y1="${A.Y(0)}" y2="${A.Y(0)}" stroke="var(--axis)"/>`;
      s += `<path d="${seg(1, 1, p.b, A)}" stroke="var(--series1)" stroke-width="2" fill="none"/>`;
      s += `<path d="${seg(p.u, p.d, p.S, A)}" stroke="var(--series2)" stroke-width="2" fill="none"/>`;
      const q = solve(p), rows = [];
      if (q) {
        const inside = q[0] > 0 && q[1] > 0;
        if (q[0] >= lo && q[0] <= hi && q[1] >= lo && q[1] <= hi) s += `<circle cx="${A.X(q[0])}" cy="${A.Y(q[1])}" r="6" fill="${inside ? 'var(--series1)' : 'var(--mark)'}" stroke="var(--paper)" stroke-width="2"/>`;
        rows.push(['State prices $(q_1,q_2)$', `${fx(q[0], 3)}, ${fx(q[1], 3)}`], ['Riskless rate $1/p_b-1$', pct(1 / p.b - 1)]);
        const lohi = [Math.min(p.u, p.d) * p.b, Math.max(p.u, p.d) * p.b];
        rows.push(['No-arbitrage range for S', `${fx(lohi[0], 2)} to ${fx(lohi[1], 2)}`]);
        if (inside) rows.push(['Verdict', 'no arbitrage']);
        else {
          const s0 = q[0] <= 0 ? 0 : 1;           // buy the Arrow security with nonpositive price
          const e = s0 === 0 ? [1, 0] : [0, 1], det = p.d - p.u;
          const shares = (e[1] - e[0]) / det, bonds = e[0] - p.u * shares;
          rows.push(['Verdict', `arbitrage via state ${s0 + 1}`, true], ['Arbitrage per unit: bonds, shares', `${fx(bonds, 3)}, ${fx(shares, 4)}`], ['Cash received today', fx(-q[s0], 3)]);
        }
      } else {
        rows.push(['Payoffs', 'stock and bond collinear'], ['Law of one price requires', `S = ${fx(p.u * p.b, 2)}`], ['Verdict', Math.abs(p.S - p.u * p.b) < 1e-6 ? 'law of one price holds' : 'law of one price fails', true]);
      }
      svg.innerHTML = s; svg._A = A;
      C.readout(rows);
    }
    hover(svg, fig, (px, py, cx, cy) => {
      const A = svg._A; if (!A) return; const p = C.vals;
      const q1 = A.inv(px), q2 = lo + (A.Hd - A.m.b - py) / (A.Hd - A.m.b - A.m.t) * (hi - lo);
      window.CompTip.show(`q₁ = <b>${q1.toFixed(3)}</b>, q₂ = <b>${q2.toFixed(3)}</b><br>bond priced at ${(q1 + q2).toFixed(3)} · stock at ${(p.u * q1 + p.d * q2).toFixed(2)}`, cx, cy + 14);
    });
    observe(fig, draw);
  };

  /* ---------- II.1.3  FTAP: risk-neutral measures in the probability simplex ---------- */
  W['ftap-simplex'] = mount => {
    const { svg, ctl, fig } = shell(mount, 'Risk-neutral measures on three states',
      'Each point of the triangle is a probability vector $(\\pi^*_1,\\pi^*_2,\\pi^*_3)$. The line is the set of measures with $\\E^{\\mathbb Q}[\\text{stock payoff}]=R^f S$; its part inside the triangle is the set of risk-neutral measures.',
      `<span><i style="background:var(--series1)"></i>Risk-neutral measures</span><span><i style="background:var(--ink2);height:1px"></i>Measures that price the stock but put negative weight on some state</span>`);
    const C = controls(ctl, { prefix: 'ft', sliders: [
      { id: 'ft-S', key: 'S', label: 'Stock price S', min: 60, max: 140, step: 0.5, value: 100, fmt: v => v.toFixed(1) },
      { id: 'ft-r', key: 'r', label: 'Riskless rate $R^f-1$', min: -0.02, max: 0.10, step: 0.0025, value: 0.02, fmt: v => pct(v, 2) },
      { id: 'ft-u', key: 'u', label: 'Stock payoff in state 1', min: 60, max: 180, step: 1, value: 130, fmt: v => v.toFixed(0) },
      { id: 'ft-m', key: 'm', label: 'Stock payoff in state 2', min: 60, max: 180, step: 1, value: 100, fmt: v => v.toFixed(0) },
      { id: 'ft-d', key: 'd', label: 'Stock payoff in state 3', min: 20, max: 180, step: 1, value: 75, fmt: v => v.toFixed(0) },
      { id: 'ft-K', key: 'K', label: 'Strike of the call K', min: 40, max: 180, step: 1, value: 100, fmt: v => v.toFixed(0) }] }, () => draw());
    let geo = null;
    svg.style.overflow = 'hidden';
    function draw() {
      const p = C.vals, R = 1 + p.r, target = R * p.S, pay = [p.u, p.m, p.d];
      const Wd = svg.clientWidth || 600, Hd = svg.clientHeight || 340, pad = 34;
      const L = Math.min(Wd - 2 * pad, (Hd - 2 * pad) * 2 / Math.sqrt(3));
      const cx = Wd / 2, top = (Hd - L * Math.sqrt(3) / 2) / 2;
      const V = [[cx, top], [cx - L / 2, top + L * Math.sqrt(3) / 2], [cx + L / 2, top + L * Math.sqrt(3) / 2]];
      const xy = w => [w[0] * V[0][0] + w[1] * V[1][0] + w[2] * V[2][0], w[0] * V[0][1] + w[1] * V[1][1] + w[2] * V[2][1]];
      geo = { V, xy };
      // intersections of the pricing line with the three edges
      const pts = [];
      const edge = (i, j) => { const a = pay[i], b = pay[j]; if (Math.abs(a - b) < 1e-12) { if (Math.abs(a - target) < 1e-9) { const w0 = [0, 0, 0], w1 = [0, 0, 0]; w0[i] = 1; w1[j] = 1; pts.push(w0, w1); } return; }
        const t = (target - b) / (a - b); if (t >= -1e-12 && t <= 1 + 1e-12) { const w = [0, 0, 0]; w[i] = t; w[j] = 1 - t; pts.push(w); } };
      edge(0, 1); edge(0, 2); edge(1, 2);
      let seg = null;
      for (let a = 0; a < pts.length; a++) for (let b = a + 1; b < pts.length; b++) {
        const d = Math.hypot(...[0, 1, 2].map(k => pts[a][k] - pts[b][k]));
        if (!seg || d > seg.d) seg = { a: pts[a], b: pts[b], d };
      }
      const interior = seg && seg.d > 1e-9 && [0, 1, 2].some(k => (seg.a[k] + seg.b[k]) / 2 > 1e-9) && [0, 1, 2].every(k => (seg.a[k] + seg.b[k]) / 2 > 1e-9);
      // full line through the plane (dashed): particular solution plus direction
      const v = [p.d - p.m, p.u - p.d, p.m - p.u];
      let line = '';
      const nv = Math.hypot(...v);
      if (nv > 1e-9) {
        const A = [[1, 1, 1], pay], b = [1, target];
        const G = [[3, pay[0] + pay[1] + pay[2]], [pay[0] + pay[1] + pay[2], pay[0] ** 2 + pay[1] ** 2 + pay[2] ** 2]];
        const det = G[0][0] * G[1][1] - G[0][1] * G[1][0];
        const y = [(G[1][1] * b[0] - G[0][1] * b[1]) / det, (-G[1][0] * b[0] + G[0][0] * b[1]) / det];
        const w0 = [0, 1, 2].map(k => A[0][k] * y[0] + A[1][k] * y[1]);
        const P1 = xy(w0.map((x, k) => x + 6 * v[k] / nv)), P2 = xy(w0.map((x, k) => x - 6 * v[k] / nv));
        line = `<path d="M${P1[0].toFixed(1)},${P1[1].toFixed(1)}L${P2[0].toFixed(1)},${P2[1].toFixed(1)}" stroke="var(--ink2)" stroke-width="1" stroke-dasharray="4 4" fill="none"/>`;
      }
      let s = `<path d="M${V[0]}L${V[1]}L${V[2]}Z" fill="var(--accent-wash)" stroke="var(--axis)" stroke-width="1"/>` + line;
      const names = ['State 1', 'State 2', 'State 3'];
      s += `<text class="lab" x="${V[0][0]}" y="${V[0][1] - 10}" text-anchor="middle">${names[0]} · pays ${p.u.toFixed(0)}</text>`;
      s += `<text class="lab" x="${V[1][0]}" y="${V[1][1] + 20}" text-anchor="middle">${names[1]} · pays ${p.m.toFixed(0)}</text>`;
      s += `<text class="lab" x="${V[2][0]}" y="${V[2][1] + 20}" text-anchor="middle">${names[2]} · pays ${p.d.toFixed(0)}</text>`;
      const rows = [];
      const callv = w => [0, 1, 2].reduce((a, k) => a + w[k] * Math.max(pay[k] - p.K, 0), 0) / R;
      if (interior) {
        const A1 = xy(seg.a), B1 = xy(seg.b);
        s += `<path d="M${A1[0].toFixed(1)},${A1[1].toFixed(1)}L${B1[0].toFixed(1)},${B1[1].toFixed(1)}" stroke="var(--series1)" stroke-width="3" stroke-linecap="round"/>`;
        for (const P of [A1, B1]) s += `<circle cx="${P[0]}" cy="${P[1]}" r="4.5" fill="var(--paper)" stroke="var(--series1)" stroke-width="2"/>`;
        const f = w => w.map(x => (100 * x).toFixed(1)).join(', ');
        const c1 = callv(seg.a), c2 = callv(seg.b);
        rows.push(['End A of the segment, %', f(seg.a)], ['End B of the segment, %', f(seg.b)],
          ['Verdict', 'no arbitrage'], [`Call with strike ${p.K.toFixed(0)}: arbitrage-free prices`, Math.abs(c1 - c2) < 1e-9 ? `${fx(c1, 2)} (unique)` : `${fx(Math.min(c1, c2), 2)} to ${fx(Math.max(c1, c2), 2)}`, true]);
      } else {
        rows.push(['Required expected payoff $R^f S$', fx(target, 2)], ['Range of payoffs', `${fx(Math.min(...pay), 0)} to ${fx(Math.max(...pay), 0)}`], ['Verdict', 'arbitrage: no risk-neutral measure', true]);
      }
      svg.innerHTML = s;
      C.readout(rows);
    }
    hover(svg, fig, (px, py, cx, cy) => {
      if (!geo) return; const [a, b, c] = geo.V, p = C.vals;
      const det = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
      const w1 = ((b[1] - c[1]) * (px - c[0]) + (c[0] - b[0]) * (py - c[1])) / det, w2 = ((c[1] - a[1]) * (px - c[0]) + (a[0] - c[0]) * (py - c[1])) / det, w3 = 1 - w1 - w2;
      if (Math.min(w1, w2, w3) < -0.02) { window.CompTip.hide(); return; }
      const ex = (w1 * p.u + w2 * p.m + w3 * p.d) / p.S - 1;
      window.CompTip.show(`π* = (${[w1, w2, w3].map(x => (100 * Math.max(0, x)).toFixed(1) + '%').join(', ')})<br>stock's expected return under π*: <b>${(100 * ex).toFixed(2)}%</b> vs riskless ${(100 * p.r).toFixed(2)}%`, cx, cy + 14);
    });
    observe(fig, draw);
  };

  /* ---------- II.1.4  Physical and risk-neutral densities of the log market return ---------- */
  W['rn-density'] = mount => {
    const { svg, ctl, fig } = shell(mount, 'The risk-neutral distribution is the physical one shifted toward losses',
      'Lognormal market return over horizon $T$: physical mean of the log return $(r^f+\\pi_e-\\tfrac12\\sigma^2)T$, risk-neutral mean $(r^f-\\tfrac12\\sigma^2)T$, same variance $\\sigma^2T$. The shaded area is the risk-neutral probability of a fall beyond the threshold.',
      `<span><i style="background:var(--series1)"></i>Physical density</span><span><i style="background:var(--series2)"></i>Risk-neutral density</span>`);
    const C = controls(ctl, { prefix: 'rn', sliders: [
      { id: 'rn-p', key: 'p', label: 'Equity premium $\\pi_e$', min: 0, max: 0.12, step: 0.0025, value: 0.06, fmt: v => pct(v, 2) },
      { id: 'rn-s', key: 's', label: 'Volatility σ', min: 0.05, max: 0.40, step: 0.005, value: 0.18, fmt: v => pct(v, 1) },
      { id: 'rn-r', key: 'r', label: 'Riskless rate $r^f$', min: 0, max: 0.06, step: 0.0025, value: 0.02, fmt: v => pct(v, 2) },
      { id: 'rn-T', key: 'T', label: 'Horizon T (years)', min: 0.25, max: 5, step: 0.25, value: 1, fmt: v => v.toFixed(2) },
      { id: 'rn-c', key: 'c', label: 'Crash threshold (simple return)', min: -0.5, max: -0.05, step: 0.01, value: -0.2, fmt: v => pct(v, 0) }] }, () => draw());
    const erf = x => { const t = 1 / (1 + 0.3275911 * Math.abs(x)); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; };
    const Phi = z => 0.5 * (1 + erf(z / Math.SQRT2));
    const dens = (x, m, sd) => Math.exp(-0.5 * ((x - m) / sd) ** 2) / (sd * Math.sqrt(2 * Math.PI));
    function draw() {
      const p = C.vals, sd = p.s * Math.sqrt(p.T), mP = (p.r + p.p - 0.5 * p.s ** 2) * p.T, mQ = (p.r - 0.5 * p.s ** 2) * p.T;
      const lo = Math.min(mQ, mP) - 3.8 * sd, hi = Math.max(mQ, mP) + 3.8 * sd, lc = Math.log(1 + p.c);
      const ymax = dens(0, 0, sd) * 1.12;
      const A = axes(svg, [lo, hi], [0, ymax], { xl: 'Log return over the horizon', yl: 'Density', yf: v => v.toFixed(1), xf: v => (100 * v).toFixed(0) + '%' });
      const P = [], Q = [], shade = [];
      for (let i = 0; i <= 240; i++) { const x = lo + (hi - lo) * i / 240; P.push([x, dens(x, mP, sd)]); Q.push([x, dens(x, mQ, sd)]); if (x <= lc) shade.push([x, dens(x, mQ, sd)]); }
      let s = '';
      if (shade.length > 1 && lc > lo) { const xe = Math.min(lc, hi); shade.push([xe, dens(xe, mQ, sd)]); s += `<path d="${path(shade, A.X, A.Y)}L${A.X(xe)},${A.Y(0)}L${A.X(shade[0][0])},${A.Y(0)}Z" fill="var(--series2)" opacity=".18"/>`; }
      s += A.s;
      if (lc > lo && lc < hi) s += `<line x1="${A.X(lc)}" x2="${A.X(lc)}" y1="${A.m.t}" y2="${A.Y(0)}" stroke="var(--ink2)" stroke-dasharray="3 3"/><text class="halo lab" x="${A.X(lc) + 5}" y="${A.m.t + 14}">fall of ${(-100 * p.c).toFixed(0)}%</text>`;
      s += `<path d="${path(P, A.X, A.Y)}" fill="none" stroke="var(--series1)" stroke-width="2"/><path d="${path(Q, A.X, A.Y)}" fill="none" stroke="var(--series2)" stroke-width="2"/>`;
      svg.innerHTML = s; svg._A = A;
      const pP = Phi((lc - mP) / sd), pQ = Phi((lc - mQ) / sd);
      C.readout([['Physical probability of the fall', pct(pP, 2)], ['Risk-neutral probability', pct(pQ, 2), true], ['Ratio', fx(pQ / pP, 2)],
        ['Digital put paying 1 after the fall', fx(Math.exp(-p.r * p.T) * pQ, 4)], ['Sharpe ratio $\\pi_e/\\sigma$', fx(p.p / p.s, 3)]]);
    }
    hover(svg, fig, (px, py, cx, cy) => {
      const A = svg._A; if (!A) return; const p = C.vals, sd = p.s * Math.sqrt(p.T);
      const x = A.inv(px), mP = (p.r + p.p - 0.5 * p.s ** 2) * p.T, mQ = (p.r - 0.5 * p.s ** 2) * p.T;
      const fP = dens(x, mP, sd), fQ = dens(x, mQ, sd);
      window.CompTip.show(`log return <b>${(100 * x).toFixed(1)}%</b> (simple ${(100 * (Math.exp(x) - 1)).toFixed(1)}%)<br>density ratio Q/P = <b>${(fQ / fP).toFixed(3)}</b>, proportional to the discount factor`, cx, cy + 14);
    });
    observe(fig, draw);
  };

  /* ---------- II.3.1  CAPM: equilibrium expected returns and the security market line ---------- */
  W['capm-sml'] = mount => {
    const { svg, ctl, fig } = shell(mount, 'The security market line in a three-asset market',
      'Equilibrium excess returns $\\mu-R^f\\mathbf 1=\\bar\\gamma\\,\\Sigma w_m$ with market weights $(0.5,0.3,0.2)$. An extra expected return on asset 3 moves it off the line.',
      `<span><i style="background:var(--series1)"></i>Security market line</span><span><i style="background:var(--series2)"></i>Assets</span><span><i style="background:var(--ink)"></i>Market and riskless asset</span>`);
    const C = controls(ctl, { prefix: 'cm', sliders: [
      { id: 'cm-g', key: 'g', label: 'Market risk aversion $\\bar\\gamma$', min: 0.5, max: 6, step: 0.1, value: 2.5, fmt: v => v.toFixed(1) },
      { id: 'cm-r', key: 'r', label: 'Riskless rate $R^f-1$', min: 0, max: 0.06, step: 0.0025, value: 0.02, fmt: v => pct(v, 2) },
      { id: 'cm-v', key: 'v', label: 'Volatility of asset 3', min: 0.1, max: 0.6, step: 0.01, value: 0.35, fmt: v => pct(v, 0) },
      { id: 'cm-a', key: 'a', label: 'Extra expected return on asset 3', min: -0.04, max: 0.04, step: 0.0025, value: 0, fmt: v => pct(v, 2) }] }, () => draw());
    const corr = [[1, 0.4, 0.3], [0.4, 1, 0.5], [0.3, 0.5, 1]], w = [0.5, 0.3, 0.2];
    const mv = (M, x) => M.map(r => r.reduce((a, v, j) => a + v * x[j], 0));
    const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
    function solve3(M, b) {                  // Gaussian elimination for a 3x3 system
      const A = M.map((r, i) => [...r, b[i]]);
      for (let c = 0; c < 3; c++) { let piv = c; for (let r = c + 1; r < 3; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r; [A[c], A[piv]] = [A[piv], A[c]];
        for (let r = 0; r < 3; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 4; k++) A[r][k] -= f * A[c][k]; } }
      return A.map((r, i) => r[3] / r[i]);
    }
    function draw() {
      const p = C.vals, vol = [0.15, 0.25, p.v];
      const S = corr.map((r, i) => r.map((c, j) => c * vol[i] * vol[j]));
      const Sw = mv(S, w), vm = dot(w, Sw), beta = Sw.map(x => x / vm);
      const mu = Sw.map((x, i) => p.g * x + (i === 2 ? p.a : 0));
      const prem = dot(w, mu), alpha = mu.map((m, i) => m - beta[i] * prem);
      const wt = solve3(S, mu), sw = wt.reduce((a, b) => a + b, 0), wtn = wt.map(x => x / sw);
      const srm = prem / Math.sqrt(vm), srmax = Math.sqrt(dot(mu, wt));
      const bmax = Math.max(2, ...beta) * 1.08, ymax = Math.max(p.r + prem * bmax, ...mu.map(m => p.r + m)) * 1.1;
      const A = axes(svg, [0, bmax], [0, ymax], { xl: 'Beta with the market', yl: 'Expected return', yf: v => (100 * v).toFixed(0) + '%', xf: v => v.toFixed(1) });
      let s = A.s;
      s += `<path d="M${A.X(0)},${A.Y(p.r)}L${A.X(bmax)},${A.Y(p.r + prem * bmax)}" stroke="var(--series1)" stroke-width="2" fill="none"/>`;
      s += `<circle cx="${A.X(0)}" cy="${A.Y(p.r)}" r="5" fill="var(--ink)" stroke="var(--paper)" stroke-width="2"/><text class="halo lab" x="${A.X(0) + 8}" y="${A.Y(p.r) - 8}">riskless</text>`;
      s += `<circle cx="${A.X(1)}" cy="${A.Y(p.r + prem)}" r="5" fill="var(--ink)" stroke="var(--paper)" stroke-width="2"/><text class="halo lab" x="${A.X(1) + 8}" y="${A.Y(p.r + prem) + 16}">market</text>`;
      beta.forEach((b, i) => {
        const y = p.r + mu[i];
        if (Math.abs(alpha[i]) > 1e-4) s += `<line x1="${A.X(b)}" x2="${A.X(b)}" y1="${A.Y(y)}" y2="${A.Y(p.r + prem * b)}" stroke="var(--series2)" stroke-dasharray="3 3"/>`;
        s += `<circle cx="${A.X(b)}" cy="${A.Y(y)}" r="6" fill="var(--series2)" stroke="var(--paper)" stroke-width="2"/><text class="halo lab" x="${A.X(b) + 9}" y="${A.Y(y) - 9}">asset ${i + 1}</text>`;
      });
      svg.innerHTML = s; svg._A = A; svg._d = { beta, mu, alpha, r: p.r };
      C.readout([['Market premium', pct(prem)], ['Market volatility', pct(Math.sqrt(vm), 1)], ['Sharpe ratio of the market', fx(srm, 3)],
        ['Highest attainable Sharpe ratio', fx(srmax, 3), true], ['Alpha of asset 3', pct(alpha[2])], ['Tangency weight in asset 3 (market 20%)', pct(wtn[2], 1)]]);
    }
    hover(svg, fig, (px, py, cx, cy) => {
      const A = svg._A, d = svg._d; if (!A) return;
      let best = -1, bd = 1e9; d.beta.forEach((b, i) => { const dd = Math.hypot(A.X(b) - px, A.Y(d.r + d.mu[i]) - py); if (dd < bd) { bd = dd; best = i; } });
      if (bd > 40) { window.CompTip.hide(); return; }
      window.CompTip.show(`Asset ${best + 1}: β = <b>${d.beta[best].toFixed(3)}</b><br>expected return ${(100 * (d.r + d.mu[best])).toFixed(2)}% · alpha ${(100 * d.alpha[best]).toFixed(2)}%`, cx, cy + 14);
    });
    observe(fig, draw);
  };

  /* ---------- II.3.2  Zero-beta CAPM: the tangent to the frontier at the market ---------- */
  W['zero-beta'] = mount => {
    const { svg, ctl, fig } = shell(mount, 'The zero-beta rate is where the tangent at the market meets the vertical axis',
      'Frontier of three risky assets with means 6, 9 and 12 percent. The market is the frontier portfolio with mean $\\mu_m$; its zero-beta partner has mean $\\mu_z = B/A-(D/A^2)/(\\mu_m-B/A)$.',
      `<span><i style="background:var(--series1)"></i>Frontier of risky assets</span><span><i style="background:var(--series2)"></i>Tangent at the market</span><span><i style="background:var(--ink2);height:1px"></i>Riskless rate</span>`);
    const C = controls(ctl, { prefix: 'zb', sliders: [
      { id: 'zb-m', key: 'm', label: 'Expected return of the market $\\mu_m$', min: 0.068, max: 0.16, step: 0.001, value: 0.09, fmt: v => pct(v, 1) },
      { id: 'zb-r', key: 'r', label: 'Riskless rate $R^f-1$', min: 0, max: 0.06, step: 0.0025, value: 0.02, fmt: v => pct(v, 2) }] }, () => draw());
    const mu = [0.06, 0.09, 0.12], vol = [0.15, 0.25, 0.35], corr = [[1, 0.4, 0.3], [0.4, 1, 0.5], [0.3, 0.5, 1]];
    const S = corr.map((r, i) => r.map((c, j) => c * vol[i] * vol[j]));
    const inv3 = M => { const [a, b, c] = M[0], [d, e, f] = M[1], [g, h, k] = M[2]; const det = a * (e * k - f * h) - b * (d * k - f * g) + c * (d * h - e * g);
      return [[e * k - f * h, c * h - b * k, b * f - c * e], [f * g - d * k, a * k - c * g, c * d - a * f], [d * h - e * g, b * g - a * h, a * e - b * d]].map(r => r.map(x => x / det)); };
    const Si = inv3(S), one = [1, 1, 1];
    const q = (x, y) => x.reduce((s, xi, i) => s + xi * Si[i].reduce((t, sij, j) => t + sij * y[j], 0), 0);
    const A0 = q(one, one), B0 = q(one, mu), C0 = q(mu, mu), D0 = A0 * C0 - B0 * B0;
    const sd = m => Math.sqrt((A0 * m * m - 2 * B0 * m + C0) / D0);
    function draw() {
      const p = C.vals, mm = Math.max(p.m, B0 / A0 + 0.002);
      const muz = B0 / A0 - (D0 / (A0 * A0)) / (mm - B0 / A0), sm = sd(mm), sz = sd(muz);
      const ylo = Math.min(0, muz) - 0.01, yhi = 0.17;
      const A = axes(svg, [0, 0.45], [ylo, yhi], { xl: 'Standard deviation of return', yl: 'Expected return', yf: v => (100 * v).toFixed(0) + '%', xf: v => (100 * v).toFixed(0) + '%' });
      const pts = []; for (let m = ylo; m <= yhi + 1e-9; m += (yhi - ylo) / 300) pts.push([sd(m), m]);
      let s = A.s;
      s += `<line x1="${A.X(0)}" x2="${A.X(0.45)}" y1="${A.Y(p.r)}" y2="${A.Y(p.r)}" stroke="var(--ink2)" stroke-width="1" stroke-dasharray="4 4"/>`;
      s += `<path d="${path(pts.map(q => [q[1], q[0] <= 0.45 ? q[0] : NaN]).map(([m, x]) => [x, m]).map(([x, m]) => Number.isFinite(x) ? [x, m] : null), A.X, A.Y)}" fill="none" stroke="var(--series1)" stroke-width="2"/>`;
      const slope = (mm - muz) / sm;
      s += `<path d="M${A.X(0)},${A.Y(muz)}L${A.X(0.45)},${A.Y(muz + slope * 0.45)}" stroke="var(--series2)" stroke-width="2" fill="none"/>`;
      s += `<line x1="${A.X(0)}" x2="${A.X(sz)}" y1="${A.Y(muz)}" y2="${A.Y(muz)}" stroke="var(--series2)" stroke-dasharray="2 3"/>`;
      for (const [x, y, lab] of [[sm, mm, 'market'], [sz, muz, 'zero-beta portfolio'], [0, muz, 'zero-beta rate']])
        s += `<circle cx="${A.X(x)}" cy="${A.Y(y)}" r="5" fill="${lab === 'market' ? 'var(--ink)' : 'var(--series2)'}" stroke="var(--paper)" stroke-width="2"/><text class="halo lab" x="${A.X(x) + 8}" y="${A.Y(y) + (lab === 'zero-beta rate' ? -8 : 16)}">${lab}</text>`;
      mu.forEach((m, i) => { s += `<circle cx="${A.X(vol[i])}" cy="${A.Y(m)}" r="3.5" fill="var(--paper)" stroke="var(--ink2)" stroke-width="1.5"/><text class="lab" x="${A.X(vol[i]) + 7}" y="${A.Y(m) + 4}">asset ${i + 1}</text>`; });
      svg.innerHTML = s; svg._A = A; svg._lo = ylo; svg._hi = yhi;
      C.readout([['Market volatility', pct(sm, 1)], ['Zero-beta rate $\\mu_z$', pct(muz), true], ['Gap over the riskless rate', pct(muz - p.r)],
        ['Slope of the security market line $\\mu_m-\\mu_z$', pct(mm - muz)], ['Minimum-variance mean $B/A$', pct(B0 / A0)]]);
    }
    hover(svg, fig, (px, py, cx, cy) => {
      const A = svg._A; if (!A) return;
      const m = svg._lo + (A.Hd - A.m.b - py) / (A.Hd - A.m.b - A.m.t) * (svg._hi - svg._lo);
      const z = Math.abs(m - B0 / A0) < 1e-4 ? null : B0 / A0 - (D0 / (A0 * A0)) / (m - B0 / A0);
      window.CompTip.show(`frontier portfolio with mean <b>${(100 * m).toFixed(2)}%</b><br>volatility ${(100 * sd(m)).toFixed(2)}% · ${m > B0 / A0 ? 'efficient' : 'inefficient'}<br>zero-beta rate ${z === null ? 'none (minimum-variance portfolio)' : (100 * z).toFixed(2) + '%'}`, cx, cy + 14);
    });
    observe(fig, draw);
  };

  /* ---------- II.3.3  Roll and Ross: zero-slope proxies near the frontier ---------- */
  W['roll-ross'] = mount => {
    const { svg, ctl, fig } = shell(mount, 'Proxies that show no relation between beta and average return',
      'Ten assets priced exactly by an untraded factor. Outer curve: the frontier. Inner curve: for each mean, the least-variance portfolio whose betas have a zero cross-sectional slope against average returns.',
      `<span><i style="background:var(--series1)"></i>Frontier</span><span><i style="background:var(--series2)"></i>Least-variance zero-slope proxies</span>`);
    const C = controls(ctl, { prefix: 'rr', sliders: [
      { id: 'rr-m', key: 'm', label: 'Mean return of the proxy', min: 0.045, max: 0.115, step: 0.0005, value: 0.07, fmt: v => pct(v, 2) }] }, () => draw());
    const N = 10, b = [...Array(N)].map((_, i) => 0.5 + 0.1 * i), mu = b.map(x => 0.03 + 0.06 * x);
    const S = b.map((bi, i) => b.map((bj, j) => 0.0256 * bi * bj + (i === j ? (0.20 + 0.01 * i) ** 2 : 0)));
    const mbar = mu.reduce((a, x) => a + x, 0) / N;
    const extra = S.map(r => r.reduce((a, v, j) => a + v * (mu[j] - mbar), 0));
    function solve(M, rhs) {
      const n = rhs.length, A = M.map((r, i) => [...r, rhs[i]]);
      for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; [A[c], A[p]] = [A[p], A[c]];
        for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]; } }
      return A.map((r, i) => r[n] / r[i]);
    }
    function minVar(t, withExtra) {
      const cons = [Array(N).fill(1), mu].concat(withExtra ? [extra] : []), rh = [1, t].concat(withExtra ? [0] : []), k = cons.length;
      const K = [];
      for (let i = 0; i < N; i++) K.push([...S[i].map(v => 2 * v), ...cons.map(c => c[i])]);
      for (let j = 0; j < k; j++) K.push([...cons[j], ...Array(k).fill(0)]);
      const x = solve(K, [...Array(N).fill(0), ...rh]).slice(0, N);
      const Sx = S.map(r => r.reduce((a, v, j) => a + v * x[j], 0)), v = x.reduce((a, xi, i) => a + xi * Sx[i], 0);
      return { w: x, sd: Math.sqrt(v), beta: Sx.map(y => y / v) };
    }
    const slope = beta => { const bb = beta.reduce((a, x) => a + x, 0) / N; let num = 0, den = 0; beta.forEach((x, i) => { num += (x - bb) * (mu[i] - mbar); den += (x - bb) ** 2; }); return num / den; };
    const curveF = [], curve0 = [];
    for (let t = 0.04; t <= 0.1201; t += 0.0005) { curveF.push([minVar(t, false).sd, t]); curve0.push([minVar(t, true).sd, t]); }
    function draw() {
      const p = C.vals, F = minVar(p.m, false), Z = minVar(p.m, true);
      const A = axes(svg, [0.1, 0.6], [0.04, 0.126], { xl: 'Standard deviation of return', yl: 'Mean return', yf: v => (100 * v).toFixed(0) + '%', xf: v => (100 * v).toFixed(0) + '%' });
      const clip = pts => pts.map(q => q[0] <= 0.6 ? q : null);
      let s = A.s;
      s += `<path d="${path(clip(curveF), A.X, A.Y)}" fill="none" stroke="var(--series1)" stroke-width="2"/>`;
      s += `<path d="${path(clip(curve0), A.X, A.Y)}" fill="none" stroke="var(--series2)" stroke-width="2"/>`;
      s += `<line x1="${A.X(F.sd)}" x2="${A.X(Math.min(Z.sd, 0.6))}" y1="${A.Y(p.m)}" y2="${A.Y(p.m)}" stroke="var(--ink2)" stroke-dasharray="3 3"/>`;
      s += `<circle cx="${A.X(F.sd)}" cy="${A.Y(p.m)}" r="5" fill="var(--series1)" stroke="var(--paper)" stroke-width="2"/>`;
      if (Z.sd <= 0.6) s += `<circle cx="${A.X(Z.sd)}" cy="${A.Y(p.m)}" r="5" fill="var(--series2)" stroke="var(--paper)" stroke-width="2"/>`;
      svg.innerHTML = s; svg._A = A;
      C.readout([['Frontier volatility at this mean', pct(F.sd)], ['Zero-slope proxy volatility', pct(Z.sd)], ['Extra volatility of the zero-slope proxy', pct(Z.sd - F.sd), true],
        ['Cross-sectional slope, frontier proxy', fx(slope(F.beta), 3)], ['Cross-sectional slope, zero-slope proxy', fx(Math.abs(slope(Z.beta)) < 1e-9 ? 0 : slope(Z.beta), 3)]]);
    }
    hover(svg, fig, (px, py, cx, cy) => {
      const A = svg._A; if (!A) return;
      const t = 0.04 + (A.Hd - A.m.b - py) / (A.Hd - A.m.b - A.m.t) * 0.08;
      if (t < 0.04 || t > 0.12) { window.CompTip.hide(); return; }
      const F = minVar(t, false), Z = minVar(t, true);
      window.CompTip.show(`mean <b>${(100 * t).toFixed(2)}%</b><br>frontier volatility ${(100 * F.sd).toFixed(2)}%<br>zero-slope proxy ${(100 * Z.sd).toFixed(2)}%`, cx, cy + 14);
    });
    observe(fig, draw);
  };

  /* ---------- II.4.3  Factor models as statements about efficiency ---------- */
  W['spanning'] = mount => {
    const { svg, ctl, fig } = shell(mount, 'Do the test assets beat the factors’ Sharpe ratio?',
      'Six assets with betas on two traded factors. With zero alphas the factors’ capital market line already has the maximum slope; alphas rotate the line through all assets upwards by $\\alpha\'\\Sigma_\\varepsilon^{-1}\\alpha$ in squared Sharpe ratio.',
      `<span><i style="background:var(--series1)"></i>Factors’ best line</span><span><i style="background:var(--series2)"></i>Best line using all assets</span><span><i style="background:var(--ink)"></i>Factors</span><span><i style="background:var(--paper);box-shadow:inset 0 0 0 2px var(--series2)"></i>Test assets</span>`);
    const C = controls(ctl, { prefix: 'sp2', sliders: [
      { id: 'sp2-a', key: 'a', label: 'Size of alternating alphas', min: 0, max: 0.03, step: 0.001, value: 0, fmt: v => pct(v, 1) },
      { id: 'sp2-l', key: 'l', label: 'Premium of factor 2, $\\lambda_2$', min: -0.02, max: 0.06, step: 0.0025, value: 0.03, fmt: v => pct(v, 2) }] }, () => draw());
    const B = [[0.8, -0.3], [1.0, 0.0], [1.1, 0.4], [0.9, 0.9], [1.3, 0.6], [0.7, 1.2]], se = [0.10, 0.12, 0.09, 0.11, 0.14, 0.13];
    const Sf = [[0.0256, 0.3 * 0.16 * 0.10], [0.3 * 0.16 * 0.10, 0.01]];
    function solve(M, rhs) { const n = rhs.length, A = M.map((r, i) => [...r, rhs[i]]);
      for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; [A[c], A[p]] = [A[p], A[c]];
        for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]; } }
      return A.map((r, i) => r[n] / r[i]); }
    const BSf = B.map(b => [b[0] * Sf[0][0] + b[1] * Sf[1][0], b[0] * Sf[0][1] + b[1] * Sf[1][1]]);
    const Sig = B.map((bi, i) => B.map((bj, j) => BSf[i][0] * bj[0] + BSf[i][1] * bj[1] + (i === j ? se[i] ** 2 : 0)));
    const Sall = [[...Sf[0], ...BSf.map(r => r[0])], [...Sf[1], ...BSf.map(r => r[1])], ...BSf.map((r, i) => [r[0], r[1], ...Sig[i]])];
    function draw() {
      const p = C.vals, lam = [0.06, p.l], al = B.map((_, i) => (i % 2 ? -1 : 1) * p.a);
      const mu = B.map((b, i) => b[0] * lam[0] + b[1] * lam[1] + al[i]);
      const srf = Math.sqrt(lam.reduce((s, x, i) => s + x * solve(Sf, lam)[i], 0));
      const m8 = [...lam, ...mu], x8 = solve(Sall, m8), srall = Math.sqrt(m8.reduce((s, x, i) => s + x * x8[i], 0));
      const grs = al.reduce((s, a, i) => s + a * a / se[i] ** 2, 0);
      const bvec = solve(Sf, lam).map(x => -x / 1.02);
      const vols = Sig.map((r, i) => Math.sqrt(r[i])), fv = [0.16, 0.10];
      const xmax = 0.3, ymax = Math.max(0.155, srall * xmax * 1.08, ...mu.map(x => x * 1.1));
      const A = axes(svg, [0, xmax], [Math.min(0, ...mu, p.l) - 0.005, ymax], { xl: 'Volatility', yl: 'Expected excess return', yf: v => (100 * v).toFixed(0) + '%', xf: v => (100 * v).toFixed(0) + '%' });
      let s = A.s;
      s += `<path d="M${A.X(0)},${A.Y(0)}L${A.X(xmax)},${A.Y(srf * xmax)}" stroke="var(--series1)" stroke-width="2" fill="none"/>`;
      if (srall - srf > 1e-6) s += `<path d="M${A.X(0)},${A.Y(0)}L${A.X(xmax)},${A.Y(srall * xmax)}" stroke="var(--series2)" stroke-width="2" fill="none"/>`;
      mu.forEach((m, i) => { s += `<circle cx="${A.X(vols[i])}" cy="${A.Y(m)}" r="4.5" fill="var(--paper)" stroke="var(--series2)" stroke-width="2"/>`; });
      lam.forEach((m, i) => { s += `<circle cx="${A.X(fv[i])}" cy="${A.Y(m)}" r="5" fill="var(--ink)" stroke="var(--paper)" stroke-width="2"/><text class="halo lab" x="${A.X(fv[i]) + 8}" y="${A.Y(m) - 8}">factor ${i + 1}</text>`; });
      svg.innerHTML = s; svg._A = A; svg._pts = mu.map((m, i) => [vols[i], m, al[i], B[i]]);
      C.readout([['Sharpe ratio of the factors', fx(srf, 3)], ['Sharpe ratio with all assets', fx(srall, 3), true], ['Gap in squared Sharpe ratio', fx(srall ** 2 - srf ** 2, 4)],
        ['$\\alpha\'\\Sigma_\\varepsilon^{-1}\\alpha$', fx(grs, 4)], ['Loadings $b$ in the discount factor', `${fx(bvec[0], 2)}, ${fx(bvec[1], 2)}`]]);
    }
    hover(svg, fig, (px, py, cx, cy) => {
      const A = svg._A, P = svg._pts; if (!A) return;
      let k = -1, d = 1e9; P.forEach((q, i) => { const dd = Math.hypot(A.X(q[0]) - px, A.Y(q[1]) - py); if (dd < d) { d = dd; k = i; } });
      if (d > 30) { window.CompTip.hide(); return; }
      const q = P[k]; window.CompTip.show(`Asset ${k + 1}: betas ${q[3][0].toFixed(1)}, ${q[3][1].toFixed(1)}<br>expected excess return ${(100 * q[1]).toFixed(2)}% · alpha ${(100 * q[2]).toFixed(1)}%`, cx, cy + 14);
    });
    observe(fig, draw);
  };

  /* ---------- II.5.2  Campbell–Shiller: who absorbs the variation in the dividend yield ---------- */
  W['cs-decomp'] = mount => {
    const { svg, ctl, fig } = shell(mount, 'What a high dividend yield forecasts, horizon by horizon',
      'For horizon $k$: $1 = b_r\\frac{1-(\\rho\\phi)^k}{1-\\rho\\phi} - b_d\\frac{1-(\\rho\\phi)^k}{1-\\rho\\phi} + (\\rho\\phi)^k$, with $b_d = b_r - (1-\\rho\\phi)$ from the one-period identity.',
      `<span><i style="background:var(--series1)"></i>Forecast by returns</span><span><i style="background:var(--series2)"></i>Forecast by dividend growth (minus)</span><span><i style="background:var(--ink2)"></i>Still in the dividend yield</span>`);
    const C = controls(ctl, { prefix: 'csd', sliders: [
      { id: 'csd-b', key: 'b', label: 'Return coefficient $b_r$', min: 0, max: 0.2, step: 0.001, value: 0.097, fmt: v => v.toFixed(3) },
      { id: 'csd-f', key: 'f', label: 'Persistence of the yield φ', min: 0.5, max: 0.99, step: 0.001, value: 0.941, fmt: v => v.toFixed(3) },
      { id: 'csd-r', key: 'r', label: 'Linearization constant ρ', min: 0.93, max: 0.99, step: 0.0001, value: 0.9638, fmt: v => v.toFixed(4) }] }, () => draw());
    function draw() {
      const p = C.vals, rf = p.r * p.f, bd = p.b - (1 - rf), K = 30;
      const R = [], D = [], Y = [];
      for (let k = 0; k <= K; k++) { const g = (1 - rf ** k) / (1 - rf); R.push([k, p.b * g]); D.push([k, -bd * g]); Y.push([k, rf ** k]); }
      const all = [...R, ...D, ...Y].map(q => q[1]), ylo = Math.min(-0.1, ...all) - 0.05, yhi = Math.max(1.1, ...all) + 0.05;
      const A = axes(svg, [0, K], [ylo, yhi], { xl: 'Horizon k (years)', yl: 'Share of a unit of variation in dp', yf: v => v.toFixed(1) });
      let s = A.s + `<line x1="${A.X(0)}" x2="${A.X(K)}" y1="${A.Y(0)}" y2="${A.Y(0)}" stroke="var(--axis)"/>`;
      s += `<path d="${path(Y, A.X, A.Y)}" fill="none" stroke="var(--ink2)" stroke-width="2" stroke-dasharray="5 4"/>`;
      s += `<path d="${path(D, A.X, A.Y)}" fill="none" stroke="var(--series2)" stroke-width="2"/>`;
      s += `<path d="${path(R, A.X, A.Y)}" fill="none" stroke="var(--series1)" stroke-width="2"/>`;
      svg.innerHTML = s; svg._A = A; svg._d = { R, D, Y };
      let half = R.findIndex(q => q[1] > 0.5);
      C.readout([['Implied dividend coefficient $b_d$', fx(bd, 3)], ['Long-run return coefficient', fx(p.b / (1 - rf), 3), true], ['Long-run dividend coefficient', fx(bd / (1 - rf), 3)],
        ['Return share passes one half at', half < 0 ? 'beyond 30 years' : half + ' years'], ['Half-life of the yield', fx(Math.log(0.5) / Math.log(p.f), 1) + ' years']]);
    }
    hover(svg, fig, (px, py, cx, cy) => {
      const A = svg._A, d = svg._d; if (!A) return; const k = clamp(Math.round(A.inv(px)), 0, 30);
      window.CompTip.show(`k = <b>${k}</b> years<br>returns ${d.R[k][1].toFixed(3)} · dividend growth ${d.D[k][1].toFixed(3)} · yield ${d.Y[k][1].toFixed(3)}<br>sum ${(d.R[k][1] + d.D[k][1] + d.Y[k][1]).toFixed(3)}`, cx, cy + 14);
    });
    observe(fig, draw);
  };

  /* ---------- II.5.1  The Gordon growth model ---------- */
  W['gordon'] = mount => {
    const { svg, ctl, fig } = shell(mount, 'Price–dividend ratio in the Gordon model as long-run growth varies',
      'With constant discount rate $r$ and growth $g<r$: $P_0/D_0=(1+g)/(r-g)$. The marker is the chosen growth rate; the dashed curve uses a discount rate one point higher.',
      `<span><i style="background:var(--series1)"></i>Discount rate r</span><span><i style="background:var(--series2)"></i>Discount rate r + 1 point</span>`);
    const C = controls(ctl, { prefix: 'gd', sliders: [
      { id: 'gd-r', key: 'r', label: 'Discount rate r', min: 0.03, max: 0.15, step: 0.0025, value: 0.08, fmt: v => pct(v, 2) },
      { id: 'gd-g', key: 'g', label: 'Growth rate g (marker)', min: -0.02, max: 0.10, step: 0.0025, value: 0.05, fmt: v => pct(v, 2) }] }, () => draw());
    const pd = (r, g) => g < r ? (1 + g) / (r - g) : Infinity;
    function draw() {
      const p = C.vals, cap = 100, gmin = -0.02, gmax = Math.min(0.12, p.r + 0.01);
      const A = axes(svg, [gmin, gmax], [0, cap], { xl: 'Long-run growth g', yl: 'Price–dividend ratio', yf: v => v.toFixed(0), xf: v => (100 * v).toFixed(0) + '%' });
      const c1 = [], c2 = [];
      for (let g = gmin; g <= gmax + 1e-9; g += (gmax - gmin) / 300) { const a = pd(p.r, g), b = pd(p.r + 0.01, g); c1.push([g, a <= cap ? a : NaN]); c2.push([g, b <= cap ? b : NaN]); }
      let s = A.s + `<path d="${path(c2, A.X, A.Y)}" fill="none" stroke="var(--series2)" stroke-width="2" stroke-dasharray="5 4"/><path d="${path(c1, A.X, A.Y)}" fill="none" stroke="var(--series1)" stroke-width="2"/>`;
      const v = pd(p.r, p.g), v2 = pd(p.r + 0.01, p.g);
      if (Number.isFinite(v) && v <= cap) s += `<circle cx="${A.X(p.g)}" cy="${A.Y(v)}" r="5.5" fill="var(--series1)" stroke="var(--paper)" stroke-width="2"/>`;
      svg.innerHTML = s; svg._A = A;
      const ok = p.g < p.r;
      C.readout([['Price–dividend ratio', ok ? fx(v, 2) : 'infinite', true], ['Dividend yield $D_1/P_0$', ok ? pct((1 + p.g) / v, 2) : '–'], ['Duration (years)', ok ? fx((1 + p.r) / (p.r - p.g), 1) : '–'],
        ['Price change if r rises 1 point', ok ? pct(v2 / v - 1, 1) : '–'], ['Share of value after year 30', ok ? pct(Math.pow((1 + p.g) / (1 + p.r), 30), 1) : '–']]);
    }
    hover(svg, fig, (px, py, cx, cy) => {
      const A = svg._A; if (!A) return; const p = C.vals, g = A.inv(px);
      window.CompTip.show(`g = <b>${(100 * g).toFixed(2)}%</b><br>P/D = ${Number.isFinite(pd(p.r, g)) ? pd(p.r, g).toFixed(1) : 'infinite'} at r · ${Number.isFinite(pd(p.r + 0.01, g)) ? pd(p.r + 0.01, g).toFixed(1) : 'infinite'} at r + 1 point`, cx, cy + 14);
    });
    observe(fig, draw);
  };

  /* ---------- II.2.1  Efficient risk sharing and the representative agent ---------- */
  W['risk-sharing'] = mount => {
    const { svg, ctl, fig } = shell(mount, 'Relative risk aversion of the representative agent',
      'Two power-utility agents share aggregate consumption efficiently: $\\lambda_1c_1^{-\\gamma_1}=\\lambda_2c_2^{-\\gamma_2}$, $c_1+c_2=C$. The representative agent\'s relative risk aversion is $C/(c_1/\\gamma_1+c_2/\\gamma_2)$.',
      `<span><i style="background:var(--series1)"></i>Representative agent</span><span><i style="background:var(--ink2);height:1px"></i>Individual risk aversions</span>`);
    const C = controls(ctl, { prefix: 'rs', sliders: [
      { id: 'rs-1', key: 'g1', label: 'Risk aversion of agent 1, $\\gamma_1$', min: 0.5, max: 10, step: 0.1, value: 1, fmt: v => v.toFixed(1) },
      { id: 'rs-2', key: 'g2', label: 'Risk aversion of agent 2, $\\gamma_2$', min: 0.5, max: 10, step: 0.1, value: 5, fmt: v => v.toFixed(1) },
      { id: 'rs-l', key: 'l', label: 'Planner\'s weight on agent 1, $\\lambda_1$', min: 0.05, max: 0.95, step: 0.01, value: 0.5, fmt: v => v.toFixed(2) },
      { id: 'rs-c', key: 'c', label: 'Aggregate consumption C (marker)', min: 0.25, max: 3, step: 0.01, value: 1, fmt: v => v.toFixed(2) }] }, () => draw());
    function share(Cc, p) {                          // bisection on c1
      let lo = 1e-12 * Cc, hi = Cc * (1 - 1e-12);
      const f = c1 => p.l * Math.pow(c1, -p.g1) - (1 - p.l) * Math.pow(Cc - c1, -p.g2);
      for (let k = 0; k < 80; k++) { const m = 0.5 * (lo + hi); if (f(m) > 0) lo = m; else hi = m; }
      const c1 = 0.5 * (lo + hi); return [c1, Cc - c1];
    }
    const rra = (Cc, p) => { const [a, b] = share(Cc, p); return Cc / (a / p.g1 + b / p.g2); };
    function draw() {
      const p = C.vals, pts = [];
      for (let x = 0.25; x <= 3.0001; x += 0.01) pts.push([x, rra(x, p)]);
      const ymax = Math.max(p.g1, p.g2) * 1.12;
      const A = axes(svg, [0.25, 3], [0, ymax], { xl: 'Aggregate consumption C', yl: 'Relative risk aversion', yf: v => v.toFixed(0), xf: v => v.toFixed(1) });
      let s = A.s;
      for (const [g, lab] of [[p.g1, 'agent 1'], [p.g2, 'agent 2']]) s += `<line x1="${A.X(0.25)}" x2="${A.X(3)}" y1="${A.Y(g)}" y2="${A.Y(g)}" stroke="var(--ink2)" stroke-dasharray="4 4"/><text class="halo lab" x="${A.X(3) - 6}" y="${A.Y(g) - 6}" text-anchor="end">${lab}: γ = ${g.toFixed(1)}</text>`;
      s += `<path d="${path(pts, A.X, A.Y)}" fill="none" stroke="var(--series1)" stroke-width="2"/>`;
      const gm = rra(p.c, p);
      s += `<circle cx="${A.X(p.c)}" cy="${A.Y(gm)}" r="5.5" fill="var(--series1)" stroke="var(--paper)" stroke-width="2"/>`;
      svg.innerHTML = s; svg._A = A;
      const [c1, c2] = share(p.c, p), T1 = c1 / p.g1, T2 = c2 / p.g2;
      C.readout([['Agent 1\'s share of consumption', pct(c1 / p.c, 1)], ['Representative relative risk aversion', fx(gm, 3), true], ['Agent 1\'s share of a marginal unit, $c_1\'(C)$', pct(T1 / (T1 + T2), 1)],
        ['Risk aversion at C = 0.5 and C = 2', `${fx(rra(0.5, p), 2)} and ${fx(rra(2, p), 2)}`]]);
    }
    hover(svg, fig, (px, py, cx, cy) => {
      const A = svg._A; if (!A) return; const p = C.vals, x = clamp(A.inv(px), 0.25, 3), [a] = share(x, p);
      window.CompTip.show(`C = <b>${x.toFixed(2)}</b><br>representative risk aversion ${rra(x, p).toFixed(2)}<br>agent 1's share ${(100 * a / x).toFixed(1)}%`, cx, cy + 14);
    });
    observe(fig, draw);
  };

  /* ---------- II.1.6  Arbitrage and good-deal bounds ---------- */
  W['good-deal'] = mount => {
    const { svg, ctl, fig } = shell(mount, 'Price bounds for a call as the good-deal threshold varies',
      'Three states with probabilities 40, 35 and 25 percent; bond and stock (paying 130, 100, 75, price 100) traded; $R^f=1.02$. Good-deal bounds: $\\mathbb E[x^*\\hat z]\\pm\\frac{\\sigma(e)}{R^f}\\sqrt{h^2-SR_{\\max}^2}$, intersected with the arbitrage bounds.',
      `<span><i style="background:var(--series1)"></i>Good-deal bounds</span><span><i style="background:var(--series2)"></i>Without positivity</span><span><i style="background:var(--ink2);height:1px"></i>Arbitrage bounds</span>`);
    const C = controls(ctl, { prefix: 'gdl', sliders: [
      { id: 'gdl-K', key: 'K', label: 'Strike of the call K', min: 76, max: 128, step: 1, value: 100, fmt: v => v.toFixed(0) },
      { id: 'gdl-h', key: 'h', label: 'Good-deal threshold h (marker)', min: 0.18, max: 1.5, step: 0.01, value: 0.5, fmt: v => v.toFixed(2) }] }, () => draw());
    const pi = [0.4, 0.35, 0.25], S = [130, 100, 75], Rf = 1.02, P = [1 / Rf, 100];
    const E = (a, b) => a.reduce((s, x, i) => s + pi[i] * x * b[i], 0);
    const X = [[1, 1, 1], S];                              // columns as payoff vectors
    const G = [[E(X[0], X[0]), E(X[0], X[1])], [E(X[1], X[0]), E(X[1], X[1])]];
    const dG = G[0][0] * G[1][1] - G[0][1] * G[1][0];
    const sol = r => [(G[1][1] * r[0] - G[0][1] * r[1]) / dG, (-G[1][0] * r[0] + G[0][0] * r[1]) / dG];
    const comb = c => [0, 1, 2].map(s => c[0] * X[0][s] + c[1] * X[1][s]);
    const xs = comb(sol(P)), Ex = E(xs, [1, 1, 1]), vx = E(xs, xs) - Ex * Ex, srmax = Math.sqrt(vx) / Ex;
    function model(K, h) {
      const z = S.map(x => Math.max(x - K, 0)), zh = comb(sol([E(X[0], z), E(X[1], z)])), e = z.map((x, i) => x - zh[i]);
      const mid = E(xs, zh), ee = E(e, e), se = Math.sqrt(ee - E(e, [1, 1, 1]) ** 2);
      let klo = -Infinity, khi = Infinity;
      e.forEach((es, i) => { if (es > 1e-12) klo = Math.max(klo, -xs[i] / es); else if (es < -1e-12) khi = Math.min(khi, -xs[i] / es); });
      const arb = [mid + klo * ee, mid + khi * ee];
      const half = se * Math.sqrt(Math.max(h * h / (Rf * Rf) - vx, 0));   // sigma(e)/Rf * sqrt(h^2 - SR^2)
      const raw = [mid - half, mid + half];
      const gd = [Math.max(raw[0], arb[0]), Math.min(raw[1], arb[1])];
      return { mid, arb, raw, gd, spanned: se < 1e-9 };
    }
    function draw() {
      const p = C.vals, hs = [], lo = [], hi = [], rlo = [], rhi = [];
      for (let h = srmax; h <= 1.5001; h += 0.005) { const m = model(p.K, h); hs.push(h); lo.push([h, m.gd[0]]); hi.push([h, m.gd[1]]); rlo.push([h, m.raw[0]]); rhi.push([h, m.raw[1]]); }
      const m0 = model(p.K, p.h);
      const ymin = Math.min(m0.arb[0], 0) - 0.5, ymax = m0.arb[1] * 1.25 + 0.5;
      const A = axes(svg, [0, 1.5], [ymin, ymax], { xl: 'Good-deal threshold h (maximum Sharpe ratio allowed)', yl: 'Price of the call', yf: v => v.toFixed(0), xf: v => v.toFixed(1) });
      const clip = pts => pts.map(q => q[1] >= ymin && q[1] <= ymax ? q : null);
      let s = A.s;
      for (const y of m0.arb) s += `<line x1="${A.X(0)}" x2="${A.X(1.5)}" y1="${A.Y(y)}" y2="${A.Y(y)}" stroke="var(--ink2)" stroke-dasharray="4 4"/>`;
      s += `<line x1="${A.X(srmax)}" x2="${A.X(srmax)}" y1="${A.m.t}" y2="${A.Y(ymin)}" stroke="var(--axis)"/><text class="halo lab" x="${A.X(srmax) + 5}" y="${A.m.t + 12}">market SR = ${srmax.toFixed(2)}</text>`;
      s += `<path d="${path(clip(rlo), A.X, A.Y)}" fill="none" stroke="var(--series2)" stroke-width="2" stroke-dasharray="5 4"/><path d="${path(clip(rhi), A.X, A.Y)}" fill="none" stroke="var(--series2)" stroke-width="2" stroke-dasharray="5 4"/>`;
      s += `<path d="${path(lo, A.X, A.Y)}" fill="none" stroke="var(--series1)" stroke-width="2"/><path d="${path(hi, A.X, A.Y)}" fill="none" stroke="var(--series1)" stroke-width="2"/>`;
      for (const y of m0.gd) s += `<circle cx="${A.X(p.h)}" cy="${A.Y(y)}" r="5" fill="var(--series1)" stroke="var(--paper)" stroke-width="2"/>`;
      svg.innerHTML = s; svg._A = A;
      C.readout([['Market maximum Sharpe ratio', fx(srmax, 3)], ['Arbitrage bounds', `${fx(m0.arb[0], 2)} to ${fx(m0.arb[1], 2)}`], ['Good-deal bounds at h', `${fx(m0.gd[0], 2)} to ${fx(m0.gd[1], 2)}`, true], ['Midpoint (no premium on the residual)', fx(m0.mid, 2)]]);
    }
    hover(svg, fig, (px, py, cx, cy) => {
      const A = svg._A; if (!A) return; const h = Math.max(srmax, clamp(A.inv(px), 0, 1.5)), m = model(C.vals.K, h);
      window.CompTip.show(`h = <b>${h.toFixed(2)}</b><br>good-deal bounds ${m.gd[0].toFixed(2)} to ${m.gd[1].toFixed(2)}`, cx, cy + 14);
    });
    observe(fig, draw);
  };

  /* ---------- II.4.1  APT: Huberman's asymptotic arbitrage ---------- */
  W['apt-arb'] = mount => {
    const { svg, ctl, fig } = shell(mount, 'Sharpe ratio of the arbitrage portfolio as the number of assets grows',
      'Pricing errors $\\alpha_i=\\pm a/i^{p}$ and idiosyncratic volatility $\\sigma_\\varepsilon$: the zero-cost, zero-beta portfolio has Sharpe ratio $\\sqrt{\\sum_{i\\le N}\\alpha_i^2}\\,/\\sigma_\\varepsilon$ (ignoring the small adjustment that makes errors orthogonal to betas).',
      `<span><i style="background:var(--series1)"></i>Errors that do not die out (p = 0)</span><span><i style="background:var(--series2)"></i>Errors that decay at rate p</span>`);
    const C = controls(ctl, { prefix: 'ap', sliders: [
      { id: 'ap-a', key: 'a', label: 'Size of pricing errors a', min: 0.001, max: 0.02, step: 0.0005, value: 0.005, fmt: v => pct(v, 2) },
      { id: 'ap-s', key: 's', label: 'Idiosyncratic volatility $\\sigma_\\varepsilon$', min: 0.1, max: 0.6, step: 0.01, value: 0.3, fmt: v => pct(v, 0) },
      { id: 'ap-p', key: 'p', label: 'Decay rate p', min: 0, max: 1.5, step: 0.05, value: 1, fmt: v => v.toFixed(2) }] }, () => draw());
    const Nmax = 5000;
    function draw() {
      const q = C.vals, c1 = [], c2 = [];
      let s1 = 0, s2 = 0;
      for (let n = 1; n <= Nmax; n++) { s1 += q.a * q.a; s2 += q.a * q.a / Math.pow(n, 2 * q.p); if (n % 10 === 0 || n === 1) { c1.push([n, Math.sqrt(s1) / q.s]); c2.push([n, Math.sqrt(s2) / q.s]); } }
      const ymax = Math.max(c1[c1.length - 1][1], c2[c2.length - 1][1]) * 1.08;
      const A = axes(svg, [0, Nmax], [0, ymax], { xl: 'Number of assets N', yl: 'Sharpe ratio', yf: v => v.toFixed(2), xf: v => v.toFixed(0) });
      svg.innerHTML = A.s + `<path d="${path(c1, A.X, A.Y)}" fill="none" stroke="var(--series1)" stroke-width="2"/><path d="${path(c2, A.X, A.Y)}" fill="none" stroke="var(--series2)" stroke-width="2"/>`;
      svg._A = A; svg._c = [c1, c2];
      const at = (c, n) => c[Math.min(c.length - 1, Math.round(n / 10))][1];
      C.readout([['Sharpe ratio at N = 1,000, p = 0', fx(at(c1, 1000), 3)], ['Sharpe ratio at N = 1,000, decaying', fx(at(c2, 1000), 3)], ['Sharpe ratio at N = 5,000, decaying', fx(at(c2, 5000), 3)],
        ['Does the decaying sum converge?', q.p > 0.5 ? 'yes: the APT holds' : 'no: asymptotic arbitrage', true]]);
    }
    hover(svg, fig, (px, py, cx, cy) => {
      const A = svg._A; if (!A) return; const n = clamp(Math.round(A.inv(px) / 10) * 10, 1, Nmax), [c1, c2] = svg._c, k = Math.min(c1.length - 1, Math.round(n / 10));
      window.CompTip.show(`N = <b>${n}</b><br>p = 0: ${c1[k][1].toFixed(3)} · decaying: ${c2[k][1].toFixed(3)}`, cx, cy + 14);
    });
    observe(fig, draw);
  };

  /* ---------- II.4.2  ICAPM: bad beta and good beta ---------- */
  W['cv-beta'] = mount => {
    const { svg, ctl, fig } = shell(mount, 'Premium on an asset with market beta one, by the source of its beta',
      'Campbell–Vuolteenaho: premium $=\\gamma\\sigma_M^2\\beta_{CF}+\\sigma_M^2\\beta_{DR}$ with $\\beta_{CF}+\\beta_{DR}=1$. The horizontal axis is the cash-flow share $\\beta_{CF}$.',
      `<span><i style="background:var(--series1)"></i>Risk aversion γ</span><span><i style="background:var(--ink2);height:1px"></i>γ = 1 (the CAPM)</span><span><i style="background:var(--series2)"></i>Growth-like and value-like assets</span>`);
    const C = controls(ctl, { prefix: 'cvb', sliders: [
      { id: 'cvb-g', key: 'g', label: 'Relative risk aversion γ', min: 1, max: 20, step: 0.5, value: 5, fmt: v => v.toFixed(1) },
      { id: 'cvb-s', key: 's', label: 'Market volatility $\\sigma_M$', min: 0.1, max: 0.3, step: 0.005, value: 0.17, fmt: v => pct(v, 1) }] }, () => draw());
    function draw() {
      const p = C.vals, v = p.s * p.s, prem = x => v * (p.g * x + (1 - x));
      const ymax = Math.max(prem(1), v) * 1.1;
      const A = axes(svg, [0, 1], [0, ymax], { xl: 'Share of beta from cash-flow news, β_CF', yl: 'Premium (log-adjusted)', yf: x => (100 * x).toFixed(0) + '%', xf: x => x.toFixed(1) });
      let s = A.s + `<line x1="${A.X(0)}" x2="${A.X(1)}" y1="${A.Y(v)}" y2="${A.Y(v)}" stroke="var(--ink2)" stroke-dasharray="4 4"/>`;
      s += `<path d="M${A.X(0)},${A.Y(prem(0))}L${A.X(1)},${A.Y(prem(1))}" stroke="var(--series1)" stroke-width="2" fill="none"/>`;
      for (const [x, lab] of [[0.2, 'growth-like'], [0.4, 'value-like']]) s += `<circle cx="${A.X(x)}" cy="${A.Y(prem(x))}" r="5.5" fill="var(--series2)" stroke="var(--paper)" stroke-width="2"/><text class="halo lab" x="${A.X(x) + 8}" y="${A.Y(prem(x)) - 9}">${lab}</text>`;
      svg.innerHTML = s; svg._A = A;
      C.readout([['Price of cash-flow beta $\\gamma\\sigma_M^2$', pct(p.g * v)], ['Price of discount-rate beta $\\sigma_M^2$', pct(v)], ['Growth-like premium (β_CF = 0.2)', pct(prem(0.2))], ['Value-like premium (β_CF = 0.4)', pct(prem(0.4))], ['Value minus growth', pct(prem(0.4) - prem(0.2)), true]]);
    }
    hover(svg, fig, (px, py, cx, cy) => {
      const A = svg._A; if (!A) return; const p = C.vals, x = clamp(A.inv(px), 0, 1), v = p.s * p.s;
      window.CompTip.show(`β_CF = <b>${x.toFixed(2)}</b>, β_DR = ${(1 - x).toFixed(2)}<br>premium ${(100 * v * (p.g * x + 1 - x)).toFixed(2)}% (CAPM-like: ${(100 * v).toFixed(2)}%)`, cx, cy + 14);
    });
    observe(fig, draw);
  };

  /* ---------- II.4.4  Conditional CAPM: how large can the unconditional alpha be? ---------- */
  W['cond-capm'] = mount => {
    const { svg, ctl, fig } = shell(mount, 'Unconditional alpha of a stock priced exactly by the conditional CAPM',
      '$\\alpha^u=\\operatorname{corr}(\\beta_t,\\lambda_t)\\,\\sigma(\\beta)\\,\\sigma(\\lambda)\\,(1-\\mathbb E[\\lambda]^2/\\operatorname{var}(R^e_m))$, in percent per month; the band is the Lewellen–Nagel bound $\\pm\\sigma(\\beta)\\sigma(\\lambda)$.',
      `<span><i style="background:var(--series1)"></i>Unconditional alpha</span><span><i style="background:var(--accent-wash);height:10px"></i>Bound</span><span><i style="background:var(--series2);height:1px"></i>Anomaly to explain</span>`);
    const C = controls(ctl, { prefix: 'cc', sliders: [
      { id: 'cc-b', key: 'sb', label: 'Volatility of beta σ(β)', min: 0, max: 1, step: 0.01, value: 0.3, fmt: v => v.toFixed(2) },
      { id: 'cc-l', key: 'sl', label: 'Volatility of the monthly premium σ(λ)', min: 0, max: 0.015, step: 0.0005, value: 0.005, fmt: v => pct(v, 2) },
      { id: 'cc-a', key: 'an', label: 'Anomaly alpha per month', min: 0, max: 0.015, step: 0.0005, value: 0.005, fmt: v => pct(v, 2) }] }, () => draw());
    const El = 0.005, sig = 0.045;
    function draw() {
      const p = C.vals, corr = 1 - El * El / (sig * sig + p.sl * p.sl), bound = p.sb * p.sl;
      const ymax = Math.max(bound, p.an) * 1.25 + 0.0002;
      const A = axes(svg, [-1, 1], [-ymax, ymax], { xl: 'Correlation between beta and the market premium', yl: 'Alpha per month', yf: v => (100 * v).toFixed(2) + '%', xf: v => v.toFixed(1) });
      let s = `<rect x="${A.X(-1)}" y="${A.Y(bound)}" width="${A.X(1) - A.X(-1)}" height="${Math.max(0, A.Y(-bound) - A.Y(bound))}" fill="var(--accent-wash)"/>` + A.s;
      s += `<line x1="${A.X(-1)}" x2="${A.X(1)}" y1="${A.Y(p.an)}" y2="${A.Y(p.an)}" stroke="var(--series2)" stroke-dasharray="5 4" stroke-width="2"/>`;
      s += `<path d="M${A.X(-1)},${A.Y(-bound * corr)}L${A.X(1)},${A.Y(bound * corr)}" stroke="var(--series1)" stroke-width="2" fill="none"/>`;
      for (const r of [0.5, 1]) s += `<circle cx="${A.X(r)}" cy="${A.Y(r * bound * corr)}" r="5" fill="var(--series1)" stroke="var(--paper)" stroke-width="2"/>`;
      svg.innerHTML = s; svg._A = A;
      C.readout([['Largest possible alpha (corr = 1)', pct(bound * corr, 3), true], ['Alpha at corr = 0.5', pct(0.5 * bound * corr, 3)], ['Share of the anomaly explained at most', p.an > 0 ? pct(Math.min(1, bound * corr / p.an), 0) : '–']]);
    }
    hover(svg, fig, (px, py, cx, cy) => {
      const A = svg._A; if (!A) return; const p = C.vals, r = clamp(A.inv(px), -1, 1), corr = 1 - El * El / (sig * sig + p.sl * p.sl);
      window.CompTip.show(`corr = <b>${r.toFixed(2)}</b><br>alpha ${(100 * r * p.sb * p.sl * corr).toFixed(3)}% a month`, cx, cy + 14);
    });
    observe(fig, draw);
  };

  /* ---------- II.5.3  The term structure of equity risk premia ---------- */
  W['strips'] = mount => {
    const { svg, ctl, fig } = shell(mount, 'Risk premium on dividend strips by maturity',
      'Dividend growth with a persistent component ($\\phi$, $\\sigma_x$) and priced short-run and long-run shocks: premium$_n=\\lambda_d\\sigma_d+\\lambda_x\\sigma_x(1-\\phi^{n-1})/(1-\\phi)$. The dashed line is the index premium, a price-weighted average across strips.',
      `<span><i style="background:var(--series1)"></i>Strip premium</span><span><i style="background:var(--series2);height:1px"></i>Index premium</span>`);
    const C = controls(ctl, { prefix: 'st', sliders: [
      { id: 'st-x', key: 'lx', label: 'Price of long-run growth risk $\\lambda_x$', min: -0.6, max: 0.6, step: 0.01, value: 0.3, fmt: v => v.toFixed(2) },
      { id: 'st-d', key: 'ld', label: 'Price of short-run risk $\\lambda_d$', min: 0, max: 0.6, step: 0.01, value: 0.2, fmt: v => v.toFixed(2) },
      { id: 'st-p', key: 'ph', label: 'Persistence φ', min: 0, max: 0.97, step: 0.01, value: 0.9, fmt: v => v.toFixed(2) }] }, () => draw());
    const mu = 0.02, sd = 0.10, sx = 0.01, rf = 0.02, N = 4000;
    function model(p) {
      let A = 0, B = 0; const prem = [], w = [];
      for (let n = 1; n <= N; n++) { const pr = p.ld * sd + p.lx * B * sx; const An = A - rf + mu + 0.5 * sd * sd - p.ld * sd + 0.5 * (B * sx) ** 2 - p.lx * B * sx; prem.push(pr); w.push(Math.exp(An)); A = An; B = 1 + p.ph * B; }
      const W0 = w.reduce((a, x) => a + x, 0), idx = w.reduce((a, x, i) => a + x * prem[i], 0) / W0;
      return { prem, pd: W0, idx, conv: w[N - 1] / W0 < 1e-6 };
    }
    function draw() {
      const p = C.vals, m = model(p), pts = m.prem.slice(0, 30).map((v, i) => [i + 1, v]);
      const lo = Math.min(0, ...pts.map(q => q[1]), m.idx) - 0.005, hi = Math.max(...pts.map(q => q[1]), m.idx) + 0.01;
      const A = axes(svg, [1, 30], [lo, hi], { xl: 'Maturity of the dividend strip (years)', yl: 'Risk premium', yf: v => (100 * v).toFixed(0) + '%', xf: v => v.toFixed(0) });
      let s = A.s + `<line x1="${A.X(1)}" x2="${A.X(30)}" y1="${A.Y(m.idx)}" y2="${A.Y(m.idx)}" stroke="var(--series2)" stroke-width="2" stroke-dasharray="5 4"/>`;
      s += `<path d="${path(pts, A.X, A.Y)}" fill="none" stroke="var(--series1)" stroke-width="2"/>`;
      for (const n of [1, 10, 30]) s += `<circle cx="${A.X(n)}" cy="${A.Y(m.prem[n - 1])}" r="4.5" fill="var(--series1)" stroke="var(--paper)" stroke-width="2"/>`;
      svg.innerHTML = s; svg._A = A; svg._m = m;
      C.readout([['1-year strip premium', pct(m.prem[0])], ['10-year strip premium', pct(m.prem[9])], ['30-year strip premium', pct(m.prem[29])], ['Index premium (price-weighted)', m.conv ? pct(m.idx) : '–', true], ['Price–dividend ratio', m.conv ? fx(m.pd, 1) : 'no finite price']]);
    }
    hover(svg, fig, (px, py, cx, cy) => {
      const A = svg._A; if (!A) return; const n = clamp(Math.round(A.inv(px)), 1, 30);
      window.CompTip.show(`maturity <b>${n}</b> years<br>premium ${(100 * svg._m.prem[n - 1]).toFixed(2)}%`, cx, cy + 14);
    });
    observe(fig, draw);
  };

  /* ---------- II.2.4  q-theory: expected returns, investment and profitability ---------- */
  W['invret'] = mount => {
    const { svg, ctl, fig } = shell(mount, 'Expected stock return implied by investment and profitability',
      'Investment return $\\big[\\Pi + \\tfrac a2 i\'^2 + (1-\\delta)(1+a\\,i\')\\big]/(1+a\\,i)$, holding expected next-year investment $i\'$ fixed. Lines show three levels of profitability Π.',
      `<span><i style="background:var(--series1)"></i>Profitability Π (slider)</span><span><i style="background:var(--series2)"></i>Π + 5 points</span><span><i style="background:var(--ink2);height:1px"></i>Π − 5 points</span>`);
    const C = controls(ctl, { prefix: 'iv', sliders: [
      { id: 'iv-p', key: 'p', label: 'Profitability Π', min: 0.05, max: 0.35, step: 0.005, value: 0.15, fmt: v => pct(v, 1) },
      { id: 'iv-a', key: 'a', label: 'Adjustment cost a', min: 0, max: 8, step: 0.1, value: 1, fmt: v => v.toFixed(1) },
      { id: 'iv-n', key: 'n', label: 'Expected next-year investment rate i\'', min: 0, max: 0.3, step: 0.005, value: 0.1, fmt: v => pct(v, 1) },
      { id: 'iv-d', key: 'd', label: 'Depreciation δ', min: 0.02, max: 0.2, step: 0.005, value: 0.08, fmt: v => pct(v, 1) },
      { id: 'iv-i', key: 'i', label: 'Current investment rate i (marker)', min: 0, max: 0.3, step: 0.005, value: 0.1, fmt: v => pct(v, 1) }] }, () => draw());
    const f = (p, pi, i) => (pi + 0.5 * p.a * p.n * p.n + (1 - p.d) * (1 + p.a * p.n)) / (1 + p.a * i) - 1;
    function draw() {
      const p = C.vals, lines = [[p.p, 'var(--series1)', ''], [p.p + 0.05, 'var(--series2)', ''], [Math.max(0, p.p - 0.05), 'var(--ink2)', '4 4']];
      const vals = []; lines.forEach(([pi]) => { for (let i = 0; i <= 0.3001; i += 0.005) vals.push(f(p, pi, i)); });
      const lo = Math.min(...vals), hi = Math.max(...vals);
      const A = axes(svg, [0, 0.3], [lo - 0.02, hi + 0.02], { xl: 'Current investment rate i = I/K', yl: 'Expected stock return', yf: v => (100 * v).toFixed(0) + '%', xf: v => (100 * v).toFixed(0) + '%' });
      let s = A.s;
      for (const [pi, col, dash] of lines) { const pts = []; for (let i = 0; i <= 0.3001; i += 0.005) pts.push([i, f(p, pi, i)]); s += `<path d="${path(pts, A.X, A.Y)}" fill="none" stroke="${col}" stroke-width="2" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`; }
      s += `<circle cx="${A.X(p.i)}" cy="${A.Y(f(p, p.p, p.i))}" r="5.5" fill="var(--series1)" stroke="var(--paper)" stroke-width="2"/>`;
      svg.innerHTML = s; svg._A = A;
      C.readout([['Expected return at the marker', pct(f(p, p.p, p.i)), true], ['Marginal q = 1 + a i', fx(1 + p.a * p.i, 3)], ['Effect of +5 points of profitability', pct(f(p, p.p + 0.05, p.i) - f(p, p.p, p.i))], ['Return if i = i\' (steady investment)', pct(f(p, p.p, p.n))]]);
    }
    hover(svg, fig, (px, py, cx, cy) => {
      const A = svg._A; if (!A) return; const p = C.vals, i = clamp(A.inv(px), 0, 0.3);
      window.CompTip.show(`i = <b>${(100 * i).toFixed(1)}%</b><br>expected return ${(100 * f(p, p.p, i)).toFixed(2)}% (Π = ${(100 * p.p).toFixed(1)}%)`, cx, cy + 14);
    });
    observe(fig, draw);
  };

  /* ---------- II.5.4  Long-run valuation: yields converge to -ln(rho) ---------- */
  W['hs-yields'] = mount => {
    const { svg, ctl, fig } = shell(mount, 'Bond yields by maturity from three growth states',
      'Power utility over a three-state Markov chain for consumption growth (4, 2 and −3 percent). Yields converge to $-\\ln\\rho$, where $\\rho$ is the Perron–Frobenius root of the state-price matrix $P_{ij}=\\pi_{ij}\\,\\delta g_j^{-\\gamma}$.',
      `<span><i style="background:var(--series1)"></i>From the high-growth state</span><span><i style="background:var(--ink2)"></i>From the normal state</span><span><i style="background:var(--series2)"></i>From the low-growth state</span>`);
    const C = controls(ctl, { prefix: 'hy', sliders: [
      { id: 'hy-g', key: 'g', label: 'Relative risk aversion γ', min: 0.5, max: 8, step: 0.1, value: 2, fmt: v => v.toFixed(1) },
      { id: 'hy-d', key: 'd', label: 'Discount factor δ', min: 0.95, max: 0.999, step: 0.001, value: 0.99, fmt: v => v.toFixed(3) }] }, () => draw());
    const pi = [[0.90, 0.08, 0.02], [0.10, 0.80, 0.10], [0.05, 0.25, 0.70]], gr = [1.04, 1.02, 0.97];
    function model(p) {
      const P = pi.map(r => r.map((x, j) => x * p.d * Math.pow(gr[j], -p.g)));
      let e = [1, 1, 1], rho = 1;
      for (let k = 0; k < 500; k++) { const n = P.map(r => r.reduce((a, x, j) => a + x * e[j], 0)); rho = Math.max(...n); e = n.map(x => x / rho); }
      const Y = [[], [], []]; let B = [1, 1, 1];
      for (let n = 1; n <= 60; n++) { B = P.map(r => r.reduce((a, x, j) => a + x * B[j], 0)); B.forEach((b, i) => Y[i].push([n, -Math.log(b) / n])); }
      const rec = P[2].map((x, j) => x * e[j] / (rho * e[2]));
      return { rho, Y, rec };
    }
    function draw() {
      const p = C.vals, m = model(p), all = m.Y.flat().map(q => q[1]);
      const lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo) * 0.1 + 0.002;
      const A = axes(svg, [1, 60], [lo - pad, hi + pad], { xl: 'Maturity (years)', yl: 'Yield', yf: v => (100 * v).toFixed(1) + '%', xf: v => v.toFixed(0) });
      let s = A.s + `<line x1="${A.X(1)}" x2="${A.X(60)}" y1="${A.Y(-Math.log(m.rho))}" y2="${A.Y(-Math.log(m.rho))}" stroke="var(--axis)" stroke-dasharray="3 3"/>`;
      const cols = ['var(--series1)', 'var(--ink2)', 'var(--series2)'];
      m.Y.forEach((y, i) => { s += `<path d="${path(y, A.X, A.Y)}" fill="none" stroke="${cols[i]}" stroke-width="2"/>`; });
      svg.innerHTML = s; svg._A = A; svg._m = m;
      C.readout([['Long-run yield $-\\ln\\rho$', pct(-Math.log(m.rho)), true], ['Short yields: high, normal, low', m.Y.map(y => pct(y[0][1], 1)).join(', ')],
        ['From low state, stay low: true', '70.0%'], ['From low state, stay low: recovered', pct(m.rec[2], 1)], ['From low state, jump to high: recovered (true 5%)', pct(m.rec[0], 1)]]);
    }
    hover(svg, fig, (px, py, cx, cy) => {
      const A = svg._A; if (!A) return; const n = clamp(Math.round(A.inv(px)), 1, 60), Y = svg._m.Y;
      window.CompTip.show(`maturity <b>${n}</b><br>high ${(100 * Y[0][n - 1][1]).toFixed(2)}% · normal ${(100 * Y[1][n - 1][1]).toFixed(2)}% · low ${(100 * Y[2][n - 1][1]).toFixed(2)}%`, cx, cy + 14);
    });
    observe(fig, draw);
  };

  /* ---------- Generic line-chart widget used by most entries ----------
     spec: { title, sub, legend: [[label, color, dash]], prefix, sliders, x: p => [lo, hi],
             xl, yl, xf, yf, series: p => [{ pts, color, dash, width }], marks: p => [{ x, y, color, label }],
             ylim: (p, ys) => [lo, hi], readout: p => rows, tip: (p, x) => html, bands: p => [{ y0, y1 }] } */
  W.__line = spec => mount => {
    const legend = (spec.legend || []).map(([l, c, d]) => `<span><i style="background:${c};${d ? 'height:1px' : ''}"></i>${l}</span>`).join('');
    const { svg, ctl, fig } = shell(mount, spec.title, spec.sub, legend);
    const C = controls(ctl, { prefix: spec.prefix, sliders: spec.sliders }, () => draw());
    function draw() {
      const p = C.vals, xd = spec.x(p), ser = spec.series(p), marks = spec.marks ? spec.marks(p) : [];
      const ys = ser.flatMap(s => s.pts.map(q => q && q[1]).filter(Number.isFinite)).concat(marks.map(m => m.y).filter(Number.isFinite));
      let yd = spec.ylim ? spec.ylim(p, ys) : null;
      if (!yd) { let lo = Math.min(...ys), hi = Math.max(...ys); const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.1 || 1; yd = [lo - pad, hi + pad]; if (spec.zero && lo >= 0) yd[0] = 0; }
      const A = axes(svg, xd, yd, { xl: spec.xl, yl: spec.yl, xf: spec.xf, yf: spec.yf });
      let s = '';
      for (const b of (spec.bands ? spec.bands(p) : [])) s += `<rect x="${A.X(xd[0])}" y="${A.Y(Math.min(b.y1, yd[1]))}" width="${A.X(xd[1]) - A.X(xd[0])}" height="${Math.max(0, A.Y(Math.max(b.y0, yd[0])) - A.Y(Math.min(b.y1, yd[1])))}" fill="${b.color || 'var(--accent-wash)'}"/>`;
      s += A.s;
      const clip = pts => pts.map(q => q && Number.isFinite(q[1]) && q[1] >= yd[0] - 1e-12 && q[1] <= yd[1] + 1e-12 ? q : null);
      for (const se of ser) s += `<path d="${path(clip(se.pts), A.X, A.Y)}" fill="none" stroke="${se.color || 'var(--series1)'}" stroke-width="${se.width || 2}" ${se.dash ? `stroke-dasharray="${se.dash}"` : ''} stroke-linejoin="round"/>`;
      for (const m of marks) if (Number.isFinite(m.y) && m.y >= yd[0] && m.y <= yd[1]) s += `<circle cx="${A.X(m.x)}" cy="${A.Y(m.y)}" r="5" fill="${m.color || 'var(--series1)'}" stroke="var(--paper)" stroke-width="2"/>` + (m.label ? `<text class="halo lab" x="${A.X(m.x) + 8}" y="${A.Y(m.y) - 8}">${m.label}</text>` : '');
      svg.innerHTML = s; svg._A = A;
      if (spec.readout) C.readout(spec.readout(p));
    }
    hover(svg, fig, (px, py, cx, cy) => {
      const A = svg._A; if (!A || !spec.tip) return; const xd = spec.x(C.vals), x = clamp(A.inv(px), xd[0], xd[1]);
      window.CompTip.show(spec.tip(C.vals, x), cx, cy + 14);
    });
    observe(fig, draw);
  };
  W.__fmt = { pct, fx, clamp };

  /* ---------- 0.1.1  Conditional expectation with coarse information ---------- */
  {
    const erf = x => { const t = 1 / (1 + 0.3275911 * Math.abs(x)); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; };
    const Phi = z => z === Infinity ? 1 : z === -Infinity ? 0 : 0.5 * (1 + erf(z / Math.SQRT2)), phi = z => Number.isFinite(z) ? Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) : 0;
    W.__normal = { Phi, phi, erf };
    const cells = (k, r) => { const e = [-Infinity]; for (let j = 1; j < k; j++) e.push(-3 + 6 * j / k); e.push(Infinity);
      const out = []; for (let j = 0; j < k; j++) { const a = e[j], b = e[j + 1], p = Phi(b) - Phi(a); out.push({ a, b, p, m: r * (phi(a) - phi(b)) / p }); } return out; };
    W['cond-exp'] = W.__line({
      title: 'Forecasting X with coarse and with full information', prefix: 'ce',
      sub: '$X=\\rho s+\\sqrt{1-\\rho^2}\\,\\varepsilon$. The step function is $\\mathbb E[X\\mid \\text{bin of } s]$ with $k$ equal-width bins on $[-3,3]$ and open tails; the line is $\\mathbb E[X\\mid s]=\\rho s$.',
      legend: [['E[X | bin]', 'var(--series1)'], ['E[X | s]', 'var(--series2)']],
      sliders: [{ id: 'ce-k', key: 'k', label: 'Number of bins k', min: 1, max: 30, step: 1, value: 4, fmt: v => v.toFixed(0) },
                { id: 'ce-r', key: 'r', label: 'Correlation ρ', min: 0, max: 1, step: 0.01, value: 0.8, fmt: v => v.toFixed(2) }],
      x: () => [-3.5, 3.5], xl: 'Signal s', yl: 'Forecast of X', xf: v => v.toFixed(0), yf: v => v.toFixed(1),
      ylim: p => [-3.5 * Math.max(p.r, 0.05), 3.5 * Math.max(p.r, 0.05)],
      series: p => { const c = cells(p.k, p.r), st = [];
        c.forEach(z => { const a = Math.max(z.a, -3.5), b = Math.min(z.b, 3.5); st.push([a, z.m], [b, z.m], null); });
        return [{ pts: [[-3.5, -3.5 * p.r], [3.5, 3.5 * p.r]], color: 'var(--series2)' }, { pts: st, color: 'var(--series1)', width: 2.5 }]; },
      readout: p => { const c = cells(p.k, p.r), v = c.reduce((a, z) => a + z.p * z.m * z.m, 0);
        return [['Share of var(X) explained by the bins', pct(v, 1), true], ['Share explained by full knowledge of s', pct(p.r * p.r, 1)], ['Expected squared forecast error', fx(1 - v, 3)]]; },
      tip: (p, x) => { const c = cells(p.k, p.r).find(z => x >= z.a && x < z.b); return `s = <b>${x.toFixed(2)}</b><br>E[X | bin] = ${c.m.toFixed(3)} · E[X | s] = ${(p.r * x).toFixed(3)}`; }
    });
  }

  /* ---------- 0.1.2  Gambler's ruin: probability of hitting N before 0 ---------- */
  {
    const rp = (x, N, p) => Math.abs(p - 0.5) < 1e-12 ? x / N : (1 - Math.pow((1 - p) / p, x)) / (1 - Math.pow((1 - p) / p, N));
    W['ruin'] = W.__line({
      title: 'Probability of reaching the upper barrier before zero', prefix: 'ru',
      sub: 'A ±1 random walk with up-probability $p$, started at $x$: $\\Pr(\\text{hit }N\\text{ first})=\\frac{1-(q/p)^x}{1-(q/p)^N}$, or $x/N$ when $p=\\tfrac12$.',
      legend: [['Up-probability p', 'var(--series1)'], ['Fair walk, p = 0.5', 'var(--ink2)', 1]],
      sliders: [{ id: 'ru-p', key: 'p', label: 'Up-probability p', min: 0.45, max: 0.55, step: 0.0025, value: 0.52, fmt: v => v.toFixed(4) },
                { id: 'ru-N', key: 'N', label: 'Upper barrier N', min: 10, max: 200, step: 2, value: 50, fmt: v => v.toFixed(0) },
                { id: 'ru-x', key: 'x', label: 'Starting point x as a share of N (marker)', min: 0.02, max: 0.98, step: 0.02, value: 0.5, fmt: v => pct(v, 0) }],
      x: p => [0, p.N], xl: 'Starting point x', yl: 'Probability', xf: v => v.toFixed(0), yf: v => (100 * v).toFixed(0) + '%', ylim: () => [0, 1.02],
      series: p => { const a = [], b = []; for (let x = 0; x <= p.N; x++) { a.push([x, rp(x, p.N, p.p)]); b.push([x, x / p.N]); } return [{ pts: b, color: 'var(--ink2)', dash: '4 4' }, { pts: a, color: 'var(--series1)' }]; },
      marks: p => { const x = Math.round(p.x * p.N); return [{ x, y: rp(x, p.N, p.p) }]; },
      readout: p => { const x = Math.round(p.x * p.N); return [['Probability from x = ' + x, pct(rp(x, p.N, p.p), 1), true], ['Fair-walk probability', pct(x / p.N, 1)], ['Expected duration if fair, x(N−x)', (x * (p.N - x)).toFixed(0) + ' steps']]; },
      tip: (p, x) => { const k = Math.round(x); return `x = <b>${k}</b><br>${(100 * rp(k, p.N, p.p)).toFixed(1)}% (fair: ${(100 * k / p.N).toFixed(1)}%)`; }
    });
  }

  /* ---------- 0.1.3  Two-state Markov chain: convergence to the stationary distribution ---------- */
  W['markov2'] = W.__line({
    title: 'Convergence of a two-state chain to its stationary distribution', prefix: 'mk',
    sub: '$P=\\begin{pmatrix}p&1-p\\\\1-q&q\\end{pmatrix}$; $\\Pr(X_t=1)$ converges to $(1-q)/(2-p-q)$ at the rate $(p+q-1)^t$.',
    legend: [['Starting in state 1', 'var(--series1)'], ['Starting in state 2', 'var(--series2)'], ['Stationary probability', 'var(--ink2)', 1]],
    sliders: [{ id: 'mk-p', key: 'p', label: 'Probability of staying in state 1, p', min: 0.01, max: 0.99, step: 0.01, value: 0.9, fmt: v => v.toFixed(2) },
              { id: 'mk-q', key: 'q', label: 'Probability of staying in state 2, q', min: 0.01, max: 0.99, step: 0.01, value: 0.8, fmt: v => v.toFixed(2) }],
    x: () => [0, 30], xl: 'Periods t', yl: 'Probability of state 1', xf: v => v.toFixed(0), yf: v => v.toFixed(1), ylim: () => [0, 1.02],
    series: p => { const st = (1 - p.q) / (2 - p.p - p.q), l = p.p + p.q - 1, a = [], b = [];
      for (let t = 0; t <= 30; t++) { a.push([t, st + Math.pow(l, t) * (1 - st)]); b.push([t, st + Math.pow(l, t) * (0 - st)]); }
      return [{ pts: [[0, st], [30, st]], color: 'var(--ink2)', dash: '4 4' }, { pts: a, color: 'var(--series1)' }, { pts: b, color: 'var(--series2)' }]; },
    readout: p => { const st = (1 - p.q) / (2 - p.p - p.q), l = p.p + p.q - 1;
      return [['Stationary probability of state 1', fx(st, 4), true], ['Second eigenvalue p + q − 1', fx(l, 3)], ['Half-life of deviations', Math.abs(l) < 1e-9 ? 'immediate' : fx(Math.log(0.5) / Math.log(Math.abs(l)), 2) + ' periods'], ['Expected stay in state 1', fx(1 / (1 - p.p), 1) + ' periods']]; },
    tip: (p, x) => { const t = Math.round(x), st = (1 - p.q) / (2 - p.p - p.q), l = p.p + p.q - 1; return `t = <b>${t}</b><br>from 1: ${(st + Math.pow(l, t) * (1 - st)).toFixed(3)} · from 2: ${(st - Math.pow(l, t) * st).toFixed(3)}`; }
  });

  /* ---------- 0.1.4  Geometric Brownian motion: mean, median and quantiles ---------- */
  W['gbm-fan'] = W.__line({
    title: 'Mean, median and 90 percent band of a geometric Brownian motion', prefix: 'gf',
    sub: '$S_t=S_0\\exp((\\mu-\\tfrac12\\sigma^2)t+\\sigma W_t)$ with $S_0=100$: the mean grows at $\\mu$, the median at $\\mu-\\tfrac12\\sigma^2$.',
    legend: [['Mean', 'var(--series2)'], ['Median', 'var(--series1)'], ['5th and 95th percentiles', 'var(--ink2)', 1]],
    sliders: [{ id: 'gf-m', key: 'm', label: 'Expected return μ', min: 0, max: 0.15, step: 0.0025, value: 0.08, fmt: v => pct(v, 2) },
              { id: 'gf-s', key: 's', label: 'Volatility σ', min: 0.05, max: 0.6, step: 0.005, value: 0.2, fmt: v => pct(v, 1) },
              { id: 'gf-T', key: 'T', label: 'Horizon (years)', min: 1, max: 40, step: 1, value: 20, fmt: v => v.toFixed(0) }],
    x: p => [0, p.T], xl: 'Years', yl: 'Price', xf: v => v.toFixed(0), yf: v => v.toFixed(0), zero: true,
    series: p => { const mean = [], med = [], lo = [], hi = [];
      for (let i = 0; i <= 100; i++) { const t = p.T * i / 100, d = (p.m - 0.5 * p.s * p.s) * t, v = p.s * Math.sqrt(t);
        mean.push([t, 100 * Math.exp(p.m * t)]); med.push([t, 100 * Math.exp(d)]); lo.push([t, 100 * Math.exp(d - 1.6449 * v)]); hi.push([t, 100 * Math.exp(d + 1.6449 * v)]); }
      return [{ pts: lo, color: 'var(--ink2)', dash: '4 4' }, { pts: hi, color: 'var(--ink2)', dash: '4 4' }, { pts: mean, color: 'var(--series2)' }, { pts: med, color: 'var(--series1)' }]; },
    readout: p => { const d = (p.m - 0.5 * p.s * p.s) * p.T, v = p.s * Math.sqrt(p.T), Ph = W.__normal.Phi;
      return [['Mean at the horizon', fx(100 * Math.exp(p.m * p.T), 1)], ['Median at the horizon', fx(100 * Math.exp(d), 1), true], ['Median as a share of the mean', pct(Math.exp(-0.5 * p.s * p.s * p.T), 1)], ['Probability of ending below 100', pct(Ph(-d / v), 1)]]; },
    tip: (p, t) => { const d = (p.m - 0.5 * p.s * p.s) * t; return `t = <b>${t.toFixed(1)}</b><br>mean ${(100 * Math.exp(p.m * t)).toFixed(1)} · median ${(100 * Math.exp(d)).toFixed(1)}`; }
  });

  /* ---------- 0.1.5  Merton jump-diffusion: density of log returns ---------- */
  {
    const dens = (x, p) => { let f = 0, w = Math.exp(-p.l * p.T); const v0 = p.s * p.s * p.T;
      for (let n = 0; n < 60; n++) { if (n > 0) w *= p.l * p.T / n; const v = v0 + n * p.d * p.d, mu = n * p.m; f += w * Math.exp(-0.5 * (x - mu) ** 2 / v) / Math.sqrt(2 * Math.PI * v); }
      return f; };
    const mom = p => { const v = p.T * (p.s * p.s + p.l * (p.m * p.m + p.d * p.d)), k3 = p.l * p.T * (p.m ** 3 + 3 * p.m * p.d * p.d), k4 = p.l * p.T * (p.m ** 4 + 6 * p.m * p.m * p.d * p.d + 3 * p.d ** 4); return { mean: p.l * p.T * p.m, v, sk: k3 / Math.pow(v, 1.5), ku: k4 / (v * v) }; };
    W['jump-density'] = W.__line({
      title: 'Density of the log return in a jump-diffusion and in a normal with the same variance', prefix: 'jd',
      sub: 'Merton model: diffusion volatility σ plus Poisson jumps (intensity λ) with normal sizes $N(m,\\delta^2)$; the density is a Poisson mixture of normals.',
      legend: [['Jump-diffusion', 'var(--series1)'], ['Normal, same mean and variance', 'var(--series2)', 1]],
      sliders: [{ id: 'jd-l', key: 'l', label: 'Jump intensity λ (per year)', min: 0, max: 5, step: 0.1, value: 1, fmt: v => v.toFixed(1) },
                { id: 'jd-m', key: 'm', label: 'Mean jump size m', min: -0.3, max: 0.1, step: 0.005, value: -0.1, fmt: v => pct(v, 1) },
                { id: 'jd-d', key: 'd', label: 'Jump-size volatility δ', min: 0.01, max: 0.3, step: 0.005, value: 0.1, fmt: v => pct(v, 1) },
                { id: 'jd-s', key: 's', label: 'Diffusion volatility σ', min: 0.05, max: 0.4, step: 0.005, value: 0.15, fmt: v => pct(v, 1) },
                { id: 'jd-T', key: 'T', label: 'Horizon (months)', min: 1, max: 24, step: 1, value: 1, fmt: v => v.toFixed(0), }],
      x: p => { const q = { ...p, T: p.T / 12 }, M = mom(q), sd = Math.sqrt(M.v); return [M.mean - 5 * sd, M.mean + 4 * sd]; },
      xl: 'Log return over the horizon', yl: 'Density', xf: v => (100 * v).toFixed(0) + '%', yf: v => v.toFixed(0), zero: true,
      series: p => { const q = { ...p, T: p.T / 12 }, M = mom(q), sd = Math.sqrt(M.v), a = [], b = [];
        for (let i = 0; i <= 300; i++) { const x = M.mean - 5 * sd + 9 * sd * i / 300; a.push([x, dens(x, q)]); b.push([x, Math.exp(-0.5 * ((x - M.mean) / sd) ** 2) / (sd * Math.sqrt(2 * Math.PI))]); }
        return [{ pts: b, color: 'var(--series2)', dash: '5 4' }, { pts: a, color: 'var(--series1)' }]; },
      readout: p => { const M = mom({ ...p, T: p.T / 12 }); return [['Volatility over the horizon', pct(Math.sqrt(M.v), 1)], ['Skewness', fx(M.sk, 2), true], ['Excess kurtosis', fx(M.ku, 2), true], ['Probability of at least one jump', pct(1 - Math.exp(-p.l * p.T / 12), 1)]]; },
      tip: (p, x) => `log return <b>${(100 * x).toFixed(1)}%</b><br>density ${dens(x, { ...p, T: p.T / 12 }).toFixed(2)}`
    });
  }

  /* ---------- 0.2.1  KKT: leverage cap and its shadow price ---------- */
  W['kkt-leverage'] = W.__line({
    title: 'Mean–variance objective with a leverage cap', prefix: 'kk',
    sub: 'Maximize $U(w)=w(\\mu-r)-\\tfrac12\\gamma\\sigma^2w^2$ subject to $w\\le L$. The multiplier is $\\psi=\\max\\{0,(\\mu-r)-\\gamma\\sigma^2L\\}$, the slope of $U$ at the cap.',
    legend: [['Feasible region', 'var(--series1)'], ['Beyond the cap', 'var(--series2)', 1]],
    sliders: [{ id: 'kk-m', key: 'm', label: 'Expected excess return μ − r', min: 0.01, max: 0.12, step: 0.0025, value: 0.06, fmt: v => pct(v, 2) },
              { id: 'kk-g', key: 'g', label: 'Risk aversion γ', min: 0.5, max: 6, step: 0.1, value: 1.6, fmt: v => v.toFixed(1) },
              { id: 'kk-s', key: 's', label: 'Volatility σ', min: 0.05, max: 0.4, step: 0.005, value: 0.15, fmt: v => pct(v, 1) },
              { id: 'kk-L', key: 'L', label: 'Leverage cap L', min: 0.2, max: 3, step: 0.05, value: 1, fmt: v => v.toFixed(2) }],
    x: () => [0, 3.2], xl: 'Share of wealth in the risky asset, w', yl: 'Objective U(w) (%)', xf: v => v.toFixed(1), yf: v => (100 * v).toFixed(1),
    series: p => { const U = w => w * p.m - 0.5 * p.g * p.s * p.s * w * w, a = [], b = [];
      for (let i = 0; i <= 200; i++) { const w = 3.2 * i / 200; (w <= p.L ? a : b).push([w, U(w)]); }
      if (b.length) b.unshift([p.L, U(p.L)]);
      return [{ pts: b, color: 'var(--series2)', dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
    marks: p => { const k = p.g * p.s * p.s, wu = p.m / k, wc = Math.min(wu, p.L), U = w => w * p.m - 0.5 * k * w * w;
      return wu > p.L ? [{ x: wu, y: U(wu), color: 'var(--series2)', label: 'unconstrained' }, { x: wc, y: U(wc), color: 'var(--series1)', label: 'constrained' }] : [{ x: wc, y: U(wc), color: 'var(--series1)', label: 'optimum' }]; },
    readout: p => { const k = p.g * p.s * p.s, wu = p.m / k, wc = Math.min(wu, p.L), psi = Math.max(0, p.m - k * p.L);
      return [['Unconstrained choice', fx(wu, 2)], ['Constrained choice', fx(wc, 2)], ['Multiplier ψ (shadow price of leverage)', pct(psi, 2), true], ['Implied riskless rate premium', pct(psi, 2)]]; },
    tip: (p, x) => `w = <b>${x.toFixed(2)}</b><br>U(w) = ${(100 * (x * p.m - 0.5 * p.g * p.s * p.s * x * x)).toFixed(2)}%<br>U'(w) = ${(100 * (p.m - p.g * p.s * p.s * x)).toFixed(2)}%`
  });

  /* @@0-2-2@@ */
  /* 0.2.2  Value iteration on the Brock–Mirman model (exact iterates E_n + F_n ln k) */
  {
    const iter = (p, N) => { const out = [[0, 0]]; let E = 0, F = 0;
      for (let n = 1; n <= N; n++) { const t = p.b * F; E = Math.log(p.A / (1 + t)) + p.b * E + (t > 0 ? t * Math.log(t * p.A / (1 + t)) : 0); F = p.a * (1 + t); out.push([E, F]); }
      return out; };
    const exact = p => { const F = p.a / (1 - p.a * p.b); return [(Math.log((1 - p.a * p.b) * p.A) + p.b * F * Math.log(p.a * p.b * p.A)) / (1 - p.b), F]; };
    const kss = p => Math.pow(p.a * p.b * p.A, 1 / (1 - p.a));
    const err = (p, EF) => { const [E, F] = exact(p), k0 = kss(p); let m = 0; for (let i = 0; i <= 100; i++) { const k = k0 * (0.2 + 1.8 * i / 100); m = Math.max(m, Math.abs(E - EF[0] + (F - EF[1]) * Math.log(k))); } return m; };
    W['vfi'] = W.__line({
      title: 'Value iteration converges to the value function', prefix: 'vf',
      sub: 'Brock–Mirman model, $\\max\\sum\\beta^t\\ln c_t$ with $k_{t+1}=Ak_t^\\alpha-c_t$, iterated from $v_0=0$. Thin curves are iterates $T^nv_0$ at $n=1,2,5,10,20,\\dots$ up to $N$; the dashed curve is $v^*(k)=E+F\\ln k$.',
      legend: [['Iterates Tⁿv₀', 'var(--series1)'], ['Exact value function', 'var(--series2)', 1]],
      sliders: [{ id: 'vf-b', key: 'b', label: 'Discount factor β', min: 0.5, max: 0.98, step: 0.01, value: 0.95, fmt: v => v.toFixed(2) },
                { id: 'vf-a', key: 'a', label: 'Capital share α', min: 0.2, max: 0.6, step: 0.01, value: 0.36, fmt: v => v.toFixed(2) },
                { id: 'vf-N', key: 'N', label: 'Iterations N', min: 1, max: 150, step: 1, value: 50, fmt: v => v.toFixed(0) }],
      x: p => [0.2 * kss({ ...p, A: 1 }), 2 * kss({ ...p, A: 1 })], xl: 'Capital k', yl: 'Value', xf: v => v.toFixed(2), yf: v => v.toFixed(0),
      series: p => { const q = { ...p, A: 1 }, k0 = kss(q), it = iter(q, p.N), [E, F] = exact(q), ks = Array.from({ length: 101 }, (_, i) => k0 * (0.2 + 1.8 * i / 100));
        const show = [1, 2, 5, 10, 20, 35, 50, 75, 100, 150].filter(n => n < p.N).concat([p.N]);
        const out = show.map(n => ({ pts: ks.map(k => [k, it[n][0] + it[n][1] * Math.log(k)]), color: 'var(--series1)', width: n === p.N ? 2.5 : 1 }));
        out.push({ pts: ks.map(k => [k, E + F * Math.log(k)]), color: 'var(--series2)', dash: '6 4', width: 2.5 }); return out; },
      readout: p => { const q = { ...p, A: 1 }, it = iter(q, p.N), r = err(q, it[p.N]) / err(q, it[0]);
        return [['Error after N iterations / initial error', pct(r, 1), true], ['Contraction bound βᴺ', pct(Math.pow(p.b, p.N), 1)], ['Steady-state capital', fx(kss(q), 3)], ['Optimal savings rate αβ', pct(p.a * p.b, 1)]]; },
      tip: (p, x) => { const q = { ...p, A: 1 }, it = iter(q, p.N), [E, F] = exact(q); return `k = <b>${x.toFixed(3)}</b><br>Tᴺv₀(k) = ${(it[p.N][0] + it[p.N][1] * Math.log(x)).toFixed(2)}<br>v*(k) = ${(E + F * Math.log(x)).toFixed(2)}`; }
    });
  }


  /* @@0-2-3@@ */
  /* 0.2.3  Epstein–Zin test value Λ = β M_C^(1-1/ψ), i.i.d. lognormal growth */
  {
    const MC = p => Math.exp(p.m + 0.5 * (1 - p.g) * p.s * p.s);
    const Lam = (p, psi) => p.b * Math.pow(MC(p), 1 - 1 / psi);
    const crit = p => { const l = Math.log(MC(p)); if (l <= 0) return null; const z = -Math.log(p.b) / l; return z < 1 ? 1 / (1 - z) : null; };
    W['ez-lambda'] = W.__line({
      title: 'When does Epstein–Zin utility exist? The test value Λ as a function of the EIS', prefix: 'ez',
      sub: 'i.i.d. lognormal consumption growth: $\\Lambda=\\beta\\,\\mathcal M_C^{1-1/\\psi}$ with $\\mathcal M_C=e^{\\mu+\\frac12(1-\\gamma)\\sigma^2}$. Utility is finite and unique if and only if $\\Lambda<1$.',
      legend: [['Test value Λ(ψ)', 'var(--series1)'], ['Boundary Λ = 1', 'var(--series2)', 1]],
      sliders: [{ id: 'ez-b', key: 'b', label: 'Discount factor β (annual)', min: 0.9, max: 0.999, step: 0.001, value: 0.99, fmt: v => v.toFixed(3) },
                { id: 'ez-g', key: 'g', label: 'Risk aversion γ', min: 1.5, max: 30, step: 0.5, value: 10, fmt: v => v.toFixed(1) },
                { id: 'ez-m', key: 'm', label: 'Mean log growth μ', min: -0.02, max: 0.06, step: 0.001, value: 0.02, fmt: v => pct(v, 1) },
                { id: 'ez-s', key: 's', label: 'Volatility of log growth σ', min: 0.005, max: 0.1, step: 0.001, value: 0.03, fmt: v => pct(v, 1) },
                { id: 'ez-p', key: 'p', label: 'EIS ψ (marker)', min: 0.2, max: 4, step: 0.05, value: 1.5, fmt: v => v.toFixed(2) }],
      x: () => [0.2, 4], xl: 'Elasticity of intertemporal substitution ψ', yl: 'Test value Λ', xf: v => v.toFixed(1), yf: v => v.toFixed(3),
      series: p => { const a = []; for (let i = 0; i <= 200; i++) { const psi = 0.2 + 3.8 * i / 200; a.push([psi, Lam(p, psi)]); }
        return [{ pts: [[0.2, 1], [4, 1]], color: 'var(--series2)', dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.p, y: Lam(p, p.p), color: Lam(p, p.p) < 1 ? 'var(--series1)' : 'var(--series2)' }],
      readout: p => { const L = Lam(p, p.p), c = crit(p);
        return [['Risk-adjusted growth M_C − 1', pct(MC(p) - 1, 2)], ['Test value Λ at the marker', fx(L, 4), true], ['Price–consumption ratio Λ/(1−Λ)', L < 1 ? fx(L / (1 - L), 1) : 'no solution'], ['Λ = 1 at ψ =', c ? fx(c, 2) : 'never (Λ < 1 for all ψ > 1)']]; },
      tip: (p, x) => `ψ = <b>${x.toFixed(2)}</b><br>Λ = ${Lam(p, x).toFixed(4)}${Lam(p, x) < 1 ? '' : ' — no solution'}`
    });
  }


  /* @@0-2-4@@ */
  /* 0.2.4  Perpetual American put: value matching and smooth pasting */
  {
    const sol = p => { const b = 2 * p.r / (p.s * p.s), Ss = b / (1 + b) * p.K; return { b, Ss, V: S => S <= Ss ? p.K - S : (p.K - Ss) * Math.pow(S / Ss, -b) }; };
    W['perp-put'] = W.__line({
      title: 'The perpetual American put and its exercise boundary', prefix: 'pp',
      sub: 'Value $V(S)=(K-S^*)(S/S^*)^{-b}$ above the boundary $S^*=\\frac{b}{1+b}K$, with $b=2r/\\sigma^2$; below it the put is exercised and worth $K-S$.',
      legend: [['Option value', 'var(--series1)'], ['Exercise payoff (K − S)⁺', 'var(--series2)', 1]],
      sliders: [{ id: 'pp-K', key: 'K', label: 'Strike K', min: 50, max: 150, step: 1, value: 100, fmt: v => v.toFixed(0) },
                { id: 'pp-r', key: 'r', label: 'Riskless rate r', min: 0.005, max: 0.12, step: 0.0025, value: 0.05, fmt: v => pct(v, 2) },
                { id: 'pp-s', key: 's', label: 'Volatility σ', min: 0.05, max: 0.6, step: 0.01, value: 0.2, fmt: v => pct(v, 0) },
                { id: 'pp-S', key: 'S', label: 'Stock price (marker)', min: 20, max: 200, step: 1, value: 100, fmt: v => v.toFixed(0) }],
      x: () => [0, 200], xl: 'Stock price S', yl: 'Value', xf: v => v.toFixed(0), yf: v => v.toFixed(0), zero: true,
      series: p => { const o = sol(p), a = [], b = []; for (let i = 0; i <= 200; i++) { const S = i; a.push([S, o.V(Math.max(S, 1e-9))]); b.push([S, Math.max(p.K - S, 0)]); }
        return [{ pts: b, color: 'var(--series2)', dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const o = sol(p); return [{ x: o.Ss, y: p.K - o.Ss, color: 'var(--series2)', label: 'S*' }, { x: p.S, y: o.V(p.S), color: 'var(--series1)' }]; },
      readout: p => { const o = sol(p), v = o.V(p.S);
        return [['Exercise boundary S*', fx(o.Ss, 2), true], ['Put value at the marker', fx(v, 2), true], ['Time value V − (K − S)⁺', fx(v - Math.max(p.K - p.S, 0), 2)], ['Exponent b = 2r/σ²', fx(o.b, 2)]]; },
      tip: (p, x) => { const o = sol(p); return `S = <b>${x.toFixed(1)}</b><br>V(S) = ${o.V(Math.max(x, 1e-9)).toFixed(2)} · (K − S)⁺ = ${Math.max(p.K - x, 0).toFixed(2)}<br>${x <= o.Ss ? 'exercise' : 'wait'}`; }
    });
  }


  /* @@0-2-5@@ */
  /* 0.2.5  Huggett economy in continuous time: upwind HJB + Kolmogorov forward equation */
  {
    const hugSolve = (p, I = 500, amax = 5) => {
      const n = 2 * I, a = new Float64Array(I); for (let i = 0; i < I; i++) a[i] = p.amin + (amax - p.amin) * i / (I - 1);
      const da = a[1] - a[0], y = [p.yL, p.yH], lam = [p.lL, p.lH], g_ = p.gam;
      const up = c => Math.pow(c, -g_), u = c => Math.pow(c, 1 - g_) / (1 - g_);
      const band = (M, b) => { // banded LU without pivoting, offsets -2..2, M[k*5+d+2]
        const A = Float64Array.from(M), x = Float64Array.from(b);
        for (let k = 0; k < n; k++) { const pv = A[k * 5 + 2];
          for (let r = k + 1; r <= Math.min(k + 2, n - 1); r++) { const f = A[r * 5 + (k - r + 2)] / pv; if (f === 0) continue;
            for (let col = k; col <= Math.min(k + 2, n - 1); col++) A[r * 5 + (col - r + 2)] -= f * A[k * 5 + (col - k + 2)];
            x[r] -= f * x[k]; } }
        for (let k = n - 1; k >= 0; k--) { let s = x[k]; for (let d = 1; d <= 2 && k + d < n; d++) s -= A[k * 5 + 2 + d] * x[k + d]; x[k] = s / A[k * 5 + 2]; }
        return x; };
      let V = new Float64Array(n); const c = new Float64Array(n), AB = new Float64Array(n * 5);
      for (let i = 0; i < I; i++) for (let j = 0; j < 2; j++) V[2 * i + j] = u(Math.max(y[j] + p.r * a[i], 1e-10)) / p.rho;
      const Dl = 1000; let it = 0;
      for (it = 0; it < 300; it++) {
        AB.fill(0);
        for (let i = 0; i < I; i++) for (let j = 0; j < 2; j++) { const k = 2 * i + j, inc = y[j] + p.r * a[i];
          const dVf = i < I - 1 ? (V[k + 2] - V[k]) / da : up(inc), dVb = i > 0 ? (V[k] - V[k - 2]) / da : up(Math.max(inc, 1e-10));
          const sf = inc - Math.pow(Math.max(dVf, 1e-10), -1 / g_), sb = inc - Math.pow(Math.max(dVb, 1e-10), -1 / g_);
          const If = sf > 0, Ib = sb < 0 && !If, Z = If ? sf / da : 0, X = Ib ? -sb / da : 0;
          c[k] = If ? inc - sf : Ib ? inc - sb : inc;
          if (i > 0) AB[k * 5 + 0] = X; if (i < I - 1) AB[k * 5 + 4] = Z;
          AB[k * 5 + 2] = -X - Z - lam[j]; AB[k * 5 + (j === 0 ? 3 : 1)] = lam[j]; }
        const B = new Float64Array(n * 5), rhs = new Float64Array(n);
        for (let k = 0; k < n; k++) { for (let d = 0; d < 5; d++) B[k * 5 + d] = -AB[k * 5 + d]; B[k * 5 + 2] += 1 / Dl + p.rho; rhs[k] = u(Math.max(c[k], 1e-10)) + V[k] / Dl; }
        const Vn = band(B, rhs); let dmax = 0; for (let k = 0; k < n; k++) dmax = Math.max(dmax, Math.abs(Vn[k] - V[k])); V = Vn; if (dmax < 1e-9) break; }
      // stationary distribution: implicit iteration (I - Δ A') g = g_old
      const C = new Float64Array(n * 5), Dg = 1e4;
      for (let k = 0; k < n; k++) for (let d = -2; d <= 2; d++) { const l = k + d; if (l < 0 || l >= n) continue; C[k * 5 + d + 2] = (d === 0 ? 1 : 0) - Dg * AB[l * 5 + (-d + 2)]; }
      let g = new Float64Array(n).fill(1 / (n * da));
      for (let m = 0; m < 60; m++) { g = band(C, g); let s = 0; for (let k = 0; k < n; k++) s += g[k]; for (let k = 0; k < n; k++) g[k] /= s * da; }
      const gL = new Float64Array(I), gH = new Float64Array(I); let mean = 0;
      for (let i = 0; i < I; i++) { gL[i] = g[2 * i]; gH[i] = g[2 * i + 1]; mean += a[i] * (gL[i] + gH[i]) * da; }
      return { a, da, gL, gH, mean, massL: gL[0] * da, massH: gH[0] * da, cL0: c[0], it };
    };
    let cache = { key: '', o: null };
    const get = p => { const key = [p.r, p.gam, p.lL, p.amin].join(); if (cache.key !== key) cache = { key, o: hugSolve({ r: p.r, gam: p.gam, rho: 0.05, yL: 0.1, yH: 0.2, lL: p.lL, lH: 1.0, amin: p.amin }) }; return cache.o; };
    const top = o => { let F = 0, i = 0; for (; i < o.a.length; i++) { F += (o.gL[i] + o.gH[i]) * o.da; if (F > 0.995) break; } return Math.min(5, Math.max(o.a[i] * 1.1, o.a[0] + 0.3)); };
    W['huggett-ct'] = W.__line({
      title: 'Stationary wealth distribution in a continuous-time Huggett economy', prefix: 'hg',
      sub: 'Income switches between $y_L=0.1$ and $y_H=0.2$ (rate $\\lambda_L$ up, $\\lambda_H=1$ down); $\\rho=5\\%$. HJB solved by the implicit upwind scheme, distribution from the transposed generator, 500 grid points.',
      legend: [['Low-income density', 'var(--series1)'], ['High-income density', 'var(--series2)']],
      sliders: [{ id: 'hg-r', key: 'r', label: 'Interest rate r', min: 0.0, max: 0.048, step: 0.001, value: 0.035, fmt: v => pct(v, 1) },
                { id: 'hg-g', key: 'gam', label: 'Risk aversion γ', min: 1.2, max: 5, step: 0.1, value: 2, fmt: v => v.toFixed(1) },
                { id: 'hg-l', key: 'lL', label: 'Rate of leaving low income λ_L', min: 0.2, max: 3, step: 0.1, value: 1.5, fmt: v => v.toFixed(1) },
                { id: 'hg-a', key: 'amin', label: 'Borrowing limit a̲', min: -0.5, max: 0, step: 0.01, value: -0.15, fmt: v => v.toFixed(2) }],
      x: p => { const o = get(p); return [o.a[0], top(o)]; }, xl: 'Wealth a', yl: 'Density', xf: v => v.toFixed(2), yf: v => v.toFixed(1),
      ylim: p => { const o = get(p); let m = 0; for (let i = 1; i < o.a.length; i++) m = Math.max(m, o.gL[i], o.gH[i]); return [0, 1.15 * m]; },
      series: p => { const o = get(p), L = [], H = []; for (let i = 1; i < o.a.length; i++) { L.push([o.a[i], o.gL[i]]); H.push([o.a[i], o.gH[i]]); }
        return [{ pts: H, color: 'var(--series2)' }, { pts: L, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const o = get(p); let m = 0; for (let i = 1; i < o.a.length; i++) m = Math.max(m, o.gL[i], o.gH[i]); return [{ x: o.a[0], y: 1.08 * m, color: 'var(--series1)', label: `point mass ${pct(o.massL, 1)}` }]; },
      readout: p => { const o = get(p); return [['Aggregate bond holdings', fx(o.mean, 4), true], ['Mass at the borrowing limit (low income)', pct(o.massL, 2), true], ['Consumption at the limit = y_L + r a̲', fx(o.cL0, 4)], ['Excess demand sign', o.mean > 0 ? 'positive: equilibrium r lower' : 'negative: equilibrium r higher']]; },
      tip: (p, x) => { const o = get(p), i = Math.max(1, Math.min(o.a.length - 1, Math.round((x - o.a[0]) / o.da))); return `a = <b>${o.a[i].toFixed(3)}</b><br>g_L = ${o.gL[i].toFixed(2)} · g_H = ${o.gH[i].toFixed(2)}`; }
    });
  }


  /* @@0-3-1@@ */
  /* 0.3.1  Buffer-stock consumption function by the endogenous grid method */
  {
    const GHz = [-3.7504397177257425, -2.366759410734541, -1.1544053947399682, 0.0, 1.1544053947399682, 2.366759410734541, 3.7504397177257425];
    const GHw = [0.000548268855972217, 0.03075712396758652, 0.2401231786050127, 0.45714285714285724, 0.2401231786050127, 0.03075712396758652, 0.000548268855972217];
    const interp = (x, xs, ys) => { const n = xs.length; if (x <= xs[0]) return ys[0] + (ys[1] - ys[0]) * (x - xs[0]) / (xs[1] - xs[0]);
      if (x >= xs[n - 1]) return ys[n - 2] + (ys[n - 1] - ys[n - 2]) * (x - xs[n - 2]) / (xs[n - 1] - xs[n - 2]);
      let lo = 0, hi = n - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xs[mid] <= x) lo = mid; else hi = mid; }
      return ys[lo] + (ys[hi] - ys[lo]) * (x - xs[lo]) / (xs[hi] - xs[lo]); };
    const egmSolve = p => {
      const y = GHz.map(z => Math.exp(p.s * z - p.s * p.s / 2)), Na = 300, ag = Array.from({ length: Na }, (_, i) => 20 * (i / (Na - 1)) ** 2);
      let mm = [0, 100], cm = [0, 100], n = 0; const keep = {}; const test = Array.from({ length: 200 }, (_, i) => 0.1 + 19.9 * i / 199);
      for (n = 1; n <= 4000; n++) {
        const cn = [0], mn = [0];
        for (const a of ag) { let Eu = 0; for (let k = 0; k < 7; k++) Eu += GHw[k] * Math.pow(interp(p.R * a + y[k], mm, cm), -p.g);
          const c = Math.pow(p.b * p.R * Eu, -1 / p.g); cn.push(c); mn.push(a + c); }
        let d = 0; for (const x of test) d = Math.max(d, Math.abs(interp(x, mn, cn) - interp(x, mm, cm)));
        mm = mn; cm = cn; if ([1, 3, 10, 30].includes(n)) keep[n] = [mm, cm]; if (d < 1e-10) break; }
      const cf = m => Math.min(m, interp(m, mm, cm)), f = m => p.R * (m - cf(m)) + 1 - m;
      let target = null; { let lo = mm[1], hi = 60; if (f(lo) > 0 && f(hi) < 0) { for (let i = 0; i < 100; i++) { const mid = (lo + hi) / 2; if (f(mid) > 0) lo = mid; else hi = mid; } target = (lo + hi) / 2; } }
      return { mm, cm, cf, iters: n, keep, kink: mm[1], target, mpc: target ? (cf(target + 1e-4) - cf(target)) / 1e-4 : null };
    };
    let cache = { key: '', o: null };
    const get = p => { const key = [p.b, p.R, p.g, p.s].join(); if (cache.key !== key) cache = { key, o: egmSolve(p) }; return cache.o; };
    W['egm-buffer'] = W.__line({
      title: 'The buffer-stock consumption function, solved by the endogenous grid method', prefix: 'eg',
      sub: 'Cash-on-hand $m$, consumption $c(m)$, savings $a=m-c\\ge0$, $m\'=Ra+y\'$ with lognormal income of mean one. Thin curves are EGM iterates 1, 3, 10 and 30 from $c=m$; the dashed line is the locus where $\\mathbb E[m\']=m$.',
      legend: [['Consumption function c(m)', 'var(--series1)'], ['E[m′] = m locus', 'var(--series2)', 1], ['c = m', 'var(--ink2)', 1]],
      sliders: [{ id: 'eg-b', key: 'b', label: 'Discount factor β', min: 0.85, max: 0.99, step: 0.005, value: 0.96, fmt: v => v.toFixed(3) },
                { id: 'eg-R', key: 'R', label: 'Gross return R', min: 1.0, max: 1.05, step: 0.0025, value: 1.03, fmt: v => v.toFixed(4) },
                { id: 'eg-g', key: 'g', label: 'Risk aversion γ', min: 1.2, max: 5, step: 0.1, value: 2, fmt: v => v.toFixed(1) },
                { id: 'eg-s', key: 's', label: 'Income volatility σ', min: 0.05, max: 0.5, step: 0.01, value: 0.2, fmt: v => pct(v, 0) }],
      x: () => [0, 4], xl: 'Cash-on-hand m', yl: 'Consumption c', xf: v => v.toFixed(1), yf: v => v.toFixed(1), ylim: () => [0, 2],
      series: p => { const o = get(p), ms = Array.from({ length: 161 }, (_, i) => 4 * i / 160), out = [];
        out.push({ pts: [[0, 0], [2, 2]], color: 'var(--ink2)', dash: '2 3', width: 1 });
        out.push({ pts: ms.map(m => [m, m - (m - 1) / p.R]), color: 'var(--series2)', dash: '5 4' });
        for (const n of [1, 3, 10, 30]) if (o.keep[n]) { const [mm, cm] = o.keep[n]; out.push({ pts: ms.map(m => [m, Math.min(m, interp(m, mm, cm))]), color: 'var(--series1)', width: 1, dash: '1 0' }); }
        out.push({ pts: ms.map(m => [m, o.cf(m)]), color: 'var(--series1)', width: 2.5 }); return out; },
      marks: p => { const o = get(p), mk = [{ x: o.kink, y: o.kink, color: 'var(--ink2)', label: 'kink' }]; if (o.target && o.target < 4) mk.push({ x: o.target, y: o.cf(o.target), color: 'var(--series1)', label: 'target' }); return mk; },
      readout: p => { const o = get(p); return [['Consume everything below m̄', fx(o.kink, 3)], ['Target cash-on-hand m*', o.target ? fx(o.target, 3) : 'none (wealth grows without bound)', true], ['MPC at the target', o.mpc !== null ? fx(o.mpc, 3) : '—', true], ['EGM iterations to 10⁻¹⁰', String(o.iters)]]; },
      tip: (p, x) => { const o = get(p); return `m = <b>${x.toFixed(2)}</b><br>c(m) = ${o.cf(x).toFixed(3)} · saving ${(x - o.cf(x)).toFixed(3)}`; }
    });
  }


  /* @@0-3-2@@ */
  /* 0.3.2  Runge's phenomenon: equally spaced versus Chebyshev interpolation (barycentric formula) */
  {
    const bary = (xs, w, fx, x) => { let num = 0, den = 0; for (let j = 0; j < xs.length; j++) { const d = x - xs[j]; if (Math.abs(d) < 1e-14) return fx[j]; const t = w[j] / d; num += t * fx[j]; den += t; } return num / den; };
    const binom = (n, k) => { let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return r; };
    const setup = p => { const n = p.n, f = x => 1 / (1 + p.a * x * x);
      const xe = Array.from({ length: n + 1 }, (_, j) => -1 + 2 * j / n), we = xe.map((_, j) => (j % 2 ? -1 : 1) * binom(n, j));
      const xc = Array.from({ length: n + 1 }, (_, j) => Math.cos((2 * j + 1) * Math.PI / (2 * n + 2))), wc = xc.map((_, j) => (j % 2 ? -1 : 1) * Math.sin((2 * j + 1) * Math.PI / (2 * n + 2)));
      const fe = xe.map(f), fc = xc.map(f), pe = x => bary(xe, we, fe, x), pc = x => bary(xc, wc, fc, x);
      let ee = 0, ec = 0; for (let i = 0; i <= 2000; i++) { const x = -1 + 2 * i / 2000; ee = Math.max(ee, Math.abs(pe(x) - f(x))); ec = Math.max(ec, Math.abs(pc(x) - f(x))); }
      return { f, pe, pc, ee, ec, xc }; };
    W['runge'] = W.__line({
      title: 'Interpolating a smooth function: equally spaced versus Chebyshev nodes', prefix: 'rg',
      sub: '$f(x)=1/(1+ax^2)$ interpolated by a polynomial of degree $n$. Equally spaced nodes produce Runge oscillations near the edges; Chebyshev nodes, the zeros of $T_{n+1}$, keep the error small and spread evenly.',
      legend: [['f(x)', 'var(--ink2)'], ['Chebyshev nodes', 'var(--series1)'], ['Equally spaced nodes', 'var(--series2)', 1]],
      sliders: [{ id: 'rg-n', key: 'n', label: 'Polynomial degree n', min: 2, max: 30, step: 1, value: 14, fmt: v => v.toFixed(0) },
                { id: 'rg-a', key: 'a', label: 'Sharpness a', min: 1, max: 50, step: 1, value: 25, fmt: v => v.toFixed(0) }],
      x: () => [-1, 1], xl: 'x', yl: 'Value', xf: v => v.toFixed(1), yf: v => v.toFixed(1), ylim: () => [-0.5, 1.5],
      series: p => { const o = setup(p), xs = Array.from({ length: 801 }, (_, i) => -1 + 2 * i / 800);
        return [{ pts: xs.map(x => [x, o.pe(x)]), color: 'var(--series2)', dash: '5 4' }, { pts: xs.map(x => [x, o.f(x)]), color: 'var(--ink2)', width: 1.5 }, { pts: xs.map(x => [x, o.pc(x)]), color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const o = setup(p); return o.xc.map(x => ({ x, y: o.f(x), color: 'var(--series1)' })); },
      readout: p => { const o = setup(p); return [['Max error, equally spaced nodes', fx(o.ee, 4), true], ['Max error, Chebyshev nodes', fx(o.ec, 4), true], ['Ratio', o.ec > 0 ? fx(o.ee / o.ec, 0) + '×' : '—']]; },
      tip: (p, x) => { const o = setup(p); return `x = <b>${x.toFixed(3)}</b><br>f = ${o.f(x).toFixed(4)}<br>Chebyshev ${o.pc(x).toFixed(4)} · equispaced ${o.pe(x).toFixed(4)}`; }
    });
  }


  /* @@0-3-3@@ */
  /* 0.3.3  Monte Carlo versus randomly shifted Halton points */
  {
    const PR = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53];
    const radinv = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
    const invN = p => { const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00],
      b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01],
      c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00],
      d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00], pl = 0.02425;
      if (p < pl) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
      if (p > 1 - pl) { const q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
      const q = p - 0.5, r = q * q; return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); };
    const mulberry = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const qmcRun = (d, s, reps = 16, kmax = 14) => {
      const Ns = []; for (let k = 4; k <= kmax; k++) Ns.push(1 << k);
      const Nmax = Ns[Ns.length - 1], H = new Float64Array(Nmax * d);
      for (let i = 0; i < Nmax; i++) for (let j = 0; j < d; j++) H[i * d + j] = radinv(i + 1, PR[j]);
      const scale = s / Math.sqrt(d), f = sum => Math.exp(scale * sum - 0.5 * s * s);
      const seMC = Ns.map(() => 0), seQ = Ns.map(() => 0);
      for (let r = 0; r < reps; r++) {
        const rng = mulberry(1234 + 97 * r), shift = Array.from({ length: d }, rng);
        let accM = 0, accQ = 0, idx = 0;
        for (let i = 0; i < Nmax; i++) { let sm = 0, sq = 0;
          for (let j = 0; j < d; j++) { let u = rng(); if (u <= 0) u = 1e-12; sm += invN(u); let v = H[i * d + j] + shift[j]; if (v >= 1) v -= 1; if (v <= 0) v = 1e-12; sq += invN(v); }
          accM += f(sm); accQ += f(sq);
          if (i + 1 === Ns[idx]) { seMC[idx] += (accM / Ns[idx] - 1) ** 2; seQ[idx] += (accQ / Ns[idx] - 1) ** 2; idx++; } } }
      return Ns.map((N, k) => ({ N, mc: Math.sqrt(seMC[k] / reps), q: Math.sqrt(seQ[k] / reps) }));
    };
    let cache = { key: '', o: null };
    const get = p => { const key = [p.d, p.s].join(); if (cache.key !== key) cache = { key, o: qmcRun(p.d, p.s) }; return cache.o; };
    const slope = (o, k) => { const a = o[2], b = o[o.length - 1]; return (Math.log10(b[k]) - Math.log10(a[k])) / (Math.log10(b.N) - Math.log10(a.N)); };
    W['qmc-conv'] = W.__line({
      title: 'Convergence of Monte Carlo and quasi-Monte Carlo estimates', prefix: 'qm',
      sub: 'Target $\\mathbb E[\\exp(\\tfrac{s}{\\sqrt d}\\sum_jZ_j-\\tfrac12s^2)]=1$. Root-mean-squared error over 16 replications: independent draws versus Halton points with a random shift (Cranley–Patterson rotation). Log scales; the thin lines show slopes −½ and −1.',
      legend: [['Monte Carlo', 'var(--series2)'], ['Randomized Halton', 'var(--series1)'], ['Slopes −½ and −1', 'var(--ink2)', 1]],
      sliders: [{ id: 'qm-d', key: 'd', label: 'Dimension d', min: 1, max: 16, step: 1, value: 4, fmt: v => v.toFixed(0) },
                { id: 'qm-s', key: 's', label: 'Volatility s', min: 0.1, max: 1.5, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) }],
      x: () => [1.1, 4.3], xl: 'log₁₀ number of points N', yl: 'log₁₀ RMSE', xf: v => v.toFixed(1), yf: v => v.toFixed(1),
      series: p => { const o = get(p), x0 = Math.log10(o[0].N), y0 = Math.log10(o[0].mc);
        return [{ pts: [[x0, y0], [4.3, y0 - 0.5 * (4.3 - x0)]], color: 'var(--ink2)', dash: '3 3', width: 1 }, { pts: [[x0, y0], [4.3, y0 - (4.3 - x0)]], color: 'var(--ink2)', dash: '3 3', width: 1 },
          { pts: o.map(r => [Math.log10(r.N), Math.log10(r.mc)]), color: 'var(--series2)', width: 2 }, { pts: o.map(r => [Math.log10(r.N), Math.log10(r.q)]), color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const o = get(p), r = o[o.length - 1]; return [{ x: Math.log10(r.N), y: Math.log10(r.mc), color: 'var(--series2)' }, { x: Math.log10(r.N), y: Math.log10(r.q), color: 'var(--series1)' }]; },
      readout: p => { const o = get(p), r = o[o.length - 1]; return [['Slope, Monte Carlo', fx(slope(o, 'mc'), 2), true], ['Slope, randomized Halton', fx(slope(o, 'q'), 2), true], ['RMSE ratio at N = 16,384', fx(r.mc / r.q, 1) + '×']]; },
      tip: (p, x) => { const o = get(p), r = o.reduce((a, b) => Math.abs(Math.log10(b.N) - x) < Math.abs(Math.log10(a.N) - x) ? b : a); return `N = <b>${r.N}</b><br>RMSE: MC ${r.mc.toExponential(2)} · Halton ${r.q.toExponential(2)}`; }
    });
  }

  /* @@0-3-4@@ */
  /* 0.3.4  theta-scheme for the Black–Scholes equation: gamma oscillations and Rannacher smoothing */
  {
    const S0 = 100, K = 100, r = 0.05, sg = 0.2, T = 1, L = 1.5;
    const solve = p => {
      const Nx = Math.round(p.nx), Nt = Math.round(p.nt), n = 2 * Nx + 1, dx = 2 * L / (n - 1), dt = T / Nt;
      const S = new Float64Array(n); for (let i = 0; i < n; i++) S[i] = S0 * Math.exp(-L + i * dx);
      let V = Float64Array.from(S, s => Math.max(s - K, 0));
      const A = 0.5 * sg * sg / (dx * dx), B = (r - 0.5 * sg * sg) / (2 * dx), lo = A - B, di = -2 * A - r, up = A + B, m = n - 2;
      const aa = new Float64Array(m), bb = new Float64Array(m), cc = new Float64Array(m), rhs = new Float64Array(m), cp = new Float64Array(m), dp = new Float64Array(m);
      for (let k = 0; k < Nt; k++) { const th = k < p.ran ? 1 : p.th, tau = (k + 1) * dt, bh = S[n - 1] - K * Math.exp(-r * tau);
        for (let i = 1; i <= m; i++) rhs[i - 1] = V[i] + (1 - th) * dt * (lo * V[i - 1] + di * V[i] + up * V[i + 1]);
        rhs[m - 1] += th * dt * up * bh;
        if (th > 0) { for (let i = 0; i < m; i++) { aa[i] = -th * dt * lo; bb[i] = 1 - th * dt * di; cc[i] = -th * dt * up; }
          cp[0] = cc[0] / bb[0]; dp[0] = rhs[0] / bb[0];
          for (let i = 1; i < m; i++) { const den = bb[i] - aa[i] * cp[i - 1]; cp[i] = cc[i] / den; dp[i] = (rhs[i] - aa[i] * dp[i - 1]) / den; }
          V[m] = dp[m - 1]; for (let i = m - 2; i >= 0; i--) V[i + 1] = dp[i] - cp[i] * V[i + 2];
          V[m] = dp[m - 1]; } else { for (let i = 0; i < m; i++) V[i + 1] = rhs[i]; }
        V[0] = 0; V[n - 1] = bh; }
      const G = []; for (let i = 1; i < n - 1; i++) G.push([S[i], 2 * ((V[i + 1] - V[i]) / (S[i + 1] - S[i]) - (V[i] - V[i - 1]) / (S[i] - S[i - 1])) / (S[i + 1] - S[i - 1])]);
      return { lam: sg * sg * dt / (dx * dx), price: V[Nx], G };
    };
    const gx = S => { const d1 = (Math.log(S / K) + (r + sg * sg / 2) * T) / (sg * Math.sqrt(T)); return Math.exp(-d1 * d1 / 2) / Math.sqrt(2 * Math.PI) / (S * sg * Math.sqrt(T)); };
    const bsc = () => { const N = W.__normal.Phi, d1 = (Math.log(S0 / K) + (r + sg * sg / 2) * T) / (sg * Math.sqrt(T)); return S0 * N(d1) - K * Math.exp(-r * T) * N(d1 - sg * Math.sqrt(T)); };
    let cache = { key: '', o: null };
    const get = p => { const key = [p.th, p.nt, p.nx, p.ran].join(); if (cache.key !== key) cache = { key, o: solve(p) }; return cache.o; };
    W['theta-gamma'] = W.__line({
      title: 'Gamma of a call from the θ-scheme: explicit, Crank–Nicolson and implicit', prefix: 'th',
      sub: 'One-year at-the-money call, $r=5\\%$, $\\sigma=20\\%$, log-price grid on $\\ln S_0\\pm1.5$. Gamma is the second difference of the grid solution; the dashed curve is the exact Black–Scholes gamma. Rannacher steps are fully implicit steps taken first.',
      legend: [['Computed gamma', 'var(--series1)'], ['Exact gamma', 'var(--series2)', 1]],
      sliders: [{ id: 'th-t', key: 'th', label: 'Scheme θ (0 explicit, 0.5 Crank–Nicolson, 1 implicit)', min: 0, max: 1, step: 0.5, value: 0.5, fmt: v => v.toFixed(1) },
                { id: 'th-n', key: 'nt', label: 'Time steps', min: 5, max: 1000, step: 5, value: 20, fmt: v => v.toFixed(0) },
                { id: 'th-x', key: 'nx', label: 'Space intervals on each side of S₀', min: 25, max: 400, step: 25, value: 400, fmt: v => v.toFixed(0) },
                { id: 'th-r', key: 'ran', label: 'Rannacher implicit start-up steps', min: 0, max: 4, step: 1, value: 0, fmt: v => v.toFixed(0) }],
      x: () => [60, 150], xl: 'Stock price S', yl: 'Gamma', xf: v => v.toFixed(0), yf: v => v.toFixed(3), ylim: () => [-0.01, 0.04],
      series: p => { const o = get(p); return [{ pts: o.G.filter(q => q[0] >= 60 && q[0] <= 150).map(q => [q[0], Number.isFinite(q[1]) ? Math.max(-1, Math.min(1, q[1])) : null]), color: 'var(--series1)', width: 1.5 },
        { pts: Array.from({ length: 181 }, (_, i) => { const S = 60 + i * 0.5; return [S, gx(S)]; }), color: 'var(--series2)', dash: '5 4', width: 2 }]; },
      readout: p => { const o = get(p), ok = Number.isFinite(o.price) && Math.abs(o.price) < 1e6; let e = 0, gm = 0; for (const [S, g] of o.G) if (S > 80 && S < 120) { e = Math.max(e, Math.abs(g - gx(S))); gm = Math.max(gm, gx(S)); }
        return [['Mesh ratio λ = σ²Δτ/Δx²', fx(o.lam, 2)], ['Price at S₀ (exact ' + fx(bsc(), 4) + ')', ok ? fx(o.price, 4) : 'unstable: solution explodes', true], ['Max gamma error / peak gamma, 80 < S < 120', ok ? fx(e / gm, 3) : '—', true]]; },
      tip: (p, x) => { const o = get(p), q = o.G.reduce((a, b) => Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a); return `S = <b>${q[0].toFixed(2)}</b><br>computed Γ = ${Number.isFinite(q[1]) ? q[1].toFixed(4) : '—'} · exact ${gx(q[0]).toFixed(4)}`; }
    });
  }


  /* @@0-3-5@@ */
  /* 0.3.5  Finite differences versus dual numbers for the Black–Scholes delta */
  {
    const erfA = x => { const ax = Math.abs(x); let v;
      if (ax < 2.5) { let term = ax, sum = ax; for (let n = 1; n < 200; n++) { term *= 2 * ax * ax / (2 * n + 1); sum += term; if (term < 1e-17 * sum) break; } v = 2 / Math.sqrt(Math.PI) * Math.exp(-ax * ax) * sum; }
      else { let f = 0; for (let n = 60; n >= 1; n--) f = n / 2 / (ax + f); v = 1 - Math.exp(-ax * ax) / Math.sqrt(Math.PI) / (ax + f); }
      return x < 0 ? -v : v; };
    const erfcA = x => x >= 2.5 ? (() => { let f = 0; for (let n = 60; n >= 1; n--) f = n / 2 / (x + f); return Math.exp(-x * x) / Math.sqrt(Math.PI) / (x + f); })() : 1 - erfA(x);
    const PhiA = z => z >= 0 ? 0.5 * (1 + erfA(z / Math.SQRT2)) : 0.5 * erfcA(-z / Math.SQRT2);
    // dual numbers [value, derivative]
    const D = { c: a => [a, 0], add: (a, b) => [a[0] + b[0], a[1] + b[1]], sub: (a, b) => [a[0] - b[0], a[1] - b[1]], mul: (a, b) => [a[0] * b[0], a[0] * b[1] + a[1] * b[0]],
      div: (a, b) => [a[0] / b[0], (a[1] * b[0] - a[0] * b[1]) / (b[0] * b[0])], log: a => [Math.log(a[0]), a[1] / a[0]], exp: a => [Math.exp(a[0]), Math.exp(a[0]) * a[1]],
      N: a => [PhiA(a[0]), Math.exp(-a[0] * a[0] / 2) / Math.sqrt(2 * Math.PI) * a[1]] };
    const bsD = (S, sg, r, T, K) => { const sT = D.c(sg * Math.sqrt(T)), d1 = D.div(D.add(D.log(D.div(S, D.c(K))), D.c((r + sg * sg / 2) * T)), sT), d2 = D.sub(d1, sT);
      return D.sub(D.mul(S, D.N(d1)), D.mul(D.c(K * Math.exp(-r * T)), D.N(d2))); };
    const bsV = (S, sg, r, T, K) => bsD([S, 0], sg, r, T, K)[0];
    const run = p => { const K = 100, r = 0.03, S = p.S, d1 = (Math.log(S / K) + (r + p.s * p.s / 2) * p.T) / (p.s * Math.sqrt(p.T)), ex = PhiA(d1);
      const ad = Math.abs(bsD([S, 1], p.s, r, p.T, K)[1] - ex), fw = [], ce = [], L = e => Math.log10(Math.max(e, 1e-17));
      for (let i = 0; i <= 240; i++) { const lh = -13 + 12 * i / 240, h = Math.pow(10, lh) * S, f0 = bsV(S, p.s, r, p.T, K), fp = bsV(S + h, p.s, r, p.T, K), fm = bsV(S - h, p.s, r, p.T, K);
        fw.push([lh, L(Math.abs((fp - f0) / h - ex))]); ce.push([lh, L(Math.abs((fp - fm) / (2 * h) - ex))]); }
      return { fw, ce, ad: L(ad), ex }; };
    let cache = { key: '', o: null };
    const get = p => { const key = [p.S, p.s, p.T].join(); if (cache.key !== key) cache = { key, o: run(p) }; return cache.o; };
    const best = a => a.reduce((m, q) => q[1] < m[1] ? q : m);
    W['fd-vs-ad'] = W.__line({
      title: 'Error of a numerical delta: finite differences versus automatic differentiation', prefix: 'ad',
      sub: 'Delta of a call with $K=100$, $r=3\\%$. Forward difference $[C(S+h)-C(S)]/h$, central difference $[C(S+h)-C(S-h)]/2h$, and forward-mode automatic differentiation with dual numbers, against the exact $N(d_1)$; bump $h$ relative to $S$.',
      legend: [['Forward difference', 'var(--series2)'], ['Central difference', 'var(--series1)'], ['Dual numbers (AD)', 'var(--ink2)', 1]],
      sliders: [{ id: 'ad-S', key: 'S', label: 'Stock price S', min: 50, max: 150, step: 1, value: 100, fmt: v => v.toFixed(0) },
                { id: 'ad-s', key: 's', label: 'Volatility σ', min: 0.05, max: 0.8, step: 0.01, value: 0.2, fmt: v => pct(v, 0) },
                { id: 'ad-T', key: 'T', label: 'Maturity T (years)', min: 0.02, max: 5, step: 0.02, value: 1, fmt: v => v.toFixed(2) }],
      x: () => [-13, -1], xl: 'log₁₀ relative bump h', yl: 'log₁₀ absolute error', xf: v => v.toFixed(0), yf: v => v.toFixed(0), ylim: () => [-17.2, 0],
      series: p => { const o = get(p); return [{ pts: [[-13, o.ad], [-1, o.ad]], color: 'var(--ink2)', dash: '5 4', width: 2 }, { pts: o.fw, color: 'var(--series2)', width: 1.5 }, { pts: o.ce, color: 'var(--series1)', width: 1.5 }]; },
      marks: p => { const o = get(p), a = best(o.fw), b = best(o.ce); return [{ x: a[0], y: a[1], color: 'var(--series2)' }, { x: b[0], y: b[1], color: 'var(--series1)' }]; },
      readout: p => { const o = get(p), a = best(o.fw), b = best(o.ce);
        return [['Exact delta N(d₁)', fx(o.ex, 6)], ['Best forward difference: error, at h', `10^${a[1].toFixed(1)} at 10^${a[0].toFixed(1)}`, true], ['Best central difference: error, at h', `10^${b[1].toFixed(1)} at 10^${b[0].toFixed(1)}`, true], ['Dual-number error', o.ad <= -16.9 ? 'exact (0)' : `10^${o.ad.toFixed(1)}`]]; },
      tip: (p, x) => { const o = get(p), i = Math.max(0, Math.min(240, Math.round((x + 13) / 12 * 240))); return `h = <b>10^${o.fw[i][0].toFixed(2)}</b><br>forward error 10^${o.fw[i][1].toFixed(1)} · central 10^${o.ce[i][1].toFixed(1)}`; }
    });
  }


  /* @@0-3-6@@ */
  /* 0.3.6  Random-features ReLU network fitting a kinked consumption function */
  {
    const rfTarget = m => m <= 1 ? m : 1 + 0.3 * (m - 1) - 0.02 * (m - 1) * (m - 1);
    const rfFit = (n, seed) => {
      let s = seed * 7919 + 17; const rnd = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
      const a = [], c = []; for (let j = 0; j < n; j++) { a.push(rnd() < 0.5 ? -1 : 1); c.push(4 * rnd()); }
      const feat = x => { const f = [1]; for (let j = 0; j < n; j++) f.push(Math.max(0, a[j] * (x - c[j]))); return f; };
      const P = n + 1, A = Array.from({ length: P }, () => new Float64Array(P)), b = new Float64Array(P);
      for (let i = 0; i <= 400; i++) { const x = 4 * i / 400, f = feat(x), y = rfTarget(x); for (let p = 0; p < P; p++) { b[p] += f[p] * y; for (let q = 0; q < P; q++) A[p][q] += f[p] * f[q]; } }
      for (let p = 0; p < P; p++) A[p][p] += 1e-8 * (1 + A[p][p]);
      for (let k = 0; k < P; k++) { let piv = k; for (let r = k + 1; r < P; r++) if (Math.abs(A[r][k]) > Math.abs(A[piv][k])) piv = r;
        [A[k], A[piv]] = [A[piv], A[k]]; [b[k], b[piv]] = [b[piv], b[k]];
        for (let r = k + 1; r < P; r++) { const f = A[r][k] / A[k][k]; if (!f) continue; for (let q = k; q < P; q++) A[r][q] -= f * A[k][q]; b[r] -= f * b[k]; } }
      const w = new Float64Array(P); for (let k = P - 1; k >= 0; k--) { let t = b[k]; for (let q = k + 1; q < P; q++) t -= A[k][q] * w[q]; w[k] = t / A[k][k]; }
      const pred = x => { const f = feat(x); let v = 0; for (let p = 0; p < P; p++) v += w[p] * f[p]; return v; };
      let mx = 0, ss = 0; for (let i = 0; i <= 800; i++) { const x = 4 * i / 800, e = Math.abs(pred(x) - rfTarget(x)); mx = Math.max(mx, e); ss += e * e; }
      return { pred, mx, rmse: Math.sqrt(ss / 801), c };
    };
    let cache = { key: '', o: null };
    const get = p => { const key = [p.n, p.s].join(); if (cache.key !== key) cache = { key, o: rfFit(Math.round(p.n), Math.round(p.s)) }; return cache.o; };
    W['nn-approx'] = W.__line({
      title: 'A one-hidden-layer ReLU network approximating a kinked consumption function', prefix: 'nn',
      sub: 'Target: $c(m)=m$ for $m\\le1$, concave above. Hidden units $\\max(0,a_j(m-c_j))$ with random signs and kink locations; output weights fitted by least squares on 401 points (a random-features network).',
      legend: [['Network fit', 'var(--series1)'], ['Target function', 'var(--series2)', 1]],
      sliders: [{ id: 'nn-n', key: 'n', label: 'Hidden units n', min: 2, max: 200, step: 1, value: 10, fmt: v => v.toFixed(0) },
                { id: 'nn-s', key: 's', label: 'Random draw of hidden units', min: 1, max: 20, step: 1, value: 1, fmt: v => v.toFixed(0) }],
      x: () => [0, 4], xl: 'Cash-on-hand m', yl: 'Consumption', xf: v => v.toFixed(1), yf: v => v.toFixed(1), ylim: () => [0, 2],
      series: p => { const o = get(p), xs = Array.from({ length: 401 }, (_, i) => 4 * i / 400);
        return [{ pts: xs.map(x => [x, rfTarget(x)]), color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: xs.map(x => [x, o.pred(x)]), color: 'var(--series1)', width: 2 }]; },
      marks: p => { const o = get(p); return o.c.slice(0, 40).map(c => ({ x: c, y: 0.04, color: 'var(--ink2)' })); },
      readout: p => { const o = get(p); return [['Largest error', fx(o.mx, 4), true], ['Root-mean-squared error', fx(o.rmse, 4)], ['Parameters fitted', String(Math.round(p.n) + 1)]]; },
      tip: (p, x) => { const o = get(p); return `m = <b>${x.toFixed(2)}</b><br>target ${rfTarget(x).toFixed(4)} · network ${o.pred(x).toFixed(4)}`; }
    });
  }


  /* @@0-4-1@@ */
  /* 0.4.1  Newey–West bandwidth and the long-run variance of an AR(1) moment */
  {
    const Phi = z => W.__normal.Phi(z);
    const nwr = (r, L) => { let s = 1; for (let j = 1; j <= L; j++) s += 2 * (1 - j / (L + 1)) * Math.pow(r, j); return s; };
    const andrews = (r, T) => Math.floor(1.1447 * Math.pow(4 * r * r / ((1 - r) ** 2 * (1 + r) ** 2) * T, 1 / 3));
    const cov = ratio => 2 * Phi(1.96 * Math.sqrt(ratio)) - 1;
    W['nw-bandwidth'] = W.__line({
      title: 'How much of the long-run variance does Newey–West recover?', prefix: 'nw',
      sub: 'A moment following an AR(1) with coefficient ρ. The curve is the probability limit of the Bartlett-kernel estimate with bandwidth $L$, relative to the variance; the dashed line is the true ratio $(1+\\rho)/(1-\\rho)$. The marker is the Andrews (1991) bandwidth for sample size $T$.',
      legend: [['Newey–West, bandwidth L', 'var(--series1)'], ['True long-run ratio', 'var(--series2)', 1]],
      sliders: [{ id: 'nw-r', key: 'r', label: 'Autocorrelation of the moment ρ', min: 0, max: 0.95, step: 0.01, value: 0.64, fmt: v => v.toFixed(2) },
                { id: 'nw-T', key: 'T', label: 'Sample size T', min: 50, max: 2000, step: 10, value: 250, fmt: v => v.toFixed(0) }],
      x: () => [0, 60], xl: 'Bandwidth L', yl: 'Long-run variance / variance', xf: v => v.toFixed(0), yf: v => v.toFixed(1), zero: true,
      series: p => { const a = []; for (let L = 0; L <= 60; L++) a.push([L, nwr(p.r, L)]); const tr = (1 + p.r) / (1 - p.r);
        return [{ pts: [[0, tr], [60, tr]], color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const L = Math.min(60, andrews(p.r, p.T)); return [{ x: L, y: nwr(p.r, L), color: 'var(--series1)', label: 'Andrews L' }]; },
      readout: p => { const tr = (1 + p.r) / (1 - p.r), L = andrews(p.r, p.T), n = nwr(p.r, L);
        return [['True ratio (1+ρ)/(1−ρ)', fx(tr, 2)], ['Naive SE too small by factor', fx(Math.sqrt(tr), 2)], ['Coverage of naive 95% interval', pct(cov(1 / tr), 1), true], ['Andrews bandwidth L', String(L)], ['Coverage with Newey–West at L (population)', pct(cov(n / tr), 1), true]]; },
      tip: (p, x) => { const L = Math.round(x); return `L = <b>${L}</b><br>NW ratio ${nwr(p.r, L).toFixed(2)} of true ${((1 + p.r) / (1 - p.r)).toFixed(2)}<br>implied coverage ${pct(cov(nwr(p.r, L) / ((1 + p.r) / (1 - p.r))), 1)}`; }
    });
  }


  /* @@0-4-2@@ */
  /* 0.4.2  Kalman filter: latent expected returns observed through noisy returns */
  {
    const sim = p => { let s = Math.round(p.seed) * 9973 + 11; const u = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
      const n = () => Math.sqrt(-2 * Math.log(u() + 1e-300)) * Math.cos(2 * Math.PI * u());
      const T = 600, mb = 0.005, se = 0.045, R2 = p.R2 / 100, sh = Math.sqrt(R2 / (1 - R2) * se * se * (1 - p.phi * p.phi));
      const z = new Float64Array(T), y = new Float64Array(T); z[0] = mb + sh / Math.sqrt(1 - p.phi * p.phi) * n();
      for (let t = 1; t < T; t++) z[t] = mb + p.phi * (z[t - 1] - mb) + sh * n(); for (let t = 0; t < T; t++) y[t] = z[t] + se * n();
      const pred = new Float64Array(T); let zp = mb, P = sh * sh / (1 - p.phi * p.phi);
      for (let t = 0; t < T; t++) { const F = P + se * se, K = P / F; pred[t] = zp; zp = mb + p.phi * (zp + K * (y[t] - zp) - mb); P = p.phi * p.phi * P * (1 - K) + sh * sh; }
      const a = se * se * (1 - p.phi * p.phi) - sh * sh, Pss = (-a + Math.sqrt(a * a + 4 * sh * sh * se * se)) / 2, K = Pss / (Pss + se * se);
      let mz = 0, mp = 0; for (let t = 0; t < T; t++) { mz += z[t] / T; mp += pred[t] / T; } let czp = 0, cz = 0, cp = 0;
      for (let t = 0; t < T; t++) { czp += (z[t] - mz) * (pred[t] - mp); cz += (z[t] - mz) ** 2; cp += (pred[t] - mp) ** 2; }
      return { z, pred, K, decay: p.phi * (1 - K), r2: czp * czp / (cz * cp) }; };
    let cache = { key: '', o: null };
    const get = p => { const key = [p.phi, p.R2, p.seed].join(); if (cache.key !== key) cache = { key, o: sim(p) }; return cache.o; };
    W['kalman-er'] = W.__line({
      title: 'Filtering a latent expected return from noisy monthly returns', prefix: 'kf',
      sub: 'Expected return $z_t$ follows an AR(1) with persistence $\\phi$; realized returns are $z_t$ plus noise with volatility 4.5% per month. The Kalman forecast uses only past returns.',
      legend: [['True expected return', 'var(--series2)'], ['Kalman forecast', 'var(--series1)']],
      sliders: [{ id: 'kf-p', key: 'phi', label: 'Persistence φ (monthly)', min: 0.5, max: 0.995, step: 0.005, value: 0.95, fmt: v => v.toFixed(3) },
                { id: 'kf-r', key: 'R2', label: 'Share of return variance explained, R² (%)', min: 0.5, max: 30, step: 0.5, value: 2, fmt: v => v.toFixed(1) + '%' },
                { id: 'kf-s', key: 'seed', label: 'Simulated sample', min: 1, max: 20, step: 1, value: 1, fmt: v => v.toFixed(0) }],
      x: () => [0, 600], xl: 'Month', yl: 'Expected return (% per month)', xf: v => v.toFixed(0), yf: v => v.toFixed(1),
      series: p => { const o = get(p), a = [], b = []; for (let t = 0; t < 600; t++) { a.push([t, 100 * o.z[t]]); b.push([t, 100 * o.pred[t]]); }
        return [{ pts: a, color: 'var(--series2)', width: 1.2 }, { pts: b, color: 'var(--series1)', width: 2.2 }]; },
      readout: p => { const o = get(p); return [['Steady-state Kalman gain K', fx(o.K, 4), true], ['Decay of weights φ(1−K)', fx(o.decay, 4)], ['Half-life of weights (months)', fx(Math.log(0.5) / Math.log(o.decay), 1)], ['Variance of true z captured by forecast', pct(o.r2, 1), true]]; },
      tip: (p, x) => { const o = get(p), t = Math.max(0, Math.min(599, Math.round(x))); return `month <b>${t}</b><br>true ${(100 * o.z[t]).toFixed(2)}% · forecast ${(100 * o.pred[t]).toFixed(2)}%`; }
    });
  }


  /* @@0-4-3@@ */
  /* 0.4.3  The Moulton factor: understatement of OLS standard errors with clustered data */
  {
    const fac = (m, p) => Math.sqrt(1 + (m - 1) * p.rx * p.ru);
    W['moulton'] = W.__line({
      title: 'How much do ordinary standard errors understate uncertainty in clustered data?', prefix: 'mo',
      sub: 'True standard error divided by the ordinary (or White) standard error, $\\sqrt{1+(m-1)\\rho_x\\rho_u}$, for clusters of size $m$ in which shares $\\rho_x$ and $\\rho_u$ of the variance of the regressor and the residual are common to the cluster.',
      legend: [['Understatement factor', 'var(--series1)'], ['No understatement', 'var(--series2)', 1]],
      sliders: [{ id: 'mo-x', key: 'rx', label: 'Within-cluster share of regressor variance ρ_x', min: 0, max: 1, step: 0.01, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'mo-u', key: 'ru', label: 'Within-cluster share of residual variance ρ_u', min: 0, max: 1, step: 0.01, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'mo-m', key: 'm', label: 'Cluster size m (marker)', min: 1, max: 500, step: 1, value: 10, fmt: v => v.toFixed(0) }],
      x: () => [0, 3], xl: 'log₁₀ cluster size m', yl: 'True SE / ordinary SE', xf: v => String(Math.round(Math.pow(10, v))), yf: v => v.toFixed(0), zero: true,
      series: p => { const a = []; for (let i = 0; i <= 200; i++) { const lm = 3 * i / 200; a.push([lm, fac(Math.pow(10, lm), p)]); }
        return [{ pts: [[0, 1], [3, 1]], color: 'var(--series2)', dash: '5 4', width: 1.5 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: Math.log10(p.m), y: fac(p.m, p), color: 'var(--series1)' }],
      readout: p => { const f = fac(p.m, p), Phi = W.__normal.Phi; return [['Understatement factor', fx(f, 2), true], ['A reported t of 2 is really', fx(2 / f, 2), true], ['Coverage of a nominal 95% interval', pct(2 * Phi(1.96 / f) - 1, 1)], ['Rejection rate of a true null at 5%', pct(2 * (1 - Phi(1.96 / f)), 1)]]; },
      tip: (p, x) => { const m = Math.pow(10, x); return `m = <b>${m.toFixed(0)}</b><br>factor ${fac(m, p).toFixed(2)}`; }
    });
  }


  /* @@0-4-4@@ */
  /* 0.4.4  Two-way fixed effects with staggered adoption and dynamic effects (noise-free) */
  {
    const T = 20;
    const calc = (p, growth) => { const gE = Math.round(p.gE), gL = Math.max(gE + 1, Math.round(p.gL)), sN = p.sN, sh = [(1 - sN) / 2, (1 - sN) / 2, sN], gs = [gE, gL, Infinity];
      const D = gs.map(g => Array.from({ length: T }, (_, t) => t >= g ? 1 : 0)), tau = gs.map(g => Array.from({ length: T }, (_, t) => t >= g ? p.lev + growth * (t - g) : 0));
      const m = D.map(d => d.reduce((a, b) => a + b, 0) / T), pt = Array.from({ length: T }, (_, t) => sh.reduce((a, s, k) => a + s * D[k][t], 0)), G = sh.reduce((a, s, k) => a + s * m[k], 0);
      let num = 0, den = 0, tt = 0, nt = 0, neg = 0;
      for (let k = 0; k < 3; k++) for (let t = 0; t < T; t++) { const dt = D[k][t] - m[k] - pt[t] + G; num += sh[k] * dt * tau[k][t] * D[k][t]; den += sh[k] * dt * dt;
        if (D[k][t]) { tt += sh[k] * tau[k][t]; nt += sh[k]; if (dt < 0) neg += sh[k]; } }
      return { b: num / den, att: tt / nt, neg: neg / nt }; };
    W['twfe-bias'] = W.__line({
      title: 'Two-way fixed effects versus the true average effect with staggered adoption', prefix: 'tw',
      sub: 'Twenty periods; an early and a late cohort (equal size) and a never-treated group. The effect is a jump at adoption plus a constant growth per period since adoption. No sampling noise: the gap is pure bias.',
      legend: [['Two-way fixed-effects coefficient', 'var(--series1)'], ['True average effect on treated cells', 'var(--series2)', 1]],
      sliders: [{ id: 'tw-e', key: 'gE', label: 'Early cohort adopts in period', min: 1, max: 17, step: 1, value: 5, fmt: v => v.toFixed(0) },
                { id: 'tw-l', key: 'gL', label: 'Late cohort adopts in period', min: 2, max: 19, step: 1, value: 12, fmt: v => v.toFixed(0) },
                { id: 'tw-n', key: 'sN', label: 'Share never treated', min: 0, max: 0.8, step: 0.05, value: 0, fmt: v => pct(v, 0) },
                { id: 'tw-v', key: 'lev', label: 'Jump at adoption', min: 0, max: 2, step: 0.1, value: 0, fmt: v => v.toFixed(1) },
                { id: 'tw-g', key: 'gr', label: 'Growth per period (marker)', min: 0, max: 1, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) }],
      x: () => [0, 1], xl: 'Growth of the effect per period since adoption', yl: 'Effect', xf: v => v.toFixed(1), yf: v => v.toFixed(1),
      series: p => { const a = [], b = []; for (let i = 0; i <= 100; i++) { const gr = i / 100, o = calc(p, gr); a.push([gr, o.b]); b.push([gr, o.att]); }
        return [{ pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const o = calc(p, p.gr); return [{ x: p.gr, y: o.b, color: 'var(--series1)' }, { x: p.gr, y: o.att, color: 'var(--series2)' }]; },
      readout: p => { const o = calc(p, p.gr); return [['Two-way fixed-effects coefficient', fx(o.b, 3), true], ['True average effect on treated cells', fx(o.att, 3), true], ['Share of treated cells with negative weight', pct(o.neg, 1)]]; },
      tip: (p, x) => { const o = calc(p, x); return `growth <b>${x.toFixed(2)}</b><br>TWFE ${o.b.toFixed(3)} · true ATT ${o.att.toFixed(3)}`; }
    });
  }


  /* @@0-4-5@@ */
  /* 0.4.5  Identification of adjustment costs in the q-model: moments as functions of psi */
  {
    const qModel = (() => {
      const beta = 0.9, delta = 0.1, mu = 0.25, NF = 300, TT = 50, BURN = 30;
      const rouw = (n, rho, sig) => { const p = (1 + rho) / 2; let P = [[p, 1 - p], [1 - p, p]];
        for (let m = 3; m <= n; m++) { const Q = Array.from({ length: m }, () => new Float64Array(m));
          for (let i = 0; i < m - 1; i++) for (let j = 0; j < m - 1; j++) { Q[i][j] += p * P[i][j]; Q[i][j + 1] += (1 - p) * P[i][j]; Q[i + 1][j] += (1 - p) * P[i][j]; Q[i + 1][j + 1] += p * P[i][j]; }
          for (let i = 1; i < m - 1; i++) for (let j = 0; j < m; j++) Q[i][j] /= 2; P = Q; }
        const s = sig / Math.sqrt(1 - rho * rho) * Math.sqrt(n - 1); return { z: Array.from({ length: n }, (_, i) => mu - s + 2 * s * i / (n - 1)), P }; };
      const solve = (psi, rho, sig) => { const n = 15, { z, P } = rouw(n, rho, sig); let q = new Float64Array(n).fill(1);
        for (let k = 0; k < 20000; k++) { const f = q.map((qq, i) => z[i] + (1 - delta) * qq + (qq - 1) ** 2 / (2 * psi)), qn = new Float64Array(n); let d = 0;
          for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < n; j++) s += P[i][j] * f[j]; qn[i] = beta * s; d = Math.max(d, Math.abs(qn[i] - q[i])); }
          if (!qn.every(Number.isFinite) || Math.max(...qn) > 50) return null; q = qn; if (d < 1e-11) break; }
        return { z, i: Array.from(q, qq => (qq - 1) / psi) }; };
      let s = 4242; const u = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
      const E = new Float64Array(NF * TT); for (let k = 0; k < E.length; k++) E[k] = Math.sqrt(-2 * Math.log(u() + 1e-300)) * Math.cos(2 * Math.PI * u());
      const lin = (x, xs, ys) => { if (x <= xs[0]) return ys[0] + (ys[1] - ys[0]) * (x - xs[0]) / (xs[1] - xs[0]); const n = xs.length; if (x >= xs[n - 1]) return ys[n - 2] + (ys[n - 1] - ys[n - 2]) * (x - xs[n - 2]) / (xs[n - 1] - xs[n - 2]);
        const h = xs[1] - xs[0], k = Math.floor((x - xs[0]) / h); return ys[k] + (ys[k + 1] - ys[k]) * (x - xs[k]) / h; };
      const moments = (psi, rho, sig) => { const sol = solve(psi, rho, sig); if (!sol) return null; let n = 0, mi = 0, mz = 0, zz = 0, ii = 0, zi = 0;
        for (let f = 0; f < NF; f++) { let z = mu; for (let t = 1; t < TT; t++) { z = mu + rho * (z - mu) + sig * E[f * TT + t]; if (t >= BURN) { const i = lin(z, sol.z, sol.i); n++; mi += i; mz += z; zz += z * z; ii += i * i; zi += z * i; } } }
        mi /= n; mz /= n; const vz = zz / n - mz * mz, vi = ii / n - mi * mi, czi = zi / n - mz * mi; return { mean: mi, sd: Math.sqrt(Math.max(vi, 0)), slope: czi / vz }; };
      return { moments };
    })();
    let cache = { key: '', o: null };
    const get = p => { const key = [p.p0, p.rho, p.sig].join(); if (cache.key === key) return cache.o;
      const base = qModel.moments(p.p0, p.rho, p.sig), pts = [];
      for (let k = 0; k <= 44; k++) { const psi = 1 + 11 * k / 44, m = qModel.moments(psi, p.rho, p.sig); if (m && base) pts.push([psi, m.mean / base.mean, m.sd / base.sd, m.slope / base.slope]); }
      cache = { key, o: { base, pts } }; return cache.o; };
    const elas = (o, p, j) => { const a = o.pts.filter(q => q[0] < p.p0).pop(), b = o.pts.find(q => q[0] > p.p0); return a && b ? (Math.log(b[j]) - Math.log(a[j])) / (Math.log(b[0]) - Math.log(a[0])) : NaN; };
    W['smm-ident'] = W.__line({
      title: 'Which moments identify adjustment costs? Simulated moments as functions of ψ', prefix: 'sm',
      sub: 'q-theory investment model with $\\beta=0.9$, $\\delta=0.1$, mean profitability 0.25; 300 simulated firms over 20 years with fixed random draws. Each moment is divided by its value at the true $\\psi_0$, so all cross one there.',
      legend: [['Mean investment rate', 'var(--series1)'], ['Std. dev. of investment rate', 'var(--series2)'], ['Slope of investment on profitability', 'var(--series3)']],
      sliders: [{ id: 'sm-p', key: 'p0', label: 'True adjustment cost ψ₀', min: 1.5, max: 10, step: 0.5, value: 4, fmt: v => v.toFixed(1) },
                { id: 'sm-r', key: 'rho', label: 'Persistence of profitability ρ', min: 0.3, max: 0.85, step: 0.05, value: 0.7, fmt: v => v.toFixed(2) },
                { id: 'sm-s', key: 'sig', label: 'Volatility of profitability σ', min: 0.01, max: 0.06, step: 0.005, value: 0.04, fmt: v => v.toFixed(3) }],
      x: () => [1, 12], xl: 'Adjustment-cost parameter ψ', yl: 'Moment relative to its value at ψ₀', xf: v => v.toFixed(0), yf: v => v.toFixed(1), zero: true,
      series: p => { const o = get(p); return [1, 2, 3].map((j, k) => ({ pts: o.pts.map(q => [q[0], q[j]]), color: ['var(--series1)', 'var(--series2)', 'var(--series3)'][k], width: 2 })); },
      marks: p => [{ x: p.p0, y: 1, color: 'var(--ink2)', label: 'ψ₀' }],
      readout: p => { const o = get(p); if (!o.base) return [['Model', 'no finite solution at these parameters']];
        return [['Mean investment rate at ψ₀', fx(o.base.mean, 4)], ['Elasticity of mean to ψ', fx(elas(o, p, 1), 2), true], ['Elasticity of std. dev. to ψ', fx(elas(o, p, 2), 2), true], ['Elasticity of slope to ψ', fx(elas(o, p, 3), 2), true]]; },
      tip: (p, x) => { const o = get(p), q = o.pts.reduce((a, b) => Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a); return `ψ = <b>${q[0].toFixed(2)}</b><br>mean ${q[1].toFixed(3)} · sd ${q[2].toFixed(3)} · slope ${q[3].toFixed(3)} (relative)`; }
    });
  }


  /* @@0-4-6@@ */
  /* 0.4.6  Risk of optimally tuned ridge and lasso relative to least squares: sparse versus dense signals */
  {
    const Z = [], WZ = []; { let s = 0; for (let i = 0; i <= 800; i++) { const z = -8 + 16 * i / 800, w = Math.exp(-z * z / 2); Z.push(z); WZ.push(w); s += w; } for (let i = 0; i <= 800; i++) WZ[i] /= s; }
    const soft = (x, t) => Math.sign(x) * Math.max(Math.abs(x) - t, 0);
    const rsk = (b, t) => { let r = 0; for (let i = 0; i <= 800; i++) { const d = soft(b + Z[i], t) - b; r += WZ[i] * d * d; } return r; };
    const TS = Array.from({ length: 61 }, (_, i) => 4 * i / 60), R0 = TS.map(t => rsk(0, t));
    const calc = p => { const P = 100, B = p.snr * P, out = [];
      for (let k = 1; k <= 100; k++) { const b = Math.sqrt(B / k); let best = Infinity;
        for (let j = 0; j < TS.length; j++) best = Math.min(best, (P - k) * R0[j] + k * rsk(b, TS[j]));
        out.push([k, best / P]); }
      return { lasso: out, ridge: B / (B + P) }; };
    let cache = { key: '', o: null };
    const get = p => { const key = String(p.snr); if (cache.key !== key) cache = { key, o: calc(p) }; return cache.o; };
    W['shrink-risk'] = W.__line({
      title: 'Ridge versus lasso: risk relative to least squares as the signal becomes less sparse', prefix: 'sr',
      sub: '100 coefficients, orthonormal design, sampling variance one per coefficient. The total squared size of the coefficients is fixed and spread evenly over the k nonzero ones. Each method uses its best penalty.',
      legend: [['Lasso (optimal threshold)', 'var(--series1)'], ['Ridge (optimal penalty)', 'var(--series2)'], ['Least squares', 'var(--ink2)', 1]],
      sliders: [{ id: 'sr-s', key: 'snr', label: 'Signal size ‖β‖² relative to total sampling variance', min: 0.1, max: 5, step: 0.1, value: 1, fmt: v => v.toFixed(1) },
                { id: 'sr-k', key: 'k', label: 'Number of nonzero coefficients k (marker)', min: 1, max: 100, step: 1, value: 5, fmt: v => v.toFixed(0) }],
      x: () => [1, 100], xl: 'Number of nonzero coefficients k', yl: 'Risk relative to least squares', xf: v => v.toFixed(0), yf: v => v.toFixed(1), ylim: () => [0, 1.1],
      series: p => { const o = get(p); return [{ pts: [[1, 1], [100, 1]], color: 'var(--ink2)', dash: '3 3', width: 1 }, { pts: [[1, o.ridge], [100, o.ridge]], color: 'var(--series2)', width: 2 }, { pts: o.lasso, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const o = get(p), k = Math.round(p.k); return [{ x: k, y: o.lasso[k - 1][1], color: 'var(--series1)' }, { x: k, y: o.ridge, color: 'var(--series2)' }]; },
      readout: p => { const o = get(p), k = Math.round(p.k); return [['Lasso relative risk at k', fx(o.lasso[k - 1][1], 3), true], ['Ridge relative risk', fx(o.ridge, 3), true], ['Better method at k', o.lasso[k - 1][1] < o.ridge ? 'lasso' : 'ridge']]; },
      tip: (p, x) => { const o = get(p), k = Math.max(1, Math.min(100, Math.round(x))); return `k = <b>${k}</b><br>lasso ${o.lasso[k - 1][1].toFixed(3)} · ridge ${o.ridge.toFixed(3)}`; }
    });
  }


  /* @@0-4-7@@ */
  /* 0.4.7  Dictionary tone contaminated by misclassified frequent words */
  {
    const dictSim = (L, bload) => {
      let s = 777; const u = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
      const nrm = () => Math.sqrt(-2 * Math.log(u() + 1e-300)) * Math.cos(2 * Math.PI * u());
      const V = 500, N = 1000, a = Array.from({ length: V }, (_, j) => -1.1 * Math.log(j + 1)), b = new Float64Array(V);
      const idx = Array.from({ length: V - 50 }, (_, j) => j + 50); for (let j = idx.length - 1; j > 0; j--) { const k = Math.floor(u() * (j + 1)); [idx[j], idx[k]] = [idx[k], idx[j]]; }
      const pos = idx.slice(0, 30), neg = idx.slice(30, 60); pos.forEach(j => b[j] = bload); neg.forEach(j => b[j] = -bload);
      const isTone = new Uint8Array(V); pos.concat(neg).forEach(j => isTone[j] = 1); const neutral = []; for (let j = 0; j < V; j++) if (!isTone[j]) neutral.push(j);
      const S = new Float64Array(N), P = new Float64Array(N), Ng = new Float64Array(N), Mneu = Array.from({ length: N }, () => new Float64Array(101)), len = new Float64Array(N), cdf = new Float64Array(V);
      const rank = new Int32Array(V).fill(-1); neutral.slice(0, 100).forEach((j, r) => rank[j] = r);
      for (let i = 0; i < N; i++) { const si = nrm(); S[i] = si; let tot = 0; for (let j = 0; j < V; j++) { tot += Math.exp(a[j] + b[j] * si); cdf[j] = tot; }
        const cnt = new Float64Array(101); let p = 0, ng = 0;
        for (let k = 0; k < L; k++) { const x = u() * tot; let lo = 0, hi = V - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cdf[m] < x) lo = m + 1; else hi = m; }
          if (b[lo] > 0) p++; else if (b[lo] < 0) ng++; else if (rank[lo] >= 0) cnt[rank[lo] + 1]++; }
        for (let r = 1; r <= 100; r++) cnt[r] += cnt[r - 1]; Mneu[i] = cnt; P[i] = p; Ng[i] = ng; len[i] = L; }
      const corr = (x, y) => { let mx = 0, my = 0; for (let i = 0; i < N; i++) { mx += x[i] / N; my += y[i] / N; } let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < N; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; } return sxy / Math.sqrt(sxx * syy); };
      return M => { const t = new Float64Array(N); for (let i = 0; i < N; i++) t[i] = (P[i] - Ng[i] - Mneu[i][M]) / L; const c = corr(t, S); return { corr: c, r2: c * c * 0.2 }; };
    };
    let cache = { key: '', f: null };
    const get = p => { const key = [p.L, p.b].join(); if (cache.key !== key) cache = { key, f: dictSim(Math.round(p.L), p.b) }; return cache.f; };
    W['dict-noise'] = W.__line({
      title: 'How misclassified words degrade a dictionary measure of sentiment', prefix: 'dn',
      sub: '1,000 simulated documents from a multinomial model with 500 Zipf-distributed terms, 30 loading positively and 30 negatively on latent sentiment. Tone uses the 60 correct terms plus the M most frequent neutral terms counted as negative.',
      legend: [['Correlation of tone with true sentiment', 'var(--series1)'], ['Share of attainable R² for the outcome', 'var(--series2)']],
      sliders: [{ id: 'dn-L', key: 'L', label: 'Words per document', min: 50, max: 1500, step: 50, value: 300, fmt: v => v.toFixed(0) },
                { id: 'dn-b', key: 'b', label: 'Loading of tone words on sentiment', min: 0.2, max: 1.5, step: 0.05, value: 0.8, fmt: v => v.toFixed(2) },
                { id: 'dn-M', key: 'M', label: 'Misclassified neutral words M (marker)', min: 0, max: 100, step: 1, value: 10, fmt: v => v.toFixed(0) }],
      x: () => [0, 100], xl: 'Number of frequent neutral words counted as negative', yl: 'Correlation / share', xf: v => v.toFixed(0), yf: v => v.toFixed(1), ylim: () => [0, 1],
      series: p => { const f = get(p), a = [], c = []; for (let M = 0; M <= 100; M += 2) { const o = f(M); a.push([M, o.corr]); c.push([M, o.corr * o.corr]); }
        return [{ pts: c, color: 'var(--series2)', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const o = get(p)(Math.round(p.M)); return [{ x: Math.round(p.M), y: o.corr, color: 'var(--series1)' }]; },
      readout: p => { const f = get(p), o0 = f(0), o = f(Math.round(p.M)); return [['Correlation with no misclassified words', fx(o0.corr, 3)], ['Correlation at the marker', fx(o.corr, 3), true], ['Attenuation of a standardized slope', fx(o.corr / o0.corr, 3) + ' of the clean measure']]; },
      tip: (p, x) => { const M = Math.max(0, Math.min(100, Math.round(x))), o = get(p)(M); return `M = <b>${M}</b><br>correlation ${o.corr.toFixed(3)} · R² share ${(o.corr * o.corr).toFixed(3)}`; }
    });
  }


  /* @@0-5-1@@ */
  /* 0.5.1  The market for lemons with a mixture of lemons and good assets */
  {
    const EQ = (p, w) => { // E[theta | theta <= p], lemons U[0.2,0.4] share w, good U[0.6,1] share 1-w; returns [mass, mean]
      const lm = Math.max(0, Math.min(p, 0.4) - 0.2) / 0.2, gm = Math.max(0, Math.min(p, 1) - 0.6) / 0.4;
      const Fl = w * lm, Fg = (1 - w) * gm, Ml = Fl * (0.2 + Math.min(Math.max(p, 0.2), 0.4)) / 2, Mg = Fg * (0.6 + Math.min(Math.max(p, 0.6), 1)) / 2;
      return [Fl + Fg, Fl + Fg > 0 ? (Ml + Mg) / (Fl + Fg) : NaN]; };
    const eqs = p => { const out = []; let prev = null;
      for (let i = 1; i <= 4000; i++) { const x = 0.2 + 0.8 * i / 4000, [F, m] = EQ(x, p.w); if (!(F > 0)) continue; const e = p.lam * m - x;
        if (prev && Math.sign(e) !== Math.sign(prev[1]) && e !== 0) out.push({ p: x, F, stable: e < 0 }); prev = [x, e]; }
      const [F1, m1] = EQ(1, p.w); if (p.lam * m1 >= 1) out.push({ p: 1, F: F1, stable: true }); return out; };
    W['lemons'] = W.__line({
      title: 'Equilibria in a market for lemons', prefix: 'le',
      sub: 'Sellers value an asset at its quality θ, buyers at λθ. A share $w$ are lemons with θ uniform on [0.2, 0.4]; the rest have θ uniform on [0.6, 1]. At price $p$ only assets with θ ≤ p are offered; equilibria satisfy $p=\\lambda\\,\\mathbb E[\\theta\\mid\\theta\\le p]$.',
      legend: [['Buyers\' valuation λ E[θ | θ ≤ p]', 'var(--series1)'], ['Price p', 'var(--series2)', 1]],
      sliders: [{ id: 'le-l', key: 'lam', label: 'Buyers\' valuation premium λ', min: 1.0, max: 2.5, step: 0.05, value: 1.8, fmt: v => v.toFixed(2) },
                { id: 'le-w', key: 'w', label: 'Share of lemons w', min: 0.05, max: 0.95, step: 0.05, value: 0.4, fmt: v => pct(v, 0) }],
      x: () => [0.2, 1], xl: 'Price p', yl: 'Value', xf: v => v.toFixed(1), yf: v => v.toFixed(1), ylim: p => [0, Math.max(1.1, p.lam * 0.85)],
      series: p => { const a = []; for (let i = 1; i <= 400; i++) { const x = 0.2 + 0.8 * i / 400, [F, m] = EQ(x, p.w); a.push([x, F > 0 ? p.lam * m : null]); }
        return [{ pts: [[0.2, 0.2], [1, 1]], color: 'var(--series2)', dash: '5 4', width: 1.5 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => eqs(p).map(e => ({ x: e.p, y: e.p, color: e.stable ? 'var(--series1)' : 'var(--ink2)', label: e.stable ? '' : 'unstable' })),
      readout: p => { const e = eqs(p), best = e.length ? e[e.length - 1] : null;
        return [['Equilibrium prices', e.length ? e.map(x => x.p.toFixed(3)).join(', ') : 'none with trade'], ['Share traded at the best equilibrium', best ? pct(best.F, 1) : '0%', true], ['Average quality in the population', fx(p.w * 0.3 + (1 - p.w) * 0.8, 3)]]; },
      tip: (p, x) => { const [F, m] = EQ(x, p.w); return `p = <b>${x.toFixed(3)}</b><br>offered share ${pct(F, 1)} · λE[θ|θ≤p] = ${F > 0 ? (p.lam * m).toFixed(3) : '—'}`; }
    });
  }


  /* @@0-5-2@@ */
  /* 0.5.2  Leland–Pyle: retained ownership as a signal of project quality */
  {
    const Vf = (a, k) => k * (-a - Math.log(1 - a));               // quality above the lowest type, k = b sigma^2
    const inv = (x, k) => { let lo = 0, hi = 0.999999; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (Vf(m, k) < x) lo = m; else hi = m; } return (lo + hi) / 2; };
    W['leland-pyle'] = W.__line({
      title: 'Retained ownership signals quality: the Leland–Pyle separating schedule', prefix: 'lp',
      sub: 'A CARA entrepreneur (risk aversion $b$) with project payoff variance $\\sigma^2$ retains share $\\alpha$; investors value the project at $\\mu_0+b\\sigma^2(-\\alpha-\\ln(1-\\alpha))$. Lowest quality $\\mu_0=1$.',
      legend: [['Retained share α', 'var(--series1)'], ['Signaling cost as share of value', 'var(--series2)']],
      sliders: [{ id: 'lp-b', key: 'b', label: 'Risk aversion b', min: 0.5, max: 6, step: 0.1, value: 2, fmt: v => v.toFixed(1) },
                { id: 'lp-s', key: 's', label: 'Payoff volatility σ', min: 0.05, max: 0.5, step: 0.01, value: 0.2, fmt: v => v.toFixed(2) },
                { id: 'lp-m', key: 'm', label: 'Quality above the lowest type, μ − μ₀ (marker)', min: 0, max: 0.3, step: 0.005, value: 0.065, fmt: v => v.toFixed(3) }],
      x: () => [0, 0.3], xl: 'Quality above the lowest type, μ − μ₀', yl: 'Share', xf: v => v.toFixed(2), yf: v => v.toFixed(1), ylim: () => [0, 1],
      series: p => { const k = p.b * p.s * p.s, a = [], c = []; for (let i = 0; i <= 150; i++) { const x = 0.3 * i / 150, al = inv(x, k); a.push([x, al]); c.push([x, 0.5 * k * al * al / (1 + x)]); }
        return [{ pts: c, color: 'var(--series2)', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const k = p.b * p.s * p.s, al = inv(p.m, k); return [{ x: p.m, y: al, color: 'var(--series1)' }, { x: p.m, y: 0.5 * k * al * al / (1 + p.m), color: 'var(--series2)' }]; },
      readout: p => { const k = p.b * p.s * p.s, al = inv(p.m, k), cost = 0.5 * k * al * al; return [['Retained share α', pct(al, 1), true], ['Signaling cost (certainty equivalent)', fx(cost, 4)], ['Cost as share of project value', pct(cost / (1 + p.m), 2), true], ['bσ²', fx(k, 3)]]; },
      tip: (p, x) => { const k = p.b * p.s * p.s, al = inv(x, k); return `μ − μ₀ = <b>${x.toFixed(3)}</b><br>α = ${pct(al, 1)} · cost ${pct(0.5 * k * al * al / (1 + x), 2)}`; }
    });
  }


  /* @@0-5-3@@ */
  /* 0.5.3  LEN model: the incentive–insurance trade-off and relative performance evaluation */
  {
    const S = (b, p, v) => b / p.c - b * b / (2 * p.c) - 0.5 * p.r * b * b * v;
    W['len-incentive'] = W.__line({
      title: 'Incentives versus insurance: surplus as a function of pay-for-performance', prefix: 'ln',
      sub: 'Output $x=e+\\varepsilon$, wage $\\alpha+\\beta x$, CARA risk aversion $r$, effort cost $ce^2/2$. Relative performance evaluation removes the part of the noise correlated (ρ) with a peer\'s output.',
      legend: [['Own output only', 'var(--series2)'], ['With relative performance evaluation', 'var(--series1)'], ['First-best surplus', 'var(--ink2)', 1]],
      sliders: [{ id: 'ln-r', key: 'r', label: 'Risk aversion r', min: 0, max: 8, step: 0.1, value: 2, fmt: v => v.toFixed(1) },
                { id: 'ln-c', key: 'c', label: 'Effort cost c', min: 0.2, max: 3, step: 0.05, value: 1, fmt: v => v.toFixed(2) },
                { id: 'ln-s', key: 's2', label: 'Output noise variance σ²', min: 0.01, max: 1, step: 0.01, value: 0.25, fmt: v => v.toFixed(2) },
                { id: 'ln-p', key: 'rho', label: 'Correlation with peer output ρ', min: 0, max: 0.99, step: 0.01, value: 0.8, fmt: v => v.toFixed(2) }],
      x: () => [0, 1], xl: 'Incentive slope β', yl: 'Total surplus', xf: v => v.toFixed(1), yf: v => v.toFixed(2),
      ylim: p => [0, 1.1 / (2 * p.c)],
      series: p => { const a = [], b = []; for (let i = 0; i <= 200; i++) { const x = i / 200; a.push([x, S(x, p, p.s2)]); b.push([x, S(x, p, p.s2 * (1 - p.rho * p.rho))]); }
        return [{ pts: [[0, 1 / (2 * p.c)], [1, 1 / (2 * p.c)]], color: 'var(--ink2)', dash: '4 4', width: 1 }, { pts: a, color: 'var(--series2)', width: 2 }, { pts: b, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const b1 = 1 / (1 + p.r * p.c * p.s2), b2 = 1 / (1 + p.r * p.c * p.s2 * (1 - p.rho * p.rho)); return [{ x: b1, y: S(b1, p, p.s2), color: 'var(--series2)' }, { x: b2, y: S(b2, p, p.s2 * (1 - p.rho * p.rho)), color: 'var(--series1)' }]; },
      readout: p => { const fb = 1 / (2 * p.c), b1 = 1 / (1 + p.r * p.c * p.s2), v2 = p.s2 * (1 - p.rho * p.rho), b2 = 1 / (1 + p.r * p.c * v2);
        return [['Optimal slope, own output', fx(b1, 3), true], ['Optimal slope with RPE', fx(b2, 3), true], ['Agency cost / first best, own output', pct(1 - S(b1, p, p.s2) / fb, 1)], ['Agency cost / first best, with RPE', pct(1 - S(b2, p, v2) / fb, 1)]]; },
      tip: (p, x) => `β = <b>${x.toFixed(2)}</b><br>surplus ${S(x, p, p.s2).toFixed(3)} · with RPE ${S(x, p, p.s2 * (1 - p.rho * p.rho)).toFixed(3)}<br>effort ${(x / p.c).toFixed(3)}`
    });
  }


  /* @@0-5-4@@ */
  /* 0.5.4  Myerson's optimal reserve price in a second-price auction, values F(v) = v^a */
  {
    const rev = (r, n, a) => { let s = 0; const m = 400; for (let k = 0; k < m; k++) { const v = r + (1 - r) * (k + 0.5) / m, F = Math.pow(v, a), f = a * Math.pow(v, a - 1), phi = v - (1 - F) / f; s += phi * Math.pow(F, n - 1) * f * (1 - r) / m; } return n * s; };
    const ropt = a => { let lo = 1e-9, hi = 1; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2, phi = m - (1 - Math.pow(m, a)) / (a * Math.pow(m, a - 1)); if (phi < 0) lo = m; else hi = m; } return (lo + hi) / 2; };
    W['myerson-reserve'] = W.__line({
      title: 'Revenue and the reserve price in a second-price auction', prefix: 'my',
      sub: 'Bidders\' values are i.i.d. with $F(v)=v^a$ on [0, 1] ($a=1$ is uniform). Revenue $=n\\int_r^1\\varphi(v)F(v)^{n-1}f(v)\\,dv$ with virtual value $\\varphi(v)=v-(1-F)/f$; the optimal reserve solves $\\varphi(r^*)=0$.',
      legend: [['Expected revenue', 'var(--series1)'], ['Revenue without a reserve', 'var(--series2)', 1]],
      sliders: [{ id: 'my-n', key: 'n', label: 'Number of bidders n', min: 1, max: 10, step: 1, value: 3, fmt: v => v.toFixed(0) },
                { id: 'my-a', key: 'a', label: 'Shape a of F(v) = vᵃ', min: 0.3, max: 4, step: 0.1, value: 1, fmt: v => v.toFixed(1) },
                { id: 'my-r', key: 'r', label: 'Reserve price r (marker)', min: 0, max: 0.95, step: 0.01, value: 0.5, fmt: v => v.toFixed(2) }],
      x: () => [0, 0.95], xl: 'Reserve price r', yl: 'Expected revenue', xf: v => v.toFixed(1), yf: v => v.toFixed(2), zero: true,
      series: p => { const n = Math.round(p.n), a = [], r0 = rev(0, n, p.a); for (let i = 0; i <= 95; i++) { const r = i / 100; a.push([r, rev(r, n, p.a)]); }
        return [{ pts: [[0, r0], [0.95, r0]], color: 'var(--series2)', dash: '5 4', width: 1.5 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const n = Math.round(p.n), ro = ropt(p.a); return [{ x: ro, y: rev(ro, n, p.a), color: 'var(--series1)', label: 'r*' }, { x: p.r, y: rev(p.r, n, p.a), color: 'var(--series2)' }]; },
      readout: p => { const n = Math.round(p.n), ro = ropt(p.a); return [['Optimal reserve r*', fx(ro, 3), true], ['Revenue at r* (no reserve)', `${fx(rev(ro, n, p.a), 4)} (${fx(rev(0, n, p.a), 4)})`, true], ['Probability of no sale at r*', pct(Math.pow(ro, p.a * n), 1)], ['Revenue at the marker', fx(rev(p.r, n, p.a), 4)]]; },
      tip: (p, x) => `r = <b>${x.toFixed(2)}</b><br>revenue ${rev(x, Math.round(p.n), p.a).toFixed(4)}`
    });
  }


  /* @@0-5-5@@ */
  /* 0.5.5  Property rights: surplus under alternative ownership structures */
  {
    const g = s => (1 + s) - 0.25 * (1 + s) * (1 + s);
    const share = (w, sB, sS) => w * g(sB) + (1 - w) * g(sS);       // w = aB^2 / (aB^2 + aS^2)
    W['ownership'] = W.__line({
      title: 'Who should own the assets? Surplus under alternative ownership structures', prefix: 'ow',
      sub: 'Each party invests $\\frac12a_k(1+s_k)$, where $s_k$ is the share of its investment protected by its outside option: θ if it owns all assets, φ if it owns only its own, 0 if it owns none. Surplus relative to the first best.',
      legend: [['Buyer owns all assets', 'var(--series1)'], ['Seller owns all assets', 'var(--series2)'], ['Separate ownership', 'var(--series3)']],
      sliders: [{ id: 'ow-t', key: 't', label: 'Protection with all assets θ', min: 0, max: 1, step: 0.05, value: 0.8, fmt: v => v.toFixed(2) },
                { id: 'ow-p', key: 'p', label: 'Protection with own asset only φ', min: 0, max: 1, step: 0.05, value: 0.3, fmt: v => v.toFixed(2) },
                { id: 'ow-w', key: 'w', label: 'Importance of buyer\'s investment (marker)', min: 0, max: 1, step: 0.01, value: 0.5, fmt: v => v.toFixed(2) }],
      x: () => [0, 1], xl: 'Importance of the buyer\'s investment, a_B²/(a_B² + a_S²)', yl: 'Surplus / first best', xf: v => v.toFixed(1), yf: v => v.toFixed(2), ylim: () => [0.7, 1.01],
      series: p => { const ph = Math.min(p.p, p.t), A = [], B = [], C = []; for (let i = 0; i <= 100; i++) { const w = i / 100; A.push([w, share(w, p.t, 0)]); B.push([w, share(w, 0, p.t)]); C.push([w, share(w, ph, ph)]); }
        return [{ pts: B, color: 'var(--series2)', width: 2 }, { pts: C, color: 'var(--series3)', width: 2 }, { pts: A, color: 'var(--series1)', width: 2 }]; },
      marks: p => { const ph = Math.min(p.p, p.t), v = [share(p.w, p.t, 0), share(p.w, 0, p.t), share(p.w, ph, ph)], k = v.indexOf(Math.max(...v)); return [{ x: p.w, y: v[k], color: ['var(--series1)', 'var(--series2)', 'var(--series3)'][k] }]; },
      readout: p => { const ph = Math.min(p.p, p.t), v = [share(p.w, p.t, 0), share(p.w, 0, p.t), share(p.w, ph, ph)], names = ['buyer ownership', 'seller ownership', 'separate ownership'], k = v.indexOf(Math.max(...v));
        return [['Best structure at the marker', names[k], true], ['Surplus / first best', pct(v[k], 1), true], ['Buyer · seller · separate', v.map(x => pct(x, 1)).join(' · ')]]; },
      tip: (p, x) => { const ph = Math.min(p.p, p.t); return `importance <b>${x.toFixed(2)}</b><br>buyer ${pct(share(x, p.t, 0), 1)} · seller ${pct(share(x, 0, p.t), 1)} · separate ${pct(share(x, ph, ph), 1)}`; }
    });
  }


  /* @@0-5-6@@ */
  /* 0.5.6  Global game: equilibrium thresholds as crossings */
  {
    const ppf = p => { let lo = -9, hi = 9; for (let i = 0; i < 70; i++) { const m = (lo + hi) / 2; if (W.__normal.Phi(m) < p) lo = m; else hi = m; } return (lo + hi) / 2; };
    const lhs = (t, p) => p.a / Math.sqrt(p.b) * (t - p.y) - ppf(t);
    const rhs = p => ppf(p.c) * Math.sqrt((p.a + p.b) / p.b);
    const roots = p => { const out = [], R = rhs(p); let prev = null; for (let i = 1; i < 2000; i++) { const t = i / 2000, v = lhs(t, p) - R; if (prev !== null && Math.sign(v) !== Math.sign(prev[1])) out.push((prev[0] + t) / 2); prev = [t, v]; } return out; };
    W['global-game'] = W.__line({
      title: 'Equilibria of a global game of regime change', prefix: 'gg',
      sub: 'Left side of the equilibrium condition, $\\frac{\\alpha}{\\sqrt\\beta}(\\theta^*-y)-\\Phi^{-1}(\\theta^*)$, against its constant right side, $\\sqrt{(\\alpha+\\beta)/\\beta}\\,\\Phi^{-1}(c)$. Each crossing is a threshold equilibrium; uniqueness holds when $\\alpha/\\sqrt\\beta\\le\\sqrt{2\\pi}$.',
      legend: [['Left side', 'var(--series1)'], ['Right side', 'var(--series2)', 1]],
      sliders: [{ id: 'gg-a', key: 'a', label: 'Public precision α', min: 0.1, max: 10, step: 0.1, value: 1, fmt: v => v.toFixed(1) },
                { id: 'gg-b', key: 'b', label: 'Private precision β', min: 0.25, max: 400, step: 0.25, value: 100, fmt: v => v.toFixed(2) },
                { id: 'gg-y', key: 'y', label: 'Public signal (prior mean) y', min: 0, max: 1, step: 0.01, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'gg-c', key: 'c', label: 'Cost of attacking c', min: 0.05, max: 0.95, step: 0.01, value: 0.5, fmt: v => v.toFixed(2) }],
      x: () => [0, 1], xl: 'Candidate threshold θ*', yl: 'Value', xf: v => v.toFixed(1), yf: v => v.toFixed(1), ylim: () => [-4, 4],
      series: p => { const a = []; for (let i = 1; i < 400; i++) { const t = i / 400; a.push([t, lhs(t, p)]); } const R = rhs(p);
        return [{ pts: [[0, R], [1, R]], color: 'var(--series2)', dash: '5 4', width: 1.5 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => roots(p).map(t => ({ x: t, y: rhs(p), color: 'var(--series1)' })),
      readout: p => { const r = roots(p), k = p.a / Math.sqrt(p.b); return [['Equilibrium thresholds θ*', r.length ? r.map(t => t.toFixed(3)).join(', ') : 'none in (0, 1)', true], ['α/√β (uniqueness needs ≤ 2.507)', fx(k, 3), true], ['Limit as private noise vanishes, 1 − c', fx(1 - p.c, 3)]]; },
      tip: (p, x) => `θ* = <b>${x.toFixed(3)}</b><br>left ${lhs(x, p).toFixed(3)} · right ${rhs(p).toFixed(3)}`
    });
  }

  /* @@0-5-7@@ */
  /* 0.5.7  Bayesian persuasion: stress-test disclosure by concavification */
  {
    const vhat = (m, p) => m <= p.tau ? 1 - p.lam * m : 0;
    const cav = p => { const pts = []; for (let i = 0; i <= 1000; i++) { const m = i / 1000; pts.push([m, vhat(m, p)]); }
      const h = []; for (const q of pts) { while (h.length >= 2 && (h[h.length - 1][0] - h[h.length - 2][0]) * (q[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (q[0] - h[h.length - 2][0]) >= 0) h.pop(); h.push(q); }
      return h; };
    const at = (h, x) => { for (let i = 1; i < h.length; i++) if (x <= h[i][0]) return h[i - 1][1] + (h[i][1] - h[i - 1][1]) * (x - h[i - 1][0]) / (h[i][0] - h[i - 1][0]); return h[h.length - 1][1]; };
    W['persuasion'] = W.__line({
      title: 'Optimal stress-test disclosure as the concave closure of the regulator\'s payoff', prefix: 'bp',
      sub: 'Investors roll over a bank if the posterior probability that it is weak is at most τ; the regulator then earns $1-\\lambda\\mu$, and 0 after a run. The best disclosure policy earns the concave closure (dashed) at the prior.',
      legend: [['Payoff given investors\' belief', 'var(--series1)'], ['Concave closure', 'var(--series2)', 1]],
      sliders: [{ id: 'bp-t', key: 'tau', label: 'Run threshold τ', min: 0.05, max: 0.6, step: 0.01, value: 0.2, fmt: v => v.toFixed(2) },
                { id: 'bp-l', key: 'lam', label: 'Cost of keeping weak banks alive λ', min: 0, max: 3, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'bp-p', key: 'p', label: 'Prior probability the bank is weak', min: 0.01, max: 0.99, step: 0.01, value: 0.4, fmt: v => v.toFixed(2) }],
      x: () => [0, 1], xl: 'Investors\' posterior that the bank is weak, μ', yl: 'Regulator\'s payoff', xf: v => v.toFixed(1), yf: v => v.toFixed(1), ylim: () => [-0.05, 1.05],
      series: p => { const a = []; for (let i = 0; i <= 500; i++) { const m = i / 500; a.push([m, vhat(m, p)]); if (Math.abs(m - p.tau) < 1e-9 || (m > p.tau && a.length && a[a.length - 2][0] <= p.tau)) {} }
        const seg = [a.filter(q => q[0] <= p.tau), a.filter(q => q[0] > p.tau)];
        return [{ pts: cav(p), color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: seg[0], color: 'var(--series1)', width: 2.5 }, { pts: seg[1], color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const h = cav(p); return [{ x: p.p, y: at(h, p.p), color: 'var(--series2)', label: 'optimal' }, { x: p.p, y: vhat(p.p, p), color: 'var(--series1)', label: 'no info' }]; },
      readout: p => { const h = cav(p), V = at(h, p.p), full = 1 - p.p, pool = p.p > p.tau ? (1 - p.p) / (1 - p.tau) * (1 - p.lam * p.tau) : vhat(p.p, p);
        const policy = p.p <= p.tau ? 'none needed' : (pool >= full ? 'pool to threshold' : 'full disclosure');
        return [['Optimal policy', policy, true], ['Value with optimal disclosure', fx(V, 3), true], ['Full disclosure', fx(full, 3)], ['No information', fx(vhat(p.p, p), 3)], ['No-run probability, pooling', p.p > p.tau ? pct((1 - p.p) / (1 - p.tau), 1) : '100%']]; },
      tip: (p, x) => `μ = <b>${x.toFixed(2)}</b><br>payoff ${vhat(x, p).toFixed(3)} · closure ${at(cav(p), x).toFixed(3)}`
    });
  }


  /* @@IV-1-2@@ */
  /* IV.1.2  The risk-free rate puzzle: riskless rate against risk aversion */
  {
    const rp = (g, p) => -Math.log(p.b) + g * p.mu - 0.5 * g * g * p.s * p.s;
    const rez = (g, p) => -Math.log(p.b) + p.mu / p.psi - 0.5 * p.s * p.s * (g * (1 + 1 / p.psi) - 1 / p.psi);
    W['rf-puzzle'] = W.__line({
      title: 'The riskless rate implied by power and Epstein–Zin utility', prefix: 'rf',
      sub: 'i.i.d. lognormal consumption growth. Power utility: $r_f=-\\ln\\beta+\\gamma\\mu-\\tfrac12\\gamma^2\\sigma^2$. Epstein–Zin: $r_f=-\\ln\\beta+\\mu/\\psi-\\tfrac12\\sigma^2(\\gamma(1+1/\\psi)-1/\\psi)$. Dashed line: the historical average of about 1%.',
      legend: [['Power utility', 'var(--series2)'], ['Epstein–Zin utility', 'var(--series1)'], ['Historical average', 'var(--ink2)', 1]],
      sliders: [{ id: 'rf-b', key: 'b', label: 'Discount factor β', min: 0.9, max: 1.0, step: 0.001, value: 0.99, fmt: v => v.toFixed(3) },
                { id: 'rf-m', key: 'mu', label: 'Mean consumption growth μ', min: 0, max: 0.04, step: 0.001, value: 0.018, fmt: v => pct(v, 1) },
                { id: 'rf-s', key: 's', label: 'Consumption volatility σ', min: 0.005, max: 0.08, step: 0.001, value: 0.036, fmt: v => pct(v, 1) },
                { id: 'rf-p', key: 'psi', label: 'Elasticity of substitution ψ (Epstein–Zin)', min: 0.1, max: 3, step: 0.05, value: 1.5, fmt: v => v.toFixed(2) },
                { id: 'rf-g', key: 'g', label: 'Risk aversion γ (marker)', min: 0.5, max: 30, step: 0.5, value: 10, fmt: v => v.toFixed(1) }],
      x: () => [0.5, 30], xl: 'Relative risk aversion γ', yl: 'Riskless rate (%)', xf: v => v.toFixed(0), yf: v => (100 * v).toFixed(0), ylim: () => [-0.05, 0.2],
      series: p => { const a = [], b = []; for (let i = 0; i <= 200; i++) { const g = 0.5 + 29.5 * i / 200; a.push([g, rp(g, p)]); b.push([g, rez(g, p)]); }
        return [{ pts: [[0.5, 0.01], [30, 0.01]], color: 'var(--ink2)', dash: '4 4', width: 1 }, { pts: a, color: 'var(--series2)', width: 2 }, { pts: b, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.g, y: rp(p.g, p), color: 'var(--series2)' }, { x: p.g, y: rez(p.g, p), color: 'var(--series1)' }],
      readout: p => [['Riskless rate, power utility', pct(rp(p.g, p), 2), true], ['Riskless rate, Epstein–Zin', pct(rez(p.g, p), 2), true], ['β needed for 1% under power utility', fx(Math.exp(p.g * p.mu - 0.5 * p.g * p.g * p.s * p.s - 0.01), 3)]],
      tip: (p, x) => `γ = <b>${x.toFixed(1)}</b><br>power ${pct(rp(x, p), 2)} · Epstein–Zin ${pct(rez(x, p), 2)}`
    });
  }


  /* @@IV-1-3@@ */
  /* IV.1.3  Excess volatility: realized bound versus the dividend-forecast bound */
  {
    const rho = 0.96;
    const calc = (s, p) => { const k = 1 - rho * p.phi, Vg = (1 - s) * p.sdp * p.sdp * k * k, se2 = Math.max(p.sdd * p.sdd - Vg, 1e-8);
      const vps = Vg * (1 + rho * p.phi) / ((1 - rho * rho) * k) + se2 / (1 - rho * rho);
      return { r1: p.sdp * p.sdp / vps, r2: 1 / Math.max(1 - s, 1e-9), ok: p.sdd * p.sdd >= Vg }; };
    W['excess-vol'] = W.__line({
      title: 'Two variance bounds for the price–dividend ratio', prefix: 'xv',
      sub: 'Present-value economy with expected dividend growth and expected returns, both AR(1) with persistence φ; a share $s$ of the variance of $pd$ comes from expected returns. Ratios above one (dashed) violate the bound.',
      legend: [['var(pd) / var(ex post rational pd*)', 'var(--series2)'], ['var(pd) / var(dividend-forecast component)', 'var(--series1)'], ['Bound', 'var(--ink2)', 1]],
      sliders: [{ id: 'xv-p', key: 'sdp', label: 'Std. dev. of log price–dividend ratio', min: 0.1, max: 0.6, step: 0.01, value: 0.42, fmt: v => v.toFixed(2) },
                { id: 'xv-d', key: 'sdd', label: 'Std. dev. of dividend growth', min: 0.02, max: 0.2, step: 0.005, value: 0.12, fmt: v => v.toFixed(3) },
                { id: 'xv-f', key: 'phi', label: 'Persistence of expectations φ', min: 0.5, max: 0.98, step: 0.01, value: 0.94, fmt: v => v.toFixed(2) },
                { id: 'xv-s', key: 's', label: 'Share due to expected returns s (marker)', min: 0, max: 0.95, step: 0.01, value: 0.9, fmt: v => v.toFixed(2) }],
      x: () => [0, 0.95], xl: 'Share of price–dividend variance due to expected returns, s', yl: 'Variance ratio', xf: v => v.toFixed(1), yf: v => v.toFixed(0), ylim: () => [0, 6],
      series: p => { const a = [], b = []; for (let i = 0; i <= 95; i++) { const s = i / 100, o = calc(s, p); a.push([s, o.r1]); b.push([s, Math.min(o.r2, 50)]); }
        return [{ pts: [[0, 1], [0.95, 1]], color: 'var(--ink2)', dash: '4 4', width: 1 }, { pts: a, color: 'var(--series2)', width: 2 }, { pts: b, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const o = calc(p.s, p); return [{ x: p.s, y: o.r1, color: 'var(--series2)' }, { x: p.s, y: Math.min(o.r2, 6), color: 'var(--series1)' }]; },
      readout: p => { const o = calc(p.s, p); return [['Realized bound ratio', fx(o.r1, 2) + (o.r1 > 1 ? ' (violated)' : ' (satisfied)'), true], ['Dividend-forecast bound ratio', fx(o.r2, 2) + (o.r2 > 1.0001 ? ' (violated)' : ''), true], ['Parameters consistent', o.ok ? 'yes' : 'no: dividend growth too smooth for this s']]; },
      tip: (p, x) => { const o = calc(x, p); return `s = <b>${x.toFixed(2)}</b><br>realized ${o.r1.toFixed(2)} · forecast ${o.r2.toFixed(2)}`; }
    });
  }

  /* @@IV-1-4@@ */
  /* IV.1.4  Long-horizon return predictability implied by the VAR */
  {
    const lhSim = (br, phi, cdd) => {
      const rho = 0.9638, T = 200000, sd = 0.14, sdp = 0.153; let s = 31337;
      const u = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
      const n = () => Math.sqrt(-2 * Math.log(u() + 1e-300)) * Math.cos(2 * Math.PI * u());
      const dp = new Float64Array(T + 1), r = new Float64Array(T + 1); dp[0] = sdp / Math.sqrt(1 - phi * phi) * n();
      for (let t = 0; t < T; t++) { const z1 = n(), z2 = n(), ed = sd * z1, edp = sdp * (cdd * z1 + Math.sqrt(1 - cdd * cdd) * z2); dp[t + 1] = phi * dp[t] + edp; r[t + 1] = br * dp[t] + ed - rho * edp; }
      const out = []; let mx = 0; for (let t = 0; t < T; t++) mx += dp[t] / T;
      for (let h = 1; h <= 15; h++) { let sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0, m = 0, cum = 0;
        for (let j = 1; j <= h; j++) cum += r[j];
        for (let t = 0; t + h <= T; t++) { if (t > 0) cum += r[t + h] - r[t]; const x = dp[t]; sx += x; sy += cum; sxx += x * x; sxy += x * cum; syy += cum * cum; m++; }
        const cxy = sxy / m - sx * sy / m / m, vx = sxx / m - (sx / m) ** 2, vy = syy / m - (sy / m) ** 2; out.push([h, cxy / vx, cxy * cxy / (vx * vy)]); }
      return out; };
    let cache = { key: '', o: null };
    const get = p => { const key = [p.br, p.phi, p.c].join(); if (cache.key !== key) cache = { key, o: lhSim(p.br, p.phi, p.c) }; return cache.o; };
    W['lh-predict'] = W.__line({
      title: 'Long-horizon return regressions on the dividend yield', prefix: 'lh',
      sub: 'Simulated VAR (200,000 years): $dp_{t+1}=\\phi\\,dp_t+\\varepsilon^{dp}$, $r_{t+1}=b_r dp_t+\\varepsilon^d-\\rho\\varepsilon^{dp}$, shock volatilities 0.14 and 0.153. Regressions of $h$-year cumulative log returns on $dp_t$.',
      legend: [['Coefficient', 'var(--series1)'], ['R²', 'var(--series2)']],
      sliders: [{ id: 'lh-b', key: 'br', label: 'One-year coefficient b_r', min: 0, max: 0.25, step: 0.001, value: 0.097, fmt: v => v.toFixed(3) },
                { id: 'lh-f', key: 'phi', label: 'Persistence of the dividend yield φ', min: 0.5, max: 0.99, step: 0.001, value: 0.941, fmt: v => v.toFixed(3) },
                { id: 'lh-c', key: 'c', label: 'Correlation of dividend and yield shocks', min: -0.5, max: 0.5, step: 0.025, value: 0.075, fmt: v => v.toFixed(3) },
                { id: 'lh-h', key: 'h', label: 'Horizon h (marker)', min: 1, max: 15, step: 1, value: 10, fmt: v => v.toFixed(0) }],
      x: () => [1, 15], xl: 'Horizon h (years)', yl: 'Coefficient / R²', xf: v => v.toFixed(0), yf: v => v.toFixed(1), zero: true,
      series: p => { const o = get(p); return [{ pts: o.map(q => [q[0], q[2]]), color: 'var(--series2)', width: 2 }, { pts: o.map(q => [q[0], q[1]]), color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const q = get(p)[Math.round(p.h) - 1]; return [{ x: q[0], y: q[1], color: 'var(--series1)' }, { x: q[0], y: q[2], color: 'var(--series2)' }]; },
      readout: p => { const q = get(p)[Math.round(p.h) - 1], rho = 0.9638; return [['Coefficient at h', fx(q[1], 3), true], ['R² at h', pct(q[2], 1), true], ['Implied b_d = b_r − (1 − ρφ)', fx(p.br - (1 - rho * p.phi), 3)], ['Long-run coefficient b_r / (1 − ρφ)', fx(p.br / (1 - rho * p.phi), 2)]]; },
      tip: (p, x) => { const q = get(p)[Math.max(0, Math.min(14, Math.round(x) - 1))]; return `h = <b>${q[0]}</b> years<br>coefficient ${q[1].toFixed(3)} · R² ${pct(q[2], 1)}`; }
    });
  }

  /* @@IV-1-5@@ */
  /* IV.1.5  Risk aversion implied by the lognormal Euler equation */
  {
    const gam = (c, p) => (p.ep + 0.5 * p.sr * p.sr) / (c * p.sr * p.sc);
    const bet = (g, p) => Math.exp(g * 0.018 - 0.5 * g * g * p.sc * p.sc - 0.01);
    W['euler-gamma'] = W.__line({
      title: 'Risk aversion needed to match the equity premium, and the discount factor it then requires', prefix: 'eg2',
      sub: 'Lognormal Euler equation: $\\gamma=(\\mathbb E[r-r_f]+\\tfrac12\\sigma_r^2)/\\operatorname{cov}(r,\\Delta c)$. The discount factor matches a 1% riskless rate given $\\gamma$, with mean consumption growth 1.8%.',
      legend: [['Implied risk aversion γ', 'var(--series1)']],
      sliders: [{ id: 'eg2-e', key: 'ep', label: 'Equity premium', min: 0.01, max: 0.1, step: 0.0025, value: 0.06, fmt: v => pct(v, 2) },
                { id: 'eg2-r', key: 'sr', label: 'Return volatility', min: 0.05, max: 0.3, step: 0.005, value: 0.17, fmt: v => pct(v, 1) },
                { id: 'eg2-c', key: 'sc', label: 'Consumption volatility', min: 0.005, max: 0.06, step: 0.001, value: 0.036, fmt: v => pct(v, 1) },
                { id: 'eg2-k', key: 'k', label: 'Correlation of returns with consumption (marker)', min: 0.1, max: 1, step: 0.01, value: 0.4, fmt: v => v.toFixed(2) }],
      x: () => [0.1, 1], xl: 'Correlation between stock returns and consumption growth', yl: 'Risk aversion γ', xf: v => v.toFixed(1), yf: v => v.toFixed(0), ylim: p => [0, Math.min(150, 1.1 * gam(0.1, p))],
      series: p => { const a = []; for (let i = 0; i <= 90; i++) { const c = 0.1 + i / 100; a.push([c, gam(c, p)]); } return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: [[p.k, 0], [p.k, gam(p.k, p)]], color: 'var(--ink2)', dash: '3 3', width: 1 }]; },
      marks: p => [{ x: p.k, y: gam(p.k, p), color: 'var(--series1)' }, { x: 1, y: gam(1, p), color: 'var(--ink2)', label: 'corr = 1' }],
      readout: p => { const g = gam(p.k, p); return [['Implied risk aversion γ', fx(g, 1), true], ['Discount factor for a 1% riskless rate', fx(bet(g, p), 3), true], ['Substitution term γμ', pct(g * 0.018, 1)], ['Precautionary term ½γ²σ²', pct(0.5 * g * g * p.sc * p.sc, 1)]]; },
      tip: (p, x) => { const g = gam(x, p); return `corr <b>${x.toFixed(2)}</b><br>γ = ${g.toFixed(1)} · β = ${bet(g, p).toFixed(3)}`; }
    });
  }


  /* @@IV-2-1@@ */
  /* IV.2.1  External habit: conditional Sharpe ratio and local risk aversion against the surplus ratio */
  {
    const par = p => { const sm = p.s / Math.sqrt(12), ph = Math.pow(p.phi, 1 / 12), Sb = sm * Math.sqrt(p.g / (1 - ph)), sb = Math.log(Sb), smax = sb + 0.5 * (1 - Sb * Sb); return { sm, ph, Sb, sb, smax, Smax: Math.exp(smax) }; };
    const sharpe = (S, p) => { const q = par(p), s = Math.log(S); if (s > q.smax) return p.g * q.sm * Math.sqrt(12); const lam = Math.sqrt(1 - 2 * (s - q.sb)) / q.Sb - 1; return p.g * q.sm * (1 + lam) * Math.sqrt(12); };
    W['habit-sharpe'] = W.__line({
      title: 'Countercyclical price of risk in the external habit model', prefix: 'hb',
      sub: 'Maximum conditional Sharpe ratio $\\gamma\\sigma(1+\\lambda(s))$, annualized from the monthly model, as a function of the surplus consumption ratio $S$. Local risk aversion is $\\gamma/S$. Markers: steady state $\\bar S$ and maximum $S_{\\max}$.',
      legend: [['Maximum Sharpe ratio (annual)', 'var(--series1)']],
      sliders: [{ id: 'hb-g', key: 'g', label: 'Utility curvature γ', min: 0.5, max: 5, step: 0.1, value: 2, fmt: v => v.toFixed(1) },
                { id: 'hb-s', key: 's', label: 'Consumption volatility σ (annual)', min: 0.005, max: 0.04, step: 0.001, value: 0.015, fmt: v => pct(v, 1) },
                { id: 'hb-f', key: 'phi', label: 'Persistence φ (annual)', min: 0.5, max: 0.98, step: 0.01, value: 0.87, fmt: v => v.toFixed(2) },
                { id: 'hb-x', key: 'S', label: 'Surplus ratio S (marker)', min: 0.002, max: 0.2, step: 0.001, value: 0.01, fmt: v => v.toFixed(3) }],
      x: p => [0, Math.max(0.1, 1.1 * par(p).Smax)], xl: 'Surplus consumption ratio S', yl: 'Sharpe ratio', xf: v => v.toFixed(2), yf: v => v.toFixed(1), ylim: () => [0, 2.5],
      series: p => { const q = par(p), top = Math.max(0.1, 1.1 * q.Smax), a = []; for (let i = 1; i <= 300; i++) { const S = top * i / 300; a.push([S, Math.min(sharpe(S, p), 2.5)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: [[q.Sb, 0], [q.Sb, 2.5]], color: 'var(--ink2)', dash: '3 3', width: 1 }, { pts: [[q.Smax, 0], [q.Smax, 2.5]], color: 'var(--ink2)', dash: '1 3', width: 1 }]; },
      marks: p => { const q = par(p); return [{ x: q.Sb, y: sharpe(q.Sb, p), color: 'var(--series2)', label: 'S̄' }, { x: p.S, y: Math.min(sharpe(p.S, p), 2.5), color: 'var(--series1)' }]; },
      readout: p => { const q = par(p); return [['Steady-state surplus S̄ (max S)', `${fx(q.Sb, 4)} (${fx(q.Smax, 4)})`], ['Sharpe ratio at S̄', fx(sharpe(q.Sb, p), 3), true], ['Sharpe ratio at the marker', fx(sharpe(p.S, p), 3), true], ['Local risk aversion γ/S at the marker', fx(p.g / p.S, 0)]]; },
      tip: (p, x) => `S = <b>${x.toFixed(3)}</b><br>Sharpe ${sharpe(x, p).toFixed(3)} · risk aversion ${(p.g / x).toFixed(0)}`
    });
  }


  /* @@IV-2-2@@ */
  /* IV.2.2  Long-run risks: log equity premium and riskless rate against the EIS (constant volatility) */
  {
    const lrr = (gam, psi, rho, phi) => {
      if (Math.abs(psi - 1) < 1e-4) psi = 1.0001;
      const d = 0.998, mu = 0.0015, phie = 0.044, s2 = 0.0078 * 0.0078, phid = 4.5, th = (1 - gam) / (1 - 1 / psi);
      let za = 5, k1 = 0, k0 = 0, A1 = 0;
      for (let i = 0; i < 2000; i++) {
        k1 = Math.exp(za) / (1 + Math.exp(za)); k0 = Math.log(1 + Math.exp(za)) - k1 * za; A1 = (1 - 1 / psi) / (1 - k1 * rho);
        const zn = -(Math.log(d) + k0 + (1 - 1 / psi) * mu + 0.5 * th * ((1 - 1 / psi) ** 2 + (k1 * A1 * phie) ** 2) * s2) / (k1 - 1);
        if (!isFinite(zn) || zn > 12) return null; if (Math.abs(zn - za) < 1e-12) { za = zn; break; } za = zn;
      }
      const le = (1 - th) * k1 * A1 * phie, Em = th * Math.log(d) - th / psi * mu + (th - 1) * (k0 + (k1 - 1) * za + mu);
      const rf = -Em - 0.5 * (gam * gam + le * le) * s2;
      let zm = 3, bme = 0, A1m = 0;
      for (let i = 0; i < 6000; i++) {
        const k1m = Math.exp(zm) / (1 + Math.exp(zm)), k0m = Math.log(1 + Math.exp(zm)) - k1m * zm;
        A1m = (phi - 1 / psi) / (1 - k1m * rho); bme = k1m * A1m * phie;
        const H = gam * gam + (bme - le) ** 2 + phid * phid, zn = zm + (Em + k0m + (k1m - 1) * zm + mu + 0.5 * H * s2) / (1 - k1m);
        if (!isFinite(zn) || zn > 9) return null; if (Math.abs(zn - zm) < 1e-12) { zm = zn; break; } zm = zn;
      }
      const v = (bme * bme + phid * phid) * s2;
      return { ep: 12 * (bme * le * s2 - 0.5 * v), rf: 12 * rf, pd: Math.exp(zm) / 12, sdpd: Math.abs(A1m) * phie * Math.sqrt(s2 / (1 - rho * rho)) };
    };
    W['lrr-psi'] = W.__line({
      title: 'Long-run risks: the role of the elasticity of intertemporal substitution', prefix: 'lr',
      sub: 'Annual log equity premium and average riskless rate in the constant-volatility Bansal–Yaron model, solved in closed form with endogenous log-linearization constants. Other parameters as in Bansal and Yaron (2004).',
      legend: [['Log equity premium', 'var(--series1)'], ['Riskless rate', 'var(--series2)', '5 4']],
      sliders: [{ id: 'lr-g', key: 'g', label: 'Risk aversion γ', min: 2, max: 15, step: 0.5, value: 10, fmt: v => v.toFixed(1) },
                { id: 'lr-r', key: 'rho', label: 'Persistence of expected growth ρ', min: 0, max: 0.99, step: 0.001, value: 0.979, fmt: v => v.toFixed(3) },
                { id: 'lr-f', key: 'phi', label: 'Dividend leverage φ', min: 1, max: 5, step: 0.1, value: 3, fmt: v => v.toFixed(1) },
                { id: 'lr-p', key: 'psi', label: 'EIS ψ (marker)', min: 0.3, max: 3, step: 0.05, value: 1.5, fmt: v => v.toFixed(2) }],
      x: () => [0.3, 3], xl: 'Elasticity of intertemporal substitution ψ', yl: 'Percent per year', xf: v => v.toFixed(1), yf: v => (100 * v).toFixed(0), ylim: () => [-0.02, 0.1], zero: true,
      series: p => { const a = [], b = []; for (let i = 0; i <= 108; i++) { const ps = 0.3 + 2.7 * i / 108, r = lrr(p.g, ps, p.rho, p.phi); if (!r) continue;
          a.push([ps, clamp(r.ep, -0.02, 0.1)]); b.push([ps, clamp(r.rf, -0.02, 0.1)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }]; },
      marks: p => { const r = lrr(p.g, p.psi, p.rho, p.phi); return r ? [{ x: p.psi, y: clamp(r.ep, -0.02, 0.1), color: 'var(--series1)', label: 'premium' }, { x: p.psi, y: clamp(r.rf, -0.02, 0.1), color: 'var(--series2)', label: 'r_f' }] : []; },
      readout: p => { const r = lrr(p.g, p.psi, p.rho, p.phi); if (!r) return [['Solution', 'no finite price']];
        return [['Log equity premium', pct(r.ep, 2), true], ['Riskless rate', pct(r.rf, 2), true], ['Price–dividend ratio', fx(r.pd, 1)], ['sd of log P/D', fx(r.sdpd, 3)]]; },
      tip: (p, x) => { const r = lrr(p.g, x, p.rho, p.phi); return r ? `ψ = <b>${x.toFixed(2)}</b><br>premium ${pct(r.ep, 2)} · r<sub>f</sub> ${pct(r.rf, 2)}` : `ψ = ${x.toFixed(2)}: no finite price`; }
    });
  }


  /* @@IV-2-3@@ */
  /* IV.2.3  Rare disasters: the equity premium against risk aversion for power-law disaster sizes */
  {
    const z0 = 1.105, sig = 0.02;
    const Ez = (k, al) => al > k ? al * Math.pow(z0, k) / (al - k) : Infinity;
    const dm = (gam, p) => { const Eb = 1 - Ez(-1, p.al), ep1 = gam * sig * sig + p.p * (Ez(gam, p.al) - Ez(gam - 1, p.al) - Eb);
      const ep = gam * sig * sig + Math.log((1 - p.p * Eb) * (1 - p.p + p.p * Ez(gam, p.al)) / (1 - p.p + p.p * Ez(gam - 1, p.al)));
      const g = 0.02 - 0.5 * sig * sig - Math.log(1 - p.p * Eb), rf = 0.03 + gam * g - 0.5 * gam * gam * sig * sig - Math.log(1 - p.p + p.p * Ez(gam, p.al));
      return { Eb, ep1, ep, rf }; };
    W['disaster-ep'] = W.__line({
      title: 'Rare disasters: the premium explodes as risk aversion nears the tail exponent', prefix: 'rd',
      sub: 'Equity premium $\\gamma\\sigma^2 + p\\,\\E[b(z^\\gamma - 1)]$ (exact in continuous time) and its normal-times part $\\gamma\\sigma^2$, for power-law disaster sizes with $z_0 = 1.105$ and $\\sigma = 2\\%$. Defaults: Barro–Jin (2011) consumption estimates.',
      legend: [['Equity premium', 'var(--series1)'], ['Normal-times part γσ²', 'var(--series2)', '5 4']],
      sliders: [{ id: 'rd-a', key: 'al', label: 'Tail exponent α', min: 3.5, max: 10, step: 0.01, value: 6.27, fmt: v => v.toFixed(2) },
                { id: 'rd-p', key: 'p', label: 'Disaster probability p', min: 0.005, max: 0.08, step: 0.001, value: 0.038, fmt: v => pct(v, 1) },
                { id: 'rd-g', key: 'g', label: 'Risk aversion γ (marker)', min: 0.5, max: 8, step: 0.01, value: 3.97, fmt: v => v.toFixed(2) }],
      x: () => [0, 8], xl: 'Relative risk aversion γ', yl: 'Premium (%)', xf: v => v.toFixed(0), yf: v => (100 * v).toFixed(0), ylim: () => [0, 0.15],
      series: p => { const a = [], b = []; for (let i = 0; i <= 320; i++) { const gm = 8 * i / 320; b.push([gm, gm * sig * sig]); if (gm >= p.al - 1e-9) continue; a.push([gm, Math.min(dm(gm, p).ep1, 0.15)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: [[p.al, 0], [p.al, 0.15]], color: 'var(--ink2)', dash: '2 4', width: 1 }]; },
      marks: p => { const r = dm(p.g, p); return [{ x: p.g, y: Math.min(isFinite(r.ep1) ? r.ep1 : 0.15, 0.15), color: 'var(--series1)', label: 'premium' }, { x: p.g, y: p.g * sig * sig, color: 'var(--series2)' }]; },
      readout: p => { const r = dm(p.g, p); if (!isFinite(r.ep1)) return [['Premium', 'infinite: γ ≥ α', true], ['Mean disaster size', pct(r.Eb, 1)]];
        return [['Premium (continuous time)', pct(r.ep1, 2), true], ['Premium (exact, annual)', pct(r.ep, 2)], ['Riskless rate (ρ = 3%)', pct(r.rf, 2)], ['Mean disaster size', pct(r.Eb, 1)]]; },
      tip: (p, x) => { const r = dm(x, p); return `γ = <b>${x.toFixed(2)}</b><br>premium ${isFinite(r.ep1) ? pct(r.ep1, 2) : '∞'}`; }
    });
  }

  /* @@IV-2-4@@ */
  /* IV.2.4  Robustness: market price of risk against the detection error probability */
  {
    const N = W.__normal, inv = q => { let lo = -8, hi = 8; for (let i = 0; i < 80; i++) { const m = 0.5 * (lo + hi); if (N.Phi(m) < q) lo = m; else hi = m; } return 0.5 * (lo + hi); };
    const rob = (pr, p) => { const w = 2 * inv(1 - pr) / Math.sqrt(p.T); return { w, mpr: Math.sqrt(Math.exp((p.s + w) ** 2) - 1), grw: 1 + w / p.s, gts: 1 + w * (1 - 0.98 * 0.995) / (p.s * 0.005) }; };
    W['robust-dep'] = W.__line({
      title: 'Doubts or variability: the price of model uncertainty', prefix: 'rb',
      sub: 'Market price of risk $\\sqrt{e^{(\\sigma + |w|)^2} - 1}$ under multiplier preferences when the worst-case mean shift $|w|$ is set by the detection error probability $\\Phi(-|w|\\sqrt T/2)$; random-walk consumption, quarterly. Horizontal line: postwar Sharpe ratio 0.254.',
      legend: [['Market price of risk', 'var(--series1)'], ['Price of risk alone (σ)', 'var(--series2)', '5 4'], ['Sharpe ratio in data', 'var(--ink2)', '2 4']],
      sliders: [{ id: 'rb-t', key: 'T', label: 'Sample length T (quarters)', min: 40, max: 800, step: 5, value: 235, fmt: v => v.toFixed(0) },
                { id: 'rb-s', key: 's', label: 'Consumption volatility σ (quarterly)', min: 0.002, max: 0.015, step: 0.0005, value: 0.005, fmt: v => pct(v, 2) },
                { id: 'rb-p', key: 'pr', label: 'Detection error probability (marker)', min: 0.01, max: 0.45, step: 0.01, value: 0.1, fmt: v => pct(v, 0) }],
      x: () => [0.01, 0.45], xl: 'Detection error probability', yl: 'Market price of risk', xf: v => (100 * v).toFixed(0) + '%', yf: v => v.toFixed(2), ylim: () => [0, 0.5],
      series: p => { const a = [], b = []; for (let i = 0; i <= 176; i++) { const pr = 0.01 + 0.44 * i / 176; a.push([pr, Math.min(rob(pr, p).mpr, 0.5)]); b.push([pr, p.s]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: [[0.01, 0.254], [0.45, 0.254]], color: 'var(--ink2)', dash: '2 4', width: 1.2 }]; },
      marks: p => { const r = rob(p.pr, p); return [{ x: p.pr, y: Math.min(r.mpr, 0.5), color: 'var(--series1)', label: 'σ + |w|' }, { x: p.pr, y: p.s, color: 'var(--series2)' }]; },
      readout: p => { const r = rob(p.pr, p); return [['Worst-case shift |w|', fx(r.w, 3)], ['Market price of risk', fx(r.mpr, 3), true], ['Share of Sharpe', pct(r.mpr / 0.254, 0)], ['Implied γ (RW, trend)', `${fx(r.grw, 0)} (${fx(r.gts, 0)})`]]; },
      tip: (p, x) => { const r = rob(x, p); return `detection error <b>${(100 * x).toFixed(0)}%</b><br>price of risk ${r.mpr.toFixed(3)} · γ ${r.grw.toFixed(0)}`; }
    });
  }


  /* @@IV-2-5@@ */
  /* IV.2.5  Parameter learning: equity premium against years of data behind the posterior */
  {
    const lp = (t, p) => { const sig = p.s, s2 = isFinite(t) ? sig * sig / t : 0, S = Math.sqrt(sig * sig + s2), kick = s2 / S, B = p.b / (1 - p.b), Bd = (3 - 1) / (1 - 0.96);
      const lam = p.g * S + (p.g - 1) * B * kick, load = 0.96 * Bd * kick + 3 * S; return { lam, load, ep: lam * load }; };
    W['learn-premium'] = W.__line({
      title: 'Parameter learning as long-run risk', prefix: 'lp',
      sub: 'Equity premium $(\\kappa_1B_ds_t^2/S_t + \\phi S_t)\\Lambda_t$ with unit EIS, leverage $\\phi = 3$ and $\\kappa_1 = 0.96$, as the posterior on mean consumption growth is based on more years of data. Dashed: premium with the mean known.',
      legend: [['Premium with learning', 'var(--series1)'], ['Mean known', 'var(--series2)', '5 4']],
      sliders: [{ id: 'lp-g', key: 'g', label: 'Risk aversion γ', min: 1, max: 15, step: 0.5, value: 10, fmt: v => v.toFixed(1) },
                { id: 'lp-b', key: 'b', label: 'Time discount β', min: 0.9, max: 0.995, step: 0.001, value: 0.98, fmt: v => v.toFixed(3) },
                { id: 'lp-s', key: 's', label: 'Consumption volatility σ', min: 0.01, max: 0.04, step: 0.001, value: 0.02, fmt: v => pct(v, 1) },
                { id: 'lp-t', key: 't', label: 'Years of data (marker)', min: 10, max: 400, step: 1, value: 50, fmt: v => v.toFixed(0) }],
      x: () => [10, 400], xl: 'Years of data behind the posterior', yl: 'Equity premium (%)', xf: v => v.toFixed(0), yf: v => (100 * v).toFixed(0), ylim: p => [0, Math.max(0.04, Math.min(0.2, 1.15 * lp(10, p).ep))],
      series: p => { const a = [], top = Math.max(0.04, Math.min(0.2, 1.15 * lp(10, p).ep)); for (let i = 0; i <= 195; i++) { const t = 10 + 2 * i; a.push([t, Math.min(lp(t, p).ep, top)]); }
        const k = lp(Infinity, p).ep; return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: [[10, k], [400, k]], color: 'var(--series2)', dash: '5 4', width: 2 }]; },
      marks: p => [{ x: p.t, y: lp(p.t, p).ep, color: 'var(--series1)', label: 'premium' }, { x: p.t, y: lp(Infinity, p).ep, color: 'var(--series2)' }],
      readout: p => { const r = lp(p.t, p), k = lp(Infinity, p); return [['Premium with learning', pct(r.ep, 2), true], ['Premium, mean known', pct(k.ep, 2)], ['Price of risk Λ', fx(r.lam, 3)], ['Equity volatility', pct(r.load, 1)]]; },
      tip: (p, x) => { const r = lp(x, p); return `${x.toFixed(0)} years of data<br>premium ${pct(r.ep, 2)} · Λ ${r.lam.toFixed(3)}`; }
    });
  }


  /* @@IV-3-1@@ */
  /* IV.3.1  Constantinides–Duffie: dispersion of permanent shocks needed to reach a target Sharpe ratio */
  {
    const Phi = W.__normal.Phi, g = 0.02;
    const mom = (gam, s, p) => { const c = 0.5 * gam * (gam + 1), A = gam * p.sig + c * s, B = gam * p.sig, k = p.k;
      const m1 = Math.exp(-gam * g) * (Math.exp(c * s * k + 0.5 * A * A) * Phi(k + A) + Math.exp(0.5 * B * B) * (1 - Phi(k + B)));
      const m2 = Math.exp(-2 * gam * g) * (Math.exp(2 * c * s * k + 2 * A * A) * Phi(k + 2 * A) + Math.exp(2 * B * B) * (1 - Phi(k + 2 * B)));
      return { m1, hj: Math.sqrt(Math.max(m2 / (m1 * m1) - 1, 0)) }; };
    const need = (gam, p) => { if (gam * p.sig >= p.t) return { s: 0, ...mom(gam, 0, p) }; let lo = 0, hi = 2 / (gam * (gam + 1));
      for (let i = 0; i < 70; i++) { const m = 0.5 * (lo + hi); if (mom(gam, m, p).hj < p.t) lo = m; else hi = m; } const s = 0.5 * (lo + hi); return { s, ...mom(gam, s, p) }; };
    W['cd-dispersion'] = W.__line({
      title: 'Uninsurable risk: how much countercyclical dispersion is needed?', prefix: 'cd',
      sub: 'Cross-sectional standard deviation of permanent consumption shocks, $\\sqrt{y^2}$, in a good and a bad year (aggregate shock ±1 sd) that makes the Constantinides–Duffie SDF reach the target maximum Sharpe ratio; $y^2 = \\max(k s_v - s_v\\varepsilon, 0)$, $g = 2\\%$.',
      legend: [['Bad year', 'var(--series1)'], ['Good year', 'var(--series2)', '5 4']],
      sliders: [{ id: 'cd-t', key: 't', label: 'Target maximum Sharpe ratio', min: 0.15, max: 0.6, step: 0.01, value: 0.35, fmt: v => v.toFixed(2) },
                { id: 'cd-s', key: 'sig', label: 'Aggregate consumption volatility σ', min: 0.01, max: 0.04, step: 0.001, value: 0.02, fmt: v => pct(v, 1) },
                { id: 'cd-k', key: 'k', label: 'Mean variance / its sd (k)', min: 1.5, max: 4, step: 0.1, value: 2, fmt: v => v.toFixed(1) },
                { id: 'cd-g', key: 'g', label: 'Risk aversion γ (marker)', min: 1, max: 12, step: 0.1, value: 5, fmt: v => v.toFixed(1) }],
      x: () => [1, 12], xl: 'Relative risk aversion γ', yl: 'Cross-sectional sd', xf: v => v.toFixed(0), yf: v => v.toFixed(1), ylim: () => [0, 1],
      series: p => { const a = [], b = []; for (let i = 0; i <= 110; i++) { const gm = 1 + 11 * i / 110, r = need(gm, p); a.push([gm, Math.min(Math.sqrt((p.k + 1) * r.s), 1)]); b.push([gm, Math.min(Math.sqrt((p.k - 1) * r.s), 1)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }]; },
      marks: p => { const r = need(p.g, p); return [{ x: p.g, y: Math.min(Math.sqrt((p.k + 1) * r.s), 1), color: 'var(--series1)', label: 'bad' }, { x: p.g, y: Math.min(Math.sqrt((p.k - 1) * r.s), 1), color: 'var(--series2)', label: 'good' }]; },
      readout: p => { const r = need(p.g, p); return [['Sd in bad (good) year', `${fx(Math.sqrt((p.k + 1) * r.s), 3)} (${fx(Math.sqrt((p.k - 1) * r.s), 3)})`, true], ['Mean variance', fx(p.k * r.s, 4)], ['β for r_f = 1%', fx(Math.exp(-0.01) / r.m1, 3), true]]; },
      tip: (p, x) => { const r = need(x, p); return `γ = <b>${x.toFixed(1)}</b><br>bad ${Math.sqrt((p.k + 1) * r.s).toFixed(3)} · good ${Math.sqrt((p.k - 1) * r.s).toFixed(3)}`; }
    });
  }


  /* @@IV-3-2@@ */
  /* IV.3.2  Limited participation: price of risk against the stockholder consumption share */
  {
    const k = (w, p) => p.g * p.s / w, r = (w, p) => 0.01 + p.g * p.mu - 0.5 * p.g * (p.g + 1) * p.s * p.s / w;
    const rRA = (w, p) => { const G = p.g / w; return 0.01 + G * p.mu - 0.5 * G * (G + 1) * p.s * p.s; };
    W['lp-share'] = W.__line({
      title: 'Limited participation: stockholders bear the aggregate risk', prefix: 'lq',
      sub: 'Market price of risk $\\gamma\\sigma/\\omega$ when nonstockholders hold only the riskless asset, against the stockholder consumption share $\\omega$; $\\rho = 1\\%$. Dotted line: postwar Sharpe ratio of the market, about 0.35 annually.',
      legend: [['Price of risk', 'var(--series1)'], ['Sharpe ratio in data', 'var(--ink2)', '2 4']],
      sliders: [{ id: 'lq-g', key: 'g', label: 'Risk aversion γ', min: 1, max: 10, step: 0.5, value: 4, fmt: v => v.toFixed(1) },
                { id: 'lq-s', key: 's', label: 'Aggregate consumption volatility σ', min: 0.01, max: 0.04, step: 0.001, value: 0.02, fmt: v => pct(v, 1) },
                { id: 'lq-m', key: 'mu', label: 'Aggregate growth μ', min: 0, max: 0.04, step: 0.001, value: 0.02, fmt: v => pct(v, 1) },
                { id: 'lq-w', key: 'w', label: 'Stockholder share ω (marker)', min: 0.05, max: 1, step: 0.01, value: 0.25, fmt: v => v.toFixed(2) }],
      x: () => [0.05, 1], xl: 'Stockholder consumption share ω', yl: 'Price of risk', xf: v => v.toFixed(1), yf: v => v.toFixed(1), ylim: () => [0, 1],
      series: p => { const a = []; for (let i = 0; i <= 190; i++) { const w = 0.05 + 0.95 * i / 190; a.push([w, Math.min(k(w, p), 1)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: [[0.05, 0.35], [1, 0.35]], color: 'var(--ink2)', dash: '2 4', width: 1.2 }]; },
      marks: p => [{ x: p.w, y: Math.min(k(p.w, p), 1), color: 'var(--series1)', label: 'κ' }, { x: 1, y: k(1, p), color: 'var(--series2)', label: 'full' }],
      readout: p => [['Price of risk κ', fx(k(p.w, p), 3), true], ['Riskless rate', pct(r(p.w, p), 1), true], ['Stockholder consumption vol', pct(p.s / p.w, 1)], ['r_f with γ/ω, full participation', pct(rRA(p.w, p), 1)]],
      tip: (p, x) => `ω = <b>${x.toFixed(2)}</b><br>κ ${k(x, p).toFixed(3)} · r<sub>f</sub> ${pct(r(x, p), 1)}`
    });
  }


  /* @@IV-3-3@@ */
  /* IV.3.3  Heterogeneous risk aversion: aggregate risk aversion against aggregate consumption */
  {
    const st = (C, p) => { const g1 = p.g1, g2 = p.g2, w0 = p.w0, ll = Math.log(w0 ** g1) - Math.log(w0 ** g1 + (1 - w0) ** g2) + 0, lr = Math.log((1 - w0) ** g2) - Math.log(w0 ** g1 + (1 - w0) ** g2);
      // lam c1^-g1 = (1-lam) c2^-g2 with lam / (1-lam) = w0^g1 / (1-w0)^g2, so that c1 = w0 at C = 1
      let lo = 1e-12 * C, hi = C * (1 - 1e-12); for (let i = 0; i < 80; i++) { const c = 0.5 * (lo + hi), f = ll - g1 * Math.log(c) - lr + g2 * Math.log(C - c); if (f > 0) lo = c; else hi = c; }
      const w = 0.5 * (lo + hi) / C, G = 1 / (w / g1 + (1 - w) / g2), f2 = G * G * (1 / g1 - 1 / g2) * w * (G / g1 - 1);
      return { w, G, r: 0.02 + G * 0.02 - 0.5 * (G + G * G + f2) * 0.0004 }; };
    W['het-ra'] = W.__line({
      title: 'Heterogeneous risk aversion: the price of risk falls in booms', prefix: 'hr',
      sub: 'Representative agent’s relative risk aversion $\\Gamma = (\\omega/\\gamma_1 + (1-\\omega)/\\gamma_2)^{-1}$ against aggregate consumption $C$ (log scale), with planner weights that give the aggressive investor the share $\\omega_0$ at $C = 1$; $\\rho = \\mu = \\sigma = 2\\%$.',
      legend: [['Aggregate risk aversion Γ', 'var(--series1)'], ['γ₁ and γ₂', 'var(--ink2)', '2 4']],
      sliders: [{ id: 'hr-a', key: 'g1', label: 'Aggressive investor γ₁', min: 0.5, max: 4, step: 0.1, value: 1.5, fmt: v => v.toFixed(1) },
                { id: 'hr-b', key: 'g2', label: 'Cautious investor γ₂', min: 4, max: 20, step: 0.5, value: 10, fmt: v => v.toFixed(1) },
                { id: 'hr-w', key: 'w0', label: 'Aggressive share at C = 1', min: 0.05, max: 0.95, step: 0.01, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'hr-c', key: 'lc', label: 'log C (marker)', min: -2, max: 2, step: 0.01, value: 0, fmt: v => v.toFixed(2) }],
      x: () => [-2, 2], xl: 'log aggregate consumption', yl: 'Relative risk aversion', xf: v => v.toFixed(1), yf: v => v.toFixed(0), ylim: p => [0, p.g2 * 1.05],
      series: p => { const a = []; for (let i = 0; i <= 120; i++) { const x = -2 + 4 * i / 120; a.push([x, st(Math.exp(x), p).G]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: [[-2, p.g1], [2, p.g1]], color: 'var(--ink2)', dash: '2 4', width: 1 }, { pts: [[-2, p.g2], [2, p.g2]], color: 'var(--ink2)', dash: '2 4', width: 1 }]; },
      marks: p => { const s = st(Math.exp(p.lc), p); return [{ x: p.lc, y: s.G, color: 'var(--series1)', label: 'Γ' }, { x: 0, y: st(1, p).G, color: 'var(--series2)' }]; },
      readout: p => { const s = st(Math.exp(p.lc), p); return [['Aggressive share ω', fx(s.w, 3)], ['Aggregate risk aversion Γ', fx(s.G, 2), true], ['Price of risk Γσ', fx(0.02 * s.G, 3), true], ['Riskless rate', pct(s.r, 1)]]; },
      tip: (p, x) => { const s = st(Math.exp(x), p); return `log C = <b>${x.toFixed(2)}</b><br>Γ ${s.G.toFixed(2)} · share ${s.w.toFixed(2)}`; }
    });
  }


  /* @@IV-3-4@@ */
  /* IV.3.4  Krueger–Lustig: idiosyncratic risk lowers the riskless rate but not the premium */
  {
    const rRA = (gm, p) => -Math.log(p.b) + gm * 0.02 - 0.5 * gm * gm * p.s * p.s, rIM = (gm, p) => rRA(gm, p) - 0.5 * gm * (gm + 1) * p.v * p.v, ep = (gm, p) => gm * p.s * p.s;
    W['kl-rf'] = W.__line({
      title: 'Incompleteness and the riskless rate, with the premium unchanged', prefix: 'kl',
      sub: 'Riskless rate of the representative agent and with uninsurable permanent idiosyncratic shocks of constant standard deviation, independent of aggregate risk (log-normal, annual, $g = 2\\%$). The log equity premium $\\gamma\\sigma^2$ on the consumption claim is the same in both.',
      legend: [['Riskless rate, representative agent', 'var(--series2)', '5 4'], ['Riskless rate, incomplete markets', 'var(--series1)'], ['Equity premium (both)', 'var(--series3)']],
      sliders: [{ id: 'kl-v', key: 'v', label: 'Sd of idiosyncratic permanent shock', min: 0, max: 0.15, step: 0.005, value: 0.05, fmt: v => pct(v, 1) },
                { id: 'kl-s', key: 's', label: 'Aggregate volatility σ', min: 0.01, max: 0.04, step: 0.001, value: 0.02, fmt: v => pct(v, 1) },
                { id: 'kl-b', key: 'b', label: 'Discount factor β', min: 0.9, max: 0.995, step: 0.001, value: 0.96, fmt: v => v.toFixed(3) },
                { id: 'kl-g', key: 'g', label: 'Risk aversion γ (marker)', min: 1, max: 10, step: 0.1, value: 2, fmt: v => v.toFixed(1) }],
      x: () => [1, 10], xl: 'Relative risk aversion γ', yl: 'Percent per year', xf: v => v.toFixed(0), yf: v => (100 * v).toFixed(0), ylim: () => [-0.1, 0.25], zero: true,
      series: p => { const a = [], b = [], c = []; for (let i = 0; i <= 90; i++) { const gm = 1 + 9 * i / 90; a.push([gm, clamp(rRA(gm, p), -0.1, 0.25)]); b.push([gm, clamp(rIM(gm, p), -0.1, 0.25)]); c.push([gm, ep(gm, p)]); }
        return [{ pts: a, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: b, color: 'var(--series1)', width: 2.5 }, { pts: c, color: 'var(--series3)', width: 2 }]; },
      marks: p => [{ x: p.g, y: clamp(rIM(p.g, p), -0.1, 0.25), color: 'var(--series1)', label: 'r_f' }, { x: p.g, y: clamp(rRA(p.g, p), -0.1, 0.25), color: 'var(--series2)' }],
      readout: p => [['Riskless rate, rep. agent', pct(rRA(p.g, p), 2)], ['Riskless rate, incomplete', pct(rIM(p.g, p), 2), true], ['Precautionary wedge', pct(rRA(p.g, p) - rIM(p.g, p), 2)], ['Log equity premium (both)', pct(ep(p.g, p), 2), true]],
      tip: (p, x) => `γ = <b>${x.toFixed(1)}</b><br>r<sub>f</sub> ${pct(rIM(x, p), 2)} vs ${pct(rRA(x, p), 2)}`
    });
  }


  /* @@IV-4-1@@ */
  /* IV.4.1  Production-based asset pricing: investment-return volatility against adjustment costs */
  {
    const vol = (a, p) => Math.sqrt((p.m * p.m) + a * a * p.si * p.si * 2 * (1 - p.ri));
    W['inv-vol'] = W.__line({
      title: 'Smooth investment, volatile returns: the role of adjustment costs', prefix: 'iv',
      sub: 'Approximate volatility of the investment return, $\\sqrt{\\sigma_{mpk}^2 + a^2\\sigma_i^2\\,2(1-\\rho_i)}$, when the investment rate has standard deviation $\\sigma_i$ and persistence $\\rho_i$, against the adjustment-cost parameter $a$. Dotted line: stock-return volatility.',
      legend: [['Investment-return volatility', 'var(--series1)'], ['Stock-return volatility', 'var(--ink2)', '2 4']],
      sliders: [{ id: 'iv-s', key: 'si', label: 'Sd of investment rate σᵢ', min: 0.004, max: 0.03, step: 0.001, value: 0.012, fmt: v => pct(v, 1) },
                { id: 'iv-r', key: 'ri', label: 'Persistence of investment rate ρᵢ', min: 0, max: 0.98, step: 0.01, value: 0.8, fmt: v => v.toFixed(2) },
                { id: 'iv-m', key: 'm', label: 'Volatility of marginal product', min: 0, max: 0.05, step: 0.001, value: 0.013, fmt: v => pct(v, 1) },
                { id: 'iv-v', key: 'sv', label: 'Target stock volatility', min: 0.05, max: 0.3, step: 0.01, value: 0.17, fmt: v => pct(v, 0) },
                { id: 'iv-a', key: 'a', label: 'Adjustment cost a (marker)', min: 0, max: 50, step: 0.5, value: 10, fmt: v => v.toFixed(1) }],
      x: () => [0, 50], xl: 'Adjustment-cost parameter a', yl: 'Volatility (%)', xf: v => v.toFixed(0), yf: v => (100 * v).toFixed(0), ylim: () => [0, 0.4],
      series: p => { const a = []; for (let k = 0; k <= 100; k++) { const ac = 0.5 * k; a.push([ac, Math.min(vol(ac, p), 0.4)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: [[0, p.sv], [50, p.sv]], color: 'var(--ink2)', dash: '2 4', width: 1.2 }]; },
      marks: p => { const need = Math.sqrt(Math.max(p.sv * p.sv - p.m * p.m, 0)) / (p.si * Math.sqrt(2 * (1 - p.ri)) || 1e-9); return [{ x: p.a, y: Math.min(vol(p.a, p), 0.4), color: 'var(--series1)', label: 'a' }, { x: Math.min(need, 50), y: p.sv, color: 'var(--series2)', label: 'match' }]; },
      readout: p => { const need = Math.sqrt(Math.max(p.sv * p.sv - p.m * p.m, 0)) / (p.si * Math.sqrt(2 * (1 - p.ri)) || 1e-9);
        return [['Return volatility at marker', pct(vol(p.a, p), 1), true], ['a matching stock volatility', isFinite(need) ? fx(need, 1) : '∞', true], ['Sd of Δ investment rate', pct(p.si * Math.sqrt(2 * (1 - p.ri)), 2)]]; },
      tip: (p, x) => `a = <b>${x.toFixed(1)}</b><br>volatility ${pct(vol(x, p), 1)}`
    });
  }


  /* @@IV-4-2@@ */
  /* IV.4.2  Investment CAPM: expected return against the investment rate */
  {
    const er = (i, pi, a) => pi / (1 + a * i) - 1;
    W['icapm'] = W.__line({
      title: 'The investment CAPM: investment and profitability effects', prefix: 'ic',
      sub: 'Expected net return $\\E[\\Pi]/(1 + a\\,I/K) - 1$ from the firm’s first-order condition in a two-period model with full depreciation, for low and high expected profitability $\\E[\\Pi]$, against the investment rate.',
      legend: [['High profitability', 'var(--series1)'], ['Low profitability', 'var(--series2)', '5 4']],
      sliders: [{ id: 'ic-a', key: 'a', label: 'Adjustment cost a', min: 0.5, max: 10, step: 0.1, value: 4, fmt: v => v.toFixed(1) },
                { id: 'ic-h', key: 'ph', label: 'High expected profitability', min: 1, max: 2, step: 0.01, value: 1.3, fmt: v => v.toFixed(2) },
                { id: 'ic-l', key: 'pl', label: 'Low expected profitability', min: 1, max: 2, step: 0.01, value: 1.12, fmt: v => v.toFixed(2) },
                { id: 'ic-i', key: 'i', label: 'High-investment firm I/K', min: 0.06, max: 0.3, step: 0.01, value: 0.15, fmt: v => pct(v, 0) }],
      x: () => [0, 0.3], xl: 'Investment rate I/K', yl: 'Expected return (%)', xf: v => (100 * v).toFixed(0) + '%', yf: v => (100 * v).toFixed(0), ylim: () => [-0.5, 1], zero: true,
      series: p => { const a = [], b = []; for (let k = 0; k <= 60; k++) { const i = 0.3 * k / 60; a.push([i, clamp(er(i, p.ph, p.a), -0.5, 1)]); b.push([i, clamp(er(i, p.pl, p.a), -0.5, 1)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }]; },
      marks: p => [{ x: 0.05, y: clamp(er(0.05, p.pl, p.a), -0.5, 1), color: 'var(--series2)', label: 'low I' }, { x: p.i, y: clamp(er(p.i, p.pl, p.a), -0.5, 1), color: 'var(--series2)', label: 'high I' }],
      readout: p => [['Investment spread (low prof.)', pct(er(0.05, p.pl, p.a) - er(p.i, p.pl, p.a), 1), true], ['Profitability spread at I/K = 5%', pct(er(0.05, p.ph, p.a) - er(0.05, p.pl, p.a), 1), true], ['Return, low-profit high-investor', pct(er(p.i, p.pl, p.a), 1)]],
      tip: (p, x) => `I/K = <b>${(100 * x).toFixed(0)}%</b><br>high ${pct(er(x, p.ph, p.a), 1)} · low ${pct(er(x, p.pl, p.a), 1)}`
    });
  }


  /* @@IV-4-3@@ */
  /* IV.4.3  Growth options and investment-specific shocks: expected return against growth-option share */
  {
    const bet = p => { const a = (0.05 - p.d) / (p.s * p.s); return 0.5 - a + Math.sqrt((a - 0.5) ** 2 + 2 * 0.05 / (p.s * p.s)); };
    const er = (g, p) => { const b = bet(p); return p.px + g * (b - 1) * (p.px + p.pxi); };
    W['growth-option'] = W.__line({
      title: 'When do growth options earn less than assets in place?', prefix: 'go',
      sub: 'Expected excess return $\\pi_x + g(\\beta - 1)(\\pi_x + \\pi_\\xi)$ against the growth-option share $g$, with perpetual-option exponent $\\beta$ from $r = 5\\%$, payout rate $\\delta_X$ and volatility $\\sigma_X$. Downward slope = value premium.',
      legend: [['Expected excess return', 'var(--series1)'], ['Assets in place only', 'var(--series2)', '5 4']],
      sliders: [{ id: 'go-x', key: 'px', label: 'Productivity premium πₓ', min: 0, max: 0.1, step: 0.005, value: 0.05, fmt: v => pct(v, 1) },
                { id: 'go-q', key: 'pxi', label: 'Investment-shock premium π_ξ', min: -0.15, max: 0.05, step: 0.005, value: -0.08, fmt: v => pct(v, 1) },
                { id: 'go-s', key: 's', label: 'Project volatility σ_X', min: 0.1, max: 0.5, step: 0.01, value: 0.25, fmt: v => pct(v, 0) },
                { id: 'go-d', key: 'd', label: 'Payout rate δ_X', min: 0.01, max: 0.1, step: 0.005, value: 0.05, fmt: v => pct(v, 1) }],
      x: () => [0, 1], xl: 'Growth-option share of firm value g', yl: 'Expected excess return (%)', xf: v => (100 * v).toFixed(0) + '%', yf: v => (100 * v).toFixed(0), ylim: () => [-0.05, 0.15], zero: true,
      series: p => { const a = []; for (let k = 0; k <= 50; k++) { const g = k / 50; a.push([g, clamp(er(g, p), -0.05, 0.15)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: [[0, p.px], [1, p.px]], color: 'var(--series2)', dash: '5 4', width: 1.5 }]; },
      marks: p => [{ x: 0.05, y: clamp(er(0.05, p), -0.05, 0.15), color: 'var(--series1)', label: 'value' }, { x: 0.6, y: clamp(er(0.6, p), -0.05, 0.15), color: 'var(--series1)', label: 'growth' }],
      readout: p => [['Option exponent β', fx(bet(p), 2)], ['Value minus growth (g = 5% vs 60%)', pct(er(0.05, p) - er(0.6, p), 2), true], ['Threshold for π_ξ', pct(-p.px, 1)]],
      tip: (p, x) => `g = <b>${(100 * x).toFixed(0)}%</b><br>expected excess return ${pct(er(x, p), 2)}`
    });
  }


  /* @@IV-4-4@@ */
  /* IV.4.4  Organization capital: expected return against the organization-capital share */
  {
    const er = (w, p) => p.base + w * p.eta * p.pz;
    W['oc-premium'] = W.__line({
      title: 'Organization capital and rent sharing with key talent', prefix: 'oc',
      sub: 'Expected excess return $\\E[R_K] - r + w_O\\bar\\eta\\Pi_z$ against the share of organization capital in shareholder value $w_O$, when talent’s share of the rents rises with the technology frontier and frontier shocks carry the premium $\\Pi_z$ on negative exposure.',
      legend: [['Expected excess return', 'var(--series1)'], ['Physical capital only', 'var(--series2)', '5 4']],
      sliders: [{ id: 'oc-b', key: 'base', label: 'Premium on physical capital', min: 0, max: 0.1, step: 0.005, value: 0.05, fmt: v => pct(v, 1) },
                { id: 'oc-e', key: 'eta', label: 'Talent share of rents η̄', min: 0, max: 0.9, step: 0.01, value: 0.4, fmt: v => v.toFixed(2) },
                { id: 'oc-p', key: 'pz', label: 'Premium on frontier exposure Π_z', min: 0, max: 0.3, step: 0.005, value: 0.15, fmt: v => pct(v, 1) },
                { id: 'oc-w', key: 'w', label: 'Organization-capital share (marker)', min: 0, max: 0.8, step: 0.01, value: 0.5, fmt: v => pct(v, 0) }],
      x: () => [0, 0.8], xl: 'Organization-capital share of value w_O', yl: 'Expected excess return (%)', xf: v => (100 * v).toFixed(0) + '%', yf: v => (100 * v).toFixed(0), ylim: () => [0, 0.2],
      series: p => [{ pts: [[0, er(0, p)], [0.8, Math.min(er(0.8, p), 0.2)]], color: 'var(--series1)', width: 2.5 }, { pts: [[0, p.base], [0.8, p.base]], color: 'var(--series2)', dash: '5 4', width: 1.5 }],
      marks: p => [{ x: p.w, y: Math.min(er(p.w, p), 0.2), color: 'var(--series1)', label: 'firm' }, { x: 0.05, y: er(0.05, p), color: 'var(--series2)', label: 'low O' }],
      readout: p => [['Expected excess return', pct(er(p.w, p), 2), true], ['Spread, 50% vs 5% O-share', pct(er(0.5, p) - er(0.05, p), 2), true], ['Slope η̄Π_z', pct(p.eta * p.pz, 1)]],
      tip: (p, x) => `w_O = <b>${(100 * x).toFixed(0)}%</b><br>expected excess return ${pct(er(x, p), 2)}`
    });
  }


  /* @@IV-5-1@@ */
  /* IV.5.1  Intermediary asset pricing: risk premium against intermediary capital */
  {
    const al = (x, p) => Math.max(1, 1 / ((1 + p.m) * x)), pr = (x, p) => p.s * p.s * al(x, p);
    W['interm-prem'] = W.__line({
      title: 'Intermediary capital and the risk premium', prefix: 'im',
      sub: 'Risk premium $\\sigma^2\\max\\{1, 1/((1+m)x)\\}$ when households supply intermediary equity of at most $m$ times specialists’ wealth, against specialists’ wealth share $x$. The constraint binds to the left of the dotted line.',
      legend: [['Risk premium', 'var(--series1)'], ['Unconstrained premium σ²', 'var(--series2)', '5 4']],
      sliders: [{ id: 'im-m', key: 'm', label: 'Equity multiple m', min: 0.5, max: 10, step: 0.1, value: 4, fmt: v => v.toFixed(1) },
                { id: 'im-s', key: 's', label: 'Asset volatility σ', min: 0.05, max: 0.3, step: 0.005, value: 0.15, fmt: v => pct(v, 1) },
                { id: 'im-x', key: 'x', label: 'Specialists’ wealth share x (marker)', min: 0.01, max: 0.5, step: 0.005, value: 0.05, fmt: v => pct(v, 1) }],
      x: () => [0.01, 0.5], xl: 'Specialists’ wealth share x', yl: 'Risk premium (%)', xf: v => (100 * v).toFixed(0) + '%', yf: v => (100 * v).toFixed(0), ylim: () => [0, 0.25],
      series: p => { const a = []; for (let k = 0; k <= 245; k++) { const x = 0.01 + 0.002 * k; a.push([x, Math.min(pr(x, p), 0.25)]); } const t = 1 / (1 + p.m);
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: [[0.01, p.s * p.s], [0.5, p.s * p.s]], color: 'var(--series2)', dash: '5 4', width: 1.5 }, { pts: [[t, 0], [t, 0.25]], color: 'var(--ink2)', dash: '2 4', width: 1 }]; },
      marks: p => [{ x: p.x, y: Math.min(pr(p.x, p), 0.25), color: 'var(--series1)', label: 'π' }, { x: 1 / (1 + p.m), y: p.s * p.s, color: 'var(--series2)', label: 'binds' }],
      readout: p => [['Risk premium', pct(pr(p.x, p), 2), true], ['Exposure per unit of equity', fx(al(p.x, p), 2)], ['Sharpe ratio', fx(al(p.x, p) * p.s, 2), true], ['Constraint binds below', pct(1 / (1 + p.m), 1)]],
      tip: (p, x) => `x = <b>${(100 * x).toFixed(1)}%</b><br>premium ${pct(pr(x, p), 2)}`
    });
  }


  /* @@IV-5-2@@ */
  /* IV.5.2  Demand systems: price impact against the coefficient on market equity */
  {
    const pi = (b, w) => 1 / Math.max(1 - b * (1 - w), 1e-3);
    W['demand-elast'] = W.__line({
      title: 'Inelastic demand and price impact in a logit demand system', prefix: 'de',
      sub: 'Price impact $1/\\zeta$ of a uniform one percent demand shock, with elasticity $\\zeta = 1 - \\beta_0(1 - w)$, against the coefficient on log market equity $\\beta_0$, for a small and a large portfolio weight $w$. Koijen and Yogo estimate a median elasticity of about 0.4.',
      legend: [['Small weight', 'var(--series1)'], ['Large weight', 'var(--series2)', '5 4']],
      sliders: [{ id: 'de-s', key: 'ws', label: 'Small portfolio weight', min: 0, max: 0.05, step: 0.001, value: 0.01, fmt: v => pct(v, 1) },
                { id: 'de-l', key: 'wl', label: 'Large portfolio weight', min: 0.05, max: 0.5, step: 0.01, value: 0.2, fmt: v => pct(v, 0) },
                { id: 'de-b', key: 'b', label: 'Coefficient β₀ (marker)', min: -2, max: 0.98, step: 0.01, value: 0.6, fmt: v => v.toFixed(2) }],
      x: () => [-2, 0.98], xl: 'Coefficient on log market equity β₀', yl: 'Price impact (% per 1% demand)', xf: v => v.toFixed(1), yf: v => v.toFixed(0), ylim: () => [0, 12],
      series: p => { const a = [], b = []; for (let k = 0; k <= 149; k++) { const x = -2 + 2.98 * k / 149; a.push([x, Math.min(pi(x, p.ws), 12)]); b.push([x, Math.min(pi(x, p.wl), 12)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }]; },
      marks: p => [{ x: p.b, y: Math.min(pi(p.b, p.ws), 12), color: 'var(--series1)', label: 'small w' }, { x: p.b, y: Math.min(pi(p.b, p.wl), 12), color: 'var(--series2)' }],
      readout: p => [['Elasticity (small weight)', fx(1 - p.b * (1 - p.ws), 3), true], ['Price impact (small weight)', fx(pi(p.b, p.ws), 2), true], ['Price impact (large weight)', fx(pi(p.b, p.wl), 2)]],
      tip: (p, x) => `β₀ = <b>${x.toFixed(2)}</b><br>impact ${pi(x, p.ws).toFixed(2)} (small w)`
    });
  }


  /* @@IV-5-3@@ */
  /* IV.5.3  Inelastic markets: flow multiplier against the share held by fixed-share funds */
  {
    const z = (s, p) => s * (1 - p.th) + (1 - s) * p.zh;
    W['inelastic'] = W.__line({
      title: 'Inelastic markets: how much does a dollar of flows move prices?', prefix: 'in',
      sub: 'Flow multiplier $1/\\zeta$ with aggregate elasticity $\\zeta = s_F(1 - \\theta) + (1 - s_F)\\zeta_H$, against the share of the market held by funds with a fixed equity share $\\theta$; the rest is held by elastic investors with elasticity $\\zeta_H$.',
      legend: [['Multiplier 1/ζ', 'var(--series1)']],
      sliders: [{ id: 'in-t', key: 'th', label: 'Funds’ equity share θ', min: 0.5, max: 1, step: 0.01, value: 0.9, fmt: v => pct(v, 0) },
                { id: 'in-z', key: 'zh', label: 'Elasticity of elastic investors ζ_H', min: 0.1, max: 5, step: 0.05, value: 0.6, fmt: v => v.toFixed(2) },
                { id: 'in-s', key: 's', label: 'Share held by fixed-share funds (marker)', min: 0, max: 1, step: 0.01, value: 0.8, fmt: v => pct(v, 0) }],
      x: () => [0, 1], xl: 'Share of market held by fixed-share funds', yl: 'Multiplier ($ value per $ flow)', xf: v => (100 * v).toFixed(0) + '%', yf: v => v.toFixed(0), ylim: () => [0, 20],
      series: p => { const a = []; for (let k = 0; k <= 100; k++) { const s = k / 100; a.push([s, Math.min(1 / Math.max(z(s, p), 1e-6), 20)]); } return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: [[0, 1], [1, 1]], color: 'var(--ink2)', dash: '2 4', width: 1 }]; },
      marks: p => [{ x: p.s, y: Math.min(1 / z(p.s, p), 20), color: 'var(--series1)', label: 'M' }, { x: 0, y: Math.min(1 / p.zh, 20), color: 'var(--series2)', label: 'all elastic' }],
      readout: p => [['Aggregate elasticity ζ', fx(z(p.s, p), 3), true], ['Multiplier 1/ζ', fx(1 / z(p.s, p), 2), true], ['Price rise for 1% flow', pct(0.01 / z(p.s, p), 1)]],
      tip: (p, x) => `share <b>${(100 * x).toFixed(0)}%</b><br>multiplier ${(1 / z(x, p)).toFixed(2)}`
    });
  }


  /* @@IV-5-4@@ */
  /* IV.5.4  Preferred habitat: yield curve before and after a bond purchase */
  {
    const n = 300, T = 30, tau = Array.from({ length: n }, (_, k) => 1e-4 + T * k / (n - 1)), dt = tau[1] - tau[0];
    const integ = f => { let s = 0; for (let k = 1; k < n; k++) s += 0.5 * (f[k] + f[k - 1]) * dt; return s; };
    const cum = f => { const o = [0]; for (let k = 1; k < n; k++) o.push(o[k - 1] + 0.5 * (f[k] + f[k - 1]) * dt); return o; };
    const solve = (p, qe) => { const kr = 0.1, s2 = 0.015 * 0.015, rb = 0.03, a = p.a, al = p.al; let ks = kr, A = [];
      for (let it = 0; it < 3000; it++) { A = tau.map(t => (1 - Math.exp(-ks * t)) / ks); const kn = kr + a * s2 * al * integ(A.map(v => v * v)); if (Math.abs(kn - ks) < 1e-12) break; ks = 0.5 * ks + 0.5 * kn; }
      const th = tau.map(t => 0.1 - (qe && t >= 5 && t <= 15 ? p.q : 0));
      const Ca = cum(A.map(v => v * kr * rb - 0.5 * v * v * s2)), Cb = cum(A);
      const L0 = a * s2 * (integ(th.map((v, k) => v * A[k])) - al * integ(Ca.map((v, k) => v * A[k]))) / (1 + a * s2 * al * integ(Cb.map((v, k) => v * A[k])));
      return tau.map((t, k) => (A[k] * rb + Ca[k] + L0 * Cb[k]) / t); };
    let key = '', cache = null;
    const both = p => { const k = [p.a, p.al, p.q].join(); if (k !== key) { key = k; cache = [solve(p, false), solve(p, true)]; } return cache; };
    const at = (y, m) => y[Math.min(n - 1, Math.round(m / dt))];
    W['habitat-qe'] = W.__line({
      title: 'Preferred habitat: the yield-curve effect of bond purchases', prefix: 'ph',
      sub: 'Yield curve in the Vayanos–Vila model with short rate at its mean of 3% ($\\kappa_r = 0.1$, $\\sigma_r = 1.5\\%$, net supply 0.1 per maturity), before and after the central bank buys bonds between 5 and 15 years.',
      legend: [['Before purchase', 'var(--series2)', '5 4'], ['After purchase', 'var(--series1)']],
      sliders: [{ id: 'ph-a', key: 'a', label: 'Arbitrageurs’ risk aversion a', min: 0.1, max: 6, step: 0.1, value: 2, fmt: v => v.toFixed(1) },
                { id: 'ph-l', key: 'al', label: 'Habitat demand elasticity α', min: 0, max: 1, step: 0.01, value: 0.1, fmt: v => v.toFixed(2) },
                { id: 'ph-q', key: 'q', label: 'Purchase per maturity (5–15y)', min: 0, max: 0.05, step: 0.001, value: 0.01, fmt: v => v.toFixed(3) },
                { id: 'ph-m', key: 'm', label: 'Maturity (marker, years)', min: 1, max: 30, step: 1, value: 10, fmt: v => v.toFixed(0) }],
      x: () => [0, 30], xl: 'Maturity (years)', yl: 'Yield (%)', xf: v => v.toFixed(0), yf: v => (100 * v).toFixed(1),
      ylim: p => { const [b, q] = both(p); const lo = Math.min(...b.slice(10), ...q.slice(10)), hi = Math.max(...b.slice(10), ...q.slice(10)); return [lo - 0.002, hi + 0.002]; },
      series: p => { const [b, q] = both(p); return [{ pts: tau.slice(3).map((t, k) => [t, b[k + 3]]), color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: tau.slice(3).map((t, k) => [t, q[k + 3]]), color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const [b, q] = both(p); return [{ x: p.m, y: at(q, p.m), color: 'var(--series1)', label: 'after' }, { x: p.m, y: at(b, p.m), color: 'var(--series2)' }]; },
      readout: p => { const [b, q] = both(p); return [['Yield before', pct(at(b, p.m), 2)], ['Yield after', pct(at(q, p.m), 2)], ['Change (bp)', fx(1e4 * (at(q, p.m) - at(b, p.m)), 1), true], ['30y change (bp)', fx(1e4 * (at(q, 30) - at(b, 30)), 1)]]; },
      tip: (p, x) => { const [b, q] = both(p); return `${x.toFixed(1)}y: <b>${pct(at(q, x), 2)}</b><br>before ${pct(at(b, x), 2)}`; }
    });
  }


  /* @@IV-6-1@@ */
  /* IV.6.1  Monetary policy and stocks: how much can the real-rate channel explain? */
  {
    const pv = (phi, p) => p.dr / (1 - 0.96 * phi);
    W['mp-decomp'] = W.__line({
      title: 'Stock response to a policy surprise: real rates or risk premia?', prefix: 'mq',
      sub: 'Contribution of the real-rate channel, $\\Delta r/(1 - \\rho\\phi)$ with $\\rho = 0.96$, to the stock-market response to a policy surprise, against the annual persistence $\\phi$ of the real-rate response; the dotted line is the observed stock response.',
      legend: [['Real-rate channel', 'var(--series1)'], ['Observed stock response', 'var(--ink2)', '2 4']],
      sliders: [{ id: 'mq-r', key: 'dr', label: 'Impact on real rate (pp)', min: 0.0005, max: 0.01, step: 0.0005, value: 0.0025, fmt: v => (100 * v).toFixed(2) },
                { id: 'mq-s', key: 'sr', label: 'Observed stock response', min: 0.002, max: 0.03, step: 0.001, value: 0.01, fmt: v => pct(v, 1) },
                { id: 'mq-p', key: 'phi', label: 'Persistence φ (marker)', min: 0, max: 0.95, step: 0.01, value: 0.5, fmt: v => v.toFixed(2) }],
      x: () => [0, 0.95], xl: 'Annual persistence of real-rate response φ', yl: 'Price effect (%)', xf: v => v.toFixed(1), yf: v => (100 * v).toFixed(1), ylim: p => [0, Math.max(2 * p.sr, 0.005)],
      series: p => { const a = [], top = Math.max(2 * p.sr, 0.005); for (let k = 0; k <= 95; k++) { const f = k / 100; a.push([f, Math.min(pv(f, p), top)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: [[0, p.sr], [0.95, p.sr]], color: 'var(--ink2)', dash: '2 4', width: 1.2 }]; },
      marks: p => { const need = (1 - p.dr / p.sr) / 0.96; return [{ x: p.phi, y: Math.min(pv(p.phi, p), Math.max(2 * p.sr, 0.005)), color: 'var(--series1)', label: 'φ' }, { x: Math.min(Math.max(need, 0), 0.95), y: p.sr, color: 'var(--series2)', label: 'all rates' }]; },
      readout: p => { const v = pv(p.phi, p), need = (1 - p.dr / p.sr) / 0.96; return [['Real-rate channel', pct(v, 2), true], ['Residual (dividends + risk premia)', pct(p.sr - v, 2), true], ['φ that explains it all', need > 0 && need < 1 ? fx(need, 2) : 'n/a']]; },
      tip: (p, x) => `φ = <b>${x.toFixed(2)}</b><br>real-rate channel ${pct(pv(x, p), 2)}`
    });
  }


  /* @@IV-6-2@@ */
  /* IV.6.2  Marginal propensity to take risk: amplification of a policy cut */
  {
    const resp = (g2, p) => { const G = 1 / (p.w / p.g1 + (1 - p.w) / g2), L = G / p.g1, dir = 0.0025 / (1 - 0.96 * 0.5);
      const k = p.s * p.s * G * G * (1 / p.g1 - 1 / g2) * p.w * (L - 1) / (1 - 0.96 * p.f); return { G, L, k, dir, tot: dir / (1 - Math.min(k, 0.95)) }; };
    W['mpr-amp'] = W.__line({
      title: 'Monetary policy, redistribution and the risk premium', prefix: 'mr',
      sub: 'Stock-market response to a 25 bp surprise cut (real-rate effect decaying at 0.5 a year) as the risk aversion of cautious households rises; amplification $1/(1-k)$ comes from redistribution toward levered, risk-tolerant households.',
      legend: [['Total response', 'var(--series1)'], ['Real-rate effect only', 'var(--series2)', '5 4']],
      sliders: [{ id: 'mr-a', key: 'g1', label: 'Risk-tolerant RRA γ₁', min: 0.5, max: 4, step: 0.1, value: 1.5, fmt: v => v.toFixed(1) },
                { id: 'mr-w', key: 'w', label: 'Their wealth share ω', min: 0.05, max: 0.95, step: 0.01, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'mr-s', key: 's', label: 'Return volatility σ_R', min: 0.08, max: 0.25, step: 0.005, value: 0.16, fmt: v => pct(v, 1) },
                { id: 'mr-f', key: 'f', label: 'Persistence of wealth shares φ_ω', min: 0, max: 0.97, step: 0.01, value: 0.9, fmt: v => v.toFixed(2) },
                { id: 'mr-g', key: 'g2', label: 'Cautious RRA γ₂ (marker)', min: 1, max: 30, step: 0.5, value: 10, fmt: v => v.toFixed(1) }],
      x: p => [p.g1, 30], xl: 'Risk aversion of cautious households γ₂', yl: 'Price response (%)', xf: v => v.toFixed(0), yf: v => (100 * v).toFixed(1), ylim: () => [0, 0.02],
      series: p => { const a = [], b = []; for (let k = 0; k <= 120; k++) { const g2 = p.g1 + (30 - p.g1) * k / 120, r = resp(g2, p); a.push([g2, Math.min(r.tot, 0.02)]); b.push([g2, r.dir]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }]; },
      marks: p => { const r = resp(Math.max(p.g2, p.g1), p); return [{ x: Math.max(p.g2, p.g1), y: Math.min(r.tot, 0.02), color: 'var(--series1)', label: 'total' }, { x: Math.max(p.g2, p.g1), y: r.dir, color: 'var(--series2)' }]; },
      readout: p => { const r = resp(Math.max(p.g2, p.g1), p); return [['Total response', pct(r.tot, 2), true], ['Risk-premium share k', pct(Math.min(r.k, 0.95), 0), true], ['Leverage of risk-tolerant', fx(r.L, 2)], ['Aggregate RRA Γ', fx(r.G, 2)]]; },
      tip: (p, x) => { const r = resp(x, p); return `γ₂ = <b>${x.toFixed(1)}</b><br>response ${pct(r.tot, 2)}`; }
    });
  }


  /* @@IV-6-3@@ */
  /* IV.6.3  Stock–bond correlation and the cyclicality of inflation */
  {
    const mo = (psi, p) => { const B = 0.98 * (1 - Math.pow(0.98, p.n - 1)) / 0.02, vb = B * p.sx; return { B, vb, corr: -psi * Math.SQRT1_2, prem: -12 * p.g * (0.02 / Math.sqrt(12)) * vb * psi }; };
    W['stock-bond'] = W.__line({
      title: 'Inflation bets or deflation hedges?', prefix: 'sb',
      sub: 'Stock–bond correlation $-\\psi a$ and annual nominal bond premium $-\\gamma\\sigma_cB_n\\sigma_x\\psi$ against the correlation $\\psi$ between expected-inflation news and real growth; $a^2 = 0.5$, monthly $\\rho = 0.98$, consumption volatility 2% a year.',
      legend: [['Stock–bond correlation', 'var(--series1)'], ['Bond premium (×10)', 'var(--series2)', '5 4']],
      sliders: [{ id: 'sb-n', key: 'n', label: 'Bond maturity (months)', min: 12, max: 360, step: 12, value: 120, fmt: v => (v / 12).toFixed(0) + 'y' },
                { id: 'sb-x', key: 'sx', label: 'Inflation-news volatility σ_x (monthly)', min: 0.0001, max: 0.002, step: 0.0001, value: 0.0006, fmt: v => (100 * v).toFixed(2) + '%' },
                { id: 'sb-g', key: 'g', label: 'Price of growth risk γ', min: 1, max: 30, step: 0.5, value: 10, fmt: v => v.toFixed(1) },
                { id: 'sb-p', key: 'psi', label: 'Inflation–growth correlation ψ (marker)', min: -1, max: 1, step: 0.01, value: -0.6, fmt: v => v.toFixed(2) }],
      x: () => [-1, 1], xl: 'Correlation of inflation news with real growth ψ', yl: 'Correlation / premium ×10', xf: v => v.toFixed(1), yf: v => v.toFixed(1), ylim: () => [-1, 1], zero: true,
      series: p => { const a = [], b = []; for (let k = 0; k <= 100; k++) { const psi = -1 + 2 * k / 100, m = mo(psi, p); a.push([psi, m.corr]); b.push([psi, clamp(10 * m.prem, -1, 1)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }]; },
      marks: p => { const m = mo(p.psi, p); return [{ x: p.psi, y: m.corr, color: 'var(--series1)', label: 'corr' }, { x: p.psi, y: clamp(10 * m.prem, -1, 1), color: 'var(--series2)' }]; },
      readout: p => { const m = mo(p.psi, p); return [['Stock–bond correlation', fx(m.corr, 2), true], ['Bond premium (annual)', pct(m.prem, 2), true], ['Bond volatility (annual)', pct(m.vb * Math.sqrt(12), 1)], ['Regime', p.psi < 0 ? 'inflation bets' : 'deflation hedges']]; },
      tip: (p, x) => { const m = mo(x, p); return `ψ = <b>${x.toFixed(2)}</b><br>corr ${m.corr.toFixed(2)} · premium ${pct(m.prem, 2)}`; }
    });
  }


  /* @@V-1-1@@ */
  /* V.1.1  Variance ratios under time-varying expected returns */
  {
    const vrq = (q, p) => { const se = 0.045, vx = p.sh * p.sh / (1 - p.phi * p.phi), g0 = se * se + vx, c1 = p.phi * vx + p.c * se * p.sh; let s = 0;
      for (let k = 1; k < q; k++) s += (1 - k / q) * Math.pow(p.phi, k - 1) * c1; return 1 + 2 * s / g0; };
    const band = (q, p) => 1.96 * Math.sqrt(2 * (2 * q - 1) * (q - 1) / (3 * q * 12 * p.T));
    W['var-ratio'] = W.__line({
      title: 'Variance ratios: predictable yet hard to detect', prefix: 'vr',
      sub: 'Population variance ratio $VR(q)$ for monthly returns $r_{t+1} = \\mu + x_t + \\varepsilon_{t+1}$ with expected-return state $x$ (AR(1), persistence φ) and return volatility 4.5% a month, against the horizon $q$; the band is the 95% interval under i.i.d. returns for a sample of $T$ years.',
      legend: [['Variance ratio', 'var(--series1)'], ['95% band under the null', 'var(--ink2)', '2 4']],
      sliders: [{ id: 'vr-f', key: 'phi', label: 'Persistence of expected returns φ', min: 0.8, max: 0.995, step: 0.001, value: 0.98, fmt: v => v.toFixed(3) },
                { id: 'vr-h', key: 'sh', label: 'Expected-return shock sd (monthly)', min: 0.0002, max: 0.004, step: 0.0001, value: 0.0015, fmt: v => (100 * v).toFixed(2) + '%' },
                { id: 'vr-c', key: 'c', label: 'Correlation of shocks', min: -1, max: 0, step: 0.01, value: -0.9, fmt: v => v.toFixed(2) },
                { id: 'vr-t', key: 'T', label: 'Sample length (years)', min: 20, max: 200, step: 5, value: 90, fmt: v => v.toFixed(0) },
                { id: 'vr-q', key: 'q', label: 'Horizon q (marker, months)', min: 2, max: 120, step: 1, value: 60, fmt: v => v.toFixed(0) }],
      x: () => [2, 120], xl: 'Horizon q (months)', yl: 'Variance ratio', xf: v => v.toFixed(0), yf: v => v.toFixed(1), ylim: () => [0, 2],
      series: p => { const a = [], up = [], dn = []; for (let q = 2; q <= 120; q++) { a.push([q, vrq(q, p)]); up.push([q, Math.min(1 + band(q, p), 2)]); dn.push([q, Math.max(1 - band(q, p), 0)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: up, color: 'var(--ink2)', dash: '2 4', width: 1 }, { pts: dn, color: 'var(--ink2)', dash: '2 4', width: 1 }]; },
      marks: p => [{ x: p.q, y: vrq(p.q, p), color: 'var(--series1)', label: 'VR' }, { x: p.q, y: Math.max(1 - band(p.q, p), 0), color: 'var(--ink2)' }],
      readout: p => [['VR at marker', fx(vrq(p.q, p), 3), true], ['Null 95% band', `±${fx(band(p.q, p), 3)}`], ['Expected-return sd (annual)', pct(12 * p.sh / Math.sqrt(1 - p.phi * p.phi), 1)]],
      tip: (p, x) => `q = <b>${x.toFixed(0)}</b><br>VR ${vrq(Math.round(x), p).toFixed(3)} · band ±${band(Math.round(x), p).toFixed(3)}`
    });
  }


  /* @@V-1-2@@ */
  /* V.1.2  Event studies: power against the true abnormal return */
  {
    const Phi = W.__normal.Phi, pw = (A, p) => { const z = A * Math.sqrt(p.n) / (p.s * Math.sqrt(p.k)); return Phi(z - 1.96) + Phi(-z - 1.96); };
    W['es-power'] = W.__line({
      title: 'How many events are enough? Power of an event study', prefix: 'ep',
      sub: 'Power of a two-sided test at the 5% level, $\\Phi(A\\sqrt N/(\\sigma\\sqrt k) - 1.96) + \\Phi(-A\\sqrt N/(\\sigma\\sqrt k) - 1.96)$, against the true average abnormal return $A$, for $N$ independent events with residual volatility σ and event-induced variance multiplier $k$.',
      legend: [['Power', 'var(--series1)'], ['Power with 4N events', 'var(--series2)', '5 4']],
      sliders: [{ id: 'ep-n', key: 'n', label: 'Number of events N', min: 5, max: 500, step: 5, value: 50, fmt: v => v.toFixed(0) },
                { id: 'ep-s', key: 's', label: 'Residual volatility σ (daily)', min: 0.005, max: 0.05, step: 0.001, value: 0.02, fmt: v => pct(v, 1) },
                { id: 'ep-k', key: 'k', label: 'Event variance multiplier k', min: 1, max: 5, step: 0.1, value: 1, fmt: v => v.toFixed(1) },
                { id: 'ep-a', key: 'A', label: 'True abnormal return (marker)', min: 0, max: 0.02, step: 0.0005, value: 0.005, fmt: v => pct(v, 2) }],
      x: () => [0, 0.02], xl: 'Average abnormal return A', yl: 'Power', xf: v => (100 * v).toFixed(1) + '%', yf: v => v.toFixed(1), ylim: () => [0, 1],
      series: p => { const a = [], b = []; for (let k = 0; k <= 100; k++) { const A = 0.02 * k / 100; a.push([A, pw(A, p)]); b.push([A, pw(A, { ...p, n: 4 * p.n })]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: [[0, 0.05], [0.02, 0.05]], color: 'var(--ink2)', dash: '2 4', width: 1 }]; },
      marks: p => [{ x: p.A, y: pw(p.A, p), color: 'var(--series1)', label: 'power' }, { x: p.A, y: pw(p.A, { ...p, n: 4 * p.n }), color: 'var(--series2)' }],
      readout: p => [['Power at marker', pct(pw(p.A, p), 0), true], ['Events for 80% power', fx(Math.pow(2.8 * p.s * Math.sqrt(p.k) / Math.max(p.A, 1e-6), 2), 0), true], ['Standard error of mean AR', pct(p.s * Math.sqrt(p.k) / Math.sqrt(p.n), 2)]],
      tip: (p, x) => `A = <b>${pct(x, 2)}</b><br>power ${pct(pw(x, p), 0)}`
    });
  }


  /* @@V-1-3@@ */
  /* V.1.3  Post-earnings-announcement drift: predicted announcement-return spreads */
  {
    const acf = p => { const a = [p.a1, p.a2, 0, p.a4], psi = [1]; for (let j = 1; j < 600; j++) { let v = 0; for (let k = 1; k <= 4; k++) if (j - k >= 0) v += a[k - 1] * psi[j - k]; psi.push(v); }
      const g = h => { let s = 0; for (let j = 0; j + h < psi.length; j++) s += psi[j] * psi[j + h]; return s; }; const g0 = g(0); return Array.from({ length: 9 }, (_, h) => g(h) / g0); };
    W['pead'] = W.__line({
      title: 'Post-earnings-announcement drift from naive earnings expectations', prefix: 'pd',
      sub: 'Predicted spread in announcement returns between top and bottom surprise deciles at the next eight announcements, $\\kappa\\rho_h\\times3.5$, where $\\rho_h$ are autocorrelations of seasonally differenced earnings from an AR(4) with lag coefficients $a_1, a_2, 0, a_4$.',
      legend: [['Announcement-return spread', 'var(--series1)'], ['Cumulative spread', 'var(--series2)', '5 4']],
      sliders: [{ id: 'pd-1', key: 'a1', label: 'Lag-1 coefficient a₁', min: 0, max: 0.7, step: 0.01, value: 0.35, fmt: v => v.toFixed(2) },
                { id: 'pd-2', key: 'a2', label: 'Lag-2 coefficient a₂', min: -0.2, max: 0.3, step: 0.01, value: 0.1, fmt: v => v.toFixed(2) },
                { id: 'pd-4', key: 'a4', label: 'Lag-4 coefficient a₄', min: -0.6, max: 0.2, step: 0.01, value: -0.3, fmt: v => v.toFixed(2) },
                { id: 'pd-k', key: 'k', label: 'Return per sd of surprise κ', min: 0.002, max: 0.03, step: 0.001, value: 0.01, fmt: v => pct(v, 1) }],
      x: () => [1, 8], xl: 'Announcements ahead h', yl: 'Return spread (%)', xf: v => v.toFixed(0), yf: v => (100 * v).toFixed(1), ylim: p => [-0.03, 0.05], zero: true,
      series: p => { const r = acf(p); const a = [], b = []; let c = 0; for (let h = 1; h <= 8; h++) { const v = p.k * r[h] * 3.5; c += v; a.push([h, v]); b.push([h, c]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }]; },
      marks: p => { const r = acf(p); return [{ x: 1, y: p.k * r[1] * 3.5, color: 'var(--series1)', label: 'next' }, { x: 4, y: p.k * r[4] * 3.5, color: 'var(--series1)', label: '4th' }]; },
      readout: p => { const r = acf(p); return [['Autocorrelations ρ₁…ρ₄', r.slice(1, 5).map(v => v.toFixed(2)).join(', ')], ['Next-announcement spread', pct(p.k * r[1] * 3.5, 2), true], ['Sum over first three', pct(p.k * 3.5 * (r[1] + r[2] + r[3]), 2), true]]; },
      tip: (p, x) => { const r = acf(p), h = Math.max(1, Math.min(8, Math.round(x))); return `h = <b>${h}</b><br>spread ${pct(p.k * r[h] * 3.5, 2)}`; }
    });
  }


  /* @@V-2-1@@ */
  /* V.2.1  GRS statistic as a function of the Sharpe-ratio improvement */
  {
    const chi = n => n * Math.pow(1 - 2 / (9 * n) + 1.645 * Math.sqrt(2 / (9 * n)), 3);   // Wilson-Hilferty 95% quantile
    const crit = p => chi(p.N) / p.N;
    const g = (sa, p) => { const T = 12 * p.T, a = sa / Math.sqrt(12), f = p.sf / Math.sqrt(12); return (T / p.N) * (T - p.N - 1) / (T - 2) * Math.max(a * a - f * f, 0) / (1 + f * f); };
    const minSh = p => { const T = 12 * p.T, f = p.sf / Math.sqrt(12), c = crit(p); return Math.sqrt(12 * (f * f + c * p.N * (1 + f * f) * (T - 2) / (T * (T - p.N - 1)))); };
    W['grs'] = W.__line({
      title: 'The GRS test as a Sharpe-ratio comparison', prefix: 'gr',
      sub: 'GRS statistic $\\frac TN\\frac{T-N-1}{T-2}\\frac{Sh^2_{all} - Sh^2_f}{1 + Sh^2_f}$ (monthly Sharpe ratios) against the annualized maximum Sharpe ratio of factor plus test assets, with the 5% critical value of $F(N, T-N-1)$ (Wilson–Hilferty approximation).',
      legend: [['GRS statistic', 'var(--series1)'], ['5% critical value', 'var(--ink2)', '2 4']],
      sliders: [{ id: 'gr-f', key: 'sf', label: 'Factor Sharpe ratio (annual)', min: 0, max: 1, step: 0.01, value: 0.45, fmt: v => v.toFixed(2) },
                { id: 'gr-n', key: 'N', label: 'Number of test assets N', min: 1, max: 100, step: 1, value: 25, fmt: v => v.toFixed(0) },
                { id: 'gr-t', key: 'T', label: 'Sample length (years)', min: 10, max: 100, step: 1, value: 50, fmt: v => v.toFixed(0) },
                { id: 'gr-s', key: 'sa', label: 'Max Sharpe, all assets (marker)', min: 0, max: 2, step: 0.01, value: 0.7, fmt: v => v.toFixed(2) }],
      x: p => [p.sf, Math.max(p.sf + 0.5, 2)], xl: 'Annualized maximum Sharpe ratio, factor + test assets', yl: 'GRS statistic', xf: v => v.toFixed(1), yf: v => v.toFixed(1), ylim: p => [0, Math.max(3, 1.5 * crit(p))],
      series: p => { const a = [], hi = Math.max(p.sf + 0.5, 2); for (let k = 0; k <= 100; k++) { const s = p.sf + (hi - p.sf) * k / 100; a.push([s, Math.min(g(s, p), Math.max(3, 1.5 * crit(p)))]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: [[p.sf, crit(p)], [hi, crit(p)]], color: 'var(--ink2)', dash: '2 4', width: 1.2 }]; },
      marks: p => [{ x: Math.max(p.sa, p.sf), y: Math.min(g(Math.max(p.sa, p.sf), p), Math.max(3, 1.5 * crit(p))), color: 'var(--series1)', label: 'GRS' }, { x: minSh(p), y: crit(p), color: 'var(--series2)', label: 'detect' }],
      readout: p => [['GRS at marker', fx(g(Math.max(p.sa, p.sf), p), 2), true], ['5% critical value', fx(crit(p), 2)], ['Smallest detectable max Sharpe', fx(minSh(p), 2), true]],
      tip: (p, x) => `Sh(all) = <b>${x.toFixed(2)}</b><br>GRS ${g(x, p).toFixed(2)}`
    });
  }


  /* @@V-2-2@@ */
  /* V.2.2  Fama–MacBeth coverage and the Shanken correction */
  {
    const Phi = W.__normal.Phi;
    const cov = (c, p) => { const T = 12 * p.T, vf = p.sf * p.sf / T, ve = p.se * p.se / (T * p.N * p.vb), vfm = vf + ve, vtrue = (1 + c) * ve + vf; return 2 * Phi(1.96 * Math.sqrt(vfm / vtrue)) - 1; };
    W['shanken'] = W.__line({
      title: 'When do Fama–MacBeth standard errors mislead?', prefix: 'sk',
      sub: 'Coverage of nominal 95% Fama–MacBeth intervals when the true variance is $(1 + \\lambda^2/\\sigma_f^2)$ times the non-factor part plus $\\sigma_f^2/T$ (Shanken 1992), against the factor’s squared Sharpe ratio; non-factor variance $\\approx\\sigma_\\varepsilon^2/(TN\\,\\var(\\beta))$.',
      legend: [['Fama–MacBeth coverage', 'var(--series1)'], ['Nominal 95%', 'var(--ink2)', '2 4']],
      sliders: [{ id: 'sk-f', key: 'sf', label: 'Factor volatility σ_f (monthly)', min: 0.002, max: 0.06, step: 0.001, value: 0.004, fmt: v => pct(v, 1) },
                { id: 'sk-e', key: 'se', label: 'Residual volatility σ_ε (monthly)', min: 0.01, max: 0.08, step: 0.005, value: 0.04, fmt: v => pct(v, 1) },
                { id: 'sk-v', key: 'vb', label: 'Cross-sectional variance of betas', min: 0.02, max: 6, step: 0.01, value: 4.1, fmt: v => v.toFixed(2) },
                { id: 'sk-n', key: 'N', label: 'Number of assets N', min: 5, max: 200, step: 1, value: 25, fmt: v => v.toFixed(0) },
                { id: 'sk-t', key: 'T', label: 'Sample length (years)', min: 10, max: 80, step: 1, value: 30, fmt: v => v.toFixed(0) },
                { id: 'sk-c', key: 'c', label: 'Squared Sharpe ratio λ²/σ_f² (marker)', min: 0, max: 5, step: 0.01, value: 1, fmt: v => v.toFixed(2) }],
      x: () => [0, 5], xl: 'Factor squared Sharpe ratio λ²/σ_f² (monthly)', yl: 'Coverage', xf: v => v.toFixed(0), yf: v => (100 * v).toFixed(0) + '%', ylim: () => [0.4, 1],
      series: p => { const a = []; for (let k = 0; k <= 100; k++) { const c = 5 * k / 100; a.push([c, cov(c, p)]); } return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: [[0, 0.95], [5, 0.95]], color: 'var(--ink2)', dash: '2 4', width: 1 }]; },
      marks: p => [{ x: p.c, y: cov(p.c, p), color: 'var(--series1)', label: 'coverage' }, { x: 0.016, y: cov(0.016, p), color: 'var(--series2)', label: 'market' }],
      readout: p => [['FM coverage at marker', pct(cov(p.c, p), 1), true], ['SE inflation factor', fx(Math.sqrt((1 + p.c) * (p.se * p.se / (p.N * p.vb)) + p.sf * p.sf) / Math.sqrt(p.se * p.se / (p.N * p.vb) + p.sf * p.sf), 2), true]],
      tip: (p, x) => `λ²/σ² = <b>${x.toFixed(2)}</b><br>coverage ${pct(cov(x, p), 1)}`
    });
  }


  /* @@V-2-3@@ */
  /* V.2.3  J-test power against pricing errors */
  {
    const Phi = W.__normal.Phi, chiq = n => n * Math.pow(1 - 2 / (9 * n) + 1.645 * Math.sqrt(2 / (9 * n)), 3);
    const pw = (a, p) => { const df = p.N - 1, d = 12 * p.T * 2 * a * a / (p.se * p.se), c = chiq(df); return 1 - Phi((c - (df + d)) / Math.sqrt(2 * (df + 2 * d))); };
    W['jtest'] = W.__line({
      title: 'Power of the GMM overidentification test', prefix: 'jt',
      sub: 'Approximate power of the $J$ test ($\\chi^2_{N-1}$, 5% level) when two of $N$ assets have monthly pricing errors $\\pm\\alpha$ with residual volatility $\\sigma_\\varepsilon$: noncentrality $T\\cdot2\\alpha^2/\\sigma_\\varepsilon^2$, normal approximation to the noncentral chi-square.',
      legend: [['Power', 'var(--series1)'], ['Size 5%', 'var(--ink2)', '2 4']],
      sliders: [{ id: 'jt-n', key: 'N', label: 'Number of test assets N', min: 3, max: 100, step: 1, value: 10, fmt: v => v.toFixed(0) },
                { id: 'jt-t', key: 'T', label: 'Sample length (years)', min: 10, max: 100, step: 1, value: 50, fmt: v => v.toFixed(0) },
                { id: 'jt-e', key: 'se', label: 'Residual volatility (monthly)', min: 0.01, max: 0.08, step: 0.005, value: 0.03, fmt: v => pct(v, 1) },
                { id: 'jt-a', key: 'a', label: 'Pricing error α (marker, monthly)', min: 0, max: 0.01, step: 0.0005, value: 0.003, fmt: v => pct(v, 2) }],
      x: () => [0, 0.01], xl: 'Pricing error on two assets (monthly)', yl: 'Rejection probability', xf: v => (100 * v).toFixed(1) + '%', yf: v => v.toFixed(1), ylim: () => [0, 1],
      series: p => { const a = []; for (let k = 0; k <= 100; k++) { const x = 0.01 * k / 100; a.push([x, Math.max(pw(x, p), 0.05)]); } return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: [[0, 0.05], [0.01, 0.05]], color: 'var(--ink2)', dash: '2 4', width: 1 }]; },
      marks: p => [{ x: p.a, y: Math.max(pw(p.a, p), 0.05), color: 'var(--series1)', label: 'power' }, { x: 0, y: 0.05, color: 'var(--ink2)' }],
      readout: p => [['Power at marker', pct(Math.max(pw(p.a, p), 0.05), 0), true], ['Noncentrality', fx(12 * p.T * 2 * p.a * p.a / (p.se * p.se), 1)], ['5% critical value', fx(chiq(p.N - 1), 1)]],
      tip: (p, x) => `α = <b>${pct(x, 2)}</b><br>power ${pct(Math.max(pw(x, p), 0.05), 0)}`
    });
  }

  /* @@V-2-4@@ */
  /* V.2.4  Useless factors: spurious significance rises with the sample */
  {
    const Phi = W.__normal.Phi;
    const prob = (T, p) => { const s = 1 + Math.pow(p.c, 2) * T / 120; return 2 * Phi(-1.96 / Math.sqrt(s)); };
    W['useless'] = W.__line({
      title: 'Useless factors look priced, more so with more data', prefix: 'us',
      sub: 'Stylized rejection rate of the Fama–MacBeth test of $\\lambda = 0$ for a useless factor when the $t$-statistic’s dispersion grows like $\\sqrt{1 + c^2T/120}$ (Kan–Zhang divergence; $c$ calibrated to the simulation), against the sample length; the test of $\\beta = 0$ keeps its 5% size.',
      legend: [['FM test of λ = 0', 'var(--series1)'], ['F test of β = 0', 'var(--series2)', '5 4']],
      sliders: [{ id: 'us-c', key: 'c', label: 'Misspecification strength c', min: 0, max: 1.5, step: 0.01, value: 0.66, fmt: v => v.toFixed(2) },
                { id: 'us-t', key: 'T', label: 'Sample length (months, marker)', min: 60, max: 2400, step: 12, value: 360, fmt: v => v.toFixed(0) }],
      x: () => [60, 2400], xl: 'Sample length T (months)', yl: 'Rejection probability', xf: v => v.toFixed(0), yf: v => v.toFixed(1), ylim: () => [0, 1],
      series: p => { const a = []; for (let k = 0; k <= 100; k++) { const T = 60 + 2340 * k / 100; a.push([T, prob(T, p)]); } return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: [[60, 0.05], [2400, 0.05]], color: 'var(--series2)', dash: '5 4', width: 2 }]; },
      marks: p => [{ x: p.T, y: prob(p.T, p), color: 'var(--series1)', label: 'FM' }, { x: p.T, y: 0.05, color: 'var(--series2)' }],
      readout: p => [['FM rejection rate', pct(prob(p.T, p), 0), true], ['Test of β = 0', '5%'], ['Sample (years)', fx(p.T / 12, 0)]],
      tip: (p, x) => `T = <b>${x.toFixed(0)}</b><br>FM rejects ${pct(prob(x, p), 0)}`
    });
  }


  /* @@V-2-5@@ */
  /* V.2.5  Overfitting of in-sample Sharpe ratios as factors are added */
  {
    const truth = k => { const s = [0.0123, 0.01, 0.01]; let v = 0; for (let j = 0; j < Math.min(k, 3); j++) v += s[j]; return v; };   // monthly Sh^2 contributions of the true factors
    const exp = (k, p) => { const T = 12 * p.T; return T / (T - k - 2) * (truth(k) + k / T); };
    const adj = (k, p) => { const T = 12 * p.T; return (T - k - 2) / T * exp(k, p) - k / T; };
    W['sh-bias'] = W.__line({
      title: 'In-sample Sharpe ratios reward redundant factors', prefix: 'sbi',
      sub: 'Expected in-sample squared maximum Sharpe ratio (annualized) of models with $K$ factors when only the first three are priced, $\\frac T{T-K-2}(Sh^2 + K/T)$, and the bias-adjusted estimate; true squared Sharpe ratios as in the simulation.',
      legend: [['Expected in-sample Sh²', 'var(--series1)'], ['Adjusted Sh²', 'var(--series2)', '5 4'], ['True Sh²', 'var(--ink2)', '2 4']],
      sliders: [{ id: 'sbi-t', key: 'T', label: 'Sample length (years)', min: 5, max: 100, step: 1, value: 50, fmt: v => v.toFixed(0) },
                { id: 'sbi-k', key: 'K', label: 'Number of factors K (marker)', min: 1, max: 20, step: 1, value: 5, fmt: v => v.toFixed(0) }],
      x: () => [1, 20], xl: 'Number of factors K', yl: 'Annualized squared Sharpe ratio', xf: v => v.toFixed(0), yf: v => v.toFixed(1), ylim: p => [0, Math.max(0.8, 12 * exp(20, p) * 1.05)],
      series: p => { const a = [], b = [], c = []; for (let k = 1; k <= 20; k++) { a.push([k, 12 * exp(k, p)]); b.push([k, 12 * adj(k, p)]); c.push([k, 12 * truth(k)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: c, color: 'var(--ink2)', dash: '2 4', width: 1.2 }]; },
      marks: p => [{ x: p.K, y: 12 * exp(p.K, p), color: 'var(--series1)', label: 'in-sample' }, { x: p.K, y: 12 * truth(p.K), color: 'var(--ink2)' }],
      readout: p => [['Expected in-sample Sh²', fx(12 * exp(p.K, p), 3), true], ['True Sh²', fx(12 * truth(p.K), 3)], ['Overfitting bias', fx(12 * (exp(p.K, p) - truth(p.K)), 3), true]],
      tip: (p, x) => { const k = Math.max(1, Math.min(20, Math.round(x))); return `K = <b>${k}</b><br>in-sample ${(12 * exp(k, p)).toFixed(3)} · true ${(12 * truth(k)).toFixed(3)}`; }
    });
  }


  /* @@V-3-1@@ */
  /* V.3.1  Daniel–Titman test: spread of the characteristic-balanced, loading-sorted portfolio */
  {
    const spr = (rho, w, p) => { const sw = Math.sqrt(1 - rho * rho), sn = 0.10 / (0.03 * Math.sqrt(12 * p.y)), rel = sw * sw / (sw * sw + sn * sn); return w * p.l * 2.318 * sw * Math.sqrt(rel); };
    W['dt-test'] = W.__line({
      title: 'Characteristics or covariances? The Daniel–Titman test', prefix: 'dtt',
      sub: 'Approximate expected monthly return of a portfolio long high-loading and short low-loading stocks (top and bottom 30%) with the same book-to-market, against the correlation between value-factor loadings and the characteristic; loadings estimated with noise from $y$ years of data (idiosyncratic vol 10%, factor vol 3% monthly).',
      legend: [['Risk (premium on loadings)', 'var(--series1)'], ['Mixture', 'var(--series2)', '5 4'], ['Characteristic', 'var(--series3)']],
      sliders: [{ id: 'dtt-l', key: 'l', label: 'Premium per unit λ (monthly)', min: 0.001, max: 0.01, step: 0.0005, value: 0.004, fmt: v => pct(v, 2) },
                { id: 'dtt-w', key: 'w', label: 'Mixture weight on loadings', min: 0, max: 1, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'dtt-y', key: 'y', label: 'Years to estimate loadings', min: 2, max: 30, step: 1, value: 10, fmt: v => v.toFixed(0) },
                { id: 'dtt-r', key: 'rho', label: 'Corr(loading, characteristic) (marker)', min: 0, max: 0.99, step: 0.01, value: 0.6, fmt: v => v.toFixed(2) }],
      x: () => [0, 0.99], xl: 'Correlation of loadings with book-to-market', yl: 'Balanced spread (% per month)', xf: v => v.toFixed(1), yf: v => (100 * v).toFixed(1), ylim: p => [0, Math.max(0.004, 2.5 * p.l)],
      series: p => { const a = [], b = [], c = []; for (let k = 0; k <= 99; k++) { const r = k / 100; a.push([r, spr(r, 1, p)]); b.push([r, spr(r, p.w, p)]); c.push([r, 0]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: c, color: 'var(--series3)', width: 2 }]; },
      marks: p => [{ x: p.rho, y: spr(p.rho, 1, p), color: 'var(--series1)', label: 'risk' }, { x: p.rho, y: spr(p.rho, p.w, p), color: 'var(--series2)' }],
      readout: p => [['Spread if risk', pct(spr(p.rho, 1, p), 2), true], ['Spread if mixture', pct(spr(p.rho, p.w, p), 2)], ['Spread if characteristic', '≈ 0']],
      tip: (p, x) => `ρ = <b>${x.toFixed(2)}</b><br>risk ${pct(spr(x, 1, p), 2)}`
    });
  }


  /* @@V-3-2@@ */
  /* V.3.2  Momentum: market betas of winners, losers and WML against the past market return */
  {
    const K = 1.755;
    const leg = (M, p) => p.sb * p.sb * M * K / Math.sqrt(p.sb * p.sb * M * M + p.se * p.se);
    W['mom-beta'] = W.__line({
      title: 'Why momentum crashes: selecting on past returns selects on beta', prefix: 'mbt',
      sub: 'Average market beta of the top and bottom deciles of past returns, and of the long–short strategy, when formation returns are $\\beta_iM + e_i$ with dispersion in betas $\\sigma_\\beta$ and idiosyncratic formation-period volatility $\\sigma_e$; mean beta 1.',
      legend: [['Past winners', 'var(--series1)'], ['Past losers', 'var(--series3)'], ['WML (winners − losers)', 'var(--series2)', '6 4']],
      sliders: [{ id: 'mbt-sb', key: 'sb', label: 'Dispersion of betas σβ', min: 0.1, max: 1.5, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'mbt-se', key: 'se', label: 'Idiosyncratic formation vol σe', min: 0.1, max: 0.8, step: 0.05, value: 0.4, fmt: v => v.toFixed(2) },
                { id: 'mbt-m', key: 'M', label: 'Past market return M (marker)', min: -0.6, max: 0.6, step: 0.02, value: -0.3, fmt: v => pct(v, 0) }],
      x: () => [-0.6, 0.6], xl: 'Market return over the formation period', yl: 'Market beta', xf: v => pct(v, 0), yf: v => v.toFixed(1),
      ylim: p => [Math.min(-2 * K * p.sb, 1 - K * p.sb) - 0.2, Math.max(2 * K * p.sb, 1 + K * p.sb) + 0.2], zero: true,
      series: p => { const a = [], b = [], c = []; for (let k = 0; k <= 120; k++) { const M = -0.6 + k / 100, l = leg(M, p); a.push([M, 1 + l]); b.push([M, 1 - l]); c.push([M, 2 * l]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series3)', width: 2.5 }, { pts: c, color: 'var(--series2)', dash: '6 4', width: 2 }]; },
      marks: p => { const l = leg(p.M, p); return [{ x: p.M, y: 1 + l, color: 'var(--series1)' }, { x: p.M, y: 1 - l, color: 'var(--series3)' }, { x: p.M, y: 2 * l, color: 'var(--series2)', label: 'WML' }]; },
      readout: p => { const l = leg(p.M, p); return [['Winner beta', fx(1 + l, 2)], ['Loser beta', fx(1 - l, 2)], ['WML beta', fx(2 * l, 2), true], ['WML if market +20%', pct(0.2 * 2 * l, 1)]]; },
      tip: (p, x) => { const l = leg(x, p); return `M = <b>${pct(x, 0)}</b><br>WML beta ${fx(2 * l, 2)}`; }
    });
  }


  /* @@V-3-3@@ */
  /* V.3.3  q-theory: expected return against investment for three profitability levels */
  {
    const er = (P, i, p) => P / (1 + p.a * i) - 1;
    W['q-invest'] = W.__line({
      title: 'Investment and expected returns in the q-theory', prefix: 'qiv',
      sub: 'Expected stock return $\\E[\\Pi]/(1 + a\\,I/A) - 1$ against the investment rate for expected gross profitability (payoff per unit of capital) of $\\Pi - 0.1$, $\\Pi$ and $\\Pi + 0.1$.',
      legend: [['Higher profitability', 'var(--series1)'], ['Baseline', 'var(--series2)'], ['Lower profitability', 'var(--series3)']],
      sliders: [{ id: 'qiv-a', key: 'a', label: 'Adjustment cost a', min: 0.1, max: 3, step: 0.1, value: 0.5, fmt: v => v.toFixed(1) },
                { id: 'qiv-P', key: 'P', label: 'Expected profitability Π', min: 1.05, max: 1.4, step: 0.01, value: 1.2, fmt: v => v.toFixed(2) },
                { id: 'qiv-i', key: 'i', label: 'Investment rate I/A (marker)', min: 0, max: 0.4, step: 0.01, value: 0.1, fmt: v => pct(v, 0) }],
      x: () => [0, 0.4], xl: 'Investment rate I/A', yl: 'Expected return', xf: v => pct(v, 0), yf: v => pct(v, 0), zero: true,
      ylim: p => [Math.min(0, er(p.P - 0.1, 0.4, p)) - 0.02, p.P + 0.1 - 1 + 0.02],
      series: p => [0.1, 0, -0.1].map((d, j) => { const pts = []; for (let k = 0; k <= 80; k++) { const i = k / 200; pts.push([i, er(p.P + d, i, p)]); }
        return { pts, color: ['var(--series1)', 'var(--series2)', 'var(--series3)'][j], width: j === 1 ? 2.5 : 2 }; }),
      marks: p => [{ x: p.i, y: er(p.P, p.i, p), color: 'var(--series2)', label: 'firm' }, { x: p.i, y: er(p.P + 0.1, p.i, p), color: 'var(--series1)' }],
      readout: p => [['Expected return', pct(er(p.P, p.i, p), 1), true], ['Marginal q', fx(1 + p.a * p.i, 2)], ['Return if I/A +10pp', pct(er(p.P, p.i + 0.1, p), 1)]],
      tip: (p, x) => `I/A = <b>${pct(x, 0)}</b><br>E[R] ${pct(er(p.P, x, p), 1)}`
    });
  }


  /* @@V-3-4@@ */
  /* V.3.4  Security market line under leverage constraints and the BAB premium */
  {
    const con = (b, p) => p.psi + b * (p.lam - p.psi);
    W['bab-sml'] = W.__line({
      title: 'Leverage constraints flatten the security market line', prefix: 'bsm',
      sub: 'Expected excess return against beta under the CAPM ($\\beta\\lambda$) and with leverage constraints ($\\psi + \\beta(\\lambda - \\psi)$); annual rates. The vertical gap at each beta is the CAPM alpha $\\psi(1 - \\beta)$.',
      legend: [['CAPM', 'var(--series1)', '5 4'], ['With leverage constraints', 'var(--series2)']],
      sliders: [{ id: 'bsm-l', key: 'lam', label: 'Market premium λ', min: 0.02, max: 0.1, step: 0.005, value: 0.06, fmt: v => pct(v, 1) },
                { id: 'bsm-p', key: 'psi', label: 'Constraint tightness ψ', min: 0, max: 0.06, step: 0.005, value: 0.03, fmt: v => pct(v, 1) },
                { id: 'bsm-bl', key: 'bl', label: 'Low-beta portfolio βL', min: 0.3, max: 1, step: 0.05, value: 0.7, fmt: v => v.toFixed(2) },
                { id: 'bsm-bh', key: 'bh', label: 'High-beta portfolio βH', min: 1, max: 2, step: 0.05, value: 1.4, fmt: v => v.toFixed(2) }],
      x: () => [0, 2], xl: 'Market beta', yl: 'Expected excess return', xf: v => v.toFixed(1), yf: v => pct(v, 0), ylim: p => [0, Math.max(2 * p.lam, con(2, p)) * 1.05],
      series: p => [{ pts: [[0, 0], [2, 2 * p.lam]], color: 'var(--series1)', dash: '5 4', width: 2 }, { pts: [[0, con(0, p)], [2, con(2, p)]], color: 'var(--series2)', width: 2.5 }],
      marks: p => [{ x: p.bl, y: con(p.bl, p), color: 'var(--series2)', label: 'low β' }, { x: p.bh, y: con(p.bh, p), color: 'var(--series2)', label: 'high β' }],
      readout: p => [['BAB expected return', pct(p.psi * (1 / p.bl - 1 / p.bh), 2), true], ['Alpha, low β', pct(p.psi * (1 - p.bl), 2)], ['Alpha, high β', pct(p.psi * (1 - p.bh), 2)]],
      tip: (p, x) => `β = <b>${x.toFixed(2)}</b><br>alpha ${pct(p.psi * (1 - x), 2)}`
    });
  }


  /* @@V-3-5@@ */
  /* V.3.5  Winner's curse: expected published t-statistic against the true t-value */
  {
    const N = W.__normal;
    const pub = (tau, c) => tau + N.phi(c - tau) / Math.max(1e-12, 1 - N.Phi(c - tau));
    W['winners-curse'] = W.__line({
      title: 'The winner’s curse in published factors', prefix: 'wcu',
      sub: 'Expected $t$-statistic of a factor that is published only if its sample $t$ exceeds the hurdle, against its true $t$-value; out-of-sample estimates lie on the 45-degree line on average.',
      legend: [['Hurdle c (slider)', 'var(--series1)'], ['Hurdle 3.0', 'var(--series2)'], ['Out of sample (true t)', 'var(--ink2)', '4 4']],
      sliders: [{ id: 'wcu-c', key: 'c', label: 'Publication hurdle c', min: 1.0, max: 4.0, step: 0.02, value: 1.96, fmt: v => v.toFixed(2) },
                { id: 'wcu-t', key: 't', label: 'True t-value (marker)', min: 0, max: 5, step: 0.1, value: 2, fmt: v => v.toFixed(1) }],
      x: () => [0, 5], xl: 'True t-value', yl: 'Expected published t', xf: v => v.toFixed(0), yf: v => v.toFixed(0), ylim: () => [0, 6],
      series: p => { const a = [], b = []; for (let k = 0; k <= 100; k++) { const t = k / 20; a.push([t, pub(t, p.c)]); b.push([t, pub(t, 3)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', width: 2 }, { pts: [[0, 0], [5, 5]], color: 'var(--ink2)', dash: '4 4', width: 1.5 }]; },
      marks: p => [{ x: p.t, y: pub(p.t, p.c), color: 'var(--series1)', label: 'published' }, { x: p.t, y: p.t, color: 'var(--ink2)' }],
      readout: p => { const e = pub(p.t, p.c); return [['Published t', fx(e, 2)], ['Out-of-sample decline', pct(1 - p.t / e, 0), true], ['P(published)', pct(1 - N.Phi(p.c - p.t), 0)]]; },
      tip: (p, x) => `true t = <b>${x.toFixed(1)}</b><br>published ${fx(pub(x, p.c), 2)}`
    });
  }


  /* @@V-4-1@@ */
  /* V.4.1  Stambaugh bias in predictive regressions against predictor persistence */
  {
    const bias = (rho, T, p) => -(p.ruv * p.k) * (1 + 3 * rho) / T;
    W['stambaugh'] = W.__line({
      title: 'Stambaugh bias in predictive regressions', prefix: 'stb',
      sub: 'Approximate bias $-\\gamma(1 + 3\\rho)/T$ in the least squares slope of returns on a lagged predictor, with $\\gamma = \\rho_{uv}\\sigma_u/\\sigma_v$, against the predictor\'s persistence $\\rho$.',
      legend: [['Sample length T', 'var(--series1)'], ['Four times as long', 'var(--series2)', '5 4']],
      sliders: [{ id: 'stb-r', key: 'ruv', label: 'Shock correlation ρuv', min: -0.99, max: 0, step: 0.01, value: -0.9, fmt: v => v.toFixed(2) },
                { id: 'stb-k', key: 'k', label: 'Volatility ratio σu/σv', min: 0.5, max: 3, step: 0.05, value: 1.2, fmt: v => v.toFixed(2) },
                { id: 'stb-T', key: 'T', label: 'Sample length T', min: 20, max: 300, step: 5, value: 75, fmt: v => v.toFixed(0) },
                { id: 'stb-p', key: 'rho', label: 'Persistence ρ (marker)', min: 0, max: 0.99, step: 0.01, value: 0.95, fmt: v => v.toFixed(2) }],
      x: () => [0, 0.99], xl: 'Persistence of the predictor ρ', yl: 'Bias in the slope', xf: v => v.toFixed(1), yf: v => v.toFixed(2),
      ylim: p => [0, Math.max(0.01, 1.1 * bias(0.99, p.T, p))],
      series: p => { const a = [], b = []; for (let j = 0; j <= 99; j++) { const r = j / 100; a.push([r, bias(r, p.T, p)]); b.push([r, bias(r, 4 * p.T, p)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }]; },
      marks: p => [{ x: p.rho, y: bias(p.rho, p.T, p), color: 'var(--series1)', label: 'T' }, { x: p.rho, y: bias(p.rho, 4 * p.T, p), color: 'var(--series2)' }],
      readout: p => [['Bias in ρ̂', fx(-(1 + 3 * p.rho) / p.T, 3)], ['Bias in slope', fx(bias(p.rho, p.T, p), 3), true], ['Variance removed', pct(p.ruv * p.ruv, 0)]],
      tip: (p, x) => `ρ = <b>${x.toFixed(2)}</b><br>bias ${fx(bias(x, p.T, p), 3)}`
    });
  }


  /* @@V-4-2@@ */
  /* V.4.2  Expected out-of-sample R-squared against the population R-squared */
  {
    const eos = (R2, tau) => R2 - (1 - R2) / tau;
    W['oos-r2'] = W.__line({
      title: 'Why good predictors lose out of sample', prefix: 'oos',
      sub: 'Approximate expected out-of-sample $R^2$, $R^2 - (1 - R^2)/\\tau$, of a correctly specified predictive regression estimated on $\\tau$ months, against its population $R^2$.',
      legend: [['Window τ', 'var(--series1)'], ['Window 4τ', 'var(--series2)', '5 4'], ['Population R² (no estimation error)', 'var(--ink2)', '3 3']],
      sliders: [{ id: 'oos-t', key: 'tau', label: 'Estimation window τ (months)', min: 60, max: 600, step: 12, value: 240, fmt: v => v.toFixed(0) },
                { id: 'oos-s', key: 'S', label: 'Monthly Sharpe ratio S', min: 0.05, max: 0.3, step: 0.005, value: 0.11, fmt: v => v.toFixed(3) },
                { id: 'oos-r', key: 'R2', label: 'Population R² (marker)', min: 0, max: 0.03, step: 0.0005, value: 0.005, fmt: v => pct(v, 2) }],
      x: () => [0, 0.03], xl: 'Population R²', yl: 'Expected out-of-sample R²', xf: v => pct(v, 1), yf: v => pct(v, 1), zero: true,
      ylim: p => [-1 / p.tau - 0.002, 0.032],
      series: p => { const a = [], b = []; for (let k = 0; k <= 60; k++) { const R = k * 0.0005; a.push([R, eos(R, p.tau)]); b.push([R, eos(R, 4 * p.tau)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: [[0, 0], [0.03, 0.03]], color: 'var(--ink2)', dash: '3 3', width: 1.5 }]; },
      marks: p => [{ x: p.R2, y: eos(p.R2, p.tau), color: 'var(--series1)', label: 'τ' }, { x: p.R2, y: eos(p.R2, 4 * p.tau), color: 'var(--series2)' }],
      readout: p => [['Expected R²_OS', pct(eos(p.R2, p.tau), 2), true], ['Break-even R²', pct(1 / (p.tau + 1), 2)], ['Timing gain if known', pct(p.R2 * (1 + p.S * p.S) / (p.S * p.S * (1 - p.R2)), 0)]],
      tip: (p, x) => `R² = <b>${pct(x, 2)}</b><br>R²_OS ${pct(eos(x, p.tau), 2)}`
    });
  }


  /* @@V-4-3@@ */
  /* V.4.3  Discount-rate share of unexpected return variance against persistence of expected returns */
  {
    const RHO = 0.96;
    const mult = phi => RHO / (1 - RHO * phi);
    const share = (phi, se, p) => { const v = Math.pow(mult(phi) * se, 2); return v / (v + p.sd * p.sd); };
    W['news-share'] = W.__line({
      title: 'Persistence turns small expected-return shocks into most of return variance', prefix: 'nsh',
      sub: 'Share of unexpected return variance due to discount-rate news, $\\var(N_{DR})/(\\var(N_{DR}) + \\sigma_d^2)$ with $N_{DR} = \\rho\\eta/(1 - \\rho\\phi)$ and $\\rho = 0.96$, for expected-return shock volatilities of half, one and two times $\\sigma_\\eta$.',
      legend: [['σ_η / 2', 'var(--series3)'], ['σ_η', 'var(--series1)'], ['2 σ_η', 'var(--series2)']],
      sliders: [{ id: 'nsh-e', key: 'se', label: 'Expected-return shock vol σ_η', min: 0.002, max: 0.03, step: 0.001, value: 0.01, fmt: v => pct(v, 1) },
                { id: 'nsh-d', key: 'sd', label: 'Dividend news vol σ_d', min: 0.05, max: 0.2, step: 0.01, value: 0.1, fmt: v => pct(v, 0) },
                { id: 'nsh-p', key: 'phi', label: 'Persistence φ (marker)', min: 0, max: 0.99, step: 0.01, value: 0.94, fmt: v => v.toFixed(2) }],
      x: () => [0, 0.99], xl: 'Persistence of expected returns φ', yl: 'Discount-rate share', xf: v => v.toFixed(1), yf: v => pct(v, 0), ylim: () => [0, 1],
      series: p => [0.5, 1, 2].map((k, j) => { const pts = []; for (let i = 0; i <= 99; i++) { const f = i / 100; pts.push([f, share(f, k * p.se, p)]); }
        return { pts, color: ['var(--series3)', 'var(--series1)', 'var(--series2)'][j], width: k === 1 ? 2.5 : 2 }; }),
      marks: p => [{ x: p.phi, y: share(p.phi, p.se, p), color: 'var(--series1)', label: 'σ_η' }, { x: p.phi, y: share(p.phi, 2 * p.se, p), color: 'var(--series2)' }],
      readout: p => [['Price impact of +1pp', pct(-mult(p.phi) * 0.01, 1)], ['Vol of DR news', pct(mult(p.phi) * p.se, 1)], ['DR share', pct(share(p.phi, p.se, p), 0), true]],
      tip: (p, x) => `φ = <b>${x.toFixed(2)}</b><br>DR share ${pct(share(x, p.se, p), 0)}`
    });
  }


  /* @@V-4-4@@ */
  /* V.4.4  GARCH(1,1) volatility forecasts and the term structure of volatility */
  {
    const fc = (h, p) => { const lr = p.v * p.v / 252, s1 = lr * p.k * p.k; return lr + Math.pow(p.p, h - 1) * (s1 - lr); };   // daily variance forecast
    const term = (h, p) => { let s = 0; for (let j = 1; j <= h; j++) s += fc(j, p); return Math.sqrt(252 * s / h); };
    W['garch-term'] = W.__line({
      title: 'GARCH forecasts revert to the long-run level', prefix: 'gtm',
      sub: 'Annualized forecasts of daily volatility $h$ days ahead, $\\bar\\sigma^2 + p^{h-1}(\\sigma^2_{t+1} - \\bar\\sigma^2)$, and the annualized volatility of the cumulative return to horizon $h$.',
      legend: [['Daily volatility h days ahead', 'var(--series1)'], ['Volatility to horizon h', 'var(--series2)', '5 4'], ['Long-run level', 'var(--ink2)', '3 3']],
      sliders: [{ id: 'gtm-v', key: 'v', label: 'Long-run annual volatility', min: 0.05, max: 0.4, step: 0.01, value: 0.16, fmt: v => pct(v, 0) },
                { id: 'gtm-k', key: 'k', label: 'Current vol / long-run', min: 0.5, max: 3, step: 0.05, value: 2, fmt: v => v.toFixed(2) + '×' },
                { id: 'gtm-p', key: 'p', label: 'Persistence α + β', min: 0.9, max: 0.999, step: 0.001, value: 0.98, fmt: v => v.toFixed(3) },
                { id: 'gtm-a', key: 'a', label: 'Reaction α (for kurtosis)', min: 0.01, max: 0.2, step: 0.01, value: 0.08, fmt: v => v.toFixed(2) }],
      x: () => [1, 250], xl: 'Horizon (trading days)', yl: 'Annualized volatility', xf: v => v.toFixed(0), yf: v => pct(v, 0),
      ylim: p => [0, Math.max(p.v, p.v * p.k) * 1.1],
      series: p => { const a = [], b = []; for (let h = 1; h <= 250; h += 3) { a.push([h, Math.sqrt(252 * fc(h, p))]); b.push([h, term(h, p)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: [[1, p.v], [250, p.v]], color: 'var(--ink2)', dash: '3 3', width: 1.5 }]; },
      marks: p => [{ x: 21, y: term(21, p), color: 'var(--series2)', label: '1 month' }, { x: 21, y: Math.sqrt(252 * fc(21, p)), color: 'var(--series1)' }],
      readout: p => { const d = 1 - p.p * p.p - 2 * p.a * p.a; return [['Half-life (days)', (Math.log(0.5) / Math.log(p.p)).toFixed(0)], ['Kurtosis', d > 0 ? fx(3 * (1 - p.p * p.p) / d, 1) : '∞'], ['1-month volatility', pct(term(21, p), 1), true]]; },
      tip: (p, x) => { const h = Math.max(1, Math.round(x)); return `h = <b>${h}</b> days<br>vol to h ${pct(term(h, p), 1)}`; }
    });
  }


  /* @@V-4-5@@ */
  /* V.4.5  Sharpe-ratio gains from volatility management against the elasticity of the premium to variance */
  {
    const man = (th, p) => Math.exp((1 - 2 * th) * p.s * p.s / 2), opt = (th, p) => Math.exp((1 - th) * (1 - th) * p.s * p.s / 2);
    W['vol-timing'] = W.__line({
      title: 'When does volatility management pay?', prefix: 'vtm',
      sub: 'Sharpe ratio relative to a constant market position when the premium is $\\mu_t \\propto \\sigma_t^{2\\theta}$ and log variance is normal with standard deviation $s$: volatility-managed ($w_t \\propto 1/\\sigma_t^2$) and optimally timed ($w_t \\propto \\mu_t/\\sigma_t^2$).',
      legend: [['Volatility-managed', 'var(--series1)'], ['Optimal timing', 'var(--series2)', '5 4'], ['Constant position', 'var(--ink2)', '3 3']],
      sliders: [{ id: 'vtm-s', key: 's', label: 'Dispersion of log variance s', min: 0.1, max: 1.2, step: 0.05, value: 0.6, fmt: v => v.toFixed(2) },
                { id: 'vtm-t', key: 'th', label: 'Elasticity θ (marker)', min: 0, max: 1.2, step: 0.05, value: 1, fmt: v => v.toFixed(2) }],
      x: () => [0, 1.2], xl: 'Elasticity of the premium to variance θ', yl: 'Sharpe ratio relative to constant', xf: v => v.toFixed(1), yf: v => v.toFixed(2),
      ylim: p => [Math.min(0.95, man(1.2, p)) - 0.02, Math.max(man(0, p), opt(0, p)) + 0.03],
      series: p => { const a = [], b = []; for (let k = 0; k <= 60; k++) { const t = k / 50; a.push([t, man(t, p)]); b.push([t, opt(t, p)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: [[0, 1], [1.2, 1]], color: 'var(--ink2)', dash: '3 3', width: 1.5 }]; },
      marks: p => [{ x: p.th, y: man(p.th, p), color: 'var(--series1)', label: 'managed' }, { x: p.th, y: opt(p.th, p), color: 'var(--series2)' }],
      readout: p => [['Managed / constant', fx(man(p.th, p), 2), true], ['Optimal / constant', fx(opt(p.th, p), 2)], ['Break-even θ', '0.50']],
      tip: (p, x) => `θ = <b>${x.toFixed(2)}</b><br>managed ${fx(man(x, p), 2)}`
    });
  }


  /* @@V-5-1@@ */
  /* V.5.1  Out-of-sample R-squared of least squares and optimal ridge against the number of predictors */
  {
    const ols = (P, p) => p.R - (1 - p.R) * P / (1000 * p.n), rid = (P, p) => p.R * p.R / (p.R + (1 - p.R) * P / (1000 * p.n));
    W['ridge-r2'] = W.__line({
      title: 'Shrinkage keeps weak signals alive', prefix: 'rdg',
      sub: 'Expected out-of-sample $R^2$ with $p$ orthonormal predictors and $n$ observations: least squares, $R^2 - (1 - R^2)p/n$, and optimally shrunk ridge, $(R^2)^2/(R^2 + (1 - R^2)p/n)$.',
      legend: [['Least squares', 'var(--series1)'], ['Optimal ridge', 'var(--series2)'], ['Population R²', 'var(--ink2)', '3 3']],
      sliders: [{ id: 'rdg-R', key: 'R', label: 'Population R²', min: 0.001, max: 0.02, step: 0.0005, value: 0.004, fmt: v => pct(v, 2) },
                { id: 'rdg-n', key: 'n', label: 'Observations n (thousands)', min: 10, max: 1000, step: 10, value: 60, fmt: v => v.toFixed(0) + 'k' },
                { id: 'rdg-p', key: 'P', label: 'Predictors p (marker)', min: 1, max: 1000, step: 1, value: 200, fmt: v => v.toFixed(0) }],
      x: () => [1, 1000], xl: 'Number of predictors', yl: 'Out-of-sample R²', xf: v => v.toFixed(0), yf: v => pct(v, 2), zero: true,
      ylim: p => [Math.max(-p.R, ols(1000, p)) - 0.0005, p.R * 1.1],
      series: p => { const lo = -p.R - 0.0005, a = [], b = []; for (let k = 0; k <= 100; k++) { const P = 1 + k * 9.99; a.push([P, Math.max(lo, ols(P, p))]); b.push([P, rid(P, p)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', width: 2.5 }, { pts: [[1, p.R], [1000, p.R]], color: 'var(--ink2)', dash: '3 3', width: 1.5 }]; },
      marks: p => [{ x: p.P, y: Math.max(-p.R - 0.0005, ols(p.P, p)), color: 'var(--series1)', label: 'OLS' }, { x: p.P, y: rid(p.P, p), color: 'var(--series2)', label: 'ridge' }],
      readout: p => [['OLS R²_OS', pct(ols(p.P, p), 3)], ['Ridge R²_OS', pct(rid(p.P, p), 3), true], ['Optimal shrinkage c*', fx(p.R / (p.R + (1 - p.R) * p.P / (1000 * p.n)), 2)]],
      tip: (p, x) => `p = <b>${x.toFixed(0)}</b><br>OLS ${pct(ols(x, p), 3)} · ridge ${pct(rid(x, p), 3)}`
    });
  }


  /* @@V-5-2@@ */
  /* V.5.2  Power of the IPCA alpha test in managed portfolios */
  {
    const tt = (a, n, p) => a * Math.sqrt(n * 12 * p.Y) / p.s;
    W['ipca-power'] = W.__line({
      title: 'Large cross-sections make characteristic alphas easy to detect', prefix: 'ipw',
      sub: 'Expected $t$-statistic $\\Gamma_{\\alpha}\\sqrt{NT}/\\sigma_\\varepsilon$ of a characteristic-managed portfolio\'s alpha, for $N$ stocks and for $N/10$, with $T$ months of data.',
      legend: [['N stocks', 'var(--series1)'], ['N / 10 stocks', 'var(--series2)', '5 4'], ['t = 2', 'var(--ink2)', '3 3']],
      sliders: [{ id: 'ipw-n', key: 'n', label: 'Stocks N', min: 100, max: 5000, step: 100, value: 1000, fmt: v => v.toFixed(0) },
                { id: 'ipw-y', key: 'Y', label: 'Years of data', min: 5, max: 60, step: 1, value: 30, fmt: v => v.toFixed(0) },
                { id: 'ipw-s', key: 's', label: 'Idiosyncratic vol (monthly)', min: 0.05, max: 0.25, step: 0.01, value: 0.12, fmt: v => pct(v, 0) },
                { id: 'ipw-a', key: 'a', label: 'Alpha per s.d. (marker)', min: 0, max: 0.003, step: 0.0001, value: 0.002, fmt: v => (v * 1e4).toFixed(0) + ' bp' }],
      x: () => [0, 0.003], xl: 'Alpha per standard deviation of the characteristic (monthly)', yl: 'Expected t-statistic', xf: v => (v * 1e4).toFixed(0) + 'bp', yf: v => v.toFixed(0),
      ylim: p => [0, Math.max(4, tt(0.003, p.n, p) * 1.05)],
      series: p => [{ pts: [[0, 0], [0.003, tt(0.003, p.n, p)]], color: 'var(--series1)', width: 2.5 }, { pts: [[0, 0], [0.003, tt(0.003, p.n / 10, p)]], color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: [[0, 2], [0.003, 2]], color: 'var(--ink2)', dash: '3 3', width: 1.5 }],
      marks: p => [{ x: p.a, y: tt(p.a, p.n, p), color: 'var(--series1)', label: 'N' }, { x: p.a, y: tt(p.a, p.n / 10, p), color: 'var(--series2)' }],
      readout: p => [['Expected t', fx(tt(p.a, p.n, p), 1), true], ['Detectable alpha (t = 2)', (2 * p.s / Math.sqrt(p.n * 12 * p.Y) * 1e4).toFixed(1) + ' bp/mo'], ['Managed-portfolio noise', pct(p.s / Math.sqrt(p.n), 2)]],
      tip: (p, x) => `α = <b>${(x * 1e4).toFixed(0)} bp</b><br>t ${fx(tt(x, p.n, p), 1)}`
    });
  }


  /* @@V-5-3@@ */
  /* V.5.3  KNS shrinkage factors across principal components */
  {
    const dj = (j, p) => 0.0016 * Math.pow(j, -p.al);
    const tau = p => { let s = 0; for (let j = 1; j <= 50; j++) s += dj(j, p); return s; };
    const gam = (Ty, p) => { const k = p.k / Math.sqrt(12); return tau(p) / (k * k * 12 * Ty); };
    const fac = (j, Ty, p) => dj(j, p) / (dj(j, p) + gam(Ty, p));
    W['kns-shrink'] = W.__line({
      title: 'Shrinking the discount factor toward high-variance components', prefix: 'kns',
      sub: 'Shrinkage factor $d_j/(d_j + \\gamma)$ applied to the discount factor\'s loading on principal component $j$ of 50 anomaly portfolios with variances $0.0016\\,j^{-a}$, where $\\gamma = \\mathrm{tr}(\\Sigma)/(\\kappa^2T)$.',
      legend: [['T years', 'var(--series1)'], ['4T years', 'var(--series2)', '5 4']],
      sliders: [{ id: 'kns-k', key: 'k', label: 'Prior max Sharpe (annual)', min: 0.2, max: 2, step: 0.05, value: 0.85, fmt: v => v.toFixed(2) },
                { id: 'kns-t', key: 'T', label: 'Sample length T (years)', min: 5, max: 60, step: 1, value: 20, fmt: v => v.toFixed(0) },
                { id: 'kns-a', key: 'al', label: 'Eigenvalue decay a', min: 0.5, max: 2, step: 0.05, value: 1.2, fmt: v => v.toFixed(2) },
                { id: 'kns-j', key: 'j', label: 'Component j (marker)', min: 1, max: 50, step: 1, value: 10, fmt: v => v.toFixed(0) }],
      x: () => [1, 50], xl: 'Principal component (rank by variance)', yl: 'Shrinkage factor', xf: v => v.toFixed(0), yf: v => v.toFixed(1), ylim: () => [0, 1],
      series: p => { const a = [], b = []; for (let j = 1; j <= 50; j++) { a.push([j, fac(j, p.T, p)]); b.push([j, fac(j, 4 * p.T, p)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }]; },
      marks: p => [{ x: p.j, y: fac(p.j, p.T, p), color: 'var(--series1)', label: 'PC ' + p.j }, { x: p.j, y: fac(p.j, 4 * p.T, p), color: 'var(--series2)' }],
      readout: p => { let e = 0; for (let j = 1; j <= 50; j++) e += fac(j, p.T, p); return [['γ', gam(p.T, p).toExponential(1)], ['Factor on PC j', fx(fac(p.j, p.T, p), 2), true], ['Effective components', fx(e, 1)]]; },
      tip: (p, x) => { const j = Math.max(1, Math.round(x)); return `PC <b>${j}</b><br>factor ${fx(fac(j, p.T, p), 2)}`; }
    });
  }


  /* @@V-5-4@@ */
  /* V.5.4  Sharpe ratio of linear versus nonlinear discount factors */
  {
    const s1 = p => p.a * p.a / (p.s * p.s / p.n + p.f * p.f), s2 = (c, p) => (2 * c) * (2 * c) / (2 * p.s * p.s / p.n);
    const lin = p => Math.sqrt(12 * s1(p)), full = (c, p) => Math.sqrt(12 * (s1(p) + s2(c, p)));
    W['sdf-nonlin'] = W.__line({
      title: 'What a linear discount factor leaves on the table', prefix: 'sdn',
      sub: 'Annual Sharpe ratio of a discount factor built from the managed portfolio weighted by $z$ and of one that also prices the convex portfolio weighted by $z^2 - 1$, when expected returns are $a z + c(z^2 - 1)$.',
      legend: [['Linear in z', 'var(--series1)'], ['Linear and convex', 'var(--series2)']],
      sliders: [{ id: 'sdn-a', key: 'a', label: 'Linear premium a (monthly)', min: 0, max: 0.003, step: 0.0001, value: 0.001, fmt: v => (v * 1e4).toFixed(0) + ' bp' },
                { id: 'sdn-n', key: 'n', label: 'Stocks N', min: 100, max: 5000, step: 100, value: 1000, fmt: v => v.toFixed(0) },
                { id: 'sdn-s', key: 's', label: 'Idiosyncratic vol', min: 0.05, max: 0.25, step: 0.01, value: 0.12, fmt: v => pct(v, 0) },
                { id: 'sdn-f', key: 'f', label: 'Common shock on z', min: 0, max: 0.03, step: 0.001, value: 0.01, fmt: v => pct(v, 1) },
                { id: 'sdn-c', key: 'c', label: 'Convexity c (marker)', min: 0, max: 0.002, step: 0.0001, value: 0.0008, fmt: v => (v * 1e4).toFixed(0) + ' bp' }],
      x: () => [0, 0.002], xl: 'Convex component of expected returns c (monthly)', yl: 'Annual Sharpe ratio', xf: v => (v * 1e4).toFixed(0) + 'bp', yf: v => v.toFixed(1),
      ylim: p => [0, Math.max(0.5, full(0.002, p) * 1.05)],
      series: p => { const a = [], b = []; for (let k = 0; k <= 40; k++) { const c = k * 0.00005; a.push([c, lin(p)]); b.push([c, full(c, p)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', width: 2.5 }]; },
      marks: p => [{ x: p.c, y: lin(p), color: 'var(--series1)', label: 'linear' }, { x: p.c, y: full(p.c, p), color: 'var(--series2)', label: 'nonlinear' }],
      readout: p => { const tot = s1(p) + s2(p.c, p); return [['Sharpe, linear', fx(lin(p), 2)], ['Sharpe, nonlinear', fx(full(p.c, p), 2), true], ['Missed share of SR²', tot > 0 ? pct(s2(p.c, p) / tot, 0) : '0%']]; },
      tip: (p, x) => `c = <b>${(x * 1e4).toFixed(0)} bp</b><br>nonlinear ${fx(full(x, p), 2)}`
    });
  }


  /* @@V-5-5@@ */
  /* V.5.5  Double descent of the out-of-sample R-squared */
  {
    const r2 = (P, T, p) => { const Pb = p.Pb, s = 1 - Math.min(P, Pb) / Pb * p.R;
      if (P < T - 1) return Math.min(P, Pb) / Pb * p.R - s * P / (T - P - 1);
      if (P > T + 1) return T / Pb * p.R - s * T / (P - T - 1);
      return -Infinity; };
    const clip = v => Math.max(-0.1, v);
    W['double-descent'] = W.__line({
      title: 'Double descent: overfitting is worst at the interpolation threshold', prefix: 'ddc',
      sub: 'Expected out-of-sample $R^2$ of least squares ($P < T$) and ridgeless regression ($P > T$) with $P$ of $\\bar P$ isotropic features and $T$ training observations, from @eq:dd; values below $-10$ percent are clipped.',
      legend: [['Training window T', 'var(--series1)'], ['Window 4T', 'var(--series2)', '5 4']],
      sliders: [{ id: 'ddc-T', key: 'T', label: 'Training window T (months)', min: 12, max: 240, step: 12, value: 12, fmt: v => v.toFixed(0) },
                { id: 'ddc-R', key: 'R', label: 'Population R² (all features)', min: 0, max: 0.05, step: 0.001, value: 0.01, fmt: v => pct(v, 1) },
                { id: 'ddc-B', key: 'lb', label: 'True complexity log10 P̄', min: 2, max: 5, step: 0.1, value: 4, fmt: v => Math.round(Math.pow(10, v)).toLocaleString() },
                { id: 'ddc-P', key: 'lp', label: 'Features log10 P (marker)', min: 0, max: 4, step: 0.05, value: 3, fmt: v => Math.round(Math.pow(10, v)).toLocaleString() }],
      x: () => [0, 4], xl: 'Number of features P (log scale)', yl: 'Out-of-sample R²', xf: v => Math.round(Math.pow(10, v)).toLocaleString(), yf: v => pct(v, 0), zero: true, ylim: () => [-0.1, 0.02],
      series: p => { p.Pb = Math.pow(10, p.lb); const a = [], b = []; for (let k = 0; k <= 400; k++) { const lp = k / 100, P = Math.pow(10, lp); a.push([lp, clip(r2(P, p.T, p))]); b.push([lp, clip(r2(P, 4 * p.T, p))]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }]; },
      marks: p => { p.Pb = Math.pow(10, p.lb); const P = Math.pow(10, p.lp); return [{ x: p.lp, y: clip(r2(P, p.T, p)), color: 'var(--series1)', label: 'T' }, { x: p.lp, y: clip(r2(P, 4 * p.T, p)), color: 'var(--series2)' }]; },
      readout: p => { p.Pb = Math.pow(10, p.lb); const P = Math.pow(10, p.lp), v = r2(P, p.T, p); return [['Expected R²_OS', isFinite(v) ? pct(v, 2) : '−∞', true], ['Implicit shrinkage', fx(Math.min(1, p.T / P), 3)], ['Complexity P/T', fx(P / p.T, 1)]]; },
      tip: (p, x) => { p.Pb = Math.pow(10, p.lb); const P = Math.pow(10, x), v = r2(P, p.T, p); return `P = <b>${Math.round(P).toLocaleString()}</b><br>R²_OS ${isFinite(v) ? pct(v, 2) : '−∞'}`; }
    });
  }


  /* @@V-5-6@@ */
  /* V.5.6  Dilution of dictionary tone by misclassified words */
  {
    const rho = (k, n, p) => p.m * p.h / Math.sqrt(p.m * p.m * p.h * p.h + (p.m + k) / (0.002 * n));
    W['text-dilute'] = W.__line({
      title: 'Misclassified words dilute textual signals', prefix: 'txd',
      sub: 'Correlation between a dictionary score and true sentiment, $mh/\\sqrt{m^2h^2 + (m + k)/(qn)}$, against the number $k$ of neutral words in the dictionary, for $m$ sentiment words with frequency $q = 0.2\\%$ and documents of $n$ and $4n$ words.',
      legend: [['Document length n', 'var(--series1)'], ['Length 4n', 'var(--series2)', '5 4']],
      sliders: [{ id: 'txd-m', key: 'm', label: 'Sentiment words m', min: 5, max: 200, step: 5, value: 40, fmt: v => v.toFixed(0) },
                { id: 'txd-h', key: 'h', label: 'Frequency shift per s.d. h', min: 0.1, max: 2, step: 0.05, value: 1, fmt: v => v.toFixed(2) },
                { id: 'txd-n', key: 'n', label: 'Words per document n', min: 10, max: 2000, step: 10, value: 120, fmt: v => v.toFixed(0) },
                { id: 'txd-k', key: 'k', label: 'Neutral words k (marker)', min: 0, max: 500, step: 5, value: 120, fmt: v => v.toFixed(0) }],
      x: () => [0, 500], xl: 'Misclassified neutral words in the dictionary', yl: 'Correlation with sentiment', xf: v => v.toFixed(0), yf: v => v.toFixed(1), ylim: () => [0, 1],
      series: p => { const a = [], b = []; for (let k = 0; k <= 500; k += 10) { a.push([k, rho(k, p.n, p)]); b.push([k, rho(k, 4 * p.n, p)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }]; },
      marks: p => [{ x: p.k, y: rho(p.k, p.n, p), color: 'var(--series1)', label: 'n' }, { x: p.k, y: rho(p.k, 4 * p.n, p), color: 'var(--series2)' }],
      readout: p => [['Correlation', fx(rho(p.k, p.n, p), 2), true], ['Without neutral words', fx(rho(0, p.n, p), 2)], ['Signal lost', pct(1 - rho(p.k, p.n, p) / rho(0, p.n, p), 0)]],
      tip: (p, x) => `k = <b>${x.toFixed(0)}</b><br>ρ ${fx(rho(x, p.n, p), 2)}`
    });
  }


  /* @@V-6-1@@ */
  /* V.6.1  Sharpe ratio of value-momentum combinations */
  {
    const comb = (r, p) => (p.sv + p.sm) / Math.sqrt(2 * (1 + r));
    const glob = (r, p) => comb(r, p) * Math.sqrt(p.K / (1 + (p.K - 1) * p.rb));
    W['vm-combo'] = W.__line({
      title: 'Negative correlation makes value and momentum better together', prefix: 'vmc',
      sub: 'Sharpe ratio of an equal-risk value–momentum combination, $(SR_V + SR_M)/\\sqrt{2(1 + \\rho)}$, against their correlation $\\rho$, and of a global portfolio of $K$ such combinations with average cross-market correlation $\\bar\\rho$.',
      legend: [['Combination in one market', 'var(--series1)'], ['Global combination', 'var(--series2)', '5 4'], ['Better standalone', 'var(--ink2)', '3 3']],
      sliders: [{ id: 'vmc-v', key: 'sv', label: 'Value Sharpe ratio', min: 0, max: 1, step: 0.05, value: 0.4, fmt: v => v.toFixed(2) },
                { id: 'vmc-m', key: 'sm', label: 'Momentum Sharpe ratio', min: 0, max: 1, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'vmc-K', key: 'K', label: 'Markets K', min: 1, max: 12, step: 1, value: 8, fmt: v => v.toFixed(0) },
                { id: 'vmc-b', key: 'rb', label: 'Cross-market correlation', min: 0, max: 0.6, step: 0.05, value: 0.2, fmt: v => v.toFixed(2) },
                { id: 'vmc-r', key: 'r', label: 'Value–momentum ρ (marker)', min: -0.9, max: 0.9, step: 0.01, value: -0.43, fmt: v => v.toFixed(2) }],
      x: () => [-0.9, 0.9], xl: 'Correlation between value and momentum', yl: 'Sharpe ratio', xf: v => v.toFixed(1), yf: v => v.toFixed(1),
      ylim: p => [0, Math.max(1, glob(-0.9, p) * 1.05)],
      series: p => { const a = [], b = []; for (let k = 0; k <= 90; k++) { const r = -0.9 + k / 50; a.push([r, comb(r, p)]); b.push([r, glob(r, p)]); }
        const mx = Math.max(p.sv, p.sm);
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: [[-0.9, mx], [0.9, mx]], color: 'var(--ink2)', dash: '3 3', width: 1.5 }]; },
      marks: p => [{ x: p.r, y: comb(p.r, p), color: 'var(--series1)', label: 'one market' }, { x: p.r, y: glob(p.r, p), color: 'var(--series2)', label: 'global' }],
      readout: p => [['Combination', fx(comb(p.r, p), 2), true], ['Global', fx(glob(p.r, p), 2)], ['Gain over best alone', pct(comb(p.r, p) / Math.max(p.sv, p.sm, 1e-9) - 1, 0)]],
      tip: (p, x) => `ρ = <b>${x.toFixed(2)}</b><br>combination ${fx(comb(x, p), 2)}`
    });
  }


  /* @@V-6-2@@ */
  /* V.6.2  Trend-following profit as a straddle: half the squared move minus half the realized variance */
  {
    const pnl = (R, s) => 0.5 * (R * R - s * s);
    W['trend-straddle'] = W.__line({
      title: 'Trend following pays like a straddle', prefix: 'tsd',
      sub: 'Profit of a position equal to the cumulative return so far, $\\frac12(R_T^2 - \\sum_tr_t^2)$, against the total return $R_T$ over the period, when realized volatility over the period is $\\sigma$ and $2\\sigma$.',
      legend: [['Realized volatility σ', 'var(--series1)'], ['Realized volatility 2σ', 'var(--series2)', '5 4']],
      sliders: [{ id: 'tsd-s', key: 's', label: 'Realized volatility σ (period)', min: 0.05, max: 0.4, step: 0.01, value: 0.15, fmt: v => pct(v, 0) },
                { id: 'tsd-R', key: 'R', label: 'Total return R (marker)', min: -0.6, max: 0.6, step: 0.01, value: 0.3, fmt: v => pct(v, 0) }],
      x: () => [-0.6, 0.6], xl: 'Total return over the period', yl: 'Trend-following profit', xf: v => pct(v, 0), yf: v => pct(v, 0), zero: true,
      ylim: p => [-0.5 * 4 * p.s * p.s - 0.01, 0.5 * 0.36 + 0.01],
      series: p => { const a = [], b = []; for (let k = 0; k <= 120; k++) { const R = -0.6 + k / 100; a.push([R, pnl(R, p.s)]); b.push([R, pnl(R, 2 * p.s)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }]; },
      marks: p => [{ x: p.R, y: pnl(p.R, p.s), color: 'var(--series1)', label: 'σ' }, { x: p.R, y: pnl(p.R, 2 * p.s), color: 'var(--series2)' }],
      readout: p => [['Profit at σ', pct(pnl(p.R, p.s), 1), true], ['Profit at 2σ', pct(pnl(p.R, 2 * p.s), 1)], ['Break-even |move|', pct(p.s, 0)]],
      tip: (p, x) => `R = <b>${pct(x, 0)}</b><br>profit ${pct(pnl(x, p.s), 1)}`
    });
  }


  /* @@V-6-3@@ */
  /* V.6.3  Measured betas of appraisal-smoothed returns */
  {
    W['pe-smooth'] = W.__line({
      title: 'Smoothing hides market risk in private assets', prefix: 'pes',
      sub: 'Beta of reported returns $r^*_t = (1 - a)r_t + a\\,r^*_{t-1}$ on the contemporaneous market, $(1 - a)\\beta$, and summed over the current and $K$ lagged quarters, $(1 - a^{K+1})\\beta$, against the smoothing parameter $a$.',
      legend: [['Contemporaneous beta', 'var(--series1)'], ['Lagged-beta estimate', 'var(--series2)', '5 4'], ['True beta', 'var(--ink2)', '3 3']],
      sliders: [{ id: 'pes-b', key: 'b', label: 'True beta', min: 0.5, max: 2.5, step: 0.05, value: 1.5, fmt: v => v.toFixed(2) },
                { id: 'pes-K', key: 'K', label: 'Lagged quarters K', min: 0, max: 12, step: 1, value: 3, fmt: v => v.toFixed(0) },
                { id: 'pes-a', key: 'a', label: 'Smoothing a (marker)', min: 0, max: 0.95, step: 0.01, value: 0.6, fmt: v => v.toFixed(2) }],
      x: () => [0, 0.95], xl: 'Smoothing parameter a', yl: 'Measured beta', xf: v => v.toFixed(1), yf: v => v.toFixed(1), ylim: p => [0, p.b * 1.1],
      series: p => { const c = [], d = []; for (let k = 0; k <= 95; k++) { const a = k / 100; c.push([a, (1 - a) * p.b]); d.push([a, (1 - Math.pow(a, p.K + 1)) * p.b]); }
        return [{ pts: c, color: 'var(--series1)', width: 2.5 }, { pts: d, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: [[0, p.b], [0.95, p.b]], color: 'var(--ink2)', dash: '3 3', width: 1.5 }]; },
      marks: p => [{ x: p.a, y: (1 - p.a) * p.b, color: 'var(--series1)', label: 'reported' }, { x: p.a, y: (1 - Math.pow(p.a, p.K + 1)) * p.b, color: 'var(--series2)', label: 'lags' }],
      readout: p => { const v = Math.sqrt((1 - p.a) / (1 + p.a)); return [['Measured / true vol', fx(v, 2)], ['Sharpe inflation', fx(1 / v, 2) + '×'], ['Contemporaneous beta', fx((1 - p.a) * p.b, 2), true]]; },
      tip: (p, x) => `a = <b>${x.toFixed(2)}</b><br>beta ${fx((1 - x) * p.b, 2)}`
    });
  }


  /* @@VII-1-1@@ */
  /* VII.1.1  MM Proposition II with risky debt (Merton): costs of equity and debt, constant WACC */
  {
    const N = W.__normal.Phi;
    const mer = (f, p) => { const d1 = (Math.log(1 / f) + p.r + p.s * p.s / 2) / p.s, d2 = d1 - p.s, E = N(d1) - f * Math.exp(-p.r) * N(d2), D = 1 - E;
      return { E, D, rE: p.r + (p.mu - p.r) * N(d1) / E, rD: p.r + (p.mu - p.r) * (1 - N(d1)) / Math.max(D, 1e-12) }; };
    const cap = v => Math.min(0.5, v);
    W['mm-wacc'] = W.__line({
      title: 'Leverage moves risk, not value: Proposition II with risky debt', prefix: 'mmw',
      sub: 'Instantaneous expected returns on equity and debt when equity is a one-year call on assets (Merton 1974), against the face value of debt relative to asset value; the value-weighted average equals the asset return at every leverage.',
      legend: [['Cost of equity', 'var(--series1)'], ['Cost of debt', 'var(--series2)'], ['WACC', 'var(--ink2)', '3 3']],
      sliders: [{ id: 'mmw-m', key: 'mu', label: 'Expected asset return', min: 0.04, max: 0.15, step: 0.005, value: 0.08, fmt: v => pct(v, 1) },
                { id: 'mmw-s', key: 's', label: 'Asset volatility', min: 0.1, max: 0.6, step: 0.01, value: 0.3, fmt: v => pct(v, 0) },
                { id: 'mmw-r', key: 'r', label: 'Riskless rate', min: 0, max: 0.06, step: 0.005, value: 0.03, fmt: v => pct(v, 1) },
                { id: 'mmw-f', key: 'f', label: 'Face value / assets (marker)', min: 0.05, max: 1.5, step: 0.05, value: 0.8, fmt: v => v.toFixed(2) }],
      x: () => [0.05, 1.5], xl: 'Face value of debt / asset value', yl: 'Expected return', xf: v => v.toFixed(1), yf: v => pct(v, 0), ylim: () => [0, 0.5],
      series: p => { const a = [], b = []; for (let k = 0; k <= 145; k++) { const f = 0.05 + k / 100, m = mer(f, p); a.push([f, cap(m.rE)]); b.push([f, cap(m.rD)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', width: 2.5 }, { pts: [[0.05, p.mu], [1.5, p.mu]], color: 'var(--ink2)', dash: '3 3', width: 1.5 }]; },
      marks: p => { const m = mer(p.f, p); return [{ x: p.f, y: cap(m.rE), color: 'var(--series1)', label: 'equity' }, { x: p.f, y: cap(m.rD), color: 'var(--series2)', label: 'debt' }]; },
      readout: p => { const m = mer(p.f, p); return [['Market leverage D/V', pct(m.D, 0)], ['Cost of equity', pct(m.rE, 1), true], ['Cost of debt', pct(m.rD, 1)], ['WACC', pct(m.D * m.rD + m.E * m.rE, 1)]]; },
      tip: (p, x) => { const m = mer(x, p); return `F/V = <b>${x.toFixed(2)}</b><br>r_E ${pct(m.rE, 1)} · r_D ${pct(m.rD, 1)}`; }
    });
  }


  /* @@VII-1-2@@ */
  /* VII.1.2  Miller's gain from leverage with personal taxes */
  {
    const G = (td, te, p) => 1 - (1 - p.tc) * (1 - te) / (1 - td);
    W['miller-gain'] = W.__line({
      title: 'Personal taxes can offset the corporate tax advantage of debt', prefix: 'mlg',
      sub: 'Gain from leverage per dollar of permanent debt, $1 - (1 - \\tau_c)(1 - \\tau_E)/(1 - \\tau_D)$, against the personal tax rate on interest $\\tau_D$, for the chosen equity tax rate and for $\\tau_E = 0$.',
      legend: [['Equity tax τE', 'var(--series1)'], ['τE = 0', 'var(--series2)', '5 4'], ['MM (1963): τc', 'var(--ink2)', '3 3']],
      sliders: [{ id: 'mlg-c', key: 'tc', label: 'Corporate tax τc', min: 0.1, max: 0.5, step: 0.01, value: 0.21, fmt: v => pct(v, 0) },
                { id: 'mlg-e', key: 'te', label: 'Equity income tax τE', min: 0, max: 0.4, step: 0.01, value: 0.2, fmt: v => pct(v, 0) },
                { id: 'mlg-d', key: 'td', label: 'Interest income tax τD (marker)', min: 0, max: 0.6, step: 0.01, value: 0.37, fmt: v => pct(v, 0) }],
      x: () => [0, 0.6], xl: 'Personal tax rate on interest τD', yl: 'Gain per dollar of debt', xf: v => pct(v, 0), yf: v => pct(v, 0), zero: true,
      ylim: p => [Math.min(-0.1, G(0, p.te, p)) - 0.02, Math.max(p.tc, G(0.6, 0, p)) + 0.05],
      series: p => { const a = [], b = []; for (let k = 0; k <= 60; k++) { const t = k / 100; a.push([t, G(t, p.te, p)]); b.push([t, G(t, 0, p)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: [[0, p.tc], [0.6, p.tc]], color: 'var(--ink2)', dash: '3 3', width: 1.5 }]; },
      marks: p => [{ x: p.td, y: G(p.td, p.te, p), color: 'var(--series1)', label: 'gain' }],
      readout: p => [['Gain per $ of debt', pct(G(p.td, p.te, p), 1), true], ['MM (1963) gain', pct(p.tc, 0)], ['Break-even τD', pct(1 - (1 - p.tc) * (1 - p.te), 1)]],
      tip: (p, x) => `τD = <b>${pct(x, 0)}</b><br>gain ${pct(G(x, p.te, p), 1)}`
    });
  }


  /* @@VII-1-3@@ */
  /* VII.1.3  Static trade-off: tax savings, distress costs and net gain against promised debt */
  {
    const N = W.__normal.Phi;
    const parts = (F, p) => { const Fw = 100, r = 0.03, d1 = (Math.log(Fw / F) + p.s * p.s / 2) / p.s, d2 = d1 - p.s, VU = Math.exp(-r) * (1 - p.t) * Fw;
      const T = Math.exp(-r) * p.t * (Fw * N(-d1) + F * N(d2)), C = Math.exp(-r) * p.a * Fw * N(-d1), D = Math.exp(-r) * (F * N(d2) + (1 - p.a) * Fw * N(-d1));
      return { T: T / VU, C: C / VU, G: (T - C) / VU, lev: D / (VU + T - C), pd: N(-d2) }; };
    const opt = p => { let best = 1, bv = -1e9; for (let F = 1; F <= 200; F += 0.5) { const g = parts(F, p).G; if (g > bv) { bv = g; best = F; } } return best; };
    W['tradeoff'] = W.__line({
      title: 'The static trade-off: tax savings against distress costs', prefix: 'tro',
      sub: 'Present values of tax savings and bankruptcy costs and the net gain from leverage, as shares of the unlevered value, against the promised debt payment, for a lognormal firm value with forward value 100 (Kraus–Litzenberger).',
      legend: [['Tax savings', 'var(--series1)'], ['Distress costs', 'var(--series3)'], ['Net gain', 'var(--series2)']],
      sliders: [{ id: 'tro-t', key: 't', label: 'Net tax advantage τ', min: 0.02, max: 0.35, step: 0.01, value: 0.1, fmt: v => pct(v, 0) },
                { id: 'tro-a', key: 'a', label: 'Distress cost α', min: 0.05, max: 0.6, step: 0.01, value: 0.25, fmt: v => pct(v, 0) },
                { id: 'tro-s', key: 's', label: 'Volatility σ', min: 0.1, max: 0.8, step: 0.01, value: 0.4, fmt: v => pct(v, 0) }],
      x: () => [1, 150], xl: 'Promised debt payment F', yl: 'Share of unlevered value', xf: v => v.toFixed(0), yf: v => pct(v, 0), zero: true,
      ylim: p => { const P = parts(150, p); return [Math.min(-0.05, P.G) - 0.02, Math.max(P.T, P.C, 0.1) + 0.02]; },
      series: p => { const a = [], b = [], c = []; for (let F = 1; F <= 150; F += 1) { const P = parts(F, p); a.push([F, P.T]); b.push([F, P.C]); c.push([F, P.G]); }
        return [{ pts: a, color: 'var(--series1)', width: 2 }, { pts: b, color: 'var(--series3)', width: 2 }, { pts: c, color: 'var(--series2)', width: 2.5 }]; },
      marks: p => { const F = opt(p), P = parts(F, p); return [{ x: F, y: P.G, color: 'var(--series2)', label: 'optimum' }]; },
      readout: p => { const F = opt(p), P = parts(F, p); return [['Optimal F', F.toFixed(1)], ['Debt / value', pct(P.lev, 0), true], ['Default prob. (Q)', pct(P.pd, 1)], ['Value gain', pct(P.G, 1)]]; },
      tip: (p, x) => { const P = parts(x, p); return `F = <b>${x.toFixed(0)}</b><br>net gain ${pct(P.G, 1)}`; }
    });
  }


  /* @@VII-1-4@@ */
  /* VII.1.4  A leverage path under an inaction-band refinancing policy */
  {
    const Z = (() => { let s = 20240607; const u = () => { s = (s * 1103515245 + 12345) % 2147483648; return (s + 0.5) / 2147483648; };
      const z = []; for (let k = 0; k < 720; k++) z.push(Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u())); return z; })();
    const sim = p => { let L = p.t; const pts = [[0, L]], ev = [];
      for (let k = 0; k < 720; k++) { L = L * Math.exp(-(p.s / Math.sqrt(12)) * Z[k] - (0.04 - p.s * p.s / 2) / 12);
        if (L < p.lo || L > p.hi) { ev.push([(k + 1) / 12, L < p.lo ? p.lo : Math.min(p.hi, 1)]); L = p.t; }
        pts.push([(k + 1) / 12, L]); }
      return { pts, ev }; };
    W['lev-band'] = W.__line({
      title: 'Leverage drifts between infrequent refinancings', prefix: 'lvb',
      sub: 'Simulated market leverage of a firm that keeps its debt fixed until leverage leaves the band and then refinances to the target; the shock sequence is fixed, so changes reflect the policy and volatility.',
      legend: [['Leverage', 'var(--series1)'], ['Target', 'var(--series2)', '5 4'], ['Band', 'var(--ink2)', '3 3']],
      sliders: [{ id: 'lvb-t', key: 't', label: 'Target leverage', min: 0.15, max: 0.6, step: 0.01, value: 0.35, fmt: v => pct(v, 0) },
                { id: 'lvb-l', key: 'lo', label: 'Lower bound', min: 0.02, max: 0.3, step: 0.01, value: 0.15, fmt: v => pct(v, 0) },
                { id: 'lvb-h', key: 'hi', label: 'Upper bound', min: 0.4, max: 0.95, step: 0.01, value: 0.75, fmt: v => pct(v, 0) },
                { id: 'lvb-s', key: 's', label: 'Asset volatility', min: 0.1, max: 0.5, step: 0.01, value: 0.25, fmt: v => pct(v, 0) }],
      x: () => [0, 60], xl: 'Years', yl: 'Market leverage', xf: v => v.toFixed(0), yf: v => pct(v, 0), ylim: () => [0, 1],
      series: p => { const S = sim(p); return [{ pts: S.pts, color: 'var(--series1)', width: 1.8 }, { pts: [[0, p.t], [60, p.t]], color: 'var(--series2)', dash: '5 4', width: 1.5 },
        { pts: [[0, p.lo], [60, p.lo]], color: 'var(--ink2)', dash: '3 3', width: 1.2 }, { pts: [[0, p.hi], [60, p.hi]], color: 'var(--ink2)', dash: '3 3', width: 1.2 }]; },
      marks: p => sim(p).ev.map(e => ({ x: e[0], y: e[1], color: 'var(--series3)' })),
      readout: p => { const S = sim(p), lo = Math.min(p.lo, p.t - 0.01), hi = Math.max(p.hi, p.t + 0.01), E = Math.log(p.t / lo) * Math.log(hi / p.t) / (p.s * p.s);
        return [['Refinancings in 60 years', String(S.ev.length), true], ['Expected years between', fx(E, 1)], ['Implied annual frequency', pct(1 / E, 1)]]; },
      tip: (p, x) => `year <b>${x.toFixed(1)}</b>`
    });
  }


  /* @@VII-1-5@@ */
  /* VII.1.5  Convergence of leverage portfolios with a permanent component */
  {
    const phi = (k, pi, p) => pi + (1 - pi) * Math.pow(p.rho, k);
    W['lev-persist'] = W.__line({
      title: 'Why initial leverage predicts leverage decades later', prefix: 'lps',
      sub: 'Fraction $\\phi_k = \\pi + (1 - \\pi)\\rho^k$ of an initial leverage spread that remains after $k$ years, when a share $\\pi$ of leverage variance is permanent and the rest decays at rate $\\rho$; compared with no permanent component.',
      legend: [['With permanent share π', 'var(--series1)'], ['No permanent component', 'var(--series2)', '5 4']],
      sliders: [{ id: 'lps-p', key: 'pi', label: 'Permanent share π', min: 0, max: 0.9, step: 0.01, value: 0.6, fmt: v => pct(v, 0) },
                { id: 'lps-r', key: 'rho', label: 'Transitory persistence ρ', min: 0.3, max: 0.95, step: 0.01, value: 0.7, fmt: v => v.toFixed(2) },
                { id: 'lps-k', key: 'k', label: 'Horizon k (marker)', min: 0, max: 30, step: 1, value: 10, fmt: v => v.toFixed(0) + ' yrs' }],
      x: () => [0, 30], xl: 'Years after sorting on leverage', yl: 'Share of spread remaining', xf: v => v.toFixed(0), yf: v => pct(v, 0), ylim: () => [0, 1],
      series: p => { const a = [], b = []; for (let k = 0; k <= 30; k++) { a.push([k, phi(k, p.pi, p)]); b.push([k, phi(k, 0, p)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }]; },
      marks: p => [{ x: p.k, y: phi(p.k, p.pi, p), color: 'var(--series1)', label: 'φk' }, { x: p.k, y: phi(p.k, 0, p), color: 'var(--series2)' }],
      readout: p => [['Spread remaining', pct(phi(p.k, p.pi, p), 0), true], ['Transitory half-life', fx(Math.log(0.5) / Math.log(p.rho), 1) + ' yrs'], ['Long-run floor', pct(p.pi, 0)]],
      tip: (p, x) => `k = <b>${x.toFixed(0)}</b><br>φ ${pct(phi(x, p.pi, p), 0)}`
    });
  }


  /* @@VII-2-1@@ */
  /* VII.2.1  Myers–Majluf: gain to the high type from issuing equity in a pooling equilibrium */
  {
    const abar = p => p.q * p.aL + (1 - p.q) * p.aH;
    const gain = (b, p) => { const A = abar(p); return (p.aH + b + p.I) * (A + b) / (A + b + p.I) - p.aH; };
    const bstar = p => { const A = abar(p), B = A + p.I; return (-B + Math.sqrt(B * B + 4 * p.I * (p.aH - A))) / 2; };
    W['mm84'] = W.__line({
      title: 'When undervalued firms pass up good projects', prefix: 'mmj',
      sub: 'Gain to old shareholders of the high type from issuing equity at the pooled price, $(a_H + b + I)(\\bar a + b)/(\\bar a + b + I) - a_H$, against the project NPV $b$. Below zero, only the low type issues.',
      legend: [['Gain from issuing (high type)', 'var(--series1)'], ['Zero', 'var(--ink2)', '3 3']],
      sliders: [{ id: 'mmj-l', key: 'aL', label: 'Assets in place, low type', min: 10, max: 100, step: 5, value: 50, fmt: v => v.toFixed(0) },
                { id: 'mmj-h', key: 'aH', label: 'Assets in place, high type', min: 100, max: 300, step: 5, value: 150, fmt: v => v.toFixed(0) },
                { id: 'mmj-q', key: 'q', label: 'Probability of low type', min: 0.05, max: 0.95, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'mmj-i', key: 'I', label: 'Investment needed I', min: 10, max: 200, step: 5, value: 100, fmt: v => v.toFixed(0) },
                { id: 'mmj-b', key: 'b', label: 'Project NPV b (marker)', min: 0, max: 60, step: 1, value: 20, fmt: v => v.toFixed(0) }],
      x: () => [0, 60], xl: 'Project NPV b', yl: 'Gain to high type', xf: v => v.toFixed(0), yf: v => v.toFixed(0), zero: true,
      ylim: p => [Math.min(gain(0, p), -1) * 1.1, Math.max(gain(60, p), 1) * 1.1],
      series: p => { const a = []; for (let b = 0; b <= 60; b += 0.5) a.push([b, gain(b, p)]); return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: [[0, 0], [60, 0]], color: 'var(--ink2)', dash: '3 3', width: 1.2 }]; },
      marks: p => [{ x: p.b, y: gain(p.b, p), color: 'var(--series1)', label: gain(p.b, p) >= 0 ? 'pooling' : 'separating' }, { x: Math.min(60, bstar(p)), y: 0, color: 'var(--series3)', label: 'b*' }],
      readout: p => { const sep = gain(p.b, p) < 0, ret = (p.aL + p.b) / (p.q * (p.aL + p.b) + (1 - p.q) * p.aH) - 1;
        return [['NPV threshold b*', fx(bstar(p), 1)], ['Equilibrium', sep ? 'separating' : 'pooling', true], ['Announcement return', sep ? pct(ret, 1) : pct((abar(p) + p.b) / (abar(p) + p.b) - 1, 1)]]; },
      tip: (p, x) => `b = <b>${x.toFixed(0)}</b><br>gain ${fx(gain(x, p), 1)}`
    });
  }


  /* @@VII-2-2@@ */
  /* VII.2.2  Leland–Pyle separating valuation schedule and signaling cost */
  {
    const V = (a, p) => p.m + p.g * (-Math.log(1 - a) - a), C = (a, p) => 0.5 * p.g * a * a;
    W['leland-pyle-schedule'] = W.__line({
      title: 'Retained ownership as a signal of quality', prefix: 'lpy',
      sub: 'Investors\' valuation of a project as a function of the share the entrepreneur retains, $\\mu_{\\min} + \\gamma\\sigma^2[-\\ln(1 - \\alpha) - \\alpha]$, and the signaling cost $\\frac\\gamma2\\alpha^2\\sigma^2$ that the entrepreneur bears.',
      legend: [['Valuation V(α)', 'var(--series1)'], ['Signaling cost', 'var(--series3)', '5 4']],
      sliders: [{ id: 'lpy-g', key: 'g', label: 'Risk cost γσ²', min: 10, max: 200, step: 5, value: 50, fmt: v => v.toFixed(0) },
                { id: 'lpy-m', key: 'm', label: 'Lowest project value', min: 50, max: 150, step: 5, value: 100, fmt: v => v.toFixed(0) },
                { id: 'lpy-a', key: 'a', label: 'Retained share α (marker)', min: 0, max: 0.95, step: 0.01, value: 0.5, fmt: v => pct(v, 0) }],
      x: () => [0, 0.95], xl: 'Share retained by the entrepreneur', yl: 'Value', xf: v => pct(v, 0), yf: v => v.toFixed(0),
      ylim: p => [0, V(0.95, p) * 1.05],
      series: p => { const a = [], b = []; for (let k = 0; k <= 95; k++) { const x = k / 100; a.push([x, V(x, p)]); b.push([x, C(x, p)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series3)', dash: '5 4', width: 2 }]; },
      marks: p => [{ x: p.a, y: V(p.a, p), color: 'var(--series1)', label: 'value' }, { x: p.a, y: C(p.a, p), color: 'var(--series3)' }],
      readout: p => [['Implied project value', fx(V(p.a, p), 1), true], ['Signaling cost', fx(C(p.a, p), 1)], ['Cost / value', pct(C(p.a, p) / V(p.a, p), 1)]],
      tip: (p, x) => `α = <b>${pct(x, 0)}</b><br>V ${fx(V(x, p), 1)}`
    });
  }


  /* @@VII-2-3@@ */
  /* VII.2.3  DeMarzo–Duffie separating schedule: fraction sold against relative claim value */
  {
    const q = (r, d) => Math.pow(r, -1 / (1 - d));
    W['dd-schedule'] = W.__line({
      title: 'Signaling by retention: better claims are sold in smaller amounts', prefix: 'dds',
      sub: 'Fraction of its claim that an issuer sells in the DeMarzo–Duffie separating equilibrium, $q = (x_{\\min}/x)^{1/(1 - \\delta)}$, against the value of its claim relative to the lowest type, for liquidity discount $\\delta$ and a more impatient issuer ($\\delta - 0.1$).',
      legend: [['Discount δ', 'var(--series1)'], ['More impatient (δ − 0.1)', 'var(--series2)', '5 4']],
      sliders: [{ id: 'dds-d', key: 'd', label: 'Liquidity discount δ', min: 0.6, max: 0.98, step: 0.01, value: 0.9, fmt: v => v.toFixed(2) },
                { id: 'dds-r', key: 'r', label: 'Claim value / lowest value (marker)', min: 1, max: 2, step: 0.01, value: 1.1, fmt: v => v.toFixed(2) }],
      x: () => [1, 2], xl: 'Value of the claim relative to the lowest type', yl: 'Fraction sold', xf: v => v.toFixed(1), yf: v => pct(v, 0), ylim: () => [0, 1],
      series: p => { const a = [], b = [], d2 = Math.max(0.01, p.d - 0.1); for (let k = 0; k <= 100; k++) { const r = 1 + k / 100; a.push([r, q(r, p.d)]); b.push([r, q(r, d2)]); }
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }]; },
      marks: p => [{ x: p.r, y: q(p.r, p.d), color: 'var(--series1)', label: 'issuer' }],
      readout: p => { const s = q(p.r, p.d); return [['Fraction sold', pct(s, 1), true], ['Illiquidity cost / value', pct((1 - p.d) * (1 - s), 2)], ['Price per unit sold', fx(p.r, 2) + ' × lowest']]; },
      tip: (p, x) => `x/x_min = <b>${x.toFixed(2)}</b><br>sold ${pct(q(x, p.d), 1)}`
    });
  }

  /* @@VII-2-4@@ */
  /* VII.2.4  Stiglitz–Weiss: lender's expected repayment against the loan rate with two risk types */
  {
    const MU = 1.3, PR = 0.5;
    const res = (p, C) => (MU - (1 - p) * C) / p - 1;
    const rk = (p, C, r) => p * (1 + r) + (1 - p) * C;
    W['sw-rho'] = W.__line({
      title: 'Raising the loan rate can lower the lender’s expected return', prefix: 'swr',
      sub: 'Lender’s expected repayment per dollar against the loan rate when safe and risky borrowers have the same mean payoff of 1.3; risky projects succeed with probability 0.5. Above the safe type’s reservation rate only risky borrowers apply.',
      legend: [['Both types apply', 'var(--series1)'], ['Only risky borrowers apply', 'var(--series2)'], ['Pooled peak', 'var(--ink2)', '4 4']],
      sliders: [{ id: 'swr-ps', key: 'ps', label: 'Safe success probability', min: 0.6, max: 0.95, step: 0.01, value: 0.9, fmt: v => v.toFixed(2) },
                { id: 'swr-c', key: 'c', label: 'Collateral per dollar', min: 0, max: 0.4, step: 0.01, value: 0.2, fmt: v => v.toFixed(2) },
                { id: 'swr-l', key: 'l', label: 'Share of safe borrowers', min: 0.1, max: 0.9, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) }],
      x: () => [0, 1.6], xl: 'Loan rate', yl: 'Expected repayment per dollar', xf: v => pct(v, 0), yf: v => v.toFixed(2), ylim: () => [0.4, 1.5],
      series: p => {
        const rs = res(p.ps, p.c), rr = res(PR, p.c), pool = r => p.l * rk(p.ps, p.c, r) + (1 - p.l) * rk(PR, p.c, r);
        const a = [], b = [];
        for (let k = 0; k <= 80; k++) { const r = rs * k / 80; a.push([r, pool(r)]); }
        for (let k = 0; k <= 80; k++) { const r = rs + (rr - rs) * k / 80; b.push([r, rk(PR, p.c, r)]); }
        const top = pool(rs);
        return [{ pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series2)', width: 2.5 },
                { pts: [[0, top], [1.6, top]], color: 'var(--ink2)', dash: '4 4', width: 1.2 }];
      },
      marks: p => { const rs = res(p.ps, p.c); return [{ x: rs, y: p.l * rk(p.ps, p.c, rs) + (1 - p.l) * rk(PR, p.c, rs), color: 'var(--series1)', label: 'r_s' }]; },
      readout: p => {
        const rs = res(p.ps, p.c), rr = res(PR, p.c), top = p.l * rk(p.ps, p.c, rs) + (1 - p.l) * rk(PR, p.c, rs);
        const rbar = (top - (1 - PR) * p.c) / PR - 1;
        return [['Safe reservation rate', pct(rs, 1), true], ['Risky reservation rate', pct(rr, 1)], ['Return at r_s', fx(top, 3)],
                ['Return just above r_s', fx(rk(PR, p.c, rs), 3)], ['Risky-only catch-up rate', rbar <= rr ? pct(rbar, 1) : 'never']];
      },
      tip: (p, x) => { const rs = res(p.ps, p.c), rr = res(PR, p.c);
        const v = x <= rs ? p.l * rk(p.ps, p.c, x) + (1 - p.l) * rk(PR, p.c, x) : (x <= rr ? rk(PR, p.c, x) : null);
        return `r = <b>${pct(x, 1)}</b><br>` + (v === null ? 'no applicants' : `repayment ${v.toFixed(3)}`); }
    });
  }


  /* @@VII-2-5@@ */
  /* VII.2.5  Market timing: decay of the leverage gap left by a timed equity issue */
  {
    const HR = Math.pow(0.5, 1 / 3.7);
    W['mt-decay'] = W.__line({
      title: 'How long does a timed equity issue stay in leverage?', prefix: 'mtd',
      sub: 'Leverage gap left by an equity-heavy issue in year zero, $\\ell_k = \\ell_0[(1 - \\phi)/(1 + g)]^k$, for rebalancing speed $\\phi$ and asset growth $g$, against no rebalancing and a half-life of 3.7 years.',
      legend: [['Chosen speed φ', 'var(--series1)'], ['No rebalancing (φ = 0)', 'var(--series2)', '5 4'], ['Half-life 3.7 years', 'var(--ink2)', '2 3']],
      sliders: [{ id: 'mtd-phi', key: 'phi', label: 'Rebalancing speed φ', min: 0, max: 0.5, step: 0.01, value: 0.1, fmt: v => pct(v, 0) },
                { id: 'mtd-g', key: 'g', label: 'Asset growth g', min: 0, max: 0.2, step: 0.01, value: 0.1, fmt: v => pct(v, 0) },
                { id: 'mtd-l', key: 'l0', label: 'Initial gap (pp)', min: 1, max: 10, step: 0.5, value: 5, fmt: v => v.toFixed(1) }],
      x: () => [0, 10], xl: 'Years after the issue', yl: 'Leverage gap (percentage points)', xf: v => v.toFixed(0), yf: v => v.toFixed(1), ylim: p => [0, p.l0 * 1.1],
      series: p => {
        const f = (1 - p.phi) / (1 + p.g), f0 = 1 / (1 + p.g), a = [], b = [], c = [];
        for (let k = 0; k <= 100; k++) { const t = k / 10; a.push([t, p.l0 * Math.pow(f, t)]); b.push([t, p.l0 * Math.pow(f0, t)]); c.push([t, p.l0 * Math.pow(HR, t)]); }
        return [{ pts: c, color: 'var(--ink2)', dash: '2 3', width: 1.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }];
      },
      marks: p => [{ x: 2, y: p.l0 * Math.pow((1 - p.phi) / (1 + p.g), 2), color: 'var(--series1)', label: 'year 2' }],
      readout: p => { const f = (1 - p.phi) / (1 + p.g), h = Math.log(0.5) / Math.log(f);
        return [['Half-life', h.toFixed(1) + ' years', true], ['Left after 2 years', pct(f * f, 0)], ['Left after 10 years', pct(Math.pow(f, 10), 1)]]; },
      tip: (p, x) => `year <b>${x.toFixed(1)}</b><br>gap ${(p.l0 * Math.pow((1 - p.phi) / (1 + p.g), x)).toFixed(2)} pp`
    });
  }

  /* @@VII-3-1@@ */
  /* VII.3.1  Jensen–Meckling: agency costs of outside equity and debt against the debt share of outside funds */
  {
    const XS = 2, P = 0.5, I = 1;
    const solve = (p, s) => {                       // returns [A_E, A_D, alpha] for debt share s of outside funds
      const N = I - p.w, k = (1 - P) * (1 - P) / p.dm, disc = 1 - 4 * k * s * N;
      if (disc < 0) return [NaN, NaN, NaN];
      const d = k > 0 ? (1 - Math.sqrt(disc)) / (2 * k) : s * N;
      const pi = (1 - P) * d / p.dm, AD = k * d * d / 2, VE = XS - d + (1 - P) * pi * d / 2, Eout = N - s * N;
      if (Eout <= 1e-9) return [0, AD, 1];
      const h = a => (1 - a) * (VE - p.th * p.th / (a * a)) - Eout;
      let prev = 1, a = NaN;
      for (let j = 1; j <= 400; j++) { const x = 1 - 0.95 * j / 400; if (h(x) > 0) { let lo = x, hi = prev; for (let r = 0; r < 50; r++) { const m = (lo + hi) / 2; if (h(m) > 0) lo = m; else hi = m; } a = lo; break; } prev = x; }
      if (!Number.isFinite(a)) return [Infinity, AD, NaN];
      return [p.th * p.th * Math.pow((1 - a) / a, 2), AD, a];
    };
    const curve = p => { const out = []; for (let j = 0; j <= 100; j++) { const s = j / 100, [ae, ad, a] = solve(p, s); out.push([s, ae, ad, ae + ad, a]); } return out; };
    W['jm-costs'] = W.__line({
      title: 'The optimal mix of outside equity and debt', prefix: 'jmc',
      sub: 'Agency cost of outside equity (perquisites), of debt (risk shifting) and their sum, as a share of the investment, against the share of outside funds raised as debt; safe payoff 2, investment 1, risky project succeeds with probability 0.5.',
      legend: [['Outside equity (perquisites)', 'var(--series1)', '5 4'], ['Debt (risk shifting)', 'var(--series2)', '5 4'], ['Total', 'var(--ink2)']],
      sliders: [{ id: 'jmc-th', key: 'th', label: 'Private benefit scale θ', min: 0.1, max: 0.4, step: 0.01, value: 0.25, fmt: v => v.toFixed(2) },
                { id: 'jmc-dm', key: 'dm', label: 'Bound on risky losses $\\bar\\Delta$', min: 0.5, max: 3, step: 0.1, value: 1.5, fmt: v => v.toFixed(1) },
                { id: 'jmc-w', key: 'w', label: 'Owner’s wealth W', min: 0, max: 0.5, step: 0.01, value: 0.1, fmt: v => v.toFixed(2) }],
      x: () => [0, 1], xl: 'Share of outside funds raised as debt', yl: 'Agency cost (share of investment)', xf: v => pct(v, 0), yf: v => pct(v, 0), ylim: () => [0, 0.2],
      series: p => { const c = curve(p), cap = v => (Number.isFinite(v) && v <= 0.25 ? v : NaN);
        return [{ pts: c.map(r => [r[0], cap(r[1])]), color: 'var(--series1)', dash: '5 4', width: 2 }, { pts: c.map(r => [r[0], cap(r[2])]), color: 'var(--series2)', dash: '5 4', width: 2 },
                { pts: c.map(r => [r[0], cap(r[3])]), color: 'var(--ink2)', width: 2.5 }]; },
      marks: p => { const c = curve(p).filter(r => Number.isFinite(r[3])); if (!c.length) return []; const b = c.reduce((m, r) => (r[3] < m[3] ? r : m)); return [{ x: b[0], y: Math.min(b[3], 0.2), color: 'var(--ink2)', label: 'optimum' }]; },
      readout: p => { const c = curve(p), f = c.filter(r => Number.isFinite(r[3]));
        if (!f.length) return [['Optimal debt share', 'not feasible', true]];
        const b = f.reduce((m, r) => (r[3] < m[3] ? r : m)), show = v => (Number.isFinite(v) ? pct(v, 1) : 'not feasible');
        return [['Optimal debt share', pct(b[0], 0), true], ['Total at optimum', pct(b[3], 1)], ['Owner’s stake', pct(b[4], 0)], ['All equity', show(c[0][3])], ['All debt', show(c[100][3])]]; },
      tip: (p, x) => { const [ae, ad] = solve(p, x); return `debt share <b>${pct(x, 0)}</b><br>equity ${Number.isFinite(ae) ? pct(ae, 1) : '—'} · debt ${pct(ad, 1)}`; }
    });
  }

  /* @@VII-3-2@@ */
  /* VII.3.2  Myers debt overhang: shareholders' hurdle return on a safe project against the face value of debt */
  {
    const V = 100, Phi = W.__normal.Phi;
    const C = (K, s, T) => { if (K <= 0) return V - K; const d1 = (Math.log(V / K) + 0.5 * s * s * T) / (s * Math.sqrt(T)); return V * Phi(d1) - K * Phi(d1 - s * Math.sqrt(T)); };
    const solv = (D, s, T) => Phi((Math.log(V / D) - 0.5 * s * s * T) / (s * Math.sqrt(T)));
    const hurdle = (D, p) => { const f = x => C(D - x * p.I, p.s, p.T) - C(D, p.s, p.T) - p.I; if (f(60) < 0) return NaN;
      let lo = 1, hi = 60; for (let r = 0; r < 60; r++) { const m = (lo + hi) / 2; if (f(m) >= 0) hi = m; else lo = m; } return hi; };
    W['myers-hurdle'] = W.__line({
      title: 'Debt overhang: the return shareholders require on a safe project', prefix: 'myh',
      sub: 'Smallest gross return $R/I$ on a safe project, paid for by shareholders, at which they gain from investing, when equity is a call on assets worth 100 with volatility $\\sigma$ and debt of face value $D$ maturing in $T$ years; dashed: the small-project approximation $1/\\Prob(V_T \\ge D)$.',
      legend: [['Required return R/I', 'var(--series1)'], ['Approximation 1/P(solvent)', 'var(--series2)', '5 4'], ['No overhang', 'var(--ink2)', '2 3']],
      sliders: [{ id: 'myh-s', key: 's', label: 'Asset volatility σ', min: 0.1, max: 0.5, step: 0.01, value: 0.25, fmt: v => pct(v, 0) },
                { id: 'myh-T', key: 'T', label: 'Debt maturity T (years)', min: 1, max: 10, step: 0.5, value: 5, fmt: v => v.toFixed(1) },
                { id: 'myh-I', key: 'I', label: 'Project cost I', min: 1, max: 20, step: 1, value: 5, fmt: v => v.toFixed(0) },
                { id: 'myh-D', key: 'D', label: 'Face value of debt (marker)', min: 10, max: 150, step: 5, value: 100, fmt: v => v.toFixed(0) }],
      x: () => [10, 150], xl: 'Face value of debt (assets = 100)', yl: 'Required gross return R/I', xf: v => v.toFixed(0), yf: v => v.toFixed(1) + '×', ylim: () => [1, 5],
      series: p => { const a = [], b = [];
        for (let k = 0; k <= 140; k++) { const D = 10 + k; const h = hurdle(D, p), q = 1 / solv(D, p.s, p.T); a.push([D, h <= 5.2 ? h : NaN]); b.push([D, q <= 5.2 ? q : NaN]); }
        return [{ pts: [[10, 1], [150, 1]], color: 'var(--ink2)', dash: '2 3', width: 1.2 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const h = hurdle(p.D, p); return Number.isFinite(h) && h <= 5 ? [{ x: p.D, y: h, color: 'var(--series1)', label: 'marker' }] : []; },
      readout: p => { const h = hurdle(p.D, p), R = 1.5 * p.I, g = C(p.D - R, p.s, p.T) - C(p.D, p.s, p.T);
        return [['Required return', Number.isFinite(h) ? pct(h - 1, 0) : '> 5900%', true], ['Market leverage', pct((V - C(p.D, p.s, p.T)) / V, 0)],
                ['P(solvent)', pct(solv(p.D, p.s, p.T), 0)], ['Creditors’ share of R = 1.5I', pct(1 - g / R, 0)]]; },
      tip: (p, x) => { const h = hurdle(x, p); return `D = <b>${x.toFixed(0)}</b><br>R/I ≥ ${Number.isFinite(h) ? h.toFixed(2) : '—'}`; }
    });
  }


  /* @@VII-3-3@@ */
  /* VII.3.3  Jensen–Stulz: firm value against the face value of debt when the manager invests all free cash */
  {
    const CB = 2, M = 400;
    const g = (x, p) => x + p.a * Math.min(x, p.I) - p.b * Math.max(x - p.I, 0);
    const V = (D, p) => { let s = 0; for (let j = 0; j < M; j++) { const c = (j + 0.5) / M * CB; s += Math.min(c, D) + g(Math.max(c - D, 0), p); } return s / M; };
    const VFB = p => { let s = 0; for (let j = 0; j < M; j++) { const c = (j + 0.5) / M * CB; s += c + p.a * Math.min(c, p.I); } return s / M; };
    const Dst = p => Math.max(CB - p.I * (1 + p.a / p.b), 0);
    W['fcf-debt'] = W.__line({
      title: 'Debt as discipline: firm value against the debt payment', prefix: 'fcf',
      sub: 'Firm value when a manager invests all cash left after debt service; cash flow uniform on [0, 2], the first $I^*$ dollars of investment earn $a$ per dollar and each further dollar destroys $b$.',
      legend: [['Firm value V(D)', 'var(--series1)'], ['First best', 'var(--series2)', '5 4'], ['No debt', 'var(--ink2)', '2 3']],
      sliders: [{ id: 'fcf-I', key: 'I', label: 'Valuable investment $I^*$', min: 0.2, max: 1.6, step: 0.05, value: 0.8, fmt: v => v.toFixed(2) },
                { id: 'fcf-a', key: 'a', label: 'Return on good investment a', min: 0.05, max: 0.5, step: 0.01, value: 0.25, fmt: v => pct(v, 0) },
                { id: 'fcf-b', key: 'b', label: 'Waste per excess dollar b', min: 0.1, max: 0.8, step: 0.01, value: 0.4, fmt: v => pct(v, 0) }],
      x: () => [0, CB], xl: 'Face value of debt D', yl: 'Firm value', xf: v => v.toFixed(1), yf: v => v.toFixed(2),
      ylim: p => { let lo = Infinity; for (let k = 0; k <= 40; k++) lo = Math.min(lo, V(CB * k / 40, p)); const hi = VFB(p); const pad = 0.1 * (hi - lo) + 0.005; return [lo - pad, hi + pad]; },
      series: p => { const a = []; for (let k = 0; k <= 80; k++) { const D = CB * k / 80; a.push([D, V(D, p)]); } const fb = VFB(p), v0 = V(0, p);
        return [{ pts: [[0, v0], [CB, v0]], color: 'var(--ink2)', dash: '2 3', width: 1.2 }, { pts: [[0, fb], [CB, fb]], color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const D = Dst(p); return [{ x: D, y: V(D, p), color: 'var(--series1)', label: 'D*' }]; },
      readout: p => { const D = Dst(p), vd = V(D, p), v0 = V(0, p), fb = VFB(p);
        return [['Optimal debt D*', D.toFixed(2), true], ['Value at D*', vd.toFixed(3)], ['Value without debt', v0.toFixed(3)], ['First best', fb.toFixed(3)],
                ['Loss recovered by debt', fb - v0 > 1e-9 ? pct((vd - v0) / (fb - v0), 0) : '—'], ['P(default) at D*', pct(D / CB, 0)]]; },
      tip: (p, x) => `D = <b>${x.toFixed(2)}</b><br>V = ${V(x, p).toFixed(3)}`
    });
  }


  /* @@VII-3-4@@ */
  /* VII.3.4  Costly state verification: external finance premium against net worth */
  {
    const RK = 1.2, I = 1, Phi = W.__normal.Phi;
    const fns = (s, mu) => { const F = z => Phi((Math.log(z) + s * s / 2) / s), G = z => Phi((Math.log(z) - s * s / 2) / s);
      const L = z => RK * I * ((1 - mu) * G(z) + z * (1 - F(z)));
      let zh = 0.01, Lm = 0; for (let k = 1; k <= 1200; k++) { const z = k * 0.005; const v = L(z); if (v > Lm) { Lm = v; zh = z; } }
      return { F, G, L, zh, Lm }; };
    const terms = (Wn, s, mu, M) => { const m = M || fns(s, mu), B = I - Wn; if (B > m.Lm) return null;
      let lo = 1e-6, hi = m.zh; for (let r = 0; r < 60; r++) { const z = (lo + hi) / 2; if (m.L(z) < B) lo = z; else hi = z; }
      const z = hi, cost = mu * RK * I * m.G(z); return { D: z * RK * I, pd: m.F(z), cpd: cost / B, spread: z * RK * I / B - 1 }; };
    W['csv-premium'] = W.__line({
      title: 'Net worth and the cost of external finance', prefix: 'csv',
      sub: 'Expected verification cost per dollar borrowed under the optimal debt contract, against the entrepreneur’s net worth; the project costs 1 and returns 1.2 times a lognormal shock with mean one. The curve stops where no lender will fund the project.',
      legend: [['Verification cost μ', 'var(--series1)'], ['Half the cost (μ/2)', 'var(--series2)', '5 4']],
      sliders: [{ id: 'csv-mu', key: 'mu', label: 'Verification cost μ', min: 0.05, max: 0.5, step: 0.01, value: 0.25, fmt: v => pct(v, 0) },
                { id: 'csv-s', key: 's', label: 'Return volatility σ', min: 0.1, max: 0.6, step: 0.01, value: 0.4, fmt: v => v.toFixed(2) },
                { id: 'csv-w', key: 'w', label: 'Net worth W (marker)', min: 0, max: 0.9, step: 0.01, value: 0.2, fmt: v => v.toFixed(2) }],
      x: () => [0, 0.9], xl: 'Net worth (share of the investment)', yl: 'Verification cost per dollar borrowed', xf: v => v.toFixed(1), yf: v => pct(v, 0), ylim: () => [0, 0.15],
      series: p => { const m1 = fns(p.s, p.mu), m2 = fns(p.s, p.mu / 2), a = [], b = [];
        for (let k = 0; k <= 90; k++) { const w = k / 100, t1 = terms(w, p.s, p.mu, m1), t2 = terms(w, p.s, p.mu / 2, m2);
          a.push([w, t1 && t1.cpd <= 0.16 ? t1.cpd : NaN]); b.push([w, t2 && t2.cpd <= 0.16 ? t2.cpd : NaN]); }
        return [{ pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const t = terms(p.w, p.s, p.mu); return t && t.cpd <= 0.15 ? [{ x: p.w, y: t.cpd, color: 'var(--series1)', label: 'marker' }] : []; },
      readout: p => { const t = terms(p.w, p.s, p.mu); if (!t) return [['Credit', 'rationed', true], ['Largest loan', fns(p.s, p.mu).Lm.toFixed(2)]];
        return [['Cost per dollar borrowed', pct(t.cpd, 1), true], ['Face value', t.D.toFixed(3)], ['Promised spread', pct(t.spread, 1)], ['P(default)', pct(t.pd, 1)]]; },
      tip: (p, x) => { const t = terms(x, p.s, p.mu); return `W = <b>${x.toFixed(2)}</b><br>` + (t ? `cost ${pct(t.cpd, 1)} · spread ${pct(t.spread, 1)}` : 'rationed'); }
    });
  }


  /* @@VII-3-6@@ */
  /* VII.3.6  Leverage ratchet: firm value against total face value, with the path of successive junior issues */
  {
    const MM = 100, Phi = W.__normal.Phi;
    const d1 = (K, s) => (Math.log(MM / K) + s * s / 2) / s;
    const V = (F, p) => { if (F <= 0) return (1 - p.tau) * MM; const a = d1(F, p.s), b = a - p.s;
      return (1 - p.tau) * (MM * Phi(a) - F * Phi(b)) + F * Phi(b) + (1 - p.al) * MM * Phi(-a); };
    const Eq = (F, p) => { if (F <= 0) return (1 - p.tau) * MM; const a = d1(F, p.s); return (1 - p.tau) * (MM * Phi(a) - F * Phi(a - p.s)); };
    const Jv = (F, J, p) => { const T = F + J, lo = F / (1 - p.al); let v = J * Phi(d1(T, p.s) - p.s);
      if (lo < T) { const pa = Phi(d1(lo, p.s)), pb = Phi(d1(T, p.s)), qa = Phi(d1(lo, p.s) - p.s), qb = Phi(d1(T, p.s) - p.s); v += (1 - p.al) * MM * (pa - pb) - F * (qa - qb); }
      return v; };
    const dstar = p => { let best = 0, bv = -1; for (let k = 1; k <= 400; k++) { const F = k * 0.5, v = V(F, p); if (v > bv) { bv = v; best = F; } } return best; };
    const path = p => { const out = [dstar(p)];
      for (let r = 0; r < 8; r++) { const F = out[out.length - 1], E0 = Eq(F, p); let bj = 0, bg = 1e-6;
        for (let k = 1; k <= 240; k++) { const J = k * 0.25, gn = Eq(F + J, p) + Jv(F, J, p) - E0; if (gn > bg) { bg = gn; bj = J; } }
        out.push(F + bj); }
      return out; };
    W['lr-ratchet'] = W.__line({
      title: 'The leverage ratchet: shareholders keep adding junior debt', prefix: 'lrr',
      sub: 'Total firm value against the total face value of debt in a one-period trade-off model with lognormal cash flow of mean 100; dots show eight successive junior issues, each chosen to maximize the value of equity given the debt already outstanding.',
      legend: [['Firm value', 'var(--series1)'], ['Unlevered value', 'var(--ink2)', '2 3']],
      sliders: [{ id: 'lrr-tau', key: 'tau', label: 'Tax rate τ', min: 0, max: 0.4, step: 0.01, value: 0.25, fmt: v => pct(v, 0) },
                { id: 'lrr-al', key: 'al', label: 'Bankruptcy cost α', min: 0.05, max: 0.6, step: 0.01, value: 0.3, fmt: v => pct(v, 0) },
                { id: 'lrr-s', key: 's', label: 'Cash-flow volatility σ', min: 0.1, max: 0.6, step: 0.01, value: 0.3, fmt: v => v.toFixed(2) }],
      x: () => [0, 200], xl: 'Total face value of debt', yl: 'Firm value', xf: v => v.toFixed(0), yf: v => v.toFixed(0), ylim: () => [55, 100],
      series: p => { const a = []; for (let k = 0; k <= 200; k++) a.push([k, V(k, p)]); const u = (1 - p.tau) * MM;
        return [{ pts: [[0, u], [200, u]], color: 'var(--ink2)', dash: '2 3', width: 1.2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const pt = path(p); return pt.filter(F => F <= 200).map((F, i) => ({ x: F, y: V(F, p), color: i === 0 ? 'var(--series1)' : 'var(--series2)', label: i === 0 ? 'D*' : (i === pt.length - 1 ? 'round 8' : '') })); },
      readout: p => { const pt = path(p), Ds = pt[0], Fe = pt[pt.length - 1];
        return [['Value-maximizing face D*', Ds.toFixed(1), true], ['Value at D*', V(Ds, p).toFixed(1)], ['Face after 8 rounds', Fe.toFixed(1)], ['Value after 8 rounds', V(Fe, p).toFixed(1)], ['Unlevered value', ((1 - p.tau) * MM).toFixed(1)]]; },
      tip: (p, x) => `face <b>${x.toFixed(0)}</b><br>value ${V(x, p).toFixed(2)}`
    });
  }

  /* @@VII-3-7@@ */
  /* VII.3.7  He–Xiong rollover risk: five-year default probability against average debt maturity */
  {
    const V0 = 100, R = 0.05, DL = 0.05, TAU = 0.2, Phi = W.__normal.Phi;
    const model = (mat, p, ell) => { const m = 1 / mat, s = p.s, mu = R - DL - s * s / 2, P = p.P, c = 0.06, al = p.al;
      const gam = rho => (mu + Math.sqrt(mu * mu + 2 * rho * s * s)) / (s * s), g = gam(R), gd = gam(R + ell + m);
      const A = (c + m) / (R + ell + m), C0 = P * (m * (A - 1) - (1 - TAU) * c) / R, phi = m * (gd - g) / (ell + m);
      const VB = (phi * P * A - g * C0) / (1 + g + phi * (1 - al)), K = (1 - al) * VB / P - A;
      if (V0 <= VB) return { VB, pd: 1, E: 0, spread: NaN };
      const d = A + K * Math.pow(V0 / VB, -gd), H = -VB - C0 + m * P * K / (ell + m);
      const E = V0 + C0 - m * P * K / (ell + m) * Math.pow(V0 / VB, -gd) + H * Math.pow(V0 / VB, -g);
      const T = 5, x = Math.log(VB / V0), pd = Phi((x - mu * T) / (s * Math.sqrt(T))) + Math.exp(2 * mu * x / (s * s)) * Phi((x + mu * T) / (s * Math.sqrt(T)));
      return { VB, pd, E, spread: ((c + m) / d - m - R) * 1e4 }; };
    W['rollover-vb'] = W.__line({
      title: 'Rollover risk: shorter maturity, earlier default', prefix: 'rov',
      sub: 'Five-year risk-neutral default probability against the average maturity of debt that is continuously rolled over; assets 100 with payout 5 percent, coupon 6 percent, tax rate 20 percent, risk-free rate 5 percent.',
      legend: [['No liquidity cost', 'var(--series1)'], ['Liquidity cost ℓ', 'var(--series2)', '5 4']],
      sliders: [{ id: 'rov-P', key: 'P', label: 'Face value of debt P', min: 20, max: 80, step: 1, value: 50, fmt: v => v.toFixed(0) },
                { id: 'rov-s', key: 's', label: 'Asset volatility σ', min: 0.1, max: 0.4, step: 0.01, value: 0.25, fmt: v => pct(v, 0) },
                { id: 'rov-al', key: 'al', label: 'Default cost α', min: 0.1, max: 0.6, step: 0.01, value: 0.4, fmt: v => pct(v, 0) },
                { id: 'rov-l', key: 'l', label: 'Liquidity cost ℓ (bp)', min: 0, max: 300, step: 10, value: 100, fmt: v => v.toFixed(0) },
                { id: 'rov-T', key: 'T', label: 'Average maturity (marker, years)', min: 0.5, max: 20, step: 0.5, value: 1, fmt: v => v.toFixed(1) }],
      x: () => [0.5, 20], xl: 'Average maturity of debt (years)', yl: 'Five-year default probability', xf: v => v.toFixed(0), yf: v => pct(v, 0), ylim: () => [0, 1],
      series: p => { const a = [], b = []; for (let k = 0; k <= 78; k++) { const t = 0.5 + k * 0.25; a.push([t, model(t, p, 0).pd]); b.push([t, model(t, p, p.l / 1e4).pd]); }
        return [{ pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.T, y: model(p.T, p, 0).pd, color: 'var(--series1)', label: 'marker' }],
      readout: p => { const o = model(p.T, p, 0), q = model(p.T, p, p.l / 1e4), perp = model(1e4, p, 0);
        return [['Default boundary $V_B$', o.VB.toFixed(1), true], ['Boundary, perpetual debt', perp.VB.toFixed(1)], ['P(default in 5 years)', pct(o.pd, 1)],
                ['Credit spread', Number.isFinite(o.spread) ? o.spread.toFixed(0) + ' bp' : '—'], ['Spread with ℓ', Number.isFinite(q.spread) ? q.spread.toFixed(0) + ' bp' : '—'], ['Equity value', o.E.toFixed(1)]]; },
      tip: (p, x) => `maturity <b>${x.toFixed(1)}</b> years<br>P(default) ${pct(model(x, p, 0).pd, 1)}`
    });
  }

  /* @@VII-4-1@@ */
  /* VII.4.1  Aghion–Bolton: minimal efficiency loss from contingent control against the investor's outlay */
  {
    const Q = 0.6, YC = { g: 1.6, b: 0.4 }, YL = { g: 1.7, b: 0.9 };
    const solve = (K, B, pi) => { const dy = { g: YL.g - YC.g, b: YL.b - YC.b }, P = { g: Q, b: 1 - Q }, RE = Q * YC.g + (1 - Q) * YC.b;
      const jp = (th, sg) => P[th] * ((th === 'g') === (sg === 'hi') ? pi : 1 - pi);
      const G = {}, L = {}; for (const sg of ['hi', 'lo']) { G[sg] = jp('g', sg) * dy.g + jp('b', sg) * dy.b; L[sg] = jp('g', sg) * (B - dy.g) + jp('b', sg) * (B - dy.b); }
      let need = K - RE, loss = 0; const z = { hi: 0, lo: 0 };
      for (const sg of ['lo', 'hi'].sort((a, b) => L[a] / G[a] - L[b] / G[b])) { z[sg] = Math.min(Math.max(need, 0) / G[sg], 1); need -= z[sg] * G[sg]; loss += z[sg] * L[sg]; }
      return { zl: z.lo, zh: z.hi, loss, ok: need <= 1e-12 }; };
    W['ab-control'] = W.__line({
      title: 'Contingent control: the cost of pledging more to the investor', prefix: 'abc',
      sub: 'Smallest loss of surplus at which an investor who must recover the outlay $K$ is given control after verifiable signals; the entrepreneur continues for private benefit $B$, the investor liquidates for cash. Good state with probability 0.6.',
      legend: [['Perfect signal', 'var(--series1)'], ['Chosen precision π', 'var(--series2)', '5 4'], ['Uninformative signal', 'var(--ink2)', '2 3']],
      sliders: [{ id: 'abc-B', key: 'B', label: 'Private benefit B', min: 0.1, max: 1.2, step: 0.05, value: 0.6, fmt: v => v.toFixed(2) },
                { id: 'abc-pi', key: 'pi', label: 'Signal precision π', min: 0.5, max: 1, step: 0.01, value: 0.8, fmt: v => pct(v, 0) },
                { id: 'abc-K', key: 'K', label: 'Investor’s outlay K (marker)', min: 1.1, max: 1.38, step: 0.01, value: 1.2, fmt: v => v.toFixed(2) }],
      x: () => [1.1, 1.38], xl: 'Investor’s outlay K', yl: 'Loss of surplus', xf: v => v.toFixed(2), yf: v => v.toFixed(2), ylim: p => [Math.min(0, solve(1.38, p.B, 1).loss), Math.max(0.1, solve(1.38, p.B, 0.5).loss * 1.05)],
      series: p => { const mk = pi => { const a = []; for (let k = 0; k <= 56; k++) { const K = 1.1 + k * 0.005, s = solve(K, p.B, pi); a.push([K, s.ok ? s.loss : NaN]); } return a; };
        return [{ pts: mk(0.5), color: 'var(--ink2)', dash: '2 3', width: 1.5 }, { pts: mk(p.pi), color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: mk(1), color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const s = solve(p.K, p.B, p.pi); return s.ok ? [{ x: p.K, y: s.loss, color: 'var(--series2)', label: 'marker' }] : []; },
      readout: p => { const s = solve(p.K, p.B, p.pi);
        return [['Loss of surplus', s.ok ? s.loss.toFixed(3) : 'infeasible', true], ['Investor control, low signal', pct(s.zl, 0)], ['Investor control, high signal', pct(s.zh, 0)], ['Loss with perfect signal', solve(p.K, p.B, 1).loss.toFixed(3)]]; },
      tip: (p, x) => { const s = solve(x, p.B, p.pi); return `K = <b>${x.toFixed(3)}</b><br>loss ${s.ok ? s.loss.toFixed(3) : '—'}`; }
    });
  }


  /* @@VII-4-2@@ */
  /* VII.4.2  Hart–Moore: enforceable claim plus cumulative cash flow over the life of a project; its minimum is debt capacity */
  {
    const R = [5, 15, 30, 45, 55], T = 5, Cc = [0]; for (let t = 0; t < T; t++) Cc.push(Cc[t] + R[t]);
    const calc = p => { const L = [], v = []; for (let t = 0; t <= T; t++) L.push(p.L0 * Math.pow(1 - p.dep, t)); const V0 = Cc[T] + L[T];
      for (let t = 0; t <= T; t++) v.push(p.b * V0 + (1 - p.b) * (Cc[t] + L[t]));
      let k = 0; for (let t = 1; t <= T; t++) if (v[t] < v[k]) k = t; return { v, cap: v[k], tb: k, V0 }; };
    W['hm-capacity'] = W.__line({
      title: 'Debt capacity when human capital cannot be pledged', prefix: 'hmc',
      sub: 'Cumulative cash flow plus the claim a creditor can enforce, $\\beta V_0 + (1 - \\beta)(C_t + L_t)$, at each date of a five-year project with cash flows 5, 15, 30, 45 and 55; the lowest point is the debt capacity.',
      legend: [['Enforceable amount by date', 'var(--series1)'], ['Loan of 90', 'var(--series2)', '5 4']],
      sliders: [{ id: 'hmc-L0', key: 'L0', label: 'Initial liquidation value $L_0$', min: 10, max: 100, step: 5, value: 80, fmt: v => v.toFixed(0) },
                { id: 'hmc-dep', key: 'dep', label: 'Annual depreciation of assets', min: 0, max: 0.6, step: 0.01, value: 0.25, fmt: v => pct(v, 0) },
                { id: 'hmc-b', key: 'b', label: 'Creditor bargaining power β', min: 0, max: 1, step: 0.05, value: 0.3, fmt: v => v.toFixed(2) }],
      x: () => [0, 5], xl: 'Date (years)', yl: 'Enforceable amount', xf: v => v.toFixed(0), yf: v => v.toFixed(0), ylim: () => [0, 220],
      series: p => { const c = calc(p); return [{ pts: [[0, 90], [5, 90]], color: 'var(--series2)', dash: '5 4', width: 1.5 }, { pts: c.v.map((y, t) => [t, y]), color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const c = calc(p); return [{ x: c.tb, y: c.cap, color: 'var(--series1)', label: 'capacity' }]; },
      readout: p => { const c = calc(p); return [['Debt capacity', c.cap.toFixed(1), true], ['Binding date', 'year ' + c.tb], ['Project value $V_0$', c.V0.toFixed(1)], ['Loan of 90', c.cap >= 90 ? 'financed' : 'not financed']]; },
      tip: (p, x) => { const c = calc(p), t = Math.round(x); return `year <b>${t}</b><br>enforceable ${c.v[t].toFixed(1)}`; }
    });
  }


  /* @@VII-4-3@@ */
  /* VII.4.3  Bolton–Scharfstein: debt capacity against the probability of having cash, for one, two and three creditors */
  {
    const L = 0.4, VC = 1.0, VB = 0.9;
    const P = (N, p) => L + (1 - Math.pow(1 - p.b, N)) * (VC - L), s = (N, p) => Math.pow(1 - p.f, N - 1);
    const rec = (N, p) => s(N, p) * (L + (1 - Math.pow(1 - p.b, N)) * (VB - L)) + (1 - s(N, p)) * L;
    const cap = (N, th, p) => th * P(N, p) + (1 - th) * rec(N, p), dw = (N, th, p) => (1 - th) * (1 - s(N, p)) * (VB - L);
    W['bs-creditors'] = W.__line({
      title: 'How many creditors? Deterring strategic default against costly workouts', prefix: 'bsc',
      sub: 'Debt capacity against the probability $\\theta$ that the firm has cash, for one, two and three creditors with complementary claims; liquidation value 0.4, value to an outside buyer 0.9, manager’s continuation value 1.0.',
      legend: [['One creditor', 'var(--series1)'], ['Two creditors', 'var(--series2)', '5 4'], ['Three creditors', 'var(--ink2)', '2 3']],
      sliders: [{ id: 'bsc-b', key: 'b', label: 'Creditor share of surplus β', min: 0.1, max: 0.9, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'bsc-f', key: 'f', label: 'Holdout probability per creditor', min: 0, max: 0.8, step: 0.05, value: 0.4, fmt: v => pct(v, 0) },
                { id: 'bsc-t', key: 't', label: 'Probability of cash θ (marker)', min: 0, max: 1, step: 0.01, value: 0.9, fmt: v => v.toFixed(2) }],
      x: () => [0, 1], xl: 'Probability that the firm has cash θ', yl: 'Debt capacity', xf: v => v.toFixed(1), yf: v => v.toFixed(2), ylim: () => [0.4, 1.0],
      series: p => { const mk = N => { const a = []; for (let k = 0; k <= 100; k++) a.push([k / 100, cap(N, k / 100, p)]); return a; };
        return [{ pts: mk(3), color: 'var(--ink2)', dash: '2 3', width: 2 }, { pts: mk(2), color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: mk(1), color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { let bN = 1; for (const N of [2, 3]) if (cap(N, p.t, p) > cap(bN, p.t, p)) bN = N; return [{ x: p.t, y: cap(bN, p.t, p), color: 'var(--series1)', label: 'best: ' + bN }]; },
      readout: p => { let bN = 1; for (const N of [2, 3]) if (cap(N, p.t, p) > cap(bN, p.t, p)) bN = N;
        return [['Capacity-maximizing creditors', String(bN), true], ['Capacity with 1 / 2 / 3', [1, 2, 3].map(N => cap(N, p.t, p).toFixed(2)).join(' / ')], ['Deadweight with 2 / 3', [2, 3].map(N => dw(N, p.t, p).toFixed(3)).join(' / ')], ['Buyback price with 1 / 3', P(1, p).toFixed(2) + ' / ' + P(3, p).toFixed(2)]]; },
      tip: (p, x) => `θ = <b>${x.toFixed(2)}</b><br>${[1, 2, 3].map(N => cap(N, x, p).toFixed(3)).join(' · ')}`
    });
  }


  /* @@VII-4-4@@ */
  /* VII.4.4  Optimal covenant threshold: value of a covenant against its threshold */
  {
    const MG = 2, MB = 1, Q = 0.8, Phi = W.__normal.Phi;
    const val = (k, p) => (1 - Q) * Phi((k - MB) / p.s) * p.G - Q * Phi((k - MG) / p.s) * p.c;
    const ks = p => (MG + MB) / 2 - p.s * p.s * Math.log(Q * p.c / ((1 - Q) * p.G)) / (MG - MB);
    const viol = (k, p) => Q * Phi((k - MG) / p.s) + (1 - Q) * Phi((k - MB) / p.s);
    W['cov-threshold'] = W.__line({
      title: 'How tight should a covenant be?', prefix: 'cvt',
      sub: 'Value created by a financial covenant against its threshold, when healthy firms (80 percent) have mean coverage 2 and troubled firms 1; creditor intervention gains $G$ in troubled firms and costs $c$ in healthy ones.',
      legend: [['Value of the covenant', 'var(--series1)']],
      sliders: [{ id: 'cvt-c', key: 'c', label: 'Cost of a false alarm c', min: 0.005, max: 0.2, step: 0.005, value: 0.03, fmt: v => v.toFixed(3) },
                { id: 'cvt-G', key: 'G', label: 'Gain from intervention G', min: 0.05, max: 0.6, step: 0.01, value: 0.3, fmt: v => v.toFixed(2) },
                { id: 'cvt-s', key: 's', label: 'Noise in the signal σ', min: 0.2, max: 1.0, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) }],
      x: () => [0.5, 3], xl: 'Covenant threshold k (coverage ratio)', yl: 'Value created', xf: v => v.toFixed(1), yf: v => v.toFixed(2),
      ylim: p => { let lo = 0, hi = 0.01; for (let j = 0; j <= 50; j++) { const v = val(0.5 + j * 0.05, p); lo = Math.min(lo, v); hi = Math.max(hi, v); } return [lo - 0.005, hi * 1.15]; },
      series: p => { const a = []; for (let j = 0; j <= 100; j++) { const k = 0.5 + j * 0.025; a.push([k, val(k, p)]); } return [{ pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const k = ks(p); return k >= 0.5 && k <= 3 ? [{ x: k, y: val(k, p), color: 'var(--series1)', label: 'k*' }] : []; },
      readout: p => { const k = ks(p), v = viol(k, p);
        return [['Optimal threshold k*', k.toFixed(2), true], ['Value at k*', val(k, p).toFixed(4)], ['P(violation)', pct(v, 0)], ['Healthy share of violations', pct(Q * Phi((k - MG) / p.s) / v, 0)]]; },
      tip: (p, x) => `k = <b>${x.toFixed(2)}</b><br>value ${val(x, p).toFixed(4)} · P(violation) ${pct(viol(x, p), 0)}`
    });
  }

  /* @@VII-4-5@@ */
  /* VII.4.5  Investor protection: diversion, outside ownership and firm scale against the strength of protection */
  {
    const plan = (k, p) => { const pi = I => p.A * Math.pow(I, p.th); let best = null;
      for (let j = 0; j <= 4000; j++) { const I = p.W + j * (6 - p.W) / 4000, need = (I - p.W) / pi(I); let x;
        if (!Number.isFinite(k)) x = need; else { const d = 1 - 4 * need / k; if (d < 0) continue; x = (k - k * Math.sqrt(d)) / 2; }
        if (x > 1) continue; const U = pi(I) - I - (Number.isFinite(k) ? pi(I) * x * x / (2 * k) : 0);
        if (!best || U > best.U) best = { U, I, x, s: Number.isFinite(k) ? x / k : 0, ext: I - p.W }; }
      return best; };
    W['llsv-protection'] = W.__line({
      title: 'Investor protection, diversion and the size of firms', prefix: 'llp',
      sub: 'An entrepreneur with wealth $W$ finances a firm with profits $AI^{\\theta}$ by selling equity to investors who anticipate that he will divert a share $x/k$ of profits; $k$ measures legal protection.',
      legend: [['Share of profits diverted', 'var(--series1)'], ['Share of equity sold to outsiders', 'var(--series2)', '5 4'], ['Investment relative to perfect protection', 'var(--ink2)', '2 3']],
      sliders: [{ id: 'llp-A', key: 'A', label: 'Productivity A', min: 1.1, max: 2.5, step: 0.05, value: 1.5, fmt: v => v.toFixed(2) },
                { id: 'llp-th', key: 'th', label: 'Returns to scale θ', min: 0.3, max: 0.8, step: 0.05, value: 0.6, fmt: v => v.toFixed(2) },
                { id: 'llp-W', key: 'W', label: 'Entrepreneur’s wealth W', min: 0.05, max: 0.6, step: 0.05, value: 0.2, fmt: v => v.toFixed(2) },
                { id: 'llp-k', key: 'k', label: 'Protection k (marker)', min: 0.5, max: 16, step: 0.5, value: 1, fmt: v => v.toFixed(1) }],
      x: () => [0.5, 16], xl: 'Strength of investor protection k', yl: 'Share', xf: v => v.toFixed(0), yf: v => pct(v, 0), ylim: () => [0, 1.05],
      series: p => { const ref = plan(Infinity, p), a = [], b = [], c = [];
        for (let j = 0; j <= 62; j++) { const k = 0.5 + j * 0.25, r = plan(k, p); a.push([k, r ? r.s : NaN]); b.push([k, r ? r.x : NaN]); c.push([k, r ? r.I / ref.I : NaN]); }
        return [{ pts: c, color: 'var(--ink2)', dash: '2 3', width: 2 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const r = plan(p.k, p); return r ? [{ x: p.k, y: r.s, color: 'var(--series1)', label: 'marker' }] : []; },
      readout: p => { const r = plan(p.k, p), ref = plan(Infinity, p);
        return [['Diversion rate', pct(r.s, 1), true], ['Outside share', pct(r.x, 0)], ['Investment / perfect', r.I.toFixed(2) + ' / ' + ref.I.toFixed(2)], ['External finance', r.ext.toFixed(2)], ['Payoff / perfect', r.U.toFixed(3) + ' / ' + ref.U.toFixed(3)]]; },
      tip: (p, x) => { const r = plan(x, p); return `k = <b>${x.toFixed(1)}</b><br>diverted ${pct(r.s, 1)} · outside ${pct(r.x, 0)}`; }
    });
  }

  /* @@VII-5-1@@ */
  /* VII.5.1  q-theory: investment rate against log profitability, and attenuation from measured q */
  {
    const N = 9, Phi = W.__normal.Phi;
    const solve = (phi, p) => { const rho = p.rho, sz = 0.15, dl = p.dl, b = 0.95, sd = sz / Math.sqrt(1 - rho * rho), g = [], h = 5 * sd / (N - 1);
      for (let j = 0; j < N; j++) g.push(-2.5 * sd + j * h);
      const P = g.map(x => { const r = g.map(y => Phi((y - rho * x + h / 2) / sz) - Phi((y - rho * x - h / 2) / sz)); const s = r.reduce((a, c) => a + c, 0); return r.map(c => c / s); });
      const zb = (1 + phi * dl) * (1 - b) / b + dl + phi * dl * dl / 2, z = g.map(x => zb * Math.exp(x - sd * sd / 2));
      let q = Array(N).fill(1);
      for (let it = 0; it < 3000; it++) { const v = q.map((qq, j) => { const i = (qq - 1) / phi; return z[j] - i - phi / 2 * i * i + (1 - dl + i) * qq; });
        const qn = P.map(r => b * r.reduce((a, c, k) => a + c * v[k], 0)); let d = 0; for (let j = 0; j < N; j++) d = Math.max(d, Math.abs(qn[j] - q[j])); q = qn; if (d < 1e-11) break; }
      return { g, q, i: q.map(qq => (qq - 1) / phi) }; };
    W['q-theory'] = W.__line({
      title: 'Investment and marginal q in the neoclassical model', prefix: 'qth',
      sub: 'Investment rate against the log profitability state in a model with quadratic adjustment cost $\\phi$, constant returns and AR(1) profitability; mean profitability is set so that investment equals depreciation on average for each cost, so the curves differ only in their sensitivity.',
      legend: [['Adjustment cost φ', 'var(--series1)'], ['Double the cost', 'var(--series2)', '5 4']],
      sliders: [{ id: 'qth-phi', key: 'phi', label: 'Adjustment cost φ', min: 3, max: 20, step: 0.5, value: 4, fmt: v => v.toFixed(1) },
                { id: 'qth-rho', key: 'rho', label: 'Persistence of profitability ρ', min: 0, max: 0.75, step: 0.05, value: 0.7, fmt: v => v.toFixed(2) },
                { id: 'qth-dl', key: 'dl', label: 'Depreciation δ', min: 0.04, max: 0.14, step: 0.01, value: 0.1, fmt: v => pct(v, 0) },
                { id: 'qth-rel', key: 'rel', label: 'Reliability of measured q', min: 0.1, max: 1, step: 0.05, value: 0.5, fmt: v => pct(v, 0) }],
      x: p => { const s = 0.15 / Math.sqrt(1 - p.rho * p.rho); return [-2.6 * s, 2.6 * s]; }, xl: 'Log profitability (deviation from mean)', yl: 'Investment rate I/K', xf: v => v.toFixed(2), yf: v => pct(v, 0),
      ylim: p => { const s = solve(p.phi, p), lo = s.i[0], hi = s.i[N - 1]; return [Math.min(0, lo - 0.02), Math.max(0.2, hi + 0.02)]; },
      series: p => { const mk = f => { const s = solve(f, p); return s.g.map((x, j) => [x, s.i[j]]); };
        return [{ pts: mk(2 * p.phi), color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: mk(p.phi), color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const s = solve(p.phi, p); return [{ x: 0, y: s.i[(N - 1) / 2], color: 'var(--series1)', label: 'mean state' }]; },
      readout: p => { const s = solve(p.phi, p);
        return [['Marginal q, mean state', s.q[(N - 1) / 2].toFixed(3), true], ['q range', s.q[0].toFixed(2) + ' to ' + s.q[N - 1].toFixed(2)], ['True slope 1/φ', (1 / p.phi).toFixed(3)], ['Estimated slope', (p.rel / p.phi).toFixed(3)]]; },
      tip: (p, x) => `log z = <b>${x.toFixed(2)}</b>`
    });
  }

  /* @@VII-5-2@@ */
  /* VII.5.2  Kaplan–Zingales: investment-cash flow sensitivity against internal funds */
  {
    const inv = (W, k, al) => { const A = 1 / al; if (W >= 1) return 1; const f = I => A * al * Math.pow(I, al - 1) - 1 - k * (I - W);
      let lo = Math.max(W, 1e-9), hi = 1; for (let r = 0; r < 80; r++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; } return (lo + hi) / 2; };
    const sens = (W, k, al) => { if (W >= 1) return 0; const I = inv(W, k, al), Fpp = (1 / al) * al * (al - 1) * Math.pow(I, al - 2); return k / (k - Fpp); };
    W['kz-sensitivity'] = W.__line({
      title: 'Does a larger cash-flow sensitivity mean tighter constraints?', prefix: 'kzs',
      sub: 'Sensitivity of investment to internal funds, $dI/dW = C^{\\prime\\prime}/(C^{\\prime\\prime} - F^{\\prime\\prime})$, for a firm with $F(I) = I^{\\alpha}/\\alpha$ (unconstrained investment 1) and external-finance premium $\\tfrac{k}{2}(I - W)^2$.',
      legend: [['Cost wedge k', 'var(--series1)'], ['Three times the wedge', 'var(--series2)', '5 4']],
      sliders: [{ id: 'kzs-k', key: 'k', label: 'Cost wedge k', min: 0.2, max: 5, step: 0.1, value: 1, fmt: v => v.toFixed(1) },
                { id: 'kzs-al', key: 'al', label: 'Curvature α', min: 0.2, max: 0.8, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'kzs-W', key: 'W', label: 'Internal funds W (marker)', min: 0, max: 1.5, step: 0.01, value: 0.5, fmt: v => v.toFixed(2) }],
      x: () => [0, 1.5], xl: 'Internal funds W (unconstrained investment = 1)', yl: 'Sensitivity dI/dW', xf: v => v.toFixed(1), yf: v => v.toFixed(1), ylim: () => [0, 1],
      series: p => { const mk = k => { const a = []; for (let j = 0; j <= 150; j++) { const W = j / 100; a.push([W, W < 1 ? sens(W, k, p.al) : NaN]); } return a; };
        return [{ pts: [[1, 0], [1.5, 0]], color: 'var(--series1)', width: 2.5 }, { pts: mk(3 * p.k), color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: mk(p.k), color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.W, y: sens(p.W, p.k, p.al), color: 'var(--series1)', label: 'marker' }],
      readout: p => [['Sensitivity dI/dW', sens(p.W, p.k, p.al).toFixed(3), true], ['Investment', inv(p.W, p.k, p.al).toFixed(3)], ['External funds raised', Math.max(0, inv(p.W, p.k, p.al) - p.W).toFixed(3)], ['Sensitivity with 3k', sens(p.W, 3 * p.k, p.al).toFixed(3)]],
      tip: (p, x) => `W = <b>${x.toFixed(2)}</b><br>dI/dW ${sens(x, p.k, p.al).toFixed(3)}`
    });
  }


  /* @@VII-5-3@@ */
  /* VII.5.3  Gomes / Hennessy–Whited: investment policy with costly equity, by productivity state */
  {
    const B = 0.95, DL = 0.1, AL = 0.65, PH = 0.1, RHO = 0.75, SZ = 0.3, N = 9, NK = 90, Phi = W.__normal.Phi;
    const sd = SZ / Math.sqrt(1 - RHO * RHO), g = [], h = 5 * sd / (N - 1); for (let j = 0; j < N; j++) g.push(-2.5 * sd + j * h);
    const P = g.map(x => { const r = g.map(y => Phi((y - RHO * x + h / 2) / SZ) - Phi((y - RHO * x - h / 2) / SZ)); const s = r.reduce((a, c) => a + c, 0); return r.map(c => c / s); });
    const z = g.map(x => 0.3 * Math.exp(x)), K = []; for (let i = 0; i < NK; i++) K.push(Math.exp(Math.log(0.05) + i * (Math.log(12) - Math.log(0.05)) / (NK - 1)));
    const D = []; for (let j = 0; j < N; j++) { D.push([]); for (let a = 0; a < NK; a++) { const row = new Float64Array(NK); for (let b = 0; b < NK; b++) { const I = K[b] - (1 - DL) * K[a]; row[b] = z[j] * Math.pow(K[a], AL) - I - PH / 2 * I * I / K[a]; } D[j].push(row); } }
    const cache = {};
    const solve = (l0, l1) => { const key = l0 + '_' + l1; if (cache[key]) return cache[key];
      let V = Array.from({ length: N }, () => new Float64Array(NK)), pol = Array.from({ length: N }, () => new Int32Array(NK));
      for (let it = 0; it < 1500; it++) { const EV = P.map(r => { const e = new Float64Array(NK); for (let k = 0; k < N; k++) if (r[k] > 0) for (let b = 0; b < NK; b++) e[b] += r[k] * V[k][b]; return e; });
        let diff = 0; const Vn = Array.from({ length: N }, () => new Float64Array(NK));
        for (let j = 0; j < N; j++) for (let a = 0; a < NK; a++) { let best = -1e18, bi = 0; const row = D[j][a];
          for (let b = 0; b < NK; b++) { const d = row[b], v = (d >= 0 ? d : (1 + l1) * d - l0) + B * EV[j][b]; if (v > best) { best = v; bi = b; } }
          Vn[j][a] = best; pol[j][a] = bi; diff = Math.max(diff, Math.abs(best - V[j][a])); }
        V = Vn; if (diff < 1e-6) break; }
      return (cache[key] = { V, pol }); };
    const ka = (() => { let i = 0; for (let a = 0; a < NK; a++) if (Math.abs(K[a] - 2.4) < Math.abs(K[i] - 2.4)) i = a; return i; })();
    const rate = (s, j) => (K[s.pol[j][ka]] - (1 - DL) * K[ka]) / K[ka];
    W['dyn-invest'] = W.__line({
      title: 'Investment policy when equity is costly to issue', prefix: 'dyi',
      sub: 'Optimal investment rate against log productivity for a firm with capital 2.4, from value function iteration on a dynamic model with decreasing returns ($\\alpha = 0.65$), adjustment costs and equity issuance costs $\\lambda_0 + \\lambda_1 e$.',
      legend: [['With issuance costs', 'var(--series1)'], ['Without issuance costs', 'var(--series2)', '5 4']],
      sliders: [{ id: 'dyi-l1', key: 'l1', label: 'Proportional cost λ₁', min: 0, max: 0.3, step: 0.05, value: 0.05, fmt: v => pct(v, 0) },
                { id: 'dyi-l0', key: 'l0', label: 'Fixed cost λ₀', min: 0, max: 0.05, step: 0.01, value: 0.01, fmt: v => v.toFixed(2) }],
      x: () => [g[0] - 0.05, g[N - 1] + 0.05], xl: 'Log productivity (deviation from mean)', yl: 'Investment rate I/K', xf: v => v.toFixed(1), yf: v => pct(v, 0),
      series: p => { const s1 = solve(p.l0, p.l1), s0 = solve(0, 0);
        return [{ pts: g.map((x, j) => [x, rate(s0, j)]), color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: g.map((x, j) => [x, rate(s1, j)]), color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const s1 = solve(p.l0, p.l1); return g.map((x, j) => { const d = D[j][ka][s1.pol[j][ka]]; return { x, y: rate(s1, j), color: d < -1e-12 ? 'var(--series2)' : 'var(--series1)', label: '' }; }); },
      readout: p => { const s1 = solve(p.l0, p.l1); let iss = 0, pay = 0; g.forEach((x, j) => { const d = D[j][ka][s1.pol[j][ka]]; if (d < -1e-12) iss++; else pay++; });
        return [['States with equity issue', iss + ' of ' + N, true], ['States paying out or at zero', String(pay)], ['I/K, top state with costs', pct(rate(s1, N - 1), 1)], ['I/K, top state without', pct(rate(solve(0, 0), N - 1), 1)]]; },
      tip: (p, x) => `log z = <b>${x.toFixed(2)}</b>`
    });
  }

  /* @@VII-5-4@@ */
  /* VII.5.4  DeMarzo–Sannikov: investors' value and total value against the manager's continuation value */
  {
    const MU = 10, R = 0.1, LAM = 1;
    const integ = (Wb, p, keep) => { const n = 1500, hstep = -Wb / n; let W = Wb, b = (MU - p.g * Wb) / R, bp = -1; const pts = keep ? [[W, b]] : null;
      const f = (w, y0, y1) => [y1, 2 * (R * y0 - MU - p.g * w * y1) / Math.pow(LAM * p.s, 2)];
      for (let i = 0; i < n; i++) { const k1 = f(W, b, bp), k2 = f(W + hstep / 2, b + hstep / 2 * k1[0], bp + hstep / 2 * k1[1]), k3 = f(W + hstep / 2, b + hstep / 2 * k2[0], bp + hstep / 2 * k2[1]), k4 = f(W + hstep, b + hstep * k3[0], bp + hstep * k3[1]);
        b += hstep / 6 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]); bp += hstep / 6 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]); W += hstep; if (keep) pts.push([W, b]); if (!Number.isFinite(b)) return keep ? pts : -1e12; }
      return keep ? pts.reverse() : b; };
    const solve = p => { let lo = 0.1, hi = null; for (let w = 0.5; w < 150; w += 0.5) { if (integ(w, p, false) < p.L) { hi = w; break; } lo = w; }
      if (hi === null) return null; for (let r = 0; r < 50; r++) { const m = (lo + hi) / 2; if (integ(m, p, false) > p.L) lo = m; else hi = m; }
      const Wb = (lo + hi) / 2, pts = integ(Wb, p, true); let k = 0; pts.forEach((q, i) => { if (q[1] > pts[k][1]) k = i; }); return { Wb, pts, Ws: pts[k][0], bs: pts[k][1] }; };
    W['ds-contract'] = W.__line({
      title: 'The optimal dynamic contract and its credit line', prefix: 'dsc',
      sub: 'Investors’ value $b(W)$ and total value $b(W) + W$ against the manager’s continuation value $W$, from $rb = \\mu + \\gamma W b^{\\prime} + \\tfrac12\\lambda^2\\sigma^2 b^{\\prime\\prime}$ with $b(0) = L$ and $b^{\\prime}(\\bar W) = -1$; mean cash flow 10, $r = 10\\%$, $\\lambda = 1$.',
      legend: [['Investors’ value b(W)', 'var(--series1)'], ['Total value b(W) + W', 'var(--series2)', '5 4'], ['First best μ/r', 'var(--ink2)', '2 3']],
      sliders: [{ id: 'dsc-s', key: 's', label: 'Cash-flow volatility σ', min: 2, max: 10, step: 0.5, value: 5, fmt: v => v.toFixed(1) },
                { id: 'dsc-L', key: 'L', label: 'Liquidation value L', min: 20, max: 90, step: 5, value: 50, fmt: v => v.toFixed(0) },
                { id: 'dsc-g', key: 'g', label: 'Manager’s discount rate γ', min: 0.11, max: 0.25, step: 0.01, value: 0.15, fmt: v => pct(v, 0) }],
      x: p => { const s = solve(p); return [0, s ? s.Wb * 1.05 : 10]; }, xl: 'Manager’s continuation value W', yl: 'Value', xf: v => v.toFixed(0), yf: v => v.toFixed(0),
      ylim: p => [Math.min(p.L, 40) - 5, 105],
      series: p => { const s = solve(p); if (!s) return [];
        return [{ pts: [[0, MU / R], [s.Wb * 1.05, MU / R]], color: 'var(--ink2)', dash: '2 3', width: 1.2 }, { pts: s.pts.map(q => [q[0], q[1] + q[0]]), color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: s.pts, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const s = solve(p); if (!s) return []; return [{ x: s.Ws, y: s.bs, color: 'var(--series1)', label: 'W*' }, { x: s.Wb, y: (MU - p.g * s.Wb) / R, color: 'var(--series1)', label: 'pay' }]; },
      readout: p => { const s = solve(p); if (!s) return [['Contract', 'not found', true]];
        return [['Payment boundary $\\bar W$', s.Wb.toFixed(1), true], ['Credit line', (s.Wb / LAM).toFixed(1)], ['Debt coupon', (MU - p.g * s.Wb / LAM).toFixed(2)], ['Total value at W*', (s.bs + s.Ws).toFixed(1)], ['Share of first best', pct((s.bs + s.Ws) / (MU / R), 0)]]; },
      tip: (p, x) => `W = <b>${x.toFixed(1)}</b>`
    });
  }


  /* @@VII-5-5@@ */
  /* VII.5.5  Froot–Scharfstein–Stein: expected firm value against the hedge ratio */
  {
    const W0 = 0.8, NE = 101;
    const P = (w, th, k) => { const Iu = th * th; let I;
      if (w >= Iu) I = Iu; else { const f = I => th / Math.sqrt(I) - 1 - k * (I - w); let lo = 1e-12, hi = Iu; if (f(lo) <= 0) I = lo; else { for (let r = 0; r < 60; r++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; } I = (lo + hi) / 2; } }
      return 2 * th * Math.sqrt(I) - I - k / 2 * Math.pow(Math.max(I - w, 0), 2) + w; };
    const EP = (h, p) => { let tot = 0, wsum = 0; for (let j = 0; j < NE; j++) { const x = -5 + 10 * j / (NE - 1), wt = Math.exp(-x * x / 2), e = p.s * x, th = Math.exp(p.kap * e - p.kap * p.kap * p.s * p.s / 2);
      tot += wt * P(W0 + (1 - h) * e, th, p.k); wsum += wt; } return tot / wsum; };
    const best = p => { let bh = 0, bv = -1e9; for (let j = 0; j <= 250; j++) { const h = -1 + 2.5 * j / 250, v = EP(h, p); if (v > bv) { bv = v; bh = h; } } return { h: bh, v: bv }; };
    W['fss-hedge'] = W.__line({
      title: 'How much should a firm hedge?', prefix: 'fss',
      sub: 'Expected value of a firm with expected internal funds 0.8 against its hedge ratio, when external funds carry a premium $\\tfrac{k}{2}e^2$ and investment productivity co-moves with the cash-flow shock with intensity $\\kappa$.',
      legend: [['Expected value', 'var(--series1)'], ['Full hedge (h = 1)', 'var(--ink2)', '2 3']],
      sliders: [{ id: 'fss-kap', key: 'kap', label: 'Co-movement of opportunities κ', min: 0, max: 1.2, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'fss-k', key: 'k', label: 'External-finance cost k', min: 0.5, max: 5, step: 0.25, value: 2, fmt: v => v.toFixed(2) },
                { id: 'fss-s', key: 's', label: 'Cash-flow risk s', min: 0.1, max: 0.6, step: 0.05, value: 0.4, fmt: v => v.toFixed(2) }],
      x: () => [-1, 1.5], xl: 'Hedge ratio h', yl: 'Expected value of the firm', xf: v => v.toFixed(1), yf: v => v.toFixed(3),
      series: p => { const a = []; for (let j = 0; j <= 50; j++) { const h = -1 + 2.5 * j / 50; a.push([h, EP(h, p)]); } const lo = Math.min(...a.map(q => q[1])), hi = Math.max(...a.map(q => q[1]));
        return [{ pts: [[1, lo], [1, hi]], color: 'var(--ink2)', dash: '2 3', width: 1.2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const b = best(p); return [{ x: b.h, y: b.v, color: 'var(--series1)', label: 'optimal' }]; },
      readout: p => { const b = best(p); return [['Optimal hedge ratio', b.h.toFixed(2), true], ['Gain over no hedge', (b.v - EP(0, p)).toFixed(4)], ['Gain over full hedge', (b.v - EP(1, p)).toFixed(4)]]; },
      tip: (p, x) => `h = <b>${x.toFixed(2)}</b><br>E[value] ${EP(x, p).toFixed(4)}`
    });
  }


  /* @@VII-5-6@@ */
  /* VII.5.6  McDonald–Siegel: value of the option to invest against project value */
  {
    const R = 0.05, I = 1, Phi = W.__normal.Phi;
    const beta = p => { const a = 0.5 - (R - p.d) / (p.s * p.s); return a + Math.sqrt(a * a + 2 * R / (p.s * p.s)); };
    const thr = p => { const b = beta(p); return b / (b - 1) * I; };
    const F = (V, p) => { const b = beta(p), Vs = thr(p); return V < Vs ? (Vs - I) * Math.pow(V / Vs, b) : V - I; };
    const pinv = (V0, p) => { const Vs = thr(p); if (V0 >= Vs) return 1; const m = R - p.d - p.s * p.s / 2, x = Math.log(Vs / V0), T = 10, sq = p.s * Math.sqrt(T);
      return Phi((-x + m * T) / sq) + Math.exp(2 * m * x / (p.s * p.s)) * Phi((-x - m * T) / sq); };
    W['real-option'] = W.__line({
      title: 'The option to invest and the value of waiting', prefix: 'rop',
      sub: 'Value of the right to invest in a project costing 1 whose value follows a geometric Brownian motion, $F(V) = (V^* - I)(V/V^*)^{\\beta}$ below the threshold $V^*$, against the project’s current value; risk-free rate 5 percent.',
      legend: [['Option to invest F(V)', 'var(--series1)'], ['Invest now: max(V − I, 0)', 'var(--series2)', '5 4']],
      sliders: [{ id: 'rop-s', key: 's', label: 'Volatility σ', min: 0.05, max: 0.6, step: 0.01, value: 0.2, fmt: v => pct(v, 0) },
                { id: 'rop-d', key: 'd', label: 'Payout yield δ', min: 0.01, max: 0.15, step: 0.01, value: 0.05, fmt: v => pct(v, 0) },
                { id: 'rop-V', key: 'V', label: 'Project value V (marker)', min: 0.2, max: 4, step: 0.05, value: 1, fmt: v => v.toFixed(2) }],
      x: () => [0, 4], xl: 'Project value V (cost = 1)', yl: 'Value', xf: v => v.toFixed(1), yf: v => v.toFixed(1), ylim: () => [0, 3],
      series: p => { const a = [], b = []; for (let j = 0; j <= 200; j++) { const V = 4 * j / 200; a.push([V, F(V, p)]); b.push([V, Math.max(V - I, 0)]); }
        return [{ pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const Vs = thr(p), m = [{ x: p.V, y: F(p.V, p), color: 'var(--series1)', label: '' }]; if (Vs <= 4) m.push({ x: Vs, y: Vs - I, color: 'var(--series2)', label: 'V*' }); return m; },
      readout: p => [['Threshold V*/I', thr(p).toFixed(2), true], ['Root β', beta(p).toFixed(3)], ['Option value at V', F(p.V, p).toFixed(3)], ['Value of waiting', (F(p.V, p) - Math.max(p.V - I, 0)).toFixed(3)], ['P(invest within 10 years)', pct(pinv(p.V, p), 0)]],
      tip: (p, x) => `V = <b>${x.toFixed(2)}</b><br>F ${F(x, p).toFixed(3)}`
    });
  }


  /* @@VII-6-1@@ */
  /* VII.6.1  Dividend irrelevance and personal taxes: after-tax value of a share against the dividend yield */
  {
    const R = 0.08;
    const v = (d, p) => (1 - p.td) * (1 - Math.exp(-d * p.T)) + (1 - p.tg) * Math.exp(-d * p.T) + p.tg * Math.exp(-R * p.T);
    W['payout-tax'] = W.__line({
      title: 'Dividends, capital gains and the after-tax value of a share', prefix: 'ptx',
      sub: 'After-tax value of a share worth 1, held for $T$ years by an investor who discounts at 8 percent, when the firm pays a constant dividend yield $d$; before taxes the value is 1 whatever the yield.',
      legend: [['After-tax value v(d)', 'var(--series1)'], ['Pre-tax value', 'var(--series2)', '5 4']],
      sliders: [{ id: 'ptx-td', key: 'td', label: 'Dividend tax $\\tau_d$', min: 0, max: 0.5, step: 0.01, value: 0.35, fmt: v => pct(v, 0) },
                { id: 'ptx-tg', key: 'tg', label: 'Capital-gains tax $\\tau_g$', min: 0, max: 0.4, step: 0.01, value: 0.15, fmt: v => pct(v, 0) },
                { id: 'ptx-T', key: 'T', label: 'Holding period T (years)', min: 1, max: 40, step: 1, value: 20, fmt: v => v.toFixed(0) },
                { id: 'ptx-d', key: 'd', label: 'Dividend yield d (marker)', min: 0, max: 0.1, step: 0.005, value: 0.04, fmt: v => pct(v, 1) }],
      x: () => [0, 0.1], xl: 'Dividend yield d', yl: 'Value per dollar of price', xf: v => pct(v, 0), yf: v => v.toFixed(2),
      ylim: p => { const lo = Math.min(v(0, p), v(0.1, p)); return [Math.max(0, Math.floor((lo - 0.05) * 20) / 20), 1.02]; },
      series: p => { const a = []; for (let j = 0; j <= 100; j++) { const d = 0.1 * j / 100; a.push([d, v(d, p)]); }
        return [{ pts: [[0, 1], [0.1, 1]], color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.d, y: v(p.d, p), color: 'var(--series1)', label: '' }],
      readout: p => [['Value, no dividends', v(0, p).toFixed(3)], ['Value at yield d', v(p.d, p).toFixed(3), true], ['Loss from paying d', pct(1 - v(p.d, p) / v(0, p), 1)], ['Ex-day drop per $1', ((1 - p.td) / (1 - p.tg)).toFixed(3)]],
      tip: (p, x) => `d = <b>${pct(x, 1)}</b><br>v ${v(x, p).toFixed(3)}`
    });
  }

  /* @@VII-6-2@@ */
  /* VII.6.2  Lintner partial adjustment: simulated earnings target and smoothed dividends */
  {
    const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const Z = (() => { const u = rng(7), z = []; for (let i = 0; i < 40; i++) { const a = Math.max(u(), 1e-12), b = u(); z.push(Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b)); } return z; })();
    const path = p => { const E = [1], D = [p.tau]; for (let t = 1; t < 40; t++) { E.push(Math.max(0.05, E[t - 1] + p.sig * Z[t])); D.push(D[t - 1] + p.c * (p.tau * E[t] - D[t - 1])); } return { E, D }; };
    W['lintner'] = W.__line({
      title: 'Lintner’s partial adjustment: dividends follow earnings slowly', prefix: 'lin',
      sub: 'One simulated firm over forty years: earnings follow a random walk, the target dividend is a fixed share $\\tau$ of earnings, and the dividend closes a fraction $c$ of the gap to the target each year.',
      legend: [['Dividend paid', 'var(--series1)'], ['Target dividend τE', 'var(--series2)', '5 4']],
      sliders: [{ id: 'lin-c', key: 'c', label: 'Speed of adjustment c', min: 0.05, max: 1, step: 0.05, value: 0.3, fmt: v => v.toFixed(2) },
                { id: 'lin-tau', key: 'tau', label: 'Target payout ratio $\\tau$', min: 0.2, max: 0.8, step: 0.05, value: 0.5, fmt: v => pct(v, 0) },
                { id: 'lin-sig', key: 'sig', label: 'Earnings volatility σ', min: 0.02, max: 0.2, step: 0.01, value: 0.1, fmt: v => v.toFixed(2) }],
      x: () => [0, 39], xl: 'Year', yl: 'Per share (initial earnings = 1)', xf: v => v.toFixed(0), yf: v => v.toFixed(2),
      ylim: (p, ys) => [0, Math.max(0.5, Math.ceil(Math.max(...ys) * 10) / 10 + 0.05)],
      series: p => { const { E, D } = path(p); return [{ pts: E.map((e, t) => [t, p.tau * e]), color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: D.map((d, t) => [t, d]), color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const hl = p.c >= 1 ? 0 : Math.log(0.5) / Math.log(1 - p.c);
        return [['Half-life of a gap (years)', hl.toFixed(1), true], ['Smoothing ratio', Math.sqrt(p.c / (2 - p.c)).toFixed(3)], ['Shock passed on in 3 years', pct(1 - Math.pow(1 - p.c, 3), 0)]]; },
      tip: (p, x) => { const { E, D } = path(p), t = Math.round(x); return `Year <b>${t}</b><br>target ${(p.tau * E[t]).toFixed(3)}<br>dividend ${D[t].toFixed(3)}`; }
    });
  }


  /* @@VII-6-3@@ */
  /* VII.6.3  Wealth transfer in a share repurchase at a price that differs from true value */
  {
    const keep = (p, x) => (1 - p.f) / (1 - p.f / x) - 1;                    // gain per remaining share, relative to true value
    W['buyback-transfer'] = W.__line({
      title: 'Who gains from a share repurchase?', prefix: 'bbt',
      sub: 'A firm spends a fraction $f$ of its true equity value buying back shares at a price $P$, expressed as a multiple of the true value per share; gains are relative to true value.',
      legend: [['Shareholders who remain', 'var(--series1)'], ['Shareholders who sell', 'var(--series2)', '5 4']],
      sliders: [{ id: 'bbt-f', key: 'f', label: 'Buyback size f (share of value)', min: 0.05, max: 0.5, step: 0.05, value: 0.2, fmt: v => pct(v, 0) },
                { id: 'bbt-p', key: 'p', label: 'Price / true value (marker)', min: 0.6, max: 1.5, step: 0.05, value: 0.8, fmt: v => v.toFixed(2) }],
      x: () => [0.6, 1.5], xl: 'Repurchase price as a multiple of true value', yl: 'Gain relative to true value', xf: v => v.toFixed(1), yf: v => pct(v, 0),
      ylim: (p, ys) => { const lo = Math.min(...ys), hi = Math.max(...ys); return [Math.floor(lo * 10) / 10, Math.ceil(hi * 10) / 10]; },
      series: p => { const a = [], b = []; for (let j = 0; j <= 180; j++) { const x = 0.6 + 0.9 * j / 180; a.push([x, keep(p, x)]); b.push([x, x - 1]); }
        return [{ pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.p, y: keep(p, p.p), color: 'var(--series1)', label: '' }, { x: p.p, y: p.p - 1, color: 'var(--series2)', label: '' }],
      readout: p => [['Gain to remaining holders', pct(keep(p, p.p), 1), true], ['Gain to sellers', pct(p.p - 1, 0)], ['Shares retired', pct(p.f / p.p, 1)]],
      tip: (p, x) => `P = <b>${x.toFixed(2)}</b><br>remain ${pct(keep(p, x), 1)}<br>sell ${pct(x - 1, 0)}`
    });
  }


  /* @@VII-7-1@@ */
  /* VII.7.1  Monitoring as a public good among N equal shareholders */
  {
    const eq = (p, N) => { const x = N * p.c / p.D; if (N < 2) return [1, 1, p.D - p.c]; if (x >= 1) return [0, 0, 0];
      return [1 - Math.pow(x, 1 / (N - 1)), 1 - Math.pow(x, N / (N - 1)), p.D - N * p.c]; };
    W['free-rider-monitor'] = W.__line({
      title: 'Free riding in monitoring: the more owners, the less oversight', prefix: 'frm',
      sub: 'Monitoring raises firm value by $\\Delta$ and costs the monitor $c$; with $N$ equal owners each monitors with probability $p$ in the symmetric equilibrium.',
      legend: [['P(someone monitors)', 'var(--series1)'], ['Net gain / gain Δ', 'var(--series2)', '5 4']],
      sliders: [{ id: 'frm-D', key: 'D', label: 'Gain from monitoring Δ', min: 0.02, max: 0.2, step: 0.01, value: 0.1, fmt: v => pct(v, 0) },
                { id: 'frm-c', key: 'c', label: 'Cost of monitoring c', min: 0.001, max: 0.02, step: 0.001, value: 0.005, fmt: v => pct(v, 1) },
                { id: 'frm-N', key: 'N', label: 'Number of owners N (marker)', min: 1, max: 40, step: 1, value: 10, fmt: v => v.toFixed(0) }],
      x: () => [1, 40], xl: 'Number of equal owners N', yl: 'Probability / share of gain', xf: v => v.toFixed(0), yf: v => pct(v, 0), ylim: () => [0, 1.02],
      series: p => { const a = [], b = []; for (let N = 1; N <= 40; N++) { const e = eq(p, N); a.push([N, e[1]]); b.push([N, Math.max(e[2], 0) / p.D]); }
        return [{ pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const e = eq(p, p.N); return [{ x: p.N, y: e[1], color: 'var(--series1)', label: '' }]; },
      readout: p => { const e = eq(p, p.N); return [['Each owner monitors, p', e[0].toFixed(3)], ['P(someone monitors)', pct(e[1], 0), true], ['Expected net gain', pct(Math.max(e[2], 0), 1)], ['Smallest solo block c/Δ', pct(p.c / p.D, 1)]]; },
      tip: (p, x) => { const N = Math.round(x), e = eq(p, N); return `N = <b>${N}</b><br>P(someone) ${pct(e[1], 0)}<br>net gain ${pct(Math.max(e[2], 0), 1)}`; }
    });
  }

  /* @@VII-7-2@@ */
  /* VII.7.2  Grossman–Hart free riding: takeover probability and minority gains against dilution */
  {
    const st = (p, d) => { const s = p.a + (1 - p.a) * d; if (s <= 0) return [Infinity, 0, 0, 0];
      const k = p.c / s, P = Math.exp(-k / p.m), EI = P * (k + p.m); return [k, P, (1 - d) * EI, s * EI - p.c * P]; };
    W['takeover-freeride'] = W.__line({
      title: 'The free-rider problem in takeovers', prefix: 'tfr',
      sub: 'Improvements under a raider are exponential with mean $m$; a bid costs $c$. The raider owns a toehold $\\alpha$ and can divert a share $\\delta$ of the improvement from the minority.',
      legend: [['P(takeover)', 'var(--series1)'], ['Expected gain per minority share ÷ m', 'var(--series2)', '5 4']],
      sliders: [{ id: 'tfr-a', key: 'a', label: 'Toehold $\\alpha$', min: 0, max: 0.3, step: 0.01, value: 0.0, fmt: v => pct(v, 0) },
                { id: 'tfr-m', key: 'm', label: 'Mean improvement m', min: 0.05, max: 0.5, step: 0.01, value: 0.2, fmt: v => pct(v, 0) },
                { id: 'tfr-c', key: 'c', label: 'Bid cost c', min: 0.005, max: 0.05, step: 0.005, value: 0.02, fmt: v => pct(v, 1) },
                { id: 'tfr-d', key: 'd', label: 'Dilution $\\delta$ (marker)', min: 0, max: 1, step: 0.01, value: 0.17, fmt: v => pct(v, 0) }],
      x: () => [0, 1], xl: 'Share of the improvement the raider can divert, δ', yl: 'Probability / gain ÷ m', xf: v => pct(v, 0), yf: v => v.toFixed(2), ylim: () => [0, 1.02],
      series: p => { const a = [], b = []; for (let j = 0; j <= 200; j++) { const d = j / 200, e = st(p, d); a.push([d, e[1]]); b.push([d, e[2] / p.m]); }
        return [{ pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const e = st(p, p.d); return [{ x: p.d, y: e[1], color: 'var(--series1)', label: '' }, { x: p.d, y: e[2] / p.m, color: 'var(--series2)', label: '' }]; },
      readout: p => { const e = st(p, p.d); return [['Threshold Δ*', isFinite(e[0]) ? pct(e[0], 0) : 'none'], ['P(takeover)', pct(e[1], 0), true], ['Gain per minority share', pct(e[2], 1)], ['Raider expected profit', pct(e[3], 1)]]; },
      tip: (p, x) => { const e = st(p, x); return `δ = <b>${pct(x, 0)}</b><br>P ${pct(e[1], 0)}<br>minority ${pct(e[2], 1)}`; }
    });
  }


  /* @@VII-7-3@@ */
  /* VII.7.3  Exit and voice with N blockholders sharing a block */
  {
    const D = 0.1, W0 = 0.6, KB = 0.1;
    const qN = (p, N) => 1 - Math.pow(1 - p.q1, N);
    const ex = q => Math.min(1, D * (1 - W0 * (1 - q)) / KB);
    const act = (p, N) => (p.b * D / N >= p.C ? 1 : ex(qN(p, N)));
    W['exit-voice'] = W.__line({
      title: 'Governance by exit and voice as a block is split', prefix: 'exv',
      sub: 'A block $\\beta$ is shared equally by $N$ holders. Voice is credible when $\\beta\\Delta/N \\ge C$; otherwise the manager is disciplined only by informed selling. Gain $\\Delta$ = 10%, weight on price 0.6.',
      legend: [['P(manager acts), exit and voice', 'var(--series1)'], ['Exit alone', 'var(--series2)', '5 4']],
      sliders: [{ id: 'exv-b', key: 'b', label: 'Total block $\\beta$', min: 0.05, max: 0.5, step: 0.01, value: 0.15, fmt: v => pct(v, 0) },
                { id: 'exv-C', key: 'C', label: 'Intervention cost C', min: 0.002, max: 0.03, step: 0.001, value: 0.01, fmt: v => pct(v, 1) },
                { id: 'exv-q', key: 'q1', label: 'Each holder informed, $q_1$', min: 0.05, max: 0.6, step: 0.05, value: 0.2, fmt: v => v.toFixed(2) },
                { id: 'exv-N', key: 'N', label: 'Number of holders N (marker)', min: 1, max: 20, step: 1, value: 2, fmt: v => v.toFixed(0) }],
      x: () => [1, 20], xl: 'Number of blockholders N', yl: 'Probability the manager acts', xf: v => v.toFixed(0), yf: v => pct(v, 0), ylim: () => [0, 1.02],
      series: p => { const a = [], b = []; for (let N = 1; N <= 20; N++) { a.push([N, act(p, N)]); b.push([N, ex(qN(p, N))]); }
        return [{ pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.N, y: act(p, p.N), color: 'var(--series1)', label: '' }],
      readout: p => [['Voice credible up to N', Math.floor(p.b * D / p.C + 1e-9).toFixed(0)], ['Price informativeness', pct(qN(p, p.N), 0)], ['P(act) at N', pct(act(p, p.N), 0), true], ['P(act), no blockholder', pct(ex(0), 0)]],
      tip: (p, x) => { const N = Math.round(x); return `N = <b>${N}</b><br>P(act) ${pct(act(p, N), 0)}<br>exit alone ${pct(ex(qN(p, N)), 0)}`; }
    });
  }

  /* @@VII-7-4@@ */
  /* VII.7.4  The board's option to replace the CEO: value of monitoring against perceived ability */
  {
    const Phi = W.__normal.Phi, phi = x => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
    const ov = (m, s, p) => { const v = s * s / Math.sqrt(s * s + p.tau * p.tau), d = (-p.F - m) / v;
      return m >= -p.F ? v * (d * Phi(d) + phi(d)) : v * (phi(d) - d * (1 - Phi(d))); };
    const pf = (m, s, p) => Phi((-p.F - m) / (s * s / Math.sqrt(s * s + p.tau * p.tau)));
    W['board-option'] = W.__line({
      title: 'Why boards monitor new CEOs harder', prefix: 'bdo',
      sub: 'Value of an independent board’s monitoring, an option to replace the CEO, against the board’s belief about his ability (in prior standard deviations); the dashed curve halves the uncertainty, as after several years of tenure.',
      legend: [['Value of monitoring, belief sd s', 'var(--series1)'], ['After learning, sd s/2', 'var(--series2)', '5 4'], ['Cost of independence k', 'var(--ink2)', '2 3']],
      sliders: [{ id: 'bdo-s', key: 's', label: 'Uncertainty about ability s', min: 0.2, max: 1.5, step: 0.05, value: 1, fmt: v => v.toFixed(2) },
                { id: 'bdo-tau', key: 'tau', label: 'Noise in board signal τ', min: 0.3, max: 2, step: 0.1, value: 1, fmt: v => v.toFixed(1) },
                { id: 'bdo-F', key: 'F', label: 'Cost of replacing CEO F', min: 0, max: 1, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'bdo-k', key: 'k', label: 'Cost of independence k', min: 0, max: 0.1, step: 0.005, value: 0.03, fmt: v => v.toFixed(3) },
                { id: 'bdo-m', key: 'm', label: 'Belief about ability m (marker)', min: -1, max: 2, step: 0.05, value: 0, fmt: v => v.toFixed(2) }],
      x: () => [-1, 2], xl: 'Board’s belief about CEO ability, m', yl: 'Value of monitoring', xf: v => v.toFixed(1), yf: v => v.toFixed(2),
      ylim: (p, ys) => [0, Math.max(0.05, Math.ceil(Math.max(...ys) * 20) / 20)],
      series: p => { const a = [], b = []; for (let j = 0; j <= 150; j++) { const m = -1 + 3 * j / 150; a.push([m, ov(m, p.s, p)]); b.push([m, ov(m, p.s / 2, p)]); }
        return [{ pts: [[-1, p.k], [2, p.k]], color: 'var(--ink2)', dash: '2 3', width: 1.5 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.m, y: ov(p.m, p.s, p), color: 'var(--series1)', label: '' }],
      readout: p => [['Value of monitoring', ov(p.m, p.s, p).toFixed(3), true], ['P(dismissal) if monitored', pct(pf(p.m, p.s, p), 0)], ['Monitor? (value ≥ k)', ov(p.m, p.s, p) >= p.k ? 'yes' : 'no'], ['Value after learning', ov(p.m, p.s / 2, p).toFixed(3)]],
      tip: (p, x) => `m = <b>${x.toFixed(2)}</b><br>value ${ov(x, p.s, p).toFixed(3)}<br>after learning ${ov(x, p.s / 2, p).toFixed(3)}`
    });
  }

  /* @@VII-7-5@@ */
  /* VII.7.5  Gabaix–Landier assignment: CEO pay across firm ranks and after an aggregate scale-up */
  {
    const pay = (n, p) => Math.pow(n / 250, -(p.g - p.b));                   // Zipf alpha = 1; pay relative to the 250th firm
    W['ceo-assign'] = W.__line({
      title: 'CEO pay in a competitive market for talent', prefix: 'cea',
      sub: 'Equilibrium pay relative to the CEO of the 250th-largest firm, against firm rank (log scale), with firm size following Zipf’s law; the dashed curve scales every firm by the factor $\\kappa$.',
      legend: [['Pay, current firm sizes', 'var(--series1)'], ['Pay after all firms grow by κ', 'var(--series2)', '5 4']],
      sliders: [{ id: 'cea-b', key: 'b', label: 'Talent spacing β', min: 0.3, max: 0.95, step: 0.005, value: 0.665, fmt: v => v.toFixed(2) },
                { id: 'cea-g', key: 'g', label: 'Returns to talent γ', min: 0.7, max: 1, step: 0.01, value: 1, fmt: v => v.toFixed(2) },
                { id: 'cea-k', key: 'k', label: 'Aggregate scale-up κ', min: 1, max: 6, step: 0.1, value: 2, fmt: v => v.toFixed(1) },
                { id: 'cea-n', key: 'ln', label: 'Firm rank (marker)', min: 0, max: 3, step: 0.05, value: 0, fmt: v => Math.round(Math.pow(10, v)).toFixed(0) }],
      x: () => [0, 3], xl: 'Firm rank (1 = largest)', yl: 'Pay relative to CEO of firm 250', xf: v => Math.round(Math.pow(10, v)).toFixed(0), yf: v => v.toFixed(0),
      ylim: (p, ys) => [0, Math.ceil(Math.max(...ys))],
      series: p => { const a = [], b = []; for (let j = 0; j <= 150; j++) { const x = 3 * j / 150, n = Math.pow(10, x); a.push([x, pay(n, p)]); b.push([x, Math.pow(p.k, p.g) * pay(n, p)]); }
        return [{ pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.ln, y: pay(Math.pow(10, p.ln), p), color: 'var(--series1)', label: '' }],
      readout: p => [['Elasticity to own size', (p.g - p.b).toFixed(2)], ['Pay at marked rank', pay(Math.pow(10, p.ln), p).toFixed(2), true], ['Top CEO ÷ CEO 250', pay(1, p).toFixed(1)], ['Pay rise from scale-up', pct(Math.pow(p.k, p.g) - 1, 0)], ['Equal-incentive stake, #1/#250', (Math.pow(250, p.g - p.b - 1)).toFixed(4)]],
      tip: (p, x) => `rank <b>${Math.round(Math.pow(10, x))}</b><br>pay ${pay(Math.pow(10, x), p).toFixed(2)}`
    });
  }

  /* @@VII-7-6@@ */
  /* VII.7.6  Common ownership in a symmetric Cournot market */
  {
    const A = 10, B = 1, C = 2;
    const lam = (phi, r) => { if (phi <= 0) return 0; if (phi >= 1) return 1; const g = phi / (phi + r * (1 - phi)); return g * phi / (g * phi + (1 - g) * (1 - phi)); };
    const mk = (l, N) => { const q = (A - C) / (B * (N + 1 + l * (N - 1))), Q = N * q; return { P: A - B * Q, CS: 0.5 * B * Q * Q, M: (1 + l * (N - 1)) / N }; };
    W['common-owner'] = W.__line({
      title: 'Common ownership and the price in a Cournot market', prefix: 'cow',
      sub: 'A diversified investor owns a share $\\varphi$ of each of $N$ identical firms; undiversified owners exercise control at rate $r$. Demand $P = 10 - Q$, marginal cost 2.',
      legend: [['Price, chosen voting rate r', 'var(--series1)'], ['Price, control proportional to ownership', 'var(--series2)', '5 4']],
      sliders: [{ id: 'cow-N', key: 'N', label: 'Number of firms N', min: 2, max: 10, step: 1, value: 4, fmt: v => v.toFixed(0) },
                { id: 'cow-r', key: 'r', label: 'Others\u2019 voting rate r', min: 0.1, max: 1, step: 0.05, value: 0.3, fmt: v => v.toFixed(2) },
                { id: 'cow-p', key: 'phi', label: 'Diversified stake φ (marker)', min: 0, max: 1, step: 0.01, value: 0.2, fmt: v => pct(v, 0) }],
      x: () => [0, 1], xl: 'Diversified investor’s stake in each firm, φ', yl: 'Market price', xf: v => pct(v, 0), yf: v => v.toFixed(1),
      ylim: p => [Math.floor(mk(0, p.N).P), 6.2],
      series: p => { const a = [], b = []; for (let j = 0; j <= 200; j++) { const f = j / 200; a.push([f, mk(lam(f, p.r), p.N).P]); b.push([f, mk(lam(f, 1), p.N).P]); }
        return [{ pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.phi, y: mk(lam(p.phi, p.r), p.N).P, color: 'var(--series1)', label: '' }],
      readout: p => { const l = lam(p.phi, p.r), m = mk(l, p.N), m0 = mk(0, p.N);
        return [['Profit weight λ', l.toFixed(3)], ['MHHI', Math.round(1e4 * m.M).toFixed(0)], ['Price', m.P.toFixed(2), true], ['Price vs separate ownership', '+' + pct(m.P / m0.P - 1, 0)], ['Consumer surplus lost', pct(1 - m.CS / m0.CS, 0)]]; },
      tip: (p, x) => `φ = <b>${pct(x, 0)}</b><br>price ${mk(lam(x, p.r), p.N).P.toFixed(2)}`
    });
  }


  /* @@VII-8-1@@ */
  /* VII.8.1  Shleifer–Vishny: long-run gains from stock and cash acquisitions under misvaluation */
  {
    const S = p => (p.Q0 + p.Q1 * p.k) / (1 + p.k);
    const P = (p, pr) => (1 + pr) * p.Q1 * p.k;
    const g = (p, pr) => ({ bs: p.k - P(p, pr) / S(p), ts: (P(p, pr) / S(p) - p.k) / p.k, bc: p.k - P(p, pr), tc: (P(p, pr) - p.k) / p.k });
    W['stock-merger'] = W.__line({
      title: 'Stock-market-driven acquisitions', prefix: 'smg',
      sub: 'Long-run gains, per unit of each firm’s true value, when a bidder buys a target of relative size $k$ at a premium over its market value, paying in its own (possibly overvalued) shares or in cash; the merger creates no synergy.',
      legend: [['Bidder, stock', 'var(--series1)'], ['Target, stock', 'var(--series1)', '5 4'], ['Bidder, cash', 'var(--series2)'], ['Target, cash', 'var(--series2)', '5 4']],
      sliders: [{ id: 'smg-Q0', key: 'Q0', label: 'Bidder valuation / true value', min: 0.8, max: 2.5, step: 0.05, value: 1.5, fmt: v => v.toFixed(2) },
                { id: 'smg-Q1', key: 'Q1', label: 'Target valuation / true value', min: 0.6, max: 1.5, step: 0.05, value: 1, fmt: v => v.toFixed(2) },
                { id: 'smg-k', key: 'k', label: 'Target size / bidder size k', min: 0.1, max: 1, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'smg-pr', key: 'pr', label: 'Premium (marker)', min: 0, max: 0.8, step: 0.01, value: 0.2, fmt: v => pct(v, 0) }],
      x: () => [0, 0.8], xl: 'Premium over the target’s market value', yl: 'Long-run gain', xf: v => pct(v, 0), yf: v => pct(v, 0),
      ylim: (p, ys) => { const lo = Math.max(-1, Math.min(...ys)), hi = Math.min(1.5, Math.max(...ys)); return [Math.floor(lo * 10) / 10, Math.ceil(hi * 10) / 10]; },
      series: p => { const bs = [], ts = [], bc = [], tc = []; for (let j = 0; j <= 160; j++) { const x = 0.8 * j / 160, r = g(p, x); bs.push([x, r.bs]); ts.push([x, r.ts]); bc.push([x, r.bc]); tc.push([x, r.tc]); }
        return [{ pts: tc, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: bc, color: 'var(--series2)', width: 2 }, { pts: ts, color: 'var(--series1)', dash: '5 4', width: 2 }, { pts: bs, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const r = g(p, p.pr); return [{ x: p.pr, y: r.bs, color: 'var(--series1)', label: '' }, { x: p.pr, y: r.bc, color: 'var(--series2)', label: '' }]; },
      readout: p => { const r = g(p, p.pr); return [['Bidder gain, stock', pct(r.bs, 1), true], ['Target gain, stock', pct(r.ts, 1)], ['Bidder gain, cash', pct(r.bc, 1)], ['Max premium, stock deal', pct(S(p) / p.Q1 - 1, 0)]]; },
      tip: (p, x) => { const r = g(p, x); return `premium <b>${pct(x, 0)}</b><br>bidder stock ${pct(r.bs, 1)}, cash ${pct(r.bc, 1)}`; }
    });
  }

  /* @@VII-8-2@@ */
  /* VII.8.2  Rock's winner's curse and Benveniste–Spindt partial adjustment */
  {
    const vals = p => ({ VH: 1 + p.d, VL: 1 - p.d, EV: 1 + p.d * (2 * p.p - 1) });
    const rock = (p, I) => { const v = vals(p), aG = 1 / (I + 1), aB = 1; return (p.p * aG * v.VH + (1 - p.p) * aB * v.VL) / (p.p * aG + (1 - p.p) * aB); };
    W['ipo-winner'] = W.__line({
      title: 'The winner’s curse and IPO underpricing', prefix: 'ipw',
      sub: 'An issue is worth $1 + d$ with probability $p$ and $1 - d$ otherwise. Uninformed investors (demand equal to the issue) apply for every issue; informed investors apply only for good ones.',
      legend: [['Offer price that keeps the uninformed in', 'var(--series1)'], ['Expected value of the issue', 'var(--series2)', '5 4']],
      sliders: [{ id: 'ipw-p', key: 'p', label: 'Probability of a good issue p', min: 0.1, max: 0.9, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'ipw-d', key: 'd', label: 'Value uncertainty d', min: 0.05, max: 0.8, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'ipw-r', key: 'r', label: 'Bookbuilding allocation ratio', min: 0, max: 1, step: 0.05, value: 0.25, fmt: v => v.toFixed(2) },
                { id: 'ipw-I', key: 'I', label: 'Informed demand I (marker)', min: 0, max: 3, step: 0.1, value: 1, fmt: v => v.toFixed(1) }],
      x: () => [0, 3], xl: 'Informed demand relative to the issue, I', yl: 'Price / value', xf: v => v.toFixed(1), yf: v => v.toFixed(2),
      ylim: p => [Math.max(0, Math.floor((1 - p.d) * 10) / 10), Math.ceil((1 + p.d) * 10) / 10],
      series: p => { const a = [], ev = vals(p).EV; for (let j = 0; j <= 150; j++) { const I = 3 * j / 150; a.push([I, rock(p, I)]); }
        return [{ pts: [[0, ev], [3, ev]], color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.I, y: rock(p, p.I), color: 'var(--series1)', label: '' }],
      readout: p => { const v = vals(p), P = rock(p, p.I), PH = v.VH - p.r * (v.VH - v.VL);
        return [['Offer price (Rock)', P.toFixed(3)], ['Average underpricing', pct(v.EV / P - 1, 1), true], ['Bookbuilt good-news price', PH.toFixed(3)], ['Its first-day return', pct(v.VH / PH - 1, 1)]]; },
      tip: (p, x) => `I = <b>${x.toFixed(1)}</b><br>price ${rock(p, x).toFixed(3)}`
    });
  }

  /* @@VII-8-3@@ */
  /* VII.8.3  IPO waves: cohort volume and subsequent abnormal returns as sentiment varies */
  {
    const Phi = W.__normal.Phi, phi = x => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
    const RHO = 0.8, RHE = 0.85, H = 3, KAP = -Math.log(0.9);
    const co = (p, s) => { const a = (KAP - p.b * s) / p.se, F = 1 - Phi(a), mills = F > 1e-12 ? phi(a) / F : a;
      const base = -(1 - Math.pow(RHO, H)) * (p.b - 1) * s, opp = base - (1 - Math.pow(RHE, H)) * p.se * mills;
      return { vol: p.m + F, ar: (p.m * base + F * opp) / (p.m + F) }; };
    W['ipo-wave'] = W.__line({
      title: 'Hot markets and the long-run returns of IPO cohorts', prefix: 'ipv',
      sub: 'Each point is a level of investor sentiment: volume of offerings (share of potential issuers) against the cohort’s expected three-year abnormal log return relative to seasoned firms.',
      legend: [['Young firms’ sentiment exposure b', 'var(--series1)'], ['Same exposure as seasoned firms (b = 1)', 'var(--series2)', '5 4']],
      sliders: [{ id: 'ipv-b', key: 'b', label: 'Sentiment exposure b', min: 1, max: 3, step: 0.1, value: 2, fmt: v => v.toFixed(1) },
                { id: 'ipv-se', key: 'se', label: 'Firm premium dispersion σ', min: 0.05, max: 0.4, step: 0.01, value: 0.2, fmt: v => v.toFixed(2) },
                { id: 'ipv-m', key: 'm', label: 'Financing-driven issuers m', min: 0.01, max: 0.3, step: 0.01, value: 0.05, fmt: v => v.toFixed(2) },
                { id: 'ipv-s', key: 's', label: 'Sentiment s (marker)', min: -0.3, max: 0.3, step: 0.01, value: 0.2, fmt: v => v.toFixed(2) }],
      x: () => [0, 1.3], xl: 'Volume of offerings (share of potential issuers)', yl: 'Expected 3-year abnormal return', xf: v => v.toFixed(2), yf: v => pct(v, 0),
      ylim: (p, ys) => [Math.max(-0.6, Math.floor(Math.min(...ys) * 10) / 10), Math.min(0.6, Math.ceil(Math.max(...ys) * 10) / 10)],
      series: p => { const a = [], b = [], q = Object.assign({}, p, { b: 1 }); for (let j = 0; j <= 120; j++) { const s = -0.3 + 0.6 * j / 120, c1 = co(p, s), c2 = co(q, s); a.push([c1.vol, c1.ar]); b.push([c2.vol, c2.ar]); }
        return [{ pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const c1 = co(p, p.s); return [{ x: c1.vol, y: c1.ar, color: 'var(--series1)', label: '' }]; },
      readout: p => { const c1 = co(p, p.s); return [['Volume of offerings', c1.vol.toFixed(2)], ['3-year abnormal return', pct(c1.ar, 1), true], ['Opportunistic share', pct((c1.vol - p.m) / c1.vol, 0)]]; },
      tip: (p, x) => `volume <b>${x.toFixed(2)}</b>`
    });
  }

  /* @@VII-8-4@@ */
  /* VII.8.4  Convertible preferred stock: payoffs to the VC and the founder against the exit value */
  {
    const Phi = W.__normal.Phi, M = 3, I = 1;
    const call = (K, s) => { const d1 = (Math.log(M / K) + s * s / 2) / s; return M * Phi(d1) - K * Phi(d1 - s); };
    const fairA = p => { const L = p.L * I, f = a => (M - call(L, p.s)) + a * call(L / a, p.s) - I; let lo = 1e-6, hi = 1;
      if (f(hi) < 0) return NaN; if (f(lo) > 0) return 0; for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if (f(mid) > 0) hi = mid; else lo = mid; } return (lo + hi) / 2; };
    const vc = (V, a, L) => Math.max(Math.min(V, L), a * V);
    W['vc-convertible'] = W.__line({
      title: 'Convertible preferred stock in venture capital', prefix: 'vcc',
      sub: 'A VC invests 1 in a venture whose exit value is lognormal with mean 3; the conversion share is set so that the VC breaks even. Common stock would require a one-third share.',
      legend: [['VC payoff, convertible preferred', 'var(--series1)'], ['Founder payoff, convertible preferred', 'var(--series2)'], ['VC payoff, common stock', 'var(--ink2)', '4 4']],
      sliders: [{ id: 'vcc-s', key: 's', label: 'Volatility of log exit value σ', min: 0.3, max: 2.5, step: 0.05, value: 1.5, fmt: v => v.toFixed(2) },
                { id: 'vcc-L', key: 'L', label: 'Liquidation preference (multiple)', min: 0.5, max: 2.5, step: 0.1, value: 1, fmt: v => v.toFixed(1) + '×' },
                { id: 'vcc-V', key: 'V', label: 'Exit value V (marker)', min: 0, max: 12, step: 0.1, value: 10, fmt: v => v.toFixed(1) }],
      x: () => [0, 12], xl: 'Exit value V', yl: 'Payoff', xf: v => v.toFixed(0), yf: v => v.toFixed(1), ylim: () => [0, 10],
      series: p => { const a = fairA(p), L = p.L * I, A = [], B = [], C = []; for (let j = 0; j <= 240; j++) { const V = 12 * j / 240, v = isNaN(a) ? NaN : vc(V, a, L); A.push([V, v]); B.push([V, V - v]); C.push([V, V / 3]); }
        return [{ pts: C, color: 'var(--ink2)', dash: '4 4', width: 1.5 }, { pts: B, color: 'var(--series2)', width: 2 }, { pts: A, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const a = fairA(p), v = vc(p.V, a, p.L * I); return [{ x: p.V, y: v, color: 'var(--series1)', label: '' }, { x: p.V, y: p.V - v, color: 'var(--series2)', label: '' }]; },
      readout: p => { const a = fairA(p), L = p.L * I, v = vc(p.V, a, L);
        return isNaN(a) ? [['Break-even share', 'none (preference too small)']] :
          [['Break-even conversion share', pct(a, 1), true], ['Conversion threshold L/α', (L / a).toFixed(2)], ['VC payoff at V', v.toFixed(2)], ['Founder payoff at V', (p.V - v).toFixed(2)]]; },
      tip: (p, x) => { const a = fairA(p), v = vc(x, a, p.L * I); return `V = <b>${x.toFixed(1)}</b><br>VC ${v.toFixed(2)}, founder ${(x - v).toFixed(2)}`; }
    });
  }

  /* @@VII-8-5@@ */
  /* VII.8.5  Leveraged buyout returns: equity IRR against the exit multiple */
  {
    const E0 = 100, M0 = 8, CONV = 0.5, R = 0.07, T = 5;
    const deal = (p, m1) => { let D = p.lev * E0, e = E0, cash = 0; const eq0 = M0 * E0 - D;
      for (let t = 0; t < T; t++) { e *= 1 + p.g; const f = CONV * e; D = Math.max(D - (f - R * D), 0); cash += f; }
      const EV1 = m1 * e, eq1 = Math.max(EV1 - D, 0), moic = eq1 / eq0;
      return { moic, irr: Math.pow(moic, 1 / T) - 1, irru: Math.pow((EV1 + cash) / (M0 * E0), 1 / T) - 1, gr: Math.log(e / E0), mu: Math.log(m1 / M0), lv: eq1 > 0 ? Math.log((1 - D / EV1) / (1 - p.lev / M0)) : NaN }; };
    W['lbo-bridge'] = W.__line({
      title: 'Leverage and the returns to a buyout', prefix: 'lbo',
      sub: 'A company with earnings of 100 is bought at 8× earnings, held five years and sold at the exit multiple; half of earnings, after 7% interest, repays debt.',
      legend: [['Equity IRR with leverage', 'var(--series1)'], ['IRR of an all-equity owner', 'var(--series2)', '5 4']],
      sliders: [{ id: 'lbo-lev', key: 'lev', label: 'Entry debt (× earnings)', min: 0, max: 7, step: 0.25, value: 6, fmt: v => v.toFixed(2) + '×' },
                { id: 'lbo-g', key: 'g', label: 'Earnings growth g', min: -0.05, max: 0.15, step: 0.01, value: 0.05, fmt: v => pct(v, 0) },
                { id: 'lbo-m', key: 'm', label: 'Exit multiple (marker)', min: 5, max: 11, step: 0.25, value: 8, fmt: v => v.toFixed(2) + '×' }],
      x: () => [5, 11], xl: 'Exit multiple (× earnings)', yl: 'Annual return', xf: v => v.toFixed(0) + '×', yf: v => pct(v, 0),
      ylim: (p, ys) => { const f = ys.filter(isFinite); return [Math.max(-0.6, Math.floor(Math.min(...f) * 10) / 10), Math.ceil(Math.max(...f) * 10) / 10]; },
      series: p => { const a = [], b = []; for (let j = 0; j <= 120; j++) { const m = 5 + 6 * j / 120, d = deal(p, m); a.push([m, d.moic > 0 ? d.irr : -1]); b.push([m, d.irru]); }
        return [{ pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const d = deal(p, p.m); return [{ x: p.m, y: d.moic > 0 ? d.irr : -1, color: 'var(--series1)', label: '' }]; },
      readout: p => { const d = deal(p, p.m); return [['MOIC', d.moic.toFixed(2)], ['Equity IRR', pct(d.irr, 1), true], ['All-equity IRR', pct(d.irru, 1)], ['Log bridge g/m/lev', [d.gr, d.mu, d.lv].map(x => x.toFixed(2)).join(' / ')]]; },
      tip: (p, x) => { const d = deal(p, x); return `exit <b>${x.toFixed(2)}×</b><br>IRR ${pct(d.irr, 1)}`; }
    });
  }


  /* @@VII-9-1@@ */
  /* VII.9.1  Winner-picking and socialism: gain of the internal capital market against influence */
  {
    const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const gauss = u => { const a = Math.max(u(), 1e-12), b = u(); return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b); };
    const A = 0.5, TAU = 0.2, NS = 3000;
    const draws = (() => { const u = rng(11), z = []; for (let i = 0; i < NS * 12 * 2; i++) z.push(gauss(u)); return z; })();
    const gain = (p, s) => { let y = 0, ys = 0; const w = p.sig * p.sig / (p.sig * p.sig + TAU * TAU);
      for (let f = 0; f < NS; f++) { const th = [], est = []; let m = 0;
        for (let i = 0; i < p.N; i++) { const t = Math.max(1 + p.sig * draws[(f * 12 + i) * 2], 0.05); th.push(t); const e = 1 + w * (t + TAU * draws[(f * 12 + i) * 2 + 1] - 1); est.push(e); m += e / p.N; }
        let tot = 0; const e2 = est.map(e => Math.pow(Math.max((1 - s) * e + s * m, 1e-6), 1 / (1 - A))); e2.forEach(v => tot += v);
        for (let i = 0; i < p.N; i++) { const k = p.N * e2[i] / tot; y += th[i] * Math.pow(k, A); ys += th[i]; } }
      return y / ys - 1; };
    W['icm-alloc'] = W.__line({
      title: 'Internal capital markets: winner-picking against socialism', prefix: 'icm',
      sub: 'Output gain of a conglomerate over the same divisions as stand-alone firms, when headquarters allocates a fixed budget using noisy information and lobbying shrinks its estimates toward the average by the share $s$.',
      legend: [['Gross gain from reallocation', 'var(--series1)'], ['Net of headquarters overhead', 'var(--series2)', '5 4']],
      sliders: [{ id: 'icm-N', key: 'N', label: 'Number of divisions N', min: 2, max: 12, step: 1, value: 4, fmt: v => v.toFixed(0) },
                { id: 'icm-sig', key: 'sig', label: 'Dispersion of productivity σ', min: 0.05, max: 0.6, step: 0.05, value: 0.3, fmt: v => v.toFixed(2) },
                { id: 'icm-oh', key: 'oh', label: 'Headquarters overhead', min: 0, max: 0.06, step: 0.005, value: 0.02, fmt: v => pct(v, 1) },
                { id: 'icm-s', key: 's', label: 'Influence s (marker)', min: 0, max: 1, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) }],
      x: () => [0, 1], xl: 'Influence of division managers, s', yl: 'Value relative to stand-alone', xf: v => v.toFixed(1), yf: v => pct(v, 1),
      ylim: (p, ys) => [Math.floor(Math.min(...ys) * 100) / 100 - 0.005, Math.ceil(Math.max(...ys) * 100) / 100 + 0.005],
      series: p => { const a = [], b = []; for (let j = 0; j <= 20; j++) { const s = j / 20, gg = gain(p, s); a.push([s, gg]); b.push([s, (1 - p.oh) * (1 + gg) - 1]); }
        return [{ pts: [[0, 0], [1, 0]], color: 'var(--ink2)', dash: '2 3', width: 1 }, { pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const gg = gain(p, p.s); return [{ x: p.s, y: gg, color: 'var(--series1)', label: '' }]; },
      readout: p => { const gg = gain(p, p.s), net = (1 - p.oh) * (1 + gg) - 1; let thr = '—'; for (let j = 0; j <= 40; j++) { const s = j / 40; if ((1 - p.oh) * (1 + gain(p, s)) - 1 < 0) { thr = s.toFixed(2); break; } }
        return [['Gross gain at s', pct(gg, 2)], ['Net value vs stand-alone', pct(net, 2), true], ['Discount begins at s', thr]]; },
      tip: (p, x) => `s = <b>${x.toFixed(2)}</b><br>gain ${pct(gain(p, x), 2)}`
    });
  }

  /* @@VII-9-2@@ */
  /* VII.9.2  Manso: who explores under which contract */
  {
    const g = (p, q) => ({ eff: q + q * p.h + (1 - q) * p.p - 2 * p.p, fired: q + q * p.h - p.p - p.p * p.p, short: q - p.p, long: q * p.h + (1 - q) * p.p - p.p });
    W['explore-contract'] = W.__line({
      title: 'Contracts that motivate exploration', prefix: 'exc',
      sub: 'Gain from exploring rather than exploiting, in expected (paid) successes, against the new method’s first-period success probability $q$. Exploration occurs where a line is above zero.',
      legend: [['Firm, and manager kept after failure', 'var(--series1)'], ['Manager fired after failure', 'var(--series2)'], ['Paid for first-period success only', 'var(--series3)', '5 4'], ['Paid for second-period success only', 'var(--ink2)', '2 3']],
      sliders: [{ id: 'exc-p', key: 'p', label: 'Known method success p', min: 0.2, max: 0.9, step: 0.05, value: 0.6, fmt: v => v.toFixed(2) },
                { id: 'exc-h', key: 'h', label: 'Proven new method success h', min: 0.5, max: 1, step: 0.05, value: 1, fmt: v => v.toFixed(2) },
                { id: 'exc-q', key: 'q', label: 'New method first try q (marker)', min: 0, max: 1, step: 0.01, value: 0.45, fmt: v => v.toFixed(2) }],
      x: () => [0, 1], xl: 'First-period success probability of the new method, q', yl: 'Gain from exploring', xf: v => v.toFixed(1), yf: v => v.toFixed(2),
      ylim: (p, ys) => [Math.floor(Math.min(...ys) * 10) / 10, Math.ceil(Math.max(...ys) * 10) / 10],
      series: p => { const A = [], B = [], C = [], D = []; for (let j = 0; j <= 100; j++) { const q = j / 100, r = g(p, q); A.push([q, r.eff]); B.push([q, r.fired]); C.push([q, r.short]); D.push([q, r.long]); }
        return [{ pts: [[0, 0], [1, 0]], color: 'var(--ink2)', width: 0.8 }, { pts: D, color: 'var(--ink2)', dash: '2 3', width: 1.5 }, { pts: C, color: 'var(--series3)', dash: '5 4', width: 2 }, { pts: B, color: 'var(--series2)', width: 2 }, { pts: A, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.q, y: g(p, p.q).eff, color: 'var(--series1)', label: '' }, { x: p.q, y: g(p, p.q).fired, color: 'var(--series2)', label: '' }],
      readout: p => { const r = g(p, p.q), c = v => (v > 0 ? 'explore' : 'exploit');
        return [['Efficient q*', (p.p / (1 + p.h - p.p)).toFixed(3), true], ['q* if fired', Math.min(1, p.p * (1 + p.p) / (1 + p.h)).toFixed(3)], ['Kept / fired', c(r.eff) + '/' + c(r.fired)], ['Short / long', c(r.short) + '/' + c(r.long)]]; },
      tip: (p, x) => { const r = g(p, x); return `q = <b>${x.toFixed(2)}</b><br>efficient ${r.eff.toFixed(3)}<br>fired ${r.fired.toFixed(3)}`; }
    });
  }


  /* @@VII-9-3@@ */
  /* VII.9.3  Trade-off with workers' distress costs: firm value against debt */
  {
    const Phi = W.__normal.Phi, V0 = 100, SIG = 0.4, T = 0.08, DLT = 10, MU = Math.log(V0) - SIG * SIG / 2;
    const pd = D => Phi((Math.log(D) - MU) / SIG);
    const val = (D, p, u) => V0 + T * D - pd(D) * (DLT + p.NL * (1 - u));
    const best = (p, u) => { let bd = 1, bv = -1e9; for (let D = 1; D <= 99; D += 0.05) { const v = val(D, p, u); if (v > bv) { bv = v; bd = D; } } return bd; };
    W['labor-leverage'] = W.__line({
      title: 'Workers’ distress costs and optimal leverage', prefix: 'lbl',
      sub: 'Firm value with expected assets of 100 (log volatility 0.4): tax benefit of 8 cents per unit of debt, deadweight default cost of 10, and a wage premium equal to workers’ expected uninsured loss.',
      legend: [['Value with workers’ losses', 'var(--series1)'], ['Value if workers bear no loss', 'var(--series2)', '5 4']],
      sliders: [{ id: 'lbl-NL', key: 'NL', label: 'Workers’ total loss in default', min: 0, max: 40, step: 1, value: 15, fmt: v => v.toFixed(0) },
                { id: 'lbl-u', key: 'u', label: 'Insurance replacement rate u', min: 0, max: 1, step: 0.05, value: 0, fmt: v => pct(v, 0) }],
      x: () => [0, 90], xl: 'Face value of debt', yl: 'Firm value', xf: v => v.toFixed(0), yf: v => v.toFixed(1),
      ylim: (p, ys) => [Math.floor(Math.min(...ys)), Math.ceil(Math.max(...ys) + 0.5)],
      series: p => { const a = [], b = []; for (let j = 1; j <= 180; j++) { const D = 90 * j / 180; a.push([D, val(D, p, p.u)]); b.push([D, val(D, p, 1)]); }
        return [{ pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const D = best(p, p.u), D1 = best(p, 1); return [{ x: D, y: val(D, p, p.u), color: 'var(--series1)', label: 'D*' }, { x: D1, y: val(D1, p, 1), color: 'var(--series2)', label: '' }]; },
      readout: p => { const D = best(p, p.u); return [['Optimal debt D*', D.toFixed(1), true], ['Default probability', pct(pd(D), 1)], ['Wage premium at D*', (pd(D) * p.NL * (1 - p.u)).toFixed(2)], ['D* if no worker loss', best(p, 1).toFixed(1)]]; },
      tip: (p, x) => `D = <b>${x.toFixed(1)}</b><br>value ${val(x, p, p.u).toFixed(2)}`
    });
  }


  /* @@VII-9-4@@ */
  /* VII.9.4  WACC and APV: firm value against target leverage under three discounting rules */
  {
    const F1 = 10;
    const wME = (p, L) => p.rA - p.tau * p.rD * L * (1 + p.rA) / (1 + p.rD);
    const wHP = (p, L) => p.rA - p.tau * p.rD * L;
    const wMM = (p, L) => p.rA * (1 - p.tau * L);   /* (1 - L) times the fixed-debt cost of equity plus L r_D (1 - tau) simplifies to r_A (1 - tau L) */
    const V = (w, p) => F1 / (w - p.g);
    W['wacc-apv'] = W.__line({
      title: 'Discount rates and leverage policy', prefix: 'wap',
      sub: 'Value of a firm with next-year free cash flow of 10 growing at rate g, debt reset each year to a fraction L of value; the dashed line uses the cost of equity appropriate for fixed debt.',
      legend: [['Miles–Ezzell (annual rebalancing)', 'var(--series1)'], ['Continuous rebalancing', 'var(--series2)'], ['Inconsistent textbook WACC', 'var(--series3)', '5 4']],
      sliders: [{ id: 'wap-tau', key: 'tau', label: 'Tax rate τ', min: 0, max: 0.4, step: 0.01, value: 0.25, fmt: v => pct(v, 0) },
                { id: 'wap-rA', key: 'rA', label: 'Unlevered cost $r_A$', min: 0.06, max: 0.14, step: 0.005, value: 0.10, fmt: v => pct(v, 1) },
                { id: 'wap-rD', key: 'rD', label: 'Cost of debt $r_D$', min: 0.02, max: 0.08, step: 0.005, value: 0.05, fmt: v => pct(v, 1) },
                { id: 'wap-g', key: 'g', label: 'Growth g', min: 0, max: 0.04, step: 0.005, value: 0.02, fmt: v => pct(v, 1) },
                { id: 'wap-L', key: 'L', label: 'Target leverage L', min: 0, max: 0.8, step: 0.05, value: 0.4, fmt: v => pct(v, 0) }],
      x: () => [0, 0.8], xl: 'Target debt-to-value ratio L', yl: 'Firm value', xf: v => pct(v, 0), yf: v => v.toFixed(0),
      ylim: (p, ys) => [Math.floor(Math.min(...ys) / 5) * 5, Math.ceil(Math.max(...ys) / 5) * 5],
      series: p => { const a = [], b = [], c = []; for (let j = 0; j <= 80; j++) { const L = 0.8 * j / 80; a.push([L, V(wME(p, L), p)]); b.push([L, V(wHP(p, L), p)]); c.push([L, V(wMM(p, L), p)]); }
        return [{ pts: c, color: 'var(--series3)', dash: '5 4', width: 2 }, { pts: b, color: 'var(--series2)', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.L, y: V(wME(p, p.L), p), color: 'var(--series1)', label: '' }, { x: p.L, y: V(wMM(p, p.L), p), color: 'var(--series3)', label: '' }],
      readout: p => { const v1 = V(wME(p, p.L), p), v3 = V(wMM(p, p.L), p); return [['WACC (Miles–Ezzell)', pct(wME(p, p.L), 2)], ['Value', v1.toFixed(2), true], ['Unlevered value', V(p.rA, p).toFixed(2)], ['Inconsistent value', v3.toFixed(2)], ['Overvaluation', pct(v3 / v1 - 1, 1)]]; },
      tip: (p, x) => `L = <b>${pct(x, 0)}</b><br>Miles–Ezzell ${V(wME(p, x), p).toFixed(2)}<br>inconsistent ${V(wMM(p, x), p).toFixed(2)}`
    });
  }

  /* @@VIII-1-1@@ */
  /* VIII.1.1  Delegated monitoring: cost per unit lent against portfolio size */
  {
    const YL = 0.6, YH = 1.5, P = 0.75, WB = 0.2;
    const lgam = n => { let s = 0; for (let k = 2; k <= n; k++) s += Math.log(k); return s; };
    const binom = (N, q) => { const out = []; for (let k = 0; k <= N; k++) out.push(Math.exp(lgam(N) - lgam(k) - lgam(N - k) + k * Math.log(q) + (N - k) * Math.log(1 - q))); return out; };
    const debt = (z, pr, R) => { let lo = Math.min(...z), hi = Math.max(...z);
      for (let it = 0; it < 80; it++) { const h = (lo + hi) / 2; let e = 0; for (let i = 0; i < z.length; i++) e += pr[i] * Math.min(z[i], h); if (e < R) lo = h; else hi = h; }
      let pen = 0; for (let i = 0; i < z.length; i++) pen += pr[i] * Math.max(hi - z[i], 0); return [hi, pen]; };
    const deleg = (N, p, qb) => { const qg = (P - WB * qb) / (1 - WB), z = [], a = binom(N, qg), b = binom(N, qb), pr = [];
      for (let k = 0; k <= N; k++) { z.push(YL + (YH - YL) * k / N - p.K); pr.push((1 - WB) * a[k] + WB * b[k]); }
      return p.K + debt(z, pr, p.R)[1]; };
    const direct = p => debt([YL, YH], [1 - P, P], p.R)[1];
    const NS = []; for (let N = 1; N <= 60; N++) NS.push(N);
    W['delegated-monitoring'] = W.__line({
      title: 'Delegated monitoring and diversification', prefix: 'dlm',
      sub: 'Cost per unit lent when projects return 1.5 with probability 0.75 and 0.6 otherwise; the aggregate shock lowers the success probability in a bad state that occurs with probability 0.2, keeping the average at 0.75.',
      legend: [['Bank, independent outputs', 'var(--series1)'], ['Bank, aggregate shock', 'var(--series2)'], ['Unmonitored debt', 'var(--series3)', '5 4'], ['Every investor monitors', 'var(--ink2)', '2 3']],
      sliders: [{ id: 'dlm-K', key: 'K', label: 'Monitoring cost K', min: 0.005, max: 0.1, step: 0.005, value: 0.03, fmt: v => v.toFixed(3) },
                { id: 'dlm-m', key: 'm', label: 'Investors per project m', min: 2, max: 20, step: 1, value: 10, fmt: v => v.toFixed(0) },
                { id: 'dlm-R', key: 'R', label: 'Required return R', min: 1.0, max: 1.15, step: 0.01, value: 1.05, fmt: v => v.toFixed(2) },
                { id: 'dlm-qb', key: 'qb', label: 'Bad-state success rate', min: 0.3, max: 0.75, step: 0.05, value: 0.45, fmt: v => pct(v, 0) }],
      x: () => [1, 60], xl: 'Number of loans N', yl: 'Cost per unit lent', xf: v => v.toFixed(0), yf: v => v.toFixed(2),
      ylim: (p, ys) => [0, Math.ceil(Math.min(Math.max(...ys), Math.max(0.35, 1.3 * Math.max(direct(p), deleg(1, p, P)))) * 20) / 20],
      series: p => { const cp = direct(p), mk = p.m * p.K;
        return [{ pts: [[1, mk], [60, mk]], color: 'var(--ink2)', dash: '2 3', width: 1.5 }, { pts: [[1, cp], [60, cp]], color: 'var(--series3)', dash: '5 4', width: 2 },
                { pts: NS.map(N => [N, deleg(N, p, p.qb)]), color: 'var(--series2)', width: 2 }, { pts: NS.map(N => [N, deleg(N, p, P)]), color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: 20, y: deleg(20, p, P), color: 'var(--series1)', label: '' }],
      readout: p => [['Unmonitored debt', direct(p).toFixed(3)], ['All investors monitor', (p.m * p.K).toFixed(3)], ['Bank, 20 loans', deleg(20, p, P).toFixed(3), true], ['Bank, shock, 60 loans', deleg(60, p, p.qb).toFixed(3)]],
      tip: (p, x) => { const N = Math.max(1, Math.round(x)); return `N = <b>${N}</b><br>independent ${deleg(N, p, P).toFixed(3)}<br>aggregate shock ${deleg(N, p, p.qb).toFixed(3)}`; }
    });
  }


  /* @@VIII-1-2@@ */
  /* VIII.1.2  Diamond-Dybvig: payoffs from withdrawing and waiting against the share withdrawing */
  {
    const u = (c, g) => Math.abs(g - 1) < 1e-9 ? Math.log(c) : (Math.pow(c, 1 - g) - 1) / (1 - g);
    const c1 = p => 1 / (p.pi + (1 - p.pi) * Math.pow(p.R, (1 - p.g) / p.g));
    const c2 = p => Math.pow(p.R, 1 / p.g) * c1(p);
    const fbar = p => (p.R - c1(p)) / (c1(p) * (p.R - 1));
    const wait = (p, f) => f * c1(p) >= 1 ? 0 : p.R * (1 - f * c1(p)) / (1 - f);
    const draw = (p, f) => f * c1(p) <= 1 ? c1(p) : 1 / f;
    const sstar = p => { const EU = (a, b) => p.pi * u(a, p.g) + (1 - p.pi) * u(b, p.g), s = EU(c1(p), c2(p)), a = EU(1, p.R); return (s - a) / (s - u(1, p.g)); };
    W['bank-run'] = W.__line({
      title: 'Liquidity insurance and self-fulfilling runs', prefix: 'brn',
      sub: 'Payoff to a patient depositor under the optimal demand deposit, as a function of the fraction of depositors who withdraw at date 1 (sequential service, liquidation value 1).',
      legend: [['Wait until date 2', 'var(--series1)'], ['Withdraw at date 1', 'var(--series2)']],
      sliders: [{ id: 'brn-pi', key: 'pi', label: 'Impatient share π', min: 0.05, max: 0.5, step: 0.05, value: 0.25, fmt: v => pct(v, 0) },
                { id: 'brn-R', key: 'R', label: 'Long-run return R', min: 1.1, max: 2.5, step: 0.05, value: 1.5, fmt: v => v.toFixed(2) },
                { id: 'brn-g', key: 'g', label: 'Risk aversion γ', min: 1, max: 8, step: 0.5, value: 2, fmt: v => v.toFixed(1) }],
      x: () => [0, 1], xl: 'Fraction withdrawing at date 1', yl: 'Payoff', xf: v => pct(v, 0), yf: v => v.toFixed(1),
      ylim: (p, ys) => [0, Math.ceil(Math.max(...ys) * 5) / 5],
      series: p => { const a = [], b = []; for (let j = 0; j <= 400; j++) { const f = j / 400 * 0.999; a.push([f, wait(p, f)]); b.push([f, draw(p, f)]); }
        return [{ pts: b, color: 'var(--series2)', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.pi, y: c2(p), color: 'var(--series1)', label: 'π' }, { x: Math.min(fbar(p), 0.999), y: c1(p), color: 'var(--ink2)', label: 'f̄' }],
      readout: p => [['Early payment $c_1$', c1(p).toFixed(3)], ['Late payment $c_2$', c2(p).toFixed(3)], ['Run threshold', pct(Math.min(fbar(p), 1), 1), true], ['Max run probability', pct(Math.max(sstar(p), 0), 2)]],
      tip: (p, x) => `f = <b>${pct(x, 0)}</b><br>wait ${wait(p, x).toFixed(3)}<br>withdraw ${draw(p, x).toFixed(3)}`
    });
  }


  /* @@VIII-1-3@@ */
  /* VIII.1.3  Leland-Pyle signaling: cost per member against coalition size */
  {
    const G = al => -Math.log(1 - al) - al;
    const alpha = (p, N) => { const k = p.a * p.s * p.s / N; let lo = 0, hi = 1 - 1e-15; for (let it = 0; it < 200; it++) { const m = (lo + hi) / 2; if (k * G(m) < p.D) lo = m; else hi = m; } return (lo + hi) / 2; };
    const cost = (p, N) => 0.5 * p.a * p.s * p.s / N * Math.pow(alpha(p, N), 2);
    W['signal-coalition'] = W.__line({
      title: 'The cost of credible information and coalition size', prefix: 'sgc',
      sub: 'Risk premium per member that a coalition of N entrepreneurs bears to signal a project worth Δ more than the lowest type by retaining a share of its pooled projects.',
      legend: [['Signaling cost per member', 'var(--series1)'], ['Upper bound $a\\sigma^2/2N$', 'var(--series2)', '5 4']],
      sliders: [{ id: 'sgc-a', key: 'a', label: 'Risk aversion a', min: 0.5, max: 6, step: 0.5, value: 2, fmt: v => v.toFixed(1) },
                { id: 'sgc-s', key: 's', label: 'Project risk σ', min: 0.1, max: 0.8, step: 0.05, value: 0.4, fmt: v => v.toFixed(2) },
                { id: 'sgc-D', key: 'D', label: 'Quality premium Δ', min: 0.02, max: 0.3, step: 0.01, value: 0.1, fmt: v => v.toFixed(2) }],
      x: () => [1, 30], xl: 'Coalition size N', yl: 'Cost per member', xf: v => v.toFixed(0), yf: v => v.toFixed(3),
      ylim: (p, ys) => [0, Math.ceil(Math.min(Math.max(...ys), 1.15 * cost(p, 1)) * 200) / 200],
      series: p => { const c = [], b = []; for (let N = 1; N <= 30; N++) { c.push([N, cost(p, N)]); b.push([N, p.a * p.s * p.s / (2 * N)]); }
        return [{ pts: b, color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: c, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: 1, y: cost(p, 1), color: 'var(--series1)', label: '' }, { x: 10, y: cost(p, 10), color: 'var(--series1)', label: '' }],
      readout: p => [['Retained share, N = 1', pct(alpha(p, 1), 1)], ['Cost, N = 1', cost(p, 1).toFixed(4), true], ['Cost / premium, N = 1', pct(cost(p, 1) / p.D, 0)], ['Retained share, N = 10', pct(alpha(p, 10), 1)], ['Cost, N = 10', cost(p, 10).toFixed(4)]],
      tip: (p, x) => { const N = Math.max(1, Math.round(x)); return `N = <b>${N}</b><br>retained ${pct(alpha(p, N), 1)}<br>cost ${cost(p, N).toFixed(4)}`; }
    });
  }


  /* @@VIII-1-4@@ */
  /* VIII.1.4  Holmstrom-Tirole: demand for informed capital against its return */
  {
    const I = 1, PH = 0.9, PL = 0.4, R = 1.5, B = 0.35, AMAX = 0.5, DP = PH - PL;
    const Abar = p => I - PH * (R - B / DP) / p.g;
    const Im = (p, be) => PL * p.c / (be * DP);
    const Alow = (p, be) => I - Im(p, be) - PH * (R - (p.b + p.c) / DP) / p.g;
    const dem = (p, be) => { const lo = Math.max(Alow(p, be), 0), hi = Math.min(Math.max(Abar(p), 0), AMAX); return Im(p, be) * Math.max(hi - lo, 0) / AMAX; };
    const beta = p => { if (dem(p, p.g) <= p.K) return p.g; let lo = p.g, hi = 200; for (let it = 0; it < 100; it++) { const m = (lo + hi) / 2; if (dem(p, m) > p.K) lo = m; else hi = m; } return (lo + hi) / 2; };
    const share = p => (AMAX - Math.min(Math.max(Alow(p, beta(p)), 0), Math.max(Abar(p), 0))) / AMAX;
    W['informed-capital'] = W.__line({
      title: 'The market for bank capital', prefix: 'ifc',
      sub: 'Demand for informed (bank) capital from monitored firms against its return, for projects costing 1 that return 1.5 with probability 0.9 under diligence; firms’ net worth is uniform on [0, 0.5].',
      legend: [['Demand for bank capital', 'var(--series1)'], ['Supply of bank capital', 'var(--series2)', '5 4']],
      sliders: [{ id: 'ifc-K', key: 'K', label: 'Bank capital $K_m$', min: 0.002, max: 0.05, step: 0.002, value: 0.01, fmt: v => v.toFixed(3) },
                { id: 'ifc-g', key: 'g', label: 'Return on savings γ', min: 0.95, max: 1.15, step: 0.01, value: 1.0, fmt: v => v.toFixed(2) },
                { id: 'ifc-c', key: 'c', label: 'Monitoring cost c', min: 0.02, max: 0.12, step: 0.01, value: 0.08, fmt: v => v.toFixed(2) },
                { id: 'ifc-b', key: 'b', label: 'Monitored benefit b', min: 0.05, max: 0.3, step: 0.01, value: 0.17, fmt: v => v.toFixed(2) }],
      x: p => [p.g, 6], xl: 'Return on bank capital β', yl: 'Bank capital', xf: v => v.toFixed(1), yf: v => v.toFixed(3),
      ylim: (p, ys) => [0, Math.ceil(Math.max(...ys, p.K) * 1.1 * 200) / 200],
      series: p => { const d = []; for (let j = 0; j <= 200; j++) { const be = p.g + (6 - p.g) * j / 200; d.push([be, dem(p, be)]); }
        return [{ pts: [[p.g, p.K], [6, p.K]], color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: d, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const be = beta(p); return be < 6 ? [{ x: be, y: Math.min(dem(p, be), p.K), color: 'var(--series1)', label: 'β*' }] : []; },
      readout: p => { const be = beta(p); return [['Return on bank capital β*', be.toFixed(3), true], ['Direct finance above', Abar(p).toFixed(3)], ['Bank finance above', Math.max(Alow(p, be), 0).toFixed(3)], ['Share of firms investing', pct(share(p), 1)]]; },
      tip: (p, x) => `β = <b>${x.toFixed(2)}</b><br>demand ${dem(p, x).toFixed(4)}`
    });
  }


  /* @@VIII-1-5@@ */
  /* VIII.1.5  Information sensitivity of debt on single assets and pools */
  {
    const Phi = W.__normal.Phi;
    const put = (K, v) => { if (K <= 0) return 0; const sg = Math.sqrt(v), d1 = (Math.log(1 / K) + v / 2) / sg, d2 = d1 - sg; return K * Phi(-d2) - Phi(-d1); };
    const lvar = (p, N) => { const a = Math.exp(p.s * p.s) - 1, c = Math.exp(p.r * p.s * p.s) - 1; return Math.log(1 + (a + (N - 1) * c) / N); };
    const cap = (p, N) => { const v = lvar(p, N); let lo = 0.001, hi = 0.999; if (put(hi, v) < 0.001) return hi; for (let it = 0; it < 60; it++) { const m = (lo + hi) / 2; if (put(m, v) < 0.001) lo = m; else hi = m; } return lo; };
    W['safe-claims'] = W.__line({
      title: 'Information sensitivity of debt and pooling', prefix: 'sfc',
      sub: 'Expected loss of an uninformed buyer trading at the fair price with an informed seller, per unit of assets, for claims on lognormal payoffs with mean 1; pools are approximated by a lognormal with the same mean and variance.',
      legend: [['Debt on one asset', 'var(--series1)'], ['Debt on the pool', 'var(--series2)'], ['Proportional claim', 'var(--series3)', '5 4']],
      sliders: [{ id: 'sfc-s', key: 's', label: 'Log volatility σ', min: 0.1, max: 0.6, step: 0.05, value: 0.3, fmt: v => v.toFixed(2) },
                { id: 'sfc-N', key: 'N', label: 'Assets in pool N', min: 2, max: 200, step: 1, value: 100, fmt: v => v.toFixed(0) },
                { id: 'sfc-r', key: 'r', label: 'Log correlation ρ', min: 0, max: 0.9, step: 0.05, value: 0, fmt: v => v.toFixed(2) }],
      x: () => [0, 1], xl: 'Value of the claim per unit of assets', yl: 'Information sensitivity', xf: v => v.toFixed(1), yf: v => v.toFixed(3),
      ylim: (p, ys) => [0, Math.ceil(Math.max(...ys) * 100) / 100],
      series: p => { const a = [], b = [], c = [], v1 = p.s * p.s, vN = lvar(p, p.N), s1 = put(1, v1);
        for (let j = 0; j <= 200; j++) { const V = 0.999 * j / 200; a.push([V, put(V, v1)]); b.push([V, put(V, vN)]); c.push([V, V * s1]); }
        return [{ pts: c, color: 'var(--series3)', dash: '5 4', width: 2 }, { pts: b, color: 'var(--series2)', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: cap(p, 1), y: 0.001, color: 'var(--series1)', label: '' }, { x: cap(p, p.N), y: 0.001, color: 'var(--series2)', label: '' }],
      readout: p => [['Safe debt, one asset', pct(cap(p, 1), 1)], ['Safe debt, pool', pct(cap(p, p.N), 1), true], ['Proportional, value 0.5', (0.5 * put(1, p.s * p.s)).toFixed(4)], ['Debt, value 0.5', put(0.5, p.s * p.s).toFixed(4)]],
      tip: (p, x) => `V = <b>${x.toFixed(2)}</b><br>one asset ${put(x, p.s * p.s).toFixed(4)}<br>pool ${put(x, lvar(p, p.N)).toFixed(4)}`
    });
  }

  /* @@VIII-2-1@@ */
  /* VIII.2.1  Global-games bank run: equilibrium withdrawals against fundamentals */
  {
    const Phi = W.__normal.Phi;
    const ppf = q => { let lo = -10, hi = 10; for (let it = 0; it < 80; it++) { const m = (lo + hi) / 2; if (Phi(m) < q) lo = m; else hi = m; } return (lo + hi) / 2; };
    const h = p => (1 - p.k) / (p.R - p.k);
    const ths = p => p.pi + (1 - p.pi) * h(p);
    const xs = p => ths(p) + p.s * ppf(Math.min(Math.max(h(p), 1e-9), 1 - 1e-9));
    const ell = (p, th) => p.k >= 0.999 ? p.pi : p.pi + (1 - p.pi) * Phi((xs(p) - th) / p.s);
    W['global-run'] = W.__line({
      title: 'Bank runs as a global game', prefix: 'ggr',
      sub: 'Equilibrium fraction of depositors withdrawing against the bank’s liquid resources θ; the bank fails where withdrawals exceed θ (the 45-degree line).',
      legend: [['Equilibrium withdrawals', 'var(--series1)'], ['Liquid resources θ', 'var(--ink2)', '5 4'], ['Impatient withdrawals only', 'var(--series2)', '2 3']],
      sliders: [{ id: 'ggr-pi', key: 'pi', label: 'Impatient share π', min: 0, max: 0.5, step: 0.05, value: 0.2, fmt: v => pct(v, 0) },
                { id: 'ggr-R', key: 'R', label: 'Return to waiting R', min: 1.05, max: 3, step: 0.05, value: 1.5, fmt: v => v.toFixed(2) },
                { id: 'ggr-k', key: 'k', label: 'Insured share κ', min: 0, max: 1, step: 0.05, value: 0, fmt: v => pct(v, 0) },
                { id: 'ggr-s', key: 's', label: 'Signal noise σ', min: 0.01, max: 0.2, step: 0.01, value: 0.05, fmt: v => v.toFixed(2) }],
      x: () => [0, 1.1], xl: 'Liquid resources θ', yl: 'Fraction withdrawing', xf: v => v.toFixed(1), yf: v => v.toFixed(2),
      ylim: () => [0, 1.1],
      series: p => { const a = []; for (let j = 0; j <= 300; j++) { const th = 1.1 * j / 300; a.push([th, ell(p, th)]); }
        return [{ pts: [[0, 0], [1.1, 1.1]], color: 'var(--ink2)', dash: '5 4', width: 1.5 }, { pts: [[0, p.pi], [1.1, p.pi]], color: 'var(--series2)', dash: '2 3', width: 1.5 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: ths(p), y: ths(p), color: 'var(--series1)', label: 'θ*' }],
      readout: p => [['Failure threshold θ*', ths(p).toFixed(3), true], ['Signal threshold x*', p.k >= 0.999 ? '—' : xs(p).toFixed(3)], ['Panic-based range', `${p.pi.toFixed(2)}–${ths(p).toFixed(2)}`], ['Run share of patient', pct(h(p), 1)]],
      tip: (p, x) => `θ = <b>${x.toFixed(2)}</b><br>withdrawals ${ell(p, x).toFixed(3)}<br>${ell(p, x) > x ? 'bank fails' : 'bank survives'}`
    });
  }

  /* @@VIII-2-2@@ */
  /* VIII.2.2  Diamond-Rajan: pledgeable value against the face value of deposits */
  {
    const grid = p => { const n = 2000, out = []; for (let i = 0; i < n; i++) out.push(p.a + (p.b - p.a) * (i + 0.5) / n); return out; };
    const pay = (p, C, D) => C < D ? p.g * C : (C < D / p.g ? (C + D) / 2 : (1 + p.g) * C / 2);
    const P = (p, D) => { const G = grid(p); let s = 0; for (const C of G) s += pay(p, C, D); return s / G.length; };
    const Dv = (p, D) => { const G = grid(p); let s = 0; for (const C of G) s += C < D ? p.g * C : D; return s / G.length; };
    const best = p => { let bd = 0, bv = -1; for (let j = 0; j <= 200; j++) { const D = p.b * j / 200, v = P(p, D); if (v > bv) { bv = v; bd = D; } }
      let lo = Math.max(bd - p.b / 200, 0), hi = Math.min(bd + p.b / 200, p.b); for (let it = 0; it < 40; it++) { const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3; if (P(p, m1) < P(p, m2)) lo = m1; else hi = m2; } return (lo + hi) / 2; };
    W['demandable-debt'] = W.__line({
      title: 'Deposits as a commitment device', prefix: 'ddb',
      sub: 'Payments to outside investors per unit of expected loan value against the face value of demand deposits; loan values are uniform on [a, b] and outsiders recover a fraction γ of them in a run.',
      legend: [['Pledgeable value', 'var(--series1)'], ['Value of deposits', 'var(--series2)'], ['Value of capital', 'var(--series3)', '5 4']],
      sliders: [{ id: 'ddb-a', key: 'a', label: 'Lowest loan value a', min: 0.1, max: 0.95, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'ddb-b', key: 'b', label: 'Highest loan value b', min: 1.05, max: 2, step: 0.05, value: 1.5, fmt: v => v.toFixed(2) },
                { id: 'ddb-g', key: 'g', label: 'Outside recovery γ', min: 0.05, max: 0.9, step: 0.05, value: 0.3, fmt: v => v.toFixed(2) }],
      x: p => [0, p.b], xl: 'Face value of deposits D', yl: 'Value', xf: v => v.toFixed(2), yf: v => v.toFixed(2),
      ylim: (p, ys) => [0, Math.ceil(Math.max(...ys) * 10) / 10],
      series: p => { const a = [], b = [], c = []; for (let j = 0; j <= 150; j++) { const D = p.b * j / 150, v = P(p, D), d = Dv(p, D); a.push([D, v]); b.push([D, d]); c.push([D, v - d]); }
        return [{ pts: c, color: 'var(--series3)', dash: '5 4', width: 2 }, { pts: b, color: 'var(--series2)', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const D = best(p); return [{ x: D, y: P(p, D), color: 'var(--series1)', label: 'D*' }]; },
      readout: p => { const D = best(p), v = P(p, D); return [['Optimal deposits D*', D.toFixed(3), true], ['Pledgeable value', v.toFixed(3)], ['All-capital value', P(p, 0).toFixed(3)], ['Run probability', pct(Math.max(D - p.a, 0) / (p.b - p.a), 1)], ['Capital ratio', pct(1 - Dv(p, D) / v, 1)]]; },
      tip: (p, x) => `D = <b>${x.toFixed(2)}</b><br>pledgeable ${P(p, x).toFixed(3)}<br>deposits ${Dv(p, x).toFixed(3)}`
    });
  }

  /* @@VIII-2-3@@ */
  /* VIII.2.3  Repo haircuts against collateral volatility */
  {
    const Phi = W.__normal.Phi;
    const put = (L, s) => { const d1 = (Math.log(1 / L) + s * s / 2) / s; return L * Phi(-(d1 - s)) - Phi(-d1); };
    const hc = (s, q, eps) => { let lo = 1e-6, hi = 1.5; if (q * put(hi, s) < eps) return 1 - hi; for (let it = 0; it < 80; it++) { const m = (lo + hi) / 2; if (q * put(m, s) < eps) lo = m; else hi = m; } return Math.max(1 - (lo + hi) / 2, 0); };
    W['repo-haircut'] = W.__line({
      title: 'Repo haircuts and funding withdrawal', prefix: 'rph',
      sub: 'Haircut set by a lender who tolerates an expected loss ε per unit lent, against the log volatility of lognormal collateral over the liquidation period, for three dealer default probabilities.',
      legend: [['Default probability 1%', 'var(--series1)'], ['Default probability 5%', 'var(--series2)'], ['Default probability 20%', 'var(--series3)']],
      sliders: [{ id: 'rph-e', key: 'le', label: 'Loss tolerance ε (log scale)', min: -6, max: -2, step: 0.1, value: Math.log10(2e-5), fmt: v => Math.pow(10, v).toExponential(1) },
                { id: 'rph-s', key: 's', label: 'Stressed volatility', min: 0.02, max: 0.4, step: 0.01, value: 0.15, fmt: v => pct(v, 0) },
                { id: 'rph-q', key: 'q', label: 'Stressed default prob.', min: 0.01, max: 0.3, step: 0.01, value: 0.05, fmt: v => pct(v, 0) },
                { id: 'rph-E', key: 'E', label: 'Dealer equity / assets', min: 0.01, max: 0.15, step: 0.005, value: 0.04, fmt: v => pct(v, 1) }],
      x: () => [0.01, 0.4], xl: 'Collateral log volatility s', yl: 'Haircut', xf: v => pct(v, 0), yf: v => pct(v, 0),
      ylim: () => [0, 0.8],
      series: p => { const eps = Math.pow(10, p.le), out = []; const cols = ['var(--series1)', 'var(--series2)', 'var(--series3)'];
        [0.01, 0.05, 0.2].forEach((q, i) => { const pts = []; for (let j = 0; j <= 120; j++) { const s = 0.01 + 0.39 * j / 120; pts.push([s, hc(s, q, eps)]); } out.push({ pts, color: cols[i], width: 2 }); }); return out; },
      marks: p => { const eps = Math.pow(10, p.le); return [{ x: 0.03, y: hc(0.03, 0.01, eps), color: 'var(--series1)', label: 'calm' }, { x: p.s, y: hc(p.s, p.q, eps), color: 'var(--ink2)', label: 'stress' }]; },
      readout: p => { const eps = Math.pow(10, p.le), h0 = hc(0.03, 0.01, eps), h1 = hc(p.s, p.q, eps);
        return [['Calm haircut', pct(h0, 1)], ['Stressed haircut', pct(h1, 1), true], ['Assets supported, per 100', h1 > 0 ? (100 * p.E / h1).toFixed(1) : '∞'], ['Funding withdrawn, per 100', (100 * (h1 - h0)).toFixed(1)]]; },
      tip: (p, x) => { const eps = Math.pow(10, p.le); return `s = <b>${pct(x, 1)}</b><br>q = 1%: ${pct(hc(x, 0.01, eps), 1)}<br>q = 5%: ${pct(hc(x, 0.05, eps), 1)}<br>q = 20%: ${pct(hc(x, 0.2, eps), 1)}`; }
    });
  }


  /* @@VIII-2-4@@ */
  /* VIII.2.4  Money market fund runs: value left to stayers against redemptions */
  {
    const Y = 0.001;
    const V = (f, v, p) => f <= p.lam ? (v - f) / (1 - f) : (v - p.lam - (f - p.lam) / (1 - p.d)) / (1 - f);
    const avg = (v, p) => { let s = 0; const n = 400; for (let i = 0; i < n; i++) s += V(p.a * (i + 0.5) / n, v, p); return s / n; };
    const vstar = p => { let lo = 0.9, hi = 1.05; for (let it = 0; it < 80; it++) { const m = (lo + hi) / 2; if ((1 + Y) * avg(m, p) < 1) lo = m; else hi = m; } return (lo + hi) / 2; };
    W['mmf-run'] = W.__line({
      title: 'First-mover advantage in a stable-NAV fund', prefix: 'mmr',
      sub: 'Value per share left to investors who stay when a fraction of shares is redeemed at $1; the dashed line is the value at which staying (with a 0.1% yield advantage) and redeeming are equally attractive.',
      legend: [['Value left to stayers', 'var(--series1)'], ['Indifference level', 'var(--series2)', '5 4']],
      sliders: [{ id: 'mmr-v', key: 'v', label: 'Shadow NAV v', min: 0.97, max: 1.005, step: 0.0005, value: 0.998, fmt: v => v.toFixed(4) },
                { id: 'mmr-lam', key: 'lam', label: 'Liquid share λ', min: 0.05, max: 0.8, step: 0.05, value: 0.3, fmt: v => pct(v, 0) },
                { id: 'mmr-d', key: 'd', label: 'Fire-sale discount δ', min: 0, max: 0.05, step: 0.001, value: 0.005, fmt: v => pct(v, 1) },
                { id: 'mmr-a', key: 'a', label: 'Attentive share α', min: 0.05, max: 0.95, step: 0.05, value: 0.6, fmt: v => pct(v, 0) }],
      x: () => [0, 0.9], xl: 'Fraction of shares redeemed', yl: 'Value per remaining share', xf: v => pct(v, 0), yf: v => v.toFixed(3),
      ylim: (p, ys) => [Math.floor(Math.min(...ys, 1 / (1 + Y)) * 200) / 200, Math.ceil(Math.max(...ys, 1) * 200) / 200],
      series: p => { const a = []; for (let j = 0; j <= 180; j++) { const f = 0.9 * j / 180, val = V(f, p.v, p); if (val > 0) a.push([f, val]); }
        return [{ pts: [[0, 1 / (1 + Y)], [0.9, 1 / (1 + Y)]], color: 'var(--series2)', dash: '5 4', width: 1.5 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.a, y: V(p.a, p.v, p), color: 'var(--series1)', label: 'α' }],
      readout: p => { const vs = vstar(p); return [['Run threshold v*', vs.toFixed(5), true], ['Run at this NAV?', p.v < vs ? 'yes' : 'no'], ['Stayers if α redeem', V(p.a, p.v, p).toFixed(4)], ['Threshold, floating NAV', (1 / (1 + Y)).toFixed(5)]]; },
      tip: (p, x) => `redeemed <b>${pct(x, 0)}</b><br>value to stayers ${V(x, p.v, p).toFixed(4)}`
    });
  }

  /* @@VIII-3-1@@ */
  /* VIII.3.1  Kiyotaki-Moore: impulse responses of land holdings and land prices */
  {
    const resp = p => { const D = p.D / 100, rho = p.eta / (1 + p.eta), k0 = (1 + 1 / ((1 + p.eta) * (p.R - 1))) * D, q0 = D / p.eta; return { rho, k0, q0, k00: rho * D }; };
    W['credit-cycle'] = W.__line({
      title: 'Collateral constraints and credit cycles', prefix: 'kmc',
      sub: 'Log deviations from steady state after an unexpected one-period productivity shock at date 0, from the log-linear solution of the Kiyotaki–Moore model.',
      legend: [['Farmers’ land holdings', 'var(--series1)'], ['Land price', 'var(--series2)'], ['Land holdings, no price channel', 'var(--series3)', '5 4']],
      sliders: [{ id: 'kmc-D', key: 'D', label: 'Productivity shock Δ (%)', min: -3, max: 3, step: 0.1, value: -1, fmt: v => v.toFixed(1) },
                { id: 'kmc-R', key: 'R', label: 'Gross interest rate R', min: 1.01, max: 1.3, step: 0.01, value: 1.05, fmt: v => v.toFixed(2) },
                { id: 'kmc-eta', key: 'eta', label: 'User-cost elasticity η', min: 0.25, max: 5, step: 0.25, value: 1, fmt: v => v.toFixed(2) }],
      x: () => [0, 10], xl: 'Periods after the shock', yl: 'Log deviation (%)', xf: v => v.toFixed(0), yf: v => v.toFixed(1),
      ylim: (p, ys) => { let lo = Math.floor(Math.min(0, ...ys)), hi = Math.ceil(Math.max(0, ...ys)); if (hi - lo < 1) { lo = Math.min(lo, -1); hi = Math.max(hi, 1); } return [lo, hi]; },
      series: p => { const r = resp(p), a = [], b = [], c = []; for (let s = 0; s <= 10; s++) { const f = Math.pow(r.rho, s); a.push([s, 100 * r.k0 * f]); b.push([s, 100 * r.q0 * f]); c.push([s, 100 * r.k00 * f]); }
        return [{ pts: c, color: 'var(--series3)', dash: '5 4', width: 2 }, { pts: b, color: 'var(--series2)', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const r = resp(p); return [{ x: 0, y: 100 * r.k0, color: 'var(--series1)', label: '' }]; },
      readout: p => { const r = resp(p); return [['Land holdings at date 0', (100 * r.k0).toFixed(2) + '%', true], ['Land price at date 0', (100 * r.q0).toFixed(2) + '%'], ['Without price channel', (100 * r.k00).toFixed(2) + '%'], ['Multiplier', (r.k0 / r.k00).toFixed(1)], ['Leverage (debt/land)', pct(1 / p.R, 1)]]; },
      tip: (p, x) => { const r = resp(p), s = Math.round(x), f = Math.pow(r.rho, s); return `period <b>${s}</b><br>land holdings ${(100 * r.k0 * f).toFixed(2)}%<br>land price ${(100 * r.q0 * f).toFixed(2)}%`; }
    });
  }

  /* @@VIII-3-2@@ */
  /* VIII.3.2  BGG: external finance premium against leverage */
  {
    const Phi = W.__normal.Phi, phi = x => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI), RF = 1.04;
    const C = (p, w) => { const z = (Math.log(w) + p.sg * p.sg / 2) / p.sg, F = Phi(z), G = Phi(z - p.sg), Gm = G + w * (1 - F), dG = phi(z) / p.sg, dGm = 1 - F;
      const s = dGm / ((1 - Gm) * (dGm - p.mu * dG) + dGm * (Gm - p.mu * G)); return { s, k: 1 / (1 - s * (Gm - p.mu * G)), F }; };
    const atK = (p, k) => { let lo = 1e-10, hi = 0.95; if (C(p, hi).k < k || !(C(p, hi).k > 0)) { hi = 0.95; for (let it = 0; it < 60; it++) { const m = (lo + hi) / 2; const c = C(p, m); if (c.k > 0 && c.k < 1e6) lo = m; else hi = m; } if (C(p, lo).k < k) return null; }
      lo = 1e-10; for (let it = 0; it < 100; it++) { const m = (lo + hi) / 2, c = C(p, m); if (c.k < k && c.k > 0) lo = m; else hi = m; } return C(p, (lo + hi) / 2); };
    const prem = (p, k) => { const c = atK(p, k); return c ? 100 * (c.s - 1) * RF : NaN; };
    W['financial-accelerator'] = W.__line({
      title: 'The external finance premium', prefix: 'efp',
      sub: 'Premium of the expected return on capital over the 4% risk-free rate that the optimal costly-state-verification contract requires, against leverage (assets over net worth).',
      legend: [['External finance premium', 'var(--series1)'], ['After a risk shock (σ + 0.1)', 'var(--series2)', '5 4']],
      sliders: [{ id: 'efp-sg', key: 'sg', label: 'Idiosyncratic risk σ', min: 0.15, max: 0.6, step: 0.01, value: 0.35, fmt: v => v.toFixed(2) },
                { id: 'efp-mu', key: 'mu', label: 'Monitoring cost μ', min: 0, max: 0.4, step: 0.01, value: 0.12, fmt: v => pct(v, 0) },
                { id: 'efp-k', key: 'k', label: 'Leverage K/N', min: 1.1, max: 4, step: 0.05, value: 2, fmt: v => v.toFixed(2) }],
      x: () => [1, 4], xl: 'Leverage K/N', yl: 'Percentage points', xf: v => v.toFixed(1), yf: v => v.toFixed(0),
      ylim: (p, ys) => [0, Math.ceil(Math.max(...ys.filter(isFinite), 1))],
      series: p => { const a = [], b = [], p2 = Object.assign({}, p, { sg: p.sg + 0.1 }); for (let j = 0; j <= 120; j++) { const k = 1.02 + 2.98 * j / 120, c = atK(p, k), c2 = atK(p2, k); if (c) a.push([k, 100 * (c.s - 1) * RF]); if (c2) b.push([k, 100 * (c2.s - 1) * RF]); }
        return [{ pts: b, color: 'var(--series2)', dash: '5 4', width: 1.5 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const v = prem(p, p.k); return isFinite(v) ? [{ x: p.k, y: v, color: 'var(--series1)', label: '' }] : []; },
      readout: p => { const c = atK(p, p.k); return [['Premium at chosen leverage', c ? (100 * (c.s - 1) * RF).toFixed(2) + ' pp' : '—', true], ['Default probability', c ? pct(c.F, 2) : '—'], ['Premium at leverage 1.5', isFinite(prem(p, 1.5)) ? prem(p, 1.5).toFixed(2) + ' pp' : '—'], ['Premium at leverage 3', isFinite(prem(p, 3)) ? prem(p, 3).toFixed(2) + ' pp' : '—']]; },
      tip: (p, x) => { const c = atK(p, x); return c ? `K/N = <b>${x.toFixed(2)}</b><br>premium ${(100 * (c.s - 1) * RF).toFixed(2)} pp<br>default ${pct(c.F, 2)}` : 'no contract'; }
    });
  }


  /* @@VIII-3-3@@ */
  /* VIII.3.3  Gertler-Karadi style: spreads after a bank capital shock */
  {
    const BETA = 0.99, TH = 0.972, R = 1 / BETA, S0 = 0.0025, D = 4, L0 = 4;
    const sim = (p, nu) => { const lam = 1 / p.phi0 + D * S0, N0 = L0 / p.phi0, phi = s => 1 / (lam - D * s), om = N0 * (1 - TH * (S0 * p.phi0 + R));
      const spread = N => { let lo = -0.05, hi = lam / D - 1e-9; for (let it = 0; it < 100; it++) { const m = (lo + hi) / 2, f = m - S0 - p.k * (1 - (phi(m) * N + nu * 4 * (m - S0) * L0) / L0); if (f < 0) lo = m; else hi = m; } return (lo + hi) / 2; };
      let N = N0 - p.xi / 100 * L0; const out = []; for (let t = 0; t <= 40; t++) { const s = spread(N), L = phi(s) * N; out.push({ s, L, N }); N = TH * (s * phi(s) + R) * N + om; } return out; };
    W['bank-capital-cycle'] = W.__line({
      title: 'Bank capital losses and credit spreads', prefix: 'bcc',
      sub: 'Annualized loan spread after a shock that destroys a share of bank assets, in a stylized Gertler–Karadi model with a leverage constraint and slow rebuilding of bank capital from retained earnings.',
      legend: [['Spread, no intervention', 'var(--series1)'], ['Spread, central bank credit', 'var(--series2)', '5 4'], ['Steady-state spread', 'var(--ink2)', '2 3']],
      sliders: [{ id: 'bcc-xi', key: 'xi', label: 'Loss on bank assets (%)', min: 0, max: 10, step: 0.5, value: 5, fmt: v => v.toFixed(1) },
                { id: 'bcc-phi0', key: 'phi0', label: 'Steady-state leverage', min: 2, max: 10, step: 0.5, value: 4, fmt: v => v.toFixed(1) },
                { id: 'bcc-k', key: 'k', label: 'Non-bank cost κ', min: 0.005, max: 0.06, step: 0.005, value: 0.03, fmt: v => v.toFixed(3) },
                { id: 'bcc-nu', key: 'nu', label: 'Central bank response', min: 0, max: 40, step: 1, value: 10, fmt: v => v.toFixed(0) }],
      x: () => [0, 40], xl: 'Quarters after the shock', yl: 'Annual spread (%)', xf: v => v.toFixed(0), yf: v => v.toFixed(1),
      ylim: (p, ys) => [0, Math.ceil(Math.max(...ys) * 2) / 2],
      series: p => { const a = sim(p, 0), b = sim(p, p.nu);
        return [{ pts: [[0, 400 * S0], [40, 400 * S0]], color: 'var(--ink2)', dash: '2 3', width: 1.5 }, { pts: b.map((o, t) => [t, 400 * o.s]), color: 'var(--series2)', dash: '5 4', width: 2 }, { pts: a.map((o, t) => [t, 400 * o.s]), color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const a = sim(p, 0); return [{ x: 0, y: 400 * a[0].s, color: 'var(--series1)', label: '' }]; },
      readout: p => { const a = sim(p, 0), b = sim(p, p.nu); return [['Bank net worth falls', pct(p.xi / 100 * p.phi0, 1)], ['Peak spread', (400 * a[0].s).toFixed(2) + '%', true], ['Peak spread, intervention', (400 * b[0].s).toFixed(2) + '%'], ['Bank credit at impact', pct(a[0].L / L0 - 1, 1)], ['Bank credit after 3 years', pct(a[12].L / L0 - 1, 1)]]; },
      tip: (p, x) => { const t = Math.round(x), a = sim(p, 0)[t], b = sim(p, p.nu)[t]; return `quarter <b>${t}</b><br>spread ${(400 * a.s).toFixed(2)}%<br>with intervention ${(400 * b.s).toFixed(2)}%<br>bank credit ${pct(a.L / L0 - 1, 1)}`; }
    });
  }

  /* @@VIII-3-4@@ */
  /* VIII.3.4  Brunnermeier-Sannikov: price of capital and amplification against experts' wealth share */
  {
    const RE = 0.06, RH = 0.05;
    const solve = p => { const a = p.a, ah = p.ah, k = p.k, sig = p.s, q0 = (k * ah + 1) / (k * RH + 1);
      const psiOf = (e, q) => ((RE * e + RH * (1 - e)) * q + (q - 1) / k - ah) / (a - ah);
      const c = 1 + (a - ah) / (q0 * sig * sig), dq0 = (c * (a - ah) - (RE - RH) * q0) / (RH + 1 / k);
      const f = (e, q) => { const ps = psiOf(e, q), d = Math.max(ps - e, 1e-12), S = Math.sqrt((a - ah) * e * (1 - e) / (q * d)); return q * (1 - sig / S) / d; };
      const out = []; let e = 1e-3, q = q0 + dq0 * e;
      while (e < 0.999) { const h = Math.min(2e-4, 0.1 * e); const ps = psiOf(e, q); if (ps >= 1) break; const d = Math.max(ps - e, 1e-12), S = Math.sqrt((a - ah) * e * (1 - e) / (q * d)); out.push([e, q, S / sig]);
        const k1 = f(e, q), k2 = f(e + h / 2, q + h / 2 * k1), k3 = f(e + h / 2, q + h / 2 * k2), k4 = f(e + h, q + h * k3); q += h / 6 * (k1 + 2 * k2 + 2 * k3 + k4); e += h; if (!isFinite(q)) break; }
      const es = e; for (let j = 1; j <= 200; j++) { const x = es + (0.999 - es) * j / 200, qq = (k * a + 1) / (k * (RE * x + RH * (1 - x)) + 1); out.push([x, qq, 1 / (1 + qq * k * (RE - RH) / (k * a + 1) * (1 - x))]); }
      return { pts: out, es, q0, qs: (k * a + 1) / (k * (RE * es + RH * (1 - es)) + 1) }; };
    W['bs-macro'] = W.__line({
      title: 'The loss spiral in continuous time', prefix: 'bsm',
      sub: 'Price of capital q(η) and amplification Σ/σ (total over fundamental volatility of capital returns) against experts’ wealth share η, in the log-utility Brunnermeier–Sannikov model.',
      legend: [['Price of capital q', 'var(--series1)'], ['Amplification Σ/σ', 'var(--series2)']],
      sliders: [{ id: 'bsm-s', key: 's', label: 'Fundamental volatility σ', min: 0.03, max: 0.2, step: 0.01, value: 0.1, fmt: v => pct(v, 0) },
                { id: 'bsm-a', key: 'a', label: 'Expert productivity a', min: 0.06, max: 0.16, step: 0.005, value: 0.11, fmt: v => v.toFixed(3) },
                { id: 'bsm-ah', key: 'ah', label: 'Household productivity', min: 0.0, max: 0.05, step: 0.005, value: 0.03, fmt: v => v.toFixed(3) },
                { id: 'bsm-k', key: 'k', label: 'Adjustment cost κ', min: 2, max: 20, step: 1, value: 10, fmt: v => v.toFixed(0) }],
      x: () => [0, 1], xl: 'Experts’ wealth share η', yl: 'Level', xf: v => v.toFixed(1), yf: v => v.toFixed(1),
      ylim: (p, ys) => [0, Math.ceil(Math.max(...ys.filter(isFinite)) * 2) / 2],
      series: p => { const r = solve(p); return [{ pts: r.pts.map(o => [o[0], o[2]]), color: 'var(--series2)', width: 2 }, { pts: r.pts.map(o => [o[0], o[1]]), color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const r = solve(p); return [{ x: r.es, y: r.qs, color: 'var(--series1)', label: 'η*' }]; },
      readout: p => { const r = solve(p), amp = r.pts.filter(o => o[0] < r.es).map(o => o[2]); return [['Experts hold all above η*', r.es.toFixed(3), true], ['q(0)', r.q0.toFixed(3)], ['q(η*)', r.qs.toFixed(3)], ['Peak amplification', amp.length ? Math.max(...amp).toFixed(2) : '—']]; },
      tip: (p, x) => { const r = solve(p); let b = r.pts[0]; for (const o of r.pts) if (Math.abs(o[0] - x) < Math.abs(b[0] - x)) b = o; return `η = <b>${b[0].toFixed(3)}</b><br>q ${b[1].toFixed(3)}<br>Σ/σ ${b[2].toFixed(2)}`; }
    });
  }

  /* @@VIII-3-5@@ */
  /* VIII.3.5  Geanakoplos leverage cycle: prices against the worst-state payoff */
  {
    const bis = (f, lo, hi) => { let flo = f(lo); for (let it = 0; it < 100; it++) { const m = (lo + hi) / 2, fm = f(m); if (fm * flo > 0) { lo = m; flo = fm; } else hi = m; } return (lo + hi) / 2; };
    const stat = (d, lev) => { const h = bis(h => (d + (1 - d) * h) * h - ((1 - h) + (lev ? d : 0)), 1e-9, 1); return { h, p: d + (1 - d) * h }; };
    const cyc = d => { const given = h0 => { const pD = bis(pD => { const h1 = (pD - d) / (1 - d), p0 = (1 - h0 + pD) / h0; return (pD - d) - (h0 - h1) * (1 + p0); }, d + 1e-9, 1 - 1e-9); return { pD, p0: (1 - h0 + pD) / h0, h1: (pD - d) / (1 - d) }; };
      const res = h0 => { const g = given(h0); return (1 - g.pD) / (g.p0 - g.pD) - (1 + (1 - d) * (1 - h0) / (g.pD - d)); };
      const h0 = bis(res, 0.3, 0.999); return Object.assign({ h0 }, given(h0)); };
    W['leverage-cycle'] = W.__line({
      title: 'The leverage cycle', prefix: 'lvc',
      sub: 'Equilibrium asset prices in Geanakoplos’s two-period economy (the asset pays 1 unless two bad moves occur, when it pays d) against the worst-state payoff d.',
      legend: [['Price at date 0', 'var(--series1)'], ['Price after bad news', 'var(--series2)'], ['One-period price, no leverage', 'var(--series3)', '5 4']],
      sliders: [{ id: 'lvc-d', key: 'd', label: 'Worst-state payoff d', min: 0.05, max: 0.6, step: 0.01, value: 0.2, fmt: v => v.toFixed(2) }],
      x: () => [0.05, 0.6], xl: 'Worst-state payoff d', yl: 'Price', xf: v => v.toFixed(2), yf: v => v.toFixed(2),
      ylim: () => [0.4, 1.0],
      series: p => { const a = [], b = [], c = []; for (let j = 0; j <= 55; j++) { const d = 0.05 + 0.55 * j / 55, r = cyc(d); a.push([d, r.p0]); b.push([d, r.pD]); c.push([d, stat(d, false).p]); }
        return [{ pts: c, color: 'var(--series3)', dash: '5 4', width: 2 }, { pts: b, color: 'var(--series2)', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const r = cyc(p.d); return [{ x: p.d, y: r.p0, color: 'var(--series1)', label: '' }, { x: p.d, y: r.pD, color: 'var(--series2)', label: '' }]; },
      readout: p => { const r = cyc(p.d), d = p.d, v0 = r.h0 + (1 - r.h0) * (r.h0 + (1 - r.h0) * d), vD = r.h0 + (1 - r.h0) * d;
        return [['Prices p₀ / p_D', `${r.p0.toFixed(3)} / ${r.pD.toFixed(3)}`, true], ['Marginal buyers h₀ / h₁', `${r.h0.toFixed(3)} / ${r.h1.toFixed(3)}`], ['Margin before / after', `${pct((r.p0 - r.pD) / r.p0, 0)} / ${pct((r.pD - d) / r.pD, 0)}`], ['Crash / news', ((r.p0 - r.pD) / (v0 - vD)).toFixed(2) + '×']]; },
      tip: (p, x) => { const r = cyc(x); return `d = <b>${x.toFixed(2)}</b><br>p₀ ${r.p0.toFixed(3)}<br>p_D ${r.pD.toFixed(3)}`; }
    });
  }

  /* @@VIII-4-1@@ */
  /* VIII.4.1  Fire sales: prices and creditor recovery as distress concentrates in the bad state */
  {
    const V = 1;
    const price = (p, f) => Math.min(V, Math.max(p.v, (1 - f) * p.k / f));
    const st = (p, fB) => { const fG = (p.q - p.pB * fB) / (1 - p.pB), pG = price(p, Math.max(fG, 1e-6)), pB = price(p, fB); return { fG, pG, pB, rec: ((1 - p.pB) * fG * pG + p.pB * fB * pB) / p.q }; };
    const fmax = p => Math.min(0.95, p.q / p.pB * 0.999);
    W['fire-sale'] = W.__line({
      title: 'Fire sales and correlated distress', prefix: 'fsl',
      sub: 'Bad-state sale price and creditors’ expected recovery on a distressed firm’s asset, as distress concentrates in a bad state while the average distress rate stays fixed; industry buyers value the asset at 1.',
      legend: [['Expected recovery given distress', 'var(--series1)'], ['Price in the bad state', 'var(--series2)'], ['Price in the good state', 'var(--series3)', '5 4']],
      sliders: [{ id: 'fsl-v', key: 'v', label: 'Outsiders’ valuation v', min: 0.1, max: 0.95, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'fsl-k', key: 'k', label: 'Spare cash per unit κ', min: 0.05, max: 1, step: 0.05, value: 0.25, fmt: v => v.toFixed(2) },
                { id: 'fsl-pB', key: 'pB', label: 'Bad-state probability', min: 0.05, max: 0.5, step: 0.05, value: 0.2, fmt: v => pct(v, 0) },
                { id: 'fsl-q', key: 'q', label: 'Average distress rate', min: 0.02, max: 0.2, step: 0.01, value: 0.12, fmt: v => pct(v, 0) },
                { id: 'fsl-fB', key: 'fB', label: 'Bad-state distress rate', min: 0.02, max: 0.95, step: 0.01, value: 0.4, fmt: v => pct(v, 0) }],
      x: p => [p.q, fmax(p)], xl: 'Distress rate in the bad state', yl: 'Price or recovery', xf: v => pct(v, 0), yf: v => v.toFixed(2),
      ylim: () => [0, 1.05],
      series: p => { const a = [], b = [], c = [], lo = p.q, hi = fmax(p); for (let j = 0; j <= 160; j++) { const fB = lo + (hi - lo) * j / 160, s = st(p, fB); a.push([fB, s.rec]); b.push([fB, s.pB]); c.push([fB, s.pG]); }
        return [{ pts: c, color: 'var(--series3)', dash: '5 4', width: 1.5 }, { pts: b, color: 'var(--series2)', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const fB = Math.min(Math.max(p.fB, p.q), fmax(p)), s = st(p, fB); return [{ x: fB, y: s.rec, color: 'var(--series1)', label: '' }]; },
      readout: p => { const fB = Math.min(Math.max(p.fB, p.q), fmax(p)), s = st(p, fB); return [['Discounts start above', pct(p.k / (V + p.k), 1)], ['Good-state distress', pct(s.fG, 1)], ['Bad-state price', s.pB.toFixed(3)], ['Recovery given distress', s.rec.toFixed(3), true]]; },
      tip: (p, x) => { const s = st(p, x); return `bad-state distress <b>${pct(x, 0)}</b><br>bad-state price ${s.pB.toFixed(3)}<br>recovery ${s.rec.toFixed(3)}`; }
    });
  }

  /* @@VIII-4-2@@ */
  /* VIII.4.2  Brunnermeier-Pedersen: fixed-point map of illiquidity */
  {
    const Z = 1, G = 2, S0 = 0.1;
    const T = (p, L) => { const W = Math.max(p.W - p.x0 * L, 0), x = Math.min(Z, W / (S0 + p.th * L)); return (Z - x) / G; };
    const eqs = p => { const out = [], n = 4000; let prev = 0 - T(p, 0); if (Math.abs(prev) < 1e-12) out.push(0);
      for (let i = 1; i <= n; i++) { const L = (Z / G) * i / n, g = L - T(p, L); if (g === 0 || (prev < 0 && g > 0) || (prev > 0 && g < 0)) out.push(L); prev = g; } return out; };
    W['liquidity-spiral'] = W.__line({
      title: 'Liquidity spirals and fragility', prefix: 'lqs',
      sub: 'Price concession implied by speculators’ funding when the concession is conjectured to be Λ; equilibria are where the map crosses the 45-degree line. Customers sell 1 unit, absorb 2 units per unit of concession, and the base margin is 0.1.',
      legend: [['Implied concession T(Λ)', 'var(--series1)'], ['45-degree line', 'var(--ink2)', '5 4']],
      sliders: [{ id: 'lqs-W', key: 'W', label: 'Speculator capital W₀', min: 0, max: 0.15, step: 0.005, value: 0.095, fmt: v => v.toFixed(3) },
                { id: 'lqs-th', key: 'th', label: 'Margin spiral θ', min: 0, max: 1.5, step: 0.05, value: 0.3, fmt: v => v.toFixed(2) },
                { id: 'lqs-x0', key: 'x0', label: 'Existing positions x₀', min: 0, max: 0.5, step: 0.05, value: 0, fmt: v => v.toFixed(2) }],
      x: () => [0, 0.5], xl: 'Conjectured concession Λ', yl: 'Implied concession', xf: v => v.toFixed(1), yf: v => v.toFixed(1),
      ylim: () => [0, 0.5],
      series: p => { const a = []; for (let j = 0; j <= 250; j++) { const L = 0.5 * j / 250; a.push([L, T(p, L)]); }
        return [{ pts: [[0, 0], [0.5, 0.5]], color: 'var(--ink2)', dash: '5 4', width: 1.5 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => eqs(p).map(L => ({ x: L, y: L, color: 'var(--series2)', label: '' })),
      readout: p => { const e = eqs(p); return [['Equilibria', e.map(v => v.toFixed(3)).join(', '), true], ['Number of equilibria', String(e.length)], ['Capital needed for Λ = 0', (Z * S0).toFixed(3)]]; },
      tip: (p, x) => `Λ = <b>${x.toFixed(3)}</b><br>T(Λ) ${T(p, x).toFixed(3)}`
    });
  }


  /* @@VIII-4-3@@ */
  /* VIII.4.3  Eisenberg-Noe contagion: defaults against shock size for three networks */
  {
    const nets = n => { const ring = [], comp = [], clus = []; const h = Math.floor(n / 2);
      for (let i = 0; i < n; i++) { ring.push([]); comp.push([]); clus.push([]);
        for (let j = 0; j < n; j++) { ring[i].push(j === (i + 1) % n ? 1 : 0); comp[i].push(i === j ? 0 : 1 / (n - 1));
          const same = (i < h) === (j < h), sz = i < h ? h : n - h; clus[i].push(i === j ? 0 : 0.9 * (same ? 1 / (sz - 1) : 0) + 0.1 / (n - 1)); } }
      return { ring, comp, clus }; };
    const defaults = (P, n, c, y, s) => { let x = new Array(n).fill(y);
      for (let it = 0; it < 1000; it++) { let ch = 0; const nx = new Array(n);
        for (let i = 0; i < n; i++) { let inflow = 0; for (let j = 0; j < n; j++) inflow += P[j][i] * x[j]; nx[i] = Math.min(y, Math.max(0, c - (i === 0 ? s : 0) + inflow)); ch = Math.max(ch, Math.abs(nx[i] - x[i])); }
        x = nx; if (ch < 1e-12) break; }
      return x.filter(v => v < y - 1e-9).length; };
    let cache = {};
    const curves = p => { const key = `${p.n}|${p.c}|${p.y}`; if (cache[key]) return cache[key]; const N = nets(p.n), out = { ring: [], comp: [], clus: [] };
      for (let j = 0; j <= 120; j++) { const s = 2.5 * j / 120; out.ring.push([s, defaults(N.ring, p.n, p.c, p.y, s)]); out.comp.push([s, defaults(N.comp, p.n, p.c, p.y, s)]); out.clus.push([s, defaults(N.clus, p.n, p.c, p.y, s)]); }
      cache = {}; cache[key] = out; return out; };
    W['network-contagion'] = W.__line({
      title: 'Contagion in interbank networks', prefix: 'ntc',
      sub: 'Number of banks that default after a shock to one bank, from the Eisenberg–Noe clearing algorithm, for a ring, a complete network and two weakly linked clusters.',
      legend: [['Ring', 'var(--series1)'], ['Complete', 'var(--series2)'], ['Two clusters', 'var(--series3)', '5 4']],
      sliders: [{ id: 'ntc-n', key: 'n', label: 'Number of banks', min: 4, max: 20, step: 2, value: 10, fmt: v => v.toFixed(0) },
                { id: 'ntc-c', key: 'c', label: 'Capital per bank c', min: 0.02, max: 0.3, step: 0.01, value: 0.1, fmt: v => v.toFixed(2) },
                { id: 'ntc-y', key: 'y', label: 'Interbank liabilities y', min: 0.2, max: 2, step: 0.1, value: 1, fmt: v => v.toFixed(1) }],
      x: () => [0, 2.5], xl: 'Shock to one bank', yl: 'Banks in default', xf: v => v.toFixed(1), yf: v => v.toFixed(0),
      ylim: p => [0, p.n],
      series: p => { const r = curves(p); return [{ pts: r.clus, color: 'var(--series3)', dash: '5 4', width: 2 }, { pts: r.comp, color: 'var(--series2)', width: 2 }, { pts: r.ring, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: Math.min(p.n * p.c, 2.5), y: 1, color: 'var(--series2)', label: 'nc' }],
      readout: p => [['System capital nc', (p.n * p.c).toFixed(2), true], ['Complete fails above', p.c * (p.n - 1) < p.y ? (p.n * p.c).toFixed(2) : 'never (y small)'], ['Ring defaults at shock 0.5', String(defaults(nets(p.n).ring, p.n, p.c, p.y, 0.5))]],
      tip: (p, x) => { const N = nets(p.n); return `shock <b>${x.toFixed(2)}</b><br>ring ${defaults(N.ring, p.n, p.c, p.y, x)}<br>complete ${defaults(N.comp, p.n, p.c, p.y, x)}<br>clusters ${defaults(N.clus, p.n, p.c, p.y, x)}`; }
    });
  }


  /* @@VIII-4-4@@ */
  /* VIII.4.4  SRISK against crisis severity for three banks */
  {
    const bank = p => ({ A: { W: 50, D: 50 * p.lev, beta: p.bA }, B: { W: 20, D: 180, beta: 1.0 }, C: { W: 100, D: 600, beta: 0.8 } });
    const srisk = (b, k, d) => Math.max(k * b.D - (1 - k) * b.W * Math.pow(1 - d, b.beta), 0);
    W['systemic-risk'] = W.__line({
      title: 'Capital shortfalls in a systemic crisis', prefix: 'srk',
      sub: 'SRISK, the capital a bank would lack after a market decline of the given size, for three banks: A (equity 50, adjustable leverage and beta), B (equity 20, debt 180, beta 1) and C (equity 100, debt 600, beta 0.8).',
      legend: [['Bank A', 'var(--series1)'], ['Bank B', 'var(--series2)'], ['Bank C', 'var(--series3)', '5 4']],
      sliders: [{ id: 'srk-lev', key: 'lev', label: 'Bank A debt / equity', min: 5, max: 30, step: 1, value: 19, fmt: v => v.toFixed(0) },
                { id: 'srk-bA', key: 'bA', label: 'Bank A beta', min: 0.5, max: 2.5, step: 0.1, value: 1.4, fmt: v => v.toFixed(1) },
                { id: 'srk-k', key: 'k', label: 'Capital ratio k', min: 0.03, max: 0.15, step: 0.01, value: 0.08, fmt: v => pct(v, 0) }],
      x: () => [0.1, 0.6], xl: 'Market decline in the crisis', yl: 'SRISK', xf: v => pct(v, 0), yf: v => v.toFixed(0),
      ylim: (p, ys) => [0, Math.ceil(Math.max(...ys, 10) / 10) * 10],
      series: p => { const B = bank(p), a = [], b = [], c = []; for (let j = 0; j <= 100; j++) { const d = 0.1 + 0.5 * j / 100; a.push([d, srisk(B.A, p.k, d)]); b.push([d, srisk(B.B, p.k, d)]); c.push([d, srisk(B.C, p.k, d)]); }
        return [{ pts: c, color: 'var(--series3)', dash: '5 4', width: 2 }, { pts: b, color: 'var(--series2)', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const B = bank(p); return [{ x: 0.4, y: srisk(B.A, p.k, 0.4), color: 'var(--series1)', label: '' }]; },
      readout: p => { const B = bank(p); return [['SRISK A at 40% decline', srisk(B.A, p.k, 0.4).toFixed(1), true], ['SRISK B', srisk(B.B, p.k, 0.4).toFixed(1)], ['SRISK C', srisk(B.C, p.k, 0.4).toFixed(1)], ['LRMES A', pct(1 - Math.pow(0.6, p.bA), 1)]]; },
      tip: (p, x) => { const B = bank(p); return `decline <b>${pct(x, 0)}</b><br>A ${srisk(B.A, p.k, x).toFixed(1)}<br>B ${srisk(B.B, p.k, x).toFixed(1)}<br>C ${srisk(B.C, p.k, x).toFixed(1)}`; }
    });
  }

  /* @@VIII-4-5@@ */
  /* VIII.4.5  Predictable crises: crisis probability conditional on credit growth with diagnostic lenders */
  {
    const N = W.__normal;
    const inv = q => { let lo = -8, hi = 8; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (N.Phi(m) < q) lo = m; else hi = m; } return (lo + hi) / 2; };
    const mom = p => { const b = p.b, th = p.th, Vg = b * b * ((1 - b) * (1 - b) / (1 - b * b) + th * th + 2 * th * (1 - b)) + b * b * (1 + th) * (1 + th), C = b * (1 + th);
      return { z: inv(p.ps), sg: Math.sqrt(Vg), beta: C / Vg, Vc: 1 - C * C / Vg }; };
    const pc = (p, m, g) => N.Phi((m.z + p.th * p.b * m.beta * g) / Math.sqrt(1 + p.th * p.th * p.b * p.b * m.Vc));
    const band = (p, m, lo, hi) => { let a = 0, w = 0; const n = 400; for (let j = 0; j <= n; j++) { const u = lo + (hi - lo) * j / n, g = u * m.sg, d = Math.exp(-u * u / 2) * (j === 0 || j === n ? 0.5 : 1); a += pc(p, m, g) * d; w += d; } return a / w; };
    W['predictable-crises'] = W.__line({
      title: 'Credit growth and the probability of a crisis', prefix: 'pcr',
      sub: 'True probability of a default wave next period conditional on this period’s credit growth, when lenders lend until their perceived default probability equals the target; rational lenders bear the target risk in every state.',
      legend: [['Diagnostic lenders', 'var(--series1)'], ['Rational lenders', 'var(--series2)', '5 4']],
      sliders: [{ id: 'pcr-th', key: 'th', label: 'Overreaction θ', min: 0, max: 2, step: 0.1, value: 1, fmt: v => v.toFixed(1) },
                { id: 'pcr-b', key: 'b', label: 'Persistence b', min: 0.5, max: 0.98, step: 0.02, value: 0.9, fmt: v => v.toFixed(2) },
                { id: 'pcr-ps', key: 'ps', label: 'Target default risk p*', min: 0.005, max: 0.1, step: 0.005, value: 0.02, fmt: v => pct(v, 1) }],
      x: () => [-2.5, 2.5], xl: 'Credit growth (standard deviations)', yl: 'Crisis probability', xf: v => v.toFixed(1), yf: v => pct(v, 0),
      ylim: (p, ys) => [0, Math.max(0.1, Math.min(1, Math.max(...ys) * 1.1))],
      series: p => { const m = mom(p), a = [], r = []; for (let j = 0; j <= 200; j++) { const u = -2.5 + 5 * j / 200; a.push([u, pc(p, m, u * m.sg)]); r.push([u, p.ps]); }
        return [{ pts: r, color: 'var(--series2)', dash: '5 4', width: 1.5 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const m = mom(p), q = 0.8416; return [{ x: q, y: pc(p, m, q * m.sg), color: 'var(--series1)', label: '' }, { x: -q, y: pc(p, m, -q * m.sg), color: 'var(--series1)', label: '' }]; },
      readout: p => { const m = mom(p), q = 0.8416; return [['Average crisis rate', pct(N.Phi(m.z / Math.sqrt(1 + p.th * p.th * p.b * p.b)), 1)], ['After top-quintile growth', pct(band(p, m, q, 6), 1), true], ['After bottom quintile', pct(band(p, m, -6, -q), 2)], ['After +2 sd news', pct(N.Phi(m.z + p.th * p.b * 2), 1)]]; },
      tip: (p, x) => { const m = mom(p); return `credit growth <b>${x.toFixed(2)}</b> sd<br>crisis probability ${pct(pc(p, m, x * m.sg), 1)}<br>rational ${pct(p.ps, 1)}`; }
    });
  }


  /* @@VIII-5-1@@ */
  /* VIII.5.1  Deposit insurance as a put: fair premium against leverage, flat-premium subsidy */
  {
    const N = W.__normal;
    const g = (d, v) => { const h = Math.log(d) / v; return N.Phi(h + v / 2) - N.Phi(h - v / 2) / d; };
    W['deposit-put'] = W.__line({
      title: 'Deposit insurance as a put option', prefix: 'dip',
      sub: 'Fair one-period premium per dollar of insured deposits (Merton 1977) against the deposit-to-asset ratio, for the chosen asset volatility and for twice that volatility, compared with a flat premium.',
      legend: [['Fair premium', 'var(--series1)'], ['Fair premium, twice the volatility', 'var(--series2)'], ['Flat premium', 'var(--ink2)', '5 4']],
      sliders: [{ id: 'dip-s', key: 's', label: 'Asset volatility σ', min: 0.01, max: 0.12, step: 0.005, value: 0.04, fmt: v => pct(v, 1) },
                { id: 'dip-T', key: 'T', label: 'Horizon T (years)', min: 0.25, max: 5, step: 0.25, value: 1, fmt: v => v.toFixed(2) },
                { id: 'dip-d', key: 'd', label: 'Deposits / assets', min: 0.85, max: 0.995, step: 0.005, value: 0.95, fmt: v => v.toFixed(3) },
                { id: 'dip-f', key: 'f', label: 'Flat premium (bp)', min: 0, max: 50, step: 0.5, value: 8.5, fmt: v => v.toFixed(1) }],
      x: () => [0.85, 0.995], xl: 'Deposits / assets', yl: 'Premium (bp)', xf: v => v.toFixed(2), yf: v => v.toFixed(0),
      ylim: (p, ys) => [0, Math.max(20, Math.min(1500, Math.max(...ys) * 1.05))],
      series: p => { const a = [], b = [], c = [], v = p.s * Math.sqrt(p.T); for (let j = 0; j <= 200; j++) { const d = 0.85 + 0.145 * j / 200; a.push([d, 1e4 * g(d, v)]); b.push([d, 1e4 * g(d, 2 * v)]); c.push([d, p.f]); }
        return [{ pts: c, color: 'var(--ink2)', dash: '5 4', width: 1.5 }, { pts: b, color: 'var(--series2)', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.d, y: 1e4 * g(p.d, p.s * Math.sqrt(p.T)), color: 'var(--series1)', label: '' }],
      readout: p => { const fair = 1e4 * g(p.d, p.s * Math.sqrt(p.T)), sub = (fair - p.f) / 100; return [['Fair premium (bp)', fair.toFixed(1), true], [sub >= 0 ? 'Subsidy per 100 deposits' : 'Tax per 100 deposits', Math.abs(sub).toFixed(2)], ['Guarantee / book equity', pct(fair / 1e4 * p.d / (1 - p.d), 1)]]; },
      tip: (p, x) => { const v = p.s * Math.sqrt(p.T); return `deposits/assets <b>${x.toFixed(3)}</b><br>fair premium ${(1e4 * g(x, v)).toFixed(1)} bp<br>at 2σ ${(1e4 * g(x, 2 * v)).toFixed(1)} bp`; }
    });
  }

  /* @@VIII-5-2@@ */
  /* VIII.5.2  Lender of last resort: solvency and run thresholds against cash holdings (Rochet-Vives) */
  {
    const N = W.__normal, A = 1.1;
    const th = (p, M, cost) => { const I = A - M, ts = (p.D - M) / I; return [ts, ts + cost * Math.max((1 - p.g) * p.D - M, 0) / I]; };
    const pf = t => N.Phi((t - 1.1) / 0.15);
    W['lolr'] = W.__line({
      title: 'Runs on solvent banks and the lender of last resort', prefix: 'llr',
      sub: 'Asset-return thresholds below which a bank is insolvent and below which it fails in the unique run equilibrium, against cash holdings (total assets 1.10), without and with a lender of last resort.',
      legend: [['Failure, no lender', 'var(--series1)'], ['Failure, with lender', 'var(--series2)'], ['Insolvency', 'var(--ink2)', '5 4']],
      sliders: [{ id: 'llr-D', key: 'D', label: 'Short-term debt D', min: 0.5, max: 1.0, step: 0.02, value: 0.8, fmt: v => v.toFixed(2) },
                { id: 'llr-l', key: 'l', label: 'Fire-sale discount λ', min: 0.05, max: 1, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'llr-r', key: 'r', label: 'Penalty rate ρ', min: 0, max: 1, step: 0.05, value: 0.1, fmt: v => v.toFixed(2) },
                { id: 'llr-g', key: 'g', label: 'Critical probability γ', min: 0.05, max: 0.95, step: 0.05, value: 0.2, fmt: v => v.toFixed(2) },
                { id: 'llr-M', key: 'M', label: 'Cash M', min: 0, max: 0.8, step: 0.02, value: 0.1, fmt: v => v.toFixed(2) }],
      x: p => [0, Math.min(0.8, p.D)], xl: 'Cash holdings', yl: 'Asset-return threshold', xf: v => v.toFixed(2), yf: v => v.toFixed(2),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.08],
      series: p => { const a = [], b = [], c = [], hi = Math.min(0.8, p.D); for (let j = 0; j <= 160; j++) { const M = hi * j / 160; a.push([M, th(p, M, p.l)[1]]); b.push([M, th(p, M, Math.min(p.r, p.l))[1]]); c.push([M, th(p, M, 0)[0]]); }
        return [{ pts: c, color: 'var(--ink2)', dash: '5 4', width: 1.5 }, { pts: b, color: 'var(--series2)', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const M = Math.min(p.M, Math.min(0.8, p.D)); return [{ x: M, y: th(p, M, p.l)[1], color: 'var(--series1)', label: '' }, { x: M, y: th(p, M, Math.min(p.r, p.l))[1], color: 'var(--series2)', label: '' }]; },
      readout: p => { const M = Math.min(p.M, Math.min(0.8, p.D)), n = th(p, M, p.l), w = th(p, M, Math.min(p.r, p.l)); return [['Insolvency below', n[0].toFixed(3)], ['Failure, no lender', n[1].toFixed(3)], ['Failure, lender', w[1].toFixed(3)], ['Failure probability', pct(pf(n[1]), 1) + ' → ' + pct(pf(w[1]), 1), true]]; },
      tip: (p, x) => { const n = th(p, x, p.l), w = th(p, x, Math.min(p.r, p.l)); return `cash <b>${x.toFixed(2)}</b><br>insolvency ${n[0].toFixed(3)}<br>failure ${n[1].toFixed(3)} / ${w[1].toFixed(3)}`; }
    });
  }


  /* @@VIII-5-3@@ */
  /* VIII.5.3  Capital regulation: Modigliani-Miller offset and the incentive-compatible capital ratio */
  {
    const rf = 0.03, Rs = 1.06, Rh = 1.35, p = 0.5, RD = 1.02;
    const rE = (q, k) => rf + q.b / k * q.m;
    const wacc = (q, k) => rf + q.b * q.m, after = (q, k) => wacc(q, k) - q.t * (1 - k) * rf;
    const kstar = q => Math.max(0, 1 - (Rs - p * Rh + (1 - p) * q.F) / ((1 - p) * RD));
    W['capital-regulation'] = W.__line({
      title: 'Bank capital and the cost of funds', prefix: 'cap',
      sub: 'Required return on equity and funding costs against the equity share when insured deposits pay 3 percent; the readout adds the capital ratio at which shareholders stop preferring an inefficient risky asset.',
      legend: [['Required return on equity', 'var(--series1)'], ['Funding cost, pre-tax', 'var(--series2)'], ['Funding cost, after tax', 'var(--series3)', '5 4']],
      sliders: [{ id: 'cap-b', key: 'b', label: 'Asset beta βₐ', min: 0.02, max: 0.2, step: 0.01, value: 0.07, fmt: v => v.toFixed(2) },
                { id: 'cap-m', key: 'm', label: 'Market risk premium', min: 0.03, max: 0.09, step: 0.005, value: 0.06, fmt: v => pct(v, 1) },
                { id: 'cap-t', key: 't', label: 'Tax rate τ', min: 0, max: 0.4, step: 0.01, value: 0.21, fmt: v => pct(v, 0) },
                { id: 'cap-k', key: 'k', label: 'Equity share k', min: 0.03, max: 0.4, step: 0.01, value: 0.2, fmt: v => pct(v, 0) },
                { id: 'cap-F', key: 'F', label: 'Charter value F', min: 0, max: 0.3, step: 0.01, value: 0, fmt: v => v.toFixed(2) }],
      x: () => [0.03, 0.4], xl: 'Equity share of assets', yl: 'Return or cost', xf: v => pct(v, 0), yf: v => pct(v, 0),
      ylim: (q, ys) => [0, Math.min(0.3, Math.max(...ys) * 1.05)],
      series: q => { const a = [], b = [], c = []; for (let j = 0; j <= 200; j++) { const k = 0.03 + 0.37 * j / 200; a.push([k, Math.min(0.3, rE(q, k))]); b.push([k, wacc(q, k)]); c.push([k, after(q, k)]); }
        return [{ pts: c, color: 'var(--series3)', dash: '5 4', width: 1.5 }, { pts: b, color: 'var(--series2)', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: q => [{ x: q.k, y: Math.min(0.3, rE(q, q.k)), color: 'var(--series1)', label: '' }],
      readout: q => [['Return on equity', pct(rE(q, q.k), 1)], ['Cost increase vs 4%', (1e4 * (after(q, q.k) - after(q, 0.04))).toFixed(1) + ' bp'], ['Incentive-compatible k*', pct(kstar(q), 1), true], [q.k >= kstar(q) ? 'Choice at k' : 'Choice at k', q.k >= kstar(q) ? 'safe' : 'risky']],
      tip: (q, x) => `equity share <b>${pct(x, 0)}</b><br>return on equity ${pct(rE(q, x), 2)}<br>after-tax cost ${pct(after(q, x), 2)}`
    });
  }

  /* @@VIII-5-4@@ */
  /* VIII.5.4  Pecuniary externalities: private versus social marginal benefit of debt with fire sales */
  {
    const R = 1, qbar = 1;
    const Dmax = p => qbar * qbar / (4 * p.phi * p.th) * 0.999999;
    const sl = (p, D) => { const q = (qbar + Math.sqrt(Math.max(qbar * qbar - 4 * p.phi * p.th * D, 0))) / 2; return [q, p.th * D / q]; };
    const priv = (p, D) => { const [q] = sl(p, D); return p.A - R - p.pi * (p.A - q) * p.th / q; };
    const soc = (p, D) => { const [q, S] = sl(p, D); return p.A - R - p.pi * (p.A - q) * p.th / Math.max(q - p.phi * S, 1e-9); };
    const root = (f, hi) => { let a = 1e-9, b = hi; if (f(b) > 0) return b; for (let i = 0; i < 100; i++) { const m = (a + b) / 2; if (f(m) > 0) a = m; else b = m; } return (a + b) / 2; };
    const wel = (p, D) => { const [q, S] = sl(p, D); return (p.A - R) * D - p.pi * (p.A * S - (qbar * S - p.phi * S * S / 2)); };
    const sol = p => { const h = Dmax(p), Dc = root(D => priv(p, D), h), Dp = root(D => soc(p, D), h), [qp, Sp] = sl(p, Dp);
      return { Dc, Dp, qc: sl(p, Dc)[0], qp, tax: p.pi * (p.A - qp) * p.th * (1 / (qp - p.phi * Sp) - 1 / qp), gain: wel(p, Dp) / wel(p, Dc) - 1 }; };
    W['macroprudential'] = W.__line({
      title: 'Overborrowing with fire-sale externalities', prefix: 'mpr',
      sub: 'Private and social marginal net benefit of debt; entrepreneurs repay a share of debt in a crisis by selling assets to outsiders whose demand slopes down (funding cost 1, outsiders’ top valuation 1).',
      legend: [['Private marginal benefit', 'var(--series1)'], ['Social marginal benefit', 'var(--series2)'], ['Zero', 'var(--ink2)', '5 4']],
      sliders: [{ id: 'mpr-A', key: 'A', label: 'Return to entrepreneurs A', min: 1.01, max: 1.2, step: 0.01, value: 1.05, fmt: v => v.toFixed(2) },
                { id: 'mpr-pi', key: 'pi', label: 'Crisis probability π', min: 0.02, max: 0.5, step: 0.01, value: 0.2, fmt: v => pct(v, 0) },
                { id: 'mpr-th', key: 'th', label: 'Early repayment share θ', min: 0.1, max: 1, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'mpr-phi', key: 'phi', label: 'Price impact φ', min: 0.05, max: 0.5, step: 0.01, value: 0.2, fmt: v => v.toFixed(2) }],
      x: p => [0, Dmax(p)], xl: 'Debt D', yl: 'Net marginal benefit', xf: v => v.toFixed(2), yf: v => v.toFixed(2),
      ylim: p => [-(p.A - R) * 1.5, (p.A - R) * 1.1],
      series: p => { const a = [], b = [], z = [], h = Dmax(p), lo = -(p.A - R) * 1.5; for (let j = 0; j <= 240; j++) { const D = h * j / 240; const u = priv(p, D), v = soc(p, D); if (u >= lo) a.push([D, u]); if (v >= lo) b.push([D, v]); z.push([D, 0]); }
        return [{ pts: z, color: 'var(--ink2)', dash: '5 4', width: 1 }, { pts: b, color: 'var(--series2)', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const s = sol(p); return [{ x: s.Dc, y: 0, color: 'var(--series1)', label: '' }, { x: s.Dp, y: 0, color: 'var(--series2)', label: '' }]; },
      readout: p => { const s = sol(p); return [['Debt: market / planner', s.Dc.toFixed(2) + ' / ' + s.Dp.toFixed(2)], ['Crisis price', s.qc.toFixed(3) + ' / ' + s.qp.toFixed(3)], ['Pigouvian tax', (1e4 * s.tax).toFixed(0) + ' bp', true], ['Welfare gain', pct(s.gain, 1)]]; },
      tip: (p, x) => `debt <b>${x.toFixed(2)}</b><br>private ${priv(p, x).toFixed(4)}<br>social ${soc(p, x).toFixed(4)}`
    });
  }

  /* @@VIII-5-5@@ */
  /* VIII.5.5  Collective moral hazard: best response to expected aggregate mismatch (Farhi-Tirole) */
  {
    const b = 0.10, g = 0.20, rH = 0.50;
    const br = (p, r) => Math.min(1, Math.max(0, (b - p.pi * r) / g));
    const st = p => { const sH = br(p, rH), sL = br(p, p.rL), Sh = p.K / (p.w * (rH - p.rL)), W = (S, r, k) => 100 * (b * S - g * S * S / 2 - p.pi * (p.w * S * r + p.K * k)), Sc = Math.max(0, (b - p.pi * p.w * rH) / g);
      return { sH, sL, Sh, pru: sH < Sh, bail: sL >= Sh, Wp: W(sH, rH, 0), Wb: W(sL, p.rL, 1), Wc: W(Sc, rH, 0) }; };
    W['bailouts'] = W.__line({
      title: 'Collective moral hazard and bailouts', prefix: 'bal',
      sub: 'A bank’s chosen maturity mismatch against the aggregate mismatch it expects; the authority lowers refinancing costs in a crisis only if aggregate mismatch is large, so the best response jumps at the threshold.',
      legend: [['Best response', 'var(--series1)'], ['45-degree line', 'var(--ink2)', '5 4']],
      sliders: [{ id: 'bal-pi', key: 'pi', label: 'Crisis probability π', min: 0.02, max: 0.19, step: 0.01, value: 0.1, fmt: v => pct(v, 0) },
                { id: 'bal-K', key: 'K', label: 'Intervention cost K', min: 0.02, max: 0.6, step: 0.01, value: 0.25, fmt: v => v.toFixed(2) },
                { id: 'bal-w', key: 'w', label: 'Social weight ω', min: 1, max: 2.5, step: 0.05, value: 1.4, fmt: v => v.toFixed(2) },
                { id: 'bal-rL', key: 'rL', label: 'Rescue refinancing cost', min: 0, max: 0.45, step: 0.01, value: 0.05, fmt: v => v.toFixed(2) }],
      x: () => [0, 1], xl: 'Expected aggregate mismatch', yl: 'Chosen mismatch', xf: v => v.toFixed(1), yf: v => v.toFixed(1),
      ylim: () => [0, 1],
      series: p => { const s = st(p), h = Math.min(Math.max(s.Sh, 0), 1), a = [[0, s.sH], [h, s.sH]]; if (s.Sh <= 1) { a.push([h, s.sL]); a.push([1, s.sL]); }
        return [{ pts: [[0, 0], [1, 1]], color: 'var(--ink2)', dash: '5 4', width: 1 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const s = st(p), m = []; if (s.pru) m.push({ x: s.sH, y: s.sH, color: 'var(--series2)', label: '' }); if (s.bail) m.push({ x: s.sL, y: s.sL, color: 'var(--series3)', label: '' }); return m; },
      readout: p => { const s = st(p); return [['Threshold', s.Sh.toFixed(3)], ['Prudent equil. (P)', s.pru ? s.sH.toFixed(3) : 'none'], ['Bailout equil. (B)', s.bail ? s.sL.toFixed(3) : 'none'], ['Welfare, P / B', (s.pru ? s.Wp.toFixed(3) : '–') + ' / ' + (s.bail ? s.Wb.toFixed(3) : '–'), true], ['Welfare, commitment', s.Wc.toFixed(3)]]; },
      tip: (p, x) => { const s = st(p); return `expected mismatch <b>${x.toFixed(2)}</b><br>${x >= s.Sh ? 'intervention expected' : 'no intervention'}<br>best response ${(x >= s.Sh ? s.sL : s.sH).toFixed(3)}`; }
    });
  }

  /* @@VIII-5-6@@ */
  /* VIII.5.6  Stress tests as information design: optimal pass-fail threshold */
  {
    const n = 1200;
    const grid = p => { const xs = [], ws = []; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; xs.push(t); ws.push(Math.pow(t, p.a - 1) * Math.pow(1 - t, p.b - 1)); } const z = ws.reduce((u, v) => u + v, 0); return [xs, ws.map(w => w / z)]; };
    const stats = p => { const [xs, ws] = grid(p); const tailM = [], tailP = []; let m = 0, q = 0; for (let i = n - 1; i >= 0; i--) { m += xs[i] * ws[i]; q += ws[i]; tailM[i] = m; tailP[i] = q; }
      const mean = tailM[0], at = x => { const i = Math.min(n - 1, Math.max(0, Math.floor(x * n))); return [tailM[i] / Math.max(tailP[i], 1e-12), tailP[i]]; };
      let xL = 0; if (mean < p.k) { let lo = 0, hi = p.k; for (let j = 0; j < 60; j++) { const md = (lo + hi) / 2; if (at(md)[0] < p.k) lo = md; else hi = md; } xL = hi; }
      return { mean, at, xL }; };
    W['stress-test'] = W.__line({
      title: 'Designing a stress test', prefix: 'stt',
      sub: 'Average quality of banks that pass a test with threshold x, and the share that pass, when asset quality follows a beta distribution; investors fund a group of banks only if its average quality reaches the requirement.',
      legend: [['Average quality of passing banks', 'var(--series1)'], ['Share passing', 'var(--series2)'], ['Investors’ requirement', 'var(--ink2)', '5 4']],
      sliders: [{ id: 'stt-a', key: 'a', label: 'Beta parameter a', min: 1, max: 8, step: 0.5, value: 2, fmt: v => v.toFixed(1) },
                { id: 'stt-b', key: 'b', label: 'Beta parameter b', min: 1, max: 8, step: 0.5, value: 3, fmt: v => v.toFixed(1) },
                { id: 'stt-k', key: 'k', label: 'Requirement κ', min: 0.2, max: 0.9, step: 0.01, value: 0.55, fmt: v => v.toFixed(2) }],
      x: () => [0, 1], xl: 'Pass threshold x', yl: 'Quality or share', xf: v => v.toFixed(1), yf: v => v.toFixed(2),
      ylim: () => [0, 1.02],
      series: p => { const s = stats(p), a = [], c = [], k = []; for (let j = 0; j <= 200; j++) { const x = j / 200 * 0.995, [m, q] = s.at(x); a.push([x, m]); c.push([x, q]); k.push([x, p.k]); }
        return [{ pts: k, color: 'var(--ink2)', dash: '5 4', width: 1 }, { pts: c, color: 'var(--series2)', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const s = stats(p), [m, q] = s.at(s.xL); return [{ x: s.xL, y: m, color: 'var(--series1)', label: '' }, { x: s.xL, y: q, color: 'var(--series2)', label: '' }]; },
      readout: p => { const s = stats(p); return [['Mean quality', s.mean.toFixed(3)], ['Survive, no disclosure', s.mean >= p.k ? '100%' : '0%'], ['Survive, full disclosure', pct(s.at(p.k)[1], 1)], ['Optimal threshold', s.xL.toFixed(3)], ['Survive, optimal test', pct(s.at(s.xL)[1], 1), true]]; },
      tip: (p, x) => { const [m, q] = stats(p).at(x); return `threshold <b>${x.toFixed(2)}</b><br>pass-pool quality ${m.toFixed(3)}<br>share passing ${pct(q, 1)}`; }
    });
  }


  /* @@VIII-5-7@@ */
  /* VIII.5.7  Deposits channel: deposit spreads, outflows and lending against the policy rate */
  {
    const A = 1, c = 0.005, a = 0.10, bL = 0.05;
    const sp = (p, r, N) => Math.min(r + c, A / (p.b * (N + 1)));
    const dep = (p, r, N) => A - p.b * sp(p, r, N);
    const lend = (p, r, N) => (a - r + p.k * dep(p, r, N)) / (bL + p.k);
    W['deposits-channel'] = W.__line({
      title: 'The deposits channel of monetary policy', prefix: 'dch',
      sub: 'Deposit spread (policy rate minus deposit rate) against the policy rate, with N banks competing against cash, which costs the policy rate plus 0.5 percent; a monopoly market is shown for comparison.',
      legend: [['Spread, N banks', 'var(--series1)'], ['Spread, monopoly', 'var(--series2)', '5 4'], ['Deposits × 5%, N banks', 'var(--series3)']],
      sliders: [{ id: 'dch-N', key: 'N', label: 'Number of banks N', min: 1, max: 12, step: 1, value: 3, fmt: v => v.toFixed(0) },
                { id: 'dch-b', key: 'b', label: 'Deposit sensitivity b', min: 5, max: 40, step: 1, value: 20, fmt: v => v.toFixed(0) },
                { id: 'dch-k', key: 'k', label: 'Wholesale premium κ', min: 0.01, max: 1, step: 0.01, value: 0.1, fmt: v => v.toFixed(2) },
                { id: 'dch-r', key: 'r', label: 'Policy rate r', min: 0.005, max: 0.06, step: 0.005, value: 0.02, fmt: v => pct(v, 1) }],
      x: () => [0, 0.06], xl: 'Policy rate', yl: 'Spread', xf: v => pct(v, 0), yf: v => pct(v, 1),
      ylim: (p, ys) => [0, Math.max(0.01, Math.max(...ys) * 1.1)],
      series: p => { const a1 = [], a2 = [], a3 = []; for (let j = 0; j <= 240; j++) { const r = 0.06 * j / 240; a1.push([r, sp(p, r, p.N)]); a2.push([r, sp(p, r, 1)]); a3.push([r, 0.05 * dep(p, r, p.N)]); }
        return [{ pts: a3, color: 'var(--series3)', width: 1.5 }, { pts: a2, color: 'var(--series2)', dash: '5 4', width: 1.5 }, { pts: a1, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.r, y: sp(p, p.r, p.N), color: 'var(--series1)', label: '' }],
      readout: p => [['Deposit beta to r', ((sp(p, p.r, p.N) - sp(p, 0, p.N)) / p.r).toFixed(2)], ['Deposit change', pct(dep(p, p.r, p.N) / dep(p, 0, p.N) - 1, 1)], ['Lending change', pct(lend(p, p.r, p.N) / lend(p, 0, p.N) - 1, 1), true], ['Lending, monopoly', pct(lend(p, p.r, 1) / lend(p, 0, 1) - 1, 1)]],
      tip: (p, x) => `policy rate <b>${pct(x, 2)}</b><br>spread ${pct(sp(p, x, p.N), 2)}<br>deposits ${dep(p, x, p.N).toFixed(3)}`
    });
  }


  /* @@VIII-6-1@@ */
  /* VIII.6.1  Securitization and screening: default rate against retained share */
  {
    const eff = (p, a) => Math.min(1, a * (1 - p.p) * p.L / p.c);
    const dr = (p, a) => { const e = eff(p, a); return (1 - p.p) * (1 - e) / (p.p + (1 - p.p) * (1 - e)); };
    const astar = p => Math.max(0, Math.min(1, 1 - p.d * p.c / Math.pow((1 - p.p) * p.L, 2)));
    W['securitization'] = W.__line({
      title: 'Skin in the game and screening', prefix: 'sec',
      sub: 'Default rate of originated loans against the share of each loan the lender expects to keep; screening effort is proportional to retained risk. The marker shows the retention a lender chooses when investors price screening.',
      legend: [['Default rate of originated loans', 'var(--series1)'], ['Unscreened pool', 'var(--ink2)', '5 4']],
      sliders: [{ id: 'sec-p', key: 'p', label: 'Share of good applicants', min: 0.7, max: 0.98, step: 0.01, value: 0.9, fmt: v => pct(v, 0) },
                { id: 'sec-L', key: 'L', label: 'Loss given default L', min: 0.1, max: 1, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'sec-c', key: 'c', label: 'Screening cost c', min: 0.01, max: 0.2, step: 0.005, value: 0.06, fmt: v => v.toFixed(3) },
                { id: 'sec-d', key: 'd', label: 'Retention cost δ', min: 0, max: 0.05, step: 0.001, value: 0.005, fmt: v => pct(v, 1) },
                { id: 'sec-q', key: 'q', label: 'Jump in sale probability', min: 0, max: 0.5, step: 0.01, value: 0.1, fmt: v => pct(v, 0) }],
      x: () => [0, 1], xl: 'Retained share α', yl: 'Default rate', xf: v => pct(v, 0), yf: v => pct(v, 1),
      ylim: p => [0, (1 - p.p) * 1.1],
      series: p => { const a = [], u = []; for (let j = 0; j <= 200; j++) { const x = j / 200; a.push([x, dr(p, x)]); u.push([x, 1 - p.p]); }
        return [{ pts: u, color: 'var(--ink2)', dash: '5 4', width: 1 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: astar(p), y: dr(p, astar(p)), color: 'var(--series2)', label: 'α*' }],
      readout: p => { const lo = dr(p, 0.7), hi = dr(p, 0.7 - p.q); return [['Optimal retention α*', pct(astar(p), 0)], ['Effort at α*', eff(p, astar(p)).toFixed(2)], ['Default below / above cutoff', pct(lo, 2) + ' / ' + pct(hi, 2)], ['Jump in defaults', pct(hi / lo - 1, 1), true]]; },
      tip: (p, x) => `retained <b>${pct(x, 0)}</b><br>effort ${eff(p, x).toFixed(2)}<br>default rate ${pct(dr(p, x), 2)}`
    });
  }

  /* @@VIII-6-2@@ */
  /* VIII.6.2  Shadow banking and neglected risk: safe debt capacity and fragility */
  {
    const R = 1.15, kappa = 0.10, qb = 0.95, qr = 0.85;
    const solve = (p, neglect) => { const pd = p.pd, pb = 0.75 * (1 - pd) / 0.99, pr = 1 - pb - pd;
      const q = neglect ? [qb, qr] : [qb, qr, p.qd], pr0 = neglect ? [pb / (pb + pr), pr / (pb + pr)] : [pb, pr, pd];
      const d = R * Math.min(...q), Eq = q.reduce((s, v, i) => s + v * pr0[i], 0), I = Math.max(0, (R * Eq - 1 + p.phi * d) / kappa);
      const Et = pb * qb + pr * qr + pd * p.qd, short = Math.max(d - R * p.qd, 0) * I;
      const W = (R * Et - 1) * I - kappa * I * I / 2 + p.phi * Math.min(d, R * Math.min(qr, p.qd)) * I - pd * p.lam * short;
      return { d, I, W }; };
    W['shadow-banking'] = W.__line({
      title: 'Neglected risk and the manufacture of safe debt', prefix: 'shb',
      sub: 'Debt per loan that pays in full in every state investors consider, against the repayment rate of a diversified loan pool in a rare disaster; neglecting intermediaries ignore the disaster (boom and recession repayment rates 0.95 and 0.85).',
      legend: [['Safe debt, rational (= disaster payoff)', 'var(--series1)'], ['Safe debt, neglect', 'var(--series2)']],
      sliders: [{ id: 'shb-qd', key: 'qd', label: 'Disaster repayment rate', min: 0.3, max: 0.85, step: 0.01, value: 0.55, fmt: v => v.toFixed(2) },
                { id: 'shb-pd', key: 'pd', label: 'Disaster probability', min: 0.002, max: 0.05, step: 0.002, value: 0.01, fmt: v => pct(v, 1) },
                { id: 'shb-phi', key: 'phi', label: 'Convenience premium φ', min: 0, max: 0.05, step: 0.0025, value: 0.02, fmt: v => pct(v, 2) },
                { id: 'shb-lam', key: 'lam', label: 'Crisis cost λ', min: 0, max: 2, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) }],
      x: () => [0.3, 0.85], xl: 'Pool repayment rate in the disaster', yl: 'Debt per loan', xf: v => v.toFixed(2), yf: v => v.toFixed(2),
      ylim: () => [0, 1.1],
      series: p => { const a = [], b = []; for (let j = 0; j <= 110; j++) { const x = 0.3 + 0.55 * j / 110, pp = Object.assign({}, p, { qd: x }); a.push([x, solve(pp, false).d]); b.push([x, solve(pp, true).d]); }
        return [{ pts: b, color: 'var(--series2)', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.qd, y: solve(p, false).d, color: 'var(--series1)', label: '' }, { x: p.qd, y: solve(p, true).d, color: 'var(--series2)', label: '' }],
      readout: p => { const r = solve(p, false), n = solve(p, true); return [['Safe debt, rat. / neg.', r.d.toFixed(3) + ' / ' + n.d.toFixed(3)], ['Credit, rat. / neg.', r.I.toFixed(3) + ' / ' + n.I.toFixed(3)], ['Disaster recovery, neg.', pct(Math.min(1, R * p.qd / n.d), 1)], ['Welfare loss', pct(1 - n.W / r.W, 1), true]]; },
      tip: (p, x) => { const pp = Object.assign({}, p, { qd: x }); return `disaster repayment <b>${x.toFixed(2)}</b><br>safe debt ${solve(pp, false).d.toFixed(3)} vs ${solve(pp, true).d.toFixed(3)}`; }
    });
  }


  /* @@VIII-6-3@@ */
  /* VIII.6.3  Fintech and nonbank lending: logit-Bertrand market shares against bank regulatory cost */
  {
    const alpha = 6, zeta = 0.25, s07 = [0.70, 0.26, 0.04];
    const c07 = [0, zeta, zeta], p07 = s07.map((s, i) => c07[i] + 1 / (alpha * (1 - s)));
    const d07 = s07.map((s, i) => Math.log(s / s07[0]) + alpha * (p07[i] - p07[0]));
    const eq = (tau, th) => { const d = [d07[0], d07[1], d07[2] + th], c = [tau, zeta, zeta]; let s = [1 / 3, 1 / 3, 1 / 3];
      for (let it = 0; it < 400; it++) { const u = s.map((v, i) => d[i] - alpha * (c[i] + 1 / (alpha * (1 - v)))), m = Math.max(...u), e = u.map(x => Math.exp(x - m)), z = e.reduce((a, b) => a + b, 0); s = s.map((v, i) => 0.5 * v + 0.5 * e[i] / z); }
      return s; };
    const nb = (t, th) => 1 - eq(t, th)[0];
    W['fintech'] = W.__line({
      title: 'Regulation, technology and the rise of nonbank lenders', prefix: 'ftc',
      sub: 'Equilibrium mortgage market shares against the regulatory cost borne by banks, with logit borrower demand and Bertrand pricing calibrated to 2007 shares (banks 70%, nonbanks 26%, fintech 4%).',
      legend: [['Banks', 'var(--series1)'], ['Other nonbanks', 'var(--series2)'], ['Fintech lenders', 'var(--series3)']],
      sliders: [{ id: 'ftc-t', key: 't', label: 'Regulatory cost on banks (pp)', min: 0, max: 0.8, step: 0.01, value: 0.34, fmt: v => v.toFixed(2) },
                { id: 'ftc-th', key: 'th', label: 'Fintech convenience gain', min: 0, max: 2.5, step: 0.05, value: 1.23, fmt: v => v.toFixed(2) }],
      x: () => [0, 0.8], xl: 'Regulatory cost on banks (percentage points)', yl: 'Market share', xf: v => v.toFixed(1), yf: v => pct(v, 0),
      ylim: () => [0, 0.8],
      series: p => { const a = [], b = [], c = []; for (let j = 0; j <= 80; j++) { const t = 0.8 * j / 80, s = eq(t, p.th); a.push([t, s[0]]); b.push([t, s[1]]); c.push([t, s[2]]); }
        return [{ pts: c, color: 'var(--series3)', width: 2 }, { pts: b, color: 'var(--series2)', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const s = eq(p.t, p.th); return [{ x: p.t, y: s[0], color: 'var(--series1)', label: '' }]; },
      readout: p => { const base = nb(0, 0), both = nb(p.t, p.th), reg = 0.5 * ((nb(p.t, 0) - base) + (both - nb(0, p.th))), tot = both - base;
        return [['Nonbank share', pct(both, 1), true], ['Change since 2007', pct(tot, 1)], ['Due to regulation', Math.abs(tot) > 1e-6 ? pct(reg / tot, 0) : '–'], ['Due to technology', Math.abs(tot) > 1e-6 ? pct(1 - reg / tot, 0) : '–']]; },
      tip: (p, x) => { const s = eq(x, p.th); return `bank cost <b>${x.toFixed(2)}</b> pp<br>banks ${pct(s[0], 1)} · nonbanks ${pct(s[1], 1)} · fintech ${pct(s[2], 1)}`; }
    });
  }


  /* @@VIII-7-1@@ */
  /* VIII.7.1  Fund performance: omitted-factor bias in CAPM alpha and statistical power */
  {
    const lam = [0.58, 0.17, 0.25, 0.50].map(v => 12 * v / 100), vol = [4.5, 3.0, 3.0, 4.5].map(v => Math.sqrt(12) * v / 100), N = W.__normal;
    const bias = (p, h) => p.s * lam[1] + h * lam[2] + p.m * lam[3];
    const resid = (p, h) => Math.sqrt(Math.pow(0.015 * Math.sqrt(12), 2) + Math.pow(p.s * vol[1], 2) + Math.pow(h * vol[2], 2) + Math.pow(p.m * vol[3], 2));
    const psig = (p, h) => 1 - N.Phi(2 - bias(p, h) * Math.sqrt(p.T) / resid(p, h));
    W['fund-alpha'] = W.__line({
      title: 'Benchmark choice and the alpha of a fund with no skill', prefix: 'fal',
      sub: 'Expected CAPM alpha of a fund with zero true alpha against its value loading, given its size and momentum loadings (annual premia: size 2.0%, value 3.0%, momentum 6.0%); the four-factor alpha is zero throughout.',
      legend: [['CAPM alpha', 'var(--series1)'], ['Probability CAPM alpha looks significant', 'var(--series2)', '5 4']],
      sliders: [{ id: 'fal-s', key: 's', label: 'Size loading', min: -0.5, max: 1.5, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'fal-m', key: 'm', label: 'Momentum loading', min: -0.5, max: 1, step: 0.05, value: 0.2, fmt: v => v.toFixed(2) },
                { id: 'fal-h', key: 'h', label: 'Value loading', min: -1, max: 1.5, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'fal-T', key: 'T', label: 'Sample length (years)', min: 5, max: 50, step: 1, value: 30, fmt: v => v.toFixed(0) },
                { id: 'fal-ir', key: 'ir', label: 'Skilled manager’s IR', min: 0.05, max: 1, step: 0.05, value: 0.25, fmt: v => v.toFixed(2) }],
      x: () => [-1, 1.5], xl: 'Value loading', yl: 'Alpha (% a year) or probability', xf: v => v.toFixed(1), yf: v => v.toFixed(1),
      ylim: (p, ys) => [Math.min(-0.5, Math.min(...ys) * 1.1), Math.max(1.05, Math.max(...ys) * 1.1)],
      series: p => { const a = [], b = []; for (let j = 0; j <= 100; j++) { const h = -1 + 2.5 * j / 100; a.push([h, 100 * bias(p, h)]); b.push([h, psig(p, h)]); }
        return [{ pts: b, color: 'var(--series2)', dash: '5 4', width: 1.5 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.h, y: 100 * bias(p, p.h), color: 'var(--series1)', label: '' }],
      readout: p => [['CAPM alpha, no skill', pct(bias(p, p.h), 2)], ['P(CAPM t > 2)', pct(psig(p, p.h), 1), true], ['Skilled: expected t', (p.ir * Math.sqrt(p.T)).toFixed(2)], ['Years to t = 2', Math.round(Math.pow(2 / p.ir, 2)).toString()]],
      tip: (p, x) => `value loading <b>${x.toFixed(2)}</b><br>CAPM alpha ${pct(bias(p, x), 2)}<br>P(t > 2) ${pct(psig(p, x), 1)}`
    });
  }


  /* @@VIII-7-2@@ */
  /* VIII.7.2  Skill versus luck: expected significant funds by type and the false discovery rate */
  {
    const N0 = W.__normal, NF = 2000;
    const inv = q => { let lo = -10, hi = 10; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (N0.Phi(m) < q) lo = m; else hi = m; } return (lo + hi) / 2; };
    const cnt = (p, c) => { const mu = p.a * Math.sqrt(p.T) / p.te, p0 = 1 - p.pp - p.pm;
      return [NF * p0 * N0.Phi(-c), NF * p.pp * N0.Phi(mu - c), NF * p.pm * N0.Phi(-mu - c)]; };
    W['skill-luck'] = W.__line({
      title: 'Lucky and skilled funds above a significance threshold', prefix: 'skl',
      sub: 'Expected number of funds, out of 2,000, whose alpha t-statistic exceeds the threshold, split by true type; skilled and unskilled funds have alphas of ±a, and the rest have zero alpha.',
      legend: [['Zero-alpha (lucky)', 'var(--series2)'], ['Skilled', 'var(--series1)'], ['Unskilled', 'var(--series3)', '5 4']],
      sliders: [{ id: 'skl-pp', key: 'pp', label: 'Skilled share', min: 0, max: 0.2, step: 0.005, value: 0.01, fmt: v => pct(v, 1) },
                { id: 'skl-pm', key: 'pm', label: 'Unskilled share', min: 0, max: 0.5, step: 0.01, value: 0.24, fmt: v => pct(v, 0) },
                { id: 'skl-a', key: 'a', label: 'Alpha size a', min: 0.005, max: 0.06, step: 0.005, value: 0.03, fmt: v => pct(v, 1) },
                { id: 'skl-T', key: 'T', label: 'Years of data', min: 3, max: 40, step: 1, value: 20, fmt: v => v.toFixed(0) },
                { id: 'skl-te', key: 'te', label: 'Tracking error', min: 0.01, max: 0.1, step: 0.005, value: 0.04, fmt: v => pct(v, 1) }],
      x: () => [1, 4], xl: 't-statistic threshold', yl: 'Expected number of funds', xf: v => v.toFixed(1), yf: v => v.toFixed(0),
      ylim: (p, ys) => [0, Math.max(10, Math.max(...ys) * 1.05)],
      series: p => { const z = [], s = [], u = []; for (let j = 0; j <= 120; j++) { const c = 1 + 3 * j / 120, k = cnt(p, c); z.push([c, k[0]]); s.push([c, k[1]]); u.push([c, k[2]]); }
        return [{ pts: u, color: 'var(--series3)', dash: '5 4', width: 1.5 }, { pts: z, color: 'var(--series2)', width: 2 }, { pts: s, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const k = cnt(p, 2); return [{ x: 2, y: k[0], color: 'var(--series2)', label: '' }, { x: 2, y: k[1], color: 'var(--series1)', label: '' }]; },
      readout: p => { const k = cnt(p, 2), tot = k[0] + k[1] + k[2], n0 = Math.max(1, Math.round(NF * (1 - p.pp - p.pm)));
        return [['Funds with t > 2', tot.toFixed(0)], ['Of which skilled', k[1].toFixed(1)], ['False discovery rate', pct(tot > 0 ? (k[0] + k[2]) / tot : 0, 1), true], ['Best lucky t (median)', inv(Math.pow(0.5, 1 / n0)).toFixed(2)]]; },
      tip: (p, x) => { const k = cnt(p, x); return `threshold <b>${x.toFixed(2)}</b><br>lucky ${k[0].toFixed(1)} · skilled ${k[1].toFixed(1)}`; }
    });
  }


  /* @@VIII-7-3@@ */
  /* VIII.7.3  Berk-Green: fund size, value added and learning-driven flows */
  {
    const size = (p, phi) => Math.max(phi - p.f, 0) / p.a;
    const kap = (p, age) => { let v = p.eta * p.eta; for (let t = 1; t < age; t++) v = v * p.s * p.s / (v + p.s * p.s); return v / (v + p.s * p.s); };
    W['berk-green'] = W.__line({
      title: 'Skill rewarded with size: the Berk–Green equilibrium', prefix: 'bgr',
      sub: 'Equilibrium fund size (assets at which investors’ expected net alpha is zero) against investors’ belief about a manager’s gross alpha on the first dollar; fee revenue equals the value the manager adds.',
      legend: [['Fund size (millions of dollars)', 'var(--series1)'], ['Fee revenue × 50 (millions of dollars)', 'var(--series2)', '5 4']],
      sliders: [{ id: 'bgr-phi', key: 'phi', label: 'Belief about skill φ', min: 0, max: 0.1, step: 0.0025, value: 0.04, fmt: v => pct(v, 2) },
                { id: 'bgr-f', key: 'f', label: 'Fee f', min: 0.0025, max: 0.03, step: 0.0025, value: 0.01, fmt: v => pct(v, 2) },
                { id: 'bgr-a', key: 'a', label: 'Scale cost a (per $m)', min: 0.00002, max: 0.0005, step: 0.00001, value: 0.0001, fmt: v => (1e4 * v).toFixed(1) + ' bp' },
                { id: 'bgr-eta', key: 'eta', label: 'Prior sd of skill η', min: 0.005, max: 0.06, step: 0.005, value: 0.03, fmt: v => pct(v, 1) },
                { id: 'bgr-s', key: 's', label: 'Return noise σ', min: 0.02, max: 0.15, step: 0.005, value: 0.06, fmt: v => pct(v, 1) }],
      x: () => [0, 0.1], xl: 'Belief about skill (gross alpha on first dollar)', yl: 'Millions of dollars', xf: v => pct(v, 0), yf: v => v.toFixed(0),
      ylim: (p, ys) => [0, Math.max(10, Math.max(...ys) * 1.05)],
      series: p => { const a = [], b = []; for (let j = 0; j <= 200; j++) { const x = 0.1 * j / 200, q = size(p, x); a.push([x, q]); b.push([x, 50 * p.f * q]); }
        return [{ pts: b, color: 'var(--series2)', dash: '5 4', width: 1.5 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.phi, y: size(p, p.phi), color: 'var(--series1)', label: '' }],
      readout: p => { const q = size(p, p.phi); return [['Fund size', '$' + q.toFixed(0) + 'm'], ['Value added = fees', '$' + (p.f * q).toFixed(2) + 'm/yr', true], ['Flow per 1pp, age 1', '$' + (kap(p, 1) / p.a * 0.01).toFixed(1) + 'm'], ['Flow per 1pp, age 9', '$' + (kap(p, 9) / p.a * 0.01).toFixed(1) + 'm']]; },
      tip: (p, x) => `belief <b>${pct(x, 2)}</b><br>size $${size(p, x).toFixed(0)}m<br>fees $${(p.f * size(p, x)).toFixed(2)}m`
    });
  }


  /* @@VIII-7-4@@ */
  /* VIII.7.4  Flow convexity and tournament risk-taking */
  {
    const N = W.__normal, smin = 1;
    const ef = (p, x1, s) => { const z = (x1 - p.k) / s; return p.bl * x1 + (p.bh - p.bl) * ((x1 - p.k) * N.Phi(z) + s * N.phi(z)); };
    const best = (p, x1) => { let bs = smin, bv = -1e9; for (let j = 0; j <= 760; j++) { const s = smin + 19 * j / 760, v = ef(p, x1, s) - p.c * s * s / 2; if (v > bv) { bv = v; bs = s; } } return bs; };
    W['flow-tournament'] = W.__line({
      title: 'Convex flows and tournament risk-taking', prefix: 'ftn',
      sub: 'Second-half tracking risk chosen by a fund manager against the fund’s midyear return relative to its benchmark, when flows respond with slope bₗ below a kink and bₕ above it.',
      legend: [['Optimal tracking risk (points)', 'var(--series1)'], ['Flow function (% of assets)', 'var(--series2)', '5 4']],
      sliders: [{ id: 'ftn-bl', key: 'bl', label: 'Flow slope below kink bₗ', min: 0, max: 2, step: 0.1, value: 0.5, fmt: v => v.toFixed(1) },
                { id: 'ftn-bh', key: 'bh', label: 'Flow slope above kink bₕ', min: 0, max: 4, step: 0.1, value: 2.0, fmt: v => v.toFixed(1) },
                { id: 'ftn-k', key: 'k', label: 'Kink k (points)', min: -4, max: 6, step: 0.5, value: 2, fmt: v => v.toFixed(1) },
                { id: 'ftn-c', key: 'c', label: 'Cost of risk c', min: 0.02, max: 0.5, step: 0.01, value: 0.15, fmt: v => v.toFixed(2) },
                { id: 'ftn-x', key: 'x', label: 'Midyear relative return', min: -8, max: 8, step: 0.25, value: 0, fmt: v => v.toFixed(2) }],
      x: () => [-8, 8], xl: 'Midyear return relative to benchmark (points)', yl: 'Risk (points) or flow (%)', xf: v => v.toFixed(0), yf: v => v.toFixed(0),
      ylim: (p, ys) => [Math.min(0, Math.min(...ys)), Math.max(6, Math.max(...ys) * 1.05)],
      series: p => { const a = [], b = []; for (let j = 0; j <= 160; j++) { const x = -8 + 16 * j / 160; a.push([x, best(p, x)]); b.push([x, p.bl * x + (p.bh - p.bl) * Math.max(x - p.k, 0)]); }
        return [{ pts: b, color: 'var(--series2)', dash: '5 4', width: 1.5 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.x, y: best(p, p.x), color: 'var(--series1)', label: '' }],
      readout: p => { const s = best(p, p.x), g = ef(p, p.x, s) - ef(p, p.x, smin); return [['Optimal tracking risk', s.toFixed(2)], ['Flow gain from risk', g.toFixed(2) + '% of assets', true], ['Risk at the kink', best(p, p.k).toFixed(2)]]; },
      tip: (p, x) => `midyear return <b>${x.toFixed(2)}</b><br>optimal risk ${best(p, x).toFixed(2)}`
    });
  }


  /* @@VIII-7-5@@ */
  /* VIII.7.5  Benchmarked institutions: expected returns of index and nonindex stocks */
  {
    const prem = (p, lam) => { const sm2 = p.sm * p.sm, se2 = p.se * p.se, w = 0.25, bi = 0.5, tot = 1 - lam;
      return [p.g * (sm2 * tot + se2 * (w - lam * bi)), p.g * (sm2 * tot + se2 * w)]; };
    const alpha = (p, lam) => { const sm2 = p.sm * p.sm, se2 = p.se * p.se, [mi, mn] = prem(p, lam), mm = 0.5 * mi + 0.5 * mn; return [mi - mm, mn - mm]; };
    W['benchmarking'] = W.__line({
      title: 'Benchmarked capital and the prices of index stocks', prefix: 'bmk',
      sub: 'Expected excess returns of index and otherwise identical nonindex stocks against the share of wealth managed relative to a benchmark of the two index stocks (four stocks, market beta 1).',
      legend: [['Index stocks', 'var(--series1)'], ['Nonindex stocks', 'var(--series2)']],
      sliders: [{ id: 'bmk-lam', key: 'lam', label: 'Benchmarked share λ', min: 0, max: 0.9, step: 0.01, value: 0.4, fmt: v => pct(v, 0) },
                { id: 'bmk-g', key: 'g', label: 'Risk aversion γ', min: 0.5, max: 6, step: 0.1, value: 2, fmt: v => v.toFixed(1) },
                { id: 'bmk-sm', key: 'sm', label: 'Factor volatility', min: 0.05, max: 0.3, step: 0.01, value: 0.16, fmt: v => pct(v, 0) },
                { id: 'bmk-se', key: 'se', label: 'Idiosyncratic volatility', min: 0.02, max: 0.4, step: 0.01, value: 0.12, fmt: v => pct(v, 0) }],
      x: () => [0, 0.9], xl: 'Share of wealth that is benchmarked', yl: 'Expected excess return', xf: v => pct(v, 0), yf: v => pct(v, 1),
      ylim: (p, ys) => [Math.min(0, Math.min(...ys)), Math.max(...ys) * 1.08],
      series: p => { const a = [], b = []; for (let j = 0; j <= 90; j++) { const l = 0.9 * j / 90, m = prem(p, l); a.push([l, m[0]]); b.push([l, m[1]]); }
        return [{ pts: b, color: 'var(--series2)', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const m = prem(p, p.lam); return [{ x: p.lam, y: m[0], color: 'var(--series1)', label: '' }, { x: p.lam, y: m[1], color: 'var(--series2)', label: '' }]; },
      readout: p => { const m = prem(p, p.lam), a = alpha(p, p.lam); return [['Index premium', pct(m[0], 2)], ['Nonindex premium', pct(m[1], 2)], ['CAPM alpha, index', pct(a[0], 2), true], ['CAPM alpha, nonindex', pct(a[1], 2)]]; },
      tip: (p, x) => { const m = prem(p, x); return `benchmarked share <b>${pct(x, 0)}</b><br>index ${pct(m[0], 2)} · nonindex ${pct(m[1], 2)}`; }
    });
  }


  /* @@VIII-7-6@@ */
  /* VIII.7.6  Index inclusion: price impact of inelastic index demand */
  {
    const imp = (p, d, se) => { const dm = p.k * se * se * d; return dm / Math.max(p.r - dm, 1e-6); };
    W['index-effect'] = W.__line({
      title: 'Downward-sloping demand and the index inclusion effect', prefix: 'idx',
      sub: 'Permanent price change when index trackers buy a fraction of a stock’s float, for stocks with idiosyncratic volatility of 15, 30 and 45 percent; arbitrageurs must be paid to bear the risk of the shares they give up.',
      legend: [['σₑ = 15%', 'var(--series3)'], ['σₑ = 30%', 'var(--series1)'], ['σₑ = 45%', 'var(--series2)']],
      sliders: [{ id: 'idx-k', key: 'k', label: 'Arbitrage risk price κ', min: 0.05, max: 1.5, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'idx-r', key: 'r', label: 'Required return r₀', min: 0.04, max: 0.15, step: 0.005, value: 0.08, fmt: v => pct(v, 1) },
                { id: 'idx-d', key: 'd', label: 'Index demand d (float)', min: 0, max: 0.3, step: 0.005, value: 0.07, fmt: v => pct(v, 1) },
                { id: 'idx-m', key: 'm', label: 'Offsetting mid-cap demand', min: 0, max: 0.15, step: 0.005, value: 0, fmt: v => pct(v, 1) },
                { id: 'idx-a', key: 'a', label: 'Share anticipated', min: 0, max: 1, step: 0.05, value: 0, fmt: v => pct(v, 0) }],
      x: () => [0, 0.3], xl: 'Index demand (fraction of float)', yl: 'Price change', xf: v => pct(v, 0), yf: v => pct(v, 0),
      ylim: (p, ys) => [0, Math.min(1, Math.max(0.02, Math.max(...ys) * 1.05))],
      series: p => { const S = [0.15, 0.30, 0.45].map(() => []); for (let j = 0; j <= 120; j++) { const d = 0.3 * j / 120; [0.15, 0.30, 0.45].forEach((s, i) => S[i].push([d, Math.min(1, imp(p, d, s))])); }
        return [{ pts: S[0], color: 'var(--series3)', width: 1.5 }, { pts: S[2], color: 'var(--series2)', width: 2 }, { pts: S[1], color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.d, y: Math.min(1, imp(p, p.d, 0.30)), color: 'var(--series1)', label: '' }],
      readout: p => { const M = p.d > 0 ? imp(p, p.d, 0.30) / p.d : 0; return [['Permanent effect (σₑ 30%)', pct(imp(p, p.d, 0.30), 2)], ['Multiplier M', M.toFixed(2)], ['Announcement return', pct((1 - p.a) * M * Math.max(p.d - p.m, 0), 2), true]]; },
      tip: (p, x) => `index demand <b>${pct(x, 1)}</b><br>15%: ${pct(imp(p, x, 0.15), 2)} · 30%: ${pct(imp(p, x, 0.30), 2)} · 45%: ${pct(imp(p, x, 0.45), 2)}`
    });
  }


  /* @@I-1-1@@ */
  /* I.1.1  Marschak-Machina triangle: expected utility indifference lines and the Allais lotteries */
  {
    const u = (p, x) => { const W = p.w + x; return Math.abs(p.g - 1) < 1e-9 ? Math.log(W) : Math.pow(W, 1 - p.g) / (1 - p.g); };
    const slope = p => (u(p, 1) - u(p, 0)) / (u(p, 5) - u(p, 1));
    const L = { A: [0, 0], B: [0.01, 0.10], C: [0.89, 0], D: [0.90, 0.10] };
    const EU = (p, k) => { const [p0, p5] = L[k]; return p0 * u(p, 0) + (1 - p0 - p5) * u(p, 1) + p5 * u(p, 5); };
    W['mm-triangle'] = W.__line({
      title: 'Independence in the Marschak–Machina triangle', prefix: 'mmt',
      sub: 'Lotteries over outcomes of 0, 1 and 5 million dollars, plotted by the probability of 0 (horizontal) and of 5 million (vertical); expected utility indifference lines are parallel, and the Allais segments AB and CD are parallel too.',
      legend: [['Indifference lines', 'var(--series2)'], ['Allais segments', 'var(--series1)'], ['Triangle edge', 'var(--ink2)', '5 4']],
      sliders: [{ id: 'mmt-g', key: 'g', label: 'Relative risk aversion', min: 0, max: 4, step: 0.05, value: 1.5, fmt: v => v.toFixed(2) },
                { id: 'mmt-w', key: 'w', label: 'Background wealth ($m)', min: 0.01, max: 2, step: 0.01, value: 0.1, fmt: v => v.toFixed(2) }],
      x: () => [0, 1], xl: 'Probability of 0', yl: 'Probability of 5 million', xf: v => v.toFixed(1), yf: v => v.toFixed(1),
      ylim: () => [0, 1],
      series: p => { const s = slope(p), out = [{ pts: [[0, 1], [1, 0]], color: 'var(--ink2)', dash: '5 4', width: 1 }];
        for (let k = -12; k <= 12; k++) { const c = 0.08 * k, pts = []; for (let j = 0; j <= 200; j++) { const x = j / 200, y = c + s * x; if (y >= 0 && x + y <= 1) pts.push([x, y]); } if (pts.length > 1) out.push({ pts, color: 'var(--series2)', width: 1 }); }
        out.push({ pts: [L.A, L.B], color: 'var(--series1)', width: 3 }); out.push({ pts: [L.C, L.D], color: 'var(--series1)', width: 3 }); return out; },
      marks: () => Object.keys(L).map(k => ({ x: L[k][0], y: L[k][1], color: 'var(--series1)', label: k })),
      readout: p => [['Indifference slope', slope(p).toFixed(2)], ['Allais segment slope', '10.00'], ['A vs B', EU(p, 'A') > EU(p, 'B') ? 'A preferred' : 'B preferred', true], ['C vs D', EU(p, 'C') > EU(p, 'D') ? 'C preferred' : 'D preferred', true]],
      tip: (p, x) => `P($0) <b>${x.toFixed(2)}</b>`
    });
  }


  /* @@I-1-2@@ */
  /* I.1.2  Arrow-Pratt: exact versus approximate risk premia under CRRA */
  {
    const u = (g, x) => Math.abs(g - 1) < 1e-9 ? Math.log(x) : Math.pow(x, 1 - g) / (1 - g);
    const ui = (g, v) => Math.abs(g - 1) < 1e-9 ? Math.exp(v) : Math.pow((1 - g) * v, 1 / (1 - g));
    const ex = (g, s) => 1 - ui(g, 0.5 * u(g, 1 + s) + 0.5 * u(g, 1 - s));
    const ap = (g, s) => 0.5 * g * s * s;
    W['risk-premium'] = W.__line({
      title: 'Risk premia: exact and Arrow–Pratt', prefix: 'rpm',
      sub: 'Premium, as a share of wealth, that an investor with constant relative risk aversion would pay to avoid a 50-50 gamble that adds or subtracts the given fraction of wealth.',
      legend: [['Exact premium', 'var(--series1)'], ['Arrow–Pratt approximation', 'var(--series2)', '5 4']],
      sliders: [{ id: 'rpm-g', key: 'g', label: 'Relative risk aversion', min: 0.5, max: 20, step: 0.5, value: 5, fmt: v => v.toFixed(1) },
                { id: 'rpm-s', key: 's', label: 'Gamble size (share of wealth)', min: 0.01, max: 0.9, step: 0.01, value: 0.2, fmt: v => pct(v, 0) },
                { id: 'rpm-mu', key: 'mu', label: 'Equity premium', min: 0.01, max: 0.1, step: 0.005, value: 0.06, fmt: v => pct(v, 1) },
                { id: 'rpm-sig', key: 'sig', label: 'Equity volatility', min: 0.05, max: 0.4, step: 0.01, value: 0.18, fmt: v => pct(v, 0) }],
      x: () => [0, 0.9], xl: 'Gamble size (share of wealth)', yl: 'Premium (share of wealth)', xf: v => pct(v, 0), yf: v => pct(v, 0),
      ylim: (p, ys) => [0, Math.min(1, Math.max(...ys) * 1.05)],
      series: p => { const a = [], b = []; for (let j = 1; j <= 180; j++) { const s = 0.9 * j / 180; a.push([s, ex(p.g, s)]); const v = ap(p.g, s); if (v <= 1) b.push([s, v]); }
        return [{ pts: b, color: 'var(--series2)', dash: '5 4', width: 1.5 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.s, y: ex(p.g, p.s), color: 'var(--series1)', label: '' }],
      readout: p => [['Exact premium', pct(ex(p.g, p.s), 2)], ['Approximation', pct(ap(p.g, p.s), 2)], ['Risky share μ/(Rσ²)', pct(p.mu / (p.g * p.sig * p.sig), 1), true]],
      tip: (p, x) => `gamble <b>${pct(x, 0)}</b><br>exact ${pct(ex(p.g, x), 2)} · approx ${pct(ap(p.g, x), 2)}`
    });
  }


  /* @@I-1-3@@ */
  /* I.1.3  Second-order stochastic dominance: integrated distribution functions */
  {
    const N = W.__normal, mu = 0.06, sA = 0.15, q = 0.02;
    const iN = (t, m, s) => { const z = (t - m) / s; return (t - m) * N.Phi(z) + s * N.phi(z); };
    const gD = p => (mu + q * p.L) / (1 - q);
    const iD = (p, t) => q * Math.max(t + p.L, 0) + (1 - q) * Math.max(t - gD(p), 0);
    const alt = (p, t) => p.k < 0.5 ? iN(t, mu, Math.sqrt(sA * sA + p.e * p.e)) : iD(p, t);
    const sdAlt = p => p.k < 0.5 ? Math.sqrt(sA * sA + p.e * p.e) : Math.sqrt((1 - q) * gD(p) * gD(p) + q * p.L * p.L - mu * mu);
    const dom = (p, sign) => { for (let j = 0; j <= 600; j++) { const t = -1.2 + 2.4 * j / 600, d = iN(t, mu, sA) - alt(p, t); if (sign * d > 1e-9) return false; } return true; };
    const ceA = g => { let v = 0, w = 0; for (let j = -400; j <= 400; j++) { const z = j / 80, r = Math.max(mu + sA * z, -0.99), d = Math.exp(-z * z / 2); v += d * (Math.abs(g - 1) < 1e-9 ? Math.log(1 + r) : Math.pow(1 + r, 1 - g) / (1 - g)); w += d; } v /= w; return (Math.abs(g - 1) < 1e-9 ? Math.exp(v) : Math.pow((1 - g) * v, 1 / (1 - g))) - 1; };
    const ceD = (p, g) => { const U = x => Math.abs(g - 1) < 1e-9 ? Math.log(x) : Math.pow(x, 1 - g) / (1 - g), v = (1 - q) * U(1 + gD(p)) + q * U(Math.max(1 - p.L, 1e-6)); return (Math.abs(g - 1) < 1e-9 ? Math.exp(v) : Math.pow((1 - g) * v, 1 / (1 - g))) - 1; };
    W['dominance'] = W.__line({
      title: 'Second-order dominance and integrated distributions', prefix: 'sdm',
      sub: 'Integrated cumulative distribution of a normal return A (mean 6%, volatility 15%) and of an alternative with the same mean: a mean-preserving spread, or a prospect with a 2% chance of a large loss. A dominates at second order when its curve is never above.',
      legend: [['A (normal)', 'var(--series1)'], ['Alternative', 'var(--series2)']],
      sliders: [{ id: 'sdm-k', key: 'k', label: 'Alternative: spread (0) or crash (1)', min: 0, max: 1, step: 1, value: 1, fmt: v => v < 0.5 ? 'spread' : 'crash' },
                { id: 'sdm-e', key: 'e', label: 'Added noise (spread)', min: 0.01, max: 0.3, step: 0.01, value: 0.1, fmt: v => pct(v, 0) },
                { id: 'sdm-L', key: 'L', label: 'Crash loss (2% probability)', min: 0.1, max: 0.99, step: 0.01, value: 0.92, fmt: v => pct(v, 0) },
                { id: 'sdm-g', key: 'g', label: 'Relative risk aversion', min: 0.5, max: 6, step: 0.5, value: 1, fmt: v => v.toFixed(1) }],
      x: () => [-1, 0.6], xl: 'Return threshold t', yl: 'Integrated CDF', xf: v => pct(v, 0), yf: v => v.toFixed(2),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.05],
      series: p => { const a = [], b = []; for (let j = 0; j <= 320; j++) { const t = -1 + 1.6 * j / 320; a.push([t, iN(t, mu, sA)]); b.push([t, alt(p, t)]); }
        return [{ pts: b, color: 'var(--series2)', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const cA = ceA(p.g), cB = p.k < 0.5 ? null : ceD(p, p.g), mv = s => mu - s * s;
        return [['Std. dev. A / alt.', pct(sA, 1) + ' / ' + pct(sdAlt(p), 1)], ['A dominates alt.', dom(p, 1) ? 'yes' : 'no', true], ['Alt. dominates A', dom(p, -1) ? 'yes' : 'no'], ['CRRA CE, A / alt.', pct(cA, 2) + (cB === null ? '' : ' / ' + pct(cB, 2))], ['Mean-var. CE, A / alt.', pct(mv(sA), 2) + ' / ' + pct(mv(sdAlt(p)), 2)]]; },
      tip: (p, x) => `t = <b>${pct(x, 0)}</b><br>A ${iN(x, mu, sA).toFixed(4)} · alt. ${alt(p, x).toFixed(4)}`
    });
  }


  /* @@I-1-4@@ */
  /* I.1.4  Exact CRRA versus mean-variance certainty equivalents */
  {
    const rf = 0.02, ER = 1.08, SD = 0.18, Z = [], P0 = [];
    for (let j = -240; j <= 240; j++) { const z = j / 40; Z.push(z); P0.push(Math.exp(-z * z / 2)); }
    const s0 = P0.reduce((a, b) => a + b, 0); for (let j = 0; j < P0.length; j++) P0[j] /= s0;
    const dist = p => { const q = p.q, J = p.J, m1 = 1 + q * J, m2 = 1 - q + q * (1 + J) * (1 + J);
      const b = Math.sqrt(Math.log((SD * SD + ER * ER) / (ER * ER) * m1 * m1 / m2)), a = Math.log(ER / m1) - b * b / 2, R = [], P = [];
      for (let j = 0; j < Z.length; j++) { const x = Math.exp(a + b * Z[j]); R.push(x); P.push((1 - q) * P0[j]); R.push(x * (1 + J)); P.push(q * P0[j]); }
      return { R, P }; };
    const ce = (d, w, g) => { let v = 0; for (let j = 0; j < d.R.length; j++) { const W = 1 + rf + w * (d.R[j] - 1 - rf); v += d.P[j] * (Math.abs(g - 1) < 1e-9 ? Math.log(W) : Math.pow(W, 1 - g)); }
      return (Math.abs(g - 1) < 1e-9 ? Math.exp(v) : Math.pow(v, 1 / (1 - g))) - 1; };
    const ceMV = (w, g) => rf + w * (ER - 1 - rf) - g / 2 * w * w * SD * SD;
    const skew = d => { let m = 0, v = 0, s = 0; for (let j = 0; j < d.R.length; j++) m += d.P[j] * d.R[j];
      for (let j = 0; j < d.R.length; j++) { const e = d.R[j] - m; v += d.P[j] * e * e; s += d.P[j] * e * e * e; } return s / Math.pow(v, 1.5); };
    const opt = (d, g) => { let lo = 0, hi = 1.5; for (let k = 0; k < 60; k++) { const a = lo + (hi - lo) / 3, b = hi - (hi - lo) / 3; if (ce(d, a, g) < ce(d, b, g)) lo = a; else hi = b; } return (lo + hi) / 2; };
    W['mv-exact'] = W.__line({
      title: 'How good is the mean–variance rule?', prefix: 'mvx',
      sub: 'Certainty-equivalent return of a CRRA investor against the weight in a stock with mean gross return 1.08 and volatility 18%, exactly and under the mean–variance approximation. A rare crash (negative jump) or windfall (positive jump) changes skewness while the mean and volatility stay fixed.',
      legend: [['Exact CRRA', 'var(--series1)'], ['Mean–variance approximation', 'var(--series2)']],
      sliders: [{ id: 'mvx-J', key: 'J', label: 'Jump size', min: -0.6, max: 0.6, step: 0.05, value: 0.6, fmt: v => (v > 0 ? '+' : '') + pct(v, 0) },
                { id: 'mvx-q', key: 'q', label: 'Jump probability', min: 0, max: 0.05, step: 0.005, value: 0.04, fmt: v => pct(v, 1) },
                { id: 'mvx-g', key: 'g', label: 'Relative risk aversion γ', min: 1, max: 10, step: 0.5, value: 3, fmt: v => v.toFixed(1) }],
      x: () => [0, 1.5], xl: 'Weight in the stock', yl: 'Certainty-equivalent return', xf: v => pct(v, 0), yf: v => pct(v, 1),
      ylim: (p, ys) => [Math.min(...ys) - 0.002, Math.max(...ys) + 0.002],
      series: p => { const d = dist(p), a = [], b = []; for (let j = 0; j <= 150; j++) { const w = 1.5 * j / 150; a.push([w, ce(d, w, p.g)]); b.push([w, ceMV(w, p.g)]); }
        return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const d = dist(p), wx = opt(d, p.g), wm = Math.min((ER - 1 - rf) / (p.g * SD * SD), 1.5);
        return [{ x: wx, y: ce(d, wx, p.g), color: 'var(--series1)', label: 'exact optimum' }, { x: wm, y: ce(d, wm, p.g), color: 'var(--series2)', label: 'mean–variance weight' }]; },
      readout: p => { const d = dist(p), wx = opt(d, p.g), wm = (ER - 1 - rf) / (p.g * SD * SD);
        return [['Skewness', skew(d).toFixed(2)], ['Exact optimal weight', pct(wx, 1)], ['Mean–variance weight', pct(wm, 1)], ['Certainty-equivalent loss', (1e4 * (ce(d, wx, p.g) - ce(d, Math.min(wm, 1.5), p.g))).toFixed(1) + ' bp', true]]; },
      tip: (p, x) => { const d = dist(p); return `weight <b>${pct(x, 0)}</b><br>exact ${pct(ce(d, x, p.g), 2)} · mean–variance ${pct(ceMV(x, p.g), 2)}`; }
    });
  }


  /* @@I-2-1@@ */
  /* I.2.1  Epstein-Zin: separating the risk-free rate from the premium */
  {
    const beta = Math.pow(0.998, 12), mu = 0.018;
    const rf = (p, psi) => -Math.log(beta) + mu / psi - (p.g * (1 + 1 / psi) - 1 / psi) * p.s * p.s / 2;
    const tp1 = p => 1 - Math.exp(-beta * beta * (p.g - 1) * p.s * p.s / (2 * (1 - beta * beta)));
    W['ez-separation'] = W.__line({
      title: 'Separating risk aversion from intertemporal substitution', prefix: 'ezs',
      sub: 'Risk-free rate and consumption-claim premium against the elasticity of intertemporal substitution, with i.i.d. consumption growth (mean 1.8%) and time discount factor 0.976. The dot marks expected utility, where the elasticity equals 1/γ.',
      legend: [['Risk-free rate', 'var(--series1)'], ['Consumption-claim premium', 'var(--series2)']],
      sliders: [{ id: 'ezs-g', key: 'g', label: 'Relative risk aversion γ', min: 1, max: 15, step: 0.5, value: 10, fmt: v => v.toFixed(1) },
                { id: 'ezs-p', key: 'p', label: 'Elasticity of substitution ψ', min: 0.05, max: 2.5, step: 0.05, value: 1.5, fmt: v => v.toFixed(2) },
                { id: 'ezs-s', key: 's', label: 'Consumption volatility', min: 0.01, max: 0.06, step: 0.001, value: 0.029, fmt: v => pct(v, 1) }],
      x: () => [0.05, 2.5], xl: 'Elasticity of intertemporal substitution ψ', yl: 'Annual rate', xf: v => v.toFixed(1), yf: v => pct(v, 0),
      ylim: (p, ys) => [Math.min(0, ...ys), Math.min(Math.max(...ys), 0.3)],
      series: p => { const a = [], b = []; for (let j = 0; j <= 245; j++) { const psi = 0.05 + j / 100; a.push([psi, rf(p, psi)]); b.push([psi, p.g * p.s * p.s]); }
        return [{ pts: b, color: 'var(--series2)', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const out = [{ x: p.p, y: rf(p, p.p), color: 'var(--series1)', label: 'chosen ψ' }]; const e = 1 / p.g; if (e >= 0.05) out.push({ x: e, y: Math.min(rf(p, e), 0.3), color: 'var(--text-secondary)', label: 'expected utility' }); return out; },
      readout: p => [['Risk-free rate', pct(rf(p, p.p), 2), true], ['Consumption-claim premium', pct(p.g * p.s * p.s, 2)], ['Expected-utility risk-free rate (ψ = 1/γ)', pct(rf(p, 1 / p.g), 2)],
        ['Resolution preference', p.g > 1 / p.p + 1e-9 ? 'early' : (p.g < 1 / p.p - 1e-9 ? 'late' : 'indifferent')], ['Timing premium with ψ = 1', pct(tp1(p), 1)]],
      tip: (p, x) => `ψ = <b>${x.toFixed(2)}</b><br>risk-free ${pct(rf(p, x), 2)} · premium ${pct(p.g * p.s * p.s, 2)}`
    });
  }

  /* @@I-2-2@@ */
  /* I.2.2  Habit and durability: Sharpe ratio versus interest-rate volatility */
  {
    const beta = 0.976, mu = 0.018, sig = 0.029, Z = [], P = [];
    for (let j = -48; j <= 48; j++) { const z = j / 8; Z.push(z); P.push(Math.exp(-z * z / 2)); }
    const sp = P.reduce((a, b) => a + b, 0); for (let j = 0; j < P.length; j++) P[j] /= sp;
    const model = p => { const a = p.a, g = p.g, s = x => 1 + a * Math.exp(-x);
      let K = 0, ok = true; for (let j = 0; j < Z.length; j++) { const x = mu + sig * Z[j], v = s(x); if (v <= 0) ok = false; K += P[j] * Math.exp(-g * x) * Math.pow(Math.max(v, 1e-6), -g); }
      const q = x => Math.pow(Math.max(s(x), 1e-6), -g) + (p.k > 0.5 ? beta * a * K : 0);
      for (let j = 0; j < Z.length; j++) if (q(mu + sig * Z[j]) <= 0) ok = false;
      let E1 = 0, E2 = 0; for (let j = 0; j < Z.length; j++) { const x = mu + sig * Z[j], m = beta * Math.exp(-g * x) * q(x); E1 += P[j] * m; E2 += P[j] * m * m; }
      const rf = x => -Math.log(E1 / q(x)), SR = Math.sqrt(Math.max(E2 - E1 * E1, 0)) / E1;
      let mr = 0, vr = 0; for (let j = 0; j < Z.length; j++) mr += P[j] * rf(mu + sig * Z[j]);
      for (let j = 0; j < Z.length; j++) vr += P[j] * Math.pow(rf(mu + sig * Z[j]) - mr, 2);
      return { ok, rf, SR, mr, sd: Math.sqrt(vr), sbar: s(mu) }; };
    const crra = p => -Math.log(beta) + p.g * mu - p.g * p.g * sig * sig / 2;
    W['habit-sdf'] = W.__line({
      title: 'Habit, durability and the risk-free rate', prefix: 'hab',
      sub: 'Risk-free rate against this year’s consumption growth when services are Cₜ + a·Cₜ₋₁: a < 0 is a habit, a > 0 durability. I.i.d. growth with mean 1.8% and volatility 2.9%; time discount factor 0.976.',
      legend: [['Habit or durability model', 'var(--series1)'], ['Power utility', 'var(--series2)']],
      sliders: [{ id: 'hab-a', key: 'a', label: 'Weight a on last year’s consumption', min: -0.85, max: 0.6, step: 0.05, value: -0.8, fmt: v => v.toFixed(2) },
                { id: 'hab-k', key: 'k', label: 'External (0) or internal (1)', min: 0, max: 1, step: 1, value: 0, fmt: v => v < 0.5 ? 'external' : 'internal' },
                { id: 'hab-g', key: 'g', label: 'Curvature γ', min: 1, max: 6, step: 0.5, value: 2, fmt: v => v.toFixed(1) }],
      x: () => [-0.04, 0.08], xl: 'Consumption growth this year', yl: 'Risk-free rate next year', xf: v => pct(v, 0), yf: v => pct(v, 0),
      ylim: (p, ys) => [Math.max(Math.min(...ys), -0.6), Math.min(Math.max(...ys), 0.6)],
      series: p => { const m = model(p), a = [], b = []; for (let j = 0; j <= 160; j++) { const x = -0.04 + 0.12 * j / 160; b.push([x, crra(p)]); if (m.ok) a.push([x, Math.max(Math.min(m.rf(x), 0.6), -0.6)]); }
        return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const m = model(p); return m.ok ? [{ x: mu, y: m.rf(mu), color: 'var(--series1)', label: 'mean growth' }] : []; },
      readout: p => { const m = model(p); if (!m.ok) return [['Model', 'marginal utility turns negative', true]];
        return [['Maximal Sharpe ratio', m.SR.toFixed(3), true], ['Power-utility Sharpe ratio', (Math.sqrt(Math.exp(p.g * p.g * sig * sig) - 1)).toFixed(3)], ['Mean risk-free rate', pct(m.mr, 2)], ['Risk-free volatility', pct(m.sd, 1)], ['Curvature at steady state', (p.g / m.sbar).toFixed(1)]]; },
      tip: (p, x) => { const m = model(p); return `growth <b>${pct(x, 1)}</b><br>` + (m.ok ? `risk-free ${pct(m.rf(x), 2)}` : 'marginal utility negative'); }
    });
  }


  /* @@I-2-3@@ */
  /* I.2.3  Maxmin and robust portfolios versus years of data */
  {
    const m = 0.06, s = 0.18, N = W.__normal;
    const inv = p => { let lo = -10, hi = 10; for (let k = 0; k < 80; k++) { const mid = (lo + hi) / 2; if (N.Phi(mid) < p) lo = mid; else hi = mid; } return (lo + hi) / 2; };
    const wEU = p => m / (p.g * s * s);
    const wMM = (p, T) => { const k = inv(0.5 + p.c / 2), lo = m - k * s / Math.sqrt(T); return Math.max(lo, 0) / (p.g * s * s); };
    const rob = (p, T) => { const d = -2 * s * inv(p.d) / Math.sqrt(T); if (d >= m) return { w: 0, ra: Infinity, d }; const x = p.g * d / (m - d); return { w: (m - d) / (p.g * s * s), ra: p.g + x, d }; };
    W['ambiguity-portfolio'] = W.__line({
      title: 'Ambiguity, robustness and the amount of data', prefix: 'amb',
      sub: 'Stock weight against years of data used to estimate a 6% premium with 18% volatility. Maxmin: worst premium in a confidence interval. Robust: worst mean distortion penalized by relative entropy, calibrated to a detection-error probability.',
      legend: [['Expected utility', 'var(--series3)'], ['Maxmin', 'var(--series1)'], ['Robust', 'var(--series2)']],
      sliders: [{ id: 'amb-g', key: 'g', label: 'Risk aversion γ', min: 1, max: 8, step: 0.5, value: 3, fmt: v => v.toFixed(1) },
                { id: 'amb-c', key: 'c', label: 'Maxmin confidence level', min: 0.5, max: 0.99, step: 0.01, value: 0.95, fmt: v => pct(v, 0) },
                { id: 'amb-d', key: 'd', label: 'Detection-error probability', min: 0.05, max: 0.45, step: 0.01, value: 0.2, fmt: v => v.toFixed(2) },
                { id: 'amb-T', key: 'T', label: 'Years of data (readout)', min: 5, max: 150, step: 1, value: 50, fmt: v => v.toFixed(0) }],
      x: () => [5, 150], xl: 'Years of data', yl: 'Weight in stocks', xf: v => v.toFixed(0), yf: v => pct(v, 0),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.05],
      series: p => { const a = [], b = [], c = []; for (let j = 0; j <= 145; j++) { const T = 5 + j; a.push([T, wMM(p, T)]); b.push([T, rob(p, T).w]); c.push([T, wEU(p)]); }
        return [{ pts: c, color: 'var(--series3)', width: 2, dash: '5 4' }, { pts: b, color: 'var(--series2)', width: 2.5 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.T, y: wMM(p, p.T), color: 'var(--series1)' }, { x: p.T, y: rob(p, p.T).w, color: 'var(--series2)' }],
      readout: p => { const r = rob(p, p.T), lo = m - inv(0.5 + p.c / 2) * s / Math.sqrt(p.T);
        return [['Expected-utility weight', pct(wEU(p), 1)], ['Maxmin weight', pct(wMM(p, p.T), 1), true], ['Lowest premium in set', pct(lo, 2)], ['Robust weight', pct(r.w, 1), true], ['Effective risk aversion', isFinite(r.ra) ? r.ra.toFixed(1) : 'no solution'], ['Worst-case mean shift', pct(-Math.min(r.d, m), 2)]]; },
      tip: (p, x) => `<b>${x.toFixed(0)} years</b><br>maxmin ${pct(wMM(p, x), 1)} · robust ${pct(rob(p, x).w, 1)}`
    });
  }

  /* @@I-2-4@@ */
  /* I.2.4  Myopic loss aversion: CPT value of stocks and bonds by evaluation period */
  {
    const N = W.__normal, NG = 500;
    const wf = (p, d) => Math.pow(p, d) / Math.pow(Math.pow(p, d) + Math.pow(1 - p, d), 1 / d);
    const cpt = (p, mu, sig, n) => { const m = mu * n / 12, s = sig * Math.sqrt(n / 12), a = p.a, dp = p.k > 0.5 ? 0.61 : 1, dm = p.k > 0.5 ? 0.69 : 1;
      let G = 0, L = 0; for (let j = 0; j < NG; j++) { const u = (j + 0.5) / NG, y = 3 * u * u, dy = 6 * u / NG, mv = a * Math.pow(y, a - 1) * dy;
        G += wf(1 - N.Phi((Math.log1p(y) - m) / s), dp) * mv; if (y < 1) L += wf(N.Phi((Math.log1p(-y) - m) / s), dm) * mv; }
      return G - p.l * L; };
    const bonds = [0.049, 0.05];
    const diff = (p, n) => cpt(p, p.m, 0.19, n) - cpt(p, bonds[0], bonds[1], n);
    const star = p => { let lo = 0.5, hi = 60; if (diff(p, lo) > 0) return 'below 0.5 months'; if (diff(p, hi) < 0) return 'above 60 months';
      for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (diff(p, mid) < 0) lo = mid; else hi = mid; } return ((lo + hi) / 2).toFixed(1) + ' months'; };
    W['myopic-loss'] = W.__line({
      title: 'Myopic loss aversion', prefix: 'mla',
      sub: 'Cumulative prospect theory value of stock and bond returns over the evaluation period. Bonds: log mean 4.9%, volatility 5%. Stocks: volatility 19%, mean set below. Defaults are the Tversky–Kahneman (1992) estimates.',
      legend: [['Stocks', 'var(--series1)'], ['Bonds', 'var(--series2)']],
      sliders: [{ id: 'mla-l', key: 'l', label: 'Loss aversion λ', min: 1, max: 3, step: 0.05, value: 2.25, fmt: v => v.toFixed(2) },
                { id: 'mla-a', key: 'a', label: 'Curvature α', min: 0.5, max: 1, step: 0.01, value: 0.88, fmt: v => v.toFixed(2) },
                { id: 'mla-k', key: 'k', label: 'Probability weighting off (0) / on (1)', min: 0, max: 1, step: 1, value: 1, fmt: v => v < 0.5 ? 'off' : 'on' },
                { id: 'mla-m', key: 'm', label: 'Stock log mean return', min: 0.05, max: 0.15, step: 0.002, value: 0.096, fmt: v => pct(v, 1) }],
      x: () => [1, 36], xl: 'Evaluation period (months)', yl: 'Prospect theory value', xf: v => v.toFixed(0), yf: v => v.toFixed(2),
      ylim: (p, ys) => [Math.min(...ys) - 0.005, Math.max(...ys) + 0.005],
      series: p => { const a = [], b = []; for (let j = 0; j <= 70; j++) { const n = 1 + 35 * j / 70; a.push([n, cpt(p, p.m, 0.19, n)]); b.push([n, cpt(p, bonds[0], bonds[1], n)]); }
        return [{ pts: b, color: 'var(--series2)', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => [['Indifference period', star(p), true], ['1 month: stocks / bonds', cpt(p, p.m, 0.19, 1).toFixed(4) + ' / ' + cpt(p, bonds[0], bonds[1], 1).toFixed(4)], ['12 months: stocks / bonds', cpt(p, p.m, 0.19, 12).toFixed(4) + ' / ' + cpt(p, bonds[0], bonds[1], 12).toFixed(4)]],
      tip: (p, x) => `<b>${x.toFixed(1)} months</b><br>stocks ${cpt(p, p.m, 0.19, x).toFixed(4)} · bonds ${cpt(p, bonds[0], bonds[1], x).toFixed(4)}`
    });
  }

  /* @@I-3-1@@ */
  /* I.3.1  Two-asset frontier and capital market line */
  {
    const stats = p => { const ms = p.ms, ss = p.ss, mb = p.mb, sb = p.sb, r = p.r, cv = r * ss * sb;
      const port = w => [Math.sqrt(w * w * ss * ss + (1 - w) * (1 - w) * sb * sb + 2 * w * (1 - w) * cv), w * ms + (1 - w) * mb];
      const wg = (sb * sb - cv) / (ss * ss + sb * sb - 2 * cv);
      const es = ms - p.rf, eb = mb - p.rf, det = ss * ss * sb * sb - cv * cv;
      const xs = (sb * sb * es - cv * eb) / det, xb = (ss * ss * eb - cv * es) / det, wt = xs / (xs + xb);
      const t = port(wt), sr = (t[1] - p.rf) / t[0];
      return { port, wg, wt, t, sr, g: port(wg) }; };
    W['efficient-frontier'] = W.__line({
      title: 'The efficient frontier and the capital market line', prefix: 'eff',
      sub: 'Portfolios of stocks and bonds (stock weight from −50% to 150%) and the capital market line from the riskless rate through the tangency portfolio. Unlabeled dots: bonds (black) and the minimum-variance portfolio (blue).',
      legend: [['Risky frontier', 'var(--series1)'], ['Capital market line', 'var(--series2)']],
      sliders: [{ id: 'eff-ms', key: 'ms', label: 'Stock expected return', min: 0.03, max: 0.12, step: 0.005, value: 0.07, fmt: v => pct(v, 1) },
                { id: 'eff-ss', key: 'ss', label: 'Stock volatility', min: 0.08, max: 0.3, step: 0.01, value: 0.16, fmt: v => pct(v, 0) },
                { id: 'eff-mb', key: 'mb', label: 'Bond expected return', min: 0.01, max: 0.06, step: 0.0025, value: 0.03, fmt: v => pct(v, 2) },
                { id: 'eff-sb', key: 'sb', label: 'Bond volatility', min: 0.02, max: 0.15, step: 0.005, value: 0.05, fmt: v => pct(v, 1) },
                { id: 'eff-r', key: 'r', label: 'Correlation', min: -0.8, max: 0.9, step: 0.05, value: -0.1, fmt: v => v.toFixed(2) },
                { id: 'eff-rf', key: 'rf', label: 'Riskless rate', min: 0, max: 0.04, step: 0.0025, value: 0.02, fmt: v => pct(v, 2) }],
      x: () => [0, 0.3], xl: 'Volatility', yl: 'Expected return', xf: v => pct(v, 0), yf: v => pct(v, 0),
      ylim: (p, ys) => [0, Math.min(Math.max(...ys), 0.16)],
      series: p => { const s = stats(p), a = [], b = []; for (let j = 0; j <= 200; j++) { const w = -0.5 + 2 * j / 200, q = s.port(w); if (q[0] <= 0.3) a.push(q); }
        if (s.sr > 0) for (let j = 0; j <= 60; j++) { const v = 0.3 * j / 60; b.push([v, p.rf + s.sr * v]); }
        return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const s = stats(p); const out = [{ x: p.ss, y: p.ms, color: 'var(--text-secondary)', label: 'stocks' }, { x: p.sb, y: p.mb, color: 'var(--text-secondary)' }, { x: s.g[0], y: s.g[1], color: 'var(--series1)' }];
        if (s.sr > 0 && s.t[0] <= 0.3) out.push({ x: s.t[0], y: s.t[1], color: 'var(--series2)', label: 'tangency' }); return out; },
      readout: p => { const s = stats(p); return [['Minimum-variance stock weight', pct(s.wg, 1)], ['Minimum volatility', pct(s.g[0], 2)], ['Tangency stock weight', pct(s.wt, 1), true],
        ['Maximal Sharpe ratio', s.sr.toFixed(3), true], ['Stock / bond Sharpe ratios', ((p.ms - p.rf) / p.ss).toFixed(3) + ' / ' + ((p.mb - p.rf) / p.sb).toFixed(3)]]; },
      tip: (p, x) => { const s = stats(p); return `volatility <b>${pct(x, 1)}</b><br>capital market line ${pct(p.rf + s.sr * x, 2)}`; }
    });
  }

  /* @@I-3-2@@ */
  /* I.3.2  Separation: CARA versus CRRA holdings of a skewed and a normal asset */
  {
    const Z = [-3.7504397, -2.3667594, -1.1544054, 0, 1.1544054, 2.3667594, 3.7504397], WZ = [0.000548268858, 0.0307571240, 0.240123178, 0.457142857, 0.240123178, 0.0307571240, 0.000548268858];
    const Rf = 1.02, m2 = 0.0275;
    const states = p => { const L = (m2 - p.q * p.J) / (1 - p.q), S = []; for (let i = 0; i < 7; i++) { S.push([0.04 + 0.15 * Z[i], p.J, WZ[i] * p.q]); S.push([0.04 + 0.15 * Z[i], L, WZ[i] * (1 - p.q)]); } return S; };
    const solve = (S, du, d2u) => { let t = [0.1, 0.1];
      for (let it = 0; it < 80; it++) { let g0 = 0, g1 = 0, h00 = 0, h01 = 0, h11 = 0;
        for (const s of S) { const Wt = Rf + t[0] * s[0] + t[1] * s[1], a = du(Wt) * s[2], b = d2u(Wt) * s[2]; g0 += a * s[0]; g1 += a * s[1]; h00 += b * s[0] * s[0]; h01 += b * s[0] * s[1]; h11 += b * s[1] * s[1]; }
        const det = h00 * h11 - h01 * h01; if (!isFinite(det) || det === 0) break;
        let d0 = -(h11 * g0 - h01 * g1) / det, d1 = -(h00 * g1 - h01 * g0) / det, step = 1;
        while (step > 1e-6 && S.some(s => Rf + (t[0] + step * d0) * s[0] + (t[1] + step * d1) * s[1] <= 1e-9)) step /= 2;
        t = [t[0] + step * d0, t[1] + step * d1]; if (Math.abs(d0) + Math.abs(d1) < 1e-12) break; }
      return t; };
    const crra = (S, g) => solve(S, W => Math.pow(W, -g), W => -g * Math.pow(W, -g - 1));
    const cara = (S, a) => solve(S, W => Math.exp(-a * W), W => -a * Math.exp(-a * W));
    const ratio = t => t[1] / t[0];
    const mom = p => { const L = (m2 - p.q * p.J) / (1 - p.q), v = p.q * (p.J - m2) ** 2 + (1 - p.q) * (L - m2) ** 2, s3 = p.q * (p.J - m2) ** 3 + (1 - p.q) * (L - m2) ** 3; return { v, sk: s3 / Math.pow(v, 1.5) }; };
    W['separation'] = W.__line({
      title: 'When does a common risky fund exist?', prefix: 'sep',
      sub: 'Ratio of holdings of a lottery-like asset (mean excess return 2.75%) to a normal asset (mean 4%, volatility 15%), independent of each other, against risk aversion. A flat line means two-fund separation holds.',
      legend: [['CRRA (relative risk aversion on the axis)', 'var(--series1)'], ['CARA (any absolute risk aversion)', 'var(--series2)'], ['Mean–variance', 'var(--series3)']],
      sliders: [{ id: 'sep-J', key: 'J', label: 'Lottery payoff', min: 0.15, max: 1.0, step: 0.05, value: 0.5, fmt: v => pct(v, 0) },
                { id: 'sep-q', key: 'q', label: 'Lottery probability', min: 0.04, max: 0.4, step: 0.02, value: 0.1, fmt: v => pct(v, 0) }],
      x: () => [1, 15], xl: 'Relative risk aversion γ', yl: 'Holdings ratio, lottery / normal', xf: v => v.toFixed(0), yf: v => v.toFixed(2),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.08],
      series: p => { const S = states(p), a = [], b = [], c = [], rc = ratio(cara(S, 5)), mv = (m2 / mom(p).v) / (0.04 / 0.0225);
        for (let j = 0; j <= 28; j++) { const g = 1 + j / 2; a.push([g, ratio(crra(S, g))]); b.push([g, rc]); c.push([g, mv]); }
        return [{ pts: c, color: 'var(--series3)', width: 2, dash: '5 4' }, { pts: b, color: 'var(--series2)', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const S = states(p), m = mom(p);
        return [['Lottery skewness', m.sk.toFixed(2)], ['CRRA, γ = 1, 3, 10', [1, 3, 10].map(g => ratio(crra(S, g)).toFixed(3)).join(' / '), true], ['CARA ratio', ratio(cara(S, 5)).toFixed(3), true], ['Mean–variance', ((m2 / m.v) / (0.04 / 0.0225)).toFixed(3)]]; },
      tip: (p, x) => `γ = <b>${x.toFixed(1)}</b><br>CRRA ratio ${ratio(crra(states(p), x)).toFixed(3)}`
    });
  }

  /* @@I-3-3@@ */
  /* I.3.3  Out-of-sample certainty equivalent of the plug-in rule (Kan-Zhou) */
  {
    const ce = (p, T) => { const s2 = p.sr * p.sr / 12, n = p.n; return { plug: 12 * (s2 - n / T) / (2 * p.g), scaled: 12 * s2 * s2 / (2 * p.g * (s2 + n / T)), opt: 12 * s2 / (2 * p.g) }; };
    W['estimation-error'] = W.__line({
      title: 'The cost of estimating expected returns', prefix: 'est',
      sub: 'Expected annualized certainty equivalent of the plug-in mean–variance rule with a known covariance matrix, of the optimally scaled rule, and of the true optimum, against years of monthly data.',
      legend: [['True optimum', 'var(--series3)'], ['Optimally scaled plug-in', 'var(--series2)'], ['Plug-in', 'var(--series1)']],
      sliders: [{ id: 'est-n', key: 'n', label: 'Number of assets N', min: 2, max: 50, step: 1, value: 10, fmt: v => v.toFixed(0) },
                { id: 'est-sr', key: 'sr', label: 'Maximal Sharpe ratio (annual)', min: 0.2, max: 1.5, step: 0.01, value: 0.38, fmt: v => v.toFixed(2) },
                { id: 'est-g', key: 'g', label: 'Risk aversion γ', min: 1, max: 10, step: 0.5, value: 3, fmt: v => v.toFixed(1) },
                { id: 'est-T', key: 'T', label: 'Years of data (readout)', min: 1, max: 200, step: 1, value: 10, fmt: v => v.toFixed(0) }],
      x: () => [1, 200], xl: 'Years of monthly data', yl: 'Certainty equivalent (annual)', xf: v => v.toFixed(0), yf: v => pct(v, 1),
      ylim: (p, ys) => { const top = ce(p, 1e9).opt; return [Math.max(Math.min(...ys), -2 * top - 0.02), top * 1.15]; },
      series: p => { const a = [], b = [], c = []; for (let j = 0; j <= 199; j++) { const Y = 1 + j, r = ce(p, 12 * Y); a.push([Y, r.plug]); b.push([Y, r.scaled]); c.push([Y, r.opt]); }
        return [{ pts: c, color: 'var(--series3)', width: 2, dash: '5 4' }, { pts: b, color: 'var(--series2)', width: 2.5 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const r = ce(p, 12 * p.T); return [{ x: p.T, y: r.plug, color: 'var(--series1)' }, { x: p.T, y: r.scaled, color: 'var(--series2)' }]; },
      readout: p => { const r = ce(p, 12 * p.T), be = p.n / (p.sr * p.sr / 12) / 12;
        return [['Plug-in break-even', be.toFixed(0) + ' years', true], ['Plug-in CE', pct(r.plug, 2)], ['Scaled plug-in CE', pct(r.scaled, 2)], ['Optimal scaling c*', (r.scaled / r.opt).toFixed(3)], ['True optimum CE', pct(r.opt, 2)]]; },
      tip: (p, x) => { const r = ce(p, 12 * x); return `<b>${x.toFixed(0)} years</b><br>plug-in ${pct(r.plug, 2)} · scaled ${pct(r.scaled, 2)}`; }
    });
  }


  /* @@I-3-4@@ */
  /* I.3.4  Skewness tilt: exact CRRA, mean-variance and third-order weights against jump size */
  {
    const rf = 0.02, ER = 1.08, SD = 0.18, W0 = 1 + rf, Z = [], P0 = [];
    for (let j = -160; j <= 160; j++) { const z = j / 32; Z.push(z); P0.push(Math.exp(-z * z / 2)); }
    const s0 = P0.reduce((a, b) => a + b, 0); for (let j = 0; j < P0.length; j++) P0[j] /= s0;
    const dist = (q, J) => { const m1 = 1 + q * J, m2 = 1 - q + q * (1 + J) * (1 + J), r = (SD * SD + ER * ER) / (ER * ER) * m1 * m1 / m2;
      if (r <= 1) return null; const b = Math.sqrt(Math.log(r)), a = Math.log(ER / m1) - b * b / 2, X = [], P = [];
      for (let j = 0; j < Z.length; j++) { const x = Math.exp(a + b * Z[j]); X.push(x - W0); P.push((1 - q) * P0[j]); X.push(x * (1 + J) - W0); P.push(q * P0[j]); } return { X, P }; };
    const eu = (d, w, g) => { let v = 0; for (let j = 0; j < d.X.length; j++) v += d.P[j] * Math.pow(W0 + w * d.X[j], 1 - g); return v / (1 - g); };
    const exact = (d, g) => { let lo = 0, hi = 1.5; for (let k = 0; k < 50; k++) { const a = lo + (hi - lo) / 3, b = hi - (hi - lo) / 3; if (eu(d, a, g) < eu(d, b, g)) lo = a; else hi = b; } return (lo + hi) / 2; };
    const mom = d => { let m = 0, v = 0, s = 0; for (let j = 0; j < d.X.length; j++) m += d.P[j] * d.X[j]; for (let j = 0; j < d.X.length; j++) { const e = d.X[j] - m; v += d.P[j] * e * e; s += d.P[j] * e * e * e; } return { m, v, s }; };
    const cubic = (d, g) => { const o = mom(d), A = g * (g + 1) * o.s / (2 * W0 * W0), B = -g * o.v / W0, C = o.m;
      if (Math.abs(A) < 1e-14) return -C / B; const D = B * B - 4 * A * C; if (D < 0) return null;
      const r = [(-B - Math.sqrt(D)) / (2 * A), (-B + Math.sqrt(D)) / (2 * A)].filter(x => x > 0); return r.length ? Math.min(...r) : null; };
    W['skew-tilt'] = W.__line({
      title: 'Skewness and the optimal stock weight', prefix: 'skt',
      sub: 'Optimal weight in a stock with mean gross return 1.08 and volatility 18% whose return includes a jump of the size on the axis with the chosen probability; riskless rate 2%. Negative jumps are crashes, positive jumps windfalls.',
      legend: [['Exact CRRA', 'var(--series1)'], ['Third-order rule', 'var(--series2)'], ['Mean–variance rule', 'var(--series3)']],
      sliders: [{ id: 'skt-q', key: 'q', label: 'Jump probability', min: 0.005, max: 0.05, step: 0.005, value: 0.03, fmt: v => pct(v, 1) },
                { id: 'skt-g', key: 'g', label: 'Relative risk aversion γ', min: 1.5, max: 10, step: 0.5, value: 3, fmt: v => v.toFixed(1) },
                { id: 'skt-J', key: 'J', label: 'Jump size (readout)', min: -0.6, max: 0.6, step: 0.05, value: -0.5, fmt: v => (v > 0 ? '+' : '') + pct(v, 0) }],
      x: () => [-0.6, 0.6], xl: 'Jump size', yl: 'Weight in the stock', xf: v => pct(v, 0), yf: v => pct(v, 0),
      ylim: (p, ys) => [0, Math.min(Math.max(...ys) * 1.1, 1.6)],
      series: p => { const a = [], b = [], c = []; for (let j = 0; j <= 24; j++) { const J = -0.6 + 0.05 * j, d = dist(p.q, J); if (!d) continue;
          a.push([J, exact(d, p.g)]); const cb = cubic(d, p.g); if (cb !== null && cb < 1.6) b.push([J, cb]); const o = mom(d); c.push([J, o.m * W0 / (p.g * o.v)]); }
        return [{ pts: c, color: 'var(--series3)', width: 2, dash: '5 4' }, { pts: b, color: 'var(--series2)', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const d = dist(p.q, p.J); return d ? [{ x: p.J, y: exact(d, p.g), color: 'var(--series1)' }] : []; },
      readout: p => { const d = dist(p.q, p.J); if (!d) return [['Distribution', 'infeasible', true]]; const o = mom(d), cb = cubic(d, p.g);
        return [['Skewness', (o.s / Math.pow(o.v, 1.5)).toFixed(2)], ['Exact CRRA weight', pct(exact(d, p.g), 1), true], ['Third-order weight', cb === null ? 'no maximum' : pct(cb, 1)], ['Mean–variance weight', pct(o.m * W0 / (p.g * o.v), 1)]]; },
      tip: (p, x) => { const d = dist(p.q, x); return d ? `jump <b>${pct(x, 0)}</b><br>exact weight ${pct(exact(d, p.g), 1)}` : 'infeasible'; }
    });
  }


  /* @@I-4-1@@ */
  /* I.4.1  Lifetime portfolio selection: constant risky share, rising consumption rate */
  {
    const N = W.__normal, Rf = 1.02, Z = [-4.5127459, -3.2054291, -2.0768479, -1.0232557, 0, 1.0232557, 2.0768479, 3.2054291, 4.5127459],
      WZ = [2.23458440e-05, 2.78914132e-03, 4.99164068e-02, 2.44097503e-01, 4.06349206e-01, 2.44097503e-01, 4.99164068e-02, 2.78914132e-03, 2.23458440e-05];
    const R = Z.map(z => Math.exp(0.065 + 0.18 * z));
    const kap = (w, g) => { let s = 0; for (let j = 0; j < 9; j++) s += WZ[j] * Math.pow(Rf + w * (R[j] - Rf), 1 - g); return s; };
    const wstar = g => { let lo = 0, hi = 1.5; const f = w => kap(w, g) / (1 - g); for (let k = 0; k < 60; k++) { const a = lo + (hi - lo) / 3, b = hi - (hi - lo) / 3; if (f(a) < f(b)) lo = a; else hi = b; } return (lo + hi) / 2; };
    const path = p => { const w = wstar(p.g), k = kap(w, p.g), a = [1]; for (let t = 0; t < p.T - 1; t++) a.push(Math.pow(1 + Math.pow(p.b * k * a[a.length - 1], 1 / p.g), p.g)); return { w, c: a.reverse().map(x => Math.pow(x, -1 / p.g)) }; };
    const mx = 0.065 - Math.log(Rf), sx = 0.18;
    W['lifetime'] = W.__line({
      title: 'Lifetime portfolio selection', prefix: 'lps',
      sub: 'Consumption–wealth ratio and risky share by period for a CRRA investor with i.i.d. lognormal stock returns (log mean 6.5%, volatility 18%) and a 2% riskless return, consuming all wealth in the last period.',
      legend: [['Consumption–wealth ratio', 'var(--series1)'], ['Risky share', 'var(--series2)']],
      sliders: [{ id: 'lps-T', key: 'T', label: 'Horizon (periods)', min: 5, max: 60, step: 1, value: 20, fmt: v => v.toFixed(0) },
                { id: 'lps-g', key: 'g', label: 'Relative risk aversion γ', min: 1.5, max: 10, step: 0.5, value: 4, fmt: v => v.toFixed(1) },
                { id: 'lps-b', key: 'b', label: 'Discount factor β', min: 0.9, max: 0.995, step: 0.005, value: 0.96, fmt: v => v.toFixed(3) }],
      x: p => [0, p.T - 1], xl: 'Period', yl: 'Share of wealth', xf: v => v.toFixed(0), yf: v => pct(v, 0),
      ylim: () => [0, 1.05],
      series: p => { const s = path(p), a = [], b = []; for (let t = 0; t < p.T; t++) { a.push([t, s.c[t]]); b.push([t, s.w]); }
        return [{ pts: b, color: 'var(--series2)', width: 2.5, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const s = path(p), H = p.T;
        return [['Risky share (every period)', pct(s.w, 1), true], ['Initial consumption rate', pct(s.c[0], 1)], ['Shortfall probability over horizon', pct(N.Phi(-Math.sqrt(H) * mx / sx), 1)], ['Cost of shortfall insurance', pct(2 * N.Phi(sx * Math.sqrt(H) / 2) - 1, 1)]]; },
      tip: (p, x) => { const s = path(p), t = Math.min(Math.max(Math.round(x), 0), p.T - 1); return `period <b>${t}</b><br>consumption rate ${pct(s.c[t], 1)} · risky share ${pct(s.w, 1)}`; }
    });
  }


  /* @@I-4-2@@ */
  /* I.4.2  Merton: certainty-equivalent return against the stock share */
  {
    const rce = (p, x, g) => p.r + x * p.m - g / 2 * x * x * p.s * p.s;
    W['merton'] = W.__line({
      title: 'Merton’s portfolio rule and the cost of mistakes', prefix: 'mrt',
      sub: 'Certainty-equivalent return (the riskless rate that would make the investor equally well off) and the expected growth rate of wealth against the share of wealth in stocks.',
      legend: [['Certainty-equivalent return', 'var(--series1)'], ['Growth rate of wealth (log utility)', 'var(--series2)']],
      sliders: [{ id: 'mrt-m', key: 'm', label: 'Equity premium μ − r', min: 0.01, max: 0.1, step: 0.0025, value: 0.06, fmt: v => pct(v, 2) },
                { id: 'mrt-s', key: 's', label: 'Volatility σ', min: 0.08, max: 0.35, step: 0.01, value: 0.18, fmt: v => pct(v, 0) },
                { id: 'mrt-g', key: 'g', label: 'Relative risk aversion γ', min: 1, max: 12, step: 0.5, value: 4, fmt: v => v.toFixed(1) },
                { id: 'mrt-r', key: 'r', label: 'Riskless rate r', min: 0, max: 0.05, step: 0.0025, value: 0.02, fmt: v => pct(v, 2) },
                { id: 'mrt-h', key: 'h', label: 'Time discount rate ρ', min: 0.01, max: 0.08, step: 0.0025, value: 0.03, fmt: v => pct(v, 2) }],
      x: () => [0, 2.5], xl: 'Share of wealth in stocks', yl: 'Annual rate', xf: v => pct(v, 0), yf: v => pct(v, 1),
      ylim: (p, ys) => [Math.max(Math.min(...ys), p.r - 0.06), Math.max(...ys) + 0.005],
      series: p => { const a = [], b = []; for (let j = 0; j <= 250; j++) { const x = j / 100; a.push([x, rce(p, x, p.g)]); b.push([x, rce(p, x, 1)]); }
        return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const ps = p.m / (p.g * p.s * p.s), pk = p.m / (p.s * p.s), out = [];
        if (ps <= 2.5) out.push({ x: ps, y: rce(p, ps, p.g), color: 'var(--series1)', label: 'Merton share' });
        if (pk <= 2.5) out.push({ x: pk, y: rce(p, pk, 1), color: 'var(--series2)', label: 'Kelly share' }); return out; },
      readout: p => { const ps = p.m / (p.g * p.s * p.s), nu = (p.h - (1 - p.g) * (p.r + p.m * p.m / (2 * p.g * p.s * p.s))) / p.g;
        return [['Merton share', pct(ps, 1), true], ['Consumption–wealth ratio', nu > 0 ? pct(nu, 2) : 'no solution'], ['Cost of holding no stocks', pct(p.m * p.m / (2 * p.g * p.s * p.s), 2)], ['Cost of half the Merton share', pct(p.g * p.s * p.s / 2 * ps * ps / 4, 2)], ['Kelly share', pct(p.m / (p.s * p.s), 0)]]; },
      tip: (p, x) => `share <b>${pct(x, 0)}</b><br>certainty equivalent ${pct(rce(p, x, p.g), 2)} · growth ${pct(rce(p, x, 1), 2)}`
    });
  }

  /* @@I-4-3@@ */
  /* I.4.3  Martingale method: unconstrained and floor-constrained optimal payoffs (closed form) */
  {
    const N = W.__normal, mu = 0.08, r = 0.02, sig = 0.18, kap = (mu - r) / sig;
    const prm = p => { const m = (r + kap * kap / 2) * p.T / p.g, s = kap * Math.sqrt(p.T) / p.g; return { m, s, d: s - kap * Math.sqrt(p.T) }; };
    const zs = (p, q, ll) => (Math.log(p.K) + ll / p.g - q.m) / q.s;
    const A = (p, q, ll, z) => Math.exp(-(r + kap * kap / 2) * p.T + q.m - ll / p.g + q.d * q.d / 2) * (z === -Infinity ? 1 : N.Phi(q.d - z));
    const Bf = (p, q, ll) => { const z = zs(p, q, ll); return p.K * Math.exp(-r * p.T) * N.Phi(z + kap * Math.sqrt(p.T)) + A(p, q, ll, z); };
    const solve = (f) => { let lo = -60, hi = 60; for (let k = 0; k < 120; k++) { const m = (lo + hi) / 2; if (f(m) > 1) lo = m; else hi = m; } return (lo + hi) / 2; };
    const st = p => { const q = prm(p), feas = p.K * Math.exp(-r * p.T) < 1, lu = solve(ll => A(p, q, ll, -Infinity)), lf = feas ? solve(ll => Bf(p, q, ll)) : null; return { q, feas, lu, lf }; };
    const pay = (p, ll, xi, fl) => { const y = Math.exp(-(ll + Math.log(xi)) / p.g); return fl ? Math.max(p.K, y) : y; };
    const EU = (p, q, ll, z, Kf) => (z === -Infinity ? 0 : Math.pow(Kf, 1 - p.g) * N.Phi(z)) + Math.exp(-(1 - p.g) * ll / p.g + (1 - p.g) * q.m + (1 - p.g) * (1 - p.g) * q.s * q.s / 2) * (z === -Infinity ? 1 : N.Phi((1 - p.g) * q.s - z));
    const xiR = (p, R) => { const z = (Math.log(R) - (mu - sig * sig / 2) * p.T) / (sig * Math.sqrt(p.T)); return Math.exp(-(r + kap * kap / 2) * p.T - kap * Math.sqrt(p.T) * z); };
    W['insured-payoff'] = W.__line({
      title: 'Optimal payoffs with and without a wealth floor', prefix: 'ins',
      sub: 'Terminal wealth (initial wealth 1) against the gross stock return over the horizon, for a CRRA investor in a complete market with a 6% equity premium, 18% volatility and a 2% riskless rate.',
      legend: [['Unconstrained', 'var(--series2)'], ['With floor K', 'var(--series1)']],
      sliders: [{ id: 'ins-K', key: 'K', label: 'Floor K', min: 0.5, max: 1.2, step: 0.02, value: 1, fmt: v => v.toFixed(2) },
                { id: 'ins-T', key: 'T', label: 'Horizon T (years)', min: 1, max: 30, step: 1, value: 10, fmt: v => v.toFixed(0) },
                { id: 'ins-g', key: 'g', label: 'Relative risk aversion γ', min: 1.5, max: 10, step: 0.5, value: 4, fmt: v => v.toFixed(1) }],
      x: () => [0.2, 4], xl: 'Gross stock return over the horizon', yl: 'Terminal wealth', xf: v => v.toFixed(1), yf: v => v.toFixed(1),
      ylim: (p, ys) => [0, Math.min(Math.max(...ys), 6)],
      series: p => { const s = st(p), a = [], b = []; for (let j = 0; j <= 190; j++) { const R = 0.2 + 3.8 * j / 190, x = xiR(p, R);
          a.push([R, pay(p, s.lu, x, false)]); if (s.feas) b.push([R, pay(p, s.lf, x, true)]); }
        return [{ pts: a, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: b, color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const s = st(p), mer = kap / (p.g * sig); if (!s.feas) return [['Floor', 'infeasible: K exceeds e^{rT}', true]];
        const z = zs(p, s.q, s.lf), ceu = Math.pow(EU(p, s.q, s.lu, -Infinity, 1), 1 / (1 - p.g)), cef = Math.pow(EU(p, s.q, s.lf, z, p.K), 1 / (1 - p.g));
        return [['Initial stock share, unconstrained', pct(mer, 1)], ['Initial stock share, floor', pct(mer * A(p, s.q, s.lf, z), 1), true], ['Probability floor binds', pct(N.Phi(z), 1)], ['Value of embedded put', pct(Bf(p, s.q, s.lf) - A(p, s.q, s.lf, -Infinity), 2)], ['Wealth-equivalent cost of floor', pct(1 - cef / ceu, 2)]]; },
      tip: (p, x) => { const s = st(p), q = xiR(p, x); return `return <b>${x.toFixed(2)}</b><br>unconstrained ${pay(p, s.lu, q, false).toFixed(3)}` + (s.feas ? ` · floor ${pay(p, s.lf, q, true).toFixed(3)}` : ''); }
    });
  }


  /* @@I-4-4@@ */
  /* I.4.4  Kim-Omberg: myopic and hedging demand against horizon */
  {
    const r = 0.02, sig = 0.16;
    const ric = (p, Tmax, n) => { const g = (1 - p.g) / p.g, out = [[0, 0, 0]]; let B = 0, C = 0; const h = Tmax / n;
      const f = (B, C) => { const q = 1 + p.rho * p.sx * C; return [g * p.rho * p.sx * B * q + p.kx * p.Xb * C - p.kx * B + p.sx * p.sx * B * C, g * q * q - 2 * p.kx * C + p.sx * p.sx * C * C]; };
      for (let k = 0; k < n; k++) { const k1 = f(B, C), k2 = f(B + h / 2 * k1[0], C + h / 2 * k1[1]), k3 = f(B + h / 2 * k2[0], C + h / 2 * k2[1]), k4 = f(B + h * k3[0], C + h * k3[1]);
        B += h / 6 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]); C += h / 6 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]); out.push([(k + 1) * h, B, C]); }
      return out; };
    W['hedging-demand'] = W.__line({
      title: 'Intertemporal hedging demand', prefix: 'hdg',
      sub: 'Optimal stock share against the investment horizon when the Sharpe ratio mean-reverts (Kim–Omberg). Stock volatility 16%, riskless rate 2%, long-run Sharpe ratio 0.3.',
      legend: [['Total demand', 'var(--series1)'], ['Myopic demand', 'var(--series2)']],
      sliders: [{ id: 'hdg-g', key: 'g', label: 'Relative risk aversion γ', min: 0.5, max: 15, step: 0.5, value: 5, fmt: v => v.toFixed(1) },
                { id: 'hdg-X', key: 'X', label: 'Current Sharpe ratio', min: 0, max: 0.8, step: 0.01, value: 0.3, fmt: v => v.toFixed(2) },
                { id: 'hdg-rho', key: 'rho', label: 'Correlation of return and Sharpe shocks ρ', min: -1, max: 0.5, step: 0.05, value: -0.95, fmt: v => v.toFixed(2) },
                { id: 'hdg-kx', key: 'kx', label: 'Mean reversion speed κ', min: 0.02, max: 0.6, step: 0.01, value: 0.1, fmt: v => v.toFixed(2) },
                { id: 'hdg-sx', key: 'sx', label: 'Volatility of Sharpe ratio σₓ', min: 0, max: 0.15, step: 0.005, value: 0.07, fmt: v => v.toFixed(3) }],
      x: () => [0, 30], xl: 'Horizon (years)', yl: 'Share of wealth in stocks', xf: v => v.toFixed(0), yf: v => pct(v, 0),
      ylim: (p, ys) => [Math.min(0, ...ys), Math.max(...ys) * 1.08 + 0.01],
      series: p => { const s = Object.assign({ Xb: 0.3 }, p), sol = ric(s, 30, 300), a = [], b = [];
        for (const [t, B, C] of sol) { a.push([t, p.X / (p.g * sig) + p.rho * p.sx * (B + C * p.X) / (p.g * sig)]); b.push([t, p.X / (p.g * sig)]); }
        return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const s = Object.assign({ Xb: 0.3 }, p), sol = ric(s, 30, 300), my = p.X / (p.g * sig), hd = T => { const [, B, C] = sol[Math.round(T * 10)]; return p.rho * p.sx * (B + C * p.X) / (p.g * sig); };
        return [['Myopic share', pct(my, 1)], ['Hedging demand, 10 years', pct(hd(10), 1), true], ['Hedging demand, 30 years', pct(hd(30), 1)], ['Total share, 30 years', pct(my + hd(30), 1)]]; },
      tip: (p, x) => { const s = Object.assign({ Xb: 0.3 }, p), sol = ric(s, 30, 300), [, B, C] = sol[Math.min(300, Math.max(0, Math.round(x * 10)))]; return `horizon <b>${x.toFixed(1)}</b><br>total ${pct(p.X / (p.g * sig) + p.rho * p.sx * (B + C * p.X) / (p.g * sig), 1)}`; }
    });
  }


  /* @@I-4-5@@ */
  /* I.4.5  No-trade region and the cube-root law */
  {
    const band = (p, e) => { const ps = p.m / (p.g * p.s * p.s), D = Math.pow(1.5 * e / p.g * ps * ps * (1 - ps) * (1 - ps), 1 / 3); return { ps, D, loss: p.g * p.s * p.s / 2 * D * D }; };
    W['no-trade'] = W.__line({
      title: 'The no-trade region under proportional costs', prefix: 'ntr',
      sub: 'Bounds of the region within which the investor does not rebalance, around the Merton share, against the proportional trading cost (small-cost approximation of Janeček and Shreve 2004).',
      legend: [['Upper and lower bounds', 'var(--series1)'], ['Merton share', 'var(--series2)']],
      sliders: [{ id: 'ntr-m', key: 'm', label: 'Equity premium', min: 0.02, max: 0.1, step: 0.0025, value: 0.06, fmt: v => pct(v, 2) },
                { id: 'ntr-s', key: 's', label: 'Volatility', min: 0.1, max: 0.35, step: 0.01, value: 0.18, fmt: v => pct(v, 0) },
                { id: 'ntr-g', key: 'g', label: 'Relative risk aversion γ', min: 2, max: 12, step: 0.5, value: 4, fmt: v => v.toFixed(1) },
                { id: 'ntr-e', key: 'e', label: 'Cost for readout', min: 0.0005, max: 0.03, step: 0.0005, value: 0.005, fmt: v => pct(v, 2) }],
      x: () => [0, 0.03], xl: 'Proportional trading cost', yl: 'Stock share of wealth', xf: v => pct(v, 1), yf: v => pct(v, 0),
      ylim: (p, ys) => [Math.max(0, Math.min(...ys) - 0.05), Math.min(1.2, Math.max(...ys) + 0.05)],
      series: p => { const a = [], b = [], c = []; for (let j = 0; j <= 150; j++) { const e = 0.03 * j / 150, s = band(p, e); a.push([e, s.ps + s.D]); b.push([e, s.ps - s.D]); c.push([e, s.ps]); }
        return [{ pts: c, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }, { pts: b, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const s = band(p, p.e); return [{ x: p.e, y: s.ps + s.D, color: 'var(--series1)' }, { x: p.e, y: s.ps - s.D, color: 'var(--series1)' }]; },
      readout: p => { const s = band(p, p.e); return [['Merton share', pct(s.ps, 1)], ['No-trade region', pct(s.ps - s.D, 1) + ' to ' + pct(s.ps + s.D, 1), true], ['Certainty-equivalent loss', (1e4 * s.loss).toFixed(2) + ' bp a year'], ['Loss relative to cost', (s.loss / p.e).toFixed(3)]]; },
      tip: (p, x) => { const s = band(p, x); return `cost <b>${pct(x, 2)}</b><br>region ${pct(s.ps - s.D, 1)} to ${pct(s.ps + s.D, 1)}`; }
    });
  }

  /* @@I-5-1@@ */
  /* I.5.1  Buffer-stock consumption function by the endogenous grid method */
  {
    const HZ = [-3.7504397, -2.3667594, -1.1544054, 0, 1.1544054, 2.3667594, 3.7504397], HW = [0.00137430622, 0.0770966766, 0.601899549, 1.14588721, 0.601899549, 0.0770966766, 0.00137430622];
    const HS = HW.reduce((a, b) => a + b, 0), HWn = HW.map(w => w / HS);
    const R = 1.03, G = 1.03, A = []; for (let j = 0; j < 200; j++) A.push(Math.exp(Math.log(1e-4) + (Math.log(50) - Math.log(1e-4)) * j / 199));
    const interp = (x, X, Y) => { if (x >= X[X.length - 1]) { const n = X.length; return Y[n - 1] + (x - X[n - 1]) * (Y[n - 1] - Y[n - 2]) / (X[n - 1] - X[n - 2]); } let lo = 0, hi = X.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (X[m] <= x) lo = m; else hi = m; } return Y[lo] + (x - X[lo]) * (Y[hi] - Y[lo]) / (X[hi] - X[lo]); };
    const cache = {};
    const solve = p => { const key = [p.g, p.b, p.sp, p.st, p.pu].join(); if (cache[key]) return cache[key];
      const psi = HZ.map(z => Math.exp(p.sp * z - p.sp * p.sp / 2)), th = [0].concat(HZ.map(z => Math.exp(p.st * z - p.st * p.st / 2) / (1 - p.pu))), pth = [p.pu].concat(HWn.map(w => (1 - p.pu) * w));
      let M = [0, 1], C = [0, 1], ok = false;
      for (let it = 0; it < 1500; it++) { const Mn = [0], Cn = [0];
        for (const a of A) { let e = 0; for (let i = 0; i < 7; i++) for (let k = 0; k < 8; k++) { const mn = R / (G * psi[i]) * a + th[k]; e += HWn[i] * pth[k] * Math.pow(G * psi[i] * interp(mn, M, C), -p.g); }
          const c = Math.pow(p.b * R * e, -1 / p.g); Mn.push(a + c); Cn.push(c); }
        let d = 0; for (let j = 0; j < 40; j++) { const x = 0.15 * j; d = Math.max(d, Math.abs(interp(x, Mn, Cn) - interp(x, M, C))); }
        M = Mn; C = Cn; if (d < 1e-8) { ok = true; break; } }
      const Epi = HWn.reduce((s, w, i) => s + w / psi[i], 0), gic = Math.pow(R * p.b, 1 / p.g) * Epi / G, ric = Math.pow(R * p.b, 1 / p.g) / R;
      const Em = x => R / G * Epi * (x - interp(x, M, C)) + 1;
      let mstar = null; if (gic < 1) { let lo = 0.05, hi = 40; if (Em(lo) - lo > 0 && Em(hi) - hi < 0) { for (let k = 0; k < 80; k++) { const mid = (lo + hi) / 2; if (Em(mid) - mid > 0) lo = mid; else hi = mid; } mstar = (lo + hi) / 2; } }
      return cache[key] = { M, C, ok, gic, ric, Epi, mstar, kap: 1 - ric }; };
    W['buffer-stock'] = W.__line({
      title: 'The buffer-stock consumption function', prefix: 'bsc',
      sub: 'Consumption against cash on hand, both relative to permanent income, with R = G = 1.03. The dashed line is the consumption at which expected cash on hand next period equals cash on hand today; the target lies where the two cross.',
      legend: [['Consumption function', 'var(--series1)'], ['Stable cash on hand', 'var(--series2)']],
      sliders: [{ id: 'bsc-g', key: 'g', label: 'Relative risk aversion γ', min: 1.5, max: 6, step: 0.5, value: 2, fmt: v => v.toFixed(1) },
                { id: 'bsc-b', key: 'b', label: 'Discount factor β', min: 0.9, max: 0.99, step: 0.005, value: 0.96, fmt: v => v.toFixed(3) },
                { id: 'bsc-sp', key: 'sp', label: 'Permanent shock volatility', min: 0.02, max: 0.2, step: 0.01, value: 0.1, fmt: v => pct(v, 0) },
                { id: 'bsc-st', key: 'st', label: 'Transitory shock volatility', min: 0.02, max: 0.3, step: 0.01, value: 0.1, fmt: v => pct(v, 0) },
                { id: 'bsc-pu', key: 'pu', label: 'Probability of zero income', min: 0.001, max: 0.05, step: 0.001, value: 0.005, fmt: v => pct(v, 1) }],
      x: () => [0, 6], xl: 'Cash on hand / permanent income', yl: 'Consumption / permanent income', xf: v => v.toFixed(1), yf: v => v.toFixed(1),
      ylim: () => [0, 2],
      series: p => { const s = solve(p), a = [], b = []; for (let j = 0; j <= 120; j++) { const x = 6 * j / 120; a.push([x, interp(x, s.M, s.C)]); const cs = x - (x - 1) * G / (R * s.Epi); if (cs >= 0 && cs <= 2) b.push([x, cs]); }
        return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const s = solve(p); return s.mstar && s.mstar <= 6 ? [{ x: s.mstar, y: interp(s.mstar, s.M, s.C), color: 'var(--series1)', label: 'target' }] : []; },
      readout: p => { const s = solve(p), mpc = x => (interp(x + 1e-3, s.M, s.C) - interp(x - 1e-3, s.M, s.C)) / 2e-3;
        return [['Target cash on hand', s.mstar ? s.mstar.toFixed(3) : 'none (growth patient)', true], ['MPC at 1 / at target', mpc(1).toFixed(3) + ' / ' + (s.mstar ? mpc(s.mstar).toFixed(3) : '–')], ['Perfect-foresight MPC', s.kap.toFixed(4)], ['Growth impatience factor', s.gic.toFixed(4)]]; },
      tip: (p, x) => { const s = solve(p); return `cash on hand <b>${x.toFixed(2)}</b><br>consumption ${interp(x, s.M, s.C).toFixed(3)}`; }
    });
  }


  /* @@I-5-2@@ */
  /* I.5.2  Life-cycle portfolio choice with labor income (coarse grid) */
  {
    const Z = [-2.8569700, -1.3556262, 0, 1.3556262, 2.8569700], WZ = [0.0112574113, 0.2220759220, 0.5333333333, 0.2220759220, 0.0112574113];
    const beta = 0.96, Rf = 1.02, ss = 0.157, sp = 0.10, Tr = 65, ages = []; for (let a = 25; a <= 90; a++) ages.push(a);
    const prof = a => 0.05 * (a - 25) - 0.0009 * (a - 25) * (a - 25);
    const AG = []; for (let j = 0; j < 50; j++) AG.push(Math.exp(Math.log(0.01) + (Math.log(100) - Math.log(0.01)) * j / 49));
    const interp = (x, X, Y) => { const n = X.length; if (x >= X[n - 1]) return Y[n - 1] + (x - X[n - 1]) * (Y[n - 1] - Y[n - 2]) / (X[n - 1] - X[n - 2]); let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (X[m] <= x) lo = m; else hi = m; } return Y[lo] + (x - X[lo]) * (Y[hi] - Y[lo]) / (X[hi] - X[lo]); };
    const cache = {};
    const solve = p => { const key = [p.g, p.m, p.st, p.rp].join(); if (cache[key]) return cache[key];
      const G = ages.map(a => a + 1 < Tr ? Math.exp(prof(a + 1) - prof(a)) : (a + 1 === Tr ? p.rp : 1));
      const M = [], C = [], S = []; M[ages.length - 1] = [0, 1]; C[ages.length - 1] = [0, 1];
      for (let t = ages.length - 2; t >= 0; t--) { const work = ages[t + 1] < Tr, nd = [];
        for (let i = 0; i < 5; i++) for (let k = 0; k < 5; k++) for (let l = 0; l < 5; l++) {
          const ps = work ? Math.exp(sp * Z[i] - sp * sp / 2) : 1, th = work ? Math.exp(p.st * Z[k] - p.st * p.st / 2) : 1;
          nd.push([ps, th, Rf + p.m + ss * Z[l], (work ? WZ[i] * WZ[k] : (i === 2 && k === 2 ? 1 : 0)) * WZ[l]]); }
        const nz = nd.filter(q => q[3] > 0), g = G[t], Mn = [0], Cn = [0], Sh = [];
        const foc = (a, al) => { let s = 0; for (const q of nz) { const Rp = Rf + al * (q[2] - Rf), mn = Rp * a / (g * q[0]) + q[1]; s += q[3] * Math.pow(g * q[0] * interp(mn, M[t + 1], C[t + 1]), -p.g) * (q[2] - Rf); } return s; };
        for (const a of AG) { let al; if (foc(a, 1) >= 0) al = 1; else if (foc(a, 0) <= 0) al = 0; else { let lo = 0, hi = 1; for (let k = 0; k < 25; k++) { const mid = (lo + hi) / 2; if (foc(a, mid) > 0) lo = mid; else hi = mid; } al = (lo + hi) / 2; }
          let e = 0; for (const q of nz) { const Rp = Rf + al * (q[2] - Rf), mn = Rp * a / (g * q[0]) + q[1]; e += q[3] * Math.pow(g * q[0] * interp(mn, M[t + 1], C[t + 1]), -p.g) * Rp; }
          const c = Math.pow(beta * e, -1 / p.g); Mn.push(a + c); Cn.push(c); Sh.push(al); }
        M[t] = Mn; C[t] = Cn; S[t] = Sh; }
      return cache[key] = S; };
    const shareAt = (S, age, a) => interp(a, AG, S[age - 25]);
    W['life-cycle'] = W.__line({
      title: 'Life-cycle portfolio choice with labor income', prefix: 'lcp',
      sub: 'Optimal stock share of financial wealth against savings relative to permanent income, at three ages. Income risk uncorrelated with stocks; riskless pension after 65; no borrowing or short sales; 2% riskless rate, 15.7% stock volatility.',
      legend: [['Age 30', 'var(--series1)'], ['Age 50', 'var(--series2)'], ['Age 70', 'var(--series3)']],
      sliders: [{ id: 'lcp-g', key: 'g', label: 'Relative risk aversion γ', min: 3, max: 15, step: 1, value: 10, fmt: v => v.toFixed(0) },
                { id: 'lcp-m', key: 'm', label: 'Equity premium', min: 0.01, max: 0.08, step: 0.005, value: 0.04, fmt: v => pct(v, 1) },
                { id: 'lcp-st', key: 'st', label: 'Transitory income volatility', min: 0.05, max: 0.4, step: 0.01, value: 0.27, fmt: v => pct(v, 0) },
                { id: 'lcp-rp', key: 'rp', label: 'Pension replacement rate', min: 0.2, max: 1, step: 0.02, value: 0.68, fmt: v => pct(v, 0) }],
      x: () => [0.05, 15], xl: 'Savings / permanent income', yl: 'Stock share', xf: v => v.toFixed(0), yf: v => pct(v, 0),
      ylim: () => [0, 1.05],
      series: p => { const S = solve(p), out = []; [[30, 'var(--series1)'], [50, 'var(--series2)'], [70, 'var(--series3)']].forEach(([age, col]) => { const pts = []; for (let j = 0; j <= 120; j++) { const a = 0.05 + (15 - 0.05) * j / 120; pts.push([a, shareAt(S, age, a)]); } out.push({ pts, color: col, width: 2.5 }); }); return out; },
      marks: () => [],
      readout: p => { const S = solve(p); return [['Merton share of total wealth', pct(p.m / (p.g * ss * ss), 1)], ['Share at savings 2, age 30', pct(shareAt(S, 30, 2), 1), true], ['Share at savings 2, age 50', pct(shareAt(S, 50, 2), 1)], ['Share at savings 8, age 50', pct(shareAt(S, 50, 8), 1)], ['Share at savings 8, age 70', pct(shareAt(S, 70, 8), 1)]]; },
      tip: (p, x) => { const S = solve(p); return `savings <b>${x.toFixed(1)}</b><br>30: ${pct(shareAt(S, 30, x), 0)} · 50: ${pct(shareAt(S, 50, x), 0)} · 70: ${pct(shareAt(S, 70, x), 0)}`; }
    });
  }


  /* @@I-5-3@@ */
  /* I.5.3  User cost of housing and the price-rent ratio */
  {
    const u = (p, r) => (1 - p.ty) * (r + p.tp) + p.dl - p.g + p.rp;
    W['user-cost'] = W.__line({
      title: 'User cost of housing and the price–rent ratio', prefix: 'usc',
      sub: 'Price–rent ratio implied by indifference between owning and renting, against the mortgage rate. The user cost is the after-tax interest and property tax, plus maintenance and a risk premium, minus expected appreciation.',
      legend: [['Price–rent ratio', 'var(--series1)']],
      sliders: [{ id: 'usc-ty', key: 'ty', label: 'Tax deduction rate', min: 0, max: 0.4, step: 0.01, value: 0.25, fmt: v => pct(v, 0) },
                { id: 'usc-tp', key: 'tp', label: 'Property tax', min: 0, max: 0.03, step: 0.001, value: 0.01, fmt: v => pct(v, 1) },
                { id: 'usc-dl', key: 'dl', label: 'Maintenance and depreciation', min: 0.005, max: 0.04, step: 0.001, value: 0.025, fmt: v => pct(v, 1) },
                { id: 'usc-g', key: 'g', label: 'Expected appreciation', min: 0, max: 0.06, step: 0.0025, value: 0.02, fmt: v => pct(v, 2) },
                { id: 'usc-rp', key: 'rp', label: 'Risk premium', min: 0, max: 0.05, step: 0.0025, value: 0.02, fmt: v => pct(v, 2) },
                { id: 'usc-r', key: 'r', label: 'Mortgage rate (readout)', min: 0.005, max: 0.1, step: 0.0025, value: 0.04, fmt: v => pct(v, 2) }],
      x: () => [0.005, 0.1], xl: 'Mortgage rate', yl: 'Price–rent ratio', xf: v => pct(v, 0), yf: v => v.toFixed(0),
      ylim: (p, ys) => [0, Math.min(Math.max(...ys) * 1.05, 60)],
      series: p => { const a = []; for (let j = 0; j <= 190; j++) { const r = 0.005 + 0.095 * j / 190, x = u(p, r); if (x > 1 / 60) a.push([r, 1 / x]); } return [{ pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const x = u(p, p.r); return x > 1 / 60 ? [{ x: p.r, y: 1 / x, color: 'var(--series1)' }] : []; },
      readout: p => { const x = u(p, p.r); return x <= 0 ? [['User cost', 'not positive: owning dominates', true]] : [['User cost', pct(x, 2)], ['Price–rent ratio', (1 / x).toFixed(1), true], ['Elasticity to the rate', (-(1 - p.ty) / x).toFixed(1)], ['Ratio after a 1-point rate rise', u(p, p.r + 0.01) > 0 ? (1 / u(p, p.r + 0.01)).toFixed(1) : '–']]; },
      tip: (p, x) => `rate <b>${pct(x, 2)}</b><br>price–rent ${(1 / u(p, x)).toFixed(1)}`
    });
  }


  /* @@I-5-4@@ */
  /* I.5.4  Consumption in retirement with and without fair annuities */
  {
    const R = 1.02, beta = 0.98, ages = []; for (let a = 65; a <= 110; a++) ages.push(a);
    const surv = p => ages.map((x, i) => i === ages.length - 1 ? 0 : Math.exp(-Math.exp((x - p.m) / p.b) * (Math.exp(1 / p.b) - 1)));
    const coef = (p, s, ann) => { const n = ages.length, a = new Array(n).fill(1), c = new Array(n).fill(1);
      for (let t = n - 2; t >= 0; t--) { const Rt = ann ? R / s[t] : R, k = beta * s[t] * Math.pow(Rt, 1 - p.g) * a[t + 1]; a[t] = Math.pow(1 + Math.pow(k, 1 / p.g), p.g); c[t] = Math.pow(a[t], -1 / p.g); } return { a, c }; };
    const path = (p, s, ann) => { const { c } = coef(p, s, ann); let Wt = 1; const out = []; for (let t = 0; t < ages.length; t++) { out.push(c[t] * Wt); Wt = Wt * (1 - c[t]) * (ann && s[t] > 0 ? R / s[t] : R); } return out; };
    W['annuity'] = W.__line({
      title: 'Consumption in retirement with and without annuities', prefix: 'anu',
      sub: 'Consumption per unit of wealth at 65, conditional on survival, for a CRRA retiree with no bequest motive (riskless real return 2%, discount factor 0.98), and the probability of being alive (Gompertz mortality).',
      legend: [['With fair annuities', 'var(--series1)'], ['Without annuities', 'var(--series2)'], ['Survival probability × 0.1', 'var(--series3)']],
      sliders: [{ id: 'anu-g', key: 'g', label: 'Relative risk aversion γ', min: 1.5, max: 8, step: 0.5, value: 3, fmt: v => v.toFixed(1) },
                { id: 'anu-m', key: 'm', label: 'Modal age of death', min: 80, max: 95, step: 0.5, value: 88, fmt: v => v.toFixed(1) },
                { id: 'anu-b', key: 'b', label: 'Dispersion of age at death', min: 6, max: 14, step: 0.5, value: 10, fmt: v => v.toFixed(1) }],
      x: () => [65, 110], xl: 'Age', yl: 'Consumption / wealth at 65', xf: v => v.toFixed(0), yf: v => pct(v, 1),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.1],
      series: p => { const s = surv(p), A = path(p, s, true), N = path(p, s, false); let S = 1; const a = [], b = [], c = [];
        for (let t = 0; t < ages.length; t++) { a.push([ages[t], A[t]]); b.push([ages[t], N[t]]); c.push([ages[t], 0.1 * S]); S *= s[t]; }
        return [{ pts: c, color: 'var(--series3)', width: 2, dash: '5 4' }, { pts: b, color: 'var(--series2)', width: 2.5 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const s = surv(p); let price = 0, S = 1, le = 0; for (let t = 0; t < ages.length; t++) { price += S / Math.pow(R, t); le += S; S *= s[t]; }
        const aA = coef(p, s, true).a[0], aN = coef(p, s, false).a[0];
        return [['Life expectancy at 65', (le - 0.5).toFixed(1) + ' years'], ['Fair payout rate', pct(1 / price, 2), true], ['Mortality credit at 80 / 95', pct(R / s[15] - R, 1) + ' / ' + pct(R / s[30] - R, 1)], ['Annuity equivalent wealth', Math.pow(aA / aN, 1 / (1 - p.g)).toFixed(3), true]]; },
      tip: (p, x) => { const s = surv(p), t = Math.min(Math.max(Math.round(x) - 65, 0), ages.length - 1); return `age <b>${t + 65}</b><br>with ${pct(path(p, s, true)[t], 2)} · without ${pct(path(p, s, false)[t], 2)}`; }
    });
  }


  /* @@I-5-5@@ */
  /* I.5.5  Underdiversification losses and participation thresholds */
  {
    const N = W.__normal, SR = 0.375, sm = 0.16;
    const st = (p, n) => { const sh = Math.sqrt(sm * sm + p.se * p.se / n), mx = SR * sm, srh = mx / sh; return { srh, rsrl: 1 - srh / SR, rl: p.w * (sh * SR - mx), ce: (SR * SR - srh * srh) / (2 * p.g) }; };
    W['household-finance'] = W.__line({
      title: 'The cost of holding few stocks', prefix: 'hhf',
      sub: 'Relative Sharpe ratio loss and return loss (expected return given up relative to an efficient portfolio with the same volatility) for an equally weighted portfolio of n stocks with unit betas; market Sharpe ratio 0.375, volatility 16%.',
      legend: [['Relative Sharpe ratio loss', 'var(--series1)'], ['Return loss (×10)', 'var(--series2)']],
      sliders: [{ id: 'hhf-se', key: 'se', label: 'Idiosyncratic volatility', min: 0.15, max: 0.6, step: 0.01, value: 0.35, fmt: v => pct(v, 0) },
                { id: 'hhf-w', key: 'w', label: 'Risky share of financial wealth', min: 0.1, max: 1, step: 0.05, value: 0.4, fmt: v => pct(v, 0) },
                { id: 'hhf-g', key: 'g', label: 'Risk aversion γ', min: 1, max: 10, step: 0.5, value: 5, fmt: v => v.toFixed(1) },
                { id: 'hhf-F', key: 'F', label: 'Annual participation cost (dollars)', min: 0, max: 500, step: 10, value: 50, fmt: v => v.toFixed(0) }],
      x: () => [1, 100], xl: 'Number of stocks', yl: 'Loss', xf: v => v.toFixed(0), yf: v => pct(v, 0),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.05],
      series: p => { const a = [], b = []; for (let j = 0; j <= 198; j++) { const n = 1 + j / 2, s = st(p, n); a.push([n, s.rsrl]); b.push([n, 10 * s.rl]); }
        return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const Ws = 2 * p.g * p.F / (SR * SR), share = p.F > 0 ? 1 - N.Phi((Math.log(Ws) - Math.log(20000)) / 1.6) : 1, s3 = st(p, 3), s10 = st(p, 10);
        return [['Participation threshold', p.F > 0 ? Ws.toFixed(0) + ' dollars' : 'none'], ['Participants, illustrative distribution', pct(share, 0), true], ['Return loss, 3 / 10 stocks', (1e4 * s3.rl).toFixed(0) + ' / ' + (1e4 * s10.rl).toFixed(0) + ' bp'], ['CE loss, 3 / 10 stocks (rescaled)', (1e4 * s3.ce).toFixed(0) + ' / ' + (1e4 * s10.ce).toFixed(0) + ' bp']]; },
      tip: (p, x) => { const s = st(p, x); return `<b>${x.toFixed(1)} stocks</b><br>Sharpe ${s.srh.toFixed(3)} · return loss ${(1e4 * s.rl).toFixed(0)} bp`; }
    });
  }


  /* @@III-1-1@@ */
  /* III.1.1  Binomial convergence to Black-Scholes */
  {
    const N = W.__normal;
    const bs = p => { const d1 = (Math.log(p.S / 100) + (p.r + p.s * p.s / 2) * p.T) / (p.s * Math.sqrt(p.T)); return p.S * N.Phi(d1) - 100 * Math.exp(-p.r * p.T) * N.Phi(d1 - p.s * Math.sqrt(p.T)); };
    const crr = (p, n) => { const dt = p.T / n, u = Math.exp(p.s * Math.sqrt(dt)), d = 1 / u, R = Math.exp(p.r * dt), q = (R - d) / (u - d); const v = [];
      for (let j = 0; j <= n; j++) v.push(Math.max(p.S * Math.pow(u, n - j) * Math.pow(d, j) - 100, 0));
      for (let k = n; k > 0; k--) for (let j = 0; j < k; j++) v[j] = (q * v[j] + (1 - q) * v[j + 1]) / R; return v[0]; };
    W['binomial'] = W.__line({
      title: 'Binomial prices converge to Black–Scholes', prefix: 'bin',
      sub: 'Price of a European call with strike 100 from a Cox–Ross–Rubinstein tree against the number of steps; the dashed line is the Black–Scholes price.',
      legend: [['Binomial price', 'var(--series1)'], ['Black–Scholes', 'var(--series2)']],
      sliders: [{ id: 'bin-S', key: 'S', label: 'Stock price', min: 70, max: 130, step: 1, value: 100, fmt: v => v.toFixed(0) },
                { id: 'bin-s', key: 's', label: 'Volatility', min: 0.05, max: 0.6, step: 0.01, value: 0.2, fmt: v => pct(v, 0) },
                { id: 'bin-r', key: 'r', label: 'Interest rate', min: 0, max: 0.1, step: 0.0025, value: 0.05, fmt: v => pct(v, 2) },
                { id: 'bin-T', key: 'T', label: 'Maturity (years)', min: 0.1, max: 3, step: 0.1, value: 1, fmt: v => v.toFixed(1) },
                { id: 'bin-n', key: 'n', label: 'Steps (readout)', min: 1, max: 200, step: 1, value: 10, fmt: v => v.toFixed(0) }],
      x: () => [1, 200], xl: 'Number of steps', yl: 'Call price', xf: v => v.toFixed(0), yf: v => v.toFixed(2),
      ylim: (p, ys) => { const b = bs(p), m = Math.max(...ys.map(y => Math.abs(y - b))); return [b - Math.min(m, 0.25 * b + 0.5) * 1.1, b + Math.min(m, 0.25 * b + 0.5) * 1.1]; },
      series: p => { const a = [], b = [], v = bs(p); for (let n = 1; n <= 200; n++) { a.push([n, crr(p, n)]); b.push([n, v]); } return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 1.5 }]; },
      marks: p => [{ x: p.n, y: crr(p, p.n), color: 'var(--series1)' }],
      readout: p => { const b = bs(p), c = crr(p, p.n), dt = p.T / p.n, u = Math.exp(p.s * Math.sqrt(dt)), R = Math.exp(p.r * dt);
        return [['Black–Scholes price', b.toFixed(4)], ['Binomial price', c.toFixed(4), true], ['Error', (c - b).toFixed(4)], ['Risk-neutral q', ((R - 1 / u) / (u - 1 / u)).toFixed(4)]]; },
      tip: (p, x) => `<b>${Math.round(x)} steps</b><br>binomial ${crr(p, Math.max(1, Math.round(x))).toFixed(4)}`
    });
  }


  /* @@III-1-2@@ */
  /* III.1.2  Black-Scholes call price against the stock price */
  {
    const N = W.__normal;
    const g = (p, S) => { const t = p.T, d1 = (Math.log(S / p.K) + (p.r + p.s * p.s / 2) * t) / (p.s * Math.sqrt(t)), d2 = d1 - p.s * Math.sqrt(t);
      const C = S * N.Phi(d1) - p.K * Math.exp(-p.r * t) * N.Phi(d2); return { C, P: C - S + p.K * Math.exp(-p.r * t), D: N.Phi(d1), G: N.phi(d1) / (S * p.s * Math.sqrt(t)), V: S * N.phi(d1) * Math.sqrt(t) }; };
    W['black-scholes'] = W.__line({
      title: 'The Black–Scholes call price', prefix: 'bsm',
      sub: 'Call price against the current stock price, with the payoff at maturity (dashed).',
      legend: [['Call price', 'var(--series1)'], ['Payoff at maturity', 'var(--series2)']],
      sliders: [{ id: 'bsm-K', key: 'K', label: 'Strike', min: 60, max: 140, step: 1, value: 100, fmt: v => v.toFixed(0) },
                { id: 'bsm-s', key: 's', label: 'Volatility σ', min: 0.05, max: 0.8, step: 0.01, value: 0.2, fmt: v => pct(v, 0) },
                { id: 'bsm-r', key: 'r', label: 'Interest rate r', min: 0, max: 0.1, step: 0.0025, value: 0.05, fmt: v => pct(v, 2) },
                { id: 'bsm-T', key: 'T', label: 'Maturity T (years)', min: 0.02, max: 3, step: 0.02, value: 1, fmt: v => v.toFixed(2) },
                { id: 'bsm-S', key: 'S', label: 'Stock price (readout)', min: 50, max: 150, step: 1, value: 100, fmt: v => v.toFixed(0) }],
      x: () => [50, 150], xl: 'Stock price', yl: 'Value', xf: v => v.toFixed(0), yf: v => v.toFixed(0),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.05],
      series: p => { const a = [], b = []; for (let j = 0; j <= 200; j++) { const S = 50 + j / 2; a.push([S, g(p, S).C]); b.push([S, Math.max(S - p.K, 0)]); } return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.S, y: g(p, p.S).C, color: 'var(--series1)' }],
      readout: p => { const q = g(p, p.S); return [['Call', q.C.toFixed(4), true], ['Put (parity)', q.P.toFixed(4)], ['Delta', q.D.toFixed(4)], ['Gamma', q.G.toFixed(4)], ['Vega (per unit σ)', q.V.toFixed(2)]]; },
      tip: (p, x) => `S = <b>${x.toFixed(1)}</b><br>call ${g(p, x).C.toFixed(3)}`
    });
  }


  /* @@III-1-3@@ */
  /* III.1.3  Discrete hedging error and volatility P&L */
  {
    const N = W.__normal;
    const bs = (p, s) => { const d1 = (Math.log(p.S / 100) + (p.r + s * s / 2) * p.T) / (s * Math.sqrt(p.T)); return { C: p.S * N.Phi(d1) - 100 * Math.exp(-p.r * p.T) * N.Phi(d1 - s * Math.sqrt(p.T)), D: N.Phi(d1), G: N.phi(d1) / (p.S * s * Math.sqrt(p.T)), V: p.S * N.phi(d1) * Math.sqrt(p.T) }; };
    W['hedging-error'] = W.__line({
      title: 'Discrete delta-hedging error', prefix: 'hge',
      sub: 'Approximate standard deviation of the hedging error of a delta-hedged call with strike 100 against the number of rebalancings over its life (Kamal–Derman), with the expected profit of a hedged short position when realized volatility differs from the volatility used to price and hedge.',
      legend: [['Hedging error s.d.', 'var(--series1)'], ['Short-option P&L from volatility misestimate', 'var(--series2)']],
      sliders: [{ id: 'hge-S', key: 'S', label: 'Stock price', min: 80, max: 120, step: 1, value: 100, fmt: v => v.toFixed(0) },
                { id: 'hge-s', key: 's', label: 'Implied (hedging) volatility', min: 0.05, max: 0.6, step: 0.01, value: 0.2, fmt: v => pct(v, 0) },
                { id: 'hge-sr', key: 'sr', label: 'Realized volatility', min: 0.05, max: 0.6, step: 0.01, value: 0.25, fmt: v => pct(v, 0) },
                { id: 'hge-T', key: 'T', label: 'Maturity (years)', min: 0.05, max: 1, step: 0.05, value: 0.25, fmt: v => v.toFixed(2) },
                { id: 'hge-r', key: 'r', label: 'Interest rate', min: 0, max: 0.08, step: 0.0025, value: 0.05, fmt: v => pct(v, 2) }],
      x: () => [4, 500], xl: 'Number of rebalancings', yl: 'Value', xf: v => v.toFixed(0), yf: v => v.toFixed(2),
      ylim: (p, ys) => [Math.min(0, ...ys) * 1.1, Math.max(...ys) * 1.1],
      series: p => { const g = bs(p, p.s), pl = -(bs(p, p.sr).C - g.C), a = [], b = []; for (let n = 4; n <= 500; n += 4) { a.push([n, Math.sqrt(Math.PI / 4) * g.V * p.s / Math.sqrt(n)]); b.push([n, pl]); }
        return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const g = bs(p, p.s); return [['Option price', g.C.toFixed(3)], ['Delta / gamma', g.D.toFixed(3) + ' / ' + g.G.toFixed(4)], ['Vega', g.V.toFixed(2)], ['Error s.d., 52 / 252 hedges', (Math.sqrt(Math.PI / 4) * g.V * p.s / Math.sqrt(52)).toFixed(3) + ' / ' + (Math.sqrt(Math.PI / 4) * g.V * p.s / Math.sqrt(252)).toFixed(3), true], ['Expected P&L of hedged short', (-(bs(p, p.sr).C - g.C)).toFixed(3)]]; },
      tip: (p, x) => { const g = bs(p, p.s); return `<b>${x.toFixed(0)} hedges</b><br>error s.d. ${(Math.sqrt(Math.PI / 4) * g.V * p.s / Math.sqrt(x)).toFixed(3)}`; }
    });
  }

  /* @@III-1-4@@ */
  /* III.1.4  American versus European put */
  {
    const N = W.__normal, K = 100;
    const cache = {};
    const tree = p => { const key = [p.s, p.r, p.T].join(); if (cache[key]) return cache[key]; const n = 400, dt = p.T / n, u = Math.exp(p.s * Math.sqrt(dt)), d = 1 / u, R = Math.exp(p.r * dt), q = (R - d) / (u - d);
      const grid = []; for (let j = 0; j <= 180; j++) grid.push(50 + j * 0.5);
      const val = S0 => { let v = []; for (let j = 0; j <= n; j++) v.push(Math.max(K - S0 * Math.pow(u, n - j) * Math.pow(d, j), 0));
        let bnd = null; for (let k = n - 1; k >= 0; k--) { for (let j = 0; j <= k; j++) { const s = S0 * Math.pow(u, k - j) * Math.pow(d, j), c = (q * v[j] + (1 - q) * v[j + 1]) / R, ex = K - s; v[j] = Math.max(c, ex); } } return v[0]; };
      const out = grid.map(S => [S, val(S)]); let B = null; for (const [S, v] of out) if (v <= K - S + 1e-9 && K - S > 0) B = S; return cache[key] = { out, B }; };
    const eur = (p, S) => { const d1 = (Math.log(S / K) + (p.r + p.s * p.s / 2) * p.T) / (p.s * Math.sqrt(p.T)); return K * Math.exp(-p.r * p.T) * N.Phi(-(d1 - p.s * Math.sqrt(p.T))) - S * N.Phi(-d1); };
    W['american-put'] = W.__line({
      title: 'American and European puts', prefix: 'amp',
      sub: 'Put values with strike 100 against the stock price (American put from a 400-step binomial tree); the dotted line is the exercise value K − S. Below the boundary, immediate exercise is optimal.',
      legend: [['American put', 'var(--series1)'], ['European put', 'var(--series2)'], ['Exercise value', 'var(--series3)']],
      sliders: [{ id: 'amp-s', key: 's', label: 'Volatility', min: 0.05, max: 0.6, step: 0.01, value: 0.2, fmt: v => pct(v, 0) },
                { id: 'amp-r', key: 'r', label: 'Interest rate', min: 0.005, max: 0.12, step: 0.005, value: 0.05, fmt: v => pct(v, 1) },
                { id: 'amp-T', key: 'T', label: 'Maturity (years)', min: 0.1, max: 5, step: 0.1, value: 1, fmt: v => v.toFixed(1) }],
      x: () => [50, 140], xl: 'Stock price', yl: 'Put value', xf: v => v.toFixed(0), yf: v => v.toFixed(0),
      ylim: () => [0, 52],
      series: p => { const t = tree(p), b = [], c = []; for (let j = 0; j <= 180; j++) { const S = 50 + j / 2; b.push([S, eur(p, S)]); c.push([S, Math.max(K - S, 0)]); }
        return [{ pts: c, color: 'var(--series3)', width: 1.5, dash: '2 3' }, { pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: t.out, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const t = tree(p); return t.B ? [{ x: t.B, y: K - t.B, color: 'var(--series1)', label: 'exercise boundary' }] : []; },
      readout: p => { const t = tree(p);
        const amv = t.out.reduce((best, x) => Math.abs(x[0] - 100) < Math.abs(best[0] - 100) ? x : best)[1];
        return [['American put at S ≈ 100', amv.toFixed(3), true], ['European put at S = 100', eur(p, 100).toFixed(3)], ['Early-exercise premium', (amv - eur(p, 100)).toFixed(3)], ['Exercise boundary (today)', t.B ? t.B.toFixed(1) : 'below 50']]; },
      tip: (p, x) => `S = <b>${x.toFixed(1)}</b><br>European ${eur(p, x).toFixed(3)}`
    });
  }


  /* @@III-1-5@@ */
  /* III.1.5  Down-and-out call: continuous and discretely monitored barriers */
  {
    const N = W.__normal, S0 = 100;
    const bs = (p, S) => { const d1 = (Math.log(S / p.K) + (p.r + p.s * p.s / 2) * p.T) / (p.s * Math.sqrt(p.T)); return S * N.Phi(d1) - p.K * Math.exp(-p.r * p.T) * N.Phi(d1 - p.s * Math.sqrt(p.T)); };
    const dout = (p, H) => { if (H >= S0) return 0; const lam = 2 * p.r / (p.s * p.s) - 1; return bs(p, S0) - Math.pow(H / S0, lam) * bs(p, H * H / S0); };
    const disc = (p, H) => dout(p, H * Math.exp(-0.5826 * p.s * Math.sqrt(p.T / p.n)));
    W['barrier'] = W.__line({
      title: 'Down-and-out call: continuous and discrete monitoring', prefix: 'bar',
      sub: 'Value of a down-and-out call (spot 100) against the barrier, for continuous monitoring and for monitoring on n dates via the Broadie–Glasserman–Kou continuity correction; the dashed line is the vanilla call. Formulas assume barrier ≤ strike.',
      legend: [['Continuous barrier', 'var(--series1)'], ['Discrete barrier (n dates)', 'var(--series2)'], ['Vanilla call', 'var(--series3)']],
      sliders: [{ id: 'bar-K', key: 'K', label: 'Strike', min: 90, max: 120, step: 1, value: 100, fmt: v => v.toFixed(0) },
                { id: 'bar-s', key: 's', label: 'Volatility', min: 0.05, max: 0.6, step: 0.01, value: 0.2, fmt: v => pct(v, 0) },
                { id: 'bar-r', key: 'r', label: 'Interest rate', min: 0, max: 0.1, step: 0.0025, value: 0.05, fmt: v => pct(v, 2) },
                { id: 'bar-T', key: 'T', label: 'Maturity (years)', min: 0.1, max: 3, step: 0.1, value: 1, fmt: v => v.toFixed(1) },
                { id: 'bar-n', key: 'n', label: 'Monitoring dates n', min: 4, max: 365, step: 1, value: 50, fmt: v => v.toFixed(0) },
                { id: 'bar-H', key: 'H', label: 'Barrier (readout)', min: 50, max: 99, step: 1, value: 90, fmt: v => v.toFixed(0) }],
      x: () => [50, 99], xl: 'Barrier', yl: 'Option value', xf: v => v.toFixed(0), yf: v => v.toFixed(1),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.05],
      series: p => { const a = [], b = [], c = [], v = bs(p, S0); for (let j = 0; j <= 98; j++) { const H = 50 + j / 2; if (H > p.K) continue; a.push([H, dout(p, H)]); b.push([H, disc(p, H)]); c.push([H, v]); }
        return [{ pts: c, color: 'var(--series3)', width: 2, dash: '5 4' }, { pts: b, color: 'var(--series2)', width: 2.5 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => p.H <= p.K ? [{ x: p.H, y: dout(p, p.H), color: 'var(--series1)' }, { x: p.H, y: disc(p, p.H), color: 'var(--series2)' }] : [],
      readout: p => [['Vanilla call', bs(p, S0).toFixed(4)], ['Continuous barrier', dout(p, p.H).toFixed(4)], ['Discrete barrier (corrected)', disc(p, p.H).toFixed(4), true], ['Effective shifted barrier', (p.H * Math.exp(-0.5826 * p.s * Math.sqrt(p.T / p.n))).toFixed(2)]],
      tip: (p, x) => `barrier <b>${x.toFixed(1)}</b><br>continuous ${dout(p, x).toFixed(3)} · discrete ${disc(p, x).toFixed(3)}`
    });
  }


  /* @@III-2-1@@ */
  /* III.2.1  Heston implied volatility smile by Fourier inversion */
  {
    const N = W.__normal, S0 = 100, r = 0.02;
    const c = (a, b) => [a, b], add = (x, y) => [x[0] + y[0], x[1] + y[1]], sub = (x, y) => [x[0] - y[0], x[1] - y[1]], mul = (x, y) => [x[0] * y[0] - x[1] * y[1], x[0] * y[1] + x[1] * y[0]];
    const div = (x, y) => { const d = y[0] * y[0] + y[1] * y[1]; return [(x[0] * y[0] + x[1] * y[1]) / d, (x[1] * y[0] - x[0] * y[1]) / d]; };
    const cexp = x => { const e = Math.exp(x[0]); return [e * Math.cos(x[1]), e * Math.sin(x[1])]; }, clog = x => [Math.log(Math.hypot(x[0], x[1])), Math.atan2(x[1], x[0])];
    const csqrt = x => { const m = Math.hypot(x[0], x[1]), a = Math.sqrt((m + x[0]) / 2), b = Math.sign(x[1] || 1) * Math.sqrt(Math.max((m - x[0]) / 2, 0)); return [a, b]; };
    const sc = (s, x) => [s * x[0], s * x[1]];
    const cf = (u, T, p) => { /* u complex */ const iu = mul(c(0, 1), u), b = sub(c(p.kap, 0), sc(p.rho * p.xi, iu));
      const d = csqrt(add(mul(b, b), sc(p.xi * p.xi, add(iu, mul(u, u))))), g = div(sub(b, d), add(b, d)), e = cexp(sc(-T, d));
      const C = sc(p.kap * p.th / (p.xi * p.xi), sub(sc(T, sub(b, d)), sc(2, clog(div(sub(c(1, 0), mul(g, e)), sub(c(1, 0), g))))));
      const D = mul(sc(1 / (p.xi * p.xi), sub(b, d)), div(sub(c(1, 0), e), sub(c(1, 0), mul(g, e))));
      return cexp(add(add(mul(iu, c(Math.log(S0) + r * T, 0)), C), sc(p.v0, D))); };
    const price = (K, T, p) => { const lk = Math.log(K), phiMi = cf(c(0, -1), T, p); let P1 = 0, P2 = 0; const du = 0.05;
      for (let u = du / 2; u < 120; u += du) { const w = cexp(c(0, -u * lk)), iu = c(0, u);
        P1 += div(mul(w, div(cf(c(u, -1), T, p), phiMi)), iu)[0] * du; P2 += div(mul(w, cf(c(u, 0), T, p)), iu)[0] * du; }
      return S0 * (0.5 + P1 / Math.PI) - K * Math.exp(-r * T) * (0.5 + P2 / Math.PI); };
    const bs = (K, T, s) => { const d1 = (Math.log(S0 / K) + (r + s * s / 2) * T) / (s * Math.sqrt(T)); return S0 * N.Phi(d1) - K * Math.exp(-r * T) * N.Phi(d1 - s * Math.sqrt(T)); };
    const iv = (P, K, T) => { let lo = 1e-3, hi = 2; for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (bs(K, T, m) < P) lo = m; else hi = m; } return (lo + hi) / 2; };
    const cache = {};
    const smile = p => { const key = [p.rho, p.xi, p.T, p.kap, p.v].join(); if (cache[key]) return cache[key]; const q = { kap: p.kap, th: 0.04, xi: p.xi, rho: p.rho, v0: p.v * p.v };
      const out = []; for (let K = 70; K <= 130; K += 5) out.push([K, iv(price(K, p.T, q), K, p.T)]); return cache[key] = out; };
    W['heston-smile'] = W.__line({
      title: 'The Heston implied volatility smile', prefix: 'hsm',
      sub: 'Black–Scholes implied volatility of Heston call prices against the strike (spot 100, rate 2%, long-run volatility 20%), computed by Fourier inversion of the characteristic function.',
      legend: [['Heston implied volatility', 'var(--series1)'], ['Current volatility', 'var(--series2)']],
      sliders: [{ id: 'hsm-rho', key: 'rho', label: 'Correlation ρ', min: -0.95, max: 0.5, step: 0.05, value: -0.7, fmt: v => v.toFixed(2) },
                { id: 'hsm-xi', key: 'xi', label: 'Volatility of variance ξ', min: 0.05, max: 1, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'hsm-kap', key: 'kap', label: 'Mean reversion κ', min: 0.25, max: 6, step: 0.25, value: 2, fmt: v => v.toFixed(2) },
                { id: 'hsm-v', key: 'v', label: 'Current volatility √v₀', min: 0.1, max: 0.5, step: 0.01, value: 0.2, fmt: v => pct(v, 0) },
                { id: 'hsm-T', key: 'T', label: 'Maturity (years)', min: 0.1, max: 2, step: 0.05, value: 0.25, fmt: v => v.toFixed(2) }],
      x: () => [70, 130], xl: 'Strike', yl: 'Implied volatility', xf: v => v.toFixed(0), yf: v => pct(v, 0),
      ylim: (p, ys) => [Math.max(0, Math.min(...ys) - 0.02), Math.max(...ys) + 0.02],
      series: p => { const s = smile(p); return [{ pts: s.map(x => [x[0], p.v]), color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: s, color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const s = smile(p), f = K => s.find(x => x[0] === K)[1]; return [['Implied vol, strike 80', pct(f(80), 1)], ['Implied vol, strike 100', pct(f(100), 1), true], ['Implied vol, strike 120', pct(f(120), 1)], ['Skew (80 minus 120)', pct(f(80) - f(120), 1)], ['Feller condition 2κθ ≥ ξ²', 2 * p.kap * 0.04 >= p.xi * p.xi ? 'holds' : 'fails']]; },
      tip: (p, x) => { const s = smile(p), k = s.reduce((a, b) => Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a); return `strike <b>${k[0]}</b><br>implied vol ${pct(k[1], 2)}`; }
    });
  }


  /* @@III-2-2@@ */
  /* III.2.2  Merton jump-diffusion implied volatility */
  {
    const N = W.__normal, S0 = 100, r = 0.02;
    const bs = (K, T, rr, s) => { const d1 = (Math.log(S0 / K) + (rr + s * s / 2) * T) / (s * Math.sqrt(T)); return S0 * N.Phi(d1) - K * Math.exp(-rr * T) * N.Phi(d1 - s * Math.sqrt(T)); };
    const merton = (K, p) => { const k = Math.exp(p.mj + p.dj * p.dj / 2) - 1, lp = p.lam * (1 + k); let out = 0, w = Math.exp(-lp * p.T);
      for (let n = 0; n < 80; n++) { if (n > 0) w *= lp * p.T / n; const rn = r - p.lam * k + n * Math.log(1 + k) / p.T, sn = Math.sqrt(p.s * p.s + n * p.dj * p.dj / p.T); out += w * bs(K, p.T, rn, sn); } return out; };
    const iv = (P, K, T) => { let lo = 1e-3, hi = 4; for (let k = 0; k < 70; k++) { const m = (lo + hi) / 2; if (bs(K, T, r, m) < P) lo = m; else hi = m; } return (lo + hi) / 2; };
    W['jump-smile'] = W.__line({
      title: 'Implied volatility with jumps (Merton 1976)', prefix: 'jsm',
      sub: 'Black–Scholes implied volatility of jump-diffusion call prices against the strike (spot 100, rate 2%). Jumps are lognormal with the chosen mean and volatility of the log jump.',
      legend: [['Jump-diffusion implied volatility', 'var(--series1)'], ['Diffusion volatility', 'var(--series2)']],
      sliders: [{ id: 'jsm-T', key: 'T', label: 'Maturity (years)', min: 0.02, max: 2, step: 0.01, value: 0.08, fmt: v => v.toFixed(2) },
                { id: 'jsm-lam', key: 'lam', label: 'Jump intensity (per year)', min: 0, max: 2, step: 0.05, value: 0.1, fmt: v => v.toFixed(2) },
                { id: 'jsm-mj', key: 'mj', label: 'Mean log jump', min: -0.4, max: 0.2, step: 0.01, value: -0.2, fmt: v => v.toFixed(2) },
                { id: 'jsm-dj', key: 'dj', label: 'Volatility of log jump', min: 0.01, max: 0.3, step: 0.01, value: 0.1, fmt: v => v.toFixed(2) },
                { id: 'jsm-s', key: 's', label: 'Diffusion volatility', min: 0.05, max: 0.4, step: 0.01, value: 0.15, fmt: v => pct(v, 0) }],
      x: () => [70, 130], xl: 'Strike', yl: 'Implied volatility', xf: v => v.toFixed(0), yf: v => pct(v, 0),
      ylim: (p, ys) => [Math.max(0, Math.min(...ys) - 0.02), Math.min(Math.max(...ys) + 0.02, 1.5)],
      series: p => { const a = [], b = []; for (let K = 70; K <= 130; K += 2.5) { a.push([K, iv(merton(K, p), K, p.T)]); b.push([K, p.s]); } return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const f = K => iv(merton(K, p), K, p.T), k = Math.exp(p.mj + p.dj * p.dj / 2) - 1;
        return [['Implied vol, strike 80', pct(f(80), 1)], ['Implied vol, strike 100', pct(f(100), 1), true], ['Implied vol, strike 120', pct(f(120), 1)], ['Expected jump', pct(k, 1)], ['Variance share of jumps', pct(p.lam * (p.mj * p.mj + p.dj * p.dj) / (p.s * p.s + p.lam * (p.mj * p.mj + p.dj * p.dj)), 0)]]; },
      tip: (p, x) => `strike <b>${x.toFixed(1)}</b><br>implied vol ${pct(iv(merton(x, p), x, p.T), 2)}`
    });
  }


  /* @@III-2-3@@ */
  /* III.2.3  Local volatility from an implied volatility surface (Gatheral form of Dupire) */
  {
    const ivs = (p, k) => p.a + p.b * k + p.c * k * k;
    const w = (p, k, T) => Math.pow(ivs(p, k), 2) * T;
    const loc = (p, k) => { const T = p.T, h = 1e-4, wT = (w(p, k, T + h) - w(p, k, T - h)) / (2 * h), wk = (w(p, k + h, T) - w(p, k - h, T)) / (2 * h), wkk = (w(p, k + h, T) - 2 * w(p, k, T) + w(p, k - h, T)) / (h * h), ww = w(p, k, T);
      const den = 1 - k / ww * wk + 0.25 * (-0.25 - 1 / ww + k * k / (ww * ww)) * wk * wk + 0.5 * wkk; const v = wT / den; return v > 0 ? Math.sqrt(v) : NaN; };
    W['local-vol'] = W.__line({
      title: 'Local volatility implied by the smile', prefix: 'lvs',
      sub: 'Implied volatility σ(k) = a + b·k + c·k² in log-forward-moneyness k, the same at all maturities, and the Dupire local volatility it implies at the chosen maturity.',
      legend: [['Implied volatility', 'var(--series2)'], ['Local volatility', 'var(--series1)']],
      sliders: [{ id: 'lvs-a', key: 'a', label: 'Level a', min: 0.1, max: 0.4, step: 0.01, value: 0.2, fmt: v => pct(v, 0) },
                { id: 'lvs-b', key: 'b', label: 'Skew b', min: -0.4, max: 0.2, step: 0.01, value: -0.1, fmt: v => v.toFixed(2) },
                { id: 'lvs-c', key: 'c', label: 'Curvature c', min: 0, max: 1, step: 0.05, value: 0.2, fmt: v => v.toFixed(2) },
                { id: 'lvs-T', key: 'T', label: 'Maturity (years)', min: 0.05, max: 3, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) }],
      x: () => [-0.4, 0.4], xl: 'Log-forward-moneyness k', yl: 'Volatility', xf: v => v.toFixed(1), yf: v => pct(v, 0),
      ylim: (p, ys) => { const f = ys.filter(isFinite); return [Math.max(0, Math.min(...f) - 0.02), Math.max(...f) + 0.02]; },
      series: p => { const a = [], b = []; for (let j = 0; j <= 80; j++) { const k = -0.4 + j / 100; b.push([k, ivs(p, k)]); const l = loc(p, k); if (isFinite(l)) a.push([k, l]); }
        return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const h = 0.01, si = (ivs(p, h) - ivs(p, -h)) / (2 * h), sl = (loc(p, h) - loc(p, -h)) / (2 * h);
        return [['Local vol at k = −0.2 / 0 / 0.2', [-0.2, 0, 0.2].map(k => isFinite(loc(p, k)) ? pct(loc(p, k), 1) : 'n/a').join(' / ')], ['Implied slope at the money', si.toFixed(3)], ['Local slope at the money', sl.toFixed(3), true], ['Ratio', (sl / si).toFixed(2)]]; },
      tip: (p, x) => `k = <b>${x.toFixed(2)}</b><br>implied ${pct(ivs(p, x), 1)} · local ${isFinite(loc(p, x)) ? pct(loc(p, x), 1) : 'n/a'}`
    });
  }

  /* @@III-2-4@@ */
  /* III.2.4  Risk-neutral density from a smile (Breeden-Litzenberger) */
  {
    const N = W.__normal, S0 = 100, r = 0.02;
    const ivs = (p, k) => p.a + p.b * k + p.c * k * k;
    const call = (p, K) => { const F = S0 * Math.exp(r * p.T), s = ivs(p, Math.log(K / F)), d1 = (Math.log(F / K) + s * s * p.T / 2) / (s * Math.sqrt(p.T)); return Math.exp(-r * p.T) * (F * N.Phi(d1) - K * N.Phi(d1 - s * Math.sqrt(p.T))); };
    const dens = p => { const h = 0.25, out = []; for (let K = 40.25; K <= 199.75; K += h) out.push([K, Math.exp(r * p.T) * (call(p, K - h) - 2 * call(p, K) + call(p, K + h)) / (h * h)]); return out; };
    const logn = (p, K) => { const F = S0 * Math.exp(r * p.T), s = p.a, z = (Math.log(K / F) + s * s * p.T / 2) / (s * Math.sqrt(p.T)); return N.phi(z) / (K * s * Math.sqrt(p.T)); };
    W['rnd'] = W.__line({
      title: 'Risk-neutral density from the smile', prefix: 'rnd',
      sub: 'Density of the index at maturity implied by call prices with implied volatility a + b·k + c·k² (Breeden–Litzenberger), against the lognormal with volatility a. Spot 100, rate 2%.',
      legend: [['Risk-neutral density from smile', 'var(--series1)'], ['Lognormal (Black–Scholes)', 'var(--series2)']],
      sliders: [{ id: 'rnd-a', key: 'a', label: 'At-the-money volatility a', min: 0.1, max: 0.4, step: 0.01, value: 0.2, fmt: v => pct(v, 0) },
                { id: 'rnd-b', key: 'b', label: 'Skew b', min: -0.4, max: 0.2, step: 0.01, value: -0.1, fmt: v => v.toFixed(2) },
                { id: 'rnd-c', key: 'c', label: 'Curvature c', min: 0, max: 1, step: 0.05, value: 0.2, fmt: v => v.toFixed(2) },
                { id: 'rnd-T', key: 'T', label: 'Maturity (years)', min: 0.1, max: 2, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) }],
      x: () => [40, 180], xl: 'Index level at maturity', yl: 'Density', xf: v => v.toFixed(0), yf: v => v.toFixed(3),
      ylim: (p, ys) => [Math.min(0, ...ys), Math.max(...ys) * 1.08],
      series: p => { const d = dens(p).filter(x => x[0] >= 40 && x[0] <= 180), l = d.map(x => [x[0], logn(p, x[0])]); return [{ pts: l, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: d, color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const d = dens(p), F = S0 * Math.exp(r * p.T); let m0 = 0, m1 = 0, pl = 0, neg = false; for (const [K, q] of d) { m0 += q * 0.25; m1 += K * q * 0.25; if (K < 0.8 * F) pl += q * 0.25; if (q < -1e-9) neg = true; }
        const mu = m1 / m0; let m2 = 0, m3 = 0, m4 = 0; for (const [K, q] of d) { const e = K - mu; m2 += e * e * q * 0.25; m3 += e * e * e * q * 0.25; m4 += e * e * e * e * q * 0.25; } m2 /= m0; m3 /= m0; m4 /= m0;
        const zl = (Math.log(0.8) + p.a * p.a * p.T / 2) / (p.a * Math.sqrt(p.T));
        return [['P(fall > 20%), smile / lognormal', pct(pl / m0, 2) + ' / ' + pct(N.Phi(zl), 2), true], ['Skewness', (m3 / Math.pow(m2, 1.5)).toFixed(3)], ['Kurtosis', (m4 / (m2 * m2)).toFixed(3)], ['Static arbitrage', neg ? 'negative density: arbitrage' : 'none detected']]; },
      tip: (p, x) => `level <b>${x.toFixed(1)}</b><br>lognormal density ${logn(p, x).toFixed(4)}`
    });
  }

  /* @@III-2-5@@ */
  /* III.2.5  Variance risk premium: physical and risk-adjusted distributions of realized variance */
  {
    const draws = (() => { /* deterministic pseudo-random sample of monthly realized variance from a Heston variance process */
      let a = 12345; const rnd = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
      const gauss = () => { let u = 0, v = 0; while (u === 0) u = rnd(); v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
      const gam = (k) => { /* Marsaglia-Tsang for shape k (boost for k < 1) */ const boost = k < 1 ? Math.pow(rnd(), 1 / k) : 1, a = k < 1 ? k + 1 : k, d = a - 1 / 3, c = 1 / Math.sqrt(9 * d);
        for (;;) { let x, v; do { x = gauss(); v = 1 + c * x; } while (v <= 0); v = v * v * v; const u = rnd(); if (Math.log(u) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v * boost; } };
      const kP = 4, thP = 0.03, xi = 0.6, out = [];
      for (let m = 0; m < 20000; m++) { let v = gam(2 * kP * thP / (xi * xi)) * xi * xi / (2 * kP), rv = 0; for (let d = 0; d < 21; d++) { const vp = Math.max(v, 0); rv += vp / 21; v += kP * (thP - vp) / 252 + xi * Math.sqrt(vp / 252) * gauss(); } out.push(rv); }
      return out; })();
    const tilt = g => { let w = 0, wr = 0; const ws = draws.map(x => Math.exp(g * x)); for (let i = 0; i < draws.length; i++) { w += ws[i]; wr += ws[i] * draws[i]; } return { ws, w, EQ: wr / w }; };
    const EP = draws.reduce((a, b) => a + b, 0) / draws.length;
    const hist = (ws, w) => { const bins = 40, top = 0.15, h = top / bins, c = new Array(bins).fill(0); for (let i = 0; i < draws.length; i++) { const b = Math.floor(draws[i] / h); if (b < bins) c[b] += ws ? ws[i] / w : 1 / draws.length; } return c.map((x, j) => [(j + 0.5) * h, x / h]); };
    W['variance-premium'] = W.__line({
      title: 'The variance risk premium', prefix: 'vrp',
      sub: 'Distribution of one-month realized variance (annualized) under the physical measure and under a pricing kernel proportional to exp(γᵥ·RV), which overweights high-variance months. Physical dynamics: Heston variance with long-run volatility 17.3%.',
      legend: [['Physical density', 'var(--series2)'], ['Risk-adjusted density', 'var(--series1)']],
      sliders: [{ id: 'vrp-g', key: 'g', label: 'Kernel tilt γᵥ', min: 0, max: 20, step: 0.5, value: 8, fmt: v => v.toFixed(1) }],
      x: () => [0, 0.15], xl: 'Realized variance (annualized)', yl: 'Density', xf: v => v.toFixed(2), yf: v => v.toFixed(0),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.05],
      series: p => { const t = tilt(p.g); return [{ pts: hist(null), color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: hist(t.ws, t.w), color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const t = tilt(p.g); let m = 0, s2 = 0, s3 = 0; const pn = draws.map(x => (t.EQ - x) / t.EQ); for (const x of pn) m += x; m /= pn.length; for (const x of pn) { s2 += (x - m) ** 2; s3 += (x - m) ** 3; } s2 /= pn.length; s3 /= pn.length;
        return [['Expected variance, physical / risk-neutral', EP.toFixed(4) + ' / ' + t.EQ.toFixed(4)], ['Premium in volatility points', pct(Math.sqrt(t.EQ) - Math.sqrt(EP), 2), true], ['Implied / realized variance', (t.EQ / EP).toFixed(2)], ['Short swap Sharpe (annual) / skewness', (m / Math.sqrt(s2) * Math.sqrt(12)).toFixed(2) + ' / ' + (s3 / Math.pow(s2, 1.5)).toFixed(2)]]; },
      tip: (p, x) => `variance <b>${x.toFixed(3)}</b> (volatility ${pct(Math.sqrt(x), 1)})`
    });
  }


  /* @@III-2-6@@ */
  /* III.2.6  Recovery theorem and its limits */
  {
    const N = W.__normal, n = 9, se = 0.02, beta = 0.97;
    const solve = p => {
      const sd = se / Math.sqrt(1 - p.rho * p.rho), y = [], P = [], A = [];
      for (let i = 0; i < n; i++) y.push(-3 * sd + 6 * sd * i / (n - 1));
      const h = y[1] - y[0];
      for (let i = 0; i < n; i++) { const row = []; let prev = 0; for (let j = 0; j < n; j++) { const c = j === n - 1 ? 1 : N.Phi((y[j] + h / 2 - p.rho * y[i]) / se); row.push(c - prev); prev = c; } P.push(row); }
      for (let i = 0; i < n; i++) A.push(P[i].map((q, j) => q * beta * Math.exp(-p.g * ((1 - p.w) * (y[j] - y[i]) + p.w * (0.02 + y[j])))));
      let z = new Array(n).fill(1), lam = 1;
      for (let k = 0; k < 3000; k++) { const nz = A.map(r => r.reduce((s, a, j) => s + a * z[j], 0)); lam = nz[0] / z[0]; const s = nz.reduce((a, b) => a + b, 0); z = nz.map(v => v / s); }
      const Ph = A.map((r, i) => r.map((a, j) => a * z[j] / (lam * z[i])));
      const stat = Q => { let pi = new Array(n).fill(1 / n); for (let k = 0; k < 3000; k++) pi = pi.map((_, j) => pi.reduce((s, q, i) => s + q * Q[i][j], 0)); return pi; };
      let err = 0; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) err = Math.max(err, Math.abs(Ph[i][j] - P[i][j]));
      return { g: y.map(v => 0.02 + v), pt: stat(P), pr: stat(Ph), lam, err };
    };
    W['recovery'] = W.__line({
      title: 'What the recovery theorem recovers', prefix: 'recovery',
      sub: 'True and recovered stationary distributions of the state 0.02 + y, where y follows a nine-state AR(1) and a share w of consumption shocks is permanent. Recovery applies the Perron–Frobenius eigenvector to the state-price matrix; at w = 0 the kernel is transition independent.',
      legend: [['True distribution', 'var(--series2)'], ['Recovered distribution', 'var(--series1)']],
      sliders: [{ id: 'recovery-g', key: 'g', label: 'Risk aversion γ', min: 1, max: 10, step: 0.5, value: 3, fmt: v => v.toFixed(1) },
                { id: 'recovery-rho', key: 'rho', label: 'Persistence ρ', min: 0, max: 0.9, step: 0.05, value: 0.7, fmt: v => v.toFixed(2) },
                { id: 'recovery-w', key: 'w', label: 'Share of permanent shocks w', min: 0, max: 1, step: 0.05, value: 1, fmt: v => v.toFixed(2) }],
      x: p => { const s = solve(p); return [s.g[0] * 100, s.g[n - 1] * 100]; }, xl: 'State: growth rate 0.02 + y (percent)', yl: 'Probability', xf: v => v.toFixed(1), yf: v => v.toFixed(2),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.1],
      series: p => { const s = solve(p); return [{ pts: s.g.map((g, i) => [g * 100, s.pt[i]]), color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: s.g.map((g, i) => [g * 100, s.pr[i]]), color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const s = solve(p); return s.g.map((g, i) => ({ x: g * 100, y: s.pr[i], color: 'var(--series1)' })); },
      readout: p => { const s = solve(p), mt = s.g.reduce((a, g, i) => a + g * s.pt[i], 0), mr = s.g.reduce((a, g, i) => a + g * s.pr[i], 0);
        return [['Mean of state, true / recovered', pct(mt, 2) + ' / ' + pct(mr, 2), true], ['Probability of lowest state, true / recovered', pct(s.pt[0], 2) + ' / ' + pct(s.pr[0], 2)], ['Recovered discount factor (true 0.97)', s.lam.toFixed(4)], ['Largest error in transition probabilities', s.err < 1e-6 ? s.err.toExponential(1) : s.err.toFixed(4)]]; },
      tip: (p, x) => { const s = solve(p); let k = 0; for (let i = 0; i < n; i++) if (Math.abs(s.g[i] * 100 - x) < Math.abs(s.g[k] * 100 - x)) k = i; return `state <b>${(s.g[k] * 100).toFixed(2)}%</b><br>true ${pct(s.pt[k], 2)}, recovered ${pct(s.pr[k], 2)}`; }
    });
  }


  /* @@III-3-1@@ */
  /* III.3.1  Bond pricing, forward rates, duration and convexity */
  {
    const tau = 2;
    const yz = (p, T) => { const x = T / tau, L = (1 - Math.exp(-x)) / x; return p.b0 + p.b1 * L + p.b2 * (L - Math.exp(-x)); };
    const fw = (p, T) => { const x = T / tau; return p.b0 + p.b1 * Math.exp(-x) + p.b2 * x * Math.exp(-x); };
    const bond = (p, s) => { let B = 0; for (let t = 1; t <= 10; t++) B += (t === 10 ? 1.04 : 0.04) * Math.exp(-(yz(p, t) + s) * t); return B; };
    const dc = p => { const B = bond(p, 0); let D = 0, C = 0; for (let t = 1; t <= 10; t++) { const w = (t === 10 ? 1.04 : 0.04) * Math.exp(-yz(p, t) * t) / B; D += w * t; C += w * t * t; } return [B, D, C]; };
    W['yield-curve'] = W.__line({
      title: 'Zero and forward curves, duration and convexity', prefix: 'yield-curve',
      sub: 'Nelson–Siegel zero-coupon yield and instantaneous forward curves (decay 2 years), with the response of a ten-year 4% annual-coupon bond to a parallel shift in zero yields.',
      legend: [['Zero yield', 'var(--series1)'], ['Instantaneous forward', 'var(--series2)']],
      sliders: [{ id: 'yield-curve-b0', key: 'b0', label: 'Level β₀', min: 0.01, max: 0.08, step: 0.0025, value: 0.045, fmt: v => pct(v, 2) },
                { id: 'yield-curve-b1', key: 'b1', label: 'Slope β₁', min: -0.04, max: 0.03, step: 0.0025, value: -0.02, fmt: v => pct(v, 2) },
                { id: 'yield-curve-b2', key: 'b2', label: 'Curvature β₂', min: -0.04, max: 0.04, step: 0.0025, value: -0.01, fmt: v => pct(v, 2) },
                { id: 'yield-curve-s', key: 's', label: 'Parallel shift (bp)', min: -300, max: 300, step: 25, value: 100, fmt: v => v.toFixed(0) }],
      x: () => [0.05, 30], xl: 'Maturity (years)', yl: 'Rate', xf: v => v.toFixed(0), yf: v => pct(v, 1),
      ylim: (p, ys) => [Math.min(0, ...ys), Math.max(...ys) * 1.1],
      series: p => { const z = [], f = []; for (let T = 0.05; T <= 30.001; T += 0.1) { z.push([T, yz(p, T)]); f.push([T, fw(p, T)]); } return [{ pts: f, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: z, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: 10, y: yz(p, 10), color: 'var(--series1)', label: '10y' }],
      readout: p => { const [B, D, C] = dc(p), s = p.s / 1e4, ex = bond(p, s) / B - 1;
        return [['Ten-year zero yield / forward', pct(yz(p, 10), 2) + ' / ' + pct(fw(p, 10), 2)], ['Bond duration / convexity', D.toFixed(2) + ' / ' + C.toFixed(1)], ['Return: exact', pct(ex, 2), true], ['Duration only / with convexity', pct(-D * s, 2) + ' / ' + pct(-D * s + 0.5 * C * s * s, 2)]]; },
      tip: (p, x) => `maturity <b>${x.toFixed(1)}</b> years<br>zero ${pct(yz(p, x), 2)}, forward ${pct(fw(p, x), 2)}`
    });
  }


  /* @@III-3-2@@ */
  /* III.3.2  The expectations hypothesis and its failure */
  {
    const mu = 0.05, sr = 0.015, lam0 = -0.3;
    const solve = p => {
      const B = [[0, 0]], A = [0];
      for (let n = 0; n < 10; n++) { const b = B[n]; A.push(A[n] + b[0] * (-sr * lam0) + 0.5 * (b[0] * b[0] * sr * sr + b[1] * b[1] * p.sz * p.sz) - mu); B.push([b[0] * p.pr - 1, b[0] * sr + b[1] * p.pz]); }
      const V = [sr * sr / (1 - p.pr * p.pr), p.sz * p.sz / (1 - p.pz * p.pz)], Phi = [p.pr, p.pz];
      const q = (u, v) => u[0] * V[0] * v[0] + u[1] * V[1] * v[1], yl = n => [-B[n][0] / n, -B[n][1] / n];
      const cs = []; for (let n = 2; n <= 10; n++) { const c = [(yl(n)[0] - yl(1)[0]) / (n - 1), (yl(n)[1] - yl(1)[1]) / (n - 1)], a = [yl(n - 1)[0] * Phi[0] - yl(n)[0], yl(n - 1)[1] * Phi[1] - yl(n)[1]]; cs.push([n, q(a, c) / q(c, c)]); }
      const n = 5, fwd = [B[n - 1][0] - B[n][0] + B[1][0], B[n - 1][1] - B[n][1] + B[1][1]], erx = [B[n - 1][0] * Phi[0] - B[n][0] + B[1][0], B[n - 1][1] * Phi[1] - B[n][1] + B[1][1]];
      const vrx = q(erx, erx) + B[n - 1][0] * B[n - 1][0] * sr * sr + B[n - 1][1] * B[n - 1][1] * p.sz * p.sz;
      return { cs, fb: q(erx, fwd) / q(fwd, fwd), r2: q(erx, fwd) * q(erx, fwd) / q(fwd, fwd) / vrx, spr: -A[10] / 10 - (-A[1]) };
    };
    W['eh-slopes'] = W.__line({
      title: 'Campbell–Shiller slopes under a time-varying term premium', prefix: 'eh-slopes',
      sub: 'Population slopes of y(n−1, t+1) − y(n, t) on the scaled spread (y(n) − y(1))/(n − 1), in a Gaussian model whose price of interest-rate risk moves with a separate factor z. Annual periods; the expectations hypothesis implies a slope of one.',
      legend: [['Model with time-varying premium', 'var(--series1)'], ['Expectations hypothesis', 'var(--series2)']],
      sliders: [{ id: 'eh-slopes-sz', key: 'sz', label: 'Volatility of premium factor', min: 0, max: 0.6, step: 0.02, value: 0.3, fmt: v => v.toFixed(2) },
                { id: 'eh-slopes-pz', key: 'pz', label: 'Persistence of premium factor', min: 0, max: 0.95, step: 0.05, value: 0.8, fmt: v => v.toFixed(2) },
                { id: 'eh-slopes-pr', key: 'pr', label: 'Persistence of short rate', min: 0.5, max: 0.98, step: 0.01, value: 0.9, fmt: v => v.toFixed(2) }],
      x: () => [2, 10], xl: 'Maturity n (years)', yl: 'Slope φₙ', xf: v => v.toFixed(0), yf: v => v.toFixed(1),
      ylim: (p, ys) => [Math.min(-1.5, ...ys) - 0.1, 1.3],
      series: p => { const s = solve(p); return [{ pts: [[2, 1], [10, 1]], color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: s.cs, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => solve(p).cs.map(([n, v]) => ({ x: n, y: v, color: 'var(--series1)' })),
      readout: p => { const s = solve(p); return [['Slope at 2 / 10 years', s.cs[0][1].toFixed(2) + ' / ' + s.cs[8][1].toFixed(2), true], ['Fama–Bliss slope at 5 years', (s.fb + 0).toFixed(2)], ['Fama–Bliss R² at 5 years', pct(s.r2, 1)], ['Average 10y minus 1y yield', pct(s.spr, 2)]]; },
      tip: (p, x) => { const s = solve(p), k = Math.min(8, Math.max(0, Math.round(x) - 2)); return `maturity <b>${s.cs[k][0]}</b> years<br>slope ${s.cs[k][1].toFixed(2)}`; }
    });
  }


  /* @@III-3-3@@ */
  /* III.3.3  Short-rate models: Vasicek and CIR */
  {
    const N = W.__normal;
    const yv = (p, t) => { const B = (1 - Math.exp(-p.k * t)) / p.k, A = (p.th - p.s * p.s / (2 * p.k * p.k)) * (B - t) - p.s * p.s * B * B / (4 * p.k); return (B * p.r0 - A) / t; };
    const yc = (p, t) => { const sc = p.s / Math.sqrt(p.th), g = Math.sqrt(p.k * p.k + 2 * sc * sc), e = Math.exp(g * t) - 1, den = (g + p.k) * e + 2 * g, B = 2 * e / den, A = (2 * p.k * p.th / (sc * sc)) * Math.log(2 * g * Math.exp((p.k + g) * t / 2) / den); return (B * p.r0 - A) / t; };
    W['short-rate'] = W.__line({
      title: 'Yield curves in the Vasicek and CIR models', prefix: 'short-rate',
      sub: 'Zero-coupon yields from the closed-form bond prices. Risk-neutral dynamics dr = κ(θ − r)dt + σ dW (Vasicek) and dr = κ(θ − r)dt + (σ/√θ)√r dW (CIR), which share their volatility at r = θ.',
      legend: [['Vasicek', 'var(--series1)'], ['Cox–Ingersoll–Ross', 'var(--series2)']],
      sliders: [{ id: 'short-rate-k', key: 'k', label: 'Mean reversion κ', min: 0.05, max: 1.5, step: 0.05, value: 0.3, fmt: v => v.toFixed(2) },
                { id: 'short-rate-th', key: 'th', label: 'Long-run mean θ', min: 0.005, max: 0.08, step: 0.0025, value: 0.04, fmt: v => pct(v, 2) },
                { id: 'short-rate-s', key: 's', label: 'Volatility σ', min: 0.002, max: 0.03, step: 0.001, value: 0.01, fmt: v => pct(v, 1) },
                { id: 'short-rate-r0', key: 'r0', label: 'Current short rate', min: 0, max: 0.1, step: 0.0025, value: 0.02, fmt: v => pct(v, 2) }],
      x: () => [0.05, 30], xl: 'Maturity (years)', yl: 'Zero yield', xf: v => v.toFixed(0), yf: v => pct(v, 1),
      ylim: (p, ys) => [Math.min(0, ...ys), Math.max(...ys) * 1.1 + 0.002],
      series: p => { const a = [], b = []; for (let t = 0.05; t <= 30.001; t += 0.1) { a.push([t, yv(p, t)]); b.push([t, yc(p, t)]); } return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: 10, y: yv(p, 10), color: 'var(--series1)', label: '10y' }],
      readout: p => { const sc = p.s / Math.sqrt(p.th), g = Math.sqrt(p.k * p.k + 2 * sc * sc), m1 = p.th + (p.r0 - p.th) * Math.exp(-p.k), sd1 = p.s * Math.sqrt((1 - Math.exp(-2 * p.k)) / (2 * p.k));
        return [['Long-run yield, Vasicek / CIR', pct(p.th - p.s * p.s / (2 * p.k * p.k), 2) + ' / ' + pct(2 * p.k * p.th / (p.k + g), 2), true], ['Ten-year yield, Vasicek / CIR', pct(yv(p, 10), 2) + ' / ' + pct(yc(p, 10), 2)], ['Vasicek P(r < 0) in one year', pct(N.Phi(-m1 / sd1), 2)], ['CIR Feller ratio 2κθ/σc²', (2 * p.k * p.th / (sc * sc)).toFixed(1)]]; },
      tip: (p, x) => `maturity <b>${x.toFixed(1)}</b> years<br>Vasicek ${pct(yv(p, x), 2)}, CIR ${pct(yc(p, x), 2)}`
    });
  }

  /* @@III-3-4@@ */
  /* III.3.4  Affine term structure models */
  {
    const S = [0.003, 0.004, 0.006], d1 = [1, 1, 0], lam0 = -0.09, d0 = 0.04;
    const mul = (a, b) => a.map((r, i) => b[0].map((_, j) => r.reduce((s, v, k) => s + v * b[k][j], 0)));
    const tr = a => a[0].map((_, j) => a.map(r => r[j]));
    const vm = (v, M) => M[0].map((_, j) => v.reduce((s, x, k) => s + x * M[k][j], 0));
    const solve = p => {
      const KQ = [[p.lq, 0, 0], [0, p.ps, p.psi], [0, 0, p.ps]], KP = [[p.lp, 0, 0], [0, p.ps, p.psi], [0, 0, p.ps]];
      let B = [0, 0, 0], A = 0; const load = [];
      for (let n = 0; n < 120; n++) { const bS = B.map((b, i) => b * S[i]); A += -bS[0] * lam0 + 0.5 * bS.reduce((s, x) => s + x * x, 0) - d0 / 12; B = vm(B, KQ).map((v, i) => v - d1[i] / 12); load.push([(n + 1) / 12, B.map(b => -12 * b / (n + 1))]); }
      let e = d1.slice(), ex = [0, 0, 0]; for (let i = 0; i < 120; i++) { ex = ex.map((x, k) => x + e[k] / 120); e = vm(e, KP); }
      const tl = load[119][1].map((b, k) => b - ex[k]);
      let V = [[S[0] ** 2, 0, 0], [0, S[1] ** 2, 0], [0, 0, S[2] ** 2]], M = KP;            // doubling algorithm for the stationary covariance
      for (let j = 0; j < 30; j++) { V = V.map((r, i) => r.map((v, k) => v + mul(mul(M, V), tr(M))[i][k])); M = mul(M, M); }
      const sd = Math.sqrt(Math.max(0, vm(tl, V).reduce((s, x, k) => s + x * tl[k], 0)));
      return { load, tp: -12 * A / 120 - d0, sd };
    };
    W['affine-loadings'] = W.__line({
      title: 'Yield loadings in a three-factor affine model', prefix: 'affine-loadings',
      sub: 'Loadings b(n) of yields on level, slope and curvature, the average of risk-neutral expected short rates. Monthly Gaussian model, short rate 0.04 + L + S, curvature feeding the slope.',
      legend: [['Level', 'var(--series1)'], ['Slope', 'var(--series2)'], ['Curvature', 'var(--series3)']],
      sliders: [{ id: 'affine-loadings-lq', key: 'lq', label: 'Level persistence, risk-neutral', min: 0.95, max: 0.999, step: 0.001, value: 0.997, fmt: v => v.toFixed(3) },
                { id: 'affine-loadings-lp', key: 'lp', label: 'Level persistence, physical', min: 0.95, max: 0.999, step: 0.001, value: 0.99, fmt: v => v.toFixed(3) },
                { id: 'affine-loadings-ps', key: 'ps', label: 'Slope and curvature persistence', min: 0.8, max: 0.99, step: 0.01, value: 0.95, fmt: v => v.toFixed(2) },
                { id: 'affine-loadings-psi', key: 'psi', label: 'Curvature feeding slope', min: 0, max: 0.1, step: 0.005, value: 0.04, fmt: v => v.toFixed(3) }],
      x: () => [0, 10], xl: 'Maturity (years)', yl: 'Loading', xf: v => v.toFixed(0), yf: v => v.toFixed(2),
      ylim: (p, ys) => [0, 1.05],
      series: p => { const s = solve(p); return [0, 1, 2].map(k => ({ pts: s.load.map(([t, b]) => [t, b[k]]), color: `var(--series${k + 1})`, width: 2.5, dash: k === 2 ? '5 4' : undefined })); },
      marks: () => [],
      readout: p => { const s = solve(p), b = s.load[119][1]; return [['Ten-year loadings L / S / C', b.map(v => v.toFixed(2)).join(' / ')], ['Ten-year term premium, mean', pct(s.tp, 2), true], ['Ten-year term premium, std. dev.', pct(s.sd, 2)]]; },
      tip: (p, x) => { const s = solve(p), k = Math.min(119, Math.max(0, Math.round(x * 12) - 1)), b = s.load[k][1]; return `maturity <b>${s.load[k][0].toFixed(2)}</b> years<br>L ${b[0].toFixed(3)}, S ${b[1].toFixed(3)}, C ${b[2].toFixed(3)}`; }
    });
  }


  /* @@III-3-5@@ */
  /* III.3.5  HJM and market models: caplet smiles */
  {
    const N = W.__normal, dl = 1;
    const y0 = T => { const x = Math.max(T, 1e-9) / 2, L = (1 - Math.exp(-x)) / x; return 0.045 - 0.02 * L - 0.01 * (L - Math.exp(-x)); };
    const P0 = T => Math.exp(-y0(T) * T);
    const hw = (p, K) => { const Bk = (1 - Math.exp(-p.k * dl)) / p.k, sp = p.s * Math.sqrt((1 - Math.exp(-2 * p.k * p.T)) / (2 * p.k)) * Bk, Kp = 1 / (1 + dl * K), h = Math.log(P0(p.T + dl) / (P0(p.T) * Kp)) / sp + sp / 2; return (1 + dl * K) * (Kp * P0(p.T) * N.Phi(-h + sp) - P0(p.T + dl) * N.Phi(-h)); };
    const fwd = p => (P0(p.T) / P0(p.T + dl) - 1) / dl;
    const black = (p, F, K, v) => { const d1 = (Math.log(F / K) + 0.5 * v * v * p.T) / (v * Math.sqrt(p.T)); return dl * P0(p.T + dl) * (F * N.Phi(d1) - K * N.Phi(d1 - v * Math.sqrt(p.T))); };
    const iv = (p, F, K) => { const target = hw(p, K); let lo = 1e-4, hi = 3; for (let i = 0; i < 60; i++) { const m = 0.5 * (lo + hi); if (black(p, F, K, m) > target) hi = m; else lo = m; } return 0.5 * (lo + hi); };
    const smile = p => { const F = fwd(p), out = []; for (let K = Math.max(0.0025, F - 0.02); K <= F + 0.03 + 1e-9; K += 0.001) out.push([K, iv(p, F, K)]); return out; };
    W['caplet-smile'] = W.__line({
      title: 'Caplet volatilities in Gaussian and lognormal models', prefix: 'caplet-smile',
      sub: 'Black volatilities implied by one-year caplet prices in the Gaussian HJM (Hull–White) model, across strikes, against the flat volatility of a lognormal market model with the same at-the-money price. Initial curve: the Nelson–Siegel curve of the bond-pricing entry.',
      legend: [['Gaussian HJM, implied Black volatility', 'var(--series1)'], ['Lognormal market model', 'var(--series2)']],
      sliders: [{ id: 'caplet-smile-s', key: 's', label: 'Forward-rate volatility σ', min: 0.002, max: 0.02, step: 0.001, value: 0.01, fmt: v => pct(v, 1) },
                { id: 'caplet-smile-k', key: 'k', label: 'Mean reversion κ', min: 0.01, max: 0.5, step: 0.01, value: 0.1, fmt: v => v.toFixed(2) },
                { id: 'caplet-smile-T', key: 'T', label: 'Caplet expiry (years)', min: 1, max: 9, step: 0.5, value: 5, fmt: v => v.toFixed(1) }],
      x: p => { const F = fwd(p); return [Math.max(0.0025, F - 0.02), F + 0.03]; }, xl: 'Strike', yl: 'Black volatility', xf: v => pct(v, 1), yf: v => pct(v, 0),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.15],
      series: p => { const s = smile(p), F = fwd(p), a = iv(p, F, F); return [{ pts: [[s[0][0], a], [s[s.length - 1][0], a]], color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: s, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const F = fwd(p); return [{ x: F, y: iv(p, F, F), color: 'var(--series1)', label: 'ATM' }]; },
      readout: p => { const F = fwd(p), c = hw(p, F); return [['Forward rate', pct(F, 2)], ['At-the-money caplet, per 100', (c * 100).toFixed(3), true], ['At-the-money Black volatility', pct(iv(p, F, F), 1)], ['Normal volatility (bp a year)', (c / (dl * P0(p.T + dl) * Math.sqrt(p.T) * N.phi(0)) * 1e4).toFixed(1)]]; },
      tip: (p, x) => `strike <b>${pct(x, 2)}</b><br>Black volatility ${pct(iv(p, fwd(p), x), 2)}`
    });
  }

  /* @@III-3-6@@ */
  /* III.3.6  Bond risk premia: the return-forecasting regression in small samples */
  {
    const KP = [[0.99, 0, 0], [0, 0.95, 0.04], [0, 0, 0.95]], S = [0.003, 0.004, 0.006], lam0 = -0.15, d0 = 0.04;
    const coeffs = c => { const KQ = [[0.99, -0.003 * c, 0], [0, 0.95, 0.04], [0, 0, 0.95]]; let A = [0], B = [[0, 0, 0]];
      for (let n = 0; n < 60; n++) { const b = B[n]; A.push(A[n] - b[0] * S[0] * lam0 + 0.5 * (b[0] * b[0] * S[0] * S[0] + b[1] * b[1] * S[1] * S[1] + b[2] * b[2] * S[2] * S[2]) - d0 / 12);
        B.push([0, 1, 2].map(j => b[0] * KQ[0][j] + b[1] * KQ[1][j] + b[2] * KQ[2][j] - (j < 2 ? 1 / 12 : 0))); } return { A, B }; };
    const gauss = rnd => () => { let u = 0; while (u === 0) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd()); };
    const mk = seed => { let a = seed; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
    const r2 = (co, T, me, z) => {                                       // simulate T months and return the R2 of average rx on five forwards
      const n = T + 12, X = [0, 0, 0]; const p = [], burn = 200;
      for (let t = 0; t < n + burn; t++) { const e = [z(), z(), z()]; const x0 = 0.99 * X[0] + S[0] * e[0], x1 = 0.95 * X[1] + 0.04 * X[2] + S[1] * e[1], x2 = 0.95 * X[2] + S[2] * e[2]; X[0] = x0; X[1] = x1; X[2] = x2;
        if (t >= burn) { const row = [0]; for (let m = 1; m <= 5; m++) { const B = co.B[12 * m]; row.push(co.A[12 * m] + B[0] * X[0] + B[1] * X[1] + B[2] * X[2] - m * me * z()); } p.push(row); } }
      const Z = [], y = []; for (let t = 0; t < T; t++) { const r = p[t]; Z.push([1, r[0] - r[1], r[1] - r[2], r[2] - r[3], r[3] - r[4], r[4] - r[5]]); let s = 0; for (let m = 2; m <= 5; m++) s += p[t + 12][m - 1] - r[m] + r[1]; y.push(s / 4); }
      const k = 6, G = Array.from({ length: k }, () => new Array(k + 1).fill(0));
      for (let t = 0; t < T; t++) for (let i = 0; i < k; i++) { G[i][k] += Z[t][i] * y[t]; for (let j = 0; j < k; j++) G[i][j] += Z[t][i] * Z[t][j]; }
      for (let i = 0; i < k; i++) { let m = i; for (let r = i + 1; r < k; r++) if (Math.abs(G[r][i]) > Math.abs(G[m][i])) m = r; [G[i], G[m]] = [G[m], G[i]]; for (let r = 0; r < k; r++) if (r !== i) { const f = G[r][i] / G[i][i]; for (let c = i; c <= k; c++) G[r][c] -= f * G[i][c]; } }
      const b = G.map((r, i) => r[k] / r[i]); let ss = 0, st = 0; const my = y.reduce((s, v) => s + v, 0) / T;
      for (let t = 0; t < T; t++) { let f = 0; for (let i = 0; i < k; i++) f += b[i] * Z[t][i]; ss += (y[t] - f) ** 2; st += (y[t] - my) ** 2; } return 1 - ss / st; };
    const memo = {};
    const run = p => { const key = [p.c, p.yrs, p.me].join(); if (memo[key]) return memo[key];
      const z = gauss(mk(20261205)), T = 12 * p.yrs, c0 = coeffs(0), c1 = coeffs(p.c), R0 = [], R1 = [];
      for (let s = 0; s < 200; s++) { R0.push(r2(c0, T, p.me / 1e4, z)); R1.push(r2(c1, T, p.me / 1e4, z)); }
      const pop = r2(c1, 96000, p.me / 1e4, z); R0.sort((a, b) => a - b); R1.sort((a, b) => a - b);
      const hist = R => { const bins = 16, h = 0.8 / bins, c = new Array(bins).fill(0); R.forEach(v => { const i = Math.floor(v / h); if (i >= 0 && i < bins) c[i] += 1 / (R.length * h); }); return c.map((v, i) => [(i + 0.5) * h, v]); };
      return (memo[key] = { h0: hist(R0), h1: hist(R1), m0: R0.reduce((s, v) => s + v, 0) / R0.length, q0: R0[Math.floor(0.95 * R0.length)], med1: R1[100], pop }); };
    W['bond-predictability'] = W.__line({
      title: 'How much do forward rates forecast bond returns?', prefix: 'bond-predictability',
      sub: 'R² of the regression of average one-year excess returns on five forward rates across 200 simulated samples of monthly data, with constant premia and with a price of level risk that moves with the slope. Three-factor Gaussian model; yields observed with measurement error.',
      legend: [['Constant premia', 'var(--series2)'], ['Time-varying premia', 'var(--series1)']],
      sliders: [{ id: 'bond-predictability-c', key: 'c', label: 'Sensitivity of price of risk to slope', min: 0, max: 30, step: 5, value: 15, fmt: v => v.toFixed(0) },
                { id: 'bond-predictability-yrs', key: 'yrs', label: 'Sample length (years)', min: 20, max: 80, step: 10, value: 40, fmt: v => v.toFixed(0) },
                { id: 'bond-predictability-me', key: 'me', label: 'Measurement error (bp)', min: 0, max: 6, step: 1, value: 2, fmt: v => v.toFixed(0) }],
      x: () => [0, 0.8], xl: 'Sample R²', yl: 'Density', xf: v => pct(v, 0), yf: v => v.toFixed(1),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.1],
      series: p => { const s = run(p); return [{ pts: s.h0, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: s.h1, color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const s = run(p); return [['Population R²', pct(s.pop, 1), true], ['Constant premia: mean / 95th pct.', pct(s.m0, 1) + ' / ' + pct(s.q0, 1)], ['Time-varying premia: median', pct(s.med1, 1)]]; },
      tip: (p, x) => `R² <b>${pct(x, 1)}</b>`
    });
  }


  /* @@III-3-7@@ */
  /* III.3.7  Macro-finance term structure: real and nominal curves with inflation risk */
  {
    const beta = 0.99, muc = 0.02, sc = 0.015, sx = 0.004, mup = 0.03, sp = 0.01, phip = 0.9, sq = 0.012;
    const solve = p => {
      const C = [[1, 0, p.rho, 0], [0, 1, 0, p.rho], [p.rho, 0, 1, 0], [0, p.rho, 0, 1]], lr = beta * sx / (1 - beta * p.phic);
      const sm = [-p.g * sc, -(p.g - 1) * lr, 0, 0], cm = Math.log(beta) - muc - 0.5 * (p.g - 1) ** 2 * (sc * sc + lr * lr);
      const quad = v => { let s = 0; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) s += v[i] * C[i][j] * v[j]; return s; };
      const curve = nom => { const s = sm.slice(); if (nom) s[2] = -sp; const c0 = cm - (nom ? mup : 0); let A = 0, B = [0, 0]; const y = [];
        for (let n = 0; n < 20; n++) { const v = [s[0], s[1] + B[0] * sx, s[2], s[3] + B[1] * sq]; A = c0 + A + 0.5 * quad(v); B = [-1 + B[0] * p.phic, (nom ? -1 : 0) + B[1] * phip]; y.push([n + 1, -A / (n + 1)]); } return y; };
      const yr = curve(false), yn = curve(true);
      return { yr, yn, tp: yn[9][1] - yn[0][1], irp: yn[9][1] - yr[9][1] - mup };
    };
    W['inflation-risk'] = W.__line({
      title: 'Real and nominal yield curves with inflation risk', prefix: 'inflation-risk',
      sub: 'Yields at the average state in an endowment economy with Epstein–Zin preferences (unit EIS), persistent expected consumption growth and persistent expected inflation; ρ is the correlation between inflation news and growth news.',
      legend: [['Nominal yields', 'var(--series1)'], ['Real yields', 'var(--series2)']],
      sliders: [{ id: 'inflation-risk-rho', key: 'rho', label: 'Correlation of inflation and growth news ρ', min: -0.9, max: 0.9, step: 0.1, value: -0.7, fmt: v => v.toFixed(1) },
                { id: 'inflation-risk-g', key: 'g', label: 'Risk aversion γ', min: 1, max: 20, step: 1, value: 15, fmt: v => v.toFixed(0) },
                { id: 'inflation-risk-phic', key: 'phic', label: 'Persistence of expected growth', min: 0, max: 0.95, step: 0.05, value: 0.8, fmt: v => v.toFixed(2) }],
      x: () => [1, 20], xl: 'Maturity (years)', yl: 'Yield', xf: v => v.toFixed(0), yf: v => pct(v, 1),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.12],
      series: p => { const s = solve(p); return [{ pts: s.yr, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: s.yn, color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const s = solve(p); return [['Ten-year nominal term premium', pct(s.tp, 2), true], ['Ten-year inflation risk premium', pct(s.irp, 2)], ['Real curve, 20y minus 1y', pct(s.yr[19][1] - s.yr[0][1], 2)], ['Nominal curve, 20y minus 1y', pct(s.yn[19][1] - s.yn[0][1], 2)]]; },
      tip: (p, x) => { const s = solve(p), k = Math.min(19, Math.max(0, Math.round(x) - 1)); return `maturity <b>${k + 1}</b> years<br>nominal ${pct(s.yn[k][1], 2)}, real ${pct(s.yr[k][1], 2)}`; }
    });
  }

  /* @@III-4-1@@ */
  /* III.4.1  Structural models of default: term structure of credit spreads */
  {
    const N = W.__normal, V = 100, r = 0.04;
    const merton = (p, T) => { const s = p.sig, d1 = (Math.log(V / p.F) + (r + 0.5 * s * s) * T) / (s * Math.sqrt(T)), d2 = d1 - s * Math.sqrt(T), D = p.F * Math.exp(-r * T) * N.Phi(d2) + V * N.Phi(-d1); return -Math.log(D / (p.F * Math.exp(-r * T))) / T; };
    const fp = (p, T) => { const s = p.sig, B = p.bar, nu = r - 0.5 * s * s, a = Math.log(B / V); if (B >= V) return 1; return N.Phi((a - nu * T) / (s * Math.sqrt(T))) + Math.pow(B / V, 2 * nu / (s * s)) * N.Phi((a + nu * T) / (s * Math.sqrt(T))); };
    const band = (p, x, T) => { const s = p.sig, d = (K, e) => (Math.log(x / K) + (r + e * 0.5 * s * s) * T) / (s * Math.sqrt(T)); return p.F * Math.exp(-r * T) * (N.Phi(-d(p.F, -1)) - N.Phi(-d(p.bar, -1))) - x * (N.Phi(-d(p.F, 1)) - N.Phi(-d(p.bar, 1))); };
    const dop = (p, T) => p.bar >= p.F || p.bar >= V ? 0 : band(p, V, T) - Math.pow(p.bar / V, 2 * r / (p.sig * p.sig) - 1) * band(p, p.bar * p.bar / V, T);   // default at maturity without touching the barrier
    const bc = (p, T) => -Math.log(1 - (1 - p.R) * fp(p, T) - dop(p, T) * Math.exp(r * T) / p.F) / T;
    W['credit-term-structure'] = W.__line({
      title: 'The term structure of credit spreads in structural models', prefix: 'credit-term-structure',
      sub: 'Spreads on zero-coupon debt of a firm with assets of 100 (volatility σ, riskless rate 4%). Merton: default only at maturity. Black–Cox: default when assets hit a barrier, with recovery of a fraction of face value paid at maturity, or at maturity when assets end below face value.',
      legend: [['Merton', 'var(--series1)'], ['Black–Cox (barrier)', 'var(--series2)']],
      sliders: [{ id: 'credit-term-structure-F', key: 'F', label: 'Face value of debt', min: 20, max: 95, step: 5, value: 70, fmt: v => v.toFixed(0) },
                { id: 'credit-term-structure-sig', key: 'sig', label: 'Asset volatility σ', min: 0.1, max: 0.5, step: 0.01, value: 0.25, fmt: v => pct(v, 0) },
                { id: 'credit-term-structure-bar', key: 'bar', label: 'Default barrier (asset value)', min: 10, max: 95, step: 1, value: 55, fmt: v => v.toFixed(0) },
                { id: 'credit-term-structure-R', key: 'R', label: 'Recovery (share of face)', min: 0, max: 0.9, step: 0.05, value: 0.5, fmt: v => pct(v, 0) }],
      x: () => [0.1, 15], xl: 'Maturity (years)', yl: 'Spread (bp)', xf: v => v.toFixed(0), yf: v => v.toFixed(0),
      ylim: (p, ys) => [0, Math.max(10, ...ys) * 1.1],
      series: p => { const a = [], b = []; for (let T = 0.1; T <= 15.001; T += 0.1) { a.push([T, merton(p, T) * 1e4]); b.push([T, bc(p, T) * 1e4]); } return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => [['One-year spread, Merton / Black–Cox', (merton(p, 1) * 1e4).toFixed(0) + ' / ' + (bc(p, 1) * 1e4).toFixed(0) + ' bp'], ['Five-year spread, Merton / Black–Cox', (merton(p, 5) * 1e4).toFixed(0) + ' / ' + (bc(p, 5) * 1e4).toFixed(0) + ' bp', true], ['Five-year default probability (barrier)', pct(fp(p, 5), 1)]],
      tip: (p, x) => `maturity <b>${x.toFixed(1)}</b> years<br>Merton ${(merton(p, x) * 1e4).toFixed(0)} bp, Black–Cox ${(bc(p, x) * 1e4).toFixed(0)} bp`
    });
  }


  /* @@III-4-2@@ */
  /* III.4.2  Reduced-form models: the CDS curve from a square-root intensity */
  {
    const r = 0.03;
    const surv = (p, T) => { if (T <= 0) return 1; const g = Math.sqrt(p.k * p.k + 2 * p.s * p.s), e = Math.exp(g * T) - 1, den = (g + p.k) * e + 2 * g, B = 2 * e / den, A = (2 * p.k * p.th / (p.s * p.s)) * Math.log(2 * g * Math.exp((p.k + g) * T / 2) / den); return Math.exp(A - B * p.l0); };
    const cds = (p, T) => { let prem = 0; for (let t = 0.25; t <= T + 1e-9; t += 0.25) prem += 0.25 * Math.exp(-r * t) * 0.5 * (surv(p, t) + surv(p, t - 0.25));
      let prot = 0; const n = Math.max(40, Math.round(T * 100)), h = T / n; let sp = 1; for (let i = 1; i <= n; i++) { const s = surv(p, i * h); prot += Math.exp(-r * (i - 0.5) * h) * (sp - s); sp = s; } return (1 - p.R) * prot / prem; };
    W['cds-curve'] = W.__line({
      title: 'CDS spreads from a stochastic default intensity', prefix: 'cds-curve',
      sub: 'Par spreads of credit default swaps (quarterly premiums with accrual) when the risk-neutral default intensity follows a square-root process, against the credit triangle (1 − R) × average intensity to maturity. Riskless rate 3%.',
      legend: [['Par CDS spread', 'var(--series1)'], ['Credit triangle', 'var(--series2)']],
      sliders: [{ id: 'cds-curve-l0', key: 'l0', label: 'Current intensity λ₀', min: 0.001, max: 0.1, step: 0.001, value: 0.01, fmt: v => pct(v, 1) },
                { id: 'cds-curve-th', key: 'th', label: 'Long-run intensity θ', min: 0.001, max: 0.1, step: 0.001, value: 0.02, fmt: v => pct(v, 1) },
                { id: 'cds-curve-k', key: 'k', label: 'Mean reversion κ', min: 0.05, max: 2, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'cds-curve-s', key: 's', label: 'Intensity volatility σ', min: 0.01, max: 0.3, step: 0.01, value: 0.1, fmt: v => v.toFixed(2) },
                { id: 'cds-curve-R', key: 'R', label: 'Recovery R', min: 0, max: 0.8, step: 0.05, value: 0.4, fmt: v => pct(v, 0) }],
      x: () => [0.25, 10], xl: 'Maturity (years)', yl: 'Spread (bp)', xf: v => v.toFixed(0), yf: v => v.toFixed(0),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.15],
      series: p => { const a = [], b = []; for (let T = 0.25; T <= 10.001; T += 0.25) { a.push([T, cds(p, T) * 1e4]); b.push([T, (1 - p.R) * (-Math.log(surv(p, T)) / T) * 1e4]); } return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: 5, y: cds(p, 5) * 1e4, color: 'var(--series1)', label: '5y' }],
      readout: p => [['Five-year par spread', (cds(p, 5) * 1e4).toFixed(1) + ' bp', true], ['Five-year survival probability', pct(surv(p, 5), 2)], ['Average intensity to five years', pct(-Math.log(surv(p, 5)) / 5, 2)], ['One-year / ten-year spread', (cds(p, 1) * 1e4).toFixed(0) + ' / ' + (cds(p, 10) * 1e4).toFixed(0) + ' bp']],
      tip: (p, x) => `maturity <b>${x.toFixed(2)}</b> years<br>spread ${(cds(p, x) * 1e4).toFixed(1)} bp, survival ${pct(surv(p, x), 2)}`
    });
  }


  /* @@III-4-3@@ */
  /* III.4.3  The credit spread puzzle */
  {
    const N = W.__normal, T = 10, piB = 0.2, MB = 2.5, qB = piB * MB;
    const inv = p => { let lo = -10, hi = 10; for (let i = 0; i < 80; i++) { const m = 0.5 * (lo + hi); if (N.Phi(m) < p) lo = m; else hi = m; } return 0.5 * (lo + hi); };
    const pdQ = (pd, lam) => pd <= 0 ? 0 : pd >= 1 ? 1 : N.Phi(inv(pd) + lam * Math.sqrt(T));
    const q = (p, lam, share) => { const dB = Math.min(1, share * p.pd / piB), dG = (1 - share) * p.pd / (1 - piB); return qB * pdQ(dB, lam) + (1 - qB) * pdQ(dG, lam); };
    const spr = (p, qq) => -Math.log(1 - (1 - p.R) * qq) / T;
    W['credit-puzzle'] = W.__line({
      title: 'Expected losses, risk premia and the credit spread puzzle', prefix: 'credit-puzzle',
      sub: 'Ten-year zero-coupon spread as a function of the asset Sharpe ratio, given the physical default probability and recovery. Concentration: a share of defaults occurs in a bad regime (probability 20%, marginal utility 2.5 times average).',
      legend: [['No concentration (defaults spread evenly)', 'var(--series2)'], ['Defaults concentrated in bad regime', 'var(--series1)'], ['Expected-loss spread', 'var(--series3)']],
      sliders: [{ id: 'credit-puzzle-pd', key: 'pd', label: 'Ten-year physical default probability', min: 0.005, max: 0.15, step: 0.0025, value: 0.045, fmt: v => pct(v, 2) },
                { id: 'credit-puzzle-R', key: 'R', label: 'Recovery', min: 0.2, max: 0.8, step: 0.05, value: 0.5, fmt: v => pct(v, 0) },
                { id: 'credit-puzzle-share', key: 'share', label: 'Share of defaults in bad regime', min: 0.2, max: 0.95, step: 0.05, value: 0.8, fmt: v => pct(v, 0) },
                { id: 'credit-puzzle-lam', key: 'lam', label: 'Asset Sharpe ratio for readout', min: 0, max: 0.6, step: 0.05, value: 0.2, fmt: v => v.toFixed(2) }],
      x: () => [0, 0.6], xl: 'Asset Sharpe ratio', yl: 'Spread (bp)', xf: v => v.toFixed(1), yf: v => v.toFixed(0),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.1],
      series: p => { const a = [], b = [], el = spr(p, p.pd) * 1e4; for (let l = 0; l <= 0.6001; l += 0.01) { a.push([l, spr(p, q(p, l, 0.2)) * 1e4]); b.push([l, spr(p, q(p, l, p.share)) * 1e4]); } return [{ pts: [[0, el], [0.6, el]], color: 'var(--series3)', width: 1.5, dash: '2 3' }, { pts: a, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: b, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.lam, y: spr(p, q(p, p.lam, p.share)) * 1e4, color: 'var(--series1)' }],
      readout: p => { const el = spr(p, p.pd), qc = q(p, p.lam, p.share), s = spr(p, qc), s0 = spr(p, q(p, p.lam, 0.2)); return [['Expected-loss spread', (el * 1e4).toFixed(1) + ' bp'], ['Spread, no concentration / concentrated', (s0 * 1e4).toFixed(1) + ' / ' + (s * 1e4).toFixed(1) + ' bp', true], ['Risk-neutral default probability', pct(qc, 1)], ['Expected loss share of spread', pct(el / s, 0)]]; },
      tip: (p, x) => `Sharpe ratio <b>${x.toFixed(2)}</b><br>spread ${(spr(p, q(p, x, p.share)) * 1e4).toFixed(1)} bp`
    });
  }

  /* @@III-4-4@@ */
  /* III.4.4  Correlated default: tranche losses in the one-factor Gaussian copula */
  {
    const N = W.__normal, R = 0.4, G = [], h = 0.02;
    for (let m = -8; m <= 8.0001; m += h) G.push(m);
    const inv = p => { let lo = -10, hi = 10; for (let i = 0; i < 80; i++) { const m = 0.5 * (lo + hi); if (N.Phi(m) < p) lo = m; else hi = m; } return 0.5 * (lo + hi); };
    const el = (p, rho, a, b, shift) => { const c = inv(p); let s = 0; for (const m of G) { const L = (1 - R) * N.Phi((c - Math.sqrt(rho) * (m - shift)) / Math.sqrt(1 - rho)); s += Math.min(Math.max(L - a, 0), b - a) / (b - a) * N.phi(m) * h; } return s; };
    const TR = [[0, 0.03], [0.03, 0.15], [0.15, 1]];
    W['tranches'] = W.__line({
      title: 'How correlation moves losses between tranches', prefix: 'tranches',
      sub: 'Share of the pool’s expected loss absorbed by each tranche in a large homogeneous pool (one-factor Gaussian copula, recovery 40%, five-year horizon), as the correlation of borrowers’ latent variables rises.',
      legend: [['Equity 0\u20133%', 'var(--series1)'], ['Mezzanine 3\u201315%', 'var(--series2)'], ['Senior 15\u2013100%', 'var(--series3)']],
      sliders: [{ id: 'tranches-p', key: 'p', label: 'Five-year default probability', min: 0.005, max: 0.15, step: 0.005, value: 0.05, fmt: v => pct(v, 1) },
                { id: 'tranches-th', key: 'th', label: 'Price of systematic risk θ', min: 0, max: 1.5, step: 0.05, value: 0.6, fmt: v => v.toFixed(2) },
                { id: 'tranches-rho', key: 'rho', label: 'Correlation for readout', min: 0.01, max: 0.9, step: 0.01, value: 0.2, fmt: v => v.toFixed(2) }],
      x: () => [0.01, 0.9], xl: 'Correlation ρ', yl: 'Share of pool expected loss', xf: v => v.toFixed(1), yf: v => pct(v, 0),
      ylim: () => [0, 1],
      series: p => { const pool = (1 - R) * p.p, out = TR.map(() => []); for (let r = 0.01; r <= 0.9001; r += 0.02) TR.forEach(([a, b], k) => out[k].push([r, el(p.p, r, a, b, 0) * (b - a) / pool])); return out.map((pts, k) => ({ pts, color: `var(--series${k + 1})`, width: 2.5, dash: k % 2 ? '5 4' : undefined })); },
      marks: () => [],
      readout: p => { const eq = el(p.p, p.rho, 0, 0.03, 0), sP = el(p.p, p.rho, 0.15, 0.3, 0), sQ = el(p.p, p.rho, 0.15, 0.3, p.th), pd1 = sP / (1 - R), q1 = pd1 > 0 ? N.Phi(inv(pd1) + Math.sqrt(p.rho) * p.th) / pd1 : NaN;
        return [['Equity 0–3% expected loss', pct(eq, 1)], ['Senior 15–30% expected loss', pct(sP, 3), true], ['Senior risk-neutral / physical loss', sP > 1e-12 ? (sQ / sP).toFixed(2) : 'n/a'], ['Single name, same expected loss', isFinite(q1) && sP > 1e-12 ? q1.toFixed(2) : 'n/a']]; },
      tip: (p, x) => { const pool = (1 - R) * p.p; return `ρ = <b>${x.toFixed(2)}</b><br>` + TR.map(([a, b]) => `${(a * 100).toFixed(0)}–${(b * 100).toFixed(0)}%: ${pct(el(p.p, x, a, b, 0) * (b - a) / pool, 1)}`).join('<br>'); }
    });
  }


  /* @@III-5-1@@ */
  /* III.5.1  The Treasury convenience yield: demand curve and revenue */
  {
    const S = (p, th) => { const b = p.b / 1e4, a = p.s40 / 1e4 + b * Math.log(0.4); return Math.max(a - b * Math.log(th), 0); };
    W['convenience'] = W.__line({
      title: 'The demand curve for Treasury convenience', prefix: 'convenience',
      sub: 'Convenience yield S(θ) = a − b ln θ (zero beyond satiation), where θ is Treasury debt held by the public relative to GDP. The dashed curve is the government’s convenience revenue θ·S(θ), in basis points of GDP.',
      legend: [['Convenience yield (bp)', 'var(--series1)'], ['Convenience revenue (bp of GDP)', 'var(--series2)']],
      sliders: [{ id: 'convenience-s40', key: 's40', label: 'Convenience yield at 40% of GDP (bp)', min: 20, max: 150, step: 1, value: 73, fmt: v => v.toFixed(0) },
                { id: 'convenience-b', key: 'b', label: 'Slope b (bp per log point)', min: 20, max: 150, step: 1, value: 72, fmt: v => v.toFixed(0) },
                { id: 'convenience-th', key: 'th', label: 'Debt-to-GDP ratio', min: 0.1, max: 1.2, step: 0.01, value: 0.4, fmt: v => pct(v, 0) }],
      x: () => [0.1, 1.2], xl: 'Debt held by the public / GDP', yl: 'Basis points', xf: v => pct(v, 0), yf: v => v.toFixed(0),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.1],
      series: p => { const a = [], r = []; for (let t = 0.1; t <= 1.2001; t += 0.01) { a.push([t, S(p, t) * 1e4]); r.push([t, t * S(p, t) * 1e4]); } return [{ pts: r, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.th, y: S(p, p.th) * 1e4, color: 'var(--series1)' }],
      readout: p => { const b = p.b / 1e4, a = p.s40 / 1e4 + b * Math.log(0.4), ts = Math.exp(a / b - 1);
        return [['Convenience yield at chosen ratio', (S(p, p.th) * 1e4).toFixed(1) + ' bp', true], ['Revenue at chosen ratio', pct(p.th * S(p, p.th), 2) + ' of GDP'], ['Revenue-maximizing ratio', pct(ts, 0)], ['Satiation ratio', pct(Math.exp(a / b), 0)]]; },
      tip: (p, x) => `debt/GDP <b>${pct(x, 0)}</b><br>convenience ${(S(p, x) * 1e4).toFixed(1)} bp, revenue ${(x * S(p, x) * 1e4).toFixed(1)} bp of GDP`
    });
  }


  /* @@III-5-2@@ */
  /* III.5.2  The supply of safe assets and the safety trap */
  {
    const kap = 0.02;
    const eq = (p, d, loss) => { const ph = p.phi * (1 - loss); let lo = -0.2, hi = 0.5; const f = x => x - kap * Math.log(d / (p.sg + ph * Math.max(x, 0)));
      for (let i = 0; i < 80; i++) { const m = 0.5 * (lo + hi); if (f(m) > 0) hi = m; else lo = m; } const pi = 0.5 * (lo + hi);
      if (p.rb - pi >= 0) return { pi, rs: p.rb - pi, sp: ph * Math.max(pi, 0), Y: 1 };
      return { pi: p.rb, rs: 0, sp: ph * p.rb, Y: (p.sg + ph * p.rb) / d * Math.exp(p.rb / kap) }; };
    W['safe-assets'] = W.__line({
      title: 'Safe-asset demand, the safety premium and the safety trap', prefix: 'safe-assets',
      sub: 'Output relative to potential as demand for safe assets (a multiple of GDP) rises, with private safe assets intact and after a fraction loses its safety. Safety premium π = 0.02 ln(demand / supply); the safe rate r̄ − π cannot fall below zero.',
      legend: [['Private safe assets intact', 'var(--series1)'], ['After loss of safety', 'var(--series2)']],
      sliders: [{ id: 'safe-assets-sg', key: 'sg', label: 'Public safe assets (x GDP)', min: 0.3, max: 1, step: 0.01, value: 0.6, fmt: v => v.toFixed(2) },
                { id: 'safe-assets-phi', key: 'phi', label: 'Private supply response φ', min: 0, max: 20, step: 1, value: 10, fmt: v => v.toFixed(0) },
                { id: 'safe-assets-rb', key: 'rb', label: 'Expected risky return r̄', min: 0.005, max: 0.03, step: 0.001, value: 0.012, fmt: v => pct(v, 1) },
                { id: 'safe-assets-loss', key: 'loss', label: 'Share of private safe assets lost', min: 0, max: 1, step: 0.05, value: 0.25, fmt: v => pct(v, 0) },
                { id: 'safe-assets-d', key: 'd', label: 'Demand for readout (x GDP)', min: 0.6, max: 1.8, step: 0.02, value: 1.4, fmt: v => v.toFixed(2) }],
      x: () => [0.6, 1.8], xl: 'Demand for safe assets (x GDP)', yl: 'Output / potential', xf: v => v.toFixed(1), yf: v => pct(v, 0),
      ylim: (p, ys) => [Math.min(...ys) - 0.02, 1.01],
      series: p => { const a = [], b = []; for (let d = 0.6; d <= 1.8001; d += 0.01) { a.push([d, eq(p, d, 0).Y]); b.push([d, eq(p, d, p.loss).Y]); } return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.d, y: eq(p, p.d, 0).Y, color: 'var(--series1)' }],
      readout: p => { const e = eq(p, p.d, 0); return [['Safety premium', pct(e.pi, 2)], ['Safe rate', pct(e.rs, 2)], ['Private safe assets (x GDP)', e.sp.toFixed(3)], ['Output relative to potential', pct(e.Y, 1), true]]; },
      tip: (p, x) => { const e = eq(p, x, 0), f = eq(p, x, p.loss); return `demand <b>${x.toFixed(2)}</b> x GDP<br>safe rate ${pct(e.rs, 2)}, output ${pct(e.Y, 1)} (after loss ${pct(f.Y, 1)})`; }
    });
  }


  /* @@VI-1-1@@ */
  /* VI.1.1  Rational expectations equilibrium and fully revealing prices */
  {
    const sv = 1, Z = 1;
    const t1 = p => 1 / (sv * sv) + 1 / (p.se * p.se), tN = (p, n) => 1 / (sv * sv) + n / (p.se * p.se);
    W['ree'] = W.__line({
      title: 'What a fully revealing price teaches each trader', prefix: 'ree',
      sub: 'Posterior variance of the payoff for a trader who uses only his own signal and for traders who condition on the rational expectations price, which reveals the average of all N signals. Prior variance 1; CARA traders; supply one unit per trader.',
      legend: [['Own signal only', 'var(--series2)'], ['Conditioning on the price (REE)', 'var(--series1)']],
      sliders: [{ id: 'ree-se', key: 'se', label: 'Signal noise σε', min: 0.25, max: 5, step: 0.25, value: 2, fmt: v => v.toFixed(2) },
                { id: 'ree-a', key: 'a', label: 'Risk aversion a', min: 0.5, max: 6, step: 0.5, value: 2, fmt: v => v.toFixed(1) },
                { id: 'ree-n', key: 'n', label: 'Number of traders N (readout)', min: 1, max: 50, step: 1, value: 10, fmt: v => v.toFixed(0) }],
      x: () => [1, 50], xl: 'Number of traders N', yl: 'Posterior variance', xf: v => v.toFixed(0), yf: v => v.toFixed(2),
      ylim: () => [0, 1.05],
      series: p => { const own = [], ree = []; for (let n = 1; n <= 50; n++) { own.push([n, 1 / t1(p)]); ree.push([n, 1 / tN(p, n)]); } return [{ pts: own, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: ree, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.n, y: 1 / tN(p, p.n), color: 'var(--series1)' }],
      readout: p => [['Posterior variance: own / REE', (1 / t1(p)).toFixed(3) + ' / ' + (1 / tN(p, p.n)).toFixed(3), true], ['Risk premium: naive / REE', (p.a * Z / t1(p)).toFixed(3) + ' / ' + (p.a * Z / tN(p, p.n)).toFixed(3)], ['Value of conditioning on the price', (0.5 / p.a * Math.log(tN(p, p.n) / t1(p))).toFixed(3)], ['Demand response to own signal (REE)', '0']],
      tip: (p, x) => `N = <b>${Math.round(x)}</b><br>REE posterior variance ${(1 / tN(p, Math.round(x))).toFixed(3)}`
    });
  }


  /* @@VI-1-2@@ */
  /* VI.1.2  The Grossman-Stiglitz equilibrium */
  {
    const sol = (p, c) => { const g = Math.exp(2 * p.a * c) - 1, n = p.n; if (g >= n) return { lam: 0, rho2: 0 };
      let m = g / (n - g), lam = p.a * p.sx / (Math.sqrt(n) * Math.sqrt(m));   // sigma_eps = 1, sigma_theta = sqrt(n)
      if (lam > 1) { lam = 1; m = (p.a * p.sx) ** 2 / n; } return { lam, rho2: 1 / (1 + m) }; };
    W['grossman-stiglitz'] = W.__line({
      title: 'Costly information and the informativeness of prices', prefix: 'grossman-stiglitz',
      sub: 'Equilibrium share of traders who buy information about θ and the price’s informativeness Corr(price, θ)², as the cost of information rises. CARA traders; payoff θ + ε with Var(ε) = 1 and Var(θ) = n; random supply with standard deviation σx.',
      legend: [['Share of informed traders', 'var(--series1)'], ['Price informativeness', 'var(--series2)']],
      sliders: [{ id: 'grossman-stiglitz-sx', key: 'sx', label: 'Supply noise σx', min: 0.01, max: 0.4, step: 0.01, value: 0.1, fmt: v => v.toFixed(2) },
                { id: 'grossman-stiglitz-n', key: 'n', label: 'Signal quality n = Var(θ)/Var(ε)', min: 0.25, max: 4, step: 0.25, value: 1, fmt: v => v.toFixed(2) },
                { id: 'grossman-stiglitz-a', key: 'a', label: 'Risk aversion a', min: 0.5, max: 5, step: 0.5, value: 2, fmt: v => v.toFixed(1) },
                { id: 'grossman-stiglitz-c', key: 'c', label: 'Cost of information (readout)', min: 0.005, max: 0.3, step: 0.005, value: 0.05, fmt: v => v.toFixed(3) }],
      x: () => [0.005, 0.3], xl: 'Cost of information c', yl: 'Share', xf: v => v.toFixed(2), yf: v => pct(v, 0),
      ylim: () => [0, 1.02],
      series: p => { const l = [], r = []; for (let c = 0.005; c <= 0.3001; c += 0.0025) { const s = sol(p, c); l.push([c, s.lam]); r.push([c, s.rho2]); } return [{ pts: r, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: l, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const s = sol(p, p.c); return [{ x: p.c, y: s.lam, color: 'var(--series1)' }]; },
      readout: p => { const s = sol(p, p.c); return [['Share of informed traders', pct(s.lam, 1), true], ['Price informativeness', pct(s.rho2, 1)], ['Uninformed posterior variance of θ', (p.n * (1 - s.rho2)).toFixed(3)], ['Cost above which nobody is informed', (Math.log(1 + p.n) / (2 * p.a)).toFixed(3)]]; },
      tip: (p, x) => { const s = sol(p, x); return `cost <b>${x.toFixed(3)}</b><br>informed ${pct(s.lam, 1)}, informativeness ${pct(s.rho2, 1)}`; }
    });
  }


  /* @@VI-1-3@@ */
  /* VI.1.3  Noisy rational expectations (Hellwig) */
  {
    const tv = 1;
    const eq = (p, sz) => { const tp = p.te * p.te / (p.a * p.a * sz * sz), tau = tv + p.te + tp; return { tp, R2: tp / (tv + tp), beta: (p.te + tp) / tau, slope: (tp / (tv + tp)) / ((p.te + tp) / tau) - 1 }; };
    W['noisy-ree'] = W.__line({
      title: 'How much a noisy price reveals', prefix: 'noisy-ree',
      sub: 'Price informativeness (share of the payoff’s variance explained by the price) and the price’s weight on the fundamental signal, as supply noise rises. Continuum of CARA traders with private signals of precision τε; prior precision 1.',
      legend: [['Price informativeness R²', 'var(--series1)'], ['Price weight on fundamentals', 'var(--series2)']],
      sliders: [{ id: 'noisy-ree-te', key: 'te', label: 'Private precision τε', min: 0.1, max: 4, step: 0.1, value: 1, fmt: v => v.toFixed(1) },
                { id: 'noisy-ree-a', key: 'a', label: 'Risk aversion a', min: 0.5, max: 6, step: 0.5, value: 2, fmt: v => v.toFixed(1) },
                { id: 'noisy-ree-sz', key: 'sz', label: 'Supply noise σz (readout)', min: 0.1, max: 3, step: 0.05, value: 1, fmt: v => v.toFixed(2) }],
      x: () => [0.1, 3], xl: 'Supply noise σz', yl: 'Share / weight', xf: v => v.toFixed(1), yf: v => v.toFixed(2),
      ylim: () => [0, 1.02],
      series: p => { const r = [], b = []; for (let s = 0.1; s <= 3.001; s += 0.02) { const e = eq(p, s); r.push([s, e.R2]); b.push([s, e.beta]); } return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: r, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.sz, y: eq(p, p.sz).R2, color: 'var(--series1)' }],
      readout: p => { const e = eq(p, p.sz); return [['Precision of the price signal τp', e.tp.toFixed(3)], ['Price informativeness R²', pct(e.R2, 1), true], ['Price weight on fundamentals', e.beta.toFixed(3)], ['Slope of returns on the price', e.slope.toFixed(3)]]; },
      tip: (p, x) => { const e = eq(p, x); return `σz = <b>${x.toFixed(2)}</b><br>R² ${pct(e.R2, 1)}, weight ${e.beta.toFixed(3)}`; }
    });
  }


  /* @@VI-1-4@@ */
  /* VI.1.4  The no-trade theorem: unraveling of speculative trade */
  {
    const G = 101, g = []; for (let i = 0; i < G; i++) g.push(-5 + 10 * i / (G - 1));
    const memo = {};
    const grid = se => { const k = se.toFixed(2); if (memo[k]) return memo[k]; const c = 1 + se * se, det = c * c - 1, f = [], m = []; let tot = 0;
      for (let i = 0; i < G; i++) { f.push(new Float64Array(G)); m.push(new Float64Array(G)); for (let j = 0; j < G; j++) { const x = g[i], y = g[j], d = Math.exp(-0.5 * (c * x * x - 2 * x * y + c * y * y) / det); f[i][j] = d; tot += d; m[i][j] = (x + y) / (2 + se * se); } }
      for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) f[i][j] /= tot; return (memo[k] = { f, m }); };
    const solve = (se, q) => { const { f, m } = grid(se); let A1 = new Array(G).fill(true), A2 = new Array(G).fill(true);
      for (let it = 0; it < 300; it++) { const n1 = [], n2 = [];
        for (let i = 0; i < G; i++) { let w = 0, e = 0; for (let j = 0; j < G; j++) if (A2[j]) { w += f[i][j]; e += f[i][j] * m[i][j]; } n1.push(w > 0 && e / w < 0); }
        for (let j = 0; j < G; j++) { let w = 0, e = 0; for (let i = 0; i < G; i++) { const s = q + (1 - q) * (A1[i] ? 1 : 0); w += f[i][j] * s; e += f[i][j] * s * m[i][j]; } n2.push(w > 0 && e / w > 0); }
        let same = true; for (let i = 0; i < G; i++) if (n1[i] !== A1[i] || n2[i] !== A2[i]) same = false; A1 = n1; A2 = n2; if (same) break; }
      let T = 0, gb = 0, L = 0, gl = 0, Sp = 0, gs = 0;
      for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) if (A2[j]) { const l = f[i][j] * q, s = A1[i] ? f[i][j] * (1 - q) : 0; T += l + s; gb += (l + s) * m[i][j]; L += l; gl -= l * m[i][j]; Sp += s; gs -= s * m[i][j]; }
      return { T, buyer: T > 0 ? gb / T : 0, liqShare: T > 0 ? L / T : 0, liq: L > 0 ? gl / L : 0, inf: Sp > 0 ? gs / Sp : 0 }; };
    const memo2 = {};
    const curve = se => { const k = se.toFixed(2); if (memo2[k]) return memo2[k]; const out = []; for (let q = 0; q <= 0.5001; q += 0.025) out.push([q, solve(se, q)]); return (memo2[k] = out); };
    W['no-trade'] = W.__line({
      title: 'Speculative trade unravels; liquidity trade restores it', prefix: 'no-trade',
      sub: 'A seller and a buyer with private signals of an asset worth v ~ N(0, 1) consider a trade at the prior mean. Each conditions on the other’s willingness to trade; with probability q the seller must sell for liquidity reasons.',
      legend: [['Probability of trade', 'var(--series1)'], ['Buyer expected gain per trade', 'var(--series2)']],
      sliders: [{ id: 'no-trade-se', key: 'se', label: 'Signal noise sd', min: 0.5, max: 2, step: 0.25, value: 1, fmt: v => v.toFixed(2) },
                { id: 'no-trade-q', key: 'q', label: 'Liquidity share q (readout)', min: 0, max: 0.5, step: 0.025, value: 0.1, fmt: v => v.toFixed(3) }],
      x: () => [0, 0.5], xl: 'Probability of a liquidity sale q', yl: 'Probability / gain', xf: v => v.toFixed(1), yf: v => v.toFixed(2),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.1],
      series: p => { const c = curve(p.se); return [{ pts: c.map(([q, s]) => [q, s.buyer]), color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: c.map(([q, s]) => [q, s.T]), color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const s = solve(p.se, p.q); return [{ x: p.q, y: s.T, color: 'var(--series1)' }]; },
      readout: p => { const s = solve(p.se, p.q); return [['Probability of trade', pct(s.T, 2), true], ['Share of sales by liquidity sellers', pct(s.liqShare, 1)], ['Gain per trade: buyer / liquidity / informed seller', s.buyer.toFixed(3) + ' / ' + s.liq.toFixed(3) + ' / ' + s.inf.toFixed(3)]]; },
      tip: (p, x) => { const c = curve(p.se), k = Math.min(c.length - 1, Math.max(0, Math.round(x / 0.025))); return `q = <b>${c[k][0].toFixed(3)}</b><br>trade ${pct(c[k][1].T, 2)}, buyer gain ${c[k][1].buyer.toFixed(3)}`; }
    });
  }


  /* @@VI-1-5@@ */
  /* VI.1.5  Higher-order beliefs and beauty contests */
  {
    const kap = (p, r) => p.al / (p.al + p.be * (1 - r));
    W['beauty-contest'] = W.__line({
      title: 'Overweighting public information in a beauty contest', prefix: 'beauty-contest',
      sub: 'Equilibrium weight on a public signal when agents also care about matching the average action (coordination motive r), against the Bayesian weight, and the variance of the average action around the fundamental. Continuum of agents with private signals.',
      legend: [['Equilibrium weight on public signal', 'var(--series1)'], ['Bayesian weight', 'var(--series2)'], ['Variance of average action around fundamental', 'var(--series3)']],
      sliders: [{ id: 'beauty-contest-al', key: 'al', label: 'Public precision \u03b1', min: 0.2, max: 5, step: 0.1, value: 1, fmt: v => v.toFixed(1) },
                { id: 'beauty-contest-be', key: 'be', label: 'Private precision \u03b2', min: 0.2, max: 15, step: 0.2, value: 1, fmt: v => v.toFixed(1) },
                { id: 'beauty-contest-r', key: 'r', label: 'Coordination motive r (readout)', min: 0, max: 0.95, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) }],
      x: () => [0, 0.95], xl: 'Coordination motive r', yl: 'Weight / variance', xf: v => v.toFixed(1), yf: v => v.toFixed(2),
      ylim: (p, ys) => [0, Math.max(1, ...ys) * 1.05],
      series: p => { const k = [], b = [], v = []; for (let r = 0; r <= 0.9501; r += 0.01) { const kk = kap(p, r); k.push([r, kk]); b.push([r, p.al / (p.al + p.be)]); v.push([r, kk * kk / p.al]); } return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: v, color: 'var(--series3)', width: 2, dash: '2 3' }, { pts: k, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.r, y: kap(p, p.r), color: 'var(--series1)' }],
      readout: p => { const kk = kap(p, p.r), b = p.be / (p.al + p.be), loss = kk * kk / p.al + (1 - kk) * (1 - kk) / p.be, d = (p.be * (1 - p.r) - p.al - 2 * p.be * (1 - p.r) * (1 - p.r));
        return [['Weight on public signal: Bayesian / equilibrium', (1 - b).toFixed(3) + ' / ' + kk.toFixed(3), true], ['Expected squared error of actions', loss.toFixed(4)], ['More public precision raises the error?', d > 0 ? 'yes' : 'no'], ['Price weight on public signal, 3 periods out', (1 - b * b * b).toFixed(3)]]; },
      tip: (p, x) => `r = <b>${x.toFixed(2)}</b><br>weight ${kap(p, x).toFixed(3)}`
    });
  }


  /* @@VI-2-1@@ */
  /* VI.2.1  Kyle (1985): strategic informed trading */
  {
    const backward = (N, SN, su) => { const dt = 1 / N; let al = 0, de = 0, Sn = SN; const out = [];
      for (let n = N; n >= 1; n--) { const f = l => 2 * dt * su * su * l * l * (1 - al * l) - Sn * (1 - 2 * al * l); let lo = 1e-12, hi = al > 0 ? (1 - 1e-12) / (2 * al) : 1e6;
        for (let i = 0; i < 200; i++) { const m = 0.5 * (lo + hi); if (f(m) < 0) lo = m; else hi = m; } const lam = 0.5 * (lo + hi), bdt = (1 - 2 * al * lam) / (2 * lam * (1 - al * lam));
        const Sp = Sn / (1 - bdt * lam); out.push([n, lam, Sn]); de += al * lam * lam * su * su * dt; al = 1 / (4 * lam * (1 - al * lam)); Sn = Sp; }
      return { S0: Sn, al, de, path: out.reverse() }; };
    const memo = {};
    const solve = p => { const key = [p.N, p.su, p.S0].join(); if (memo[key]) return memo[key]; let lo = Math.log(1e-14), hi = Math.log(p.S0);
      for (let i = 0; i < 100; i++) { const m = 0.5 * (lo + hi); if (backward(p.N, Math.exp(m), p.su).S0 < p.S0) lo = m; else hi = m; }
      const r = backward(p.N, Math.exp(0.5 * (lo + hi)), p.su); return (memo[key] = { prof: r.al * p.S0 + r.de, path: r.path }); };
    W['kyle'] = W.__line({
      title: 'How an insider’s information enters prices', prefix: 'kyle',
      sub: 'Residual variance of the asset value given order flow, Var(v | order flow), after each of N auctions over one trading day, in the Kyle (1985) equilibrium; the dashed line is the continuous-time limit Σt = (1 − t)Σ0.',
      legend: [['N auctions', 'var(--series1)'], ['Continuous trading', 'var(--series2)']],
      sliders: [{ id: 'kyle-N', key: 'N', label: 'Number of auctions N', min: 1, max: 60, step: 1, value: 4, fmt: v => v.toFixed(0) },
                { id: 'kyle-su', key: 'su', label: 'Noise trading volatility σu', min: 0.25, max: 4, step: 0.25, value: 1, fmt: v => v.toFixed(2) },
                { id: 'kyle-S0', key: 'S0', label: 'Prior variance Σ₀', min: 0.25, max: 4, step: 0.25, value: 1, fmt: v => v.toFixed(2) }],
      x: () => [0, 1], xl: 'Time of day', yl: 'Residual variance', xf: v => v.toFixed(1), yf: v => v.toFixed(2),
      ylim: p => [0, p.S0 * 1.05],
      series: p => { const s = solve(p), pts = [[0, p.S0]]; s.path.forEach(([n, , S]) => { pts.push([n / p.N, pts[pts.length - 1][1]]); pts.push([n / p.N, S]); }); return [{ pts: [[0, p.S0], [1, 0]], color: 'var(--series2)', width: 2, dash: '5 4' }, { pts, color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const s = solve(p), l = s.path.map(x => x[1]); return [['Insider expected profit', s.prof.toFixed(4), true], ['Continuous-time profit √Σ₀ σu', Math.sqrt(p.S0 * p.su * p.su).toFixed(4)], ['Residual variance at the close', s.path[s.path.length - 1][2].toFixed(4)], ['Price impact λ, first / last auction', l[0].toFixed(3) + ' / ' + l[l.length - 1].toFixed(3)]]; },
      tip: (p, x) => `time <b>${x.toFixed(2)}</b>`
    });
  }

  /* @@VI-2-2@@ */
  /* VI.2.2  Glosten-Milgrom: sequential trade and the bid-ask spread */
  {
    const quotes = (d, mu) => { const h = mu + (1 - mu) / 2, l = (1 - mu) / 2, dB = d * h / (d * h + (1 - d) * l), dS = d * (1 - h) / (d * (1 - h) + (1 - d) * (1 - l)); return [dB, dS]; };
    const memo = {};
    const sim = mu => { const k = mu.toFixed(3); if (memo[k]) return memo[k];
      let a = 7; const rnd = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
      const M = 3000, T = 150, sp = new Array(T).fill(0), err = new Array(T).fill(0), first = []; let loss = 0;
      for (let m = 0; m < M; m++) { const V = rnd() < 0.5; let d = 0.5, f = -1;
        for (let t = 0; t < T; t++) { const [dB, dS] = quotes(d, mu); sp[t] += (dB - dS) / M; err[t] += Math.abs(d - (V ? 1 : 0)) / M;
          const inf = rnd() < mu, buy = inf ? V : rnd() < 0.5, p = buy ? dB : dS; if (!inf) loss += (buy ? 1 : -1) * ((V ? 1 : 0) - p);
          d = buy ? dB : dS; if (f < 0 && Math.abs(d - (V ? 1 : 0)) < 0.01) f = t + 1; }
        first.push(f < 0 ? T + 1 : f); }
      first.sort((x, y) => x - y);
      return (memo[k] = { sp, err, med: first[Math.floor(M / 2)], loss: loss / (M * T) }); };
    W['glosten-milgrom'] = W.__line({
      title: 'Adverse selection, spreads and learning from trades', prefix: 'glosten-milgrom',
      sub: 'Average bid–ask spread and average pricing error |E[V | history] − V| over 3,000 simulated trading histories. Value 0 or 1 with equal prior probability; a share μ of customers is informed.',
      legend: [['Bid–ask spread', 'var(--series1)'], ['Pricing error', 'var(--series2)']],
      sliders: [{ id: 'glosten-milgrom-mu', key: 'mu', label: 'Share of informed traders μ', min: 0.05, max: 0.6, step: 0.05, value: 0.2, fmt: v => v.toFixed(2) }],
      x: () => [0, 149], xl: 'Number of trades', yl: 'Spread / error', xf: v => v.toFixed(0), yf: v => v.toFixed(2),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.1],
      series: p => { const s = sim(p.mu); return [{ pts: s.err.map((v, t) => [t, v]), color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: s.sp.map((v, t) => [t, v]), color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const s = sim(p.mu); return [['Spread at the prior', s.sp[0].toFixed(3), true], ['Average spread after 50 trades', s.sp[50].toFixed(4)], ['Median trades until beliefs settle', s.med > 150 ? '> 150' : String(s.med)], ['Uninformed gain per trade, first 150', s.loss.toFixed(4)]]; },
      tip: (p, x) => { const s = sim(p.mu), t = Math.min(149, Math.max(0, Math.round(x))); return `trade <b>${t}</b><br>spread ${s.sp[t].toFixed(4)}, error ${s.err[t].toFixed(4)}`; }
    });
  }


  /* @@VI-2-3@@ */
  /* VI.2.3  Inventory risk and the price of immediacy (Grossman-Miller) */
  {
    const eq = p => { const M = Math.max(1, Math.floor(p.sig * p.sz * Math.sqrt(p.a / (2 * p.c)) - 1)); return { M, gain: 0.5 * p.a * p.sig * p.sig * p.sz * p.sz / ((M + 1) * (M + 1)) }; };
    W['inventory'] = W.__line({
      title: 'The price concession for absorbing a liquidity shock', prefix: 'inventory',
      sub: 'Expected rebound E[p₂] − p₁ required by CARA market makers to absorb a sale of z units, shared with the selling customer, for a monopolist and for the number of market makers that enter when entry costs c (Grossman and Miller, 1988).',
      legend: [['One market maker', 'var(--series2)'], ['Free-entry number of market makers', 'var(--series1)']],
      sliders: [{ id: 'inventory-a', key: 'a', label: 'Risk aversion a', min: 0.5, max: 6, step: 0.5, value: 2, fmt: v => v.toFixed(1) },
                { id: 'inventory-sig', key: 'sig', label: 'Asset volatility σ', min: 0.25, max: 3, step: 0.25, value: 1, fmt: v => v.toFixed(2) },
                { id: 'inventory-sz', key: 'sz', label: 'Volatility of liquidity shocks σz', min: 0.25, max: 3, step: 0.25, value: 1, fmt: v => v.toFixed(2) },
                { id: 'inventory-c', key: 'c', label: 'Entry cost c', min: 0.002, max: 0.2, step: 0.002, value: 0.01, fmt: v => v.toFixed(3) }],
      x: () => [0, 3], xl: 'Size of liquidity sale z', yl: 'Price concession', xf: v => v.toFixed(1), yf: v => v.toFixed(2),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.05],
      series: p => { const e = eq(p), m1 = [], mf = []; for (let z = 0; z <= 3.001; z += 0.05) { m1.push([z, p.a * p.sig * p.sig * z / 2]); mf.push([z, p.a * p.sig * p.sig * z / (e.M + 1)]); } return [{ pts: m1, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: mf, color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const e = eq(p); return [['Market makers that enter', String(e.M), true], ['Concession per unit of shock', (p.a * p.sig * p.sig / (e.M + 1)).toFixed(3)], ['Monopolist concession per unit', (p.a * p.sig * p.sig / 2).toFixed(3)], ['Expected gain per market maker', e.gain.toFixed(4)]]; },
      tip: (p, x) => { const e = eq(p); return `z = <b>${x.toFixed(2)}</b><br>concession ${(p.a * p.sig * p.sig * x / (e.M + 1)).toFixed(3)}`; }
    });
  }


  /* @@VI-2-4@@ */
  /* VI.2.4  Limit order books: make or take */
  {
    const fill = (n, L) => { let p = Math.exp(-L), c = p; for (let k = 1; k <= n; k++) { p *= L / k; c += p; } return Math.max(0, 1 - c); };
    const share = (p, n) => { const pi = fill(n, p.L); const ys = Math.min(Math.max((0.5 * p.s * (1 + pi) - pi * p.as) / (1 - pi), 0), 1); return { pi, m: 1 - ys }; };
    W['order-choice'] = W.__line({
      title: 'Limit or market order? The role of the queue', prefix: 'order-choice',
      sub: 'Fill probability of a new limit order behind a queue of n orders, when opposite market orders arrive as a Poisson number with mean Λ before the deadline, and the share of arriving traders (private values uniform on [0, 1]) who prefer a market order.',
      legend: [['Share using market orders', 'var(--series1)'], ['Fill probability of a limit order', 'var(--series2)']],
      sliders: [{ id: 'order-choice-s', key: 's', label: 'Bid–ask spread', min: 0.02, max: 0.4, step: 0.01, value: 0.1, fmt: v => v.toFixed(2) },
                { id: 'order-choice-L', key: 'L', label: 'Expected opposite market orders Λ', min: 0.5, max: 10, step: 0.5, value: 3, fmt: v => v.toFixed(1) },
                { id: 'order-choice-as', key: 'as', label: 'Adverse-selection cost when filled', min: 0, max: 0.1, step: 0.005, value: 0, fmt: v => v.toFixed(3) },
                { id: 'order-choice-n', key: 'n', label: 'Queue ahead (readout)', min: 0, max: 15, step: 1, value: 2, fmt: v => v.toFixed(0) }],
      x: () => [0, 15], xl: 'Orders queued ahead n', yl: 'Probability / share', xf: v => v.toFixed(0), yf: v => pct(v, 0),
      ylim: () => [0, 1.02],
      series: p => { const a = [], b = []; for (let n = 0; n <= 15; n++) { const r = share(p, n); a.push([n, r.m]); b.push([n, r.pi]); } return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.n, y: share(p, p.n).m, color: 'var(--series1)' }],
      readout: p => { const r = share(p, p.n); return [['Fill probability of a new limit order', pct(r.pi, 1)], ['Share using market orders', pct(r.m, 1), true], ['Threshold private value', (1 - r.m).toFixed(3)]]; },
      tip: (p, x) => { const r = share(p, Math.round(x)); return `queue <b>${Math.round(x)}</b><br>fill ${pct(r.pi, 1)}, market orders ${pct(r.m, 1)}`; }
    });
  }


  /* @@VI-2-5@@ */
  /* VI.2.5  Optimal execution: Almgren-Chriss and Obizhaeva-Wang */
  {
    const X = 1, T = 1, sig = 1, gam = 0.05;
    const ac = (p, t) => { if (p.lam <= 0) return X * (1 - t / T); const k = Math.sqrt(p.lam * sig * sig / p.eta); return X * Math.sinh(k * (T - t)) / Math.sinh(k * T); };
    const ev = p => { let E = 0, V = 0; const n = 4000, h = T / n; for (let i = 0; i < n; i++) { const t = (i + 0.5) * h, v = (ac(p, i * h) - ac(p, (i + 1) * h)) / h, x = ac(p, t); E += p.eta * v * v * h; V += sig * sig * x * x * h; } return [0.5 * gam * X * X + E, V]; };
    W['execution'] = W.__line({
      title: 'Optimal schedules for liquidating a position', prefix: 'execution',
      sub: 'Holdings remaining during the execution of a sale of one unit over the horizon: Almgren–Chriss with risk aversion λ and temporary impact η (volatility 1), constant-rate trading, and Obizhaeva–Wang with transient impact that decays at rate ρ (blocks at the start and end).',
      legend: [['Almgren–Chriss', 'var(--series1)'], ['Constant rate', 'var(--series2)'], ['Obizhaeva–Wang', 'var(--series3)']],
      sliders: [{ id: 'execution-lam', key: 'lam', label: 'Risk aversion λ', min: 0, max: 20, step: 0.5, value: 1, fmt: v => v.toFixed(1) },
                { id: 'execution-eta', key: 'eta', label: 'Temporary impact η', min: 0.02, max: 0.5, step: 0.01, value: 0.1, fmt: v => v.toFixed(2) },
                { id: 'execution-rho', key: 'rho', label: 'Resilience ρ (per horizon)', min: 0.5, max: 30, step: 0.5, value: 5, fmt: v => v.toFixed(1) }],
      x: () => [0, 1], xl: 'Time', yl: 'Holdings remaining', xf: v => v.toFixed(1), yf: v => v.toFixed(1),
      ylim: () => [0, 1.02],
      series: p => { const a = [], b = [[0, 1], [1, 0]], blk = X / (p.rho * T + 2); for (let t = 0; t <= 1.0001; t += 0.005) a.push([t, ac(p, t)]); const o = [[0, X], [0, X - blk], [T, blk], [T, 0]];
        return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: o, color: 'var(--series3)', width: 2, dash: '2 3' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const [E, V] = ev(p), blk = X / (p.rho * T + 2); return [['Almgren–Chriss expected cost / variance', E.toFixed(3) + ' / ' + V.toFixed(3), true], ['Holdings at mid-horizon', ac(p, 0.5).toFixed(3)], ['Obizhaeva–Wang block at start and end', blk.toFixed(3)], ['Obizhaeva–Wang transient cost', (X * X / (p.rho * T + 2)).toFixed(3)]]; },
      tip: (p, x) => `time <b>${x.toFixed(2)}</b><br>Almgren–Chriss holdings ${ac(p, x).toFixed(3)}`
    });
  }


  /* @@VI-2-6@@ */
  /* VI.2.6  Latency arbitrage and frequent batch auctions */
  {
    const solve = (f) => { let lo = 0, hi = 50; for (let i = 0; i < 100; i++) { const m = 0.5 * (lo + hi); if (f(m) > 0) hi = m; else lo = m; } return 0.5 * (lo + hi); };
    const clob = (p, N) => solve(s => p.lI * s - p.lJ * (N - 1) / N * Math.exp(-s));
    const fba = p => solve(s => p.lI * s - p.lJ * p.phi * Math.exp(-s));
    W['latency'] = W.__line({
      title: 'The cost of sniping in continuous markets', prefix: 'latency',
      sub: 'Zero-profit half-spread of a liquidity provider whose stale quotes are sniped after public jumps (exponential, mean 1) unless he wins a race against N − 1 fast traders, against a frequent batch auction in which only a share φ of each interval is exposed.',
      legend: [['Continuous limit order book', 'var(--series1)'], ['Frequent batch auction', 'var(--series2)']],
      sliders: [{ id: 'latency-lI', key: 'lI', label: 'Investor arrival rate λI', min: 1, max: 20, step: 1, value: 5, fmt: v => v.toFixed(0) },
                { id: 'latency-lJ', key: 'lJ', label: 'Public jump rate λJ', min: 0.2, max: 5, step: 0.2, value: 1, fmt: v => v.toFixed(1) },
                { id: 'latency-phi', key: 'phi', label: 'Exposed share of a batch φ', min: 0.005, max: 0.5, step: 0.005, value: 0.1, fmt: v => v.toFixed(3) },
                { id: 'latency-c', key: 'c', label: 'Cost of speed c', min: 0.01, max: 0.5, step: 0.01, value: 0.05, fmt: v => v.toFixed(2) }],
      x: () => [2, 30], xl: 'Number of fast traders N', yl: 'Half-spread', xf: v => v.toFixed(0), yf: v => v.toFixed(2),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.1],
      series: p => { const a = [], b = []; for (let n = 2; n <= 30; n++) { a.push([n, clob(p, n)]); b.push([n, fba(p)]); } return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { let lo = 1.01, hi = 5000; for (let i = 0; i < 100; i++) { const m = 0.5 * (lo + hi); if (p.lJ * Math.exp(-clob(p, m)) / m - p.c > 0) lo = m; else hi = m; } const Ns = 0.5 * (lo + hi), s5 = clob(p, 5);
        return [['Half-spread, continuous (N = 5) / batch', s5.toFixed(3) + ' / ' + fba(p).toFixed(3), true], ['Investors’ sniping cost per unit time (N = 5)', (p.lI * s5).toFixed(3)], ['Fast traders with free entry', Ns.toFixed(1)], ['Spent on speed per unit time', (Ns * p.c).toFixed(3)]]; },
      tip: (p, x) => `N = <b>${Math.round(x)}</b><br>half-spread ${clob(p, Math.round(x)).toFixed(3)}`
    });
  }


  /* @@VI-2-7@@ */
  /* VI.2.7  Measuring liquidity and information from trades */
  {
    W['liquidity-measures'] = W.__line({
      title: 'What the Roll estimator misses', prefix: 'liquidity-measures',
      sub: 'Effective spread 2(c + λ) and the Roll estimate 2√(c(c + λ)) as the informational share λ/(c + λ) of the effective half-spread rises, for trades with independent directions. The readout also reports PIN for a chosen daily order-flow model.',
      legend: [['True effective spread', 'var(--series2)'], ['Roll estimate', 'var(--series1)']],
      sliders: [{ id: 'liquidity-measures-h', key: 'h', label: 'Effective half-spread c + λ', min: 0.01, max: 0.2, step: 0.005, value: 0.08, fmt: v => v.toFixed(3) },
                { id: 'liquidity-measures-th', key: 'th', label: 'Informational share (readout)', min: 0, max: 0.95, step: 0.05, value: 0.4, fmt: v => pct(v, 0) },
                { id: 'liquidity-measures-al', key: 'al', label: 'Probability of a news day α', min: 0.05, max: 0.9, step: 0.05, value: 0.4, fmt: v => v.toFixed(2) },
                { id: 'liquidity-measures-mu', key: 'mu', label: 'Informed arrival rate μ', min: 5, max: 100, step: 5, value: 40, fmt: v => v.toFixed(0) },
                { id: 'liquidity-measures-ep', key: 'ep', label: 'Uninformed arrival rate ε', min: 10, max: 200, step: 10, value: 50, fmt: v => v.toFixed(0) }],
      x: () => [0, 0.95], xl: 'Informational share of the effective spread', yl: 'Spread', xf: v => pct(v, 0), yf: v => v.toFixed(2),
      ylim: p => [0, 2 * p.h * 1.1],
      series: p => { const r = []; for (let t = 0; t <= 0.9501; t += 0.01) r.push([t, 2 * p.h * Math.sqrt(1 - t)]); return [{ pts: [[0, 2 * p.h], [0.95, 2 * p.h]], color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: r, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.th, y: 2 * p.h * Math.sqrt(1 - p.th), color: 'var(--series1)' }],
      readout: p => { const lam = p.th * p.h, c = p.h - lam; return [['Roll estimate / true effective spread', (2 * Math.sqrt(c * (c + lam))).toFixed(4) + ' / ' + (2 * p.h).toFixed(4)], ['Understatement by Roll', pct(1 - Math.sqrt(1 - p.th), 1), true], ['Permanent impact / transitory half-spread', lam.toFixed(4) + ' / ' + c.toFixed(4)], ['PIN', (p.al * p.mu / (p.al * p.mu + 2 * p.ep)).toFixed(3)]]; },
      tip: (p, x) => `informational share <b>${pct(x, 0)}</b><br>Roll ${(2 * p.h * Math.sqrt(1 - x)).toFixed(4)}`
    });
  }

  /* @@VI-3-1@@ */
  /* VI.3.1  Liquidity and asset prices: the Amihud-Mendelson clientele effect */
  {
    const r = 0.03, smax = 0.06;
    const setup = p => { const w3 = Math.max(0, 1 - p.w1 - p.w2), pr = [[p.m1, p.w1], [p.m2, p.w2], [p.m3, w3]].sort((x, y) => y[0] - x[0]), w = pr.map(x => x[1]), mu = pr.map(x => x[0]), tot = w[0] + w[1] + w[2]; const cut = [0, smax * w[0] / tot, smax * (w[0] + w[1]) / tot, smax]; return { w, mu, cut }; };  // the most active clientele holds the lowest spreads
    const R = (p, s) => { const { mu, cut } = setup(p); let v = r; for (let j = 0; j < 3; j++) v += mu[j] * Math.max(0, Math.min(s, cut[j + 1]) - cut[j]); return v; };
    W['liquidity-premium'] = W.__line({
      title: 'Required returns and spreads with investor clienteles', prefix: 'liquidity-premium',
      sub: 'Gross required return as a function of the bid–ask spread when three clienteles with different trading frequencies sort into assets (spreads uniform by value from 0 to 6%), against the linear relation with a common average trading frequency. Riskless rate 3%.',
      legend: [['Clientele equilibrium', 'var(--series1)'], ['Common average frequency', 'var(--series2)']],
      sliders: [{ id: 'liquidity-premium-m1', key: 'm1', label: 'Trades per year, active clientele', min: 1, max: 12, step: 0.5, value: 4, fmt: v => v.toFixed(1) },
                { id: 'liquidity-premium-m2', key: 'm2', label: 'Trades per year, middle clientele', min: 0.25, max: 4, step: 0.25, value: 1, fmt: v => v.toFixed(2) },
                { id: 'liquidity-premium-m3', key: 'm3', label: 'Trades per year, patient clientele', min: 0.05, max: 1, step: 0.05, value: 0.25, fmt: v => v.toFixed(2) },
                { id: 'liquidity-premium-w1', key: 'w1', label: 'Wealth share, active clientele', min: 0.05, max: 0.6, step: 0.05, value: 0.3, fmt: v => pct(v, 0) },
                { id: 'liquidity-premium-w2', key: 'w2', label: 'Wealth share, middle clientele', min: 0.05, max: 0.6, step: 0.05, value: 0.4, fmt: v => pct(v, 0) }],
      x: () => [0, smax], xl: 'Bid–ask spread', yl: 'Required gross return', xf: v => pct(v, 0), yf: v => pct(v, 0),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.08],
      series: p => { const { w, mu } = setup(p), tot = w[0] + w[1] + w[2], avg = (w[0] * mu[0] + w[1] * mu[1] + w[2] * mu[2]) / tot, a = [], b = []; for (let s = 0; s <= smax + 1e-9; s += 0.0005) { a.push([s, R(p, s)]); b.push([s, r + avg * s]); } return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const { cut } = setup(p); return [{ x: cut[1], y: R(p, cut[1]), color: 'var(--series1)' }, { x: cut[2], y: R(p, cut[2]), color: 'var(--series1)' }]; },
      readout: p => { const { mu, cut } = setup(p), net = [0, 1, 2].map(j => R(p, cut[j]) - mu[j] * cut[j]); return [['Clientele cutoffs (spread)', pct(cut[1], 1) + ' / ' + pct(cut[2], 1)], ['Required return at 1% / 6% spread', pct(R(p, 0.01), 2) + ' / ' + pct(R(p, 0.06), 2), true], ['Net returns of clienteles', net.map(x => pct(x, 1)).join(' / ')]]; },
      tip: (p, x) => `spread <b>${pct(x, 2)}</b><br>required return ${pct(R(p, x), 2)}`
    });
  }


  /* @@VI-3-2@@ */
  /* VI.3.2  Search frictions in OTC markets (Duffie, Garleanu and Pedersen) */
  {
    const r = 0.05, ld = 2, s = 0.8;
    const eq = (p, rho) => { const D = r + p.lu + ld + rho * p.z; return { M: 1 / r - p.d / r * p.lu / D, spr: (1 - p.z) * p.d / D, mis: p.lu / (p.lu + ld + rho) }; };
    W['otc-search'] = W.__line({
      title: 'Search frictions, prices and spreads', prefix: 'otc-search',
      sub: 'Discount of the interdealer price from the frictionless value 1/r = 20 and the dealer bid–ask spread (as % of 1/r) against the rate at which investors meet dealers. Low-valuation owners bear holding cost δ; types switch to low at rate λu and back at rate 2; investors keep a share z of bargaining surplus.',
      legend: [['Price discount', 'var(--series1)'], ['Bid–ask spread', 'var(--series2)']],
      sliders: [{ id: 'otc-search-d', key: 'd', label: 'Holding cost of low types δ', min: 0.5, max: 5, step: 0.25, value: 2.5, fmt: v => v.toFixed(2) },
                { id: 'otc-search-lu', key: 'lu', label: 'Rate of liquidity shocks λu', min: 0.05, max: 1, step: 0.05, value: 0.2, fmt: v => v.toFixed(2) },
                { id: 'otc-search-z', key: 'z', label: 'Investor bargaining power z', min: 0, max: 1, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'otc-search-rho', key: 'rho', label: 'Dealer contact rate ρ (readout)', min: 0.5, max: 100, step: 0.5, value: 10, fmt: v => v.toFixed(1) }],
      x: () => [0.5, 100], xl: 'Dealer contact rate ρ (per year)', yl: 'Share of frictionless value', xf: v => v.toFixed(0), yf: v => pct(v, 0),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.1],
      series: p => { const a = [], b = []; for (let rho = 0.5; rho <= 100.001; rho += 0.5) { const e = eq(p, rho); a.push([rho, 1 - e.M * r]); b.push([rho, e.spr * r]); } return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.rho, y: 1 - eq(p, p.rho).M * r, color: 'var(--series1)' }],
      readout: p => { const e = eq(p, p.rho); return [['Interdealer price (frictionless 20)', e.M.toFixed(3), true], ['Price discount', pct(1 - e.M * r, 2)], ['Bid–ask spread', e.spr.toFixed(3)], ['Share held by low-valuation owners', pct(e.mis, 2)]]; },
      tip: (p, x) => { const e = eq(p, x); return `ρ = <b>${x.toFixed(1)}</b><br>discount ${pct(1 - e.M * r, 2)}, spread ${e.spr.toFixed(3)}`; }
    });
  }


  /* @@VI-3-3@@ */
  /* VI.3.3  Endogenous intermediation in OTC markets */
  {
    const G = 200, s = 0.5, d = []; for (let i = 0; i < G; i++) d.push((i + 0.5) / G);
    const memo = {};
    const steady = p => { const key = [p.lam, p.g].join(); if (memo[key]) return memo[key]; let phi = new Array(G).fill(s), O = [], N = [];
      for (let it = 0; it < 20000; it++) { O = []; N = new Array(G); let c = 0; for (let i = 0; i < G; i++) { c += phi[i] / G; O.push(c - phi[i] / (2 * G)); } c = 0; for (let i = G - 1; i >= 0; i--) { c += (1 - phi[i]) / G; N[i] = c - (1 - phi[i]) / (2 * G); }
        let err = 0; const nw = phi.map((f, i) => { const v = (p.g * s + p.lam * O[i]) / (p.g + p.lam * O[i] + p.lam * N[i]); err = Math.max(err, Math.abs(v - f)); return 0.5 * f + 0.5 * v; }); phi = nw; if (err < 1e-10) break; }
      const vol = phi.map((f, i) => p.lam * ((1 - f) * O[i] + f * N[i])); return (memo[key] = { phi, vol }); };
    W['intermediation'] = W.__line({
      title: 'Who intermediates in a bilateral market', prefix: 'intermediation',
      sub: 'Steady-state probability of owning the asset and trading intensity by valuation, when investors with valuations redrawn uniformly at rate γ meet at rate λ and trade whenever an owner meets a non-owner who values the asset more. Supply 0.5 per investor.',
      legend: [['Ownership probability', 'var(--series1)'], ['Trades per unit time', 'var(--series2)'], ['Frictionless ownership', 'var(--series3)']],
      sliders: [{ id: 'intermediation-lam', key: 'lam', label: 'Meeting rate λ', min: 1, max: 100, step: 1, value: 20, fmt: v => v.toFixed(0) },
                { id: 'intermediation-g', key: 'g', label: 'Rate of valuation shocks γ', min: 0.2, max: 5, step: 0.2, value: 1, fmt: v => v.toFixed(1) }],
      x: () => [0, 1], xl: 'Valuation', yl: 'Probability / trades', xf: v => v.toFixed(1), yf: v => v.toFixed(1),
      ylim: (p, ys) => [0, Math.max(1.05, ...ys) * 1.05],
      series: p => { const st = steady(p); return [{ pts: [[0, 0], [0.5, 0], [0.5, 1], [1, 1]], color: 'var(--series3)', width: 1.5, dash: '2 3' }, { pts: d.map((x, i) => [x, st.vol[i]]), color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: d.map((x, i) => [x, st.phi[i]]), color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const st = steady(p); let top = 0, n = 0, W = 0, V = 0; d.forEach((x, i) => { if (x > 0.5) { top += st.phi[i]; n++; } W += st.phi[i] * x / G; V += st.vol[i] / G; });
        return [['High-valuation half that owns', pct(top / n, 1), true], ['Average owner valuation (frictionless 0.75)', (W / s).toFixed(3)], ['Trades per investor per unit time', (V / 2).toFixed(3)], ['Peak trading intensity', Math.max(...st.vol).toFixed(3)]]; },
      tip: (p, x) => { const st = steady(p), i = Math.min(G - 1, Math.max(0, Math.floor(x * G))); return `valuation <b>${x.toFixed(2)}</b><br>owns ${pct(st.phi[i], 1)}, trades ${st.vol[i].toFixed(3)}`; }
    });
  }

  /* @@VI-4-1@@ */
  /* VI.4.1  Noise-trader risk (De Long, Shleifer, Summers and Waldmann) */
  {
    const r = 0.05;
    const disc = p => 2 * p.g * p.mu * p.mu * p.sr * p.sr / (r * (1 + r) * (1 + r));
    const price = (p, rs) => 1 + p.mu * rs / r - disc(p);
    const rel = (p, rs) => rs - (1 + r) * (1 + r) * (rs * rs + p.sr * p.sr) / (2 * p.g * p.mu * p.sr * p.sr);
    W['noise-traders'] = W.__line({
      title: 'Noise-trader risk: prices and who earns more', prefix: 'noise-traders',
      sub: 'Mean price of an asset with a certain dividend (fundamental value 1) and the expected return of noise traders relative to sophisticated investors, against noise traders’ average misperception ρ*, in the overlapping-generations model of De Long, Shleifer, Summers and Waldmann (1990). Riskless rate 5%.',
      legend: [['Mean price', 'var(--series1)'], ['Noise traders’ relative return', 'var(--series2)'], ['Fundamental value', 'var(--series3)']],
      sliders: [{ id: 'noise-traders-mu', key: 'mu', label: 'Share of noise traders μ', min: 0.02, max: 0.5, step: 0.02, value: 0.1, fmt: v => v.toFixed(2) },
                { id: 'noise-traders-sr', key: 'sr', label: 'Volatility of misperceptions σρ', min: 0.05, max: 0.5, step: 0.05, value: 0.2, fmt: v => v.toFixed(2) },
                { id: 'noise-traders-g', key: 'g', label: 'Risk aversion γ', min: 5, max: 150, step: 5, value: 60, fmt: v => v.toFixed(0) }],
      x: () => [-0.2, 0.6], xl: 'Average misperception ρ*', yl: 'Price / relative return', xf: v => v.toFixed(1), yf: v => v.toFixed(2),
      ylim: (p, ys) => [Math.max(-1.5, Math.min(...ys)) - 0.05, Math.min(3, Math.max(...ys)) + 0.05],
      series: p => { const a = [], b = []; for (let x = -0.2; x <= 0.6001; x += 0.005) { a.push([x, price(p, x)]); b.push([x, rel(p, x)]); } return [{ pts: [[-0.2, 1], [0.6, 1]], color: 'var(--series3)', width: 1.5, dash: '2 3' }, { pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const A = (1 + r) * (1 + r) / (2 * p.g * p.mu * p.sr * p.sr), D = 1 - 4 * A * A * p.sr * p.sr; const reg = D > 0 ? ((1 - Math.sqrt(D)) / (2 * A)).toFixed(3) + ' to ' + ((1 + Math.sqrt(D)) / (2 * A)).toFixed(3) : 'none';
        return [['Discount from noise-trader risk', disc(p).toFixed(3), true], ['Price volatility μσρ/(1+r)', (p.mu * p.sr / (1 + r)).toFixed(4)], ['ρ* where noise traders earn more', reg], ['Relative return at ρ* = 0.2', rel(p, 0.2).toFixed(4)]]; },
      tip: (p, x) => `ρ* = <b>${x.toFixed(2)}</b><br>price ${price(p, x).toFixed(3)}, relative return ${rel(p, x).toFixed(4)}`
    });
  }


  /* @@VI-4-2@@ */
  /* VI.4.2  Performance-based arbitrage (Shleifer and Vishny) */
  {
    const V = 1;
    const p2of = (p, D1, a, S2) => { const p1 = V - p.S1 + D1, p2 = (V - S2 + p.F1 - a * D1) / (1 - a * D1 / p1); return { p1, p2, F2: p.F1 - a * D1 * (1 - p2 / p1) }; };
    const foc = (p, D1, a, S2) => { const e = p2of(p, D1, a, S2); return (1 - p.q) * (V / e.p1 - 1) - p.q * (V / e.p2) * a * (1 - e.p2 / e.p1); };
    const eq = (p, a, S2) => { let D1; if (foc(p, p.F1, a, S2) >= 0) D1 = p.F1; else if (foc(p, 0, a, S2) <= 0) D1 = 0; else { let lo = 0, hi = p.F1; for (let i = 0; i < 80; i++) { const m = 0.5 * (lo + hi); if (foc(p, m, a, S2) > 0) lo = m; else hi = m; } D1 = 0.5 * (lo + hi); } return Object.assign({ D1 }, p2of(p, D1, a, S2)); };
    W['performance-arbitrage'] = W.__line({
      title: 'When arbitrage capital flees after losses', prefix: 'performance-arbitrage',
      sub: 'Price after a deeper noise shock S₂ when arbitrageurs’ capital is withdrawn in proportion a to their losses, with flows proportional to performance (a = 1) and without arbitrageurs. Fundamental value 1; first shock S₁; arbitrage capital F₁; probability q that the shock deepens.',
      legend: [['Performance-sensitive flows (chosen a)', 'var(--series1)'], ['Proportional flows (a = 1)', 'var(--series2)'], ['No arbitrageurs', 'var(--series3)']],
      sliders: [{ id: 'performance-arbitrage-a', key: 'a', label: 'Flow sensitivity a', min: 1, max: 4, step: 0.1, value: 2, fmt: v => v.toFixed(1) },
                { id: 'performance-arbitrage-F1', key: 'F1', label: 'Arbitrage capital F₁', min: 0.05, max: 0.4, step: 0.01, value: 0.2, fmt: v => v.toFixed(2) },
                { id: 'performance-arbitrage-S1', key: 'S1', label: 'Initial noise shock S₁', min: 0.1, max: 0.4, step: 0.01, value: 0.3, fmt: v => v.toFixed(2) },
                { id: 'performance-arbitrage-q', key: 'q', label: 'Probability the shock deepens q', min: 0.05, max: 0.9, step: 0.05, value: 0.3, fmt: v => v.toFixed(2) }],
      x: p => [p.S1, p.S1 + 0.3], xl: 'Deeper noise shock S₂', yl: 'Price after the deeper shock', xf: v => v.toFixed(2), yf: v => v.toFixed(2),
      ylim: (p, ys) => [Math.min(...ys) - 0.02, 1.0],
      series: p => { const a = [], b = [], c = []; for (let s = p.S1; s <= p.S1 + 0.3001; s += 0.005) { a.push([s, eq(p, p.a, s).p2]); b.push([s, eq(p, 1, s).p2]); c.push([s, V - s]); } return [{ pts: c, color: 'var(--series3)', width: 1.5, dash: '2 3' }, { pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const S2 = p.S1 + 0.1, e = eq(p, p.a, S2); return [['Date-1 investment / price', e.D1.toFixed(3) + ' / ' + e.p1.toFixed(3)], ['Price if shock deepens to S₁ + 0.1', e.p2.toFixed(3), true], ['Capital left after the shock', e.F2.toFixed(3)], ['Amplification multiplier', (1 / (1 - p.a * e.D1 / e.p1)).toFixed(3)]]; },
      tip: (p, x) => `S₂ = <b>${x.toFixed(2)}</b><br>price ${eq(p, p.a, x).p2.toFixed(3)} (a = 1: ${eq(p, 1, x).p2.toFixed(3)})`
    });
  }


  /* @@VI-4-3@@ */
  /* VI.4.3  Short-sale constraints and divergence of opinion (Miller) */
  {
    const N = W.__normal, mu = 1, k = 1;
    const psi = x => x * N.Phi(x) + N.phi(x);
    const price = (p, sd, c) => { if (sd <= 0) return mu - k * p.q; const f = P => (sd * psi((mu - P) / sd) - (isFinite(c) ? sd * psi((P - c - mu) / sd) : 0)) / k - p.q; let lo = mu - 5, hi = mu + 10; for (let i = 0; i < 100; i++) { const m = 0.5 * (lo + hi); if (f(m) > 0) lo = m; else hi = m; } return 0.5 * (lo + hi); };
    W['short-constraints'] = W.__line({
      title: 'Disagreement and short-sale constraints', prefix: 'short-constraints',
      sub: 'Market-clearing price when investors’ valuations are normal with mean 1 and dispersion σd, with free short selling, a short-sale fee c and a ban. Demands (v − p)/k with k = 1; supply q per investor.',
      legend: [['Short sales prohibited', 'var(--series1)'], ['Short-sale fee c', 'var(--series2)'], ['Free short selling', 'var(--series3)']],
      sliders: [{ id: 'short-constraints-q', key: 'q', label: 'Supply per investor q', min: 0.05, max: 1, step: 0.05, value: 0.3, fmt: v => v.toFixed(2) },
                { id: 'short-constraints-c', key: 'c', label: 'Short-sale fee c', min: 0, max: 1, step: 0.02, value: 0.1, fmt: v => v.toFixed(2) },
                { id: 'short-constraints-sd', key: 'sd', label: 'Dispersion of opinion (readout)', min: 0.05, max: 1.5, step: 0.05, value: 0.6, fmt: v => v.toFixed(2) }],
      x: () => [0, 1.5], xl: 'Dispersion of opinion σd', yl: 'Price', xf: v => v.toFixed(1), yf: v => v.toFixed(2),
      ylim: (p, ys) => [Math.min(...ys) - 0.05, Math.max(...ys) + 0.05],
      series: p => { const a = [], b = [], c = []; for (let s = 0; s <= 1.5001; s += 0.02) { a.push([s, price(p, s, Infinity)]); b.push([s, price(p, s, p.c)]); c.push([s, mu - k * p.q]); } return [{ pts: c, color: 'var(--series3)', width: 1.5, dash: '2 3' }, { pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.sd, y: price(p, p.sd, Infinity), color: 'var(--series1)' }],
      readout: p => { const pb = price(p, p.sd, Infinity), pc = price(p, p.sd, p.c), pf = mu - k * p.q; return [['Price: ban / fee / free', pb.toFixed(3) + ' / ' + pc.toFixed(3) + ' / ' + pf.toFixed(3)], ['Overpricing with a ban', pct(pb / pf - 1, 1), true], ['Breadth of ownership with a ban', pct(N.Phi((mu - pb) / p.sd), 1)]]; },
      tip: (p, x) => `σd = <b>${x.toFixed(2)}</b><br>ban ${price(p, x, Infinity).toFixed(3)}, fee ${price(p, x, p.c).toFixed(3)}`
    });
  }

  /* @@VI-4-4@@ */
  /* VI.4.4  Arbitrage with capital constraints (Gromb-Vayanos; Garleanu-Pedersen) */
  {
    const gap = (p, u, W) => 2 * p.k * (u - Math.min(u, W / (2 * p.m)));
    const after = (p, W0) => { const x0 = Math.min(p.u0, W0 / (2 * p.m)), s0 = gap(p, p.u0, W0), c = p.k * x0 / p.m;
      const WA = W0 + x0 * s0; if (WA >= 2 * p.m * p.u1) return { s1: 0, W1: WA, s0 };                       // gap closes despite the shock
      if (c < 1) { const s1 = (2 * p.k * p.u1 - p.k / p.m * W0 - c * s0) / (1 - c), W1 = W0 - x0 * (s1 - s0); if (W1 >= 0 && W1 <= 2 * p.m * p.u1) return { s1, W1, s0 }; }
      return { s1: 2 * p.k * p.u1, W1: 0, s0 }; };                                                            // arbitrage capital wiped out
    W['capital-arbitrage'] = W.__line({
      title: 'Arbitrage capital and price gaps', prefix: 'capital-arbitrage',
      sub: 'Price gap between two segmented markets for the same asset against arbitrageurs’ capital, before and after the demand imbalance widens from u₀ to u₁, with positions marked to market. Margin m per unit on each leg; local price impact k.',
      legend: [['Gap after widening, with losses', 'var(--series1)'], ['Gap after widening, capital fixed', 'var(--series2)'], ['Initial gap', 'var(--series3)']],
      sliders: [{ id: 'capital-arbitrage-k', key: 'k', label: 'Local price impact k', min: 0.1, max: 1, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'capital-arbitrage-m', key: 'm', label: 'Margin per leg m', min: 0.05, max: 0.5, step: 0.01, value: 0.25, fmt: v => v.toFixed(2) },
                { id: 'capital-arbitrage-u0', key: 'u0', label: 'Initial imbalance u₀', min: 0.1, max: 1, step: 0.05, value: 0.4, fmt: v => v.toFixed(2) },
                { id: 'capital-arbitrage-u1', key: 'u1', label: 'Widened imbalance u₁', min: 0.1, max: 1.5, step: 0.05, value: 0.6, fmt: v => v.toFixed(2) },
                { id: 'capital-arbitrage-psi', key: 'psi', label: 'Shadow cost of capital ψ (basis)', min: 0, max: 0.08, step: 0.002, value: 0.04, fmt: v => pct(v, 1) }],
      x: p => [0, 2 * p.m * p.u1 * 1.2], xl: 'Arbitrage capital W', yl: 'Price gap', xf: v => v.toFixed(2), yf: v => v.toFixed(2),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.08],
      series: p => { const a = [], b = [], c = [], hi = 2 * p.m * p.u1 * 1.2; for (let W = 0; W <= hi + 1e-9; W += hi / 200) { a.push([W, after(p, W).s1]); b.push([W, gap(p, p.u1, W)]); c.push([W, gap(p, p.u0, W)]); } return [{ pts: c, color: 'var(--series3)', width: 1.5, dash: '2 3' }, { pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const W0 = 0.1, e = after(p, W0), x0 = Math.min(p.u0, W0 / (2 * p.m)); return [['Capital 0.1: initial gap / after widening', e.s0.toFixed(3) + ' / ' + e.s1.toFixed(3), true], ['Capital left after losses', Math.max(e.W1, 0).toFixed(3)], ['Loss-spiral multiplier', p.k * x0 / p.m < 1 ? (1 / (1 - p.k * x0 / p.m)).toFixed(3) : 'unbounded'], ['Bond–CDS basis (margins 0.5 / 0.05)', (p.psi * 0.45 * 1e4).toFixed(0) + ' bp']]; },
      tip: (p, x) => `capital <b>${x.toFixed(3)}</b><br>gap after widening ${after(p, x).s1.toFixed(3)}`
    });
  }


  /* @@VI-5-1@@ */
  /* VI.5.1  Prospect theory: the price of losses and of skewness */
  {
    const N = W.__normal, sd = 0.2, pH = 0.02;
    const w = (P, g) => Math.pow(P, g) / Math.pow(Math.pow(P, g) + Math.pow(1 - P, g), 1 / g);
    const zs = [], pz = []; let tot = 0; for (let i = 0; i <= 800; i++) { const z = -8 + 16 * i / 800, d = N.phi(z); zs.push(z); pz.push(d); tot += d; } for (let i = 0; i < pz.length; i++) pz[i] /= tot;
    const val = (p, x) => x >= 0 ? Math.pow(x, 0.88) : -p.lam * Math.pow(-x, 0.88);
    const cpt = (p, xs, ps) => { const n = xs.length; let V = 0, F = 0; const G = new Array(n + 1).fill(0); for (let i = n - 1; i >= 0; i--) G[i] = G[i + 1] + ps[i];
      for (let i = 0; i < n; i++) { const Fp = F; F += ps[i]; const wt = xs[i] < 0 ? (w(F, p.gl) - w(Fp, p.gl)) : (w(G[i], p.gg) - w(G[i + 1], p.gg)); V += wt * val(p, xs[i]); } return V; };
    const Vn = (p, m) => cpt(p, zs.map(z => m + sd * z), pz);
    const dd = sd / Math.sqrt(pH * (1 - pH));
    const Vl = (p, m) => cpt(p, [m - pH * dd, m - pH * dd + dd], [1 - pH, pH]);
    const root = (f) => { let lo = -0.5, hi = 1; for (let i = 0; i < 60; i++) { const m = 0.5 * (lo + hi); if (f(m) < 0) lo = m; else hi = m; } return 0.5 * (lo + hi); };
    W['prospect'] = W.__line({
      title: 'Prospect-theory value of a normal stock and a lottery', prefix: 'prospect',
      sub: 'Cumulative prospect theory value of an annual return evaluated in isolation, as a function of its expected return: a normal return and a two-point lottery (2% chance of a large gain) with the same 20% standard deviation. Value-function curvature 0.88.',
      legend: [['Normal return', 'var(--series1)'], ['Lottery-like return', 'var(--series2)']],
      sliders: [{ id: 'prospect-lam', key: 'lam', label: 'Loss aversion λ', min: 1, max: 4, step: 0.05, value: 2.25, fmt: v => v.toFixed(2) },
                { id: 'prospect-gg', key: 'gg', label: 'Probability weighting, gains', min: 0.4, max: 1, step: 0.01, value: 0.61, fmt: v => v.toFixed(2) },
                { id: 'prospect-gl', key: 'gl', label: 'Probability weighting, losses', min: 0.4, max: 1, step: 0.01, value: 0.69, fmt: v => v.toFixed(2) }],
      x: () => [-0.1, 0.2], xl: 'Expected return', yl: 'Prospect-theory value', xf: v => pct(v, 0), yf: v => v.toFixed(2),
      ylim: (p, ys) => [Math.min(...ys), Math.max(...ys)],
      series: p => { const a = [], b = []; for (let m = -0.1; m <= 0.2001; m += 0.005) { a.push([m, Vn(p, m)]); b.push([m, Vl(p, m)]); } return [{ pts: [[-0.1, 0], [0.2, 0]], color: 'var(--axis)', width: 1, dash: '2 3' }, { pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: root(m => Vn(p, m)), y: 0, color: 'var(--series1)' }, { x: root(m => Vl(p, m)), y: 0, color: 'var(--series2)' }],
      readout: p => [['Indifference mean: normal / lottery', pct(root(m => Vn(p, m)), 2) + ' / ' + pct(root(m => Vl(p, m)), 2), true], ['Decision weight on a 2% chance of gain', pct(w(pH, p.gg), 1)], ['Value of the normal return at a 7% mean', Vn(p, 0.07).toFixed(4)]],
      tip: (p, x) => `mean <b>${pct(x, 1)}</b><br>normal ${Vn(p, x).toFixed(4)}, lottery ${Vl(p, x).toFixed(4)}`
    });
  }

  /* @@VI-5-2@@ */
  /* VI.5.2  Underreaction and overreaction: the BSV regime-belief model */
  {
    const dl = 0.18;
    const g = (p, q) => { const T = [[1 - p.l1, p.l1], [p.l2, 1 - p.l2]], same = [p.pL, p.pH]; let v = [q, 0, 1 - q, 0], E = 0;
      for (let k = 1; k <= 200; k++) { const nv = [0, 0, 0, 0]; for (let r = 0; r < 2; r++) for (let s = 0; s < 2; s++) { const m = v[2 * r + s]; for (let r2 = 0; r2 < 2; r2++) { const pr = T[r][r2] * m; nv[2 * r2 + s] += pr * same[r2]; nv[2 * r2 + 1 - s] += pr * (1 - same[r2]); } } v = nv; E += ((v[0] + v[2]) - (v[1] + v[3])) / Math.pow(1 + dl, k); }
      return (1 + dl) / dl * E; };
    const upd = (p, q, same) => { const a = (1 - p.l1) * q + p.l2 * (1 - q), b = 1 - a, la = same ? p.pL : 1 - p.pL, lb = same ? p.pH : 1 - p.pH; return a * la / (a * la + b * lb); };
    W['bsv'] = W.__line({
      title: 'Extrapolating streaks, discounting single surprises', prefix: 'bsv',
      sub: 'Price adjustment per unit of the last earnings shock, P − N/δ divided by the shock, for an investor who believes earnings switch between a mean-reverting regime (repeat probability πL) and a trending regime (πH), against his belief in mean reversion. Rational benchmark: zero. Discount rate 18%.',
      legend: [['Believed price adjustment g(q)', 'var(--series1)']],
      sliders: [{ id: 'bsv-pL', key: 'pL', label: 'Repeat probability, mean-reverting regime πL', min: 0.05, max: 0.5, step: 0.001, value: 1 / 3, fmt: v => v.toFixed(3) },
                { id: 'bsv-pH', key: 'pH', label: 'Repeat probability, trending regime πH', min: 0.5, max: 0.95, step: 0.01, value: 0.75, fmt: v => v.toFixed(2) },
                { id: 'bsv-l1', key: 'l1', label: 'Switch to trending λ₁', min: 0.01, max: 0.5, step: 0.01, value: 0.1, fmt: v => v.toFixed(2) },
                { id: 'bsv-l2', key: 'l2', label: 'Switch to mean-reverting λ₂', min: 0.01, max: 0.5, step: 0.01, value: 0.3, fmt: v => v.toFixed(2) }],
      x: () => [0, 1], xl: 'Belief in the mean-reverting regime q', yl: 'Price adjustment per unit shock', xf: v => v.toFixed(1), yf: v => v.toFixed(1),
      ylim: (p, ys) => [Math.min(0, ...ys) - 0.1, Math.max(0, ...ys) + 0.1],
      series: p => { const a = []; for (let q = 0; q <= 1.0001; q += 0.02) a.push([q, g(p, q)]); return [{ pts: [[0, 0], [1, 0]], color: 'var(--axis)', width: 1, dash: '2 3' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const q1 = upd(p, 0.5, false); let qs = 0.5; for (let i = 0; i < 4; i++) qs = upd(p, qs, true); return [{ x: q1, y: g(p, q1), color: 'var(--series2)', label: 'after reversal' }, { x: qs, y: g(p, qs), color: 'var(--series3)', label: 'after streak' }]; },
      readout: p => { const q1 = upd(p, 0.5, false); let qs = 0.5; for (let i = 0; i < 4; i++) qs = upd(p, qs, true); return [['Belief after a sign reversal / adjustment', q1.toFixed(3) + ' / ' + g(p, q1).toFixed(3), true], ['Belief after four same-sign shocks / adjustment', qs.toFixed(3) + ' / ' + g(p, qs).toFixed(3)], ['Adjustment at q = 0.2 / 0.8', g(p, 0.2).toFixed(3) + ' / ' + g(p, 0.8).toFixed(3)]]; },
      tip: (p, x) => `q = <b>${x.toFixed(2)}</b><br>g(q) = ${g(p, x).toFixed(3)}`
    });
  }


  /* @@VI-5-3@@ */
  /* VI.5.3  Extrapolative beliefs */
  {
    const r = 0.05;
    const solveb = p => { const kap = p.mu * p.l1 / (1 - p.mu), f = b => r * b + b * (1 - p.th) / (1 - (1 - p.th) * b) - kap; let lo = 0, hi = (1 - 1e-9) / (1 - p.th); for (let i = 0; i < 100; i++) { const m = 0.5 * (lo + hi); if (f(m) < 0) lo = m; else hi = m; } return 0.5 * (lo + hi); };
    const path = p => { const b = solveb(p); let X = 0, P = 0; const out = [[0, 0]], fund = 1 / r; for (let t = 1; t <= 40; t++) { const eps = t === 1 ? 1 : 0, dX = (1 - p.th) * (eps / r - X) / (1 - (1 - p.th) * b); X += dX; P += eps / r + b * dX; out.push([t, P * r]); } return { b, out }; };
    W['extrapolation'] = W.__line({
      title: 'Overshooting with extrapolative investors', prefix: 'extrapolation',
      sub: 'Price response to a one-time unit dividend shock, relative to the change in fundamental value (= 1), when a share μ of investors extrapolates past price changes with memory θ and strength λ₁ and the rest are rational. Riskless rate 5% per period.',
      legend: [['Price relative to fundamental change', 'var(--series1)'], ['Fundamental value', 'var(--series2)']],
      sliders: [{ id: 'extrapolation-mu', key: 'mu', label: 'Share of extrapolators μ', min: 0, max: 0.7, step: 0.05, value: 0.3, fmt: v => v.toFixed(2) },
                { id: 'extrapolation-th', key: 'th', label: 'Memory θ', min: 0.3, max: 0.95, step: 0.05, value: 0.75, fmt: v => v.toFixed(2) },
                { id: 'extrapolation-l1', key: 'l1', label: 'Strength of extrapolation λ₁', min: 0.1, max: 2, step: 0.1, value: 1, fmt: v => v.toFixed(1) }],
      x: () => [0, 40], xl: 'Periods after the shock', yl: 'Cumulative price change', xf: v => v.toFixed(0), yf: v => v.toFixed(2),
      ylim: (p, ys) => [0, Math.max(1.05, ...ys) * 1.05],
      series: p => { const s = path(p); return [{ pts: [[0, 0], [1, 1], [40, 1]], color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: s.out, color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const s = path(p), amp = 1 / (1 - (1 - p.th) * s.b), peak = Math.max(...s.out.map(x => x[1])); return [['Sentiment loading b', s.b.toFixed(3)], ['Impact response (fundamental = 1)', amp.toFixed(3), true], ['Peak cumulative response', peak.toFixed(3)], ['Slope of expected return on sentiment', (-p.mu * p.l1 / (1 - p.mu)).toFixed(3)]]; },
      tip: (p, x) => { const s = path(p), k = Math.min(40, Math.max(0, Math.round(x))); return `period <b>${k}</b><br>price ${s.out[k][1].toFixed(3)}`; }
    });
  }


  /* @@VI-5-4@@ */
  /* VI.5.4  Diagnostic expectations */
  {
    const r = 0.05;
    const Cc = p => { let C = 0, s = 0; for (let k = 1; k < 3000; k++) { s += Math.pow(p.rho, k); C += s / Math.pow(1 + r, k); } return C; };
    W['diagnostic'] = W.__line({
      title: 'Overreaction of diagnostic forecasts to news', prefix: 'diagnostic',
      sub: 'Forecast of next period’s dividend change after a one-time unit shock at period 1, under rational expectations and diagnostic expectations with diagnosticity θ; dividend changes follow an AR(1) with persistence ρ.',
      legend: [['Diagnostic forecast', 'var(--series1)'], ['Rational forecast', 'var(--series2)']],
      sliders: [{ id: 'diagnostic-rho', key: 'rho', label: 'Persistence ρ', min: 0, max: 0.98, step: 0.02, value: 0.9, fmt: v => v.toFixed(2) },
                { id: 'diagnostic-th', key: 'th', label: 'Diagnosticity θ', min: 0, max: 2, step: 0.05, value: 0.9, fmt: v => v.toFixed(2) }],
      x: () => [0, 15], xl: 'Period', yl: 'Forecast of next dividend change', xf: v => v.toFixed(0), yf: v => v.toFixed(2),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.1],
      series: p => { const a = [], b = []; for (let t = 0; t <= 15; t++) { const g = t >= 1 ? Math.pow(p.rho, t - 1) : 0, rat = p.rho * g, dia = rat + (t === 1 ? p.th * p.rho : 0); a.push([t, dia]); b.push([t, rat]); } return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const sl = -p.th * (1 + p.th) / ((1 + p.th) * (1 + p.th) + p.th * p.th * p.rho * p.rho), C = Cc(p); return [['Error–revision slope (rational 0)', sl.toFixed(3), true], ['Response of one-step forecast: diagnostic / rational', (p.rho * (1 + p.th)).toFixed(3) + ' / ' + p.rho.toFixed(3)], ['Price distortion per unit of news θC', (p.th * C).toFixed(1)], ['Rational price sensitivity C', C.toFixed(1)]]; },
      tip: (p, x) => { const t = Math.round(x), g = t >= 1 ? Math.pow(p.rho, t - 1) : 0; return `period <b>${t}</b><br>rational ${(p.rho * g).toFixed(3)}, diagnostic ${(p.rho * g + (t === 1 ? p.th * p.rho : 0)).toFixed(3)}`; }
    });
  }

  /* @@VI-5-5@@ */
  /* VI.5.5  Survey expectations */
  W['beliefs-portfolios'] = W.__line({
    title: 'Belief–portfolio sensitivity with infrequent rebalancing', prefix: 'beliefs-portfolios',
    sub: 'Slope of equity-share changes on reported belief changes against the probability of rebalancing between survey waves; the Merton benchmark uses market volatility 0.16, and reporting noise is measured relative to belief innovations.',
    legend: [['Unconditional πκ/(γσ²)', 'var(--series1)'], ['Among traders κ/(γσ²)', 'var(--series2)'], ['Frictionless 1/(γσ²)', 'var(--series3)']],
    sliders: [{ id: 'beliefs-portfolios-g', key: 'g', label: 'Risk aversion γ', min: 1, max: 10, step: 0.5, value: 4, fmt: v => v.toFixed(1) },
              { id: 'beliefs-portfolios-n', key: 'n', label: 'Reporting noise \u03c3v / \u03c3u', min: 0, max: 3, step: 0.1, value: 1, fmt: v => v.toFixed(1) },
              { id: 'beliefs-portfolios-pi', key: 'pi', label: 'Rebalancing probability π', min: 0.02, max: 1, step: 0.02, value: 0.2, fmt: v => v.toFixed(2) }],
    x: () => [0, 1], xl: 'Rebalancing probability per wave', yl: 'Sensitivity of equity share', xf: v => v.toFixed(1), yf: v => v.toFixed(1),
    ylim: (p, ys) => [0, Math.max(...ys) * 1.08],
    series: p => { const m = 1 / (p.g * 0.0256), k = 1 / (1 + 2 * p.n * p.n), a = [], b = [], c = []; for (let i = 0; i <= 50; i++) { const x = i / 50; a.push([x, x * k * m]); b.push([x, k * m]); c.push([x, m]); } return [{ pts: c, color: 'var(--series3)', width: 1.5, dash: '5 4' }, { pts: b, color: 'var(--series2)', width: 1.5, dash: '2 3' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
    marks: p => { const m = 1 / (p.g * 0.0256), k = 1 / (1 + 2 * p.n * p.n); return [{ x: p.pi, y: p.pi * k * m, color: 'var(--series1)', label: 'estimate' }]; },
    readout: p => { const m = 1 / (p.g * 0.0256), k = 1 / (1 + 2 * p.n * p.n); return [['Frictionless sensitivity', m.toFixed(2)], ['Reliability of reported changes κ', k.toFixed(3)], ['Sensitivity among traders', (k * m).toFixed(2)], ['Unconditional sensitivity', (p.pi * k * m).toFixed(2), true], ['Share of frictionless value', pct(p.pi * k, 1)]]; },
    tip: (p, x) => { const m = 1 / (p.g * 0.0256), k = 1 / (1 + 2 * p.n * p.n); return `π = <b>${x.toFixed(2)}</b><br>unconditional ${(x * k * m).toFixed(2)}`; }
  });


  /* @@VI-6-1@@ */
  /* VI.6.1  Resale option (Scheinkman-Xiong) */
  {
    const LZ = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    const gam = x => { if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gam(1 - x)); x -= 1; let s = LZ[0]; const t = x + 7.5; for (let i = 1; i < 9; i++) s += LZ[i] / (x + i); return Math.sqrt(2 * Math.PI) * Math.pow(t, x + 0.5) * Math.exp(-t) * s; };
    const M = (a, b, z) => { let s = 1, t = 1; for (let n = 0; n < 400; n++) { t *= (a + n) / (b + n) * z / (n + 1); s += t; if (Math.abs(t) < 1e-16 * Math.abs(s)) break; } return s; };
    const r = 0.05, lam = 0.1, sf = 0.2, ss = 0.4, sD = 0.4;
    const pars = ph => ({ rho: Math.sqrt(Math.pow(lam + ph * sf / ss, 2) + (1 - ph * ph) * sf * sf * (2 / (ss * ss) + 1 / (sD * sD))), sg: Math.SQRT2 * ph * sf });
    const hf = (x, q, rr) => { const a = rr / (2 * q.rho), z = q.rho * x * x / (q.sg * q.sg); return Math.sqrt(Math.PI) * (M(a, 0.5, z) / gam(a + 0.5) + 2 * Math.sqrt(q.rho) * x * M(a + 0.5, 1.5, z) / (q.sg * gam(a))); };
    const dh = (x, q) => (hf(x + 1e-6, q, r) - hf(x - 1e-6, q, r)) / 2e-6;
    const solve = (c, q) => {
      let k = 0;
      if (c > 0) { let lo = c * (r + lam) + 1e-9, hi = 3; const F = k => (k - c * (r + lam)) * (dh(k, q) + dh(-k, q)) - hf(k, q, r) + hf(-k, q, r); for (let i = 0; i < 70; i++) { const m = 0.5 * (lo + hi); if (F(m) > 0) hi = m; else lo = m; } k = 0.5 * (lo + hi); }
      const b = hf(-k, q, r) / ((r + lam) * (dh(k, q) + dh(-k, q)));
      const L = rr => hf(-k, q, rr) / hf(k, q, rr), e = 1e-6, dur = c > 0 ? -(L(2 * e) - L(e)) / e : 0;
      return { k, b, dur };
    };
    const memo = {};
    const curve = ph => { const key = ph.toFixed(3); if (!memo[key]) { const q = pars(ph), pts = []; for (let i = 0; i <= 40; i++) { const c = 0.2 * i / 40; pts.push([c, solve(c, q).b]); } memo[key] = pts; } return memo[key]; };
    W['resale-option'] = W.__line({
      title: 'The resale option: bubble and trading costs', prefix: 'resale-option',
      sub: 'Scheinkman–Xiong bubble against the cost per transaction, from the Kummer-function solution; the fundamental value is 20, r = 0.05, λ = 0.1, σf = 0.2 and signal and dividend noise 0.4.',
      legend: [['Bubble at the moment of trade', 'var(--series1)']],
      sliders: [{ id: 'resale-option-ph', key: 'ph', label: 'Overconfidence φ', min: 0.1, max: 0.95, step: 0.05, value: 0.7, fmt: v => v.toFixed(2) },
                { id: 'resale-option-c', key: 'c', label: 'Trading cost c', min: 0, max: 0.2, step: 0.005, value: 0.1, fmt: v => v.toFixed(3) }],
      x: () => [0, 0.2], xl: 'Trading cost per transaction', yl: 'Bubble', xf: v => v.toFixed(2), yf: v => v.toFixed(1),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.1],
      series: p => [{ pts: curve(p.ph), color: 'var(--series1)', width: 2.5 }],
      marks: p => { const s = solve(p.c, pars(p.ph)); return [{ x: p.c, y: s.b, color: 'var(--series1)', label: 'selected cost' }]; },
      readout: p => { const q = pars(p.ph), s = solve(p.c, q), s0 = solve(0, q); return [['Disagreement mean reversion ρ, volatility σg', q.rho.toFixed(3) + ', ' + q.sg.toFixed(3)], ['Trading threshold k*', s.k.toFixed(3)], ['Bubble', s.b.toFixed(2), true], ['Bubble / fundamental value', pct(s.b / 20, 1)], ['Bubble relative to zero cost', pct(s.b / s0.b, 1)], ['Expected years between trades', p.c > 0 ? s.dur.toFixed(2) : 'continuous']]; },
      tip: (p, x) => { const s = solve(x, pars(p.ph)); return `c = <b>${x.toFixed(3)}</b><br>bubble ${s.b.toFixed(2)}, threshold ${s.k.toFixed(3)}`; }
    });
  }

  /* @@VI-6-2@@ */
  /* VI.6.2  Rational bubbles (Tirole) */
  {
    const ss = (al, be, n) => {
      const sv = k => (1 - al) * be / (1 + be) * Math.pow(k, al);
      const kbar = Math.pow((1 - al) * be / ((1 + be) * (1 + n)), 1 / (1 - al)), Rbar = al * Math.pow(kbar, al - 1);
      const kg = Math.pow(al / (1 + n), 1 / (1 - al)), bst = sv(kg) - (1 + n) * kg, ok = bst > 0;
      const cons = k => Math.pow(k, al) - (1 + n) * k;
      return { kbar, Rbar, kg, bst, ok, share: ok ? bst / sv(kg) : 0, kratio: ok ? kg / kbar : 1, c0: cons(kbar), c1: ok ? cons(kg) : cons(kbar) };
    };
    W['tirole'] = W.__line({
      title: 'Bubbles in an overlapping-generations economy', prefix: 'tirole',
      sub: 'Diamond economy with log utility, Cobb–Douglas output and full depreciation: steady-state bubble and capital crowding-out against the capital share. A bubble exists only where the bubbleless interest rate is below the growth rate.',
      legend: [['Bubble share of saving', 'var(--series1)'], ['Capital with bubble / without', 'var(--series2)']],
      sliders: [{ id: 'tirole-al', key: 'al', label: 'Capital share α', min: 0.1, max: 0.45, step: 0.01, value: 0.25, fmt: v => v.toFixed(2) },
                { id: 'tirole-be', key: 'be', label: 'Generational discount factor β', min: 0.3, max: 1, step: 0.05, value: 0.9, fmt: v => v.toFixed(2) },
                { id: 'tirole-n', key: 'n', label: 'Population growth per generation n', min: 0, max: 1.5, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) }],
      x: () => [0.1, 0.45], xl: 'Capital share α', yl: 'Ratio', xf: v => v.toFixed(2), yf: v => v.toFixed(2),
      ylim: () => [0, 1.05],
      series: p => { const a = [], b = []; for (let i = 0; i <= 70; i++) { const al = 0.1 + 0.35 * i / 70, s = ss(al, p.be, p.n); a.push([al, s.share]); b.push([al, s.kratio]); } return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const s = ss(p.al, p.be, p.n); return [{ x: p.al, y: s.share, color: 'var(--series1)', label: s.ok ? 'bubble' : 'no bubble' }]; },
      readout: p => { const s = ss(p.al, p.be, p.n); return [['Gross interest rate (no bubble) / growth', s.Rbar.toFixed(3) + ' / ' + (1 + p.n).toFixed(2)], ['Bubble possible', s.ok ? 'yes' : 'no', true], ['Capital: no bubble / bubble', s.kbar.toFixed(4) + ' / ' + (s.ok ? s.kg.toFixed(4) : '–')], ['Bubble share of saving', pct(s.share, 1)], ['Consumption: no bubble / bubble', s.c0.toFixed(4) + ' / ' + s.c1.toFixed(4)]]; },
      tip: (p, x) => { const s = ss(x, p.be, p.n); return `α = <b>${x.toFixed(2)}</b><br>bubble share ${pct(s.share, 1)}`; }
    });
  }


  /* @@VI-6-3@@ */
  /* VI.6.3  Riding bubbles */
  {
    const eq = p => {
      const h = p.lam / (1 - Math.exp(-p.lam * p.eta * p.kap)), bmax = 0.8, ben = p.gr / h, exo = ben >= bmax, b = Math.min(ben, bmax);
      const xi = -Math.log(1 - b) / p.gr; return { h, b, xi, exo, tau: xi - p.eta * p.kap };
    };
    W['riding-bubbles'] = W.__line({
      title: 'Riding the bubble: sequential awareness and delayed selling', prefix: 'riding-bubbles',
      sub: 'Price relative to the fundamental value after the bubble starts at t0; arbitrageurs become aware over an awareness window and the bubble bursts when a critical mass has sold, or when its share of the price reaches 0.8.',
      legend: [['Price / fundamental', 'var(--series1)'], ['Fundamental', 'var(--series2)']],
      sliders: [{ id: 'riding-bubbles-gr', key: 'gr', label: 'Excess growth g − r', min: 0.1, max: 1, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'riding-bubbles-lam', key: 'lam', label: 'Start hazard λ', min: 0.01, max: 0.5, step: 0.01, value: 0.05, fmt: v => v.toFixed(2) },
                { id: 'riding-bubbles-eta', key: 'eta', label: 'Awareness window η (years)', min: 0.25, max: 4, step: 0.25, value: 2, fmt: v => v.toFixed(2) },
                { id: 'riding-bubbles-kap', key: 'kap', label: 'Critical mass κ', min: 0.1, max: 0.9, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) }],
      x: p => { const e = eq(p); return [0, Math.max(p.eta, e.xi) * 1.25]; }, xl: 'Years since the bubble started', yl: 'Price / fundamental', xf: v => v.toFixed(1), yf: v => v.toFixed(2),
      ylim: (p, ys) => [0.9, Math.max(...ys) * 1.08],
      series: p => { const e = eq(p), X = Math.max(p.eta, e.xi) * 1.25, a = [], b = []; for (let i = 0; i <= 200; i++) { const t = X * i / 200; a.push([t, t < e.xi ? Math.exp(p.gr * t) : 1]); b.push([t, 1]); } a.splice(a.findIndex(q => q[0] >= e.xi), 0, [e.xi, Math.exp(p.gr * e.xi)]); return [{ pts: b, color: 'var(--series2)', width: 1.5, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const e = eq(p), m = [{ x: p.eta * p.kap, y: Math.exp(p.gr * Math.min(p.eta * p.kap, e.xi)), color: 'var(--axis)', label: 'critical mass aware' }, { x: e.xi, y: Math.exp(p.gr * e.xi), color: 'var(--series1)', label: e.exo ? 'crash (maximum)' : 'crash' }]; if (p.eta < e.xi) m.push({ x: p.eta, y: Math.exp(p.gr * p.eta), color: 'var(--axis)', label: 'all aware' }); return m; },
      readout: p => { const e = eq(p); return [['Hazard rate at the selling date', e.h.toFixed(3)], ['Selling delay after awareness τ*', e.exo ? 'until maximum' : e.tau.toFixed(3) + ' yrs'], ['Crash date after t0', e.xi.toFixed(3) + ' yrs', true], ['Bubble share of price at crash', pct(e.b, 1)], ['Price / fundamental at crash', Math.exp(p.gr * e.xi).toFixed(2)]]; },
      tip: (p, x) => { const e = eq(p); return `t − t0 = <b>${x.toFixed(2)}</b><br>price / fundamental ${(x < e.xi ? Math.exp(p.gr * x) : 1).toFixed(2)}`; }
    });
  }

  /* @@VI-6-4@@ */
  /* VI.6.4  Detecting bubbles (GSADF) */
  {
    const mulberry = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const T = 200, w0 = Math.floor((0.01 + 1.8 / Math.sqrt(T)) * T);
    const cv = j => { const l = Math.log(j); return -2.660 + 1.1756 * l - 0.1059 * l * l; };   /* smoothed simulated 95% critical values of BSADF */
    const memo = {};
    const run = p => {
      const key = [p.d1, p.d2, p.seed].join('|'); if (memo[key]) return memo[key];
      const u = mulberry(1000 + 7919 * p.seed), e = []; for (let t = 0; t <= T; t++) { const a = Math.max(u(), 1e-12), b = u(); e.push(Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b)); }
      const y = [100]; const eps = [[40, 60, p.d1], [130, 150, p.d2]];
      for (let t = 1; t <= T; t++) { let v = y[t - 1] + e[t]; for (const [te, tf, d] of eps) { if (t > te && t <= tf) v = d * y[t - 1] + e[t]; else if (t === tf + 1) v = y[te] + e[t]; } y.push(v); }
      const n = T, C = [[0], [0], [0], [0], [0]];
      for (let t = 0; t < n; t++) { const x = y[t], z = y[t + 1] - y[t], v = [x, z, x * x, x * z, z * z]; for (let k = 0; k < 5; k++) C[k].push(C[k][t] + v[k]); }
      const adf = (i, j) => { const m = j - i, sx = C[0][j] - C[0][i], sz = C[1][j] - C[1][i], sxx = C[2][j] - C[2][i], sxz = C[3][j] - C[3][i], szz = C[4][j] - C[4][i];
        const den = m * sxx - sx * sx, b = (m * sxz - sx * sz) / den, a = (sz - b * sx) / m, rss = szz - a * sz - b * sxz; return b / Math.sqrt(rss / (m - 2) * m / den); };
      const bs = []; let gs = -Infinity; for (let j = w0; j <= n; j++) { let mx = -Infinity; for (let i = 0; i <= j - w0; i++) mx = Math.max(mx, adf(i, j)); bs.push([j, mx]); gs = Math.max(gs, mx); }
      const ep = []; let k = 0; while (k < bs.length) { if (bs[k][1] > cv(bs[k][0])) { let m = k; while (m < bs.length && bs[m][1] > cv(bs[m][0])) m++; if (m - k >= Math.floor(Math.log(T))) ep.push(bs[k][0] + '–' + (m < bs.length ? bs[m][0] : T)); k = m; } else k++; }
      return memo[key] = { bs, gs, full: adf(0, n), ep };
    };
    W['gsadf'] = W.__line({
      title: 'Dating collapsing bubbles with the backward sup ADF test', prefix: 'gsadf',
      sub: 'A random walk of 200 observations with two bubbles (periods 40–60 and 130–150) that grow by the chosen factor per period and then collapse; the test statistic is compared with its simulated 95 percent critical value.',
      legend: [['Backward sup ADF statistic', 'var(--series1)'], ['95% critical value', 'var(--series2)']],
      sliders: [{ id: 'gsadf-d1', key: 'd1', label: 'First bubble growth factor', min: 1, max: 1.05, step: 0.005, value: 1.03, fmt: v => v.toFixed(3) },
                { id: 'gsadf-d2', key: 'd2', label: 'Second bubble growth factor', min: 1, max: 1.05, step: 0.005, value: 1.03, fmt: v => v.toFixed(3) },
                { id: 'gsadf-seed', key: 'seed', label: 'Sample path', min: 1, max: 20, step: 1, value: 2, fmt: v => v.toFixed(0) }],
      x: () => [w0, T], xl: 'Observation', yl: 'Statistic', xf: v => v.toFixed(0), yf: v => v.toFixed(1),
      ylim: (p, ys) => [Math.min(-3, Math.min(...ys)), Math.max(3, Math.max(...ys)) * 1.08],
      series: p => { const r = run(p), c = []; for (let j = w0; j <= T; j++) c.push([j, cv(j)]); return [{ pts: c, color: 'var(--series2)', width: 1.5, dash: '5 4' }, { pts: r.bs, color: 'var(--series1)', width: 2 }]; },
      marks: () => [{ x: 40, y: 0, color: 'var(--axis)', label: 'bubble 1' }, { x: 130, y: 0, color: 'var(--axis)', label: 'bubble 2' }],
      readout: p => { const r = run(p); return [['GSADF statistic (95% cv 2.11)', r.gs.toFixed(2), true], ['Full-sample ADF (95% cv −0.10)', r.full.toFixed(2)], ['Dated episodes', r.ep.length ? r.ep.join(', ') : 'none'], ['True episodes', '40–60, 130–150']]; },
      tip: (p, x) => { const r = run(p), j = Math.round(x), q = r.bs.find(v => v[0] === j); return `obs <b>${j}</b><br>BSADF ${q ? q[1].toFixed(2) : '–'}, cv ${cv(j).toFixed(2)}`; }
    });
  }

  /* @@IX-1-1@@ */
  /* IX.1.1  International CAPM */
  {
    const solve3 = (A, b) => { const M = A.map((r, i) => [...r, b[i]]); for (let c = 0; c < 3; c++) { let p = c; for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; [M[c], M[p]] = [M[p], M[c]]; for (let r = 0; r < 3; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k]; } } return M.map((r, i) => r[3] / r[i]); };
    const model = (p, g) => {
      const s = [0.16, 0.20, 0.09], C = [[1, 0.7, 0], [0.7, 1, p.rho], [0, p.rho, 1]], S = C.map((r, i) => r.map((c, j) => c * s[i] * s[j]));
      const wm = [0.6, 0.4, 0], Sw = S.map(r => r[0] * wm[0] + r[1] * wm[1]), sx = S.map(r => r[2]);
      const mu = Sw.map((v, i) => g * v - (g - 1) * p.om * sx[i]);
      const base = solve3(S, mu).map(v => v / g), wus = base, weu = base.map((v, i) => v + (1 - 1 / g) * (i === 2 ? 1 : 0));
      const vm = wm[0] * Sw[0] + wm[1] * Sw[1], mm = wm[0] * mu[0] + wm[1] * mu[1], alpha = mu[2] - Sw[2] / vm * mm;
      return { dep: mu[2], capm: g * Sw[2], fx: -(g - 1) * p.om * sx[2], wus, weu, alpha };
    };
    W['icapm'] = W.__line({
      title: 'Currency risk premium in the international CAPM', prefix: 'icapm',
      sub: 'Equilibrium expected excess return on the euro deposit (in dollars) against risk aversion, split into the world-CAPM component and the currency-hedging component; Americans and Europeans hold the same risky portfolio plus a hedge in their own currency.',
      legend: [['Euro deposit premium', 'var(--series1)'], ['World-CAPM component', 'var(--series2)'], ['Currency-risk component', 'var(--series3)']],
      sliders: [{ id: 'icapm-g', key: 'g', label: 'Risk aversion γ', min: 1, max: 10, step: 0.5, value: 3, fmt: v => v.toFixed(1) },
                { id: 'icapm-om', key: 'om', label: 'European wealth share ω', min: 0, max: 0.8, step: 0.05, value: 0.4, fmt: v => v.toFixed(2) },
                { id: 'icapm-rho', key: 'rho', label: 'Corr(European equity, euro)', min: 0, max: 0.8, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) }],
      x: () => [1, 10], xl: 'Relative risk aversion γ', yl: 'Expected excess return', xf: v => v.toFixed(0), yf: v => pct(v, 1),
      ylim: (p, ys) => [Math.min(0, ...ys) * 1.1, Math.max(0.005, ...ys) * 1.1],
      series: p => { const a = [], b = [], c = []; for (let i = 0; i <= 90; i++) { const g = 1 + 9 * i / 90, m = model(p, g); a.push([g, m.dep]); b.push([g, m.capm]); c.push([g, m.fx]); } return [{ pts: b, color: 'var(--series2)', width: 1.5, dash: '5 4' }, { pts: c, color: 'var(--series3)', width: 1.5, dash: '2 3' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const m = model(p, p.g); return [{ x: p.g, y: m.dep, color: 'var(--series1)', label: 'selected γ' }]; },
      readout: p => { const m = model(p, p.g); return [['Euro deposit premium', pct(m.dep, 2), true], ['World-CAPM alpha of euro deposit', pct(m.alpha, 2)], ['American: US eq., EU eq., euro', m.wus.map(v => v.toFixed(2)).join(', ')], ['European: US eq., EU eq., euro', m.weu.map(v => v.toFixed(2)).join(', ')]]; },
      tip: (p, x) => { const m = model(p, x); return `γ = <b>${x.toFixed(1)}</b><br>premium ${pct(m.dep, 2)}`; }
    });
  }


  /* @@IX-1-2@@ */
  /* IX.1.2  Home bias */
  {
    const sh = 0.15, sf = 0.17, rho = 0.6, g = 3;
    const S = [[sh * sh, rho * sh * sf], [rho * sh * sf, sf * sf]];
    const prem = (h, m) => { const d = [h - m, m - h]; const a = S[0][0] * d[0] + S[0][1] * d[1], b = S[1][0] * d[0] + S[1][1] * d[1]; return g * (a - b); };
    const share = (p, b) => p.m - p.lam * b;
    W['home-bias'] = W.__line({
      title: 'Home bias from hedging non-tradable income', prefix: 'home-bias',
      sub: 'Domestic share of the optimal equity portfolio when labor income loads +b on domestic and −b on foreign equity returns; expected returns follow the world CAPM, home and foreign volatilities 0.15 and 0.17, correlation 0.6, γ = 3.',
      legend: [['Optimal domestic share', 'var(--series1)'], ['Domestic share of world market', 'var(--series2)']],
      sliders: [{ id: 'home-bias-lam', key: 'lam', label: 'Human capital / financial wealth λ', min: 0, max: 4, step: 0.25, value: 2, fmt: v => v.toFixed(2) },
                { id: 'home-bias-m', key: 'm', label: 'Home share of world market', min: 0.05, max: 0.6, step: 0.05, value: 0.45, fmt: v => v.toFixed(2) },
                { id: 'home-bias-b', key: 'b', label: 'Labor income loading b', min: -0.3, max: 0.3, step: 0.01, value: -0.21, fmt: v => v.toFixed(2) }],
      x: () => [-0.3, 0.3], xl: 'Loading of labor income on domestic minus foreign equity', yl: 'Domestic share of equity', xf: v => v.toFixed(1), yf: v => v.toFixed(1),
      ylim: (p, ys) => [Math.min(0, ...ys) - 0.05, Math.max(1, ...ys) + 0.05],
      series: p => { const a = [], c = []; for (let i = 0; i <= 60; i++) { const b = -0.3 + 0.6 * i / 60; a.push([b, share(p, b)]); c.push([b, p.m]); } return [{ pts: c, color: 'var(--series2)', width: 1.5, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.b, y: share(p, p.b), color: 'var(--series1)', label: 'selected loading' }],
      readout: p => { const h = share(p, p.b), hb = 1 - (1 - h) / (1 - p.m); return [['Domestic share of equity', pct(h, 1), true], ['Home bias measure', hb.toFixed(3)], ['Premium needed without hedging', (prem(h, p.m) * 100).toFixed(2) + ' pp']]; },
      tip: (p, x) => `b = <b>${x.toFixed(2)}</b><br>domestic share ${pct(share(p, x), 1)}`
    });
  }


  /* @@IX-1-3@@ */
  /* IX.1.3  Backus-Smith */
  {
    const resp = (a, eta) => { const D = 2 * a * eta - (2 * a - 1); return { q: (2 * a - 1) / D, c: (2 * a * eta - 1) / D }; };
    const lo = a => (2 * a - 1) / (2 * a) + 0.05;
    W['backus-smith'] = W.__line({
      title: 'Risk sharing and the real exchange rate under financial autarky', prefix: 'backus-smith',
      sub: 'First-order responses to a 1% rise in home relative to foreign endowment with balanced trade, against the elasticity of substitution between home and foreign goods; under complete markets real depreciation would always equal γ times relative consumption growth.',
      legend: [['Real depreciation q', 'var(--series1)'], ['Relative consumption c − c*', 'var(--series2)']],
      sliders: [{ id: 'backus-smith-a', key: 'a', label: 'Home bias in consumption a', min: 0.55, max: 0.95, step: 0.01, value: 0.85, fmt: v => v.toFixed(2) },
                { id: 'backus-smith-eta', key: 'eta', label: 'Trade elasticity η', min: 0.3, max: 3, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'backus-smith-g', key: 'g', label: 'Risk aversion γ', min: 1, max: 5, step: 0.5, value: 2, fmt: v => v.toFixed(1) }],
      x: p => [lo(p.a), 3], xl: 'Elasticity of substitution between goods η', yl: 'Response to 1% endowment shock', xf: v => v.toFixed(1), yf: v => v.toFixed(1),
      ylim: () => [-4, 4],
      series: p => { const A = [], B = [], x0 = lo(p.a); for (let i = 0; i <= 120; i++) { const e = x0 + (3 - x0) * i / 120, r = resp(p.a, e); A.push([e, Math.max(-4, Math.min(4, r.q))]); B.push([e, Math.max(-4, Math.min(4, r.c))]); } return [{ pts: B, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: A, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const e = Math.max(p.eta, lo(p.a)), r = resp(p.a, e); return [{ x: e, y: Math.max(-4, Math.min(4, r.c)), color: 'var(--series2)', label: 'selected η' }, { x: 1 / (2 * p.a), y: 0, color: 'var(--axis)', label: '1/(2a)' }]; },
      readout: p => { const e = Math.max(p.eta, lo(p.a)), r = resp(p.a, e), k = r.q / r.c; return [['Autarky slope Δq / Δ(c − c*)', Math.abs(k) > 99 ? '±∞' : k.toFixed(2), true], ['Backus–Smith correlation (autarky)', k > 0 ? '+1' : '−1'], ['Complete-markets slope γ', p.g.toFixed(1)], ['Threshold elasticity 1/(2a)', (1 / (2 * p.a)).toFixed(3)]]; },
      tip: (p, x) => { const r = resp(p.a, x); return `η = <b>${x.toFixed(2)}</b><br>q ${r.q.toFixed(2)}, c − c* ${r.c.toFixed(2)}`; }
    });
  }

  /* @@IX-2-1@@ */
  /* IX.2.1  Exchange rates as ratios of SDFs */
  {
    const rho = (sm, ss) => Math.max(-1, 1 - ss * ss / (2 * sm * sm));
    W['sdf-fx'] = W.__line({
      title: 'How much risk sharing do smooth exchange rates imply?', prefix: 'sdf-fx',
      sub: 'With complete markets the log exchange rate change equals the difference of log discount factors; for equal discount-factor volatilities, the implied correlation is 1 − σs² / (2σm²).',
      legend: [['Correlation of home and foreign log SDFs', 'var(--series1)'], ['Country-specific share of SDF variance', 'var(--series2)']],
      sliders: [{ id: 'sdf-fx-ss', key: 'ss', label: 'Exchange rate volatility σs', min: 0.02, max: 0.3, step: 0.01, value: 0.1, fmt: v => v.toFixed(2) },
                { id: 'sdf-fx-sm', key: 'sm', label: 'Discount-factor volatility σm', min: 0.1, max: 1, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'sdf-fx-k', key: 'k', label: 'Affine model: α / γ', min: 0, max: 1, step: 0.05, value: 0.25, fmt: v => v.toFixed(2) }],
      x: () => [0.1, 1], xl: 'Volatility of the log discount factor', yl: 'Correlation / share', xf: v => v.toFixed(1), yf: v => v.toFixed(2),
      ylim: (p, ys) => [Math.min(0, ...ys), 1.02],
      series: p => { const a = [], b = []; for (let i = 0; i <= 90; i++) { const sm = 0.1 + 0.9 * i / 90, r = rho(sm, p.ss); a.push([sm, r]); b.push([sm, 1 - r]); } return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.sm, y: rho(p.sm, p.ss), color: 'var(--series1)', label: 'selected σm' }],
      readout: p => { const r = rho(p.sm, p.ss), k = p.k, sl = Math.abs(k - 0.5) < 1e-9 ? NaN : k / (k - 0.5); return [['Correlation of log SDFs', r.toFixed(4), true], ['Country-specific share of SDF variance', pct(1 - r, 2)], ['Forward-premium slope α/(α − γ/2)', isNaN(sl) ? '±∞' : sl.toFixed(2)], ['Interest rate falls with risk?', k < 0.5 ? 'yes' : 'no']]; },
      tip: (p, x) => `σm = <b>${x.toFixed(2)}</b><br>correlation ${rho(x, p.ss).toFixed(4)}`
    });
  }


  /* @@IX-2-2@@ */
  /* IX.2.2  UIP and the forward premium puzzle */
  {
    const mom = (rho, th) => { const c = 1 / (1 - rho), f = 1 - th, Vs = th * th * c * c * (1 + f * rho) / ((1 - f * f) * (1 - f * rho)), Csx = -th * c / (1 - f * rho);
      const VE = th * th * Vs + th * th * c * c * rho * rho + 2 * th * th * c * rho * Csx, b = -th * Csx - th * c * rho, Vp = 1 - 2 * b + VE; return { b, ratio: Vp / VE, corr: (b - VE) / Math.sqrt(VE * Vp) }; };
    W['uip'] = W.__line({
      title: 'Delayed overshooting and the forward premium puzzle', prefix: 'uip',
      sub: 'Population slope of monthly depreciation on the interest differential when the exchange rate closes a fraction θ of the gap to its uncovered-parity level each month; uncovered parity gives a slope of one.',
      legend: [['Fama slope b', 'var(--series1)'], ['Uncovered interest parity', 'var(--series2)']],
      sliders: [{ id: 'uip-rho', key: 'rho', label: 'Persistence of the differential ρ', min: 0.5, max: 0.99, step: 0.01, value: 0.95, fmt: v => v.toFixed(2) },
                { id: 'uip-th', key: 'th', label: 'Adjustment speed θ', min: 0.02, max: 1, step: 0.02, value: 0.2, fmt: v => v.toFixed(2) }],
      x: () => [0.02, 1], xl: 'Monthly adjustment speed θ', yl: 'Slope of depreciation on differential', xf: v => v.toFixed(1), yf: v => v.toFixed(1),
      ylim: (p, ys) => [Math.min(-0.5, ...ys) * 1.1, 1.2],
      series: p => { const a = [], u = []; for (let i = 0; i <= 98; i++) { const th = 0.02 + 0.98 * i / 98; a.push([th, mom(p.rho, th).b]); u.push([th, 1]); } return [{ pts: u, color: 'var(--series2)', width: 1.5, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.th, y: mom(p.rho, p.th).b, color: 'var(--series1)', label: 'selected θ' }, { x: p.rho / (1 + p.rho), y: 0, color: 'var(--axis)', label: 'threshold' }],
      readout: p => { const m = mom(p.rho, p.th); return [['Fama slope b', m.b.toFixed(3), true], ['Threshold speed ρ/(1+ρ)', (p.rho / (1 + p.rho)).toFixed(3)], ['Var(premium) / Var(expected depreciation)', m.ratio.toFixed(2)], ['Corr(premium, expected depreciation)', m.corr.toFixed(2)]]; },
      tip: (p, x) => `θ = <b>${x.toFixed(2)}</b><br>slope ${mom(p.rho, x).b.toFixed(3)}`
    });
  }


  /* @@IX-2-3@@ */
  /* IX.2.3  Carry trade and currency factors */
  {
    const pi = 0.0035, sg = 0.02, J = 0.10, se = 0.025;
    const sr = (p, n) => { const vg = sg * sg + J * J * p.pj * (1 - p.pj), db = p.db, v = db * db * vg + 2 * se * se / n; return { sr: pi * db / Math.sqrt(v) * Math.sqrt(12), share: db * db * vg / v, lim: pi / Math.sqrt(vg) * Math.sqrt(12) }; };
    W['carry'] = W.__line({
      title: 'Carry trade Sharpe ratio and diversification', prefix: 'carry',
      sub: 'Annualized Sharpe ratio of the high-minus-low interest rate currency portfolio against the number of currencies per portfolio; the global factor has monthly volatility 2% plus crashes of 10%, country-specific volatility is 2.5%, and the price of risk is 0.35% per month.',
      legend: [['Carry factor Sharpe ratio', 'var(--series1)'], ['Limit: Sharpe ratio of the global factor', 'var(--series2)']],
      sliders: [{ id: 'carry-db', key: 'db', label: 'Spread in global loadings', min: 0.2, max: 2, step: 0.05, value: 1.1, fmt: v => v.toFixed(2) },
                { id: 'carry-pj', key: 'pj', label: 'Monthly crash probability', min: 0, max: 0.03, step: 0.001, value: 0.006, fmt: v => pct(v, 1) },
                { id: 'carry-n', key: 'n', label: 'Currencies per portfolio', min: 1, max: 20, step: 1, value: 6, fmt: v => v.toFixed(0) }],
      x: () => [1, 20], xl: 'Currencies per portfolio', yl: 'Annualized Sharpe ratio', xf: v => v.toFixed(0), yf: v => v.toFixed(2),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.12],
      series: p => { const a = [], b = []; for (let n = 1; n <= 20; n += 0.25) { const r = sr(p, n); a.push([n, r.sr]); b.push([n, r.lim]); } return [{ pts: b, color: 'var(--series2)', width: 1.5, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.n, y: sr(p, p.n).sr, color: 'var(--series1)', label: 'selected n' }],
      readout: p => { const r = sr(p, p.n); return [['Annual carry premium', pct(pi * p.db * 12, 2)], ['Carry Sharpe ratio', r.sr.toFixed(3), true], ['Share of carry variance from global risk', pct(r.share, 1)], ['Sharpe ratio of the global factor', r.lim.toFixed(3)]]; },
      tip: (p, x) => `n = <b>${x.toFixed(0)}</b><br>Sharpe ${sr(p, x).sr.toFixed(3)}`
    });
  }


  /* @@IX-2-4@@ */
  /* IX.2.4  CIP deviations */
  {
    const c = 3, qe = [62, 125, 188, 251, 314];
    const nq = (t, h) => qe.filter(q => q >= t && q < t + h).length;
    const basis = (p, h, n) => -(c + p.kap * p.D) - p.phi * n / (h / 252);
    const path = (p, h) => { const a = []; for (let t = 0; t <= 251; t++) a.push([t, basis(p, h, nq(t, h))]); return a; };
    W['cip-basis'] = W.__line({
      title: 'Cross-currency basis and quarter-end balance sheets', prefix: 'cip-basis',
      sub: 'Basis (dollar rate minus synthetic dollar rate) of contracts entered on each business day of a year; positions held over a quarter-end report date cost an extra one-off fee, so short contracts spanning a quarter-end spike.',
      legend: [['One-week basis', 'var(--series1)'], ['One-month basis', 'var(--series2)'], ['Three-month basis', 'var(--series3)']],
      sliders: [{ id: 'cip-basis-phi', key: 'phi', label: 'Quarter-end cost φ (bp of notional)', min: 0, max: 4, step: 0.1, value: 1.5, fmt: v => v.toFixed(1) },
                { id: 'cip-basis-D', key: 'D', label: 'Hedging demand D (USD bn)', min: 0, max: 150, step: 5, value: 50, fmt: v => v.toFixed(0) },
                { id: 'cip-basis-kap', key: 'kap', label: 'Balance-sheet cost slope κ (bp per USD bn)', min: 0, max: 1, step: 0.05, value: 0.3, fmt: v => v.toFixed(2) }],
      x: () => [0, 251], xl: 'Business day of the year (quarter-ends at 62, 125, 188, 251)', yl: 'Basis (bp a year)', xf: v => v.toFixed(0), yf: v => v.toFixed(0),
      ylim: (p, ys) => [Math.min(...ys) * 1.08, 0],
      series: p => [{ pts: path(p, 63), color: 'var(--series3)', width: 2 }, { pts: path(p, 21), color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: path(p, 5), color: 'var(--series1)', width: 2 }],
      marks: () => [],
      readout: p => [['One-week basis, normal / quarter-end', basis(p, 5, 0).toFixed(1) + ' / ' + basis(p, 5, 1).toFixed(1) + ' bp', true], ['One-month basis, normal / quarter-end', basis(p, 21, 0).toFixed(1) + ' / ' + basis(p, 21, 1).toFixed(1) + ' bp'], ['Three-month basis', basis(p, 63, 1).toFixed(1) + ' bp'], ['Rent to arbitrage capacity κD', (p.kap * p.D).toFixed(1) + ' bp']],
      tip: (p, x) => { const t = Math.round(x); return `day <b>${t}</b><br>1w ${basis(p, 5, nq(t, 5)).toFixed(1)}, 1m ${basis(p, 21, nq(t, 21)).toFixed(1)}, 3m ${basis(p, 63, nq(t, 63)).toFixed(1)} bp`; }
    });
  }

  /* @@IX-2-5@@ */
  /* IX.2.5  Exchange rate disconnect */
  {
    const R2 = (b, phi) => phi * phi * (1 - b) * (1 - b) / ((1 - phi * phi) + phi * phi * (1 - b) * (1 - b));
    const im = om => { const rho = 0.97, sp = 0.0015, sz = 0.005, kap = 0.3, vdpsi = 2 * sp * sp / (1 + rho), vq = kap * kap * sz * sz + vdpsi / ((1 - rho) * (1 - rho));
      const vrc = sz * sz - 2 * om * kap * sz * sz + om * om * vq, cov = kap * sz * sz - om * vq; return { ratio: Math.sqrt(vq / vrc), corr: cov / Math.sqrt(vq * vrc) }; };
    W['disconnect'] = W.__line({
      title: 'Why exchange rates look like random walks', prefix: 'disconnect',
      sub: 'Share of next quarter’s depreciation predictable from current fundamental growth when the exchange rate is the present value of fundamentals with discount factor b and fundamental growth follows an AR(1) with persistence φ.',
      legend: [['Predictable share R²', 'var(--series1)']],
      sliders: [{ id: 'disconnect-phi', key: 'phi', label: 'Persistence of fundamental growth φ', min: 0, max: 0.95, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'disconnect-b', key: 'b', label: 'Discount factor b', min: 0.5, max: 0.995, step: 0.005, value: 0.97, fmt: v => v.toFixed(3) },
                { id: 'disconnect-om', key: 'om', label: 'Openness ω (financial-shock model)', min: 0.02, max: 0.5, step: 0.02, value: 0.1, fmt: v => v.toFixed(2) }],
      x: () => [0.5, 1.02], xl: 'Quarterly discount factor b', yl: 'Predictable share of depreciation', xf: v => v.toFixed(2), yf: v => pct(v, 1),
      ylim: (p, ys) => [0, Math.max(0.001, ...ys) * 1.1],
      series: p => { const a = []; for (let i = 0; i <= 99; i++) { const b = 0.5 + 0.495 * i / 99; a.push([b, R2(b, p.phi)]); } return [{ pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.b, y: R2(p.b, p.phi), color: 'var(--series1)', label: 'b' }],
      readout: p => { const m = im(p.om); return [['Predictable share R²', pct(R2(p.b, p.phi), 3), true], ['Volatility of real depreciation / relative consumption', m.ratio.toFixed(1)], ['Backus–Smith correlation', m.corr.toFixed(2)]]; },
      tip: (p, x) => `b = <b>${x.toFixed(3)}</b><br>R² ${pct(R2(x, p.phi), 3)}`
    });
  }

  /* @@IX-3-1@@ */
  /* IX.3.1  Global financial cycle */
  W['global-cycle'] = W.__line({
    title: 'Value-at-risk constraints and procyclical bank leverage', prefix: 'global-cycle',
    sub: 'Maximum leverage A/E = 1/(ασ) of a global bank whose equity must cover α standard deviations of asset losses, against the volatility of its assets; credit expands when measured volatility falls.',
    legend: [['Maximum leverage', 'var(--series1)']],
    sliders: [{ id: 'global-cycle-al', key: 'al', label: 'VaR multiplier α', min: 1.65, max: 3.1, step: 0.01, value: 2.33, fmt: v => v.toFixed(2) },
              { id: 'global-cycle-sp', key: 'sp', label: 'Asset volatility \u03c3 (percent)', min: 2, max: 12, step: 0.5, value: 6, fmt: v => v.toFixed(1) },
              { id: 'global-cycle-ds', key: 'ds', label: 'Rise in volatility after a shock', min: 0, max: 0.5, step: 0.05, value: 0.2, fmt: v => pct(v, 0) },
              { id: 'global-cycle-se', key: 'se', label: 'Idiosyncratic volatility of assets', min: 0.5, max: 2, step: 0.05, value: 1.1, fmt: v => v.toFixed(2) }],
    x: () => [0.02, 0.12], xl: 'Volatility of bank assets σ', yl: 'Leverage A/E', xf: v => pct(v, 0), yf: v => v.toFixed(0),
    ylim: (p, ys) => [0, Math.max(...ys) * 1.05],
    series: p => { const a = []; for (let i = 0; i <= 100; i++) { const s = 0.02 + 0.1 * i / 100; a.push([s, 1 / (p.al * s)]); } return [{ pts: a, color: 'var(--series1)', width: 2.5 }]; },
    marks: p => [{ x: p.sp / 100, y: 1 / (p.al * p.sp / 100), color: 'var(--series1)', label: 'selected σ' }],
    readout: p => [['Leverage', (1 / (p.al * p.sp / 100)).toFixed(2), true], ['Change in credit with equity fixed', pct(1 / (1 + p.ds) - 1, 1)], ['Global variance share (loading 0.6)', pct(0.36 / (0.36 + p.se * p.se), 1)]],
    tip: (p, x) => `σ = <b>${pct(x, 1)}</b><br>leverage ${(1 / (p.al * x)).toFixed(2)}`
  });


  /* @@IX-3-2@@ */
  /* IX.3.2  Exorbitant privilege */
  {
    const r = 0.04, ep = 0.04, g = 0.05, l0 = 1.07;
    const calc = (p, disc) => { const rA = r + p.wA * ep + disc, rL = r + p.wL * ep, d = rA - rL, n = p.a - p.l; return { d, rA, rL, n, tb: (g - rL) * n - d * p.a, nii: rA * p.a - rL * p.l }; };
    W['privilege'] = W.__line({
      title: 'Exorbitant privilege: return differentials and sustainable deficits', prefix: 'privilege',
      sub: 'Trade balance that keeps net foreign assets stable relative to GDP, tb* = (g − r_L)n − δa, against the within-class return discount; safe return 4%, equity premium 4%, nominal growth 5%.',
      legend: [['Sustainable trade balance', 'var(--series1)'], ['Without any return differential', 'var(--series2)']],
      sliders: [{ id: 'privilege-a', key: 'a', label: 'Gross assets / GDP', min: 0.2, max: 2, step: 0.05, value: 0.85, fmt: v => v.toFixed(2) },
                { id: 'privilege-l', key: 'l', label: 'Gross liabilities / GDP', min: 0.2, max: 2.5, step: 0.01, value: 1.07, fmt: v => v.toFixed(2) },
                { id: 'privilege-wA', key: 'wA', label: 'Risky share of assets', min: 0, max: 1, step: 0.05, value: 0.6, fmt: v => v.toFixed(2) },
                { id: 'privilege-wL', key: 'wL', label: 'Risky share of liabilities', min: 0, max: 1, step: 0.05, value: 0.3, fmt: v => v.toFixed(2) },
                { id: 'privilege-disc', key: 'disc', label: 'Within-class return discount (pp)', min: 0, max: 3, step: 0.1, value: 0.8, fmt: v => v.toFixed(1) }],
      x: () => [0, 3], xl: 'Within-class return discount (percentage points)', yl: 'Trade balance (% of GDP)', xf: v => v.toFixed(1), yf: v => pct(v, 1),
      ylim: (p, ys) => [Math.min(...ys, 0) * 1.1 - 0.002, Math.max(0.005, ...ys) * 1.1],
      series: p => { const a = [], b = []; for (let i = 0; i <= 60; i++) { const x = 3 * i / 60, c = calc(p, x / 100); a.push([x, c.tb]); b.push([x, (g - c.rL) * c.n]); } return [{ pts: b, color: 'var(--series2)', width: 1.5, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.disc, y: calc(p, p.disc / 100).tb, color: 'var(--series1)', label: 'selected' }],
      readout: p => { const c = calc(p, p.disc / 100); return [['Return differential δ', pct(c.d, 2)], ['Composition / within-class parts', pct((p.wA - p.wL) * ep, 2) + ' / ' + pct(p.disc / 100, 2)], ['Sustainable trade balance', pct(c.tb, 2), true], ['Net investment income', pct(c.nii, 2)], ['Valuation change if equity falls 40%', pct(-(p.wA * p.a - p.wL * p.l) * 0.4, 1)]]; },
      tip: (p, x) => `discount <b>${x.toFixed(1)}</b> pp<br>tb* ${pct(calc(p, x / 100).tb, 2)}`
    });
  }

  /* @@IX-3-3@@ */
  /* IX.3.3  Dollar dominance */
  {
    const Phi = W.__normal.Phi, phi = W.__normal.phi;
    const br = (p, th) => Phi((p.l0 + p.l1 * th - 1.0) / p.s);
    const eqs = p => { const out = []; let prev = br(p, 0) - 0; for (let i = 1; i <= 4000; i++) { const th = i / 4000, v = br(p, th) - th; if ((prev > 0 && v <= 0) || (prev < 0 && v >= 0)) { let lo = (i - 1) / 4000, hi = th; for (let k = 0; k < 50; k++) { const m = 0.5 * (lo + hi), fm = br(p, m) - m, fl = br(p, lo) - lo; if ((fl > 0) === (fm > 0)) lo = m; else hi = m; } const r = 0.5 * (lo + hi); out.push([r, p.l1 / p.s * phi((p.l0 + p.l1 * r - 1.0) / p.s)]); } prev = v; } return out; };
    W['dominant-currency'] = W.__line({
      title: 'Dominant currency equilibria', prefix: 'dominant-currency',
      sub: 'Share of exporters who invoice in dollars when they expect a share θ to do so: dollar invoicing raises demand for dollar safe assets and the dollar convenience yield λ₀ + λ₁θ, which makes dollar invoicing more attractive; costs are normal with mean 1.0.',
      legend: [['Best response', 'var(--series1)'], ['45-degree line', 'var(--series2)']],
      sliders: [{ id: 'dominant-currency-l1', key: 'l1', label: 'Complementarity λ₁', min: 0, max: 3, step: 0.05, value: 1.6, fmt: v => v.toFixed(2) },
                { id: 'dominant-currency-l0', key: 'l0', label: 'Base convenience λ₀', min: -0.5, max: 1.5, step: 0.05, value: 0.25, fmt: v => v.toFixed(2) },
                { id: 'dominant-currency-s', key: 's', label: 'Dispersion of costs s', min: 0.1, max: 1, step: 0.05, value: 0.25, fmt: v => v.toFixed(2) },
                { id: 'dominant-currency-rho', key: 'rho', label: 'Persistence of convenience ρ', min: 0.5, max: 0.99, step: 0.01, value: 0.98, fmt: v => v.toFixed(2) }],
      x: () => [0, 1], xl: 'Expected share invoicing in dollars θ', yl: 'Share choosing dollars', xf: v => v.toFixed(1), yf: v => v.toFixed(2),
      ylim: () => [0, 1.02],
      series: p => { const a = [], b = []; for (let i = 0; i <= 100; i++) { const th = i / 100; a.push([th, br(p, th)]); b.push([th, th]); } return [{ pts: b, color: 'var(--series2)', width: 1.5, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => eqs(p).map(([r, sl]) => ({ x: r, y: r, color: sl < 1 ? 'var(--series1)' : 'var(--axis)', label: sl < 1 ? 'stable' : 'tipping' })),
      readout: p => { const E = eqs(p); return [['Equilibria (share in dollars)', E.map(e => e[0].toFixed(3)).join(', '), true], ['Stable?', E.map(e => e[1] < 1 ? 'yes' : 'no').join(', ')], ['Dollar appreciation per bp of convenience', pct(1 / (4 * (1 - p.rho)) * 0.0001, 3)]]; },
      tip: (p, x) => `θ = <b>${x.toFixed(2)}</b><br>best response ${br(p, x).toFixed(3)}`
    });
  }

  /* @@IX-4-1@@ */
  /* IX.4.1  Sovereign default (Arellano) */
  {
    const D = {"B":[-0.35,-0.3468,-0.3436,-0.3404,-0.3372,-0.334,-0.3308,-0.3276,-0.3244,-0.3212,-0.318,-0.3148,-0.3116,-0.3084,-0.3052,-0.302,-0.2988,-0.2956,-0.2924,-0.2892,-0.286,-0.2828,-0.2796,-0.2764,-0.2732,-0.27,-0.2668,-0.2636,-0.2604,-0.2572,-0.254,-0.2508,-0.2476,-0.2444,-0.2412,-0.238,-0.2348,-0.2316,-0.2284,-0.2252,-0.222,-0.2188,-0.2156,-0.2124,-0.2092,-0.206,-0.2028,-0.1996,-0.1964,-0.1932,-0.19,-0.1868,-0.1836,-0.1804,-0.1772,-0.174,-0.1708,-0.1676,-0.1644,-0.1612,-0.158,-0.1548,-0.1516,-0.1484,-0.1452,-0.142,-0.1388,-0.1356,-0.1324,-0.1292,-0.126,-0.1228,-0.1196,-0.1164,-0.1132,-0.11,-0.1068,-0.1036,-0.1004,-0.0972,-0.094,-0.0908,-0.0876,-0.0844,-0.0812,-0.078,-0.0748,-0.0716,-0.0684,-0.0652,-0.062,-0.0588,-0.0556,-0.0524,-0.0492,-0.046,-0.0428,-0.0396,-0.0364,-0.0332,-0.03,-0.0268,-0.0236,-0.0204,-0.0172,-0.014,-0.0108,-0.0076,-0.0044,-0.0012,0.002,0.0052,0.0084,0.0116,0.0148,0.018,0.0212,0.0244,0.0276,0.0308,0.034,0.0372,0.0404,0.0436,0.0468,0.05],"y":[0.7951,0.8135,0.8324,0.8517,0.8715,0.8917,0.9124,0.9335,0.9552,0.9773,1.0,1.0232,1.0469,1.0712,1.0961,1.1215,1.1475,1.1741,1.2014,1.2292,1.2577],"q":[[0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0001,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833],[0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0001,0.0029,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833],[-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0001,0.0025,0.0289,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833],[-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0001,0.0001,0.0001,0.0021,0.0258,0.1507,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833],[-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0001,0.0001,0.0001,0.0001,0.0001,0.0018,0.0018,0.0018,0.0229,0.1392,0.4307,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833],[0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0001,0.0001,0.0001,0.0001,0.0001,0.0001,0.0001,0.0001,0.0001,0.0001,0.0001,0.0001,0.0001,0.0001,0.0001,0.0015,0.0015,0.0015,0.0015,0.0015,0.0203,0.0203,0.0203,0.1284,0.4113,0.7487,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833],[0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0013,0.0013,0.0013,0.0013,0.0013,0.0013,0.0013,0.0013,0.0013,0.0013,0.0013,0.0013,0.0013,0.0013,0.0013,0.0179,0.0179,0.0179,0.0179,0.0179,0.1182,0.1182,0.1182,0.392,0.733,0.9269,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833],[0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0011,0.0011,0.0011,0.0011,0.0011,0.0011,0.0011,0.0011,0.0011,0.0011,0.0011,0.0011,0.0011,0.0011,0.0011,0.0011,0.0011,0.0011,0.0158,0.0158,0.0158,0.0158,0.0158,0.0158,0.0158,0.0158,0.0158,0.0158,0.0158,0.0158,0.0158,0.0158,0.0158,0.1085,0.1085,0.1085,0.1085,0.1085,0.373,0.373,0.373,0.7169,0.921,0.9762,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833],[0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0009,0.0009,0.0009,0.0009,0.0009,0.0009,0.0009,0.0009,0.0009,0.0009,0.0009,0.0009,0.0009,0.0009,0.0009,0.0009,0.0009,0.0009,0.0009,0.0009,0.0009,0.0139,0.0139,0.0139,0.0139,0.0139,0.0139,0.0139,0.0139,0.0139,0.0139,0.0139,0.0139,0.0139,0.0139,0.0139,0.0139,0.0139,0.0139,0.0995,0.0995,0.0995,0.0995,0.0995,0.0995,0.0995,0.0995,0.0995,0.0995,0.0995,0.0995,0.0995,0.0995,0.0995,0.3543,0.3543,0.3543,0.3543,0.3543,0.7002,0.7002,0.7002,0.9146,0.9751,0.9828,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833],[0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0008,0.0008,0.0008,0.0008,0.0008,0.0008,0.0008,0.0008,0.0008,0.0008,0.0008,0.0008,0.0008,0.0008,0.0008,0.0008,0.0008,0.0008,0.0008,0.0008,0.0008,0.0008,0.0123,0.0123,0.0123,0.0123,0.0123,0.0123,0.0123,0.0123,0.0123,0.0123,0.0123,0.0123,0.0123,0.0123,0.0123,0.0123,0.0123,0.0123,0.0123,0.0123,0.0123,0.091,0.091,0.091,0.091,0.091,0.091,0.091,0.091,0.091,0.091,0.091,0.091,0.091,0.091,0.091,0.091,0.091,0.091,0.3359,0.3359,0.3359,0.3359,0.3359,0.3359,0.3359,0.3359,0.3359,0.3359,0.3359,0.3359,0.3359,0.3359,0.3359,0.683,0.683,0.683,0.683,0.683,0.9077,0.9077,0.9077,0.9739,0.9827,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833],[0.0007,0.0007,0.0007,0.0007,0.0007,0.0007,0.0007,0.0007,0.0007,0.0007,0.0007,0.0007,0.0007,0.0007,0.0007,0.0007,0.0007,0.0007,0.0007,0.0007,0.0007,0.0007,0.0007,0.0107,0.0107,0.0107,0.0107,0.0107,0.0107,0.0107,0.0107,0.0107,0.0107,0.0107,0.0107,0.0107,0.0107,0.0107,0.0107,0.0107,0.0107,0.0107,0.0107,0.0107,0.0107,0.083,0.083,0.083,0.083,0.083,0.083,0.083,0.083,0.083,0.083,0.083,0.083,0.083,0.083,0.083,0.083,0.083,0.083,0.083,0.083,0.083,0.3179,0.3179,0.3179,0.3179,0.3179,0.3179,0.3179,0.3179,0.3179,0.3179,0.3179,0.3179,0.3179,0.3179,0.3179,0.3179,0.3179,0.3179,0.6654,0.6654,0.6654,0.6654,0.6654,0.6654,0.6654,0.6654,0.6654,0.6654,0.6654,0.6654,0.6654,0.6654,0.6654,0.9003,0.9003,0.9003,0.9003,0.9003,0.9725,0.9725,0.9725,0.9826,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833],[0.0094,0.0094,0.0094,0.0094,0.0094,0.0094,0.0094,0.0094,0.0094,0.0094,0.0094,0.0094,0.0094,0.0094,0.0094,0.0094,0.0094,0.0094,0.0094,0.0094,0.0094,0.0094,0.0094,0.0756,0.0756,0.0756,0.0756,0.0756,0.0756,0.0756,0.0756,0.0756,0.0756,0.0756,0.0756,0.0756,0.0756,0.0756,0.0756,0.0756,0.0756,0.0756,0.0756,0.0756,0.0756,0.3002,0.3002,0.3002,0.3002,0.3002,0.3002,0.3002,0.3002,0.3002,0.3002,0.3002,0.3002,0.3002,0.3002,0.3002,0.3002,0.3002,0.3002,0.3002,0.3002,0.3002,0.6474,0.6474,0.6474,0.6474,0.6474,0.6474,0.6474,0.6474,0.6474,0.6474,0.6474,0.6474,0.6474,0.6474,0.6474,0.6474,0.6474,0.6474,0.8923,0.8923,0.8923,0.8923,0.8923,0.8923,0.8923,0.8923,0.8923,0.8923,0.8923,0.8923,0.8923,0.8923,0.8923,0.971,0.971,0.971,0.971,0.971,0.9825,0.9825,0.9825,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833],[0.0687,0.0687,0.0687,0.0687,0.0687,0.0687,0.0687,0.0687,0.0687,0.0687,0.0687,0.0687,0.0687,0.0687,0.0687,0.0687,0.0687,0.0687,0.0687,0.0687,0.0687,0.0687,0.0687,0.2831,0.2831,0.2831,0.2831,0.2831,0.2831,0.2831,0.2831,0.2831,0.2831,0.2831,0.2831,0.2831,0.2831,0.2831,0.2831,0.2831,0.2831,0.2831,0.2831,0.2831,0.2831,0.629,0.629,0.629,0.629,0.629,0.629,0.629,0.629,0.629,0.629,0.629,0.629,0.629,0.629,0.629,0.629,0.629,0.629,0.629,0.629,0.629,0.8838,0.8838,0.8838,0.8838,0.8838,0.8838,0.8838,0.8838,0.8838,0.8838,0.8838,0.8838,0.8838,0.8838,0.8838,0.8838,0.8838,0.8838,0.9693,0.9693,0.9693,0.9693,0.9693,0.9693,0.9693,0.9693,0.9693,0.9693,0.9693,0.9693,0.9693,0.9693,0.9693,0.9824,0.9824,0.9824,0.9824,0.9824,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833],[0.2664,0.2664,0.2664,0.2664,0.2664,0.2664,0.2664,0.2664,0.2664,0.2664,0.2664,0.2664,0.2664,0.2664,0.2664,0.2664,0.2664,0.2664,0.2664,0.2664,0.2664,0.2664,0.2664,0.6103,0.6103,0.6103,0.6103,0.6103,0.6103,0.6103,0.6103,0.6103,0.6103,0.6103,0.6103,0.6103,0.6103,0.6103,0.6103,0.6103,0.6103,0.6103,0.6103,0.6103,0.6103,0.8747,0.8747,0.8747,0.8747,0.8747,0.8747,0.8747,0.8747,0.8747,0.8747,0.8747,0.8747,0.8747,0.8747,0.8747,0.8747,0.8747,0.8747,0.8747,0.8747,0.8747,0.9674,0.9674,0.9674,0.9674,0.9674,0.9674,0.9674,0.9674,0.9674,0.9674,0.9674,0.9674,0.9674,0.9674,0.9674,0.9674,0.9674,0.9674,0.9822,0.9822,0.9822,0.9822,0.9822,0.9822,0.9822,0.9822,0.9822,0.9822,0.9822,0.9822,0.9822,0.9822,0.9822,0.9832,0.9832,0.9832,0.9832,0.9832,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833],[0.5913,0.5913,0.5913,0.5913,0.5913,0.5913,0.5913,0.5913,0.5913,0.5913,0.5913,0.5913,0.5913,0.5913,0.5913,0.5913,0.5913,0.5913,0.5913,0.5913,0.5913,0.5913,0.5913,0.8651,0.8651,0.8651,0.8651,0.8651,0.8651,0.8651,0.8651,0.8651,0.8651,0.8651,0.8651,0.8651,0.8651,0.8651,0.8651,0.8651,0.8651,0.8651,0.8651,0.8651,0.8651,0.9653,0.9653,0.9653,0.9653,0.9653,0.9653,0.9653,0.9653,0.9653,0.9653,0.9653,0.9653,0.9653,0.9653,0.9653,0.9653,0.9653,0.9653,0.9653,0.9653,0.9653,0.982,0.982,0.982,0.982,0.982,0.982,0.982,0.982,0.982,0.982,0.982,0.982,0.982,0.982,0.982,0.982,0.982,0.982,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833],[0.8549,0.8549,0.8549,0.8549,0.8549,0.8549,0.8549,0.8549,0.8549,0.8549,0.8549,0.8549,0.8549,0.8549,0.8549,0.8549,0.8549,0.8549,0.8549,0.8549,0.8549,0.8549,0.8549,0.963,0.963,0.963,0.963,0.963,0.963,0.963,0.963,0.963,0.963,0.963,0.963,0.963,0.963,0.963,0.963,0.963,0.963,0.963,0.963,0.963,0.963,0.9818,0.9818,0.9818,0.9818,0.9818,0.9818,0.9818,0.9818,0.9818,0.9818,0.9818,0.9818,0.9818,0.9818,0.9818,0.9818,0.9818,0.9818,0.9818,0.9818,0.9818,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833],[0.9604,0.9604,0.9604,0.9604,0.9604,0.9604,0.9604,0.9604,0.9604,0.9604,0.9604,0.9604,0.9604,0.9604,0.9604,0.9604,0.9604,0.9604,0.9604,0.9604,0.9604,0.9604,0.9604,0.9815,0.9815,0.9815,0.9815,0.9815,0.9815,0.9815,0.9815,0.9815,0.9815,0.9815,0.9815,0.9815,0.9815,0.9815,0.9815,0.9815,0.9815,0.9815,0.9815,0.9815,0.9815,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833],[0.9812,0.9812,0.9812,0.9812,0.9812,0.9812,0.9812,0.9812,0.9812,0.9812,0.9812,0.9812,0.9812,0.9812,0.9812,0.9812,0.9812,0.9812,0.9812,0.9812,0.9812,0.9812,0.9812,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833],[0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9832,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833],[0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833],[0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833,0.9833]]};
    const r = 0.017, nB = D.B.length;
    const qAt = (iy, debt) => { const b = -debt; let j = 0; while (j < nB - 1 && D.B[j + 1] <= b) j++; if (j >= nB - 1) return D.q[iy][nB - 1]; const w = (b - D.B[j]) / (D.B[j + 1] - D.B[j]); return D.q[iy][j] * (1 - w) + D.q[iy][j + 1] * w; };
    const curve = iy => { const a = []; for (let k = 0; k <= 70; k++) { const debt = 0.35 * k / 70; a.push([debt, qAt(iy, debt) * (1 + r)]); } return a; };
    W['sovereign-default'] = W.__line({
      title: 'Sovereign bond prices and default risk', prefix: 'sovereign-default',
      sub: 'Price of a one-quarter sovereign bond relative to the riskless price, 1 − default probability, against new debt (share of mean quarterly output), from the solved Arellano model for low, median and high current output.',
      legend: [['Low output (1.5 sd below mean)', 'var(--series1)'], ['Median output', 'var(--series2)'], ['High output (1.5 sd above mean)', 'var(--series3)']],
      sliders: [{ id: 'sovereign-default-iy', key: 'iy', label: 'Current output state (0 = lowest, 20 = highest)', min: 0, max: 20, step: 1, value: 10, fmt: v => v.toFixed(0) },
                { id: 'sovereign-default-d', key: 'd', label: 'New debt (share of mean quarterly output)', min: 0, max: 0.35, step: 0.005, value: 0.01, fmt: v => v.toFixed(3) }],
      x: () => [0, 0.35], xl: 'New debt −B′', yl: 'Repayment probability', xf: v => v.toFixed(2), yf: v => v.toFixed(1),
      ylim: () => [0, 1.02],
      series: () => [{ pts: curve(5), color: 'var(--series1)', width: 2 }, { pts: curve(10), color: 'var(--series2)', width: 2 }, { pts: curve(15), color: 'var(--series3)', width: 2 }],
      marks: p => [{ x: p.d, y: qAt(p.iy, p.d) * (1 + r), color: 'var(--axis)', label: 'selected' }],
      readout: p => { const q = qAt(p.iy, p.d), pd = 1 - q * (1 + r), sp = q > 0.5 / (1 + r) ? Math.pow(q, -4) - Math.pow(1 + r, 4) : NaN; let best = 0, bd = 0; for (let k = 0; k <= 350; k++) { const debt = k / 1000, rev = qAt(p.iy, debt) * debt; if (rev > best) { best = rev; bd = debt; } }
        return [['Output relative to mean', (D.y[p.iy]).toFixed(3)], ['Default probability next quarter', pct(pd, 1), true], ['Annualized spread', Number.isFinite(sp) ? pct(sp, 2) : 'very high'], ['Revenue-maximizing debt', bd.toFixed(3)]]; },
      tip: (p, x) => `debt <b>${x.toFixed(3)}</b><br>repayment probability ${(qAt(p.iy, x) * (1 + r)).toFixed(3)}`
    });
  }

  /* @@IX-4-2@@ */
  /* IX.4.2  Self-fulfilling debt crises */
  {
    const beta = 0.95, y = 1;
    const Vd = p => Math.log(p.al * y) / (1 - beta);
    const Vroll = B => { const c = y - (1 - beta) * B; return c > 0 ? Math.log(c) / (1 - beta) : -Infinity; };
    const Vrun = (B, N) => { const c = y - B / N; if (c <= 0) return -Infinity; let s = 0; for (let t = 0; t < N; t++) s += Math.pow(beta, t) * Math.log(c); return s + Math.pow(beta, N) * Math.log(y) / (1 - beta); };
    const lower = p => { let lo = 0, hi = Math.min(p.N * y, 3) - 1e-9; if (Vrun(hi, p.N) > Vd(p)) return hi; for (let k = 0; k < 80; k++) { const m = 0.5 * (lo + hi); if (Vrun(m, p.N) > Vd(p)) lo = m; else hi = m; } return 0.5 * (lo + hi); };
    W['rollover'] = W.__line({
      title: 'The crisis zone of short-term sovereign debt', prefix: 'rollover',
      sub: 'Values of rolling over debt at the riskless price, repaying from output during a run (debt of maturity N repaid in equal installments), and defaulting, against debt; log utility, β = 0.95, output 1. Between the two crossings a run is self-fulfilling.',
      legend: [['Roll over at riskless price', 'var(--series1)'], ['Repay during a run', 'var(--series2)'], ['Default', 'var(--series3)']],
      sliders: [{ id: 'rollover-N', key: 'N', label: 'Maturity N (years)', min: 1, max: 10, step: 1, value: 1, fmt: v => v.toFixed(0) },
                { id: 'rollover-al', key: 'al', label: 'Output after default α', min: 0.85, max: 0.99, step: 0.01, value: 0.95, fmt: v => v.toFixed(2) },
                { id: 'rollover-pi', key: 'pi', label: 'Run probability π in the zone', min: 0, max: 0.2, step: 0.01, value: 0.02, fmt: v => v.toFixed(2) }],
      x: () => [0, 1.5], xl: 'Debt (share of output)', yl: 'Value', xf: v => v.toFixed(2), yf: v => v.toFixed(0),
      ylim: p => [Vd(p) * 2.5, 0.3],
      series: p => { const a = [], b = [], c = []; for (let i = 0; i <= 150; i++) { const B = 1.5 * i / 150, lo = Vd(p) * 2.5; a.push([B, Math.max(lo, Vroll(B))]); b.push([B, Math.max(lo, Vrun(B, p.N))]); c.push([B, Vd(p)]); } return [{ pts: c, color: 'var(--series3)', width: 1.5, dash: '5 4' }, { pts: b, color: 'var(--series2)', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const up = (1 - p.al) * y / (1 - beta), lo = lower(p), m = [{ x: Math.min(up, 1.5), y: Vd(p), color: 'var(--series1)', label: 'b̄' }]; if (lo < up) m.push({ x: lo, y: Vd(p), color: 'var(--series2)', label: 'b̲' }); return m; },
      readout: p => { const up = (1 - p.al) * y / (1 - beta), lo = lower(p); return [['Crisis zone (share of output)', lo < up ? lo.toFixed(3) + ' to ' + up.toFixed(3) : 'empty', true], ['Default threshold with rollover', up.toFixed(3)], ['Spread in the zone (pp)', ((1 / (beta * (1 - p.pi)) - 1 / beta) * 100).toFixed(2)]]; },
      tip: (p, x) => `debt <b>${x.toFixed(2)}</b><br>roll ${Vroll(x).toFixed(2)}, run ${Vrun(x, p.N).toFixed(2)}, default ${Vd(p).toFixed(2)}`
    });
  }


  /* @@IX-4-3@@ */
  /* IX.4.3  Currency crises */
  W['currency-attack'] = W.__line({
    title: 'Speculative attack on a fixed exchange rate', prefix: 'currency-attack',
    sub: 'Linear Krugman–Flood–Garber model: domestic credit grows at μ, reserves fall one for one, and speculators buy the remaining reserves when the shadow floating rate d + αμ reaches the peg (normalized to 1).',
    legend: [['Reserves', 'var(--series1)'], ['Shadow exchange rate', 'var(--series2)'], ['Peg', 'var(--series3)']],
    sliders: [{ id: 'currency-attack-mu', key: 'mu', label: 'Domestic credit growth μ', min: 0.01, max: 0.2, step: 0.01, value: 0.05, fmt: v => pct(v, 0) },
              { id: 'currency-attack-al', key: 'al', label: 'Interest semi-elasticity α', min: 0, max: 5, step: 0.1, value: 2, fmt: v => v.toFixed(1) },
              { id: 'currency-attack-r0', key: 'r0', label: 'Initial reserves r₀', min: 0.1, max: 0.9, step: 0.05, value: 0.6, fmt: v => v.toFixed(2) },
              { id: 'currency-attack-t', key: 't', label: 'Cost of attacking t (global game)', min: 0.05, max: 0.95, step: 0.05, value: 0.3, fmt: v => v.toFixed(2) }],
    x: p => [0, p.r0 / p.mu * 1.1], xl: 'Years', yl: 'Log units', xf: v => v.toFixed(0), yf: v => v.toFixed(2),
    ylim: (p, ys) => [0, Math.max(...ys) * 1.08],
    series: p => { const T = Math.max(0, (p.r0 - p.al * p.mu) / p.mu), X = p.r0 / p.mu * 1.1, d0 = 1 - p.r0, R = [], S = [], P = []; for (let i = 0; i <= 200; i++) { const t = X * i / 200; R.push([t, t < T ? p.r0 - p.mu * t : 0]); S.push([t, d0 + p.mu * t + p.al * p.mu]); P.push([t, 1]); } R.splice(R.findIndex(q => q[0] >= T), 0, [T, p.r0 - p.mu * T]); return [{ pts: P, color: 'var(--series3)', width: 1.5, dash: '5 4' }, { pts: S, color: 'var(--series2)', width: 2 }, { pts: R, color: 'var(--series1)', width: 2.5 }]; },
    marks: p => { const T = Math.max(0, (p.r0 - p.al * p.mu) / p.mu); return [{ x: T, y: 1, color: 'var(--series2)', label: 'attack' }]; },
    readout: p => { const T = Math.max(0, (p.r0 - p.al * p.mu) / p.mu); return [['Attack time (years)', T.toFixed(2), true], ['Exhaustion without attack', (p.r0 / p.mu).toFixed(2)], ['Reserves lost in the attack', Math.min(p.r0, p.al * p.mu).toFixed(3)], ['Global game: peg falls if strength below', (1 - p.t).toFixed(2)]]; },
    tip: (p, x) => `year <b>${x.toFixed(1)}</b><br>shadow rate ${(1 - p.r0 + p.mu * x + p.al * p.mu).toFixed(3)}`
  });


  /* @@IX-4-4@@ */
  /* IX.4.4  Sovereign-bank doom loop */
  {
    const Phi = W.__normal.Phi, phi = W.__normal.phi, D = 1, sS = 0.1, c = 0.15;
    const kk = p => D * p.h * p.lgd + c;
    const T = (p, q) => Phi((D + kk(p) * q - p.mu) / sS);
    const eqs = p => { const out = []; let prev = T(p, 0); for (let i = 1; i <= 4000; i++) { const q = i / 4000, v = T(p, q) - q; if ((prev > 0 && v <= 0) || (prev < 0 && v >= 0)) { let lo = (i - 1) / 4000, hi = q; for (let j = 0; j < 50; j++) { const m = 0.5 * (lo + hi); if ((T(p, lo) - lo > 0) === (T(p, m) - m > 0)) lo = m; else hi = m; } const r = 0.5 * (lo + hi); out.push([r, kk(p) / sS * phi((D + kk(p) * r - p.mu) / sS)]); } prev = v; } return out; };
    W['doom-loop'] = W.__line({
      title: 'The sovereign–bank doom loop', prefix: 'doom-loop',
      sub: 'Default probability implied by expected bailout costs, Φ((D + k p − μ_S)/σ_S), against the default probability p; equilibria lie on the 45-degree line. Debt is 100% of GDP, fiscal capacity has sd 10% of GDP, other bank losses 0.15.',
      legend: [['Implied default probability', 'var(--series1)'], ['45-degree line', 'var(--series2)']],
      sliders: [{ id: 'doom-loop-h', key: 'h', label: 'Domestic banks’ share of the debt h', min: 0, max: 1, step: 0.01, value: 0.6, fmt: v => v.toFixed(2) },
                { id: 'doom-loop-lgd', key: 'lgd', label: 'Loss given default of bank holdings', min: 0, max: 0.8, step: 0.01, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'doom-loop-mu', key: 'mu', label: 'Mean fiscal capacity (share of GDP)', min: 1, max: 1.5, step: 0.01, value: 1.25, fmt: v => v.toFixed(2) }],
      x: () => [0, 1], xl: 'Default probability p', yl: 'Implied default probability', xf: v => v.toFixed(1), yf: v => v.toFixed(2),
      ylim: () => [0, 1.02],
      series: p => { const a = [], b = []; for (let i = 0; i <= 200; i++) { const q = i / 200; a.push([q, T(p, q)]); b.push([q, q]); } return [{ pts: b, color: 'var(--series2)', width: 1.5, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => eqs(p).map(([r, g]) => ({ x: r, y: r, color: g < 1 ? 'var(--series1)' : 'var(--axis)', label: g < 1 ? 'stable' : 'unstable' })),
      readout: p => { const E = eqs(p), g = E.length ? E[0][1] : NaN; return [['Equilibrium default probabilities', E.map(e => pct(e[0], 1)).join(', '), true], ['Loop gain at low-risk equilibrium', g.toFixed(3)], ['Amplification 1/(1 − gain)', g < 1 ? (1 / (1 - g)).toFixed(2) : '∞'], ['Bailout cost per unit of p, k', kk(p).toFixed(3)]]; },
      tip: (p, x) => `p = <b>${x.toFixed(2)}</b><br>implied ${T(p, x).toFixed(3)}`
    });
  }


  /* @@X-1-1@@ */
  /* X.1.1  Money and payments (Lagos-Wright) */
  {
    const eta = 0.5, up = q => Math.pow(q, -eta), u = q => Math.pow(q, 1 - eta) / (1 - eta);
    const zf = (q, th) => (1 - th) * u(q) + th * q, zp = (q, th) => (1 - th) * up(q) + th;
    const qOf = (i, th, sg) => { if (i <= 0) return 1; let lo = 1e-9, hi = 1; for (let k = 0; k < 80; k++) { const m = 0.5 * (lo + hi); if (sg * (up(m) / zp(m, th) - 1) > i) lo = m; else hi = m; } return 0.5 * (lo + hi); };
    W['money-search'] = W.__line({
      title: 'Inflation as a tax on monetary exchange', prefix: 'money-search',
      sub: 'Quantity traded in decentralized meetings, where only money is accepted, against the nominal interest rate; u(q) = 2√q, c(q) = q, so the efficient quantity is 1; the buyer receives a share θ of the surplus.',
      legend: [['Quantity traded, chosen θ', 'var(--series1)'], ['Quantity traded, θ = 1', 'var(--series2)'], ['Efficient quantity', 'var(--series3)']],
      sliders: [{ id: 'money-search-th', key: 'th', label: 'Buyer bargaining share θ', min: 0.1, max: 1, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'money-search-sg', key: 'sg', label: 'Matching probability σ', min: 0.1, max: 1, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'money-search-i', key: 'i', label: 'Nominal interest rate i', min: 0, max: 0.2, step: 0.005, value: 0.1, fmt: v => pct(v, 1) }],
      x: () => [0, 0.2], xl: 'Nominal interest rate', yl: 'Quantity traded', xf: v => pct(v, 0), yf: v => v.toFixed(2),
      ylim: () => [0, 1.05],
      series: p => { const a = [], b = [], e = []; for (let k = 0; k <= 80; k++) { const i = 0.2 * k / 80; a.push([i, qOf(i, p.th, p.sg)]); b.push([i, qOf(i, 1, p.sg)]); e.push([i, 1]); } return [{ pts: e, color: 'var(--series3)', width: 1.5, dash: '5 4' }, { pts: b, color: 'var(--series2)', width: 1.5, dash: '2 3' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.i, y: qOf(p.i, p.th, p.sg), color: 'var(--series1)', label: 'selected i' }],
      readout: p => { const q = qOf(p.i, p.th, p.sg), S0 = u(1) - 1, S = u(q) - q; return [['Quantity traded', q.toFixed(3), true], ['Real balances z(q)', zf(q, p.th).toFixed(3)], ['Share of trading surplus lost', pct(1 - S / S0, 1)]]; },
      tip: (p, x) => `i = <b>${pct(x, 1)}</b><br>q ${qOf(x, p.th, p.sg).toFixed(3)}`
    });
  }


  /* @@X-1-2@@ */
  /* X.1.2  Blockchain consensus */
  {
    const binom = (n, k) => { let r = 1; for (let j = 1; j <= k; j++) r *= (n - k + j) / j; return r; };
    const exact = (q, z) => { if (q >= 0.5) return 1; const p = 1 - q; let s = 0; for (let k = 0; k <= z; k++) s += binom(k + z - 1, k) * (Math.pow(p, z) * Math.pow(q, k) - Math.pow(q, z) * Math.pow(p, k)); return Math.max(0, Math.min(1, 1 - s)); };
    const naka = (q, z) => { if (q >= 0.5) return 1; const p = 1 - q, lam = z * q / p; let s = 0, pk = Math.exp(-lam); for (let k = 0; k <= z; k++) { if (k > 0) pk *= lam / k; s += pk * (1 - Math.pow(q / p, z - k)); } return Math.max(0, 1 - s); };
    W['blockchain-security'] = W.__line({
      title: 'Double-spend risk and the economic limits of blockchain trust', prefix: 'blockchain-security',
      sub: 'Probability that an attacker with a share q of computing power eventually overtakes the honest chain after z confirmations (exact formula and Nakamoto’s Poisson approximation); the readout applies Budish’s constraint P > V/t.',
      legend: [['Exact success probability', 'var(--series1)'], ['Nakamoto approximation', 'var(--series2)']],
      sliders: [{ id: 'blockchain-security-q', key: 'q', label: 'Attacker share of computing power q', min: 0.01, max: 0.49, step: 0.01, value: 0.3, fmt: v => v.toFixed(2) },
                { id: 'blockchain-security-P', key: 'P', label: 'Payment per block (USD millions)', min: 0.05, max: 5, step: 0.05, value: 0.3, fmt: v => v.toFixed(2) },
                { id: 'blockchain-security-t', key: 't', label: 'Attack duration t (blocks)', min: 1, max: 144, step: 1, value: 6, fmt: v => v.toFixed(0) }],
      x: () => [1, 24], xl: 'Confirmations z', yl: 'Attack success probability', xf: v => v.toFixed(0), yf: v => v.toFixed(2),
      ylim: () => [0, 1.02],
      series: p => { const a = [], b = []; for (let z = 1; z <= 24; z++) { a.push([z, exact(p.q, z)]); b.push([z, naka(p.q, z)]); } return [{ pts: b, color: 'var(--series2)', width: 1.5, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: 6, y: exact(p.q, 6), color: 'var(--series1)', label: '6 confirmations' }],
      readout: p => [['Success probability after 6 confirmations', exact(p.q, 6).toFixed(4), true], ['Largest attack deterred, P × t (USD m)', (p.P * p.t).toFixed(1)], ['Annual security spending (USD bn)', (p.P * 52560 / 1000).toFixed(1)]],
      tip: (p, x) => { const z = Math.round(x); return `z = <b>${z}</b><br>exact ${exact(p.q, z).toFixed(4)}, Nakamoto ${naka(p.q, z).toFixed(4)}`; }
    });
  }


  /* @@X-1-3@@ */
  /* X.1.3  Tokenomics */
  {
    const path = (p, tokens) => { const G = 1 + p.kap * (p.A - 1), out = [[0, 0.06]]; let n = 0.06; for (let t = 1; t <= 300; t++) { let x = (tokens && n > p.kap * p.h * 1.0001) ? n * (n * G - p.kap * p.h) / (n - p.kap * p.h) : n * G; x = Math.min(x, n + p.kap * (1 - n)); n = Math.min(x, 1); out.push([t, n]); } return out; };
    const t50 = a => { const i = a.findIndex(q => q[1] >= 0.5); return i < 0 ? '> 300' : String(i); };
    W['tokenomics'] = W.__line({
      title: 'Platform adoption with and without tokens', prefix: 'tokenomics',
      sub: 'Share of potential users participating over time; network benefit A·N, adjustment speed κ, and with tokens an expected appreciation equal to user growth weighted by h. Starting share 0.06.',
      legend: [['With tokens', 'var(--series1)'], ['Without tokens', 'var(--series2)']],
      sliders: [{ id: 'tokenomics-A', key: 'A', label: 'Network effect A', min: 1.05, max: 1.6, step: 0.05, value: 1.2, fmt: v => v.toFixed(2) },
                { id: 'tokenomics-kap', key: 'kap', label: 'Adjustment speed κ', min: 0.02, max: 0.3, step: 0.01, value: 0.1, fmt: v => v.toFixed(2) },
                { id: 'tokenomics-h', key: 'h', label: 'Weight on token appreciation h', min: 0, max: 0.5, step: 0.01, value: 0.3, fmt: v => v.toFixed(2) }],
      x: () => [0, 300], xl: 'Period', yl: 'Share of users participating', xf: v => v.toFixed(0), yf: v => v.toFixed(1),
      ylim: () => [0, 1.02],
      series: p => [{ pts: path(p, false), color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: path(p, true), color: 'var(--series1)', width: 2.5 }],
      marks: () => [],
      readout: p => { const a = path(p, true), b = path(p, false); return [['Periods to half adoption, with tokens', t50(a), true], ['Periods to half adoption, without tokens', t50(b)], ['First-period growth, with / without tokens', pct(a[1][1] / a[0][1] - 1, 1) + ' / ' + pct(b[1][1] / b[0][1] - 1, 1)]]; },
      tip: (p, x) => { const t = Math.round(x); return `period <b>${t}</b><br>with ${path(p, true)[t][1].toFixed(3)}, without ${path(p, false)[t][1].toFixed(3)}`; }
    });
  }


  /* @@X-1-4@@ */
  /* X.1.4  Cryptocurrency returns */
  {
    const mom = (p, rho) => { const vg = p.su * p.su / (1 - rho * rho), num = p.eta * p.eta * vg; return { phi: num * rho / (num + p.se * p.se), share: num / (num + p.se * p.se) }; };
    W['crypto-momentum'] = W.__line({
      title: 'Momentum from persistent adoption in cryptocurrency returns', prefix: 'crypto-momentum',
      sub: 'Weekly returns r = μ + ηg + ε load on adoption growth g, an AR(1) with persistence ρ and innovation volatility 1.2%; the panel shows the implied autocorrelation of weekly returns.',
      legend: [['Autocorrelation of weekly returns', 'var(--series1)']],
      sliders: [{ id: 'crypto-momentum-eta', key: 'eta', label: 'Elasticity of value to users η', min: 0.5, max: 3, step: 0.1, value: 2, fmt: v => v.toFixed(1) },
                { id: 'crypto-momentum-se', key: 'se', label: 'Other weekly news volatility', min: 0.02, max: 0.2, step: 0.01, value: 0.1, fmt: v => pct(v, 0) },
                { id: 'crypto-momentum-rho', key: 'rho', label: 'Persistence of adoption growth ρ', min: 0, max: 0.95, step: 0.05, value: 0.6, fmt: v => v.toFixed(2) }],
      x: () => [0, 0.95], xl: 'Persistence of adoption growth ρ', yl: 'Return autocorrelation', xf: v => v.toFixed(1), yf: v => v.toFixed(2),
      ylim: (p, ys) => [0, Math.max(0.02, ...ys) * 1.1],
      series: p => { const a = []; for (let i = 0; i <= 95; i++) { const r = 0.95 * i / 95; a.push([r, mom({ ...p, su: 0.012 }, r).phi]); } return [{ pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.rho, y: mom({ ...p, su: 0.012 }, p.rho).phi, color: 'var(--series1)', label: 'selected ρ' }],
      readout: p => { const m = mom({ ...p, su: 0.012 }, p.rho); return [['Weekly autocorrelation', m.phi.toFixed(4), true], ['Momentum Sharpe ratio (annual)', (m.phi * Math.sqrt(2 / Math.PI) * Math.sqrt(52)).toFixed(3)], ['Share of return variance from adoption', pct(m.share, 1)]]; },
      tip: (p, x) => `ρ = <b>${x.toFixed(2)}</b><br>autocorrelation ${mom({ ...p, su: 0.012 }, x).phi.toFixed(4)}`
    });
  }


  /* @@X-1-5@@ */
  /* X.1.5  Stablecoins and runs */
  {
    const th = (p, k) => Math.max(0, (1 - 1 / (2 * k) - p.rho) / (1 + p.y - p.rho));
    W['stablecoin-run'] = W.__line({
      title: 'Stablecoin arbitrage: price stability versus run risk', prefix: 'stablecoin-run',
      sub: 'Run threshold θ* (issuer fails when its buffer is below it) and run probability with Beta(10, 1) buffers, against arbitrage efficiency κ; sellers receive 1 − L/κ when a fraction L sells.',
      legend: [['Run threshold θ*', 'var(--series1)'], ['Run probability', 'var(--series2)']],
      sliders: [{ id: 'stablecoin-run-rho', key: 'rho', label: 'Recovery if the issuer fails ρ', min: 0.5, max: 0.99, step: 0.01, value: 0.9, fmt: v => v.toFixed(2) },
                { id: 'stablecoin-run-y', key: 'y', label: 'Yield passed to holders y', min: 0, max: 0.1, step: 0.005, value: 0, fmt: v => pct(v, 1) },
                { id: 'stablecoin-run-k', key: 'k', label: 'Arbitrage efficiency κ', min: 1, max: 60, step: 1, value: 10, fmt: v => v.toFixed(0) }],
      x: () => [1, 60], xl: 'Arbitrage efficiency κ', yl: 'Threshold / probability', xf: v => v.toFixed(0), yf: v => v.toFixed(1),
      ylim: () => [0, 1.02],
      series: p => { const a = [], b = []; for (let k = 1; k <= 60; k += 0.5) { const t = th(p, k); a.push([k, t]); b.push([k, Math.pow(t, 10)]); } return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.k, y: th(p, p.k), color: 'var(--series1)', label: 'selected κ' }],
      readout: p => { const t = th(p, p.k); return [['Run threshold θ*', t.toFixed(3), true], ['Run probability (Beta(10, 1) buffers)', pct(Math.pow(t, 10), 2)], ['Normal-time price deviation (5% flow)', (5 / p.k).toFixed(2) + ' cents']]; },
      tip: (p, x) => `κ = <b>${x.toFixed(0)}</b><br>θ* ${th(p, x).toFixed(3)}, deviation ${(5 / x).toFixed(2)} cents`
    });
  }


  /* @@X-1-6@@ */
  /* X.1.6  CBDC */
  {
    const out = (p, rc) => { const rs = Math.max(0, (p.rL - p.d0 / p.d1) / 2); if (rc > p.rL) return { r: rc, D: 0, prof: 0, cs: p.d1 * rc * rc / 2 + p.d0 * rc, drained: true }; const r = Math.max(rs, rc), D = p.d0 + p.d1 * r; return { r, D, prof: (p.rL - r) * D, cs: p.d1 * r * r / 2 + p.d0 * r, drained: false }; };
    W['cbdc'] = W.__line({
      title: 'Interest-bearing digital currency and a monopoly bank', prefix: 'cbdc',
      sub: 'Deposit supply D(r) = d₀ + d₁r (billions); the bank earns r_L on its assets and lends all deposits; the digital currency rate is a floor on the deposit rate. Bank profit and depositor surplus in billions.',
      legend: [['Bank profit', 'var(--series1)'], ['Depositor surplus', 'var(--series2)'], ['Total surplus', 'var(--series3)']],
      sliders: [{ id: 'cbdc-rL', key: 'rL', label: 'Return on bank assets r_L', min: 0.01, max: 0.08, step: 0.005, value: 0.04, fmt: v => pct(v, 1) },
                { id: 'cbdc-d0', key: 'd0', label: 'Deposits at zero rate d₀ (bn)', min: 100, max: 1000, step: 50, value: 500, fmt: v => v.toFixed(0) },
                { id: 'cbdc-d1', key: 'd1', label: 'Deposit rate sensitivity d₁', min: 5000, max: 50000, step: 1000, value: 20000, fmt: v => v.toFixed(0) },
                { id: 'cbdc-rc', key: 'rc', label: 'Digital currency rate r_c', min: 0, max: 0.08, step: 0.0025, value: 0.02, fmt: v => pct(v, 2) }],
      x: p => [0, p.rL], xl: 'Digital currency rate', yl: 'Billions', xf: v => pct(v, 1), yf: v => v.toFixed(0),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.1],
      series: p => { const a = [], b = [], c = []; for (let i = 0; i <= 80; i++) { const rc = p.rL * i / 80, o = out(p, rc); a.push([rc, o.prof]); b.push([rc, o.cs]); c.push([rc, o.prof + o.cs]); } return [{ pts: c, color: 'var(--series3)', width: 1.5, dash: '5 4' }, { pts: b, color: 'var(--series2)', width: 2 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const o = out(p, Math.min(p.rc, p.rL)); return [{ x: Math.min(p.rc, p.rL), y: o.prof, color: 'var(--series1)', label: 'selected r_c' }]; },
      readout: p => { const o = out(p, p.rc), o0 = out(p, 0); return [['Deposit rate', o.drained ? 'deposits drained' : pct(o.r, 2), true], ['Deposits = lending (bn)', o.D.toFixed(0)], ['Change in total surplus vs no CBDC (bn)', o.drained ? '–' : (o.prof + o.cs - o0.prof - o0.cs).toFixed(1)]]; },
      tip: (p, x) => { const o = out(p, x); return `r_c = <b>${pct(x, 2)}</b><br>deposits ${o.D.toFixed(0)}, profit ${o.prof.toFixed(1)}`; }
    });
  }


  /* @@X-2-1@@ */
  /* X.2.1  Automated market makers */
  {
    const Lstar = (p, s) => p.fee * p.N / (s * s / 8 + p.r);
    W['amm'] = W.__line({
      title: 'Liquidity supply on an automated market maker', prefix: 'amm',
      sub: 'Equilibrium size of a constant-product pool when liquidity providers earn fees from uninformed volume and lose σ²/8 of pool value a year to arbitrage, against token volatility.',
      legend: [['Equilibrium pool size', 'var(--series1)']],
      sliders: [{ id: 'amm-fee', key: 'fee', label: 'Fee rate φ', min: 0.0005, max: 0.01, step: 0.0005, value: 0.003, fmt: v => pct(v, 2) },
                { id: 'amm-N', key: 'N', label: 'Uninformed volume (USD bn a year)', min: 0.5, max: 20, step: 0.5, value: 5, fmt: v => v.toFixed(1) },
                { id: 'amm-r', key: 'r', label: 'Opportunity cost r', min: 0, max: 0.1, step: 0.005, value: 0.04, fmt: v => pct(v, 1) },
                { id: 'amm-s', key: 's', label: 'Token volatility σ', min: 0.1, max: 1.5, step: 0.05, value: 0.8, fmt: v => pct(v, 0) }],
      x: () => [0.1, 1.5], xl: 'Annual volatility of the token', yl: 'Pool size (USD m)', xf: v => pct(v, 0), yf: v => v.toFixed(0),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.08],
      series: p => { const a = []; for (let i = 0; i <= 70; i++) { const s = 0.1 + 1.4 * i / 70; a.push([s, Lstar({ ...p, N: p.N * 1e9 }, s) / 1e6]); } return [{ pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.s, y: Lstar({ ...p, N: p.N * 1e9 }, p.s) / 1e6, color: 'var(--series1)', label: 'selected σ' }],
      readout: p => { const L = Lstar({ ...p, N: p.N * 1e9 }, p.s); return [['Equilibrium pool size (USD m)', (L / 1e6).toFixed(1), true], ['Annual loss-versus-rebalancing', pct(p.s * p.s / 8, 2)], ['Fee yield at equilibrium', pct(p.fee * p.N * 1e9 / L, 2)], ['Price impact of selling 1% of the pool', pct(1 - 1 / 1.01 + p.fee, 2)]]; },
      tip: (p, x) => `σ = <b>${pct(x, 0)}</b><br>pool size ${(Lstar({ ...p, N: p.N * 1e9 }, x) / 1e6).toFixed(1)} m`
    });
  }


  /* @@X-2-2@@ */
  /* X.2.2  MEV sandwich */
  {
    const fee = 0.003;
    const buy = (x, y, usd) => { const dy = usd * (1 - fee), out = x - x * y / (y + dy); return [out, x - out, y + usd]; };
    const sell = (x, y, tok) => { const dx = tok * (1 - fee), out = y - x * y / (x + dx); return [out, x + tok, y - out]; };
    const calc = (p, slip) => { const x0 = 1000, y0 = p.depth * 1e6, v = p.v * 1000, out0 = buy(x0, y0, v)[0], mo = (1 - slip) * out0;
      const vout = a => { const [t, x1, y1] = buy(x0, y0, a); return buy(x1, y1, v)[0]; };
      const prof = a => { const [t, x1, y1] = buy(x0, y0, a), [o, x2, y2] = buy(x1, y1, v); return sell(x2, y2, t)[0] - a; };
      let lo = 0, hi = 50 * y0; if (vout(hi) >= mo) lo = hi; else for (let k = 0; k < 80; k++) { const m = 0.5 * (lo + hi); if (vout(m) >= mo) lo = m; else hi = m; }
      const a = lo, pr = Math.max(0, prof(a)), loss = (out0 - vout(a)) * y0 / x0; return { a, pr, loss }; };
    const Phi = W.__normal.Phi, phi = W.__normal.phi;
    const ordStat = (k, n) => { let lf = 0; for (let j = 2; j <= n; j++) lf += Math.log(j); let c1 = 0; for (let j = 2; j <= k - 1; j++) c1 += Math.log(j); let c2 = 0; for (let j = 2; j <= n - k; j++) c2 += Math.log(j); const C = Math.exp(lf - c1 - c2); let s = 0; const h = 0.01; for (let z = -8; z <= 8; z += h) { const F = Phi(z); s += z * C * Math.pow(F, k - 1) * Math.pow(1 - F, n - k) * phi(z) * h; } return s; };
    const share = n => n <= 1 ? 0 : (1 + 0.1 * ordStat(n - 1, n)) / (1 + 0.1 * ordStat(n, n));
    W['mev-sandwich'] = W.__line({
      title: 'Sandwich attacks on an automated market maker', prefix: 'mev-sandwich',
      sub: 'Attacker profit from front-running and back-running a victim’s purchase, against the victim’s slippage tolerance; constant-product pool with 1,000 tokens, 0.3% fee.',
      legend: [['Attacker profit', 'var(--series1)'], ['Victim loss', 'var(--series2)']],
      sliders: [{ id: 'mev-sandwich-v', key: 'v', label: 'Victim purchase (USD thousands)', min: 5, max: 200, step: 5, value: 50, fmt: v => v.toFixed(0) },
                { id: 'mev-sandwich-depth', key: 'depth', label: 'Pool dollar reserves (USD m)', min: 0.5, max: 20, step: 0.5, value: 2, fmt: v => v.toFixed(1) },
                { id: 'mev-sandwich-s', key: 's', label: 'Slippage tolerance', min: 0.001, max: 0.03, step: 0.001, value: 0.01, fmt: v => pct(v, 1) },
                { id: 'mev-sandwich-n', key: 'n', label: 'Competing searchers', min: 1, max: 10, step: 1, value: 5, fmt: v => v.toFixed(0) }],
      x: () => [0.001, 0.03], xl: 'Slippage tolerance', yl: 'USD', xf: v => pct(v, 1), yf: v => v.toFixed(0),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.08],
      series: p => { const a = [], b = []; for (let i = 0; i <= 58; i++) { const s = 0.001 + 0.029 * i / 58, c = calc(p, s); a.push([s, c.pr]); b.push([s, c.loss]); } return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.s, y: calc(p, p.s).pr, color: 'var(--series1)', label: 'selected' }],
      readout: p => { const c = calc(p, p.s); return [['Optimal front-run (USD)', c.a.toFixed(0)], ['Attacker profit (USD)', c.pr.toFixed(1), true], ['Victim loss (USD)', c.loss.toFixed(1)], ['Share paid to block producer', pct(share(p.n), 0)]]; },
      tip: (p, x) => { const c = calc(p, x); return `tolerance <b>${pct(x, 1)}</b><br>profit ${c.pr.toFixed(0)}, loss ${c.loss.toFixed(0)}`; }
    });
  }


  /* @@X-2-3@@ */
  /* X.2.3  Censorship */
  {
    const Phi = W.__normal.Phi;
    const share = f => 1 - Phi(Math.log(f / 0.05) / 1.0);
    W['censorship'] = W.__line({
      title: 'Censorship as delay: inclusion time and the censoring share', prefix: 'censorship',
      sub: 'Expected wait until a transaction is included when each 12-second slot’s producer censors with probability c; with an inclusion-list committee of m validators the transaction is excluded only if all censor.',
      legend: [['Without inclusion lists', 'var(--series1)'], ['With committee of m', 'var(--series2)']],
      sliders: [{ id: 'censorship-c', key: 'c', label: 'Censoring share c', min: 0, max: 0.95, step: 0.01, value: 0.59, fmt: v => pct(v, 0) },
                { id: 'censorship-m', key: 'm', label: 'Inclusion-list committee size m', min: 1, max: 32, step: 1, value: 16, fmt: v => v.toFixed(0) },
                { id: 'censorship-f', key: 'f', label: 'Fee offered (ETH)', min: 0.005, max: 0.5, step: 0.005, value: 0.05, fmt: v => v.toFixed(3) }],
      x: () => [0, 0.95], xl: 'Censoring share', yl: 'Expected delay (seconds)', xf: v => pct(v, 0), yf: v => v.toFixed(0),
      ylim: () => [0, 250],
      series: p => { const a = [], b = []; for (let i = 0; i <= 95; i++) { const c = 0.95 * i / 95; a.push([c, 12 / (1 - c)]); b.push([c, 12 / (1 - Math.pow(c, p.m))]); } return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.c, y: 12 / (1 - p.c), color: 'var(--series1)', label: 'selected c' }],
      readout: p => { const cf = share(p.f); return [['Expected delay', (12 / (1 - p.c)).toFixed(1) + ' s', true], ['Probability of waiting over a minute', pct(Math.pow(p.c, 5), 1)], ['With inclusion lists', (12 / (1 - Math.pow(p.c, p.m))).toFixed(1) + ' s'], ['Censoring share at the chosen fee', pct(cf, 1)], ['Delay at the chosen fee', (12 / (1 - cf)).toFixed(1) + ' s']]; },
      tip: (p, x) => `c = <b>${pct(x, 0)}</b><br>delay ${(12 / (1 - x)).toFixed(1)} s`
    });
  }


  /* @@X-2-4@@ */
  /* X.2.4  DeFi lending: liquidation cascades */
  {
    const Phi = W.__normal.Phi;
    const ppf = q => { let lo = -10, hi = 10; for (let it = 0; it < 80; it++) { const m = (lo + hi) / 2; if (Phi(m) < q) lo = m; else hi = m; } return (lo + hi) / 2; };
    const LT = 0.83, p0 = 3000, Ctot = 1e6, sd = 0.25, Hmin = 1.05, J = 400;
    const grids = {};
    const grid = m => { const key = m.toFixed(2); if (grids[key]) return grids[key];
      const ulo = Phi((Math.log(Hmin) - Math.log(m)) / sd), H = [];
      for (let j = 0; j < J; j++) H.push(Math.exp(Math.log(m) + sd * ppf(ulo + (1 - ulo) * (j + 0.5) / J)));
      return (grids[key] = H); };
    const cascade = (shock, m, depth, beta) => {
      const H = grid(m), c = Ctot / J, p1 = p0 * (1 - shock), x1 = depth * Math.sqrt(p0 / p1);
      let p = p1;
      const Qof = q => { let Q = 0; for (let j = 0; j < J; j++) if (q <= p0 / H[j]) Q += Math.min(c, LT * p0 * c / H[j] * (1 + beta) / q); return Q; };
      for (let it = 0; it < 5000; it++) { const pn = p1 * Math.pow(x1 / (x1 + Qof(p)), 2); if (Math.abs(pn - p) < 1e-10) { p = pn; break; } p = pn; }
      let n = 0, bad = 0;
      for (let j = 0; j < J; j++) if (p <= p0 / H[j]) { n++; bad += Math.max(LT * p0 * c / H[j] - c * p / (1 + beta), 0); }
      return { fall: 1 - p / p0, share: n / J, bad };
    };
    const memo = {};
    const curve = p => { const key = [p.d, p.m, p.b].join('|'); if (memo[key]) return memo[key];
      const pts = []; for (let i = 0; i <= 40; i++) { const s = 0.4 * i / 40; pts.push([s, cascade(s, p.m, p.d * 1e6, p.b).fall]); } return (memo[key] = pts); };
    W['defi-cascade'] = W.__line({
      title: 'Liquidation cascades: how forced sales amplify a price shock', prefix: 'defi-cascade',
      sub: 'Positions backed by 1 million ETH are liquidated when their health factor falls below one, and liquidators sell the seized collateral into a constant-product pool; the curve is the price fall at the largest fixed point of the cascade.',
      legend: [['Final price fall', 'var(--series1)'], ['No amplification', 'var(--series3)']],
      sliders: [{ id: 'defi-cascade-s', key: 's', label: 'Initial price shock', min: 0, max: 0.4, step: 0.01, value: 0.2, fmt: v => pct(v, 0) },
                { id: 'defi-cascade-d', key: 'd', label: 'Pool depth (million ETH)', min: 1, max: 15, step: 0.5, value: 5, fmt: v => v.toFixed(1) },
                { id: 'defi-cascade-m', key: 'm', label: 'Median health factor', min: 1.2, max: 2.5, step: 0.05, value: 1.5, fmt: v => v.toFixed(2) },
                { id: 'defi-cascade-b', key: 'b', label: 'Liquidation bonus β', min: 0, max: 0.15, step: 0.01, value: 0.05, fmt: v => pct(v, 0) }],
      x: () => [0, 0.4], xl: 'Initial price shock', yl: 'Final price fall', xf: v => pct(v, 0), yf: v => pct(v, 0),
      ylim: () => [0, 1],
      series: p => [{ pts: [[0, 0], [0.4, 0.4]], color: 'var(--series3)', width: 1.5, dash: '5 4' }, { pts: curve(p), color: 'var(--series1)', width: 2.5 }],
      marks: p => { const r = cascade(p.s, p.m, p.d * 1e6, p.b); return [{ x: p.s, y: r.fall, color: 'var(--series1)', label: 'chosen shock' }]; },
      readout: p => { const r = cascade(p.s, p.m, p.d * 1e6, p.b); return [['Final price fall', pct(r.fall, 1), true], ['Amplification', p.s > 0 ? (r.fall / p.s).toFixed(2) + '×' : '–'], ['Positions liquidated', pct(r.share, 1)], ['Bad debt', 'USD ' + (r.bad / 1e6).toFixed(1) + ' million']]; },
      tip: (p, x) => { const r = cascade(x, p.m, p.d * 1e6, p.b); return `shock <b>${pct(x, 0)}</b><br>final fall ${pct(r.fall, 1)}`; }
    });
  }

  /* @@X-3-1@@ */
  /* X.3.1  Sustainable investing: ESG-efficient frontier */
  {
    const N = 100, s1b = 100.07486911074884, sbb = 104.67212994232787, s1g = 15.194134183695864, sbg = 16.387860938696203, sgg = 105.68400079502686, sf = 0.14879634426082333;
    const se2 = 0.09, sm2 = 0.0256, a = 0.06 / 0.0256;
    const quad = kc => {   // x'Sigma^{-1}y for x, y in {1, g} by the Woodbury identity, Sigma = se2 I + U U', U = [sf beta, kc g]
      const ip = { '11': N, '1g': s1g, 'gg': sgg }, Ux = { '1': [sf * s1b, kc * s1g], 'g': [sf * sbg, kc * sgg] };
      const M = [[se2 + sf * sf * sbb, sf * kc * sbg], [sf * kc * sbg, se2 + kc * kc * sgg]], det = M[0][0] * M[1][1] - M[0][1] * M[1][0];
      const Mi = [[M[1][1] / det, -M[0][1] / det], [-M[1][0] / det, M[0][0] / det]];
      const q = (x, y) => { const u = Ux[x], v = Ux[y]; const c = u[0] * (Mi[0][0] * v[0] + Mi[0][1] * v[1]) + u[1] * (Mi[1][0] * v[0] + Mi[1][1] * v[1]); return (ip[x < y ? x + y : y + x] - c) / se2; };
      return { q11: q('1', '1'), q1g: q('1', 'g'), qgg: q('g', 'g') };
    };
    const model = p => {
      const Q = quad(p.k), db = p.pi * p.dg;
      const qmm = a * a * sm2 + db * db * Q.qgg, q1m = a - db * Q.q1g, qgm = -db * Q.qgg;
      const fr = s => { const hm = qgm - s * q1m, hh = Q.qgg - 2 * s * Q.q1g + s * s * Q.q11; return Math.sqrt(Math.max(qmm - hm * hm / hh, 0)); };
      const c = (p.dg - db) / a, sG = c * Q.qgg / (1 + c * Q.q1g), mG = a * sm2 - c * db * Q.qgg, vG = sm2 + c * c * Q.qgg;
      return { db, fr, sT: qgm / q1m, srT: Math.sqrt(qmm), sG, srG: mG / Math.sqrt(vG), short: c * db * Q.qgg };
    };
    W['esg-frontier'] = W.__line({
      title: 'The ESG-efficient frontier when some investors prefer green stocks', prefix: 'esg-frontier',
      sub: 'Highest Sharpe ratio among portfolios of 100 stocks with a given average ESG score, when ESG investors with taste d hold a share of wealth and expected returns satisfy the ESG-adjusted CAPM.',
      legend: [['ESG-efficient frontier', 'var(--series1)']],
      sliders: [{ id: 'esg-frontier-pi', key: 'pi', label: 'Wealth share of ESG investors', min: 0, max: 1, step: 0.05, value: 0.4, fmt: v => pct(v, 0) },
                { id: 'esg-frontier-dg', key: 'dg', label: 'ESG investors’ taste d (per unit score)', min: 0, max: 0.03, step: 0.0005, value: 0.0125, fmt: v => (100 * v).toFixed(2) + '%' },
                { id: 'esg-frontier-k', key: 'k', label: 'Climate-factor volatility per unit score', min: 0, max: 0.2, step: 0.01, value: 0.08, fmt: v => v.toFixed(2) }],
      x: () => [-1.5, 1.5], xl: 'Average ESG score of the portfolio', yl: 'Highest Sharpe ratio', xf: v => v.toFixed(1), yf: v => v.toFixed(3),
      ylim: (p, ys) => { const lo = Math.min(...ys), hi = Math.max(...ys); return [Math.max(0, lo - 0.02), hi + 0.02]; },
      series: p => { const m = model(p), pts = []; for (let i = 0; i <= 120; i++) { const s = -1.5 + 3 * i / 120; pts.push([s, m.fr(s)]); } return [{ pts, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const m = model(p); return [{ x: 0, y: m.fr(0), color: 'var(--series3)', label: 'market' }, { x: m.sT, y: m.srT, color: 'var(--series2)', label: 'tangency' }, { x: m.sG, y: m.srG, color: 'var(--series1)', label: 'ESG investors' }]; },
      readout: p => { const m = model(p); return [['CAPM alpha per unit of ESG score', pct(-m.db, 2), true], ['Expected spread, score +1 minus −1', pct(-2 * m.db, 2)], ['Tangency score and Sharpe ratio', m.sT.toFixed(2) + ', ' + m.srT.toFixed(3)], ['ESG investors’ score and Sharpe ratio', m.sG.toFixed(2) + ', ' + m.srG.toFixed(3)], ['ESG investors’ return shortfall', pct(m.short, 2)]]; },
      tip: (p, x) => `score <b>${x.toFixed(2)}</b><br>Sharpe ratio ${model(p).fr(x).toFixed(3)}`
    });
  }


  /* @@X-3-2@@ */
  /* X.3.2  Divestment and impact */
  {
    const a = 0.06 / 0.0256, kg = 0.04;
    const dmu = (phi, p) => phi / (1 - phi) * a * p.th * p.sd * p.sd * (1 - p.rho * p.rho);
    const need = p => { const z = p.cr * kg / (a * p.th * p.sd * p.sd * (1 - p.rho * p.rho)); return z / (1 + z); };
    W['divestment'] = W.__line({
      title: 'How much does divestment raise the cost of capital?', prefix: 'divestment',
      sub: 'Green investors holding a share of wealth refuse dirty firms; neutral investors absorb the dirty firms’ risk that cannot be hedged with clean firms. The dashed line is the rise in expected return that makes reform worthwhile.',
      legend: [['Rise in dirty firms’ expected return', 'var(--series1)'], ['Needed for reform', 'var(--series2)']],
      sliders: [{ id: 'divestment-phi', key: 'phi', label: 'Divesting share of wealth', min: 0, max: 0.6, step: 0.01, value: 0.02, fmt: v => pct(v, 0) },
                { id: 'divestment-th', key: 'th', label: 'Market share of dirty firms θ', min: 0.02, max: 0.4, step: 0.01, value: 0.1, fmt: v => pct(v, 0) },
                { id: 'divestment-rho', key: 'rho', label: 'Correlation with clean firms ρ', min: 0, max: 0.99, step: 0.01, value: 0.8, fmt: v => v.toFixed(2) },
                { id: 'divestment-sd', key: 'sd', label: 'Volatility of dirty firms', min: 0.1, max: 0.5, step: 0.01, value: 0.25, fmt: v => pct(v, 0) },
                { id: 'divestment-cr', key: 'cr', label: 'Reform cost (share of value)', min: 0.005, max: 0.1, step: 0.005, value: 0.03, fmt: v => pct(v, 1) }],
      x: () => [0, 0.6], xl: 'Divesting share of wealth', yl: 'Basis points', xf: v => pct(v, 0), yf: v => v.toFixed(0),
      ylim: (p, ys) => [0, Math.max(10, Math.min(Math.max(...ys), 3 * p.cr * kg * 1e4)) * 1.1],
      series: p => { const pts = []; for (let i = 0; i <= 120; i++) { const f = 0.6 * i / 120; pts.push([f, 1e4 * dmu(f, p)]); }
        return [{ pts, color: 'var(--series1)', width: 2.5 }, { pts: [[0, 1e4 * p.cr * kg], [0.6, 1e4 * p.cr * kg]], color: 'var(--series2)', width: 1.5, dash: '5 4' }]; },
      marks: p => { const f = need(p); const m = [{ x: p.phi, y: 1e4 * dmu(p.phi, p), color: 'var(--series1)', label: 'chosen share' }]; if (f <= 0.6) m.push({ x: f, y: 1e4 * p.cr * kg, color: 'var(--series2)', label: 'reform threshold' }); return m; },
      readout: p => { const d = dmu(p.phi, p); return [['Rise in expected return', (1e4 * d).toFixed(2) + ' bp', true], ['Fall in dirty firms’ value', pct(1 - kg / (kg + d), 2)], ['Rise needed for reform', (1e4 * p.cr * kg).toFixed(1) + ' bp'], ['Divesting share needed for reform', pct(need(p), 1)]]; },
      tip: (p, x) => `share <b>${pct(x, 0)}</b><br>${(1e4 * dmu(x, p)).toFixed(2)} bp`
    });
  }


  /* @@X-3-3@@ */
  /* X.3.3  Pricing climate risk: can a carbon premium be measured? */
  {
    const Phi = W.__normal.Phi, zz = 1.959963984540054 + 0.8416212335729143;
    W['carbon-premium'] = W.__line({
      title: 'Can a carbon premium be seen in the data?', prefix: 'carbon-premium',
      sub: 'Probability that the average brown-minus-green return over a sample is negative when the true premium is positive, with and without realized green outperformance from rising climate concern.',
      legend: [['No shift in concern', 'var(--series1)'], ['With rising concern', 'var(--series2)']],
      sliders: [{ id: 'carbon-premium-d', key: 'd', label: 'True carbon premium (a year)', min: 0, max: 0.06, step: 0.005, value: 0.02, fmt: v => pct(v, 1) },
                { id: 'carbon-premium-s', key: 's', label: 'Volatility of brown minus green', min: 0.04, max: 0.25, step: 0.01, value: 0.12, fmt: v => pct(v, 0) },
                { id: 'carbon-premium-g', key: 'g', label: 'Green outperformance from rising concern', min: -0.05, max: 0.05, step: 0.005, value: 0.025, fmt: v => pct(v, 1) },
                { id: 'carbon-premium-T', key: 'T', label: 'Sample length (years)', min: 1, max: 100, step: 1, value: 10, fmt: v => v.toFixed(0) }],
      x: () => [1, 100], xl: 'Sample length (years)', yl: 'Probability of a negative estimate', xf: v => v.toFixed(0), yf: v => pct(v, 0),
      ylim: () => [0, 1],
      series: p => { const a = [], b = []; for (let T = 1; T <= 100; T++) { const se = p.s / Math.sqrt(T); a.push([T, Phi(-p.d / se)]); b.push([T, Phi(-(p.d - p.g) / se)]); } return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const se = p.s / Math.sqrt(p.T); return [{ x: p.T, y: Phi(-p.d / se), color: 'var(--series1)', label: 'chosen sample' }]; },
      readout: p => { const se = p.s / Math.sqrt(p.T); return [['Negative estimate, no shift in concern', pct(Phi(-p.d / se), 1), true], ['Negative estimate, rising concern', pct(Phi(-(p.d - p.g) / se), 1)], ['Expected t-statistic', (p.d / se).toFixed(2)], ['Years for 80% power', p.d > 0 ? (zz * zz * p.s * p.s / (p.d * p.d)).toFixed(0) : '∞']]; },
      tip: (p, x) => `T = <b>${x.toFixed(0)}</b> years<br>${pct(Phi(-p.d / (p.s / Math.sqrt(x))), 1)} without, ${pct(Phi(-(p.d - p.g) / (p.s / Math.sqrt(x))), 1)} with rising concern`
    });
  }


  /* @@X-3-4@@ */
  /* X.3.4  Discounting over very long horizons */
  {
    const K = 21;
    const grid = p => { const r = []; for (let j = 0; j < K; j++) r.push(p.m * (1 - p.u) + 2 * p.m * p.u * j / (K - 1)); return r; };
    const DF = (r, T) => { let s = 0; for (const x of r) s += Math.exp(-x * T); return s / r.length; };
    const ce = (r, T) => -Math.log(DF(r, T)) / T;
    const fw = (r, T) => { let a = 0, b = 0; for (const x of r) { const e = Math.exp(-x * T); a += x * e; b += e; } return a / b; };
    W['long-discount'] = W.__line({
      title: 'Uncertain future discount rates make long-run rates decline', prefix: 'long-discount',
      sub: 'The future discount rate is one of 21 equally likely constant values spread around the mean; the effective (certainty-equivalent) rate averages discount factors, not rates.',
      legend: [['Certainty-equivalent spot rate', 'var(--series1)'], ['Forward rate', 'var(--series2)'], ['Mean rate', 'var(--series3)']],
      sliders: [{ id: 'long-discount-m', key: 'm', label: 'Mean discount rate', min: 0.01, max: 0.08, step: 0.0025, value: 0.04, fmt: v => pct(v, 2) },
                { id: 'long-discount-u', key: 'u', label: 'Spread of possible rates (share of mean)', min: 0, max: 1, step: 0.05, value: 0.75, fmt: v => pct(v, 0) },
                { id: 'long-discount-T', key: 'T', label: 'Horizon (years)', min: 1, max: 400, step: 1, value: 100, fmt: v => v.toFixed(0) }],
      x: () => [1, 400], xl: 'Horizon (years)', yl: 'Discount rate', xf: v => v.toFixed(0), yf: v => pct(v, 1),
      ylim: p => [0, p.m * 1.15],
      series: p => { const r = grid(p), a = [], b = []; for (let T = 1; T <= 400; T += 3) { a.push([T, ce(r, T)]); b.push([T, fw(r, T)]); }
        return [{ pts: [[1, p.m], [400, p.m]], color: 'var(--series3)', width: 1.5, dash: '5 4' }, { pts: b, color: 'var(--series2)', width: 2, dash: '2 3' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const r = grid(p); return [{ x: p.T, y: ce(r, p.T), color: 'var(--series1)', label: 'chosen horizon' }]; },
      readout: p => { const r = grid(p), pv0 = 1e6 * Math.exp(-p.m * p.T), pv1 = 1e6 * DF(r, p.T);
        return [['Certainty-equivalent rate', pct(ce(r, p.T), 2), true], ['Forward rate', pct(fw(r, p.T), 2)], ['PV of USD 1 million, mean rate', 'USD ' + Math.round(pv0).toLocaleString('en-US')], ['PV of USD 1 million, uncertain rate', 'USD ' + Math.round(pv1).toLocaleString('en-US')], ['Ratio', (pv1 / pv0).toFixed(1) + '×']]; },
      tip: (p, x) => { const r = grid(p); return `T = <b>${x.toFixed(0)}</b><br>spot ${pct(ce(r, x), 2)}, forward ${pct(fw(r, x), 2)}`; }
    });
  }

  /* @@X-4-1@@ */
  /* X.4.1  Market value of patents */
  {
    const Phi = W.__normal.Phi, phi = W.__normal.phi;
    const filt = (R, d, se) => { const x = Math.sqrt(d) * R / se; return d * R + Math.sqrt(d) * se * phi(x) / Math.max(Phi(x), 1e-300); };
    W['patent-value'] = W.__line({
      title: 'Filtering a patent’s value from the grant-day return', prefix: 'patent-value',
      sub: 'The grant-day return R mixes the patent return v ≥ 0 with unrelated news; the filtered value E[v | R] shrinks R toward the average patent return according to the signal share δ.',
      legend: [['Filtered patent return E[v | R]', 'var(--series1)'], ['Grant-day return R', 'var(--series3)']],
      sliders: [{ id: 'patent-value-d', key: 'd', label: 'Signal share δ', min: 0.005, max: 0.9, step: 0.0005, value: 0.0145, fmt: v => v.toFixed(4) },
                { id: 'patent-value-se', key: 'se', label: 'Noise volatility (3 days)', min: 0.02, max: 0.12, step: 0.005, value: 0.06, fmt: v => pct(v, 1) },
                { id: 'patent-value-R', key: 'R', label: 'Grant-day return R', min: -0.15, max: 0.15, step: 0.005, value: 0.05, fmt: v => pct(v, 1) },
                { id: 'patent-value-M', key: 'M', label: 'Market value (USD billion)', min: 0.1, max: 100, step: 0.1, value: 5, fmt: v => v.toFixed(1) },
                { id: 'patent-value-N', key: 'N', label: 'Patents granted together', min: 1, max: 20, step: 1, value: 2, fmt: v => v.toFixed(0) }],
      x: () => [-0.15, 0.15], xl: 'Grant-day return R', yl: 'Return', xf: v => pct(v, 0), yf: v => pct(v, 1),
      ylim: (p, ys) => [Math.min(-0.02, ...ys.filter(Number.isFinite)) , Math.max(...ys.filter(Number.isFinite)) * 1.05],
      series: p => { const a = []; for (let i = 0; i <= 150; i++) { const R = -0.15 + 0.3 * i / 150; a.push([R, filt(R, p.d, p.se)]); }
        return [{ pts: [[-0.02, -0.02], [0.15, 0.15]], color: 'var(--series3)', width: 1.5, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.R, y: filt(p.R, p.d, p.se), color: 'var(--series1)', label: 'chosen return' }],
      readout: p => { const sv = p.se * Math.sqrt(p.d / (1 - p.d)), f = filt(p.R, p.d, p.se), xi = f * p.M * 1e3 / (p.N * 0.44);
        return [['Filtered patent return', pct(f, 3), true], ['Average patent return', pct(sv * Math.sqrt(2 / Math.PI), 3)], ['Value per patent, before anticipation', 'USD ' + (f * p.M * 1e3 / p.N).toFixed(1) + ' million'], ['Value per patent, ÷ (1 − 0.56)', 'USD ' + xi.toFixed(1) + ' million']]; },
      tip: (p, x) => `R = <b>${pct(x, 1)}</b><br>E[v | R] = ${pct(filt(x, p.d, p.se), 3)}`
    });
  }


  /* @@X-4-2@@ */
  /* X.4.2  Intangible capital and total q */
  {
    const ppf = q => { let lo = -10, hi = 10; for (let it = 0; it < 70; it++) { const m = (lo + hi) / 2; if (W.__normal.Phi(m) < q) lo = m; else hi = m; } return (lo + hi) / 2; };
    const K = 200, Z = []; for (let j = 0; j < K; j++) Z.push(ppf((j + 0.5) / K));
    const varStd = p => { let s = 0, s2 = 0; for (const z of Z) { const e = Math.log(1 + p.mk * Math.exp(p.sk * z)); s += e; s2 += e * e; } return s2 / K - (s / K) ** 2 + p.su * p.su; };
    const varTot = (p, w) => { let s = 0, s2 = 0; for (const z of Z) { const k = p.mk * Math.exp(p.sk * z), a = Math.log(1 + k); for (const x of Z) { const e = a - Math.log(1 + k * Math.exp(w * x)); s += e; s2 += e * e; } } const n = K * K; return s2 / n - (s / n) ** 2 + p.su * p.su; };
    const memo = {};
    const curve = p => { const key = [p.sk, p.mk, p.su, p.sq].join('|'); if (memo[key]) return memo[key];
      const pts = []; for (let i = 0; i <= 30; i++) { const w = 1.5 * i / 30; pts.push([w, p.sq * p.sq / (p.sq * p.sq + varTot(p, w))]); } return (memo[key] = pts); };
    const r0 = p => { const b2 = 0.01 * p.sq * p.sq; return b2 / (b2 + 0.0036); };
    const breakEven = p => { const vs = varStd(p); if (varTot(p, 3) < vs) return Infinity; let lo = 0, hi = 3; for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2; if (varTot(p, m) < vs) lo = m; else hi = m; } return (lo + hi) / 2; };
    W['total-q'] = W.__line({
      title: 'Total q versus standard q: how intangible measurement shapes the investment-q fit', prefix: 'total-q',
      sub: 'Fit of physical investment on a q proxy relative to the fit with true q. Standard q divides value by physical capital; total q adds capitalized intangibles measured with multiplicative error.',
      legend: [['Total q', 'var(--series1)'], ['Standard q', 'var(--series2)']],
      sliders: [{ id: 'total-q-w', key: 'w', label: 'Capitalization error (log sd)', min: 0, max: 1.5, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'total-q-sk', key: 'sk', label: 'Dispersion of intangible intensity (log sd)', min: 0.1, max: 1.5, step: 0.05, value: 0.8, fmt: v => v.toFixed(2) },
                { id: 'total-q-mk', key: 'mk', label: 'Median intangible intensity K_I/K_P', min: 0.1, max: 2, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'total-q-su', key: 'su', label: 'Valuation noise', min: 0, max: 0.5, step: 0.01, value: 0.2, fmt: v => v.toFixed(2) },
                { id: 'total-q-sq', key: 'sq', label: 'Dispersion of true log q', min: 0.1, max: 0.8, step: 0.01, value: 0.4, fmt: v => v.toFixed(2) }],
      x: () => [0, 1.5], xl: 'Capitalization error (log sd)', yl: 'Fit relative to true q', xf: v => v.toFixed(1), yf: v => pct(v, 0),
      ylim: () => [0, 1],
      series: p => { const s = p.sq * p.sq / (p.sq * p.sq + varStd(p)); return [{ pts: [[0, s], [1.5, s]], color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: curve(p), color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.w, y: p.sq * p.sq / (p.sq * p.sq + varTot(p, p.w)), color: 'var(--series1)', label: 'chosen error' }],
      readout: p => { const R0 = r0(p), lt = p.sq * p.sq / (p.sq * p.sq + varTot(p, p.w)), ls = p.sq * p.sq / (p.sq * p.sq + varStd(p)), be = breakEven(p);
        return [['R² with total q', pct(R0 * lt, 1), true], ['R² with standard q', pct(R0 * ls, 1)], ['R² with true q', pct(R0, 1)], ['Error at which total q stops winning', Number.isFinite(be) ? be.toFixed(2) : '> 3']]; },
      tip: (p, x) => `error sd <b>${x.toFixed(2)}</b><br>relative fit ${pct(p.sq * p.sq / (p.sq * p.sq + varTot(p, x)), 1)}`
    });
  }


  /* @@X-4-3@@ */
  /* X.4.3  AI exposure: mean versus concentration of task exposure */
  {
    W['ai-tasks'] = W.__line({
      title: 'AI exposure and the value of a worker’s effort', prefix: 'ai-tasks',
      sub: 'A worker reallocates effort across tasks; AI displaces a share of each task’s value. Even exposure: every task equally exposed. Concentrated exposure: a share of tasks fully exposed, the rest untouched.',
      legend: [['Concentrated exposure', 'var(--series1)'], ['Even exposure', 'var(--series2)']],
      sliders: [{ id: 'ai-tasks-r', key: 'r', label: 'Reallocation parameter r = 1/(1 − α)', min: 1, max: 10, step: 0.25, value: 2, fmt: v => v.toFixed(2) },
                { id: 'ai-tasks-k', key: 'k', label: 'Labor-demand elasticity', min: 0.5, max: 3, step: 0.1, value: 1, fmt: v => v.toFixed(1) },
                { id: 'ai-tasks-e', key: 'e', label: 'Mean exposure', min: 0, max: 0.95, step: 0.05, value: 0.3, fmt: v => pct(v, 0) }],
      x: () => [0, 1], xl: 'Mean exposure of the worker’s tasks', yl: 'Worker value relative to no AI', xf: v => pct(v, 0), yf: v => pct(v, 0),
      ylim: () => [0, 1],
      series: p => { const a = [], b = []; for (let i = 0; i <= 100; i++) { const e = i / 100; a.push([e, Math.pow(1 - e, 1 / p.r)]); b.push([e, 1 - e]); } return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.e, y: Math.pow(1 - p.e, 1 / p.r), color: 'var(--series1)', label: 'concentrated' }, { x: p.e, y: 1 - p.e, color: 'var(--series2)', label: 'even' }],
      readout: p => { const c = Math.pow(1 - p.e, 1 / p.r), u = 1 - p.e; return [['Worker value, concentrated', pct(c, 1), true], ['Worker value, even', pct(u, 1)], ['Labor demand change, concentrated', pct(Math.pow(c, p.k) - 1, 1)], ['Labor demand change, even', pct(Math.pow(u, p.k) - 1, 1)]]; },
      tip: (p, x) => `mean exposure <b>${pct(x, 0)}</b><br>concentrated ${pct(Math.pow(1 - x, 1 / p.r), 1)}, even ${pct(1 - x, 1)}`
    });
  }


  /* @@X-4-4@@ */
  /* X.4.4  Algorithmic collusion among informed speculators */
  {
    const sv = 1, su = 2, zz = 1.959963984540054 + 0.8416212335729143;
    const comp = N => ({ lam: Math.sqrt(N) * sv / ((N + 1) * su), prof: Math.sqrt(N) * su * sv / (N + 1), res: sv * sv / (N + 1) });
    const dstar = N => { const pc = su * sv / (2 * N), pd = (N + 1) * (N + 1) * su * sv / (8 * N * N), pn = comp(N).prof / N; return (pd - pc) / (pd - pn); };
    W['ai-collusion'] = W.__line({
      title: 'Competition versus tacit collusion among informed speculators', prefix: 'ai-collusion',
      sub: 'N speculators share the same information in a Kyle market (σ_v = 1, σ_u = 2). Collusion restrains trading to the monopoly level; competition pushes more information into prices.',
      legend: [['Profit, competition', 'var(--series1)'], ['Profit, collusion', 'var(--series2)'], ['Remaining variance, competition', 'var(--series3)']],
      sliders: [{ id: 'ai-collusion-N', key: 'N', label: 'Number of speculators N', min: 1, max: 20, step: 1, value: 5, fmt: v => v.toFixed(0) }],
      x: () => [1, 20], xl: 'Number of speculators', yl: 'Profit or variance', xf: v => v.toFixed(0), yf: v => v.toFixed(2),
      ylim: () => [0, 1.05],
      series: p => { const a = [], c = []; for (let N = 1; N <= 20; N++) { a.push([N, comp(N).prof]); c.push([N, comp(N).res]); }
        return [{ pts: [[1, 1], [20, 1]], color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: c, color: 'var(--series3)', width: 2, dash: '2 3' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.N, y: comp(p.N).prof, color: 'var(--series1)', label: 'chosen N' }],
      readout: p => { const c = comp(p.N), T = p.N > 1 ? Math.pow(zz * 2 * p.N / (p.N - 1), 2) : NaN;
        return [['Total profit: competition vs collusion', c.prof.toFixed(3) + ' vs 1.000', true], ['Price impact: competition vs collusion', c.lam.toFixed(3) + ' vs 0.250'], ['Remaining variance: competition vs collusion', c.res.toFixed(3) + ' vs 0.500'], ['Critical discount factor', p.N > 1 ? dstar(p.N).toFixed(3) : '–'], ['Rounds to detect a deviator', p.N > 1 ? T.toFixed(0) : '–']]; },
      tip: (p, x) => { const c = comp(Math.round(x)); return `N = <b>${Math.round(x)}</b><br>profit ${c.prof.toFixed(3)}, variance ${c.res.toFixed(3)}`; }
    });
  }


  /* @@X-5-1@@ */
  /* X.5.1  The listing gap: thresholds, new listings and delistings */
  {
    const b0 = 1.2;
    const P = (b, p) => { const nu = p.mu - p.sig * p.sig / 2, root = Math.sqrt(nu * nu + 2 * p.kap * p.sig * p.sig); return { pr: Math.exp(-b * (root - nu) / (p.sig * p.sig)), age: b / root }; };
    const base = { mu: 0.12, sig: 0.4, kap: 0.05 };
    const E = 8000 * 0.04 / P(b0, base).pr;
    W['listing-gap'] = W.__line({
      title: 'Why the number of listed firms fell: higher listing thresholds and more delistings', prefix: 'listing-gap',
      sub: 'Startups list when their value first reaches the threshold F/s; listed firms delist at hazard h. Entry is calibrated to 8,000 listed firms with the initial threshold and h = 4%.',
      legend: [['Listed firms at the chosen delisting rate', 'var(--series1)'], ['Listed firms at a 4% delisting rate', 'var(--series2)']],
      sliders: [{ id: 'listing-gap-m', key: 'm', label: 'Listing threshold (multiple of initial)', min: 0.5, max: 4, step: 0.05, value: 2, fmt: v => v.toFixed(2) + '×' },
                { id: 'listing-gap-h', key: 'h', label: 'Delisting hazard h', min: 0.01, max: 0.12, step: 0.005, value: 0.055, fmt: v => pct(v, 1) },
                { id: 'listing-gap-mu', key: 'mu', label: 'Startup growth μ', min: 0.02, max: 0.3, step: 0.01, value: 0.12, fmt: v => pct(v, 0) },
                { id: 'listing-gap-sig', key: 'sig', label: 'Startup volatility σ', min: 0.1, max: 0.8, step: 0.01, value: 0.4, fmt: v => pct(v, 0) },
                { id: 'listing-gap-kap', key: 'kap', label: 'Startup failure hazard κ', min: 0.01, max: 0.2, step: 0.005, value: 0.05, fmt: v => pct(v, 1) }],
      x: () => [0.5, 4], xl: 'Listing threshold relative to initial', yl: 'Listed firms', xf: v => v.toFixed(1) + '×', yf: v => Math.round(v).toLocaleString('en-US'),
      ylim: (p, ys) => [0, Math.max(...ys) * 1.05],
      series: p => { const a = [], c = []; for (let i = 0; i <= 70; i++) { const m = 0.5 + 3.5 * i / 70, pr = P(b0 + Math.log(m), p).pr; a.push([m, E * pr / p.h]); c.push([m, E * pr / 0.04]); }
        return [{ pts: c, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.m, y: E * P(b0 + Math.log(p.m), p).pr / p.h, color: 'var(--series1)', label: 'chosen' }],
      readout: p => { const r = P(b0 + Math.log(p.m), p), N = E * r.pr / p.h, dn = Math.log(r.pr / P(b0, base).pr), dd = Math.log(0.04 / p.h), tot = dn + dd;
        return [['Listed firms', Math.round(N).toLocaleString('en-US'), true], ['Change from 8,000', pct(N / 8000 - 1, 1)], ['Probability a startup lists', pct(r.pr, 1)], ['Mean age at listing', r.age.toFixed(1) + ' years'], ['Share of log change from new listings', Math.abs(tot) > 1e-9 ? pct(dn / tot, 0) : '–']]; },
      tip: (p, x) => `threshold <b>${x.toFixed(2)}×</b><br>${Math.round(E * P(b0 + Math.log(x), p).pr / p.h).toLocaleString('en-US')} listed`
    });
  }


  /* @@X-5-2@@ */
  /* X.5.2  Private credit: equity risk and the debt-only benchmark */
  {
    const aD = (p, bE) => p.a + bE * (p.mM - p.rho * p.sM / p.sD * p.mD);
    W['private-credit'] = W.__line({
      title: 'Private credit returns: what a bond-only benchmark calls alpha', prefix: 'private-credit',
      sub: 'A private debt fund earns a + b_D·HY + b_E·Equity net of fees. Regressing on high yield alone credits the unspanned equity premium as alpha.',
      legend: [['Alpha against high yield only', 'var(--series1)'], ['Alpha against high yield and equity', 'var(--series2)']],
      sliders: [{ id: 'private-credit-bE', key: 'bE', label: 'Fund equity exposure b_E', min: 0, max: 0.8, step: 0.05, value: 0.3, fmt: v => v.toFixed(2) },
                { id: 'private-credit-a', key: 'a', label: 'True alpha net of fees', min: -0.03, max: 0.03, step: 0.0025, value: 0, fmt: v => pct(v, 2) },
                { id: 'private-credit-mM', key: 'mM', label: 'Equity premium', min: 0.02, max: 0.1, step: 0.0025, value: 0.06, fmt: v => pct(v, 2) },
                { id: 'private-credit-mD', key: 'mD', label: 'High-yield premium', min: 0, max: 0.06, step: 0.0025, value: 0.025, fmt: v => pct(v, 2) },
                { id: 'private-credit-rho', key: 'rho', label: 'Correlation of equity and high yield', min: 0, max: 0.95, step: 0.05, value: 0.6, fmt: v => v.toFixed(2) },
                { id: 'private-credit-sM', key: 'sM', label: 'Equity volatility', min: 0.08, max: 0.3, step: 0.01, value: 0.16, fmt: v => pct(v, 0) },
                { id: 'private-credit-sD', key: 'sD', label: 'High-yield volatility', min: 0.03, max: 0.2, step: 0.01, value: 0.08, fmt: v => pct(v, 0) },
                { id: 'private-credit-f', key: 'f', label: 'Fees', min: 0, max: 0.04, step: 0.0025, value: 0.02, fmt: v => pct(v, 2) }],
      x: () => [0, 0.8], xl: 'Fund equity exposure b_E', yl: 'Estimated alpha (a year)', xf: v => v.toFixed(1), yf: v => pct(v, 1),
      ylim: (p, ys) => [Math.min(-0.01, ...ys) - 0.002, Math.max(0.01, ...ys) + 0.002],
      series: p => { const a = []; for (let i = 0; i <= 80; i++) { const b = 0.8 * i / 80; a.push([b, aD(p, b)]); } return [{ pts: [[0, p.a], [0.8, p.a]], color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.bE, y: aD(p, p.bE), color: 'var(--series1)', label: 'chosen fund' }],
      readout: p => [['Alpha against high yield only', pct(aD(p, p.bE), 2), true], ['Alpha against high yield and equity', pct(p.a, 2)], ['Gross-of-fee alpha (two benchmarks)', pct(p.a + p.f, 2)], ['Equity beta loaded onto high yield', (p.bE * p.rho * p.sM / p.sD).toFixed(2)]],
      tip: (p, x) => `b_E = <b>${x.toFixed(2)}</b><br>debt-only alpha ${pct(aD(p, x), 2)}`
    });
  }


  /* @@X-5-3@@ */
  /* X.5.3  Public market equivalent versus generalized PME */
  {
    const pme = (p, b) => Math.exp((p.al + (b - 1) * (p.prem - p.sig * p.sig)) * p.T);
    W['pme'] = W.__line({
      title: 'Measuring private-fund performance: PME versus generalized PME', prefix: 'pme',
      sub: 'Expected public market equivalent of a fund with market beta β and alpha α, against the generalized PME whose discount factor prices both the market and the risk-free asset.',
      legend: [['Kaplan–Schoar PME', 'var(--series1)'], ['Generalized PME', 'var(--series2)']],
      sliders: [{ id: 'pme-b', key: 'b', label: 'Fund market beta β', min: 0, max: 3, step: 0.05, value: 1.5, fmt: v => v.toFixed(2) },
                { id: 'pme-al', key: 'al', label: 'Fund alpha α (a year)', min: -0.05, max: 0.05, step: 0.005, value: 0, fmt: v => pct(v, 1) },
                { id: 'pme-prem', key: 'prem', label: 'Market premium μ − r', min: 0, max: 0.1, step: 0.005, value: 0.06, fmt: v => pct(v, 1) },
                { id: 'pme-sig', key: 'sig', label: 'Market volatility σ', min: 0.08, max: 0.3, step: 0.01, value: 0.16, fmt: v => pct(v, 0) },
                { id: 'pme-T', key: 'T', label: 'Holding period (years)', min: 1, max: 12, step: 1, value: 5, fmt: v => v.toFixed(0) }],
      x: () => [0, 3], xl: 'Fund market beta', yl: 'Expected performance measure', xf: v => v.toFixed(1), yf: v => v.toFixed(2),
      ylim: (p, ys) => [Math.min(0.8, ...ys) * 0.98, Math.max(1.2, ...ys) * 1.02],
      series: p => { const a = []; for (let i = 0; i <= 60; i++) { const b = 3 * i / 60; a.push([b, pme(p, b)]); } const g = Math.exp(p.al * p.T); return [{ pts: [[0, g], [3, g]], color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: p.b, y: pme(p, p.b), color: 'var(--series1)', label: 'chosen fund' }],
      readout: p => { const v = pme(p, p.b), g = Math.exp(p.al * p.T); return [['Expected PME', v.toFixed(3), true], ['Generalized PME', g.toFixed(3)], ['Apparent annual outperformance (PME)', pct(Math.log(v) / p.T, 2)], ['True annual alpha', pct(p.al, 2)], ['Discount-factor exponent b = (μ − r)/σ²', (p.prem / (p.sig * p.sig)).toFixed(2)]]; },
      tip: (p, x) => `β = <b>${x.toFixed(2)}</b><br>PME ${pme(p, x).toFixed(3)}`
    });
  }

}
