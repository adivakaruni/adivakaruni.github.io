---
permalink: /
title: ""
excerpt: "Welcome"
author_profile: true
redirect_from:
  - /about/
  - /about.html
---

<style>
@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:ital,wght@0,400;0,450;0,500;0,600;1,400&display=swap');

/* ============================================================
   1. ROOT SIZE
   _sass/layout/_reset.scss ramps html from 16px to 18px+ on
   wider screens, multiplying every rem gap on the page. Pin it.
   ============================================================ */
html { font-size: 17px; }

/* ============================================================
   2. PALETTE — "instrument"
   High-key, cool, precise. Ground is a barely-tinted cool white,
   not paper-cream. One vivid accent (cobalt) carries every
   clickable thing; teal marks where the work landed; the warm
   signal is reserved for status. Futuristic here comes from
   precision and the mono data column, not from a dark room.

   --name is the masthead colour: a deep teal, adjacent to
   --venue but darker, so it reads as identity rather than link.
   ============================================================ */
:root {
  --bg:          #f7f9fb;
  --panel:       #ffffff;
  --tint:        #f0f4fd;
  --ink:         #0b1017;
  --body:        #4a5665;
  --muted:       #737f8d;
  --accent:      #2743e0;
  --accent-soft: rgba(39, 67, 224, 0.10);
  --venue:       #0a7a68;
  --venue-soft:  rgba(10, 122, 104, 0.10);
  --signal:      #b45309;
  --signal-soft: rgba(180, 83, 9, 0.10);
  --rule:        #e2e7ee;
  --rule-2:      #cdd5df;
  --name:        #0b6e6e;
  --name-hover:  #2743e0;

  --sans: "IBM Plex Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --mono: "IBM Plex Mono", ui-monospace, "SF Mono", Menlo, monospace;

  /* ONE spacing scale. Every gap is drawn from it. */
  --s1: 0.25rem;
  --s2: 0.5rem;
  --s3: 0.75rem;
  --s4: 1rem;
  --s5: 1.5rem;
  --s6: 2rem;
  --s7: 3rem;

  --measure: 58rem;
  --prose:   40rem;
}

/* Your masthead has a sun icon: the theme ships a real light/dark
   toggle (localStorage + html[data-theme]). Rather than fight it,
   the same design is defined for both states. Light is default. */
html[data-theme="dark"] {
  --bg:          #0e1319;
  --panel:       #151c25;
  --tint:        #182231;
  --ink:         #eef2f7;
  --body:        #a7b4c2;
  --muted:       #7d8b9a;
  --accent:      #7aa2ff;
  --accent-soft: rgba(122, 162, 255, 0.12);
  --venue:       #3fd3a5;
  --venue-soft:  rgba(63, 211, 165, 0.12);
  --signal:      #f0a83c;
  --signal-soft: rgba(240, 168, 60, 0.12);
  --rule:        #212a35;
  --rule-2:      #313d4b;
  --name:        #3fd3a5;
  --name-hover:  #7aa2ff;
}

/* ============================================================
   3. BRIDGE — the theme is already custom-property driven
   (_sass/theme/_default_light.scss). Feeding these means the
   masthead, sidebar and footer follow the palette on their own,
   with no selector guessing.
   ============================================================ */
:root,
html[data-theme="light"],
html[data-theme="dark"] {
  --global-base-color:                var(--accent);
  --global-bg-color:                  var(--bg);
  --global-footer-bg-color:           var(--panel);
  --global-border-color:              var(--rule);
  --global-dark-border-color:         var(--rule-2);
  --global-code-background-color:     var(--tint);
  --global-code-text-color:           var(--ink);
  --global-fig-caption-color:         var(--muted);
  --global-link-color:                var(--accent);
  --global-link-color-hover:          var(--ink);
  --global-link-color-visited:        var(--accent);
  --global-masthead-link-color:       var(--ink);
  --global-masthead-link-color-hover: var(--accent);
  --global-text-color:                var(--body);
  --global-text-color-light:          var(--muted);
  --global-thead-color:               var(--tint);
}

/* ============================================================
   3b. THE GRID — this, not --measure, is what wraps your titles.
   _sass/layout/_page.scss floats .page into 10 of 12 columns,
   then adds prefix(0.5 of 12) and suffix(2 of 12) as padding:

       #main content      1246px
       .page span(10/12)  1038px  - prefix 52 - suffix 208
       .page content       779px   <- the real ceiling

   So max-width:58rem never applied. Of those two paddings only
   the suffix is dead: it reserves 208px for .sidebar__right, the
   table of contents, and you have no `toc: true`. Reclaiming it
   gives .page__content 986px.

   DO NOT touch .page's float, width or padding-left. The author
   sidebar is `position: fixed` (_sass/layout/_sidebar.scss), so
   it reserves no space of its own — the gap it sits in is held
   open purely by that float and prefix. Remove them and the
   sidebar lands on top of your text.
   ============================================================ */
@media (min-width: 925px) {
  .page { padding-right: 0; }
}

/* ============================================================
   4. BASE
   ============================================================ */
body {
  font-family: var(--sans);
  line-height: 1.6;
  color: var(--body);
  -webkit-font-smoothing: antialiased;
}

.page__content {
  max-width: var(--measure);
  margin: 0 auto;
  padding: 0 var(--s5) var(--s7);
}

