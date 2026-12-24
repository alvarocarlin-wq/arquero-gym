import * as db from '../db.js';
import * as P from '../plan.js';
import { h, aviso, confirmar, num } from '../ui.js';
import { abrirReporte } from '../reporte.js';
import { historialSesiones } from './historial.js';
import { seccionCancha } from '../cancha.js';

let elegido = null, testElegido = 'vertical';

export function progresoVista(estado) {
  const ids = Object.keys(estado.prog.ejercicios).filter(id => P.historial(estado, id).some(e => P.pesoMax(e) > 0));
  if (!ids.includes(elegido)) elegido = ids[0] || null;

  const selector = h('select', { 'aria-label': 'Ejercicio', onchange: e => { elegido = e.target.value; estado.pintar(); } },
    ids.map(id => h('option', { value: id }, estado.prog.ejercicios[id].nombre)));
  if (elegido) selector.value = elegido;
  const pesos = elegido ? P.historial(estado, elegido).filter(e => P.pesoMax(e) > 0).map(e => ({ fecha: e.fecha, v: P.pesoMax(e) })) : [];

  const tests = estado.prog.tests;
  const salto = estado.saltos.filter(s => (s.tipo || 'vertical') === 'vertical').pop();
  const test = tests.find(t => t.id === testElegido) || tests[0];
  const medidas = estado.saltos.filter(s => (s.tipo || 'vertical') === test.id).map(s => ({ ...s, v: s.valor ?? s.cm }));
  const selTest = h('select', { 'aria-label': 'Test', id: 'test', onchange: e => { testElegido = e.target.value; estado.pintar(); } },
    tests.map(t => h('option', { value: t.id }, t.nombre)));
  selTest.value = test.id;
  const valor = h('input', { type: 'number', min: test.min, max: test.max, step: 'any', inputmode: 'decimal', id: 'test-valor' });
  const lados = P.compararLados(estado.saltos);
  const dia = h('input', { type: 'date', value: P.hoy(), max: P.hoy(), id: 'test-fecha' });
  const form = h('form', { onsubmit: async e => {
    e.preventDefault();
    const v = Number(valor.value);
    if (!(v >= test.min && v <= test.max) || !dia.value) return aviso(`Escribe un valor entre ${test.min} y ${test.max} ${test.unidad} y su fecha.`);
    const r = { id: Date.now(), fecha: dia.value, tipo: test.id, valor: v };
    await db.guardar('saltos', r);
    estado.saltos.push(r);
    estado.saltos.sort((a, b) => a.fecha.localeCompare(b.fecha));
    estado.pintar();
  } },
    h('label', { for: 'test-valor' }, `Resultado (${test.unidad})`), valor,
    h('label', { for: 'test-fecha' }, 'Fecha'), dia,
    h('button', { class: 'pri', type: 'submit' }, 'Guardar resultado'));

  return [
    h('header', { class: 'cabecera' }, h('h1', {}, 'Progreso')),
    h('div', { class: 'cifras' },
      cifra(estado.sesiones.length, 'Sesiones'),
      cifra(racha(estado), 'Semanas seguidas'),
      cifra(num(estado.sesiones.reduce((n, s) => n + s.ejercicios.reduce((m, e) => m + e.hechas.length, 0), 0)), 'Series'),
      cifra(salto ? `${num(salto.valor ?? salto.cm)}` : '—', 'Salto (cm)')),
    h('button', { class: 'pri', type: 'button', onclick: () => abrirReporte(estado) }, 'Enviar reporte al entrenador'),
    antesYAhora(estado),
    logros(estado),
    seccionCancha(estado),
    h('section', { class: 'tarjeta' }, h('h2', {}, 'Peso por ejercicio (kg)'),
      ids.length ? [selector, grafico(pesos, 'kg'), tabla(pesos, 'kg')] : h('p', {}, 'Cuando guardes una sesión con pesos, aquí verás tu avance.')),
    historialSesiones(estado),
    h('section', { class: 'tarjeta' }, h('h2', {}, 'Tests físicos'), selTest,
      test.menorEsMejor && h('p', { class: 'nota' }, 'En este test, un número menor es mejor.'),
      medidas.length ? grafico(medidas, test.unidad) : h('p', {}, 'Aún no hay mediciones.'),
      h('details', {}, h('summary', {}, 'Cómo medirlo'), h('p', {}, test.como)),
      lados && h('p', { class: lados.lado ? 'indicacion' : 'nota' },
        `Salto lateral: izquierda ${num(lados.izq)} cm, derecha ${num(lados.der)} cm (diferencia ${lados.dif} %). ` +
        (lados.lado ? `La sesión C agrega una serie hacia la ${lados.lado}.` : 'Los dos lados van parejos.')),
      form,
      medidas.length > 0 && h('ul', { class: 'registros' }, [...medidas].reverse().map(s => h('li', {},
        h('span', {}, `${P.corta(s.fecha)} · ${num(s.v)} ${test.unidad}`),
        h('button', { class: 'enlace peligro', type: 'button', onclick: async () => {
          if (!await confirmar('Borrar medición', `¿Borrar ${num(s.v)} ${test.unidad} del ${P.corta(s.fecha)}?`, 'Borrar')) return;
          await db.borrar('saltos', s.id);
          estado.saltos = estado.saltos.filter(x => x.id !== s.id);
          estado.pintar();
        } }, 'Borrar')))))
  ];
}

