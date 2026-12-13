// Applies the saved theme before first paint (mirrored by src/lib/theme.js). A file, not an
// inline script, so the server's CSP (script-src 'self') covers it without a hash that would go
// stale when index.html is rebuilt while the server keeps running.
(function () {
  try {
    var t = localStorage.getItem('wr-theme');
    if (t === 'light-pop' || t === 'dark-pop') {
      document.documentElement.dataset.palette = t;
      t = t.split('-')[0];
    }
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
    var dark = t === 'dark' || (t !== 'light' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) document.querySelector('meta[name="theme-color"]').setAttribute('content', '#0C1322');
  } catch (e) {}
})();
