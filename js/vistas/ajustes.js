import { borrarVideos } from '../video.js';
import { seccionCuerpo } from '../cuerpo.js';
import { perfilDe, anotarPerfil } from './comida.js';
import * as db from '../db.js';
import * as P from '../plan.js';
import { h, aviso, confirmar, sonar, vibrar, prepararAudio, plegable } from '../ui.js';

// Nombre visible del arquero activo.
function nombreArquero(estado) {
  const r = db.arqueros(), i = r.lista.findIndex(x => x.id === r.actual);
  return estado.ajustes.perfil.nombre || r.lista[i]?.nombre || `Arquero ${i + 1}`;
}

const enFecha = iso => P.fecha(iso).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' });

export function ultimoRespaldo(a) {
  if (!a.ultimoRespaldo) return 'Todavía no has exportado un respaldo.';
  const dias = Math.round((P.fecha(P.hoy()) - P.fecha(a.ultimoRespaldo)) / 864e5);
  return `Último respaldo: ${dias <= 0 ? 'hoy' : dias === 1 ? 'ayer' : `hace ${dias} días`}.`;
}

export function ajustesVista(estado) {
  const a = estado.ajustes, p = a.perfil;
  // Se actualiza solo lo que depende del cambio: redibujar todo borraba lo escrito y cerraba el teclado.
  const cambiar = async (fn, despues) => { fn(); await estado.guardarAjustes(); estado.aplicarTema(); despues?.(); };
  const campo = (id, texto, control) => [h('label', { for: id }, texto), control];
  const casillas = (opciones, marcada, alCambiar, despues) => opciones.map(([v, t]) => h('label', { class: 'opcion' },
    h('input', { type: 'checkbox', checked: marcada(v), onchange: e => cambiar(() => alCambiar(v, e.target.checked), despues) }), h('span', {}, t)));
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
  const notaEdad = h('p', { class: 'nota' });
  const ponerNota = () => { notaEdad.textContent = p.edad ? P.perfilEdad(estado.prog, p.edad).nota || '' : ''; notaEdad.hidden = !notaEdad.textContent; };
  ponerNota();
  const avisoLesion = h('p', { class: 'nota aviso-lesion', hidden: !p.lesiones.length }, 'La app quita o cambia ejercicios, pero no reemplaza la evaluación de un médico o kinesiólogo.');

  // La sección de peso se redibuja sola, conservando lo que aún no se ha guardado.
  let cuerpo;
  const armarCuerpo = () => {
    const nuevo = seccionCuerpo(estado, perfilDe(estado), async v => { await anotarPerfil(estado, v); redibujarCuerpo(); });
    nuevo.addEventListener('input', e => { e.target.dataset.escrito = '1'; });
    return nuevo;
  };
  const redibujarCuerpo = () => {
    const nuevo = armarCuerpo();
    for (const viejo of cuerpo.querySelectorAll('[data-escrito][id]')) {
      const igual = nuevo.querySelector('#' + viejo.id);
      if (igual) { igual.value = viejo.value; igual.dataset.escrito = '1'; }
    }
    cuerpo.replaceWith(nuevo);
    cuerpo = nuevo;
  };
  cuerpo = armarCuerpo();

  const temas = ['claro', 'oscuro'].map(t => h('button', { type: 'button', onclick: () => cambiar(() => { a.tema = t; }, ponerTema) }, `Tema ${t}`));
  const ponerTema = () => temas.forEach((b, i) => {
    const activo = a.tema === ['claro', 'oscuro'][i];
    b.className = activo ? 'pri' : 'sec';
    b.setAttribute('aria-pressed', String(activo));
  });
  ponerTema();

  const respaldo = h('p', {});
  const atrasado = () => a.ultimoRespaldo ? P.fecha(P.hoy()) - P.fecha(a.ultimoRespaldo) > 30 * 864e5 : estado.sesiones.length >= 3;
  const ponerRespaldo = () => {
    respaldo.textContent = ultimoRespaldo(a);
    respaldo.className = atrasado() ? 'nota atencion' : 'nota';
  };
  ponerRespaldo();

  return [
    h('header', { class: 'cabecera' }, h('h1', {}, 'Ajustes')),
    seccionArqueros(estado),
    seccion('perfil', 'Perfil del arquero', [
      campo('nombre', 'Nombre (opcional)', h('input', { id: 'nombre', type: 'text', value: p.nombre, maxlength: 40, onchange: e => cambiar(() => {
        p.nombre = e.target.value.trim();
        const r = db.arqueros();
        r.lista.find(x => x.id === r.actual).nombre = p.nombre;
        db.guardarArqueros(r);
      }, () => {
        const opcion = document.querySelector('#arquero')?.selectedOptions[0];
        if (opcion) opcion.textContent = nombreArquero(estado);
      }) })),
      campo('correo-propio', 'Mi correo (para mis reportes)', h('input', { id: 'correo-propio', type: 'email', value: p.correoPropio || '', onchange: e => cambiar(() => { p.correoPropio = e.target.value.trim(); }) })),
      campo('correo', 'Correo del entrenador (para reportes)', h('input', { id: 'correo', type: 'email', value: p.correo || '', onchange: e => cambiar(() => { p.correo = e.target.value.trim(); }) })),
      campo('edad', 'Edad', h('input', { id: 'edad', type: 'number', min: 8, max: 99, inputmode: 'numeric', value: p.edad ?? '',
        onchange: e => {
          const v = Number(e.target.value);
          if (!(v >= 8 && v <= 99)) return aviso('Escribe una edad entre 8 y 99.');
          const eraAdulto = p.edad >= 18;
          cambiar(() => { p.edad = v; }, () => { ponerNota(); if (eraAdulto !== v >= 18) redibujarCuerpo(); });
        } })),
      campo('nivel', 'Nivel', nivel),
      notaEdad,
      h('fieldset', {}, h('legend', {}, 'Lesiones o molestias'),
        casillas(Object.entries(estado.prog.lesiones).map(([k, l]) => [k, l.nombre]), v => p.lesiones.includes(v),
          (v, si) => { p.lesiones = alternar(p.lesiones, v, si); }, () => { avisoLesion.hidden = !p.lesiones.length; })),
      avisoLesion], true),
    cuerpo,
    seccion('programa', 'Programa', [
      campo('inicio', 'Fecha de inicio', h('input', { id: 'inicio', type: 'date', value: a.fechaInicio, onchange: e => e.target.value && cambiar(() => { a.fechaInicio = e.target.value; }) })),
      h('fieldset', {}, h('legend', {}, 'Días de entrenamiento en gimnasio'),
        casillas(P.DIAS.map((n, i) => [i, n]), v => a.diasGym.includes(v), (v, si) => { a.diasGym = alternar(a.diasGym, v, si); })),
      h('fieldset', {}, h('legend', {}, 'Días de cancha habituales'),
        casillas(P.DIAS.map((n, i) => [i, n]), v => !!a.diasCancha?.includes(v), (v, si) => { a.diasCancha = alternar(a.diasCancha || [], v, si); })),
      campo('partido', 'Día de partido habitual', partido),
      campo('minutos', 'Tiempo máximo por sesión', duracion),
      h('p', { class: 'nota' }, 'Cada semana se puede ajustar desde Programa.')]),
    seccion('sonido', 'Sonido y apariencia', [
      h('label', { class: 'opcion ancha' }, h('input', { type: 'checkbox', checked: a.sonido, onchange: e => cambiar(() => { a.sonido = e.target.checked; }) }), h('span', {}, 'Sonido al terminar el descanso')),
      h('button', { class: 'sec', type: 'button', onclick: () => { prepararAudio(); sonar(); vibrar(); } }, 'Probar aviso'),
      h('div', { class: 'fila' }, temas)]),
    // Si el respaldo está atrasado, la sección aparece abierta.
    seccion('respaldo', 'Respaldo', [
      h('p', {}, 'Tus datos viven solo en este teléfono. Exporta un respaldo cada cierto tiempo.'),
      respaldo,
      h('button', { class: 'pri', type: 'button', onclick: async () => { await exportar(estado); ponerRespaldo(); } }, 'Exportar respaldo'),
      h('label', { class: 'boton sec' }, 'Importar respaldo',
        h('input', { type: 'file', accept: '.json,application/json', class: 'oculto', id: 'importar', onchange: e => importar(estado, e.target) }))], atrasado())
  ];
}

