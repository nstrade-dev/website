/*
 * Kalkulator Compounding — engine ported 1:1 from the live site
 * (simulation core, seeded "realistis" band, goal-seek, milestones,
 * share-link parameters and every sentence it writes).
 * Only the rendering targets and chart colours changed.
 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var ico = function (ref) { return '<svg class="ico" aria-hidden="true"><use href="' + ref + '"/></svg>'; };
  var idrRate = 16300, rateLive = false;

  /* ---- LIVE RATE (multi-source fallback) ---- */
  var RATE_SOURCES = [
    { url: 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json', pick: function (d) { return d && d.usd && d.usd.idr; } },
    { url: 'https://latest.currency-api.pages.dev/v1/currencies/usd.json', pick: function (d) { return d && d.usd && d.usd.idr; } },
    { url: 'https://open.er-api.com/v6/latest/USD', pick: function (d) { return d && d.rates && d.rates.IDR; } }
  ];
  function setRateText(live) {
    var el = $('rateVal');
    el.textContent = 'Rp' + Math.round(idrRate).toLocaleString('id-ID') + (live ? '' : ' *');
    el.parentNode.title = live ? 'Kurs diperbarui otomatis' : 'Kurs perkiraan (gagal memuat data terkini)';
  }
  function loadRate(i) {
    i = i || 0;
    if (i >= RATE_SOURCES.length) { setRateText(false); return; }
    fetch(RATE_SOURCES[i].url).then(function (r) {
      if (!r.ok) throw 0; return r.json();
    }).then(function (d) {
      var v = RATE_SOURCES[i].pick(d);
      if (!v || isNaN(v)) throw 0;
      idrRate = v; rateLive = true; setRateText(true);
      if (state.computed) render();
    }).catch(function () { loadRate(i + 1); });
  }

  /* ===== ENGINE v2 ===== */
  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function simCore(P, rng) {
    var bal = P.modal, totalDep = P.modal, totalWD = 0, marker = P.modal, peak = P.modal, maxDD = 0;
    var series = [{ m: 0, bal: bal, wd: 0, cum: 0, dep: P.modal }];
    for (var m = 1; m <= P.months; m++) {
      var dep = 0;
      if (P.topup > 0 && (m - 1) % P.tfreq === 0 && m > 1) { bal += P.topup; totalDep += P.topup; marker += P.topup; dep = P.topup; }
      if (P.real && P.real.on && rng) {
        for (var t = 0; t < P.real.tpm; t++) {
          var win = rng() < P.real.wr;
          bal *= (1 + (win ? P.real.rr * P.real.rpt : -P.real.rpt));
          if (bal > peak) peak = bal;
          var dd = (peak - bal) / peak; if (dd > maxDD) maxDD = dd;
          if (bal < 0.000001) { bal = 0; }
        }
      } else {
        bal *= (1 + P.rateM);
        if (bal > peak) peak = bal;
        var dd2 = (peak - bal) / peak; if (dd2 > maxDD) maxDD = dd2;
      }
      var wdM = 0;
      if (P.wdOn && m % P.wdFreq === 0) {
        var pr = bal - marker;
        if (pr > 0) { wdM = pr * P.wdPct; bal -= wdM; totalWD += wdM; }
        marker = bal;
      }
      series.push({ m: m, bal: bal, wd: wdM, cum: totalWD, dep: dep });
    }
    var yearsN = Math.ceil(P.months / 12), yearly = [];
    for (var y = 1; y <= yearsN; y++) {
      var s = (y - 1) * 12, e = Math.min(y * 12, P.months), depY = 0, wdY = 0;
      for (var i = s + 1; i <= e; i++) { depY += series[i].dep; wdY += series[i].wd; }
      if (y === 1) depY += P.modal;
      var depNew = (y === 1 ? depY - P.modal : depY);
      var profitY = (series[e].bal - series[s].bal) + wdY - depNew;
      yearly.push({ year: y, dep: depY, wd: wdY, profit: profitY, bal: series[e].bal });
    }
    var finalBal = series[P.months].bal, totalValue = finalBal + totalWD;
    return { series: series, yearly: yearly, finalBal: finalBal, totalDep: totalDep, totalWD: totalWD,
      totalValue: totalValue, totalProfit: totalValue - totalDep,
      growth: totalDep > 0 ? ((totalValue - totalDep) / totalDep * 100) : 0, maxDD: maxDD, years: yearsN };
  }
  function simRealBand(P, runs) {
    runs = runs || 40;
    var results = [], finals = [], dds = [];
    for (var r = 0; r < runs; r++) {
      var res = simCore(P, mulberry32(20260706 + r * 7919));
      results.push(res); finals.push(res.totalValue); dds.push(res.maxDD);
    }
    function pct(arr, p) { var a = arr.slice().sort(function (x, y) { return x - y; }); var idx = (a.length - 1) * p; var lo = Math.floor(idx), hi = Math.ceil(idx); return a[lo] + (a[hi] - a[lo]) * (idx - lo); }
    var yearsN = Math.ceil(P.months / 12);
    var band = { p10: [], p50: [], p90: [] };
    for (var y = 0; y <= yearsN; y++) {
      var idx = Math.min(y * 12, P.months);
      var vals = results.map(function (res) { return res.series[idx].bal; });
      band.p10.push(pct(vals, 0.10)); band.p50.push(pct(vals, 0.50)); band.p90.push(pct(vals, 0.90));
    }
    var sortedIdx = finals.map(function (v, i) { return [v, i]; }).sort(function (a, b) { return a[0] - b[0]; });
    var medianRun = results[sortedIdx[Math.floor(runs / 2)][1]];
    return { band: band, median: medianRun,
      finalP10: pct(finals, 0.10), finalP50: pct(finals, 0.50), finalP90: pct(finals, 0.90),
      ddMedian: pct(dds, 0.50) };
  }
  function goalSeek(P, target, solveFor) {
    function evalWith(mod) { return simCore(mod).totalValue; }
    if (solveFor === 'time') {
      for (var m = 1; m <= 600; m++) {
        if (simCore(Object.assign({}, P, { months: m })).totalValue >= target) return { ok: true, months: m };
      }
      return { ok: false };
    }
    if (solveFor === 'rate') {
      var lo = 0, hi = 1.0;
      if (evalWith(Object.assign({}, P, { rateM: hi })) < target) return { ok: false };
      for (var i = 0; i < 60; i++) { var mid = (lo + hi) / 2; (evalWith(Object.assign({}, P, { rateM: mid })) < target) ? lo = mid : hi = mid; }
      return { ok: true, rateM: hi };
    }
    if (solveFor === 'modal') {
      var lo2 = 0, hi2 = Math.max(target, 1);
      for (var g = 0; g < 40 && evalWith(Object.assign({}, P, { modal: hi2 })) < target; g++) hi2 *= 2;
      if (evalWith(Object.assign({}, P, { modal: hi2 })) < target) return { ok: false };
      for (var j = 0; j < 60; j++) { var mid2 = (lo2 + hi2) / 2; (evalWith(Object.assign({}, P, { modal: mid2 })) < target) ? lo2 = mid2 : hi2 = mid2; }
      return { ok: true, modal: hi2 };
    }
    return { ok: false };
  }
  function calcMilestones(res) {
    var out = [], ks = [2, 5, 10], ki = 0, run = 0, depAt = [];
    res.series.forEach(function (s) { run += s.dep; depAt.push(run); });
    for (var m = 0; m < res.series.length && ki < ks.length; m++) {
      var tv = res.series[m].bal + res.series[m].cum;
      while (ki < ks.length && depAt[m] > 0 && tv >= ks[ki] * depAt[m]) { out.push({ k: ks[ki], m: m }); ki++; }
    }
    return out;
  }

  /* ---- STATE ---- */
  var state = { cur: 'USD', jenis: 'sekali', freq: 1, period: 'month', mode: 'sim', goal: 'time', wdfreq: 1,
    computed: false, data: null, band: null, rstats: null, dataB: null, mstones: [] };

  /* segmented controls */
  function segButtons(id) { return Array.prototype.slice.call(document.querySelectorAll('#' + id + ' button')); }
  function setSegActive(id, btn) {
    segButtons(id).forEach(function (x) { x.classList.remove('is-active'); x.setAttribute('aria-pressed', 'false'); });
    btn.classList.add('is-active'); btn.setAttribute('aria-pressed', 'true');
  }
  function bindSeg(id, key, cb) {
    segButtons(id).forEach(function (b) {
      b.addEventListener('click', function () {
        setSegActive(id, b);
        state[key] = b.dataset[Object.keys(b.dataset)[0]];
        if (key === 'freq' || key === 'wdfreq') state[key] = parseInt(state[key], 10);
        if (cb) cb();
      });
    });
  }
  bindSeg('curSeg', 'cur', function () {
    var s = state.cur === 'USD' ? '$' : 'Rp';
    $('preModal').textContent = s;
    $('preTopup').textContent = s;
    $('preGoal').textContent = s;
  });
  bindSeg('jenisSeg', 'jenis', function () {
    $('topupBlock').hidden = state.jenis !== 'bertahap';
  });
  bindSeg('freqSeg', 'freq');
  bindSeg('periodSeg', 'period', function () { checkWarn(); updateExp(); });
  bindSeg('modeSeg', 'mode', function () {
    var goal = state.mode === 'goal';
    $('goalBlock').hidden = !goal;
    $('goBtn').textContent = goal ? 'Hitung Goal-Seek' : 'Hitung Simulasi';
    /* realistis & skenario B hanya utk mode simulasi */
    $('realRow').classList.toggle('is-off', goal);
    $('scbRow').classList.toggle('is-off', goal);
    if (goal) {
      var ro = $('realOn'); if (ro.checked) { ro.checked = false; ro.dispatchEvent(new Event('change')); }
      var so = $('scbOn'); if (so.checked) { so.checked = false; so.dispatchEvent(new Event('change')); }
    }
  });
  bindSeg('goalSeg', 'goal');
  bindSeg('wdFreqSeg', 'wdfreq');

  /* presets */
  Array.prototype.forEach.call(document.querySelectorAll('.preset'), function (p) {
    p.addEventListener('click', function () {
      $('rate').value = p.dataset.preset;
      setSegActive('periodSeg', document.querySelector('#periodSeg button[data-period="month"]'));
      state.period = 'month'; checkWarn();
    });
  });

  $('rate').addEventListener('input', checkWarn);

  function checkWarn() {
    var rate = parseFloat($('rate').value) || 0;
    var w = $('warnBox');
    var msg = '';
    if ($('realOn').checked) msg = '';
    else if (state.period === 'month' && rate > 20) msg = 'Target di atas 20% per bulan sangat sulit dipertahankan secara konsisten dalam jangka panjang. Angka hasil tetap dihitung, tapi anggap sebagai batas teoretis — bukan ekspektasi.';
    else if (state.period === 'year' && rate > 300) msg = 'Target tahunan ini ekstrem dan tidak realistis untuk dipertahankan. Hasil hanya ilustrasi matematis.';
    if (msg) { $('warnText').textContent = msg; w.hidden = false; } else { w.hidden = true; }
  }

  /* ---- FITUR LANJUTAN: toggles ---- */
  function setAdv(open) {
    $('advToggle').setAttribute('aria-expanded', String(open));
    $('advBody').classList.toggle('is-open', open);
  }
  $('advToggle').addEventListener('click', function () { setAdv(this.getAttribute('aria-expanded') !== 'true'); });
  function bindSwitch(id, subId, cb) {
    var el = $(id);
    el.addEventListener('change', function () {
      $(subId).hidden = !el.checked;
      if (cb) cb(el.checked);
    });
  }
  bindSwitch('wdOn', 'wdSub');
  bindSwitch('realOn', 'realSub', function (on) {
    $('scbRow').classList.toggle('is-off', on);
    if (on) { var so = $('scbOn'); if (so.checked) { so.checked = false; so.dispatchEvent(new Event('change')); } }
    $('fRateWrap').classList.toggle('is-dim', on);
    updateExp(); checkWarn();
  });
  bindSwitch('scbOn', 'scbSub');
  ['wr', 'rr', 'tpm', 'rpt'].forEach(function (id) { $(id).addEventListener('input', updateExp); });
  function updateExp() {
    if (!$('realOn').checked) { $('expNote').textContent = ''; return; }
    var wr = (parseFloat($('wr').value) || 0) / 100;
    var rr = parseFloat($('rr').value) || 0;
    var tpm = parseInt($('tpm').value, 10) || 0;
    var rpt = (parseFloat($('rpt').value) || 0) / 100;
    var e = (wr * rr - (1 - wr)) * rpt;
    var gm = e * tpm * 100;
    var n = $('expNote');
    n.textContent = 'Ekspektasi matematis ≈ ' + gm.toFixed(2) + '% / bulan ' + (e <= 0 ? '— NEGATIF: sistem ini rugi dalam jangka panjang.' : '(input Target Profit diabaikan di mode ini)');
    n.classList.toggle('text-bad', e <= 0);
  }

  /* ---- BACA PARAMETER ---- */
  function readP() {
    var modal = Math.max(0, parseFloat($('modal').value) || 0);
    var topup = state.jenis === 'bertahap' ? Math.max(0, parseFloat($('topup').value) || 0) : 0;
    var rate = (parseFloat($('rate').value) || 0) / 100;
    var years = Math.min(30, Math.max(1, parseInt($('years').value, 10) || 1));
    var rMonth = state.period === 'month' ? rate : Math.pow(1 + rate, 1 / 12) - 1;
    var wdOn = $('wdOn').checked;
    var realOn = $('realOn').checked && state.mode !== 'goal';
    return { modal: modal, topup: topup, tfreq: state.freq, months: years * 12, rateM: rMonth,
      wdOn: wdOn, wdFreq: state.wdfreq,
      wdPct: Math.min(100, Math.max(0, parseFloat($('wdPct').value) || 0)) / 100,
      real: { on: realOn,
        wr: Math.min(99, Math.max(1, parseFloat($('wr').value) || 55)) / 100,
        rr: Math.max(0.1, parseFloat($('rr').value) || 1.5),
        tpm: Math.min(200, Math.max(1, parseInt($('tpm').value, 10) || 20)),
        rpt: Math.min(10, Math.max(0.1, parseFloat($('rpt').value) || 1)) / 100 } };
  }

  /* ---- FORMATTING ---- */
  function fmt(v, cur) {
    v = Math.round(v);
    if (cur === 'USD') return '$' + v.toLocaleString('en-US');
    return 'Rp' + v.toLocaleString('id-ID');
  }
  function altCur(v, cur) { return cur === 'USD' ? fmt(v * idrRate, 'IDR') : fmt(v / idrRate, 'USD'); }
  function fmtShort(v, cur) {
    var s = cur === 'USD' ? '$' : 'Rp';
    if (v >= 1e9) return s + (v / 1e9).toFixed(1) + 'B';
    if (v >= 1e6) return s + (v / 1e6).toFixed(1) + 'M';
    if (v >= 1e3) return s + (v / 1e3).toFixed(0) + 'K';
    return s + Math.round(v);
  }
  function fmtDur(months) {
    var y = Math.floor(months / 12), m = months % 12;
    return (y > 0 ? y + ' tahun ' : '') + (m > 0 ? m + ' bulan' : '') || '0 bulan';
  }

  /* ---- CHART: line A + band realistis + line B + milestone ---- */
  var MONO = 'Geist Mono, ui-monospace, monospace';
  function drawChart(d, animate) {
    var svg = $('chart');
    // drawn at the box's real pixel size so the labels are never stretched
    var W = Math.max(280, Math.round(svg.parentNode.clientWidth || 600)), H = Math.round(svg.clientHeight) || 260, padL = 8, padR = 8, padT = 14, padB = 26;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    var yearsN = d.years;
    var wdMode = d.totalWD > 0.005 && !state.band;   /* WD aktif -> resolusi bulanan agar efek WD terlihat */
    var pts = [];
    if (wdMode) {
      d.series.forEach(function (s) { pts.push({ m: s.m, bal: s.bal, tv: s.bal + s.cum }); });
    } else {
      pts.push({ m: 0, bal: d.series[0].bal });
      for (var y = 1; y <= yearsN; y++) pts.push({ m: y, bal: d.yearly[y - 1].bal });
    }
    var allMax = pts.map(function (p) { return wdMode ? p.tv : p.bal; });
    if (state.band) allMax = allMax.concat(state.band.p90);
    if (state.dataB) {
      if (wdMode) allMax = allMax.concat(state.dataB.series.map(function (s) { return s.bal + s.cum; }));
      else allMax = allMax.concat(state.dataB.yearly.map(function (r) { return r.bal; }));
    }
    var maxV = Math.max.apply(null, allMax) * 1.08 || 1;
    var minV = 0, n = pts.length;
    function X(i) { return padL + (i / (n - 1)) * (W - padL - padR); }
    function Y(v) { return padT + (1 - (v - minV) / (maxV - minV)) * (H - padT - padB); }
    function pathOf(vals) {
      var s = ''; vals.forEach(function (v, i) { s += (i === 0 ? 'M' : 'L') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1) + ' '; }); return s;
    }
    var line = pathOf(pts.map(function (p) { return p.bal; }));
    var area = line + 'L' + X(n - 1).toFixed(1) + ' ' + (H - padB) + ' L' + X(0).toFixed(1) + ' ' + (H - padB) + ' Z';
    var grid = '';
    for (var g = 0; g <= 4; g++) { var gy = padT + g / 4 * (H - padT - padB); grid += '<line x1="' + padL + '" y1="' + gy + '" x2="' + (W - padR) + '" y2="' + gy + '" stroke="rgba(160,190,255,.08)" stroke-width="1"/>'; }
    /* garis total nilai (saldo+WD) saat WD aktif */
    var tvSvg = '';
    if (wdMode) {
      tvSvg = '<path d="' + pathOf(pts.map(function (p) { return p.tv; })) + '" fill="none" stroke="#f3f6fc" stroke-width="1.6" stroke-dasharray="5 5" stroke-linecap="round" opacity=".85"/>';
    }
    /* band realistis */
    var bandSvg = '';
    if (state.band) {
      var up = pathOf(state.band.p90);
      var lowRev = '';
      for (var bi = state.band.p10.length - 1; bi >= 0; bi--) { lowRev += 'L' + X(bi).toFixed(1) + ' ' + Y(state.band.p10[bi]).toFixed(1) + ' '; }
      bandSvg = '<path d="' + up + lowRev + 'Z" fill="rgba(77,141,255,.12)" stroke="none"/>' +
        '<path d="' + pathOf(state.band.p10) + '" fill="none" stroke="rgba(143,184,255,.45)" stroke-width="1" stroke-dasharray="3 4"/>' +
        '<path d="' + pathOf(state.band.p90) + '" fill="none" stroke="rgba(143,184,255,.45)" stroke-width="1" stroke-dasharray="3 4"/>';
    }
    /* skenario B */
    var bSvg = '';
    if (state.dataB) {
      var ptsB = [];
      if (wdMode) { state.dataB.series.forEach(function (s) { ptsB.push(s.bal); }); }
      else { ptsB.push(state.dataB.series[0].bal); for (var yb = 1; yb <= yearsN; yb++) ptsB.push(state.dataB.yearly[yb - 1].bal); }
      bSvg = '<path d="' + pathOf(ptsB) + '" fill="none" stroke="#f3f6fc" stroke-width="2" stroke-dasharray="2 6" stroke-linecap="round"/>';
    }
    /* milestones */
    var msSvg = '';
    (state.mstones || []).forEach(function (ms) {
      var xi = wdMode ? ms.m : ms.m / 12;
      if (xi > n - 1) return;
      var x = X(xi);
      msSvg += '<line x1="' + x.toFixed(1) + '" y1="' + padT + '" x2="' + x.toFixed(1) + '" y2="' + (H - padB) + '" stroke="rgba(143,184,255,.4)" stroke-width="1" stroke-dasharray="2 4"/>' +
        '<text x="' + x.toFixed(1) + '" y="' + (padT + 9) + '" fill="#8fb8ff" font-size="10" text-anchor="middle" font-family="' + MONO + '">' + ms.k + '×</text>';
    });
    /* dot hanya di titik tahunan */
    var dots = '';
    pts.forEach(function (p, i) {
      var isYearDot = wdMode ? (i > 0 && i % 12 === 0) : i > 0;
      if (isYearDot) dots += '<circle cx="' + X(i).toFixed(1) + '" cy="' + Y(p.bal).toFixed(1) + '" r="4" fill="#060912" stroke="#cfe0ff" stroke-width="2" class="cdot" data-i="' + i + '" tabindex="0"/>';
    });
    var ylab = '';
    for (var g2 = 0; g2 <= 4; g2++) { var vv = maxV - (g2 / 4) * (maxV - minV); var ly = padT + g2 / 4 * (H - padT - padB); ylab += '<text x="' + (padL + 4) + '" y="' + (ly - 4) + '" fill="#8a96ad" font-size="10" font-family="' + MONO + '">' + fmtShort(vv, state.cur) + '</text>'; }
    var xlab = '';
    pts.forEach(function (p, i) {
      var lbl = null;
      if (wdMode) { if (i > 0 && i % 12 === 0 && ((i / 12) % (yearsN > 12 ? 2 : 1) === 0 || i === n - 1)) lbl = (i / 12) + 'th'; }
      else { if (i > 0 && (yearsN <= 12 || i % 2 === 0 || i === n - 1)) lbl = p.m + 'th'; }
      if (lbl) xlab += '<text x="' + X(i).toFixed(1) + '" y="' + (H - 8) + '" fill="#8a96ad" font-size="10" text-anchor="middle" font-family="' + MONO + '">' + lbl + '</text>';
    });
    svg.innerHTML =
      '<defs><linearGradient id="garea" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="#4d8dff" stop-opacity="0.38"/>' +
      '<stop offset="100%" stop-color="#4d8dff" stop-opacity="0"/></linearGradient>' +
      '<linearGradient id="gline" x1="0" y1="0" x2="1" y2="0">' +
      '<stop offset="0%" stop-color="#2a66ff"/><stop offset="60%" stop-color="#4d8dff"/><stop offset="100%" stop-color="#dbe8ff"/></linearGradient></defs>' +
      grid + ylab + bandSvg +
      '<path id="cArea" d="' + area + '" fill="url(#garea)"/>' +
      '<path id="cLine" d="' + line + '" fill="none" stroke="url(#gline)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' +
      tvSvg + bSvg + msSvg + dots + xlab;
    /* legend */
    var lg = $('chartLegend');
    var parts = [];
    if (wdMode) parts.push('biru: saldo (turun saat WD) · putih --: total nilai');
    if (state.band) parts.push('pita: rentang P10–P90 · garis: jalur median');
    if (state.dataB) parts.push('putih ··: Skenario B');
    lg.textContent = parts.join('  |  ');
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var lineEl = $('cLine'), areaEl = $('cArea');
    var dotEls = svg.querySelectorAll('.cdot');
    if (animate && !reduce && lineEl.getTotalLength) {
      var len = lineEl.getTotalLength();
      lineEl.style.transition = 'none';
      lineEl.style.strokeDasharray = len; lineEl.style.strokeDashoffset = len;
      areaEl.style.transition = 'none'; areaEl.style.opacity = '0';
      Array.prototype.forEach.call(dotEls, function (c) { c.style.transition = 'none'; c.style.opacity = '0'; c.style.transformBox = 'fill-box'; c.style.transformOrigin = 'center'; c.style.transform = 'scale(0)'; });
      void lineEl.getBoundingClientRect();
      requestAnimationFrame(function () {
        lineEl.style.transition = 'stroke-dashoffset 1.4s cubic-bezier(.22,.61,.36,1)';
        lineEl.style.strokeDashoffset = '0';
        areaEl.style.transition = 'opacity 1.2s ease .3s'; areaEl.style.opacity = '1';
        Array.prototype.forEach.call(dotEls, function (c, k) {
          var delay = 900 + k * 70;
          c.style.transition = 'opacity .35s ease ' + delay + 'ms, transform .45s cubic-bezier(.34,1.56,.64,1) ' + delay + 'ms';
          c.style.opacity = '1'; c.style.transform = 'scale(1)';
        });
      });
    }
    var tip = $('tip');
    Array.prototype.forEach.call(dotEls, function (c) {
      function show() {
        var i = parseInt(c.dataset.i, 10); var p = pts[i];
        var rect = svg.getBoundingClientRect();
        var px = X(i) / W * rect.width;
        var py = Y(p.bal) / H * rect.height;
        tip.style.left = Math.min(rect.width - 70, Math.max(70, px)) + 'px'; tip.style.top = py + 'px'; tip.style.opacity = '1';
        var yr = wdMode ? (i / 12) : p.m;
        tip.innerHTML = '<div class="tip__y">Tahun ' + yr + '</div><div class="tip__v">' + fmt(p.bal, state.cur) + (wdMode ? '<div class="tip__wd">+WD: ' + fmt(p.tv, state.cur) + '</div>' : '') + '</div>';
      }
      function hide() { tip.style.opacity = '0'; }
      c.addEventListener('mouseenter', show); c.addEventListener('mouseleave', hide);
      c.addEventListener('focus', show); c.addEventListener('blur', hide);
      c.addEventListener('click', show);
    });
  }

  /* ---- RENDER ---- */
  var animRAF = null;
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function render(animate) {
    var d = state.data; if (!d) return;
    var elFinal = $('rFinal'), elFinalAlt = $('rFinalAlt'),
      elModal = $('rModal'), elModalAlt = $('rModalAlt'),
      elProfit = $('rProfit'), elProfitAlt = $('rProfitAlt'),
      elGrow = $('rGrow');
    var wdOn = d.totalWD > 0.005;
    $('wdSplit').hidden = !wdOn;
    function paint(p) {
      var e = easeOutCubic(p);
      var f = d.finalBal * e, mo = d.totalDep * e, pr = d.totalProfit * e, gr = d.growth * e;
      elFinal.textContent = fmt(f, state.cur);
      elFinalAlt.textContent = '≈ ' + altCur(f, state.cur);
      elModal.textContent = fmt(mo, state.cur);
      elModalAlt.textContent = '≈ ' + altCur(mo, state.cur);
      elProfit.textContent = fmt(pr, state.cur);
      elProfitAlt.textContent = '≈ ' + altCur(pr, state.cur);
      elGrow.textContent = '▲ +' + Math.round(gr).toLocaleString('id-ID') + '%';
      if (wdOn) {
        $('rWD').textContent = fmt(d.totalWD * e, state.cur);
        $('rWDAlt').textContent = '≈ ' + altCur(d.totalWD * e, state.cur);
        $('rTotal').textContent = fmt(d.totalValue * e, state.cur);
        $('rTotalAlt').textContent = '≈ ' + altCur(d.totalValue * e, state.cur);
      }
    }
    if (animRAF) cancelAnimationFrame(animRAF);
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (animate && !reduce) {
      var dur = 1300, start = performance.now();
      (function step(t) {
        var p = Math.min((t - start) / dur, 1);
        paint(p);
        if (p < 1) animRAF = requestAnimationFrame(step);
      })(start);
    } else { paint(1); }
    /* table (kolom WD dinamis) */
    $('tblHead').innerHTML = '<tr><th>Tahun</th><th class="is-num">Setoran</th><th class="is-num">Profit</th>' + (wdOn ? '<th class="is-num">WD</th>' : '') + '<th class="is-num">Saldo Akhir</th></tr>';
    var rows = '';
    d.yearly.forEach(function (r) {
      rows += '<tr><td>Tahun ' + r.year + '</td><td class="is-num">' + fmt(r.dep, state.cur) + '</td><td class="is-num">' + fmt(r.profit, state.cur) + '</td>' +
        (wdOn ? '<td class="is-num">' + fmt(r.wd, state.cur) + '</td>' : '') + '<td class="is-num">' + fmt(r.bal, state.cur) + '</td></tr>';
    });
    $('tblBody').innerHTML = rows;
    drawChart(d, animate);
    renderXtras(d);
    $('waBtn').href = 'https://nanya.online/telens';
  }

  /* ---- XTRAS: milestone chips, stats realistis, banding B ---- */
  function renderXtras(d) {
    var x = $('xtras'), html = '';
    if (state.mstones && state.mstones.length) {
      html += '<div class="xt"><div class="xt__t">' + ico('#i-flag') + 'Milestone (total nilai vs total setoran)</div><div class="tags">' +
        state.mstones.map(function (m) { return '<span class="pill pill--blue">' + m.k + '× — bulan ke-' + m.m + ' (' + fmtDur(m.m) + ')</span>'; }).join('') + '</div></div>';
    }
    if (state.rstats) {
      var rs = state.rstats;
      html += '<div class="xt"><div class="xt__t">' + ico('#i-dices') + 'Statistik Realistis (40 jalur simulasi, seed tetap)</div>' +
        '<dl class="kv">' +
        '<div><dt>Pesimis (P10)</dt><dd>' + fmt(rs.finalP10, state.cur) + '</dd></div>' +
        '<div><dt>Median (P50)</dt><dd>' + fmt(rs.finalP50, state.cur) + '</dd></div>' +
        '<div><dt>Optimis (P90)</dt><dd>' + fmt(rs.finalP90, state.cur) + '</dd></div>' +
        '<div><dt>Max Drawdown (median)</dt><dd class="text-bad">' + (rs.ddMedian * 100).toFixed(1) + '%</dd></div>' +
        '</dl>' +
        (rs.finalP10 < d.totalDep ? '<div class="callout callout--caution">' + ico('#i-triangle-exclamation-point') + '<span>Pada jalur pesimis (P10), total nilai berakhir DI BAWAH total setoran — parameter risk ini nyata bisa merugi. Pertimbangkan risk per trade lebih kecil.</span></div>' : '') +
        '<p class="xt__note">Angka utama di atas memakai jalur median. Pita di chart = rentang P10–P90.</p></div>';
    }
    if (state.dataB) {
      var A = d.finalBal, B = state.dataB.finalBal, diff = B - A;
      html += '<div class="xt"><div class="xt__t">' + ico('#i-scale') + 'Skenario B — ' + $('rateB').value + '% ' + (state.period === 'month' ? '/bln' : '/thn') + ' <span class="xt__bline"></span></div>' +
        '<dl class="kv">' +
        '<div><dt>Saldo Akhir B</dt><dd>' + fmt(B, state.cur) + '</dd></div>' +
        '<div><dt>Selisih vs A</dt><dd class="' + (diff >= 0 ? '' : 'text-bad') + '">' + (diff >= 0 ? '+' : '') + fmt(diff, state.cur) + '</dd></div>' +
        '</dl></div>';
    }
    x.innerHTML = html;
    x.hidden = !html;
  }

  /* ---- GOAL CARD ---- */
  function showGoal(text, desc) {
    $('goalCard').hidden = false;
    $('goalVal').textContent = text;
    $('goalDesc').textContent = desc;
  }
  function hideGoal() { $('goalCard').hidden = true; }

  /* ---- SHARE LINK ---- */
  function buildShareURL() {
    var q = [];
    function ad(k, v) { q.push(k + '=' + encodeURIComponent(v)); }
    ad('c', state.cur); ad('j', state.jenis); ad('f', state.freq);
    ad('m', $('modal').value);
    ad('t', $('topup').value);
    ad('r', $('rate').value); ad('p', state.period);
    ad('y', $('years').value);
    if ($('wdOn').checked) { ad('wd', 1); ad('wf', state.wdfreq); ad('wp', $('wdPct').value); }
    if ($('realOn').checked) { ad('re', 1); ad('wr', $('wr').value); ad('rr', $('rr').value); ad('tm', $('tpm').value); ad('rk', $('rpt').value); }
    if ($('scbOn').checked) { ad('b', 1); ad('rb', $('rateB').value); }
    return location.origin + location.pathname + '?' + q.join('&');
  }
  $('shareBtn').addEventListener('click', function () {
    var url = buildShareURL(), btn = this, idle = btn.innerHTML;
    function done() { btn.innerHTML = ico('#i-check') + '<span>Link Tersalin</span>'; setTimeout(function () { btn.innerHTML = idle; }, 2200); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done).catch(function () { window.prompt('Salin link ini:', url); });
    } else { window.prompt('Salin link ini:', url); }
  });
  function applyShareParams() {
    var s = new URLSearchParams(location.search);
    if (!s.has('m') && !s.has('r')) return false;
    function seg(id, attr, val) { var b = document.querySelector('#' + id + ' button[data-' + attr + '="' + val + '"]'); if (b) b.click(); }
    if (s.get('c')) seg('curSeg', 'cur', s.get('c'));
    if (s.get('j')) seg('jenisSeg', 'jenis', s.get('j'));
    if (s.get('f')) seg('freqSeg', 'freq', s.get('f'));
    if (s.get('m')) $('modal').value = s.get('m');
    if (s.get('t')) $('topup').value = s.get('t');
    if (s.get('r')) $('rate').value = s.get('r');
    if (s.get('p')) seg('periodSeg', 'period', s.get('p'));
    if (s.get('y')) $('years').value = s.get('y');
    function sw(id) { var el = $(id); el.checked = true; el.dispatchEvent(new Event('change')); }
    if (s.get('wd') === '1') { sw('wdOn'); if (s.get('wf')) seg('wdFreqSeg', 'wdfreq', s.get('wf')); if (s.get('wp')) $('wdPct').value = s.get('wp'); setAdv(true); }
    if (s.get('re') === '1') { sw('realOn'); ['wr', 'rr', 'tpm'].forEach(function (k) { if (s.get(k)) $(k).value = s.get(k); }); if (s.get('tm')) $('tpm').value = s.get('tm'); /* the share link writes "tm" */ if (s.get('rk')) $('rpt').value = s.get('rk'); setAdv(true); }
    if (s.get('b') === '1') { sw('scbOn'); if (s.get('rb')) $('rateB').value = s.get('rb'); setAdv(true); }
    return true;
  }

  /* ---- ACTIONS ---- */
  function runSim(animate) {
    var P = readP();
    state.band = null; state.rstats = null; state.dataB = null;
    if (P.real.on) {
      var RB = simRealBand(P, 40);
      state.data = RB.median; state.band = RB.band;
      state.rstats = { finalP10: RB.finalP10, finalP50: RB.finalP50, finalP90: RB.finalP90, ddMedian: RB.ddMedian };
    } else {
      state.data = simCore(P);
      if ($('scbOn').checked) {
        var rb = (parseFloat($('rateB').value) || 0) / 100;
        var rbM = state.period === 'month' ? rb : Math.pow(1 + rb, 1 / 12) - 1;
        state.dataB = simCore(Object.assign({}, P, { rateM: rbM }));
      }
    }
    state.mstones = calcMilestones(state.data);
    state.computed = true;
    $('resEmpty').hidden = true;
    var live = $('resLive');
    live.hidden = false;
    live.classList.remove('is-in'); void live.offsetWidth; live.classList.add('is-in');
    render(animate);
    if (window.innerWidth <= 860) $('hasil').scrollIntoView({ behavior: 'smooth' });
  }

  $('goBtn').addEventListener('click', function () {
    if (state.mode === 'goal') {
      var P = readP(); P.real.on = false;
      var target = Math.max(1, parseFloat($('goalAmt').value) || 0);
      var g = goalSeek(P, target, state.goal);
      if (!g.ok) {
        showGoal('Tidak tercapai', 'Target tidak tercapai dalam batas wajar (≤50 tahun / ≤100%/bln). Ubah parameter lain.');
        return;
      }
      if (state.goal === 'time') {
        var yrs = Math.min(30, Math.ceil(g.months / 12));
        $('years').value = yrs;
        showGoal(fmtDur(g.months), 'Waktu untuk mencapai total nilai ' + fmt(target, state.cur) + ' dengan parameter saat ini. Chart di bawah memakai ' + yrs + ' tahun penuh.');
      } else if (state.goal === 'rate') {
        var rDisp = state.period === 'month' ? g.rateM * 100 : (Math.pow(1 + g.rateM, 12) - 1) * 100;
        $('rate').value = rDisp.toFixed(2);
        showGoal(rDisp.toFixed(2) + '% ' + (state.period === 'month' ? '/ bulan' : '/ tahun'), 'Target profit yang dibutuhkan untuk mencapai ' + fmt(target, state.cur) + '. Sudah diisi otomatis ke kolom Target Profit.');
        checkWarn();
      } else {
        $('modal').value = Math.ceil(g.modal);
        showGoal(fmt(Math.ceil(g.modal), state.cur), 'Modal awal yang dibutuhkan untuk mencapai ' + fmt(target, state.cur) + '. Sudah diisi otomatis ke kolom Modal Awal.');
      }
      runSim(true);
    } else {
      hideGoal();
      runSim(true);
    }
  });

  $('resetBtn').addEventListener('click', function () {
    $('modal').value = '1000';
    $('topup').value = '100';
    $('rate').value = '10';
    $('years').value = '5';
    $('goalAmt').value = '100000';
    ['wdOn', 'realOn', 'scbOn'].forEach(function (id) {
      var el = $(id);
      if (el.checked) { el.checked = false; el.dispatchEvent(new Event('change')); }
    });
    $('wdPct').value = '50';
    $('wr').value = '55'; $('rr').value = '1.5';
    $('tpm').value = '20'; $('rpt').value = '1';
    $('rateB').value = '5';
    hideGoal();
    $('warnBox').hidden = true;
    $('resEmpty').hidden = false;
    $('resLive').hidden = true;
    state.computed = false; state.data = null; state.band = null; state.rstats = null; state.dataB = null; state.mstones = [];
  });
  $('tblToggle').addEventListener('click', function () {
    var open = this.getAttribute('aria-expanded') !== 'true';
    this.setAttribute('aria-expanded', String(open));
    $('tblScroll').hidden = !open;
  });

  // keep the chart crisp when the layout changes width
  var rz = 0;
  window.addEventListener('resize', function () {
    if (!state.computed) return;
    clearTimeout(rz); rz = setTimeout(function () { drawChart(state.data, false); }, 150);
  }, { passive: true });

  loadRate();
  if (applyShareParams()) { setTimeout(function () { $('goBtn').click(); }, 80); }

  /* the result panel stays in view; when it is taller than the screen it pins by its bottom edge instead */
  (function () {
    var el = document.getElementById('hasil');
    if (!el || !('ResizeObserver' in window)) return;
    function set() {
      if (getComputedStyle(el).position !== 'sticky') { el.style.top = ''; return; }
      var navH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 68;
      el.style.top = Math.min(navH + 20, window.innerHeight - el.offsetHeight - 20) + 'px';
    }
    new ResizeObserver(set).observe(el);
    window.addEventListener('resize', set, { passive: true });
    set();
  })();
})();
