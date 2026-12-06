/* adivakaruni.github.io: research tabs, abstract toggles, key-figure popovers and the
   live figure on the IPO monitor widget. No dependencies. */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---------- Research tabs: one list at a time, linkable by #hash ---------- */
  var tabs = $$('.tabs [role="tab"]');
  function select(id, focus) {
    var found = false;
    tabs.forEach(function (t) {
      var on = t.getAttribute('aria-controls') === id;
      if (on) found = true;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      var panel = document.getElementById(t.getAttribute('aria-controls'));
      if (panel) panel.classList.toggle('is-active', on);
      if (on && focus) t.focus();
    });
    return found;
  }
  if (tabs.length) {
    var fromHash = location.hash.replace('#', '');
    if (!fromHash || !select(fromHash)) select(tabs[0].getAttribute('aria-controls'));
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function (e) {
        e.preventDefault();
        var id = t.getAttribute('aria-controls');
        select(id);
        if (history.replaceState) history.replaceState(null, '', '#' + id);
        var bar = $('.tabs');
        if (bar && bar.getBoundingClientRect().top < 0) bar.scrollIntoView({ block: 'start' });
      });
      t.addEventListener('keydown', function (e) {
        var k = e.key, j = null;
        if (k === 'ArrowRight') j = (i + 1) % tabs.length;
        else if (k === 'ArrowLeft') j = (i - 1 + tabs.length) % tabs.length;
        else if (k === 'Home') j = 0;
        else if (k === 'End') j = tabs.length - 1;
        if (j === null) return;
        e.preventDefault();
        var id = tabs[j].getAttribute('aria-controls');
        select(id, true);
        if (history.replaceState) history.replaceState(null, '', '#' + id);
      });
    });
    window.addEventListener('hashchange', function () { select(location.hash.replace('#', '')); });
  }

  /* ---------- Abstract toggles ---------- */
  $$('.abstract-toggle').forEach(function (btn) {
    var panel = document.getElementById(btn.getAttribute('aria-controls'));
    if (!panel) return;
    btn.addEventListener('click', function () {
      var open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', String(open));
      panel.classList.toggle('is-open', open);
    });
  });

  /* ---------- Figures and tables: a looping slideshow, shown while the pointer is on
     the "Figures" or "Tables" button (or on the slideshow), on keyboard focus, or pinned
     by a click or tap. Only those buttons open it. ---------- */
  var openFig = null;

  function Show(pop) {
    this.pop = pop;
    this.slides = $$('.slide', pop);
    this.dots = $$('.dot', pop);
    this.at = 0;
    this.timer = null;
    this.ms = 3000; // every slide, figures and tables alike
    pop.style.setProperty('--slide-ms', this.ms + 'ms');
    var self = this;
    $$('[data-step]', pop).forEach(function (b) {
      b.addEventListener('click', function (e) { e.stopPropagation(); self.go(self.at + Number(b.getAttribute('data-step'))); self.play(); });
    });
    this.dots.forEach(function (d) {
      d.addEventListener('click', function (e) { e.stopPropagation(); self.go(Number(d.getAttribute('data-go'))); self.play(); });
    });
  }
  Show.prototype.go = function (i) {
    var n = this.slides.length;
    this.at = ((i % n) + n) % n;
    var at = this.at;
    this.slides.forEach(function (s, k) { s.classList.toggle('is-current', k === at); });
    this.dots.forEach(function (d, k) { d.classList.toggle('is-current', k === at); });
    var c = $('.figpop__at', this.pop);
    if (c) c.textContent = String(at + 1);
  };
  Show.prototype.play = function () {
    this.pause();
    if (this.slides.length < 2) return;  // keeps looping while open, whatever the pointer does
    var self = this;
    this.pop.classList.remove('is-playing'); void this.pop.offsetWidth; this.pop.classList.add('is-playing');
    this.timer = setInterval(function () {
      self.go(self.at + 1);
      self.pop.classList.remove('is-playing'); void self.pop.offsetWidth; self.pop.classList.add('is-playing');
    }, this.ms);
  };
  Show.prototype.pause = function () {
    clearInterval(this.timer); this.timer = null;
    this.pop.classList.remove('is-playing');
  };

  function placeFig(btn, pop) {
    var li = pop.offsetParent || pop.parentNode;
    var liBox = li.getBoundingClientRect();
    var popW = pop.offsetWidth, popH = pop.offsetHeight;
    var left = Math.max(12 - liBox.left, Math.min(btn.offsetLeft, window.innerWidth - 12 - liBox.left - popW));
    var b = btn.getBoundingClientRect();
    var fitsBelow = b.bottom + 8 + popH <= window.innerHeight;
    var fitsAbove = b.top - popH - 8 >= 0;
    var top = (!fitsBelow && fitsAbove) ? btn.offsetTop - popH - 8 : btn.offsetTop + btn.offsetHeight + 8;
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
  }
  function showFig(btn, pinned) {
    var pop = document.getElementById(btn.getAttribute('aria-controls'));
    if (!pop) return;
    if (openFig && openFig.btn !== btn) hideFig(true);
    var already = openFig && openFig.btn === btn;
    pop.classList.add('is-open');
    btn.setAttribute('aria-expanded', 'true');
    placeFig(btn, pop);
    if (!pop._show) pop._show = new Show(pop);
    if (!already) { pop._show.go(0); pop._show.play(); }
    openFig = { btn: btn, pop: pop, pinned: !!pinned || (already && openFig.pinned) };
  }
  function hideFig(force) {
    if (!openFig || (openFig.pinned && !force)) return;
    openFig.pop.classList.remove('is-open');
    if (openFig.pop._show) openFig.pop._show.pause();
    openFig.btn.setAttribute('aria-expanded', 'false');
    openFig = null;
  }
  var hideTimer = null;
  function soon() { clearTimeout(hideTimer); hideTimer = setTimeout(function () { hideFig(false); }, 200); }
  function keep() { clearTimeout(hideTimer); }
  $$('.fig-toggle').forEach(function (btn) {
    var pop = document.getElementById(btn.getAttribute('aria-controls'));
    if (!pop) return;
    var showTimer = null;
    btn.addEventListener('pointerenter', function (e) {
      if (e.pointerType !== 'mouse') return;
      keep(); clearTimeout(showTimer);
      showTimer = setTimeout(function () { showFig(btn, false); }, 90);
    });
    btn.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { clearTimeout(showTimer); soon(); } });
    pop.addEventListener('pointerenter', keep);
    pop.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') soon(); });
    btn.addEventListener('click', function () {
      if (openFig && openFig.btn === btn && openFig.pinned) { hideFig(true); return; }
      showFig(btn, true);
    });
    btn.addEventListener('focus', function () { if (!openFig || openFig.btn !== btn) showFig(btn, false); });
    btn.addEventListener('blur', function () { if (!pop.contains(document.activeElement)) soon(); });
  });
  document.addEventListener('keydown', function (e) {
    if (!openFig) return;
    if (e.key === 'Escape') { var b = openFig.btn; hideFig(true); b.focus(); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      var sh = openFig.pop._show;
      if (sh) { sh.go(sh.at + (e.key === 'ArrowRight' ? 1 : -1)); sh.play(); }
    }
  });
  document.addEventListener('click', function (e) {
    if (openFig && !openFig.pop.contains(e.target) && !openFig.btn.contains(e.target)) hideFig(true);
  });
  window.addEventListener('resize', function () { if (openFig) placeFig(openFig.btn, openFig.pop); });
  $$('.tabs [role="tab"]').forEach(function (t) { t.addEventListener('click', function () { hideFig(true); }); });

  /* ---------- Live figure on the IPO monitor widget ---------- */
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function longDate(iso) {
    var p = String(iso).slice(0, 10).split('-');
    return Number(p[2]) + ' ' + MONTHS[Number(p[1]) - 1] + ' ' + p[0];
  }
  var statBox = document.getElementById('monitorStat');
  if (statBox && window.fetch) {
    fetch('/ipo-dashboard/data.json')
      .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function (d) {
        var us = d.headline && d.headline.US, n = d.coverage && d.coverage.us;
        if (!us || us.avg_within == null || !n) return;
        document.getElementById('statValue').textContent = us.avg_within + '%';
        var asOf = n.updated || d.generated_utc;
        document.getElementById('statNote').textContent =
          n.in_window.toLocaleString('en-US') + ' deals' + (asOf ? ' · data as of ' + longDate(asOf) : '');
        statBox.hidden = false;
      })
      .catch(function () { /* the widget still describes and links to the monitor */ });
  }
})();

