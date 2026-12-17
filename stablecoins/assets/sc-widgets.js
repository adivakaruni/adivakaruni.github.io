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

/* ---------- Second-generation widgets for the foundations entries, built on W.__line ---------- */
{
  const W = window.CompWidgets;
  const pct = (x, d = 1) => Number.isFinite(x) ? (100 * x).toFixed(d) + '%' : '–';
  const cents = (x, d = 2) => Number.isFinite(x) ? (100 * x).toFixed(d) + '¢' : '–';
  const lin = (a, b, n = 200) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
  const mk = (id, o) => { o.prefix = id; o.sliders = o.sliders.map(s => Object.assign({ id: id + '-' + s.key }, s)); W[id] = W.__line(o); };
  const C1 = 'var(--series1)', C2 = 'var(--series2)', C3 = 'var(--series3)', C4 = 'var(--series4)', INK2 = 'var(--ink2)';
  const pdf = x => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
  const cdf = x => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = pdf(x), p = d * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return x >= 0 ? 1 - p : p; };
  const put = (m, s) => { const k = (m - 1) / s; return s * (pdf(k) - k * (1 - cdf(k))); };
  const solve = (f, a, b) => { let fa = f(a); if (fa * f(b) > 0) return NaN; for (let i = 0; i < 80; i++) { const c = (a + b) / 2, fc = f(c); if (fa * fc <= 0) b = c; else { a = c; fa = fc; } } return (a + b) / 2; };

  /* I.1.1 Value of checking a coin's backing against uncertainty. */
  mk('sc-insens', {
    title: 'When do holders start checking a coin?',
    sub: 'The value of learning a coin\'s backing, E[max(0, 1 − V)] for normal backing V, against the standard deviation of V, for a chosen expected backing. Holders check once the value exceeds the cost of checking (dashed).',
    legend: [['Value of checking', C1], ['Cost of checking γ', INK2, '4 3']],
    sliders: [{ key: 'm', label: 'Expected backing per coin', min: 0.9, max: 1.6, step: 0.01, value: 1.25, fmt: v => '$' + v.toFixed(2) },
              { key: 'g', label: 'Cost of checking γ (cents)', min: 0.1, max: 5, step: 0.1, value: 1, fmt: v => v.toFixed(1) + '¢' },
              { key: 's', label: 'Uncertainty σ (marker)', min: 0.02, max: 0.6, step: 0.01, value: 0.15, fmt: v => v.toFixed(2) }],
    x: () => [0.01, 0.6], xl: 'Standard deviation of the backing', yl: 'Cents per coin', xf: v => v.toFixed(1), yf: v => v.toFixed(0), zero: true,
    series: p => [{ pts: lin(0.01, 0.6).map(s => [s, 100 * put(p.m, s)]), color: C1, width: 2.5 }, { pts: [[0.01, p.g], [0.6, p.g]], color: INK2, dash: '4 3', width: 1.4 }],
    marks: p => [{ x: p.s, y: 100 * put(p.m, p.s), color: 100 * put(p.m, p.s) > p.g ? C2 : C1 }],
    readout: p => { const I = put(p.m, p.s), sc = solve(s => 100 * put(p.m, s) - p.g, 0.005, 3); return [['Value of checking', cents(I), true], ['Probability of a shortfall', pct(1 - cdf((p.m - 1) / p.s), 1)], ['Critical uncertainty σ*', Number.isFinite(sc) ? sc.toFixed(3) : (100 * put(p.m, 0.005) > p.g ? 'always checked' : 'above 3')], ['Status', 100 * I > p.g ? 'information-sensitive' : 'information-insensitive']]; },
    tip: (p, x) => `σ = <b>${x.toFixed(2)}</b><br>value of checking ${cents(put(p.m, x))}`
  });

  /* I.1.2 Price of a coin that pays (part of) the bill rate, against the convenience yield. */
  mk('sc-parcond', {
    title: 'What it takes for a private money to trade at par',
    sub: 'One-period price of a coin, (1 − expected loss + s·r) / (1 + r − λ), against the convenience yield λ, when the issuer earns the bill rate r and passes a share s to holders. Issuance and redemption at $1 turn any gap from par into flows of coins.',
    legend: [['Price', C1], ['Par', INK2, '4 3']],
    sliders: [{ key: 'r', label: 'Bill rate r (%)', min: 0, max: 8, step: 0.1, value: 5, fmt: v => v.toFixed(1) + '%' },
              { key: 'el', label: 'Expected loss (% a year)', min: 0, max: 3, step: 0.05, value: 0.5, fmt: v => v.toFixed(2) + '%' },
              { key: 's', label: 'Share of bill rate passed to holders', min: 0, max: 1, step: 0.05, value: 0, fmt: v => pct(v, 0) },
              { key: 'l', label: 'Convenience yield λ (marker, %)', min: 0, max: 10, step: 0.1, value: 3, fmt: v => v.toFixed(1) + '%' }],
    x: () => [0, 10], xl: 'Convenience yield λ (% a year)', yl: 'Price (dollars)', xf: v => v.toFixed(0) + '%', yf: v => v.toFixed(3),
    series: p => { const P = l => (1 - p.el / 100 + p.s * p.r / 100) / (1 + p.r / 100 - l / 100); return [{ pts: [[0, 1], [10, 1]], color: INK2, dash: '4 3', width: 1.2 }, { pts: lin(0, 10).map(l => [l, P(l)]), color: C1, width: 2.5 }]; },
    marks: p => { const req = (1 - p.s) * p.r + p.el; const P = l => (1 - p.el / 100 + p.s * p.r / 100) / (1 + p.r / 100 - l / 100); const m = [{ x: p.l, y: P(p.l), color: C1 }]; if (req <= 10) m.push({ x: req, y: 1, color: INK2, label: 'par' }); return m; },
    readout: p => { const req = (1 - p.s) * p.r + p.el, P = (1 - p.el / 100 + p.s * p.r / 100) / (1 + p.r / 100 - p.l / 100); return [['Convenience yield needed for par', req.toFixed(2) + '%', true], ['Price at the chosen yield', '$' + P.toFixed(4)], ['Issuer keeps per $100 of coins', '$' + ((1 - p.s) * p.r).toFixed(2) + ' a year'], ['Flow of coins', P > 1.0005 ? 'issuance' : P < 0.9995 ? 'redemptions' : 'balanced']]; },
    tip: (p, x) => `λ = <b>${x.toFixed(1)}%</b><br>price $${((1 - p.el / 100 + p.s * p.r / 100) / (1 + p.r / 100 - x / 100)).toFixed(4)}`
  });

  /* I.1.3 Free-bank note: loss against the fall in bond prices, and the discount. */
  mk('sc-freebank', {
    title: 'Bond coverage and the value of a free-bank note',
    sub: 'Loss per dollar of notes, max(0, 1 − B(1 − s)), against the fall s in the price of the backing bonds, for bond coverage B. The note discount adds the cost of presenting the note to the expected loss when the fall is normal with the chosen volatility.',
    legend: [['Loss per dollar of notes', C2]],
    sliders: [{ key: 'b', label: 'Bond coverage B (per 100 of notes)', min: 100, max: 150, step: 1, value: 110, fmt: v => v.toFixed(0) },
              { key: 'v', label: 'Volatility of bond prices (%)', min: 0.2, max: 25, step: 0.1, value: 10, fmt: v => v.toFixed(1) + '%' },
              { key: 'c', label: 'Cost of presenting the note (cents)', min: 0, max: 5, step: 0.1, value: 0.5, fmt: v => v.toFixed(1) + '¢' }],
    x: () => [0, 60], xl: 'Fall in bond prices (%)', yl: 'Loss (cents per dollar)', xf: v => v.toFixed(0) + '%', yf: v => v.toFixed(0), zero: true,
    series: p => [{ pts: lin(0, 60).map(s => [s, 100 * Math.max(0, 1 - p.b / 100 * (1 - s / 100))]), color: C2, width: 2.5 }],
    marks: p => { const th = 100 * (1 - 100 / p.b); return [{ x: th, y: 0, color: C2, label: 'fails beyond ' + th.toFixed(1) + '%' }]; },
    readout: p => { const B = p.b / 100, sd = p.v / 100, th = 1 - 1 / B, z = th / sd; const el = B * sd * (pdf(z) - z * (1 - cdf(z))); return [['Failure threshold', pct(th, 1), true], ['Probability of failure', pct(1 - cdf(z), 1)], ['Expected loss', cents(el)], ['Note discount', cents(el + p.c / 100)]]; },
    tip: (p, x) => `fall <b>${x.toFixed(0)}%</b><br>loss ${(100 * Math.max(0, 1 - p.b / 100 * (1 - x / 100))).toFixed(1)}¢ per dollar`
  });

  /* I.1.4 Narrow bank: backing per remaining coin after redemptions at par. */
  mk('sc-narrow', {
    title: 'Full backing and the first-mover advantage',
    sub: 'Reserves per remaining coin after a share f of coins has been redeemed at par, when bills are sold at a proportional cost and part of the reserves sits as uninsured deposits at a bank that fails.',
    legend: [['Backing per remaining coin', C4], ['Full backing', INK2, '4 3']],
    sliders: [{ key: 'k', label: 'Cost of selling bills (%)', min: 0, max: 5, step: 0.1, value: 1, fmt: v => v.toFixed(1) + '%' },
              { key: 'a', label: 'Reserves at a failed bank (%)', min: 0, max: 30, step: 0.25, value: 0, fmt: v => v.toFixed(2) + '%' },
              { key: 'L', label: 'Loss on those deposits (%)', min: 0, max: 100, step: 1, value: 50, fmt: v => v.toFixed(0) + '%' }],
    x: () => [0, 90], xl: 'Share of coins already redeemed at $1', yl: 'Backing per coin (dollars)', xf: v => v.toFixed(0) + '%', yf: v => v.toFixed(3),
    series: p => { const R0 = 1 - p.a / 100 * p.L / 100, k = p.k / 100, b = f => Math.max(0, (R0 - f / (1 - k)) / (1 - f)); return [{ pts: [[0, 1], [90, 1]], color: INK2, dash: '4 3', width: 1.2 }, { pts: lin(0, 90).map(x => [x, b(x / 100)]), color: C4, width: 2.5 }]; },
    marks: p => { const R0 = 1 - p.a / 100 * p.L / 100, k = p.k / 100; return [{ x: 50, y: Math.max(0, (R0 - 0.5 / (1 - k)) / 0.5), color: C4, label: 'half redeemed' }]; },
    readout: p => { const R0 = 1 - p.a / 100 * p.L / 100, k = p.k / 100, b5 = Math.max(0, (R0 - 0.5 / (1 - k)) / 0.5); return [['Backing after half are redeemed', '$' + b5.toFixed(4), true], ['Gain from redeeming first', cents(1 - b5)], ['Backing after the bank fails', '$' + R0.toFixed(4)]]; },
    tip: (p, x) => { const R0 = 1 - p.a / 100 * p.L / 100, k = p.k / 100; return `redeemed <b>${x.toFixed(0)}%</b><br>backing $${Math.max(0, (R0 - x / 100 / (1 - k)) / (1 - x / 100)).toFixed(4)}`; }
  });
}

