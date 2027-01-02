// Vite config for the Wordroom PWA (ARCHITECTURE §8, §9).
// base './' keeps every URL relative, so the same build works at a domain root,
// under a GitHub Pages sub-path and inside Telegram.
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

const isTest = Boolean(process.env.VITEST);

// Workbox plugin (serialised into the service worker, so it must be self-contained): when the
// route's own cache misses, look in every cache, including the ones Settings → «Офлайн-режим»
// fills ('wr-offline-data', 'wr-offline-audio', no expiration) and the precache.
const anyCache = {
  cachedResponseWillBeUsed: async ({ cachedResponse, request }) => cachedResponse || (await caches.match(request)) || null,
};

// Precache: app shell + the files a new learner needs first. Everything else is cached
// at runtime (CacheFirst) or downloaded on demand from Settings → «Офлайн-режим».
const PRECACHE = [
  'index.html',
  'assets/*.{js,css}',
  'assets/*-{latin,latin-ext,cyrillic}-wght-normal-*.woff2',
  'favicon.svg',
  'theme-boot.js',
  'icons/*.png',
  'licenses/*',
  'data/manifest.json',
  'data/levels/A1.*.json',
  'data/levels/A2.*.json',
  'data/placement.*.json',
];

export default defineConfig({
  base: './',
  plugins: [
    {
      name:'course-pack',
      generateBundle(_,bundle){
        const files=Object.keys(bundle).filter(f=>/^assets\/[ABC][12]-[^/]+\.js$/.test(f));
        if(files.length!==6) this.error('Не удалось выделить шесть уровней немецкого');
        this.emitFile({type:'asset',fileName:'de-pack.json',source:JSON.stringify(files)});
      }
    },
    preact({ devToolsEnabled: !isTest, prefreshEnabled: !isTest }),
    !isTest &&
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        strategies: 'generateSW',
        // icons/*.png are already in globPatterns; listing them twice would duplicate precache entries.
        includeManifestIcons: false,
        manifest: {
          id: './',
          name: 'Wordroom — английские слова',
          short_name: 'Wordroom',
          description: 'Тренажёр английских слов для русскоязычных: уровни A1–C2, интервальное повторение, работа без интернета.',
          lang: 'ru',
          dir: 'ltr',
          start_url: './',
          scope: './',
          display: 'standalone',
          orientation: 'any',
          background_color: '#F4F6F9',
          theme_color: '#F4F6F9',
          categories: ['education'],
          icons: [
            { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: [...PRECACHE,'de-pack.json'],
          importScripts: ['course-worker.js'],
          globIgnores: ['assets/[ABC][12]-*.js','**/audio/**', '**/music/**', '**/photos/**', '**/data/details/**'],
          // The biggest precached files are the A1/A2 level lists (a few hundred KB each).
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
          navigateFallback: 'index.html',
          // The app uses a hash router: only the app's own pages fall back to index.html, never
          // files opened in a new tab (photos «в полном размере», licences, data, audio).
          navigateFallbackAllowlist: [/\/$/, /\/index\.html$/],
          navigateFallbackDenylist: [/\/api\//],
          cleanupOutdatedCaches: true,
          clientsClaim: false,
          skipWaiting: false,
          runtimeCaching: [
            {urlPattern:/\/assets\/[ABC][12]-[^/]+\.js$/,handler:'CacheFirst',options:{cacheName:'wr-de',plugins:[anyCache]}},
            { urlPattern: /\/api\//, handler: 'NetworkOnly' },
            {
              // Not hashed: always try the network first.
              urlPattern: /\/data\/manifest\.json(\?.*)?$/,
              handler: 'NetworkFirst',
              options: { cacheName: 'wr-data-manifest', networkTimeoutSeconds: 4 },
            },
            {
              // No query string: offline downloads use ?dl=1 to skip this route (lib/offline.js).
              urlPattern: /\/data\/.+\.json$/,
              handler: 'CacheFirst',
              options: {
                cacheName: 'wr-data',
                expiration: { maxEntries: 600, purgeOnQuotaError: false },
                cacheableResponse: { statuses: [0, 200] },
                plugins: [anyCache],
              },
            },
            {
              urlPattern: /\/audio\/(heart|bella)\/.+\.mp3$/,
              handler: 'CacheFirst',
              options: {
                cacheName: 'wr-audio',
                expiration: { maxEntries: 3000, purgeOnQuotaError: true },
                cacheableResponse: { statuses: [0, 200] },
                rangeRequests: true,
                plugins: [anyCache],
              },
            },
            {
              urlPattern: /\/photos\/.+\.(jpe?g|png|webp|avif)$/,
              handler: 'CacheFirst',
              options: { cacheName: 'wr-photos', expiration: { maxEntries: 80 }, cacheableResponse: { statuses: [0, 200] } },
            },
            {
              // Music: <audio> sends Range requests (206, not cached); views/focus/music.js fetches the
              // whole file once after the first play, and that full response is cached here.
              urlPattern: /\/music\/.+\.mp3$/,
              handler: 'CacheFirst',
              options: { cacheName: 'wr-music', expiration: { maxEntries: 8 }, cacheableResponse: { statuses: [0, 200] }, rangeRequests: true },
            },
            {
              // Telegram Mini App SDK (cross-origin script): keep a copy for offline starts inside Telegram.
              urlPattern: /^https:\/\/telegram\.org\/js\/telegram-web-app\.js/,
              handler: 'StaleWhileRevalidate',
              options: { cacheName: 'wr-telegram', expiration: { maxEntries: 2 }, cacheableResponse: { statuses: [0, 200] } },
            },
            {
              // «Wordroom 2.0»: its pictures and fonts are not in the first download, say/look.js keeps them once it is on.
              urlPattern: /\/assets\/.+\.(ttf|webp)$/,
              handler: 'CacheFirst',
              options: { cacheName: 'wr-look', cacheableResponse: { statuses: [200] } },
            },
            {
              // Rare font subsets (Greek, Vietnamese …) when a word needs them.
              urlPattern: /\/assets\/.+\.woff2$/,
              handler: 'CacheFirst',
              options: { cacheName: 'wr-fonts', expiration: { maxEntries: 30 } },
            },
          ],
        },
        devOptions: { enabled: false },
      }),
  ].filter(Boolean),
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 0,
    sourcemap: false,
  },
  server: {
    port: Number(process.env.WEB_PORT) || 5173,
    proxy: {
      // Local API (server/ defaults to port 8787). Set VITE_API_URL to call another host instead.
      '/api': { target: process.env.API_PROXY || 'http://localhost:8787', changeOrigin: true },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.{js,jsx}', 'src/**/*.test.{js,jsx}'],
    setupFiles: ['test/setup.js'],
    restoreMocks: true,
    // jsdom render tests wait on real timers; give them headroom when the machine is busy.
    testTimeout: 20000,
  },
});
