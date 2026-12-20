/*
 * Talent Pool admin — career.nst-vip.id/admin.
 * Same behaviour as the original dashboard (talent-admin.html in nst-idn),
 * rebuilt on the design system. Every call sends the key in X-Admin-Key;
 * the key lives only in sessionStorage for this tab.
 * API: functions/api/_talent.js
 *
 * Icons drawn from script (listed so tools/sync.mjs puts them in the sprite):
 * #i-briefcase #i-eye #i-eye-off #i-pencil #i-inbox #i-x #i-circle-check
 * #i-circle-x #i-link #i-download #i-plus #i-trash
 */
(function () {
  'use strict';

  var KEY_STORE = 'nst_talent_admin_key';
  var key = sessionStorage.getItem(KEY_STORE) || '';
  var STATUSES = ['new', 'shortlist', 'interview', 'hired', 'rejected'];
  var LABEL = { new: 'Baru', shortlist: 'Shortlist', interview: 'Interview', hired: 'Diterima', rejected: 'Ditolak' };
  var state = {
    tab: 'jobs', jobs: [], candidates: [], counts: {}, tags: [], selected: null,
    drafts: {}, // unsaved notes per candidate
    filter: { q: '', status: '', job: '', tag: '' }
  };

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function icon(name, cls) { return '<svg class="ico' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><use href="#i-' + name + '"/></svg>'; }
  function fmtDate(ts) {
    if (!ts) return '';
    try { return new Date(ts).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }); } catch (e) { return ''; }
  }
  function statusLabel(s) { return LABEL[s] || s; }
  function statusPill(s) { return '<span class="st st--' + esc(s) + '">' + esc(statusLabel(s)) + '</span>'; }

  var toastTimer = null;
  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-on'); }, 2600);
  }

  function api(path, opts) {
    opts = opts || {};
    var headers = Object.assign({ 'X-Admin-Key': key }, opts.headers || {});
    if (opts.body && !(opts.body instanceof FormData)) headers['Content-Type'] = 'application/json';
    return fetch(path, Object.assign({}, opts, { headers: headers, cache: 'no-store' }))
      .then(function (res) {
        return res.json().catch(function () { return null; }).then(function (data) {
          if (res.status === 401) { logout(); throw new Error('Kunci admin salah atau sudah berubah.'); }
          if (res.status === 503) throw new Error((data && data.message) || 'Kunci admin belum di-set di Cloudflare.');
          if (!res.ok) throw new Error((data && data.message) || ('Gagal memuat (HTTP ' + res.status + ').'));
          return data;
        });
      });
  }

  /* ---------------- auth ---------------- */
  function showLogin(msg) {
    $('appView').hidden = true;
    $('loginView').hidden = false;
    var e = $('loginErr');
    if (msg) { e.querySelector('span').textContent = msg; e.hidden = false; }
  }
  function showApp() {
    $('loginView').hidden = true;
    $('appView').hidden = false;
    loadJobs();
    loadCandidates();
  }
  function logout() {
    sessionStorage.removeItem(KEY_STORE);
    key = '';
    state.selected = null;
    state.drafts = {};
    showLogin();
  }
  $('loginForm').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var input = $('keyInput');
    var candidate = input.value.trim();
    if (!candidate) { showLogin('Masukkan kunci admin.'); return; }
    var btn = $('loginBtn');
    var html = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="spin"></span>Memeriksa...';
    key = candidate;
    api('/api/talent/admin/session')
      .then(function () {
        sessionStorage.setItem(KEY_STORE, key);
        $('loginErr').hidden = true;
        input.value = '';
        showApp();
      })
      .catch(function (err) { key = ''; showLogin(err.message); })
      .then(function () { btn.disabled = false; btn.innerHTML = html; });
  });
  $('logoutBtn').addEventListener('click', logout);

  /* ---------------- tabs ---------------- */
  var tabs = document.querySelectorAll('[data-tab]');
  function selectTab(name, focus) {
    state.tab = name;
    tabs.forEach(function (t) {
      var on = t.getAttribute('data-tab') === name;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
    });
    $('jobsPanel').hidden = name !== 'jobs';
    $('candPanel').hidden = name !== 'candidates';
  }
  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { selectTab(t.getAttribute('data-tab')); });
    t.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        selectTab(tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length].getAttribute('data-tab'), true);
      }
    });
  });

  /* ---------------- jobs ---------------- */
  function loadJobs() {
    return api('/api/talent/admin/jobs').then(function (data) {
      state.jobs = data.jobs || [];
      renderJobs();
      populateJobFilter();
    }).catch(function (err) { toast(err.message); });
  }

  function renderJobs() {
    var el = $('jobList');
    if (!state.jobs.length) {
      el.innerHTML = '<div class="empty">' + icon('briefcase') + 'Belum ada lowongan. Tambah lowongan pertama Anda.</div>';
      return;
    }
    el.innerHTML = state.jobs.map(function (j) {
      return '<div class="job-row' + (j.is_open ? '' : ' is-closed') + '" data-id="' + esc(j.id) + '">'
        + '<div><div class="job-row__title">' + esc(j.title) + '</div>'
        + '<div class="job-row__meta">' + esc(j.type || '-') + (j.location ? ' · ' + esc(j.location) : '') + '</div></div>'
        + (j.is_open ? '<span class="pill pill--ok"><span class="dot"></span>Tayang</span>' : '<span class="pill">Ditutup</span>')
        + '<div class="job-row__actions">'
        + '<button class="btn btn--ghost btn--sm" type="button" data-act="toggle">' + icon(j.is_open ? 'eye-off' : 'eye') + (j.is_open ? 'Tutup' : 'Buka') + '</button>'
        + '<button class="btn btn--ghost btn--sm" type="button" data-act="edit">' + icon('pencil') + 'Edit</button>'
        + '</div></div>';
    }).join('');
  }

  $('jobList').addEventListener('click', function (e) {
    var row = e.target.closest('.job-row');
    if (!row) return;
    var id = row.getAttribute('data-id');
    var job = state.jobs.filter(function (j) { return j.id === id; })[0];
    if (!job) return;
    var act = e.target.closest('[data-act]');
    if (act && act.getAttribute('data-act') === 'toggle') {
      saveJob(Object.assign({}, job, { is_open: !job.is_open }), null, true);
      return;
    }
    openJobModal(job);
  });

  var modal = $('jobModal');
  function openJobModal(job) {
    $('jobModalTitle').textContent = job ? 'Edit lowongan' : 'Tambah lowongan';
    $('jobId').value = job ? job.id : '';
    $('jobTitle').value = job ? job.title : '';
    $('jobType').value = job ? (job.type || '') : 'Freelance';
    $('jobLocation').value = job ? (job.location || '') : 'Remote';
    $('jobTags').value = job && job.tags ? job.tags.join(', ') : '';
    $('jobSummary').value = job ? (job.summary || '') : '';
    $('jobOpen').checked = job ? !!job.is_open : true;
    $('jobDeleteBtn').hidden = !job;
    modal.showModal();
    setTimeout(function () { $('jobTitle').focus(); }, 50);
  }
  function closeJobModal() { modal.close(); }
  $('addJobBtn').addEventListener('click', function () { openJobModal(null); });
  modal.addEventListener('click', function (e) {
    if (e.target.closest('[data-close]')) { closeJobModal(); return; }
    var r = modal.getBoundingClientRect();
    if (e.target === modal && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) closeJobModal();
  });

  $('jobForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var job = {
      id: $('jobId').value || undefined,
      title: $('jobTitle').value.trim(),
      type: $('jobType').value.trim(),
      location: $('jobLocation').value.trim(),
      tags: $('jobTags').value.split(',').map(function (t) { return t.trim(); }).filter(Boolean),
      summary: $('jobSummary').value.trim(),
      is_open: $('jobOpen').checked
    };
    if (job.title.length < 2) { toast('Judul posisi wajib diisi.'); return; }
    saveJob(job, closeJobModal);
  });

  function saveJob(job, done, quiet) {
    var btn = $('jobSaveBtn');
    if (!quiet) { btn.disabled = true; btn.textContent = 'Menyimpan...'; }
    api('/api/talent/admin/jobs', { method: 'POST', body: JSON.stringify(job) })
      .then(function () {
        toast(quiet ? (job.is_open ? 'Lowongan ditayangkan.' : 'Lowongan ditutup.') : (job.id ? 'Lowongan diperbarui.' : 'Lowongan ditambahkan.'));
        if (done) done();
        loadJobs();
      })
      .catch(function (err) { toast(err.message); })
      .then(function () { if (!quiet) { btn.disabled = false; btn.textContent = 'Simpan'; } });
  }

  $('jobDeleteBtn').addEventListener('click', function () {
    var id = $('jobId').value;
    if (!id) return;
    if (!confirm('Hapus lowongan ini? Lamaran yang sudah masuk tetap tersimpan.')) return;
    api('/api/talent/admin/jobs/delete', { method: 'POST', body: JSON.stringify({ id: id }) })
      .then(function () { toast('Lowongan dihapus.'); closeJobModal(); loadJobs(); })
      .catch(function (err) { toast(err.message); });
  });

  function populateJobFilter() {
    var sel = $('fjob');
    var current = state.filter.job;
    var opts = '<option value="">Semua posisi</option><option value="future">Future roles</option>';
    state.jobs.forEach(function (j) { opts += '<option value="' + esc(j.id) + '">' + esc(j.title) + '</option>'; });
    sel.innerHTML = opts;
    sel.value = current;
  }

  /* ---------------- candidates ---------------- */
  var searchTimer = null;
  $('fq').addEventListener('input', function () {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () { state.filter.q = $('fq').value.trim(); loadCandidates(); }, 250);
  });
  $('fstatus').addEventListener('change', function () { state.filter.status = this.value; loadCandidates(); });
  $('fjob').addEventListener('change', function () { state.filter.job = this.value; loadCandidates(); });
  $('ftag').addEventListener('change', function () { state.filter.tag = this.value; loadCandidates(); });
  $('resetFilters').addEventListener('click', function () {
    state.filter = { q: '', status: '', job: '', tag: '' };
    $('fq').value = ''; $('fstatus').value = ''; $('fjob').value = ''; $('ftag').value = '';
    loadCandidates();
  });

  // status cards: totals per status, click to filter (click again to clear)
  $('statusBar').addEventListener('click', function (e) {
    var b = e.target.closest('[data-sb]');
    if (!b) return;
    var s = b.getAttribute('data-sb');
    state.filter.status = state.filter.status === s ? '' : s;
    $('fstatus').value = state.filter.status;
    loadCandidates();
  });
  function renderStatusBar() {
    $('statusBar').innerHTML = STATUSES.map(function (s) {
      return '<button type="button" class="sb sb--' + s + '" data-sb="' + s + '" aria-pressed="' + (state.filter.status === s) + '">'
        + '<span class="sb__k">' + statusLabel(s) + '</span><span class="sb__v">' + (state.counts[s] || 0) + '</span></button>';
    }).join('');
  }

  function loadCandidates() {
    var p = new URLSearchParams();
    if (state.filter.q) p.set('q', state.filter.q);
    if (state.filter.status) p.set('status', state.filter.status);
    if (state.filter.job) p.set('job', state.filter.job);
    if (state.filter.tag) p.set('tag', state.filter.tag);

    return api('/api/talent/admin/candidates?' + p.toString()).then(function (data) {
      state.candidates = data.candidates || [];
      state.counts = data.counts || {};
      state.tags = data.tags || [];
      var total = 0;
      Object.keys(state.counts).forEach(function (k) { total += state.counts[k] || 0; });
      $('candCount').textContent = total;
      if (state.selected && !state.candidates.some(function (c) { return c.id === state.selected; })) state.selected = null;
      if (!state.selected && state.candidates.length) state.selected = state.candidates[0].id;
      populateTagFilter();
      renderStatusBar();
      renderCandidates();
      renderDetail();
    }).catch(function (err) { toast(err.message); });
  }

  function populateTagFilter() {
    var sel = $('ftag');
    var current = state.filter.tag;
    var opts = '<option value="">Semua tag</option>';
    state.tags.forEach(function (t) { opts += '<option value="' + esc(t) + '">' + esc(t) + '</option>'; });
    sel.innerHTML = opts;
    sel.value = current;
  }

  function renderCandidates() {
    var el = $('candList');
    if (!state.candidates.length) {
      el.innerHTML = '<div class="empty">' + icon('inbox') + 'Tidak ada kandidat yang cocok.</div>';
      return;
    }
    el.innerHTML = state.candidates.map(function (c) {
      var tags = (c.tags || []).slice(0, 3).map(function (t) { return '<span class="mini-tag">' + esc(t) + '</span>'; }).join('');
      return '<button type="button" class="cand' + (c.id === state.selected ? ' is-on' : '') + '" data-id="' + esc(c.id) + '"' + (c.id === state.selected ? ' aria-current="true"' : '') + '>'
        + '<span class="cand__top"><b>' + esc(c.name) + '</b>' + statusPill(c.status) + '</span>'
        + '<span class="cand__role">' + esc(c.role_label || 'Future roles') + '</span>'
        + '<span class="cand__bottom">' + tags + '<span class="cand__date">' + esc(fmtDate(c.created_at)) + '</span></span>'
        + '</button>';
    }).join('');
  }

  $('candList').addEventListener('click', function (e) {
    var btn = e.target.closest('.cand');
    if (!btn) return;
    state.selected = btn.getAttribute('data-id');
    renderCandidates();
    renderDetail();
    if (window.innerWidth <= 1000) {
      var d = $('candDetail');
      if (d && d.scrollIntoView) d.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  function selectedCandidate() {
    return state.candidates.filter(function (c) { return c.id === state.selected; })[0] || null;
  }

  function renderDetail() {
    var el = $('candDetail');
    var c = selectedCandidate();
    if (!c) {
      el.innerHTML = '<div class="empty">' + icon('inbox') + 'Pilih kandidat untuk melihat detail.</div>';
      return;
    }
    var chk = c.checklist || {};
    var checks = [
      ['risk', 'Paham risiko trading & tidak ada jaminan profit'],
      ['edu', 'Paham NS TRADE bergerak di edukasi'],
      ['process', 'Siap mengikuti proses seleksi & sistem kerja']
    ];
    var tags = (c.tags || []).map(function (t) {
      return '<span class="ctag">' + esc(t) + '<button type="button" data-rmtag="' + esc(t) + '" aria-label="Hapus tag ' + esc(t) + '">' + icon('x') + '</button></span>';
    }).join('');
    var statuses = STATUSES.map(function (s) {
      return '<button type="button" class="seg__btn" data-status="' + s + '" aria-pressed="' + (c.status === s) + '">' + statusLabel(s) + '</button>';
    }).join('');
    var draft = c.id in state.drafts ? state.drafts[c.id] : (c.note || '');

    el.innerHTML =
      '<div class="detail__head"><h2>' + esc(c.name) + '</h2>' + statusPill(c.status) + '</div>'
      + '<p class="detail__role">' + esc(c.role_label || 'Future roles') + '</p>'
      + '<dl class="kv"><div><dt>Kontak</dt><dd>' + esc(c.contact) + '</dd></div>'
      + '<div><dt>Tanggal masuk</dt><dd>' + esc(fmtDate(c.created_at)) + '</dd></div></dl>'

      + '<div class="blk"><p class="blk__k">Cerita singkat</p><p class="pitch">' + esc(c.pitch || '-') + '</p></div>'

      + '<div class="blk"><p class="blk__k">Checklist pemahaman</p><ul class="checks">'
      + checks.map(function (it) {
          var ok = !!chk[it[0]];
          return '<li class="' + (ok ? 'yes' : 'no') + '">' + icon(ok ? 'circle-check' : 'circle-x') + '<span>' + it[1] + '</span></li>';
        }).join('')
      + '</ul></div>'

      + '<div class="blk"><p class="blk__k">Berkas</p><div class="row-actions">'
      + (c.portfolio_url ? '<a class="btn btn--ghost btn--sm" href="' + esc(c.portfolio_url) + '" target="_blank" rel="noopener noreferrer">' + icon('link') + 'Buka portofolio</a>' : '')
      + (c.has_resume ? '<button class="btn btn--ghost btn--sm" type="button" id="dlResume">' + icon('download') + 'Unduh resume' + (c.resume_size ? ' (' + Math.round(c.resume_size / 1024) + ' KB)' : '') + '</button>' : '')
      + (!c.portfolio_url && !c.has_resume ? '<span class="small">Tidak ada lampiran.</span>' : '')
      + '</div></div>'

      + '<div class="blk"><p class="blk__k">Status</p><div class="seg status-seg" role="group" aria-label="Status kandidat">' + statuses + '</div></div>'

      + '<div class="blk"><p class="blk__k">Tag kandidat</p><div class="tag-editor">' + tags + '</div>'
      + '<div class="tag-add"><input class="input" id="tagInput" maxlength="28" placeholder="Tambah tag..." aria-label="Tag baru"><button class="btn btn--ghost btn--sm" type="button" id="tagAddBtn">' + icon('plus') + 'Tambah</button></div>'
      + '<div class="presets">'
      + ['Prioritas', 'Perlu interview', 'Simpan', 'Talent', 'Belum cocok'].map(function (t) {
          return '<button type="button" data-preset="' + esc(t) + '">+ ' + esc(t) + '</button>';
        }).join('')
      + '</div></div>'

      + '<div class="blk note"><p class="blk__k">Catatan internal</p>'
      + '<textarea class="textarea" id="noteInput" maxlength="2000" placeholder="Catatan hanya terlihat oleh admin..." aria-label="Catatan internal">' + esc(draft) + '</textarea>'
      + '<div class="row-actions"><button class="btn btn--primary btn--sm" type="button" id="noteSave">Simpan catatan</button><span class="note__hint" id="noteHint"></span></div></div>'

      + '<div class="blk"><button class="btn btn--danger btn--sm" type="button" id="candDelete">' + icon('trash') + 'Hapus kandidat</button></div>';

    var dl = $('dlResume');
    if (dl) dl.addEventListener('click', function () { downloadResume(c); });

    el.querySelectorAll('[data-status]').forEach(function (btn) {
      btn.addEventListener('click', function () { patchCandidate({ status: btn.getAttribute('data-status') }); });
    });
    el.querySelectorAll('[data-rmtag]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var t = btn.getAttribute('data-rmtag');
        patchCandidate({ tags: (c.tags || []).filter(function (x) { return x !== t; }) });
      });
    });

    var addTag = function (value) {
      var t = String(value || '').trim().slice(0, 28);
      if (!t) return;
      if ((c.tags || []).some(function (x) { return x.toLowerCase() === t.toLowerCase(); })) return;
      if ((c.tags || []).length >= 10) { toast('Maksimal 10 tag.'); return; }
      patchCandidate({ tags: (c.tags || []).concat([t]) });
    };
    $('tagAddBtn').addEventListener('click', function () { addTag($('tagInput').value); $('tagInput').value = ''; });
    $('tagInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); addTag(this.value); this.value = ''; }
    });
    el.querySelectorAll('[data-preset]').forEach(function (btn) {
      btn.addEventListener('click', function () { addTag(btn.getAttribute('data-preset')); });
    });

    var showNoteHint = function () { $('noteHint').textContent = c.id in state.drafts ? 'Belum disimpan.' : ''; };
    showNoteHint();
    $('noteInput').addEventListener('input', function () {
      if (this.value === (c.note || '')) delete state.drafts[c.id];
      else state.drafts[c.id] = this.value;
      showNoteHint();
    });
    $('noteSave').addEventListener('click', function () {
      var text = $('noteInput').value;
      patchCandidate({ note: text.trim() }, function () {
        // keep anything typed while the save was in flight
        if (state.drafts[c.id] === text) delete state.drafts[c.id];
      });
    });

    $('candDelete').addEventListener('click', function () {
      if (!confirm('Hapus ' + c.name + ' beserta resume-nya? Ini permanen dan tidak bisa dibatalkan.')) return;
      api('/api/talent/admin/candidates/delete', { method: 'POST', body: JSON.stringify({ id: c.id }) })
        .then(function () { delete state.drafts[c.id]; toast('Kandidat dihapus.'); return loadCandidates(); })
        .catch(function (err) { toast(err.message); });
    });
  }

  function patchCandidate(payload, done) {
    if (!state.selected) return;
    var body = Object.assign({ id: state.selected }, payload);
    api('/api/talent/admin/candidates/update', { method: 'POST', body: JSON.stringify(body) })
      .then(function () { if (done) done(); toast('Kandidat diperbarui.'); return loadCandidates(); })
      .catch(function (err) { toast(err.message); });
  }

  function downloadResume(c) {
    fetch('/api/talent/admin/resume?id=' + encodeURIComponent(c.id), { headers: { 'X-Admin-Key': key } })
      .then(function (r) { if (!r.ok) throw new Error('File tidak tersedia.'); return r.blob(); })
      .then(function (blob) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = c.resume_name || 'resume';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      })
      .catch(function (err) { toast(err.message); });
  }

  /* ---------------- boot ---------------- */
  if (key) api('/api/talent/admin/session').then(showApp).catch(function () { showLogin(); });
  else showLogin();
})();
