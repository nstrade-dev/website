/*
 * Private Mentoring — page-only behaviour.
 *   1. rank card tilts toward the pointer (as on the original page)
 *   2. mini equity sparkline inside the rank card (illustrative, drawn once)
 *   3. mobile dock steps aside at the pricing card and from the closing card onward
 */
(function () {
  'use strict';
  var NST = window.NST || {};
  var reduce = NST.reduceMotion;

  /* ---------- 1. pointer tilt ---------- */
  var wrap = document.getElementById('rankWrap');
  var card = document.getElementById('rankCard');
  if (wrap && card && !reduce && window.matchMedia('(hover: hover)').matches) {
    wrap.addEventListener('pointermove', function (e) {
      var r = wrap.getBoundingClientRect();
      var rx = ((e.clientY - r.top - r.height / 2) / r.height) * -10;
      var ry = ((e.clientX - r.left - r.width / 2) / r.width) * 10;
      wrap.classList.add('is-tilting');
      card.style.setProperty('--rx', rx.toFixed(2) + 'deg');
      card.style.setProperty('--ry', ry.toFixed(2) + 'deg');
    }, { passive: true });
    wrap.addEventListener('pointerleave', function () {
      wrap.classList.remove('is-tilting');
      card.style.setProperty('--rx', '0deg');
      card.style.setProperty('--ry', '0deg');
    });
  }

  /* ---------- 2. mini chart ---------- */
  var canvas = document.getElementById('miniChart');
  if (canvas && canvas.getContext) {
    var ctx = canvas.getContext('2d');
    // seeded walk with an upward drift — same picture on every load
    var seed = 2755;
    var rnd = function () { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    var N = 55, vals = [], v = 0.28;
    for (var i = 0; i < N; i++) { v += (rnd() - 0.36) * 0.09; v = Math.max(0.08, Math.min(0.92, v)); vals.push(v); }
    var W = 0, H = 0, started = false, t0 = 0;

    var size = function () {
      var r = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
      canvas.width = W * dpr; canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    var draw = function (p) {
      ctx.clearRect(0, 0, W, H);
      var n = Math.max(2, Math.round(p * N));
      var X = function (k) { return 2 + k * ((W - 8) / (N - 1)); };
      var Y = function (k) { return H - 4 - vals[k] * (H - 10); };
      var g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, 'rgba(77,141,255,.34)'); g.addColorStop(1, 'rgba(77,141,255,0)');
      ctx.beginPath(); ctx.moveTo(X(0), H); ctx.lineTo(X(0), Y(0));
      for (var k = 1; k < n; k++) ctx.lineTo(X(k), Y(k));
      ctx.lineTo(X(n - 1), H); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
      ctx.beginPath(); ctx.moveTo(X(0), Y(0));
      for (var j = 1; j < n; j++) ctx.lineTo(X(j), Y(j));
      ctx.strokeStyle = '#9cc0ff'; ctx.lineWidth = 1.5; ctx.lineJoin = 'round'; ctx.shadowColor = 'rgba(77,141,255,.9)'; ctx.shadowBlur = 8; ctx.stroke();
      ctx.shadowBlur = 12; ctx.beginPath(); ctx.arc(X(n - 1), Y(n - 1), 3, 0, 6.2832); ctx.fillStyle = '#fff'; ctx.fill(); ctx.shadowBlur = 0;
    };
    var frame = function (now) {
      if (!t0) t0 = now;
      var p = Math.min(1, (now - t0) / 1800), e = 1 - Math.pow(1 - p, 3);
      draw(e);
      if (p < 1) requestAnimationFrame(frame);
    };
    size();
    if (reduce) draw(1);
    else {
      draw(0.04);
      var go = function () { if (started) return; started = true; setTimeout(function () { requestAnimationFrame(frame); }, 700); };
      if ('IntersectionObserver' in window) new IntersectionObserver(function (en, io) { if (en[0].isIntersecting) { go(); io.disconnect(); } }, { threshold: 0.4 }).observe(canvas); else go();
    }
    window.addEventListener('resize', function () { size(); draw(started || reduce ? 1 : 0.04); }, { passive: true });
  }

  /* ---------- 3. dock: hide while a real CTA is on screen at the end ---------- */
  var dock = document.querySelector('.dock');
  var closing = document.querySelector('.closing');
  if (dock && closing && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (en) { dock.classList.toggle('is-end', en[0].isIntersecting || en[0].boundingClientRect.top < 0); }, { threshold: [0, 0.15] }).observe(closing);
  }
})();