.page__content > *:first-child { margin-top: 0; }

::selection { background: var(--accent); color: #fff; }

a:focus-visible,
summary:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
  border-radius: 2px;
}

/* ============================================================
   5. YOUR NAME
   _includes/masthead.html renders it as
     li.masthead__menu-item--lg > a
   — not .site-title, which is why the generic nav rule shrank it.

   The colour is set separately, with !important and an `a *`
   selector: the size applied but the colour did not, which means
   the red is coming either from a theme !important or from a
   coloured child element inside the anchor. This covers both.
   ============================================================ */
.greedy-nav .masthead__menu-item--lg a,
.masthead .masthead__menu-item--lg a {
  font-family: var(--sans);
  font-size: 1.5rem;
  font-weight: 600;
  letter-spacing: -0.025em;
  text-transform: none;
}

.masthead .masthead__menu-item--lg a,
.masthead .masthead__menu-item--lg a:link,
.masthead .masthead__menu-item--lg a:visited,
.masthead .masthead__menu-item--lg a *,
.greedy-nav .masthead__menu-item--lg a,
.greedy-nav .masthead__menu-item--lg a * {
  color: var(--name) !important;
}

.masthead .masthead__menu-item--lg a:hover,
.masthead .masthead__menu-item--lg a:hover * {
  color: var(--name-hover) !important;
}

