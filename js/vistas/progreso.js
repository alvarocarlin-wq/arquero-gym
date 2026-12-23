import * as db from '../db.js';
import * as P from '../plan.js';
import { h, aviso, confirmar, num } from '../ui.js';

let elegido = null;

export function progresoVista(estado) {
  const ids = Object.keys(estado.prog.ejercicios).filter(id => P.historial(estado, id).some(e => P.pesoMax(e) > 0));
  if (!ids.includes(elegido)) elegido = ids[0] || null;

  const selector = h('select', { 'aria-label': 'Ejercicio', onchange: e => { elegido = e.target.value; estado.pintar(); } },
    ids.map(id => h('option', { value: id }, estado.prog.ejercicios[id].nombre)));
  if (elegido) selector.value = elegido;
  const pesos = elegido ? P.historial(estado, elegido).filter(e => P.pesoMax(e) > 0).map(e => ({ fecha: e.fecha, v: P.pesoMax(e) })) : [];

  const cm = h('input', { type: 'number', min: 5, max: 150, step: 'any', inputmode: 'decimal', id: 'salto-cm' });
  const dia = h('input', { type: 'date', value: P.hoy(), max: P.hoy(), id: 'salto-fecha' });
  const form = h('form', { onsubmit: async e => {
    e.preventDefault();
    const v = Number(cm.value);
    if (!(v >= 5 && v <= 150) || !dia.value) return aviso('Escribe un salto entre 5 y 150 cm y su fecha.');
    const r = { id: Date.now(), fecha: dia.value, cm: v };
    await db.guardar('saltos', r);
    estado.saltos.push(r);
    estado.saltos.sort((a, b) => a.fecha.localeCompare(b.fecha));
    estado.pintar();
  } },
    h('label', { for: 'salto-cm' }, 'Salto (cm)'), cm,
    h('label', { for: 'salto-fecha' }, 'Fecha'), dia,
    h('button', { class: 'pri', type: 'submit' }, 'Guardar salto'));

  return [
    h('header', { class: 'cabecera' }, h('h1', {}, 'Progreso')),
    h('p', { class: 'sub' }, `${estado.sesiones.length} sesiones guardadas`),
    h('section', { class: 'tarjeta' }, h('h2', {}, 'Peso por ejercicio (kg)'),
      ids.length ? [selector, grafico(pesos, 'kg'), tabla(pesos, 'kg')] : h('p', {}, 'Cuando guardes una sesión con pesos, aquí verás tu avance.')),
    h('section', { class: 'tarjeta' }, h('h2', {}, 'Salto vertical (cm)'),
      estado.saltos.length ? [grafico(estado.saltos.map(s => ({ fecha: s.fecha, v: s.cm })), 'cm')] : h('p', {}, 'Aún no hay mediciones.'),
      h('details', {}, h('summary', {}, 'Cómo medirlo'), h('p', {}, 'De pie junto a una pared, marca hasta dónde llegas con el brazo estirado. Salta y vuelve a marcar. La diferencia en centímetros es tu salto. Usa el mejor de 3 intentos.')),
      form,
      estado.saltos.length > 0 && h('ul', { class: 'registros' }, [...estado.saltos].reverse().map(s => h('li', {},
        h('span', {}, `${P.corta(s.fecha)} · ${num(s.cm)} cm`),
        h('button', { class: 'enlace peligro', type: 'button', onclick: async () => {
          if (!await confirmar('Borrar medición', `¿Borrar ${num(s.cm)} cm del ${P.corta(s.fecha)}?`, 'Borrar')) return;
          await db.borrar('saltos', s.id);
          estado.saltos = estado.saltos.filter(x => x.id !== s.id);
          estado.pintar();
        } }, 'Borrar')))))
  ];
}

function tabla(datos, unidad) {
  return h('details', {}, h('summary', {}, 'Ver tabla'), h('table', {},
    h('thead', {}, h('tr', {}, h('th', {}, 'Fecha'), h('th', {}, unidad))),
    h('tbody', {}, [...datos].reverse().map(d => h('tr', {}, h('td', {}, P.corta(d.fecha)), h('td', {}, num(d.v)))))));
}

// Gráfico de línea de una sola serie, con detalle al tocar un punto.
function grafico(datos, unidad) {
  const W = 340, H = 200, iz = 40, de = 16, ar = 22, ab = 28;
  const valores = datos.map(d => d.v);
  const paso = [1, 2, 5, 10, 20, 50, 100].find(p => (Math.max(...valores) - Math.min(...valores)) / p <= 3) || 100;
  const min = Math.max(0, Math.floor(Math.min(...valores) / paso) * paso - paso);
  const max = Math.ceil(Math.max(...valores) / paso) * paso + paso;
  const x = i => datos.length === 1 ? (iz + W - de) / 2 : iz + i * (W - iz - de) / (datos.length - 1);
  const y = v => ar + (max - v) * (H - ar - ab) / (max - min);
  const lectura = h('p', { class: 'lectura', 'aria-live': 'polite' });
  const puntos = [];
  const marcar = i => {
    lectura.textContent = `${P.corta(datos[i].fecha)}: ${num(datos[i].v)} ${unidad}`;
    puntos.forEach((c, j) => c.setAttribute('r', j === i ? 6.5 : 4));
  };
  const rejilla = [];
  for (let v = min; v <= max; v += paso) rejilla.push(
    h('line', { x1: iz, x2: W - de, y1: y(v), y2: y(v), class: 'guia' }),
    h('text', { x: iz - 6, y: y(v) + 4, 'text-anchor': 'end' }, num(v)));
  datos.forEach((d, i) => puntos.push(h('circle', { cx: x(i), cy: y(d.v), r: 4, class: 'punto' })));
  const ult = datos.length - 1;
  const svg = h('svg', { viewBox: `0 0 ${W} ${H}`, class: 'grafico', role: 'img',
    'aria-label': `De ${num(datos[0].v)} a ${num(datos[ult].v)} ${unidad} en ${datos.length} registros` },
    rejilla,
    h('polyline', { points: datos.map((d, i) => `${x(i)},${y(d.v)}`).join(' '), class: 'serie' }),
    puntos,
    h('text', { x: x(ult), y: y(datos[ult].v) - 10, 'text-anchor': datos.length === 1 ? 'middle' : 'end', class: 'valor' }, `${num(datos[ult].v)} ${unidad}`),
    h('text', { x: x(0), y: H - 8, 'text-anchor': datos.length === 1 ? 'middle' : 'start' }, P.corta(datos[0].fecha)),
    datos.length > 1 && h('text', { x: x(ult), y: H - 8, 'text-anchor': 'end' }, P.corta(datos[ult].fecha)));
  const cercano = e => {
    const r = svg.getBoundingClientRect();
    const px = (e.clientX - r.left) * W / r.width;
    marcar(datos.reduce((m, _, i) => Math.abs(x(i) - px) < Math.abs(x(m) - px) ? i : m, 0));
  };
  svg.addEventListener('pointerdown', cercano);
  svg.addEventListener('pointermove', cercano);
  marcar(ult);
  return h('div', {}, svg, lectura);
}
