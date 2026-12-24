// Service worker: deja toda la app (incluidas las imágenes) disponible sin conexión.
const CACHE = 'arquero-gym-v20';
const BASE = [
  './', 'index.html', 'manifest.webmanifest', 'css/styles.css',
  'js/app.js', 'js/db.js', 'js/plan.js', 'js/ui.js', 'js/reporte.js', 'js/video.js', 'js/cuerpo.js', 'js/cancha.js',
  'js/vistas/hoy.js', 'js/vistas/programa.js', 'js/vistas/ejercicios.js',
  'js/vistas/progreso.js', 'js/vistas/historial.js', 'js/vistas/ajustes.js', 'js/vistas/comida.js', 'js/vistas/diario.js',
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
    // Con «?v=» para no recibir del servidor una copia atrasada: lo que se guarde ya no se vuelve a pedir.
    await Promise.all(BASE.map(async url => {
      const res = await fetch(`${url}?v=${CACHE}`, { cache: 'reload' });
      if (!res.ok) throw new Error(`${url}: ${res.status}`);
      await cache.put(url, res);
    }));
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

// Busca la versión nueva de un archivo de datos. Uno a medio editar no reemplaza la copia buena.
async function renovar(event, cache, url) {
  const res = await fetch(url.href, { cache: 'no-cache' });
  if (!res.ok) throw new Error(res.status);
  try {
    const datos = await res.clone().json();
    await cache.put(url.href, res.clone());
    if (url.pathname.endsWith('/data/programa.json')) event.waitUntil(guardarImagenes(cache, datos));
  } catch (e) { console.warn('Datos con errores; se mantiene la copia anterior', url.pathname); }
  return res;
}

// La app abre desde la copia guardada, sin esperar a la red aunque la señal sea mala.
// El código nuevo llega al cambiar CACHE; los datos se renuevan por detrás para la próxima vez.
self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const guardada = await cache.match(req, { ignoreSearch: true });
    if (/\/data\/[^/]+\.json$/.test(url.pathname)) {
      const nueva = renovar(event, cache, url);
      event.waitUntil(nueva.catch(() => {}));
      return guardada || nueva;
    }
    if (guardada) return guardada;
    try {
      const res = await fetch(req);
      if (res.ok && /\/(img|icons)\//.test(url.pathname)) await cache.put(req, res.clone());
      return res;
    } catch (e) {
      if (req.mode === 'navigate') return cache.match('index.html');
      throw e;
    }
  })());
});
