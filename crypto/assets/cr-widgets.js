/* Interactive figures specific to the crypto and blockchain material. They use the line-chart
   helper of ../compendium/assets/widgets.js, which must load first. */
{
  const W = window.CompWidgets;
  const pct = (x, d = 1) => Number.isFinite(x) ? (100 * x).toFixed(d) + '%' : '–';

  /* Selfish mining (Eyal and Sirer 2014): relative revenue of a withholding pool against its
     share of hash power, for a given share gamma of honest miners who build on its block in a tie. */
  {
    const R = (a, g) => (a * (1 - a) ** 2 * (4 * a + g * (1 - 2 * a)) - a ** 3) / (1 - a * (1 + (2 - a) * a));
    const th = g => (1 - g) / (3 - 2 * g);
    W['cr-selfish'] = W.__line({
      title: 'Selfish mining: revenue share against hash share', prefix: 'cr-selfish',
      sub: 'Share of blocks on the final chain earned by a pool that withholds blocks, from Eyal and Sirer (2014), against its share α of hash power. γ is the share of honest miners who build on the pool\'s block when two blocks tie. The pool beats honest mining where the solid line lies above the dashed one.',
      legend: [['Selfish pool', 'var(--series2)'], ['Honest mining (revenue = α)', 'var(--series1)', 1]],
      sliders: [{ id: 'crs-g', key: 'g', label: 'Tie-breaking share γ', min: 0, max: 1, step: 0.01, value: 0.5, fmt: v => v.toFixed(2) },
                { id: 'crs-a', key: 'a', label: 'Pool hash share α (marker)', min: 0.01, max: 0.49, step: 0.01, value: 0.3, fmt: v => pct(v, 0) }],
      x: () => [0, 0.5], xl: 'Hash share α', yl: 'Share of blocks earned', xf: v => (100 * v).toFixed(0) + '%', yf: v => (100 * v).toFixed(0) + '%',
      ylim: () => [0, 0.8],
      series: p => { const s = [], h = []; for (let a = 0; a <= 0.4951; a += 0.005) { s.push([a, Math.max(0, R(a, p.g))]); h.push([a, a]); } return [{ pts: h, color: 'var(--series1)', dash: '5 4' }, { pts: s, color: 'var(--series2)', width: 2.5 }]; },
      marks: p => [{ x: p.a, y: Math.max(0, R(p.a, p.g)), color: 'var(--series2)' }],
      readout: p => { const r = Math.max(0, R(p.a, p.g)); return [['Profitability threshold (1−γ)/(3−2γ)', pct(th(p.g), 1), true], ['Revenue share at α = ' + pct(p.a, 0), pct(r, 1)], ['Gain over honest mining', (r >= p.a ? '+' : '') + pct(r / p.a - 1, 1)]]; },
      tip: (p, x) => `α = <b>${pct(x, 1)}</b><br>selfish ${pct(Math.max(0, R(x, p.g)), 1)} · honest ${pct(x, 1)}`
    });
  }

  /* Staking equilibrium: yield from issuance (Ethereum's schedule, scaled) and from fees and MEV,
     against the share of supply staked; the equilibrium equates the yield to the opportunity cost. */
  {
    const M = 120.7e6;                                  // ETH supply, approximately
    const y = (S, p) => (p.k * 166.3 * Math.sqrt(S) + p.F * 1e6) / S;
    const eq = p => { if (y(M, p) >= p.r / 100) return M; let lo = 1e4, hi = M; for (let i = 0; i < 80; i++) { const m = Math.sqrt(lo * hi); if (y(m, p) > p.r / 100) lo = m; else hi = m; } return lo; };
    W['cr-staking'] = W.__line({
      title: 'The staking equilibrium', prefix: 'cr-staking',
      sub: 'Annual staking yield against the share of a supply of 120.7 million ETH that is staked. Issuance follows Ethereum\'s schedule, about 166·√S ETH a year for S ETH staked, times a scale factor; fees and MEV add F ETH a year shared among stakers. Holders stake until the yield falls to their opportunity cost r.',
      legend: [['Total staking yield', 'var(--series1)'], ['Issuance yield alone', 'var(--series3)', 1], ['Opportunity cost r', 'var(--series2)', 1]],
      sliders: [{ id: 'crk-r', key: 'r', label: 'Opportunity cost r (% a year)', min: 0.5, max: 8, step: 0.1, value: 3, fmt: v => v.toFixed(1) + '%' },
                { id: 'crk-F', key: 'F', label: 'Fees and MEV to stakers F (million ETH a year)', min: 0, max: 1.5, step: 0.05, value: 0.25, fmt: v => v.toFixed(2) },
                { id: 'crk-k', key: 'k', label: 'Issuance scale (1 = current schedule)', min: 0.25, max: 1.5, step: 0.05, value: 1, fmt: v => v.toFixed(2) + '×' }],
      x: () => [0.02, 0.9], xl: 'Share of supply staked', yl: 'Annual yield', xf: v => (100 * v).toFixed(0) + '%', yf: v => v.toFixed(0) + '%',
      ylim: () => [0, 12],
      series: p => { const a = [], b = [], c = []; for (let s = 0.02; s <= 0.9001; s += 0.005) { const S = s * M; a.push([s, 100 * y(S, p)]); b.push([s, 100 * p.k * 166.3 / Math.sqrt(S)]); c.push([s, p.r]); } return [{ pts: c, color: 'var(--series2)', dash: '5 4' }, { pts: b, color: 'var(--series3)', dash: '3 3', width: 1.6 }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => { const S = eq(p); return S < M ? [{ x: S / M, y: p.r }] : []; },
      readout: p => { const S = eq(p), I = p.k * 166.3 * Math.sqrt(S); return [['Equilibrium share staked', S >= M ? 'all supply' : pct(S / M, 1), true], ['ETH staked', (S / 1e6).toFixed(1) + ' million'], ['Issuance', (I / 1e6).toFixed(2) + 'm ETH a year'], ['Dilution of non-stakers', pct(I / M, 2) + ' a year']]; },
      tip: (p, x) => `staked <b>${pct(x, 0)}</b><br>yield ${(100 * y(x * M, p)).toFixed(2)}%`
    });
  }

  /* EIP-1559: base fee and gas use after a permanent shift in demand, with constant-elasticity
     demand capped at the block limit of twice the target. */
  {
    const sim = p => { let b = 1; const B = [], G = []; for (let t = 0; t <= 80; t++) { const Q = t >= 10 ? p.m : 1, g = Math.min(2, Q * Math.pow(b, -p.e)); B.push([t, b]); G.push([t, g]); b = Math.max(1e-6, b * (1 + p.d * (g - 1))); } return { B, G }; };
    W['cr-eip1559'] = W.__line({
      title: 'EIP-1559: how the base fee responds to a jump in demand', prefix: 'cr-eip1559',
      sub: 'Base fee (block 0 = 1) and gas used as a multiple of the target after demand for gas rises by a factor m at block 10. Demand at base fee b is m·b^(−ε), capped at the block limit of twice the target; the base fee changes each block by d times the excess of gas use over the target (Ethereum uses d = 1/8).',
      legend: [['Base fee', 'var(--series1)'], ['Gas used / target', 'var(--series2)'], ['Target', 'var(--ink2)', 1]],
      sliders: [{ id: 'cre-m', key: 'm', label: 'Demand shift m', min: 1.1, max: 4, step: 0.1, value: 2, fmt: v => v.toFixed(1) + '×' },
                { id: 'cre-e', key: 'e', label: 'Elasticity of demand ε', min: 0.5, max: 3, step: 0.1, value: 1.5, fmt: v => v.toFixed(1) },
                { id: 'cre-d', key: 'd', label: 'Adjustment speed d', min: 0.02, max: 1, step: 0.005, value: 0.125, fmt: v => v.toFixed(3) }],
      x: () => [0, 80], xl: 'Block', yl: 'Multiple', xf: v => v.toFixed(0), yf: v => v.toFixed(1),
      ylim: (p, ys) => [0, Math.max(2.2, 1.08 * Math.max(...ys))],
      series: p => { const r = sim(p); return [{ pts: [[0, 1], [80, 1]], color: 'var(--ink2)', dash: '4 4', width: 1.2 }, { pts: r.G, color: 'var(--series2)', width: 1.8 }, { pts: r.B, color: 'var(--series1)', width: 2.5 }]; },
      readout: p => { const r = sim(p), star = Math.pow(p.m, 1 / p.e), k = r.B.findIndex(([t, b]) => t > 10 && Math.abs(b / star - 1) < 0.05), full = r.G.filter(([, g]) => g >= 1.999).length;
        const tail = r.B.slice(60).map(q => q[1]), osc = Math.max(...tail) / Math.min(...tail) - 1;
        return [['Long-run base fee m^(1/ε)', star.toFixed(2) + '×', true], ['Blocks to come within 5%', k < 0 ? 'not within 70 blocks' : String(k - 10)], ['Full blocks', String(full)], ['Swing in base fee over the last 20 blocks', pct(osc, 1)]]; },
      tip: (p, x) => { const r = sim(p), t = Math.round(x); return `block <b>${t}</b><br>base fee ${r.B[t][1].toFixed(3)} · gas ${r.G[t][1].toFixed(2)}× target`; }
    });
  }

  /* Loss-versus-rebalancing against volatility for a constant-product pool, with the arbitrage
     loss under fees and discrete blocks (Milionis, Moallemi and Roughgarden), and fee income from
     uninformed volume. */
  {
    const YEAR = 365.25 * 86400;
    const lvr = s => s * s / 8;
    const ptrade = (s, p) => 1 / (1 + (p.f / 1e4) / (s * Math.sqrt(p.dt / YEAR / 2)));
    const arb = (s, p) => lvr(s) * ptrade(s, p);
    const fees = p => (p.f / 1e4) * (p.v / 100) * 365;
    const breakeven = p => { const F = fees(p); if (arb(3, p) < F) return Infinity; let lo = 0.001, hi = 3; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (arb(m, p) < F) lo = m; else hi = m; } return lo; };
    W['cr-lvr'] = W.__line({
      title: 'Loss-versus-rebalancing and fee income for a constant-product pool', prefix: 'cr-lvr',
      sub: 'Annual loss to arbitrageurs as a share of pool value against the asset\'s annual volatility σ. The dashed line is LVR with continuous, fee-free arbitrage, σ²/8. With a fee and blocks every Δt seconds, arbitrageurs trade only when the price leaves the fee band, and their profit is LVR times the probability of a trade per block, about 1/(1 + fee/(σ√(Δt/2))). Fee income from uninformed volume is flat.',
      legend: [['Arbitrage loss with fee and blocks', 'var(--series2)'], ['LVR without fees, σ²/8', 'var(--series1)', 1], ['Fee income from uninformed volume', 'var(--series3)']],
      sliders: [{ id: 'crl-f', key: 'f', label: 'Fee (basis points)', min: 1, max: 100, step: 1, value: 5, fmt: v => v.toFixed(0) },
                { id: 'crl-v', key: 'v', label: 'Uninformed daily volume (% of pool value)', min: 0, max: 100, step: 1, value: 20, fmt: v => v.toFixed(0) + '%' },
                { id: 'crl-dt', key: 'dt', label: 'Block time Δt (seconds)', min: 1, max: 600, step: 1, value: 12, fmt: v => v.toFixed(0) + ' s' }],
      x: () => [0.05, 2], xl: 'Annual volatility σ', yl: 'Share of pool value per year', xf: v => (100 * v).toFixed(0) + '%', yf: v => (100 * v).toFixed(0) + '%',
      ylim: p => [0, Math.max(0.12, 1.15 * Math.max(fees(p), arb(2, p)))],
      series: p => { const a = [], l = [], f = []; for (let s = 0.05; s <= 2.0001; s += 0.01) { a.push([s, arb(s, p)]); l.push([s, lvr(s)]); f.push([s, fees(p)]); } return [{ pts: l, color: 'var(--series1)', dash: '5 4', width: 1.6 }, { pts: f, color: 'var(--series3)', width: 2 }, { pts: a, color: 'var(--series2)', width: 2.5 }]; },
      readout: p => { const b = breakeven(p); return [['Volatility above which providers lose', Number.isFinite(b) ? pct(b, 0) : 'above 300%', true], ['Arbitrage loss at σ = 80%', pct(arb(0.8, p), 2) + ' a year'], ['Share of LVR taken by arbitrageurs at σ = 80%', pct(ptrade(0.8, p), 0)], ['Fee income', pct(fees(p), 1) + ' a year']]; },
      tip: (p, x) => `σ = <b>${pct(x, 0)}</b><br>arbitrage ${pct(arb(x, p), 2)} · LVR ${pct(lvr(x), 2)} · fees ${pct(fees(p), 1)}`
    });
  }
}

/* ---------- Second-generation widgets: one per entry, built on W.__line ---------- */
{
  const W = window.CompWidgets;
  const pct = (x, d = 1) => Number.isFinite(x) ? (100 * x).toFixed(d) + '%' : '–';
  const num = (x, d = 0) => Number.isFinite(x) ? x.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }) : '–';
  const g2 = v => Number(v.toPrecision(2)).toLocaleString('en-US', { maximumFractionDigits: 6 });
  const pow10 = v => { const x = Math.pow(10, v); return x >= 1e9 ? g2(x / 1e9) + 'B' : x >= 1e6 ? g2(x / 1e6) + 'M' : x >= 1e3 ? g2(x / 1e3) + 'k' : x >= 1e-4 ? g2(x) : x.toExponential(0); };
  const lin = (a, b, n = 200) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
  const mk = (id, o) => { o.prefix = id; o.sliders = o.sliders.map(s => Object.assign({ id: id + '-' + s.key }, s)); W[id] = W.__line(o); };
  W.__mk = mk; W.__u = { pct, num, pow10, lin };
  const C1 = 'var(--series1)', C2 = 'var(--series2)', C3 = 'var(--series3)', C4 = 'var(--series4)', C5 = 'var(--series5)', INK2 = 'var(--ink2)';

  /* I.1.1 Optimal confirmations: delay cost c·z against expected loss V·P(q, z) (Rosenfeld 2014). */
  const dsP = (q, z) => { const p = 1 - q; if (q >= p) return 1; let s = 0, c = 1; for (let k = 0; k <= z; k++) { if (k > 0) c *= (k + z - 1) / k; s += c * (Math.pow(p, z) * Math.pow(q, k) - Math.pow(q, z) * Math.pow(p, k)); } return Math.min(1, Math.max(0, 1 - s)); };
  W.__dsP = dsP;
  mk('cr-confirm', {
    title: 'How long should a merchant wait?',
    sub: 'Expected cost of accepting a payment after z confirmations: the cost of waiting c·z plus the expected loss V·P(q, z) from a double spend by an attacker with share q of computing power, using the exact probability of Rosenfeld (2014). The vertical axis is logarithmic.',
    legend: [['Total expected cost', C1], ['Expected loss V·P(q, z)', C2], ['Cost of waiting c·z', C3]],
    sliders: [{ key: 'q', label: 'Attacker share q', min: 0.01, max: 0.45, step: 0.01, value: 0.1, fmt: v => pct(v, 0) },
              { key: 'v', label: 'Payment V (log10 dollars)', min: 2, max: 8, step: 0.1, value: 5, fmt: v => '$' + pow10(v) },
              { key: 'c', label: 'Delay cost c ($ per block)', min: 0.1, max: 20, step: 0.1, value: 1, fmt: v => '$' + v.toFixed(1) }],
    x: () => [0, 60], xl: 'Confirmations z', yl: 'Dollars', xf: v => v.toFixed(0), yf: v => '$' + pow10(v), ylim: () => [-2, 8.5],
    series: p => { const V = Math.pow(10, p.v), a = [], b = [], d = []; for (let z = 1; z <= 60; z++) { const L = V * dsP(p.q, z); a.push([z, Math.log10(L + p.c * z)]); b.push([z, Math.log10(Math.max(L, 1e-3))]); d.push([z, Math.log10(p.c * z)]); } return [{ pts: d, color: C3 }, { pts: b, color: C2 }, { pts: a, color: C1, width: 2.6 }]; },
    marks: p => { const V = Math.pow(10, p.v); let best = 1, bv = Infinity; for (let z = 1; z <= 200; z++) { const t = p.c * z + V * dsP(p.q, z); if (t < bv) { bv = t; best = z; } } return best <= 60 ? [{ x: best, y: Math.log10(bv), color: C1, label: 'z* = ' + best }] : []; },
    readout: p => { const V = Math.pow(10, p.v); let best = 1, bv = Infinity; for (let z = 1; z <= 400; z++) { const t = p.c * z + V * dsP(p.q, z); if (t < bv) { bv = t; best = z; } } return [['Optimal wait z*', best + ' blocks', true], ['Double-spend probability at z*', dsP(p.q, best).toExponential(2)], ['Expected cost at z*', '$' + num(bv, 2)], ['Probability at six blocks', dsP(p.q, 6).toExponential(2)]]; },
    tip: (p, x) => { const z = Math.max(1, Math.round(x)), V = Math.pow(10, p.v); return `z = <b>${z}</b><br>P = ${dsP(p.q, z).toExponential(2)} · total $${num(p.c * z + V * dsP(p.q, z), 2)}`; }
  });

  /* I.1.2 Verification costs of full nodes and light clients. */
  mk('cr-nodecost', {
    title: 'What a full node and a light client must store',
    sub: 'Cumulative data held by a full node, which keeps every block, and by a light client, which keeps only 80-byte headers, for a chosen block size and interval. The vertical axis is logarithmic, in gigabytes.',
    legend: [['Full node', C2], ['Light client (headers)', C1]],
    sliders: [{ key: 'b', label: 'Block size (MB)', min: 0.1, max: 8, step: 0.1, value: 1, fmt: v => v.toFixed(1) + ' MB' },
              { key: 'i', label: 'Block interval (seconds)', min: 2, max: 600, step: 1, value: 600, fmt: v => v.toFixed(0) + ' s' },
              { key: 'y', label: 'Years', min: 1, max: 20, step: 1, value: 15, fmt: v => v.toFixed(0) }],
    x: p => [0, p.y], xl: 'Years of operation', yl: 'Data stored', xf: v => v.toFixed(0), yf: v => pow10(v) + ' GB', ylim: () => [-3.5, 5.5],
    series: p => { const bpy = 365.25 * 86400 / p.i, a = [], b = []; for (const t of lin(0.02, p.y, 120)) { a.push([t, Math.log10(t * bpy * p.b * 1e6 / 1e9)]); b.push([t, Math.log10(t * bpy * 80 / 1e9)]); } return [{ pts: a, color: C2 }, { pts: b, color: C1 }]; },
    readout: p => { const bpy = 365.25 * 86400 / p.i, n = Math.max(2, p.b * 1e6 / 250); return [['Full node after ' + p.y + ' years', num(p.y * bpy * p.b * 1e6 / 1e9, 0) + ' GB', true], ['Light client', num(p.y * bpy * 80 / 1e6, 0) + ' MB'], ['Ratio', num(p.b * 1e6 / 80, 0) + '×'], ['Merkle proof for a block of ' + num(n, 0) + ' transactions', Math.ceil(Math.log2(n)) + ' hashes']]; },
    tip: (p, x) => { const bpy = 365.25 * 86400 / p.i; return `year <b>${x.toFixed(1)}</b><br>full ${num(x * bpy * p.b / 1e3, 1)} GB · light ${num(x * bpy * 80 / 1e6, 1)} MB`; }
  });

  /* I.1.3 When a blockchain is cheaper than a trusted intermediary. */
  mk('cr-ledger', {
    title: 'Blockchain or trusted intermediary?',
    sub: 'Cost per dollar transferred of a blockchain, n·c/v + s, against an intermediary charging a markup μ, for transaction value v. Both axes are logarithmic. The blockchain wins to the right of the crossover v* = n·c/(μ − s), and never if security spending s exceeds μ.',
    legend: [['Blockchain', C1], ['Intermediary markup μ', C2]],
    sliders: [{ key: 'n', label: 'Verifying nodes (log10)', min: 2, max: 6, step: 0.1, value: 4, fmt: v => pow10(v) },
              { key: 'c', label: 'Cost per node per transaction (cents)', min: 0.0005, max: 0.02, step: 0.0005, value: 0.002, fmt: v => v.toFixed(4) + '¢' },
              { key: 's', label: 'Security spending s (% of value)', min: 0, max: 2, step: 0.05, value: 0.2, fmt: v => v.toFixed(2) + '%' },
              { key: 'm', label: 'Intermediary markup μ (%)', min: 0.1, max: 5, step: 0.05, value: 1, fmt: v => v.toFixed(2) + '%' }],
    x: () => [0, 6], xl: 'Transaction value v', yl: 'Cost per dollar', xf: v => '$' + pow10(v), yf: v => pow10(v) + '%', ylim: () => [-1.5, 2.5],
    series: p => { const n = Math.pow(10, p.n), a = [], b = []; for (const lv of lin(0, 6, 150)) { const v = Math.pow(10, lv); a.push([lv, Math.log10(100 * (n * p.c / 100 / v + p.s / 100))]); b.push([lv, Math.log10(p.m)]); } return [{ pts: b, color: C2 }, { pts: a, color: C1, width: 2.5 }]; },
    marks: p => { const n = Math.pow(10, p.n); if (p.s >= p.m) return []; const vs = n * p.c / 100 / ((p.m - p.s) / 100); return vs > 1 && vs < 1e6 ? [{ x: Math.log10(vs), y: Math.log10(p.m), color: INK2, label: 'v*' }] : []; },
    readout: p => { const n = Math.pow(10, p.n); const vs = p.s < p.m ? n * p.c / 100 / ((p.m - p.s) / 100) : Infinity; return [['Crossover value v*', Number.isFinite(vs) ? '$' + num(vs, vs < 10 ? 2 : 0) : 'never cheaper', true], ['Blockchain cost at $100', pct(n * p.c / 100 / 100 + p.s / 100, 2)], ['Blockchain cost at $1', pct(n * p.c / 100 + p.s / 100, 1)]]; },
    tip: (p, x) => { const n = Math.pow(10, p.n), v = Math.pow(10, x); return `v = <b>$${num(v, v < 10 ? 2 : 0)}</b><br>blockchain ${pct(n * p.c / 100 / v + p.s / 100, 2)} · intermediary ${p.m.toFixed(2)}%`; }
  });

  /* I.2.1 The mining lottery: blocks found by a miner over a period (Poisson). */
  const pois = (k, l) => { let lp = -l + k * Math.log(l); for (let j = 2; j <= k; j++) lp -= Math.log(j); return Math.exp(lp); };
  mk('cr-lottery', {
    title: 'Mining as a lottery',
    sub: 'Probability distribution of the number of blocks found by a miner with a chosen share of hash power over a chosen period, when the network finds six blocks an hour and each hash is an independent trial, so that the count is Poisson. Smaller miners face proportionally more luck.',
    legend: [['Probability of finding k blocks', C1]],
    sliders: [{ key: 'h', label: 'Share of hash power (%)', min: 0.1, max: 30, step: 0.1, value: 10, fmt: v => v.toFixed(1) + '%' },
              { key: 't', label: 'Period (hours)', min: 1, max: 336, step: 1, value: 24, fmt: v => v.toFixed(0) + ' h' }],
    x: p => { const l = 6 * p.t * p.h / 100; return [0, Math.max(5, Math.ceil(l + 5 * Math.sqrt(l) + 2))]; }, xl: 'Blocks found k', yl: 'Probability', xf: v => v.toFixed(0), yf: v => pct(v, 0), zero: true,
    series: p => { const l = 6 * p.t * p.h / 100, hi = Math.max(5, Math.ceil(l + 5 * Math.sqrt(l) + 2)), pts = []; for (let k = 0; k <= hi; k++) pts.push([k, pois(k, l)]); return [{ pts, color: C1, width: 2.4 }]; },
    readout: p => { const l = 6 * p.t * p.h / 100; return [['Expected blocks', num(l, 1), true], ['Probability of finding none', pct(Math.exp(-l), 1)], ['Revenue volatility (sd / mean)', pct(1 / Math.sqrt(l), 0)]]; },
    tip: (p, x) => { const k = Math.max(0, Math.round(x)), l = 6 * p.t * p.h / 100; return `k = <b>${k}</b><br>probability ${pct(pois(k, l), 2)}`; }
  });

  /* I.2.2 Threshold custody: loss and theft against the signing threshold. */
  const bsf = (m, n, p) => { let s = 0; for (let j = m; j <= n; j++) { let c = 1; for (let i = 0; i < j; i++) c = c * (n - i) / (i + 1); s += c * Math.pow(p, j) * Math.pow(1 - p, n - j); } return s; };
  mk('cr-multisig', {
    title: 'The custody trade-off of k-of-n keys',
    sub: 'Probability that funds are lost (more than n − k keys lost) and stolen (at least k keys compromised) for every signing threshold k with n keys, each lost and compromised independently. The vertical axis is logarithmic.',
    legend: [['Loss', C2], ['Theft', C1], ['Loss + theft', INK2, 1]],
    sliders: [{ key: 'n', label: 'Number of keys n', min: 1, max: 9, step: 1, value: 5, fmt: v => v.toFixed(0) },
              { key: 'l', label: 'Loss probability per key (%)', min: 0.5, max: 30, step: 0.5, value: 5, fmt: v => v.toFixed(1) + '%' },
              { key: 'th', label: 'Compromise probability per key (%)', min: 0.1, max: 20, step: 0.1, value: 2, fmt: v => v.toFixed(1) + '%' }],
    x: p => [1, Math.max(2, p.n)], xl: 'Signing threshold k', yl: 'Probability', xf: v => v.toFixed(0), yf: v => pow10(v), ylim: () => [-12, 0.2],
    series: p => { const a = [], b = [], c = []; for (let k = 1; k <= p.n; k++) { const L = bsf(p.n - k + 1, p.n, p.l / 100), T = bsf(k, p.n, p.th / 100); a.push([k, Math.log10(Math.max(L, 1e-12))]); b.push([k, Math.log10(Math.max(T, 1e-12))]); c.push([k, Math.log10(Math.max(L + T, 1e-12))]); } return [{ pts: c, color: INK2, dash: '4 3', width: 1.4 }, { pts: a, color: C2 }, { pts: b, color: C1 }]; },
    marks: p => { let best = 1, bv = 9; for (let k = 1; k <= p.n; k++) { const t = bsf(p.n - k + 1, p.n, p.l / 100) + bsf(k, p.n, p.th / 100); if (t < bv) { bv = t; best = k; } } return [{ x: best, y: Math.log10(bv), color: INK2, label: best + '-of-' + p.n }]; },
    readout: p => { let best = 1, bv = 9; for (let k = 1; k <= p.n; k++) { const t = bsf(p.n - k + 1, p.n, p.l / 100) + bsf(k, p.n, p.th / 100); if (t < bv) { bv = t; best = k; } } return [['Threshold minimizing total risk', best + '-of-' + p.n, true], ['Loss at that threshold', pct(bsf(p.n - best + 1, p.n, p.l / 100), 3)], ['Theft at that threshold', pct(bsf(best, p.n, p.th / 100), 4)], ['Single key: loss, theft', pct(p.l / 100, 1) + ', ' + pct(p.th / 100, 1)]]; },
    tip: (p, x) => { const k = Math.min(p.n, Math.max(1, Math.round(x))); return `<b>${k}-of-${p.n}</b><br>loss ${pct(bsf(p.n - k + 1, p.n, p.l / 100), 3)} · theft ${pct(bsf(k, p.n, p.th / 100), 4)}`; }
  });

  /* I.2.3 Re-execution against succinct proofs. */
  mk('cr-zkcost', {
    title: 'When does a succinct proof pay?',
    sub: 'Total cost of verifying a computation, in multiples of one execution, when n verifiers each re-execute it, against proving it once at overhead κ and having each verifier check the proof at a small cost. Both axes are logarithmic.',
    legend: [['Re-execution n·T', C2], ['Proof: κ·T + n·(check cost)', C1]],
    sliders: [{ key: 'k', label: 'Proving overhead κ (log10)', min: 1, max: 6, step: 0.1, value: 3, fmt: v => pow10(v) + '×' },
              { key: 'v', label: 'Cost of checking a proof (share of one execution)', min: 0.0001, max: 0.2, step: 0.0001, value: 0.01, fmt: v => v.toFixed(4) },
              { key: 'n', label: 'Verifiers (log10, marker)', min: 0, max: 7, step: 0.1, value: 4, fmt: v => pow10(v) }],
    x: () => [0, 7], xl: 'Number of verifiers n', yl: 'Total cost', xf: v => pow10(v), yf: v => pow10(v), ylim: () => [-0.5, 7.5],
    series: p => { const a = [], b = []; for (const ln of lin(0, 7, 140)) { const n = Math.pow(10, ln); a.push([ln, ln]); b.push([ln, Math.log10(Math.pow(10, p.k) + n * p.v)]); } return [{ pts: a, color: C2 }, { pts: b, color: C1, width: 2.5 }]; },
    marks: p => { const n = Math.pow(10, p.n); return [{ x: p.n, y: Math.log10(Math.pow(10, p.k) + n * p.v), color: C1 }]; },
    readout: p => { const K = Math.pow(10, p.k), be = p.v < 1 ? K / (1 - p.v) : Infinity, n = Math.pow(10, p.n), pr = K + n * p.v; return [['Break-even number of verifiers', Number.isFinite(be) ? num(be, 0) : 'never', true], ['Cost with proofs at the marker', num(pr, 0) + '×'], ['Saving against re-execution', n > pr ? pct(1 - pr / n, 1) : 'none']]; },
    tip: (p, x) => { const n = Math.pow(10, x); return `n = <b>${num(n, 0)}</b><br>re-execution ${num(n, 0)} · proof ${num(Math.pow(10, p.k) + n * p.v, 0)}`; }
  });
}