/* ---------- Widgets for the design entries (I.2) ---------- */
{
  const W = window.CompWidgets;
  const pct = (x, d = 1) => Number.isFinite(x) ? (100 * x).toFixed(d) + '%' : '–';
  const lin = (a, b, n = 200) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
  const mk = (id, o) => { o.prefix = id; o.sliders = o.sliders.map(s => Object.assign({ id: id + '-' + s.key }, s)); W[id] = W.__line(o); };
  const C1 = 'var(--series1)', C2 = 'var(--series2)', C3 = 'var(--series3)', C4 = 'var(--series4)', INK2 = 'var(--ink2)';
  const pdf = x => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
  const cdf = x => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = pdf(x), p = d * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return x >= 0 ? 1 - p : p; };
  const inv = p => { let a = -10, b = 10; for (let i = 0; i < 80; i++) { const m = (a + b) / 2; if (cdf(m) < p) a = m; else b = m; } return (a + b) / 2; };

  /* I.2.1 Collateral needed against volatility and liquidation time. */
  mk('sc-margin', {
    title: 'How much collateral does a stablecoin need?',
    sub: 'Collateral per coin that keeps the probability of a shortfall below a chosen level, exp(σ²τ/2 − Φ⁻¹(ε)σ√τ), against the days τ needed to sell the backing, for lognormal backing with annual volatility σ.',
    legend: [['Required collateral per coin', C1], ['Chosen actual ratio', C2, '4 3']],
    sliders: [{ key: 'v', label: 'Volatility of the backing σ (% a year)', min: 0.5, max: 120, step: 0.5, value: 75, fmt: v => v.toFixed(1) + '%' },
              { key: 'e', label: 'Tolerated shortfall probability (log10)', min: -6, max: -1, step: 0.1, value: -3, fmt: v => '1 in ' + Math.round(Math.pow(10, -v)).toLocaleString('en-US') },
              { key: 'd', label: 'Days to sell (marker)', min: 0.1, max: 30, step: 0.1, value: 7, fmt: v => v.toFixed(1) },
              { key: 'c', label: 'Actual collateral ratio (%)', min: 100, max: 300, step: 1, value: 150, fmt: v => v.toFixed(0) + '%' }],
    x: () => [0, 30], xl: 'Days needed to sell the collateral', yl: 'Collateral per 100 coins', xf: v => v.toFixed(0), yf: v => v.toFixed(0),
    series: p => { const z = inv(Math.pow(10, p.e)), r = d => { const s = p.v / 100 * Math.sqrt(d / 365); return 100 * Math.exp(s * s / 2 - z * s); }; return [{ pts: lin(0.05, 30).map(d => [d, r(d)]), color: C1, width: 2.5 }, { pts: [[0, p.c], [30, p.c]], color: C2, dash: '4 3', width: 1.5 }]; },
    marks: p => { const z = inv(Math.pow(10, p.e)), s = p.v / 100 * Math.sqrt(p.d / 365); return [{ x: p.d, y: 100 * Math.exp(s * s / 2 - z * s), color: C1 }]; },
    readout: p => { const z = inv(Math.pow(10, p.e)), s = p.v / 100 * Math.sqrt(p.d / 365), req = 100 * Math.exp(s * s / 2 - z * s), pr = cdf((-Math.log(p.c / 100) + s * s / 2) / s); return [['Required ratio at ' + p.d.toFixed(1) + ' days', req.toFixed(1) + '%', true], ['Shortfall probability at the actual ratio', pr < 1e-9 ? '< 1e-9' : pr.toExponential(2)], ['Volatility over the horizon σ√τ', pct(s, 2)]]; },
    tip: (p, x) => { const z = inv(Math.pow(10, p.e)), s = p.v / 100 * Math.sqrt(x / 365); return `<b>${x.toFixed(1)} days</b><br>required ${(100 * Math.exp(s * s / 2 - z * s)).toFixed(1)}%`; }
  });

  /* I.2.2 Arbitrage capacity and the speed of correction. */
  mk('sc-arb', {
    title: 'How fast does arbitrage restore the peg?',
    sub: 'Secondary price after a large sale, when net selling of a given depth moves the price by one cent and each authorized firm redeems up to its daily capacity; the shaded band is where arbitrage stops being profitable (fee plus carry of three days at 4.5%).',
    legend: [['Secondary price', C1], ['Lower edge of the band', C3, '4 3']],
    sliders: [{ key: 'n', label: 'Authorized firms', min: 1, max: 40, step: 1, value: 6, fmt: v => v.toFixed(0) },
              { key: 'k', label: 'Capacity per firm ($m a day)', min: 10, max: 1000, step: 10, value: 100, fmt: v => '$' + v.toFixed(0) + 'm' },
              { key: 's', label: 'Sale ($bn)', min: 0.1, max: 10, step: 0.1, value: 2, fmt: v => '$' + v.toFixed(1) + 'bn' },
              { key: 'D', label: 'Depth ($bn per cent)', min: 0.1, max: 5, step: 0.1, value: 1, fmt: v => '$' + v.toFixed(1) + 'bn' },
              { key: 'f', label: 'Redemption fee (%)', min: 0, max: 0.5, step: 0.01, value: 0.1, fmt: v => v.toFixed(2) + '%' }],
    x: () => [0, 20], xl: 'Business days after the sale', yl: 'Price (cents)', xf: v => v.toFixed(0), yf: v => v.toFixed(1),
    series: p => { const lo = 100 * (1 - p.f / 100 - 0.045 * 3 / 365); let left = p.s * 1e9; const pts = [[0, 100 - left / (p.D * 1e9)]]; for (let d = 1; d <= 20; d++) { left = Math.max(0, left - p.n * p.k * 1e6); pts.push([d - 1e-6, pts[pts.length - 1][1]]); pts.push([d, 100 - left / (p.D * 1e9)]); } return [{ pts: [[0, lo], [20, lo]], color: C3, dash: '4 3', width: 1.4 }, { pts, color: C1, width: 2.5 }]; },
    readout: p => { const lo = 1 - p.f / 100 - 0.045 * 3 / 365, Sbar = 100 * p.D * 1e9 * (p.f / 100 + 0.045 * 3 / 365), T = Math.max(0, Math.ceil((p.s * 1e9 - Sbar) / (p.n * p.k * 1e6))); return [['Lowest price', (100 - p.s / p.D).toFixed(2) + '¢', true], ['Business days to re-enter the band', T.toFixed(0)], ['Lower edge of the band', (100 * lo).toFixed(3) + '¢']]; },
    tip: (p, x) => `day <b>${x.toFixed(0)}</b>`
  });

  /* I.2.3 Exchange rate between two private monies. */
  mk('sc-single', {
    title: 'Do two stablecoins trade at par with each other?',
    sub: 'Coins Y per coin X, (1 − ℓX − qX)/(1 − ℓY − qY), against the expected loss on X, for chosen costs of converting each coin into dollars and a chosen expected loss on Y. Deposits at two banks always exchange at exactly one (dashed).',
    legend: [['Coins Y per coin X', C1], ['Bank deposits', C4, '4 3']],
    sliders: [{ key: 'qx', label: 'Cost of converting X (%)', min: 0, max: 2, step: 0.05, value: 0.1, fmt: v => v.toFixed(2) + '%' },
              { key: 'qy', label: 'Cost of converting Y (%)', min: 0, max: 2, step: 0.05, value: 0.1, fmt: v => v.toFixed(2) + '%' },
              { key: 'ly', label: 'Expected loss on Y (%)', min: 0, max: 10, step: 0.1, value: 0, fmt: v => v.toFixed(1) + '%' },
              { key: 'lx', label: 'Expected loss on X (marker, %)', min: 0, max: 10, step: 0.1, value: 3, fmt: v => v.toFixed(1) + '%' },
              { key: 'P', label: 'Daily payments to prefund ($bn)', min: 0.1, max: 10, step: 0.1, value: 1, fmt: v => '$' + v.toFixed(1) + 'bn' }],
    x: () => [0, 10], xl: 'Expected loss on X (%)', yl: 'Coins Y per coin X', xf: v => v.toFixed(0) + '%', yf: v => v.toFixed(2),
    series: p => [{ pts: [[0, 1], [10, 1]], color: C4, dash: '4 3', width: 1.4 }, { pts: lin(0, 10).map(l => [l, (1 - l / 100 - p.qx / 100) / (1 - p.ly / 100 - p.qy / 100)]), color: C1, width: 2.5 }],
    marks: p => [{ x: p.lx, y: (1 - p.lx / 100 - p.qx / 100) / (1 - p.ly / 100 - p.qy / 100), color: C1 }],
    readout: p => { const e = (1 - p.lx / 100 - p.qx / 100) / (1 - p.ly / 100 - p.qy / 100); return [['Exchange rate', e.toFixed(4), true], ['Deviation from par', (100 * (e - 1)).toFixed(2) + '¢'], ['Prefunding cost at 4.5% bills', '$' + (p.P * 1000 * 0.045).toFixed(0) + 'm a year']]; },
    tip: (p, x) => `ℓX = <b>${x.toFixed(1)}%</b><br>rate ${((1 - x / 100 - p.qx / 100) / (1 - p.ly / 100 - p.qy / 100)).toFixed(4)}`
  });
}