/* Nav links only — deliberately NOT the name. */
.greedy-nav .visible-links .masthead__menu-item:not(.masthead__menu-item--lg) a,
.greedy-nav .hidden-links a {
  font-family: var(--mono);
  font-size: 0.75rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

/* ============================================================
   6. SECTION LABELS — a mono tag, then a rule that fades out
   rather than ruling off.
   ============================================================ */
.page__content h1,
.page__content h2 {
  font-family: var(--sans);
  font-weight: 600;
  color: var(--ink);
  line-height: 1.2;
  letter-spacing: -0.02em;
  border: none;
  padding: 0;
  text-wrap: balance;
}

.page__content h3 {
  display: flex;
  align-items: center;
  gap: var(--s3);
  font-family: var(--mono);
  font-size: 0.6875rem;
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.2em;
  color: var(--accent);
  margin: var(--s6) 0 var(--s4);   /* was --s7 0 --s5 */
  padding: 0;
  border: none;
}

.page__content h3::after {
  content: "";
  flex: 1;
  height: 1px;
  background: linear-gradient(90deg, var(--rule-2), transparent);
}

/* ============================================================
   7. PROSE
   _sass/layout/_page.scss sets `.page__content p { font-size: 1em }`,
   which outranks a bare `.lede`. That is why the intro had no
   hierarchy: the lede was never actually larger. Hence p.lede.
   ============================================================ */
.page__content p {
  line-height: 1.65;
  margin: 0 0 var(--s4);
}

.page__content > p { max-width: var(--prose); }

.page__content p.eyebrow {
  font-family: var(--mono);
  font-size: 0.6875rem;
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.16em;
  color: var(--muted);
  margin: 0 0 var(--s3);
}

.page__content p.lede {
  font-size: 1.375rem;
  line-height: 1.4;
  font-weight: 450;
  color: var(--ink);
  letter-spacing: -0.02em;
  margin-bottom: var(--s5);
}

/* ============================================================
   8. LINKS
   ============================================================ */
.page__content a {
  color: var(--accent);
  text-decoration: none;
  border-bottom: 1px solid var(--accent-soft);
  transition: border-color 0.15s ease, color 0.15s ease;
}

.page__content a:hover {
  color: var(--ink);
  border-bottom-color: var(--accent);
}

/* ============================================================
   9. CONTACT + ADDRESS
   ============================================================ */
.pub-links.contact-line { margin: var(--s5) 0 0; }

.page__content p.address {
  font-family: var(--mono);
  font-size: 0.75rem;
  line-height: 1.7;
  color: var(--muted);
  border-left: 1px solid var(--rule-2);
  padding-left: var(--s3);
  margin: 0;
} 

/* ============================================================
   9b. MONITOR CARD — a live artefact, not a link. Cobalt used
   as structure, not as a field: an accent rail, the tinted
   ground, and a badge that reads as status.
   ============================================================ */
.page__content a.monitor-card {
  display: flex;
  align-items: flex-start;
  gap: var(--s4);
  max-width: var(--prose);
  margin: var(--s5) 0 0;
  padding: var(--s4) var(--s5);
  background: var(--tint);
  border: 1px solid var(--accent-soft);
  border-left: 4px solid var(--accent);
  border-radius: 4px;
  text-decoration: none;
  box-shadow: 0 1px 2px rgba(11, 16, 23, 0.04),
              0 10px 24px -16px rgba(39, 67, 224, 0.45);
  transition: border-color 0.15s ease, background-color 0.15s ease, box-shadow 0.15s ease;
}

.page__content a.monitor-card:hover {
  background: var(--panel);
  border-color: var(--accent);
  box-shadow: 0 1px 2px rgba(11, 16, 23, 0.05),
              0 14px 30px -16px rgba(39, 67, 224, 0.55);
}

.monitor-card__label {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 0.5em;
  font-family: var(--mono);
  font-size: 0.5625rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.16em;
  color: #fff;
  background: var(--accent);
  padding: 0.4em 0.6em;
  border-radius: 2px;
  margin-top: 0.15em;
}

/* the dark palette's accent is light, so the badge text flips to ink */
html[data-theme="dark"] .monitor-card__label { color: #0e1319; }

.monitor-card__label::before {
  content: "";
  display: inline-block;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.85;
}

.monitor-card__body { flex: 1; }

.monitor-card__title {
  display: block;
  font-family: var(--sans);
  font-size: 1.125rem;
  font-weight: 600;
  letter-spacing: -0.015em;
  color: var(--ink);
  line-height: 1.3;
}

.page__content .monitor-card__desc {
  display: block;
  font-size: 0.875rem;
  line-height: 1.5;
  color: var(--body);
  margin: var(--s1) 0 0;
  max-width: none;
}

.monitor-card__stat {
  display: block;
  font-family: var(--mono);
  font-size: 0.6875rem;
  font-weight: 500;
  color: var(--accent);
  font-variant-numeric: tabular-nums;
  margin-top: var(--s2);
}

.monitor-card__arrow {
  flex: none;
  font-family: var(--mono);
  font-size: 1.1rem;
  color: var(--accent);
  align-self: center;
  transition: transform 0.15s ease;
}

.page__content a.monitor-card:hover .monitor-card__arrow { transform: translateX(3px); }

@media (max-width: 768px) {
  .page__content a.monitor-card { flex-direction: column; gap: var(--s2); padding: var(--s4); }
  .monitor-card__arrow { display: none; }
} 

/* ============================================================
   10. PUBLICATION LIST — the signature.
   A mono index sits in the gutter, outside a hairline rail that
   runs the length of the list. Hovering a row lights its segment
   of the rail in cobalt. That is the whole trick: one rule, one
   colour, nothing else moves.

   Spacing note: an entry is one object, so the gaps *inside* it
   (--s1) are smaller than the gaps *between* entries (--s2 of
   padding on each side, so --s4 between neighbours). That ratio
   is what makes each publication read as a unit.
   ============================================================ */
.pub-list {
  list-style: decimal;
  padding: 0 0 0 var(--s6);
  margin: 0;
}

.pub-list > li {
  border-left: 1px solid var(--rule);
  padding: var(--s2) var(--s4);   /* was --s3 --s4 */
  margin: 0;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}

.pub-list > li:hover {
  background: var(--tint);
  border-left-color: var(--accent);
}

.pub-list > li::marker {
  font-family: var(--mono);
  font-size: 0.75rem;
  font-weight: 500;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.pub-list > li:hover::marker { color: var(--accent); }

.pub-list > li > p { margin: 0; }

/* --- Title ------------------------------------------------- */
.publication-title {
  display: block;
  font-family: var(--sans);
  font-size: 1.0625rem;
  font-weight: 600;
  line-height: 1.35;
  letter-spacing: -0.015em;
  color: var(--ink);
  text-wrap: pretty;
}

.publication-title strong { font-weight: 600; }

/* --- Status ------------------------------------------------ */
.status {
  display: inline-block;
  font-family: var(--mono);
  font-size: 0.625rem;
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  white-space: nowrap;
  padding: 0.2em 0.5em;
  border-radius: 2px;
  vertical-align: 0.18em;
  margin-left: var(--s2);
}

.status--review   { color: var(--signal); background: var(--signal-soft); }
.status--accepted { color: var(--venue);  background: var(--venue-soft); }

/* --- Metadata: data is set in mono, prose is not ----------- */
.venue {
  display: block;
  font-family: var(--mono);
  font-size: 0.8125rem;
  font-weight: 500;
  line-height: 1.3;              /* was 1.4 */
  color: var(--venue);
  margin-top: var(--s1);         /* was --s2 */
}

.authors {
  display: block;
  font-size: 0.875rem;
  line-height: 1.4;              /* was 1.5 */
  margin-top: var(--s1);         /* was --s2 */
}

.dates {
  display: block;
  font-family: var(--mono);
  font-size: 0.6875rem;
  line-height: 1.4;              /* was 1.5 */
  color: var(--muted);
  font-variant-numeric: tabular-nums;
  margin-top: 0.1rem;            /* was --s1 */
}

/* --- Abstract disclosure ----------------------------------- */
.publication-abstract { margin: var(--s2) 0 0; }   /* was --s3 0 0 */

.publication-abstract summary {
  display: inline-flex;
  align-items: center;
  gap: var(--s2);
  width: fit-content;
  cursor: pointer;
  list-style: none;
  font-family: var(--mono);
  font-size: 0.6875rem;
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.12em;
  color: var(--muted);
  user-select: none;
  transition: color 0.15s ease;
}

.publication-abstract summary:hover { color: var(--accent); }

.publication-abstract summary::-webkit-details-marker { display: none; }

.publication-abstract summary::before {
  content: "";
  width: 0;
  height: 0;
  border-left: 5px solid currentColor;
  border-top: 4px solid transparent;
  border-bottom: 4px solid transparent;
  transition: transform 0.18s ease;
}

.publication-abstract[open] summary::before { transform: rotate(90deg); }

.page__content .publication-abstract p {
  max-width: var(--prose);
  margin: var(--s2) 0 0;
  padding: var(--s3) var(--s4);
  background: var(--panel);
  border: 1px solid var(--rule);
  border-radius: 3px;
  font-size: 0.875rem;
  line-height: 1.7;
  color: var(--body);
}

.publication-abstract p strong { color: var(--ink); font-weight: 600; }

/* --- Link chips -------------------------------------------- */
.pub-links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s2);
  margin-top: var(--s2);          /* was --s3 */
}

/* The Media row belongs to the row above it, not beside it. */
.pub-links + .pub-links { margin-top: var(--s1); }

.page__content .pub-links a {
  font-family: var(--mono);
  font-size: 0.6875rem;
  font-weight: 500;
  line-height: 1.4;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--accent);
  background: var(--panel);
  border: 1px solid var(--rule-2);
  border-radius: 2px;
  padding: 0.35em 0.65em;
  transition: border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease;
}