/* ---------- Part II widgets ---------- */
{
  const W = window.CompWidgets, mk = W.__mk, { pct, num, pow10, lin } = W.__u;
  const C1 = 'var(--series1)', C2 = 'var(--series2)', C3 = 'var(--series3)', C4 = 'var(--series4)', C5 = 'var(--series5)', INK2 = 'var(--ink2)';

  /* II.1.1 Fault tolerance under the classical regimes. */
  mk('cr-bft', {
    title: 'How many faulty parties can consensus tolerate?',
    sub: 'Largest number of Byzantine parties f against the number of parties n: without signatures (f < n/3), with signatures for agreement (f < n/2) and for broadcast (f < n), all under synchronous communication.',
    legend: [['Signed broadcast: f ≤ n − 1', C1], ['Signed agreement: f < n/2', C3], ['No signatures: f < n/3', C2]],
    sliders: [{ key: 'n', label: 'Number of parties n', min: 3, max: 40, step: 1, value: 10, fmt: v => v.toFixed(0) },
              { key: 'f', label: 'Faulty parties f', min: 0, max: 39, step: 1, value: 3, fmt: v => v.toFixed(0) }],
    x: () => [3, 40], xl: 'Number of parties n', yl: 'Largest tolerable f', xf: v => v.toFixed(0), yf: v => v.toFixed(0), zero: true,
    series: () => { const a = [], b = [], c = []; for (let n = 3; n <= 40; n++) { a.push([n, n - 1]); b.push([n, Math.floor((n - 1) / 2)]); c.push([n, Math.floor((n - 1) / 3)]); } return [{ pts: a, color: C1 }, { pts: b, color: C3 }, { pts: c, color: C2, width: 2.5 }]; },
    marks: p => [{ x: p.n, y: Math.min(p.f, p.n), color: INK2, label: 'f = ' + Math.min(p.f, p.n) }],
    readout: p => { const n = p.n, f = Math.min(p.f, n), ok = b => b ? 'tolerated' : 'not tolerated'; return [['No signatures (max ' + Math.floor((n - 1) / 3) + ')', ok(f <= Math.floor((n - 1) / 3)), true], ['Signed agreement (max ' + Math.floor((n - 1) / 2) + ')', ok(f <= Math.floor((n - 1) / 2))], ['Signed broadcast (max ' + (n - 1) + ')', ok(f <= n - 1)], ['Rounds needed by Dolev–Strong', (f + 1).toFixed(0)]]; },
    tip: (p, x) => { const n = Math.round(x); return `n = <b>${n}</b><br>max f: ${Math.floor((n - 1) / 3)} · ${Math.floor((n - 1) / 2)} · ${n - 1}`; }
  });

  /* II.1.2 Quorum intersection. */
  mk('cr-quorum', {
    title: 'Do two quorums always share an honest party?',
    sub: 'With n parties of which f may be faulty, a partially synchronous protocol acts on quorums of n − f. Two quorums overlap in at least n − 2f parties, and safety needs at least f + 1 of them so that one is honest.',
    legend: [['Smallest overlap n − 2f', C1], ['Needed f + 1', C2]],
    sliders: [{ key: 'n', label: 'Number of parties n', min: 4, max: 100, step: 1, value: 10, fmt: v => v.toFixed(0) },
              { key: 'f', label: 'Faulty parties f (marker)', min: 0, max: 50, step: 1, value: 3, fmt: v => v.toFixed(0) }],
    x: p => [0, Math.floor(p.n / 2)], xl: 'Faulty parties tolerated f', yl: 'Parties', xf: v => v.toFixed(0), yf: v => v.toFixed(0), zero: true,
    series: p => { const a = [], b = []; for (let f = 0; f <= Math.floor(p.n / 2); f++) { a.push([f, p.n - 2 * f]); b.push([f, f + 1]); } return [{ pts: a, color: C1, width: 2.5 }, { pts: b, color: C2, width: 2.5 }]; },
    marks: p => { const f = Math.min(p.f, Math.floor(p.n / 2)); return [{ x: f, y: p.n - 2 * f, color: p.n - 2 * f >= f + 1 ? C3 : C5, label: p.n - 2 * f >= f + 1 ? 'safe' : 'unsafe' }]; },
    readout: p => { const f = Math.min(p.f, Math.floor(p.n / 2)); return [['Quorum size n − f', (p.n - f).toFixed(0), true], ['Smallest overlap', (p.n - 2 * f).toFixed(0)], ['Largest tolerable f', Math.floor((p.n - 1) / 3).toFixed(0)], ['Chosen f', p.n - 2 * f >= f + 1 ? 'safe' : 'unsafe: conflicting decisions possible']]; },
    tip: (p, x) => { const f = Math.round(x); return `f = <b>${f}</b><br>overlap ${p.n - 2 * f} · needed ${f + 1}`; }
  });

  /* II.1.3 Views until an honest leader, and latency. */
  mk('cr-views', {
    title: 'Faulty leaders and the latency of Byzantine consensus',
    sub: 'Probability that deciding a block takes k views when each view\'s leader is faulty or offline with probability β; each failed view costs a timeout and the successful one a normal block time.',
    legend: [['Probability of k views', C1]],
    sliders: [{ key: 'b', label: 'Faulty-leader share β', min: 0, max: 0.33, step: 0.01, value: 0.2, fmt: v => pct(v, 0) },
              { key: 't', label: 'View timeout (seconds)', min: 1, max: 30, step: 0.5, value: 6, fmt: v => v.toFixed(1) + ' s' },
              { key: 'bt', label: 'Normal block time (seconds)', min: 0.4, max: 12, step: 0.1, value: 2, fmt: v => v.toFixed(1) + ' s' }],
    x: () => [1, 10], xl: 'Views needed', yl: 'Probability', xf: v => v.toFixed(0), yf: v => pct(v, 0), zero: true,
    series: p => [{ pts: Array.from({ length: 10 }, (_, i) => [i + 1, (1 - p.b) * Math.pow(p.b, i)]), color: C1, width: 2.5 }],
    readout: p => { const m = 1 / (1 - p.b), q99 = p.b > 0 ? Math.max(1, Math.ceil(Math.log(0.01) / Math.log(p.b))) : 1; return [['Mean views', m.toFixed(3), true], ['99th percentile', q99 + ' views'], ['Expected latency', ((m - 1) * p.t + p.bt).toFixed(1) + ' s'], ['99th-percentile latency', ((q99 - 1) * p.t + p.bt).toFixed(1) + ' s']]; },
    tip: (p, x) => { const k = Math.max(1, Math.round(x)); return `<b>${k}</b> views<br>probability ${pct((1 - p.b) * Math.pow(p.b, k - 1), 2)}`; }
  });

  /* II.2.1 Identity voting versus resource weighting. */
  mk('cr-sybil', {
    title: 'Why permissionless protocols weight resources, not identities',
    sub: 'An attacker\'s share of influence against the number of identities it creates, when honest participants each have one identity, under identity voting and under weighting by a scarce resource. The horizontal axis is logarithmic.',
    legend: [['Identity voting', C2], ['Resource weighting', C1]],
    sliders: [{ key: 'h', label: 'Honest participants', min: 10, max: 1000, step: 10, value: 100, fmt: v => v.toFixed(0) },
              { key: 'r', label: 'Attacker share of resources (%)', min: 1, max: 60, step: 1, value: 10, fmt: v => v.toFixed(0) + '%' },
              { key: 'k', label: 'Identities created (log10, marker)', min: 0, max: 4, step: 0.1, value: 2, fmt: v => pow10(v) }],
    x: () => [0, 4], xl: 'Identities created by the attacker', yl: 'Attacker share of influence', xf: v => pow10(v), yf: v => pct(v, 0), zero: true, ylim: () => [0, 1],
    series: p => [{ pts: lin(0, 4).map(l => [l, Math.pow(10, l) / (Math.pow(10, l) + p.h)]), color: C2, width: 2.5 }, { pts: [[0, p.r / 100], [4, p.r / 100]], color: C1, width: 2.5 }],
    marks: p => [{ x: p.k, y: Math.pow(10, p.k) / (Math.pow(10, p.k) + p.h), color: C2 }],
    readout: p => { const k = Math.pow(10, p.k), Rh = 100 - p.r; return [['Share under identity voting', pct(k / (k + p.h), 1), true], ['Share under resource weighting', pct(p.r / 100, 1)], ['Resources to reach one-third', num(0.5 * Rh, 0) + ' units (honest ' + num(Rh, 0) + ')'], ['Resources to reach one-half', num(Rh, 0) + ' units']]; },
    tip: (p, x) => { const k = Math.pow(10, x); return `<b>${num(k, 0)}</b> identities<br>identity share ${pct(k / (k + p.h), 1)}`; }
  });

  /* II.2.2 Network delay, orphan rate and the security threshold. */
  const bstar = v => { let a = 1e-9, b = 0.5; for (let i = 0; i < 60; i++) { const c = (a + b) / 2; if (c - (1 - c) / (1 + (1 - c) * v) < 0) a = c; else b = c; } return (a + b) / 2; };
  mk('cr-delay', {
    title: 'Block speed, forks and the security threshold of the longest chain',
    sub: 'The largest attacker share the longest-chain rule tolerates, β < (1 − β)/(1 + (1 − β)λΔ) (Dembo et al. 2020), and the orphan rate 1 − exp(−Δ/T), against the average block interval T for a chosen propagation delay Δ. The horizontal axis is logarithmic.',
    legend: [['Tolerable attacker share', C1], ['Orphan rate', C2]],
    sliders: [{ key: 'd', label: 'Propagation delay Δ (seconds)', min: 0.5, max: 20, step: 0.5, value: 6, fmt: v => v.toFixed(1) + ' s' },
              { key: 'T', label: 'Block interval (log10 seconds, marker)', min: 0, max: 3, step: 0.05, value: Math.log10(600), fmt: v => num(Math.pow(10, v), 0) + ' s' }],
    x: () => [0, 3], xl: 'Average block interval T', yl: 'Share', xf: v => num(Math.pow(10, v), 0) + ' s', yf: v => pct(v, 0), zero: true, ylim: () => [0, 1],
    series: p => [{ pts: lin(0, 3, 120).map(l => [l, bstar(p.d / Math.pow(10, l))]), color: C1, width: 2.5 }, { pts: lin(0, 3, 120).map(l => [l, 1 - Math.exp(-p.d / Math.pow(10, l))]), color: C2, width: 2.2 }],
    marks: p => [{ x: p.T, y: bstar(p.d / Math.pow(10, p.T)), color: C1 }],
    readout: p => { const T = Math.pow(10, p.T), b = bstar(p.d / T); return [['Tolerable attacker share', pct(b, 1), true], ['Orphan rate', pct(1 - Math.exp(-p.d / T), 2)], ['Blocks per day', num(86400 / T, 0)], ['Orphaned blocks per day', num(86400 / T * (1 - Math.exp(-p.d / T)), 1)]]; },
    tip: (p, x) => { const T = Math.pow(10, x); return `T = <b>${num(T, 0)} s</b><br>threshold ${pct(bstar(p.d / T), 1)} · orphans ${pct(1 - Math.exp(-p.d / T), 1)}`; }
  });

  /* II.2.3 Committee sampling by stake. */
  const pois = (k, l) => { let lp = -l + k * Math.log(l); for (let j = 2; j <= k; j++) lp -= Math.log(j); return Math.exp(lp); };
  const psf = (m, l) => { let s = 0, t = pois(m, l); for (let k = m; k < m + 5000 && t > 1e-320; k++) { s += t; t *= l / (k + 1); } return s; };
  mk('cr-committee', {
    title: 'How safe is a committee sampled by stake?',
    sub: 'Distribution of the number of seats won by an adversary with a given share of stake on a committee whose seats are Poisson with the chosen mean, as in Algorand. The protocol fails if the adversary wins a third of the seats (dashed line).',
    legend: [['Probability of k adversarial seats', C1], ['One-third of seats', C2, '4 3']],
    sliders: [{ key: 'b', label: 'Adversary stake share', min: 0.05, max: 0.4, step: 0.01, value: 0.25, fmt: v => pct(v, 0) },
              { key: 't', label: 'Committee size (expected seats)', min: 20, max: 3000, step: 10, value: 1000, fmt: v => num(v, 0) }],
    x: p => [Math.max(0, p.b * p.t - 6 * Math.sqrt(p.b * p.t)), Math.max(p.t / 3 * 1.1, p.b * p.t + 6 * Math.sqrt(p.b * p.t))], xl: 'Adversarial seats', yl: 'Probability', xf: v => num(v, 0), yf: v => pct(v, 1), zero: true,
    series: p => { const l = p.b * p.t, lo = Math.max(0, Math.floor(l - 6 * Math.sqrt(l))), hi = Math.ceil(Math.max(p.t / 3 * 1.1, l + 6 * Math.sqrt(l))), pts = []; let mx = 0; for (let k = lo; k <= hi; k++) { const v = pois(k, l); pts.push([k, v]); mx = Math.max(mx, v); } return [{ pts, color: C1, width: 2.3 }, { pts: [[p.t / 3, 0], [p.t / 3, mx]], color: C2, dash: '4 3', width: 1.6 }]; },
    readout: p => { const l = p.b * p.t, pr = psf(Math.ceil(p.t / 3), l); let need = NaN; if (p.b < 1 / 3) for (let t = 20; t <= 200000; t = Math.ceil(t * 1.05)) { if (psf(Math.ceil(t / 3), p.b * t) < 1e-9) { need = t; break; } } return [['Expected adversarial seats', num(l, 0), true], ['Probability of ≥ 1/3 of seats', pr < 1e-300 ? '< 1e-300' : pr.toExponential(2)], ['Committee size for < 1e-9', Number.isFinite(need) ? num(need, 0) + ' seats' : 'unattainable']]; },
    tip: (p, x) => { const k = Math.round(x); return `<b>${k}</b> seats<br>probability ${pois(k, p.b * p.t).toExponential(2)}`; }
  });

  /* II.2.4 Slashing as the economic cost of a safety violation. */
  mk('cr-slash', {
    title: 'What a safety violation costs under accountable safety',
    sub: 'Minimum value destroyed by slashing when conflicting blocks are finalized, a share of the value staked, against the fall in the token price by the time the penalty is applied, compared with an attacker\'s gain.',
    legend: [['Value slashed', C1], ['Attacker\'s gain', C2, '4 3']],
    sliders: [{ key: 's', label: 'Value staked ($ billion)', min: 1, max: 200, step: 1, value: 102, fmt: v => '$' + v.toFixed(0) + 'bn' },
              { key: 'sh', label: 'Share of stake slashed', min: 0.05, max: 1, step: 0.01, value: 0.34, fmt: v => pct(v, 0) },
              { key: 'g', label: 'Attacker\'s gain ($ billion)', min: 0.1, max: 50, step: 0.1, value: 5, fmt: v => '$' + v.toFixed(1) + 'bn' },
              { key: 'f', label: 'Price fall (marker, %)', min: 0, max: 100, step: 1, value: 50, fmt: v => v.toFixed(0) + '%' }],
    x: () => [0, 100], xl: 'Fall in the token price (%)', yl: '$ billion', xf: v => v.toFixed(0) + '%', yf: v => v.toFixed(0), zero: true,
    series: p => [{ pts: [[0, p.s * p.sh], [100, 0]], color: C1, width: 2.5 }, { pts: [[0, p.g], [100, p.g]], color: C2, dash: '4 3', width: 1.6 }],
    marks: p => [{ x: p.f, y: p.s * p.sh * (1 - p.f / 100), color: C1 }],
    readout: p => { const v = p.s * p.sh, fx = 100 * (1 - p.g / v); return [['Value slashed at the chosen fall', '$' + (v * (1 - p.f / 100)).toFixed(1) + 'bn', true], ['Value slashed if the price holds', '$' + v.toFixed(1) + 'bn'], ['Deterrence fails beyond a fall of', fx > 0 ? fx.toFixed(0) + '%' : 'any price: gain exceeds penalty']]; },
    tip: (p, x) => `fall <b>${x.toFixed(0)}%</b><br>slashed $${(p.s * p.sh * (1 - x / 100)).toFixed(1)}bn`
  });
}