/* ---------- Widgets for the issuer entries (II.1) ---------- */
{
  const W = window.CompWidgets;
  const pct = (x, d = 1) => Number.isFinite(x) ? (100 * x).toFixed(d) + '%' : '–';
  const lin = (a, b, n = 200) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
  const mk = (id, o) => { o.prefix = id; o.sliders = o.sliders.map(s => Object.assign({ id: id + '-' + s.key }, s)); W[id] = W.__line(o); };
  const C1 = 'var(--series1)', C2 = 'var(--series2)', C5 = 'var(--series5)', INK2 = 'var(--ink2)';

  /* II.1.2 Reserve composition, runs and custody. */
  const beta = (phi, b, d, del) => phi <= b + d ? 1 : 1 - del / (1 - del) * (phi - b - d) / (1 - phi);
  mk('sc-reserves', {
    title: 'What a run does to a mixed reserve portfolio',
    sub: 'Reserves per remaining coin after a share of coins is redeemed at par, paid first from bills, cash and deposits and then by selling commercial paper at a discount; the dashed line is backing if the bank holding the deposits fails.',
    legend: [['Backing after a run', C1], ['Backing if the custodian bank fails', C5, '4 3']],
    sliders: [{ key: 'b', label: 'Bills and cash (%)', min: 0, max: 100, step: 5, value: 25, fmt: v => v.toFixed(0) + '%' },
              { key: 'd', label: 'Bank deposits (%)', min: 0, max: 100, step: 5, value: 25, fmt: v => v.toFixed(0) + '%' },
              { key: 'del', label: 'Discount on paper sold early (%)', min: 0, max: 20, step: 0.5, value: 5, fmt: v => v.toFixed(1) + '%' },
              { key: 'L', label: 'Loss on deposits if the bank fails (%)', min: 0, max: 100, step: 5, value: 30, fmt: v => v.toFixed(0) + '%' },
              { key: 'phi', label: 'Run (share redeemed, marker, %)', min: 0, max: 90, step: 1, value: 60, fmt: v => v.toFixed(0) + '%' },
              { key: 'M', label: 'Days between reserve reports', min: 1, max: 90, step: 1, value: 30, fmt: v => v.toFixed(0) }],
    x: () => [0, 90], xl: 'Share of coins redeemed (%)', yl: 'Backing per coin (dollars)', xf: v => v.toFixed(0) + '%', yf: v => v.toFixed(3),
    series: p => { const b = Math.min(p.b, 100) / 100, d = Math.min(p.d, 100 - p.b) / 100; return [{ pts: [[0, 1 - d * p.L / 100], [90, 1 - d * p.L / 100]], color: C5, dash: '4 3', width: 1.4 }, { pts: lin(0, 90).map(x => [x, beta(x / 100, b, d, p.del / 100)]), color: C1, width: 2.5 }]; },
    marks: p => { const b = Math.min(p.b, 100) / 100, d = Math.min(p.d, 100 - p.b) / 100; return [{ x: p.phi, y: beta(p.phi / 100, b, d, p.del / 100), color: C1 }]; },
    readout: p => { const b = Math.min(p.b, 100) / 100, d = Math.min(p.d, 100 - p.b) / 100; return [['Commercial paper', pct(Math.max(0, 1 - b - d), 0), true], ['Backing after the run', '$' + beta(p.phi / 100, b, d, p.del / 100).toFixed(4)], ['Backing if the bank fails', '$' + (1 - d * p.L / 100).toFixed(4)], ['Average days a loss stays hidden', (p.M / 2).toFixed(1)]]; },
    tip: (p, x) => { const b = Math.min(p.b, 100) / 100, d = Math.min(p.d, 100 - p.b) / 100; return `run <b>${x.toFixed(0)}%</b><br>backing $${beta(x / 100, b, d, p.del / 100).toFixed(4)}`; }
  });

  /* II.1.3 The issuer's commitment to defend the peg. */
  mk('sc-commit', {
    title: 'When does an issuer defend the peg?',
    sub: 'Value of defending, s(Q − ΔQ)/ρ − ΔQ(1 − p), against the fall in demand ΔQ for an issuer with 100 coins, compared with the value of abandoning the peg. The issuer defends wherever the line is above the dashed one.',
    legend: [['Value of defending', C1], ['Value of abandoning', C2, '4 3']],
    sliders: [{ key: 's', label: 'Seigniorage per coin (cents a year)', min: 0.5, max: 8, step: 0.1, value: 5, fmt: v => v.toFixed(1) + '¢' },
              { key: 'rho', label: 'Discount rate ρ (%)', min: 2, max: 40, step: 1, value: 10, fmt: v => v.toFixed(0) + '%' },
              { key: 'p', label: 'Price without defence p', min: 0.5, max: 0.99, step: 0.01, value: 0.9, fmt: v => v.toFixed(2) },
              { key: 'v', label: 'Value of abandoning', min: 0, max: 40, step: 1, value: 5, fmt: v => v.toFixed(0) },
              { key: 'dq', label: 'Fall in demand (marker)', min: 0, max: 100, step: 1, value: 20, fmt: v => v.toFixed(0) + ' coins' }],
    x: () => [0, 100], xl: 'Fall in demand ΔQ (coins of 100)', yl: 'Value to the issuer', xf: v => v.toFixed(0), yf: v => v.toFixed(0),
    series: p => { const s = p.s / 100, r = p.rho / 100; return [{ pts: [[0, p.v], [100, p.v]], color: C2, dash: '4 3', width: 1.5 }, { pts: lin(0, 100).map(q => [q, s * (100 - q) / r - q * (1 - p.p)]), color: C1, width: 2.5 }]; },
    marks: p => { const s = p.s / 100, r = p.rho / 100; return [{ x: p.dq, y: s * (100 - p.dq) / r - p.dq * (1 - p.p), color: C1 }]; },
    readout: p => { const s = p.s / 100, r = p.rho / 100, th = (s * 100 / r - p.v) / (s / r + 1 - p.p), vd = s * (100 - p.dq) / r - p.dq * (1 - p.p); return [['Largest fall defended', th <= 0 ? 'none' : Math.min(th, 100).toFixed(1) + ' coins', true], ['Value of defending at the marker', vd.toFixed(1)], ['Decision at the marker', vd >= p.v ? 'defend' : 'abandon']]; },
    tip: (p, x) => `ΔQ = <b>${x.toFixed(0)}</b><br>defending worth ${(p.s / 100 * (100 - x) / (p.rho / 100) - x * (1 - p.p)).toFixed(1)}`
  });
}

/* ---------- Widget for crypto-collateralized vaults (II.2.1) ---------- */
{
  const W = window.CompWidgets;
  const pct = (x, d = 1) => Number.isFinite(x) ? (100 * x).toFixed(d) + '%' : '–';
  const lin = (a, b, n = 200) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
  const C1 = 'var(--series1)';
  const pdf = x => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
  const cdf = x => { if (x < -37) return 0; const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = pdf(x), p = d * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return x >= 0 ? 1 - p : p; };
  const bad = (m, v, h) => { const s = v * Math.sqrt(h / 8760); return cdf((Math.log(1 / m) + s * s / 2) / s); };
  W['sc-vault'] = W.__line({
    title: 'How safe is an overcollateralized coin?', prefix: 'sc-vault',
    sub: 'Probability that a position at the minimum collateral ratio m ends with collateral worth less than its debt, when the collateral is lognormal with annual volatility σ and liquidation takes the chosen delay. Normal shocks; jumps and fat tails make the true risk far larger. The vertical axis is logarithmic.',
    legend: [['Probability of bad debt', C1]],
    sliders: [{ id: 'sc-vault-v', key: 'v', label: 'Collateral volatility σ (% a year)', min: 10, max: 150, step: 1, value: 75, fmt: v => v.toFixed(0) + '%' },
              { id: 'sc-vault-h', key: 'h', label: 'Liquidation delay (hours)', min: 1, max: 336, step: 1, value: 168, fmt: v => v.toFixed(0) + ' h' },
              { id: 'sc-vault-m', key: 'm', label: 'Minimum ratio (marker)', min: 1.05, max: 3, step: 0.01, value: 1.5, fmt: v => (100 * v).toFixed(0) + '%' }],
    x: () => [1.05, 3], xl: 'Minimum collateral ratio m', yl: 'Probability of bad debt', xf: v => (100 * v).toFixed(0) + '%', yf: v => '1e' + v.toFixed(0), ylim: () => [-20, 0],
    series: p => [{ pts: lin(1.05, 3).map(m => [m, Math.log10(Math.max(bad(m, p.v / 100, p.h), 1e-20))]), color: C1, width: 2.5 }],
    marks: p => [{ x: p.m, y: Math.log10(Math.max(bad(p.m, p.v / 100, p.h), 1e-20)), color: C1 }],
    readout: p => { const pr = bad(p.m, p.v / 100, p.h); return [['Probability of bad debt', pr < 1e-20 ? 'below 1e-20' : pr.toExponential(2), true], ['Fall absorbed', pct(1 - 1 / p.m, 1)], ['Coins per dollar of collateral', (1 / p.m).toFixed(3)], ['Owner\'s maximum leverage', (p.m / (p.m - 1)).toFixed(2) + '×']]; },
    tip: (p, x) => `m = <b>${(100 * x).toFixed(0)}%</b><br>probability ${bad(x, p.v / 100, p.h).toExponential(2)}`
  });
}

