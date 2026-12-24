import { borrarVideos } from '../video.js';
import { seccionCuerpo } from '../cuerpo.js';
import { perfilDe, guardarPerfil } from './comida.js';
import * as db from '../db.js';
import * as P from '../plan.js';
import { h, aviso, confirmar, sonar, vibrar, prepararAudio } from '../ui.js';

export function ajustesVista(estado) {
  const a = estado.ajustes, p = a.perfil;
  const cambiar = async fn => { fn(); await estado.guardarAjustes(); estado.aplicarTema(); estado.pintar(); };
  const campo = (id, texto, control) => [h('label', { for: id }, texto), control];
  const casillas = (opciones, marcadas, alCambiar) => opciones.map(([v, t]) => h('label', { class: 'opcion' },
    h('input', { type: 'checkbox', checked: marcadas.includes(v), onchange: e => cambiar(() => alCambiar(v, e.target.checked)) }), h('span', {}, t)));
  const alternar = (lista, v, si) => si ? [...lista, v].sort() : lista.filter(x => x !== v);

  const nivel = h('select', { id: 'nivel', onchange: e => cambiar(() => { p.nivel = e.target.value; }) },
    Object.keys(estado.prog.niveles).map(n => h('option', { value: n }, n)));
  nivel.value = p.nivel;
  const partido = h('select', { id: 'partido', onchange: e => cambiar(() => { a.partido = e.target.value === '' ? null : Number(e.target.value); }) },
    h('option', { value: '' }, 'Sin día fijo'), P.DIAS.map((n, i) => h('option', { value: i }, n)));
  partido.value = a.partido ?? '';
  const duracion = h('select', { id: 'minutos', onchange: e => cambiar(() => { a.minutos = Number(e.target.value); }) },
    [[45, '45 minutos'], [60, '60 minutos'], [75, '75 minutos'], [90, '90 minutos'], [0, 'Sin límite']].map(([v, t]) => h('option', { value: v }, t)));
  duracion.value = a.minutos ?? 60;
  const nota = p.edad ? P.perfilEdad(estado.prog, p.edad).nota : '';

  return [
    h('header', { class: 'cabecera' }, h('h1', {}, 'Ajustes')),
    seccionArqueros(estado),
    h('section', { class: 'tarjeta' }, h('h2', {}, 'Perfil del arquero'),
      campo('nombre', 'Nombre (opcional)', h('input', { id: 'nombre', type: 'text', value: p.nombre, maxlength: 40, onchange: e => cambiar(() => {
        p.nombre = e.target.value.trim();
        const r = db.arqueros();
        r.lista.find(x => x.id === r.actual).nombre = p.nombre;
        db.guardarArqueros(r);
      }) })),
      campo('correo', 'Correo del entrenador (para reportes)', h('input', { id: 'correo', type: 'email', value: p.correo || '', onchange: e => cambiar(() => { p.correo = e.target.value.trim(); }) })),
      campo('edad', 'Edad', h('input', { id: 'edad', type: 'number', min: 8, max: 99, inputmode: 'numeric', value: p.edad ?? '',
        onchange: e => { const v = Number(e.target.value); if (v >= 8 && v <= 99) cambiar(() => { p.edad = v; }); else aviso('Escribe una edad entre 8 y 99.'); } })),
      campo('nivel', 'Nivel', nivel),
      nota && h('p', { class: 'nota' }, nota),
      h('fieldset', {}, h('legend', {}, 'Lesiones o molestias'),
        casillas(Object.entries(estado.prog.lesiones).map(([k, l]) => [k, l.nombre]), p.lesiones, (v, si) => { p.lesiones = alternar(p.lesiones, v, si); })),
      p.lesiones.length > 0 && h('p', { class: 'nota aviso-lesion' }, 'La app quita o cambia ejercicios, pero no reemplaza la evaluación de un médico o kinesiólogo.')),
    seccionCuerpo(estado, perfilDe(estado), v => guardarPerfil(estado, v)),
    h('section', { class: 'tarjeta' }, h('h2', {}, 'Programa'),
      campo('inicio', 'Fecha de inicio', h('input', { id: 'inicio', type: 'date', value: a.fechaInicio, onchange: e => e.target.value && cambiar(() => { a.fechaInicio = e.target.value; }) })),
      h('fieldset', {}, h('legend', {}, 'Días de entrenamiento en gimnasio'),
        casillas(P.DIAS.map((n, i) => [i, n]), a.diasGym, (v, si) => { a.diasGym = alternar(a.diasGym, v, si); })),
      h('fieldset', {}, h('legend', {}, 'Días de cancha habituales'),
        casillas(P.DIAS.map((n, i) => [i, n]), a.diasCancha || [], (v, si) => { a.diasCancha = alternar(a.diasCancha || [], v, si); })),
      campo('partido', 'Día de partido habitual', partido),
      campo('minutos', 'Tiempo máximo por sesión', duracion),
      h('p', { class: 'nota' }, 'Cada semana se puede ajustar desde Programa.')),
    h('section', { class: 'tarjeta' }, h('h2', {}, 'Sonido y apariencia'),
      h('label', { class: 'opcion ancha' }, h('input', { type: 'checkbox', checked: a.sonido, onchange: e => cambiar(() => { a.sonido = e.target.checked; }) }), h('span', {}, 'Sonido al terminar el descanso')),
      h('button', { class: 'sec', type: 'button', onclick: () => { prepararAudio(); sonar(); vibrar(); } }, 'Probar aviso'),
      h('div', { class: 'fila' }, ['claro', 'oscuro'].map(t => h('button', { type: 'button', class: a.tema === t ? 'pri' : 'sec', 'aria-pressed': String(a.tema === t), onclick: () => cambiar(() => { a.tema = t; }) }, `Tema ${t}`)))),
    h('section', { class: 'tarjeta' }, h('h2', {}, 'Respaldo'),
      h('p', {}, 'Tus datos viven solo en este teléfono. Exporta un respaldo cada cierto tiempo.'),
      h('button', { class: 'pri', type: 'button', onclick: () => exportar() }, 'Exportar respaldo'),
      h('label', { class: 'boton sec' }, 'Importar respaldo',
        h('input', { type: 'file', accept: '.json,application/json', class: 'oculto', id: 'importar', onchange: e => importar(estado, e.target) })))
  ];
}