/* ---------- Part III.1 widgets ---------- */
{
  const W = window.CompWidgets, mk = W.__mk, { pct, num, pow10, lin } = W.__u;
  const C1 = 'var(--series1)', C2 = 'var(--series2)', C3 = 'var(--series3)', C4 = 'var(--series4)', C5 = 'var(--series5)', INK2 = 'var(--ink2)';

  /* III.1.1 Fork races and the coordination game. */
  const Pd = (s, d) => Math.pow(s, d) / (Math.pow(s, d) + Math.pow(1 - s, d));
  mk('cr-race', {
    title: 'Fork races and the pull of the majority',
    sub: 'Probability that branch A wins a fork race, s^d / (s^d + (1 − s)^d), against the share s of hash power on A, when a lead of d blocks settles the race. A small miner\'s expected reward on each branch is proportional to that branch\'s probability of winning.',
    legend: [['A wins (reward on A)', C1], ['B wins (reward on B)', C2]],
    sliders: [{ key: 'd', label: 'Lead that settles the race d', min: 1, max: 10, step: 1, value: 2, fmt: v => v.toFixed(0) + ' blocks' },
              { key: 's', label: 'Share on A (marker)', min: 0.01, max: 0.99, step: 0.01, value: 0.6, fmt: v => pct(v, 0) }],
    x: () => [0, 1], xl: 'Share of hash power on branch A', yl: 'Probability', xf: v => pct(v, 0), yf: v => pct(v, 0), zero: true, ylim: () => [0, 1],
    series: p => [{ pts: lin(0.001, 0.999).map(s => [s, Pd(s, p.d)]), color: C1, width: 2.5 }, { pts: lin(0.001, 0.999).map(s => [s, 1 - Pd(s, p.d)]), color: C2, width: 2.2 }],
    marks: p => [{ x: p.s, y: Pd(p.s, p.d), color: C1 }],
    readout: p => { const a = Pd(p.s, p.d); return [['Probability A wins', pct(a, 1), true], ['Small miner: reward on A vs B', (a / Math.max(1 - a, 1e-9)).toFixed(2) + '× as much'], ['Best response', a > 0.5 ? 'mine on A' : a < 0.5 ? 'mine on B' : 'indifferent']]; },
    tip: (p, x) => `s = <b>${pct(x, 0)}</b><br>A wins ${pct(Pd(x, p.d), 1)}`
  });

  /* III.1.3 The security budget as the subsidy halves. */
  const subsidyAt = y => 50 / Math.pow(2, Math.floor((y - 2009) * 52560 / 210000));
  mk('cr-budget', {
    title: 'Who pays for Bitcoin\'s security after the subsidy?',
    sub: 'Annual dollar value of miners\' revenue from the block subsidy and from fees, for a chosen growth rate of the bitcoin price from $100,000 in 2025 and a chosen level and growth of fees per block. The vertical axis is logarithmic.',
    legend: [['Subsidy', C1], ['Fees', C2], ['Total', INK2, '4 3']],
    sliders: [{ key: 'g', label: 'Price growth (% a year)', min: -10, max: 30, step: 0.5, value: 10, fmt: v => v.toFixed(1) + '%' },
              { key: 'f', label: 'Fees per block in 2025 (BTC)', min: 0.01, max: 2, step: 0.01, value: 0.05, fmt: v => v.toFixed(2) },
              { key: 'fg', label: 'Growth of fees in BTC (% a year)', min: -5, max: 20, step: 0.5, value: 3, fmt: v => v.toFixed(1) + '%' },
              { key: 'y', label: 'Year (marker)', min: 2025, max: 2100, step: 1, value: 2040, fmt: v => v.toFixed(0) }],
    x: () => [2025, 2100], xl: 'Year', yl: 'Dollars a year', xf: v => v.toFixed(0), yf: v => '$' + pow10(v), ylim: () => [6, 14],
    series: p => { const P = y => 1e5 * Math.pow(1 + p.g / 100, y - 2025), F = y => p.f * Math.pow(1 + p.fg / 100, y - 2025); const a = [], b = [], c = []; for (let y = 2025; y <= 2100; y += 0.25) { const S = subsidyAt(y) * 52560 * P(y), Fe = F(y) * 52560 * P(y); a.push([y, Math.log10(Math.max(S, 1))]); b.push([y, Math.log10(Math.max(Fe, 1))]); c.push([y, Math.log10(S + Fe)]); } return [{ pts: c, color: INK2, dash: '4 3', width: 1.4 }, { pts: a, color: C1, width: 2.3 }, { pts: b, color: C2, width: 2.3 }]; },
    readout: p => { const y = p.y, P = 1e5 * Math.pow(1 + p.g / 100, y - 2025), S = subsidyAt(y) * 52560 * P, Fe = p.f * Math.pow(1 + p.fg / 100, y - 2025) * 52560 * P; return [['Subsidy per block in ' + y, subsidyAt(y).toPrecision(3) + ' BTC', true], ['Subsidy, $ a year', '$' + pow10(Math.log10(S))], ['Total miner revenue', '$' + pow10(Math.log10(S + Fe))], ['Share from fees', pct(Fe / (S + Fe), 1)]]; },
    tip: (p, x) => `year <b>${Math.round(x)}</b><br>subsidy ${subsidyAt(x).toPrecision(3)} BTC per block`
  });

  /* III.1.4 Income risk of mining alone or in a pool. */
  mk('cr-pool', {
    title: 'Why miners pool: the variability of mining income',
    sub: 'Coefficient of variation of a miner\'s monthly revenue, 1/√(blocks expected), against its share of hash power, when it mines alone and when it shares the rewards of a pool of the chosen size in proportion to its work (4,380 blocks a month network-wide).',
    legend: [['Mining alone', C2], ['In the pool', C1]],
    sliders: [{ key: 'P', label: 'Pool size (% of hash power)', min: 1, max: 40, step: 1, value: 20, fmt: v => v.toFixed(0) + '%' },
              { key: 'h', label: 'Miner\'s share (log10 %, marker)', min: -4, max: 1, step: 0.05, value: -2, fmt: v => pow10(v) + '%' }],
    x: () => [-4, 1], xl: 'Miner\'s share of hash power (%)', yl: 'Coefficient of variation', xf: v => pow10(v) + '%', yf: v => pow10(v), ylim: () => [-2, 2.5],
    series: p => [{ pts: lin(-4, 1).map(l => [l, Math.log10(1 / Math.sqrt(4380 * Math.pow(10, l) / 100))]), color: C2, width: 2.5 }, { pts: [[-4, Math.log10(1 / Math.sqrt(4380 * p.P / 100))], [1, Math.log10(1 / Math.sqrt(4380 * p.P / 100))]], color: C1, width: 2.5 }],
    marks: p => [{ x: p.h, y: Math.log10(1 / Math.sqrt(4380 * Math.pow(10, p.h) / 100)), color: C2 }],
    readout: p => { const lam = 4380 * Math.pow(10, p.h) / 100, lp = 4380 * p.P / 100; return [['Blocks expected per month alone', lam < 0.1 ? lam.toExponential(1) : num(lam, 2), true], ['Probability of no block in a month', pct(Math.exp(-lam), 1)], ['Variability alone', pct(1 / Math.sqrt(lam), 0)], ['Variability in the pool', pct(1 / Math.sqrt(lp), 1)]]; },
    tip: (p, x) => { const lam = 4380 * Math.pow(10, x) / 100; return `share <b>${pow10(x)}%</b><br>alone ${pct(1 / Math.sqrt(lam), 0)} · pool ${pct(1 / Math.sqrt(4380 * p.P / 100), 1)}`; }
  });

  /* III.1.5 Tullock contest with one low-cost miner. */
  const tul = (a, n) => { const sumc = n - a, X = (n - 1) / sumc, s1 = Math.max(0, 1 - (1 - a) * X), s = Math.max(0, 1 - X), prof1 = s1 * s1, prof = s * s; return { s1, s, ps: prof1 / (prof1 + (n - 1) * prof), dis: X * ((1 - a) * s1 + (n - 1) * s) }; };
  mk('cr-tullock', {
    title: 'Mining as a contest: cost advantages and dissipation',
    sub: 'Equilibrium hash shares in a Tullock contest for a fixed reward between one miner with lower unit costs and n − 1 identical rivals, against the low-cost miner\'s advantage, with the share of the reward spent on mining.',
    legend: [['Low-cost miner\'s share', C1], ['Each rival\'s share', C2], ['Reward dissipated', INK2, '4 3']],
    sliders: [{ key: 'n', label: 'Number of miners n', min: 2, max: 30, step: 1, value: 10, fmt: v => v.toFixed(0) },
              { key: 'a', label: 'Cost advantage (marker, %)', min: 0, max: 60, step: 1, value: 10, fmt: v => v.toFixed(0) + '%' }],
    x: () => [0, 60], xl: 'Low-cost miner\'s cost advantage (%)', yl: 'Share', xf: v => v.toFixed(0) + '%', yf: v => pct(v, 0), zero: true, ylim: () => [0, 1],
    series: p => { const a = [], b = [], c = []; for (const x of lin(0, 60, 120)) { const t = tul(x / 100, p.n); a.push([x, t.s1]); b.push([x, t.s]); c.push([x, t.dis]); } return [{ pts: c, color: INK2, dash: '4 3', width: 1.4 }, { pts: a, color: C1, width: 2.5 }, { pts: b, color: C2, width: 2.3 }]; },
    marks: p => [{ x: p.a, y: tul(p.a / 100, p.n).s1, color: C1 }],
    readout: p => { const t = tul(p.a / 100, p.n); return [['Low-cost miner\'s hash share', pct(t.s1, 1), true], ['Each rival\'s share', pct(t.s, 1)], ['Low-cost miner\'s share of profits', pct(t.ps, 1)], ['Reward dissipated', pct(t.dis, 1)]]; },
    tip: (p, x) => { const t = tul(x / 100, p.n); return `advantage <b>${x.toFixed(0)}%</b><br>shares ${pct(t.s1, 1)} vs ${pct(t.s, 1)}`; }
  });
}

