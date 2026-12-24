// Diario en texto libre. Arma un resumen para pegar en un asistente de IA; la app no envía nada por su cuenta.
import * as db from '../db.js';
import * as P from '../plan.js';
import { h, aviso } from '../ui.js';
import { resumenParaIA, abrirReporte } from '../reporte.js';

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
      h('p', {}, 'Envíate el resumen por correo para revisarlo después en Claude, o cópialo y pégalo.'),
      h('button', { class: 'pri', type: 'button', onclick: () => abrirReporte(estado) }, 'Enviar a mi correo'),
      h('button', { class: 'sec', type: 'button', onclick: copiar }, 'Copiar resumen'),
      h('button', { class: 'sec', type: 'button', onclick: () => { vistaPrevia.textContent = resumenParaIA(estado); vistaPrevia.hidden = !vistaPrevia.hidden; } }, 'Ver qué se copia'),
      vistaPrevia,
      h('p', { class: 'nota' }, 'Incluye tu edad, lesiones, peso y objetivo, sesiones, comidas, bebidas y diario (no tu nombre). Al enviarlo o pegarlo, esos datos salen de tu teléfono. La IA puede equivocarse: no reemplaza a un profesional.')),
    anteriores.length > 0 && h('section', { class: 'tarjeta' }, h('h2', {}, 'Días anteriores'),
      anteriores.map(k => h('details', {}, h('summary', {}, P.corta(k.slice(7))), h('p', { class: 'texto-diario' }, estado.diario[k].texto)))),
    h('a', { class: 'boton sec', href: '#hoy' }, '‹ Volver a Hoy')
  ].filter(Boolean);
}
