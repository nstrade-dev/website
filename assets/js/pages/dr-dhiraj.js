/*
 * Dr. Dhiraj — page logic.
 *
 * WEBINAR VIDEO
 * Put the YouTube video ID below (e.g. 'dQw4w9WgXcQ' from
 * youtube.com/watch?v=dQw4w9WgXcQ). While it is empty the whole
 * "Cuplikan webinar" section stays hidden — same behaviour as the
 * original page.
 */
(function () {
  'use strict';

  var YT_ID = '';

  var sec = document.getElementById('secWebinar');
  var wrap = document.getElementById('vidWrap');
  if (sec && wrap) {
    if (!YT_ID) {
      sec.hidden = true;
    } else {
      var f = document.createElement('iframe');
      f.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(YT_ID) + '?rel=0';
      f.loading = 'lazy';
      f.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      f.allowFullscreen = true;
      f.referrerPolicy = 'strict-origin-when-cross-origin';
      f.title = 'Cuplikan Webinar Dr. Dhiraj Kelly Sawlani';
      wrap.appendChild(f);
      sec.hidden = false;
    }
  }

  /*
   * CTA tracking hook. The Meta Pixel itself is not loaded by this build;
   * if `fbq` is added later, these clicks report exactly as before.
   */
  Array.prototype.forEach.call(document.querySelectorAll('a[data-t]'), function (a) {
    a.addEventListener('click', function () {
      if (typeof window.fbq !== 'function') return;
      try {
        window.fbq('trackCustom', 'DhirajCTA', { cta: a.dataset.t });
        if (a.dataset.t === 'join') window.fbq('track', 'Lead');
      } catch (e) { /* tracking must never break navigation */ }
    });
  });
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
