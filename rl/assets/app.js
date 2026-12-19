/* Reinforcement Learning — application script (adapted from the Energy-Based Models and JEPA script).
   Loads data/outline.txt (all volumes, chapters and entries) and data/entries.json
   (metadata for developed entries), renders content/<ID>.md with KaTeX, and routes on
   the URL hash (#home, #how-to-read, #vol-II, #II-2-2). No build step is needed. */
{
  const main = document.getElementById('main');
  const tip = document.getElementById('tip');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const slug = id => id.replace(/\./g, '-');
  /* Entry bodies are content/<ID>.md; a copy hosted by Jekyll can store them as .txt (set data-content-ext on <html>). */
  const CONTENT_EXT = document.documentElement.dataset.contentExt || 'md';
  const fold = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const store = {
    get(k, d) { try { const v = localStorage.getItem('fec.' + k); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('fec.' + k, v); } catch (e) { /* storage unavailable */ } }
  };

  /* KaTeX: shared macros so every entry uses the notation registry */
  const MACROS = {
    '\\E': '\\mathbb{E}', '\\Prob': '\\mathbb{P}', '\\Q': '\\mathbb{Q}',
    '\\cov': '\\operatorname{cov}', '\\var': '\\operatorname{var}', '\\corr': '\\operatorname{corr}',
    '\\Rf': 'R^{f}', '\\rf': 'r^{f}', '\\one': '\\mathbf{1}', '\\diag': '\\operatorname{diag}',
    '\\NPV': '\\mathrm{NPV}',
    // colour-coded maths that matches the figures: \cblue{x}, \corange{x}, \cteal{x}, \cgold{x}, \cpink{x}
    '\\cblue': '\\textcolor{##257de0}{#1}', '\\corange': '\\textcolor{##f47230}{#1}', '\\cteal': '\\textcolor{##00a887}{#1}',
    '\\cgold': '\\textcolor{##f2a600}{#1}', '\\cpink': '\\textcolor{##ee7fac}{#1}'
  };
  const HUES = { '#257de0': 1, '#f47230': 2, '#00a887': 3, '#f2a600': 4, '#ee7fac': 5 };
  const themeColours = html => html.replace(/color:(#257de0|#f47230|#00a887|#f2a600|#ee7fac)/gi, (_, h) => `color:var(--cs${HUES[h.toLowerCase()]})`);
  window.__mathErrors = [];
  function tex(src, display) {
    const opts = { displayMode: display, throwOnError: true, macros: MACROS, strict: 'ignore', output: 'html' };
    try { return themeColours(katex.renderToString(src, opts)); }
    catch (e) {
      window.__mathErrors.push({ src: src.slice(0, 120), msg: e.message });
      return themeColours(katex.renderToString(src, { ...opts, throwOnError: false }));
    }
  }
  window.CompTex = tex;

  /* ---------- data model ---------- */
  const model = { vols: [], chaps: {}, entries: {}, order: [], bySlug: {}, meta: {} };

  function parseOutline(txt) {
    let vol = null, chap = null;
    for (const raw of txt.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const f = line.split('|');
      if (f[0] === 'V') { vol = { id: f[1], title: f[2], question: f[3] || '', chapters: [] }; model.vols.push(vol); }
      else if (f[0] === 'C') { chap = { id: f[1], title: f[2], vol: vol.id, entries: [] }; vol.chapters.push(chap); model.chaps[chap.id] = chap; }
      else if (f[0] === 'E') {
        const refs = (f[3] || '').split(';').map(s => s.trim()).filter(Boolean);
        const e = { id: f[1], title: f[2], refs, chap: chap.id, vol: vol.id };
        chap.entries.push(e.id); model.entries[e.id] = e; model.order.push(e.id); model.bySlug[slug(e.id)] = e.id;
      }
    }
  }

  function attachMeta(meta) {
    model.meta = meta;
    for (const [id, m] of Object.entries(meta)) {
      const e = model.entries[id];
      if (!e) { console.warn('entries.json lists an id not in the outline:', id); continue; }
      e.meta = m; e.dev = m.status === 'developed';
    }
    for (const e of Object.values(model.entries)) {
      const papers = e.meta?.keyPapers?.map(p => `${p.authors} ${p.year} ${p.title}`).join(' ') || '';
      const ch = model.chaps[e.chap], v = model.vols.find(x => x.id === e.vol);
      e.idx = { id: e.id.toLowerCase(), title: fold(e.title), refs: fold(e.refs.join(' ') + ' ' + papers), ctx: fold(ch.title + ' ' + v.title) };
    }
  }

  const entryLink = (id, opts = {}) => {
    const e = model.entries[id];
    if (!e) return esc(id);
    const label = opts.text ? opts.text : `<span class="eidn">${esc(e.id)}</span>${esc(e.title)}`;
    return `<a class="elink" href="#${slug(id)}" title="${esc(e.id + ' ' + e.title)}">${label}</a>`;
  };

  /* ---------- outline tree ---------- */
  function buildTree() {
    const tree = document.getElementById('tree');
    tree.innerHTML = model.vols.map(v => `
      <details class="vol" data-vol="${esc(v.id)}">
        <summary><span class="vn">${esc(v.id)}</span><span>${esc(v.title)}</span></summary>
        <a class="vlink" href="#vol-${esc(v.id)}">Part overview</a>
        ${v.chapters.map(c => `
          <details class="chap" data-chap="${esc(c.id)}">
            <summary><span class="cn">${esc(c.id)}</span><span>${esc(c.title)}</span></summary>
            <ul>${c.entries.map(id => { const e = model.entries[id]; return `<li><a href="#${slug(id)}" data-id="${esc(id)}" class="${e.dev ? 'dev' : ''}"><i class="dot ${e.dev ? 'dev' : 'plan'}"></i><span>${esc(e.title)}</span></a></li>`; }).join('')}</ul>
          </details>`).join('')}
      </details>`).join('');
  }
  function markTree(id) {
    document.querySelectorAll('#tree a[aria-current]').forEach(a => a.removeAttribute('aria-current'));
    if (!id) return;
    const a = document.querySelector(`#tree a[data-id="${CSS.escape(id)}"]`);
    if (!a) return;
    a.setAttribute('aria-current', 'page');
    let p = a.parentElement;
    while (p && p.id !== 'tree') { if (p.tagName === 'DETAILS') p.open = true; p = p.parentElement; }
    const side = document.getElementById('side');
    const r = a.getBoundingClientRect(), s = side.getBoundingClientRect();
    if (r.top < s.top + 40 || r.bottom > s.bottom - 40) side.scrollTop += r.top - s.top - s.height / 3;
  }

  /* ---------- markdown + math renderer ---------- */
  const THM = { proposition: 'Proposition', lemma: 'Lemma', corollary: 'Corollary', definition: 'Definition' };
  const BOX = { keyresult: ['key', 'Key result'], confusion: ['confusion', 'Common mistake'], practice: ['practice', 'In practice'], datanote: ['datanote', 'Data note'] };

  function parseAttrs(s) {
    const a = {};
    if (!s) return a;
    s = s.trim().replace(/^\{|\}$/g, '');
    const re = /#([\w:-]+)|([\w-]+)=(?:"([^"]*)"|([^\s"]+))/g;
    let m;
    while ((m = re.exec(s))) { if (m[1]) a.id = m[1]; else a[m[2]] = m[3] !== undefined ? m[3] : m[4]; }
    return a;
  }

  function parseBlocks(lines) {
    const out = []; let buf = [];
    const flush = () => { if (buf.length) { out.push({ t: 'md', text: buf.join('\n') }); buf = []; } };
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/^(:{3,})([a-z][\w-]*)\s*(\{.*\})?\s*$/);
      if (!m) { buf.push(lines[i]); continue; }
      flush();
      const fence = m[1].length, body = [];
      let depth = 0;
      for (i++; i < lines.length; i++) {
        const L = lines[i];
        const open = L.match(/^(:{3,})[a-z][\w-]*/), close = L.match(/^(:{3,})\s*$/);
        if (close && close[1].length === fence) { if (depth === 0) break; depth--; }
        else if (open && open[1].length === fence) depth++;
        body.push(L);
      }
      const node = { t: 'dir', name: m[2], attrs: parseAttrs(m[3]), raw: body.join('\n') };
      if (m[2] !== 'derivation') node.children = parseBlocks(body);
      out.push(node);
    }
    flush();
    return out;
  }

  function makeRenderer(src) {
    const labels = {};          // 'eq:x' -> {text, anchor}
    const math = [];            // rendered KaTeX by placeholder index
    let eqN = 0;
    const reLabelled = /\$\$([\s\S]+?)\$\$[ \t]*\{#(eq:[\w-]+)\}/g;
    let m;
    while ((m = reLabelled.exec(src))) { eqN++; labels[m[2]] = { text: `(${eqN})`, anchor: m[2].replace(':', '-'), n: eqN, kind: 'eq' }; }

    const counters = { proposition: 0, lemma: 0, corollary: 0, definition: 0, exercise: 0, figure: 0 };
    function number(nodes) {
      for (const n of nodes) {
        if (n.t !== 'dir') continue;
        if (THM[n.name]) {
          n.n = ++counters[n.name];
          if (n.attrs.id) labels[n.attrs.id] = { text: `${THM[n.name]} ${n.n}`, anchor: n.attrs.id.replace(':', '-'), kind: n.name };
        }
        if (n.name === 'exercise') n.n = ++counters.exercise;
        if (n.name === 'figure') {
          n.n = ++counters.figure;
          if (n.attrs.id) labels[n.attrs.id] = { text: `Figure ${n.n}`, anchor: n.attrs.id.replace(':', '-'), kind: 'figure' };
        }
        if (n.children) number(n.children);
      }
    }

    const ph = i => `MTHPH${i}Z`;
    function protectMath(text) {
      text = text.replace(/\$\$([\s\S]+?)\$\$(?:[ \t]*\{#(eq:[\w-]+)\})?/g, (_, body, lab) => {
        let t = body.trim();
        if (lab && labels[lab]) t += ` \\tag{${labels[lab].n}}`;
        math.push(tex(t, true));
        const id = lab ? ` id="${labels[lab].anchor}"` : '';
        return `\n\n<div class="eq"${id}>${ph(math.length - 1)}</div>\n\n`;
      });
      text = text.replace(/(^|[^\\$])\$(?!\$)((?:\\\$|[^$\n])+?)\$/g, (_, pre, body) => { math.push(tex(body, false)); return pre + ph(math.length - 1); });
      return text;
    }
    function refs(text) {
      text = text.replace(/@((?:eq|prop|lem|cor|def|fig):[\w-]+)/g, (_, key) => {
        const L = labels[key];
        if (!L) { window.__mathErrors.push({ src: key, msg: 'undefined reference' }); return `<span class="xref">??</span>`; }
        return `<a class="xref" tabindex="0" data-target="${L.anchor}" data-kind="${L.kind}">${L.text}</a>`;
      });
      text = text.replace(/\[\[([0IVX]+(?:\.\d+){1,2})(?:\|([^\]]+))?\]\]/g, (_, id, txt) => {
        if (!model.entries[id] && !model.chaps[id]) { window.__mathErrors.push({ src: id, msg: 'unknown entry link' }); return esc(id); }
        if (model.chaps[id]) return `<a class="elink" href="#vol-${model.chaps[id].vol}">${esc(txt || id + ' ' + model.chaps[id].title)}</a>`;
        return entryLink(id, txt ? { text: esc(txt) } : {});
      });
      return text;
    }
    function restore(html) { return html.replace(/MTHPH(\d+)Z/g, (_, i) => math[+i]); }

    function md(text, inline = false) {
      const code = [];
      text = text.replace(/^```[\s\S]*?^```/gm, b => { code.push(b); return `CODEPH${code.length - 1}Z`; });
      text = text.replace(/^(#{2,4})\s+(.*?)\s*\{layer=([ABC])\}\s*$/gm, (_, h, t, L) => `${h} ${t} LAYERMARK${L}Z`);
      text = refs(protectMath(text));
      // colour-coded words that name an element of a figure: [the riskless rate]{.blue}
      text = text.replace(/\[([^\[\]\n]+)\]\{\.(blue|orange|teal|gold|pink)\}/g, (_, t, c) => `<span class="cw cw-${c}">${t}</span>`);
      text = text.replace(/CODEPH(\d+)Z/g, (_, i) => code[+i]);
      let html = inline ? marked.parseInline(text) : marked.parse(text);
      html = html.replace(/<(h[234])>([\s\S]*?)\s*LAYERMARK([ABC])Z<\/h[234]>/g, (_, h, t, L) => `<${h} data-layer="${L}">${t}</${h}>`);
      return restore(html);
    }

    function derivation(node) {
      const lines = node.raw.split('\n');
      const steps = [];
      for (let i = 0; i < lines.length; i++) {
        const L = lines[i];
        if (/^\s*\$\$/.test(L)) {
          let chunk = L;
          while (!/\$\$[ \t]*(\{#eq:[\w-]+\})?\s*$/.test(chunk.replace(/^\s*\$\$/, '')) && i + 1 < lines.length) chunk += '\n' + lines[++i];
          steps.push({ eq: chunk.trim(), why: [] });
        } else if (/^\s*>/.test(L)) {
          if (steps.length && steps[steps.length - 1].eq) steps[steps.length - 1].why.push(L.replace(/^\s*>\s?/, ''));
        } else if (L.trim()) {
          steps.push({ note: L.trim() });
        }
      }
      let k = 0;
      const rows = steps.map(s => {
        if (s.note) return `<div class="step note">${md(s.note)}</div>`;
        k++;
        const eqHtml = md(s.eq).replace('<div class="eq"', '<div class="se"');
        return `<div class="step"><div class="sn">${k}</div>${eqHtml}${s.why.length ? `<div class="sw">${md(s.why.join(' '), true)}</div>` : ''}</div>`;
      }).join('');
      const title = node.attrs.title ? md(node.attrs.title, true) : 'Derivation';
      return `<div class="deriv"><div class="dh"><span>${title}</span><span>${k} steps</span></div>${rows}</div>`;
    }

    function render(nodes) {
      return nodes.map(n => {
        if (n.t === 'md') return md(n.text);
        const a = n.attrs, inner = () => render(n.children || []);
        const anchor = a.id ? ` id="${a.id.replace(':', '-')}"` : '';
        if (n.name === 'summary') return `<div class="summary">${inner()}</div>`;
        if (n.name === 'assumptions') return `<div class="assumptions">${inner()}</div>`;
        if (THM[n.name]) return `<div class="thm ${n.name}"${anchor}><div class="th">${THM[n.name]} ${n.n}${a.title ? `<span class="tt"> (${md(a.title, true)})</span>` : ''}</div><div class="tb">${inner()}</div></div>`;
        if (n.name === 'proof') {
          let h = inner();
          const label = `<span class="ph">${a.title ? esc(a.title) : 'Proof'}.</span> `;
          h = h.replace(/^<p>/, `<p>${label}`);
          if (!h.startsWith('<p>')) h = `<p>${label}</p>` + h;
          const last = h.lastIndexOf('</p>');
          h = last >= 0 ? h.slice(0, last) + '<span class="qed" aria-label="end of proof"></span>' + h.slice(last) : h;
          return `<div class="proof">${h}</div>`;
        }
        if (n.name === 'idea') return `<div class="idea"><span class="ph">${esc(a.title || 'Proof idea')}</span>${inner()}</div>`;
        if (n.name === 'derivation') return derivation(n);
        if (BOX[n.name]) return `<div class="box ${BOX[n.name][0]}"><div class="bt">${esc(a.title || BOX[n.name][1])}</div>${inner()}</div>`;
        if (n.name === 'figure') return `<figure class="sfig"${anchor} data-src="figs/${esc(a.src)}.svg"><div class="sfig-img"></div><figcaption><span class="sfig-n">Figure ${n.n}.</span> ${md(n.raw.trim(), true)}</figcaption></figure>`;
        if (n.name === 'widget') return `<figure class="widget" data-type="${esc(a.type)}"><div class="w-mount"></div>${n.children && n.children.length ? `<figcaption class="w-note">${inner()}</figcaption>` : ''}</figure>`;
        if (n.name === 'validation') return `<div class="validation"><div class="bt">${esc(a.title || 'Replication: data and tests')}</div>${inner()}</div>`;
        if (n.name === 'details') return `<details class="more"><summary>${md(a.title || 'More', true)}</summary><div class="mb">${inner()}</div></details>`;
        if (n.name === 'exercise') {
          const lv = Math.max(1, Math.min(3, +a.level || 1));
          return `<div class="exercise"><div class="xh"><span class="stars" aria-label="difficulty ${lv} of 3">${'★'.repeat(lv)}</span><span>Exercise ${n.n}${a.title ? ': ' + md(a.title, true) : ''}</span></div>${inner()}</div>`;
        }
        if (n.name === 'solution') return `<details><summary>Solution</summary>${inner()}</details>`;
        console.warn('unknown directive', n.name);
        return inner();
      }).join('');
    }

    const nodes = parseBlocks(src.replace(/\r\n?/g, '\n').split('\n'));
    number(nodes);
    return { html: render(nodes), labels };
  }
  window.CompRender = src => makeRenderer(src);

  const SITE = 'Reinforcement Learning';
  /* ---------- views ---------- */
  const scholar = q => `https://scholar.google.com/scholar?q=${encodeURIComponent(q)}`;

  function crumbs(e) {
    const v = model.vols.find(x => x.id === e.vol), c = model.chaps[e.chap];
    return `<div class="crumbs"><a href="#home">Contents</a> › <a href="#vol-${esc(v.id)}">Part ${esc(v.id)}: ${esc(v.title)}</a> › ${esc(c.id)} ${esc(c.title)}</div>`;
  }
  function pager(id) {
    const i = model.order.indexOf(id);
    const p = model.order[i - 1], n = model.order[i + 1];
    const cell = (x, cls, lab) => x ? `<a class="${cls}" href="#${slug(x)}"><span class="pl">${lab} · ${esc(x)}</span><span class="pt">${esc(model.entries[x].title)}</span></a>` : '<span></span>';
    return `<nav class="pager" aria-label="Previous and next entries">${cell(p, 'prev', 'Previous')}${cell(n, 'next', 'Next')}</nav>`;
  }
  function linkList(ids) {
    if (!ids || !ids.length) return '<li>None listed</li>';
    return ids.map(id => { const e = model.entries[id]; return e ? `<li><i class="dot ${e.dev ? 'dev' : 'plan'}"></i> ${entryLink(id)}</li>` : ''; }).join('');
  }
  function papersHtml(list) {
    return `<ul class="papers">${list.map(p => `<li><span class="role">${esc(p.role)}</span><span class="cite">${esc(p.authors)} (${esc(p.year)}). ${/[?!.]$/.test(p.title) ? `<i>${esc(p.title)}</i>` : `<i>${esc(p.title)}</i>.`} ${esc(p.venue)}.</span><span class="pn">${esc(p.note)} <a href="${scholar(p.authors.split(',')[0] + ' ' + p.title)}" target="_blank" rel="noopener">Find it</a></span></li>`).join('')}</ul>`;
  }

  function setPage(html, id) {
    main.innerHTML = html;
    markTree(id);
    window.scrollTo(0, 0);
    document.getElementById('side').classList.remove('open');
    document.getElementById('navtoggle').setAttribute('aria-expanded', 'false');
  }

  async function viewEntry(id) {
    const e = model.entries[id];
    document.title = `${e.id} ${e.title} · ${SITE}`;
    if (!e.dev) return viewStub(e);
    let src;
    try {
      const r = await fetch(`content/${slug(id)}.${CONTENT_EXT}`, { cache: 'no-cache' });
      if (!r.ok) throw new Error(r.status);
      src = await r.text();
    } catch (err) { return setPage(`<div class="err">Could not load <code>content/${esc(slug(id))}.${CONTENT_EXT}</code> (${esc(err.message)}).</div>`, id); }
    const m = e.meta;
    const { html } = makeRenderer(src);
    const ch = model.chaps[e.chap];
    const head = `
      <div class="page">
      ${crumbs(e)}
      <header class="ehead">
        <div class="eid"><span>${esc(e.id)}</span></div>
        <h1 class="title">${esc(e.title)}</h1>
        <p class="question">${esc(m.question)}</p>
        <div class="meta">
          <span><b>Level</b> ${esc(m.level)}</span>
          <span><b>Reading time</b> ${m.readingTime.overview} min overview · ${m.readingTime.full} min full</span>
          <span><b>Builds on</b> ${m.prerequisites.map(p => `<a href="#${slug(p)}">${esc(p)}</a>`).join(', ')}</span>
          <span><b>Version</b> ${esc(m.version)}, reviewed ${esc(m.reviewed)}</span>
        </div>
      </header>
      <div class="controls">
        <div class="seg" role="group" aria-label="Reading depth">
          <button type="button" data-depth="full">Full entry</button>
          <button type="button" data-depth="overview">Overview only</button>
        </div>
      </div>
      <nav class="toc" id="toc" aria-label="Sections of this entry"></nav>
      <article class="article" id="article">
        ${html}
        <section data-layer="A"><h2>Connections</h2>
          <div class="conn">
            <div><h4>Builds on</h4><ul>${linkList(m.prerequisites)}</ul></div>
            <div><h4>Leads to</h4><ul>${linkList(m.leadsTo)}</ul></div>
            <div><h4>Same chapter: ${esc(ch.title)}</h4><ul>${linkList(ch.entries.filter(x => x !== id))}</ul></div>
          </div>
        </section>
        <section data-layer="A"><h2>Key papers</h2>${papersHtml(m.keyPapers)}</section>
      </article>
      ${pager(id)}
      </div>`;
    setPage(head, id);
    finishArticle(e);
  }

  const svgCache = {};
  function finishArticle(e) {
    const art = document.getElementById('article');
    // group each h2 and what follows into a section that carries its layer
    const kids = [...art.childNodes];
    let sec = null;
    for (const k of kids) {
      if (k.nodeType === 1 && k.tagName === 'SECTION') { sec = null; continue; }
      if (k.nodeType === 1 && k.tagName === 'H2') {
        sec = document.createElement('section');
        sec.dataset.layer = k.dataset.layer || 'B';
        art.insertBefore(sec, k);
      }
      if (sec) sec.appendChild(k);
    }
    // number sections and build the contents row
    const toc = document.getElementById('toc');
    const hs = [...art.querySelectorAll('section > h2')];
    hs.forEach((h, i) => {
      h.id = 's' + (i + 1);
      h.insertAdjacentHTML('afterbegin', `<span class="sn">${i + 1}</span>`);
    });
    toc.innerHTML = hs.map((h, i) => `<button type="button" data-goto="s${i + 1}" data-layer="${h.parentElement.dataset.layer}"><span class="n">${i + 1}</span>${esc(h.textContent.replace(/^\d+/, ''))}</button>`).join('');
    toc.addEventListener('click', ev => { const b = ev.target.closest('[data-goto]'); if (b) goTo(b.dataset.goto); });
    // tables scroll inside their own box on phones
    art.querySelectorAll('table').forEach(t => { if (!t.parentElement.classList.contains('tablewrap')) { const w = document.createElement('div'); w.className = 'tablewrap'; t.replaceWith(w); w.appendChild(t); } });
    // static figures: inline the SVG so it follows the page's light or dark theme
    art.querySelectorAll('figure.sfig').forEach(f => {
      const box = f.querySelector('.sfig-img');
      (svgCache[f.dataset.src] ||= fetch(f.dataset.src).then(r => r.ok ? r.text() : Promise.reject(new Error(r.status))))
        .then(t => {
          box.innerHTML = t.replace(/<script[\s\S]*?<\/script>/gi, '');
          const svg = box.querySelector('svg');
          if (svg) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', f.querySelector('figcaption').textContent.trim().slice(0, 300)); }
        })
        .catch(() => { box.textContent = 'This figure could not be loaded.'; box.classList.add('sfig-missing'); });
    });
    // the entry's Python becomes a runnable notebook; other code keeps a copy button
    if (window.CompNotebook && typeof Worker === 'function') art.querySelectorAll('pre > code.language-python').forEach(c => {
      try { CompNotebook.mount(c.parentElement, { id: e.id, slug: slug(e.id), title: e.title, question: e.meta.question }); } catch (err) { console.error(err); }
    });
    // copy buttons on code
    art.querySelectorAll('pre:not(.nb-hl):not(.nb-stream):not(.nb-err)').forEach(pre => {
      const b = document.createElement('button'); b.className = 'copy'; b.type = 'button'; b.textContent = 'Copy';
      b.addEventListener('click', async () => {
        const txt = pre.querySelector('code')?.innerText ?? pre.innerText;
        try { await navigator.clipboard.writeText(txt); b.textContent = 'Copied'; }
        catch (e) { const r = document.createRange(); r.selectNodeContents(pre.querySelector('code') || pre); const s = getSelection(); s.removeAllRanges(); s.addRange(r); b.textContent = 'Selected: press Ctrl+C'; }
        setTimeout(() => { b.textContent = 'Copy'; }, 1800);
      });
      pre.appendChild(b);
    });
    // reading depth
    const seg = main.querySelector('.seg');
    const apply = d => {
      store.set('depth', d);
      seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.depth === d)));
      art.querySelectorAll('section').forEach(s => { s.hidden = d === 'overview' && s.dataset.layer !== 'A'; });
      toc.querySelectorAll('button').forEach(b => { b.hidden = d === 'overview' && b.dataset.layer !== 'A'; });
    };
    seg.addEventListener('click', ev => { const b = ev.target.closest('button'); if (b) apply(b.dataset.depth); });
    apply(store.get('depth', 'full'));
    // figures
    art.querySelectorAll('figure.widget').forEach(f => {
      const mount = f.querySelector('.w-mount'), fn = window.CompWidgets && window.CompWidgets[f.dataset.type];
      if (fn) { try { fn(mount); } catch (err) { console.error(err); mount.textContent = 'This figure could not be drawn.'; } }
      else mount.textContent = `Unknown figure type: ${f.dataset.type}`;
    });
  }

  function goTo(anchor) {
    const el = document.getElementById(anchor);
    if (!el) return;
    const sec = el.closest('section');
    if (sec && sec.hidden) main.querySelector('.seg [data-depth=full]')?.click();
    el.scrollIntoView({ behavior: 'smooth', block: anchor.startsWith('s') ? 'start' : 'center' });
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  }

  function viewStub(e) {
    const ch = model.chaps[e.chap];
    const refs = e.refs.length
      ? `<ul class="papers">${e.refs.map(r => `<li><span class="role">Key reference</span><span class="cite">${esc(r)}</span><span class="pn"><a href="${scholar(r + ' ' + e.title)}" target="_blank" rel="noopener">Find it</a></span></li>`).join('')}</ul>`
      : '<p>No references have been chosen yet.</p>';
    setPage(`
      <div class="page">
      ${crumbs(e)}
      <header class="ehead">
        <div class="eid"><span>${esc(e.id)}</span><span class="badge">Planned</span></div>
        <h1 class="title">${esc(e.title)}</h1>
        <div class="meta"><span><b>Chapter</b> ${esc(ch.id)} ${esc(ch.title)}</span></div>
      </header>
      <article class="article">
        <p>This entry has not been written yet. Its key references are listed below.</p>
        <h2>Key references</h2>${refs}
        <h2>Same chapter</h2><ul class="conn" style="display:block;list-style:none;padding:0">${linkList(ch.entries.filter(x => x !== e.id))}</ul>
      </article>
      ${pager(e.id)}
      </div>`, e.id);
  }

  function viewVolume(vid, chap) {
    const v = model.vols.find(x => x.id === vid);
    if (!v) return viewHome();
    document.title = `Part ${v.id}: ${v.title} · ${SITE}`;
    const n = v.chapters.reduce((s, c) => s + c.entries.length, 0);
    const d = v.chapters.reduce((s, c) => s + c.entries.filter(id => model.entries[id].dev).length, 0);
    setPage(`
      <div class="page">
      <div class="crumbs"><a href="#home">Contents</a> › Part ${esc(v.id)}</div>
      <header class="ehead"><div class="eid">Part ${esc(v.id)}</div><h1 class="title">${esc(v.title)}</h1><p class="question">${esc(v.question)}</p>
      <div class="meta"><span><b>${v.chapters.length}</b> chapters</span><span><b>${n}</b> entries</span>${d < n ? `<span><b>${d}</b> developed</span>` : ''}</div></header>
      ${v.chapters.map(c => `
        <section class="vchap" id="ch-${slug(c.id)}"><h2>${esc(c.id)} ${esc(c.title)}</h2>
          <ul class="vollist">${c.entries.map(id => { const e = model.entries[id]; return `<li class="${e.dev ? 'dev' : ''}"><span class="vid">${esc(id)}</span><a href="#${slug(id)}">${esc(e.title)}</a>${e.refs.length ? `<span class="vr">${esc(e.refs.join('; '))}</span>` : ''}</li>`; }).join('')}</ul>
        </section>`).join('')}
      </div>`, null);
    const det = document.querySelector(`#tree details[data-vol="${CSS.escape(vid)}"]`);
    if (det) det.open = true;
    if (chap) { const sec = document.getElementById(`ch-${slug(chap)}`); if (sec) sec.scrollIntoView({ block: 'start' }); }
  }

  
  const partLabel = id => `Part ${id}`;

  function allPapers() {
    const seen = new Map();
    for (const id of model.order) {
      const e = model.entries[id];
      for (const p of (e.meta?.keyPapers || [])) {
        const k = `${p.authors}|${p.year}|${p.title}`.toLowerCase().replace(/[^a-z0-9|]/g, '');
        if (!seen.has(k)) seen.set(k, { p, ids: [] });
        const rec = seen.get(k);
        if (!rec.ids.includes(id)) rec.ids.push(id);
      }
    }
    return [...seen.values()];
  }

  function viewHome() {
    document.title = SITE;
    const total = model.order.length;
    const chapters = Object.keys(model.chaps).length;
    const nPapers = allPapers().length;
    const layers = [['Foundations', ['I', 'II', 'III']], ['Approximation, policies and models', ['IV', 'V', 'VI']],
      ['Learning agents in games and markets', ['VII', 'VIII']], ['Economics and the frontier', ['IX', 'X']]];
    const placed = new Set(layers.flatMap(l => l[1]));
    const rest = model.vols.filter(v => !placed.has(v.id)).map(v => v.id);
    if (rest.length) layers.push(['Further parts', rest]);
    const vrow = v => {
      const n = v.chapters.reduce((s, c) => s + c.entries.length, 0);
      return `
        <section class="toc-v">
          <div class="toc-head">
            <a class="toc-title" href="#vol-${esc(v.id)}"><span class="toc-num">${partLabel(esc(v.id))}</span>${esc(v.title)}</a>
            <p class="toc-q">${esc(v.question)}</p>
            <span class="toc-meta">${v.chapters.length} chapter${v.chapters.length > 1 ? 's' : ''} · ${n} entries</span>
          </div>
          <ol class="toc-ch">${v.chapters.map(c => `<li><a href="#vol-${esc(v.id)}:${esc(c.id)}"><span class="cid">${esc(c.id)}</span><span class="ct">${esc(c.title)}</span><span class="cn">${c.entries.length}</span></a></li>`).join('')}</ol>
        </section>`;
    };
    const map = layers.map(([name, ids]) => {
      const vs = ids.map(id => model.vols.find(v => v.id === id)).filter(Boolean);
      return vs.length ? `<div class="toc-layer">${esc(name)}</div>${vs.map(vrow).join('')}` : '';
    }).join('');
    const chain = ['I.1.1', 'I.3.2', 'II.1.2', 'III.2.2', 'IV.2.2', 'V.1.1', 'VII.2.1', 'VIII.1.1'].filter(id => model.entries[id]?.dev).map(id => {
      const e = model.entries[id];
      return `<li><span class="cid">${esc(id)}</span><div><a href="#${slug(id)}">${esc(e.title)}</a></div><p>${esc(e.meta.question)}</p></li>`;
    }).join('');
    setPage(`
      <div class="page">
      <div class="hero">
        <h1>Reinforcement Learning</h1>
        <p class="lede">How an agent can learn to act well by trial and error, from the rewards its actions bring rather than from examples of correct behaviour. Economists know the problem as dynamic programming; reinforcement learning solves it when the model is unknown and the state space is too large to enumerate. The material starts from bandits and the Bellman equation, builds up to deep and multi-agent reinforcement learning, and then turns to what the methods have done in economics and finance: pricing algorithms that learn to collude, AI traders that change how much prices reveal, market making, execution and hedging, households that learn from experience, and economic models solved and policies designed by learning agents.</p>
        <div class="stats"><span><b>${model.vols.length}</b>parts</span><span><b>${chapters}</b>chapters</span><span><b>${total}</b>entries</span><span><b>${nPapers}</b><a href="#reading-list" style="color:inherit">papers</a></span></div>
      </div>
      <nav class="contents" aria-label="Contents">${map}</nav>
      <div class="cols">
        <section>
          <h2 class="sec-h">Where to start</h2>
          <p style="margin-top:0">Eight entries that carry the argument from the Bellman equation to learning agents in markets, in order.</p>
          <ol class="chain">${chain}</ol>
        </section>
        <section>
          <h2 class="sec-h">Reading an entry</h2>
          <p style="margin-top:0">Each entry opens with a short overview. The full entry adds the model, the evidence, open questions and figures, some of which you can change with sliders. The papers at the end are tagged by what they contribute.</p>
          <h3 style="font:600 17px var(--sans);margin:18px 0 6px">Shorter routes</h3>
          <div class="tablewrap"><table class="tracks article-like">
            <thead><tr><th>Track</th><th>Path</th></tr></thead>
            <tbody>
              <tr><td>Reinforcement learning in one sitting</td><td>I.1.1, I.2.1, I.3.2, II.1.2, III.2.2</td></tr>
              <tr><td>Bandits and experimentation</td><td>I.2, IX.3.6</td></tr>
              <tr><td>Deep reinforcement learning</td><td>IV.2, V</td></tr>
              <tr><td>Algorithmic collusion and AI trading</td><td>VII.2, VIII.1</td></tr>
              <tr><td>Finance applications</td><td>VIII</td></tr>
              <tr><td>Economics applications</td><td>II.2, IX</td></tr>
              <tr><td>For economists who know dynamic programming</td><td>I.3.3, II.2.2, IV.1.3, V.2.2, IX.2.1</td></tr>
            </tbody></table></div>
          <p style="font:400 14px/1.5 var(--sans);color:var(--ink2)">All cited papers are in the <a href="#reading-list">reading list</a>, and the notation is in <a href="#how-to-read">How to read</a>.</p>
        </section>
      </div>
      </div>`, null);
  }

  function viewAbout() {
    document.title = 'How to read · ' + SITE;
    const reg = [
      ['s,\\ a,\\ r', 'State, action and reward'],
      ['\\pi(a \\mid s)', 'Policy: the probability of choosing action a in state s'],
      ['P(s\' \\mid s, a)', 'Transition probability from state s to state s\' after action a'],
      ['\\gamma', 'Discount factor, between 0 and 1'],
      ['G_t', 'Return: the discounted sum of rewards from period t on'],
      ['V^\\pi(s),\\ Q^\\pi(s,a)', 'State value and action value of policy π'],
      ['V^*,\\ Q^*', 'Optimal state and action values'],
      ['\\delta_t', 'Temporal-difference error'],
      ['\\alpha', 'Step size (learning rate)'],
      ['\\varepsilon', 'Exploration probability of an ε-greedy policy'],
      ['\\tau', 'Temperature of a softmax (logit) policy'],
      ['\\theta', 'Parameters of a value function or a policy'],
      ['\\lambda', 'Trace-decay parameter of TD(λ) and eligibility traces'],
      ['\\rho_t', 'Importance-sampling ratio of the target to the behaviour policy'],
      ['\\mathrm{Regret}_T', 'Reward lost relative to the best action or policy over T periods']
    ];
    setPage(`
      <div class="page"><div class="prose article">
        <div class="crumbs"><a href="#home">Contents</a> › How to read</div>
        <h1 class="title">How to read</h1>
        <p>The material is organized in ten parts. Part I sets out the problem: learning from interaction, multi-armed bandits and the economics of experimentation, and finite Markov decision processes with their Bellman equations. Part II solves a known model by dynamic programming and connects it to the recursive methods of economics, including optimal stopping. Part III learns from experience, with Monte Carlo methods, temporal-difference learning and Q-learning, multi-step methods and planning with a learned model. Part IV adds function approximation, from linear methods to deep Q-networks and distributional reinforcement learning, and Part V covers policy optimization: policy gradients, actor–critic methods, trust regions and the entropy-regularized formulation that links reinforcement learning to the logit model. Part VI turns to learned models, learning from logged data, risk, robustness and exploration. Part VII covers learning in games and the literature on pricing algorithms that learn to collude. Part VIII covers financial markets: AI-powered trading, market making, execution, portfolio choice, hedging and financial intermediaries. Part IX covers economics: reinforcement learning as a description of behaviour, adaptive learning in macroeconomics, inverse reinforcement learning and structural estimation, solving models with deep reinforcement learning, and policy design. Part X covers reinforcement learning from human feedback, reasoning, language-model agents and the open problems. Every entry has worked simulations, the code that produced them and the papers to read, and the entries can be read in order or through the links between them.</p>
        <h2>Papers</h2>
        <p>Each entry ends with its key papers, tagged by what they contribute: <i>Original</i> for the paper that introduced the idea, <i>Foundations</i> for older work it builds on, <i>Evidence</i> for empirical work, <i>Extension</i> for later theory or methods, <i>Survey</i> for overviews and <i>Perspective</i> for essays and position papers. Machine learning papers are cited in the conference or journal where they appeared, and preprints by their latest arXiv version. The <a href="#reading-list">reading list</a> collects them all.</p>
        <h2>Figures and colours</h2>
        <p>Figures are numbered within each entry. A coloured word in the text or a caption names the line or area of the same colour in the figure. Most figures are computed: the small experiments behind them (bandit algorithms, value iteration on a job-search model, Q-learning in gridworlds, Q-learning duopolies and Q-learning traders in a Kyle market) are run in Python, and the code in each entry reproduces the numbers quoted in its text.</p>
        <h2>Dates</h2>
        <p>The literature is covered to December 2026. Results quoted from papers are those reported by their authors, on the benchmarks they chose; where a result has been disputed, the entry says so.</p>
        <h2>Notation</h2>
        <p>These symbols mean the same thing in every entry; others are defined where they first appear.</p>
        <div class="tablewrap"><table><thead><tr><th>Symbol</th><th>Meaning</th></tr></thead><tbody>
          ${reg.map(([s, d]) => `<tr><td>${tex(s, false)}</td><td>${esc(d)}</td></tr>`).join('')}
        </tbody></table></div>
      </div></div>`, null);
  }

  function viewPapers(mode) {
    document.title = 'Reading list · ' + SITE;
    mode = mode === 'year' ? 'year' : 'part';
    const recs = allPapers();
    const firstPart = r => model.entries[r.ids[0]].vol;
    const li = r => {
      const p = r.p, t = /[?!.]$/.test(p.title) ? `<i>${esc(p.title)}</i>` : `<i>${esc(p.title)}</i>.`;
      const cited = r.ids.map(id => `<a href="#${slug(id)}">${esc(id)}</a>`).join(', ');
      return `<li><span class="role">${esc(p.role)}</span><span class="cite">${esc(p.authors)} (${esc(p.year)}). ${t} ${esc(p.venue)}.</span><span class="pn">${esc(p.note)} · discussed in ${cited}</span></li>`;
    };
    const byYear = (a, b) => (a.p.year - b.p.year) || a.p.authors.localeCompare(b.p.authors);
    let body;
    if (mode === 'part') {
      body = model.vols.map(v => {
        const rs = recs.filter(r => firstPart(r) === v.id).sort(byYear);
        return rs.length ? `<h2>${partLabel(esc(v.id))}. ${esc(v.title)}</h2><ul class="papers">${rs.map(li).join('')}</ul>` : '';
      }).join('');
    } else {
      const decades = [...new Set(recs.map(r => r.p.year < 2000 ? 'Before 2000' : r.p.year < 2020 ? '2000–2019' : String(r.p.year)))];
      const key = r => r.p.year < 2000 ? 'Before 2000' : r.p.year < 2020 ? '2000–2019' : String(r.p.year);
      const order = ['Before 2000', '2000–2019', ...decades.filter(d => /^\d{4}$/.test(d)).sort()];
      body = order.filter(d => decades.includes(d)).map(d => `<h2>${esc(d)}</h2><ul class="papers">${recs.filter(r => key(r) === d).sort(byYear).map(li).join('')}</ul>`).join('');
    }
    setPage(`
      <div class="page"><div class="prose article">
        <div class="crumbs"><a href="#home">Contents</a> › Reading list</div>
        <h1 class="title">Reading list</h1>
        <p>All ${recs.length} papers, reports and laws cited here, ${mode === 'part' ? 'grouped by the part that first discusses them' : 'grouped by year of the cited version'}. Show them <a href="#reading-list${mode === 'part' ? ':year' : ''}">${mode === 'part' ? 'by year' : 'by part'}</a> instead.</p>
        ${body}
      </div></div>`, null);
  }


  /* ---------- tooltips and cross-references ---------- */
  function showTip(html, x, y, cls = '') {
    tip.innerHTML = html; tip.className = 'tip ' + cls; tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let left = Math.min(Math.max(8, x - w / 2), innerWidth - w - 8);
    let top = y + h > innerHeight - 8 ? y - h - 30 : y;
    tip.style.left = left + 'px'; tip.style.top = Math.max(8, top) + 'px';
  }
  function hideTip() { tip.hidden = true; }
  window.CompTip = { show: showTip, hide: hideTip };

  main.addEventListener('click', ev => {
    const x = ev.target.closest('.xref[data-target]');
    if (x) { ev.preventDefault(); hideTip(); goTo(x.dataset.target); }
  });
  main.addEventListener('keydown', ev => {
    const x = ev.target.closest('.xref[data-target]');
    if (x && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); goTo(x.dataset.target); }
  });
  main.addEventListener('mouseover', ev => {
    const x = ev.target.closest('.xref[data-target]');
    if (!x) return;
    const t = document.getElementById(x.dataset.target);
    if (!t) return;
    const r = x.getBoundingClientRect();
    let html;
    if (x.dataset.kind === 'eq') html = (t.querySelector('.katex-display') || t).outerHTML;
    else if (x.dataset.kind === 'figure') html = `<div class="sfig-tip">${t.querySelector('.sfig-img')?.innerHTML || ''}</div>`;
    else html = t.querySelector('.th')?.outerHTML + (t.querySelector('.tb')?.innerHTML || '');
    showTip(html, r.left + r.width / 2, r.bottom + 8, 'eqtip');
  });
  main.addEventListener('mouseout', ev => { if (ev.target.closest('.xref')) hideTip(); });

  /* ---------- search ---------- */
  const q = document.getElementById('q'), results = document.getElementById('results');
  let hits = [], sel = -1;
  function search(text) {
    const terms = fold(text).split(/\s+/).filter(Boolean);
    if (!terms.length) return [];
    const out = [];
    for (const id of model.order) {
      const e = model.entries[id], x = e.idx;
      let s = 0;
      if (x.id === terms.join(' ')) s += 100; else if (x.id.startsWith(terms[0])) s += 40;
      let all = true;
      for (const t of terms) {
        if (x.title.split(/[^a-z0-9]+/).some(w => w.startsWith(t))) s += 10;
        else if (x.title.includes(t)) s += 6;
        else if (x.refs.includes(t)) s += 5;
        else if (x.ctx.includes(t)) s += 2;
        else if (x.id.includes(t)) s += 3;
        else { all = false; break; }
      }
      if (all && s > 0) out.push({ id, s: s + (e.dev ? 1 : 0) });
    }
    return out.sort((a, b) => b.s - a.s).slice(0, 12).map(h => h.id);
  }
  function drawResults() {
    if (!q.value.trim()) { results.hidden = true; return; }
    results.hidden = false;
    results.innerHTML = hits.length ? hits.map((id, i) => {
      const e = model.entries[id];
      return `<li role="option" id="r${i}" data-id="${esc(id)}" aria-selected="${i === sel}"><span class="rid">${esc(id)}</span>${esc(e.title)}<span class="rmeta">${esc(model.chaps[e.chap].title)}${e.refs.length ? ' · ' + esc(e.refs.slice(0, 2).join('; ')) : ''}</span></li>`;
    }).join('') : '<li class="none">No entries match. Try an author, a model or a volume number such as IV.1.</li>';
    q.setAttribute('aria-activedescendant', sel >= 0 ? 'r' + sel : '');
  }
  q.addEventListener('input', () => { hits = search(q.value); sel = hits.length ? 0 : -1; drawResults(); });
  q.addEventListener('keydown', ev => {
    if (ev.key === 'ArrowDown') { ev.preventDefault(); sel = Math.min(hits.length - 1, sel + 1); drawResults(); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); sel = Math.max(0, sel - 1); drawResults(); }
    else if (ev.key === 'Enter' && sel >= 0) { location.hash = slug(hits[sel]); q.value = ''; results.hidden = true; q.blur(); }
    else if (ev.key === 'Escape') { q.value = ''; results.hidden = true; q.blur(); }
  });
  results.addEventListener('mousedown', ev => { const li = ev.target.closest('li[data-id]'); if (li) { ev.preventDefault(); location.hash = slug(li.dataset.id); q.value = ''; results.hidden = true; q.blur(); } });
  q.addEventListener('blur', () => setTimeout(() => { results.hidden = true; }, 120));
  document.addEventListener('keydown', ev => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '');
    if ((ev.key === '/' && !typing) || ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k')) { ev.preventDefault(); q.focus(); q.select(); }
  });

  /* ---------- navigation chrome ---------- */
  const navtoggle = document.getElementById('navtoggle'), side = document.getElementById('side');
  navtoggle.addEventListener('click', () => { const o = side.classList.toggle('open'); navtoggle.setAttribute('aria-expanded', String(o)); });

  function route() {
    hideTip();
    const h = decodeURIComponent(location.hash.slice(1));
    if (!h || h === 'home') return viewHome();
    if (h === 'how-to-read') return viewAbout();
    if (h === 'reading-list' || h === 'reading-list:year') return viewPapers(h.endsWith(':year') ? 'year' : 'part');
    if (h.startsWith('vol-')) { const [vid, chap] = h.slice(4).split(':'); return viewVolume(vid, chap); }
    const id = model.bySlug[h];
    if (id) return viewEntry(id);
    return viewHome();
  }

  async function boot() {
    try {
      const [o, j] = await Promise.all([
        fetch('data/outline.txt', { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error('outline ' + r.status); return r.text(); }),
        fetch('data/entries.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error('entries ' + r.status); return r.json(); })
      ]);
      parseOutline(o); attachMeta(j);
    } catch (err) {
      main.innerHTML = `<div class="err"><p><b>The page could not load its data.</b> ${esc(err.message)}</p><p>If you opened <code>index.html</code> directly from disk, serve the folder instead, for example with <code>python3 -m http.server</code>, because browsers block file reads from <code>file://</code> pages.</p></div>`;
      return;
    }
    buildTree();
    if (model.order.every(id => model.entries[id].dev)) document.body.classList.add('complete');
    if (/\.github\.io$/.test(location.hostname)) document.querySelectorAll('.homelink').forEach(a => { a.hidden = false; });
    window.addEventListener('hashchange', route);
    route();
    window.__ready = true;
  }
  boot();
}
