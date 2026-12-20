/*
 * Peta Perjalanan Trader — level map, level interactions and the assessment.
 * The assessment data, scoring, result texts, share card and share link are
 * ported unchanged from the original page; only the DOM hooks follow the
 * revamped markup. Icons used from script: #i-check #i-link
 */
(function () {
  'use strict';
  var NST = window.NST || {};
  var $ = function (id) { return document.getElementById(id); };
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var isMobile = window.innerWidth < 820;
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };

  /* ---- Hero: the journey curve draws itself ---- */
  var em = $('eqmaster');
  if (em) setTimeout(function () { em.classList.add('is-play'); }, 300);

  /* ---- Levels in view + level rail (minimap) ---- */
  var lvs = Array.prototype.slice.call(document.querySelectorAll('.lv'));
  var rail = $('mmap');
  var mm = rail ? Array.prototype.slice.call(rail.querySelectorAll('.rail__item')) : [];
  var railFill = rail && rail.querySelector('.rail__line span');
  var railNow = $('mmapNow');

  if ('IntersectionObserver' in window) {
    var io2 = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.classList.add('is-in');
        if (e.target.id === 'lv3') runChecklist();
        if (e.target.id === 'lv4') runCounter();
      });
    }, { threshold: isMobile ? 0.18 : 0.35 });
    lvs.forEach(function (s) { io2.observe(s); });
  } else {
    lvs.forEach(function (s) { s.classList.add('is-in'); });
    setTimeout(function () { runChecklist(); runCounter(); }, 0);
  }

  // rail: which level is being read, and how far up the map you are
  var activeLv = -1;
  function railFrame(y, vh) {
    if (!lvs.length) return;
    var mark = vh * 0.5, current = 0;
    var first = lvs[0].getBoundingClientRect(), last = lvs[lvs.length - 1].getBoundingClientRect();
    if (last.bottom < -400 || first.top > vh + 400) return;
    lvs.forEach(function (s, i) { if (s.getBoundingClientRect().top <= mark) current = i; });
    if (railFill) railFill.style.setProperty('--p', clamp((mark - first.top) / Math.max(1, last.top - first.top), 0, 1).toFixed(4));
    if (current !== activeLv) {
      activeLv = current;
      mm.forEach(function (a, i) {
        a.classList.toggle('is-active', i === current);
        a.classList.toggle('is-done', i < current);
        if (i === current) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current');
      });
      if (railNow && mm[current]) railNow.textContent = mm[current].getAttribute('data-tag');
    }
  }
  if (NST.onFrame) { NST.onFrame(railFrame); NST.requestFrame(); }
  else { window.addEventListener('scroll', function () { railFrame(window.scrollY, window.innerHeight); }, { passive: true }); railFrame(window.scrollY, window.innerHeight); }

  /* ---- Mobile dock: one action while you climb; leaves once the assessment is reached ---- */
  (function () {
    var dock = $('tjDock'), cue = document.querySelector('.scrollcue'), assess = $('assess');
    if (!dock || !cue || !assess) return;
    var link = dock.querySelector('a'), state = null;
    function dockFrame(y, vh) {
      var on = cue.getBoundingClientRect().bottom < 0 && assess.getBoundingClientRect().top > vh * 0.8;
      if (on === state) return;
      state = on;
      dock.classList.toggle('is-on', on);
      dock.setAttribute('aria-hidden', String(!on));
      if (link) link.tabIndex = on ? 0 : -1;
    }
    if (NST.onFrame) { NST.onFrame(dockFrame); NST.requestFrame(); }
    else { window.addEventListener('scroll', function () { dockFrame(window.scrollY, window.innerHeight); }, { passive: true }); }
  })();

  /* ---- L1: tombol ALL-IN kabur ---- */
  var ab = $('allinBtn'), abox = $('allin'), dodges = 0;
  function punch() {
    ab.style.display = 'none';
    $('allinCap').textContent = 'REFLEKS MENGHINDAR ITU YANG MENYELAMATKAN AKUN ANDA. TAHAN DIRI = SKILL.';
  }
  if (ab && abox) {
    if (!isMobile && !reduced) {
      ab.addEventListener('mouseenter', function () {
        dodges++;
        if (dodges > 3) { punch(); return; }
        var r = abox.getBoundingClientRect();
        var nx = 10 + Math.random() * (r.width - 140), ny = Math.random() * (r.height - 46);
        ab.style.left = nx + 'px'; ab.style.top = ny + 'px'; ab.style.transform = 'none';
      });
    }
    ab.addEventListener('click', function (e) { e.preventDefault(); punch(); });
  }

  /* ---- L2: sapu indikator ---- */
  var sweep = $('sweepBtn');
  if (sweep) sweep.addEventListener('click', function () {
    Array.prototype.forEach.call(document.querySelectorAll('.ind'), function (x, i) { setTimeout(function () { x.classList.add('swept'); }, i * 70); });
    this.style.display = 'none';
    $('sweepCap').textContent = 'LEBIH JELAS, KAN? YANG ANDA BUTUHKAN BUKAN INDIKATOR BARU — TAPI SATU SISTEM YANG DIPATUHI.';
  });

  /* ---- L3: checklist ---- */
  var chkDone = false;
  function runChecklist() {
    if (chkDone) return; chkDone = true;
    var items = document.querySelectorAll('#chk3 li');
    Array.prototype.forEach.call(items, function (li, i) { setTimeout(function () { li.classList.add('done'); }, reduced ? 0 : 400 + i * 450); });
  }

  /* ---- L4: counter stabil ---- */
  var cntDone = false;
  function runCounter() {
    if (cntDone) return; cntDone = true;
    var el = $('eqcount');
    if (!el) return;
    var v = 10000, target = 18240, t0 = null, dur = reduced ? 0 : 3800;
    if (!dur) { el.textContent = '$18,240'; return; }
    function step(ts) {
      if (!t0) t0 = ts;
      var p = Math.min((ts - t0) / dur, 1);
      var cur = v + (target - v) * p + Math.sin(p * 28) * p * 60 * (1 - p);
      el.textContent = '$' + Math.round(cur).toLocaleString('en-US');
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  /* ================= ASSESSMENT (data as on the original page) ================= */
  var QUESTIONS = [
    { q: 'Akun Anda turun 20%. Untuk balik ke modal awal, perlu naik berapa?',
      o: [['20% — turun 20 naik 20, impas', 0], ['Sekitar 22%', 1], ['25%', 4], ['Lebih dari 30%', 2]] },
    { q: 'Dua trader: satu pakai leverage 1:500, satu 1:100. Lot dan jarak stop loss-nya sama persis. Siapa rugi lebih besar kalau stop loss kena?',
      o: [['Yang pakai 1:500', 1], ['Sama — yang menentukan lot dan jarak stop, bukan leverage', 5], ['Yang pakai 1:100', 2], ['Tergantung brokernya', 0]] },
    { q: 'Posisi Anda minus mendekati stop loss, tapi analisa Anda masih terasa benar. Biasanya Anda:',
      o: [['Geser stop loss sedikit, beri ruang napas', 0], ['Tambah posisi supaya harga rata-rata turun', 1], ['Tutup manual — tidak tahan lihat merahnya', 2], ['Biarkan kena; stop loss itu bagian sistem, bukan pendapat', 4]] },
    { q: 'Anda buka BUY EURUSD, BUY GBPUSD, dan SELL USDCHF sekaligus. Ini artinya:',
      o: [['Praktis satu posisi besar melawan USD', 5], ['Terdiversifikasi — tiga pair berbeda', 1], ['Saling mengunci, jadi lebih aman', 0], ['Belum pernah kepikiran sejauh itu', 2]] },
    { q: 'Habis profit lima kali beruntun. Lot untuk posisi berikutnya:',
      o: [['Dinaikkan — lagi panas, manfaatkan', 0], ['Naik sedikit, sesuai aturan yang sudah ditulis sejak awal', 4], ['Tetap sama persis, apa pun yang terjadi', 3], ['Diturunkan — takut hoki-nya habis', 1]] },
    { q: 'Lima belas menit sebelum berita besar (misalnya NFP), posisi Anda sedang terbuka:',
      o: [['Tambah posisi — volatilitas itu peluang', 0], ['Biarkan saja, stop loss sudah terpasang', 2], ['Kurangi atau tutup — spread melebar dan stop loss bisa dilewati', 5], ['Saya tidak pernah cek kalender berita', 1]] },
    { q: 'Jurnal trading Anda isinya apa?',
      o: [['Alasan entry, plus catatan apakah eksekusinya patuh plan', 5], ['Screenshot chart saat entry dan exit', 2], ['Angka profit atau rugi saja', 1], ['Belum punya jurnal', 0]] },
    { q: 'Modal Anda jadi sepuluh kali lipat besok. Yang pertama berubah:',
      o: [['Lot ikut naik sepuluh kali lipat', 0], ['Tetap dulu, naik pelan-pelan', 2], ['Dipecah ke beberapa akun dengan sistem dan pair berbeda', 5], ['Cari sistem baru yang cocok untuk modal besar', 1]] }
  ];
  /* c = colour used on the downloadable share card and the print sheet (original artwork) */
  var LEVELS = [
    { n: 'Penonton', c: '#EF4444', d: 'Anda masih di tepi lapangan. Kabar baiknya: Anda belum punya kebiasaan buruk yang harus dibongkar. Mulailah dari fondasi yang benar — bukan dari sinyal.', cta: ['Gabung Grup VIP — dampingi 3 langkah ini', 'https://nanya.online/telens', 'Lead'], sub: 'Anda mulai dari nol. Di grup VIP, tiga langkah tadi dijalankan bareng tim, bukan ditebak sendiri.' },
    { n: 'Penjudi', c: '#F97316', d: 'Anda trading dengan harapan, bukan sistem. Satu-dua kemenangan besar justru memperkuat kebiasaan yang akan menghabiskan akun Anda. Yang Anda butuhkan bukan sinyal sakti — struktur.', cta: ['Gabung Grup VIP — hentikan kebiasaan judi', 'https://nanya.online/telens', 'Lead'], sub: 'Yang Anda butuhkan bukan sinyal sakti, tapi lingkungan yang memaksa disiplin. Itu yang grup VIP berikan.' },
    { n: 'Pemburu Holy Grail', c: '#EAB308', d: 'Ilmu Anda sudah banyak — mungkin terlalu banyak. Masalahnya bukan di chart, tapi di kepala: disiplin dan psikologi. Berhenti menambah indikator, mulai membereskan akar.', cta: ['Gabung Grup VIP — berhenti ganti sistem', 'https://nanya.online/telens', 'Lead'], sub: 'Di grup VIP Anda dapat satu sistem yang dijelaskan alasannya, plus tempat bertanya saat ragu.' },
    { n: 'Murid Sistem', c: '#22D3EE', d: 'Sistem sudah ada — ujiannya sekarang kepatuhan. Di level ini, bimbingan 1-on-1 yang membedah eksekusi Anda secara langsung adalah akselerator paling cepat.', cta: ['Gabung Grup VIP — kepatuhan yang dijaga', 'https://nanya.online/telens', 'Lead'], sub: 'Sistem sudah ada, tinggal konsisten. Di grup VIP eksekusi Anda dikoreksi saat melenceng.' },
    { n: 'Trader Konsisten', c: '#3D6BF0', d: 'Profit Anda sudah bisa diprediksi. Pertanyaan berikutnya bukan "bagaimana profit lebih besar di satu akun" — tapi bagaimana membangun skala tanpa merusak konsistensi. Itu dunia multi-akun.', cta: ['Gabung Grup VIP — skalakan dengan aman', 'https://nanya.online/telens', 'Lead'], sub: 'Diskusi harian bersama trader yang sudah menjalankan multi-akun, termasuk kerangka Ternak Akun.' },
    { n: 'Operator Portofolio', c: '#D8B26A', d: 'Anda sudah berpikir seperti pemilik portofolio. Level ini soal memperdalam mesin: diversifikasi sistem, otomasi EA, dan manajemen cashflow antar-akun. Selamat datang di kerajaan Ternak Akun.', cta: ['Gabung Grup VIP — komunitas operator', 'https://nanya.online/telens', 'Lead'], sub: 'Market selalu punya pelajaran berikutnya. Di grup VIP Anda mengasahnya bersama operator lain.' }
  ];
  /* on-page colour per level: design-system tokens (see trader-journey.css) */
  var UI_COLOR = ['var(--l0)', 'var(--l1)', 'var(--l2)', 'var(--l3)', 'var(--l4)', 'var(--l5)'];

  /* ===== Lead maksimal SEKALI per sesi + JoinClick tiap klik (aktif bila pixel dipasang) ===== */
  function nsLeadSudah() { try { return sessionStorage.getItem('ns_lead') === '1'; } catch (e) { return window.__nsLead === true; } }
  function nsLeadTandai() { try { sessionStorage.setItem('ns_lead', '1'); } catch (e) { window.__nsLead = true; } }
  function nsLead(asal) {
    if (typeof fbq !== 'function') return;
    try {
      fbq('trackCustom', 'JoinClick', { channel: 'whatsapp', from: asal || 'trader-journey' });
      if (nsLeadSudah()) return;
      nsLeadTandai();
      fbq('track', 'Lead', { content_name: 'trader-journey', content_category: asal || '' });
    } catch (e) {}
  }
  function tjTrack(ev, data) { if (typeof fbq === 'function') { try { fbq('trackCustom', ev, data || {}); } catch (e) {} } }

  var ROADMAPS = [
    ['Berhenti hanya menonton: buka akun demo hari ini, eksekusi 10 posisi pertama dengan risk mini.', 'Kuasai 3 fondasi dari Help Center: margin, lot, dan stop loss — sebelum istilah lain.', 'Ikuti satu sesi live trade sebagai pengamat aktif: catat alasan entry, bukan sekadar hasilnya.'],
    ['Pasang stop loss di 100% posisi selama 30 hari — tanpa satu pun pengecualian.', 'Turunkan risk ke maksimal 1–2% per posisi. Bertahan dulu, baru bertumbuh.', 'Masuk lingkungan terstruktur: pelajari konteks di balik signal, bukan sekadar mengikutinya.'],
    ['Puasa indikator: maksimal 2 di chart selama 30 hari. Rasakan bedanya.', 'Pilih SATU sistem dan tulis aturannya dalam satu halaman — entry, exit, risk.', 'Mulai buat jurnal trading: catat alasan entry dan apakah eksekusinya patuh plan — bukan cuma hasilnya. Dari situ akar psikologisnya kelihatan.'],
    ['Jurnal 100% posisi + jadwal review mingguan yang tidak bisa ditawar.', 'Audit kepatuhan: tandai setiap pelanggaran plan dan hitung biayanya dalam dolar.', 'Percepat dengan bimbingan 1-on-1 — eksekusi Anda dibedah langsung, bukan teori.'],
    ['Bekukan risk per trade — godaan menaikkan lot adalah perusak konsistensi nomor satu.', 'Pisahkan sebagian modal ke akun kedua sebagai uji diversifikasi nyata.', 'Pelajari kerangka multi-akun untuk menskalakan tanpa menghancurkan yang sudah dibangun.'],
    ['Standarisasi SOP antar-akun dan otomasi eksekusi di jalur yang sudah teruji.', 'Kelola cashflow seperti bisnis: jadwal WD, realokasi antar mesin, catat semuanya.', 'Terus tajamkan sistem bersama komunitas operator — market selalu punya pelajaran berikutnya.']
  ];

  function toAssess() {
    var a = $('assess');
    if (a) a.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
  }

  /* ---- ?lv=N banner penantang + localStorage ingatan ---- */
  (function () {
    var b = $('tjBanner');
    if (!b) return;
    var p = new URLSearchParams(location.search);
    var lvp = parseInt(p.get('lv'));
    if (!isNaN(lvp) && lvp >= 0 && lvp <= 5) {
      b.innerHTML = 'Seseorang membagikan hasilnya: <b>Level ' + lvp + ' — ' + LEVELS[lvp].n + '</b>. Anda di mana? <a id="tjGo" role="button" tabindex="0">Ikut assessment ↓</a>';
      b.hidden = false;
    } else {
      try {
        var mem = JSON.parse(localStorage.getItem('nst_tj') || 'null');
        if (mem && typeof mem.lv === 'number') {
          var days = Math.max(1, Math.round((Date.now() - mem.ts) / 86400000));
          b.innerHTML = 'Terakhir tes ' + days + ' hari lalu Anda di <b>Level ' + mem.lv + ' — ' + LEVELS[mem.lv].n + '</b>. Sudah naik level? <a id="tjGo" role="button" tabindex="0">Tes ulang ↓</a>';
          b.hidden = false;
        }
      } catch (e) {}
    }
    var go = $('tjGo');
    if (go) {
      go.addEventListener('click', toAssess);
      go.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toAssess(); } });
    }
  })();

  var qi = 0, answers = [];
  var aq = $('aq'), aopt = $('aopt'), aprog = $('aprog'), abar = $('abarFill'), aslide = $('aslide');
  if (!aq || !aopt) return;

  function renderQ() {
    aprog.textContent = 'PERTANYAAN ' + (qi + 1) + ' / ' + QUESTIONS.length;
    abar.style.setProperty('--at', (qi / QUESTIONS.length * 100) + '%');
    aq.textContent = QUESTIONS[qi].q;
    aopt.innerHTML = '';
    QUESTIONS[qi].o.forEach(function (o) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'option';
      var t = document.createElement('span'); t.textContent = o[0]; b.appendChild(t);
      b.addEventListener('click', function () { if (!pindah) b.classList.add('is-active'); pick(o[1]); });
      aopt.appendChild(b);
    });
  }
  var pindah = false;   /* kunci saat animasi ganti soal berjalan */
  function pick(v) {
    /* Tanpa kunci ini, ketukan cepat menumpuk: jawaban bertambah sebelum nomor soal
       sempat naik, lalu nomor soal melompat melewati soal terakhir dan tes berhenti. */
    if (pindah || qi >= QUESTIONS.length) return;
    if (answers.length === 0) tjTrack('AssessmentStart');
    answers.push(v);
    if (qi < QUESTIONS.length - 1) {
      pindah = true;
      aslide.classList.add('slide-out');
      setTimeout(function () {
        qi++; renderQ(); pindah = false;
        aslide.classList.remove('slide-out'); aslide.classList.add('slide-in');
        setTimeout(function () { aslide.classList.remove('slide-in'); }, 380);
      }, reduced ? 0 : 280);
    } else { pindah = true; finish(); }
  }

  var finalLv = 0;
  function finish() {
    abar.style.setProperty('--at', '100%');
    var avg = answers.reduce(function (a, b) { return a + b; }, 0) / answers.length;
    finalLv = Math.max(0, Math.min(5, Math.round(avg)));
    var L = LEVELS[finalLv];
    $('acard').style.display = 'none';
    var R = $('result');
    R.style.setProperty('--rc', UI_COLOR[finalLv]);
    R.setAttribute('data-level', String(finalLv));
    $('rlv').textContent = 'HASIL ANDA · LEVEL ' + finalLv;
    $('rname').textContent = L.n;
    $('rdiag').textContent = L.d;
    var cta = $('rcta');
    $('rctaLabel').textContent = L.cta[0]; cta.href = L.cta[1];
    cta.onclick = function () { nsLead('cta'); };
    $('rsub').innerHTML = L.sub;
    /* roadmap per level */
    var rl = $('roadmapList'); rl.innerHTML = '';
    ROADMAPS[finalLv].forEach(function (s) { var li = document.createElement('li'); var sp = document.createElement('span'); sp.textContent = s; li.appendChild(sp); rl.appendChild(li); });
    $('roadmapHead').textContent = finalLv < 5 ? '3 langkah naik ke Level ' + (finalLv + 1) : '3 fokus mempertajam level Anda';
    try { localStorage.setItem('nst_tj', JSON.stringify({ lv: finalLv, ts: Date.now() })); } catch (e) {}
    tjTrack('AssessmentComplete', { level: finalLv, levelName: L.n });
    if (!cta.__bound) { cta.__bound = 1; cta.addEventListener('click', function () { tjTrack('JourneyCTAClick', { level: finalLv }); }); }
    $('vipHead').textContent = finalLv < 5 ? 'Jalankan 3 langkah itu bareng tim, bukan sendirian' : 'Terus tajamkan bareng operator lain';
    if (window.nsStudio && typeof window.nsStudio.applyLevel === 'function') { window.nsStudio.applyLevel(finalLv); }
    /* level meter: lights up step by step to where you are */
    Array.prototype.forEach.call(document.querySelectorAll('#lvMeter li'), function (li, i) {
      li.classList.remove('is-on', 'is-at');
      if (i < finalLv) li.classList.add('is-on');
      if (i === finalLv) li.classList.add('is-at');
    });
    R.hidden = false;
    R.classList.remove('show'); void R.offsetWidth; R.classList.add('show');
    R.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    try { R.focus({ preventScroll: true }); } catch (e) {}
  }
  $('retake').addEventListener('click', function () {
    qi = 0; answers = []; pindah = false;
    var R = $('result');
    R.classList.remove('show'); R.hidden = true;
    $('acard').style.display = '';
    renderQ();
    toAssess();
  });
  renderQ();

  /* ---- Share: kartu canvas + salin teks (artwork as on the original page) ---- */
  function drawCard(w, hgt) {
    var cv = $('shareCanvas'); cv.width = w; cv.height = hgt;
    var x = cv.getContext('2d'), L = LEVELS[finalLv];
    x.fillStyle = '#05070D'; x.fillRect(0, 0, w, hgt);
    x.strokeStyle = 'rgba(140,160,200,0.07)'; x.lineWidth = 1;
    for (var g = 0; g < Math.max(w, hgt); g += 54) { x.beginPath(); x.moveTo(g, 0); x.lineTo(g, hgt); x.stroke(); x.beginPath(); x.moveTo(0, g); x.lineTo(w, g); x.stroke(); }
    var cy = hgt / 2;
    var grd = x.createLinearGradient(w * .08, 0, w * .92, 0);
    grd.addColorStop(0, '#EF4444'); grd.addColorStop(.5, '#EAB308'); grd.addColorStop(1, '#D8B26A');
    x.strokeStyle = grd; x.lineWidth = 7; x.lineCap = 'round'; x.lineJoin = 'round';
    x.beginPath(); x.moveTo(w * .09, cy + hgt * .22);
    [[.17, .26], [.24, .17], [.30, .24], [.37, .15], [.44, .18], [.52, .10], [.60, .06], [.69, .00], [.78, -.06], [.86, -.13], [.91, -.17]].forEach(function (p) { x.lineTo(w * p[0] ? w * (0.09 + (p[0] - 0.09)) : 0, cy + hgt * p[1]); });
    x.stroke();
    x.textAlign = 'center';
    x.fillStyle = '#ECEFF5'; x.font = '800 ' + Math.round(w * .037) + 'px "Space Grotesk", Inter, sans-serif';
    x.fillText('NS TRADE', w / 2, hgt * .10);
    x.fillStyle = '#8A94AE'; x.font = '600 ' + Math.round(w * .030) + 'px Inter, sans-serif';
    x.fillText('PETA PERJALANAN TRADER', w / 2, hgt * .165);
    x.fillStyle = L.c; x.font = '800 ' + Math.round(w * .056) + 'px "Space Grotesk", Inter, sans-serif';
    x.fillText('SAYA DI LEVEL ' + finalLv, w / 2, hgt * .25);
    x.fillStyle = '#ECEFF5'; x.font = '800 ' + Math.round(w * .075) + 'px "Space Grotesk", Inter, sans-serif';
    x.fillText(L.n.toUpperCase(), w / 2, hgt * .34);
    x.fillStyle = '#8A94AE'; x.font = '500 ' + Math.round(w * .027) + 'px Inter, sans-serif';
    x.fillText('Anda di level berapa?', w / 2, hgt * .86);
    x.fillStyle = '#D8B26A'; x.font = '700 ' + Math.round(w * .029) + 'px "JetBrains Mono", monospace';
    x.fillText('nst-vip.id/trader-journey?lv=' + finalLv, w / 2, hgt * .905);
    return cv;
  }
  function dlCanvas(cv, name) { var a = document.createElement('a'); a.download = name; a.href = cv.toDataURL('image/png'); a.click(); }
  /* the card fonts are only used on canvas, so make sure they are in memory first */
  function withFonts(fn) {
    if (!document.fonts || !document.fonts.load) { fn(); return; }
    Promise.all(['700 40px "Space Grotesk"', '600 30px Inter', '500 30px Inter', '700 30px "JetBrains Mono"'].map(function (f) {
      return document.fonts.load(f, 'NS TRADE').catch(function () {});
    })).then(fn, fn);
  }
  $('dlStory').addEventListener('click', function () { withFonts(function () { dlCanvas(drawCard(1080, 1920), 'level-trader-story.png'); tjTrack('JourneyShare', { type: 'story', level: finalLv }); }); });
  $('dlCard').addEventListener('click', function () { withFonts(function () { dlCanvas(drawCard(1080, 1080), 'level-trader-saya.png'); tjTrack('JourneyShare', { type: 'feed', level: finalLv }); }); });

  /* PDF roadmap (cetak halaman setelah tes selesai) */
  function buildTjPrint() {
    var pr = $('tjPrint');
    if (!pr) return;
    if (typeof finalLv !== 'number' || !$('result').classList.contains('show')) { pr.innerHTML = '<p>Selesaikan assessment dulu untuk mengunduh roadmap.</p>'; return; }
    var L = LEVELS[finalLv];
    var steps = ROADMAPS[finalLv].map(function (s) { return '<li>' + s + '</li>'; }).join('');
    pr.innerHTML = '<div class="ph"><span>NS TRADE — Roadmap Trader Journey</span><span style="font-size:11px;color:#5d6b80;font-weight:500;">' + new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) + '</span></div>' +
      '<div style="font-size:11px;color:#5d6b80;">HASIL ASSESSMENT</div>' +
      '<div class="lvl" style="color:' + L.c + ';">LEVEL ' + finalLv + ' — ' + L.n + '</div>' +
      '<p>' + L.d + '</p>' +
      '<h3>' + (finalLv < 5 ? '3 Langkah Naik ke Level ' + (finalLv + 1) : '3 Fokus Mempertajam Level Anda') + '</h3><ol>' + steps + '</ol>' +
      '<h3>Langkah Berikutnya</h3><p>' + L.cta[0] + ' → ' + L.cta[1] + '</p>' +
      '<div class="disc"><b>Disclaimer:</b> Assessment ini alat bantu edukatif, bukan penilaian finansial formal. Trading produk ber-leverage berisiko tinggi. NS TRADE — Penasihat Berjangka berlisensi BAPPEBTI No. 03/BAPPEBTI/SI-PNB/07/2025 · PT. Nusantara Sentosa Teknologi (NIB 1402220076881) · nst-vip.id/trader-journey</div>';
  }
  var _dlPdf = $('dlPdf'); if (_dlPdf) _dlPdf.addEventListener('click', function () { buildTjPrint(); window.print(); tjTrack('JourneyPdf', { level: finalLv }); });
  window.addEventListener('beforeprint', buildTjPrint);

  var _cpShare = $('cpShare'); if (_cpShare) _cpShare.addEventListener('click', function () {
    var L = LEVELS[finalLv];
    var txt = 'Saya di LEVEL ' + finalLv + ' — ' + L.n + ' di Peta Perjalanan Trader NS TRADE. Anda di level berapa? 👉 https://nst-vip.id/trader-journey?lv=' + finalLv;
    var btn = this, lbl = btn.querySelector('[data-label]'), use = btn.querySelector('use');
    function done() {
      lbl.textContent = 'Tersalin'; if (use) use.setAttribute('href', '#i-check');
      setTimeout(function () { lbl.textContent = 'Salin Link'; if (use) use.setAttribute('href', '#i-link'); }, 2200);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(txt).then(done).catch(function () { window.prompt('Salin:', txt); }); }
    else { window.prompt('Salin:', txt); }
  });
})();
