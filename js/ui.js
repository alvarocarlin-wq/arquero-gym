// Utilidades de interfaz: elementos, animación, diálogos, sonido y pantalla encendida.
export function h(tag, attrs = {}, ...hijos) {
  const svg = ['svg', 'path', 'line', 'circle', 'text', 'g', 'rect', 'polyline'].includes(tag);
  const el = svg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.setAttribute('class', v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...hijos.flat(Infinity).filter(x => x !== null && x !== undefined && x !== false));
  return el;
}

export const rutas = ej => [0, 1].map(n => ej.foto ? `img/ejercicios/${ej.foto}_${n}.jpg` : `img/dibujos/${ej.dibujo}_${n}.jpg`);

// «claves» va entre la figura y los pasos: es lo que se mira a mitad de serie.
export function animacion(ej, claves) {
  const imgs = rutas(ej).map((src, i) => h('img', {
    src, alt: i ? '' : `Demostración: ${ej.nombre}`, class: i ? '' : 'activa',
    onerror: e => e.target.replaceWith(h('span', { class: 'sin-imagen' }, 'Imagen no disponible'))
  }));
  const caja = h('div', { class: 'anim' }, imgs);
  const boton = h('button', { class: 'pausa', type: 'button', onclick: () => {
    const p = caja.classList.toggle('pausada');
    boton.textContent = p ? '▶ Seguir' : '⏸ Pausa';
  } }, '⏸ Pausa');
  return h('figure', {}, caja, h('figcaption', {}, ej.dibujo ? h('span', { class: 'etiqueta' }, 'Ilustración referencial') : h('span'), boton),
    claves,
    ej.pasos && h('ol', { class: 'como' }, ej.pasos.map(p => h('li', {}, p))));
}

setInterval(() => {
  for (const c of document.querySelectorAll('.anim:not(.pausada)')) {
    for (const img of c.querySelectorAll('img')) img.classList.toggle('activa');
  }
}, 800);

export function dialogo(titulo, contenido, botones = [], alCerrar) {
  const idTitulo = 'titulo-' + Math.random().toString(36).slice(2);
  const d = h('dialog', { 'aria-labelledby': idTitulo });
  const cerrar = () => { d.close(); d.remove(); };
  d.append(
    h('header', {}, h('h2', { id: idTitulo }, titulo), h('button', { class: 'cerrar', type: 'button', 'aria-label': 'Cerrar', onclick: cerrar }, '✕')),
    h('div', { class: 'cuerpo' }, contenido),
    h('footer', {}, botones.map(b => h('button', { type: 'button', class: b.clase || 'sec', onclick: async () => { cerrar(); await b.accion?.(); } }, b.texto)))
  );
  d.addEventListener('close', () => { d.remove(); alCerrar?.(); });
  document.body.append(d);
  d.showModal();
  return cerrar;
}

export const confirmar = (titulo, texto, si = 'Sí') => new Promise(ok => {
  dialogo(titulo, h('p', {}, texto), [
    { texto: 'Cancelar', accion: () => ok(false) },
    { texto: si, clase: 'pri', accion: () => ok(true) }
  ]);
});

// Secciones que se pliegan. Recuerdan cómo quedaron aunque la pantalla se vuelva a dibujar.
const plegados = new Map();
export const desplegar = clave => plegados.set(clave, true);
export function plegable(clave, resumen, contenido, { abierto = false, clase = 'tarjeta plegable' } = {}) {
  const caja = h('details', { class: clase, open: plegados.get(clave) ?? abierto },
    h('summary', { onclick: () => plegados.set(clave, !caja.open) }, resumen), contenido);
  return caja;
}

export function aviso(texto) {
  const t = h('div', { class: 'aviso', role: 'status' }, texto);
  // Dentro del diálogo abierto, para que no quede tapado.
  ([...document.querySelectorAll('dialog[open]')].pop() || document.body).append(t);
  setTimeout(() => t.remove(), 3500);
}

// El audio solo puede activarse después de que la persona toque la pantalla.
let audio;
export function prepararAudio() {
  const C = window.AudioContext || window.webkitAudioContext;
  if (!C) return;
  audio ||= new C();
  if (audio.state !== 'running') audio.resume();
}
document.addEventListener('pointerdown', prepararAudio);

export function sonar() {
  if (!audio) return;
  [0, 0.25, 0.5].forEach((t, i) => {
    const o = audio.createOscillator(), g = audio.createGain(), ini = audio.currentTime + t;
    o.frequency.value = i === 2 ? 1320 : 880;
    g.gain.setValueAtTime(0.0001, ini);
    g.gain.exponentialRampToValueAtTime(0.6, ini + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ini + (i === 2 ? 0.45 : 0.18));
    o.connect(g).connect(audio.destination);
    o.start(ini);
    o.stop(ini + 0.5);
  });
}

export const vibrar = () => navigator.vibrate?.([300, 120, 300]);

let bloqueo = null, quieroBloqueo = false;
export async function pantallaEncendida(activa) {
  quieroBloqueo = activa;
  try {
    if (activa && !bloqueo && navigator.wakeLock && document.visibilityState === 'visible') {
      bloqueo = await navigator.wakeLock.request('screen');
      bloqueo.addEventListener('release', () => { bloqueo = null; });
    } else if (!activa && bloqueo) await bloqueo.release();
  } catch (e) { bloqueo = null; }
}
document.addEventListener('visibilitychange', () => { if (quieroBloqueo) pantallaEncendida(true); });

export const num = v => Number(v).toLocaleString('es', { maximumFractionDigits: 2 });
