/*
 * Hypnotrade — "Cara Kerja" brainwave.
 * One continuous wave that slows and deepens across four stages
 * (Beta → Alfa → Theta → Delta). A scan moves through the stages and
 * lights the matching card. Illustrative, not EEG data.
 * Pauses off-screen; draws a single still frame for reduced motion.
 */
(function () {
  'use strict';
  var NST = window.NST || {};
  var reduce = !!NST.reduceMotion;
  var root = document.getElementById('waves');
  var canvas = document.getElementById('brainwave');
  if (!root || !canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');
  var stages = Array.prototype.slice.call(root.querySelectorAll('.wstage'));

  // cycles per stage-width and relative amplitude: fast & shallow → slow & deep
  var FREQ = [11, 6, 3.2, 1.3];
  var AMP = [0.2, 0.36, 0.58, 0.86];
  var LOOP = 10000; // ms for the scan to cross all four stages

  var W = 0, H = 0, dpr = 1;
  function size() {
    var r = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function smooth(t) { return t * t * (3 - 2 * t); }
  // value of a per-stage table at position u (0..4), blended across boundaries
  function at(table, u) {
    var i = Math.min(3, Math.max(0, Math.floor(u))), f = u - i, blend = 0.22;
    if (f < blend && i > 0) return table[i - 1] + (table[i] - table[i - 1]) * smooth(0.5 + f / (2 * blend));
    if (f > 1 - blend && i < 3) return table[i] + (table[i + 1] - table[i]) * smooth((f - (1 - blend)) / (2 * blend));
    return table[i];
  }

  var pts = [];
  function build(time) {
    // integrate phase so the frequency can change without kinks
    var n = Math.max(120, Math.round(W / 2)), phase = 0, mid = H / 2, maxA = H * 0.4;
    var shift = time * 0.0026;
    pts.length = 0;
    for (var k = 0; k <= n; k++) {
      var u = k / n * 4;
      var f = at(FREQ, u), a = at(AMP, u) * maxA;
      phase += 2 * Math.PI * f * (4 / n);
      var y = Math.sin(phase - shift * (0.6 + f * 0.35));
      // Beta is "full of noise": a little jitter that dies away as the mind settles
      var noise = Math.max(0, 1 - u / 1.5);
      y += noise * 0.55 * Math.sin(phase * 2.7 + shift * 3.1) + noise * 0.3 * Math.sin(phase * 5.3 - shift * 2.2);
      pts.push(k / n * W, mid + y * a);
    }
  }
  function stroke(from, to) {
    ctx.beginPath();
    var started = false;
    for (var k = 0; k < pts.length; k += 2) {
      var x = pts[k];
      if (x < from || x > to) continue;
      if (!started) { ctx.moveTo(x, pts[k + 1]); started = true; } else ctx.lineTo(x, pts[k + 1]);
    }
    ctx.stroke();
  }

  var active = -1;
  function setActive(i) {
    if (i === active) return;
    active = i;
    stages.forEach(function (s, k) { s.classList.toggle('is-active', k === i); });
  }

  function draw(time, scan) {
    ctx.clearRect(0, 0, W, H);
    // stage dividers
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(160,190,255,.08)';
    for (var g = 1; g < 4; g++) { var gx = Math.round(W * g / 4) + 0.5; ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(0, Math.round(H / 2) + 0.5); ctx.lineTo(W, Math.round(H / 2) + 0.5); ctx.stroke();

    build(time);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';

    // the whole wave, quiet
    ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(143,184,255,.3)';
    stroke(0, W);

    if (scan < 0) { // still frame: everything lit
      ctx.lineWidth = 2; ctx.strokeStyle = '#9cc0ff'; ctx.shadowColor = 'rgba(77,141,255,.9)'; ctx.shadowBlur = 12;
      stroke(0, W); ctx.shadowBlur = 0;
      return;
    }
    // the stage being explained, bright
    var seg = Math.min(3, Math.floor(scan * 4));
    var x0 = W * seg / 4, x1 = W * (seg + 1) / 4, head = W * scan;
    var gr = ctx.createLinearGradient(x0, 0, x1, 0);
    gr.addColorStop(0, 'rgba(77,141,255,.0)'); gr.addColorStop(0.12, '#4d8dff'); gr.addColorStop(0.88, '#dbe8ff'); gr.addColorStop(1, 'rgba(219,232,255,0)');
    ctx.lineWidth = 2.25; ctx.strokeStyle = gr; ctx.shadowColor = 'rgba(77,141,255,.95)'; ctx.shadowBlur = 14;
    stroke(x0, x1); ctx.shadowBlur = 0;

    // scan line
    var hx = Math.round(head) + 0.5;
    var lg = ctx.createLinearGradient(0, 0, 0, H);
    lg.addColorStop(0, 'rgba(207,224,255,0)'); lg.addColorStop(0.5, 'rgba(207,224,255,.7)'); lg.addColorStop(1, 'rgba(207,224,255,0)');
    ctx.strokeStyle = lg; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(hx, 0); ctx.lineTo(hx, H); ctx.stroke();

    setActive(seg);
  }

  var running = false, t0 = 0, offset = 0;
  function frame(now) {
    if (!running) return;
    var t = now - t0 + offset;
    draw(t, (t % LOOP) / LOOP);
    requestAnimationFrame(frame);
  }
  function start() { if (running || reduce) return; running = true; t0 = performance.now(); requestAnimationFrame(frame); }
  function stop() { if (!running) return; running = false; offset += performance.now() - t0; }

  size();
  if (reduce) { stages.forEach(function (s) { s.classList.add('is-active'); }); draw(0, -1); }
  else draw(0, 0);
  window.addEventListener('resize', function () { size(); draw(offset, reduce ? -1 : (offset % LOOP) / LOOP); }, { passive: true });

  if (reduce) return;
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (e) { if (e[0].isIntersecting && !document.hidden) start(); else stop(); }, { threshold: 0.15 }).observe(canvas);
  } else start();
  document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else if (root.classList.contains('is-live')) start(); });
})();

/* Keep the mobile dock out of the way from the closing card to the end of the page
   (site.js only hides it while the closing card itself is on screen). */
(function () {
  'use strict';
  var dock = document.querySelector('.dock');
  if (!dock || !('IntersectionObserver' in window)) return;
  var seen = [];
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      var i = seen.indexOf(e.target);
      if (e.isIntersecting && i < 0) seen.push(e.target);
      if (!e.isIntersecting && i >= 0) seen.splice(i, 1);
    });
    dock.classList.toggle('is-end', seen.length > 0);
  });
  Array.prototype.forEach.call(document.querySelectorAll('.closing, .disclosure, .footer'), function (el) { io.observe(el); });
})();