/* ---------- Widget for synthetic dollars (II.3.3) ---------- */
{
  const W = window.CompWidgets;
  const pct = (x, d = 1) => Number.isFinite(x) ? (100 * x).toFixed(d) + '%' : '–';
  const lin = (a, b, n = 200) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
  const C1 = 'var(--series1)', C2 = 'var(--series2)';
  const pdf = x => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
  const cdf = x => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = pdf(x), p = d * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return x >= 0 ? 1 - p : p; };
  const sdOf = p => p.v / 100 * Math.sqrt((1 + p.rho) / (1 - p.rho) / 365);
  W['sc-synth'] = W.__line({
    title: 'How risky is a synthetic dollar\'s yield?', prefix: 'sc-synth',
    sub: 'Distribution of the annual yield of a coin backed by staked ether and a short perpetual: the staking yield plus the year\'s average funding rate, which is approximately normal with a standard deviation set by the volatility and daily persistence of funding.',
    legend: [['Density of the annual yield', C1], ['Zero', C2, '4 3']],
    sliders: [{ id: 'sc-synth-y', key: 'y', label: 'Staking yield (%)', min: 0, max: 8, step: 0.1, value: 3, fmt: v => v.toFixed(1) + '%' },
              { id: 'sc-synth-f', key: 'f', label: 'Average funding (% a year)', min: -10, max: 30, step: 0.5, value: 10, fmt: v => v.toFixed(1) + '%' },
              { id: 'sc-synth-v', key: 'v', label: 'Volatility of funding (% a year)', min: 5, max: 100, step: 1, value: 25, fmt: v => v.toFixed(0) + '%' },
              { id: 'sc-synth-rho', key: 'rho', label: 'Daily persistence of funding', min: 0, max: 0.995, step: 0.005, value: 0.97, fmt: v => v.toFixed(3) }],
    x: () => [-0.5, 0.6], xl: 'Annual yield', yl: 'Density', xf: v => pct(v, 0), yf: v => v.toFixed(0), zero: true,
    series: p => { const m = (p.y + p.f) / 100, s = sdOf(p); const pts = lin(-0.5, 0.6, 220).map(x => [x, pdf((x - m) / s) / s]); const top = Math.max(...pts.map(q => q[1])); return [{ pts: [[0, 0], [0, top]], color: C2, dash: '4 3', width: 1.3 }, { pts, color: C1, width: 2.5 }]; },
    readout: p => { const m = (p.y + p.f) / 100, s = sdOf(p); return [['Expected yield', pct(m, 1), true], ['Standard deviation of the annual yield', pct(s, 1)], ['Probability of a negative year', pct(cdf(-m / s), 1)], ['Reserve for the 1% worst year', pct(Math.max(0, -(m - 2.326 * s)), 1) + ' of supply']]; },
    tip: (p, x) => `yield <b>${pct(x, 0)}</b>`
  });
}

/* ---------- Widget for the peg with lending income and endogenous run risk (III.1.3) ---------- */
{
  const W = window.CompWidgets;
  const lin = (a, b, n = 200) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
  const C1 = 'var(--series1)', C2 = 'var(--series2)', C3 = 'var(--series3)';
  const piOf = (p, r) => Math.min(1, p.p7 / 100 * Math.exp(-p.k * (r - 7) / 100));
  const mOf = (p, r, fixed) => r + p.lam - p.rf - 100 * (fixed ? p.p7 / 100 : piOf(p, r)) * (1 - p.rho / 100);
  const rbar = p => { let a = -5, b = 30; for (let i = 0; i < 80; i++) { const m = (a + b) / 2; if (mOf(p, m) < 0) a = m; else b = m; } return (a + b) / 2; };
  W['sc-lend'] = W.__line({
    title: 'What lending rate keeps a stablecoin at par?', prefix: 'sc-lend',
    sub: 'Holder\'s margin, the lending rate plus convenience yield minus the bill rate and the expected run loss, when the run probability falls with the lending rate (solid) and when it stays at its boom value at 7 percent (dashed). The coin holds par where the margin is positive.',
    legend: [['Margin with run risk that responds', C1], ['Margin with run risk fixed at the boom value', C2, '4 3']],
    sliders: [{ id: 'sc-lend-rf', key: 'rf', label: 'Bill rate (%)', min: 0, max: 6, step: 0.1, value: 4.5, fmt: v => v.toFixed(1) + '%' },
              { id: 'sc-lend-rho', key: 'rho', label: 'Recovery in a run (cents)', min: 50, max: 100, step: 1, value: 80, fmt: v => v.toFixed(0) + '¢' },
              { id: 'sc-lend-lam', key: 'lam', label: 'Convenience yield (%)', min: 0, max: 3, step: 0.1, value: 0, fmt: v => v.toFixed(1) + '%' },
              { id: 'sc-lend-p7', key: 'p7', label: 'Run probability at a 7% lending rate (% a year)', min: 0.5, max: 10, step: 0.1, value: 2, fmt: v => v.toFixed(1) + '%' },
              { id: 'sc-lend-k', key: 'k', label: 'Sensitivity of run risk to the lending rate', min: 0, max: 150, step: 1, value: 88, fmt: v => v.toFixed(0) },
              { id: 'sc-lend-r', key: 'r', label: 'Lending rate (marker, %)', min: 3, max: 10, step: 0.1, value: 5.5, fmt: v => v.toFixed(1) + '%' }],
    x: () => [3, 10], xl: 'Lending rate (% a year)', yl: 'Margin (percentage points)', xf: v => v.toFixed(0) + '%', yf: v => v.toFixed(1), zero: true,
    series: p => [{ pts: lin(3, 10).map(r => [r, mOf(p, r, true)]), color: C2, dash: '4 3', width: 1.6 },
                  { pts: lin(3, 10).map(r => [r, Math.max(mOf(p, r), -8)]), color: C1, width: 2.5 }],
    marks: p => [{ x: p.r, y: Math.max(mOf(p, p.r), -8), color: C1 }, { x: rbar(p), y: 0, color: C3 }],
    ylim: () => [-4, 6],
    readout: p => { const m = mOf(p, p.r); return [['Lowest lending rate that holds par', rbar(p).toFixed(2) + '%', true], ['Same with run risk fixed at the boom value', (p.rf + p.p7 * (1 - p.rho / 100) - p.lam).toFixed(2) + '%'], ['Run probability at the marker', (100 * piOf(p, p.r)).toFixed(1) + '%'], ['Margin at the marker', (m >= 0 ? '+' : '') + m.toFixed(2) + ' points (' + (m >= 0 ? 'par holds' : 'par fails') + ')']]; },
    tip: (p, x) => `lending <b>${x.toFixed(2)}%</b><br>run probability ${(100 * piOf(p, x)).toFixed(1)}%<br>margin ${mOf(p, x).toFixed(2)}`
  });
}

/* ---------- Widgets for the episodes (III.2.1 and III.2.2) ---------- */
{
  const W = window.CompWidgets;
  const lin = (a, b, n = 200) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
  const C1 = 'var(--series1)', C2 = 'var(--series2)', C3 = 'var(--series3)', INK2 = 'var(--ink2)';
  /* III.2.1 Dilution of the backing token: log10 of the supply multiple after redeeming a share q of coins. */
  const lmul = (q, c, eta) => { const a = 1 - q; const I = Math.abs(eta - 1) < 1e-9 ? -Math.log(a) / c : (Math.pow(a, 1 - eta) - 1) / ((eta - 1) * c); return I / Math.LN10; };
  const fmtMul = l => l < 3 ? Math.pow(10, l).toFixed(l < 1 ? 2 : 0) + '×' : '10^' + l.toFixed(1) + '×';
  W['sc-dilution'] = W.__line({
    title: 'How far does the backing token dilute?', prefix: 'sc-dilution',
    sub: 'Growth of the backing token\'s supply, on a logarithmic scale, against the share of coins redeemed, when each coin is redeemed for one dollar of newly minted tokens and the token\'s market value is the initial coverage times the remaining share of coins raised to the power η. With η = 0 (dashed) the market value stays fixed.',
    legend: [['Market value falls with the remaining coins', C2], ['Market value fixed', INK2, '4 3']],
    sliders: [{ id: 'sc-dilution-c', key: 'c', label: 'Initial coverage: token value per coin', min: 0.2, max: 5, step: 0.1, value: 1.6, fmt: v => v.toFixed(1) },
              { id: 'sc-dilution-e', key: 'e', label: 'Feedback η from redemptions to the token\'s value', min: 0, max: 4, step: 0.1, value: 2, fmt: v => v.toFixed(1) },
              { id: 'sc-dilution-q', key: 'q', label: 'Share of coins redeemed (marker, %)', min: 1, max: 99, step: 1, value: 90, fmt: v => v.toFixed(0) + '%' }],
    x: () => [0, 0.99], xl: 'Share of coins redeemed', yl: 'Supply multiple (log10)', xf: v => (100 * v).toFixed(0) + '%', yf: v => '10^' + v.toFixed(0), ylim: () => [0, 16],
    series: p => [{ pts: lin(0, 0.99).map(q => [q, lmul(q, p.c, 0)]), color: INK2, dash: '4 3', width: 1.4 },
                  { pts: lin(0, 0.99, 300).map(q => [q, Math.min(lmul(q, p.c, p.e), 16)]), color: C2, width: 2.5 }],
    marks: p => [{ x: p.q / 100, y: Math.min(lmul(p.q / 100, p.c, p.e), 16), color: C2 }],
    readout: p => { const q = p.q / 100, l = lmul(q, p.c, p.e), cov = p.c * Math.pow(1 - q, p.e - 1); return [['Supply multiple at the marker', fmtMul(l), true], ['With the token\'s value fixed', fmtMul(lmul(q, p.c, 0))], ['Token value per remaining coin', cov.toFixed(2) + (cov < 1 ? ' (cannot redeem all at par)' : '')]]; },
    tip: (p, x) => `redeemed <b>${(100 * x).toFixed(0)}%</b><br>supply ${fmtMul(lmul(x, p.c, p.e))}`
  });
  /* III.2.2 Fundamental value of a coin with reserves at a failed bank, against the probability of a rescue. */
  const vOf = (p, pi) => 1 - p.w / 100 * (1 - pi) * (1 - p.r / 100);
  W['sc-svb'] = W.__line({
    title: 'How much of the discount was fundamental?', prefix: 'sc-svb',
    sub: 'Expected value of a coin, 1 − ω(1 − π)(1 − ρ), against the probability π that all depositors are protected, when a share ω of reserves sits in uninsured deposits that recover ρ without a rescue. The dotted line is the floor 1 − ω; the dashed line is the lowest price quoted, about 87 cents. Any gap between the two lines is a liquidity discount.',
    legend: [['Expected value of the coin', C1], ['Floor with no recovery', C3, '2 3'], ['Lowest price, about 87 cents', C2, '4 3']],
    sliders: [{ id: 'sc-svb-w', key: 'w', label: 'Share of reserves at the bank ω (%)', min: 0, max: 30, step: 0.25, value: 8.25, fmt: v => v.toFixed(2) + '%' },
              { id: 'sc-svb-r', key: 'r', label: 'Recovery without a rescue ρ (%)', min: 0, max: 100, step: 5, value: 50, fmt: v => v.toFixed(0) + '%' },
              { id: 'sc-svb-p', key: 'p', label: 'Probability of a rescue π (marker, %)', min: 0, max: 100, step: 1, value: 0, fmt: v => v.toFixed(0) + '%' }],
    x: () => [0, 1], xl: 'Probability that all depositors are protected', yl: 'Dollars per coin', xf: v => (100 * v).toFixed(0) + '%', yf: v => v.toFixed(2), ylim: () => [0.7, 1.01],
    series: p => [{ pts: [[0, 1 - p.w / 100], [1, 1 - p.w / 100]], color: C3, dash: '2 3', width: 1.4 }, { pts: [[0, 0.87], [1, 0.87]], color: C2, dash: '4 3', width: 1.4 },
                  { pts: lin(0, 1).map(pi => [pi, vOf(p, pi)]), color: C1, width: 2.5 }],
    marks: p => [{ x: p.p / 100, y: vOf(p, p.p / 100), color: C1 }],
    readout: p => { const v = vOf(p, p.p / 100); return [['Expected value at the marker', v.toFixed(4), true], ['Liquidity discount at 87 cents', (100 * (v - 0.87)).toFixed(2) + ' cents'], ['Floor with no recovery and no rescue', (1 - p.w / 100).toFixed(4)]]; },
    tip: (p, x) => `π = <b>${(100 * x).toFixed(0)}%</b><br>value ${vOf(p, x).toFixed(4)}`
  });
}

