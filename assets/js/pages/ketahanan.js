/*
 * Kalkulator Ketahanan Dana — risk engine ported 1:1 from the live site
 * (compute, scan for stop-out / margin-level / loss thresholds, break-even,
 * localStorage key and data shape). Only the markup it renders changed.
 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var ico = function (ref) { return '<svg class="ico" aria-hidden="true"><use href="' + ref + '"/></svg>'; };
  var LS = 'nstrade_ketahanan_v1';

  var PRESETS = {
    'XAUUSD': { contractSize: 100, pipSize: 0.01, digits: 2, marketPrice: 3500, plMode: 'usd', marginMode: 'price', marginRate: 0 },
    'EURUSD': { contractSize: 100000, pipSize: 0.0001, digits: 5, marketPrice: 1.0850, plMode: 'usd', marginMode: 'price', marginRate: 0 },
    'GBPUSD': { contractSize: 100000, pipSize: 0.0001, digits: 5, marketPrice: 1.2700, plMode: 'usd', marginMode: 'price', marginRate: 0 },
    'USDJPY': { contractSize: 100000, pipSize: 0.01, digits: 3, marketPrice: 150.00, plMode: 'jpyOwn', marginMode: 'fixed', marginRate: 1 },
    'GBPJPY': { contractSize: 100000, pipSize: 0.01, digits: 3, marketPrice: 190.00, plMode: 'jpyRef', marginMode: 'fixed', marginRate: 1.27 },
    'AUDUSD': { contractSize: 100000, pipSize: 0.0001, digits: 5, marketPrice: 0.6600, plMode: 'usd', marginMode: 'price', marginRate: 0 },
    'US30': { contractSize: 1, pipSize: 1, digits: 1, marketPrice: 39000, plMode: 'usd', marginMode: 'price', marginRate: 0 },
    'NAS100': { contractSize: 1, pipSize: 1, digits: 2, marketPrice: 18000, plMode: 'usd', marginMode: 'price', marginRate: 0 },
    'Custom': { contractSize: 100000, pipSize: 0.0001, digits: 5, marketPrice: 1.0000, plMode: 'usd', marginMode: 'price', marginRate: 0 }
  };

  var STATE = {
    acct: { balance: 10000, leverage: 500, stopout: 50, margincall: 100, currency: 'USD', refUSDJPY: 150, refGBPUSD: 1.27 },
    symbols: JSON.parse(JSON.stringify(PRESETS)),
    positions: [],
    sim: {},
    focus: null
  };

  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(LS));
      if (s) {
        STATE = Object.assign(STATE, s);
        STATE.acct = Object.assign({ balance: 10000, leverage: 500, stopout: 50, margincall: 100, currency: 'USD', refUSDJPY: 150, refGBPUSD: 1.27 }, s.acct || {});
        for (var k in PRESETS) if (!STATE.symbols[k]) STATE.symbols[k] = JSON.parse(JSON.stringify(PRESETS[k]));
      }
    } catch (e) {}
    // migrasi: refresh harga gold lama (2350) ke default baru 3500 jika belum diubah user
    if (STATE.symbols.XAUUSD && STATE.symbols.XAUUSD.marketPrice === 2350) STATE.symbols.XAUUSD.marketPrice = 3500;
    if (STATE.sim.XAUUSD === 2350) STATE.sim.XAUUSD = 3500;
    if (STATE.positions.length === 0) {
      STATE.positions = [{ id: uid(), symbol: 'XAUUSD', type: 'Buy', lot: 0.5, entry: 3500, swap: 0, commission: 0, notes: '' }];
    }
  }
  function save() { try { localStorage.setItem(LS, JSON.stringify(STATE)); } catch (e) {} }
  function uid() { return Math.random().toString(36).slice(2, 9); }
  // terima koma maupun titik sebagai pemisah desimal (keyboard mobile pakai ",")
  function parseNum(v) {
    if (v == null) return 0;
    v = String(v).trim().replace(/\s/g, '');
    if (v === '') return 0;
    var hasDot = v.indexOf('.') > -1, hasCom = v.indexOf(',') > -1;
    if (hasDot && hasCom) {
      if (v.lastIndexOf(',') > v.lastIndexOf('.')) v = v.replace(/\./g, '').replace(',', '.'); // 1.234,56 -> koma desimal
      else v = v.replace(/,/g, '');                                                             // 1,234.56 -> titik desimal
    } else if (hasCom) {
      v = (v.split(',').length - 1) === 1 ? v.replace(',', '.') : v.replace(/,/g, '');
    }
    var n = parseFloat(v);
    return isNaN(n) ? 0 : n;
  }

  function simPrice(sym) { if (STATE.sim[sym] == null) STATE.sim[sym] = STATE.symbols[sym] ? STATE.symbols[sym].marketPrice : 0; return STATE.sim[sym]; }
  function plConv(sym, priceForSym) {
    var s = STATE.symbols[sym];
    if (s.plMode === 'usd') return 1;
    if (s.plMode === 'jpyOwn') return priceForSym > 0 ? 1 / priceForSym : 0;
    if (s.plMode === 'jpyRef') return STATE.acct.refUSDJPY > 0 ? 1 / STATE.acct.refUSDJPY : 0;
    return 1;
  }
  function marginRate(sym, priceForSym) {
    var s = STATE.symbols[sym];
    return s.marginMode === 'price' ? priceForSym : (s.marginRate || 0);
  }
  function fmt(n, d) {
    if (d === undefined) d = 2;
    if (!isFinite(n)) return '∞'; if (n == null || isNaN(n)) return '—';
    return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function money(n, d) { if (d === undefined) d = 2; return (n < 0 ? '-' : '') + fmt(Math.abs(n), d); }
  function priceFmt(sym, p) { var s = STATE.symbols[sym]; return fmt(p, s ? s.digits : 2); }

  function compute(priceMap) {
    var a = STATE.acct, lev = a.leverage || 1;
    var floatPL = 0, used = 0, lotBuy = 0, lotSell = 0;
    var rows = [];
    STATE.positions.forEach(function (p) {
      var s = STATE.symbols[p.symbol]; if (!s) return;
      var price = (priceMap && priceMap[p.symbol] != null) ? priceMap[p.symbol] : simPrice(p.symbol);
      var dir = p.type === 'Buy' ? 1 : -1;
      var conv = plConv(p.symbol, price);
      var diff = (price - p.entry) * dir;
      var plQuote = diff * s.contractSize * (p.lot || 0);
      var pl = plQuote * conv + (p.swap || 0) - (p.commission || 0);
      var mr = marginRate(p.symbol, price);
      var mgn = s.contractSize * (p.lot || 0) * mr / lev;
      var pipVal = s.contractSize * (p.lot || 0) * conv * s.pipSize;
      floatPL += pl; used += mgn;
      if (dir > 0) lotBuy += (p.lot || 0); else lotSell += (p.lot || 0);
      rows.push({ p: p, s: s, price: price, pl: pl, mgn: mgn, pipVal: pipVal, dir: dir, pipDist: (price - p.entry) / s.pipSize });
    });
    var equity = a.balance + floatPL;
    var free = equity - used;
    var ml = used > 0 ? equity / used * 100 : Infinity;
    rows.forEach(function (r) { r.riskShare = used > 0 ? r.mgn / used * 100 : 0; });
    return { floatPL: floatPL, used: used, equity: equity, free: free, ml: ml, lotBuy: lotBuy, lotSell: lotSell, rows: rows };
  }

  function riskClass(ml) {
    var so = STATE.acct.stopout;
    if (ml <= so) return { c: 'r-crit', t: 'Stop Out / MC' };
    if (ml <= 100) return { c: 'r-crit', t: 'Critical' };
    if (ml <= 150) return { c: 'r-crit', t: 'Sangat Berbahaya' };
    if (ml <= 300) return { c: 'r-danger', t: 'Berbahaya' };
    if (ml <= 500) return { c: 'r-warn', t: 'Waspada' };
    return { c: 'r-safe', t: 'Aman' };
  }
  // colour carries the risk class: ok → caution → bad
  var TONE = { 'r-safe': 'ok', 'r-warn': 'caution', 'r-danger': 'bad', 'r-crit': 'bad' };

  function scanSymbol(sym) {
    var s = STATE.symbols[sym]; if (!s) return null;
    var base = simPrice(sym), bal = STATE.acct.balance, so = STATE.acct.stopout;
    var others = {}; for (var k in STATE.sim) others[k] = STATE.sim[k];
    var metricsAt = function (px) { var pm = Object.assign({}, others); pm[sym] = px; return compute(pm); };
    var cur = metricsAt(base);
    var targets = {
      loss50: { test: function (m) { return m.floatPL <= -0.5 * bal; } },
      loss80: { test: function (m) { return m.floatPL <= -0.8 * bal; } },
      ml100: { test: function (m) { return m.ml <= 100; } },
      so: { test: function (m) { return m.ml <= so; } }
    };
    var res = {};
    ['down', 'up'].forEach(function (dirName) {
      var sign = dirName === 'down' ? -1 : 1;
      var span = base * 0.9;
      var steps = 4000; var step = span / steps;
      var prev = cur, prevPx = base;
      for (var i = 1; i <= steps; i++) {
        var px = base + sign * step * i; if (px <= 0) break;
        var m = metricsAt(px);
        ['loss50', 'loss80', 'ml100', 'so'].forEach(function (key) {
          if (res[key]) return;
          if (!targets[key].test(prev) && targets[key].test(m)) {
            res[key] = { price: interpCross(key, prevPx, px, prev, m), side: dirName };
          }
        });
        prev = m; prevPx = px;
        if (res.so && res.ml100 && res.loss50 && res.loss80) break;
      }
    });
    res.be = breakEven(sym);
    res.cur = cur; res.base = base;
    return res;
  }
  function interpCross(key, p0, p1, m0, m1) {
    var bal = STATE.acct.balance, so = STATE.acct.stopout;
    var f = function (m) {
      if (key === 'loss50') return m.floatPL + 0.5 * bal;
      if (key === 'loss80') return m.floatPL + 0.8 * bal;
      if (key === 'ml100') return m.ml - 100;
      if (key === 'so') return m.ml - so;
    };
    var f0 = f(m0), f1 = f(m1); if (f0 === f1) return p1;
    return p0 + (p1 - p0) * (f0 / (f0 - f1));
  }
  function breakEven(sym) {
    var s = STATE.symbols[sym];
    var A = 0, B = 0, sc = 0;
    STATE.positions.forEach(function (p) {
      if (p.symbol !== sym) return;
      var dir = p.type === 'Buy' ? 1 : -1;
      var conv = plConv(sym, simPrice(sym));
      var k = conv * s.contractSize * (p.lot || 0) * dir;
      A += k; B += k * p.entry; sc += (p.swap || 0) - (p.commission || 0);
    });
    if (Math.abs(A) < 1e-12) return null;
    return (B - sc) / A;
  }

  function syncInputs() {
    $('balance').value = STATE.acct.balance; $('leverage').value = STATE.acct.leverage;
    $('stopout').value = STATE.acct.stopout; $('margincall').value = STATE.acct.margincall;
    $('currency').value = STATE.acct.currency; $('refUSDJPY').value = STATE.acct.refUSDJPY; $('refGBPUSD').value = STATE.acct.refGBPUSD;
    $('ccyTag').textContent = STATE.acct.currency;
  }
  function usedSymbols() {
    var out = [];
    STATE.positions.forEach(function (p) { if (out.indexOf(p.symbol) < 0) out.push(p.symbol); });
    return out;
  }

  function renderFocus() {
    var syms = usedSymbols();
    var sel = $('focusSym'); sel.innerHTML = '';
    syms.forEach(function (s) { var o = document.createElement('option'); o.value = s; o.textContent = s; sel.appendChild(o); });
    if (!STATE.focus || syms.indexOf(STATE.focus) < 0) STATE.focus = syms[0] || null;
    if (STATE.focus) sel.value = STATE.focus;
  }

  function renderDash() {
    var m = compute();
    var cur = STATE.acct.currency;
    $('m_equity').innerHTML = money(m.equity) + ' <i>' + cur + '</i>';
    $('m_equity').className = 'readout__value num' + (m.equity >= STATE.acct.balance ? '' : ' text-bad');
    var fl = $('m_float'); fl.textContent = money(m.floatPL); fl.className = 'num ' + (m.floatPL >= 0 ? 'text-ok' : 'text-bad');
    $('eqAccent').className = 'eq__accent ' + (m.floatPL >= 0 ? 'is-ok' : 'is-bad');
    $('m_ml').textContent = isFinite(m.ml) ? fmt(m.ml, 1) + ' %' : '∞';
    $('m_free').textContent = money(m.free);
    $('m_used').textContent = money(m.used);
    $('s_bal').textContent = money(STATE.acct.balance);
    $('s_npos').textContent = STATE.positions.length;
    $('s_net').textContent = fmt(m.lotBuy - m.lotSell, 2);
    $('s_buy').textContent = fmt(m.lotBuy, 2);
    $('s_sell').textContent = fmt(m.lotSell, 2);
    var pipv = 0; if (STATE.focus) { m.rows.filter(function (r) { return r.p.symbol === STATE.focus; }).forEach(function (r) { pipv += r.pipVal * r.dir; }); }
    $('s_pip').textContent = money(pipv);
    var rk = riskClass(m.ml);
    var badgeText = rk.t + (isFinite(m.ml) ? ' · ' + fmt(m.ml, 0) + '%' : '');
    var b = $('riskBadge'); b.className = 'pill pill--' + TONE[rk.c] + (rk.c === 'r-crit' ? ' is-crit' : ''); b.innerHTML = '<span class="dot"></span>' + badgeText;
    $('resbarK').textContent = 'Margin Level · Equity ' + money(m.equity);
    var rv = $('resbarV'); rv.textContent = badgeText; rv.className = 'resbar__v text-' + TONE[rk.c];
    return m;
  }

  function renderResi() {
    var sym = STATE.focus;
    $('resiSymTag').textContent = sym || '—'; $('chartSymTag').textContent = sym || '—'; $('resiSymName').textContent = sym || '—';
    var list = $('resiList');
    if (!sym) { list.innerHTML = '<p class="field__hint">Belum ada posisi.</p>'; $('gFill').style.setProperty('--at', '0%'); return null; }
    var r = scanSymbol(sym); var s = STATE.symbols[sym];
    var items = [
      { key: 'be', lab: 'Break-even', sw: 'be' },
      { key: 'loss50', lab: 'Floating loss 50% balance', sw: 'loss' },
      { key: 'loss80', lab: 'Floating loss 80% balance', sw: 'loss' },
      { key: 'ml100', lab: 'Margin Level 100%', sw: 'so' },
      { key: 'so', lab: 'Stop Out (' + STATE.acct.stopout + '%)', sw: 'so' }
    ];
    var html = '';
    items.forEach(function (it) {
      var pxObj = it.key === 'be' ? (r.be != null ? { price: r.be } : null) : r[it.key];
      var pstr = '—', dstr = '';
      if (pxObj && isFinite(pxObj.price)) {
        pstr = priceFmt(sym, pxObj.price);
        var pips = Math.abs(pxObj.price - r.base) / s.pipSize;
        var arrow = pxObj.price < r.base ? '↓' : '↑';
        dstr = arrow + ' ' + fmt(pips, 0) + ' pip dari harga kini';
        if (it.key === 'be') dstr = (pxObj.price < r.base ? '↓' : '↑') + ' ' + fmt(pips, 0) + ' pip';
      } else if (it.key === 'be' && r.be == null) { pstr = 'hedged'; dstr = 'net lot 0 di ' + sym; }
      else { pstr = 'aman'; dstr = 'tidak tercapai di rentang ±90%'; }
      html += '<div class="resi__row"><div class="resi__k"><span class="sw sw--' + it.sw + '"></span>' + it.lab + '</div>'
        + '<div class="resi__v"><b class="num">' + pstr + '</b><i>' + dstr + '</i></div></div>';
    });
    list.innerHTML = html;
    var soPx = r.so ? r.so.price : null;
    var pct = 100;
    if (soPx && isFinite(soPx)) {
      var dist = Math.abs(soPx - r.base);
      var ref = r.loss50 && isFinite(r.loss50.price) ? Math.abs(soPx - r.loss50.price) + dist : dist * 2;
      pct = Math.max(4, Math.min(100, dist / ref * 100));
    }
    var g = $('gFill'); g.style.setProperty('--at', pct + '%'); g.dataset.pct = String(pct);
    g.className = 'is-' + TONE[riskClass(r.cur.ml).c];
    return r;
  }

  /* chart: same maths as the original, drawn in the system palette */
  var C = { grid: 'rgba(160,190,255,.08)', axis: '#8a96ad', eq: '#4d8dff', ml: '#dbe8ff', now: 'rgba(243,246,252,.9)', be: 'rgba(138,150,173,.9)', loss: 'rgba(242,197,114,', so: 'rgba(255,122,133,' };
  function renderChart(resi) {
    var cv = $('chart'); var sym = STATE.focus;
    var dpr = window.devicePixelRatio || 1;
    var cssW = cv.clientWidth || cv.parentNode.clientWidth; var cssH = cv.clientHeight || 300;
    cv.width = cssW * dpr; cv.height = cssH * dpr;
    var ctx = cv.getContext('2d'); ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssW, cssH);
    if (!sym || !resi) { return; }
    var s = STATE.symbols[sym], base = resi.base;
    var lo = base * 0.4, hi = base * 1.6;
    var marks = [resi.be, resi.loss50 && resi.loss50.price, resi.loss80 && resi.loss80.price, resi.ml100 && resi.ml100.price, resi.so && resi.so.price]
      .filter(function (v) { return v != null && isFinite(v); });
    marks.forEach(function (v) { lo = Math.min(lo, v); hi = Math.max(hi, v); });
    lo = Math.min(lo, base); hi = Math.max(hi, base);
    var pad = (hi - lo) * 0.08; lo -= pad; hi += pad; if (lo < 0) lo = 0;
    var others = {}; for (var k in STATE.sim) others[k] = STATE.sim[k];
    var N = 120; var xs = [], eq = [], mls = [];
    for (var i = 0; i <= N; i++) {
      var px = lo + (hi - lo) * i / N; var pm = Object.assign({}, others); pm[sym] = px;
      var m = compute(pm); xs.push(px); eq.push(m.equity); mls.push(isFinite(m.ml) ? m.ml : null);
    }
    var L = cssW < 520 ? 46 : 58, R = cssW < 520 ? 40 : 50, T = 14, B = 28, W = cssW - L - R, H = cssH - T - B;
    var eqMin = Math.min.apply(null, eq.concat([0])), eqMax = Math.max.apply(null, eq.concat([STATE.acct.balance]));
    var mlValid = mls.filter(function (v) { return v != null && v < 2000; });
    var mlMax = Math.min(2000, Math.max.apply(null, [600].concat(mlValid))); var mlMin = 0;
    var X = function (px) { return L + (px - lo) / (hi - lo) * W; };
    var Yeq = function (v) { return T + H - (v - eqMin) / (eqMax - eqMin || 1) * H; };
    var Yml = function (v) { return T + H - (v - mlMin) / (mlMax - mlMin || 1) * H; };
    ctx.strokeStyle = C.grid; ctx.lineWidth = 1; ctx.font = '10px "Geist Mono", ui-monospace, monospace';
    for (var gi = 0; gi <= 4; gi++) {
      var y = Math.round(T + H * gi / 4) + 0.5; ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(L + W, y); ctx.stroke();
      var ev = eqMax - (eqMax - eqMin) * gi / 4; ctx.fillStyle = C.axis; ctx.textAlign = 'right'; ctx.fillText(Math.round(ev), L - 6, y + 3);
      var mv = mlMax - (mlMax - mlMin) * gi / 4; ctx.textAlign = 'left'; ctx.fillStyle = C.ml; ctx.fillText(Math.round(mv), L + W + 6, y + 3);
    }
    var vline = function (px, col, dash) { if (px == null || !isFinite(px) || px < lo || px > hi) return; ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = 1.5; if (dash) ctx.setLineDash(dash); ctx.beginPath(); ctx.moveTo(X(px), T); ctx.lineTo(X(px), T + H); ctx.stroke(); ctx.restore(); };
    vline(resi.loss50 && resi.loss50.price, C.loss + '.55)', [4, 3]);
    vline(resi.loss80 && resi.loss80.price, C.loss + '.9)', [4, 3]);
    vline(resi.ml100 && resi.ml100.price, C.so + '.6)', [2, 2]);
    vline(resi.so && resi.so.price, C.so + '.98)', null);
    vline(resi.be, C.be, [2, 3]);
    vline(base, C.now, null);
    // equity: filled area under a glowing line
    var grad = ctx.createLinearGradient(0, T, 0, T + H); grad.addColorStop(0, 'rgba(77,141,255,.22)'); grad.addColorStop(1, 'rgba(77,141,255,0)');
    ctx.beginPath(); xs.forEach(function (px, i) { var x = X(px), yy = Yeq(eq[i]); i ? ctx.lineTo(x, yy) : ctx.moveTo(x, yy); });
    ctx.lineTo(X(xs[N]), T + H); ctx.lineTo(X(xs[0]), T + H); ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
    ctx.save(); ctx.shadowColor = 'rgba(77,141,255,.9)'; ctx.shadowBlur = 10;
    ctx.strokeStyle = C.eq; ctx.lineWidth = 2.5; ctx.beginPath();
    xs.forEach(function (px, i) { var x = X(px), yy = Yeq(eq[i]); i ? ctx.lineTo(x, yy) : ctx.moveTo(x, yy); }); ctx.stroke(); ctx.restore();
    ctx.strokeStyle = C.ml; ctx.lineWidth = 1.5; ctx.beginPath(); var started = false;
    xs.forEach(function (px, i) { if (mls[i] == null) { started = false; return; } var x = X(px), yy = Yml(Math.min(mls[i], mlMax)); if (!started) { ctx.moveTo(x, yy); started = true; } else ctx.lineTo(x, yy); }); ctx.stroke();
    ctx.fillStyle = C.axis; ctx.textAlign = 'center';
    var ticks = cssW < 520 ? 2 : 4;
    for (var ti = 0; ti <= ticks; ti++) { var tp = lo + (hi - lo) * ti / ticks; ctx.fillText(fmt(tp, s.digits), X(tp), T + H + 18); }
  }

  function renderSim() {
    var box = $('simBox'); var syms = usedSymbols();
    $('simEmpty').hidden = !!syms.length;
    box.innerHTML = '';
    syms.forEach(function (sym) {
      var s = STATE.symbols[sym]; var cur = simPrice(sym); var mkt = s.marketPrice;
      var lo = mkt * 0.85, hi = mkt * 1.15;
      var d = document.createElement('div'); d.className = 'sim';
      d.innerHTML =
        '<div class="sim__top"><span class="sim__sym">' + sym + '</span><span class="sim__px num" data-px="' + sym + '">' + priceFmt(sym, cur) + '</span></div>'
        + '<input class="range range--center" type="range" min="' + lo + '" max="' + hi + '" step="' + (s.pipSize) + '" value="' + cur + '" data-sim="' + sym + '" aria-label="Harga simulasi ' + sym + '">'
        + '<div class="meter__scale sim__ends"><span>' + fmt(lo, s.digits) + '</span><span>market ' + fmt(mkt, s.digits) + '</span><span>' + fmt(hi, s.digits) + '</span></div>'
        + '<div class="sim__set"><input class="input" type="text" inputmode="decimal" autocomplete="off" data-simnum="' + sym + '" value="' + cur + '" aria-label="Harga simulasi ' + sym + ' (angka)">'
        + '<button class="btn btn--ghost btn--sm" type="button" data-reset="' + sym + '">Reset ke market</button></div>';
      box.appendChild(d);
    });
    Array.prototype.forEach.call(box.querySelectorAll('[data-sim]'), function (r) {
      r.addEventListener('input', function (e) {
        var sym = e.target.dataset.sim; STATE.sim[sym] = parseFloat(e.target.value);
        box.querySelector('[data-px="' + sym + '"]').textContent = priceFmt(sym, STATE.sim[sym]);
        var ni = box.querySelector('[data-simnum="' + sym + '"]'); if (ni) ni.value = STATE.sim[sym];
        refresh(true);
      });
    });
    Array.prototype.forEach.call(box.querySelectorAll('[data-simnum]'), function (r) {
      r.addEventListener('input', function (e) {
        var sym = e.target.dataset.simnum; var raw = e.target.value; if (raw.trim() === '') return; var v = parseNum(raw); if (isNaN(v)) return;
        STATE.sim[sym] = v; var rg = box.querySelector('[data-sim="' + sym + '"]'); if (rg) rg.value = v;
        box.querySelector('[data-px="' + sym + '"]').textContent = priceFmt(sym, v); refresh(true);
      });
    });
    Array.prototype.forEach.call(box.querySelectorAll('[data-reset]'), function (b) {
      b.addEventListener('click', function (e) {
        var sym = e.currentTarget.dataset.reset; STATE.sim[sym] = STATE.symbols[sym].marketPrice; renderSim(); refresh(true);
      });
    });
  }

  function renderTable() {
    var m = compute(); var body = $('posBody'); body.innerHTML = '';
    m.rows.forEach(function (r) {
      var tr = document.createElement('tr');
      tr.innerHTML = '<td>' + r.p.symbol + '</td>'
        + '<td><span class="pill ' + (r.dir > 0 ? 'pill--blue' : 'pill--sell') + '">' + r.p.type + '</span></td>'
        + '<td class="is-num">' + fmt(r.p.lot, 2) + '</td>'
        + '<td class="is-num">' + priceFmt(r.p.symbol, r.p.entry) + '</td>'
        + '<td class="is-num">' + priceFmt(r.p.symbol, r.price) + '</td>'
        + '<td class="is-num ' + (r.pl >= 0 ? 'text-ok' : 'text-bad') + '">' + money(r.pl) + '</td>'
        + '<td class="is-num">' + fmt(r.pipDist, 0) + '</td>'
        + '<td class="is-num">' + money(Math.abs(r.pipVal)) + '</td>'
        + '<td class="is-num">' + money(r.mgn) + '</td>'
        + '<td class="is-num">' + fmt(r.riskShare, 0) + '%</td>'
        + '<td><button class="del" type="button" data-del="' + r.p.id + '" aria-label="Hapus posisi ' + r.p.symbol + '">' + ico('#i-x') + '</button></td>';
      body.appendChild(tr);
    });
    Array.prototype.forEach.call(body.querySelectorAll('[data-del]'), function (x) {
      x.addEventListener('click', function (e) {
        var id = e.currentTarget.dataset.del;
        STATE.positions = STATE.positions.filter(function (p) { return p.id !== id; }); fullRender();
      });
    });
  }

  function field(label, control) { return '<label class="field"><span class="field__label">' + label + '</span>' + control + '</label>'; }
  function txt(attrs, value, mode) { return '<input class="input" type="text" inputmode="' + (mode || 'decimal') + '" autocomplete="off" ' + attrs + ' value="' + value + '">'; }

  function renderPosEditors() {
    var box = $('posEditors'); box.innerHTML = '';
    STATE.positions.forEach(function (p, idx) {
      var d = document.createElement('div'); d.className = 'posedit';
      var opts = Object.keys(STATE.symbols).map(function (s) { return '<option ' + (s === p.symbol ? 'selected' : '') + '>' + s + '</option>'; }).join('');
      d.innerHTML =
        '<div class="posedit__head"><span class="kicker">Posisi ' + (idx + 1) + '</span>'
        + '<button class="del del--text" type="button" data-delp="' + p.id + '">Hapus ' + ico('#i-x') + '</button></div>'
        + '<div class="fields fields--3">'
        + field('Symbol', '<select class="select" data-f="symbol" data-id="' + p.id + '">' + opts + '</select>')
        + field('Tipe', '<select class="select" data-f="type" data-id="' + p.id + '"><option ' + (p.type === 'Buy' ? 'selected' : '') + '>Buy</option><option ' + (p.type === 'Sell' ? 'selected' : '') + '>Sell</option></select>')
        + field('Lot', txt('data-f="lot" data-id="' + p.id + '"', p.lot))
        + field('Entry Price', txt('data-f="entry" data-id="' + p.id + '"', p.entry))
        + field('Swap', txt('data-f="swap" data-id="' + p.id + '"', (p.swap || 0)))
        + field('Commission', txt('data-f="commission" data-id="' + p.id + '"', (p.commission || 0)))
        + '</div>'
        + '<div class="fields">' + field('Notes', '<input class="input" type="text" data-f="notes" data-id="' + p.id + '" value="' + (p.notes || '').replace(/"/g, '&quot;') + '">') + '</div>';
      box.appendChild(d);
    });
    Array.prototype.forEach.call(box.querySelectorAll('[data-f]'), function (el) {
      el.addEventListener('input', function (e) {
        var id = e.target.dataset.id, f = e.target.dataset.f;
        var p = null; STATE.positions.forEach(function (x) { if (x.id === id) p = x; }); if (!p) return;
        var v = e.target.value; if (['lot', 'entry', 'swap', 'commission'].indexOf(f) > -1) v = parseNum(v);
        p[f] = v;
        if (f === 'symbol') { if (STATE.sim[v] == null) STATE.sim[v] = STATE.symbols[v].marketPrice; fullRender(); }
        else refresh(true);
      });
    });
    Array.prototype.forEach.call(box.querySelectorAll('[data-delp]'), function (x) {
      x.addEventListener('click', function (e) {
        var id = e.currentTarget.dataset.delp;
        STATE.positions = STATE.positions.filter(function (p) { return p.id !== id; }); fullRender();
      });
    });
  }

  function renderSymEditors() {
    var box = $('symBox'); box.innerHTML = '';
    var used = usedSymbols();
    var order = used.concat(Object.keys(STATE.symbols).filter(function (s) { return used.indexOf(s) < 0; }));
    order.forEach(function (sym) {
      var s = STATE.symbols[sym]; var isUsed = used.indexOf(sym) > -1;
      var jpy = s.plMode === 'jpyOwn' || s.plMode === 'jpyRef';
      var inner =
        '<div class="fields fields--3">'
        + field('Contract Size', txt('data-sy="contractSize" data-sym="' + sym + '"', s.contractSize))
        + field('Pip Size', txt('data-sy="pipSize" data-sym="' + sym + '"', s.pipSize))
        + field('Digits', txt('data-sy="digits" data-sym="' + sym + '"', s.digits, 'numeric'))
        + field('Harga Market', txt('data-sy="marketPrice" data-sym="' + sym + '"', s.marketPrice))
        + field('P/L Mode', '<select class="select" data-sy="plMode" data-sym="' + sym + '">'
          + '<option value="usd" ' + (s.plMode === 'usd' ? 'selected' : '') + '>Quote = acct (USD)</option>'
          + '<option value="jpyOwn" ' + (s.plMode === 'jpyOwn' ? 'selected' : '') + '>JPY (÷ harga sendiri)</option>'
          + '<option value="jpyRef" ' + (s.plMode === 'jpyRef' ? 'selected' : '') + '>JPY cross (÷ USDJPY ref)</option></select>')
        + field('Margin Mode', '<select class="select" data-sy="marginMode" data-sym="' + sym + '">'
          + '<option value="price" ' + (s.marginMode === 'price' ? 'selected' : '') + '>cs×lot×harga÷lev</option>'
          + '<option value="fixed" ' + (s.marginMode === 'fixed' ? 'selected' : '') + '>cs×lot×rate÷lev</option></select>')
        + (s.marginMode === 'fixed' ? field('Margin Rate (base→acct)', txt('data-sy="marginRate" data-sym="' + sym + '"', s.marginRate)) : '')
        + '</div>'
        + (jpy ? '<p class="callout callout--caution">' + ico('#i-info') + '<span>Symbol quote-JPY: P/L dikonversi ke ' + STATE.acct.currency + ' otomatis (USDJPY ' + (s.plMode === 'jpyOwn' ? '= harga symbol ini' : '= ref ' + STATE.acct.refUSDJPY) + '). Margin pakai rate ' + (s.marginMode === 'fixed' ? s.marginRate : 'harga') + '.</span></p>' : '');
      if (isUsed) {
        var w = document.createElement('div'); w.className = 'posedit';
        w.innerHTML = '<div class="posedit__head"><span class="kicker">' + sym + '</span><span class="tag">dipakai</span></div>' + inner;
        box.appendChild(w);
      } else {
        var det = document.createElement('details'); det.className = 'disc';
        det.innerHTML = '<summary>' + sym + '</summary><div class="disc__body">' + inner + '</div>';
        box.appendChild(det);
      }
    });
    Array.prototype.forEach.call(box.querySelectorAll('[data-sy]'), function (el) {
      el.addEventListener('input', function (e) {
        var sym = e.target.dataset.sym, f = e.target.dataset.sy; var s = STATE.symbols[sym]; if (!s) return;
        var numeric = ['contractSize', 'pipSize', 'digits', 'marketPrice', 'marginRate'].indexOf(f) > -1;
        var v = e.target.value; if (numeric) v = parseNum(v);
        s[f] = v;
        if (f === 'plMode' || f === 'marginMode') { renderSymEditors(); renderSim(); refresh(); }
        else { renderSim(); refresh(); }
      });
    });
  }

  function refresh() {
    renderDash();
    var resi = renderResi();
    renderChart(resi);
    renderTable();
    save();
  }
  function fullRender() {
    syncInputs(); renderFocus(); renderSim(); renderPosEditors(); renderSymEditors(); refresh();
  }

  function addPosition() {
    var sym = STATE.focus || usedSymbols()[0] || 'XAUUSD';
    STATE.positions.push({ id: uid(), symbol: sym, type: 'Buy', lot: 0.1, entry: STATE.symbols[sym].marketPrice, swap: 0, commission: 0, notes: '' });
    if (STATE.sim[sym] == null) STATE.sim[sym] = STATE.symbols[sym].marketPrice;
    fullRender();
  }
  function duplicateLast() {
    if (!STATE.positions.length) return addPosition();
    var last = STATE.positions[STATE.positions.length - 1];
    STATE.positions.push(Object.assign({}, last, { id: uid() })); fullRender();
  }
  function clearAll() { if (!confirm('Hapus semua posisi?')) return; STATE.positions = []; fullRender(); }

  function bindAcct() {
    ['balance', 'leverage', 'stopout', 'margincall', 'refUSDJPY', 'refGBPUSD'].forEach(function (id) {
      $(id).addEventListener('input', function (e) { STATE.acct[id] = parseNum(e.target.value); refresh(); renderSymEditors(); });
    });
    $('currency').addEventListener('change', function (e) { STATE.acct.currency = e.target.value; $('ccyTag').textContent = e.target.value; fullRender(); });
    $('focusSym').addEventListener('change', function (e) { STATE.focus = e.target.value; refresh(); });
    $('addBtn').addEventListener('click', addPosition);
    $('dupBtn').addEventListener('click', duplicateLast);
    $('clearBtn').addEventListener('click', clearAll);
  }

  window.addEventListener('resize', function () { var r = renderResi(); renderChart(r); });
  load(); bindAcct(); fullRender();
  // the chart needs its final width (fonts, layout) once everything has loaded
  window.addEventListener('load', function () { renderChart(renderResi()); });

  /* dashboard bar: shown while the dashboard is scrolled out of view */
  (function () {
    var bar = $('resbar'), dash = $('hasil'), stack = document.querySelector('.kstack');
    if (!bar || !dash || !stack || !('IntersectionObserver' in window)) return;
    var dashSeen = true, stackSeen = false, link = bar.querySelector('a');
    function sync() {
      var on = stackSeen && !dashSeen;
      bar.classList.toggle('is-on', on);
      bar.setAttribute('aria-hidden', String(!on));
      link.tabIndex = on ? 0 : -1;
    }
    new IntersectionObserver(function (e) { dashSeen = e[0].isIntersecting; sync(); }, { threshold: 0.1 }).observe(dash);
    new IntersectionObserver(function (e) { stackSeen = e[0].isIntersecting; sync(); }, { rootMargin: '-35% 0px -35% 0px' }).observe(stack);
  })();
})();
