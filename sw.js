// Service worker: deja toda la app (incluidas las imágenes) disponible sin conexión.
const CACHE = 'arquero-gym-v13';
const BASE = [
  './', 'index.html', 'manifest.webmanifest', 'css/styles.css',
  'js/app.js', 'js/db.js', 'js/plan.js', 'js/ui.js', 'js/reporte.js', 'js/video.js', 'js/cuerpo.js',
  'js/vistas/hoy.js', 'js/vistas/programa.js', 'js/vistas/ejercicios.js',
  'js/vistas/progreso.js', 'js/vistas/ajustes.js', 'js/vistas/comida.js', 'js/vistas/diario.js',
  'data/programa.json', 'data/nutricion.json',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'
];

function imagenes(programa) {
  return Object.values(programa.ejercicios).flatMap(e => [0, 1].map(n =>
    e.foto ? `img/ejercicios/${e.foto}_${n}.jpg` : `img/dibujos/${e.dibujo}_${n}.jpg`));
}

// Guarda las imágenes que falten; una que no exista no impide instalar el resto.
async function guardarImagenes(cache, programa) {
  await Promise.all(imagenes(programa).map(async url => {
    if (await cache.match(url)) return;
    try { await cache.add(new Request(url, { cache: 'reload' })); } catch (e) { console.warn('Sin imagen', url); }
  }));
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(BASE.map(u => new Request(u, { cache: 'reload' })));
    const programa = await (await cache.match('data/programa.json')).json();
    await guardarImagenes(cache, programa);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('arquero-gym-') && k !== CACHE && k !== 'arquero-gym-videos') await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;

  // Imágenes: primero la copia guardada.
  if (/\/(img|icons)\//.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const guardada = await cache.match(req);
      if (guardada) return guardada;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    })());
    return;
  }

  // Código y datos: primero la red (para recibir cambios), con respaldo en caché.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const control = new AbortController();
      const reloj = setTimeout(() => control.abort(), 3000);
      const res = await fetch(req.url, { cache: 'no-cache', signal: control.signal });
      clearTimeout(reloj);
      if (!res.ok) throw new Error(res.status);
      await cache.put(req, res.clone());
      if (url.pathname.endsWith('/data/programa.json')) {
        const copia = res.clone();
        event.waitUntil(copia.json().then(p => guardarImagenes(cache, p)).catch(() => {}));
      }
      return res;
    } catch (e) {
      const guardada = await cache.match(req, { ignoreSearch: true });
      if (guardada) return guardada;
      if (req.mode === 'navigate') return cache.match('index.html');
      throw e;
    }
  })());
});