/* ---------- Widgets for prices and demand (IV.1.1 to IV.1.3) ---------- */
{
  const W = window.CompWidgets;
  const lin = (a, b, n = 200) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
  const C1 = 'var(--series1)', C2 = 'var(--series2)', C3 = 'var(--series3)', INK2 = 'var(--ink2)';
  const pc = (x, d = 1) => (100 * x).toFixed(d) + '%';
  /* IV.1.1 Demand for a coin from two kinds of holder with exponential convenience yields. */
  const hold = (p, r, m) => Math.exp(-Math.max(r + p.loss / 100 - p.lend / 100, 0) / (m / 100));
  const parts = (p, r) => [p.w / 100 * hold(p, r, p.ms), (1 - p.w / 100) * hold(p, r, p.mt)];
  const tot = (p, r) => { const [a, b] = parts(p, r); return a + b; };
  W['sc-demand'] = W.__line({
    title: 'Who sheds stablecoins when rates rise?', prefix: 'sc-demand',
    sub: 'Holdings of a coin that pays nothing, relative to their level at a zero safe rate, against the safe rate, for savers who compare it with a deposit and for traders and users abroad with few alternatives. Each group\'s convenience yields are exponential with the chosen mean, and a holder keeps the coin while convenience plus lending income covers the rate and the expected loss.',
    legend: [['All holders', C1], ['Savers', C2, '4 3'], ['Traders and users abroad', C3, '4 3']],
    sliders: [{ id: 'sc-demand-ms', key: 'ms', label: 'Savers\' mean convenience (%)', min: 0.2, max: 5, step: 0.1, value: 1, fmt: v => v.toFixed(1) + '%' },
              { id: 'sc-demand-mt', key: 'mt', label: 'Traders\' mean convenience (%)', min: 2, max: 30, step: 1, value: 10, fmt: v => v.toFixed(0) + '%' },
              { id: 'sc-demand-w', key: 'w', label: 'Savers\' share of holders at a zero rate (%)', min: 0, max: 100, step: 5, value: 50, fmt: v => v.toFixed(0) + '%' },
              { id: 'sc-demand-loss', key: 'loss', label: 'Expected loss π(1 − ρ) (%)', min: 0, max: 3, step: 0.1, value: 0.5, fmt: v => v.toFixed(1) + '%' },
              { id: 'sc-demand-lend', key: 'lend', label: 'Lending return (%)', min: 0, max: 8, step: 0.1, value: 0, fmt: v => v.toFixed(1) + '%' },
              { id: 'sc-demand-r', key: 'r', label: 'Safe rate (marker, %)', min: 0, max: 8, step: 0.1, value: 5, fmt: v => v.toFixed(1) + '%' }],
    x: () => [0, 0.08], xl: 'Safe rate', yl: 'Holdings (relative to a zero rate)', xf: v => (100 * v).toFixed(0) + '%', yf: v => v.toFixed(1), ylim: () => [0, 1.05],
    series: p => { const b = tot(p, 0); return [{ pts: lin(0, 0.08).map(r => [r, parts(p, r)[0] / b]), color: C2, dash: '4 3', width: 1.4 },
                  { pts: lin(0, 0.08).map(r => [r, parts(p, r)[1] / b]), color: C3, dash: '4 3', width: 1.4 },
                  { pts: lin(0, 0.08).map(r => [r, tot(p, r) / b]), color: C1, width: 2.5 }]; },
    marks: p => [{ x: p.r / 100, y: tot(p, p.r / 100) / tot(p, 0), color: C1 }],
    readout: p => { const r = p.r / 100, [a, b] = parts(p, r), t = a + b, el = -(a / (p.ms / 100) + b / (p.mt / 100)) / t / 100;
      return [['Holdings relative to a zero rate', t / tot(p, 0) >= 0 ? (t / tot(p, 0)).toFixed(2) : '–', true], ['Savers\' share of holdings', pc(a / t, 0)], ['Measured convenience yield at the margin', pc(Math.max(r + p.loss / 100 - p.lend / 100, 0), 1)], ['Change in holdings for one more point of rate', (100 * el).toFixed(1) + '%']]; },
    tip: (p, x) => `rate <b>${(100 * x).toFixed(1)}%</b><br>holdings ${(tot(p, x) / tot(p, 0)).toFixed(2)}`
  });
  /* IV.1.2 Implied probability of failure with a redemption fee. */
  const impl = (p, price) => Math.min(Math.max(1 - p.c / 100 - price, 0) / (1 - p.rho / 100), 1);
  W['sc-implied'] = W.__line({
    title: 'What a discount says about failure', prefix: 'sc-implied',
    sub: 'Probability of failure at which buying the coin and redeeming it at par, net of a redemption fee, just breaks even, against the coin\'s price, for a chosen recovery in failure. Prices inside the fee band imply nothing about failure, and the value at the marker is an upper bound if part of the discount reflects illiquidity.',
    legend: [['Implied probability of failure', C2]],
    sliders: [{ id: 'sc-implied-rho', key: 'rho', label: 'Recovery in failure (cents)', min: 0, max: 98, step: 1, value: 80, fmt: v => v.toFixed(0) + '¢' },
              { id: 'sc-implied-c', key: 'c', label: 'Redemption fee (%)', min: 0, max: 2, step: 0.05, value: 0.1, fmt: v => v.toFixed(2) + '%' },
              { id: 'sc-implied-p', key: 'p', label: 'Price of the coin (marker, cents)', min: 80, max: 100, step: 0.1, value: 97, fmt: v => v.toFixed(1) + '¢' }],
    x: () => [0.8, 1.0], xl: 'Price of the coin (dollars)', yl: 'Implied probability of failure', xf: v => v.toFixed(2), yf: v => (100 * v).toFixed(0) + '%', ylim: () => [0, 1],
    series: p => [{ pts: lin(0.8, 1.0, 300).map(x => [x, impl(p, x)]), color: C2, width: 2.5 }],
    marks: p => [{ x: p.p / 100, y: impl(p, p.p / 100), color: C2 }],
    readout: p => [['Implied probability of failure', pc(impl(p, p.p / 100), 1), true], ['Lower edge of the fee band', (100 * (1 - p.c / 100)).toFixed(2) + ' cents'], ['Change for each cent of discount', pc(0.01 / (1 - p.rho / 100), 1) + ' a cent']],
    tip: (p, x) => `price <b>${x.toFixed(3)}</b><br>implied ${pc(impl(p, x), 1)}`
  });
  /* IV.1.3 Share of savings held in dollar stablecoins against local inflation. */
  const shr = (p, infl) => 1 / (1 + Math.exp(-((infl - p.us / 100) - p.i / 100 * (infl / Math.max(p.inf / 100, 1e-9)) - p.k / 100) / (p.s / 100)));
  W['sc-dollarize'] = W.__line({
    title: 'When do savers switch to dollar stablecoins?', prefix: 'sc-dollarize',
    sub: 'Share of savings held in dollar stablecoins rather than local deposits, from logit preferences over the coin\'s expected return in local currency, local minus US inflation, against the deposit rate and an access cost covering fees, legal risk and inconvenience. Along the curve the local deposit rate is scaled in proportion to inflation, keeping the ratio of the marker point.',
    legend: [['Share of savings in stablecoins', C1]],
    sliders: [{ id: 'sc-dollarize-inf', key: 'inf', label: 'Local inflation (marker, %)', min: 0, max: 150, step: 1, value: 60, fmt: v => v.toFixed(0) + '%' },
              { id: 'sc-dollarize-i', key: 'i', label: 'Local deposit rate at the marker (%)', min: 0, max: 100, step: 1, value: 40, fmt: v => v.toFixed(0) + '%' },
              { id: 'sc-dollarize-us', key: 'us', label: 'US inflation (%)', min: 0, max: 6, step: 0.5, value: 2, fmt: v => v.toFixed(1) + '%' },
              { id: 'sc-dollarize-k', key: 'k', label: 'Access cost (%)', min: 0, max: 30, step: 1, value: 12, fmt: v => v.toFixed(0) + '%' },
              { id: 'sc-dollarize-s', key: 's', label: 'Dispersion of preferences (%)', min: 1, max: 20, step: 1, value: 5, fmt: v => v.toFixed(0) + '%' }],
    x: () => [0, 1.5], xl: 'Local inflation', yl: 'Share in stablecoins', xf: v => (100 * v).toFixed(0) + '%', yf: v => (100 * v).toFixed(0) + '%', ylim: () => [0, 1],
    series: p => [{ pts: lin(0, 1.5, 300).map(x => [x, shr(p, x)]), color: C1, width: 2.5 }],
    marks: p => [{ x: p.inf / 100, y: shr(p, p.inf / 100), color: C1 }],
    readout: p => { const s = shr(p, p.inf / 100); return [['Share of savings in stablecoins', pc(s, 0), true], ['Coin\'s excess return over the deposit, net of access cost', pc((p.inf - p.us - p.i - p.k) / 100, 0)], ['Points of share added by one more point of inflation', (s * (1 - s) / (p.s / 100)).toFixed(1)]]; },
    tip: (p, x) => `inflation <b>${(100 * x).toFixed(0)}%</b><br>share ${pc(shr(p, x), 0)}`
  });
}

