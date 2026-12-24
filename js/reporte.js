// Reportes en texto para enviar por correo o mensajería. No usa servidor: nada sale sin que la persona lo envíe.
import * as P from './plan.js';
import { describir } from './cancha.js';
import { h, dialogo, aviso, num } from './ui.js';
import { bajando } from './cuerpo.js';
import { tipoDe, objetivos, consumo, perfilDe, alcoholEn, sinComidasDe } from './vistas/comida.js';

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

// ---------- resumen completo, para revisarlo con un asistente de IA
const COMIDA = { d: 'desayuno', a: 'almuerzo', c: 'colación', e: 'segunda colación', n: 'cena' };
const pedido = quiereBajar => `Eres mi ayudante de entrenamiento y alimentación. Soy arquero de fútbol.
Con los datos de abajo, responde en español y en menos de 300 palabras:
1. Qué estoy haciendo bien.
2. Hasta 3 cambios concretos para esta semana (entrenamiento, comida, bebida o descanso).
3. Señales de alerta que deba revisar con un médico, kinesiólogo o nutricionista.
No inventes datos que no estén. ${quiereBajar
    ? 'Mi objetivo es bajar de peso de forma gradual sin perder rendimiento: tenlo en cuenta, sin dietas extremas ni entrenar con dolor.'
    : 'No propongas dietas para bajar de peso ni entrenar con dolor.'}`;

export function resumenParaIA(estado, dias = 7) {
  const hoy = P.hoy(), n = estado.nutricion;
  const perfil = estado.comidaPerfil || {};
  // El nombre no se incluye: no hace falta para analizar.
  const sinNombre = { ...estado, ajustes: { ...estado.ajustes, perfil: { ...estado.ajustes.perfil, nombre: '' } } };
  const bebidas = [...n.bebidas, ...(perfil.bebidas || [])];
  const adulto = estado.ajustes.perfil.edad >= 18;
  // Las cifras del cuerpo y de energía solo para adultos sin problemas con la alimentación.
  const cifras = adulto && !perfil.cuidado;
  const quiereBajar = cifras && bajando(estado, perfilDe(estado));
  const pesajes = (perfil.pesos || []).slice(-4).map(x => `${P.corta(x.fecha)} ${x.kg} kg`);
  const datos = [
    !perfil.cuidado && perfil.peso && `Peso: ${perfil.peso} kg`, !perfil.cuidado && perfil.estatura && `Estatura: ${perfil.estatura} cm`,
    cifras && perfil.cintura && `Cintura: ${perfil.cintura} cm`,
    cifras && (quiereBajar ? `Objetivo: bajar de forma gradual${perfil.meta ? ` hasta ${perfil.meta} kg` : ''}` : 'Objetivo: mantener el peso'),
    cifras && pesajes.length > 1 && `Pesajes: ${pesajes.join(', ')}`,
    cifras && n.ayuno[perfil.ayuno] && `Ayuno intermitente: ${n.ayuno[perfil.ayuno].nombre}`,
    adulto && perfil.creatina && 'Tomo creatina',
    sinComidasDe(estado).length && `No suelo tomar: ${sinComidasDe(estado).map(c => COMIDA[c]).join(', ')}`,
    perfil.alergias?.length && `Alergias: ${perfil.alergias.map(a => n.alergias[a]).join(', ')}`
  ].filter(Boolean);
  const lineas = [pedido(quiereBajar)];
  if (perfil.cuidado) lineas.push('He tenido problemas con la alimentación: no hables de peso, calorías ni dietas.');
  lineas.push('', textoReporte(sinNombre, dias));
  if (datos.length) lineas.push('', datos.join(' · '));
  const alcohol = adulto ? alcoholEn(estado, P.sumar(hoy, 1 - dias), dias) : { n: 0 };
  if (alcohol.n) lineas.push('', `Alcohol en estos ${dias} días: ${alcohol.n} ${alcohol.n === 1 ? 'bebida' : 'bebidas'}${cifras ? `, unas ${num(alcohol.kcal)} kcal` : ''}.`);
  lineas.push('', 'DIARIO');
  for (let i = dias - 1; i >= 0; i--) {
    const f = P.sumar(hoy, -i);
    const texto = estado.diario['diario-' + f]?.texto?.trim();
    const m = estado.comida['comida-' + f];
    const tomado = m ? [m.agua && `agua ${m.agua} vasos`, ...bebidas.map(b => m.bebidas?.[b.id] && `${b.nombre} x${m.bebidas[b.id]}`)].filter(Boolean) : [];
    const libres = m?.libres?.length || 0;
    const alimentos = [...n.alimentos, ...(perfil.propios || [])];
    const comido = Object.values(m?.comido || {}).flatMap(c => Object.entries(c)).map(([id, v]) => `${alimentos.find(a => a.id === id)?.nombre || id} x${v}`);
    const saltadas = (m?.saltadas || []).map(c => COMIDA[c]);
    if (!texto && !tomado.length && !libres && !comido.length && !saltadas.length) continue;
    const tipo = tipoDe(estado, f), o = cifras ? objetivos(estado, tipo) : null;
    lineas.push(`${P.DIAS[P.diaSemana(f)]} ${P.corta(f)} (${n.dias[tipo].nombre.toLowerCase()}${o?.kcal ? `; meta aprox. ${o.kcal} kcal y ${o.prot} g de proteína` : ''}):`);
    if (texto) lineas.push(`  ${texto.replace(/\n+/g, '\n  ')}`);
    if (comido.length) lineas.push(`  Comí: ${comido.join(', ')}`);
    if (saltadas.length) lineas.push(`  No comí (a propósito): ${saltadas.join(', ')}`);
    if (comido.length && cifras) {
      const c = consumo(estado, f);
      lineas.push(`  Anotado: unas ${c.kcal} kcal, ${c.prot} g de proteína y ${c.carb} g de carbohidratos`);
    }
    if (tomado.length) lineas.push(`  Tomé: ${tomado.join(', ')}`);
    if (libres) lineas.push(`  Comidas libres: ${libres}`);
  }
  return lineas.join('\n');
}

