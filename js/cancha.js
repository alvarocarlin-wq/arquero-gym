// Registro de cancha y partidos: se llena en 30 segundos y con eso la app ajusta lo que viene.
import * as db from './db.js';
import * as P from './plan.js';
import { h, dialogo, aviso, confirmar } from './ui.js';

export const CARGA_ALTA = 600;   // minutos × esfuerzo en un día (p. ej. 90 min a 7)
const COSTOS = [['manos', 'Manos'], ['colocacion', 'Colocación'], ['salida', 'Salida'], ['pies', 'Pies'], ['voz', 'Voz'], ['nada', 'Nada']];
// Lo que se sugiere si el mismo error se repite.
export const EJERCICIO_DE = { manos: 'blocaje_pecho', pies: 'pasos_blocaje', salida: 'blocaje_w' };
export const TEXTO_GOLPE = 'Un golpe en la cabeza lo tiene que revisar un médico antes de volver, aunque te sientas bien. Avisa a tu entrenador y a un adulto de confianza.';

export const ordenados = lista => [...lista].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id - b.id);

// Devuelve la carga de ayer solo si fue alta.
export function cargaAyer(estado, f) {
  const ayer = P.sumar(f, -1);
  const carga = estado.cancha.filter(c => c.fecha === ayer).reduce((n, c) => n + c.minutos * c.esfuerzo, 0);
  return carga >= CARGA_ALTA ? carga : 0;
}

// Lo mismo en los dos últimos registros. Deja de sugerirse al hacer «Manos y pared».
export function errorRepetido(estado, f) {
  const [a, b] = ordenados(estado.cancha).slice(-2);
  if (!b || a.costo !== b.costo || !EJERCICIO_DE[b.costo] || b.fecha < P.sumar(f, -14)) return null;
  return estado.sesiones.some(s => s.sesion === 'G' && s.inicio > b.id) ? null : b.costo;
}

// El dolor anotado llega marcado a la siguiente sesión. La recuperación no pregunta, así que no lo da por visto.
export function dolorPendiente(estado, f) {
  const u = ordenados(estado.cancha).pop();
  if (!u?.dolor.length || u.fecha < P.sumar(f, -7)) return null;
  return estado.sesiones.some(s => s.sesion !== 'R' && s.inicio > u.id) ? null : { zonas: u.dolor, fecha: u.fecha };
}

export function minutosPorSemana(estado, f, semanas = 8) {
  const lista = ordenados(estado.cancha);
  if (!lista.length) return [];
  const primera = P.lunesDe(lista[0].fecha);
  return Array.from({ length: semanas }, (_, i) => P.sumar(P.lunesDe(f), -7 * (semanas - 1 - i)))
    .filter(lunes => lunes >= primera)
    .map(lunes => ({ lunes, minutos: lista.filter(c => P.lunesDe(c.fecha) === lunes).reduce((n, c) => n + c.minutos, 0) }));
}

export function describir(prog, c) {
  const costo = c.costo !== 'nada' && COSTOS.find(x => x[0] === c.costo)?.[1].toLowerCase();
  return [
    c.partido ? 'Partido' : 'Cancha', `${c.minutos} min a ${c.esfuerzo}`, costo && `costó: ${costo}`,
    c.partido && c.goles !== null && `goles: ${c.goles}`, c.partido && c.atajadas !== null && `atajadas: ${c.atajadas}`,
    c.dolor.length && `dolor: ${c.dolor.map(z => prog.lesiones[z]?.nombre.toLowerCase() || 'otra zona').join(', ')}`,
    c.cabeza && 'GOLPE EN LA CABEZA'
  ].filter(Boolean).join(' · ');
}

// Con un golpe en la cabeza se detiene todo hasta que se confirme la autorización.
export async function anotarGolpe(estado, f) {
  estado.ajustes.golpe = f;
  await estado.guardarAjustes();
}

export async function guardarRegistro(estado, r) {
  await db.guardar('kv', { k: `cancha-${r.id}`, v: r });
  estado.cancha = ordenados([...estado.cancha, r]);
  if (r.cabeza) await anotarGolpe(estado, r.fecha);
}

async function borrarRegistro(estado, r) {
  if (!await confirmar('Borrar registro', `¿Borrar el del ${P.corta(r.fecha)}?`, 'Borrar')) return;
  await db.borrar('kv', `cancha-${r.id}`);
  estado.cancha = estado.cancha.filter(x => x.id !== r.id);
  estado.pintar();
}

const marcar = (boton, si) => { boton.className = si ? 'pri' : 'sec'; boton.setAttribute('aria-pressed', String(si)); };