// Semanas consecutivas con al menos 2 sesiones de gimnasio. La semana en curso no corta la racha.
function racha(estado) {
  const porSemana = {};
  for (const s of estado.sesiones) if (['A', 'B', 'C'].includes(s.sesion) && P.cuenta(s)) porSemana[s.lunes] = (porSemana[s.lunes] || 0) + 1;
  let lunes = P.lunesDe(P.hoy()), n = 0;
  if (!(porSemana[lunes] >= 2)) lunes = P.sumar(lunes, -7);
  while (porSemana[lunes] >= 2) { n++; lunes = P.sumar(lunes, -7); }
  return n;
}

const valorDe = s => s.valor ?? s.cm;

// La mejor racha y la mejor marca de salto: un logro ganado no se vuelve a bloquear.
function mejorRacha(estado) {
  const porSemana = {};
  for (const s of estado.sesiones) if (['A', 'B', 'C'].includes(s.sesion) && P.cuenta(s)) porSemana[s.lunes] = (porSemana[s.lunes] || 0) + 1;
  let mejor = 0, n = 0, anterior = null;
  for (const lunes of Object.keys(porSemana).filter(l => porSemana[l] >= 2).sort()) {
    n = anterior && P.sumar(anterior, 7) === lunes ? n + 1 : 1;
    anterior = lunes;
    mejor = Math.max(mejor, n);
  }
  return mejor;
}

function mejoraSalto(estado) {
  const v = estado.saltos.filter(s => (s.tipo || 'vertical') === 'vertical').map(valorDe);
  return v.length ? Math.max(...v) - v[0] : 0;
}

function cambios(estado) {
  return estado.prog.tests.map(t => {
    const m = estado.saltos.filter(s => (s.tipo || 'vertical') === t.id);
    if (!m.length) return null;
    const antes = valorDe(m[0]), ahora = valorDe(m[m.length - 1]);
    const dif = Math.round((ahora - antes) * 100) / 100;
    return { t, n: m.length, antes, ahora, dif, mejora: t.menorEsMejor ? -dif : dif };
  }).filter(Boolean);
}

function antesYAhora(estado) {
  const c = cambios(estado);
  return h('section', { class: 'tarjeta' }, h('h2', {}, 'Antes y ahora'),
    c.length ? h('ul', { class: 'registros' }, c.map(x => h('li', {},
      h('span', {}, x.t.nombre),
      x.n < 2 ? h('small', {}, `${num(x.ahora)} ${x.t.unidad} · repite el test`)
        : h('strong', { class: x.mejora > 0 ? 'mejora' : x.mejora < 0 ? 'baja' : '' },
          `${num(x.antes)} → ${num(x.ahora)} ${x.t.unidad} (${x.dif > 0 ? '+' : ''}${num(x.dif)})`))))
      : h('p', {}, 'Registra un test físico para comparar tu avance.'));
}

function logros(estado) {
  const n = estado.sesiones.filter(s => P.GIMNASIO.includes(s.sesion) && P.cuenta(s)).length;
  const r = mejorRacha(estado);
  const lista = [
    ['Primera sesión', n >= 1], ['10 sesiones', n >= 10], ['25 sesiones', n >= 25], ['50 sesiones', n >= 50],
    ['4 semanas seguidas', r >= 4], ['8 semanas seguidas', r >= 8], ['+3 cm de salto', mejoraSalto(estado) >= 3]
  ];
  const records = Object.entries(estado.prog.ejercicios)
    .map(([id, e]) => [e.nombre, Math.max(0, ...P.historial(estado, id).map(P.pesoMax))])
    .filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 5);
  return h('section', { class: 'tarjeta' }, h('h2', {}, 'Logros'),
    h('ul', { class: 'logros' }, lista.map(([t, ok]) => h('li', { class: ok ? 'ok' : '' }, `${ok ? '🏆' : '🔒'} ${t}`))),
    records.length > 0 && [h('h3', {}, 'Récords de peso'), h('ul', { class: 'registros' }, records.map(([t, v]) => h('li', {}, h('span', {}, t), h('strong', {}, `${num(v)} kg`))))]);
}

const cifra = (v, t) => h('div', {}, h('b', {}, String(v)), h('span', {}, t));

function tabla(datos, unidad) {
  return h('details', {}, h('summary', {}, 'Ver tabla'), h('table', {},
    h('thead', {}, h('tr', {}, h('th', {}, 'Fecha'), h('th', {}, unidad))),
    h('tbody', {}, [...datos].reverse().map(d => h('tr', {}, h('td', {}, P.corta(d.fecha)), h('td', {}, num(d.v)))))));
}

// Gráfico de línea de una sola serie, con detalle al tocar un punto.
export function grafico(datos, unidad) {
  const W = 340, H = 200, iz = 40, de = 16, ar = 22, ab = 28;
  const valores = datos.map(d => d.v);
  const paso = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100].find(p => (Math.max(...valores) - Math.min(...valores)) / p <= 3) || 100;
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
  for (let v = min; v <= max + paso / 2; v += paso) rejilla.push(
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
