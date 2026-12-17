/* Private books on the Literature tab. A private book (for example /kalman/) stores a small card in
   this browser's localStorage when it is unlocked with "Remember on this device". This script shows
   those cards, and only in browsers that hold them; the page itself lists no private book. */
(function () {
  var books;
  try { books = JSON.parse(localStorage.getItem('private.books') || '[]'); } catch (e) { return; }
  if (!books || !books.length) return;
  var panel = document.getElementById('literature');
  if (!panel) return;
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; }); };
  books.forEach(function (b) {
    if (!b || !b.id || !b.url || document.getElementById(b.id)) return;
    var grid = null;
    Array.prototype.forEach.call(panel.querySelectorAll('.shelf'), function (s) {
      var t = s.querySelector('.shelf__title');
      if (t && t.textContent.trim() === b.shelf) grid = s.querySelector('.books');
    });
    if (!grid) {
      var shelves = panel.querySelectorAll('.shelf');
      grid = shelves.length ? shelves[shelves.length - 1].querySelector('.books') : null;
    }
    if (!grid) return;
    var toc = (b.parts || []).map(function (p) {
      return '<li class="book__vol"><span class="book__vn">' + esc(p[0]) + '</span><a class="book__vt" href="' + esc(b.url) + '#vol-' + esc(p[0]) + '">' + esc(p[1]) + '</a></li>';
    }).join('');
    var card = document.createElement('div');
    card.className = 'book book--private'; card.id = b.id;
    card.innerHTML = '<div class="book__head"><h4 class="book__title"><a href="' + esc(b.url) + '">' + esc(b.title) + '</a></h4>' +
      '<a class="widget__go" href="' + esc(b.url) + '">Open</a></div>' +
      '<p class="book__text"><span class="book__lock" title="Visible only on devices where you unlocked it">Private</span> ' + esc(b.text) + '</p>' +
      '<ol class="book__toc">' + toc + '</ol>';
    grid.appendChild(card);
  });
  if (!document.getElementById('private-shelf-css')) {
    var st = document.createElement('style'); st.id = 'private-shelf-css';
    st.textContent = '.book__lock{display:inline-block;font:500 0.68rem/1.5 var(--mono, monospace);color:var(--accent, #2743e0);border:1px solid currentColor;border-radius:4px;padding:0 0.35rem;margin-right:0.3rem;vertical-align:0.08em}';
    document.head.appendChild(st);
  }
})();
