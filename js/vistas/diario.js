// Diario en texto libre. Arma un resumen para pegar en un asistente de IA; la app no envía nada por su cuenta.
import * as db from '../db.js';
import * as P from '../plan.js';
import { h, aviso } from '../ui.js';
import { textoReporte } from '../reporte.js';
import { tipoDe, objetivos, consumo, perfilDe } from './comida.js';
import { bajando } from '../cuerpo.js';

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
    perfil.alergias?.length && `Alergias: ${perfil.alergias.map(a => n.alergias[a]).join(', ')}`
  ].filter(Boolean);
  const lineas = [pedido(quiereBajar)];
  if (perfil.cuidado) lineas.push('He tenido problemas con la alimentación: no hables de peso, calorías ni dietas.');
  lineas.push('', textoReporte(sinNombre, dias));
  if (datos.length) lineas.push('', datos.join(' · '));
  lineas.push('', 'DIARIO');
  for (let i = dias - 1; i >= 0; i--) {
    const f = P.sumar(hoy, -i);
    const texto = estado.diario['diario-' + f]?.texto?.trim();
    const m = estado.comida['comida-' + f];
    const tomado = m ? [m.agua && `agua ${m.agua} vasos`, ...bebidas.map(b => m.bebidas?.[b.id] && `${b.nombre} x${m.bebidas[b.id]}`)].filter(Boolean) : [];
    const libres = m?.libres?.length || 0;
    const alimentos = [...n.alimentos, ...(perfil.propios || [])];
    const comido = Object.values(m?.comido || {}).flatMap(c => Object.entries(c)).map(([id, v]) => `${alimentos.find(a => a.id === id)?.nombre || id} x${v}`);
    if (!texto && !tomado.length && !libres && !comido.length) continue;
    const tipo = tipoDe(estado, f), o = cifras ? objetivos(estado, tipo) : null;
    lineas.push(`${P.DIAS[P.diaSemana(f)]} ${P.corta(f)} (${n.dias[tipo].nombre.toLowerCase()}${o?.kcal ? `; meta aprox. ${o.kcal} kcal y ${o.prot} g de proteína` : ''}):`);
    if (texto) lineas.push(`  ${texto.replace(/\n+/g, '\n  ')}`);
    if (comido.length) lineas.push(`  Comí: ${comido.join(', ')}`);
    if (comido.length && cifras) {
      const c = consumo(estado, f);
      lineas.push(`  Anotado: unas ${c.kcal} kcal, ${c.prot} g de proteína y ${c.carb} g de carbohidratos`);
    }
    if (tomado.length) lineas.push(`  Tomé: ${tomado.join(', ')}`);
    if (libres) lineas.push(`  Comidas libres: ${libres}`);
  }
  return lineas.join('\n');
}

export function diarioVista(estado) {
  const hoy = P.hoy(), clave = 'diario-' + hoy;
  const campo = h('textarea', { id: 'diario-hoy', rows: 7, maxlength: 2000, placeholder: 'Ej.: desayuné un cortado y pan con huevo, entrené 1 hora, quedé con la rodilla cargada, dormí 6 horas.' });
  campo.value = estado.diario[clave]?.texto || '';
  const estadoGuardado = h('p', { class: 'nota', role: 'status' }, 'Se guarda solo en este teléfono.');
  campo.addEventListener('input', () => {
    const v = { texto: campo.value };
    estado.diario[clave] = v;
    db.guardar('kv', { k: clave, v }).then(() => { estadoGuardado.textContent = 'Guardado en este teléfono.'; })
      .catch(() => { estadoGuardado.textContent = 'No se pudo guardar.'; });
  });

  const vistaPrevia = h('pre', { class: 'reporte', hidden: true });
  const copiar = async () => {
    const texto = resumenParaIA(estado);
    vistaPrevia.textContent = texto;
    try {
      await navigator.clipboard.writeText(texto);
      aviso('Copiado. Pégalo en tu asistente de IA.');
    } catch (e) {
      vistaPrevia.hidden = false;
      aviso('No se pudo copiar: selecciona el texto de abajo.');
    }
  };

  const anteriores = Object.keys(estado.diario).filter(k => k !== clave && estado.diario[k].texto?.trim()).sort().reverse().slice(0, 14);
  return [
    h('header', { class: 'cabecera' }, h('h1', {}, 'Diario'), h('p', {}, 'Cómo te fue hoy')),
    h('section', { class: 'tarjeta' },
      h('label', { for: 'diario-hoy' }, 'Comidas, entrenamiento, sueño, molestias…'), campo, estadoGuardado),
    h('section', { class: 'tarjeta' }, h('h2', {}, 'Analizar con IA'),
      h('p', {}, 'Copia el resumen de tus últimos 7 días y pégalo en Claude u otro asistente.'),
      h('button', { class: 'pri', type: 'button', onclick: copiar }, 'Copiar resumen'),
      h('button', { class: 'sec', type: 'button', onclick: () => { vistaPrevia.textContent = resumenParaIA(estado); vistaPrevia.hidden = !vistaPrevia.hidden; } }, 'Ver qué se copia'),
      vistaPrevia,
      h('p', { class: 'nota' }, 'Incluye tu edad, lesiones, peso y objetivo, sesiones, comidas, bebidas y diario (no tu nombre). Al pegarlo, esos datos salen de tu teléfono. La IA puede equivocarse: no reemplaza a un profesional.')),
    anteriores.length > 0 && h('section', { class: 'tarjeta' }, h('h2', {}, 'Días anteriores'),
      anteriores.map(k => h('details', {}, h('summary', {}, P.corta(k.slice(7))), h('p', { class: 'texto-diario' }, estado.diario[k].texto)))),
    h('a', { class: 'boton sec', href: '#hoy' }, '‹ Volver a Hoy')
  ].filter(Boolean);
}