/* Handbook tabs: list each handbook's volumes or parts and chapters from its outline file. */
(function () {
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; }); };
  Array.prototype.forEach.call(document.querySelectorAll('.book__toc[data-outline]'), function (ol) {
    fetch(ol.getAttribute('data-outline')).then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); }).then(function (txt) {
      var vols = [], cur = null, base = ol.getAttribute('data-base'), unit = ol.getAttribute('data-unit') || '';
      txt.split('\n').forEach(function (line) {
        var f = line.split('|');
        if (f[0] === 'V') { cur = { id: f[1], title: f[2], ch: [] }; vols.push(cur); }
        else if (f[0] === 'C' && cur) cur.ch.push({ id: f[1], title: f[2] });
      });
      ol.innerHTML = vols.map(function (v) {
        return '<li class="book__vol"><a class="book__vt" href="' + base + '#vol-' + esc(v.id) + '"><span class="book__vn">' + esc(unit) + ' ' + esc(v.id) + '</span>' + esc(v.title) + '</a><span class="book__ch">' +
          v.ch.map(function (c) { return '<a href="' + base + '#vol-' + esc(v.id) + ':' + esc(c.id) + '">' + esc(c.title) + '</a>'; }).join('') + '</span></li>';
      }).join('');
    }).catch(function () { /* the description and the Open link still work */ });
  });
})();