/* ---------- Widgets for stablecoins in crypto markets (V.1.1 and V.1.2) ---------- */
{
  const W = window.CompWidgets;
  const lin = (a, b, n = 200) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
  const C1 = 'var(--series1)', C2 = 'var(--series2)', C3 = 'var(--series3)', INK2 = 'var(--ink2)';
  /* V.1.1 Regressions that separate demand-driven from supply-driven issuance, by simulation. */
  const rng = seed => { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const gauss = u => () => { let a = 0; while (a === 0) a = u(); return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * u()); };
  const sim = (share, impact, theta, T = 20000) => {
    const g = gauss(rng(7)); let prem = 0, ret = 0, unb = 0, unbPrev = 0; const P = [], R = [], I = [];
    for (let t = 0; t < T; t++) { const eta = g(), eps = g(); const premPrev = prem; prem = 0.5 * prem + eta; unbPrev = unb; unb = share * theta * Math.max(-ret, 0); const iss = premPrev + unb; ret = eta + eps + impact * unbPrev; P.push(prem); R.push(ret); I.push(iss); }
    // issuance on lagged premium and lagged return; next return on issuance
    let n = 0, sx1 = 0, sx2 = 0, sy = 0, s11 = 0, s22 = 0, s12 = 0, s1y = 0, s2y = 0, a = 0, b = 0, ab = 0, aa = 0, bb = 0;
    for (let t = 2; t < T - 1; t++) { const y = I[t], x1 = P[t - 1], x2 = R[t - 1]; n++; sx1 += x1; sx2 += x2; sy += y; s11 += x1 * x1; s22 += x2 * x2; s12 += x1 * x2; s1y += x1 * y; s2y += x2 * y; a += I[t]; b += R[t + 1]; ab += I[t] * R[t + 1]; aa += I[t] * I[t]; }
    const c11 = s11 - sx1 * sx1 / n, c22 = s22 - sx2 * sx2 / n, c12 = s12 - sx1 * sx2 / n, c1y = s1y - sx1 * sy / n, c2y = s2y - sx2 * sy / n, det = c11 * c22 - c12 * c12;
    const bRet = (c11 * c2y - c12 * c1y) / det, bPrem = (c22 * c1y - c12 * c2y) / det, bPred = (ab - a * b / n) / (aa - a * a / n);
    return { bPrem, bRet, bPred };
  };
  let cacheKey = '', cache = null;
  const curve = p => { const k = p.lam + '|' + p.th; if (k !== cacheKey) { cacheKey = k; cache = lin(0, 1, 10).map(s => [s, sim(s, p.lam, p.th)]); } return cache; };
  W['sc-issuance'] = W.__line({
    title: 'What separates the two accounts of issuance?', prefix: 'sc-issuance',
    sub: 'Coefficients from simulated data in which a share of issuance is created without dollars after crypto prices fall and buys crypto the next period, while the rest closes the coin\'s premium over par. Lagged returns predict issuance only when part of issuance is supply-driven, and issuance predicts a rise in the next return only when supply-driven issuance dominates; with a small share the coefficient can be negative, because unbacked coins follow the price falls that coincide with low premia.',
    legend: [['Issuance on the lagged crypto return', C2], ['Next crypto return on issuance', C1]],
    sliders: [{ id: 'sc-issuance-s', key: 's', label: 'Supply-driven share of issuance (marker, %)', min: 0, max: 100, step: 10, value: 100, fmt: v => v.toFixed(0) + '%' },
              { id: 'sc-issuance-lam', key: 'lam', label: 'Price impact of unbacked coins', min: 0, max: 1, step: 0.1, value: 0.5, fmt: v => v.toFixed(1) },
              { id: 'sc-issuance-th', key: 'th', label: 'Issuance per unit of price fall', min: 0, max: 2, step: 0.1, value: 1, fmt: v => v.toFixed(1) }],
    x: () => [0, 1], xl: 'Supply-driven share of issuance', yl: 'Regression coefficient', xf: v => (100 * v).toFixed(0) + '%', yf: v => v.toFixed(2), zero: true,
    series: p => { const c = curve(p); return [{ pts: c.map(([s, r]) => [s, r.bRet]), color: C2, width: 2.3 }, { pts: c.map(([s, r]) => [s, r.bPred]), color: C1, width: 2.5 }]; },
    marks: p => { const r = curve(p).find(([s]) => Math.abs(s - p.s / 100) < 1e-9)[1]; return [{ x: p.s / 100, y: r.bRet, color: C2 }, { x: p.s / 100, y: r.bPred, color: C1 }]; },
    readout: p => { const r = curve(p).find(([s]) => Math.abs(s - p.s / 100) < 1e-9)[1]; return [['Issuance on the lagged premium', r.bPrem.toFixed(2)], ['Issuance on the lagged crypto return', r.bRet.toFixed(2), true], ['Next crypto return on issuance', r.bPred.toFixed(3)]]; },
    tip: (p, x) => `supply-driven share <b>${(100 * x).toFixed(0)}%</b>`
  });
  /* V.1.2 Marginal price in a two-coin StableSwap pool. */
  const ssD = (x, y, A) => { let D = x + y; for (let i = 0; i < 100; i++) { const f = 4 * A * D + D ** 3 / (4 * x * y) - 4 * A * (x + y) - D; D -= f / (4 * A + 3 * D * D / (4 * x * y) - 1); } return D; };
  const ssP = (s, A) => { const x = s, y = 1 - s, D = ssD(x, y, A); return (4 * A + D ** 3 / (4 * x * x * y)) / (4 * A + D ** 3 / (4 * x * y * y)); };
  const below = (A, lvl) => { for (let s = 0.5; s < 0.999; s += 0.001) if (ssP(s, A) < lvl) return s; return null; };
  W['sc-stableswap'] = W.__line({
    title: 'When does a stable pool\'s price reveal a flight?', prefix: 'sc-stableswap',
    sub: 'Marginal price of the abundant coin in a two-coin StableSwap pool, against its share of the pool, for a chosen amplification A, beside the constant product (dashed). Near balance the price moves 2A + 1 times less than under the constant product, so the pool\'s composition signals a flight long before its price does.',
    legend: [['StableSwap', C1], ['Constant product', INK2, '4 3']],
    sliders: [{ id: 'sc-stableswap-A', key: 'A', label: 'Amplification A', min: 1, max: 2000, step: 1, value: 100, fmt: v => v.toFixed(0) },
              { id: 'sc-stableswap-s', key: 's', label: 'Share of the abundant coin (marker, %)', min: 50, max: 99, step: 1, value: 80, fmt: v => v.toFixed(0) + '%' }],
    x: () => [0.5, 0.99], xl: 'Share of the abundant coin in the pool', yl: 'Price of the abundant coin', xf: v => (100 * v).toFixed(0) + '%', yf: v => v.toFixed(2), ylim: () => [0, 1.02],
    series: p => [{ pts: lin(0.5, 0.99).map(s => [s, (1 - s) / s]), color: INK2, dash: '4 3', width: 1.3 }, { pts: lin(0.5, 0.99, 300).map(s => [s, ssP(s, p.A)]), color: C1, width: 2.5 }],
    marks: p => [{ x: p.s / 100, y: ssP(p.s / 100, p.A), color: C1 }],
    readout: p => { const s = p.s / 100, b99 = below(p.A, 0.99), b95 = below(p.A, 0.95); return [['Price at the marker', ssP(s, p.A).toFixed(4), true], ['Linear approximation near balance', (1 - 4 * (s - 0.5) / (2 * p.A + 1)).toFixed(4)], ['Share at which the price falls below 0.99', b99 ? (100 * b99).toFixed(1) + '%' : 'above 99.9%'], ['Share at which it falls below 0.95', b95 ? (100 * b95).toFixed(1) + '%' : 'above 99.9%']]; },
    tip: (p, x) => `share <b>${(100 * x).toFixed(0)}%</b><br>price ${ssP(x, p.A).toFixed(4)}`
  });
}

