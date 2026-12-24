import * as P from '../plan.js';
import { h, dialogo, aviso } from '../ui.js';
import { empezar } from './hoy.js';

let cicloVisto = null;

export function programaVista(estado) {
  const actual = P.infoSemana(estado, P.lunesDe(P.hoy()));
  cicloVisto ??= Math.max(1, actual.ciclo);
  const inicio = P.lunesDe(estado.ajustes.fechaInicio);
  const mover = d => () => { cicloVisto = Math.max(1, cicloVisto + d); estado.pintar(); };

  // Las semanas que vienen se muestran como si las anteriores se hubieran cumplido.
  const supuestas = [];
  const semanas = estado.prog.semanas.map((s, i) => {
    const lunes = P.sumar(inicio, ((cicloVisto - 1) * 8 + i) * 7);
    const plan = P.planSemana(estado, lunes, supuestas);
    if (lunes >= actual.lunes) for (const d of plan.dias) if (['A', 'B', 'C'].includes(d.sesion)) supuestas.push({ lunes, sesion: d.sesion });
    const hechas = new Set(estado.sesiones.filter(x => x.lunes === lunes && ['A', 'B', 'C'].includes(x.sesion) && P.cuenta(x)).map(x => x.sesion)).size;
    return h('details', { class: 'tarjeta', open: lunes === actual.lunes },
      h('summary', {},
        h('strong', {}, `Semana ${s.n}${s.descarga ? ' · Descarga' : ''}`),
        h('span', {}, `${P.corta(lunes)} – ${P.corta(P.sumar(lunes, 6))} · ${hechas}/3 ✔${lunes === actual.lunes ? ' · actual' : ''}`)),
      h('p', {}, `${s.objetivo}${plan.cfg.pretemporada ? ' · Pretemporada' : ''}${plan.cfg.porDefecto ? ' · Sin programar' : ''}`),
      h('ul', { class: 'dias' }, plan.dias.map(d => fila(estado, d, lunes))),
      plan.pendientes.length > 0 && lunes >= actual.lunes && h('p', { class: 'nota' },
        `Quedan fuera esta semana: ${plan.pendientes.join(' y ')}. Tendrán prioridad la próxima. Para hacer las tres, añade un día de gimnasio lejos del partido.`),
      h('button', { class: 'sec', type: 'button', onclick: () => editar(estado, lunes) }, 'Programar semana'));
  });

  return [
    h('header', { class: 'cabecera' }, h('h1', {}, 'Programa')),
    h('div', { class: 'fila ciclo' },
      h('button', { class: 'sec', type: 'button', disabled: cicloVisto === 1, onclick: mover(-1), 'aria-label': 'Ciclo anterior' }, '‹'),
      h('strong', {}, `Ciclo ${cicloVisto}`),
      h('button', { class: 'sec', type: 'button', onclick: mover(1), 'aria-label': 'Ciclo siguiente' }, '›')),
    ...semanas
  ];
}

function fila(estado, d, lunes) {
  const marcas = [d.partido && 'Partido', d.cancha && 'Cancha'].filter(Boolean);
  const claves = d.hechas.length ? d.hechas.map(x => x.sesion) : d.sesion ? [d.sesion] : [];
  return h('li', { class: d.fecha === P.hoy() ? 'hoy' : '' },
    h('span', { class: 'dia' }, `${d.nombre} ${P.fecha(d.fecha).getDate()}`),
    h('span', { class: 'marcas' }, marcas.map(m => h('span', { class: 'marca ' + m.toLowerCase() }, m)),
      claves.map(k => {
        const propias = d.hechas.filter(x => x.sesion === k);
        const lista = propias.some(P.cuenta);
        return h('button', { class: 'marca gym' + (lista ? ' ok' : ''), type: 'button', onclick: () => ver(estado, k, lunes, d) },
          `${lista ? '✔ ' : propias.length ? '◐ ' : ''}Gym ${k}`);
      }),
      !marcas.length && !claves.length && h('span', { class: 'nota' }, 'Libre')));
}

function ver(estado, clave, lunes, d) {
  const registro = d.hechas.find(x => x.sesion === clave);
  const pasos = registro ? registro.ejercicios : P.construirSesion(estado, clave, lunes, d.fecha);
  dialogo(`Sesión ${clave} · ${estado.prog.sesiones[clave].nombre}`,
    h('ol', { class: 'lista-pasos' }, pasos.map(p => h('li', {},
      `${estado.prog.ejercicios[p.id]?.nombre || p.id} · ${registro ? `${p.hechas.length} series` : `${p.series} × ${p.reps} ${p.unidad === 'reps' ? '' : p.unidad}`}`))),
    registro || lunes !== P.lunesDe(P.hoy()) ? [] : [{ texto: 'Empezar ahora', clase: 'pri', accion: () => empezar(estado, clave, lunes) }]);
}

function editar(estado, lunes) {
  const cfg = P.config(estado, lunes);
  const marcar = (nombre, valor, activo, texto, tipo = 'checkbox') => h('label', { class: 'opcion' },
    h('input', { type: tipo, name: nombre, value: String(valor), checked: activo }), h('span', {}, texto));
  const form = h('form', {},
    h('fieldset', {}, h('legend', {}, 'Días de gimnasio'), P.DIAS.map((n, i) => marcar('gym', i, cfg.gym.includes(i), n))),
    h('fieldset', {}, h('legend', {}, 'Días de cancha'), P.DIAS.map((n, i) => marcar('cancha', i, cfg.cancha.includes(i), n))),
    h('fieldset', {}, h('legend', {}, 'Día de partido'),
      P.DIAS.map((n, i) => marcar('partido', i, cfg.partido === i, n, 'radio')), marcar('partido', '', cfg.partido === null, 'Sin partido', 'radio')),
    marcar('pre', 1, cfg.pretemporada, 'Pretemporada (más intensidad)'));

  const copiar = () => {
    const ant = estado.semanas[P.sumar(lunes, -7)];
    if (!ant) return aviso('La semana anterior no está programada.');
    return estado.guardarSemana({ ...ant, lunes }).then(estado.pintar);
  };
  const guardar = async () => {
    const d = new FormData(form);
    const p = d.get('partido');
    await estado.guardarSemana({
      lunes, gym: d.getAll('gym').map(Number), cancha: d.getAll('cancha').map(Number),
      partido: p ? Number(p) : null, pretemporada: d.has('pre')
    });
    estado.pintar();
  };
  dialogo(`Semana del ${P.corta(lunes)}`, form, [
    { texto: 'Copiar anterior', accion: copiar },
    { texto: 'Guardar', clase: 'pri', accion: guardar }
  ]);
}