/* ---------- Part III.2 widgets ---------- */
{
  const W = window.CompWidgets, mk = W.__mk, { pct, num, pow10, lin } = W.__u;
  const C1 = 'var(--series1)', C2 = 'var(--series2)', C3 = 'var(--series3)', INK2 = 'var(--ink2)';

  /* III.2.2 Pólya urn: dispersion of a validator's share. */
  const urnSd = (p, c, n) => Math.sqrt(p * (1 - p) * (1 - Math.pow(1 - Math.pow(c / (1 + c), 2), n)));
  mk('cr-urn', {
    title: 'Does staking make the rich richer?',
    sub: 'Standard deviation of a validator\'s share of stake when each block pays its proposer a fraction c of total stake and proposers are drawn in proportion to stake (a Pólya urn). The expected share never changes; only its dispersion grows. Both axes are logarithmic.',
    legend: [['Standard deviation of the share', C1], ['Eventual limit (share ends at 0 or 1)', INK2, '4 3']],
    sliders: [{ key: 'c', label: 'Reward per block (log10 share of stake)', min: -9, max: -2, step: 0.1, value: -3, fmt: v => (100 * Math.pow(10, v)).toPrecision(2) + '%' },
              { key: 'p', label: 'Initial share', min: 0.01, max: 0.5, step: 0.01, value: 0.1, fmt: v => pct(v, 0) },
              { key: 'n', label: 'Blocks (log10, marker)', min: 1, max: 9, step: 0.1, value: Math.log10(5000), fmt: v => pow10(v) }],
    x: () => [1, 9], xl: 'Blocks', yl: 'Standard deviation (share)', xf: v => pow10(v), yf: v => pow10(v), ylim: () => [-6, 0],
    series: p => { const c = Math.pow(10, p.c); return [{ pts: lin(1, 9, 160).map(l => [l, Math.log10(Math.max(urnSd(p.p, c, Math.pow(10, l)), 1e-7))]), color: C1, width: 2.5 }, { pts: [[1, Math.log10(Math.sqrt(p.p * (1 - p.p)))], [9, Math.log10(Math.sqrt(p.p * (1 - p.p)))]], color: INK2, dash: '4 3', width: 1.3 }]; },
    marks: p => { const c = Math.pow(10, p.c); return [{ x: p.n, y: Math.log10(Math.max(urnSd(p.p, c, Math.pow(10, p.n)), 1e-7)), color: C1 }]; },
    readout: p => { const c = Math.pow(10, p.c), n = Math.pow(10, p.n), sd = urnSd(p.p, c, n), a = Math.pow(c / (1 + c), 2), half = Math.log(2) / a; return [['Standard deviation after ' + pow10(p.n) + ' blocks', (100 * sd).toPrecision(3) + ' points', true], ['Approximate 90% range', pct(Math.max(0, p.p - 1.645 * sd), 1) + ' to ' + pct(Math.min(1, p.p + 1.645 * sd), 1)], ['Blocks to half the eventual dispersion', half > 1e15 ? 'more than 10^15' : num(half, 0)]]; },
    tip: (p, x) => `<b>${pow10(x)}</b> blocks<br>sd ${(100 * urnSd(p.p, Math.pow(10, p.c), Math.pow(10, x))).toPrecision(3)} points`
  });

  /* III.2.3 Liquid staking discounts from the exit queue, and leveraged loops. */
  mk('cr-lst', {
    title: 'What the exit queue does to liquid staking tokens',
    sub: 'Discount of a liquid staking token, 1 − exp(−(ρ − y)T), when an arbitrageur who requires ρ a year buys it, redeems it through a queue that takes T to clear and earns the staking yield y meanwhile.',
    legend: [['Implied discount', C1]],
    sliders: [{ key: 'e', label: 'Exit rate (thousand ETH a day)', min: 10, max: 300, step: 1, value: 57.6, fmt: v => v.toFixed(1) + 'k' },
              { key: 'rho', label: 'Arbitrageur\'s required return ρ (%)', min: 3, max: 100, step: 1, value: 25, fmt: v => v.toFixed(0) + '%' },
              { key: 'y', label: 'Staking yield y (%)', min: 0, max: 8, step: 0.1, value: 3, fmt: v => v.toFixed(1) + '%' },
              { key: 'q', label: 'Queue (million ETH, marker)', min: 0, max: 10, step: 0.1, value: 2, fmt: v => v.toFixed(1) + 'M' },
              { key: 'ltv', label: 'Loan-to-value of a staking loop (%)', min: 0, max: 95, step: 1, value: 90, fmt: v => v.toFixed(0) + '%' },
              { key: 'b', label: 'Borrowing rate for ETH (%)', min: 0, max: 10, step: 0.1, value: 2.5, fmt: v => v.toFixed(1) + '%' }],
    x: () => [0, 10], xl: 'Withdrawal queue (million ETH)', yl: 'Discount', xf: v => v.toFixed(0) + 'M', yf: v => pct(v, 1), zero: true,
    series: p => [{ pts: lin(0, 10).map(q => [q, 1 - Math.exp(-(p.rho - p.y) / 100 * q * 1e6 / (p.e * 1e3) / 365)]), color: C1, width: 2.5 }],
    marks: p => [{ x: p.q, y: 1 - Math.exp(-(p.rho - p.y) / 100 * p.q * 1e6 / (p.e * 1e3) / 365), color: C1 }],
    readout: p => { const days = p.q * 1e6 / (p.e * 1e3), d = 1 - Math.exp(-(p.rho - p.y) / 100 * days / 365), lev = 1 / (1 - p.ltv / 100); return [['Days to exit', days.toFixed(1), true], ['Implied discount', pct(d, 2)], ['Loop exposure', lev.toFixed(1) + '× capital'], ['Loop yield', pct((p.y * lev - p.b * (lev - 1)) / 100, 1)], ['Token fall that wipes out the loop', pct(1 / lev, 1)]]; },
    tip: (p, x) => `queue <b>${x.toFixed(1)}M</b><br>discount ${pct(1 - Math.exp(-(p.rho - p.y) / 100 * x * 1e6 / (p.e * 1e3) / 365), 2)}`
  });
}

