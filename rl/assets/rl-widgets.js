/* Interactive figures for the reinforcement learning material. Line charts use the helper
   of ../compendium/assets/widgets.js (which must load first); the others use the small panel helper
   below, which builds the same markup (title, note, figure, sliders, readout). */
{
  const W = window.CompWidgets;
  const pct = (x, d = 1) => Number.isFinite(x) ? (100 * x).toFixed(d) + '%' : '–';
  const fx = (x, d = 2) => Number.isFinite(x) ? x.toFixed(d) : '–';
  const mtx = s => String(s).replace(/\$([^$]+)\$/g, (_, t) => window.CompTex ? window.CompTex(t, false) : t);

  /* seeded random numbers, so a widget draws the same sample every time */
  const rng = seed => { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  const gauss = r => () => { let u = 0, v = 0; while (u === 0) u = r(); v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

  function panel(mount, spec, draw) {
    const legend = (spec.legend || []).map(([l, c, d]) => `<span><i style="background:${c};${d ? 'height:1px' : ''}"></i>${l}</span>`).join('');
    mount.innerHTML = `<div class="w-title">${spec.title}</div><p class="w-sub">${mtx(spec.sub || '')}</p>
      <div class="w-grid"><div class="fig"${spec.height ? ` style="height:${spec.height}px"` : ''}><svg role="img" aria-label="${spec.title}"></svg></div><div class="w-ctl"></div></div>
      ${legend ? `<div class="w-legend">${mtx(legend)}</div>` : ''}`;
    const svg = mount.querySelector('.fig > svg'), ctl = mount.querySelector('.w-ctl'), fig = mount.querySelector('.fig');
    const vals = {};
    ctl.innerHTML = spec.sliders.map(s => `
      <label for="${s.id}"><span class="lv"><span>${mtx(s.label)}</span><output id="${s.id}-o"></output></span>
      <input type="range" id="${s.id}" min="${s.min}" max="${s.max}" step="${s.step}" value="${s.value}"></label>`).join('') +
      `<dl class="readout" id="${spec.prefix}-ro"></dl><button type="button" class="w-reset">Reset</button>`;
    const sync = () => { for (const s of spec.sliders) { const el = ctl.querySelector('#' + s.id); vals[s.key] = +el.value; ctl.querySelector('#' + s.id + '-o').textContent = s.fmt(+el.value); } };
    const readout = rows => { ctl.querySelector(`#${spec.prefix}-ro`).innerHTML = rows.map(([k, v, hi]) => `<dt>${mtx(k)}</dt><dd${hi ? ' class="hi"' : ''}>${v}</dd>`).join(''); };
    const run = () => { const W_ = svg.clientWidth || 600, H_ = svg.clientHeight || 340; svg.innerHTML = ''; const rows = draw(vals, svg, W_, H_); if (rows) readout(rows); };
    let raf = 0;
    ctl.addEventListener('input', () => { sync(); cancelAnimationFrame(raf); raf = requestAnimationFrame(run); });
    ctl.querySelector('.w-reset').addEventListener('click', () => { for (const s of spec.sliders) ctl.querySelector('#' + s.id).value = s.value; sync(); run(); });
    sync();
    new ResizeObserver(() => run()).observe(fig);
  }

  function nice(lo, hi, n = 5) {
    const span = hi - lo || 1, raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(s => s * mag).find(s => span / s <= n) || 10 * mag;
    const out = []; for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10)); return out;
  }
  /* axes inside a box (x0, y0, w, h) of the svg; returns scales and the markup */
  function frame(box, xd, yd, o = {}) {
    const m = { l: o.l ?? 50, r: o.r ?? 10, t: o.t ?? 22, b: o.b ?? 40 };
    const X = v => box.x + m.l + (v - xd[0]) / (xd[1] - xd[0]) * (box.w - m.l - m.r);
    const Y = v => box.y + box.h - m.b - (v - yd[0]) / (yd[1] - yd[0]) * (box.h - m.t - m.b);
    let s = '';
    if (o.yticks !== false) for (const t of nice(yd[0], yd[1], o.ny || 4)) s += `<line x1="${X(xd[0])}" x2="${X(xd[1])}" y1="${Y(t)}" y2="${Y(t)}" stroke="var(--grid)"/><text x="${X(xd[0]) - 6}" y="${Y(t) + 4}" text-anchor="end">${(o.yf || String)(t)}</text>`;
    if (o.xticks !== false) for (const t of nice(xd[0], xd[1], o.nx || 5)) s += `<text x="${X(t)}" y="${Y(yd[0]) + 16}" text-anchor="middle">${(o.xf || String)(t)}</text>`;
    s += `<line x1="${X(xd[0])}" x2="${X(xd[1])}" y1="${Y(yd[0])}" y2="${Y(yd[0])}" stroke="var(--axis)"/>`;
    if (o.xl) s += `<text class="lab" x="${(X(xd[0]) + X(xd[1])) / 2}" y="${box.y + box.h - 6}" text-anchor="middle">${o.xl}</text>`;
    if (o.yl) s += `<text class="lab" x="${box.x + 4}" y="${box.y + 12}" text-anchor="start">${o.yl}</text>`;
    if (o.title) s += `<text class="lab" x="${box.x + m.l}" y="${box.y + 12}">${o.title}</text>`;
    return { X, Y, s, m };
  }
  const line = (pts, X, Y, c, w = 2, dash = '') => `<path d="${pts.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join('')}" fill="none" stroke="${c}" stroke-width="${w}" ${dash ? `stroke-dasharray="${dash}"` : ''} stroke-linejoin="round"/>`;
  const txt = (x, y, t, c = 'var(--ink2)', a = 'start', cls = 'halo') => `<text class="${cls}" x="${x}" y="${y}" text-anchor="${a}" style="fill:${c}">${t}</text>`;
  window.RlKit = { panel, frame, line, txt, rng, gauss, pct, fx, nice };


  /* ---------- I.1.2  Bandit algorithms and regret ---------- */
  {
    const gamma = (r, g, k) => {           // Marsaglia–Tsang, shape k >= 1
      const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
      for (;;) { let x, v; do { x = g(); v = 1 + c * x; } while (v <= 0); v = v * v * v; const u = r();
        if (u < 1 - 0.0331 * x * x * x * x || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v; }
    };
    const sim = p => {
      const K = p.K, T = p.T, R = 60, mu = Array.from({ length: K }, (_, k) => k === 0 ? 0.5 + p.gap / 2 : 0.5 - p.gap / 2);
      const rules = ['greedy', 'eps', 'ucb', 'ts'], out = {};
      for (const rule of rules) {
        const r = rng(11), g = gauss(r), reg = new Float64Array(T); let best = 0;
        for (let run = 0; run < R; run++) {
          const S = new Float64Array(K), N = new Float64Array(K);
          for (let t = 0; t < T; t++) {
            let a = 0;
            if (rule === 'ts') {
              let bv = -1; for (let k = 0; k < K; k++) { const x = gamma(r, g, S[k] + 1), y = gamma(r, g, N[k] - S[k] + 1), v = x / (x + y); if (v > bv) { bv = v; a = k; } }
            } else if (rule === 'ucb' && t < K) a = t;
            else if (rule === 'eps' && r() < p.eps) a = Math.floor(r() * K);
            else {
              let bv = -Infinity; for (let k = 0; k < K; k++) {
                const m = N[k] ? S[k] / N[k] : 1, v = rule === 'ucb' ? m + Math.sqrt(2 * Math.log(t + 1) / N[k]) : m;
                if (v > bv + 1e-12 * r()) { bv = v; a = k; } }
            }
            const win = r() < mu[a] ? 1 : 0; S[a] += win; N[a] += 1;
            reg[t] += (a === 0 ? 0 : p.gap) / R;
          }
          best += N[0] / T / R;
        }
        for (let t = 1; t < T; t++) reg[t] += reg[t - 1];
        out[rule] = { reg, best };
      }
      return out;
    };
    W['rl-bandit'] = mount => panel(mount, {
      title: 'Exploration and regret in a Bernoulli bandit', prefix: 'rb',
      sub: 'The best arm pays 1 with probability $0.5+\\Delta/2$ and every other arm with $0.5-\\Delta/2$. Regret is the expected payoff lost relative to always pulling the best arm, averaged over 60 runs.',
      legend: [['Greedy', 'var(--series5)'], ['ε-greedy', 'var(--series4)'], ['UCB1', 'var(--series3)'], ['Thompson sampling', 'var(--series1)']],
      sliders: [{ id: 'rb-gap', key: 'gap', label: 'Gap between arms Δ', min: 0.02, max: 0.4, step: 0.01, value: 0.2, fmt: v => v.toFixed(2) },
                { id: 'rb-K', key: 'K', label: 'Number of arms K', min: 2, max: 20, step: 1, value: 5, fmt: v => String(v) },
                { id: 'rb-eps', key: 'eps', label: 'Exploration rate ε', min: 0, max: 0.3, step: 0.01, value: 0.1, fmt: v => v.toFixed(2) },
                { id: 'rb-T', key: 'T', label: 'Periods T', min: 200, max: 3000, step: 100, value: 2000, fmt: v => String(v) }]
    }, (p, svg, Wd, Hd) => {
      const o = sim(p), ymax = Math.max(5, ...Object.values(o).map(v => v.reg[p.T - 1])) * 1.08;
      const A = frame({ x: 0, y: 0, w: Wd, h: Hd }, [0, p.T], [0, ymax], { xl: 'Period', yl: 'Cumulative regret', yf: v => String(Math.round(v)) });
      let s = A.s;
      const col = { greedy: 'var(--series5)', eps: 'var(--series4)', ucb: 'var(--series3)', ts: 'var(--series1)' };
      for (const k of Object.keys(o)) { const pts = []; for (let t = 0; t < p.T; t += Math.max(1, Math.floor(p.T / 300))) pts.push([t + 1, o[k].reg[t]]); pts.push([p.T, o[k].reg[p.T - 1]]); s += line(pts, A.X, A.Y, col[k], 2.2); }
      svg.innerHTML = s;
      const f = k => fx(o[k].reg[p.T - 1], 1);
      return [['Regret, greedy', f('greedy')], ['Regret, ε-greedy', f('eps')], ['Regret, UCB1', f('ucb')], ['Regret, Thompson', f('ts'), true],
              ['Thompson: share of pulls on the best arm', pct(o.ts.best, 0)]];
    });
  }

  /* ---------- I.1.3  The firm's advertising problem ---------- */
  {
    const prof = [0, 2, 4], P = [[[0.7, 0.3, 0], [0.3, 0.5, 0.2], [0, 0.4, 0.6]], [[0.3, 0.6, 0.1], [0.1, 0.5, 0.4], [0, 0.2, 0.8]]];
    const solve3 = (M, b) => {                 // Gaussian elimination for a 3x3 system
      const A = M.map((r, i) => [...r, b[i]]);
      for (let i = 0; i < 3; i++) { let piv = i; for (let j = i + 1; j < 3; j++) if (Math.abs(A[j][i]) > Math.abs(A[piv][i])) piv = j; [A[i], A[piv]] = [A[piv], A[i]];
        for (let j = i + 1; j < 3; j++) { const f = A[j][i] / A[i][i]; for (let k = i; k < 4; k++) A[j][k] -= f * A[i][k]; } }
      const x = [0, 0, 0]; for (let i = 2; i >= 0; i--) { let s = A[i][3]; for (let k = i + 1; k < 3; k++) s -= A[i][k] * x[k]; x[i] = s / A[i][i]; } return x;
    };
    const value = (pol, g, c) => solve3([0, 1, 2].map(s => [0, 1, 2].map(j => (s === j ? 1 : 0) - g * P[pol[s]][s][j])), [0, 1, 2].map(s => prof[s] - c * pol[s]));
    W['rl-firm'] = mount => panel(mount, {
      title: 'When does advertising pay? The firm\'s optimal policy', prefix: 'rf',
      sub: 'The three-state demand problem of this entry. For each discount factor and advertising cost, all eight policies are evaluated by solving $V=r_\\pi+\\gamma P_\\pi V$; the optimal policy is the one that is best in every state.',
      legend: [['Optimal policy', 'var(--series1)'], ['Never advertise', 'var(--ink2)']],
      sliders: [{ id: 'rf-g', key: 'g', label: 'Discount factor γ', min: 0, max: 0.98, step: 0.01, value: 0.9, fmt: v => v.toFixed(2) },
                { id: 'rf-c', key: 'c', label: 'Cost of advertising', min: 0, max: 3, step: 0.05, value: 1, fmt: v => v.toFixed(2) }]
    }, (p, svg, Wd, Hd) => {
      let best = null;
      for (let m = 0; m < 8; m++) { const pol = [m >> 2 & 1, m >> 1 & 1, m & 1], V = value(pol, p.g, p.c); if (!best || V[0] + V[1] + V[2] > best.V[0] + best.V[1] + best.V[2]) best = { pol, V }; }
      const V0 = value([0, 0, 0], p.g, p.c), ymax = Math.max(...best.V, ...V0) * 1.15 || 1;
      const A = frame({ x: 0, y: 0, w: Wd, h: Hd }, [0, 3], [0, ymax], { xl: 'Demand state', yl: 'Value V(s)', xticks: false, yf: v => v.toFixed(0) });
      let s = A.s; const names = ['Weak', 'Normal', 'Strong'], bw = (A.X(1) - A.X(0)) * 0.3;
      names.forEach((n, i) => {
        const x = A.X(i + 0.5);
        s += `<rect x="${x - bw - 2}" y="${A.Y(best.V[i])}" width="${bw}" height="${A.Y(0) - A.Y(best.V[i])}" fill="var(--series1)"/>`;
        s += `<rect x="${x + 2}" y="${A.Y(V0[i])}" width="${bw}" height="${A.Y(0) - A.Y(V0[i])}" fill="var(--ink2)" fill-opacity="0.45"/>`;
        s += txt(x, A.Y(0) + 16, n, 'var(--ink2)', 'middle');
        s += txt(x - bw / 2 - 2, A.Y(best.V[i]) - 6, best.pol[i] ? 'advertise' : 'wait', 'var(--series1)', 'middle');
      });
      svg.innerHTML = s;
      const gain = best.V.map((v, i) => v - V0[i]);
      return [['Optimal policy (Weak, Normal, Strong)', best.pol.map(a => a ? 'A' : '–').join(' '), true], ['Value in Weak, optimal', fx(best.V[0], 2)],
              ['Value in Weak, never advertise', fx(V0[0], 2)], ['Largest gain from advertising', fx(Math.max(...gain), 2)]];
    });
  }
  /* I.1.1 How far ahead the agent looks. */
  {
    const C1 = 'var(--series1)', C2 = 'var(--series2)', lin = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
    const H = p => Math.max(20, Math.min(400, 4 / (1 - p.g)));
    W['rl-horizon'] = W.__line({
      prefix: 'rl-horizon',
      title: 'How far ahead does the agent look?',
      sub: 'Weight $\\gamma^t$ on a reward $t$ periods ahead, and the share of the value of a constant reward stream that comes from periods 0 to $t$. With discounting read as survival, $1-\\gamma$ is the chance each period that the problem ends.',
      legend: [['Weight on a reward t periods ahead', C1], ['Share of value from periods 0 to t', C2]],
      sliders: [{ id: 'rl-horizon-g', key: 'g', label: 'Discount factor γ', min: 0.5, max: 0.995, step: 0.005, value: 0.95, fmt: v => v.toFixed(3) },
                { id: 'rl-horizon-t', key: 't', label: 'Periods ahead (marker)', min: 1, max: 200, step: 1, value: 20, fmt: v => v.toFixed(0) }],
      x: p => [0, H(p)], xl: 'Periods ahead t', yl: 'Weight or share', xf: v => v.toFixed(0), yf: v => v.toFixed(1), ylim: () => [0, 1.02],
      series: p => [{ pts: lin(0, H(p), 200).map(t => [t, Math.pow(p.g, t)]), color: C1, width: 2.5 },
                    { pts: lin(0, H(p), 200).map(t => [t, 1 - Math.pow(p.g, t + 1)]), color: C2, width: 2.5 }],
      marks: p => [{ x: p.t, y: Math.pow(p.g, p.t), color: C1 }, { x: p.t, y: 1 - Math.pow(p.g, p.t + 1), color: C2 }],
      readout: p => [['Expected horizon 1/(1 − γ)', fx(1 / (1 - p.g), 1) + ' periods', true],
                     ['Half-life of the weight', fx(Math.log(0.5) / Math.log(p.g), 1) + ' periods'],
                     ['Chance the problem ends each period', pct(1 - p.g, 1)],
                     ['Share of value from periods 0 to ' + p.t, pct(1 - Math.pow(p.g, p.t + 1), 1)]],
      tip: (p, x) => `t = <b>${Math.round(x)}</b><br>weight ${fx(Math.pow(p.g, Math.round(x)), 3)}`
    });
  }
  /* I.2.1 Sample averages versus a constant step size: the weights on past rewards. */
  {
    const C1 = 'var(--series4)', C2 = 'var(--series1)';
    W['rl-gain'] = W.__line({
      prefix: 'rl-gain',
      title: 'How much does each past reward count?',
      sub: 'Weight on the $i$-th of $n$ rewards in the estimate $Q_{n+1}$. Sample averages weight every reward by $1/n$; a constant step size $\\alpha$ weights reward $i$ by $\\alpha(1-\\alpha)^{n-i}$ and the initial estimate by $(1-\\alpha)^n$, so recent rewards count more.',
      legend: [['Sample average, 1/n', C1], ['Constant step size α', C2]],
      sliders: [{ id: 'rl-gain-a', key: 'a', label: 'Step size α', min: 0.01, max: 0.5, step: 0.01, value: 0.1, fmt: v => v.toFixed(2) },
                { id: 'rl-gain-n', key: 'n', label: 'Rewards observed n', min: 5, max: 200, step: 1, value: 40, fmt: v => v.toFixed(0) }],
      x: p => [1, p.n], xl: 'Reward number i', yl: 'Weight', xf: v => v.toFixed(0), yf: v => v.toFixed(2),
      ylim: p => [0, Math.max(p.a, 1 / p.n) * 1.1],
      series: p => [{ pts: Array.from({ length: p.n }, (_, k) => [k + 1, 1 / p.n]), color: C1, width: 2.5 },
                    { pts: Array.from({ length: p.n }, (_, k) => [k + 1, p.a * Math.pow(1 - p.a, p.n - k - 1)]), color: C2, width: 2.5 }],
      marks: p => [{ x: p.n, y: p.a, color: C2 }],
      readout: p => [['Weight on the latest reward', fx(p.a, 2) + ' vs ' + fx(1 / p.n, 3), true],
                     ['Memory 1/α (rewards)', fx(1 / p.a, 1)],
                     ['Weight left on the initial estimate', pct(Math.pow(1 - p.a, p.n), 1)],
                     ['Share of weight on the last 10 rewards', pct(1 - Math.pow(1 - p.a, Math.min(10, p.n)), 0) + ' vs ' + pct(Math.min(10, p.n) / p.n, 0)]],
      tip: (p, x) => `i = <b>${Math.round(x)}</b><br>α(1−α)<sup>n−i</sup> = ${fx(p.a * Math.pow(1 - p.a, p.n - Math.round(x)), 3)}`
    });
  }
  /* I.2.3 Posteriors of two conversion rates and the Thompson-sampling share. */
  {
    const CA = 'var(--series4)', CB = 'var(--series1)';
    const lgam = z => { const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
      if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lgam(1 - z); z -= 1; let x = c[0]; for (let i = 1; i < g + 2; i++) x += c[i] / (z + i); const t = z + g + 0.5;
      return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x); };
    const bpdf = (x, a, b) => x <= 0 || x >= 1 ? 0 : Math.exp((a - 1) * Math.log(x) + (b - 1) * Math.log(1 - x) + lgam(a + b) - lgam(a) - lgam(b));
    const post = p => { const sA = Math.round(p.ra / 100 * p.n), sB = Math.round(p.rb / 100 * p.n); return { aA: 1 + sA, bA: 1 + p.n - sA, aB: 1 + sB, bB: 1 + p.n - sB, sA, sB }; };
    const grid = p => { const q = post(p), hi = Math.min(1, Math.max(p.ra, p.rb) / 100 * 2.2 + 0.02); return Array.from({ length: 401 }, (_, i) => i / 400 * hi).map(x => [x, bpdf(x, q.aA, q.bA), bpdf(x, q.aB, q.bB)]); };
    const pBbetter = p => { const g = grid(p), dx = g[1][0] - g[0][0]; let cdfA = 0, tot = 0; for (const [, fa, fb] of g) { cdfA += fa * dx; tot += fb * dx * cdfA; } return Math.min(1, Math.max(0, tot)); };
    W['rl-thompson'] = W.__line({
      prefix: 'rl-thompson',
      title: 'Which ad is better, and how often should each be shown?',
      sub: 'Beta posteriors of two conversion rates after $n$ visitors each, from uniform priors. Thompson sampling shows ad B with the posterior probability that its rate is higher.',
      legend: [['Ad A', CA], ['Ad B', CB]],
      sliders: [{ id: 'rl-thompson-n', key: 'n', label: 'Visitors per ad n', min: 10, max: 3000, step: 10, value: 200, fmt: v => v.toFixed(0) },
                { id: 'rl-thompson-a', key: 'ra', label: 'Observed rate of A (%)', min: 0.5, max: 15, step: 0.1, value: 4, fmt: v => v.toFixed(1) },
                { id: 'rl-thompson-b', key: 'rb', label: 'Observed rate of B (%)', min: 0.5, max: 15, step: 0.1, value: 5, fmt: v => v.toFixed(1) }],
      x: p => { const g = grid(p); return [0, g[g.length - 1][0] * 100]; }, xl: 'Conversion rate (%)', yl: 'Posterior density', xf: v => v.toFixed(0), yf: v => v.toFixed(0),
      ylim: p => [0, Math.max(...grid(p).map(r => Math.max(r[1], r[2]))) * 1.08],
      series: p => { const g = grid(p); return [{ pts: g.map(r => [r[0] * 100, r[1]]), color: CA, width: 2.5 }, { pts: g.map(r => [r[0] * 100, r[2]]), color: CB, width: 2.5 }]; },
      marks: p => [],
      readout: p => { const q = post(p), pb = pBbetter(p); return [['P(B has the higher rate)', pct(pb, 1), true], ['Thompson share for A / B', pct(1 - pb, 0) + ' / ' + pct(pb, 0)],
                     ['Posterior sd of A', fx(100 * Math.sqrt(q.aA * q.bA / ((q.aA + q.bA) ** 2 * (q.aA + q.bA + 1))), 2) + ' pp'],
                     ['Purchases A / B', q.sA + ' / ' + q.sB]]; },
      tip: (p, x) => `rate <b>${fx(x, 2)}%</b>`
    });
  }
  /* I.2.5 When to stop experimenting: exponential bandits (Keller, Rady and Cripps 2005). */
  {
    const CM = 'var(--series5)', C1 = 'var(--series1)', CN = 'var(--series3)', CP = 'var(--ink)';
    const cuts = p => ({ m: p.s, one: p.mu * p.s / ((p.mu + 1) - p.s), N: p.mu * p.s / ((p.mu + p.N) - p.N * p.s) });
    const tstop = (p, c) => c >= p.p0 ? 0 : Math.log(p.p0 * (1 - c) / ((1 - p.p0) * c));
    const aband = (p, c) => c >= p.p0 ? 1 : (1 - p.p0) * c / (p.p0 * (1 - c));
    const Tmax = p => Math.max(1, 1.25 * tstop(p, cuts(p).N));
    W['rl-cutoff'] = W.__line({
      prefix: 'rl-cutoff',
      title: 'When should experimentation stop?',
      sub: 'A risky project pays a flow of 1 if it is good and never pays if it is bad; a safe alternative pays $s$. The belief that it is good falls while no success arrives. A lone experimenter stops at its cutoff; a team of $N$ that shared the gains would stop later; a team of free riders stops at the lone cutoff.',
      legend: [['Belief while no success arrives', CP], ['Myopic cutoff', CM], ['Lone experimenter or free-riding team', C1], ['Planner for N agents', CN]],
      sliders: [{ id: 'rl-cutoff-s', key: 's', label: 'Safe payoff s', min: 0.1, max: 0.9, step: 0.01, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'rl-cutoff-mu', key: 'mu', label: 'Impatience r/λ', min: 0.05, max: 2, step: 0.05, value: 0.2, fmt: v => v.toFixed(2) },
                { id: 'rl-cutoff-n', key: 'N', label: 'Team size N', min: 1, max: 10, step: 1, value: 4, fmt: v => v.toFixed(0) },
                { id: 'rl-cutoff-p0', key: 'p0', label: 'Prior belief p₀', min: 0.2, max: 0.95, step: 0.01, value: 0.6, fmt: v => v.toFixed(2) }],
      x: p => [0, Tmax(p)], xl: 'Experimentation without a success (agent-time)', yl: 'Belief', xf: v => v.toFixed(1), yf: v => v.toFixed(1), ylim: p => [0, Math.max(p.p0, p.s) * 1.08],
      series: p => { const c = cuts(p), T = Tmax(p), hl = (y, col) => ({ pts: [[0, y], [T, y]], color: col, width: 1.5, dash: '5 4' });
        return [{ pts: Array.from({ length: 201 }, (_, i) => { const t = T * i / 200; return [t, p.p0 * Math.exp(-t) / (p.p0 * Math.exp(-t) + 1 - p.p0)]; }), color: CP, width: 2.5 },
                hl(c.m, CM), hl(c.one, C1), hl(c.N, CN)]; },
      marks: p => { const c = cuts(p); return [{ x: tstop(p, c.one), y: Math.min(c.one, p.p0), color: C1 }, { x: tstop(p, c.N), y: Math.min(c.N, p.p0), color: CN }]; },
      readout: p => { const c = cuts(p); return [['Cutoffs: myopic, lone, planner', fx(c.m, 2) + ', ' + fx(c.one, 2) + ', ' + fx(c.N, 2)],
                     ['Abandons a good project: lone or free riders', pct(aband(p, c.one), 1), true],
                     ['Abandons a good project: planner', pct(aband(p, c.N), 1)],
                     ['Abandons a good project: myopic', pct(aband(p, c.m), 1)]]; },
      tip: (p, x) => `effort <b>${fx(x, 2)}</b><br>belief ${fx(p.p0 * Math.exp(-x) / (p.p0 * Math.exp(-x) + 1 - p.p0), 3)}`
    });
  }
  /* II.1.1 Iterative policy evaluation of the random policy on the 4x4 gridworld. */
  {
    const n = 4, term = (i, j) => (i === 0 && j === 0) || (i === n - 1 && j === n - 1);
    const mv = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    const nxt = (i, j, m) => { const a = i + m[0], b = j + m[1]; return a >= 0 && a < n && b >= 0 && b < n ? [a, b] : [i, j]; };
    const evalk = (k, g) => {
      let V = Array.from({ length: n }, () => Array(n).fill(0)), delta = 0;
      for (let t = 0; t < k; t++) {
        const U = V.map(r => r.slice()); delta = 0;
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
          if (term(i, j)) continue;
          let v = 0; for (const m of mv) { const [a, b] = nxt(i, j, m); v += 0.25 * (-1 + g * V[a][b]); }
          U[i][j] = v; delta = Math.max(delta, Math.abs(v - V[i][j]));
        }
        V = U;
      }
      return { V, delta };
    };
    W['rl-gridpe'] = mount => panel(mount, {
      title: 'Evaluating the random policy, one sweep at a time', prefix: 'rl-gridpe', height: 330,
      sub: 'Each sweep replaces every value by the expected one-step reward plus the discounted value of the neighbouring cells, under a policy that moves in each direction with probability 1/4. Arrows show the greedy actions with respect to the current values; terminal corners are grey.',
      sliders: [{ id: 'rl-gridpe-k', key: 'k', label: 'Sweeps k', min: 0, max: 80, step: 1, value: 3, fmt: v => v.toFixed(0) },
                { id: 'rl-gridpe-g', key: 'g', label: 'Discount factor γ', min: 0.5, max: 1, step: 0.01, value: 1, fmt: v => v.toFixed(2) }]
    }, (p, svg, Wd, Hd) => {
      const { V, delta } = evalk(p.k, p.g), size = Math.min(Wd, Hd) - 16, c = size / n, x0 = (Wd - size) / 2, y0 = 8;
      const lo = -22;                                         // fixed colour scale: the far corner's value at convergence
      let s = '';
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const x = x0 + j * c, y = y0 + i * c;
        if (term(i, j)) { s += `<rect x="${x}" y="${y}" width="${c}" height="${c}" fill="var(--panel)" stroke="var(--axis)"/>`; continue; }
        const sh = Math.min(1, V[i][j] / lo);
        s += `<rect x="${x}" y="${y}" width="${c}" height="${c}" fill="var(--series1)" fill-opacity="${(0.06 + 0.8 * sh).toFixed(3)}" stroke="var(--axis)"/>`;
        s += `<text x="${x + c / 2}" y="${y + c * 0.72}" text-anchor="middle" style="fill:${sh > 0.6 ? '#fffffe' : 'var(--ink)'};font-size:13px">${V[i][j].toFixed(1)}</text>`;
        const vals = mv.map(m => { const [a, b] = nxt(i, j, m); return V[a][b]; }), best = Math.max(...vals);
        mv.forEach((m, k) => { if (Math.abs(vals[k] - best) > 1e-9) return;
          const cx = x + c / 2, cy = y + c * 0.36, ex = cx + m[1] * c * 0.24, ey = cy + m[0] * c * 0.24;
          const hx = ex + m[1] * 5, hy = ey + m[0] * 5, px = -m[0] * 4, py = m[1] * 4;
          s += `<line x1="${cx}" y1="${cy}" x2="${ex}" y2="${ey}" stroke="var(--series2)" stroke-width="1.6"/>`;
          s += `<polygon points="${hx},${hy} ${ex + px},${ey + py} ${ex - px},${ey - py}" fill="var(--series2)"/>`; });
      }
      svg.innerHTML = s;
      return [['Largest change in the last sweep', p.k ? fx(delta, 3) : '–', true], ['Value next to a goal (row 1, column 2)', fx(V[0][1], 2)],
              ['Value of the far corner (row 1, column 4)', fx(V[0][3], 2)], ['Values at convergence (γ = 1)', '−14, −22']];
    });
  }
  /* III.1.1 Monte Carlo valuation of a European call, with and without a control variate. */
  {
    const CP = 'var(--series2)', CC = 'var(--series1)';
    const mul = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const Phi = x => { const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x / 2); return x >= 0 ? (1 + y) / 2 : (1 - y) / 2; };
    const S0 = 100, K = 100, r = 0.05, T = 1;
    const bs = s => { const d1 = (Math.log(S0 / K) + (r + s * s / 2) * T) / (s * Math.sqrt(T)); return S0 * Phi(d1) - K * Math.exp(-r * T) * Phi(d1 - s * Math.sqrt(T)); };
    let memo = {};
    const sim = p => {
      const key = [p.s, p.n, p.seed].join('|'); if (memo.key === key) return memo.v;
      const s = p.s / 100, rnd = mul(p.seed * 7919), disc = Math.exp(-r * T), n = p.n;
      const pay = new Float64Array(n), X = new Float64Array(n);
      for (let i = 0; i < n; i += 2) {
        const u1 = Math.max(rnd(), 1e-12), u2 = rnd(), R = Math.sqrt(-2 * Math.log(u1));
        [R * Math.cos(2 * Math.PI * u2), R * Math.sin(2 * Math.PI * u2)].forEach((z, k) => { if (i + k < n) {
          const ST = S0 * Math.exp((r - s * s / 2) * T + s * Math.sqrt(T) * z); pay[i + k] = disc * Math.max(ST - K, 0); X[i + k] = disc * ST; } });
      }
      let mp = 0, mx = 0; for (let i = 0; i < n; i++) { mp += pay[i]; mx += X[i]; } mp /= n; mx /= n;
      let cxy = 0, vx = 0; for (let i = 0; i < n; i++) { cxy += (pay[i] - mp) * (X[i] - mx); vx += (X[i] - mx) ** 2; }
      const b = cxy / vx, n0 = Math.max(20, Math.round(n / 50)), step = Math.max(1, Math.floor((n - n0) / 400));
      const P = [], C = [], U = [], L = []; let sp = 0, sp2 = 0, sc = 0, sc2 = 0;
      for (let i = 0; i < n; i++) {
        const c = pay[i] - b * (X[i] - S0); sp += pay[i]; sp2 += pay[i] * pay[i]; sc += c; sc2 += c * c;
        const k = i + 1;
        if (k >= n0 && ((k - n0) % step === 0 || k === n)) {
          const m = sp / k, se = Math.sqrt(Math.max(sp2 / k - m * m, 0) / k);
          P.push([k, m]); C.push([k, sc / k]); U.push([k, m + 1.96 * se]); L.push([k, m - 1.96 * se]);
        }
      }
      const mP = sp / n, sdP = Math.sqrt(sp2 / n - mP * mP), mC = sc / n, sdC = Math.sqrt(sc2 / n - mC * mC);
      memo = { key, v: { P, C, U, L, n0, mP, sdP, mC, sdC, sd0: Math.sqrt(sp2 / n - mP * mP), bs: bs(s) } }; return memo.v;
    };
    W['rl-mcprice'] = W.__line({
      prefix: 'rl-mcprice',
      title: 'How many simulated paths does a price need?',
      sub: 'Running Monte Carlo estimates of a one-year at-the-money call ($S_0 = K = 100$, $r = 5\\%$) as paths accumulate, with the 95% band of the plain estimate. The control variate subtracts $b\\,(e^{-rT}S_T - S_0)$, whose mean is zero.',
      legend: [['Plain average of payoffs', CP], ['With the stock as control', CC], ['Black–Scholes', 'var(--ink2)']],
      sliders: [{ id: 'rl-mcprice-s', key: 's', label: 'Volatility σ (%)', min: 5, max: 60, step: 1, value: 20, fmt: v => v.toFixed(0) },
                { id: 'rl-mcprice-n', key: 'n', label: 'Simulated paths n', min: 200, max: 20000, step: 200, value: 5000, fmt: v => v.toFixed(0) },
                { id: 'rl-mcprice-seed', key: 'seed', label: 'Random seed', min: 1, max: 30, step: 1, value: 1, fmt: v => v.toFixed(0) }],
      x: p => [sim(p).n0, p.n], xl: 'Paths simulated', yl: 'Price estimate', xf: v => v.toFixed(0), yf: v => v.toFixed(1),
      ylim: p => { const q = sim(p), h = 3 * q.sdP / Math.sqrt(q.n0); return [q.bs - h, q.bs + h]; },
      series: p => { const q = sim(p); return [
        { pts: q.U, color: CP, width: 1, dash: '3 3' }, { pts: q.L, color: CP, width: 1, dash: '3 3' },
        { pts: [[q.n0, q.bs], [p.n, q.bs]], color: 'var(--ink2)', width: 1.5, dash: '6 4' },
        { pts: q.P, color: CP, width: 2 }, { pts: q.C, color: CC, width: 2.5 }]; },
      marks: p => [],
      readout: p => { const q = sim(p), need = sd => Math.ceil((1.96 * sd / 0.05) ** 2);
        return [['Black–Scholes price', fx(q.bs, 3), true],
                ['Plain estimate ± 1.96 se', fx(q.mP, 3) + ' ± ' + fx(1.96 * q.sdP / Math.sqrt(p.n), 3)],
                ['Control-variate estimate ± 1.96 se', fx(q.mC, 3) + ' ± ' + fx(1.96 * q.sdC / Math.sqrt(p.n), 3)],
                ['Paths for ± 0.05: plain / control', need(q.sdP).toLocaleString() + ' / ' + need(q.sdC).toLocaleString()]]; },
      tip: (p, x) => { const q = sim(p); let best = q.P[0], bc = q.C[0]; q.P.forEach((pt, i) => { if (Math.abs(pt[0] - x) < Math.abs(best[0] - x)) { best = pt; bc = q.C[i]; } });
        return `n = <b>${best[0]}</b><br>plain ${fx(best[1], 3)}<br>control ${fx(bc[1], 3)}`; }
    });
  }
  /* III.1.3 Ordinary and weighted importance sampling in the one-state example. */
  {
    const CO = 'var(--series2)', CW = 'var(--series1)';
    const mul = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    let memo = {};
    const sim = p => {
      const key = [p.p, p.n, p.seed].join('|'); if (memo.key === key) return memo.v;
      const rnd = mul(p.seed * 104729 + 17), q = p.p / 100, n = p.n;
      let num = 0, den = 0, big = 0, nz = 0; const O = [], Wt = [], step = Math.max(1, Math.floor(n / 500));
      for (let i = 1; i <= n; i++) {
        let L = 0, rho = 0;
        while (true) {
          if (rnd() >= q) { rho = 0; break; }                 // behaviour goes right: the target never does
          L++; if (rnd() < 0.1) { rho = Math.pow(1 / q, L); break; }   // left, and the episode ends with reward 1
        }
        num += rho; den += rho; if (rho > 0) nz++; if (rho > big) big = rho;
        if (i % step === 0 || i === n) { O.push([i, num / i]); Wt.push([i, den > 0 ? num / den : 0]); }
      }
      memo = { key, v: { O, Wt, ord: num / n, big, nz: nz / n } }; return memo.v;
    };
    W['rl-isvar'] = W.__line({
      prefix: 'rl-isvar',
      title: 'When does importance sampling settle down?',
      sub: 'One state: <i>left</i> ends the episode with reward 1 w.p. 0.1 and otherwise returns; <i>right</i> ends it with reward 0. The target policy always goes left, so $v(s) = 1$. The behaviour policy goes left with probability $p$; each step multiplies the ratio by $1/p$.',
      legend: [['Ordinary importance sampling', CO], ['Weighted importance sampling', CW], ['True value 1', 'var(--ink2)']],
      sliders: [{ id: 'rl-isvar-p', key: 'p', label: 'Behaviour probability of left p (%)', min: 50, max: 99, step: 1, value: 50, fmt: v => v.toFixed(0) },
                { id: 'rl-isvar-n', key: 'n', label: 'Episodes n', min: 1000, max: 200000, step: 1000, value: 50000, fmt: v => v.toFixed(0) },
                { id: 'rl-isvar-seed', key: 'seed', label: 'Random seed', min: 1, max: 30, step: 1, value: 1, fmt: v => v.toFixed(0) }],
      x: p => [0, p.n], xl: 'Episodes', yl: 'Estimate of v(s)', xf: v => v.toFixed(0), yf: v => v.toFixed(1),
      ylim: p => [0, 3],
      series: p => { const q = sim(p); return [{ pts: [[0, 1], [p.n, 1]], color: 'var(--ink2)', width: 1.5, dash: '6 4' },
        { pts: q.O.map(([x, y]) => [x, Math.min(y, 3)]), color: CO, width: 1.8 }, { pts: q.Wt, color: CW, width: 2.5 }]; },
      marks: p => [],
      readout: p => { const q = sim(p), v = p.p / 100 <= 0.9 ? '∞' : fx(0.1 / (p.p / 100 - 0.9) - 1, 2);
        return [['Variance of ρG per episode', v, true], ['Ordinary IS estimate', fx(q.ord, 3)], ['Weighted IS estimate', fx(q.Wt[q.Wt.length - 1][1], 3)],
                ['Largest ratio seen / share nonzero', (q.big > 1e6 ? q.big.toExponential(1) : fx(q.big, 0)) + ' / ' + pct(q.nz, 1)]]; },
      tip: (p, x) => { const q = sim(p); let b = q.O[0]; q.O.forEach(pt => { if (Math.abs(pt[0] - x) < Math.abs(b[0] - x)) b = pt; });
        return `n = <b>${b[0]}</b><br>ordinary ${fx(b[1], 3)}`; }
    });
  }
  /* III.2.1 TD(0) and constant-alpha Monte Carlo on the five-state random walk. */
  {
    const CT = 'var(--series1)', CM = 'var(--series2)';
    const mul = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const truth = [1, 2, 3, 4, 5].map(k => k / 6);
    let memo = {};
    const sim = p => {
      const key = [p.at, p.am, p.n, p.seed].join('|'); if (memo.key === key) return memo.v;
      const rnd = mul(p.seed * 7907 + 3), T = [0, .5, .5, .5, .5, .5, 0], M = [0, .5, .5, .5, .5, .5, 0];
      for (let e = 0; e < p.n; e++) {
        let s = 3; const path = [3];
        while (s > 0 && s < 6) { s += rnd() < 0.5 ? 1 : -1; path.push(s); }
        const G = s === 6 ? 1 : 0;
        for (let i = 0; i < path.length - 1; i++) { const a = path[i], b = path[i + 1], r = b === 6 ? 1 : 0; T[a] += p.at * (r + T[b] - T[a]); }
        for (let i = 0; i < path.length - 1; i++) M[path[i]] += p.am * (G - M[path[i]]);
      }
      const rms = V => Math.sqrt(truth.reduce((s, v, i) => s + (V[i + 1] - v) ** 2, 0) / 5);
      memo = { key, v: { T: T.slice(1, 6), M: M.slice(1, 6), eT: rms(T), eM: rms(M) } }; return memo.v;
    };
    W['rl-td'] = W.__line({
      prefix: 'rl-td',
      title: 'Bootstrapping versus waiting for the return',
      sub: 'Five-state random walk from C, reward 1 for exiting right. TD(0) moves $V(S_t)$ toward $R_{t+1} + V(S_{t+1})$ after every step; constant-α Monte Carlo moves it toward the final return $G_t$ after the episode. Both start at 0.5.',
      legend: [['TD(0)', CT], ['Constant-α Monte Carlo', CM], ['True values k/6', 'var(--ink2)']],
      sliders: [{ id: 'rl-td-at', key: 'at', label: 'TD step size α', min: 0.01, max: 0.5, step: 0.01, value: 0.1, fmt: v => v.toFixed(2) },
                { id: 'rl-td-am', key: 'am', label: 'MC step size α', min: 0.01, max: 0.5, step: 0.01, value: 0.02, fmt: v => v.toFixed(2) },
                { id: 'rl-td-n', key: 'n', label: 'Episodes', min: 0, max: 500, step: 1, value: 50, fmt: v => v.toFixed(0) },
                { id: 'rl-td-seed', key: 'seed', label: 'Random seed', min: 1, max: 30, step: 1, value: 1, fmt: v => v.toFixed(0) }],
      x: p => [1, 5], xl: 'State (A to E)', yl: 'Estimated value', xf: v => 'ABCDE'[Math.round(v) - 1] || '', yf: v => v.toFixed(1),
      ylim: p => [0, 1],
      series: p => { const q = sim(p), xs = [1, 2, 3, 4, 5]; return [{ pts: xs.map((x, i) => [x, truth[i]]), color: 'var(--ink2)', width: 1.5, dash: '6 4' },
        { pts: xs.map((x, i) => [x, q.M[i]]), color: CM, width: 2.2 }, { pts: xs.map((x, i) => [x, q.T[i]]), color: CT, width: 2.5 }]; },
      marks: p => { const q = sim(p); return [1, 2, 3, 4, 5].flatMap((x, i) => [{ x, y: q.T[i], color: CT }, { x, y: q.M[i], color: CM }]); },
      readout: p => { const q = sim(p); return [['RMS error, TD(0)', fx(q.eT, 3), true], ['RMS error, Monte Carlo', fx(q.eM, 3)],
        ['TD estimate of C (true 0.5)', fx(q.T[2], 3)], ['TD estimate of E (true 0.833)', fx(q.T[4], 3)]]; },
      tip: (p, x) => { const q = sim(p), i = Math.max(0, Math.min(4, Math.round(x) - 1)); return `state <b>${'ABCDE'[i]}</b><br>true ${fx(truth[i], 3)}<br>TD ${fx(q.T[i], 3)} · MC ${fx(q.M[i], 3)}`; }
    });
  }
  /* III.2.2 What Q-learning and SARSA learn in job search: optimal versus best epsilon-greedy reservation wage. */
  {
    const CQ = 'var(--series1)', CS = 'var(--series2)', CA = 'var(--series4)';
    const ws = Array.from({ length: 51 }, (_, i) => 10 + i);
    const pw = (() => { const q = ws.map(x => Math.exp(-((Math.log(x) - Math.log(25)) ** 2) / (2 * 0.09)) / x), t = q.reduce((a, b) => a + b, 0); return q.map(v => v / t); })();
    const solve = p => {
      const b = p.b, c = p.c, eps = p.e, A = ws.map(x => x / (1 - b));
      const waitV = R => { let num = c, den = 1; ws.forEach((x, i) => { const pa = x >= R ? 1 - eps / 2 : eps / 2; num += b * pw[i] * pa * A[i]; den -= b * pw[i] * (1 - pa); }); return num / den; };
      const fix = e => { let R = 30; for (let k = 0; k < 300; k++) { const R2 = (1 - b) * (e === 0 ? waitOpt(R) : waitV(R)); if (Math.abs(R2 - R) < 1e-9) break; R = R2; } return R; };
      const waitOpt = R => { let num = c, den = 1; ws.forEach((x, i) => { const pa = x >= R ? 1 : 0; num += b * pw[i] * pa * A[i]; den -= b * pw[i] * (1 - pa); }); return num / den; };
      const Ro = fix(0), Wo = waitOpt(Ro), Re = fix(1), We = waitV(Re);
      return { A, Ro, Wo, Re, We, Wq: waitV(Ro) };
    };
    W['rl-jobq'] = W.__line({
      prefix: 'rl-jobq',
      title: 'What do Q-learning and SARSA learn about job search?',
      sub: 'Lognormal wage offers (mean about 26), benefit $c$ while unemployed, discount factor $\\beta$. Q-learning learns the value of waiting under the optimal policy; SARSA learns it under the ε-greedy policy the worker actually follows, which sometimes accepts bad offers and rejects good ones.',
      legend: [['Accept: w / (1 − β)', CA], ['Wait, optimal (Q-learning)', CQ], ['Wait, ε-greedy (SARSA)', CS]],
      sliders: [{ id: 'rl-jobq-e', key: 'e', label: 'Exploration rate ε', min: 0, max: 0.5, step: 0.01, value: 0.1, fmt: v => v.toFixed(2) },
                { id: 'rl-jobq-c', key: 'c', label: 'Unemployment benefit c', min: 0, max: 30, step: 1, value: 15, fmt: v => v.toFixed(0) },
                { id: 'rl-jobq-b', key: 'b', label: 'Discount factor β', min: 0.9, max: 0.98, step: 0.01, value: 0.95, fmt: v => v.toFixed(2) }],
      x: p => [10, 60], xl: 'Wage offer w', yl: 'Value', xf: v => v.toFixed(0), yf: v => v.toFixed(0),
      ylim: p => { const q = solve(p); return [q.We * 0.6, q.Wo * 1.4]; },
      series: p => { const q = solve(p); return [{ pts: ws.map((x, i) => [x, q.A[i]]), color: CA, width: 2 },
        { pts: [[10, q.Wo], [60, q.Wo]], color: CQ, width: 2.5 }, { pts: [[10, q.We], [60, q.We]], color: CS, width: 2.5, dash: '6 4' }]; },
      marks: p => { const q = solve(p); return [{ x: q.Ro, y: q.Wo, color: CQ }, { x: q.Re, y: q.We, color: CS }]; },
      readout: p => { const q = solve(p); return [['Optimal reservation wage (Q-learning)', fx(q.Ro, 2), true], ['Best ε-greedy reservation wage (SARSA)', fx(q.Re, 2)],
        ['Value of waiting: optimal / ε-greedy', fx(q.Wo, 0) + ' / ' + fx(q.We, 0)], ['ε-greedy worker using the optimal threshold', fx(q.Wq, 0)]]; },
      tip: (p, x) => { const q = solve(p); return `offer <b>${fx(x, 0)}</b><br>accept ${fx(x / (1 - p.b), 0)}<br>wait ${fx(q.Wo, 0)} / ${fx(q.We, 0)}`; }
    });
  }
  /* III.2.3 The optimizer's curse in strategy selection: expected best backtest Sharpe ratio versus its true value. */
  {
    const CI = 'var(--series2)', CT = 'var(--series1)', CN = 'var(--series4)';
    const g = Array.from({ length: 1401 }, (_, i) => -6 + i * 0.01), phi = g.map(x => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI));
    const Phi = (() => { const c = []; let acc = 0; phi.forEach((v, i) => { acc += v * 0.01; c.push(acc); }); return c; })();
    const emax = k => { let s = 0; for (let i = 0; i < g.length; i++) s += g[i] * k * phi[i] * Math.pow(Math.min(Phi[i], 1), k - 1) * 0.01; return s; };
    let cache = {};
    const curve = p => { const key = p.N; if (cache.key === key) return cache.v;
      const ks = [...new Set(Array.from({ length: 81 }, (_, i) => Math.max(1, Math.round(Math.pow(10, Math.log10(p.N) * i / 80)))))]; const pts = ks.map(k => [Math.log10(k), emax(k)]);
      cache = { key, v: pts }; return pts; };
    W['rl-curse'] = W.__line({
      prefix: 'rl-curse',
      title: 'How much of the best backtest is luck?',
      sub: 'Each strategy has a true annualised Sharpe ratio drawn from $N(0, \\tau^2)$; a backtest of $T$ years estimates it with noise of standard deviation about $1/\\sqrt T$. Choosing the strategy with the best backtest picks up the luckiest noise draw as well as genuine skill.',
      legend: [['Best backtest Sharpe ratio', CI], ['Its true Sharpe ratio (expected next period)', CT], ['Best backtest if no strategy works', CN]],
      sliders: [{ id: 'rl-curse-T', key: 'T', label: 'Years of backtest T', min: 1, max: 30, step: 1, value: 5, fmt: v => v.toFixed(0) },
                { id: 'rl-curse-tau', key: 'tau', label: 'Dispersion of true Sharpe ratios τ', min: 0, max: 0.8, step: 0.05, value: 0.3, fmt: v => v.toFixed(2) },
                { id: 'rl-curse-N', key: 'N', label: 'Strategies tried', min: 2, max: 1000, step: 1, value: 200, fmt: v => v.toFixed(0) }],
      x: p => [0, Math.log10(p.N)], xl: 'Strategies tried (log scale)', yl: 'Annualised Sharpe ratio', xf: v => Math.round(Math.pow(10, v)).toString(), yf: v => v.toFixed(1),
      ylim: p => { const s = 1 / Math.sqrt(p.T), c0 = curve(p), m = c0[c0.length - 1][1]; return [0, Math.max(0.5, Math.sqrt(p.tau * p.tau + s * s) * m * 1.1)]; },
      series: p => { const s = 1 / Math.sqrt(p.T), sd = Math.sqrt(p.tau * p.tau + s * s), c = curve(p);
        return [{ pts: c.map(([x, m]) => [x, s * m]), color: CN, width: 1.5, dash: '5 4' },
                { pts: c.map(([x, m]) => [x, sd * m]), color: CI, width: 2.5 },
                { pts: c.map(([x, m]) => [x, sd > 0 ? p.tau * p.tau / sd * m : 0]), color: CT, width: 2.5 }]; },
      marks: p => [],
      readout: p => { const s = 1 / Math.sqrt(p.T), sd = Math.sqrt(p.tau * p.tau + s * s), c0 = curve(p), m = c0[c0.length - 1][1], ins = sd * m, tru = p.tau * p.tau / sd * m;
        return [['Expected best backtest Sharpe', fx(ins, 2), true], ['Expected true Sharpe of that strategy', fx(tru, 2)],
                ['Share of the backtest that is luck', pct(ins > 0 ? 1 - tru / ins : 0, 0)], ['Best backtest if no strategy works', fx(s * m, 2)]]; },
      tip: (p, x) => { const s = 1 / Math.sqrt(p.T), sd = Math.sqrt(p.tau * p.tau + s * s), k = Math.round(Math.pow(10, x)), m = emax(Math.max(1, k));
        return `<b>${k}</b> strategies<br>best backtest ${fx(sd * m, 2)}<br>true ${fx(p.tau * p.tau / sd * m, 2)}`; }
    });
  }
  /* III.2.4 How the step-size schedule sets the speed of Q-learning (one state, deterministic reward). */
  {
    const CW = 'var(--series1)', CN = 'var(--series2)';
    let memo = {};
    const sim = p => {
      const key = [p.g, p.w].join('|'); if (memo.key === key) return memo.v;
      const N = 1e6, A = [], B = []; let la = 0, lb = 0, hit = null, next = 0;
      for (let n = 1; n <= N; n++) {
        la += Math.log(Math.max(1e-300, 1 - Math.min(1, Math.pow(n, -p.w)) * (1 - p.g))); lb += Math.log(1 - (1 - p.g) / n);
        if (hit === null && la < Math.log(0.01)) hit = n;
        if (n >= Math.pow(10, next / 25) || n === N) { A.push([Math.log10(n), Math.max(-8, la / Math.LN10)]); B.push([Math.log10(n), lb / Math.LN10]); next++; while (Math.pow(10, next / 25) <= n) next++; }
      }
      memo = { key, v: { A, B, hit, e3: A.find(q => q[0] >= 3), e6: A[A.length - 1], b6: B[B.length - 1] } }; return memo.v;
    };
    W['rl-steps'] = W.__line({
      prefix: 'rl-steps',
      title: 'How fast does Q-learning forget its starting point?',
      sub: 'One state and action with reward 1, so $q_* = 1/(1-\\gamma)$, starting from $Q_0 = 0$. With step $\\alpha_n = n^{-\\omega}$ the error shrinks by the factor $1 - \\alpha_n(1-\\gamma)$ at each update. With $\\omega = 1$ it falls only like $n^{-(1-\\gamma)}$.',
      legend: [['Step size n^(−ω)', CW], ['Step size 1/n', CN]],
      sliders: [{ id: 'rl-steps-g', key: 'g', label: 'Discount factor γ', min: 0.5, max: 0.999, step: 0.001, value: 0.9, fmt: v => v.toFixed(3) },
                { id: 'rl-steps-w', key: 'w', label: 'Step-size exponent ω', min: 0.5, max: 1, step: 0.01, value: 0.7, fmt: v => v.toFixed(2) }],
      x: p => [0, 6], xl: 'Updates (log scale)', yl: 'log₁₀ relative error', xf: v => '10^' + v.toFixed(0), yf: v => v.toFixed(0),
      ylim: p => [-8, 0.2],
      series: p => { const q = sim(p); return [{ pts: q.B, color: CN, width: 2, dash: '6 4' }, { pts: q.A, color: CW, width: 2.5 }]; },
      marks: p => [],
      readout: p => { const q = sim(p); return [['Updates to reach 1% error, n^(−ω)', q.hit ? q.hit.toLocaleString() : 'more than 1,000,000', true],
        ['Error after 10^6 updates, n^(−ω)', q.e6[1] <= -8 ? '< 1e-8' : Math.pow(10, q.e6[1]).toExponential(1)],
        ['Error after 10^6 updates, 1/n', pct(Math.pow(10, q.b6[1]), 1)], ['Theory for 1/n: n^−(1−γ)', pct(Math.pow(1e6, -(1 - p.g)), 1)]]; },
      tip: (p, x) => { const q = sim(p); let b = q.A[0], c = q.B[0]; q.A.forEach((pt, i) => { if (Math.abs(pt[0] - x) < Math.abs(b[0] - x)) { b = pt; c = q.B[i]; } });
        return `n ≈ <b>${Math.round(Math.pow(10, b[0])).toLocaleString()}</b><br>n^(−ω): ${Math.pow(10, b[1]).toExponential(1)}<br>1/n: ${Math.pow(10, c[1]).toExponential(1)}`; }
    });
  }
  /* III.3.1 n-step TD on the 19-state random walk. */
  {
    const CV = 'var(--series1)';
    const mul = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const truth = Array.from({ length: 19 }, (_, i) => (i - 9) / 10);
    let memo = {};
    const sim = p => {
      const key = [p.n, p.a, p.e, p.seed].join('|'); if (memo.key === key) return memo.v;
      const rnd = mul(p.seed * 4099 + 11), V = new Float64Array(21), n = p.n, errs = [];
      for (let ep = 0; ep < p.e; ep++) {
        const S = [10], R = [0]; let T = Infinity;
        for (let t = 0; ; t++) {
          if (t < T) { const s2 = S[t] + (rnd() < 0.5 ? 1 : -1); S.push(s2); R.push(s2 === 0 ? -1 : s2 === 20 ? 1 : 0); if (s2 === 0 || s2 === 20) T = t + 1; }
          const tau = t - n + 1;
          if (tau >= 0) { let G = 0; for (let i = tau + 1; i <= Math.min(tau + n, T); i++) G += R[i]; if (tau + n < T) G += V[S[tau + n]]; V[S[tau]] += p.a * (G - V[S[tau]]); }
          if (tau === T - 1) break;
        }
        let e = 0; for (let i = 1; i <= 19; i++) e += (V[i] - truth[i - 1]) ** 2; errs.push(Math.sqrt(e / 19));
      }
      memo = { key, v: { V: Array.from(V.slice(1, 20)), err: errs[errs.length - 1], mean: errs.reduce((a, b) => a + b, 0) / errs.length } }; return memo.v;
    };
    W['rl-nstep'] = W.__line({
      prefix: 'rl-nstep',
      title: 'How far ahead should each update look?',
      sub: 'The 19-state random walk: start in the middle, exit left for −1 or right for +1. n-step TD moves $V(S_t)$ toward $n$ rewards plus $V(S_{t+n})$. Small $n$ bootstraps heavily; large $n$ approaches Monte Carlo.',
      legend: [['n-step TD estimate', CV], ['True values', 'var(--ink2)']],
      sliders: [{ id: 'rl-nstep-n', key: 'n', label: 'Steps n', min: 1, max: 64, step: 1, value: 4, fmt: v => v.toFixed(0) },
                { id: 'rl-nstep-a', key: 'a', label: 'Step size α', min: 0.01, max: 1, step: 0.01, value: 0.4, fmt: v => v.toFixed(2) },
                { id: 'rl-nstep-e', key: 'e', label: 'Episodes', min: 1, max: 100, step: 1, value: 10, fmt: v => v.toFixed(0) },
                { id: 'rl-nstep-seed', key: 'seed', label: 'Random seed', min: 1, max: 30, step: 1, value: 1, fmt: v => v.toFixed(0) }],
      x: p => [1, 19], xl: 'State', yl: 'Estimated value', xf: v => v.toFixed(0), yf: v => v.toFixed(1),
      ylim: p => [-1.1, 1.1],
      series: p => { const q = sim(p), xs = Array.from({ length: 19 }, (_, i) => i + 1);
        return [{ pts: xs.map((x, i) => [x, truth[i]]), color: 'var(--ink2)', width: 1.5, dash: '6 4' }, { pts: xs.map((x, i) => [x, q.V[i]]), color: CV, width: 2.5 }]; },
      marks: p => { const q = sim(p); return q.V.map((v, i) => ({ x: i + 1, y: v, color: CV })); },
      readout: p => { const q = sim(p); return [['RMS error after the last episode', fx(q.err, 3), true], ['RMS error averaged over episodes', fx(q.mean, 3)],
        ['Estimate of the leftmost state (true −0.9)', fx(q.V[0], 2)], ['Estimate of the rightmost state (true 0.9)', fx(q.V[18], 2)]]; },
      tip: (p, x) => { const q = sim(p), i = Math.max(0, Math.min(18, Math.round(x) - 1)); return `state <b>${i + 1}</b><br>true ${fx(truth[i], 2)}<br>estimate ${fx(q.V[i], 3)}`; }
    });
  }
  /* III.3.2 The weights that the lambda-return puts on n-step returns. */
  {
    const CB = 'var(--series1)', CF = 'var(--series2)';
    const wts = p => { const T = p.T, out = []; for (let n = 1; n < T; n++) out.push([n, (1 - p.l) * Math.pow(p.l, n - 1)]); return { nstep: out, full: Math.pow(p.l, T - 1) }; };
    W['rl-lambda'] = W.__line({
      prefix: 'rl-lambda',
      title: 'How does λ blend short and long returns?',
      sub: 'The λ-return averages all n-step returns with weights $(1-\\lambda)\\lambda^{n-1}$; the weight left over when the episode ends, $\\lambda^{T-t-1}$, goes to the full Monte Carlo return. λ = 0 gives one-step TD; λ = 1 gives Monte Carlo.',
      legend: [['Weight on the n-step return', CB], ['Weight on the full return', CF]],
      sliders: [{ id: 'rl-lambda-l', key: 'l', label: 'λ', min: 0, max: 1, step: 0.01, value: 0.8, fmt: v => v.toFixed(2) },
                { id: 'rl-lambda-T', key: 'T', label: 'Steps until the episode ends', min: 2, max: 60, step: 1, value: 20, fmt: v => v.toFixed(0) }],
      x: p => [0.5, p.T + 0.5], xl: 'n (steps before bootstrapping)', yl: 'Weight', xf: v => v.toFixed(0), yf: v => v.toFixed(2),
      ylim: p => { const q = wts(p); return [0, Math.max(q.full, 1 - p.l, 0.05) * 1.1]; },
      series: p => { const q = wts(p); const bars = []; q.nstep.forEach(([n, v]) => { bars.push({ pts: [[n, 0], [n, v]], color: CB, width: 7 }); });
        bars.push({ pts: [[p.T, 0], [p.T, q.full]], color: CF, width: 7 }); return bars; },
      marks: p => [],
      readout: p => { const q = wts(p); let mean = q.full * p.T; q.nstep.forEach(([n, v]) => { mean += n * v; });
        return [['Weight on the one-step return', fx(p.T > 1 ? 1 - p.l : 0, 3), true], ['Weight on the full return', fx(q.full, 3)],
                ['Average look-ahead (steps)', fx(mean, 1)], ['Look-ahead without an ending, 1/(1 − λ)', p.l < 1 ? fx(1 / (1 - p.l), 1) : '∞']]; },
      tip: (p, x) => { const n = Math.round(x), q = wts(p); const v = n >= p.T ? q.full : (1 - p.l) * Math.pow(p.l, n - 1); return `n = <b>${n}</b><br>weight ${fx(v, 3)}`; }
    });
  }
  /* IV.1.1 The TD fixed point versus the best fit with state aggregation, for cash flows with a mean-reverting state. */
  {
    const CV = 'var(--ink2)', CB = 'var(--series2)', CT = 'var(--series1)';
    const Phi = x => { const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x / 2); return x >= 0 ? (1 + y) / 2 : (1 - y) / 2; };
    const n = 81, sd = 0.4;
    const gauss = (A, b) => { const m = b.length; A = A.map(r => r.slice()); b = b.slice();
      for (let i = 0; i < m; i++) { let p = i; for (let k = i + 1; k < m; k++) if (Math.abs(A[k][i]) > Math.abs(A[p][i])) p = k;
        [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
        for (let k = i + 1; k < m; k++) { const f = A[k][i] / A[i][i]; if (!f) continue; for (let j = i; j < m; j++) A[k][j] -= f * A[i][j]; b[k] -= f * b[i]; } }
      const x = new Array(m).fill(0); for (let i = m - 1; i >= 0; i--) { let s = b[i]; for (let j = i + 1; j < m; j++) s -= A[i][j] * x[j]; x[i] = s / A[i][i]; } return x; };
    let memo = {};
    const solve = p => {
      const key = [p.g, p.rho, p.K].join('|'); if (memo.key === key) return memo.v;
      const x = Array.from({ length: n }, (_, i) => -3.5 * sd + 7 * sd * i / (n - 1)), h = x[1] - x[0], sig = sd * Math.sqrt(1 - p.rho * p.rho);
      const P = x.map(xi => x.map((xj, j) => { const hi = j === n - 1 ? 1 : Phi((xj + h / 2 - p.rho * xi) / sig), lo = j === 0 ? 0 : Phi((xj - h / 2 - p.rho * xi) / sig); return hi - lo; }));
      let mu = new Array(n).fill(1 / n); for (let it = 0; it < 400; it++) { const m2 = new Array(n).fill(0); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) m2[j] += mu[i] * P[i][j]; mu = m2; }
      const r = x.map(Math.exp), v = gauss(P.map((row, i) => row.map((q, j) => (i === j ? 1 : 0) - p.g * q)), r);
      const grp = new Array(n).fill(0); let c = 0, k = 0; for (let i = 0; i < n; i++) { grp[i] = Math.min(k, p.K - 1); c += mu[i]; if (c > (k + 1) / p.K) k++; }
      const K = p.K, mg = new Array(K).fill(0), bf = new Array(K).fill(0), b = new Array(K).fill(0), M = Array.from({ length: K }, () => new Array(K).fill(0));
      for (let i = 0; i < n; i++) { mg[grp[i]] += mu[i]; bf[grp[i]] += mu[i] * v[i]; b[grp[i]] += mu[i] * r[i]; for (let j = 0; j < n; j++) M[grp[i]][grp[j]] += mu[i] * P[i][j]; }
      const best = bf.map((q, g) => mg[g] > 0 ? q / mg[g] : 0);
      const A = M.map((row, g) => row.map((q, hh) => (g === hh ? mg[g] : 0) - p.g * q)), wtd = gauss(A, b);
      const mv = mu.reduce((s, m, i) => s + m * v[i], 0), err = f => Math.sqrt(mu.reduce((s, m, i) => s + m * (f(i) - v[i]) ** 2, 0)) / mv;
      memo = { key, v: { x, v, mu, grp, best, wtd, eb: err(i => best[grp[i]]), et: err(i => wtd[grp[i]]) } }; return memo.v;
    };
    W['rl-tdfix'] = W.__line({
      prefix: 'rl-tdfix',
      title: 'How far is the TD fixed point from the best fit?',
      sub: 'Cash flows $e^{x}$ with $x$ a mean-reverting AR(1) state (stationary sd 0.4), valued with discount factor $\\gamma$. States are aggregated into $K$ groups of equal probability; the best fit is the probability-weighted group average of the true value, while semi-gradient TD converges to the TD fixed point, which bootstraps across groups.',
      legend: [['True value', CV], ['Best fit (Monte Carlo limit)', CB], ['TD fixed point', CT]],
      sliders: [{ id: 'rl-tdfix-g', key: 'g', label: 'Discount factor γ', min: 0.5, max: 0.99, step: 0.01, value: 0.95, fmt: v => v.toFixed(2) },
                { id: 'rl-tdfix-rho', key: 'rho', label: 'Persistence ρ', min: 0, max: 0.98, step: 0.01, value: 0.9, fmt: v => v.toFixed(2) },
                { id: 'rl-tdfix-K', key: 'K', label: 'Groups K', min: 2, max: 20, step: 1, value: 5, fmt: v => v.toFixed(0) }],
      x: p => [-1.4, 1.4], xl: 'State x', yl: 'Value', xf: v => v.toFixed(1), yf: v => v.toFixed(0),
      ylim: p => { const q = solve(p); return [Math.min(...q.v) * 0.95, Math.max(...q.v) * 1.03]; },
      series: p => { const q = solve(p); return [{ pts: q.x.map((x, i) => [x, q.v[i]]), color: CV, width: 1.5 },
        { pts: q.x.map((x, i) => [x, q.best[q.grp[i]]]), color: CB, width: 2.2 }, { pts: q.x.map((x, i) => [x, q.wtd[q.grp[i]]]), color: CT, width: 2.2 }]; },
      marks: p => [],
      readout: p => { const q = solve(p); return [['TD error / best-fit error', fx(q.et / q.eb, 2), true], ['Relative error, best fit', pct(q.eb, 2)],
        ['Relative error, TD fixed point', pct(q.et, 2)], ['Bound 1/√(1 − γ²)', fx(1 / Math.sqrt(1 - p.g * p.g), 2)]]; },
      tip: (p, x) => { const q = solve(p); let i = 0; q.x.forEach((xx, j) => { if (Math.abs(xx - x) < Math.abs(q.x[i] - x)) i = j; });
        return `x = <b>${fx(q.x[i], 2)}</b><br>true ${fx(q.v[i], 2)}<br>best fit ${fx(q.best[q.grp[i]], 2)} · TD ${fx(q.wtd[q.grp[i]], 2)}`; }
    });
  }
  /* IV.1.2 Fitting a kinked value function with different feature families. */
  {
    const CV = 'var(--ink2)', CF = 'var(--series1)';
    const fams = ['polynomial', 'Fourier', 'radial basis', 'piecewise linear', 'aggregation'];
    const m = 301, ws = Array.from({ length: m }, (_, i) => 10 + 50 * i / (m - 1)), z = ws.map(w => (w - 10) / 50);
    const pw = (() => { const q = ws.map(x => Math.exp(-((Math.log(x) - Math.log(25)) ** 2) / (2 * 0.09)) / x), t = q.reduce((a, b) => a + b, 0); return q.map(v => v / t); })();
    const design = (k, n) => z.map(t => {
      if (k === 0) return Array.from({ length: n }, (_, j) => Math.cos(j * Math.acos(2 * t - 1)));          // Chebyshev form of a polynomial
      if (k === 1) return Array.from({ length: n }, (_, j) => Math.cos(Math.PI * j * t));
      const h = 1 / (n - 1);
      if (k === 2) return Array.from({ length: n }, (_, j) => Math.exp(-0.5 * ((t - j * h) / h) ** 2));
      if (k === 3) return Array.from({ length: n }, (_, j) => Math.max(0, 1 - Math.abs(t - j * h) / h));
      const g = Math.min(n - 1, Math.floor(t * n)); return Array.from({ length: n }, (_, j) => j === g ? 1 : 0); });
    const lsq = (X, y, wt) => {                      // weighted least squares by modified Gram-Schmidt
      const n = X[0].length, rows = X.length, Q = Array.from({ length: n }, (_, j) => X.map((r, i) => r[j] * Math.sqrt(wt[i]))), Rm = Array.from({ length: n }, () => new Array(n).fill(0)), keep = [];
      for (let j = 0; j < n; j++) { for (const k of keep) { let d = 0; for (let i = 0; i < rows; i++) d += Q[k][i] * Q[j][i]; Rm[k][j] = d; for (let i = 0; i < rows; i++) Q[j][i] -= d * Q[k][i]; }
        let nr = 0; for (let i = 0; i < rows; i++) nr += Q[j][i] ** 2; nr = Math.sqrt(nr); Rm[j][j] = nr; if (nr > 1e-10) { for (let i = 0; i < rows; i++) Q[j][i] /= nr; keep.push(j); } }
      const yb = y.map((v, i) => v * Math.sqrt(wt[i])), qty = new Array(n).fill(0); for (const k of keep) for (let i = 0; i < rows; i++) qty[k] += Q[k][i] * yb[i];
      const c = new Array(n).fill(0); for (let j = n - 1; j >= 0; j--) { if (!keep.includes(j)) continue; let sum = qty[j]; for (let k = j + 1; k < n; k++) sum -= Rm[j][k] * c[k]; c[j] = sum / Rm[j][j]; } return c; };
    const fit = p => { const k = Math.round(p.k) - 1, n = Math.round(p.n), v = ws.map(w => Math.max(w, p.r) / 0.05), X = design(k, n), c = lsq(X, v, pw);
      const f = X.map(r => r.reduce((a, b, j) => a + b * c[j], 0)); const mv = pw.reduce((a, q, i) => a + q * v[i], 0);
      const err = Math.sqrt(pw.reduce((a, q, i) => a + q * (f[i] - v[i]) ** 2, 0)) / mv; let mx = 0; f.forEach((q, i) => { mx = Math.max(mx, Math.abs(q - v[i]) / v[i]); }); return { v, f, err, mx }; };
    W['rl-basis'] = W.__line({
      prefix: 'rl-basis',
      title: 'Which features fit a kinked value function?',
      sub: 'The job-search value of an offer, $v(w) = \\max(w, \\bar w)/(1-\\beta)$ with $\\beta = 0.95$, has a kink at the reservation wage $\\bar w$. Features are fitted by least squares weighted by the density of offers. Global bases (polynomial, Fourier) smooth the kink; local ones (piecewise linear, aggregation) depend on where their knots fall.',
      legend: [['True value', CV], ['Best fit with the chosen features', CF]],
      sliders: [{ id: 'rl-basis-k', key: 'k', label: 'Features', min: 1, max: 5, step: 1, value: 1, fmt: v => fams[Math.round(v) - 1] },
                { id: 'rl-basis-n', key: 'n', label: 'Number of features', min: 2, max: 30, step: 1, value: 8, fmt: v => v.toFixed(0) },
                { id: 'rl-basis-r', key: 'r', label: 'Reservation wage w̄', min: 20, max: 50, step: 0.5, value: 33.5, fmt: v => v.toFixed(1) }],
      x: p => [10, 60], xl: 'Wage offer w', yl: 'Value', xf: v => v.toFixed(0), yf: v => v.toFixed(0),
      ylim: p => [p.r / 0.05 * 0.85, 60 / 0.05 * 1.03],
      series: p => { const q = fit(p); return [{ pts: ws.map((w, i) => [w, q.v[i]]), color: CV, width: 1.5 }, { pts: ws.map((w, i) => [w, q.f[i]]), color: CF, width: 2.3 }]; },
      marks: p => [],
      readout: p => { const q = fit(p); return [['Weighted relative error', pct(q.err, 2), true], ['Largest relative error', pct(q.mx, 2)],
        ['Feature family', fams[Math.round(p.k) - 1]], ['Parameters', Math.round(p.n).toString()]]; },
      tip: (p, x) => { const q = fit(p); let i = 0; ws.forEach((w, j) => { if (Math.abs(w - x) < Math.abs(ws[i] - x)) i = j; }); return `w = <b>${fx(ws[i], 1)}</b><br>true ${fx(q.v[i], 0)}<br>fit ${fx(q.f[i], 1)}`; }
    });
  }
  /* IV.1.3 Fitted value iteration on the two-state example: least squares, weighted least squares and an averager. */
  {
    const CL = 'var(--series2)', CA = 'var(--series1)';
    const fac = p => p.g * p.k * (p.q + (1 - p.q) * p.k) / (p.q + (1 - p.q) * p.k * p.k);
    W['rl-fvi'] = W.__line({
      prefix: 'rl-fvi',
      title: 'When does fitted value iteration blow up?',
      sub: 'Two states with features $1$ and $k$ share one weight $w$; both move to state 2 with reward 0, so the true value is 0. Each iteration fits the targets $\\gamma k w$ by least squares, giving share $q$ of the fitting weight to state 1. An averager instead gives both states one shared value.',
      legend: [['Least squares', CL], ['Averager (state aggregation)', CA]],
      sliders: [{ id: 'rl-fvi-g', key: 'g', label: 'Discount factor γ', min: 0.5, max: 0.99, step: 0.01, value: 0.9, fmt: v => v.toFixed(2) },
                { id: 'rl-fvi-k', key: 'k', label: 'Feature of state 2, k', min: 1, max: 5, step: 0.1, value: 2, fmt: v => v.toFixed(1) },
                { id: 'rl-fvi-q', key: 'q', label: 'Fitting weight on state 1, q', min: 0, max: 0.9, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) }],
      x: p => [0, 60], xl: 'Iteration', yl: 'Weight w (log₁₀ scale)', xf: v => v.toFixed(0), yf: v => '10' + String(Math.round(v)).split('').map(ch => ({ '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' })[ch] || ch).join(''),
      ylim: p => [-6, 6],
      series: p => { const f = fac(p), L = [], A = []; for (let i = 0; i <= 60; i++) { L.push([i, Math.max(-6, Math.min(6, i * Math.log10(f)))]); A.push([i, Math.max(-6, i * Math.log10(p.g))]); }
        return [{ pts: A, color: CA, width: 2, dash: '5 4' }, { pts: L, color: CL, width: 2.5 }]; },
      marks: p => [],
      readout: p => { const f = fac(p); return [['Growth factor per iteration', fx(f, 3), true], ['Verdict', f > 1 ? 'diverges' : 'converges'],
        ['Averager factor γ', fx(p.g, 3)], ['Diverges for γ above', p.g / f < 1 ? fx(p.g / f, 3) : 'never']]; },
      tip: (p, x) => { const i = Math.round(x), f = fac(p); return `iteration <b>${i}</b><br>least squares w = ${Math.pow(f, i).toExponential(1)}<br>averager w = ${Math.pow(p.g, i).toExponential(1)}`; }
    });
  }
  /* IV.1.4 Mountain car: why the car must first back away from the goal. */
  {
    const CF = 'var(--series2)', CP = 'var(--series1)';
    const sim = (x0, pw, rule, T) => { let x = x0, v = 0; const pts = [[0, x]]; let hit = null;
      for (let t = 1; t <= T; t++) { const a = rule === 0 ? 1 : (v >= 0 ? 1 : -1);
        v = Math.max(-0.07, Math.min(0.07, v + pw * a - 0.0025 * Math.cos(3 * x))); x += v; if (x < -1.2) { x = -1.2; v = 0; }
        if (x >= 0.5) { x = 0.5; pts.push([t, x]); hit = t; break; } pts.push([t, x]); }
      return { pts, hit }; };
    const minpow = x0 => { let lo = 0.0005, hi = 0.004; if (sim(x0, hi, 0, 3000).hit === null) return null;
      for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (sim(x0, m, 0, 3000).hit === null) lo = m; else hi = m; } return hi; };
    W['rl-mcar'] = W.__line({
      prefix: 'rl-mcar',
      title: 'Why the car must first drive away from the goal',
      sub: 'The mountain car: velocity changes by $0.001\\,a - 0.0025\\cos(3x)$ with throttle $a \\in \\{-1, 0, 1\\}$, and the goal is the hilltop at $x = 0.5$. Full throttle towards the goal stalls on the slope; pushing in the direction of motion pumps energy into the swing, as the learned policy does.',
      legend: [['Full throttle towards the goal', CF], ['Push in the direction of motion', CP]],
      sliders: [{ id: 'rl-mcar-p', key: 'p', label: 'Engine power (× 0.001)', min: 0.5, max: 2.5, step: 0.05, value: 1, fmt: v => v.toFixed(2) },
                { id: 'rl-mcar-x', key: 'x', label: 'Starting position', min: -1.1, max: 0.3, step: 0.05, value: -0.5, fmt: v => v.toFixed(2) }],
      x: p => [0, 300], xl: 'Time step', yl: 'Position', xf: v => v.toFixed(0), yf: v => v.toFixed(1),
      ylim: p => [-1.25, 0.6],
      series: p => [{ pts: [[0, 0.5], [300, 0.5]], color: 'var(--ink2)', width: 1, dash: '3 3' },
        { pts: sim(p.x, p.p / 1000, 0, 300).pts, color: CF, width: 2.2 }, { pts: sim(p.x, p.p / 1000, 1, 300).pts, color: CP, width: 2.2 }],
      marks: p => [],
      readout: p => { const f = sim(p.x, p.p / 1000, 0, 3000).hit, q = sim(p.x, p.p / 1000, 1, 3000).hit, m = minpow(p.x);
        return [['Steps to the goal, pumping', q === null ? 'never' : String(q), true], ['Steps to the goal, full throttle', f === null ? 'never (stalls)' : String(f)],
                ['Power needed for full throttle', m === null ? 'above 4.0' : fx(m * 1000, 2) + ' × 0.001']]; },
      tip: (p, x) => { const t = Math.round(x), a = sim(p.x, p.p / 1000, 0, t).pts, b = sim(p.x, p.p / 1000, 1, t).pts;
        return `step <b>${t}</b><br>full throttle x = ${fx(a[a.length - 1][1], 3)}<br>pumping x = ${fx(b[b.length - 1][1], 3)}`; }
    });
  }
  /* IV.1.5 Off-policy evaluation of a restocking rule: when does semi-gradient TD diverge? (expected updates) */
  {
    const CO = 'var(--series2)', CE = 'var(--series1)', CN = 'var(--series3)';
    const S = 10, pd = []; { let p = Math.exp(-3), c = 0; for (let k = 0; k <= 40; k++) { pd.push(p); c += p; p *= 3 / (k + 1); } pd[40] += 1 - c; }
    const P = [], R = [];
    for (let s = 0; s <= S; s++) { P.push([]); R.push([]);
      for (let a = 0; a <= S - s; a++) { const row = new Array(S + 1).fill(0); let r = 0; const y = s + a;
        for (let d = 0; d <= 40; d++) { const sales = Math.min(d, y); row[y - sales] += pd[d]; r += pd[d] * (2 * sales - 0.1 * (y - sales)); }
        P[s].push(row); R[s].push(r - a - (a > 0 ? 1 : 0)); } }
    const pi = s => s < 3 ? 7 - s : 0, X = [...Array(S + 1).keys()].map(s => [0, 5, 10].map(c => Math.exp(-(s - c) * (s - c) / 50)));
    const Ppi = [...Array(S + 1).keys()].map(s => P[s][pi(s)]), Rpi = [...Array(S + 1).keys()].map(s => R[s][pi(s)]);
    const gaussS = (A, b) => { const n = b.length, M = A.map((r, i) => [...r, b[i]]);
      for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; [M[c], M[p]] = [M[p], M[c]];
        for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let j = c; j <= n; j++) M[r][j] -= f * M[c][j]; } }
      return M.map((r, i) => r[n] / r[i]); };
    const statd = T => { let m = new Array(S + 1).fill(1 / (S + 1)); for (let it = 0; it < 3000; it++) { const m2 = new Array(S + 1).fill(0); for (let i = 0; i <= S; i++) for (let j = 0; j <= S; j++) m2[j] += m[i] * T[i][j]; m = m2; } return m; };
    const mu = statd(Ppi);
    let memo = {};
    const solve = p => { const key = p.e + '|' + p.g; if (memo.key === key) return memo.v;
      const v = gaussS(Ppi.map((r, i) => r.map((q, j) => (i === j ? 1 : 0) - p.g * q)), Rpi);
      const Pb = [...Array(S + 1).keys()].map(s => { const row = new Array(S + 1).fill(0); const a0 = pi(s);
        for (let j = 0; j <= S; j++) row[j] = a0 === 0 ? P[s][0][j] : (1 - p.e) * P[s][0][j] + p.e * P[s][a0][j]; return row; });
      const db = statd(Pb), f = gaussS(Ppi.map((r, i) => r.map((q, j) => 0)).map((r, i) => r.map((_, j) => (i === j ? 1 : 0) - p.g * Ppi[j][i])), db);
      const mv = mu.reduce((a, m, i) => a + m * v[i], 0), ve = w => Math.sqrt(mu.reduce((a, m, i) => a + m * (X[i][0] * w[0] + X[i][1] * w[1] + X[i][2] * w[2] - v[i]) ** 2, 0)) / mv;
      const run = (wt, al) => { let w = [0, 0, 0]; const out = [];
        for (let k = 0; k <= 4000; k++) { if (k % 40 === 0) out.push([k, Math.max(-4, Math.min(4, Math.log10(Math.max(1e-6, ve(w)))))]);
          const vh = X.map(x => x[0] * w[0] + x[1] * w[1] + x[2] * w[2]); const g = [0, 0, 0];
          for (let s = 0; s <= S; s++) { let e = Rpi[s] - vh[s]; for (let j = 0; j <= S; j++) e += p.g * Ppi[s][j] * vh[j]; for (let i = 0; i < 3; i++) g[i] += wt[s] * e * X[s][i]; }
          for (let i = 0; i < 3; i++) w[i] += al * g[i]; if (!isFinite(w[0]) || Math.abs(w[0]) > 1e12) { out.push([k, 4]); break; } }
        return { out, w }; };
      const fsum = f.reduce((a, b) => a + b, 0);
      const off = run(db, 2), on = run(mu, 2), em = run(f.map(x => x / fsum), 2 * (1 - p.g) > 0 ? 2 : 2);
      memo = { key, v: { off, on, em, db } }; return memo.v; };
    W['rl-offstore'] = W.__line({
      prefix: 'rl-offstore',
      title: 'Valuing a restocking rule from a forgetful manager\'s history',
      sub: 'The store of I.3.1 and its (3, 7) restocking rule, valued from data in which the manager follows the rule only on a share of days and otherwise orders nothing. Three smooth features, expected updates (no sampling noise). Off-policy semi-gradient TD weights states by how often the history visits them; the emphatic version reweights them towards the rule\'s own distribution.',
      legend: [['Off-policy semi-gradient TD', CO], ['Emphatic TD (normalized weights)', CE], ['On-policy TD (data from the rule)', CN]],
      sliders: [{ id: 'rl-offstore-e', key: 'e', label: 'Share of days the rule is followed', min: 0.02, max: 1, step: 0.02, value: 0.1, fmt: v => v.toFixed(2) },
                { id: 'rl-offstore-g', key: 'g', label: 'Discount factor γ', min: 0.8, max: 0.995, step: 0.005, value: 0.99, fmt: v => v.toFixed(3) }],
      x: p => [0, 4000], xl: 'Expected updates', yl: 'Relative error (log₁₀)', xf: v => v.toFixed(0), yf: v => v.toFixed(0),
      ylim: p => [-3, 4],
      series: p => { const q = solve(p); return [{ pts: q.on.out, color: CN, width: 1.5, dash: '5 4' }, { pts: q.em.out, color: CE, width: 2 }, { pts: q.off.out, color: CO, width: 2.5 }]; },
      marks: p => [],
      readout: p => { const q = solve(p), last = a => a.out[a.out.length - 1][1];
        return [['Off-policy TD', last(q.off) >= 3.9 ? 'diverges' : pct(Math.pow(10, last(q.off)), 1) + ' error', true], ['Emphatic TD', pct(Math.pow(10, last(q.em)), 1) + ' error'],
                ['On-policy TD', pct(Math.pow(10, last(q.on)), 1) + ' error'], ['Days with an empty shelf in the data', pct(q.db[0], 0)]]; },
      tip: (p, x) => { const q = solve(p), k = Math.round(x / 40), g = a => a.out[Math.min(k, a.out.length - 1)][1];
        return `update <b>${k * 40}</b><br>off-policy 10^${fx(g(q.off), 1)}<br>emphatic 10^${fx(g(q.em), 1)}`; }
    });
  }
  /* IV.2.1 A one-layer ReLU network as a sum of hinges whose breakpoints are chosen to fit, against a polynomial. */
  {
    const CT = 'var(--ink2)', CR = 'var(--series1)', CP = 'var(--series2)';
    const targets = ['job seeker', 'shutdown option', 'smooth curve'];
    const tf = [w => Math.max(w, 33.45) / 0.05, w => 20 * Math.max(Math.exp(0.05 * (w - 30)) - 1, 0) + 0.5 * w, w => 100 * Math.exp(0.04 * (w - 35))];
    const xs = Array.from({ length: 201 }, (_, i) => 10 + 50 * i / 200);
    const lsq = (cols, y) => { const k = cols.length, A = Array.from({ length: k }, () => new Array(k + 1).fill(0));
      for (let i = 0; i < k; i++) { for (let j = 0; j < k; j++) { let s = 0; for (let t = 0; t < y.length; t++) s += cols[i][t] * cols[j][t]; A[i][j] = s + (i === j ? 1e-9 : 0); }
        let s = 0; for (let t = 0; t < y.length; t++) s += cols[i][t] * y[t]; A[i][k] = s; }
      for (let c = 0; c < k; c++) { let p = c; for (let r = c + 1; r < k; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; [A[c], A[p]] = [A[p], A[c]];
        for (let r = 0; r < k; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let j = c; j <= k; j++) A[r][j] -= f * A[c][j]; } }
      const b = A.map((r, i) => r[k] / r[i]); return xs.map((_, t) => cols.reduce((s, col, i) => s + b[i] * col[t], 0)); };
    const rmse = (f, y) => Math.sqrt(f.reduce((s, v, t) => s + (v - y[t]) ** 2, 0) / y.length) / (y.reduce((a, b) => a + b, 0) / y.length);
    let memo = {};
    const solve = p => { const key = p.f + '|' + p.n; if (memo.key === key) return memo.v;
      const y = xs.map(tf[p.f]), u = xs.map(w => (w - 35) / 25);
      const poly = []; for (let k = 0; k <= p.n; k++) poly.push(u.map(z => Math.cos(k * Math.acos(Math.max(-1, Math.min(1, z))))));
      const pf = lsq(poly, y);
      const base = [xs.map(() => 1), xs.map(w => w)], knots = [], cand = Array.from({ length: 99 }, (_, i) => 10.5 + 0.5 * i);
      let rf = lsq(base, y);
      for (let k = 0; k < p.n - 1; k++) { let best = null;
        for (const c of cand) { if (knots.includes(c)) continue; const cols = [...base, ...knots.map(q => xs.map(w => Math.max(w - q, 0))), xs.map(w => Math.max(w - c, 0))];
          const f = lsq(cols, y), e = rmse(f, y); if (!best || e < best.e) best = { c, e, f }; }
        knots.push(best.c); rf = best.f; }
      memo = { key, v: { y, pf, rf, knots, ep: rmse(pf, y), er: rmse(rf, y) } }; return memo.v; };
    W['rl-relu'] = W.__line({
      prefix: 'rl-relu',
      title: 'Networks put their breakpoints where the function bends',
      sub: 'A one-layer ReLU network is a sum of hinges $\\max(w - c_j, 0)$. The functions are the job seeker\'s value $\\max(w, 33.45)/(1-\\beta)$, the value of a firm that shuts down when demand is low, and a smooth exponential. Here the hinge locations $c_j$ are chosen one at a time to cut the fitting error most, as training would move them, and compared with a Chebyshev polynomial with the same number of coefficients.',
      legend: [['Target', CT], ['ReLU network (n units)', CR], ['Chebyshev polynomial (n + 1 terms)', CP]],
      sliders: [{ id: 'rl-relu-f', key: 'f', label: 'Function', min: 0, max: 2, step: 1, value: 0, fmt: v => targets[Math.round(v)] },
                { id: 'rl-relu-n', key: 'n', label: 'Units n', min: 1, max: 12, step: 1, value: 3, fmt: v => v.toFixed(0) }],
      x: p => [10, 60], xl: 'Wage offer or demand state', yl: 'Value', xf: v => v.toFixed(0), yf: v => v.toFixed(0),
      ylim: p => { const q = solve(p); return [Math.min(...q.y) * 0.9, Math.max(...q.y) * 1.05]; },
      series: p => { const q = solve(p); return [{ pts: xs.map((x, i) => [x, q.y[i]]), color: CT, width: 3 },
        { pts: xs.map((x, i) => [x, q.pf[i]]), color: CP, width: 1.8, dash: '5 4' }, { pts: xs.map((x, i) => [x, q.rf[i]]), color: CR, width: 2 }]; },
      marks: p => { const q = solve(p); return q.knots.map(k => ({ x: k, y: q.rf[Math.round((k - 10) / 50 * 200)], color: CR })); },
      readout: p => { const q = solve(p); return [['Error, ReLU network', pct(q.er, 2), true], ['Error, polynomial', pct(q.ep, 2)],
        ['Breakpoints', q.knots.length ? q.knots.map(k => k.toFixed(1)).join(', ') : 'none (a line)']]; },
      tip: (p, x) => { const q = solve(p); let i = Math.round((x - 10) / 50 * 200); i = Math.max(0, Math.min(200, i));
        return `w = <b>${fx(xs[i], 1)}</b><br>target ${fx(q.y[i], 1)}<br>network ${fx(q.rf[i], 1)} · polynomial ${fx(q.pf[i], 1)}`; }
    });
  }
  /* IV.2.2 Why experience replay helps: the effective sample size of a minibatch of correlated transitions. */
  {
    const CS = 'var(--series2)', CB = 'var(--series1)';
    const essSeq = (n, r) => { let s = n; for (let k = 1; k < n; k++) s += 2 * (n - k) * Math.pow(r, k); return n * n / s; };
    const essBuf = (n, r, N) => { if (r <= 0) return n; const A = r * (1 - Math.pow(r, N - 1)) / (1 - r), Bk = r * (1 - N * Math.pow(r, N - 1) + (N - 1) * Math.pow(r, N)) / ((1 - r) * (1 - r));
      const rbar = 2 * (N * A - Bk) / (N * (N - 1)); return n / (1 + (n - 1) * rbar); };
    W['rl-replay'] = W.__line({
      prefix: 'rl-replay',
      title: 'How much information is in a minibatch?',
      sub: 'Transitions from consecutive steps are correlated when the state is persistent, here with autocorrelation $\\rho$ between neighbouring steps. The effective sample size of a minibatch counts how many independent transitions it is worth: drawn from the last $n$ steps it carries little information, drawn at random from a replay buffer of the last $N$ steps it carries almost a full minibatch.',
      legend: [['Last n steps (no replay)', CS], ['Random draw from the buffer', CB]],
      sliders: [{ id: 'rl-replay-n', key: 'n', label: 'Minibatch size n', min: 8, max: 256, step: 8, value: 64, fmt: v => v.toFixed(0) },
                { id: 'rl-replay-N', key: 'N', label: 'Buffer size N (thousands)', min: 1, max: 100, step: 1, value: 50, fmt: v => v.toFixed(0) },
                { id: 'rl-replay-r', key: 'r', label: 'Autocorrelation ρ', min: 0, max: 0.99, step: 0.01, value: 0.8, fmt: v => v.toFixed(2) }],
      x: p => [0, 0.99], xl: 'Autocorrelation between consecutive transitions ρ', yl: 'Effective sample size', xf: v => v.toFixed(1), yf: v => v.toFixed(0),
      ylim: p => [0, p.n * 1.05],
      series: p => { const xs = Array.from({ length: 100 }, (_, i) => 0.99 * i / 99);
        return [{ pts: xs.map(r => [r, essSeq(p.n, r)]), color: CS, width: 2.5 }, { pts: xs.map(r => [r, essBuf(p.n, r, p.N * 1000)]), color: CB, width: 2.5 }]; },
      marks: p => [{ x: p.r, y: essSeq(p.n, p.r), color: CS }, { x: p.r, y: essBuf(p.n, p.r, p.N * 1000), color: CB }],
      readout: p => [['Effective size, replay', fx(essBuf(p.n, p.r, p.N * 1000), 1), true], ['Effective size, last n steps', fx(essSeq(p.n, p.r), 1)],
                     ['Approximation n(1 − ρ)/(1 + ρ)', fx(p.n * (1 - p.r) / (1 + p.r), 1)]],
      tip: (p, x) => `ρ = <b>${fx(x, 2)}</b><br>last n steps ${fx(essSeq(p.n, x), 1)}<br>replay ${fx(essBuf(p.n, x, p.N * 1000), 1)}`
    });
  }
  /* IV.2.3 Overestimation of the best value from approximation error, and the double estimator. */
  {
    const CT = 'var(--ink)', CS = 'var(--series2)', CD = 'var(--series1)';
    const G = Array.from({ length: 121 }, (_, i) => -6 + 12 * i / 120), TR = G.map(Math.sin);
    const prng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const cheb = (x, d) => { const T = [1, x]; for (let j = 2; j <= d; j++) T.push(2 * x * T[j - 1] - T[j - 2]); return T.slice(0, d + 1); };
    const fit = (rnd, m, d, sd) => { const n = d + 1, A = Array.from({ length: n }, () => new Array(n + 1).fill(0));
      for (let i = 0; i < m; i++) { const x = -6 + 12 * rnd(), u1 = Math.max(rnd(), 1e-12), y = Math.sin(x) + sd * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * rnd()), T = cheb(x / 6, d);
        for (let a = 0; a < n; a++) { for (let b = 0; b < n; b++) A[a][b] += T[a] * T[b]; A[a][n] += T[a] * y; } }
      for (let a = 0; a < n; a++) A[a][a] += 1e-9;
      for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; [A[c], A[p]] = [A[p], A[c]];
        for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let j = c; j <= n; j++) A[r][j] -= f * A[c][j]; } }
      const w = A.map((r, i) => r[n] / r[i]); return G.map(g => Math.max(-10, Math.min(10, cheb(g / 6, d).reduce((s, t, i) => s + t * w[i], 0)))); };
    let memo = {};
    const solve = p => { const key = [p.k, p.m, p.sd, p.d].join('|'); if (memo.key === key) return memo.v;
      let bs = 0, bd = 0, ex = null; const R = 30;
      for (let r = 0; r < R; r++) { const rnd = prng(1000 + r); const qa = [], qb = [];
        for (let a = 0; a < p.k; a++) qa.push(fit(rnd, p.m, p.d, p.sd)); for (let a = 0; a < p.k; a++) qb.push(fit(rnd, p.m, p.d, p.sd));
        const single = G.map((_, i) => Math.max(...qa.map(q => q[i]))), dbl = G.map((_, i) => { let b = 0; for (let a = 1; a < p.k; a++) if (qa[a][i] > qa[b][i]) b = a; return qb[b][i]; });
        bs += single.reduce((s, v, i) => s + v - TR[i], 0) / G.length / R; bd += dbl.reduce((s, v, i) => s + v - TR[i], 0) / G.length / R;
        if (r === 0) ex = { qa, single, dbl }; }
      memo = { key, v: { bs, bd, ex } }; return memo.v; };
    W['rl-double'] = W.__line({
      prefix: 'rl-double',
      title: 'Why the maximum of estimates is too high',
      sub: 'Every project has the same true value $\\sin(s)$. Each project\'s value is estimated by a Chebyshev polynomial fitted to noisy observations at random states. Taking the largest estimate selects the project whose errors happen to be positive; the double estimator chooses with one set of fits and evaluates with an independent second set.',
      legend: [['True value', CT], ['Single: largest estimate', CS], ['Double: independent estimate', CD]],
      sliders: [{ id: 'rl-double-k', key: 'k', label: 'Projects (actions)', min: 1, max: 30, step: 1, value: 10, fmt: v => v.toFixed(0) },
                { id: 'rl-double-m', key: 'm', label: 'Observations per project', min: 8, max: 100, step: 2, value: 20, fmt: v => v.toFixed(0) },
                { id: 'rl-double-d', key: 'd', label: 'Polynomial degree', min: 1, max: 8, step: 1, value: 5, fmt: v => v.toFixed(0) },
                { id: 'rl-double-sd', key: 'sd', label: 'Noise in observations', min: 0, max: 0.5, step: 0.05, value: 0.1, fmt: v => v.toFixed(2) }],
      x: p => [-6, 6], xl: 'State s', yl: 'Value', xf: v => v.toFixed(0), yf: v => v.toFixed(1), ylim: p => [-2.5, 3.5],
      series: p => { const q = solve(p);
        return [...q.ex.qa.slice(0, 12).map(c => ({ pts: G.map((g, i) => [g, c[i]]), color: 'var(--grid)', width: 1 })),
          { pts: G.map((g, i) => [g, TR[i]]), color: CT, width: 2.5 }, { pts: G.map((g, i) => [g, q.ex.dbl[i]]), color: CD, width: 1.6 },
          { pts: G.map((g, i) => [g, q.ex.single[i]]), color: CS, width: 2.2 }]; },
      marks: p => [],
      readout: p => { const q = solve(p); return [['Average overestimate, single', fx(q.bs, 3), true], ['Average overestimate, double', fx(q.bd, 3)]]; },
      tip: (p, x) => { const q = solve(p); let i = Math.round((x + 6) / 12 * 120); i = Math.max(0, Math.min(120, i));
        return `s = <b>${fx(G[i], 2)}</b><br>true ${fx(TR[i], 2)}<br>single ${fx(q.ex.single[i], 2)} · double ${fx(q.ex.dbl[i], 2)}`; }
    });
  }
  /* IV.2.4 The distribution of a discounted sum of coin-flip rewards, and its categorical (C51) approximation. */
  {
    const CE = 'var(--ink)', CC = 'var(--series2)';
    let memo = {};
    const solve = p => { const key = [p.g, p.p, p.K].join('|'); if (memo.key === key) return memo.v;
      const vmax = 1 / (1 - p.g), B = 800, h = vmax / B; let f = new Float64Array(B + 1); f[0] = 1;
      for (let it = 0; it < 200; it++) { const nf = new Float64Array(B + 1);     /* Z = R + gamma Z', R in {0, 1} */
        for (let i = 0; i <= B; i++) { if (f[i] < 1e-15) continue; for (const [r, pr] of [[0, 1 - p.p], [1, p.p]]) {
          const x = (r + p.g * i * h) / h, l = Math.floor(x), u = Math.min(l + 1, B), w = x - l; nf[Math.min(l, B)] += pr * f[i] * (1 - w); if (u !== l) nf[u] += pr * f[i] * w; } }
        f = nf; }
      const K = p.K, z = Array.from({ length: K }, (_, k) => vmax * k / (K - 1)), dz = z[1] - z[0]; let q = new Float64Array(K); q[0] = 1;
      for (let it = 0; it < 300; it++) { const nq = new Float64Array(K);
        for (let k = 0; k < K; k++) { if (q[k] < 1e-15) continue; for (const [r, pr] of [[0, 1 - p.p], [1, p.p]]) {
          const b = Math.min(r + p.g * z[k], vmax) / dz, l = Math.floor(b), u = Math.min(l + 1, K - 1), w = b - l; nq[l] += pr * q[k] * (l === u ? 1 : 1 - w); if (u !== l) nq[u] += pr * q[k] * w; } }
        q = nq; }
      let c = 0; const exact = []; for (let i = 0; i <= B; i++) { c += f[i]; exact.push([i * h, c]); }
      let cc = 0; const cat = []; for (let k = 0; k < K; k++) { cat.push([z[k], cc]); cc += q[k]; cat.push([z[k], cc]); } cat.push([vmax, 1]);
      let w1 = 0, ci = 0; for (let i = 0; i <= B; i++) { const x = i * h; let Fc = 0; for (let k = 0; k < K; k++) if (z[k] <= x + 1e-12) Fc += q[k]; ci += f[i]; w1 += Math.abs(ci - Fc) * h; }
      const sd = Math.sqrt(p.p * (1 - p.p) / (1 - p.g * p.g));
      memo = { key, v: { exact, cat, w1, vmax, mean: p.p / (1 - p.g), sd } }; return memo.v; };
    W['rl-dist'] = W.__line({
      prefix: 'rl-dist',
      title: 'One mean, many distributions',
      sub: 'Each period pays 1 with probability $p$ and 0 otherwise, and the return is the discounted sum $Z = \\sum_t\\gamma^t R_t$, which satisfies $Z \\overset{D}{=} R + \\gamma Z\'$. Its mean is $p/(1-\\gamma)$, but its distribution changes shape with $\\gamma$: for $\\gamma < 1/2$ it lives on a Cantor-like set, for $\\gamma = 1/2$ and $p = 1/2$ it is uniform. The categorical approximation with $K$ atoms is the fixed point of the projected distributional Bellman operator.',
      legend: [['Exact distribution (CDF)', CE], ['Categorical, K atoms', CC]],
      sliders: [{ id: 'rl-dist-g', key: 'g', label: 'Discount factor γ', min: 0.2, max: 0.95, step: 0.01, value: 0.4, fmt: v => v.toFixed(2) },
                { id: 'rl-dist-p', key: 'p', label: 'Probability of a payment p', min: 0.1, max: 0.9, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'rl-dist-K', key: 'K', label: 'Atoms K', min: 3, max: 101, step: 2, value: 21, fmt: v => v.toFixed(0) }],
      x: p => [0, 1 / (1 - p.g)], xl: 'Discounted return', yl: 'Cumulative probability', xf: v => v.toFixed(1), yf: v => v.toFixed(1), ylim: p => [0, 1.02],
      series: p => { const q = solve(p); return [{ pts: q.exact, color: CE, width: 2.2 }, { pts: q.cat, color: CC, width: 1.6 }]; },
      marks: p => [],
      readout: p => { const q = solve(p); return [['Mean p/(1 − γ)', fx(q.mean, 3), true], ['Standard deviation', fx(q.sd, 3)], ['Wasserstein-1 error of K atoms', fx(q.w1, 3)]]; },
      tip: (p, x) => { const q = solve(p); let i = Math.round(x / q.vmax * 800); i = Math.max(0, Math.min(800, i)); return `return ≤ <b>${fx(x, 2)}</b><br>probability ${fx(q.exact[i][1], 3)}`; }
    });
  }
  /* V.1.1 The short corridor: why a stochastic policy can beat every deterministic and epsilon-greedy one. */
  {
    const CJ = 'var(--ink)', CE = 'var(--series2)';
    const val = p => { const A = [[p, -p, 0], [-p, 1, -(1 - p)], [0, -(1 - p), 1]], b = [-1, -1, -1], M = A.map((r, i) => [...r, b[i]]);
      for (let c = 0; c < 3; c++) { let q = c; for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[q][c])) q = r; [M[c], M[q]] = [M[q], M[c]];
        for (let r = 0; r < 3; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let j = c; j <= 3; j++) M[r][j] -= f * M[c][j]; } }
      return M[0][3] / M[0][0]; };
    const ps = Array.from({ length: 197 }, (_, i) => 0.01 + 0.98 * i / 196), Js = ps.map(val);
    let best = 0; for (let i = 1; i < Js.length; i++) if (Js[i] > Js[best]) best = i;
    W['rl-corridor'] = W.__line({
      prefix: 'rl-corridor',
      title: 'When randomizing is optimal',
      sub: 'Three states look the same to the agent, and in the second the actions are reversed; each step costs 1. A deterministic policy never reaches the goal, an ε-greedy policy is stuck near $p = \\varepsilon/2$ or $1 - \\varepsilon/2$, and the best policy chooses right with probability about 0.59.',
      legend: [['Value of the start state', CJ], ['ε-greedy policies', CE]],
      sliders: [{ id: 'rl-corridor-p', key: 'p', label: 'Probability of right, p', min: 0.01, max: 0.99, step: 0.01, value: 0.59, fmt: v => v.toFixed(2) },
                { id: 'rl-corridor-e', key: 'e', label: 'ε for ε-greedy', min: 0.02, max: 0.5, step: 0.01, value: 0.1, fmt: v => v.toFixed(2) }],
      x: p => [0, 1], xl: 'Probability of choosing right, p', yl: 'Value', xf: v => v.toFixed(1), yf: v => v.toFixed(0), ylim: p => [-100, 0],
      series: p => [{ pts: ps.map((q, i) => [q, Math.max(-100, Js[i])]), color: CJ, width: 2.2 }],
      marks: p => [{ x: p.p, y: Math.max(-100, val(p.p)), color: 'var(--series1)' }, { x: p.e / 2, y: Math.max(-100, val(p.e / 2)), color: CE }, { x: 1 - p.e / 2, y: Math.max(-100, val(1 - p.e / 2)), color: CE }],
      readout: p => [['Value at p', fx(val(p.p), 2), true], ['Best value (p ≈ ' + fx(ps[best], 2) + ')', fx(Js[best], 2)],
        ['Best ε-greedy', fx(Math.max(val(p.e / 2), val(1 - p.e / 2)), 2)], ['If the states could be told apart', '−3']],
      tip: (p, x) => `p = <b>${fx(x, 2)}</b><br>value ${fx(val(Math.min(0.99, Math.max(0.01, x))), 2)}`
    });
  }
  /* V.1.2 Generalized advantage estimation: how lambda spreads weight over future TD errors and n-step advantages. */
  {
    const CT = 'var(--series1)', CN = 'var(--series2)';
    W['rl-gae'] = W.__line({
      prefix: 'rl-gae',
      title: 'How far ahead does the advantage look?',
      sub: 'The generalized advantage $\\hat A_t = \\sum_k(\\gamma\\lambda)^k\\delta_{t+k}$ weights future TD errors by $(\\gamma\\lambda)^k$, which is the same as averaging $n$-step advantages with weights $(1-\\lambda)\\lambda^{n-1}$. Small $\\lambda$ leans on the critic (low variance, biased if the critic is wrong); $\\lambda = 1$ uses the whole observed return (unbiased, noisy).',
      legend: [['Weight on the TD error k steps ahead', CT], ['Weight on the n-step advantage', CN]],
      sliders: [{ id: 'rl-gae-l', key: 'l', label: 'λ', min: 0, max: 1, step: 0.01, value: 0.95, fmt: v => v.toFixed(2) },
                { id: 'rl-gae-g', key: 'g', label: 'Discount factor γ', min: 0.8, max: 0.999, step: 0.001, value: 0.96, fmt: v => v.toFixed(3) }],
      x: p => [0, 60], xl: 'Steps ahead (k, or n − 1)', yl: 'Weight', xf: v => v.toFixed(0), yf: v => v.toFixed(2), ylim: p => [0, 1.02],
      series: p => { const ks = Array.from({ length: 61 }, (_, k) => k);
        return [{ pts: ks.map(k => [k, Math.pow(p.g * p.l, k)]), color: CT, width: 2.2 },
                { pts: ks.map(k => [k, p.l >= 1 ? (k === 60 ? 1 : 0) : (1 - p.l) * Math.pow(p.l, k)]), color: CN, width: 2, dash: '5 4' }]; },
      marks: p => [],
      readout: p => [['Effective horizon 1/(1 − γλ)', fx(1 / (1 - p.g * p.l), 1), true], ['Mean lookahead of the n-step mix 1/(1 − λ)', p.l >= 1 ? 'whole episode' : fx(1 / (1 - p.l), 1)],
                     ['λ = 0', 'one-step TD error'], ['λ = 1', 'return minus critic']],
      tip: (p, x) => { const k = Math.round(x); return `k = <b>${k}</b><br>TD-error weight ${fx(Math.pow(p.g * p.l, k), 3)}<br>n-step weight ${fx(p.l >= 1 ? 0 : (1 - p.l) * Math.pow(p.l, k), 3)}`; }
    });
  }
  /* V.1.3 The PPO clipped surrogate as a function of the probability ratio. */
  {
    const CU = 'var(--ink2)', CC = 'var(--series1)';
    W['rl-clip'] = W.__line({
      prefix: 'rl-clip',
      title: 'What the clip does',
      sub: 'PPO maximizes $\\min\\{r\\hat A,\\ \\mathrm{clip}(r, 1-\\epsilon, 1+\\epsilon)\\hat A\\}$, where $r = \\pi_\\theta(a\\mid s)/\\pi_{\\text{old}}(a\\mid s)$. For a good action ($\\hat A > 0$) there is no further gain from raising its probability beyond $1+\\epsilon$ times the old one; for a bad action ($\\hat A < 0$) none from lowering it below $1-\\epsilon$. The unclipped surrogate $r\\hat A$ keeps rewarding larger moves.',
      legend: [['Unclipped surrogate r·Â', CU], ['Clipped (PPO) surrogate', CC]],
      sliders: [{ id: 'rl-clip-e', key: 'e', label: 'Clip range ε', min: 0.05, max: 0.5, step: 0.01, value: 0.2, fmt: v => v.toFixed(2) },
                { id: 'rl-clip-a', key: 'a', label: 'Advantage Â', min: -1, max: 1, step: 0.05, value: 1, fmt: v => v.toFixed(2) }],
      x: p => [0, 2], xl: 'Probability ratio r', yl: 'Objective', xf: v => v.toFixed(1), yf: v => v.toFixed(1), ylim: p => [-2.1, 2.1],
      series: p => { const xs = Array.from({ length: 201 }, (_, i) => 2 * i / 200);
        return [{ pts: xs.map(r => [r, r * p.a]), color: CU, width: 1.5, dash: '5 4' },
                { pts: xs.map(r => [r, Math.min(r * p.a, Math.max(1 - p.e, Math.min(1 + p.e, r)) * p.a)]), color: CC, width: 2.5 }]; },
      marks: p => [{ x: 1, y: p.a, color: CC }],
      readout: p => [['Gradient flows for r in', p.a > 0 ? `(0, ${fx(1 + p.e, 2)})` : p.a < 0 ? `(${fx(1 - p.e, 2)}, ∞)` : 'nowhere (Â = 0)', true],
                     ['Largest objective gain from one action', fx(Math.abs(p.a) * p.e, 3)]],
      tip: (p, x) => `r = <b>${fx(x, 2)}</b><br>unclipped ${fx(x * p.a, 3)}<br>clipped ${fx(Math.min(x * p.a, Math.max(1 - p.e, Math.min(1 + p.e, x)) * p.a), 3)}`
    });
  }
  /* WIDGETS */
}
