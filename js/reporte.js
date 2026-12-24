// Reporte en texto para enviar por correo o mensajería. No usa servidor.
import * as P from './plan.js';
import { describir } from './cancha.js';
import { h, dialogo, aviso, num } from './ui.js';

export function textoReporte(estado, dias) {
  const { prog, ajustes: { perfil } } = estado;
  const hasta = P.hoy(), desde = P.sumar(hasta, 1 - dias);
  const sesiones = estado.sesiones.filter(s => s.fecha >= desde && s.fecha <= hasta).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.inicio - b.inicio);
  const lineas = [
    `REPORTE ARQUERO GYM${perfil.nombre ? ' - ' + perfil.nombre : ''}`,
    `Del ${P.corta(desde)} al ${P.corta(hasta)}`,
    `Edad: ${perfil.edad ?? 'sin indicar'} · Nivel: ${perfil.nivel}`,
    `Lesiones o molestias: ${perfil.lesiones.map(l => prog.lesiones[l]?.nombre || l).join(', ') || 'ninguna'}`,
    ...(estado.ajustes.golpe ? [`GOLPE EN LA CABEZA el ${P.corta(estado.ajustes.golpe)}: falta la autorización médica para volver`] : []),
    '', `SESIONES (${sesiones.length})`
  ];
  for (const s of sesiones) {
    const notas = [P.enCasa(s.lugar) && (s.lugar === 'mochila' ? 'en casa con mochila' : 'en casa'), !s.completa && 'incompleta', s.aligerada && 'aligerada', s.bienestar?.dolor && ['DOLOR ARTICULAR', ...(s.bienestar.zonas || []).map(z => prog.lesiones[z]?.nombre || 'otra zona')].join(' · '),
      s.bienestar?.sueno === 2 && 'durmió mal', s.bienestar?.cansancio === 2 && 'muy cansado', s.bienestar?.musculos === 2 && 'mucho dolor muscular'].filter(Boolean);
    const duros = s.ejercicios.filter(e => e.sensacion === 'duro').map(e => prog.ejercicios[e.id]?.nombre || e.id);
    lineas.push(`- ${P.corta(s.fecha)}: ${prog.sesiones[s.sesion]?.nombre || s.sesion}${notas.length ? ' (' + notas.join(', ') + ')' : ''}`);
    if (duros.length) lineas.push(`  Muy duro: ${duros.join(', ')}`);
  }
  if (!sesiones.length) lineas.push('- Sin sesiones en este periodo.');

  const cancha = estado.cancha.filter(c => c.fecha >= desde && c.fecha <= hasta);
  if (cancha.length) lineas.push('', `CANCHA Y PARTIDOS (${cancha.reduce((n, c) => n + c.minutos, 0)} min)`,
    ...cancha.map(c => `- ${P.corta(c.fecha)}: ${describir(prog, c)}`));

  const pesos = [];
  for (const [id, ej] of Object.entries(prog.ejercicios)) {
    const h = P.historial(estado, id).filter(e => P.pesoMax(e) > 0 && e.fecha <= hasta);
    const nuevos = h.filter(e => e.fecha >= desde);
    if (!nuevos.length) continue;
    const antes = P.pesoMax(h[0]), ahora = P.pesoMax(nuevos[nuevos.length - 1]);
    pesos.push(`- ${ej.nombre}: ${num(ahora)} kg${h.length > 1 ? ` (al inicio ${num(antes)} kg)` : ''}`);
  }
  if (pesos.length) lineas.push('', 'PESOS', ...pesos);

  const tests = [];
  for (const t of prog.tests) {
    const m = estado.saltos.filter(s => (s.tipo || 'vertical') === t.id && s.fecha <= hasta);
    if (!m.length) continue;
    const ult = m[m.length - 1], v = x => x.valor ?? x.cm;
    tests.push(`- ${t.nombre}: ${num(v(ult))} ${t.unidad} el ${P.corta(ult.fecha)}${m.length > 1 ? ` (primero ${num(v(m[0]))} ${t.unidad})` : ''}`);
  }
  if (tests.length) lineas.push('', 'TESTS', ...tests);
  return lineas.join('\n');
}

export function abrirReporte(estado) {
  let dias = 7;
  const vista = h('pre', { class: 'reporte' });
  const botones = [[7, '7 días'], [28, '4 semanas']].map(([d, t]) => h('button', { type: 'button', onclick: () => { dias = d; pintar(); } }, t));
  const correo = h('a', { class: 'boton sec' }, 'Abrir en el correo');
  const pintar = () => {
    const texto = textoReporte(estado, dias);
    vista.textContent = texto;
    botones.forEach((b, i) => { b.className = (i ? 28 : 7) === dias ? 'pri' : 'sec'; });
    correo.href = `mailto:${encodeURIComponent(estado.ajustes.perfil.correo || '').replace('%40', '@')}?subject=${encodeURIComponent('Reporte Arquero Gym')}&body=${encodeURIComponent(texto)}`;
  };
  const compartir = async () => {
    const texto = textoReporte(estado, dias);
    try {
      if (navigator.share) await navigator.share({ title: 'Reporte Arquero Gym', text: texto });
      else { await navigator.clipboard.writeText(texto); aviso('Reporte copiado: pégalo en tu correo.'); }
    } catch (e) { if (e.name !== 'AbortError') aviso('No se pudo compartir. Usa "Abrir en el correo".'); }
  };
  pintar();
  dialogo('Reporte', [h('div', { class: 'fila' }, botones), vista,
    h('button', { class: 'pri', type: 'button', onclick: compartir }, 'Compartir'), correo]);
}
