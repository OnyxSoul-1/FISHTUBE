/* ============================================================================
   FISHTUBE — theme bootstrap
   ----------------------------------------------------------------------------
   Loaded synchronously in <head>, before styles.css, so a returning visitor
   never sees a flash of the wrong theme.

   Privacy: this writes exactly one localStorage key, "fishtube.theme", with
   the value "light" or "dark". It stores no identifier, timestamp or personal
   data. If storage is blocked (private mode, strict settings), the operating
   system preference is used for this session only.

   It lives in its own file rather than inline so index.html can ship a strict
   Content-Security-Policy with `script-src 'self'` and no inline exceptions.
   ========================================================================== */
(function () {
  'use strict';

  try {
    var saved = window.localStorage.getItem('fishtube.theme');
    var preferred = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    document.documentElement.dataset.theme =
      saved === 'light' || saved === 'dark' ? saved : preferred;
  } catch (error) {
    document.documentElement.dataset.theme = 'dark';
  }
})();
