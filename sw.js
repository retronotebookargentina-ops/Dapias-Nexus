/* ============================================================
   Dapias Nexus — Service Worker
   Estrategia: Cache-first para assets, Network-first para app
   ============================================================ */

const CACHE_NAME = 'dapias-nexus-v1';
const OFFLINE_URL = '/index.html';

// Archivos a cachear en la instalación
const PRECACHE_ASSETS = [
  '/index.html',
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png'
];

// ── Instalación ──────────────────────────────────────────────
self.addEventListener('install', event => {
  console.log('[SW] Instalando Dapias Nexus v1...');
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        console.log('[SW] Pre-cacheando assets críticos');
        return cache.addAll(PRECACHE_ASSETS);
      })
      .then(() => self.skipWaiting())
  );
});

// ── Activación: limpia cachés viejos ─────────────────────────
self.addEventListener('activate', event => {
  console.log('[SW] Activando Dapias Nexus v1...');
  event.waitUntil(
    caches.keys()
      .then(cacheNames => Promise.all(
        cacheNames
          .filter(name => name !== CACHE_NAME)
          .map(name => {
            console.log('[SW] Eliminando caché viejo:', name);
            return caches.delete(name);
          })
      ))
      .then(() => self.clients.claim())
  );
});

// ── Fetch: estrategia Network-first con fallback a caché ──────
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  // Solo interceptar misma origin + Firebase (no bloquear APIs externas)
  if (request.method !== 'GET') return;

  // Para Firebase y otras APIs externas → dejar pasar sin cachear
  if (
    url.hostname.includes('firebaseapp.com') ||
    url.hostname.includes('googleapis.com') ||
    url.hostname.includes('firebasestorage.app') ||
    url.hostname.includes('firebase.com') ||
    url.hostname.includes('gstatic.com')
  ) {
    // Fetch normal sin cache
    return;
  }

  // Para Google Fonts → cachear con SWR
  if (url.hostname.includes('fonts.googleapis.com') || url.hostname.includes('fonts.gstatic.com')) {
    event.respondWith(
      caches.open(CACHE_NAME).then(cache =>
        cache.match(request).then(cached => {
          if (cached) return cached;
          return fetch(request).then(response => {
            if (response && response.status === 200) {
              cache.put(request, response.clone());
            }
            return response;
          }).catch(() => cached);
        })
      )
    );
    return;
  }

  // Para archivos del propio sitio → Network-first, fallback a caché
  event.respondWith(
    fetch(request)
      .then(response => {
        // Si la respuesta es válida, guardarla en caché
        if (response && response.status === 200 && response.type !== 'opaque') {
          const responseClone = response.clone();
          caches.open(CACHE_NAME).then(cache => {
            cache.put(request, responseClone);
          });
        }
        return response;
      })
      .catch(() => {
        // Sin red → buscar en caché
        return caches.match(request).then(cached => {
          if (cached) return cached;
          // Si no hay nada en caché y es navegación → mostrar app
          if (request.mode === 'navigate') {
            return caches.match(OFFLINE_URL);
          }
          return new Response('', { status: 408, statusText: 'Sin conexión' });
        });
      })
  );
});

// ── Mensaje desde la app para forzar actualización ───────────
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
