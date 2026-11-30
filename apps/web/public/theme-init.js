// Runs before first paint so the saved theme never flashes. Mirrors src/lib/theme.ts.
(function () {
  try {
    var t = localStorage.getItem('aurelle.theme');
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
  } catch (e) {
    /* storage unavailable: follow the OS theme */
  }
})();