.page__content .pub-links a:hover {
  color: #fff;
  background: var(--accent);
  border-color: var(--accent);
}

.media-label {
  font-family: var(--mono);
  font-size: 0.625rem;
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.12em;
  color: var(--muted);
  margin-right: var(--s1);
}

/* --- Works in progress ------------------------------------- */
.wip-list {
  list-style: none;
  padding: 0 0 0 var(--s6);
  margin: 0;
}

.wip-list > li {
  border-left: 1px solid var(--rule);
  padding: var(--s2) var(--s4);   /* was --s3 --s4 */
  margin: 0;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}

.wip-list > li:hover {
  background: var(--tint);
  border-left-color: var(--accent);
}

.wip-list .publication-title { font-size: 1rem; }

/* ============================================================
   11. RESPONSIVE / QUALITY FLOOR
   ============================================================ */
@media (max-width: 768px) {
  html { font-size: 16px; }
  .page__content { padding: 0 var(--s4) var(--s6); }
  .page__content p.lede { font-size: 1.1875rem; }
  .masthead .masthead__menu-item--lg a { font-size: 1.25rem; }
  .pub-list, .wip-list { padding-left: var(--s5); }
  .pub-list > li, .wip-list > li { padding: var(--s2) 0 var(--s2) var(--s3); }
  .status { display: inline-block; margin: var(--s1) 0 0; vertical-align: baseline; }
}

@media (prefers-reduced-motion: reduce) {
  * { transition: none !important; animation: none !important; }
}