/* ---------- Part IV widgets ---------- */
{
  const W = window.CompWidgets, mk = W.__mk, { pct, num, pow10, lin } = W.__u;
  const C1 = 'var(--series1)', C2 = 'var(--series2)', C3 = 'var(--series3)', INK2 = 'var(--ink2)';

  /* IV.1.2 Profit of a rented attack (Gans and Halaburda). */
  mk('cr-rent', {
    title: 'Is a rented majority attack profitable?',
    sub: 'Attacker\'s profit, in block rewards, from a double spend V when it rents hash power at a premium A over honest miners\' cost, mines n blocks on its own branch and collects their rewards at a price that has fallen by the chosen share: V − A·n + n·(1 − fall).',
    legend: [['Profit', C1], ['Break-even', INK2, '4 3']],
    sliders: [{ key: 'v', label: 'Double spend V (block rewards)', min: 0, max: 200, step: 1, value: 50, fmt: v => v.toFixed(0) },
              { key: 'n', label: 'Blocks mined on the attack branch', min: 1, max: 100, step: 1, value: 12, fmt: v => v.toFixed(0) },
              { key: 'a', label: 'Rental premium A', min: 1, max: 5, step: 0.05, value: 1.25, fmt: v => v.toFixed(2) + '×' },
              { key: 'f', label: 'Price fall (marker, %)', min: 0, max: 100, step: 1, value: 30, fmt: v => v.toFixed(0) + '%' }],
    x: () => [0, 100], xl: 'Fall in the coin\'s price caused by the attack (%)', yl: 'Profit (block rewards)', xf: v => v.toFixed(0) + '%', yf: v => v.toFixed(0),
    series: p => [{ pts: [[0, 0], [100, 0]], color: INK2, dash: '4 3', width: 1.2 }, { pts: lin(0, 100).map(x => [x, p.v - p.a * p.n + p.n * (1 - x / 100)]), color: C1, width: 2.5 }],
    marks: p => [{ x: p.f, y: p.v - p.a * p.n + p.n * (1 - p.f / 100), color: C1 }],
    readout: p => { const pr = p.v - p.a * p.n + p.n * (1 - p.f / 100); return [['Profit at the chosen fall', pr.toFixed(1) + ' rewards', true], ['Net cost of the attack', (p.a * p.n - p.n * (1 - p.f / 100)).toFixed(1) + ' rewards'], ['Smallest double spend worth attacking', Math.max(0, p.a * p.n - p.n * (1 - p.f / 100)).toFixed(1) + ' rewards']]; },
    tip: (p, x) => `fall <b>${x.toFixed(0)}%</b><br>profit ${(p.v - p.a * p.n + p.n * (1 - x / 100)).toFixed(1)}`
  });

  /* IV.1.3 Deterrence per dollar of annual security spending. */
  mk('cr-perdollar', {
    title: 'What a dollar of security buys: stake versus work',
    sub: 'Value of attack deterred per dollar of annual security cost. Proof of stake: a slashable share of stake, valued after the price fall, per dollar of the opportunity cost of holding it. Proof of work: the payments made during the attack, t blocks out of 52,560 a year. The vertical axis is logarithmic.',
    legend: [['Proof of stake', C1], ['Proof of work', C2]],
    sliders: [{ key: 'sh', label: 'Slashable share of stake', min: 0.05, max: 1, step: 0.01, value: 0.333, fmt: v => pct(v, 0) },
              { key: 'r', label: 'Opportunity cost of stake (% a year)', min: 0.5, max: 15, step: 0.1, value: 3, fmt: v => v.toFixed(1) + '%' },
              { key: 't', label: 'Attack duration (blocks)', min: 1, max: 1008, step: 1, value: 6, fmt: v => v.toFixed(0) },
              { key: 'f', label: 'Price fall (marker, %)', min: 0, max: 99.9, step: 0.1, value: 50, fmt: v => v.toFixed(1) + '%' }],
    x: () => [0, 99.9], xl: 'Fall in the token\'s price caused by the attack (%)', yl: 'Dollars deterred per dollar a year', xf: v => v.toFixed(0) + '%', yf: v => pow10(v), ylim: () => [-6, 2],
    series: p => [{ pts: lin(0, 99.9).map(x => [x, Math.log10(p.sh * (1 - x / 100) / (p.r / 100))]), color: C1, width: 2.5 }, { pts: [[0, Math.log10(p.t / 52560)], [99.9, Math.log10(p.t / 52560)]], color: C2, width: 2.3 }],
    marks: p => [{ x: p.f, y: Math.log10(p.sh * (1 - p.f / 100) / (p.r / 100)), color: C1 }],
    readout: p => { const ps = p.sh * (1 - p.f / 100) / (p.r / 100), pw = p.t / 52560, eq = 100 * (1 - pw * p.r / 100 / p.sh); return [['Proof of stake', '$' + ps.toPrecision(3) + ' per $1', true], ['Proof of work', '$' + pw.toPrecision(3) + ' per $1'], ['Ratio', num(ps / pw, 0) + '×'], ['Price fall that equalizes them', eq.toFixed(4) + '%']]; },
    tip: (p, x) => `fall <b>${x.toFixed(1)}%</b><br>stake $${(p.sh * (1 - x / 100) / (p.r / 100)).toPrecision(3)}`
  });

  /* IV.1.4 Nakamoto coefficients and concentration. */
  mk('cr-nakamoto', {
    title: 'How many parties does an attack need?',
    sub: 'Cumulative share of the largest entities when shares decline with rank as k^(−s). The Nakamoto coefficient N(θ) is the number of entities needed to exceed θ; the Herfindahl index gives the lower bound θ²/HHI.',
    legend: [['Cumulative share', C1]],
    sliders: [{ key: 'n', label: 'Number of entities', min: 2, max: 200, step: 1, value: 50, fmt: v => v.toFixed(0) },
              { key: 's', label: 'Steepness s', min: 0, max: 2.5, step: 0.05, value: 1, fmt: v => v.toFixed(2) }],
    x: p => [0, Math.min(p.n, 60)], xl: 'Largest entities combined', yl: 'Cumulative share', xf: v => v.toFixed(0), yf: v => pct(v, 0), zero: true, ylim: () => [0, 1],
    series: p => { const w = Array.from({ length: p.n }, (_, i) => Math.pow(i + 1, -p.s)), S = w.reduce((a, b) => a + b, 0); let c = 0; const pts = [[0, 0]]; w.slice(0, Math.min(p.n, 60)).forEach((x, i) => { pts.push([i, c]); c += x / S; pts.push([i + 1, c]); }); const xm = Math.min(p.n, 60); return [{ pts: [[0, 1 / 3], [xm, 1 / 3]], color: INK2, dash: '3 3', width: 1 }, { pts: [[0, 0.5], [xm, 0.5]], color: INK2, dash: '3 3', width: 1 }, { pts, color: C1, width: 2.5 }]; },
    readout: p => { const w = Array.from({ length: p.n }, (_, i) => Math.pow(i + 1, -p.s)), S = w.reduce((a, b) => a + b, 0), sh = w.map(x => x / S), hhi = sh.reduce((a, b) => a + b * b, 0); const N = th => { let c = 0; for (let i = 0; i < sh.length; i++) { c += sh[i]; if (c > th) return i + 1; } return sh.length; }; return [['N(1/3)', N(1 / 3).toFixed(0), true], ['N(1/2)', N(0.5).toFixed(0)], ['Herfindahl index', hhi.toFixed(3)], ['Bound at 1/2: θ²/HHI', (0.25 / hhi).toFixed(2)], ['Largest share', pct(sh[0], 1)]]; },
    tip: (p, x) => `top <b>${Math.round(x)}</b>`
  });
}

/* ---------- Part V widgets ---------- */
{
  const W = window.CompWidgets, mk = W.__mk, { pct, num, pow10, lin } = W.__u;
  const C1 = 'var(--series1)', C2 = 'var(--series2)', INK2 = 'var(--ink2)';

  /* V.1.1 Priority prices in a congested queue (Huberman, Leshno and Moallemi). */
  const fee = (c, r) => r * c * c / ((1 - r) * Math.pow(1 - r + r * c, 2));
  const wait = (c, r) => 1 / Math.pow(1 - r * (1 - c), 2);
  mk('cr-queue', {
    title: 'Fees as priority prices',
    sub: 'Equilibrium fee and expected wait, in block intervals, against a user\'s delay cost per block interval, when delay costs are uniform on [0, 1] and blocks arrive at rate one with one transaction each. Utilization ρ is demand over capacity.',
    legend: [['Fee', C1], ['Expected wait ÷ 10 (block intervals)', C2, '5 3']],
    sliders: [{ key: 'r', label: 'Utilization ρ', min: 0.1, max: 0.98, step: 0.01, value: 0.8, fmt: v => pct(v, 0) },
              { key: 'c', label: 'Delay cost (marker)', min: 0, max: 1, step: 0.01, value: 0.5, fmt: v => v.toFixed(2) }],
    x: () => [0, 1], xl: 'Delay cost c', yl: 'Fee (block intervals of delay cost)', xf: v => v.toFixed(1), yf: v => v.toFixed(1), zero: true,
    series: p => [{ pts: lin(0, 1).map(c => [c, fee(c, p.r)]), color: C1, width: 2.5 }, { pts: lin(0, 1).map(c => [c, wait(c, p.r) / 10]), color: C2, dash: '5 3', width: 1.8 }],
    marks: p => [{ x: p.c, y: fee(p.c, p.r), color: C1 }],
    readout: p => [['Highest fee', fee(1, p.r).toFixed(2), true], ['Fee at the marker', fee(p.c, p.r).toFixed(3)], ['Wait at the marker', wait(p.c, p.r).toFixed(2) + ' blocks'], ['Average wait', (1 / (1 - p.r)).toFixed(2) + ' blocks']],
    tip: (p, x) => `c = <b>${x.toFixed(2)}</b><br>fee ${fee(x, p.r).toFixed(3)} · wait ${wait(x, p.r).toFixed(2)}`
  });

  /* V.1.2 Bid shading in a first-price auction for block space. */
  mk('cr-fpa', {
    title: 'Why first-price fee auctions make users guess',
    sub: 'Expected payoff (v − b)·Pr(win) of a user with value v who bids b, when n − 1 rivals with values uniform on [0, 1] bid the equilibrium share (n − 1)/n of their values and one transaction is included.',
    legend: [['Expected payoff', C1]],
    sliders: [{ key: 'n', label: 'Bidders n', min: 2, max: 30, step: 1, value: 10, fmt: v => v.toFixed(0) },
              { key: 'v', label: 'User\'s value v', min: 0.05, max: 1, step: 0.01, value: 0.8, fmt: v => v.toFixed(2) }],
    x: p => [0, p.v], xl: 'Bid b', yl: 'Expected payoff', xf: v => v.toFixed(2), yf: v => v.toFixed(3), zero: true,
    series: p => { const k = (p.n - 1) / p.n, win = b => Math.pow(Math.min(1, b / k), p.n - 1); return [{ pts: lin(0, p.v).map(b => [b, (p.v - b) * win(b)]), color: C1, width: 2.5 }]; },
    marks: p => { const b = (p.n - 1) / p.n * p.v, k = (p.n - 1) / p.n; return [{ x: b, y: (p.v - b) * Math.pow(Math.min(1, b / k), p.n - 1), color: C1, label: 'optimal bid' }]; },
    readout: p => { const k = (p.n - 1) / p.n, b = k * p.v; return [['Optimal bid', b.toFixed(3), true], ['Shading', pct(1 - k, 1) + ' of value'], ['Payoff at the optimum', ((p.v - b) * Math.pow(b / k, p.n - 1)).toFixed(4)], ['Payoff from bidding truthfully', '0']]; },
    tip: (p, x) => { const k = (p.n - 1) / p.n; return `bid <b>${x.toFixed(3)}</b><br>payoff ${((p.v - x) * Math.pow(Math.min(1, x / k), p.n - 1)).toFixed(4)}`; }
  });

  /* V.1.4 Blob base fee dynamics (EIP-4844 with Pectra parameters). */
  mk('cr-blob', {
    title: 'How fast the blob price reacts',
    sub: 'Blob base fee relative to its starting level when every block carries the chosen number of blobs, under the exponential rule fee × exp((blobs − target)·131,072 / 5,007,716) per block. The vertical axis is logarithmic.',
    legend: [['Blob base fee (multiple of start)', C1]],
    sliders: [{ key: 'u', label: 'Blobs per block', min: 0, max: 15, step: 1, value: 9, fmt: v => v.toFixed(0) },
              { key: 't', label: 'Target blobs per block', min: 1, max: 14, step: 1, value: 6, fmt: v => v.toFixed(0) },
              { key: 'n', label: 'Blocks shown', min: 10, max: 300, step: 10, value: 60, fmt: v => v.toFixed(0) }],
    x: p => [0, p.n], xl: 'Blocks (12 seconds each)', yl: 'Fee multiple', xf: v => v.toFixed(0), yf: v => pow10(v),
    series: p => { const k = (p.u - p.t) * 131072 / 5007716; return [{ pts: lin(0, p.n, 120).map(b => [b, b * k / Math.LN10]), color: C1, width: 2.5 }]; },
    readout: p => { const k = (p.u - p.t) * 131072 / 5007716; return [['Change per block', pct(Math.exp(k) - 1, 1), true], ['Blocks for a tenfold change', k === 0 ? '∞' : num(Math.LN10 / Math.abs(k), 1)], ['Minutes for a tenfold change', k === 0 ? '∞' : (Math.LN10 / Math.abs(k) * 12 / 60).toFixed(1)]]; },
    tip: (p, x) => { const k = (p.u - p.t) * 131072 / 5007716; return `block <b>${x.toFixed(0)}</b><br>fee × ${Math.exp(k * x).toPrecision(3)}`; }
  });
}

