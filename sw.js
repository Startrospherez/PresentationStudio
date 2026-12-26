// ProSwitch Studio — Service Worker (Offline-First PWA for GitHub Pages & Localhost)
const CACHE_VERSION = 'proswitch-studio-v1.8.1';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './js/folder-tags.js',
  './js/vss-overlay.js',
  './css/studio.css',
  './css/tailwind.css',
  './css/fonts.css',
  './assets/icons/icon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png'
];

const FONT_ASSETS = [
  "./assets/fonts/bai-jamjuree-400-italic-latin-ext.woff2",
  "./assets/fonts/bai-jamjuree-400-italic-latin.woff2",
  "./assets/fonts/bai-jamjuree-400-italic-thai.woff2",
  "./assets/fonts/bai-jamjuree-400-normal-latin-ext.woff2",
  "./assets/fonts/bai-jamjuree-400-normal-latin.woff2",
  "./assets/fonts/bai-jamjuree-400-normal-thai.woff2",
  "./assets/fonts/bai-jamjuree-500-italic-latin-ext.woff2",
  "./assets/fonts/bai-jamjuree-500-italic-latin.woff2",
  "./assets/fonts/bai-jamjuree-500-italic-thai.woff2",
  "./assets/fonts/bai-jamjuree-500-normal-latin-ext.woff2",
  "./assets/fonts/bai-jamjuree-500-normal-latin.woff2",
  "./assets/fonts/bai-jamjuree-500-normal-thai.woff2",
  "./assets/fonts/bai-jamjuree-600-italic-latin-ext.woff2",
  "./assets/fonts/bai-jamjuree-600-italic-latin.woff2",
  "./assets/fonts/bai-jamjuree-600-italic-thai.woff2",
  "./assets/fonts/bai-jamjuree-600-normal-latin-ext.woff2",
  "./assets/fonts/bai-jamjuree-600-normal-latin.woff2",
  "./assets/fonts/bai-jamjuree-600-normal-thai.woff2",
  "./assets/fonts/bai-jamjuree-700-italic-latin-ext.woff2",
  "./assets/fonts/bai-jamjuree-700-italic-latin.woff2",
  "./assets/fonts/bai-jamjuree-700-italic-thai.woff2",
  "./assets/fonts/bai-jamjuree-700-normal-latin-ext.woff2",
  "./assets/fonts/bai-jamjuree-700-normal-latin.woff2",
  "./assets/fonts/bai-jamjuree-700-normal-thai.woff2",
  "./assets/fonts/charmonman-400-normal-latin-ext.woff2",
  "./assets/fonts/charmonman-400-normal-latin.woff2",
  "./assets/fonts/charmonman-400-normal-thai.woff2",
  "./assets/fonts/charmonman-700-normal-latin-ext.woff2",
  "./assets/fonts/charmonman-700-normal-latin.woff2",
  "./assets/fonts/charmonman-700-normal-thai.woff2",
  "./assets/fonts/inter-400-normal-latin-ext.woff2",
  "./assets/fonts/inter-400-normal-latin.woff2",
  "./assets/fonts/jetbrains-mono-400-normal-latin-ext.woff2",
  "./assets/fonts/jetbrains-mono-400-normal-latin.woff2",
  "./assets/fonts/niramit-400-italic-latin-ext.woff2",
  "./assets/fonts/niramit-400-italic-latin.woff2",
  "./assets/fonts/niramit-400-italic-thai.woff2",
  "./assets/fonts/niramit-400-normal-latin-ext.woff2",
  "./assets/fonts/niramit-400-normal-latin.woff2",
  "./assets/fonts/niramit-400-normal-thai.woff2",
  "./assets/fonts/niramit-500-italic-latin-ext.woff2",
  "./assets/fonts/niramit-500-italic-latin.woff2",
  "./assets/fonts/niramit-500-italic-thai.woff2",
  "./assets/fonts/niramit-500-normal-latin-ext.woff2",
  "./assets/fonts/niramit-500-normal-latin.woff2",
  "./assets/fonts/niramit-500-normal-thai.woff2",
  "./assets/fonts/niramit-600-italic-latin-ext.woff2",
  "./assets/fonts/niramit-600-italic-latin.woff2",
  "./assets/fonts/niramit-600-italic-thai.woff2",
  "./assets/fonts/niramit-600-normal-latin-ext.woff2",
  "./assets/fonts/niramit-600-normal-latin.woff2",
  "./assets/fonts/niramit-600-normal-thai.woff2",
  "./assets/fonts/niramit-700-italic-latin-ext.woff2",
  "./assets/fonts/niramit-700-italic-latin.woff2",
  "./assets/fonts/niramit-700-italic-thai.woff2",
  "./assets/fonts/niramit-700-normal-latin-ext.woff2",
  "./assets/fonts/niramit-700-normal-latin.woff2",
  "./assets/fonts/niramit-700-normal-thai.woff2",
  "./assets/fonts/sarabun-400-italic-latin-ext.woff2",
  "./assets/fonts/sarabun-400-italic-latin.woff2",
  "./assets/fonts/sarabun-400-italic-thai.woff2",
  "./assets/fonts/sarabun-400-normal-latin-ext.woff2",
  "./assets/fonts/sarabun-400-normal-latin.woff2",
  "./assets/fonts/sarabun-400-normal-thai.woff2",
  "./assets/fonts/sarabun-500-italic-latin-ext.woff2",
  "./assets/fonts/sarabun-500-italic-latin.woff2",
  "./assets/fonts/sarabun-500-italic-thai.woff2",
  "./assets/fonts/sarabun-500-normal-latin-ext.woff2",
  "./assets/fonts/sarabun-500-normal-latin.woff2",
  "./assets/fonts/sarabun-500-normal-thai.woff2",
  "./assets/fonts/sarabun-600-italic-latin-ext.woff2",
  "./assets/fonts/sarabun-600-italic-latin.woff2",
  "./assets/fonts/sarabun-600-italic-thai.woff2",
  "./assets/fonts/sarabun-600-normal-latin-ext.woff2",
  "./assets/fonts/sarabun-600-normal-latin.woff2",
  "./assets/fonts/sarabun-600-normal-thai.woff2",
  "./assets/fonts/sarabun-700-italic-latin-ext.woff2",
  "./assets/fonts/sarabun-700-italic-latin.woff2",
  "./assets/fonts/sarabun-700-italic-thai.woff2",
  "./assets/fonts/sarabun-700-normal-latin-ext.woff2",
  "./assets/fonts/sarabun-700-normal-latin.woff2",
  "./assets/fonts/sarabun-700-normal-thai.woff2"
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_VERSION);
    await cache.addAll(CORE_ASSETS);
    // Precache all local Thai/Latin/Pali woff2 fonts so 100% offline works on first launch
    const CHUNK = 12;
    for (let i = 0; i < FONT_ASSETS.length; i += CHUNK) {
      const slice = FONT_ASSETS.slice(i, i + CHUNK);
      await Promise.allSettled(slice.map((url) => cache.add(url)));
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((k) => k.startsWith('proswitch-studio-') && k !== CACHE_VERSION)
        .map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isImmutableAsset =
    url.pathname.includes('/assets/fonts/') ||
    url.pathname.includes('/assets/icons/');

  // Cache-First for immutable local fonts & icons (instant 0ms offline load)
  if (isImmutableAsset) {
    event.respondWith((async () => {
      const cached = await caches.match(req);
      if (cached) return cached;
      try {
        const res = await fetch(req);
        if (res && res.ok) {
          const cache = await caches.open(CACHE_VERSION);
          cache.put(req, res.clone());
        }
        return res;
      } catch (e) {
        return new Response('', { status: 503, statusText: 'Offline' });
      }
    })());
    return;
  }

  // Network-First with Cache Fallback for index.html, CSS, and manifest
  // Ensures updates pushed to GitHub Pages arrive immediately while staying 100% offline-capable
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_VERSION);
    try {
      const fresh = await fetch(req);
      if (fresh && fresh.ok) {
        cache.put(req, fresh.clone());
      }
      return fresh;
    } catch (e) {
      const cached = await cache.match(req, { ignoreSearch: true });
      if (cached) return cached;
      if (req.mode === 'navigate') {
        const fallback = await cache.match('./index.html') || await cache.match('./');
        if (fallback) return fallback;
      }
      return new Response('Offline', { status: 503, statusText: 'Offline' });
    }
  })());
});
