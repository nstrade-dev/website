/*
 * Home — hero cockpit. An illustrative chart that keeps drawing itself:
 * candles form, and every entry is framed by a stop-loss and a target first.
 * Not market data. Pauses off-screen, single still frame for reduced motion.
 */
(function () {
  'use strict';
  var NST = window.NST || {};
  var reduce = NST.reduceMotion;
  var wrap = document.getElementById('cockpit');
  var canvas = document.getElementById('chart');
  if (!wrap || !canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');

  /* scroll-driven tilt: tipped back, settles flat as you scroll into it */
  if (!reduce && NST.onFrame) {
    NST.onFrame(function (y, vh) {
      var r = wrap.getBoundingClientRect();
      var p = Math.min(1, Math.max(0, (r.top - vh * 0.18) / (vh * 0.62)));
      wrap.style.setProperty('--tilt', (p * 12).toFixed(2));
    });
    NST.requestFrame();
  }

  /* WIB clock */
  var clock = document.querySelector('[data-wib-clock]');
  function tick() {
    var d = new Date(Date.now() + 7 * 3600e3);
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    if (clock) clock.textContent = p(d.getUTCHours()) + '.' + p(d.getUTCMinutes()) + ' WIB';
  }
  tick(); setInterval(tick, 20000);

  /* seeded random so the first frame is always the same picture */
  var seed = 20170;
  function rnd() { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }

  var candles = [];       // {o,h,l,c}
  var price = 4040, trend = 0.55, regime = 0;
  function nextCandle() {
    if (--regime <= 0) { regime = 6 + Math.floor(rnd() * 10); trend = rnd() < 0.68 ? 0.4 + rnd() * 0.5 : -(0.3 + rnd() * 0.5); }
    var o = price;
    var body = (rnd() - 0.5 + trend * 0.42) * 3.4;
    var c = o + body;
    var h = Math.max(o, c) + rnd() * 1.6, l = Math.min(o, c) - rnd() * 1.6;
    price = c;
    return { o: o, h: h, l: l, c: c };
  }
  var MAX = 90;
  for (var i = 0; i < MAX; i++) candles.push(nextCandle());

  // the forming candle animates from open toward its final shape
  var forming = nextCandle(), formT = 0;
  var levels = null;       // {entry, sl, tp, at}
  function arm(back) {
    back = back || 0;
    var e = candles[candles.length - 1 - back].c, risk = 4.2;
    levels = { entry: e, sl: e - risk, tp: e + risk * 2, at: back, born: performance.now() };
  }
  arm(9);

  var W = 0, H = 0, dpr = 1;
  function size() {
    var r = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  var lo = 0, hi = 1;
  function draw(now) {
    var step = W < 520 ? 11 : 14, bw = step * 0.56;
    var padR = 64, padT = 22, padB = 22;
    var n = Math.min(candles.length, Math.floor((W - padR) / step));
    var vis = candles.slice(candles.length - n);
    var cur = { o: forming.o, c: forming.o + (forming.c - forming.o) * formT, h: 0, l: 0 };
    cur.h = Math.max(cur.o, cur.c) + (forming.h - Math.max(forming.o, forming.c)) * formT;
    cur.l = Math.min(cur.o, cur.c) - (Math.min(forming.o, forming.c) - forming.l) * formT;

    var tLo = Infinity, tHi = -Infinity;
    vis.concat([cur]).forEach(function (k) { if (k.l < tLo) tLo = k.l; if (k.h > tHi) tHi = k.h; });
    if (levels) { tLo = Math.min(tLo, levels.sl); tHi = Math.max(tHi, levels.tp); }
    var pad = (tHi - tLo) * 0.08; tLo -= pad; tHi += pad;
    lo += (tLo - lo) * (lo === 0 ? 1 : 0.08); hi += (tHi - hi) * (hi === 1 ? 1 : 0.08);
    var Y = function (v) { return padT + (hi - v) / (hi - lo) * (H - padT - padB); };

    ctx.clearRect(0, 0, W, H);

    // grid
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(160,190,255,.06)';
    for (var g = 1; g < 5; g++) { var gy = Math.round(padT + g * (H - padT - padB) / 5) + 0.5; ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke(); }
    for (var gx = W - padR; gx > 0; gx -= step * 8) { ctx.beginPath(); ctx.moveTo(Math.round(gx) + 0.5, 0); ctx.lineTo(Math.round(gx) + 0.5, H); ctx.stroke(); }

    // candles: up = azure → ice, down = hollow slate (brand palette, not red/green)
    var x0 = W - padR - (vis.length + 1) * step + step / 2;
    function candle(k, x, live) {
      var up = k.c >= k.o, yo = Y(k.o), yc = Y(k.c), top = Math.min(yo, yc), hgt = Math.max(1.5, Math.abs(yc - yo));
      ctx.strokeStyle = up ? 'rgba(160,200,255,.9)' : 'rgba(120,140,180,.55)';
      ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, Y(k.h)); ctx.lineTo(Math.round(x) + 0.5, Y(k.l)); ctx.stroke();
      if (up) {
        var gr = ctx.createLinearGradient(0, top, 0, top + hgt);
        gr.addColorStop(0, '#dbe8ff'); gr.addColorStop(1, '#3f7bff');
        ctx.fillStyle = gr;
        if (live) { ctx.shadowColor = 'rgba(77,141,255,.9)'; ctx.shadowBlur = 14; }
        ctx.fillRect(x - bw / 2, top, bw, hgt);
        ctx.shadowBlur = 0;
      } else {
        ctx.fillStyle = '#070b15'; ctx.fillRect(x - bw / 2, top, bw, hgt);
        ctx.strokeRect(Math.round(x - bw / 2) + 0.5, Math.round(top) + 0.5, Math.round(bw) - 1, Math.max(1, Math.round(hgt) - 1));
      }
    }
    vis.forEach(function (k, i) { candle(k, x0 + i * step, false); });
    var xLive = x0 + vis.length * step;
    candle(cur, xLive, true);

    // structure: entry, stop-loss and target are drawn the moment a position opens
    if (levels) {
      var age = Math.min(1, (now - levels.born) / 900);
      var xs = Math.max(0, xLive - levels.at * step);
      var rows = [['TP', levels.tp, '88,224,165'], ['ENTRY', levels.entry, '219,232,255'], ['SL', levels.sl, '255,122,133']];
      // zones
      ctx.fillStyle = 'rgba(88,224,165,' + (0.06 * age) + ')'; ctx.fillRect(xs, Y(levels.tp), (W - xs) * age, Y(levels.entry) - Y(levels.tp));
      ctx.fillStyle = 'rgba(255,122,133,' + (0.06 * age) + ')'; ctx.fillRect(xs, Y(levels.entry), (W - xs) * age, Y(levels.sl) - Y(levels.entry));
      ctx.font = '500 10px "Geist Mono", ui-monospace, monospace'; ctx.textBaseline = 'middle';
      rows.forEach(function (r) {
        var y = Math.round(Y(r[1])) + 0.5;
        ctx.setLineDash(r[0] === 'ENTRY' ? [] : [4, 5]);
        ctx.strokeStyle = 'rgba(' + r[2] + ',' + (0.75 * age) + ')';
        ctx.beginPath(); ctx.moveTo(xs, y); ctx.lineTo(xs + (W - xs) * age, y); ctx.stroke();
        ctx.setLineDash([]);
        var tw = ctx.measureText(r[0]).width + 12;
        ctx.globalAlpha = age;
        ctx.fillStyle = 'rgba(' + r[2] + ',.16)'; ctx.strokeStyle = 'rgba(' + r[2] + ',.6)';
        roundRect(W - tw - 8, y - 9.5, tw, 19, 5); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgb(' + r[2] + ')'; ctx.fillText(r[0], W - tw - 2, y + 0.5);
        ctx.globalAlpha = 1;
      });
      // entry marker
      ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(77,141,255,1)'; ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.arc(xs, Y(levels.entry), 3.5 * age, 0, 6.2832); ctx.fill(); ctx.shadowBlur = 0;
    }

    // live price line
    var yp = Math.round(Y(cur.c)) + 0.5;
    ctx.strokeStyle = 'rgba(143,184,255,.35)'; ctx.setLineDash([2, 4]);
    ctx.beginPath(); ctx.moveTo(xLive, yp); ctx.lineTo(W - padR + 6, yp); ctx.stroke(); ctx.setLineDash([]);
  }
  function roundRect(x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  var running = false, last = 0;
  var DUR = 1500; // ms per candle
  function frame(now) {
    if (!running) return;
    var dt = Math.min(64, now - (last || now)); last = now;
    formT += dt / DUR;
    if (formT >= 1) {
      candles.push(forming); if (candles.length > MAX) candles.shift();
      forming = nextCandle(); formT = 0;
      if (levels) {
        levels.at++;
        var c = candles[candles.length - 1].c;
        if (c >= levels.tp || c <= levels.sl || levels.at > 26) arm();
      }
    }
    draw(now);
    requestAnimationFrame(frame);
  }
  function start() { if (running || reduce) return; running = true; last = 0; requestAnimationFrame(frame); }
  function stop() { running = false; }

  size(); formT = reduce ? 1 : 0;
  if (reduce) { levels.born = -1e4; }
  draw(performance.now());
  window.addEventListener('resize', function () { size(); draw(performance.now()); }, { passive: true });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (e) { if (e[0].isIntersecting && !document.hidden) start(); else stop(); }, { threshold: 0.05 }).observe(canvas);
  } else start();
  document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else start(); });
})();