/* ---------- Part VI widgets ---------- */
{
  const W = window.CompWidgets, mk = W.__mk, { pct, num, pow10, lin } = W.__u;
  const C1 = 'var(--series1)', C2 = 'var(--series2)', INK2 = 'var(--ink2)';

  /* VI.1.2 Exclusive order flow and the block auction (seeded Monte Carlo). */
  const rng = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return (seed + 0.5) / 4294967296; };
  const auction = (m, n, draws = 4000) => { const r = rng(12345); let win = 0, share = 0; for (let i = 0; i < draws; i++) { const top = 1 - 0.05 * m * Math.log(r()); let b1 = top, b2 = -1, wonTop = true; for (let j = 1; j < n; j++) { const v = 1 - 0.05 * Math.log(r()); if (v > b1) { b2 = b1; b1 = v; wonTop = false; } else if (v > b2) b2 = v; } if (wonTop) win++; share += b2 / b1; } return [win / draws, share / draws]; };
  mk('cr-builders', {
    title: 'Exclusive order flow and concentration among builders',
    sub: 'Simulated block auction: each builder\'s bid is a public value of one plus private order flow drawn from an exponential distribution; the top builder\'s expected private flow is a multiple of each rival\'s. The proposer receives the second-highest bid.',
    legend: [['Top builder\'s share of blocks', C2], ['Proposer\'s share of block value', C1]],
    sliders: [{ key: 'n', label: 'Builders', min: 2, max: 20, step: 1, value: 6, fmt: v => v.toFixed(0) },
              { key: 'm', label: 'Top builder\'s flow multiple (marker)', min: 1, max: 12, step: 0.5, value: 4, fmt: v => v.toFixed(1) + '×' }],
    x: () => [1, 12], xl: 'Top builder\'s private flow relative to each rival', yl: 'Share', xf: v => v.toFixed(0) + '×', yf: v => pct(v, 0), zero: true, ylim: () => [0, 1],
    series: p => { const xs = [1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12], a = xs.map(m => [m, ...auction(m, p.n, 2000)]); return [{ pts: a.map(r => [r[0], r[1]]), color: C2, width: 2.4 }, { pts: a.map(r => [r[0], r[2]]), color: C1, width: 2.4 }]; },
    marks: p => [{ x: p.m, y: auction(p.m, p.n)[0], color: C2 }],
    readout: p => { const [w, s] = auction(p.m, p.n); return [['Top builder\'s share of blocks', pct(w, 1), true], ['Competitive share', pct(1 / p.n, 1)], ['Proposer\'s share of block value', pct(s, 1)]]; },
    tip: (p, x) => `flow <b>${x.toFixed(1)}×</b>`
  });

  /* VI.1.3 Threshold encryption committees: leaking versus failing. */
  const comb = (n, k) => { let c = 1; for (let i = 0; i < k; i++) c = c * (n - i) / (i + 1); return c; };
  const bsf = (k, n, p) => { let s = 0; for (let j = Math.max(0, k); j <= n; j++) s += comb(n, j) * Math.pow(p, j) * Math.pow(1 - p, n - j); return s; };
  mk('cr-threshold', {
    title: 'Choosing the threshold of an encryption committee',
    sub: 'For a committee of n members, each compromised with probability q and offline with probability o, the probability that transactions are decrypted early (at least t compromised) and that decryption fails (fewer than t online), against the threshold t. The vertical axis is logarithmic.',
    legend: [['Keys leak early', C2], ['Decryption fails', C1]],
    sliders: [{ key: 'n', label: 'Committee size n', min: 3, max: 64, step: 1, value: 16, fmt: v => v.toFixed(0) },
              { key: 'q', label: 'Compromise probability q (%)', min: 1, max: 50, step: 1, value: 20, fmt: v => v.toFixed(0) + '%' },
              { key: 'o', label: 'Offline probability o (%)', min: 1, max: 50, step: 1, value: 10, fmt: v => v.toFixed(0) + '%' },
              { key: 't', label: 'Threshold t (marker)', min: 1, max: 64, step: 1, value: 11, fmt: v => v.toFixed(0) }],
    x: p => [1, p.n], xl: 'Threshold t', yl: 'Probability', xf: v => v.toFixed(0), yf: v => '1e' + v.toFixed(0), ylim: () => [-16, 0],
    series: p => { const a = [], b = []; for (let t = 1; t <= p.n; t++) { a.push([t, Math.log10(Math.max(bsf(t, p.n, p.q / 100), 1e-16))]); b.push([t, Math.log10(Math.max(bsf(p.n - t + 1, p.n, p.o / 100), 1e-16))]); } return [{ pts: a, color: C2, width: 2.4 }, { pts: b, color: C1, width: 2.4 }]; },
    marks: p => { const t = Math.min(p.t, p.n); return [{ x: t, y: Math.log10(Math.max(bsf(t, p.n, p.q / 100), 1e-16)), color: C2 }]; },
    readout: p => { const t = Math.min(p.t, p.n); let best = 1, bv = 9; for (let k = 1; k <= p.n; k++) { const s = bsf(k, p.n, p.q / 100) + bsf(p.n - k + 1, p.n, p.o / 100); if (s < bv) { bv = s; best = k; } } return [['Leak probability at t = ' + t, bsf(t, p.n, p.q / 100).toExponential(2), true], ['Failure probability at t = ' + t, bsf(p.n - t + 1, p.n, p.o / 100).toExponential(2)], ['Threshold minimizing the sum', best + ' of ' + p.n + ' (' + bv.toExponential(1) + ')']]; },
    tip: (p, x) => { const t = Math.round(x); return `t = <b>${t}</b><br>leak ${bsf(t, p.n, p.q / 100).toExponential(1)} · fail ${bsf(p.n - t + 1, p.n, p.o / 100).toExponential(1)}`; }
  });
}

/* ---------- Part VII widgets ---------- */
{
  const W = window.CompWidgets, mk = W.__mk, { pct, lin } = W.__u;
  const C1 = 'var(--series1)', C2 = 'var(--series2)', C3 = 'var(--series3)', INK2 = 'var(--ink2)';
  const ncdf = x => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI), q = d * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return x >= 0 ? 1 - q : q; };

  /* VII.1.3 A concentrated position: payoff, time in range, fees and loss-versus-rebalancing. */
  const rng = p => { const k = 1 + p.w / 100, L = 1 / (2 * (1 - 1 / Math.sqrt(k))); return { k, L, eff: 1 / (1 - 1 / Math.sqrt(k)) }; };
  const val = (p, P) => { const { k, L } = rng(p), pa = 1 / k, pb = k; if (P <= pa) return P * L * (1 / Math.sqrt(pa) - 1 / Math.sqrt(pb)); if (P >= pb) return L * (Math.sqrt(pb) - Math.sqrt(pa)); return L * (2 * Math.sqrt(P) - Math.sqrt(pa) - P / Math.sqrt(pb)); };
  const inRange = p => { const h = Math.log(1 + p.w / 100), s = p.s / 100, T = p.d / 365; let a = 0; const n = 200; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n * T; a += 2 * ncdf(h / (s * Math.sqrt(t))) - 1; } return a / n; };
  mk('cr-range', {
    title: 'Is a narrow range worth it?',
    sub: 'Value of a concentrated position in the range [p₀/κ, κp₀], with κ = 1 + half-width, against the price at the end of the horizon, compared with a full-range position and with holding the deposited tokens, all before fees and normalized to one at p₀. The readout scales fees and loss-versus-rebalancing by the depth per unit of capital and the expected share of time the price spends in range.',
    legend: [['Concentrated position', C2], ['Full range', C1], ['Holding the tokens', INK2, '4 3']],
    sliders: [{ key: 'w', label: 'Half-width of the range (%)', min: 1, max: 200, step: 1, value: 10, fmt: v => '±' + v.toFixed(0) + '%' },
              { key: 's', label: 'Volatility (% a year)', min: 10, max: 150, step: 5, value: 80, fmt: v => v.toFixed(0) + '%' },
              { key: 'd', label: 'Horizon (days)', min: 1, max: 365, step: 1, value: 30, fmt: v => v.toFixed(0) },
              { key: 'f', label: 'Fee tier (bp)', min: 1, max: 100, step: 1, value: 30, fmt: v => v.toFixed(0) },
              { key: 'v', label: 'Daily volume per unit of full-range liquidity (%)', min: 1, max: 100, step: 1, value: 10, fmt: v => v.toFixed(0) + '%' },
              { key: 'P', label: 'Final price relative to p₀ (marker)', min: 0.5, max: 2, step: 0.01, value: 1.2, fmt: v => v.toFixed(2) + '×' }],
    x: () => [0.5, 2], xl: 'Final price relative to the starting price', yl: 'Value per unit deposited', xf: v => v.toFixed(2) + '×', yf: v => v.toFixed(2),
    series: p => [{ pts: lin(0.5, 2).map(P => [P, (P + 1) / 2]), color: INK2, dash: '4 3', width: 1.4 },
                  { pts: lin(0.5, 2).map(P => [P, Math.sqrt(P)]), color: C1, width: 2 },
                  { pts: lin(0.5, 2, 300).map(P => [P, val(p, P)]), color: C2, width: 2.5 }],
    marks: p => [{ x: p.P, y: val(p, p.P), color: C2 }],
    readout: p => { const { eff } = rng(p), fr = inRange(p), fees = p.f / 1e4 * p.v / 100 * p.d * eff * fr, lvr = Math.pow(p.s / 100, 2) / 8 * p.d / 365 * eff * fr; return [['Depth per unit of capital (full range = 1)', eff.toFixed(1) + '×', true], ['Expected share of the horizon in range', pct(fr, 0)], ['Fees over the horizon (% of capital)', pct(fees, 2)], ['Loss-versus-rebalancing (% of capital)', pct(lvr, 2)], ['Fees net of the loss', pct(fees - lvr, 2)], ['Shortfall against holding at the marker', pct(val(p, p.P) - (p.P + 1) / 2, 2)]]; },
    tip: (p, x) => `price <b>${x.toFixed(2)}×</b><br>concentrated ${val(p, x).toFixed(3)} · full ${Math.sqrt(x).toFixed(3)} · hold ${((x + 1) / 2).toFixed(3)}`
  });
}

/* ---------- Part VII.2 widgets ---------- */
{
  const W = window.CompWidgets, mk = W.__mk, { pct, lin } = W.__u;
  const C1 = 'var(--series1)', C2 = 'var(--series2)', C3 = 'var(--series3)', C5 = 'var(--series5)', INK2 = 'var(--ink2)';

  /* VII.2.1 A kinked rate rule and the utilization at which depositors earn the outside rate. */
  const rb = (p, U) => (U <= p.us / 100 ? p.r0 / 100 + p.s1 / 100 * U / (p.us / 100) : p.r0 / 100 + p.s1 / 100 + p.s2 / 100 * (U - p.us / 100) / (1 - p.us / 100));
  const rd = (p, U) => U * rb(p, U) * (1 - p.rf / 100);
  const ueq = p => { if (rd(p, 0.9999) < p.ro / 100) return 1; let a = 0, b = 0.9999; for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (rd(p, m) < p.ro / 100) a = m; else b = m; } return (a + b) / 2; };
  mk('cr-lend', {
    title: 'Where does a lending pool settle?',
    sub: 'Borrowing and deposit rates under a kinked rule, against utilization, the share of deposits lent out. Depositors come and go until the deposit rate equals what they can earn elsewhere (dashed), which fixes utilization at the marked point.',
    legend: [['Borrowing rate', C5], ['Deposit rate', C3], ['Outside rate', INK2, '4 3']],
    sliders: [{ key: 'r0', label: 'Base rate (%)', min: 0, max: 3, step: 0.1, value: 0, fmt: v => v.toFixed(1) + '%' },
              { key: 's1', label: 'Slope up to the kink (%)', min: 1, max: 10, step: 0.5, value: 4, fmt: v => v.toFixed(1) + '%' },
              { key: 's2', label: 'Slope above the kink (%)', min: 10, max: 300, step: 5, value: 75, fmt: v => v.toFixed(0) + '%' },
              { key: 'us', label: 'Target utilization (%)', min: 50, max: 95, step: 1, value: 80, fmt: v => v.toFixed(0) + '%' },
              { key: 'rf', label: 'Reserve factor (%)', min: 0, max: 30, step: 1, value: 10, fmt: v => v.toFixed(0) + '%' },
              { key: 'ro', label: 'Outside deposit rate (%)', min: 0, max: 10, step: 0.1, value: 3, fmt: v => v.toFixed(1) + '%' }],
    x: () => [0, 1], xl: 'Utilization', yl: 'Rate (% a year)', xf: v => (100 * v).toFixed(0) + '%', yf: v => (100 * v).toFixed(0) + '%', ylim: () => [0, 0.2],
    series: p => [{ pts: [[0, p.ro / 100], [1, p.ro / 100]], color: INK2, dash: '4 3', width: 1.3 },
                  { pts: lin(0, 1, 300).map(U => [U, Math.min(rb(p, U), 0.2)]), color: C5, width: 2.3 },
                  { pts: lin(0, 1, 300).map(U => [U, Math.min(rd(p, U), 0.2)]), color: C3, width: 2.3 }],
    marks: p => { const U = ueq(p); return [{ x: U, y: Math.min(rd(p, U), 0.2), color: C3 }, { x: U, y: Math.min(rb(p, U), 0.2), color: C5 }]; },
    readout: p => { const U = ueq(p); return [['Equilibrium utilization', pct(U, 1), true], ['Borrowing rate', pct(rb(p, U), 2)], ['Deposit rate', pct(rd(p, U), 2)], ['Spread kept by the protocol', pct(U * rb(p, U) * p.rf / 100, 2)], ['Deposits free for withdrawal', pct(1 - U, 1)]]; },
    tip: (p, x) => `utilization <b>${(100 * x).toFixed(1)}%</b><br>borrow ${(100 * rb(p, x)).toFixed(2)}% · deposit ${(100 * rd(p, x)).toFixed(2)}%`
  });

  /* VII.2.3 Arbitrage between two constant-product pools with limited capital or a flash loan. */
  const arb = (p, K) => { const L = p.L * 1e6, a = Math.sqrt(1), b = Math.sqrt(1 + p.g / 100), g = 1 - p.fee / 1e4;
    const sa = a + g * K / L, tokens = L / a - L / sa, sb = L / (L / b + g * tokens); return L * (b - sb) - K; };
  const kstar = p => { let lo = 0, hi = p.L * 1e6; for (let i = 0; i < 80; i++) { const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3; if (arb(p, m1) < arb(p, m2)) lo = m1; else hi = m2; } return (lo + hi) / 2; };
  mk('cr-flash', {
    title: 'What a flash loan is worth to an arbitrageur',
    sub: 'Profit from closing a price gap between two constant-product pools with the same liquidity, against the capital committed to the purchase, net of the pools\' fees. The dashed line is the profit with a flash loan for the optimal amount, net of the loan fee and gas, which an arbitrageur with no capital of its own can earn.',
    legend: [['Profit with own capital only', C1], ['Flash loan for the optimal amount', C2, '4 3']],
    sliders: [{ key: 'g', label: 'Price gap between the pools (%)', min: 0.5, max: 20, step: 0.5, value: 10, fmt: v => v.toFixed(1) + '%' },
              { key: 'L', label: 'Liquidity of each pool L (millions)', min: 0.1, max: 10, step: 0.1, value: 1, fmt: v => v.toFixed(1) },
              { key: 'fee', label: 'Pool fee (bp)', min: 0, max: 100, step: 1, value: 0, fmt: v => v.toFixed(0) },
              { key: 'ff', label: 'Flash-loan fee (bp)', min: 0, max: 30, step: 1, value: 5, fmt: v => v.toFixed(0) },
              { key: 'gas', label: 'Gas cost ($)', min: 0, max: 500, step: 5, value: 20, fmt: v => '$' + v.toFixed(0) }],
    x: p => [0, 1.5 * Math.max(kstar(p), 1)], xl: 'Capital committed ($)', yl: 'Profit ($)', xf: v => '$' + Math.round(v).toLocaleString(), yf: v => '$' + Math.round(v).toLocaleString(), zero: true,
    series: p => { const ks = kstar(p), top = 1.5 * Math.max(ks, 1), fl = arb(p, ks) - p.ff / 1e4 * ks - p.gas;
      return [{ pts: [[0, fl], [top, fl]], color: C2, dash: '4 3', width: 1.4 }, { pts: lin(0, top, 200).map(K => [K, arb(p, Math.min(K, ks)) - p.gas]), color: C1, width: 2.4 }]; },
    marks: p => [{ x: kstar(p), y: arb(p, kstar(p)) - p.gas, color: C1 }],
    readout: p => { const ks = kstar(p), pr = arb(p, ks); return [['Capital that closes the gap', '$' + Math.round(ks).toLocaleString()], ['Profit net of gas, before the loan fee', '$' + Math.round(pr - p.gas).toLocaleString(), true], ['Flash-loan fee', '$' + Math.round(p.ff / 1e4 * ks).toLocaleString()], ['Profit with a flash loan and no capital', '$' + Math.round(pr - p.ff / 1e4 * ks - p.gas).toLocaleString()]]; },
    tip: (p, x) => `capital <b>$${Math.round(x).toLocaleString()}</b><br>profit $${Math.round(arb(p, Math.min(x, kstar(p))) - p.gas).toLocaleString()}`
  });

  /* VII.2.4 Profit from inflating an oracle price and borrowing against it. */
  const mcost = (p, d) => p.N * p.V * 1e6 / 2 * Math.pow(Math.sqrt(1 + d) - 1, 2) / Math.sqrt(1 + d);
  const oprof = (p, d) => p.C * 1e6 * (p.l / 100 * (1 + d) - 1) - mcost(p, d);
  mk('cr-oracle', {
    title: 'When does an oracle attack pay?',
    sub: 'An attacker posts collateral, raises the oracle price of the collateral by moving a constant-product pool, borrows the maximum against the inflated value and abandons the collateral. The gain from borrowing rises with the move, while the cost of holding the pool price away from the market rises with the pool\'s depth and the number of blocks the oracle averages over.',
    legend: [['Net profit', C1], ['Gain from borrowing', C3, '4 3'], ['Cost of moving the price', C2, '2 3']],
    sliders: [{ key: 'C', label: 'Collateral posted (millions)', min: 0.1, max: 10, step: 0.1, value: 1, fmt: v => v.toFixed(1) },
              { key: 'l', label: 'Maximum loan-to-value (%)', min: 30, max: 95, step: 1, value: 75, fmt: v => v.toFixed(0) + '%' },
              { key: 'V', label: 'Value of the pool the oracle reads (millions)', min: 0.5, max: 50, step: 0.5, value: 5, fmt: v => v.toFixed(1) },
              { key: 'N', label: 'Blocks in the averaging window', min: 1, max: 30, step: 1, value: 1, fmt: v => v.toFixed(0) }],
    x: () => [0, 3], xl: 'Rise in the oracle price', yl: 'Dollars (millions)', xf: v => (100 * v).toFixed(0) + '%', yf: v => (v / 1e6).toFixed(1), zero: true,
    series: p => [{ pts: lin(0, 3).map(d => [d, p.C * 1e6 * (p.l / 100 * (1 + d) - 1)]), color: C3, dash: '4 3', width: 1.4 },
                  { pts: lin(0, 3).map(d => [d, mcost(p, d)]), color: C2, dash: '2 3', width: 1.4 },
                  { pts: lin(0, 3).map(d => [d, oprof(p, d)]), color: C1, width: 2.5 }],
    marks: p => { let bd = 0, bp = -Infinity; for (let i = 0; i <= 600; i++) { const d = 3 * i / 600, v = oprof(p, d); if (v > bp) { bp = v; bd = d; } } return [{ x: bd, y: bp, color: C1 }]; },
    readout: p => { let bd = 0, bp = -Infinity; for (let i = 0; i <= 600; i++) { const d = 3 * i / 600, v = oprof(p, d); if (v > bp) { bp = v; bd = d; } }
      return [['Best move up to 300%', pct(bd, 0)], ['Maximum profit', '$' + Math.round(bp).toLocaleString(), true], ['Smallest move at which borrowing gains', pct((1 - p.l / 100) / (p.l / 100), 1)], ['Collateral needed to profit with a 300% move', '$' + Math.round(p.N * p.V * 1e6 / (4 * (4 * p.l / 100 - 1))).toLocaleString()]]; },
    tip: (p, x) => `rise <b>${(100 * x).toFixed(0)}%</b><br>profit $${Math.round(oprof(p, x)).toLocaleString()}`
  });
}

