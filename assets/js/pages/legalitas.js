/*
 * Legalitas — copy a licence / NIB number so it can be matched on bappebti.go.id.
 */
(function () {
  'use strict';
  function legacy(text) {
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy') ? resolve() : reject(); } catch (e) { reject(e); }
      document.body.removeChild(ta);
    });
  }
  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).catch(function () { return legacy(text); });
    return legacy(text);
  }
  document.querySelectorAll('[data-copy]').forEach(function (btn) {
    var timer;
    btn.addEventListener('click', function () {
      copy(btn.dataset.copy).then(function () {
        btn.classList.add('is-done');
        clearTimeout(timer);
        timer = setTimeout(function () { btn.classList.remove('is-done'); }, 1800);
      }).catch(function () {});
    });
  });
})();
