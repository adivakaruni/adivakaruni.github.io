/* Notebooks: each entry's Python block becomes a set of editable cells that run in the browser
   (Pyodide in a worker, see pyworker.js). Cells share one namespace per entry, as in Jupyter. */
(() => {
  'use strict';
  const WORKER_URL = 'assets/pyworker.js';
  const LH = 20; // line height of the editor, in px (must match style.css)

  /* ---------- syntax colouring ---------- */
  const KW = new Set('False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield'.split(' '));
  const BI = new Set('abs all any bool dict enumerate filter float int isinstance len list map max min next pow print range repr reversed round set sorted str sum super tuple type zip'.split(' '));
  const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const TOK = /(#[^\n]*)|((?:[rRbBfFuU]{1,2})?(?:"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?))|(\b\d[\d_]*\.?[\d_]*(?:[eE][+-]?\d+)?j?|\B\.\d+(?:[eE][+-]?\d+)?)|(@[A-Za-z_][\w.]*)|([A-Za-z_]\w*)/g;
  function highlight(code) {
    let out = '', last = 0, prev = '';
    code.replace(TOK, (m, com, str, num, dec, id, off) => {
      out += esc(code.slice(last, off)); last = off + m.length;
      let c = '';
      if (com) c = 'c'; else if (str) c = 's'; else if (num) c = 'n'; else if (dec) c = 'k';
      else if (KW.has(id)) c = 'k'; else if (prev === 'def' || prev === 'class') c = 'f'; else if (BI.has(id)) c = 'b';
      prev = id || '';
      out += c ? `<span class="tk-${c}">${esc(m)}</span>` : esc(m);
      return m;
    });
    return out + esc(code.slice(last));
  }

  /* ---------- split a block into cells ---------- */
  // Top-level statements, found by tracking brackets, strings and continuation lines.
  function statements(code) {
    const lines = code.replace(/\s+$/, '').split('\n');
    const out = []; let depth = 0, tq = null, cont = false, pendingComment = -1, blankBefore = false, inDeco = false;
    lines.forEach((l, i) => {
      const atTop = depth === 0 && !tq && !cont;
      if (atTop && l.trim() === '') { blankBefore = true; pendingComment = -1; }
      else if (atTop && /^#/.test(l)) { if (pendingComment < 0) pendingComment = i; }
      else if (atTop && /^\S/.test(l) && !/^(else|elif|except|finally)\b/.test(l)) {
        if (!inDeco) out.push({ start: pendingComment >= 0 ? pendingComment : i, blank: blankBefore });
        inDeco = /^@/.test(l);
        pendingComment = -1; blankBefore = false;
      } else pendingComment = -1;
      // scan the line for brackets and strings
      let j = 0;
      while (j < l.length) {
        if (tq) { const k = l.indexOf(tq, j); if (k < 0) { j = l.length; break; } j = k + 3; tq = null; continue; }
        const ch = l[j];
        if (ch === '#') break;
        if (l.startsWith('"""', j) || l.startsWith("'''", j)) { tq = l.substr(j, 3); j += 3; continue; }
        if (ch === '"' || ch === "'") { j++; while (j < l.length && l[j] !== ch) j += l[j] === '\\' ? 2 : 1; j++; continue; }
        if ('([{'.includes(ch)) depth++; else if (')]}'.includes(ch)) depth = Math.max(0, depth - 1);
        j++;
      }
      cont = !tq && /\\$/.test(l);
    });
    if (!out.length) return [{ lines, kind: 'S', print: false, blank: false }];
    out[0].start = 0;
    const res = out.map((s, k) => {
      const ls = lines.slice(s.start, k + 1 < out.length ? out[k + 1].start : lines.length);
      while (ls.length > 1 && ls[ls.length - 1].trim() === '') ls.pop();
      return { lines: ls, blank: s.blank };
    });
    // a comment right after a print that shows its expected output belongs with that print
    const isPrint = ls => ls.some(x => /^\s*print\(|^[^#]*[^\w.]print\(/.test(x));
    for (let k = 1; k < res.length; k++) {
      const prev = res[k - 1], ls = res[k].lines;
      if (res[k].blank || !isPrint(prev.lines)) continue;
      let c = 0; while (c < ls.length - 1 && /^#/.test(ls[c])) c++;
      if (!c) continue;
      const body = ls[0].replace(/^#\s*/, ''), word = (body.match(/^[A-Za-z_]\w{2,}/) || [''])[0];
      if (/^([-\d\[({.'"]|True|False|nan)/.test(body) || (word && prev.lines.join('\n').includes(word))) { prev.lines.push(...ls.splice(0, c)); }
    }
    return res.map(r => {
      const first = r.lines.find(x => x.trim() && !/^\s*#/.test(x)) || '';
      return { lines: r.lines, kind: /^(@|def |class |async def )/.test(first) ? 'D' : 'S', print: isPrint(r.lines), blank: r.blank };
    });
  }
  // Cells: setup and functions together, then each computation with the output it prints.
  function splitCells(code) {
    const st = statements(code);
    const segs = [];
    st.forEach((s, i) => {
      const prev = st[i - 1], seg = segs[segs.length - 1];
      const brk = !seg || s.kind !== prev.kind || (s.kind === 'S' && prev.print && !s.print) || (s.kind === 'S' && s.blank);
      if (brk) segs.push({ kind: s.kind, lines: s.lines.slice(), print: s.print });
      else { seg.lines.push(...s.lines); seg.print = seg.print || s.print; }
    });
    const n = seg => seg.lines.filter(l => l.trim()).length;
    // short setup without output joins what follows it
    for (let i = 0; i < segs.length - 1; i++) {
      const a = segs[i], b = segs[i + 1];
      if (a.kind === 'S' && !a.print && (n(a) <= 3 || (b.kind === 'D' && n(a) <= 8))) {
        b.lines = a.lines.concat(b.lines); b.print = b.print || a.print; segs.splice(i, 1); i = Math.max(-1, i - 2);
      }
    }
    // neighbouring functions stay together; a one- or two-line demo stays with its functions
    for (let i = 0; i < segs.length - 1; i++) {
      const a = segs[i], b = segs[i + 1];
      if (a.kind === 'D' && b.kind === 'D' && n(a) + n(b) <= 40) { a.lines.push(...b.lines); segs.splice(i + 1, 1); i--; }
      else if (a.kind === 'D' && b.kind === 'S' && n(b) <= 2) { a.lines.push(...b.lines); a.print = true; a.kind = 'S'; segs.splice(i + 1, 1); i--; }
    }
    const cells = segs.map(s => s.lines.join('\n').replace(/^\n+|\s+$/g, '')).filter(Boolean);
    return cells.length ? cells : [code];
  }

  /* ---------- the Python runner (one worker for the page) ---------- */
  const R = {
    worker: null, epoch: 0, seq: 0, pend: new Map(), warm: false,
    w() {
      if (!this.worker) {
        this.worker = new Worker(WORKER_URL);
        this.worker.onmessage = e => this.msg(e.data);
        this.worker.onerror = e => { e.preventDefault?.(); this.fail('Python could not start in this browser.'); };
      }
      return this.worker;
    },
    msg(d) {
      const p = this.pend.get(d.id); if (!p) return;
      if (d.type === 'stream') p.stream(d.name, d.text);
      else if (d.type === 'status') p.status(d.text);
      else if (d.type === 'done') { this.pend.delete(d.id); if (d.ok || !/could not start/.test(d.error || '')) this.warm = true; p.resolve(d); }
    },
    fail(text) { for (const p of this.pend.values()) p.resolve({ ok: false, error: text }); this.pend.clear(); if (this.worker) this.worker.terminate(); this.worker = null; },
    run(ns, code, cell, stream, status) {
      return new Promise(resolve => {
        const id = ++this.seq; this.pend.set(id, { stream, status, resolve });
        try { this.w().postMessage({ type: 'run', id, ns, code, cell }); }
        catch (e) { this.pend.delete(id); resolve({ ok: false, error: 'Python could not start in this browser: ' + e.message }); }
      });
    },
    stop() { if (this.worker) this.worker.terminate(); this.worker = null; this.warm = false; this.epoch++; for (const p of this.pend.values()) p.resolve({ ok: false, stopped: true }); this.pend.clear(); },
    reset(ns) { if (this.worker) this.worker.postMessage({ type: 'reset', ns }); }
  };

  let runtimes = null;
  const loadRuntimes = () => runtimes || (runtimes = fetch('data/runtimes.json').then(r => r.ok ? r.json() : {}).catch(() => ({})));
  const canDownload = (() => { try { return window.top === window.self; } catch (e) { return false; } })();
  const colabBase = document.documentElement.dataset.colab || '';
  let instances = 0;

  /* ---------- one notebook ---------- */
  function mount(pre, opt) {
    const src = (pre.querySelector('code') || pre).textContent.replace(/\n+$/, '');
    const orig = splitCells(src);
    const ns = `${opt.id}#${++instances}`;
    const usesJax = /^\s*(import jax|from jax\b)/m.test(src);
    const st = { ran: orig.map(() => false), epoch: R.epoch, count: 0, busy: false };

    const nb = document.createElement('div');
    nb.className = 'nb';
    nb.innerHTML = `
      <div class="nb-bar">
        <div class="nb-title"><b>Notebook</b><span>Python, running in your browser</span></div>
        <div class="nb-btns">
          <button type="button" class="nb-btn nb-primary" data-act="all">Run all</button>
          <button type="button" class="nb-btn" data-act="stop" hidden>Stop</button>
          <button type="button" class="nb-btn" data-act="restart" title="Clear outputs and variables">Restart</button>
          <button type="button" class="nb-btn" data-act="revert" hidden title="Undo your edits to the code">Reset code</button>
          <button type="button" class="nb-btn" data-act="copy">Copy</button>
          ${canDownload ? '<button type="button" class="nb-btn" data-act="ipynb">Download .ipynb</button>' : ''}
          ${colabBase ? `<a class="nb-btn" href="${colabBase}${opt.slug}.ipynb" target="_blank" rel="noopener">Open in Colab</a>` : ''}
        </div>
      </div>
      <p class="nb-note" hidden></p>
      <div class="nb-cells"></div>
      <div class="nb-status" aria-live="polite"></div>`;
    const $ = s => nb.querySelector(s);
    const status = $('.nb-status'), note = $('.nb-note');
    const setStatus = t => { status.textContent = t; };

    const cells = orig.map((code, i) => {
      const el = document.createElement('div');
      el.className = 'nb-cell';
      el.innerHTML = `
        <div class="nb-gut"><button type="button" class="nb-run" aria-label="Run cell ${i + 1}" title="Run (Shift+Enter)"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 2.5v11l9-5.5z" fill="currentColor"/></svg></button><span class="nb-n">[ ]</span></div>
        <div class="nb-main">
          <div class="nb-ed"><pre class="nb-hl" aria-hidden="true"></pre><textarea class="nb-ta" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" wrap="off" aria-label="Python code, cell ${i + 1} of ${orig.length}"></textarea></div>
          <div class="nb-out" hidden></div>
        </div>`;
      $('.nb-cells').appendChild(el);
      const c = { el, ta: el.querySelector('.nb-ta'), hl: el.querySelector('.nb-hl'), out: el.querySelector('.nb-out'), n: el.querySelector('.nb-n'), run: el.querySelector('.nb-run') };
      c.ta.value = code;
      c.ta.addEventListener('input', () => { paint(c); dirty(); });
      c.ta.addEventListener('scroll', () => { c.hl.scrollLeft = c.ta.scrollLeft; c.hl.scrollTop = c.ta.scrollTop; });
      c.ta.addEventListener('keydown', ev => keys(ev, c, i));
      c.run.addEventListener('click', () => runTo(i));
      return c;
    });

    function paint(c) {
      c.hl.innerHTML = highlight(c.ta.value) + '\n';
      const lines = c.ta.value.split('\n').length;
      const lh = parseFloat(getComputedStyle(c.ta).lineHeight) || LH;
      const h = Math.ceil(lines * lh + 24);
      c.ta.style.height = h + 'px';
      const sb = c.ta.offsetHeight - c.ta.clientHeight;
      if (sb > 0) c.ta.style.height = (h + sb) + 'px';
      c.hl.style.height = c.ta.style.height;
    }
    const dirty = () => { $('[data-act=revert]').hidden = cells.every((c, i) => c.ta.value === orig[i]); };

    // Editing keys: indentation, run shortcuts, Escape to leave the editor.
    function keys(ev, c, i) {
      const ta = c.ta;
      if (ev.key === 'Enter' && (ev.shiftKey || ev.ctrlKey || ev.metaKey)) {
        ev.preventDefault(); runTo(i).then(() => { if (ev.shiftKey && cells[i + 1]) cells[i + 1].ta.focus(); });
        return;
      }
      if (ev.key === 'Escape') { ta.blur(); return; }
      const ins = t => { if (!document.execCommand('insertText', false, t)) ta.setRangeText(t, ta.selectionStart, ta.selectionEnd, 'end'); };
      if (ev.key === 'Tab') {
        ev.preventDefault();
        const v = ta.value, s = ta.selectionStart, e = ta.selectionEnd;
        if (s === e && !ev.shiftKey) { ins('    '); return; }
        const ls = v.lastIndexOf('\n', s - 1) + 1, le = v.indexOf('\n', e - (e > s && v[e - 1] === '\n' ? 1 : 0)), end = le < 0 ? v.length : le;
        const block = v.slice(ls, end);
        const nb2 = ev.shiftKey ? block.replace(/^ {1,4}/gm, '') : block.replace(/^/gm, '    ');
        ta.setSelectionRange(ls, end); ins(nb2); ta.setSelectionRange(ls, ls + nb2.length);
        return;
      }
      if (ev.key === 'Enter') {
        const v = ta.value, s = ta.selectionStart;
        const line = v.slice(v.lastIndexOf('\n', s - 1) + 1, s);
        let ind = (line.match(/^\s*/) || [''])[0];
        if (/:\s*(#.*)?$/.test(line)) ind += '    ';
        ev.preventDefault(); ins('\n' + ind);
      }
    }

    // Output of one run, streamed into the cell.
    function sink(c) {
      c.out.hidden = false; c.out.innerHTML = '';
      let pre = null, size = 0, cut = false;
      return (name, text) => {
        if (cut) return;
        size += text.length;
        if (size > 200000) { cut = true; text = '\n… output cut off after 200,000 characters\n'; }
        if (!pre) { pre = document.createElement('pre'); pre.className = 'nb-stream'; c.out.appendChild(pre); }
        const s = document.createElement('span'); if (name === 'stderr') s.className = 'nb-e'; s.textContent = text; pre.appendChild(s);
      };
    }

    async function runOne(i) {
      const c = cells[i];
      const stream = sink(c);
      c.n.textContent = '[*]'; c.el.classList.add('running');
      const first = !R.warm;
      const r = await R.run(ns, c.ta.value, i + 1, stream, t => {
        if (t === 'Starting Python') setStatus(first ? 'Starting Python. The first run downloads about 10 MB; later runs start at once.' : 'Starting Python');
        else if (/^Loading /.test(t)) setStatus(t.replace(/^Loading /, 'Loading '));
        else if (t === 'Running') setStatus(`Running cell ${i + 1}`);
      });
      c.el.classList.remove('running');
      if (r.stopped) { c.n.textContent = '[ ]'; stream('stderr', 'Stopped.\n'); return false; }
      if (!r.ok) { c.n.textContent = '[!]'; const p = document.createElement('pre'); p.className = 'nb-err'; p.textContent = r.error; c.out.appendChild(p); return false; }
      (r.figs || []).forEach(b64 => { const img = new Image(); img.alt = `Figure from cell ${i + 1}`; img.src = 'data:image/png;base64,' + b64; c.out.appendChild(img); });
      c.n.textContent = `[${++st.count}]`;
      const t = document.createElement('div'); t.className = 'nb-time'; t.textContent = r.ms < 1000 ? `${Math.max(1, Math.round(r.ms))} ms` : `${(r.ms / 1000).toFixed(1)} s`; c.out.appendChild(t);
      if (!c.out.querySelector('pre,img')) c.out.classList.add('quiet'); else c.out.classList.remove('quiet');
      st.ran[i] = true;
      return true;
    }

    // Run cell k, first running any earlier cell that has not run since the last restart.
    async function runTo(k, all = false) {
      if (st.busy || usesJax) return;
      if (st.epoch !== R.epoch) { st.ran = st.ran.map(() => false); st.epoch = R.epoch; }
      const todo = [];
      for (let i = 0; i <= k; i++) if (all || i === k || !st.ran[i]) todo.push(i);
      busy(true);
      let ok = true;
      for (const i of todo) { ok = await runOne(i); if (!ok) break; }
      busy(false);
      if (ok) setStatus(`Done. Edit any cell and run it again; Shift+Enter runs the cell you are in.`);
      else if (st.epoch !== R.epoch) setStatus('Stopped. Python will restart on the next run.');
      else setStatus('The run stopped with an error, shown below the cell.');
    }
    function busy(b) {
      st.busy = b; nb.classList.toggle('busy', b);
      $('[data-act=stop]').hidden = !b; $('[data-act=all]').disabled = b; $('[data-act=restart]').disabled = b;
      cells.forEach(c => { c.run.disabled = b; });
    }

    function restart() {
      R.reset(ns); st.ran = st.ran.map(() => false); st.count = 0;
      cells.forEach(c => { c.out.hidden = true; c.out.innerHTML = ''; c.n.textContent = '[ ]'; });
      setStatus('Restarted: outputs and variables cleared.');
    }

    function notebookJson() {
      const lines = s => s.split('\n').map((l, i, a) => i < a.length - 1 ? l + '\n' : l);
      const head = `# ${opt.id} ${opt.title}\n\n${opt.question}\n\nCode from the Financial Economics Compendium. The comments after each print show the output it should produce.`;
      return JSON.stringify({
        cells: [{ cell_type: 'markdown', metadata: {}, source: lines(head) }].concat(cells.map(c => ({ cell_type: 'code', execution_count: null, metadata: {}, outputs: [], source: lines(c.ta.value) }))),
        metadata: { kernelspec: { display_name: 'Python 3', language: 'python', name: 'python3' }, language_info: { name: 'python' } },
        nbformat: 4, nbformat_minor: 5
      }, null, 1);
    }

    nb.addEventListener('click', async ev => {
      const b = ev.target.closest('[data-act]'); if (!b) return;
      const act = b.dataset.act;
      if (act === 'all') runTo(cells.length - 1, true);
      else if (act === 'stop') R.stop();
      else if (act === 'restart') restart();
      else if (act === 'revert') { cells.forEach((c, i) => { c.ta.value = orig[i]; paint(c); }); dirty(); setStatus('Code reset to the original.'); }
      else if (act === 'copy') {
        const txt = cells.map(c => c.ta.value).join('\n\n');
        try { await navigator.clipboard.writeText(txt); b.textContent = 'Copied'; }
        catch (e) { b.textContent = 'Copy failed'; }
        setTimeout(() => { b.textContent = 'Copy'; }, 1600);
      } else if (act === 'ipynb') {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([notebookJson()], { type: 'application/x-ipynb+json' }));
        a.download = `${opt.slug}.ipynb`; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      }
    });

    pre.replaceWith(nb);
    cells.forEach(paint);
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => cells.forEach(c => { if (c.ta.offsetParent) paint(c); })).observe($('.nb-cells'));
    if (usesJax) {
      note.hidden = false;
      note.textContent = 'This notebook uses JAX, which does not run in the browser. ' + (colabBase ? 'Open it in Colab, or download it and run it locally.' : 'Copy the code and run it locally or in Colab.');
      nb.querySelectorAll('[data-act=all],.nb-run').forEach(x => { x.disabled = true; });
      setStatus('');
    } else {
      setStatus(`${cells.length === 1 ? 'One cell' : `${cells.length} cells`}. Press Run all, or run a cell with its button or Shift+Enter.`);
      loadRuntimes().then(rt => {
        const s = rt[opt.slug];
        if (s > 8) { note.hidden = false; note.textContent = `Running all cells takes about ${s < 90 ? Math.round(s / 5) * 5 + ' seconds' : Math.round(s / 60) + ' minutes'} on a recent laptop.`; }
      });
    }
  }

  window.CompNotebook = { mount, splitCells, highlight, statements };
})();
