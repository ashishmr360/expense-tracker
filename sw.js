const CACHE = 'expense-tracker'
const FILES = ['./', 'style.css', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png']

const downloadApp = async () => {
  const cache = await caches.open(CACHE)
  await cache.addAll(FILES.map(file => new Request(file, { cache: 'no-cache' })))
}

self.addEventListener('install', event => event.waitUntil(downloadApp()))

self.addEventListener('fetch', event => {
  const cached = caches.match(event.request)
  event.respondWith(cached.then(response => response ?? fetch(event.request)))
  if (event.request.destination === 'script') event.waitUntil(cached.then(downloadApp))
})