/* ---------- Widgets for Treasury bills and the macroeconomy (VI.1.1 and VI.1.3) ---------- */
{
  const W = window.CompWidgets;
  const lin = (a, b, n = 200) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
  const C1 = 'var(--series1)', C2 = 'var(--series2)', INK2 = 'var(--ink2)';
  /* VI.1.1 Yield response to stablecoin flows, kinked at zero. */
  const dy = (p, f) => f >= 0 ? -f / p.d : -f / p.d * (1 + p.c);
  W['sc-bills'] = W.__line({
    title: 'How stablecoin flows move bill yields', prefix: 'sc-bills',
    sub: 'Change in the three-month bill yield against a stablecoin flow over a few days, when inflows buy bills at the market\'s depth and outflows force sales that dealers absorb at an extra cost. Depth is lower when bills are scarce.',
    legend: [['Change in the bill yield', C1]],
    sliders: [{ id: 'sc-bills-d', key: 'd', label: 'Depth (billion dollars per basis point)', min: 0.3, max: 8, step: 0.01, value: 1.17, fmt: v => v.toFixed(2) },
              { id: 'sc-bills-c', key: 'c', label: 'Extra cost of absorbing sales', min: 0, max: 3, step: 0.1, value: 1.5, fmt: v => v.toFixed(1) },
              { id: 'sc-bills-f', key: 'f', label: 'Flow (marker, billion dollars)', min: -20, max: 20, step: 0.5, value: 3.5, fmt: v => (v > 0 ? '+' : '') + v.toFixed(1) }],
    x: () => [-20, 20], xl: 'Stablecoin flow over a few days (billion dollars)', yl: 'Change in yield (bp)', xf: v => v.toFixed(0), yf: v => v.toFixed(0), zero: true,
    series: p => [{ pts: lin(-20, 20, 400).map(f => [f, dy(p, f)]), color: C1, width: 2.5 }],
    marks: p => [{ x: p.f, y: dy(p, p.f), color: C1 }],
    readout: p => [['Change in the yield at the marker', (dy(p, p.f) > 0 ? '+' : '') + dy(p, p.f).toFixed(1) + ' bp', true], ['Inflow of 3.5 billion', dy(p, 3.5).toFixed(1) + ' bp'], ['Outflow of 3.5 billion', '+' + dy(p, -3.5).toFixed(1) + ' bp']],
    tip: (p, x) => `flow <b>${x.toFixed(1)} bn</b><br>${dy(p, x).toFixed(1)} bp`
  });
  /* VI.1.3 Loan spreads when payments, and the information in them, leave banks. */
  const spr = (p, m) => p.k / 100 * Math.pow(1 / Math.pow(p.s / 100, 2) + p.o + (1 - m) * p.t, -0.5);
  W['sc-equiv'] = W.__line({
    title: 'What banks lose when payments leave', prefix: 'sc-equiv',
    sub: 'Loan spread a bank charges in proportion to its remaining uncertainty about a borrower, against the share of the borrower\'s payments that has moved to stablecoins. Payments through the bank carry information; when they leave, the posterior uncertainty and the spread rise, even if the bank\'s funding is fully replaced.',
    legend: [['Loan spread', C2]],
    sliders: [{ id: 'sc-equiv-s', key: 's', label: 'Prior uncertainty about the borrower (s.d., %)', min: 2, max: 30, step: 1, value: 10, fmt: v => v.toFixed(0) + '%' },
              { id: 'sc-equiv-t', key: 't', label: 'Precision from payments', min: 0, max: 1000, step: 10, value: 300, fmt: v => v.toFixed(0) },
              { id: 'sc-equiv-o', key: 'o', label: 'Precision from other sources', min: 0, max: 1000, step: 10, value: 100, fmt: v => v.toFixed(0) },
              { id: 'sc-equiv-k', key: 'k', label: 'Spread per unit of uncertainty (%)', min: 10, max: 100, step: 5, value: 50, fmt: v => v.toFixed(0) + '%' },
              { id: 'sc-equiv-m', key: 'm', label: 'Payments migrated (marker, %)', min: 0, max: 100, step: 5, value: 50, fmt: v => v.toFixed(0) + '%' }],
    x: () => [0, 1], xl: 'Share of payments made in stablecoins', yl: 'Loan spread (bp)', xf: v => (100 * v).toFixed(0) + '%', yf: v => (1e4 * v).toFixed(0),
    series: p => [{ pts: lin(0, 1).map(m => [m, spr(p, m)]), color: C2, width: 2.5 }],
    marks: p => [{ x: p.m / 100, y: spr(p, p.m / 100), color: C2 }],
    readout: p => [['Spread at the marker', (1e4 * spr(p, p.m / 100)).toFixed(0) + ' bp', true], ['Rise over all payments through the bank', '+' + (1e4 * (spr(p, p.m / 100) - spr(p, 0))).toFixed(0) + ' bp'], ['Spread if every payment leaves', (1e4 * spr(p, 1)).toFixed(0) + ' bp']],
    tip: (p, x) => `migrated <b>${(100 * x).toFixed(0)}%</b><br>${(1e4 * spr(p, x)).toFixed(0)} bp`
  });
}

/* ---------- Part VII.1 widgets ---------- */
{
  const W = window.CompWidgets;
  const lin = (a, b, n = 200) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
  const C1 = 'var(--series1)', C2 = 'var(--series2)', C3 = 'var(--series3)', INK2 = 'var(--ink2)';
  const pc = (v, d = 1) => (100 * v).toFixed(d) + '%';
  const mk = (id, o) => { o.prefix = id; o.sliders = o.sliders.map(s => Object.assign({ id: id + '-' + s.key }, s)); W[id] = W.__line(o); };
  /* VII.1.1 The dominant-currency loop, round by round. */
  const cl = v => Math.min(Math.max(v, 0), 1);
  const loopEq = (p, c) => { let s = 0, i = 0; for (let k = 0; k < 2000; k++) { s = cl(0.2 + p.b * i + c); i = cl(0.1 + p.e * s); } return [s, i]; };
  const loopPath = p => { const [s0, i0] = loopEq(p, 0); let i = i0; const out = [[0, 0]]; for (let t = 1; t <= 20; t++) { const s = cl(0.2 + p.b * i + p.c / 100); i = cl(0.1 + p.e * s); out.push([t, s - s0]); } return out; };
  mk('sc-loop', {
    title: 'How far the loop carries a stablecoin shock',
    sub: 'Rise in the dollar share of savings, round by round, after stablecoins raise dollar saving directly by c points, when savers respond to dollar invoicing with slope b and firms respond to dollar saving with slope e. The dashed line is the new equilibrium; shares cannot exceed 100%.',
    legend: [['Rise in the dollar share of savings', C1], ['Long-run rise', INK2, '4 3']],
    sliders: [{ key: 'b', label: 'Savers\' response to invoicing b', min: 0, max: 1, step: 0.05, value: 0.4, fmt: v => v.toFixed(2) },
              { key: 'e', label: 'Firms\' response to saving e', min: 0, max: 1.2, step: 0.05, value: 0.7, fmt: v => v.toFixed(2) },
              { key: 'c', label: 'Direct effect of stablecoins c (points)', min: 0, max: 15, step: 0.5, value: 5, fmt: v => v.toFixed(1) }],
    x: () => [0, 20], xl: 'Round of the loop', yl: 'Rise in dollar share of savings', xf: v => v.toFixed(0), yf: v => (100 * v).toFixed(0) + ' pts', zero: true,
    series: p => { const lr = loopEq(p, p.c / 100)[0] - loopEq(p, 0)[0]; return [{ pts: [[0, lr], [20, lr]], color: INK2, dash: '4 3', width: 1.3 }, { pts: loopPath(p), color: C1, width: 2.5 }]; },
    readout: p => { const [s0, i0] = loopEq(p, 0), [s1, i1] = loopEq(p, p.c / 100); const be = p.b * p.e;
      return [['Dollar share of savings before', pc(s0), false], ['Long-run rise in savings share', (100 * (s1 - s0)).toFixed(1) + ' pts', true], ['Rise as a multiple of the direct effect', s0 >= 1 ? 'fully dollarized already' : p.c > 0 ? ((s1 - s0) / (p.c / 100)).toFixed(2) + '×' : '–'], ['Rise in invoicing share', (100 * (i1 - i0)).toFixed(1) + ' pts'], ['Complementarity b·e', be.toFixed(2) + (be >= 1 ? ' (full dominance)' : '')]]; },
    tip: (p, x) => { const t = Math.round(x), r = loopPath(p)[t]; return `round <b>${t}</b><br>+${(100 * r[1]).toFixed(1)} pts`; }
  });
  /* VII.1.2 Buying dollars early when a tariff raises the expected cost of getting them later. */
  const erf = x => { const s = Math.sign(x), a = Math.abs(x), t = 1 / (1 + 0.3275911 * a); return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a)); };
  const ncdf = z => 0.5 * (1 + erf(z / Math.SQRT2));
  const early = (p, tau) => ncdf((1 + p.th * tau - p.k - p.m) / p.sd);
  mk('sc-hoard', {
    title: 'Dollar hoarding through stablecoins',
    sub: 'Share of investors who buy dollar stablecoins now rather than when they need the dollars, against the tariff on the country\'s exports. Each point of tariff raises the expected cost of obtaining dollars later by θ points; an investor buys now if the gain covers the stablecoin access cost and its own carry cost, which is normal across investors. Costs are in percent of the amount; the later cost is 1% with no tariff.',
    legend: [['Share buying early', C1], ['With no tariff', INK2, '4 3']],
    sliders: [{ key: 'th', label: 'Tariff pass-through to the later cost θ', min: 0, max: 0.3, step: 0.01, value: 0.15, fmt: v => v.toFixed(2) },
              { key: 'k', label: 'Stablecoin access cost (%)', min: 0, max: 3, step: 0.1, value: 0.3, fmt: v => v.toFixed(1) + '%' },
              { key: 'm', label: 'Mean carry cost (%)', min: 0, max: 6, step: 0.1, value: 3, fmt: v => v.toFixed(1) + '%' },
              { key: 'sd', label: 'Dispersion of carry costs (%)', min: 0.5, max: 4, step: 0.1, value: 2, fmt: v => v.toFixed(1) + '%' },
              { key: 'tau', label: 'Tariff (marker, %)', min: 0, max: 50, step: 1, value: 22, fmt: v => v.toFixed(0) + '%' }],
    x: () => [0, 50], xl: 'Tariff on the country\'s exports (%)', yl: 'Investors buying early', xf: v => v.toFixed(0) + '%', yf: v => (100 * v).toFixed(0) + '%', ylim: () => [0, 1],
    series: p => [{ pts: [[0, early(p, 0)], [50, early(p, 0)]], color: INK2, dash: '4 3', width: 1.3 }, { pts: lin(0, 50).map(t => [t, early(p, t)]), color: C1, width: 2.5 }],
    marks: p => [{ x: p.tau, y: early(p, p.tau), color: C1 }],
    readout: p => [['Buying early at the marker', pc(early(p, p.tau)), true], ['Buying early with no tariff', pc(early(p, 0))], ['Rise due to the tariff', (100 * (early(p, p.tau) - early(p, 0))).toFixed(1) + ' pts']],
    tip: (p, x) => `tariff <b>${x.toFixed(0)}%</b><br>${pc(early(p, x))}`
  });
  /* VII.1.3 Tipping between an incumbent payment method and a stablecoin. */
  const tip = p => cl(0.5 + (p.u - p.a) / 2);
  mk('sc-tipping', {
    title: 'When does a cheaper payment method take over?',
    sub: 'Value of paying with a stablecoin and with the incumbent method against the share of others who accept the stablecoin, with network benefits normalized to one. The stablecoin adds a cost advantage; instant payment systems lift the incumbent and correspondent banking costs lower it. Adoption tips to whichever method is better at the share where it starts.',
    legend: [['Stablecoin', C1], ['Incumbent', C2], ['Tipping point', INK2, '4 3']],
    sliders: [{ key: 'a', label: 'Stablecoin cost advantage', min: 0, max: 0.8, step: 0.05, value: 0.2, fmt: v => v.toFixed(2) },
              { key: 'u', label: 'Shift in the incumbent\'s value', min: -0.8, max: 0.8, step: 0.05, value: 0, fmt: v => (v > 0 ? '+' : '') + v.toFixed(2) },
              { key: 'x0', label: 'Acceptance at launch (marker, %)', min: 0, max: 100, step: 1, value: 30, fmt: v => v.toFixed(0) + '%' }],
    x: () => [0, 1], xl: 'Share of others who accept the stablecoin', yl: 'Value of using each method', xf: v => (100 * v).toFixed(0) + '%', yf: v => v.toFixed(1), ylim: () => [-0.8, 1.8],
    series: p => { const xs = tip(p); return [{ pts: [[xs, -0.8], [xs, 1.8]], color: INK2, dash: '4 3', width: 1.3 }, { pts: [[0, 1 + p.u], [1, p.u]], color: C2, width: 2.5 }, { pts: [[0, p.a], [1, 1 + p.a]], color: C1, width: 2.5 }]; },
    marks: p => [{ x: p.x0 / 100, y: p.x0 / 100 + p.a, color: C1 }],
    readout: p => { const xs = tip(p); const win = p.x0 / 100 > xs || (xs <= 0); return [['Tipping point', pc(xs, 0), true], ['Launch at the marker', win ? 'stablecoin takes over' : 'incumbent keeps the market'], ['Acceptance needed beyond the launch', win ? 'none' : (100 * (xs - p.x0 / 100)).toFixed(0) + ' pts']]; },
    tip: (p, x) => `acceptance <b>${(100 * x).toFixed(0)}%</b><br>stablecoin ${(x + p.a).toFixed(2)}, incumbent ${(1 - x + p.u).toFixed(2)}`
  });
}

