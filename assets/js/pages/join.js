/*
 * Join (NS TRADE VIP) — page-only behaviour.
 *   1. Hero chart: simulated candles + Ichimoku cloud + a Fibonacci tool being drawn
 *      (not a live market feed — a visual only). Pauses off-screen.
 *   2. MQL5 screenshot lightbox with wheel / double-click / pinch zoom.
 *   3. The Telegram button pulses once you arrive at #join.
 */
(function () {
  'use strict';
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- 1. Hero chart ---------- */
  (function chart() {
    var cv = document.getElementById('chartBg');
    if (!cv || !cv.getContext) return;
    var ctx = cv.getContext('2d');
    if (!ctx) return;
    // low-end devices get one still frame instead of the loop
    var lowEnd = (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2) ||
      (navigator.connection && navigator.connection.saveData);

    // deterministic RNG: the chart has the same shape on every load
    var seed = 20260810 >>> 0;
    function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
    function gauss() { return (rnd() + rnd() + rnd() + rnd() - 2) / 1.9; }

    var TEN = 9, KIJ = 26, SEN = 52, SHIFT = 26;  // standard Ichimoku periods
    var FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
    var W = 0, H = 0, dpr = 1, sp = 10, slots = 0, fwd = 26;
    var data = [], shifted = 0, price = 2380, trend = 0, anchor = 2380;
    var frac = 0, last = 0, running = false;
    var view = { lo: 0, hi: 0, init: false };
    var fib = null, fibWait = 600;

    function mk(prev) {
      var o = prev;
      trend = trend * 0.88 + gauss() * 0.8;
      anchor += (o - anchor) * 0.010;
      var c = o + trend * 0.62 + (anchor - o) * 0.055 + gauss() * 1.9;
      var span = Math.abs(gauss()) * 1.5 + 0.3;
      return { o: o, c: c, h: Math.max(o, c) + span, l: Math.min(o, c) - span };
    }
    function push() {
      var k = mk(price); price = k.c; data.push(k);
      if (data.length > slots + 140) { data.shift(); shifted++; }
    }
    function hiLo(end, len) {
      var s = Math.max(0, end - len + 1), h = -1e9, l = 1e9;
      for (var i = s; i <= end; i++) { if (data[i].h > h) h = data[i].h; if (data[i].l < l) l = data[i].l; }
      return (h + l) / 2;
    }

    function size() {
      var r = cv.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
      cv.width = W * dpr; cv.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      sp = W < 420 ? 8 : 10;
      fwd = W < 420 ? 14 : 26;
      slots = Math.max(12, Math.floor(W / sp) - fwd);
      while (data.length < slots + 110) push();
    }

    function draw(now) {
      var n = data.length - 1, g0 = n - slots;
      var X = function (g) { return (g - g0 + 1 - frac) * sp - sp / 2; };
      var k = data[n];
      var live = { o: k.o, c: k.o + (k.c - k.o) * frac, h: 0, l: 0 };
      live.h = Math.max(live.o, live.c) + (k.h - Math.max(k.o, k.c)) * frac;
      live.l = Math.min(live.o, live.c) - (Math.min(k.o, k.c) - k.l) * frac;

      // Ichimoku values, plotted at global index g
      var senA = [], senB = [], ten = [], kij = [], g;
      for (g = g0 - 1; g <= n + fwd; g++) {
        var b = g - SHIFT;
        if (b >= SEN && b <= n) { senA.push([g, (hiLo(b, TEN) + hiLo(b, KIJ)) / 2]); senB.push([g, hiLo(b, SEN)]); }
        if (g <= n && g >= KIJ) { ten.push([g, hiLo(g, TEN)]); kij.push([g, hiLo(g, KIJ)]); }
      }

      // price range: visible candles + the cloud ahead of price
      var lo = 1e9, hi = -1e9, i;
      for (i = Math.max(0, g0 - 1); i < n; i++) { if (data[i].l < lo) lo = data[i].l; if (data[i].h > hi) hi = data[i].h; }
      lo = Math.min(lo, live.l); hi = Math.max(hi, live.h);
      for (i = 0; i < senA.length; i++) { lo = Math.min(lo, senA[i][1], senB[i][1]); hi = Math.max(hi, senA[i][1], senB[i][1]); }
      var pad = (hi - lo) * 0.1; lo -= pad; hi += pad;
      if (!view.init) { view.lo = lo; view.hi = hi; view.init = true; }
      view.lo += (lo - view.lo) * 0.06; view.hi += (hi - view.hi) * 0.06;
      var top = 16, bot = 16;
      var Y = function (v) { return top + (view.hi - v) / (view.hi - view.lo) * (H - top - bot); };

      ctx.clearRect(0, 0, W, H);

      // grid
      ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(160,190,255,.055)';
      for (i = 1; i < 5; i++) { var gy = Math.round(i * H / 5) + 0.5; ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke(); }

      // cloud (Senkou A & B, shifted 26 ahead)
      function poly(a, bArr, from, to, bull) {
        ctx.beginPath();
        for (var j = from; j <= to; j++) ctx[j === from ? 'moveTo' : 'lineTo'](X(a[j][0]), Y(a[j][1]));
        for (j = to; j >= from; j--) ctx.lineTo(X(bArr[j][0]), Y(bArr[j][1]));
        ctx.closePath();
        ctx.fillStyle = bull ? 'rgba(42,102,255,.16)' : 'rgba(130,150,190,.08)';
        ctx.fill();
      }
      var start = 0;
      for (i = 1; i <= senA.length; i++) {
        var end = i === senA.length, flip = !end && (senA[i][1] >= senB[i][1]) !== (senA[start][1] >= senB[start][1]);
        if (end || flip) { poly(senA, senB, start, Math.min(i, senA.length - 1), senA[start][1] >= senB[start][1]); start = i; }
      }
      function line(arr, color, w) {
        if (!arr.length) return;
        ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath();
        for (var j = 0; j < arr.length; j++) ctx[j ? 'lineTo' : 'moveTo'](X(arr[j][0]), Y(arr[j][1]));
        ctx.stroke();
      }
      line(senA, 'rgba(77,141,255,.45)', 1);
      line(senB, 'rgba(130,150,190,.3)', 1);
      line(kij, 'rgba(77,141,255,.7)', 1.2);
      line(ten, 'rgba(219,232,255,.6)', 1.2);

      // Fibonacci tool, drawn the way a trader drags it from swing to swing
      if (fib) drawFib(X, Y, now);

      // candles: up = azure → ice, down = hollow slate
      var bw = sp * 0.58;
      function candle(c, x, isLive) {
        var up = c.c >= c.o, yo = Y(c.o), yc = Y(c.c), t = Math.min(yo, yc), hgt = Math.max(1.5, Math.abs(yc - yo));
        ctx.lineWidth = 1;
        ctx.strokeStyle = up ? 'rgba(160,200,255,.9)' : 'rgba(120,140,180,.6)';
        ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, Y(c.h)); ctx.lineTo(Math.round(x) + 0.5, Y(c.l)); ctx.stroke();
        if (up) {
          var gr = ctx.createLinearGradient(0, t, 0, t + hgt);
          gr.addColorStop(0, '#dbe8ff'); gr.addColorStop(1, '#3f7bff');
          ctx.fillStyle = gr;
          if (isLive) { ctx.shadowColor = 'rgba(77,141,255,.9)'; ctx.shadowBlur = 12; }
          ctx.fillRect(x - bw / 2, t, bw, hgt); ctx.shadowBlur = 0;
        } else {
          ctx.fillStyle = '#060a13'; ctx.fillRect(x - bw / 2, t, bw, hgt);
          ctx.strokeRect(Math.round(x - bw / 2) + 0.5, Math.round(t) + 0.5, Math.max(1, Math.round(bw) - 1), Math.max(1, Math.round(hgt) - 1));
        }
      }
      for (i = Math.max(0, g0 - 1); i < n; i++) candle(data[i], X(i), false);
      candle(live, X(n), true);

      // last price line
      var yp = Math.round(Y(live.c)) + 0.5;
      ctx.strokeStyle = 'rgba(143,184,255,.4)'; ctx.setLineDash([2, 4]);
      ctx.beginPath(); ctx.moveTo(X(n), yp); ctx.lineTo(W, yp); ctx.stroke(); ctx.setLineDash([]);
    }

    function newFib(now) {
      // take the most extreme visible swings so the drag is long and makes sense
      var n = data.length - 1, g0 = n - slots, hiI = -1, loI = -1, hi = -1e9, lo = 1e9;
      for (var i = Math.max(0, g0 + 2); i < n - 4; i++) {
        if (data[i].h > hi) { hi = data[i].h; hiI = i; }
        if (data[i].l < lo) { lo = data[i].l; loI = i; }
      }
      if (hiI < 0 || loI < 0 || Math.abs(hiI - loI) < 8) { fibWait = 1500; return; }
      fib = { a: Math.min(hiI, loI) + shifted, b: Math.max(hiI, loI) + shifted, hi: hi, lo: lo, upFirst: hiI < loI, t0: now };
    }
    var T_DRAW = 900, T_LVL = 170, T_HOLD = 3400, T_FADE = 800;
    function drawFib(X, Y, now) {
      var t = now - fib.t0, total = T_DRAW + FIB.length * T_LVL + T_HOLD + T_FADE;
      var a = fib.a - shifted, b = fib.b - shifted;
      if (t > total || X(a) < -20) { fib = null; fibWait = 1800; return; }
      var alpha = t > total - T_FADE ? Math.max(0, (total - t) / T_FADE) : 1;
      var pa = fib.upFirst ? fib.hi : fib.lo, pb = fib.upFirst ? fib.lo : fib.hi;
      var p = Math.min(1, t / T_DRAW); p = 1 - Math.pow(1 - p, 3);
      var xa = X(a), ya = Y(pa), xb = X(b), yb = Y(pb);
      ctx.save(); ctx.globalAlpha = alpha;
      // the diagonal anchor line
      ctx.strokeStyle = 'rgba(219,232,255,.75)'; ctx.lineWidth = 1; ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.moveTo(xa, ya); ctx.lineTo(xa + (xb - xa) * p, ya + (yb - ya) * p); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(xa, ya, 3, 0, 6.2832); ctx.fill();
      if (p >= 1) { ctx.beginPath(); ctx.arc(xb, yb, 3, 0, 6.2832); ctx.fill(); }
      // retracement levels appear one after another
      ctx.font = '500 10px "Geist Mono", ui-monospace, monospace'; ctx.textBaseline = 'bottom'; ctx.textAlign = 'right';
      for (var i = 0; i < FIB.length; i++) {
        var lt = (t - T_DRAW - i * T_LVL) / 420;
        if (lt <= 0) break;
        lt = Math.min(1, lt);
        var v = pb + (pa - pb) * FIB[i], y = Math.round(Y(v)) + 0.5, key = FIB[i] === 0.618;
        ctx.strokeStyle = key ? 'rgba(219,232,255,.8)' : 'rgba(143,184,255,.38)';
        ctx.beginPath(); ctx.moveTo(xa, y); ctx.lineTo(xa + (W - xa) * lt, y); ctx.stroke();
        ctx.fillStyle = key ? 'rgba(243,246,252,' + lt + ')' : 'rgba(138,150,173,' + lt + ')';
        ctx.fillText(FIB[i].toFixed(3).replace(/0+$/, '').replace(/\.$/, '') || '0', W - 8, y - 3);
      }
      ctx.restore();
    }

    var CANDLE_MS = 1400;
    function frame(now) {
      if (!running) return;
      var dt = Math.min(64, now - (last || now)); last = now;
      frac += dt / CANDLE_MS;
      if (frac >= 1) { frac -= 1; push(); }
      if (!fib) { fibWait -= dt; if (fibWait <= 0) newFib(now); }
      draw(now);
      requestAnimationFrame(frame);
    }
    function start() { if (running || reduce || lowEnd) return; running = true; last = 0; requestAnimationFrame(frame); }
    function stop() { running = false; }

    size();
    if (reduce || lowEnd) { frac = 1; newFib(0); if (fib) fib.t0 = performance.now() - (T_DRAW + FIB.length * T_LVL + 600); }
    draw(performance.now());
    var rz = 0;
    window.addEventListener('resize', function () { cancelAnimationFrame(rz); rz = requestAnimationFrame(function () { size(); view.init = false; draw(performance.now()); }); }, { passive: true });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (e) { if (e[0].isIntersecting && !document.hidden) start(); else stop(); }, { threshold: 0.05 }).observe(cv);
    } else start();
    document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else start(); });
  })();

  /* ---------- 2. Lightbox for the MQL5 screenshot ---------- */
  (function lightbox() {
    var shot = document.getElementById('mql5Shot'), lb = document.getElementById('imgLightbox');
    if (!shot || !lb) return;
    var img = lb.querySelector('.lb-img'), btnClose = lb.querySelector('.lb-close');
    var scale = 1, tx = 0, ty = 0, hideT = 0;
    var pointers = new Map(), pinch = null, dragging = false, px = 0, py = 0, moved = false;

    function vals() { var a = []; pointers.forEach(function (p) { a.push(p); }); return a; }
    function dist(a) { return Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y); }
    function mid(a) { return { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 }; }
    function apply() { img.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + scale + ')'; }
    function reset() { scale = 1; tx = 0; ty = 0; apply(); }

    function open() {
      clearTimeout(hideT);
      img.src = shot.currentSrc || shot.src; img.alt = shot.alt || 'Tangkapan layar performa MQL5';
      reset();
      lb.classList.add('open');
      lb.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
      requestAnimationFrame(function () { requestAnimationFrame(function () { lb.classList.add('show'); btnClose.focus(); }); });
    }
    function close() {
      lb.classList.remove('show');
      lb.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
      pointers.clear(); pinch = null; dragging = false; moved = false;
      hideT = setTimeout(function () { lb.classList.remove('open'); img.removeAttribute('src'); }, 260);
      shot.focus({ preventScroll: true });
    }

    shot.classList.add('zoomable');
    shot.setAttribute('tabindex', '0');
    shot.setAttribute('role', 'button');
    shot.setAttribute('aria-label', 'Perbesar tangkapan layar performa MQL5');
    shot.addEventListener('click', open);
    shot.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });

    btnClose.addEventListener('click', close);
    lb.addEventListener('click', function (e) {
      if (moved) { moved = false; return; }      // just finished a drag/pinch: not a tap
      if (e.target === lb) close();              // tap on the dark area closes
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && lb.classList.contains('open')) close(); });

    // zoom: pinch (touch), wheel & double-click (desktop)
    lb.addEventListener('wheel', function (e) {
      if (!lb.classList.contains('show')) return;
      e.preventDefault();
      var f = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      scale = Math.min(8, Math.max(1, scale * f));
      if (scale === 1) { tx = 0; ty = 0; }
      apply();
    }, { passive: false });
    img.addEventListener('dblclick', function () { if (scale > 1.02) reset(); else { scale = 2.5; apply(); } });

    function down(e) {
      if (e.target.closest('.lb-close')) return;
      moved = false;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) {
        if (scale > 1) { dragging = true; px = e.clientX - tx; py = e.clientY - ty; img.classList.add('dragging'); }
      } else if (pointers.size === 2) {
        var a = vals();
        pinch = { d0: dist(a), s0: scale, m: mid(a), t: { x: tx, y: ty } };
        dragging = false; img.classList.remove('dragging');
      }
      if (e.pointerType !== 'mouse') e.preventDefault();
    }
    function move(e) {
      if (!pointers.has(e.pointerId)) return;
      var prev = pointers.get(e.pointerId);
      if (Math.abs(prev.x - e.clientX) + Math.abs(prev.y - e.clientY) > 4) moved = true;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size >= 2) {
        var a = vals(), m = mid(a);
        scale = Math.min(8, Math.max(1, pinch.s0 * dist(a) / pinch.d0));
        tx = pinch.t.x + (m.x - pinch.m.x);
        ty = pinch.t.y + (m.y - pinch.m.y);
        if (scale === 1) { tx = 0; ty = 0; }
        apply();
      } else if (dragging) { tx = e.clientX - px; ty = e.clientY - py; apply(); }
      if (e.pointerType !== 'mouse') e.preventDefault();
    }
    function up(e) {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (pointers.size === 1) {
        var r = vals()[0];
        dragging = scale > 1; px = r.x - tx; py = r.y - ty;
        img.classList.toggle('dragging', dragging);
      } else if (pointers.size === 0) { dragging = false; img.classList.remove('dragging'); }
    }
    lb.addEventListener('pointerdown', down);
    lb.addEventListener('pointermove', move);
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { lb.addEventListener(ev, up); });
  })();

  /* ---------- 3. Highlight the main button after scrolling to #join ---------- */
  (function joinPulse() {
    var btn = document.getElementById('joinBtn');
    if (!btn) return;
    function pulse() {
      if (reduce) return;
      btn.classList.remove('is-target');
      void btn.offsetWidth; // restart the animation
      btn.classList.add('is-target');
      setTimeout(function () { btn.classList.remove('is-target'); }, 2800);
    }
    var done = true, t = 0;
    function finish() { if (done) return; done = true; clearTimeout(t); pulse(); }
    document.querySelectorAll('[data-scroll-join]').forEach(function (el) {
      el.addEventListener('click', function () {
        var target = document.getElementById('join');
        if (!target) return;
        done = false;
        var d = Math.abs(target.getBoundingClientRect().top - window.innerHeight * 0.16);
        window.addEventListener('scrollend', finish, { once: true });
        clearTimeout(t);
        t = setTimeout(finish, Math.min(1400, Math.max(450, d * 0.6))); // fallback without scrollend
      });
    });
    if (location.hash === '#join') setTimeout(pulse, 400);
  })();

  /* ---------- 4. Phone dock: gone for good once the join card is reached or passed ---------- */
  (function dockEnd() {
    var dock = document.querySelector('.dock'), join = document.getElementById('join');
    if (!dock || !join || !('IntersectionObserver' in window)) return;
    new IntersectionObserver(function (e) {
      dock.classList.toggle('is-past', e[0].isIntersecting || e[0].boundingClientRect.top < 0);
    }, { threshold: [0, 0.15] }).observe(join);
  })();
})();