function seccionArqueros(estado) {
  const r = db.arqueros();
  const rotulo = (x, i) => x.nombre || `Arquero ${i + 1}`;
  const usar = id => { r.actual = id; db.guardarArqueros(r); location.hash = 'hoy'; location.reload(); };
  const selector = h('select', { id: 'arquero', 'aria-label': 'Arquero activo', onchange: e => usar(e.target.value) },
    r.lista.map((x, i) => h('option', { value: x.id }, rotulo(x, i))));
  selector.value = r.actual;
  return h('section', { class: 'tarjeta' }, h('h2', {}, 'Arqueros en este teléfono'), selector,
    h('p', { class: 'nota' }, 'Cada arquero tiene su propio perfil, calendario e historial.'),
    h('button', { class: 'sec', type: 'button', onclick: () => {
      const id = String(Date.now());
      r.lista.push({ id, nombre: '' });
      usar(id);
    } }, 'Agregar arquero'),
    r.lista.length > 1 && h('button', { class: 'enlace peligro', type: 'button', onclick: async () => {
      const i = r.lista.findIndex(x => x.id === r.actual);
      if (!await confirmar('Eliminar arquero', `Se borrarán para siempre los datos de ${rotulo(r.lista[i], i)}. Exporta un respaldo antes si los quieres conservar.`, 'Eliminar')) return;
      const id = r.actual;
      r.lista.splice(i, 1);
      db.borrarBase(id);
      await borrarVideos(id);
      usar(r.lista[0].id);
    } }, 'Eliminar este arquero'));
}

export async function crearRespaldo() {
  const datos = {};
  for (const n of Object.keys(db.ALMACENES)) datos[n] = await db.todos(n);
  return { app: 'arquero-gym', version: 1, exportado: new Date().toISOString(), datos };
}

async function exportar() {
  const nombre = `arquero-gym-${P.hoy()}.json`;
  const texto = JSON.stringify(await crearRespaldo(), null, 1);
  const archivo = new File([texto], nombre, { type: 'application/json' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [archivo] })) {
    try { await navigator.share({ files: [archivo], title: nombre }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(archivo);
  h('a', { href: url, download: nombre }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  aviso('Respaldo descargado.');
}

// Comprueba la forma del archivo antes de tocar los datos guardados.
export function validarRespaldo(r) {
  if (r?.app !== 'arquero-gym' || r.version !== 1 || !r.datos) return false;
  const d = r.datos;
  const lista = (v, ok) => Array.isArray(v) && v.every(x => x && typeof x === 'object' && ok(x));
  const texto = v => typeof v === 'string';
  return lista(d.kv, x => x.k === 'ajustes' ? texto(x.v?.fechaInicio) && Array.isArray(x.v.diasGym) && Array.isArray(x.v.perfil?.lesiones) : /^comida-\d{4}-\d{2}-\d{2}$/.test(x.k) ? typeof x.v?.agua === 'number' && Array.isArray(x.v.hechos) : /^diario-\d{4}-\d{2}-\d{2}$/.test(x.k) ? typeof x.v?.texto === 'string' : x.k === 'perfil-comida' ? ['alergias', 'fuera', 'propios', 'pesos'].every(c => Array.isArray(x.v?.[c])) : x.k === 'activa' && (x.v === null || Array.isArray(x.v.pasos)))
    && lista(d.semanas, x => texto(x.lunes) && Array.isArray(x.gym) && Array.isArray(x.cancha))
    && lista(d.sesiones, x => texto(x.id) && texto(x.fecha) && texto(x.lunes) && lista(x.ejercicios, e => Array.isArray(e.hechas)))
    && lista(d.saltos, x => typeof x.id === 'number' && texto(x.fecha) && typeof (x.valor ?? x.cm) === 'number');
}

async function importar(estado, entrada) {
  const archivo = entrada.files[0];
  entrada.value = '';
  if (!archivo) return;
  let r;
  try { r = JSON.parse(await archivo.text()); } catch (e) { r = null; }
  if (!validarRespaldo(r)) return aviso('Ese archivo no es un respaldo válido de Arquero Gym.');
  if (!await confirmar('Importar respaldo', `Reemplazará los datos actuales por ${r.datos.sesiones.length} sesiones y ${r.datos.saltos.length} mediciones.`, 'Reemplazar')) return;
  await db.reemplazarTodo(r.datos);
  await estado.cargar();
  const r2 = db.arqueros();
  const actual = r2.lista.find(x => x.id === r2.actual);
  if (actual) { actual.nombre = estado.ajustes.perfil.nombre || ''; db.guardarArqueros(r2); }
  estado.pintar();
  aviso('Respaldo importado.');
}