const seccion = (clave, titulo, contenido, abierto = false) => plegable('ajustes-' + clave, h('h2', {}, titulo), contenido, { abierto });

function seccionArqueros(estado) {
  const r = db.arqueros();
  const rotulo = (x, i) => x.nombre || `Arquero ${i + 1}`;
  const usar = id => { r.actual = id; db.guardarArqueros(r); location.hash = 'hoy'; location.reload(); };
  const selector = h('select', { id: 'arquero', 'aria-label': 'Arquero activo', onchange: e => usar(e.target.value) },
    r.lista.map((x, i) => h('option', { value: x.id }, rotulo(x, i))));
  selector.value = r.actual;
  return seccion('arqueros', 'Arqueros en este teléfono', [selector,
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
    } }, 'Eliminar este arquero')]);
}

export async function crearRespaldo() {
  const datos = {};
  for (const n of Object.keys(db.ALMACENES)) datos[n] = await db.todos(n);
  return { app: 'arquero-gym', version: 1, exportado: new Date().toISOString(), datos };
}

export function nombreRespaldo(arquero, fecha) {
  const limpio = arquero.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `arquero-gym-${limpio || 'arquero'}-${fecha}.json`;
}

async function exportar(estado) {
  const nombre = nombreRespaldo(nombreArquero(estado), P.hoy());
  const texto = JSON.stringify(await crearRespaldo(), null, 1);
  const archivo = new File([texto], nombre, { type: 'application/json' });
  const anotar = () => { estado.ajustes.ultimoRespaldo = P.hoy(); return estado.guardarAjustes(); };
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [archivo] })) {
    try { await navigator.share({ files: [archivo], title: nombre }); return await anotar(); }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(archivo);
  h('a', { href: url, download: nombre }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  await anotar();
  aviso('Respaldo descargado.');
}

// Dice de quién es el archivo antes de reemplazar nada.
export function textoImportar(r, actual, arqueroActual) {
  const suyo = r.datos.kv.find(x => x.k === 'ajustes')?.v.perfil.nombre;
  const fecha = Date.parse(r.exportado) ? enFecha(P.iso(new Date(r.exportado))) : null;
  return `${suyo && actual && suyo !== actual ? 'Ojo: es de otro arquero. ' : ''}Respaldo de ${suyo || 'un arquero sin nombre'}${fecha ? `, exportado el ${fecha}` : ''}. ` +
    `Reemplazará los datos de ${arqueroActual} por ${r.datos.sesiones.length} sesiones y ${r.datos.saltos.length} mediciones.`;
}

// Comprueba la forma del archivo antes de tocar los datos guardados.
export function validarRespaldo(r) {
  if (r?.app !== 'arquero-gym' || r.version !== 1 || !r.datos) return false;
  const d = r.datos;
  const lista = (v, ok) => Array.isArray(v) && v.every(x => x && typeof x === 'object' && ok(x));
  const texto = v => typeof v === 'string';
  return lista(d.kv, x => x.k === 'ajustes' ? texto(x.v?.fechaInicio) && Array.isArray(x.v.diasGym) && Array.isArray(x.v.perfil?.lesiones) : /^comida-\d{4}-\d{2}-\d{2}$/.test(x.k) ? typeof x.v?.agua === 'number' && Array.isArray(x.v.hechos) : /^diario-\d{4}-\d{2}-\d{2}$/.test(x.k) ? typeof x.v?.texto === 'string' : /^cancha-\d+$/.test(x.k) ? texto(x.v?.fecha) && typeof x.v.minutos === 'number' && typeof x.v.esfuerzo === 'number' && Array.isArray(x.v.dolor) : x.k === 'compras' ? texto(x.v?.lunes) && Array.isArray(x.v.marcados) : x.k === 'perfil-comida' ? ['alergias', 'fuera', 'propios', 'pesos'].every(c => Array.isArray(x.v?.[c])) : x.k === 'activa' && (x.v === null || Array.isArray(x.v.pasos)))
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
  if (!await confirmar('Importar respaldo', textoImportar(r, estado.ajustes.perfil.nombre, nombreArquero(estado)), 'Reemplazar')) return;
  await db.reemplazarTodo(r.datos);
  await estado.cargar();
  // El archivo importado es, él mismo, el respaldo más reciente.
  if (Date.parse(r.exportado)) { estado.ajustes.ultimoRespaldo = P.iso(new Date(r.exportado)); await estado.guardarAjustes(); }
  const r2 = db.arqueros();
  const actual = r2.lista.find(x => x.id === r2.actual);
  if (actual) { actual.nombre = estado.ajustes.perfil.nombre || ''; db.guardarArqueros(r2); }
  estado.pintar();
  aviso('Respaldo importado.');
}
