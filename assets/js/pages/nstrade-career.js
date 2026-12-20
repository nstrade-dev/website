/*
 * Career — talent pool.
 * Open roles come from GET /api/talent/jobs (the static cards in the page are
 * the fallback). Every "Lamar" / "Kirim Profil" / "Masuk Talent Pool" opens one
 * dialog that posts to POST /api/talent/apply (multipart). Backend:
 * functions/api/_talent.js. Limits here must match it: 5 MB file, 20–800
 * characters of pitch, the three checks, file or portfolio link required.
 */
(function () {
  'use strict';

  var dialog = document.getElementById('applyDialog');
  if (!dialog || typeof dialog.showModal !== 'function') return; // no <dialog>: static links in <noscript> remain

  var MAX_FILE = 5 * 1024 * 1024;
  var EXT = ['pdf', 'doc', 'docx', 'png', 'jpg', 'jpeg', 'webp'];
  var list = document.getElementById('jobsList');
  var form = document.getElementById('applyForm');
  var wrap = document.getElementById('applyFormWrap');
  var done = document.getElementById('applyDone');
  var doneMsg = document.getElementById('applyDoneMsg');
  var title = document.getElementById('applyTitle');
  var roleLine = document.getElementById('applyRoleLine');
  var roleIn = document.getElementById('applyRole');
  var err = document.getElementById('applyErr');
  var submit = document.getElementById('applySubmit');
  var submitHTML = submit.innerHTML;
  var file = document.getElementById('applyResume');
  var drop = document.getElementById('applyDrop');
  var fileName = document.getElementById('applyFileName');
  var fileMeta = document.getElementById('applyFileMeta');
  var pitch = form.elements.pitch;
  var count = document.getElementById('applyCount');
  var current = 'future';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function kb(n) { return n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }

  /* ---------- dialog ---------- */
  function open(roleId, roleTitle) {
    current = roleId || 'future';
    form.reset();
    roleIn.value = current;
    title.textContent = current === 'future' ? 'Kirim profil Anda' : 'Lamar: ' + roleTitle;
    roleLine.textContent = current === 'future'
      ? 'Satu profil untuk semua peluang yang akan datang. Tim kami menghubungi saat ada posisi yang cocok.'
      : 'Isi form singkat ini. Butuh ±1 menit.';
    hideError();
    resetFile();
    updateCount();
    setBusy(false);
    wrap.hidden = false;
    done.hidden = true;
    dialog.showModal();
    setTimeout(function () { var f = document.getElementById('applyName'); if (f) f.focus(); }, 60);
  }
  function close() { dialog.close(); }

  dialog.addEventListener('click', function (e) {
    if (e.target.closest('[data-close]')) { close(); return; }
    // click on the backdrop (outside the panel) closes
    var r = dialog.getBoundingClientRect();
    if (e.target === dialog && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) close();
  });

  function roleFrom(el) {
    var card = el.closest('[data-job]');
    var t = card && card.querySelector('.job__title');
    return t ? t.textContent.trim() : '';
  }
  // any [data-apply] button, or a click anywhere on a job card
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-apply]');
    var card = !btn && e.target.closest('[data-job]');
    if (card && e.target.closest('a')) return;
    var src = btn || (card && card.querySelector('[data-apply]'));
    if (!src) return;
    e.preventDefault();
    open(src.getAttribute('data-apply'), roleFrom(src));
  });

  /* ---------- form helpers ---------- */
  function showError(msg) {
    err.querySelector('span').textContent = msg;
    err.hidden = false;
    err.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  function hideError() { err.hidden = true; }
  function setBusy(on) {
    submit.disabled = on;
    submit.innerHTML = on ? '<span class="spin" aria-hidden="true"></span>Mengirim...' : submitHTML;
  }
  function updateCount() {
    var n = pitch.value.trim().length;
    count.textContent = pitch.value.length + ' / 800' + (n < 20 ? ' · min. 20 karakter' : '');
    count.classList.toggle('is-short', n > 0 && n < 20);
  }
  pitch.addEventListener('input', updateCount);

  function resetFile() {
    drop.classList.remove('has-file', 'is-over');
    fileName.textContent = 'Pilih file atau tarik ke sini';
    fileMeta.textContent = 'PDF, DOC, DOCX, PNG, JPG, WEBP';
  }
  function showFile() {
    var f = file.files[0];
    if (!f) { resetFile(); return; }
    drop.classList.add('has-file');
    fileName.textContent = f.name;
    fileMeta.textContent = kb(f.size) + (f.size > MAX_FILE ? ' · terlalu besar, maks 5 MB' : ' · klik untuk ganti');
  }
  file.addEventListener('change', function () { hideError(); showFile(); });
  ['dragenter', 'dragover'].forEach(function (t) {
    drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add('is-over'); });
  });
  ['dragleave', 'drop'].forEach(function (t) {
    drop.addEventListener(t, function () { drop.classList.remove('is-over'); });
  });
  drop.addEventListener('drop', function (e) {
    e.preventDefault();
    if (e.dataTransfer && e.dataTransfer.files.length) { file.files = e.dataTransfer.files; showFile(); }
  });

  /* ---------- submit ---------- */
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    hideError();

    var f = file.files[0];
    var portfolio = form.elements.portfolio.value.trim();
    if (form.elements.name.value.trim().length < 2) { showError('Nama terlalu pendek.'); return; }
    if (form.elements.contact.value.trim().length < 5) { showError('Isi email atau nomor WhatsApp yang valid.'); return; }
    if (pitch.value.trim().length < 20) { showError('Ceritakan sedikit lebih banyak (min. 20 karakter).'); return; }
    if (f && EXT.indexOf((f.name.split('.').pop() || '').toLowerCase()) < 0) { showError('Format file harus PDF, DOC, DOCX, atau gambar.'); return; }
    if (f && f.size > MAX_FILE) { showError('File maksimal 5 MB. Silakan lampirkan link sebagai gantinya.'); return; }
    if (!f && !portfolio) { showError('Lampirkan file atau tempel link portofolio.'); return; }
    if (!form.elements.chk_risk.checked || !form.elements.chk_edu.checked || !form.elements.chk_process.checked) {
      showError('Semua pernyataan pemahaman wajib dicentang.'); return;
    }

    setBusy(true);
    var fd = new FormData(form);
    fd.set('role', current || 'future');

    fetch('/api/talent/apply', { method: 'POST', body: fd, cache: 'no-store' })
      .then(function (r) { return r.json().catch(function () { return { ok: false, message: 'Terjadi kesalahan. Coba lagi.' }; }); })
      .then(function (data) {
        if (!data || !data.ok) throw new Error((data && data.message) || 'Gagal mengirim lamaran.');
        if (!data.duplicate && typeof window.trackMetaEvent === 'function') {
          try { window.trackMetaEvent('SubmitApplication', { content_name: 'talent-pool', content_category: current }); } catch (_e) {}
        }
        doneMsg.textContent = data.duplicate
          ? 'Lamaran Anda sudah kami terima sebelumnya. Tim kami akan meninjau profil Anda.'
          : 'Terima kasih. Lamaran Anda sudah masuk — tim kami akan meninjau dan menghubungi jika cocok.';
        wrap.hidden = true;
        done.hidden = false;
        var b = done.querySelector('button'); if (b) b.focus();
      })
      .catch(function (ex) {
        showError(ex.message || 'Gagal mengirim. Coba lagi.');
        setBusy(false);
      });
  });

  /* ---------- open roles from the database ---------- */
  var ARROW = '<svg class="ico btn__arrow" aria-hidden="true"><use href="#i-arrow-right"/></svg>';
  function jobCard(j) {
    var tags = (j.tags || []).map(function (t) { return '<li class="tag">' + esc(t) + '</li>'; }).join('');
    return '<article class="card job is-in" data-job="' + esc(j.id) + '">'
      + '<div class="job__main">'
      + '<div class="job__meta"><span class="pill pill--blue">' + esc(j.type || 'Open role') + '</span>'
      + (j.location ? '<span class="job__loc"><svg class="ico" aria-hidden="true"><use href="#i-map-pin"/></svg>' + esc(j.location) + '</span>' : '')
      + '</div>'
      + '<h3 class="h3 job__title">' + esc(j.title) + '</h3>'
      + '<p class="card__desc">' + esc(j.summary) + '</p>'
      + (tags ? '<ul class="tags">' + tags + '</ul>' : '')
      + '</div>'
      + '<button class="btn btn--ghost job__apply" type="button" data-apply="' + esc(j.id) + '">Lamar ' + ARROW + '</button>'
      + '</article>';
  }
  function futureCard() {
    return '<article class="card job job--soon is-in" data-job="future">'
      + '<div class="job__main"><span class="pill">Talent Pool</span>'
      + '<h3 class="h3 job__title">Tidak ada posisi yang cocok?</h3>'
      + '<p class="card__desc">Kami terus berkembang. Kirim profil Anda sekali — tim kami akan menghubungi saat ada posisi yang sesuai. Tidak perlu melamar berulang.</p></div>'
      + '<button class="btn btn--ghost job__apply" type="button" data-apply="future">Kirim Profil ' + ARROW + '</button>'
      + '</article>';
  }

  // static cards are clickable too
  Array.prototype.forEach.call(list.querySelectorAll('.job'), function (card) {
    var b = card.querySelector('[data-apply]');
    if (b) card.setAttribute('data-job', b.getAttribute('data-apply'));
  });

  fetch('/api/talent/jobs', { headers: { Accept: 'application/json' }, cache: 'no-store' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (data) {
      if (!data || !data.ok || !Array.isArray(data.jobs)) return; // keep the static cards
      list.innerHTML = (data.jobs.length ? '' : '<p class="jobs__empty">Belum ada posisi terbuka saat ini. Kirim profil Anda untuk peluang berikutnya.</p>')
        + data.jobs.map(jobCard).join('') + futureCard();
    })
    .catch(function () { /* offline or no API: static cards stay */ });
})();
