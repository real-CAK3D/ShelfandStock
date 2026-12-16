// Offline-first service worker for the hosted/PWA build (the Android APK bundles files directly).
const CACHE = 'shelfstock-v56';
const CORE = ['./', 'index.html', 'css/app.css', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png',
  'js/main.js', 'js/store.js', 'js/router.js', 'js/data/foods.js', 'js/data/recipes.js', 'js/data/holidays.js', 'js/data/layout.js',
  'js/ui/dom.js', 'js/ui/fold.js', 'js/ui/eyes.js', 'js/ui/itemSheet.js', 'js/ui/label.js', 'js/ui/tour.js', 'js/ui/help.js', 'vendor/zxing.min.js', 'js/services/off.js', 'js/services/mealdb.js', 'js/services/sync.js', 'js/services/people.js', 'js/services/vision.js', 'js/services/live.js', 'js/services/stores.js', 'js/services/ocr.js', 'js/services/notify.js',
  'js/ui/emoji.js', 'js/ui/receipt.js', 'js/ui/report.js', 'vendor/emoji/index.js',
  'js/services/recalls.js', 'js/services/openprices.js', 'js/ui/unitprice.js', 'js/ui/makecart.js', 'js/services/carts.js', 'js/data/inseason.js', 'js/ui/login.js', 'js/ui/loader.js', 'js/ui/seasons.js', 'js/ui/house.js', 'icons/icon-512.png', 'js/ui/boxes.js', 'js/services/photos.js', 'js/ui/foodpicker.js', 'js/data/groceries.js', 'js/services/shopping.js', 'js/ui/cart.js', 'js/ui/flatten.js', 'js/services/labels.js', 'js/ui/sweatshop.js', 'js/ui/pets.js', 'js/ui/quick.js', 'js/ui/talk.js', 'js/ui/cook.js', 'js/ui/undo.js', 'js/ui/totevoice.js', 'js/services/voice.js', 'js/ui/note.js', 'js/services/trip.js', 'js/ui/shopscan.js', 'js/ui/listadd.js', 'js/services/deals.js', 'js/ui/deals.js', 'js/ui/barcode.js', 'fonts/hand-caveat.ttf', 'fonts/hand-reenie.ttf', 'fonts/hand-shadows.ttf', 'fonts/hand-gochi.ttf', 'js/services/ears.js', 'vendor/helper/poses/hi.webp', 'vendor/helper/poses/yay.webp', 'vendor/helper/poses/point.webp', 'js/services/brain.js', 'js/services/mealplan.js', 'js/services/recipeweb.js', 'js/ui/pace.js', 'js/ui/helper.js', 'vendor/three/three.module.min.js', 'vendor/three/GLTFLoader.js', 'vendor/three/BufferGeometryUtils.js', 'vendor/helper/puppet/puppet.json', 'vendor/helper/puppet/body.webp', 'vendor/helper/puppet/armL.webp', 'vendor/helper/puppet/armR.webp', 'vendor/helper/puppet/legL.webp', 'vendor/helper/puppet/legR.webp',
  'js/views/kitchen.js', 'js/views/stock.js', 'js/views/recipes.js', 'js/views/plan.js', 'js/views/list.js', 'js/views/settings.js',
  'fonts/fraunces-latin-400-normal.woff2', 'fonts/fraunces-latin-600-normal.woff2', 'fonts/fraunces-latin-700-normal.woff2',
  'fonts/inter-latin-400-normal.woff2', 'fonts/inter-latin-500-normal.woff2', 'fonts/inter-latin-600-normal.woff2', 'fonts/inter-latin-700-normal.woff2'];

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin === location.origin) {
    // network-first for app files so updates show up on the next open; the cache is only the offline fallback
    e.respondWith(caches.open(CACHE).then(async c => {
      const net = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
      const slow = new Promise(res => setTimeout(res, 4000)).then(() => c.match(e.request));
      try { return (await Promise.race([net, slow])) || await net; } catch { return (await c.match(e.request)) || Response.error(); }
    }));
  } else if (/openfoodfacts|themealdb/.test(url.hostname) && /\.(jpg|jpeg|png|webp)$/i.test(url.pathname)) {
    // cache product & recipe photos so they show offline
    e.respondWith(caches.open(CACHE + '-img').then(async c => (await c.match(e.request)) || fetch(e.request).then(r => { c.put(e.request, r.clone()); return r; })));
  }
});