export function anotarCancha(estado, partido = false) {
  const r = { partido, esfuerzo: null, costo: null, dolor: null, cabeza: null };
  const zonas = new Set();
  const numero = (id, max) => h('input', { type: 'number', id, min: 0, max, step: 1, inputmode: 'numeric' });
  const minutos = numero('cancha-minutos', 300);
  const goles = numero('cancha-goles', 50), atajadas = numero('cancha-atajadas', 100);
  const fecha = h('input', { type: 'date', id: 'cancha-fecha', value: P.hoy(), max: P.hoy() });
  const guardar = h('button', { class: 'pri', type: 'button', disabled: true }, 'Guardar');
  const revisar = () => {
    const m = Number(minutos.value);
    guardar.disabled = !(m >= 1 && m <= 300) || [r.esfuerzo, r.costo, r.dolor, r.cabeza].includes(null) || (r.dolor && !zonas.size);
  };
  // Grupo de botones donde se elige uno.
  const elegir = (titulo, opciones, actual, alElegir, clase = 'respuestas') => {
    const grupo = h('fieldset', { class: clase }, h('legend', {}, titulo), opciones.map(([v, t]) => {
      const boton = h('button', { type: 'button', onclick: () => {
        for (const b of grupo.querySelectorAll('button')) marcar(b, b === boton);
        alElegir(v);
        revisar();
      } }, t);
      marcar(boton, v === actual);
      return boton;
    }));
    return grupo;
  };

  const soloPartido = h('div', { hidden: !partido },
    h('label', { for: 'cancha-goles' }, 'Goles recibidos (opcional)'), goles,
    h('label', { for: 'cancha-atajadas' }, 'Atajadas, aproximadas (opcional)'), atajadas);
  const lugares = [...Object.entries(estado.prog.lesiones).map(([k, l]) => [k, l.nombre]), ['otra', 'Otra']];
  const donde = h('fieldset', { class: 'respuestas', hidden: true }, h('legend', {}, '¿Dónde? Puedes marcar varias'),
    lugares.map(([k, t]) => {
      const boton = h('button', { type: 'button', onclick: () => {
        if (zonas.has(k)) zonas.delete(k); else zonas.add(k);
        marcar(boton, zonas.has(k));
        revisar();
      } }, t);
      marcar(boton, false);
      return boton;
    }));
  minutos.addEventListener('input', revisar);

  let cerrar;
  guardar.addEventListener('click', async () => {
    if (!fecha.value || fecha.value > P.hoy()) return aviso('Revisa la fecha.');
    const opcional = (entrada) => !r.partido || entrada.value === '' ? null : Math.max(0, Math.round(Number(entrada.value)) || 0);
    const registro = {
      id: Date.now(), fecha: fecha.value, partido: r.partido, minutos: Math.round(Number(minutos.value)), esfuerzo: r.esfuerzo, costo: r.costo,
      dolor: r.dolor ? [...zonas] : [], cabeza: r.cabeza, goles: opcional(goles), atajadas: opcional(atajadas)
    };
    guardar.disabled = true;
    await guardarRegistro(estado, registro);
    cerrar();
    estado.pintar();
    if (registro.cabeza) dialogo('Hoy no entrenes ni juegues', h('p', {}, TEXTO_GOLPE), [{ texto: 'Entendido', clase: 'pri' }]);
    else aviso(registro.minutos * registro.esfuerzo >= CARGA_ALTA ? 'Anotado. Fue una carga alta.' : 'Anotado.');
  });

  cerrar = dialogo('Cancha o partido', [
    elegir('¿Qué fue?', [[false, 'Entrenamiento'], [true, 'Partido']], partido, v => { r.partido = v; soloPartido.hidden = !v; }),
    h('label', { for: 'cancha-fecha' }, 'Fecha'), fecha,
    h('label', { for: 'cancha-minutos' }, 'Minutos'), minutos,
    elegir('Esfuerzo: 1 muy suave, 10 máximo', Array.from({ length: 10 }, (_, i) => [i + 1, String(i + 1)]), null, v => { r.esfuerzo = v; }, 'escala'),
    elegir('¿Qué te costó más?', COSTOS, null, v => { r.costo = v; }),
    elegir('¿Terminaste con dolor?', [[false, 'No'], [true, 'Sí']], null, v => { r.dolor = v; donde.hidden = !v; }),
    donde,
    elegir('¿Algún golpe en la cabeza?', [[false, 'No'], [true, 'Sí']], null, v => { r.cabeza = v; }),
    soloPartido,
    guardar
  ]);
}

let verTodo = false;

// Sección de Progreso. No calcula porcentaje de atajadas: con pocos tiros engaña.
export function seccionCancha(estado) {
  const semanas = minutosPorSemana(estado, P.hoy());
  const maximo = Math.max(1, ...semanas.map(s => s.minutos));
  const lista = ordenados(estado.cancha).reverse();
  return h('section', { class: 'tarjeta' }, h('h2', {}, 'Cancha y partidos'),
    !lista.length && h('p', {}, 'Anota cada entrenamiento de cancha y partido para ver aquí tus minutos.'),
    h('button', { class: 'sec', type: 'button', onclick: () => anotarCancha(estado) }, 'Anotar'),
    semanas.length > 0 && [h('h3', {}, 'Minutos por semana'), h('ul', { class: 'semanas-cancha' }, semanas.map(s => h('li', {},
      h('span', {}, `Semana del ${P.corta(s.lunes)}`), h('strong', {}, `${s.minutos} min`),
      h('progress', { max: maximo, value: s.minutos, 'aria-hidden': 'true' }))))],
    lista.length > 0 && [h('h3', {}, 'Registros'), h('ul', { class: 'registros' }, (verTodo ? lista : lista.slice(0, 5)).map(c => h('li', {},
      h('span', {}, `${P.corta(c.fecha)} · ${describir(estado.prog, c)}`),
      h('button', { type: 'button', class: 'enlace peligro', 'aria-label': `Borrar el registro del ${P.corta(c.fecha)}`, onclick: () => borrarRegistro(estado, c) }, 'Borrar'))))],
    lista.length > 5 && h('button', { type: 'button', class: 'enlace', onclick: () => { verTodo = !verTodo; estado.pintar(); } },
      verTodo ? 'Ver menos' : `Ver los ${lista.length}`));
}
