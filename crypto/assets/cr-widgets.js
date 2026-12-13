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