/* ---------- Part VIII.1 widgets ---------- */
{
  const W = window.CompWidgets, mk = W.__mk, { pct, lin } = W.__u;
  const C1 = 'var(--series1)', C2 = 'var(--series2)', C3 = 'var(--series3)', C4 = 'var(--series4)', INK2 = 'var(--ink2)';
  const ncdf = x => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI), q = d * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return x >= 0 ? 1 - q : q; };

  /* VIII.1.1 Kareken–Wallace: the price level in money 1 depends on the exchange rate people expect. */
  mk('cr-kw', {
    title: 'Two outside monies, one demand for money',
    sub: 'Price level in money 1, p₁ = (M₁ + eM₂)/q, against the exchange rate e, the value of a unit of money 2 in units of money 1. Every e is an equilibrium; the marker is the rate that people happen to expect.',
    legend: [['Price level in money 1', C1], ['Share of real balances in money 2', C2, '4 3']],
    sliders: [{ key: 'M1', label: 'Stock of money 1', min: 0.1, max: 5, step: 0.1, value: 1, fmt: v => v.toFixed(1) },
              { key: 'M2', label: 'Stock of money 2', min: 0.1, max: 5, step: 0.1, value: 1, fmt: v => v.toFixed(1) },
              { key: 'q', label: 'Desired real balances q', min: 0.2, max: 5, step: 0.1, value: 1, fmt: v => v.toFixed(1) },
              { key: 'e', label: 'Expected exchange rate e (marker)', min: 0, max: 3, step: 0.01, value: 1, fmt: v => v.toFixed(2) }],
    x: () => [0, 3], xl: 'Exchange rate e (units of money 1 per unit of money 2)', yl: 'Price level / share', xf: v => v.toFixed(1), yf: v => v.toFixed(1),
    series: p => [{ pts: lin(0, 3).map(e => [e, e * p.M2 / (p.M1 + e * p.M2)]), color: C2, dash: '4 3', width: 1.4 },
                  { pts: lin(0, 3).map(e => [e, (p.M1 + e * p.M2) / p.q]), color: C1, width: 2.5 }],
    marks: p => [{ x: p.e, y: (p.M1 + p.e * p.M2) / p.q, color: C1 }],
    readout: p => { const p1 = (p.M1 + p.e * p.M2) / p.q, sh = p.e * p.M2 / (p.M1 + p.e * p.M2); return [['Price level in money 1', p1.toFixed(3), true], ['Price level in money 2', p.e > 0 ? (p1 / p.e).toFixed(3) : 'money 2 worthless'], ['Real balances in money 1', (p.M1 / p1).toFixed(3)], ['Real balances in money 2', (p.e * p.M2 / p1).toFixed(3)], ['Share of real balances in money 2', pct(sh, 1)]]; },
    tip: (p, x) => `e = <b>${x.toFixed(2)}</b><br>p₁ = ${((p.M1 + x * p.M2) / p.q).toFixed(3)}`
  });

  /* VIII.1.2 Fundamental value and the growth a bubble needs. */
  const fundm = (p, pi) => 1 / (1 - p.b / 100 * (1 - pi));
  mk('cr-btcprice', {
    title: 'Fundamental value and the bubble it leaves room for',
    sub: 'Fundamental price, in multiples of the per-period service value, from p = ℓ/(1 − β(1 − π)), against the per-period probability π that the coin loses its value. A bubble component that survives each period with probability q must grow by 1/(qβ(1 − π)) while it lasts.',
    legend: [['Fundamental price (multiple of service value)', C1]],
    sliders: [{ key: 'b', label: 'Discount factor β (%)', min: 80, max: 99.5, step: 0.5, value: 95, fmt: v => v.toFixed(1) },
              { key: 'pi', label: 'Collapse probability π (marker, %)', min: 0, max: 20, step: 0.5, value: 1, fmt: v => v.toFixed(1) + '%' },
              { key: 'q', label: 'Survival probability of a bubble q (%)', min: 50, max: 100, step: 1, value: 95, fmt: v => v.toFixed(0) + '%' }],
    x: () => [0, 0.2], xl: 'Collapse probability per period', yl: 'Fundamental price / ℓ', xf: v => (100 * v).toFixed(0) + '%', yf: v => v.toFixed(0),
    series: p => [{ pts: lin(0, 0.2).map(pi => [pi, fundm(p, pi)]), color: C1, width: 2.5 }],
    marks: p => [{ x: p.pi / 100, y: fundm(p, p.pi / 100), color: C1 }],
    readout: p => { const pi = p.pi / 100, g = 1 / (p.q / 100 * p.b / 100 * (1 - pi)) - 1; return [['Fundamental price at the marker', fundm(p, pi).toFixed(1) + ' × ℓ', true], ['Expected growth of a bubble', pct(1 / (p.b / 100 * (1 - pi)) - 1, 1) + ' a period'], ['Growth while a bubble survives', pct(g, 1) + ' a period']]; },
    tip: (p, x) => `π = <b>${(100 * x).toFixed(1)}%</b><br>price ${fundm(p, x).toFixed(1)} × ℓ`
  });

  /* VIII.1.3 A merchant who holds receipts in a volatile coin. */
  const ploss = (p, d) => d <= 0 ? 0 : ncdf(-(p.L / 100) / (p.s / 100 * Math.sqrt(d / 365)));
  mk('cr-merchant', {
    title: 'How long can a merchant hold the coin?',
    sub: 'Probability that receipts held in the coin lose at least a chosen share of their value, against the holding period, with normally distributed returns and no drift, compared with converting at once for a fee.',
    legend: [['Probability of a loss at least as large as the threshold', C2]],
    sliders: [{ key: 's', label: 'Annual volatility (%)', min: 5, max: 120, step: 5, value: 60, fmt: v => v.toFixed(0) + '%' },
              { key: 'L', label: 'Loss threshold (%)', min: 1, max: 20, step: 1, value: 5, fmt: v => v.toFixed(0) + '%' },
              { key: 'd', label: 'Holding period (days, marker)', min: 1, max: 30, step: 1, value: 7, fmt: v => v.toFixed(0) },
              { key: 'f', label: 'Fee for converting at once (%)', min: 0, max: 3, step: 0.1, value: 1, fmt: v => v.toFixed(1) + '%' }],
    x: () => [0, 30], xl: 'Days the receipts are held', yl: 'Probability', xf: v => v.toFixed(0), yf: v => (100 * v).toFixed(0) + '%', ylim: () => [0, 0.5],
    series: p => [{ pts: lin(0, 30).map(d => [d, ploss(p, d)]), color: C2, width: 2.5 }],
    marks: p => [{ x: p.d, y: ploss(p, p.d), color: C2 }],
    readout: p => { const sd = p.s / 100 * Math.sqrt(p.d / 365); let d10 = null; for (let d = 0.1; d <= 365; d += 0.1) if (ploss(p, d) >= 0.1) { d10 = d; break; } return [['Probability at the marker', pct(ploss(p, p.d), 1), true], ['Standard deviation of the value over the period', pct(sd, 1)], ['Days until the probability reaches 10%', d10 === null ? 'more than a year' : d10.toFixed(1)], ['Fee for converting at once', p.f.toFixed(1) + '% of receipts']]; },
    tip: (p, x) => `${x.toFixed(1)} days<br>Pr = ${(100 * ploss(p, x)).toFixed(1)}%`
  });
}

/* ---------- Part VIII.2 widgets ---------- */
{
  const W = window.CompWidgets, mk = W.__mk, { pct, lin } = W.__u;
  const C1 = 'var(--series1)', C2 = 'var(--series2)', C3 = 'var(--series3)', INK2 = 'var(--ink2)';

  /* VIII.2.2 Selling tokens: risk sharing against incentives. */
  const ce = (p, sold) => { const a = 1 - sold; return (a - a * a / 2) - p.g / 2 * a * a; };
  mk('cr-sale', {
    title: 'How much of the project should a founder sell?',
    sub: 'The founder keeps a share a of the project\'s future value, chooses effort a at cost e²/2 and bears a risk premium (γσ²/2)a² on what it keeps, while investors pay a fair price for what is sold. Selling more shares risk but weakens effort.',
    legend: [['Founder\'s certainty equivalent', C1]],
    sliders: [{ key: 'g', label: 'Risk aversion × variance γσ²', min: 0, max: 5, step: 0.1, value: 0.5, fmt: v => v.toFixed(1) },
              { key: 's', label: 'Share sold (marker, %)', min: 0, max: 100, step: 1, value: 33, fmt: v => v.toFixed(0) + '%' }],
    x: () => [0, 1], xl: 'Share of future value sold', yl: 'Certainty equivalent', xf: v => (100 * v).toFixed(0) + '%', yf: v => v.toFixed(2), zero: true,
    series: p => [{ pts: lin(0, 1).map(s => [s, ce(p, s)]), color: C1, width: 2.5 }],
    marks: p => { const a = 1 / (1 + p.g); return [{ x: p.s / 100, y: ce(p, p.s / 100), color: C1 }, { x: 1 - a, y: ce(p, 1 - a), color: C3 }]; },
    readout: p => { const a = 1 / (1 + p.g); return [['Best share to sell', pct(1 - a, 0), true], ['Effort at the best share', a.toFixed(2)], ['Certainty equivalent at the best share', ce(p, 1 - a).toFixed(3)], ['Certainty equivalent at the marker', ce(p, p.s / 100).toFixed(3)]]; },
    tip: (p, x) => `sold <b>${(100 * x).toFixed(0)}%</b><br>CE ${ce(p, x).toFixed(3)}`
  });

  /* VIII.2.3 Price of a token under anticipated net issuance. */
  const px = (p, g) => 1 / ((1 + p.r / 100) * (1 + g) - 1);
  mk('cr-issue', {
    title: 'What anticipated issuance does to a token\'s price',
    sub: 'Price of a token, in multiples of current revenue per token, when revenue is constant and supply grows at the net issuance rate g (negative for a net burn): P = R/(S[(1 + r)(1 + g) − 1]). The dashed line is the approximation R/(S(r + g)).',
    legend: [['Exact price', C1], ['Approximation', INK2, '4 3']],
    sliders: [{ key: 'r', label: 'Discount rate (%)', min: 2, max: 25, step: 0.5, value: 10, fmt: v => v.toFixed(1) + '%' },
              { key: 'g', label: 'Net issuance (marker, %)', min: -5, max: 20, step: 0.5, value: 5, fmt: v => v.toFixed(1) + '%' }],
    x: () => [-0.05, 0.2], xl: 'Net issuance a year', yl: 'Price / revenue per token', xf: v => (100 * v).toFixed(0) + '%', yf: v => v.toFixed(0), ylim: p => [0, Math.min(1.1 * px(p, -0.05) > 0 ? 1.1 * px(p, -0.05) : 60, 60)],
    series: p => [{ pts: lin(-0.05, 0.2).filter(g => (p.r / 100 + g) > 0.004).map(g => [g, Math.min(1 / (p.r / 100 + g), 60)]), color: INK2, dash: '4 3', width: 1.3 },
                  { pts: lin(-0.05, 0.2).filter(g => ((1 + p.r / 100) * (1 + g) - 1) > 0.004).map(g => [g, Math.min(px(p, g), 60)]), color: C1, width: 2.5 }],
    marks: p => [{ x: p.g / 100, y: Math.min(px(p, p.g / 100), 60), color: C1 }],
    readout: p => { const g = p.g / 100, e = px(p, g), z = px(p, 0); return [['Price at the marker', e > 0 ? e.toFixed(2) : 'unbounded', true], ['Approximation', (p.r / 100 + g) > 0 ? (1 / (p.r / 100 + g)).toFixed(2) : 'unbounded'], ['Change relative to fixed supply', e > 0 ? pct(e / z - 1, 0) : '—']]; },
    tip: (p, x) => `issuance <b>${(100 * x).toFixed(1)}%</b><br>price ${px(p, x).toFixed(2)}`
  });

  /* VIII.2.4 Collusion among n sellers when price cuts are detected with probability p. */
  const dmin = (n, pr) => (n - 1) / (n - 1 + pr);
  mk('cr-collude', {
    title: 'Does transparency help collusion?',
    sub: 'Smallest discount factor at which n Bertrand sellers sustain collusion with grim-trigger strategies, (n − 1)/(n − 1 + p), against the probability p that a price cut is detected in the period it occurs. Recording prices on a public ledger raises p toward one.',
    legend: [['Two sellers', C3, '4 3'], ['Chosen number of sellers', C1]],
    sliders: [{ key: 'n', label: 'Number of sellers', min: 2, max: 20, step: 1, value: 4, fmt: v => v.toFixed(0) },
              { key: 'p', label: 'Detection probability (marker)', min: 0.05, max: 1, step: 0.05, value: 1, fmt: v => v.toFixed(2) }],
    x: () => [0.05, 1], xl: 'Probability that a price cut is detected at once', yl: 'Minimum discount factor', xf: v => v.toFixed(1), yf: v => v.toFixed(1), ylim: () => [0, 1],
    series: p => [{ pts: lin(0.05, 1).map(q => [q, dmin(2, q)]), color: C3, dash: '4 3', width: 1.4 }, { pts: lin(0.05, 1).map(q => [q, dmin(p.n, q)]), color: C1, width: 2.5 }],
    marks: p => [{ x: p.p, y: dmin(p.n, p.p), color: C1 }],
    readout: p => [['Minimum discount factor', dmin(p.n, p.p).toFixed(3), true], ['With two sellers', dmin(2, p.p).toFixed(3)], ['If cuts were detected only half the time', dmin(p.n, p.p / 2).toFixed(3)]],
    tip: (p, x) => `p = <b>${x.toFixed(2)}</b><br>δ ≥ ${dmin(p.n, x).toFixed(3)}`
  });
}

