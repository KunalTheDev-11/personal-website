/* Aegis Vault — Offline-First App Shell Service Worker
 * Caches ONLY static shell assets (never Firestore/Auth API traffic or decrypted content).
 */
const CACHE_NAME = 'aegis-vault-shell-v2';
const SHELL_ASSETS = ['./', './index.html', './manifest.webmanifest'];

const BYPASS_HOSTS = [
    'firestore.googleapis.com',
    'identitytoolkit.googleapis.com',
    'securetoken.googleapis.com',
    'firebaseinstallations.googleapis.com',
    'firebase.googleapis.com'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => cache.addAll(SHELL_ASSETS).catch(() => undefined))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;
    let url;
    try { url = new URL(req.url); } catch (_) { return; }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
    if (BYPASS_HOSTS.some((h) => url.hostname.endsWith(h))) return;

    // Network-first for same-origin HTML so upgrades arrive immediately, offline fallback to cache
    if (url.origin === self.location.origin) {
        event.respondWith(
            fetch(req)
                .then((res) => {
                    if (res && res.status === 200) {
                        const clone = res.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => undefined);
                    }
                    return res;
                })
                .catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html')))
        );
        return;
    }

    // Stale-while-revalidate for CDN shell dependencies (Tailwind, Google Fonts, Firebase ESM)
    event.respondWith(
        caches.match(req).then((cached) => {
            const network = fetch(req)
                .then((res) => {
                    if (res && (res.status === 200 || res.type === 'opaque')) {
                        const clone = res.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => undefined);
                    }
                    return res;
                })
                .catch(() => cached);
            return cached || network;
        })
    );
});
