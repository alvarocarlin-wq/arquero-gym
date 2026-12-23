// Videos grabados por el usuario: se guardan solo en este teléfono.
import { h, aviso, confirmar } from './ui.js';
import * as db from './db.js';

export const CACHE_VIDEOS = 'arquero-gym-videos';
// El primer arquero conserva la ruta original; los demás tienen su propia carpeta.
const clave = id => db.arqueros().actual ? `videos/${db.arqueros().actual}/${id}` : `videos/${id}`;

export async function borrarVideos(arquero) {
  if (!('caches' in window)) return;
  const cache = await caches.open(CACHE_VIDEOS);
  const suyo = arquero ? new RegExp(`/videos/${arquero}/[^/]+$`) : /\/videos\/[^/]+$/;
  for (const req of await cache.keys()) if (suyo.test(new URL(req.url).pathname)) await cache.delete(req);
}
const abiertos = new Map();

export function bloqueVideo(id) {
  const caja = h('div', { class: 'video-propio' });
  if (!('caches' in window)) return caja;
  const pintar = async () => {
    const guardado = await (await caches.open(CACHE_VIDEOS)).match(clave(id));
    for (const [el, url] of abiertos) if (!el.isConnected) { URL.revokeObjectURL(url); abiertos.delete(el); }
    if (!guardado) {
      const entrada = h('input', { type: 'file', accept: 'video/*', hidden: true, onchange: async e => {
        const archivo = e.target.files[0];
        if (!archivo) return;
        if (!archivo.type.startsWith('video/')) return aviso('Elige un archivo de video.');
        if (archivo.size > 60 * 1024 * 1024) return aviso('El video pesa más de 60 MB. Graba uno más corto.');
        try {
          await (await caches.open(CACHE_VIDEOS)).put(clave(id), new Response(archivo, { headers: { 'Content-Type': archivo.type } }));
          navigator.storage?.persist?.();
        } catch (err) { return aviso('No hay espacio para guardar el video.'); }
        pintar();
      } });
      caja.replaceChildren(entrada, h('button', { class: 'enlace', type: 'button', onclick: () => entrada.click() }, '🎥 Agregar mi video'));
      return;
    }
    const url = URL.createObjectURL(await guardado.blob());
    const video = h('video', { src: url, controls: true, playsinline: true, preload: 'metadata' });
    abiertos.set(video, url);
    caja.replaceChildren(h('p', { class: 'etiqueta' }, 'Mi video'), video, h('button', { class: 'enlace peligro', type: 'button', onclick: async () => {
      if (!await confirmar('Quitar video', '¿Borrar este video del teléfono?', 'Borrar')) return;
      await (await caches.open(CACHE_VIDEOS)).delete(clave(id));
      pintar();
    } }, 'Quitar video'));
  };
  pintar();
  return caja;
}
