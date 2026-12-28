// Applies the saved look before the first paint (mirrored by src/lib/theme.js). A file, not an
// inline script, so the server's CSP (script-src 'self') covers it without a hash that would go
// stale when index.html is rebuilt while the server keeps running.
(function () {
  try {
    var root = document.documentElement;
    var look = JSON.parse(localStorage.getItem('wr-look') || 'null');
    if (!look) { // the key of the earlier version
      var old = localStorage.getItem('wr-theme');
      look = old === 'light-pop' ? { theme: 'light', color: 'lilac' } : old === 'dark-pop' ? { theme: 'dark', color: 'aurora' } : { theme: old };
    }
    ['style', 'color', 'layout', 'size', 'width', 'motion'].forEach(function (key) {
      if (typeof look[key] === 'string') root.dataset[key] = look[key];
    });
    var dark = look.theme === 'dark' || (look.theme !== 'light' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    root.dataset.theme = dark ? 'dark' : 'light';
    if (dark) document.querySelector('meta[name="theme-color"]').setAttribute('content', '#0C1322');
  } catch (e) {}
})();
