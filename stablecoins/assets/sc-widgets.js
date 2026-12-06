/* Interactive figures specific to the stablecoin compendium. They use the line-chart
   helper of the Finance Theory Handbook (../compendium/assets/widgets.js), which must load first. */
{
  const W = window.CompWidgets;
  const pct = (x, d = 1) => Number.isFinite(x) ? (100 * x).toFixed(d) + '%' : '–';

  /* Secondary-market price against net selling flow: inside the no-arbitrage band the price
     moves with the flow; at the band edge authorized arbitrageurs pin it until their daily
     capacity is used up; beyond that the price falls again. */
  {
    const dev = (p, q) => {               // deviation from $1 in cents for net selling flow q (% of supply per day)
      const a = Math.abs(q), s = Math.sign(q), edge = p.f / 100 + p.T * 4 / 365; // band half-width in cents (4% carry)
      const q1 = edge * p.D, q2 = q1 + p.K;
      const d = a <= q1 ? a / p.D : a <= q2 ? edge : edge + (a - q2) / p.D;
      return s * d;
    };
    const devInf = (p, q) => { const edge = p.f / 100 + p.T * 4 / 365; return Math.sign(q) * Math.min(Math.abs(q) / p.D, edge); };
    W['sc-peg-band'] = W.__line({
      title: 'Where the secondary price settles: fees, arbitrage capacity and depth', prefix: 'sc-peg-band',
      sub: 'Price of a fiat-backed coin against net selling (positive) or buying (negative) by holders, in percent of supply per day. Market makers absorb small flows with depth D; at the edge of the band set by the redemption fee and the cost of a settlement delay, authorized arbitrageurs hold the price until their daily capacity K is used up. The dashed line has unlimited arbitrage capacity.',
      legend: [['Price with capacity K', 'var(--series1)'], ['Unlimited capacity', 'var(--series2)']],
      sliders: [{ id: 'scpb-f', key: 'f', label: 'Redemption fee f (basis points)', min: 0, max: 50, step: 1, value: 25, fmt: v => v.toFixed(0) },
                { id: 'scpb-T', key: 'T', label: 'Settlement delay (days)', min: 0, max: 5, step: 0.5, value: 2, fmt: v => v.toFixed(1) },
                { id: 'scpb-K', key: 'K', label: 'Arbitrage capacity K (% of supply per day)', min: 0, max: 8, step: 0.25, value: 3, fmt: v => v.toFixed(2) },
                { id: 'scpb-D', key: 'D', label: 'Market depth D (% of supply per cent)', min: 0.5, max: 10, step: 0.5, value: 2, fmt: v => v.toFixed(1) }],
      x: () => [-10, 10], xl: 'Net selling flow (% of supply per day)', yl: 'Price ($)', xf: v => v.toFixed(0), yf: v => v.toFixed(3),
      ylim: p => { const m = Math.max(0.3, Math.abs(dev(p, 10)) * 1.1); return [1 - m / 100, 1 + m / 100]; },
      series: p => { const a = [], b = []; for (let q = -10; q <= 10.001; q += 0.05) { a.push([q, 1 - dev(p, q) / 100]); b.push([q, 1 - devInf(p, q) / 100]); } return [{ pts: b, color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: a, color: 'var(--series1)', width: 2.5 }]; },
      marks: p => [{ x: 5, y: 1 - dev(p, 5) / 100, color: 'var(--series1)', label: '5% selling' }],
      readout: p => { const edge = p.f / 100 + p.T * 4 / 365; return [['Band half-width', edge.toFixed(3) + ' cents', true], ['Flow that exhausts arbitrage', (edge * p.D + p.K).toFixed(2) + '% of supply'], ['Price at 5% net selling', '$' + (1 - dev(p, 5) / 100).toFixed(4)], ['Price at 10% net selling', '$' + (1 - dev(p, 10) / 100).toFixed(4)]]; },
      tip: (p, x) => `flow <b>${x.toFixed(1)}%</b><br>price $${(1 - dev(p, x) / 100).toFixed(4)}`
    });
  }

  /* Algorithmic peg backed by a volatile governance token: each coin redeemed mints $1 of the
     token at the pre-sale price, the minted tokens are sold with price impact, and the next
     day's redemptions rise with the token's fall and with any shortfall of token value below
     coins outstanding. */
  {
    const sim = p => {
      let S = 1, P = 1, N = p.M, x = p.s;
      const out = [[0, P, S]];
      for (let t = 1; t <= 30; t++) {
        const M = N * P;
        const P1 = M > 1e-12 ? P * Math.exp(-x / (p.d * M)) : 0;
        if (P > 0) N += x / P;
        S = Math.max(0, S - x);
        const fall = P > 0 ? 1 - P1 / P : 0, cov = S > 1e-9 ? (N * P1) / S : 1;
        P = P1; out.push([t, P, S]);
        x = Math.min(0.95, p.phi * fall + 0.5 * Math.max(0, 1 - cov)) * S;
      }
      return out;
    };
    W['sc-terra-spiral'] = W.__line({
      title: 'Redemptions into a volatile backing token: stable peg or death spiral', prefix: 'sc-terra-spiral',
      sub: 'Illustrative simulation of a seigniorage-shares design. Coins outstanding start at 1 and the backing token\'s market value at M. A shock redeems a share s of coins on day 0; each coin redeemed mints $1 of token that is sold with price impact (selling a fraction d of the token\'s value lowers its price by 63%). Later redemptions are φ times the token\'s daily fall, plus half of any shortfall of token value below coins outstanding.',
      legend: [['Token price (day 0 = 1)', 'var(--series1)'], ['Coins outstanding', 'var(--series2)']],
      sliders: [{ id: 'scts-M', key: 'M', label: 'Token value relative to coins M', min: 0.5, max: 5, step: 0.1, value: 2, fmt: v => v.toFixed(1) },
                { id: 'scts-s', key: 's', label: 'Initial redemption shock s', min: 0.01, max: 0.4, step: 0.01, value: 0.06, fmt: v => pct(v, 0) },
                { id: 'scts-d', key: 'd', label: 'Token market depth d', min: 0.1, max: 1, step: 0.05, value: 0.3, fmt: v => v.toFixed(2) },
                { id: 'scts-phi', key: 'phi', label: 'Panic sensitivity φ', min: 0, max: 2, step: 0.05, value: 0.4, fmt: v => v.toFixed(2) }],
      x: () => [0, 30], xl: 'Day', yl: 'Index', xf: v => v.toFixed(0), yf: v => v.toFixed(1),
      ylim: () => [0, 1.02],
      series: p => { const o = sim(p); return [{ pts: o.map(r => [r[0], r[2]]), color: 'var(--series2)', width: 2, dash: '5 4' }, { pts: o.map(r => [r[0], r[1]]), color: 'var(--series1)', width: 2.5 }]; },
      marks: () => [],
      readout: p => { const o = sim(p), P = o[30][1], S = o[30][2]; return [['Outcome', P < 0.05 ? 'Death spiral' : P < 0.6 ? 'Severe stress' : 'Peg survives', true], ['Token price after 30 days', P.toFixed(4)], ['Coins redeemed', pct(1 - S, 0)], ['Spiral index φ/(d·M) at the start', (p.phi / (p.d * p.M)).toFixed(2)]]; },
      tip: (p, x) => { const r = sim(p)[Math.round(x)]; return `day <b>${r[0]}</b><br>token ${r[1].toFixed(3)}, coins ${r[2].toFixed(3)}`; }
    });
  }
}
