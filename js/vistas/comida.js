import * as db from '../db.js';
import * as P from '../plan.js';
import { h } from '../ui.js';

let tipoElegido = null;

export function tipoDeHoy(estado) {
  const f = P.hoy(), lunes = P.lunesDe(f);
  const d = P.planSemana(estado, lunes).dias[P.diaSemana(f)];
  if (d.partido) return 'partido';
  if (P.distancias(estado, f).hasta === 1) return 'vispera';
  if (d.cancha) return 'cancha';
  return d.sesion || d.hechas.length ? 'gimnasio' : 'descanso';
}

export function comidaVista(estado) {
  const n = estado.nutricion;
  const hoy = P.hoy(), clave = 'comida-' + hoy;
  const marca = estado.comida[clave] || { agua: 0, hechos: [] };
  const guardar = async () => {
    estado.comida[clave] = marca;
    await db.guardar('kv', { k: clave, v: marca });
    estado.pintar();
  };
  const real = tipoDeHoy(estado);
  const tipo = tipoElegido || real;
  const dia = n.dias[tipo];
  const selector = h('select', { id: 'tipo-dia', 'aria-label': 'Tipo de día', onchange: e => { tipoElegido = e.target.value; estado.pintar(); } },
    Object.entries(n.dias).map(([k, d]) => h('option', { value: k }, d.nombre + (k === real ? ' (hoy)' : ''))));
  selector.value = tipo;

  return [
    h('header', { class: 'cabecera' }, h('h1', {}, 'Comida'), h('p', {}, 'Según tu día')),
    selector,
    h('section', { class: 'tarjeta' }, h('h2', {}, dia.nombre), h('ul', {}, dia.consejos.map(c => h('li', {}, c))),
      h('h3', {}, 'Ideas'), h('ul', {}, dia.ejemplos.map(c => h('li', {}, c)))),
    h('section', { class: 'tarjeta' }, h('h2', {}, 'Agua de hoy'),
      h('p', { class: 'vasos' }, `${marca.agua} ${marca.agua === 1 ? 'vaso' : 'vasos'}`),
      h('div', { class: 'fila' },
        h('button', { class: 'sec', type: 'button', disabled: !marca.agua, onclick: () => { marca.agua--; guardar(); } }, '− Quitar'),
        h('button', { class: 'pri', type: 'button', onclick: () => { marca.agua++; guardar(); } }, '+ Un vaso')),
      h('p', { class: 'nota' }, 'Bebe según la sed, el calor y el esfuerzo. La orina muy oscura indica que falta agua.')),
    h('section', { class: 'tarjeta' }, h('h2', {}, 'Mis hábitos de hoy'),
      n.diario.map(t => h('label', { class: 'opcion ancha' },
        h('input', { type: 'checkbox', checked: marca.hechos.includes(t), onchange: e => {
          marca.hechos = e.target.checked ? [...marca.hechos, t] : marca.hechos.filter(x => x !== t);
          guardar();
        } }), h('span', {}, t)))),
    h('section', { class: 'tarjeta' }, h('h2', {}, 'El plato del arquero'),
      n.plato.map(x => [h('h3', {}, x.titulo), h('p', {}, x.texto)])),
    h('p', { class: 'nota' }, n.aviso)
  ];
}
