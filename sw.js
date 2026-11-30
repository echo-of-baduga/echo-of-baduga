const CACHE_NAME = 'echo-baduga-v48';
const ASSETS = [
  'index.html',
  'landing.css',
  'player.html',
  'app.js',
  'songs_array.js',
  'supabase-js.js',
  'manifest.json',
  'assets/logo.png',
  'assets/favicon-32x32.png',
  'assets/icon-192.png',
  'assets/icon-512.png',
  'assets/apple-touch-icon.png',
  'assets/navaneeth.jpg',
  'assets/beatzz.png',
  'assets/bhajan.jpg',
  'assets/devotional.jpg',
  'assets/evergreen.jpg',
  'assets/funeral.png',
  'assets/hethaee.jpg',
  'assets/love.jpg',
  'assets/marriage.jpg',
  'assets/melody.png',
  'assets/upbeat_dance.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS);
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  // Serve explicitly downloaded offline songs from Cache Storage when available
  if (e.request.url.includes('catbox.moe')) {
    e.respondWith(
      caches.open('echo-offline-songs-v1').then((cache) => {
        return cache.match(e.request.url).then((cached) => {
          return cached || fetch(e.request);
        });
      })
    );
    return;
  }

  // Let browser handle non-GET, local APIs, external streaming, and databases directly
  if (
    e.request.method !== 'GET' ||
    e.request.url.includes('/api/') ||
    e.request.url.includes('supabase.co') || 
    e.request.url.includes('api.php') ||
    e.request.url.includes('formsubmit.co')
  ) {
    return;
  }
  
  // Network-First with Cache fallback (ignore query string differences)
  e.respondWith(
    fetch(e.request)
      .then((response) => {
        if (response && response.status === 200) {
          const responseClone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(e.request, responseClone);
          });
        }
        return response;
      })
      .catch(() => {
        return caches.match(e.request, { ignoreSearch: true }).then((cachedResponse) => {
          if (cachedResponse) return cachedResponse;
          if (e.request.mode === 'navigate') {
            return caches.match('player.html', { ignoreSearch: true });
          }
          if (e.request.destination === 'image') {
            return caches.match('assets/logo.png');
          }
        });
      })
  );
});
