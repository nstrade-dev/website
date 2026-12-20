/*
 * Kalkulator Risk Management — engine ported 1:1 from the live site
 * (formulas, rounding, share link, localStorage key and every sentence
 * the calculator writes). Only the rendering targets changed.
 */
(function () {
  'use strict';
  var NST = window.NST || {};
  var $ = function (id) { return document.getElementById(id); };
  var ico = function (ref) { return '<svg class="ico" aria-hidden="true"><use href="' + ref + '"/></svg>'; };

  /* ===== ENGINE ===== */
  function calcLot(balanceUSD, riskPct, slPips, pipValuePerLot) {
    if (balanceUSD <= 0 || riskPct <= 0 || slPips <= 0 || pipValuePerLot <= 0) return null;
    var riskUSD = balanceUSD * riskPct;
    var lotRaw = riskUSD / (slPips * pipValuePerLot);
    var lot = Math.floor(lotRaw * 100) / 100;
    var actualRiskUSD = lot * slPips * pipValuePerLot;
    return { riskUSD: riskUSD, lotRaw: lotRaw, lot: lot, actualRiskUSD: actualRiskUSD, actualRiskPct: actualRiskUSD / balanceUSD };
  }
  function calcCapital(lot, slPips, pipValuePerLot, riskPct) {
    if (lot <= 0 || slPips <= 0 || pipValuePerLot <= 0 || riskPct <= 0) return null;
    var riskUSD = lot * slPips * pipValuePerLot;
    return { riskUSD: riskUSD, capitalUSD: riskUSD / riskPct };
  }
  function classify(riskPct) {
    var p = riskPct * 100;
    if (p <= 1) return { zone: 'LOW RISK', tone: 'ok', pos: Math.min(p, 1) * 0.33,
      d: 'Konservatif — gaya bertahan hidup jangka panjang. Losing streak hanya akan menggores modal Anda, bukan melukainya.' };
    if (p <= 2) return { zone: 'AMAN', tone: 'safe', pos: 0.33 + ((p - 1)) * 0.34,
      d: 'Zona sehat yang dipakai mayoritas trader profesional. Cukup besar untuk bertumbuh, cukup kecil untuk selamat dari streak.' };
    if (p <= 5) return { zone: 'HIGH RISK', tone: 'caution', pos: Math.min(0.67 + ((p - 2) / 8) * 0.33, 1),
      d: 'Di atas 2%, satu losing streak yang normal secara statistik bisa melukai akun secara serius. Pastikan ini keputusan sadar — bukan kebiasaan.' };
    return { zone: 'HIGH RISK', tone: 'bad', pos: Math.min(0.67 + ((p - 2) / 8) * 0.33, 1),
      d: 'Di atas 5% ini bukan lagi manajemen risiko — ini matematika kebangkrutan yang menunggu giliran. Turunkan sebelum market yang menurunkannya untuk Anda.' };
  }
  function streak7(riskPct) { return Math.pow(1 - riskPct, 7); }
  function pointsFromPrices(entry, slp, pointSize) {
    if (entry <= 0 || slp <= 0 || pointSize <= 0 || entry === slp) return null;
    return { points: Math.round(Math.abs(entry - slp) / pointSize), dir: slp < entry ? 'BUY' : 'SELL' };
  }
  function bullets(dailyPct, riskPct, used) {
    var total = Math.floor(dailyPct / riskPct + 1e-9);
    return { total: total, sisa: Math.max(0, total - used) };
  }
  function marginEst(inst, lot, entry, lev) {
    if (lot <= 0 || lev <= 0) return null;
    if (inst === 'xau') { if (entry <= 0) return null; return lot * 100 * entry / lev; }
    if (inst === 'major') { if (entry <= 0) return null; return lot * 100000 * entry / lev; }
    if (inst === 'jpy') { return lot * 100000 / lev; }
    return null;
  }
  function rrCalc(slPts, tpPts, wr) {
    if (slPts <= 0 || tpPts <= 0) return null;
    var rr = tpPts / slPts;
    return { rr: rr, expectancy: wr * rr - (1 - wr) };
  }

  /* ===== STATE & KURS ===== */
  var state = { mode: 'lot', cur: 'USD', inst: 'xau', pointPreset: 1, custom: false, jpy: false, slMode: 'point', lev: 500 };
  var idrRate = 16300, usdJpy = 155, rateLive = false, jpyLive = false;
  var RATE_SOURCES = [
    { url: 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json', pick: function (d) { return d && d.usd && d.usd.idr; } },
    { url: 'https://latest.currency-api.pages.dev/v1/currencies/usd.json', pick: function (d) { return d && d.usd && d.usd.idr; } },
    { url: 'https://open.er-api.com/v6/latest/USD', pick: function (d) { return d && d.rates && d.rates.IDR; } }
  ];
  function setRateText(live) {
    $('rateVal').textContent = 'Rp' + Math.round(idrRate).toLocaleString('id-ID') + (live ? '' : ' *');
  }
  function loadRate(i) {
    i = i || 0;
    if (i >= RATE_SOURCES.length) { setRateText(false); return; }
    fetch(RATE_SOURCES[i].url).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) {
      var v = RATE_SOURCES[i].pick(d);
      if (!v || isNaN(v)) throw 0;
      idrRate = v; rateLive = true;
      var j = (d.usd && d.usd.jpy) || (d.rates && d.rates.JPY);
      if (j && !isNaN(j)) { usdJpy = j; jpyLive = true; }
      setRateText(true); update();
    }).catch(function () { loadRate(i + 1); });
  }

  function fmt(vUSD) {
    if (state.cur === 'USD') {
      return '$' + (vUSD >= 100 ? Math.round(vUSD).toLocaleString('en-US') : vUSD.toLocaleString('en-US', { maximumFractionDigits: 2 }));
    }
    return 'Rp' + Math.round(vUSD * idrRate).toLocaleString('id-ID');
  }
  function fmtAlt(vUSD) {
    if (state.cur === 'USD') return '≈ Rp' + Math.round(vUSD * idrRate).toLocaleString('id-ID');
    return '≈ $' + vUSD.toLocaleString('en-US', { maximumFractionDigits: 2 });
  }
  function toUSD(v) { return state.cur === 'USD' ? v : v / idrRate; }
  function pointValue() {
    if (state.custom) return Math.max(0.001, parseFloat($('pipVal').value) || 1);
    if (state.jpy) return 100 / usdJpy;   /* 100.000 unit × 0.001 JPY = ¥100 per point -> USD */
    return state.pointPreset;
  }

  /* ===== UI BIND ===== */
  function segButtons(id) { return Array.prototype.slice.call(document.querySelectorAll('#' + id + ' button')); }
  function bindSeg(id, cb) {
    segButtons(id).forEach(function (b) {
      b.addEventListener('click', function () {
        segButtons(id).forEach(function (x) { x.classList.remove('is-active'); x.setAttribute('aria-pressed', 'false'); });
        b.classList.add('is-active'); b.setAttribute('aria-pressed', 'true');
        cb(b); update();
      });
    });
  }
  bindSeg('modeSeg', function (b) {
    state.mode = b.dataset.mode;
    $('fBalance').hidden = state.mode !== 'lot';
    $('fLotWant').hidden = state.mode !== 'cap';
  });
  bindSeg('curSeg', function (b) {
    state.cur = b.dataset.cur;
    $('preBal').textContent = state.cur === 'USD' ? '$' : 'Rp';
    var bal = $('balance');
    var cur = parseFloat(bal.value) || 0;
    if (cur > 0) { bal.value = state.cur === 'IDR' ? Math.round(cur * idrRate) : +(cur / idrRate).toFixed(2); }
  });
  bindSeg('instSeg', function (b) {
    state.custom = b.dataset.inst === 'custom';
    state.jpy = b.dataset.inst === 'jpy';
    state.inst = state.custom ? 'custom' : (state.jpy ? 'jpy' : (b.textContent === 'XAUUSD' ? 'xau' : 'major'));
    if (!state.custom && !state.jpy) state.pointPreset = parseFloat(b.dataset.inst);
    $('fPipVal').hidden = !state.custom;
    var label = b.textContent;
    var hints = {
      'XAUUSD': '1 point = 0.01 harga gold. Contoh: 4055.10 → 4055.15 = naik 5 point. Nilai ± $1 per point per 1.0 lot.',
      'Forex Major': '1 point = digit ke-5 (0.00001). Contoh: EURUSD 1.14200 → 1.14220 = naik 20 point. Nilai ± $1 per point per 1.0 lot.',
      'Pair JPY': '1 point = 0.001. Contoh: 162.200 → 162.150 = turun 50 point. Nilai dihitung dari kurs USDJPY ' + (jpyLive ? 'live' : 'perkiraan') + ' saat ini: ± $' + (100 / usdJpy).toFixed(3) + ' per point per 1.0 lot.',
      'Custom': 'Masukkan nilai point sesuai spesifikasi kontrak broker Anda untuk instrumen ini.'
    };
    $('instHint').textContent = hints[label] || hints['XAUUSD'];
  });
  function pointSize() { return state.inst === 'xau' ? 0.01 : (state.inst === 'jpy' ? 0.001 : (state.inst === 'major' ? 0.00001 : 0.01)); }
  bindSeg('slModeSeg', function (b) {
    state.slMode = b.dataset.slm;
    $('fSlPoint').hidden = state.slMode !== 'point';
    $('fSlPrice').hidden = state.slMode !== 'price';
    $('tpLabel').textContent = state.slMode === 'price' ? 'Take Profit (harga)' : 'Take Profit (jarak point)';
    $('tpSuf').textContent = state.slMode === 'price' ? 'harga' : 'point';
  });
  bindSeg('levSeg', function (b) { state.lev = parseFloat(b.dataset.lev); });
  function bindSwitch(id, subId) {
    $(id).addEventListener('change', function () { $(subId).hidden = !this.checked; update(); });
  }
  bindSwitch('budOn', 'budSub'); bindSwitch('mgOn', 'mgSub'); bindSwitch('rrOn', 'rrSub');
  function setAdv(open) {
    $('advToggle').setAttribute('aria-expanded', String(open));
    $('advBody').classList.toggle('is-open', open);
  }
  $('advToggle').addEventListener('click', function () { setAdv(this.getAttribute('aria-expanded') !== 'true'); });
  ['entryPrice', 'slPrice', 'dailyPct', 'lossUsed', 'mgEntry', 'tpVal', 'wrPct'].forEach(function (id) { $(id).addEventListener('input', update); });
  $('entryPrice').addEventListener('input', function () { if (!$('mgEntry').value || $('mgEntry').dataset.auto === '1') { $('mgEntry').value = this.value; $('mgEntry').dataset.auto = '1'; } });
  $('mgEntry').addEventListener('input', function () { this.dataset.auto = '0'; });

  /* ===== share link & localStorage ===== */
  var LS_KEY = 'nst_risk_v1';
  function collect() {
    return { m: state.mode, c: state.cur, i: state.inst, slm: state.slMode,
      b: $('balance').value, r: $('riskPct').value, sl: $('slPips').value,
      ep: $('entryPrice').value, sp: $('slPrice').value, lw: $('lotWant').value, pv: $('pipVal').value,
      bud: $('budOn').checked ? 1 : 0, dp: $('dailyPct').value, lu: $('lossUsed').value,
      mg: $('mgOn').checked ? 1 : 0, lev: state.lev, me: $('mgEntry').value,
      rr: $('rrOn').checked ? 1 : 0, tp: $('tpVal').value, wr: $('wrPct').value };
  }
  function saveLS() { try { localStorage.setItem(LS_KEY, JSON.stringify(collect())); } catch (e) {} }
  function clickSeg(id, match) {
    var btns = segButtons(id);
    for (var k = 0; k < btns.length; k++) { if (match(btns[k])) { btns[k].click(); return; } }
  }
  function applyParams(p) {
    if (!p) return;
    if (p.m) clickSeg('modeSeg', function (b) { return b.dataset.mode === p.m; });
    if (p.c) clickSeg('curSeg', function (b) { return b.dataset.cur === p.c; });
    if (p.i) clickSeg('instSeg', function (b) {
      return (p.i === 'xau' && b.textContent === 'XAUUSD') || (p.i === 'major' && b.textContent === 'Forex Major') || (p.i === 'jpy' && b.dataset.inst === 'jpy') || (p.i === 'custom' && b.dataset.inst === 'custom'); });
    if (p.slm) clickSeg('slModeSeg', function (b) { return b.dataset.slm === p.slm; });
    if (p.lev) clickSeg('levSeg', function (b) { return parseFloat(b.dataset.lev) === parseFloat(p.lev); });
    var map = { b: 'balance', r: 'riskPct', sl: 'slPips', ep: 'entryPrice', sp: 'slPrice', lw: 'lotWant', pv: 'pipVal', dp: 'dailyPct', lu: 'lossUsed', me: 'mgEntry', tp: 'tpVal', wr: 'wrPct' };
    Object.keys(map).forEach(function (k) { if (p[k] !== undefined && p[k] !== '') $(map[k]).value = p[k]; });
    if (p.r) $('riskSlider').value = Math.min(10, parseFloat(p.r) || 1);
    [['bud', 'budOn', 'budSub'], ['mg', 'mgOn', 'mgSub'], ['rr', 'rrOn', 'rrSub']].forEach(function (t) {
      if (String(p[t[0]]) === '1') { $(t[1]).checked = true; $(t[2]).hidden = false; setAdv(true); }
    });
  }
  $('shareBtn').addEventListener('click', function () {
    var p = collect(), q = [];
    Object.keys(p).forEach(function (k) { if (p[k] !== '' && p[k] !== undefined) q.push(k + '=' + encodeURIComponent(p[k])); });
    var url = location.origin + location.pathname + '?' + q.join('&');
    var btn = this, idle = btn.innerHTML;
    function done() {
      btn.innerHTML = ico('#i-check') + '<span>Link Tersalin</span>';
      setTimeout(function () { btn.innerHTML = idle; }, 2200);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(url).then(done).catch(function () { window.prompt('Salin:', url); }); }
    else { window.prompt('Salin:', url); }
  });

  /* sinkron slider <-> input */
  $('riskSlider').addEventListener('input', function () { $('riskPct').value = this.value; update(); });
  $('riskPct').addEventListener('input', function () {
    var v = Math.min(100, Math.max(0.1, parseFloat(this.value) || 0.1));
    $('riskSlider').value = Math.min(10, v); update();
  });
  ['balance', 'slPips', 'lotWant', 'pipVal'].forEach(function (id) { $(id).addEventListener('input', update); });

  /* ===== presentation helpers ===== */
  var bigEl = $('bigVal');
  function setBigText(text, tone) {
    bigEl._tw = (bigEl._tw || 0) + 1; bigEl._v = undefined;
    bigEl.textContent = text;
    bigEl.className = 'readout__value' + (tone ? ' text-' + tone : '');
    $('resbarV').textContent = text;
  }
  function setBigNumber(value, format) {
    bigEl.className = 'readout__value';
    $('resbarV').textContent = format(value);
    if (NST.tween && !firstPaint) NST.tween(bigEl, value, { duration: 700, format: format });
    else { bigEl._v = value; bigEl.textContent = format(value); }
  }
  function callout(el, icon, html, tone) {
    el.hidden = false;
    el.className = 'callout' + (tone ? ' callout--' + tone : '');
    el.innerHTML = ico(icon) + '<div>' + html + '</div>';
  }
  var firstPaint = true;

  // 7 losing trades in a row, drawn as what is left of the account after each one
  var bars = $('streakBars'), barEls = [];
  for (var n = 0; n <= 7; n++) {
    var b = document.createElement('span');
    b.innerHTML = '<i></i><em>' + n + '</em>';
    bars.appendChild(b); barEls.push(b);
  }
  function paintStreak(riskPct) {
    barEls.forEach(function (el, k) {
      var left = Math.pow(1 - riskPct, k);
      el.style.setProperty('--h', left.toFixed(4));
      el.className = left >= 0.9 ? 'is-ok' : left >= 0.8 ? 'is-caution' : 'is-bad';
    });
  }
  // the explanation graphic in the "learn" column mirrors the formula with live numbers
  function paintFlow(nodes) {
    ['fk0', 'fv0', 'fo0', 'fk1', 'fv1', 'fo1', 'fk2', 'fv2'].forEach(function (id, i) { var el = $(id); if (el) el.textContent = nodes[i]; });
  }

  /* ===== RENDER ===== */
  function update() {
    var riskPct = (Math.min(100, Math.max(0.1, parseFloat($('riskPct').value) || 0.1))) / 100;
    var slider = $('riskSlider');
    slider.style.setProperty('--fill', ((Math.min(10, riskPct * 100) - 0.1) / 9.9 * 100).toFixed(2) + '%');
    var sl;
    if (state.slMode === 'price') {
      var pf = pointsFromPrices(parseFloat($('entryPrice').value) || 0, parseFloat($('slPrice').value) || 0, pointSize());
      sl = pf ? pf.points : 0;
      $('priceHint').textContent = pf ? ('Jarak: ' + pf.points.toLocaleString('id-ID') + ' point · arah posisi: ' + pf.dir + (state.inst === 'custom' ? ' (custom memakai ukuran point 0.01 — gunakan mode Jarak Point untuk instrumen non-standar)' : '')) : 'Isi kedua harga — jarak point dihitung otomatis.';
    } else {
      sl = Math.max(0, parseFloat($('slPips').value) || 0);
    }
    var pv = pointValue();
    var C = classify(riskPct);
    $('gmark').style.setProperty('--at', (C.pos * 100).toFixed(2) + '%');
    var zl = $('zoneLabel'); zl.textContent = C.zone; zl.className = 'zone__label is-' + C.tone;
    $('zonePct').textContent = 'risk ' + (riskPct * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '% per trade';
    $('zoneDesc').textContent = C.d;
    var s7 = streak7(riskPct);
    $('streakBox').innerHTML = 'Uji jujur: <b>7 loss beruntun</b> di risk ini menyisakan <b>' + (s7 * 100).toFixed(1) + '%</b> modal Anda. ' + (s7 >= 0.9 ? 'Anda tetap berdiri tegak.' : s7 >= 0.8 ? 'Terluka, tapi masih bisa lanjut.' : 'Itu bukan drawdown — itu bencana.');
    paintStreak(riskPct);
    var warn = $('warnNote');
    warn.hidden = !(riskPct > 0.05);
    warn.innerHTML = riskPct > 0.05 ? ico('#i-triangle-exclamation-point') + '<div>Risk di atas 5% per trade: dibutuhkan kenaikan ' + ((1 / (1 - Math.min(riskPct * 7, 0.95)) - 1) * 100).toFixed(0) + '%+ hanya untuk pulih dari satu streak buruk. Kalkulator ini menghitungkan angkanya — keputusannya tetap di tangan Anda.</div>' : '';

    var pvTxt = '$' + pv.toFixed(pv < 1 ? 3 : 2) + '/point';
    if (state.mode === 'lot') {
      $('bigLabel').textContent = 'LOT YANG DIREKOMENDASIKAN';
      $('resbarK').textContent = 'LOT YANG DIREKOMENDASIKAN';
      var balUSD = toUSD(Math.max(0, parseFloat($('balance').value) || 0));
      var R = calcLot(balUSD, riskPct, sl, pv);
      if (!R || R.lot <= 0) {
        setBigText(R && R.lot === 0 ? '< 0.01 lot' : '—', 'caution');
        $('bigAlt').textContent = R && R.lot === 0 ? 'Modal belum cukup untuk risk & SL ini di 0.01 lot minimal — perbesar modal, perkecil SL, atau naikkan risk % secara sadar.' : 'Lengkapi parameter di panel kiri.';
        ['rRisk', 'rPip', 'rActual', 'rLoss'].forEach(function (id) { $(id).textContent = '—'; });
        $('formulaTxt').innerHTML = '—';
        paintFlow(['Modal / Balance', balUSD > 0 ? fmt(balUSD) : '—', '× ' + (riskPct * 100).toFixed(1) + '%', 'Risk per Trade', R ? fmt(R.riskUSD) : '—', '÷ (' + sl + ' point × ' + pvTxt + ')', 'Lot', R && R.lot === 0 ? '< 0.01 lot' : '—']);
        firstPaint = false;
        return;
      }
      setBigNumber(R.lot, function (v) { return v.toFixed(2) + ' lot'; });
      $('bigAlt').textContent = 'dari perhitungan mentah ' + R.lotRaw.toFixed(4) + ' lot — dibulatkan ke bawah';
      $('rRisk').innerHTML = fmt(R.riskUSD) + ' <small>' + fmtAlt(R.riskUSD) + '</small>';
      $('rPip').innerHTML = '$' + (R.lot * pv).toFixed(2) + ' <small>per point</small>';
      $('rActual').innerHTML = (R.actualRiskPct * 100).toFixed(2) + '%';
      $('rLoss').innerHTML = '−' + fmt(R.actualRiskUSD);
      $('formulaTxt').innerHTML =
        'Risk = ' + fmt(balUSD) + ' × ' + (riskPct * 100).toFixed(1) + '% = <b>' + fmt(R.riskUSD) + '</b><br>' +
        'Lot = ' + fmt(R.riskUSD) + ' ÷ (' + sl + ' point × ' + pvTxt + ') = <b>' + R.lot.toFixed(2) + ' lot</b>';
      paintFlow(['Modal / Balance', fmt(balUSD), '× ' + (riskPct * 100).toFixed(1) + '%', 'Risk per Trade', fmt(R.riskUSD), '÷ (' + sl + ' point × ' + pvTxt + ')', 'Lot', R.lot.toFixed(2) + ' lot']);
    } else {
      $('bigLabel').textContent = 'MODAL MINIMAL YANG DIBUTUHKAN';
      $('resbarK').textContent = 'MODAL MINIMAL YANG DIBUTUHKAN';
      var lotW = Math.max(0, parseFloat($('lotWant').value) || 0);
      var K = calcCapital(lotW, sl, pv, riskPct);
      if (!K) {
        setBigText('—'); $('bigAlt').textContent = 'Lengkapi parameter di panel kiri.';
        ['rRisk', 'rPip', 'rActual', 'rLoss'].forEach(function (id) { $(id).textContent = '—'; });
        $('formulaTxt').innerHTML = '—';
        paintFlow(['Lot', lotW > 0 ? lotW.toFixed(2) + ' lot' : '—', '× ' + sl + ' point × ' + pvTxt, 'Risk per Trade', '—', '÷ ' + (riskPct * 100).toFixed(1) + '%', 'Modal / Balance', '—']);
        firstPaint = false;
        return;
      }
      setBigNumber(K.capitalUSD, fmt);
      $('bigAlt').textContent = fmtAlt(K.capitalUSD) + ' — agar ' + lotW.toFixed(2) + ' lot = risk ' + (riskPct * 100).toFixed(1) + '%';
      $('rRisk').innerHTML = fmt(K.riskUSD) + ' <small>' + fmtAlt(K.riskUSD) + '</small>';
      $('rPip').innerHTML = '$' + (lotW * pv).toFixed(2) + ' <small>per point</small>';
      $('rActual').innerHTML = (riskPct * 100).toFixed(2) + '%';
      $('rLoss').innerHTML = '−' + fmt(K.riskUSD);
      $('formulaTxt').innerHTML =
        'Risk = ' + lotW.toFixed(2) + ' lot × ' + sl + ' point × ' + pvTxt + ' = <b>' + fmt(K.riskUSD) + '</b><br>' +
        'Modal = ' + fmt(K.riskUSD) + ' ÷ ' + (riskPct * 100).toFixed(1) + '% = <b>' + fmt(K.capitalUSD) + '</b>';
      paintFlow(['Lot', lotW.toFixed(2) + ' lot', '× ' + sl + ' point × ' + pvTxt, 'Risk per Trade', fmt(K.riskUSD), '÷ ' + (riskPct * 100).toFixed(1) + '%', 'Modal / Balance', fmt(K.capitalUSD)]);
    }

    /* ===== fitur lanjutan ===== */
    var lotNow = 0;
    if (state.mode === 'lot') {
      var balU = toUSD(Math.max(0, parseFloat($('balance').value) || 0));
      var RN = calcLot(balU, riskPct, sl, pv); lotNow = RN ? RN.lot : 0;
    } else { lotNow = Math.max(0, parseFloat($('lotWant').value) || 0); }

    var bb = $('budBox');
    if ($('budOn').checked) {
      var B = bullets(parseFloat($('dailyPct').value) || 3, riskPct * 100, Math.max(0, parseInt($('lossUsed').value, 10) || 0));
      if (B.sisa === 0) {
        callout(bb, '#i-octagon-x', '<span class="callout__big">AMUNISI HARI INI HABIS</span>Batas loss harian Anda sudah tercapai dengan ' + B.total + ' peluru terpakai. Menambah posisi sekarang bukan trading — itu balas dendam. <b>Market buka lagi besok.</b>', 'bad');
      } else {
        callout(bb, '#i-target', '<b>Anggaran risk harian:</b><span class="callout__big">' + B.sisa + ' dari ' + B.total + ' peluru tersisa</span>Dengan batas harian ' + (parseFloat($('dailyPct').value) || 3) + '% dan risk ' + (riskPct * 100).toFixed(1) + '% per trade, Anda punya maksimal ' + B.total + ' kesempatan loss hari ini sebelum wajib berhenti.');
      }
    } else bb.hidden = true;

    var mb = $('mgBox');
    if ($('mgOn').checked) {
      var me = parseFloat($('mgEntry').value) || 0;
      var M = marginEst(state.inst, lotNow, me, state.lev);
      if (state.inst === 'custom') { callout(mb, '#i-info', 'Cek margin tersedia untuk preset XAUUSD / Forex Major / Pair JPY. Untuk instrumen custom, lihat spesifikasi kontrak broker Anda.'); }
      else if (M === null || lotNow <= 0) { callout(mb, '#i-info', 'Isi harga entry' + (state.inst === 'jpy' ? '' : ' (dan pastikan lot terhitung)') + ' untuk menghitung margin.'); }
      else {
        var balU2 = toUSD(Math.max(0, parseFloat($('balance').value) || 0));
        var pctM = balU2 > 0 ? M / balU2 * 100 : 0;
        var warnM = pctM > 50 ? ' <b class="text-bad">Margin memakan lebih dari separuh modal — satu floating minus wajar bisa memicu margin call.</b>' : (pctM > 30 ? ' <b class="text-caution">Cukup berat — sisakan ruang untuk floating.</b>' : ' Masih longgar.');
        callout(mb, '#i-landmark', '<b>Margin di leverage 1:' + state.lev + ':</b><span class="callout__big">$' + M.toFixed(2) + '</span>' + (balU2 > 0 ? ('≈ ' + pctM.toFixed(1) + '% dari modal Anda.' + warnM) : ''), pctM > 50 ? 'bad' : pctM > 30 ? 'caution' : '');
      }
    } else mb.hidden = true;

    var rb = $('rrBox');
    if ($('rrOn').checked) {
      var tpRaw = parseFloat($('tpVal').value) || 0, tpPts = 0;
      if (state.slMode === 'price') {
        var ep2 = parseFloat($('entryPrice').value) || 0;
        tpPts = (ep2 > 0 && tpRaw > 0) ? Math.round(Math.abs(tpRaw - ep2) / pointSize()) : 0;
      } else tpPts = tpRaw;
      var wr = Math.min(0.99, Math.max(0.01, (parseFloat($('wrPct').value) || 50) / 100));
      var RR = rrCalc(sl, tpPts, wr);
      if (!RR) { callout(rb, '#i-info', 'Isi SL dan TP untuk menghitung risk:reward.'); }
      else {
        var ePos = RR.expectancy > 0;
        callout(rb, '#i-scale', '<b>Risk:Reward</b><span class="callout__big">1 : ' + RR.rr.toFixed(2) + '</span>Dengan winrate ' + (wr * 100).toFixed(0) + '%, ekspektasi <b class="' + (ePos ? 'text-ok' : 'text-bad') + '">' + (ePos ? '+' : '') + RR.expectancy.toFixed(2) + 'R per trade</b> — ' + (ePos ? 'positif; sistem layak diuji lebih jauh.' : 'NEGATIF; dengan angka ini, makin rajin trading makin cepat habis.') + ' Simulasikan pertumbuhannya di <a href="compound-calculator-nstrade.html">Compound Calculator (mode realistis)</a>.', ePos ? 'ok' : 'bad');
      }
    } else rb.hidden = true;

    saveLS();
    firstPaint = false;
  }

  /* init: localStorage dulu, lalu URL (URL menang) */
  try { applyParams(JSON.parse(localStorage.getItem(LS_KEY) || 'null')); } catch (e) {}
  (function () {
    if (location.search.length > 1) {
      var p = {};
      location.search.slice(1).split('&').forEach(function (kv) { var x = kv.split('='); if (x[0]) p[x[0]] = decodeURIComponent(x[1] || ''); });
      applyParams(p);
    }
  })();
  loadRate();
  update();

  /* ===== result bar: shown while you edit parameters with the result off screen ===== */
  (function () {
    var bar = $('resbar'), result = $('hasil'), tool = document.querySelector('.tool');
    if (!bar || !result || !tool || !('IntersectionObserver' in window)) return;
    var resultSeen = true, toolSeen = false, link = bar.querySelector('a');
    function sync() {
      var on = toolSeen && !resultSeen;
      bar.classList.toggle('is-on', on);
      bar.setAttribute('aria-hidden', String(!on));
      link.tabIndex = on ? 0 : -1;
    }
    new IntersectionObserver(function (e) { resultSeen = e[0].isIntersecting; sync(); }, { threshold: 0.12 }).observe(result);
    new IntersectionObserver(function (e) { toolSeen = e[0].isIntersecting; sync(); }, { rootMargin: '-35% 0px -35% 0px' }).observe(tool);
  })();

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
