import { h, animacion, dialogo, rutas } from '../ui.js';
import { bloqueVideo } from '../video.js';

let texto = '', grupo = 'Todos';
const limpiar = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function ejerciciosVista(estado) {
  const todos = Object.values(estado.prog.ejercicios).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const grupos = ['Todos', ...new Set(todos.map(e => e.grupo))];
  const lista = h('ul', { class: 'biblioteca' });
  const filtrar = () => {
    const q = limpiar(texto);
    const r = todos.filter(e => (grupo === 'Todos' || e.grupo === grupo) && limpiar(e.nombre).includes(q));
    lista.replaceChildren(...r.map(e => h('li', {}, h('button', { type: 'button', onclick: () => ficha(estado, e) },
      h('img', { src: rutas(e)[0], alt: '', loading: 'lazy' }),
      h('span', {}, h('strong', {}, e.nombre), h('small', {}, e.grupo))))),
      ...(r.length ? [] : [h('li', { class: 'nota' }, 'No hay ejercicios con ese filtro.')]));
  };
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Grupo muscular' }, grupos.map(g => h('button', {
    type: 'button', class: g === grupo ? 'activo' : '', 'aria-pressed': String(g === grupo), onclick: ev => {
      grupo = g;
      for (const b of chips.children) {
        b.classList.toggle('activo', b === ev.currentTarget);
        b.setAttribute('aria-pressed', String(b === ev.currentTarget));
      }
      filtrar();
    } }, g)));
  filtrar();
  return [
    h('header', { class: 'cabecera' }, h('h1', {}, 'Ejercicios')),
    h('input', { type: 'search', placeholder: 'Buscar ejercicio', 'aria-label': 'Buscar ejercicio', value: texto,
      oninput: e => { texto = e.target.value; filtrar(); } }),
    chips, lista
  ];
}

function ficha(estado, e) {
  const otra = estado.prog.ejercicios[e.alternativa];
  let cerrar;
  cerrar = dialogo(e.nombre, [
    animacion(e),
    bloqueVideo(Object.keys(estado.prog.ejercicios).find(k => estado.prog.ejercicios[k] === e)),
    h('p', { class: 'etiqueta' }, e.grupo),
    h('h3', {}, 'Claves técnicas'), h('ul', {}, e.claves.map(c => h('li', {}, c))),
    h('p', {}, h('strong', {}, 'Error común: '), e.error),
    otra && h('button', { class: 'sec', type: 'button', onclick: () => { cerrar(); ficha(estado, otra); } }, `Alternativa: ${otra.nombre}`)
  ]);
}
