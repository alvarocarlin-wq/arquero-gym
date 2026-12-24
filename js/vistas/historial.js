// Corregir o borrar sesiones guardadas: un peso mal escrito no debe quedar como récord.
import * as db from '../db.js';
import * as P from '../plan.js';
import { h, dialogo, confirmar, aviso } from '../ui.js';

let verTodo = false;

// Las sesiones antiguas no guardan el tipo: se reconoce el calentamiento por su posición e id.
const esCalentamiento = (prog, e, i) => e.tipo ? e.tipo === 'calentamiento'
  : i < prog.calentamiento.length && prog.calentamiento.some(c => c.id === e.id);

// Devuelve la sesión con las series corregidas, o null si no queda ninguna.
export function corregirSesion(prog, s, series) {
  const nuevos = s.ejercicios.map((e, i) => ({ ...e, hechas: series[i] }));
  const contar = lista => lista.reduce((t, e, i) => esCalentamiento(prog, e, i) ? t : t + Math.min(e.hechas.length, e.series), 0);
  const antes = contar(s.ejercicios), ahora = contar(nuevos);
  const ejercicios = nuevos.filter(e => e.hechas.length);
  if (!ejercicios.length) return null;
  return {
    ...s, ejercicios,
    // El avance se reduce en la misma proporción que las series quitadas.
    ...(s.avance !== undefined && antes && { avance: s.avance * ahora / antes }),
    completa: s.completa && nuevos.every(e => e.hechas.length >= e.series)
  };
}

const nombreSesion = (estado, s) => estado.prog.sesiones[s.sesion]?.nombre || s.sesion;

function unidadDe(prog, s, id) {
  const item = prog.sesiones[s.sesion]?.bloques.flatMap(b => b.ejercicios).find(e => e.id === id);
  const u = prog.ejercicios[id]?.unidad || item?.unidad || 'reps';
  return { s: 'seg', m: 'm', min: 'min' }[u] || u;
}

async function borrar(estado, s) {
  await db.borrar('sesiones', s.id);
  estado.sesiones = estado.sesiones.filter(x => x.id !== s.id);
  estado.pintar();
  aviso('Sesión borrada.');
}

export function editarSesion(estado, s) {
  const { prog } = estado;
  const campo = (valor, texto, max) => h('input', { type: 'number', inputmode: 'decimal', min: 0, max, step: 'any', value: valor, 'aria-label': texto });
  // El calentamiento no se muestra: no afecta a los pesos ni a los récords.
  const bloques = s.ejercicios.map((e, i) => {
    if (esCalentamiento(prog, e, i)) return null;
    const nombre = prog.ejercicios[e.id]?.nombre || e.id;
    const conPeso = prog.ejercicios[e.id]?.carga || e.hechas.some(x => x.peso > 0);
    const unidad = unidadDe(prog, s, e.id);
    const filas = e.hechas.map((x, n) => {
      const fila = {
        original: x, quitada: false,
        peso: conPeso && campo(x.peso, `${nombre}, serie ${n + 1}, peso en kg`, 500),
        reps: campo(x.reps, `${nombre}, serie ${n + 1}, ${unidad}`, 999)
      };
      fila.nodo = h('div', { class: 'serie-editar' },
        h('span', {}, `Serie ${n + 1}`),
        fila.peso && h('label', {}, fila.peso, 'kg'),
        h('label', {}, fila.reps, unidad),
        h('button', { type: 'button', class: 'sec', 'aria-label': `Quitar serie ${n + 1} de ${nombre}`, onclick: () => { fila.quitada = true; fila.nodo.remove(); } }, '✕'));
      return fila;
    });
    return { nombre, filas, nodo: [h('h3', {}, nombre), filas.map(f => f.nodo)] };
  });

  // Un campo vacío deja el valor que había.
  const leer = (entrada, antes) => !entrada || entrada.value === '' ? antes : Math.min(Math.max(0, Number(entrada.value) || 0), Number(entrada.max));
  const guardar = async () => {
    const series = s.ejercicios.map((e, i) => bloques[i]
      ? bloques[i].filas.filter(f => !f.quitada).map(f => ({ ...f.original, peso: leer(f.peso, f.original.peso), reps: leer(f.reps, f.original.reps) }))
      : e.hechas);
    const nueva = corregirSesion(prog, s, series);
    if (!nueva) {
      if (await confirmar('Borrar sesión', 'No queda ninguna serie: se borrará la sesión.', 'Borrar')) await borrar(estado, s);
      return;
    }
    await db.guardar('sesiones', nueva);
    estado.sesiones = estado.sesiones.map(x => x.id === s.id ? nueva : x);
    estado.pintar();
    aviso('Sesión corregida.');
  };

  let cerrar;
  cerrar = dialogo(`${P.corta(s.fecha)} · ${nombreSesion(estado, s)}`, [
    bloques.filter(Boolean).map(b => b.nodo),
    h('button', { type: 'button', class: 'enlace peligro', onclick: async () => {
      if (!await confirmar('Borrar sesión', `Se borrará la sesión del ${P.corta(s.fecha)} con sus pesos. No se puede deshacer.`, 'Borrar')) return;
      cerrar();
      await borrar(estado, s);
    } }, 'Borrar esta sesión')
  ], [{ texto: 'Cancelar' }, { texto: 'Guardar cambios', clase: 'pri', accion: guardar }]);
}

export function historialSesiones(estado) {
  if (!estado.sesiones.length) return null;
  const lista = [...estado.sesiones].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.inicio - a.inicio);
  return h('section', { class: 'tarjeta' }, h('h2', {}, 'Mis sesiones'),
    h('p', { class: 'nota' }, 'Si anotaste mal un peso, corrígelo aquí.'),
    h('ul', { class: 'registros' }, (verTodo ? lista : lista.slice(0, 5)).map(s => h('li', {},
      h('span', {}, `${P.corta(s.fecha)} · ${nombreSesion(estado, s)}`),
      h('button', { type: 'button', class: 'enlace', 'aria-label': `Corregir la sesión del ${P.corta(s.fecha)}`, onclick: () => editarSesion(estado, s) }, 'Corregir')))),
    lista.length > 5 && h('button', { type: 'button', class: 'enlace', onclick: () => { verTodo = !verTodo; estado.pintar(); } },
      verTodo ? 'Ver menos' : `Ver las ${lista.length}`));
}
