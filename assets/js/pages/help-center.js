/*
 * Help Center — live search + category filter over the .qa rows.
 * Same behaviour as the original page: a query filters by text and opens the
 * matches; clearing it closes them; categories with no match disappear; an
 * empty state shows when nothing is left. Extras: ?q=… and #category links,
 * a clear button, and a placeholder that types example keywords.
 */
(function () {
  'use strict';
  var search = document.getElementById('faqSearch');
  var form = document.getElementById('faqForm');
  var clear = document.getElementById('faqClear');
  var root = document.querySelector('.hc');
  var noRes = document.getElementById('noResult');
  if (!search || !root) return;
  var chips = Array.prototype.slice.call(document.querySelectorAll('.hc-chip'));
  var items = Array.prototype.slice.call(root.querySelectorAll('.qa'));
  var blocks = Array.prototype.slice.call(root.querySelectorAll('[data-cat-block]'));
  var texts = items.map(function (it) { return it.textContent.toLowerCase(); });
  var activeCat = 'all';
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function setOpen(it, open) {
    it.classList.toggle('is-open', open);
    var q = it.querySelector('.qa__q');
    if (q) q.setAttribute('aria-expanded', String(open));
  }

  function apply() {
    var q = (search.value || '').toLowerCase().trim();
    var visible = 0;
    items.forEach(function (it, i) {
      var okCat = activeCat === 'all' || it.getAttribute('data-cat') === activeCat;
      var okText = !q || texts[i].indexOf(q) !== -1;
      var show = okCat && okText;
      it.hidden = !show;
      if (show) visible++;
      // a match is opened for you; clearing the query closes what search opened
      if (q && show && !it.classList.contains('is-open')) { setOpen(it, true); it._bySearch = true; }
      if (!q && it._bySearch) { setOpen(it, false); it._bySearch = false; }
    });
    blocks.forEach(function (b) {
      var any = Array.prototype.some.call(b.querySelectorAll('.qa'), function (it) { return !it.hidden; });
      b.hidden = !any;
      // filtered content must not wait for a scroll-reveal that may never fire
      if (any) Array.prototype.forEach.call(b.querySelectorAll('[data-reveal]'), function (el) { el.classList.add('is-in'); });
    });
    noRes.hidden = visible !== 0;
    clear.hidden = !search.value;
    root.classList.toggle('is-searching', !!q);
    root.classList.toggle('is-filtered', !!q || activeCat !== 'all');
  }

  function setCat(cat, scroll) {
    if (!chips.some(function (c) { return c.dataset.chip === cat; })) cat = 'all';
    activeCat = cat;
    chips.forEach(function (c) {
      var on = c.dataset.chip === cat;
      c.classList.toggle('is-active', on);
      c.setAttribute('aria-pressed', String(on));
      if (on && c.scrollIntoView && c.parentNode.scrollWidth > c.parentNode.clientWidth) {
        c.parentNode.scrollTo({ left: c.offsetLeft - c.parentNode.clientWidth / 2 + c.offsetWidth / 2, behavior: reduce ? 'auto' : 'smooth' });
      }
    });
    apply();
    if (scroll) root.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }

  search.addEventListener('input', apply);
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    search.blur();
    root.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  });
  clear.addEventListener('click', function () { search.value = ''; apply(); search.focus(); });
  search.addEventListener('keydown', function (e) { if (e.key === 'Escape' && search.value) { search.value = ''; apply(); } });
  chips.forEach(function (c) { c.addEventListener('click', function () { setCat(c.dataset.chip, false); }); });

  // deep links: help-center.html?q=login  ·  help-center.html#legalx
  var params = new URLSearchParams(window.location.search);
  if (params.get('q')) search.value = params.get('q');
  var hash = window.location.hash.slice(1);
  if (hash && blocks.some(function (b) { return b.id === hash; })) setCat(hash, false); else apply();

  /* The placeholder types its own examples, so people see what to ask.
     Uses only the keywords already in the original placeholder. */
  var full = search.getAttribute('placeholder');
  var cut = full.lastIndexOf(': ');
  if (!reduce && cut > -1) {
    var prefix = full.slice(0, cut + 2);
    var words = full.slice(cut + 2).split(',').map(function (w) { return w.trim(); }).filter(Boolean);
    var wi = 0, ci = 0, dir = 1, timer;
    var idle = function () { return document.activeElement !== search && !search.value && !document.hidden; };
    var step = function () {
      var wait = 90;
      if (!idle()) { search.setAttribute('placeholder', full); wi = 0; ci = 0; dir = 1; wait = 1200; }
      else {
        var w = words[wi];
        ci += dir;
        search.setAttribute('placeholder', prefix + w.slice(0, ci));
        if (dir === 1 && ci >= w.length) { dir = -1; wait = 1500; }
        else if (dir === -1 && ci <= 0) { dir = 1; wi = (wi + 1) % words.length; wait = 380; }
        else if (dir === -1) wait = 45;
      }
      timer = setTimeout(step, wait);
    };
    timer = setTimeout(step, 2600);
  }
})();
