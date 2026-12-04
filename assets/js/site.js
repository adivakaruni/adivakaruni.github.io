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

  /* ---------- Key figures: shown while the pointer is on the "Key figure" button,
     or pinned open by a click or tap. Only that button triggers it. ---------- */
  var openFig = null;
  function placeFig(btn, pop) {
    var li = pop.offsetParent || pop.parentNode;
    var liBox = li.getBoundingClientRect();
    var popW = pop.offsetWidth, popH = pop.offsetHeight;
    var left = btn.offsetLeft;
    var maxLeft = window.innerWidth - 12 - liBox.left - popW;
    left = Math.max(12 - liBox.left, Math.min(left, maxLeft));
    var below = btn.offsetTop + btn.offsetHeight + 8;
    var btnBottomOnScreen = btn.getBoundingClientRect().bottom;
    var top = (btnBottomOnScreen + 8 + popH > window.innerHeight && btn.getBoundingClientRect().top - popH - 8 > 0)
      ? btn.offsetTop - popH - 8 : below;
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
  }
  function showFig(btn, pinned) {
    var pop = document.getElementById(btn.getAttribute('aria-controls'));
    if (!pop) return;
    if (openFig && openFig.btn !== btn) hideFig(true);
    pop.classList.add('is-open');
    btn.setAttribute('aria-expanded', 'true');
    placeFig(btn, pop);
    var img = pop.querySelector('img');
    if (img && !img.complete) img.addEventListener('load', function () { if (pop.classList.contains('is-open')) placeFig(btn, pop); }, { once: true });
    openFig = { btn: btn, pop: pop, pinned: !!pinned || (openFig && openFig.btn === btn && openFig.pinned) };
  }
  function hideFig(force) {
    if (!openFig || (openFig.pinned && !force)) return;
    openFig.pop.classList.remove('is-open');
    openFig.btn.setAttribute('aria-expanded', 'false');
    openFig = null;
  }
  var hideTimer = null;
  function soon() { clearTimeout(hideTimer); hideTimer = setTimeout(function () { hideFig(false); }, 160); }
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
    btn.addEventListener('blur', function () { soon(); });
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') hideFig(true); });
  document.addEventListener('click', function (e) {
    if (openFig && !openFig.pop.contains(e.target) && !openFig.btn.contains(e.target)) hideFig(true);
  });
  window.addEventListener('resize', function () { if (openFig) placeFig(openFig.btn, openFig.pop); });
  // A tab switch hides whatever was open.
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
