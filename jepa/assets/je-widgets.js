/* Interactive figures for the energy-based models and JEPA material. Line charts use the helper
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
  window.JeKit = { panel, frame, line, txt, rng, gauss, pct, fx, nice };

  /* ---------- I.1.2  Gibbs distribution of a two-well energy ---------- */
  {
    const E = (y, a, h) => h * (y * y - 2.25) ** 2 / 2.25 + a * y;
    const grid = []; for (let i = 0; i <= 400; i++) grid.push(-3 + 6 * i / 400);
    const stats = p => {
      const e = grid.map(y => E(y, p.a, p.h)), m = Math.min(...e), w = e.map(v => Math.exp(-p.b * (v - m)));
      const dy = 6 / 400, z = w.reduce((s, v) => s + v, 0) * dy, dens = w.map(v => v / z);
      let left = 0, mean = 0, ent = 0;
      grid.forEach((y, i) => { const q = dens[i] * dy; if (y < 0) left += q; mean += q * y; if (dens[i] > 0) ent -= q * Math.log(dens[i]); });
      return { e, dens, left, mean, ent, logZ: Math.log(z) - p.b * m };
    };
    W['je-gibbs'] = mount => panel(mount, {
      title: 'Gibbs distribution of a two-well energy', prefix: 'jg',
      sub: '$p(y)=e^{-\\beta E(y)}/Z(\\beta)$ with $E(y)=h\\,(y^2-2.25)^2/2.25+a\\,y$. The tilt $a$ makes the left well deeper; the inverse temperature $\\beta$ sets how sharply the density concentrates on the deepest point.',
      legend: [['Density p(y)', 'var(--series1)'], ['Energy E(y)', 'var(--ink2)', 1]],
      sliders: [{ id: 'jg-b', key: 'b', label: 'Inverse temperature β', min: 0.05, max: 12, step: 0.05, value: 2, fmt: v => v.toFixed(2) },
                { id: 'jg-a', key: 'a', label: 'Tilt a', min: -1, max: 1, step: 0.01, value: 0.35, fmt: v => v.toFixed(2) },
                { id: 'jg-h', key: 'h', label: 'Barrier height h', min: 0.1, max: 2, step: 0.05, value: 0.6, fmt: v => v.toFixed(2) }]
    }, (p, svg, Wd, Hd) => {
      const S = stats(p), ymax = Math.max(0.6, Math.min(4, Math.max(...S.dens) * 1.08));
      const A = frame({ x: 0, y: 0, w: Wd, h: Hd }, [-3, 3], [0, ymax], { xl: 'y', yl: 'Density', yf: v => v.toFixed(1) });
      const emax = 6, Ey = v => A.Y(0) - (Math.min(v, emax) + 1.2) / (emax + 1.2) * (A.Y(0) - A.Y(ymax));
      let s = A.s + `<path d="${grid.map((y, i) => (i ? 'L' : 'M') + A.X(y).toFixed(1) + ',' + Ey(S.e[i]).toFixed(1)).join('')}" fill="none" stroke="var(--ink2)" stroke-width="1.3" stroke-dasharray="5 4"/>`;
      s += `<path d="M${A.X(-3)},${A.Y(0)}${grid.map((y, i) => 'L' + A.X(y).toFixed(1) + ',' + A.Y(Math.min(S.dens[i], ymax)).toFixed(1)).join('')}L${A.X(3)},${A.Y(0)}Z" fill="var(--series1)" fill-opacity="0.12" stroke="none"/>`;
      s += line(grid.map((y, i) => [y, Math.min(S.dens[i], ymax)]), A.X, A.Y, 'var(--series1)', 2.4);
      svg.innerHTML = s;
      return [['Probability of the left well', pct(S.left, 1), true], ['Mean of y', fx(S.mean, 2)], ['Entropy (nats)', fx(S.ent, 2)], ['log Z(β)', fx(S.logZ, 2)]];
    });
  }
  /* ---------- II.1.1  Langevin chains on a double well ---------- */
  W['je-langevin'] = mount => panel(mount, {
    title: 'Langevin sampling from a double-well energy', prefix: 'jl',
    sub: '$E(y)=h\\,(y^2-1)^2$ at temperature 1. Chains start in the left well and follow $y\\leftarrow y-\\tfrac{\\varepsilon}{2}E\'(y)+\\sqrt{\\varepsilon}\\,\\xi$; the bars are the histogram of all chain positions after a burn-in of a fifth of the run.',
    legend: [['Histogram of chain positions', 'var(--series1)'], ['Gibbs density', 'var(--series2)']],
    sliders: [{ id: 'jl-h', key: 'h', label: 'Barrier height h', min: 0.2, max: 6, step: 0.1, value: 2, fmt: v => v.toFixed(1) },
              { id: 'jl-e', key: 'e', label: 'Step size ε', min: 0.001, max: 0.2, step: 0.001, value: 0.02, fmt: v => v.toFixed(3) },
              { id: 'jl-n', key: 'n', label: 'Steps per chain', min: 50, max: 5000, step: 50, value: 1000, fmt: v => v.toFixed(0) }]
  }, (p, svg, Wd, Hd) => {
    const r = rng(11), g = gauss(r), C = 200, nb = 60, lo = -2.2, hi = 2.2, bins = new Array(nb).fill(0);
    let right = 0, cnt = 0, switched = 0;
    for (let c = 0; c < C; c++) {
      let y = -1, side = -1, sw = 0;
      for (let t = 0; t < p.n; t++) {
        y += -p.e / 2 * 4 * p.h * y * (y * y - 1) + Math.sqrt(p.e) * g();
        if (!Number.isFinite(y) || Math.abs(y) > 50) { y = Math.sign(y) * 50; }
        if (t > p.n / 5) { const b = Math.floor((y - lo) / (hi - lo) * nb); if (b >= 0 && b < nb) bins[b]++; if (y > 0) right++; cnt++; }
        if (y > 0.5 && side < 0) { side = 1; sw = 1; } else if (y < -0.5 && side > 0) side = -1;
      }
      switched += sw;
    }
    const dx = (hi - lo) / nb, dens = bins.map(v => v / (cnt * dx));
    const ys = [], gd = []; let z = 0; for (let i = 0; i <= 300; i++) { const y = lo + (hi - lo) * i / 300; ys.push(y); const v = Math.exp(-p.h * (y * y - 1) ** 2); gd.push(v); z += v; }
    z *= (hi - lo) / 300; const gdn = gd.map(v => v / z);
    const ymax = Math.max(1, ...gdn, ...dens) * 1.08;
    const A = frame({ x: 0, y: 0, w: Wd, h: Hd }, [lo, hi], [0, ymax], { xl: 'y', yl: 'Density', yf: v => v.toFixed(1) });
    let s = A.s;
    dens.forEach((v, i) => { const x0 = A.X(lo + i * dx), x1 = A.X(lo + (i + 1) * dx); s += `<rect x="${x0}" y="${A.Y(Math.min(v, ymax))}" width="${Math.max(0, x1 - x0 - 1)}" height="${A.Y(0) - A.Y(Math.min(v, ymax))}" fill="var(--series1)" fill-opacity="0.55"/>`; });
    s += line(ys.map((y, i) => [y, gdn[i]]), A.X, A.Y, 'var(--series2)', 2.2);
    svg.innerHTML = s;
    const unstable = p.e * 8 * p.h > 2;
    return [['Share of samples in the right well', pct(right / cnt, 1), true], ['Target share', '50.0%'], ['Chains that reached the right well', pct(switched / C, 0)],
            ["Kramers' mean crossing time", fx(2 * Math.PI * Math.exp(p.h) / Math.sqrt(32 * p.h * p.h), 1) + ' (run: ' + fx(p.n * p.e / 2, 1) + ')'], ...(unstable ? [['Warning', 'step too large for the well curvature']] : [])];
  });

  /* ---------- II.1.3  The InfoNCE bound and its ceiling ---------- */
  {
    const lse = a => { const m = Math.max(...a); let s = 0; for (const v of a) s += Math.exp(v - m); return m + Math.log(s); };
    const est = (rho, d, K, reps, seed) => {
      const r = rng(seed), g = gauss(r); let tot = 0;
      for (let q = 0; q < reps; q++) {
        const x = [], y = [];
        for (let i = 0; i < K; i++) { const xi = [], yi = []; for (let j = 0; j < d; j++) { const a = g(); xi.push(a); yi.push(rho * a + Math.sqrt(1 - rho * rho) * g()); } x.push(xi); y.push(yi); }
        const yy = y.map(v => v.reduce((s, u) => s + u * u, 0) / 2);
        let acc = 0;
        for (let i = 0; i < K; i++) {
          const row = new Array(K);
          for (let k = 0; k < K; k++) { let s2 = 0; for (let j = 0; j < d; j++) { const u = y[k][j] - rho * x[i][j]; s2 += u * u; } row[k] = -s2 / (2 * (1 - rho * rho)) + yy[k]; }
          acc += row[i] - lse(row);
        }
        tot += acc / K + Math.log(K);
      }
      return tot / reps;
    };
    W['je-infonce'] = mount => panel(mount, {
      title: 'The InfoNCE bound on mutual information', prefix: 'jn',
      sub: 'Gaussian $x$ and $y$ with correlation $\\rho$ in each of $d$ coordinates, so $I(x;y)=-\\tfrac d2\\log(1-\\rho^2)$. The bound $\\log K-\\mathcal L_{\\text{InfoNCE}}$ is estimated by simulation with the optimal scorer $\\log p(y\\mid x)/p(y)$.',
      legend: [['True mutual information', 'var(--ink2)', 1], ['InfoNCE bound', 'var(--series1)'], ['Ceiling log K', 'var(--series2)', 1]],
      sliders: [{ id: 'jn-K', key: 'k', label: 'Candidates K = 2^k', min: 1, max: 8, step: 1, value: 6, fmt: v => String(2 ** v) },
                { id: 'jn-d', key: 'd', label: 'Dimension d', min: 1, max: 16, step: 1, value: 8, fmt: v => v.toFixed(0) },
                { id: 'jn-r', key: 'r', label: 'Correlation ρ (marker)', min: 0, max: 0.98, step: 0.01, value: 0.8, fmt: v => v.toFixed(2) }]
    }, (p, svg, Wd, Hd) => {
      const K = 2 ** p.k, reps = Math.max(2, Math.round(6 * 64 / K)), rhos = [];
      for (let i = 0; i <= 14; i++) rhos.push(0.98 * i / 14);
      const mi = r => -p.d / 2 * Math.log(1 - r * r), ymax = Math.max(Math.log(K) * 1.5, 3, Math.min(mi(0.98), Math.log(K) * 2.5));
      const A = frame({ x: 0, y: 0, w: Wd, h: Hd }, [0, 0.98], [0, ymax], { xl: 'Correlation ρ', yl: 'Nats', xf: v => v.toFixed(1), yf: v => v.toFixed(0) });
      const tr = []; for (let i = 0; i <= 98; i++) { const r = i / 100; tr.push([r, Math.min(mi(r), ymax)]); }
      const bound = rhos.map((r, i) => [r, est(r, p.d, K, reps, 100 + i)]);
      const here = est(p.r, p.d, K, reps * 2, 999);
      let s = A.s + line(tr, A.X, A.Y, 'var(--ink2)', 1.5, '5 4') + line([[0, Math.log(K)], [0.98, Math.log(K)]], A.X, A.Y, 'var(--series2)', 1.3, '3 3') + line(bound, A.X, A.Y, 'var(--series1)', 2.4);
      s += `<circle cx="${A.X(p.r)}" cy="${A.Y(Math.min(here, ymax))}" r="5" fill="var(--series1)" stroke="var(--paper)" stroke-width="2"/>`;
      svg.innerHTML = s;
      return [['True mutual information at ρ', fx(mi(p.r), 2) + ' nats'], ['InfoNCE bound at ρ', fx(here, 2) + ' nats', true], ['Ceiling log K', fx(Math.log(K), 2) + ' nats'], ['Share of the information certified', pct(Math.min(1, here / Math.max(mi(p.r), 1e-9)), 0)]];
    });
  }
  /* ---------- III.2.2  VICReg on a linear encoder: the embedding spectrum ---------- */
  W['je-vicreg'] = mount => panel(mount, {
    title: 'VICReg: eigenvalues of the embedding covariance', prefix: 'jv',
    sub: 'A linear encoder from 10 inputs to 6 embedding dimensions, trained for 600 steps on pairs of noisy views with invariance $+\\ \\mu\\times$variance $+\\ \\nu\\times$covariance. Bars show the eigenvalues of the embedding covariance on a log scale.',
    legend: [['Eigenvalue', 'var(--series1)']],
    sliders: [{ id: 'jv-m', key: 'm', label: 'Variance weight μ', min: 0, max: 40, step: 1, value: 25, fmt: v => v.toFixed(0) },
              { id: 'jv-n', key: 'n', label: 'Covariance weight ν', min: 0, max: 2, step: 0.01, value: 1, fmt: v => v.toFixed(2) },
              { id: 'jv-s', key: 's', label: 'Noise in each view', min: 0.1, max: 1.5, step: 0.05, value: 0.4, fmt: v => v.toFixed(2) }]
  }, (p, svg, Wd, Hd) => {
    const d = 10, k = 6, n = 192, r = rng(5), g = gauss(r), lam = []; for (let i = 0; i < d; i++) lam.push(3 - 2.7 * i / (d - 1));
    let Wm = []; for (let a = 0; a < k; a++) { const row = []; for (let b = 0; b < d; b++) row.push(0.3 * g()); Wm.push(row); }
    const enc = X => X.map(x => Wm.map(w => w.reduce((s, v, j) => s + v * x[j], 0)));
    const stats = Z => { const m = new Array(k).fill(0); Z.forEach(z => z.forEach((v, j) => m[j] += v / n)); const Zc = Z.map(z => z.map((v, j) => v - m[j]));
      const C = []; for (let a = 0; a < k; a++) { C.push(new Array(k).fill(0)); for (let b = 0; b < k; b++) { let s2 = 0; for (const z of Zc) s2 += z[a] * z[b]; C[a][b] = s2 / (n - 1); } } return { Zc, C }; };
    let inv = 0;
    for (let t = 0; t < 600; t++) {
      const S = [], X1 = [], X2 = [];
      for (let i = 0; i < n; i++) { const s0 = lam.map(l => Math.sqrt(l) * g()); S.push(s0); X1.push(s0.map(v => v + p.s * g())); X2.push(s0.map(v => v + p.s * g())); }
      const Z1 = enc(X1), Z2 = enc(X2), G1 = Z1.map((z, i) => z.map((v, j) => 2 * (v - Z2[i][j]) / n)), G2 = G1.map(z => z.map(v => -v));
      inv = Z1.reduce((s0, z, i) => s0 + z.reduce((a, v, j) => a + (v - Z2[i][j]) ** 2, 0), 0) / n;
      for (const [Z, G] of [[Z1, G1], [Z2, G2]]) {
        const { Zc, C } = stats(Z);
        const sd = C.map((row, j) => Math.sqrt(row[j] + 1e-4));
        Zc.forEach((z, i) => z.forEach((v, j) => {
          if (sd[j] < 1) G[i][j] += p.m * (-(v / sd[j]) / n) / k;
          let o = 0; for (let l = 0; l < k; l++) if (l !== j) o += z[l] * C[l][j];
          G[i][j] += p.n * 4 * o / (n - 1) / k;
        }));
      }
      for (let a = 0; a < k; a++) for (let b = 0; b < d; b++) { let gr = 0; for (let i = 0; i < n; i++) gr += G1[i][a] * X1[i][b] + G2[i][a] * X2[i][b]; Wm[a][b] -= 0.05 * gr; }
      if (!Wm.every(w => w.every(Number.isFinite))) break;
    }
    const Xt = []; for (let i = 0; i < n; i++) Xt.push(lam.map(l => Math.sqrt(l) * g() + p.s * g()));
    const { C } = stats(enc(Xt));
    /* eigenvalues of the 6x6 covariance by Jacobi rotations */
    const A = C.map(r => r.slice());
    for (let sweep = 0; sweep < 60; sweep++) for (let a = 0; a < k; a++) for (let b = a + 1; b < k; b++) {
      if (Math.abs(A[a][b]) < 1e-12) continue; const th = 0.5 * Math.atan2(2 * A[a][b], A[b][b] - A[a][a]), c = Math.cos(th), s0 = Math.sin(th);
      for (let i = 0; i < k; i++) { const x = A[i][a], y = A[i][b]; A[i][a] = c * x - s0 * y; A[i][b] = s0 * x + c * y; }
      for (let i = 0; i < k; i++) { const x = A[a][i], y = A[b][i]; A[a][i] = c * x - s0 * y; A[b][i] = s0 * x + c * y; }
    }
    const ev = A.map((r, i) => Math.max(r[i], 0)).sort((x, y) => y - x), tot = ev.reduce((s0, v) => s0 + v, 0);
    const sv = ev.map(Math.sqrt), ss = sv.reduce((s0, v) => s0 + v, 0), er = ss > 1e-6 ? Math.exp(-sv.reduce((s0, v) => s0 + (v > 0 ? (v / ss) * Math.log(v / ss) : 0), 0)) : 0;
    const lo = -4, hi = 2, Lg = v => Math.log10(Math.max(v, 1e-4));
    const F = frame({ x: 0, y: 0, w: Wd, h: Hd }, [0.4, 6.6], [lo, hi], { xl: 'Eigenvalue rank', yl: 'Eigenvalue (log scale)', xticks: false, yf: v => v === 0 ? '1' : '10' + String(v).split('').map(c => ({'-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴'})[c] || c).join('') });
    let s = F.s;
    ev.forEach((v, i) => { const x0 = F.X(i + 0.7), x1 = F.X(i + 1.3); s += `<rect x="${x0}" y="${F.Y(Lg(v))}" width="${x1 - x0}" height="${Math.max(0, F.Y(lo) - F.Y(Lg(v)))}" fill="var(--series1)" fill-opacity="0.75"/>` + txt((x0 + x1) / 2, F.Y(lo) + 16, i + 1, 'var(--ink2)', 'middle', ''); });
    svg.innerHTML = s;
    return [['Effective rank (RankMe)', fx(er, 2), true], ['Share of variance in the top direction', tot > 1e-8 ? pct(ev[0] / tot, 0) : '–'], ['Total variance', fx(tot, 3)], ['Invariance loss at the end', fx(inv, 3)]];
  });
  /* ---------- IV.2.1  Implicit bias of JEPA versus reconstruction (deep linear networks) ---------- */
  {
    const sim = (kind, lam, rho, L, T) => {
      let a = lam.map(() => Math.pow(0.05, 1 / L)), v = lam.map(() => 0.05), t = 0; const ts = [], ws = [[], []]; let nxt = 0.01, guard = 0;
      while (t < T && guard++ < 60000) {
        const w = a.map(x => Math.pow(x, L)), gv = [], ga = [];
        for (let i = 0; i < 2; i++) {
          if (kind === 'mae') { gv.push(w[i] * lam[i] * (rho[i] - v[i] * w[i])); ga.push(v[i] * lam[i] * (rho[i] - v[i] * w[i]) * Math.pow(a[i], L - 1)); }
          else { gv.push(w[i] * w[i] * lam[i] * (rho[i] - v[i])); ga.push(v[i] * w[i] * lam[i] * (rho[i] - v[i]) * Math.pow(a[i], L - 1)); }
        }
        const sp = Math.max(...gv.map(Math.abs), ...ga.map(Math.abs), 1e-12);
        const dt = Math.min(0.05, Math.max(1e-4, 0.002 / sp), Math.max(t * 0.01, 1e-3));
        for (let i = 0; i < 2; i++) { v[i] += dt * gv[i]; a[i] += dt * ga[i]; }
        t += dt;
        if (t >= nxt) { ts.push(t); ws[0].push(Math.pow(a[0], L)); ws[1].push(Math.pow(a[1], L)); nxt *= 1.03; }
      }
      return { ts, ws };
    };
    W['je-bias'] = mount => panel(mount, {
      title: 'What reconstruction and latent prediction learn first', prefix: 'jb',
      sub: 'Gradient flow of a deep linear encoder (depth $L$) and linear predictor on two features, each with an input variance $\\lambda$ and a regression coefficient $\\rho$. Left: reconstruction (MAE). Right: prediction of the stop-gradient target representation (JEPA). Time is on a log scale.',
      legend: [['Feature A', 'var(--series2)'], ['Feature B', 'var(--series1)']],
      sliders: [{ id: 'jb-la', key: 'la', label: 'Feature A variance λ', min: 0.1, max: 4, step: 0.05, value: 2, fmt: v => v.toFixed(2) },
                { id: 'jb-ra', key: 'ra', label: 'Feature A coefficient ρ', min: 0.05, max: 1, step: 0.05, value: 0.3, fmt: v => v.toFixed(2) },
                { id: 'jb-lb', key: 'lb', label: 'Feature B variance λ', min: 0.1, max: 4, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'jb-rb', key: 'rb', label: 'Feature B coefficient ρ', min: 0.05, max: 1, step: 0.05, value: 0.9, fmt: v => v.toFixed(2) },
                { id: 'jb-L', key: 'L', label: 'Encoder depth L', min: 1, max: 5, step: 1, value: 3, fmt: v => v.toFixed(0) }]
    }, (p, svg, Wd, Hd) => {
      const lam = [p.la, p.lb], rho = [p.ra, p.rb], T = 3000, lx = v => Math.log10(Math.max(v, 0.01));
      const half = (Wd - 10) / 2; let s = '', rows = [];
      for (const [k, kind, ttl] of [[0, 'mae', 'Reconstruction (MAE)'], [1, 'jepa', 'Latent prediction (JEPA)']]) {
        const R = sim(kind, lam, rho, p.L, T);
        const F = frame({ x: k * (half + 10), y: 0, w: half, h: Hd }, [-2, Math.log10(T)], [0, 1.1], { xl: 'time (log₁₀)', title: ttl, l: k ? 30 : 40, yticks: true, yf: v => k ? '' : v.toFixed(1), xf: v => v.toFixed(0) });
        s += F.s;
        for (const i of [0, 1]) s += line(R.ts.map((t, j) => [lx(t), Math.min(R.ws[i][j], 1.1)]), F.X, F.Y, i ? 'var(--series1)' : 'var(--series2)', 2.2);
        const first = i => { const j = R.ws[i].findIndex(w => w >= 0.25); return j < 0 ? '–' : fx(R.ts[j], 1); };
        rows.push([(kind === 'mae' ? 'MAE' : 'JEPA') + ': time to 0.25, A / B', first(0) + ' / ' + first(1), kind === 'jepa']);
        rows.push([(kind === 'mae' ? 'MAE' : 'JEPA') + ': final weights, A / B', fx(R.ws[0][R.ws[0].length - 1], 2) + ' / ' + fx(R.ws[1][R.ws[1].length - 1], 2)]);
      }
      svg.innerHTML = s;
      rows.push(['Covariance λρ, A / B', fx(p.la * p.ra, 2) + ' / ' + fx(p.lb * p.rb, 2)]);
      return rows;
    });
  }

  /* ---------- IV.2.2  SIGReg: Epps-Pulley statistics of random projections ---------- */
  {
    const tg = []; for (let i = 0; i <= 40; i++) tg.push(-5 + i * 0.25);
    const ep = h => { const n = h.length; let tot = 0; tg.forEach((t, j) => { let c = 0, sn = 0; for (const v of h) { c += Math.cos(t * v); sn += Math.sin(t * v); } c /= n; sn /= n; const g = Math.exp(-t * t / 2), wt = (j === 0 || j === 40) ? 0.5 : 1; tot += wt * g * ((c - g) ** 2 + sn * sn); }); return n * tot * 0.25; };
    W['je-sigreg'] = mount => panel(mount, {
      title: 'SIGReg: testing random projections against a standard normal', prefix: 'js',
      sub: '1,000 embeddings in 16 dimensions with standard deviations spread geometrically by the condition number and only the first $m$ dimensions active, rescaled to an average variance of one. Histograms of three random projections are drawn against $N(0,1)$; SIGReg averages the Epps–Pulley statistic over 32 directions.',
      legend: [['Projections', 'var(--series1)'], ['Standard normal', 'var(--series2)']],
      sliders: [{ id: 'js-k', key: 'k', label: 'Condition number of the covariance', min: 0, max: 2.5, step: 0.05, value: 0, fmt: v => Math.pow(10, v).toFixed(0) },
                { id: 'js-m', key: 'm', label: 'Active dimensions m', min: 1, max: 16, step: 1, value: 16, fmt: v => v.toFixed(0) }]
    }, (p, svg, Wd, Hd) => {
      const r = rng(21), g = gauss(r), n = 1000, D = 16, kap = Math.pow(10, p.k);
      const sd = []; for (let j = 0; j < D; j++) sd.push(j < p.m ? Math.pow(kap, -0.5 * j / Math.max(1, p.m - 1)) : 0.02);
      const Z = []; for (let i = 0; i < n; i++) { const z = []; for (let j = 0; j < D; j++) z.push(sd[j] * g()); Z.push(z); }
      const ms = Z.reduce((s0, z) => s0 + z.reduce((a, v) => a + v * v, 0), 0) / (n * D), sc = 1 / Math.sqrt(ms);
      const dirs = []; for (let m = 0; m < 32; m++) { const d = []; let nn = 0; for (let j = 0; j < D; j++) { const v = g(); d.push(v); nn += v * v; } dirs.push(d.map(v => v / Math.sqrt(nn))); }
      const proj = dirs.map(d => Z.map(z => sc * z.reduce((a, v, j) => a + v * d[j], 0)));
      const stats = proj.map(ep), mean = stats.reduce((a, b) => a + b, 0) / stats.length;
      const A = frame({ x: 0, y: 0, w: Wd, h: Hd }, [-4, 4], [0, 0.9], { xl: 'projection', yl: 'Density', yf: v => v.toFixed(1) });
      let s = A.s; const nb = 40;
      for (const q of [0, 1, 2]) {
        const bins = new Array(nb).fill(0); proj[q].forEach(v => { const b = Math.floor((v + 4) / 8 * nb); if (b >= 0 && b < nb) bins[b]++; });
        const pts = []; bins.forEach((c, b) => { const y = c / (n * 8 / nb); pts.push([-4 + b * 8 / nb, Math.min(y, 0.9)], [-4 + (b + 1) * 8 / nb, Math.min(y, 0.9)]); });
        s += line(pts, A.X, A.Y, 'var(--series1)', 1.2);
      }
      const nd = []; for (let i = 0; i <= 160; i++) { const x = -4 + i * 0.05; nd.push([x, Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI)]); }
      s += line(nd, A.X, A.Y, 'var(--series2)', 2.2, '5 4');
      svg.innerHTML = s;
      return [['SIGReg (mean Epps–Pulley)', fx(mean, 1), true], ['Largest statistic over directions', fx(Math.max(...stats), 1)], ['Value expected for a Gaussian', 'about 1']];
    });
  }
  /* ---------- V.1.1  I-JEPA multi-block masking ---------- */
  W['je-mask'] = mount => panel(mount, {
    title: 'I-JEPA masking on a 14 × 14 grid of patches', prefix: 'jm',
    sub: 'Target blocks with the chosen scale and aspect ratio between 0.75 and 1.5; one context block, with the targets removed from it. Each slider change draws a new sample; the readout averages over 500 samples.',
    legend: [['Context (seen by the context encoder)', 'var(--series1)'], ['Target blocks (predicted)', 'var(--series2)']],
    sliders: [{ id: 'jm-t', key: 't', label: 'Target scale (share of image)', min: 0.02, max: 0.4, step: 0.01, value: 0.175, fmt: v => pct(v, 0) },
              { id: 'jm-n', key: 'n', label: 'Number of targets', min: 1, max: 8, step: 1, value: 4, fmt: v => v.toFixed(0) },
              { id: 'jm-c', key: 'c', label: 'Context scale', min: 0.3, max: 1, step: 0.01, value: 0.925, fmt: v => pct(v, 0) },
              { id: 'jm-s', key: 's', label: 'Sample', min: 1, max: 50, step: 1, value: 1, fmt: v => v.toFixed(0) }]
  }, (p, svg, Wd, Hd) => {
    const G = 14;
    const sampleMasks = r => {
      const block = (sc, lo, hi) => { const a = Math.exp(Math.log(lo) + r() * (Math.log(hi) - Math.log(lo)));
        const h = Math.min(G, Math.max(1, Math.round(Math.sqrt(sc * G * G * a)))), w = Math.min(G, Math.max(1, Math.round(Math.sqrt(sc * G * G / a))));
        const i = Math.floor(r() * (G - h + 1)), j = Math.floor(r() * (G - w + 1)), m = new Uint8Array(G * G);
        for (let a1 = i; a1 < i + h; a1++) for (let b = j; b < j + w; b++) m[a1 * G + b] = 1; return m; };
      const tg = new Uint8Array(G * G);
      for (let k = 0; k < p.n; k++) { const m = block(p.t, 0.75, 1.5); for (let q = 0; q < G * G; q++) tg[q] = Math.max(tg[q], m[q] ? 1 : 0); }
      const cx = block(p.c, 1, 1); for (let q = 0; q < G * G; q++) if (tg[q]) cx[q] = 0;
      return { tg, cx };
    };
    const show = sampleMasks(rng(100 + p.s));
    const r = rng(7); let cs = 0, ts = 0;
    for (let k = 0; k < 500; k++) { const m = sampleMasks(r); cs += m.cx.reduce((a, b) => a + b, 0); ts += m.tg.reduce((a, b) => a + b, 0); }
    const side = Math.min(Hd - 20, Wd - 20), cell = side / G, x0 = (Wd - side) / 2, y0 = 10;
    let s = '';
    for (let q = 0; q < G * G; q++) {
      const i = Math.floor(q / G), j = q % G, col = show.cx[q] ? 'var(--series1)' : show.tg[q] ? 'var(--series2)' : 'var(--grid)', op = show.cx[q] ? 0.55 : show.tg[q] ? 0.7 : 0.8;
      s += `<rect x="${x0 + j * cell + 1}" y="${y0 + i * cell + 1}" width="${cell - 2}" height="${cell - 2}" rx="2" fill="${col}" fill-opacity="${op}"/>`;
    }
    svg.innerHTML = s;
    return [['Share of patches in the context', pct(cs / (500 * G * G), 1), true], ['Share covered by targets', pct(ts / (500 * G * G), 1)], ['Context patches per image', fx(cs / 500, 0) + ' of 196']];
  });

  /* ---------- VI.1.1  Cross-entropy method in a world with a wall ---------- */
  W['je-cem'] = mount => panel(mount, {
    title: 'Planning with the cross-entropy method', prefix: 'jc',
    sub: 'A point moves in steps of up to 0.1 and cannot pass the wall. Each iteration samples action sequences from a Gaussian, rolls them through the model, keeps the lowest-energy ones (energy: L1 distance to the goal) and refits the Gaussian. Shown: the elite paths of the last iteration.',
    legend: [['Elite paths', 'var(--series2)'], ['Best path', 'var(--series1)'], ['Goal', 'var(--series3)']],
    sliders: [{ id: 'jc-n', key: 'n', label: 'Sampled sequences N', min: 20, max: 600, step: 10, value: 300, fmt: v => v.toFixed(0) },
              { id: 'jc-k', key: 'k', label: 'Elite share', min: 0.02, max: 0.5, step: 0.01, value: 0.1, fmt: v => pct(v, 0) },
              { id: 'jc-h', key: 'h', label: 'Horizon H', min: 4, max: 24, step: 1, value: 14, fmt: v => v.toFixed(0) },
              { id: 'jc-i', key: 'i', label: 'Iterations', min: 1, max: 10, step: 1, value: 6, fmt: v => v.toFixed(0) }]
  }, (p, svg, Wd, Hd) => {
    const r = rng(3), g = gauss(r), H = p.h, N = p.n, K = Math.max(2, Math.round(p.k * N)), start = [0.15, 0.15], goal = [0.85, 0.15];
    const step = (s, a) => { const ax = Math.max(-1, Math.min(1, a[0])), ay = Math.max(-1, Math.min(1, a[1])); let x = s[0] + 0.1 * ax, y = s[1] + 0.1 * ay;
      if (x > 0.45 && x < 0.55 && y < 0.25) { x = s[0]; y = s[1]; } return [Math.max(0, Math.min(1, x)), Math.max(0, Math.min(1, y))]; };
    let mu = Array.from({ length: H }, () => [0, 0]), sd = Array.from({ length: H }, () => [0.8, 0.8]), elites = [], best = null, hist = [];
    for (let it = 0; it < p.i; it++) {
      const cand = [];
      for (let q = 0; q < N; q++) {
        const A = mu.map((m, t) => [m[0] + sd[t][0] * g(), m[1] + sd[t][1] * g()]); const path = [start]; let s0 = start, acc = 0;
        for (let t = 0; t < H; t++) { s0 = step(s0, A[t]); path.push(s0); acc += Math.abs(s0[0] - goal[0]) + Math.abs(s0[1] - goal[1]); }
        const e = Math.abs(s0[0] - goal[0]) + Math.abs(s0[1] - goal[1]) + 0.2 * acc / H; cand.push({ A, path, e });
      }
      cand.sort((a, b) => a.e - b.e); elites = cand.slice(0, K); best = cand[0];
      hist.push(elites.reduce((a, c) => a + c.e, 0) / K);
      mu = mu.map((_, t) => [0, 1].map(d => elites.reduce((a, c) => a + c.A[t][d], 0) / K));
      sd = sd.map((_, t) => [0, 1].map(d => Math.sqrt(elites.reduce((a, c) => a + (c.A[t][d] - mu[t][d]) ** 2, 0) / K) + 0.05));
    }
    const side = Math.min(Hd - 16, Wd * 0.62), X = v => 8 + v * side, Y = v => 8 + (1 - v) * side;
    let s = `<rect x="${X(0)}" y="${Y(1)}" width="${side}" height="${side}" fill="none" stroke="var(--axis)"/><rect x="${X(0.45)}" y="${Y(0.25)}" width="${0.1 * side}" height="${0.25 * side}" fill="var(--ink)" fill-opacity="0.8"/>`;
    for (const c of elites.slice(0, 20)) s += line(c.path, X, Y, 'var(--series2)', 1.1);
    s += line(best.path, X, Y, 'var(--series1)', 2.4);
    s += `<circle cx="${X(start[0])}" cy="${Y(start[1])}" r="5" fill="var(--series1)"/><circle cx="${X(goal[0])}" cy="${Y(goal[1])}" r="6" fill="var(--series3)"/>`;
    const gx = X(1) + 30, gw = Wd - gx - 6;
    if (gw > 80) { const F = frame({ x: gx, y: 0, w: gw, h: side + 16 }, [1, Math.max(2, p.i)], [0, Math.max(...hist) * 1.1], { xl: 'iteration', title: 'elite energy', l: 34, yf: v => v.toFixed(1), xf: v => v.toFixed(0), nx: 4 });
      s += F.s + line(hist.map((v, j) => [j + 1, v]), F.X, F.Y, 'var(--series2)', 2); }
    svg.innerHTML = s;
    return [['Energy of the best plan', fx(best.e, 3), true], ['Mean elite energy, last iteration', fx(hist[hist.length - 1], 3)], ['Elite sequences kept', String(K)], ['Model rollouts evaluated', String(N * p.i)]];
  });
}
