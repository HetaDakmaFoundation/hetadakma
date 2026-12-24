/* Service worker: offline app shell, updates, and (optional) Firebase push notifications. */
const VERSION = '2.2.8';   // keep equal to config.js; changing it is what makes phones pick up a new release
importScripts('./config.js?v=' + VERSION);
const CACHE = 'hetadakma-' + VERSION;
const SHELL = ['./', './index.html', './styles.css', './pages.css', './i18n.js', './app.js', './config.js', './manifest.webmanifest',
  './icons/seal.webp', './icons/crest.webp', './icons/icon-192.png', './icons/icon-512.png', './icons/logo-512.png',
  './fonts/abhaya-600.woff2', './fonts/noto-sinhala.woff2', './fonts/manrope.woff2'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('hetadakma-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => { if (e.data === 'skipWaiting') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin === location.origin) {
    /* The app shell comes from this release's cache only, so old and new files can never mix.
       Everything else (members, join, beach, journey pages) is network first, with the last copy as a fallback. */
    const path = './' + url.pathname.slice(new URL('./', location.href).pathname.length);
    if (SHELL.includes(path)) e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true })).then((hit) => hit || fetch(e.request)));
    else e.respondWith(fetch(e.request).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return res; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
  } else if (url.hostname.endsWith('fonts.googleapis.com') || url.hostname.endsWith('fonts.gstatic.com')) {
    e.respondWith(caches.open(CACHE + '-fonts').then((c) => c.match(e.request).then((hit) => hit || fetch(e.request).then((res) => { c.put(e.request, res.clone()); return res; }))));
  }
});

/* ---------- push notifications (Firebase Cloud Messaging) ---------- */
const FB = self.APP_CONFIG && self.APP_CONFIG.firebase;
if (FB) {
  importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
  importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');
  firebase.initializeApp(FB);
  const messaging = firebase.messaging();
  messaging.onBackgroundMessage((payload) => {
    const d = payload.data || {};
    self.registration.showNotification(d.title || 'හෙට දැක්ම පදනම', {
      body: d.body || '', icon: './icons/icon-192.png', badge: './icons/icon-192.png',
      data: { link: d.link || './index.html' }, vibrate: [80, 40, 80], tag: d.link || undefined,
    });
  });
}
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const link = (e.notification.data && e.notification.data.link) || './index.html';
  const hash = link.includes('#') ? link.slice(link.indexOf('#')) : '#/home';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ('focus' in c) { c.postMessage({ type: 'navigate', hash }); return c.focus(); } }
    return self.clients.openWindow('./index.html' + hash);
  }));
});