/* ---------- Part IX.1 widgets ---------- */
{
  const W = window.CompWidgets, mk = W.__mk, { pct, lin } = W.__u;
  const C1 = 'var(--series1)', C2 = 'var(--series2)', INK2 = 'var(--ink2)';
  const rng = seed => { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const gauss = u => () => { let a = 0; while (a === 0) a = u(); return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * u()); };
  /* IX.1.2 A premium that wanders inside a no-arbitrage band. */
  const band = p => 1 / ((1 - p.cc / 100) * (1 - p.cf / 100)) - 1;
  const path = (p, T) => { const g = gauss(rng(11)), b = band(p); let x = 0; const out = []; let edge = 0; for (let t = 0; t < T; t++) { x = Math.min(Math.max(p.rho * x + p.sd / 100 * g(), -b), b); if (Math.abs(Math.abs(x) - b) < 1e-12) edge++; out.push(x); } return { out, edge: edge / T }; };
  mk('cr-band', {
    title: 'A premium inside a no-arbitrage band',
    sub: 'Simulated daily premium of one exchange over another when local demand shocks push it around and arbitrage caps it at the cost of the round trip in either direction. Narrow bands tie the two prices together; wide bands leave the premium to local demand.',
    legend: [['Premium', C1], ['Band edges', C2, '4 3']],
    sliders: [{ key: 'cc', label: 'Cost of moving the coin (%)', min: 0, max: 2, step: 0.05, value: 0.1, fmt: v => v.toFixed(2) + '%' },
              { key: 'cf', label: 'Cost of moving fiat back (%)', min: 0, max: 30, step: 0.1, value: 20, fmt: v => v.toFixed(1) + '%' },
              { key: 'rho', label: 'Daily persistence of the premium', min: 0, max: 0.99, step: 0.01, value: 0.9, fmt: v => v.toFixed(2) },
              { key: 'sd', label: 'Daily demand shocks (%)', min: 0.5, max: 10, step: 0.5, value: 2, fmt: v => v.toFixed(1) + '%' }],
    x: () => [0, 365], xl: 'Day', yl: 'Premium', xf: v => v.toFixed(0), yf: v => (100 * v).toFixed(0) + '%', zero: true,
    series: p => { const b = band(p), r = path(p, 366).out; return [{ pts: [[0, b], [365, b]], color: C2, dash: '4 3', width: 1.3 }, { pts: [[0, -b], [365, -b]], color: C2, dash: '4 3', width: 1.3 }, { pts: r.map((v, i) => [i, v]), color: C1, width: 1.8 }]; },
    readout: p => { const long = path(p, 20000); return [['Band half-width', pct(band(p), 2), true], ['Half-life of a shock inside the band', p.rho > 0 ? (Math.log(2) / -Math.log(p.rho)).toFixed(1) + ' days' : 'under a day'], ['Days on which arbitrage binds', pct(long.edge, 1)]]; },
    tip: (p, x) => `day <b>${x.toFixed(0)}</b>`
  });
}

/* ---------- Part IX.1.3 and IX.1.4 widgets ---------- */
{
  const W = window.CompWidgets, mk = W.__mk, { pct, lin } = W.__u;
  const C1 = 'var(--series1)', C2 = 'var(--series2)', INK2 = 'var(--ink2)';
  /* IX.1.3 Price path after a flow when later flows chase returns. */
  const cum = (p, t) => p.f / 100 / p.e * (Math.abs(1 - p.th) < 1e-9 ? t + 1 : (1 - Math.pow(p.th, t + 1)) / (1 - p.th));
  mk('cr-flow', {
    title: 'How far does a flow move the price?',
    sub: 'Cumulative price change after a one-time flow, when other holders absorb flows with elasticity ε and each period\'s return draws further flows worth θ times the first-round effect. The dashed line is the long-run move Mf/(1 − θ).',
    legend: [['Cumulative price change', C1], ['Long-run move', INK2, '4 3']],
    sliders: [{ key: 'f', label: 'Flow (% of market value)', min: 0.1, max: 5, step: 0.1, value: 1, fmt: v => v.toFixed(1) + '%' },
              { key: 'e', label: 'Elasticity of other holders ε', min: 0.1, max: 3, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) },
              { key: 'th', label: 'Extrapolation θ', min: -0.8, max: 0.95, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) }],
    x: () => [0, 30], xl: 'Periods after the flow', yl: 'Cumulative price change', xf: v => v.toFixed(0), yf: v => (100 * v).toFixed(0) + '%', zero: true,
    series: p => { const lr = p.f / 100 / p.e / (1 - p.th); return [{ pts: [[0, lr], [30, lr]], color: INK2, dash: '4 3', width: 1.3 }, { pts: lin(0, 30, 30).map(t => [t, cum(p, t)]), color: C1, width: 2.5 }]; },
    readout: p => { const first = p.f / 100 / p.e, lr = first / (1 - p.th); let half = null; for (let t = 0; t < 500; t++) if (Math.abs(cum(p, t) - first) >= 0.5 * Math.abs(lr - first) - 1e-12 && Math.abs(lr - first) > 1e-12) { half = t; break; } return [['First-round move', pct(first, 2), true], ['Long-run move', pct(lr, 2)], ['Multiple of the first round', (1 / (1 - p.th)).toFixed(2) + '×'], ['Periods to cover half the extra move', half === null ? '–' : String(half)]]; },
    tip: (p, x) => `period <b>${Math.round(x)}</b><br>${pct(cum(p, Math.round(x)), 2)}`
  });
  /* IX.1.4 Funding carry and the move that liquidates a leveraged position. */
  const dist = (p, L) => 1 / L - p.m / 100;
  mk('cr-perp', {
    title: 'Leverage, liquidation and the funding carry',
    sub: 'Price move that liquidates a position with leverage L and maintenance margin m, d = 1/L − m, against leverage on a logarithmic scale, with the annualized carry earned by the short side of a perpetual at a given funding rate.',
    legend: [['Move that triggers liquidation', C2]],
    sliders: [{ key: 'L', label: 'Leverage (marker)', min: 1, max: 100, step: 1, value: 10, fmt: v => v.toFixed(0) + '×' },
              { key: 'm', label: 'Maintenance margin (%)', min: 0, max: 5, step: 0.1, value: 0.5, fmt: v => v.toFixed(1) + '%' },
              { key: 'fr', label: 'Funding every 8 hours (bp)', min: -5, max: 10, step: 0.25, value: 1, fmt: v => v.toFixed(2) }],
    x: () => [0, 2], xl: 'Leverage (log scale)', yl: 'Move that liquidates', xf: v => Math.round(Math.pow(10, v)) + '×', yf: v => (100 * v).toFixed(0) + '%', ylim: () => [0, 1],
    series: p => [{ pts: lin(0, 2, 200).map(v => [v, Math.max(dist(p, Math.pow(10, v)), 0)]), color: C2, width: 2.5 }],
    marks: p => [{ x: Math.log10(p.L), y: Math.max(dist(p, p.L), 0), color: C2 }],
    readout: p => [['Move that liquidates at the marker', pct(Math.max(dist(p, p.L), 0), 1), true], ['Annualized funding to the short side', pct(Math.pow(1 + p.fr / 1e4, 3 * 365) - 1, 1)]],
    tip: (p, x) => `${Math.round(Math.pow(10, x))}×<br>${pct(Math.max(dist(p, Math.pow(10, x)), 0), 1)}`
  });
}

/* ---------- Part IX.2 widgets ---------- */
{
  const W = window.CompWidgets, mk = W.__mk, { pct, lin } = W.__u;
  const C1 = 'var(--series1)', C2 = 'var(--series2)', INK2 = 'var(--ink2)';
  /* IX.2.1 First digits of a mix of genuine and fabricated trades, and the power of the test. */
  const BEN = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => Math.log10(1 + 1 / d));
  const DB = BEN.reduce((s, p) => s + (1 / 9 - p) ** 2 / p, 0), L90 = 19.08;
  const mixd = p => BEN.map(b => (1 - p.f / 100) * b + p.f / 100 / 9);
  mk('cr-benford', {
    title: 'Can the first digits reveal fake volume?',
    sub: 'First-digit shares of trade sizes when a share of an exchange\'s trades is fabricated by drawing sizes uniformly and the rest follow Benford\'s law, with the chi-square test of the text for a sample of n trades. The dashed line is Benford\'s law.',
    legend: [['Mixed trades', C1], ['Benford\'s law', INK2, '4 3']],
    sliders: [{ key: 'f', label: 'Share of trades fabricated', min: 0, max: 50, step: 0.5, value: 10, fmt: v => v.toFixed(1) + '%' },
              { key: 'n', label: 'Trades in the sample (log10)', min: 2, max: 6, step: 0.1, value: 4, fmt: v => Math.round(Math.pow(10, v)).toLocaleString('en-US') }],
    x: () => [1, 9], xl: 'First significant digit', yl: 'Share of trades', xf: v => v.toFixed(0), yf: v => (100 * v).toFixed(0) + '%', ylim: () => [0, 0.32],
    series: p => [{ pts: BEN.map((b, i) => [i + 1, b]), color: INK2, dash: '4 3', width: 1.3 }, { pts: mixd(p).map((b, i) => [i + 1, b]), color: C1, width: 2.5 }],
    readout: p => { const n = Math.pow(10, p.n), lam = n * (p.f / 100) ** 2 * DB; return [['Expected chi-square statistic', (8 + lam).toFixed(1), true], ['5% critical value', '15.5'], ['Verdict on average', 8 + lam > 15.5 ? 'fabrication detected' : 'not detected'], ['Share detected 9 times in 10 at this n', pct(Math.min(Math.sqrt(L90 / (n * DB)), 1), 2)], ['Share of 1s', pct(mixd(p)[0], 1)]]; },
    tip: (p, x) => { const d = Math.min(Math.max(Math.round(x), 1), 9); return `digit <b>${d}</b><br>${pct(mixd(p)[d - 1], 1)} against ${pct(BEN[d - 1], 1)}`; }
  });
  /* IX.2.2 The giant cluster of the common-input heuristic. */
  const giant = (m, q) => { const mu = m * (2 + q), a = 2 * (1 - q) / (2 + q), b = 3 * q / (2 + q); let S = 0.9; for (let k = 0; k < 3000; k++) S = 1 - Math.exp(-mu * (1 - a * (1 - S) - b * (1 - S) ** 2)); return S < 1e-6 ? 0 : S; };
  mk('cr-giant', {
    title: 'When do addresses merge into one cluster?',
    sub: 'Share of addresses in the largest cluster formed by the common-input heuristic, against multi-input transactions per address, when each transaction has two or three inputs drawn at random. The dashed line is the threshold at which each transaction leads on average to more than one further address.',
    legend: [['Largest cluster', C2], ['Threshold', INK2, '4 3']],
    sliders: [{ key: 'q', label: 'Share of transactions with three inputs', min: 0, max: 1, step: 0.05, value: 0.5, fmt: v => (100 * v).toFixed(0) + '%' },
              { key: 'm', label: 'Transactions per address (marker)', min: 0, max: 1, step: 0.01, value: 0.4, fmt: v => v.toFixed(2) }],
    x: () => [0, 1], xl: 'Multi-input transactions per address', yl: 'Largest cluster', xf: v => v.toFixed(1), yf: v => (100 * v).toFixed(0) + '%', ylim: () => [0, 1],
    series: p => { const th = 1 / (2 + 4 * p.q); return [{ pts: [[th, 0], [th, 1]], color: INK2, dash: '4 3', width: 1.3 }, { pts: lin(0, 1, 200).map(m => [m, giant(m, p.q)]), color: C2, width: 2.5 }]; },
    marks: p => [{ x: p.m, y: giant(p.m, p.q), color: C2 }],
    readout: p => [['Largest cluster at the marker', pct(giant(p.m, p.q), 1), true], ['Further addresses reached per transaction', (p.m * (2 + 4 * p.q)).toFixed(2)], ['Threshold, transactions per address', (1 / (2 + 4 * p.q)).toFixed(3)]],
    tip: (p, x) => `${x.toFixed(2)} per address<br>${pct(giant(x, p.q), 1)}`
  });
}
