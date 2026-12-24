import * as db from './db.js';
import { hoy, lunesDe } from './plan.js';
import { hoyVista, iniciarDescansoGuardado } from './vistas/hoy.js';
import { programaVista } from './vistas/programa.js';
import { ejerciciosVista } from './vistas/ejercicios.js';
import { progresoVista } from './vistas/progreso.js';
import { ajustesVista } from './vistas/ajustes.js';
import { comidaVista } from './vistas/comida.js';
import { diarioVista } from './vistas/diario.js';
import { ordenados } from './cancha.js';
import { h, pantallaEncendida } from './ui.js';

const VISTAS = { hoy: hoyVista, programa: programaVista, ejercicios: ejerciciosVista, progreso: progresoVista, comida: comidaVista, ajustes: ajustesVista, diario: diarioVista };

export const ajustesIniciales = () => ({
  fechaInicio: lunesDe(hoy()), diasGym: [0, 2, 4], partido: null, sonido: true, minutos: 60, lugar: 'gym',
  tema: 'oscuro',
  perfil: { nombre: '', edad: null, nivel: 'principiante', lesiones: [] }
});

const estado = {
  prog: null, nutricion: null, comida: {}, comidaPerfil: null, compras: null, diario: {}, ajustes: null, semanas: {}, sesiones: [], saltos: [], cancha: [], activa: null,

  async cargar() {
    const kv = Object.fromEntries((await db.todos('kv')).map(r => [r.k, r.v]));
    const base = ajustesIniciales();
    this.ajustes = { ...base, ...kv.ajustes, perfil: { ...base.perfil, ...kv.ajustes?.perfil } };
    if (!kv.ajustes) await this.guardarAjustes();
    this.activa = kv.activa || null;
    this.comida = Object.fromEntries(Object.entries(kv).filter(([k]) => k.startsWith('comida-')));
    this.comidaPerfil = kv['perfil-comida'] || null;
    this.compras = kv.compras || null;
    this.diario = Object.fromEntries(Object.entries(kv).filter(([k]) => k.startsWith('diario-')));
    this.semanas = Object.fromEntries((await db.todos('semanas')).map(s => [s.lunes, s]));
    this.sesiones = await db.todos('sesiones');
    this.saltos = (await db.todos('saltos')).sort((a, b) => a.fecha.localeCompare(b.fecha));
    this.cancha = ordenados(Object.entries(kv).filter(([k]) => k.startsWith('cancha-')).map(([, v]) => v));
    this.aplicarTema();
  },
  guardarAjustes() { return db.guardar('kv', { k: 'ajustes', v: this.ajustes }); },
  guardarActiva() { return db.guardar('kv', { k: 'activa', v: this.activa }); },
  async guardarSemana(cfg) { this.semanas[cfg.lunes] = cfg; await db.guardar('semanas', cfg); },
  aplicarTema() {
    document.documentElement.dataset.tema = this.ajustes.tema;
    document.querySelector('meta[name=theme-color]').content = this.ajustes.tema === 'oscuro' ? '#080b12' : '#eef1f8';
  },
  pintar
};

function pintar() {
  const nombre = location.hash.slice(1) in VISTAS ? location.hash.slice(1) : 'hoy';
  for (const a of document.querySelectorAll('#nav a')) {
    const actual = a.hash === '#' + (nombre === 'diario' ? 'hoy' : nombre);
    a.classList.toggle('actual', actual);
    a.toggleAttribute('aria-current', actual);
  }
  pantallaEncendida(!!estado.activa);
  const partes = [VISTAS[nombre](estado)].flat();
  // Acceso al diario desde la pantalla de inicio (no durante una sesión).
  if (nombre === 'hoy' && !estado.activa) partes.push(h('a', { class: 'boton sec', href: '#diario' }, '✎ Mi diario'));
  document.getElementById('vista').replaceChildren(...partes.filter(Boolean));
}

async function iniciar() {
  try {
    estado.prog = await (await fetch('data/programa.json')).json();
    estado.nutricion = await (await fetch('data/nutricion.json')).json();
    await db.abrir();
    await estado.cargar();
  } catch (e) {
    console.error(e);
    document.getElementById('vista').replaceChildren(h('div', { class: 'tarjeta' },
      h('h1', {}, 'No se pudo abrir la app'),
      h('p', {}, 'Si editaste data/programa.json, revisa que no falte una coma o una comilla.'),
      h('p', {}, String(e.message || e))));
    return;
  }
  // Si la app quedó abierta de un día para otro, se vuelve a dibujar con la fecha nueva.
  let diaVisto = hoy();
  const revisarFecha = () => {
    if (hoy() === diaVisto || document.querySelector('dialog[open]')) return;
    diaVisto = hoy();
    pintar();
  };
  document.addEventListener('visibilitychange', revisarFecha);
  setInterval(revisarFecha, 30000);
  addEventListener('hashchange', () => { pintar(); scrollTo(0, 0); });
  pintar();
  iniciarDescansoGuardado(estado);
  navigator.storage?.persist?.();
}

iniciar();

// La app abre desde la copia guardada: cuando termina de bajar una versión nueva, se ofrece cambiar.
if ('serviceWorker' in navigator) {
  const habia = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!habia || document.getElementById('actualizar')) return;
    document.body.prepend(h('button', { id: 'actualizar', class: 'pri', type: 'button', onclick: () => location.reload() }, 'Hay una versión nueva · Actualizar'));
  });
  navigator.serviceWorker.register('sw.js').then(registro =>
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') registro.update().catch(() => {}); }));
}
