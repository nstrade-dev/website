/*
 * Track Record — screenshot zoom. The MQL5 table is small on a phone, so the
 * picture opens in a dialog you can pan. Native <dialog>: Esc closes it and
 * focus returns to the button.
 */
(function () {
  'use strict';
  var dialog = document.getElementById('tr-zoom');
  var openers = document.querySelectorAll('[data-zoom]');
  if (!dialog || !openers.length) return;

  // without <dialog> support the screenshot simply opens in a new tab
  if (typeof dialog.showModal !== 'function') {
    openers.forEach(function (btn) {
      btn.addEventListener('click', function () { window.open(btn.querySelector('img').src, '_blank', 'noopener'); });
    });
    return;
  }

  openers.forEach(function (btn) {
    btn.addEventListener('click', function () {
      dialog.showModal();
      var sc = dialog.querySelector('.tr-zoom__scroll');
      if (sc) sc.scrollTo(0, 0);
    });
  });
  dialog.addEventListener('click', function (e) {
    // a click on the backdrop lands on the dialog element itself
    if (e.target === dialog || e.target.closest('[data-zoom-close]')) dialog.close();
  });
})();
