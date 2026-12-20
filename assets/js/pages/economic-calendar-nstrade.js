/*
 * Kalender Ekonomi — WIB clock and world-session status, ported from the
 * live site (same time zones, same open/close hours, weekends closed),
 * plus the loading state for the Investing.com calendar.
 */
(function () {
  'use strict';
  var clock = document.getElementById('clock');
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function tick() {
    try {
      var f = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
      clock.textContent = f.format(new Date()).replace(/\./g, ':');
    } catch (e) {
      var d = new Date(); clock.textContent = pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
    }
  }
  if (clock) { tick(); setInterval(tick, 1000); }

  function hourIn(tz) {
    try {
      var parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: 'numeric', hour12: false, weekday: 'short' }).formatToParts(new Date());
      var h = null, m = 0, wd = null;
      parts.forEach(function (p) { if (p.type === 'hour') h = parseInt(p.value, 10); if (p.type === 'minute') m = parseInt(p.value, 10); if (p.type === 'weekday') wd = p.value; });
      return { h: h === 24 ? 0 : h, m: m, wd: wd };
    } catch (e) { return null; }
  }
  function updateSessions() {
    Array.prototype.forEach.call(document.querySelectorAll('.sess'), function (el) {
      var info = hourIn(el.dataset.tz);
      var st = el.querySelector('.sess-status');
      var pill = el.querySelector('.sess-pill');
      if (!info) { st.textContent = '—'; return; }
      var o = parseInt(el.dataset.open, 10), c = parseInt(el.dataset.close, 10);
      var weekend = (info.wd === 'Sat' || info.wd === 'Sun');
      var open = !weekend && info.h >= o && info.h < c;
      el.classList.toggle('open', open);
      el.classList.toggle('closed', !open);
      pill.classList.toggle('pill--ok', open);
      st.textContent = open ? 'Open' : 'Closed';
      // the local day as a bar: the session window, and where "now" is in that city
      el.style.setProperty('--from', (o / 24 * 100).toFixed(2) + '%');
      el.style.setProperty('--len', ((c - o) / 24 * 100).toFixed(2) + '%');
      el.style.setProperty('--now', ((info.h + info.m / 60) / 24 * 100).toFixed(2) + '%');
    });
  }
  updateSessions(); setInterval(updateSessions, 60000);

  /* calendar frame: skeleton until the widget has loaded */
  var frame = document.getElementById('calFrame'), iframe = document.getElementById('calIframe');
  if (frame && iframe) {
    var done = function () { frame.classList.add('is-loaded'); };
    iframe.addEventListener('load', done);
    setTimeout(done, 12000); // never leave the skeleton on top of a slow widget
  }
})();