/* ---------- Part VIII.1 widgets ---------- */
{
  const W = window.CompWidgets;
  const lin = (a, b, n = 200) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
  const C1 = 'var(--series1)', C2 = 'var(--series2)', INK2 = 'var(--ink2)';
  const pc = (v, d = 1) => (100 * v).toFixed(d) + '%';
  const mk = (id, o) => { o.prefix = id; o.sliders = o.sliders.map(s => Object.assign({ id: id + '-' + s.key }, s)); W[id] = W.__line(o); };
  /* VIII.1.1 Reserve rules and the value of the coins left in a run. */
  const vleft = (p, R) => { const l = p.l / 100, d = p.d / 100, k = p.k / 100; return R <= l ? (1 + k - R) / (1 - R) : (1 + k - l - (R - l) / (1 - d)) / (1 - R); };
  const kstar = p => (1 - p.l / 100) * (p.d / 100) / (1 - p.d / 100);
  const rbar = p => p.d > 0 ? p.l / 100 + (p.k / 100) * (1 - p.d / 100) / (p.d / 100) : Infinity;
  mk('sc-runproof', {
    title: 'What makes a fully reserved coin run-proof?',
    sub: 'Value of each coin left after a share of coins is redeemed at par, first come first served, when a share of reserves is cash and deposits, the rest are bills sold at a discount to meet redemptions, and the issuer holds a buffer above one-for-one backing. Below the dashed line at par, holders who wait lose.',
    legend: [['Value of a coin left', C1], ['Par', INK2, '4 3']],
    sliders: [{ key: 'l', label: 'Cash and deposits (% of reserves)', min: 0, max: 100, step: 1, value: 30, fmt: v => v.toFixed(0) + '%' },
              { key: 'd', label: 'Discount on bills sold in a hurry (%)', min: 0, max: 10, step: 0.1, value: 0.5, fmt: v => v.toFixed(1) + '%' },
              { key: 'k', label: 'Buffer above one for one (% of coins)', min: 0, max: 5, step: 0.05, value: 0, fmt: v => v.toFixed(2) + '%' }],
    x: () => [0, 0.95], xl: 'Share of coins redeemed', yl: 'Value of a coin left (cents)', xf: v => (100 * v).toFixed(0) + '%', yf: v => (100 * v).toFixed(0), ylim: p => { const vs = lin(0, 0.95, 100).map(R => vleft(p, R)); return [Math.max(0.5, Math.min(0.9, Math.min(...vs)) - 0.02), Math.max(1.02, Math.max(...vs) + 0.01)]; },
    series: p => [{ pts: [[0, 1], [0.95, 1]], color: INK2, dash: '4 3', width: 1.3 }, { pts: lin(0, 0.95).map(R => [R, Math.max(vleft(p, R), 0.5)]), color: C1, width: 2.5 }],
    readout: p => { const rb = rbar(p); return [['Buffer that rules out a run', pc(kstar(p), 2), true], ['Run-proof at this buffer', p.k / 100 >= kstar(p) - 1e-12 ? 'yes' : 'no'], ['Par breaks beyond', rb >= 1 ? 'never' : pc(rb, 0) + ' redeemed'], ['Value of a coin left at 90% redeemed', (100 * vleft(p, 0.9)).toFixed(1) + ' cents']]; },
    tip: (p, x) => `${(100 * x).toFixed(0)}% redeemed<br>${(100 * vleft(p, x)).toFixed(1)} cents`
  });
  /* VIII.1.2 The run threshold with and without a yield. */
  const thr = (p, y) => Math.min(Math.max((1 - 1 / (2 * p.k) - p.r) / (1 + y - p.r), 0), 1);
  mk('sc-yieldban', {
    title: 'What does the ban on yield cost in stability?',
    sub: 'The two sides of the marginal holder\'s choice in the run model of III.1.2 against the issuer\'s liquid buffer: the average price from selling (flat) and the expected value of holding, with and without a yield paid to holders who stay. Each crossing is a run threshold; buffers between them are run only when yield is banned.',
    legend: [['Holding, no yield', INK2], ['Holding, with yield', C2], ['Selling', C1, '4 3']],
    sliders: [{ key: 'k', label: 'Arbitrage capacity κ', min: 2, max: 40, step: 1, value: 20, fmt: v => v.toFixed(0) },
              { key: 'r', label: 'Recovery in failure ρ', min: 0.5, max: 0.97, step: 0.01, value: 0.9, fmt: v => v.toFixed(2) },
              { key: 'y', label: 'Yield to holders who stay', min: 0, max: 10, step: 0.5, value: 5, fmt: v => v.toFixed(1) + '%' }],
    x: () => [0, 1], xl: 'Issuer\'s liquid buffer θ', yl: 'Value per coin (cents)', xf: v => v.toFixed(1), yf: v => (100 * v).toFixed(0), ylim: p => [Math.min(p.r, 1 - 1 / (2 * p.k)) - 0.01, 1.11],
    series: p => { const s = 1 - 1 / (2 * p.k); return [{ pts: [[0, s], [1, s]], color: C1, dash: '4 3', width: 1.5 }, { pts: [[0, p.r], [1, 1]], color: INK2, width: 1.8 }, { pts: [[0, p.r], [1, 1 + p.y / 100]], color: C2, width: 2.5 }]; },
    marks: p => [{ x: thr(p, 0), y: 1 - 1 / (2 * p.k), color: INK2 }, { x: thr(p, p.y / 100), y: 1 - 1 / (2 * p.k), color: C2 }],
    readout: p => [['Threshold without yield', thr(p, 0).toFixed(3)], ['Threshold with yield', thr(p, p.y / 100).toFixed(3), true], ['Extra buffer the ban requires', (thr(p, 0) - thr(p, p.y / 100)).toFixed(3)], ['Proportional fall in the threshold', pc(1 - thr(p, p.y / 100) / Math.max(thr(p, 0), 1e-12), 0)]],
    tip: (p, x) => `θ = <b>${x.toFixed(2)}</b><br>hold ${(100 * (p.r + x * (1 + p.y / 100 - p.r))).toFixed(1)}, sell ${(100 * (1 - 1 / (2 * p.k))).toFixed(1)}`
  });
}
