/*
 * Service worker for meiteikiniedwin.tech
 *
 * v1 was cache-first for the HTML/CSS/JS shell with a cache name that never
 * changed, so returning visitors kept being served whatever copy of the site
 * they first landed on -- new projects and images never showed up for them.
 *
 * Strategy now:
 *   - HTML / CSS / JS  -> network-first (fresh on every visit, cache is only
 *                         the offline fallback)
 *   - images / fonts   -> cache-first (they are immutable in practice)
 *   - everything else  -> straight to the network
 *
 * Bump CACHE_VERSION whenever you want to guarantee a clean slate.
 */

const CACHE_VERSION = 'v3';
const CACHE_NAME = `edwin-portfolio-${CACHE_VERSION}`;

// Minimal shell kept for offline use. Deliberately small: anything listed here
// that 404s would abort the whole install.
const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/style.css',
  '/script.js',
  '/manifest.json',
  '/404.html',
  '/images/logo.jpg'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      // addAll is all-or-nothing; add individually so one bad URL can't
      // block the new worker from installing.
      .then(cache => Promise.all(
        PRECACHE_URLS.map(url => cache.add(url).catch(() => null))
      ))
      // take over straight away instead of waiting for every tab to close
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(names => Promise.all(
        names.filter(n => n !== CACHE_NAME).map(n => caches.delete(n))
      ))
      .then(() => self.clients.claim())
  );
});

// Lets the page trigger an immediate update (see script.js).
self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

const isImage = request =>
  request.destination === 'image' ||
  /\.(?:webp|png|jpe?g|gif|svg|ico|woff2?)$/i.test(new URL(request.url).pathname);

const isShell = request =>
  request.mode === 'navigate' ||
  request.destination === 'document' ||
  request.destination === 'style' ||
  request.destination === 'script';

self.addEventListener('fetch', event => {
  const { request } = event;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // let CDN requests through untouched

  // Fresh-first for the things that change: HTML, CSS, JS.
  if (isShell(request)) {
    event.respondWith(
      fetch(request)
        .then(response => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
          return response;
        })
        .catch(() =>
          caches.match(request).then(hit => hit || caches.match('/index.html'))
        )
    );
    return;
  }

  // Cache-first for images and fonts.
  if (isImage(request)) {
    event.respondWith(
      caches.match(request).then(hit =>
        hit ||
        fetch(request).then(response => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
          }
          return response;
        })
      )
    );
    return;
  }

  event.respondWith(fetch(request).catch(() => caches.match(request)));
});