@media print {
  .publication-abstract { display: none; }
  .page__content a { border: none; color: #000; }
}
</style> 

<script>
fetch("/ipo-dashboard/data.json", {cache: "no-store"})
  .then(r => r.ok ? r.json() : Promise.reject())
  .then(d => {
    const us = d.headline && d.headline.US, n = d.coverage && d.coverage.us;
    if (!us || us.avg_within == null) return;
    document.getElementById("monitor-stat").textContent =
      `${us.avg_within}% of US IPOs priced inside their filed range · ${n.in_window} deals since 2021`;
  })
  .catch(() => {});
</script> 

Welcome! I am an associate professor of economics at the [University of Bergen](https://www.uib.no/econ), Norway, and an associate member of the Bergen Center for Competition Law and Economics ([BECCLE](https://beccle.no/)).

My research focuses on information and disclosure in capital markets, with an emphasis on price discovery, how firms communicate with investors, and regulation.

My secondary interests include the market structure of fintech and crypto assets, corporate innovation, and the industrial organization of financial markets. Across these areas I work with large datasets and computational methods such as natural language processing, mostly in R, Python, and SQL. I teach two final-year undergraduate courses: [ITØK264: Financial Technology](https://www.uib.no/emne/IT%C3%98K264) and [ECON261: Finance & Investments](https://www4.uib.no/en/courses/econ261).

I earned my PhD in applied economics from [Ghent University](https://www.ugent.be/eb/en), Belgium, in 2017, and spent two years as a Barclays research fellow in finance at the [Saïd Business School](https://www.sbs.ox.ac.uk/), [University of Oxford](https://www.ox.ac.uk/). 

<span class="pub-links contact-line">[Curriculum vitae](https://adivakaruni.github.io/files/cv_oct24.pdf) [anantha.divakaruni@uib.no](mailto:anantha.divakaruni@uib.no) [SSRN author page](https://papers.ssrn.com/sol3/cf_dev/AbsByAuth.cfm?per_id=2226863)</span>

<a class="monitor-card" href="/s1-dissector/">
  <span class="monitor-card__label">Tool</span>
  <span class="monitor-card__body">
    <span class="monitor-card__title">Filings Dissector: IPOs and Company Reports</span>
    <span class="monitor-card__desc">Any S-1 on EDGAR read as a story, with what prediction markets expect of the listing and how the press covered each filing; and any 10-K or 10-Q read against the company’s previous report.</span>
    <span class="monitor-card__stat">try it on Anthropic’s S-1 or Microsoft’s 10-K</span>
  </span>
  <span class="monitor-card__arrow">→</span>
</a> 

<a class="monitor-card" href="/ipo-dashboard/">
  <span class="monitor-card__label">Live</span>
  <span class="monitor-card__body">
    <span class="monitor-card__title">IPO Price Discovery Monitor</span>
    <span class="monitor-card__desc">Filed ranges, offer prices and revisions for every US IPO since 2021, rebuilt from SEC filings each month — with the European comparison alongside.</span>
    <span class="monitor-card__stat" id="monitor-stat">updated daily from primary filings</span>
  </span>
  <span class="monitor-card__arrow">→</span>
</a> 

### Mailing address

<p class="address">
Room 314, Institutt for Økonomi<br>
University of Bergen<br>
Postboks 7802<br>
5020 Bergen, Norway
</p>

### Publications

<ol class="pub-list" reversed markdown="1">

<li markdown="1">
<span class="publication-title">Uncovering Retail Trading in Bitcoin: The Impact of COVID-19 Stimulus Checks</span>
<span class="venue">Management Science</span>
<span class="authors">with [Peter Zimmerman](https://sites.google.com/view/peter-zimmerman/)</span>
<span class="dates">Latest version: February 2023 · First version: July 2021</span>

<details class="publication-abstract">
  <summary>Abstract</summary>
  <p>In April 2020, the US government sent economic impact payments (EIPs) directly to households, as part of its measures to address the COVID-19 pandemic. We characterize these stimulus checks as a wealth shock for households and examine their effect on retail trading in Bitcoin. We find a significant increase in Bitcoin buy trades for the modal EIP amount of $1,200. The rise in Bitcoin trading is highest among individuals without families and at exchanges catering to nonprofessional investors. We estimate that the EIP program has a significant but modest effect on the US dollar–Bitcoin trading pair, increasing trade volume by about 3.8 percent. Trades associated with the EIPs result in a slight rise in the price of Bitcoin of 7 basis points. Nonetheless, the increase in trading is small compared to the size of the stimulus check program, representing only 0.02 percent of all EIP dollars. We repeat our analysis for other countries with similar stimulus programs and find an increase in Bitcoin buy trades in these currencies. Our findings highlight how wealth shocks affect retail trading.</p>
</details>

<span class="pub-links">[SSRN](https://papers.ssrn.com/abstract=3888393) [Cleveland Fed WP](https://www.clevelandfed.org/publications/working-paper/2021/wp-2113-impact-of-covid19-stimulus-checks-on-retail-trading-in-bitcoin) [Published version](https://shorturl.at/ikFNZ)</span>

<span class="pub-links"><span class="media-label">Media</span> [Bloomberg](https://www.bloomberg.com/news/articles/2022-08-26/bitcoin-price-drop-underscores-crypto-s-overstated-value) [The Atlantic](https://www.theatlantic.com/ideas/archive/2022/11/black-investors-bitcoin-cryptocurrency-crash/671750/) [Motley Fool](https://www.fool.com/the-ascent/cryptocurrency/articles/did-stimulus-checks-increase-bitcoin-trading/) [CoinDesk](https://www.coindesk.com/markets/2021/07/16/covid-19-stimulus-checks-fueled-modest-jump-in-bitcoin-price-last-year-cleveland-fed/) [Coin Bureau](https://www.youtube.com/watch?v=9sBVMwP9uoE&ab_channel=CoinBureau)</span>
</li>

<li markdown="1">
<span class="publication-title">How does Relief from Mandatory Disclosure affect Firm Investment and Growth?<span class="status status--accepted">Accepted</span></span>
<span class="venue">Journal of Corporate Finance</span>
<span class="authors">with [Howard Jones](https://www.sbs.ox.ac.uk/about-us/people/howard-jones) and [Kazbi Soonawalla](https://www.sbs.ox.ac.uk/about-us/people/kazbi-soonawalla)</span>
<span class="dates">Latest version: April 2026 · First version: July 2022</span>

<details class="publication-abstract">
  <summary>Abstract</summary>
  <p>We examine the effects of time-limited disclosure relief under the Jumpstart Our Business Startups (JOBS) Act of 2012. The Act grants newly public firms up to five years of exemptions, and our results suggest that the fixed duration of this relief, as much as its availability, shapes post-IPO behavior. Using an intention-to-treat design, we compare treated firms with smaller reporting companies whose exemptions are similar but carry no fixed expiry date. Equity issuance by treated firms increases significantly as the deadline nears while debt issuance declines, and cash reserves accumulate over the period. Capital expenditure increases relative to controls in the early post-IPO years, while R&D shows no differential response. As expiry approaches, the differential with the control group in internal investment weakens but cash-financed acquisitions accelerate. This shift in investment composition coincides with deteriorating operating performance and declining market valuations relative to IPO levels. Our post-expiry analysis reveals an abrupt reversal in acquisition activity upon transition to full disclosure while internal investment remains unchanged, supporting the argument that pre-expiry behavior was driven by the regulatory timeline rather than natural firm maturation. We conclude that the duration of regulatory relief is as important as its scope in shaping corporate behavior, and that time-limited exemptions from mandatory disclosure can induce anticipatory firm responses that work against the policy's intended objectives.</p>
</details>

<span class="pub-links">[SSRN](https://papers.ssrn.com/abstract=3845468)</span>
</li>

<li markdown="1">
<span class="publication-title">Lending When Relationships Are Scarce: The Role of Information Spread via Bank Networks</span>
<span class="venue">Journal of Corporate Finance, vol. 73, no. 102181, 2022</span>
<span class="authors">with [Yan Alperovych](https://em-lyon.com/en/yan-alperovych/briefly) and [Sophie Manigart](https://www.vlerick.com/en/find-faculty-and-experts/sophie-manigart/)</span>
<span class="dates">Latest version: March 2022 · First version: October 2020</span>

<details class="publication-abstract">
  <summary>Abstract</summary>
  <p>We investigate how information flows within bank networks facilitate syndicate formation and lending in the leveraged buyout (LBO) market, where relationships between banks and borrowers are scarce and borrower opacity is high. Using novel measures that characterize a bank's ability to source and disseminate information within its loan syndication network, we show that the extent of this capability influences which banks join the syndicate, the share the lead bank holds, and LBO borrowing terms. Banks' ability to source and disseminate network-based information is particularly useful when ties to prospective borrowers are lacking, with the information flows extending beyond knowledge on PE firms and LBO targets.</p>
</details>

<span class="pub-links">[SSRN](https://papers.ssrn.com/abstract=3708132) [Published version](https://www.sciencedirect.com/science/article/pii/S0929119922000244)</span>
</li>

<li markdown="1">
<span class="publication-title">The Lightning Network: Turning Bitcoin into Money</span>
<span class="venue">Finance Research Letters, vol. 52, no. 103480, 2022</span>
<span class="authors">with [Peter Zimmerman](https://sites.google.com/view/peter-zimmerman/)</span>
<span class="dates">Latest version: June 2022 · First version: January 2020</span>

<details class="publication-abstract">
  <summary>Abstract</summary>
  <p>The Lightning Network (LN) is a means of netting Bitcoin payments outside the blockchain. We find a significant association between LN adoption and reduced blockchain congestion, suggesting that the LN has helped improve the efficiency of Bitcoin as a means of payment. This improvement cannot be explained by other factors, such as changes in demand or the adoption of SegWit. We find mixed evidence on whether increased centralisation in the Lightning Network has improved its efficiency. Our findings have implications for the future of cryptocurrencies as a means of payment and their environmental footprint.</p>
</details>

<span class="pub-links">[SSRN](https://papers.ssrn.com/abstract=4142590) [Cleveland Fed WP](https://fedinprint.org/item/fedcwq/94363/original) [Published version](https://www.sciencedirect.com/science/article/abs/pii/S1544612322006560)</span>

<span class="pub-links"><span class="media-label">Media</span> [Bitcoin Magazine](https://bitcoinmagazine.com/markets/united-states-will-back-dollar-with-bitcoin) [CoinGeek](https://coingeek.com/btc-lightning-network-it-still-doesnt-work-but-does-anyone-notice/)</span>
</li>

</ol>

### Working papers

<ol class="pub-list" reversed markdown="1">

<li markdown="1">
<span class="publication-title">The Value of Artificial Intelligence: Automation versus Augmentation</span>
<span class="dates">First version: December 2026</span>

<details class="publication-abstract">
  <summary>Abstract</summary>
  <p>How do financial markets price generative AI’s capacity to perform work directly (automation) and to assist workers (augmentation)? We measure each worker’s automation and augmentation exposure from their skills reported before ChatGPT’s release and aggregate these measures to firms, preserving differences among workers in the same occupation. Around the release, a one standard deviation increase in a firm’s automation exposure corresponds to 1.59 pp lower abnormal returns, whereas an equivalent increase in augmentation exposure corresponds to 0.98 pp higher returns, holding the other fixed. The automation discount is concentrated in activities central to the firm’s business and precedes weaker revenues and gross profits despite lower operating costs. Firms with greater augmentation exposure begin recruiting for generative AI earlier and allocate a larger share of vacancies to such roles. Greater automation exposure predicts lower hiring by firms but fewer exits and more promotions among incumbent workers, whereas augmentation exposure predicts more exits. These findings demonstrate that distinguishing automation from augmentation is central to valuing generative AI for firms, and that gains or losses for shareholders need not align with the career trajectories of exposed workers.</p>
</details>

<span class="pub-links">[Latest version](https://adivakaruni.github.io/files/AI_Value.pdf)</span>
</li>

<li markdown="1">
<span class="publication-title">Capacity Disruptions and Pricing: Evidence from U.S. Airlines<span class="status status--review">Revise & Resubmit, AEJ Microeconomics</span></span>
<span class="authors">with [Paula Navarro](https://sites.google.com/view/paulanavarro/home)</span>
<span class="dates">Latest version: September 2026 · First version: May 2024</span>

<details class="publication-abstract">
  <summary>Abstract</summary>
  <p>When firms lose capital they cannot quickly replace, prices may rise because production becomes costlier or capacity scarcer. We ask which channel dominates, using the 2019 grounding of the Boeing 737 MAX, which abruptly removed fuel-efficient aircraft from three U.S. carriers. Flight-tracking data measure each carrier-route's pre-grounding share of MAX flights. Difference-in-differences estimates show that Southwest's fares rose by $7.70 per ticket (3.4%), American's rose only at the upper end of its fare distribution, and United's were unchanged. Carriers flew remaining aircraft more intensively, yet neither marginal costs nor markups explain these increases, pointing to a higher shadow price of capacity.</p>
</details>

<span class="pub-links">[SSRN](https://papers.ssrn.com/abstract=4718902)</span>
</li>

<li markdown="1">
<span class="publication-title">Does Artificial Intelligence Democratize Science? Evidence from AlphaFold</span>
<span class="authors">with [Ludovic Phalippou](https://www.sbs.ox.ac.uk/about-us/people/ludovic-phalippou) and [Francois Bares](https://www.sbs.ox.ac.uk/about-us/people/francois-bares)</span>
<span class="dates">Latest version: October 2026 · First version: August 2025</span>

<details class="publication-abstract">
  <summary>Abstract</summary>
  <p>Scientific output in resource-intensive fields is concentrated in a small number of elite universities. We study whether an open-access artificial intelligence tool reduces this concentration, using the public releases of AlphaFold, the deep-learning system that predicts protein structures. In the two years after AlphaFold was released openly, the share of the average low-ranked university in top-journal protein research rose by 50 percent relative to that of the average top-ranked university. The gains are absent outside protein research and in lower-tier journals. Papers from lower-ranked universities are also more likely to redirect subsequent research. Lower-ranked universities also co-author less with top-ranked universities, and the decline grows with their share of in-house structural biologists. The evidence suggests that open-access artificial intelligence lowers the human and financial resources required to produce frontier science.</p>
</details>

<span class="pub-links">[SSRN](https://papers.ssrn.com/abstract=5130373)</span>
</li>

<li markdown="1">
<span class="publication-title">Conflict Exposure and Firm Investment: Evidence from the 2022 Ukraine Invasion</span>
<span class="dates">First version: November 2025</span>

<details class="publication-abstract">
  <summary>Abstract</summary>
  <p>We introduce a novel measure of firm-level exposure to armed conflict that captures operational disruptions due to localized military activity. Our framework integrates three granular components: static regional vulnerabilities to targeting and occupation, dynamic geocoded reports of military incidents and territorial control, and each firm's pre-conflict establishment-level workforce distribution across affected regions. This approach provides time-varying measures that quantify how localized shocks propagate through multinational firms' operational networks. Applying this framework to Russia's 2022 invasion of Ukraine across multinational firms in 44 countries, we document that higher conflict exposure reduces market valuations and capital expenditures while simultaneously increasing R&D spending. This compositional shift reveals that extreme geopolitical shocks trigger strategic reallocations from physical to knowledge-based capital rather than uniform retrenchment. U.S. firms exhibit sharper investment responses than non-U.S. counterparts facing identical conflict exposures, suggesting that institutional and market structures shape how firms adapt their investment strategies under extreme operational disruptions.</p>
</details>

<span class="pub-links">[SSRN](https://papers.ssrn.com/abstract=5727622)</span>
</li>

<li markdown="1">
<span class="publication-title">Regulatory Reform and Opportunistic Insider Trading</span>
<span class="authors">with [Hans Hvide](https://sites.google.com/site/hanshvide/home) and [Hedda Rytter Tveiten](https://www4.uib.no/finn-ansatte/Hedda.Rytter.Tveiten)</span>
<span class="dates">First version: October 2025</span>

<details class="publication-abstract">
  <summary>Abstract</summary>
  <p>Following extensive attention from Congress, media, courts, and academia, the SEC in 2022 comprehensively reformed U.S. insider trading regulation to eliminate loopholes in Rule 10b5-1. We study how the reform affected corporate insiders' opportunistic trading and abnormal returns. Linking 158,000 stock sales by executives to unique data on 10b5-1 plan adoption dates, we document substantial pre-reform abnormal returns for "loophole trades" including single-trade plans and trades executed shortly after plan adoption. Although the reform significantly curtailed loophole trades, abnormal returns did not decline, partly due to strategic substitution. The results highlight limits of legal design in constraining insiders' trading profits.</p>
</details>

<span class="pub-links">[SSRN](https://papers.ssrn.com/abstract=5634530)</span>
</li>

<li markdown="1">
<span class="publication-title">Tariffs, Stablecoins, and the Demand for Dollars</span>
<span class="authors">with [Peter Zimmerman](https://sites.google.com/view/peter-zimmerman/)</span>
<span class="dates">First version: April 2025</span>

<details class="publication-abstract">
  <summary>Abstract</summary>
  <p>We document a significant relationship between the reciprocal tariffs announced by the US government on April 2, 2025, and investors' demand for stablecoins. We find evidence for a dollar hoarding channel: as foreigners anticipate that tariffs will make it more expensive to acquire US dollars in future, they buy USD-pegged assets today. This channel grows in magnitude until the tariffs are delayed on April 9. Our findings suggest heterogeneity in investors' responses to the tariffs: while there may be a flight away from the US dollar in aggregate, investors in higher tariff countries have relatively high demand for dollar stablecoins.</p>
</details>

<span class="pub-links">[Latest version](https://adivakaruni.github.io/files/Tariffs_and_stablecoins.pdf)</span>
</li>

<li markdown="1">
<span class="publication-title">Early Price Discovery in IPOs</span>
<span class="authors">with [Howard Jones](https://www.sbs.ox.ac.uk/about-us/people/howard-jones) and [Emmanuel Pezier](https://www.sbs.ox.ac.uk/about-us/people/emmanuel-pezier)</span>
<span class="dates">First version: May 2025</span>

<details class="publication-abstract">
  <summary>Abstract</summary>
  <p>We study how investor feedback before bookbuilding influences IPO pricing and allocations. Using a novel dataset of investor-underwriter meetings and new airline route launches that reduce travel times as an exogenous source of variation facilitating these interactions, we find that precise, optimistic feedback narrows the price range and drives the offer price upward. Investors providing pre-bookbuilding feedback are more likely to bid and secure larger, more profitable allocations, supporting information revelation theories. Our findings shed light on the historically opaque role of early investor engagement in shaping IPO outcomes, with implications for capital markets design and regulation.</p>
</details>

<span class="pub-links">[SSRN](https://papers.ssrn.com/abstract=5260016)</span>
</li>

<li markdown="1">
<span class="publication-title">Market Reactions to Gendered Speech Patterns<span class="status status--review">Under review</span></span>
<span class="authors">with [Alan Morrison](https://www.sbs.ox.ac.uk/about-us/people/alan-morrison), [Laura Fritsch](https://www.sbs.ox.ac.uk/about-us/people/laura-fritsch) and [Howard Jones](https://www.sbs.ox.ac.uk/about-us/people/howard-jones)</span>
<span class="dates">First version: July 2023</span>

<details class="publication-abstract">
  <summary>Abstract</summary>
  <p>We analyze how gender-based sociolinguistic perceptions influence the credibility of corporate executives. Using audio recordings, we focus on uptalk (rising intonation) occurrence among executives during earnings calls. Uptalk by female, but not male, executives predicts lower earnings and prompts analysts to issue lower recommendations and earnings forecasts, although these do not fully reflect the signal. Bid-ask spreads widen when female executives speak and use uptalk. These findings suggest that uptalk is a female-typed characteristic signaling uncertainty. The #MeToo movement did not alter signaling value or market response of female uptalk, but led to more male uptalk eliciting favorable market responses.</p>
</details>

<span class="pub-links">[SSRN](https://papers.ssrn.com/abstract=4501479)</span>

<span class="pub-links"><span class="media-label">Media</span> [Financial Times](https://www.ft.com/content/35282b5a-177b-4ac4-b22a-b39254ee6732)</span>
</li>

<li markdown="1">
<span class="publication-title">Equity Analysts Downgrade Stock Recommendations When Female CEOs Use Uptalk<span class="status status--review">Under review</span></span>
<span class="authors">with [Aharon Mohliver](https://www.london.edu/faculty-and-research/faculty-profiles/c/cohen-mohliver-a) and [Laura Fritsch](https://www.sbs.ox.ac.uk/about-us/people/laura-fritsch)</span>
<span class="dates">First version: December 2023</span>

<details class="publication-abstract">
  <summary>Abstract</summary>
  <p>Despite having similar performance to their male counterparts, women remain underrepresented in corporate leadership roles. In the US for example, only 6.6% of CEOs of Fortune 500 firms are women. One explanation is that female CEOs face more negative evaluations from investors and analysts, yet we know little about when and why this evaluative discount happens. Here we show that analysts and investors respond negatively when an incoming female CEO uses high levels of high-rising intonation ('uptalk') during her first earnings calls. Newly appointed male CEOs face no change in evaluations when they use 'uptalk'. This pattern that connects gender disparities in evaluative outcomes to 'uptalk' (a female-typed speech pattern), was uncovered by applying a novel voice analysis method to a large dataset comprising the original voice recordings of every earnings call surrounding CEO transitions in the US from 2011 to 2019. Our study demonstrates the general value of voice analysis in understanding why evaluations of social groups can remain decoupled from their realized performance and points to an understudied mechanism that maintains gender disparities in corporate leadership.</p>
</details>

<span class="pub-links">[SSRN](https://papers.ssrn.com/abstract=4634085)</span>

<span class="pub-links"><span class="media-label">Media</span> [Financial Times](https://www.ft.com/content/35282b5a-177b-4ac4-b22a-b39254ee6732)</span>
</li>

<li markdown="1">
<span class="publication-title">Fintech Lending Under Austerity</span>
<span class="authors">with [Yan Alperovych](https://em-lyon.com/en/yan-alperovych/briefly) and [François Le Grand](https://francois-le-grand.com/)</span>
<span class="dates">Latest version: August 2022 · First version: July 2022</span>

<details class="publication-abstract">
  <summary>Abstract</summary>
  <p>We document public welfare spending as an important growth driver of FinTech lending. Examining the massive austerity-led cuts to local welfare spending initiated by the UK government in 2010, we show that the gradual uneven rollback of the local welfare state since then is strongly associated with a rise in demand for peer-to-peer (P2P) consumer loans among affected areas, primarily in areas facing more banking and digital exclusion. P2P loans issued in austerity-affected areas are more expensive compared to those issued in unaffected areas, consistent with the P2P platform's risk pricing sensitivity to higher default rates in affected areas. Overall, our findings show that P2P lending, as an alternative means to household finance, can help smooth cuts in welfare transfers particularly among households in economically deprived areas.</p>
</details>

<span class="pub-links">[SSRN](https://papers.ssrn.com/abstract=4169831)</span>
</li>

</ol>

### Works in progress

<ul class="wip-list" markdown="1">

<li markdown="1">
<span class="publication-title">Crypto Liquidity</span>
<span class="authors">with [Peter Zimmerman](https://sites.google.com/view/peter-zimmerman/)</span>
</li>

<li markdown="1">
<span class="publication-title">Bidding in the Gig Economy</span>
<span class="authors">with [Hans Hvide](https://sites.google.com/site/hanshvide) and [Steve Tadelis](https://faculty.haas.berkeley.edu/stadelis/)</span>
</li>

<li markdown="1">
<span class="publication-title">Crypto Regulation</span>
<span class="authors">with [Peter Zimmerman](https://sites.google.com/view/peter-zimmerman/)</span>
</li>

</ul> 