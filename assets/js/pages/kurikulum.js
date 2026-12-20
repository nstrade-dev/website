/*
 * Kurikulum — the chapter rail follows your reading position:
 * the line fills across the four bab and the current one is highlighted.
 */
(function () {
  'use strict';
  var NST = window.NST;
  var root = document.querySelector('[data-kur]');
  if (!NST || !root) return;
  var babs = NST.$$('[data-bab]', root);
  var items = NST.$$('.rail__item', root);
  var line = NST.$('.rail__line span', root);
  if (!babs.length) return;
  var active = -1;

  NST.onFrame(function (y, vh) {
    var rr = root.getBoundingClientRect();
    if (rr.bottom < -200 || rr.top > vh + 200) return;
    var mark = vh * 0.42; // reading line
    var current = 0, frac = 0;
    babs.forEach(function (b, i) {
      var r = b.getBoundingClientRect();
      if (r.top <= mark) { current = i; frac = NST.clamp((mark - r.top) / Math.max(1, r.height), 0, 1); }
    });
    var p = babs.length > 1 ? NST.clamp((current + (current < babs.length - 1 ? frac : 0)) / (babs.length - 1), 0, 1) : 1;
    if (line) line.style.setProperty('--p', p.toFixed(3));
    if (current !== active) {
      active = current;
      items.forEach(function (it, i) {
        it.classList.toggle('is-active', i === current);
        it.classList.toggle('is-done', i < current);
        if (i === current) it.setAttribute('aria-current', 'true'); else it.removeAttribute('aria-current');
      });
    }
  });
  NST.requestFrame();
})();
