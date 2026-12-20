/*
 * NS TRADE — shared interactions. No dependencies.
 * Everything is opt-in through data-attributes and is progressive
 * enhancement: every page reads fine without this file.
 *
 *   data-reveal            fade/slide in when scrolled into view
 *   data-count="50000"     count up to a number (data-decimals, data-prefix, data-suffix)
 *   data-marquee           seamless marquee (duplicates the <li>s)
 *   data-words             words light up as you scroll through
 *   data-live              card: pointer spotlight + .is-live while on screen
 *   data-timeline          timeline line fills, stages get .is-passed
 *   data-stack             sticky stack of .pcard with a .rail
 *   data-carousel          scroll-snap carousel with arrows + drag
 *   data-accordion         .qa rows (add data-accordion="multi" to allow several open)
 *   data-tabs              .tabs__tab / .tabs__panel
 *   data-dock              mobile dock; data-dock-after / data-dock-until = selectors
 *   data-next-session      text of the next live-trade session (WIB)
 *
 * Page scripts can reuse the helpers on window.NST.
 */
(function () {
  'use strict';

  var doc = document.documentElement;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };

  /* One shared scroll/resize loop: handlers run at most once per frame. */
  var frameJobs = [];
  var ticking = false;
  function runFrame() {
    ticking = false;
    var y = window.scrollY, vh = window.innerHeight;
    for (var i = 0; i < frameJobs.length; i++) frameJobs[i](y, vh);
  }
  function requestFrame() { if (!ticking) { ticking = true; requestAnimationFrame(runFrame); } }
  function onFrame(fn) { frameJobs.push(fn); }
  window.addEventListener('scroll', requestFrame, { passive: true });
  window.addEventListener('resize', requestFrame, { passive: true });

  /* Run fn(el, isVisible) whenever el enters/leaves the viewport. */
  function onVisible(els, fn, opts) {
    els = Array.isArray(els) ? els : [els];
    if (!('IntersectionObserver' in window)) { els.forEach(function (el) { fn(el, true); }); return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { fn(en.target, en.isIntersecting, io); });
    }, opts || { threshold: 0.2 });
    els.forEach(function (el) { io.observe(el); });
  }

  var idNum = new Intl.NumberFormat('id-ID');
  function formatNumber(n, decimals) {
    return decimals ? n.toLocaleString('id-ID', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) : idNum.format(Math.round(n));
  }

  /* Animate a number inside el from its current value to `to`. */
  function tween(el, to, opts) {
    opts = opts || {};
    var decimals = opts.decimals || 0, dur = opts.duration || 900;
    var fmt = opts.format || function (v) { return (opts.prefix || '') + formatNumber(v, decimals) + (opts.suffix || ''); };
    var from = typeof el._v === 'number' ? el._v : (opts.from || 0);
    el._v = to;
    if (reduceMotion || from === to) { el.textContent = fmt(to); return; }
    var t0 = performance.now(), token = (el._tw = (el._tw || 0) + 1);
    (function step(now) {
      if (el._tw !== token) return;
      var p = clamp((now - t0) / dur, 0, 1), e = 1 - Math.pow(1 - p, 4);
      el.textContent = fmt(from + (to - from) * e);
      if (p < 1) requestAnimationFrame(step);
    })(t0);
  }

  window.NST = { $: $, $$: $$, clamp: clamp, onFrame: onFrame, requestFrame: requestFrame, onVisible: onVisible, tween: tween, formatNumber: formatNumber, reduceMotion: reduceMotion };

  requestAnimationFrame(function () { doc.classList.add('is-loaded'); });

  /* ---------- Navigation ---------- */
  (function nav() {
    var nav = $('#nav');
    if (!nav) return;
    var bar = $('.nav__progress span', nav);
    var toggle = $('.nav__toggle', nav);
    var sheet = $('#menu');
    var groups = $$('.nav__group', nav);

    onFrame(function (y) {
      nav.classList.toggle('is-scrolled', y > 12);
      var max = doc.scrollHeight - window.innerHeight;
      if (bar) bar.style.transform = 'scaleX(' + (max > 0 ? clamp(y / max, 0, 1) : 0) + ')';
    });

    // dropdowns: hover/focus is pure CSS; click + keyboard are handled here
    function closeGroups(except) {
      groups.forEach(function (g) {
        if (g === except) return;
        g.classList.remove('is-open');
        $('.nav__trigger', g).setAttribute('aria-expanded', 'false');
      });
    }
    groups.forEach(function (g) {
      var t = $('.nav__trigger', g);
      t.addEventListener('click', function () {
        var open = !g.classList.contains('is-open');
        closeGroups(g);
        g.classList.toggle('is-open', open);
        t.setAttribute('aria-expanded', String(open));
      });
      g.addEventListener('mouseenter', function () { closeGroups(g); t.setAttribute('aria-expanded', 'true'); });
      g.addEventListener('mouseleave', function () { g.classList.remove('is-open'); t.setAttribute('aria-expanded', 'false'); t.blur(); });
    });
    document.addEventListener('click', function (e) { if (!e.target.closest('.nav__group')) closeGroups(); });

    function setOpen(open) {
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Tutup menu' : 'Buka menu');
      sheet.hidden = !open;
      nav.classList.toggle('is-open', open);
      doc.style.overflow = open ? 'hidden' : '';
    }
    if (toggle && sheet) {
      toggle.addEventListener('click', function () { setOpen(toggle.getAttribute('aria-expanded') !== 'true'); });
      sheet.addEventListener('click', function (e) { if (e.target.closest('a')) setOpen(false); });
      window.matchMedia('(min-width: 1081px)').addEventListener('change', function (e) { if (e.matches) setOpen(false); });
    }
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      closeGroups();
      if (toggle && toggle.getAttribute('aria-expanded') === 'true') { setOpen(false); toggle.focus(); }
    });
  })();

  /* ---------- Reveal on scroll ---------- */
  (function reveal() {
    var items = $$('[data-reveal]');
    if (reduceMotion || !('IntersectionObserver' in window)) { items.forEach(function (el) { el.classList.add('is-in'); }); return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); } });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    items.forEach(function (el) { io.observe(el); });
  })();

  /* ---------- Marquee: duplicate the list so the loop is seamless ---------- */
  $$('[data-marquee]').forEach(function (m) {
    var track = $('.marquee__track', m);
    if (!track) return;
    $$('li', track).forEach(function (li) {
      var c = li.cloneNode(true);
      c.setAttribute('aria-hidden', 'true');
      $$('a', c).forEach(function (a) { a.tabIndex = -1; });
      track.appendChild(c);
    });
  });

  /* ---------- Count-up numbers ---------- */
  (function counters() {
    var nums = $$('[data-count]');
    if (!nums.length || reduceMotion) return;
    onVisible(nums, function (el, vis, io) {
      if (!vis) return;
      if (io) io.unobserve(el);
      tween(el, parseFloat(el.dataset.count), {
        decimals: parseInt(el.dataset.decimals || '0', 10),
        prefix: el.dataset.prefix || '', suffix: el.dataset.suffix || '', duration: 1500
      });
    }, { threshold: 0.6 });
  })();

  /* ---------- Statement: words light up as you scroll through ---------- */
  $$('[data-words]').forEach(function (el) {
    var spans = [];
    (function split(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (child) {
        if (child.nodeType === 3) {
          var frag = document.createDocumentFragment();
          child.textContent.split(/(\s+)/).forEach(function (part) {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
            var s = document.createElement('span');
            s.className = 'w'; s.textContent = part;
            spans.push(s); frag.appendChild(s);
          });
          node.replaceChild(frag, child);
        } else if (child.nodeType === 1) split(child);
      });
    })(el);
    if (reduceMotion) return;
    onFrame(function (y, vh) {
      var r = el.getBoundingClientRect();
      if (r.bottom < -100 || r.top > vh + 100) return;
      var p = clamp((vh * 0.88 - r.top) / (vh * 0.5 + r.height * 0.55), 0, 1);
      var lit = p * (spans.length + 3);
      for (var i = 0; i < spans.length; i++) spans[i].style.setProperty('--o', (0.14 + 0.86 * clamp(lit - i, 0, 1)).toFixed(3));
    });
  });

  /* ---------- Cards: pointer spotlight; illustrations only run on screen ---------- */
  (function cards() {
    var cards = $$('[data-live]');
    if (!cards.length) return;
    cards.forEach(function (card) {
      card.addEventListener('pointermove', function (e) {
        var r = card.getBoundingClientRect();
        card.style.setProperty('--mx', (e.clientX - r.left) + 'px');
        card.style.setProperty('--my', (e.clientY - r.top) + 'px');
      }, { passive: true });
    });
    onVisible(cards, function (el, vis) { el.classList.toggle('is-live', vis); }, { threshold: 0.2 });
  })();

  /* ---------- Timeline ---------- */
  $$('[data-timeline]').forEach(function (root) {
    var lineEl = $('.timeline__line', root);
    var fill = lineEl && $('span', lineEl);
    var stages = $$('.stage', root);
    if (!lineEl || !fill) return;
    onFrame(function (y, vh) {
      var r = lineEl.getBoundingClientRect();
      if (r.bottom < -200 || r.top > vh + 200) return;
      var mark = vh * 0.62; // the "reading line" on screen
      fill.style.setProperty('--p', clamp((mark - r.top) / r.height, 0, 1).toFixed(4));
      stages.forEach(function (s) {
        var node = $('.stage__node', s);
        if (!node) return;
        var n = node.getBoundingClientRect();
        s.classList.toggle('is-passed', n.top + n.height / 2 <= mark + 1);
      });
    });
  });

  /* ---------- Sticky stack ---------- */
  $$('[data-stack]').forEach(function (root) {
    var cards = $$('.pcard', root);
    if (!cards.length) return;
    var inners = cards.map(function (c) { return $('.pcard__inner', c); });
    var items = $$('.rail__item', root);
    var line = $('.rail__line span', root);
    var stackEl = $('.stack', root);
    var active = -1;

    onFrame(function (y, vh) {
      var rr = root.getBoundingClientRect();
      if (rr.bottom < -200 || rr.top > vh + 200) return;
      var rects = cards.map(function (c) { return c.getBoundingClientRect(); });
      var current = 0;
      cards.forEach(function (card, i) {
        var next = rects[i + 1], cover = 0; // how much the next card has slid over this one
        if (next) cover = clamp(1 - (next.top - rects[i].top) / rects[i].height, 0, 1);
        if (!reduceMotion) {
          inners[i].style.setProperty('--s', (1 - cover * 0.05).toFixed(4));
          inners[i].style.setProperty('--b', (1 - cover * 0.6).toFixed(3));
        }
        if (next && cover > 0.5) current = i + 1;
      });
      var nextRect = rects[current + 1];
      var frac = nextRect ? clamp(1 - (nextRect.top - rects[current].top) / rects[current].height, 0, 1) : 0;
      var progress = cards.length > 1 ? clamp((current + (current < cards.length - 1 ? frac : 0)) / (cards.length - 1), 0, 1) : 1;
      if (line) line.style.setProperty('--p', progress.toFixed(3));
      if (current !== active) {
        active = current;
        items.forEach(function (it, i) {
          it.classList.toggle('is-active', i === current);
          it.classList.toggle('is-done', i < current);
          if (i === current) it.setAttribute('aria-current', 'step'); else it.removeAttribute('aria-current');
        });
      }
    });

    items.forEach(function (it, i) {
      it.addEventListener('click', function () {
        var card = cards[i];
        if (!card) return;
        var h = card.offsetHeight;
        var gap = cards[1] ? parseFloat(getComputedStyle(cards[1]).marginTop) || 0 : 0;
        var stackTop = stackEl.getBoundingClientRect().top + window.scrollY;
        var target = stackTop + i * (h + gap) - (parseFloat(getComputedStyle(card).top) || 0) + (i ? 2 : 0);
        window.scrollTo({ top: target, behavior: reduceMotion ? 'auto' : 'smooth' });
      });
    });
  });

  /* ---------- Carousel ---------- */
  $$('[data-carousel]').forEach(function (root) {
    var track = $('.carousel__track', root);
    if (!track) return;
    var slides = Array.prototype.slice.call(track.children);
    var prev = $('[data-carousel-prev]', root), next = $('[data-carousel-next]', root);
    var now = $('[data-carousel-now]', root), total = $('[data-carousel-total]', root);
    if (!slides.length) return;
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    if (total) total.textContent = pad(slides.length);

    function step() { return slides[1] ? slides[1].offsetLeft - slides[0].offsetLeft : slides[0].offsetWidth; }
    function update() {
      var max = track.scrollWidth - track.clientWidth;
      var idx = Math.round(track.scrollLeft / step());
      if (track.scrollLeft >= max - 2) idx = slides.length - 1;
      if (now) now.textContent = pad(clamp(idx, 0, slides.length - 1) + 1);
      if (prev) prev.disabled = track.scrollLeft <= 2;
      if (next) next.disabled = track.scrollLeft >= max - 2;
    }
    var raf = 0;
    track.addEventListener('scroll', function () { if (!raf) raf = requestAnimationFrame(function () { raf = 0; update(); }); }, { passive: true });
    window.addEventListener('resize', update, { passive: true });
    function go(dir) { track.scrollBy({ left: dir * step(), behavior: reduceMotion ? 'auto' : 'smooth' }); }
    if (prev) prev.addEventListener('click', function () { go(-1); });
    if (next) next.addEventListener('click', function () { go(1); });
    track.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    });

    // drag with a mouse (touch already scrolls natively)
    var startX = 0, startLeft = 0, dragging = false, moved = false;
    track.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      dragging = true; moved = false; startX = e.clientX; startLeft = track.scrollLeft;
    });
    window.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - startX;
      if (!moved && Math.abs(dx) > 4) { moved = true; track.classList.add('is-dragging'); }
      if (moved) track.scrollLeft = startLeft - dx;
    });
    window.addEventListener('pointerup', function () {
      if (!dragging) return;
      dragging = false;
      if (!moved) return;
      track.classList.remove('is-dragging');
      var idx = clamp(Math.round(track.scrollLeft / step()), 0, slides.length - 1);
      track.scrollTo({ left: idx * step(), behavior: reduceMotion ? 'auto' : 'smooth' });
    });
    update();
  });

  /* ---------- Accordion ---------- */
  $$('[data-accordion]').forEach(function (root) {
    var multi = root.dataset.accordion === 'multi';
    root.addEventListener('click', function (e) {
      var q = e.target.closest('.qa__q');
      if (!q || !root.contains(q)) return;
      var row = q.closest('.qa');
      var open = !row.classList.contains('is-open');
      if (!multi) $$('.qa.is-open', root).forEach(function (r) {
        if (r !== row) { r.classList.remove('is-open'); $('.qa__q', r).setAttribute('aria-expanded', 'false'); }
      });
      row.classList.toggle('is-open', open);
      q.setAttribute('aria-expanded', String(open));
    });
  });

  /* ---------- Tabs ---------- */
  $$('[data-tabs]').forEach(function (root) {
    var tabs = $$('.tabs__tab', root), panels = $$('.tabs__panel', root);
    function select(i, focus) {
      tabs.forEach(function (t, k) {
        t.setAttribute('aria-selected', String(k === i));
        t.tabIndex = k === i ? 0 : -1;
        if (panels[k]) panels[k].hidden = k !== i;
      });
      if (focus) tabs[i].focus();
    }
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { select(i); });
      t.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowRight') { e.preventDefault(); select((i + 1) % tabs.length, true); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); select((i - 1 + tabs.length) % tabs.length, true); }
      });
    });
    var start = Math.max(0, tabs.findIndex(function (t) { return t.getAttribute('aria-selected') === 'true'; }));
    if (tabs.length) select(start);
  });

  /* ---------- Mobile dock ---------- */
  $$('[data-dock]').forEach(function (dock) {
    var after = $(dock.dataset.dockAfter || '.hero__actions, .phero .actions');
    var until = $(dock.dataset.dockUntil || '.closing');
    if (!after || !('IntersectionObserver' in window)) return;
    var past = false, atEnd = false;
    var links = $$('a, button', dock);
    function sync() {
      var on = past && !atEnd;
      dock.classList.toggle('is-on', on);
      dock.setAttribute('aria-hidden', String(!on));
      links.forEach(function (l) { l.tabIndex = on ? 0 : -1; });
    }
    new IntersectionObserver(function (e) { past = !e[0].isIntersecting && e[0].boundingClientRect.top < 0; sync(); }).observe(after);
    // stays hidden once the closing element has been reached or scrolled past
    if (until) new IntersectionObserver(function (e) { atEnd = e[0].isIntersecting || e[0].boundingClientRect.top < 0; sync(); }, { threshold: [0, 0.15] }).observe(until);
    sync();
  });

  /* ---------- Next live-trade session (WIB = UTC+7), Mon–Fri 06.00 · 12.00 · 19.00 ---------- */
  (function sessions() {
    var els = $$('[data-next-session]');
    var cards = $$('[data-session]');
    if (!els.length && !cards.length) return;
    var HOURS = [6, 12, 19];
    function next() {
      var wib = new Date(Date.now() + 7 * 3600e3); // read with getUTC* = WIB wall clock
      var day = wib.getUTCDay(), mins = wib.getUTCHours() * 60 + wib.getUTCMinutes();
      for (var add = 0; add < 8; add++) {
        var d = (day + add) % 7;
        if (d === 0 || d === 6) continue;
        for (var i = 0; i < HOURS.length; i++) {
          if (add === 0 && HOURS[i] * 60 <= mins) continue;
          return { add: add, hour: HOURS[i], index: i, day: d };
        }
      }
      return { add: 1, hour: 6, index: 0, day: 1 };
    }
    var DAYS = ['MINGGU', 'SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU'];
    function render() {
      var n = next();
      var when = n.add === 0 ? 'HARI INI' : n.add === 1 ? 'BESOK' : DAYS[n.day];
      var hh = (n.hour < 10 ? '0' : '') + n.hour + '.00';
      els.forEach(function (el) { el.textContent = when + ' · ' + hh + ' WIB · LIVE TRADE VIA ZOOM'; });
      cards.forEach(function (c) { c.classList.toggle('is-next', parseInt(c.dataset.session, 10) === n.index); });
    }
    render();
    setInterval(render, 60000);
  })();

  requestFrame();
  window.addEventListener('load', requestFrame);
})();