// ---------- envío
// Sobre este largo algunas apps de correo cortan el enlace: el texto se copia y se pega.
const LARGO = 30000;

export const enlaceCorreo = (destino, asunto, texto) =>
  `mailto:${encodeURIComponent(destino).replace('%40', '@')}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(texto.replace(/\n/g, '\r\n'))}`;

const DESTINOS = {
  yo: { boton: 'Para mí', campo: 'correoPropio', etiqueta: 'Mi correo',
    nota: 'Lleva entrenamientos, peso, lesiones, comidas, bebidas y diario (no tu nombre). Al enviarlo, esos datos salen del teléfono por tu correo. Después, en Claude, pide: «Analiza mi último reporte de Arquero Gym», o pega el texto.' },
  entrenador: { boton: 'Entrenador', campo: 'correo', etiqueta: 'Correo del entrenador',
    nota: 'Solo entrenamientos, cancha, pesos y tests, con tu nombre, edad y lesiones. No lleva comidas, bebidas, peso corporal ni diario.' }
};

export function abrirReporte(estado, para = 'yo') {
  const perfil = estado.ajustes.perfil;
  let dias = 7, largo = false;
  const elegir = (opciones, actual, al) => h('div', { class: 'fila' }, opciones.map(([v, t]) =>
    h('button', { type: 'button', class: v === actual() ? 'pri' : 'sec', 'aria-pressed': String(v === actual()), onclick: e => {
      al(v);
      for (const b of e.target.parentNode.children) { b.className = b === e.target ? 'pri' : 'sec'; b.setAttribute('aria-pressed', String(b === e.target)); }
      pintar();
    } }, t)));
  const vista = h('pre', { class: 'reporte' });
  const nota = h('p', { class: 'nota' });
  const etiqueta = h('label', { for: 'reporte-correo' });
  const campo = h('input', { type: 'email', id: 'reporte-correo', autocomplete: 'email',
    oninput: () => enlazar(),
    onchange: () => { perfil[DESTINOS[para].campo] = campo.value.trim(); estado.guardarAjustes(); } });
  const correo = h('a', { class: 'boton pri', onclick: () => {
    if (largo) navigator.clipboard.writeText(texto()).then(() => aviso('Reporte copiado: pégalo en el correo.')).catch(() => aviso('Es muy largo para el correo: usa «Compartir».'));
  } }, 'Enviar por correo');
  const texto = () => para === 'yo' ? resumenParaIA(estado, dias) : textoReporte(estado, dias);
  const asunto = () => `Arquero Gym · Reporte ${P.corta(P.sumar(P.hoy(), 1 - dias))} al ${P.corta(P.hoy())}`;
  const enlazar = () => {
    const completo = enlaceCorreo(campo.value.trim(), asunto(), texto());
    largo = completo.length > LARGO;
    correo.href = largo ? enlaceCorreo(campo.value.trim(), asunto(), 'Pega aquí el reporte: ya quedó copiado.') : completo;
  };
  const pintar = () => {
    const d = DESTINOS[para];
    etiqueta.textContent = d.etiqueta;
    campo.value = perfil[d.campo] || '';
    nota.textContent = d.nota;
    vista.textContent = texto();
    enlazar();
  };
  const compartir = async () => {
    try {
      if (navigator.share) await navigator.share({ title: asunto(), text: texto() });
      else { await navigator.clipboard.writeText(texto()); aviso('Reporte copiado: pégalo donde quieras.'); }
    } catch (e) { if (e.name !== 'AbortError') aviso('No se pudo compartir. Usa «Enviar por correo».'); }
  };
  pintar();
  dialogo('Enviar reporte', [
    elegir(Object.entries(DESTINOS).map(([k, d]) => [k, d.boton]), () => para, v => { para = v; }),
    elegir([[7, '7 días'], [28, '4 semanas']], () => dias, v => { dias = v; }),
    etiqueta, campo, correo, h('button', { class: 'sec', type: 'button', onclick: compartir }, 'Compartir'),
    nota, h('details', {}, h('summary', {}, 'Ver qué se envía'), vista)
  ]);
}
