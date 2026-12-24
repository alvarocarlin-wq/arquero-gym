import * as db from '../db.js';
import * as P from '../plan.js';
import * as C from '../cancha.js';
import { bloqueVideo } from '../video.js';
import { h, rutas, animacion, dialogo, confirmar, aviso, sonar, vibrar, num, prepararAudio } from '../ui.js';

// ------------------------------------------------------------ descanso
let reloj = null;

export function iniciarDescansoGuardado(estado) {
  if (estado.activa?.reloj) mostrarReloj(estado);
}

function ponerReloj(estado, segundos, titulo, final, bloque) {
  estado.activa.reloj = { fin: Date.now() + segundos * 1000, titulo, final, bloque };
  estado.guardarActiva();
  mostrarReloj(estado);
}

// En las sesiones guiadas, terminar el reloj de un bloque lo deja hecho.
function cumplirBloque(estado) {
  const i = estado.activa?.reloj?.bloque;
  const paso = i === undefined ? null : estado.activa.pasos[i];
  if (!paso || paso.hechas.length) return;
  paso.hechas.push({ peso: 0, reps: paso.reps });
  estado.guardarActiva();
}

function quitarReloj(estado) {
  clearInterval(reloj);
  document.getElementById('descanso').hidden = true;
  if (estado.activa?.reloj) { delete estado.activa.reloj; estado.guardarActiva(); }
}

function mostrarReloj(estado) {
  const caja = document.getElementById('descanso');
  const cifra = h('p', { class: 'cifra', role: 'timer' });
  const titulo = h('p', { class: 'titulo' }, estado.activa.reloj.titulo);
  const bloque = estado.activa.reloj.bloque;
  const cerrar = h('button', { class: 'pri', type: 'button', onclick: () => {
    if (bloque === undefined || !estado.activa) return quitarReloj(estado);
    cumplirBloque(estado);
    quitarReloj(estado);
    if (estado.activa.idx === bloque && bloque < estado.activa.pasos.length - 1) estado.activa.idx = bloque + 1;
    estado.guardarActiva();
    estado.pintar();
    scrollTo(0, 0);
  } }, bloque === undefined ? 'Saltar' : 'Terminar bloque');
  const mas = h('button', { class: 'sec', type: 'button', onclick: () => {
    const r = estado.activa.reloj;
    r.fin = Math.max(r.fin, Date.now()) + 15000;
    estado.guardarActiva();
    mostrarReloj(estado);
  } }, '+15 s');
  caja.replaceChildren(titulo, cifra, h('div', { class: 'fila' }, mas, cerrar));
  caja.hidden = false;
  clearInterval(reloj);
  let avisado = estado.activa.reloj.fin <= Date.now();
  const tic = () => {
    if (!estado.activa?.reloj) return quitarReloj(estado);
    const s = Math.max(0, Math.ceil((estado.activa.reloj.fin - Date.now()) / 1000));
    cifra.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (s === 0) {
      titulo.textContent = estado.activa.reloj.final || '¡Tiempo! A la siguiente serie';
      document.getElementById('anuncio').textContent = titulo.textContent;
      cerrar.textContent = 'Seguir';
      mas.hidden = true;
      caja.classList.add('fin');
      if (!avisado) { avisado = true; if (estado.ajustes.sonido) sonar(); vibrar(); }
      cumplirBloque(estado);
      clearInterval(reloj);
    }
  };
  caja.classList.remove('fin');
  document.getElementById('anuncio').textContent = '';
  reloj = setInterval(tic, 250);
  tic();
}

// ------------------------------------------------------------ señales de reacción
function senales(estado, veces, arranque) {
  prepararAudio();
  const opciones = arranque ? [['¡Ya!', '']] : [['⬅ Izquierda', 'Paso y manos a ese lado'], ['Derecha ➡', 'Paso y manos a ese lado'],
    ['⬆ Arriba', 'Salta y atrapa'], ['⬇ Abajo', 'Flexiona, manos al raso']];
  const texto = h('p', { class: 'senal', 'aria-live': 'assertive' }, 'Prepárate');
  const accion = h('p', { class: 'accion-senal' }, '');
  const cuenta = h('p', { class: 'nota' }, '');
  let n = 0, espera = null;
  const siguiente = () => {
    if (n >= veces) { texto.textContent = '¡Listo!'; return; }
    espera = setTimeout(() => {
      n++;
      [texto.textContent, accion.textContent] = opciones[Math.floor(Math.random() * opciones.length)];
      cuenta.textContent = veces > 1 ? `${n} de ${veces}` : '';
      if (estado.ajustes.sonido) sonar();
      vibrar();
      espera = setTimeout(() => { texto.textContent = '· · ·'; accion.textContent = ''; siguiente(); }, 1200);
    }, 1200 + Math.random() * 2000);
  };
  dialogo(arranque ? 'Arranque' : 'Reacciona', [texto, accion, cuenta], [{ texto: 'Cerrar', clase: 'pri' }], () => clearTimeout(espera));
  siguiente();
}

// ------------------------------------------------------------ inicio de sesión
export async function empezar(estado, clave, lunes = P.lunesDe(P.hoy())) {
  prepararAudio();
  if (estado.ajustes.golpe) {
    dialogo('No entrenes ni juegues', h('p', {}, C.TEXTO_GOLPE), [{ texto: 'Entendido', clase: 'pri' }]);
    location.hash = 'hoy';
    return;
  }
  if (!estado.ajustes.perfil.edad) {
    aviso('Primero indica la edad del arquero.');
    location.hash = 'hoy';
    return;
  }
  if (estado.activa && !await confirmar('Hay una sesión en curso', '¿Descartarla y empezar otra? Se perderán sus series.', 'Descartar')) {
    location.hash = 'hoy';
    return;
  }
  const f = P.hoy();
  const { hasta } = P.distancias(estado, f);
  const extra = !!estado.prog.sesiones[clave].extra;
  if (!extra && hasta === 0 && !await confirmar('Hoy es día de partido', '¿Seguro que quieres entrenar en el gimnasio?', 'Entrenar igual')) return;
  if (hasta === 1 && (clave === 'A' || clave === 'C') &&
      !await confirmar('Mañana hay partido', 'Esta sesión carga las piernas. Se recomienda la sesión B o descansar.', 'Hacerla igual')) return;
  // El dolor anotado en la cancha llega marcado. La recuperación no pregunta, pero igual lo respeta.
  const pendiente = C.dolorPendiente(estado, f);
  const bienestar = clave === 'R' ? (pendiente && { dolor: true, zonas: pendiente.zonas }) : await preguntarBienestar(estado.prog, pendiente);
  if (bienestar === false) return;
  if (bienestar?.zonas?.includes('cabeza')) {
    await C.anotarGolpe(estado, f);
    dialogo('Hoy no entrenes ni juegues', h('p', {}, C.TEXTO_GOLPE), [{ texto: 'Entendido', clase: 'pri' }]);
    if (location.hash === '#hoy') estado.pintar(); else location.hash = 'hoy';
    return;
  }
  // Tras una carga alta en la cancha se propone una serie menos; si ya llega aligerada, no se vuelve a quitar.
  const carga = !extra && C.cargaAyer(estado, f);
  const porCarga = carga && !P.evaluarBienestar(bienestar).aligerar ? await ofrecerAligerar(carga) : false;
  if (porCarga === null) return;
  let pasos = P.aplicarBienestar(P.construirSesion(estado, clave, lunes, f, undefined, bienestar?.zonas), bienestar, estado.prog);
  if (porCarga) pasos = P.unaSerieMenos(pasos);
  if (!pasos.length) return aviso('Con esas molestias no queda nada de esta sesión. Descansa y consulta a un profesional.');
  quitarReloj(estado);
  const info = P.infoSemana(estado, lunes);
  estado.activa = {
    lugar: estado.ajustes.lugar || 'gym', sesion: clave, lunes, fecha: f, inicio: Date.now(), ciclo: info.ciclo, n: info.n,
    descarga: !!estado.prog.semanas[info.n - 1].descarga, idx: 0,
    bienestar, aligerada: porCarga || P.evaluarBienestar(bienestar).aligerar, porCarga,
    pasos
  };
  await estado.guardarActiva();
  if (location.hash === '#hoy') estado.pintar(); else location.hash = 'hoy';
}

// true: una serie menos; false: completa; null: se cerró la ventana.
function ofrecerAligerar(carga) {
  return new Promise(ok => {
    let respuesta = null;
    dialogo('Ayer hubo carga alta', h('p', {}, `Tu cancha de ayer sumó ${carga} (minutos × esfuerzo). ¿Hacer hoy una serie menos en cada ejercicio?`), [
      { texto: 'Completa', accion: () => { respuesta = false; } },
      { texto: 'Una serie menos', clase: 'pri', accion: () => { respuesta = true; } }
    ], () => ok(respuesta));
  });
}

// Devuelve las respuestas, null si se omite o false si se cierra la ventana.
// «pendiente» es el dolor anotado en la cancha: llega marcado y se puede quitar.
function preguntarBienestar(prog, pendiente) {
  const preguntas = [
    ['sueno', '¿Cómo dormiste?', ['Bien', 'Regular', 'Mal']],
    ['cansancio', '¿Cuánto cansancio tienes?', ['Poco', 'Algo', 'Mucho']],
    ['musculos', '¿Dolor muscular?', ['Nada', 'Algo', 'Mucho']],
    ['dolor', '¿Dolor en alguna articulación?', ['No', 'Sí']]
  ];
  const r = pendiente ? { dolor: true } : {}, zonas = new Set(pendiente?.zonas);
  return new Promise(ok => {
    let resultado = false, cerrar;
    const listo = h('button', { class: 'pri', type: 'button', disabled: true,
      onclick: () => { resultado = { ...r, ...(r.dolor && { zonas: [...zonas] }) }; cerrar(); } }, 'Empezar');
    const revisar = () => { listo.disabled = Object.keys(r).length < preguntas.length || (r.dolor && !zonas.size); };
    const marcar = (boton, si) => { boton.className = si ? 'pri' : 'sec'; boton.setAttribute('aria-pressed', String(si)); };
    const lugares = [...Object.entries(prog.lesiones).map(([k, l]) => [k, l.nombre]), ['cabeza', 'Golpe en la cabeza'], ['otra', 'Otra']];
    const donde = h('fieldset', { class: 'respuestas', hidden: !r.dolor }, h('legend', {}, '¿Dónde? Puedes marcar varias'),
      lugares.map(([k, t]) => h('button', { type: 'button', class: zonas.has(k) ? 'pri' : 'sec', 'aria-pressed': String(zonas.has(k)), onclick: e => {
        const si = !zonas.has(k);
        if (si) zonas.add(k); else zonas.delete(k);
        marcar(e.currentTarget, si);
        revisar();
      } }, t)));
    const cuerpo = preguntas.map(([k, texto, opciones]) => {
      const marcada = i => k === 'dolor' && r.dolor === true && i === 1;
      const fila = h('fieldset', { class: 'respuestas' }, h('legend', {}, texto), opciones.map((t, i) => h('button', {
        type: 'button', class: marcada(i) ? 'pri' : 'sec', 'aria-pressed': String(marcada(i)), onclick: e => {
          r[k] = k === 'dolor' ? i === 1 : i;
          for (const b of fila.querySelectorAll('button')) marcar(b, b === e.currentTarget);
          if (k === 'dolor') donde.hidden = !r.dolor;
          revisar();
        } }, t)));
      return fila;
    });
    const nota = pendiente && h('p', { class: 'tarjeta atencion' }, `Anotaste dolor el ${P.corta(pendiente.fecha)}. Confírmalo o márcalo como «No».`);
    cerrar = dialogo('¿Cómo estás hoy?', [nota, ...cuerpo, donde, listo,
      // Omitir no borra un dolor marcado.
      h('button', { class: 'enlace', type: 'button', onclick: () => { resultado = r.dolor ? { dolor: true, zonas: [...zonas] } : null; cerrar(); } }, 'Omitir')], [], () => ok(resultado));
  });
}

// ------------------------------------------------------------ pantalla Hoy
export function hoyVista(estado) {
  if (estado.ajustes.golpe) return paradaPorGolpe(estado);
  if (estado.activa && olvidada(estado.activa)) {
    if (estado.activa.pasos.some(p => p.hechas.length)) return sesionPendiente(estado);
    // Sin series anotadas no hay nada que perder.
    quitarReloj(estado);
    estado.activa = null;
    estado.guardarActiva();
  }
  if (estado.activa) return sesionVista(estado);
  const f = P.hoy();
  const lunes = P.lunesDe(f);
  const info = P.infoSemana(estado, lunes);
  const cabecera = h('header', { class: 'cabecera' }, h('h1', {}, 'Hoy'),
    h('p', {}, fechaLarga(f)));
  const salida = [cabecera];

  if (!estado.ajustes.perfil.edad) salida.push(perfilRapido(estado));

  if (info.idx < 0) {
    salida.push(h('div', { class: 'tarjeta' }, h('h2', {}, 'El programa aún no comienza'),
      h('p', {}, `Empieza el ${P.corta(estado.ajustes.fechaInicio)}. Puedes cambiar la fecha en Ajustes.`)));
    return salida;
  }

  if (P.distancias(estado, f).hasta === 0 || P.distancias(estado, f).desde === 1) {
    const clave = P.distancias(estado, f).hasta === 0 ? 'P' : 'R';
    salida.push(h('div', { class: 'tarjeta atencion' }, h('h2', {}, estado.prog.sesiones[clave].nombre),
      h('p', {}, estado.prog.sesiones[clave].nota),
      h('button', { class: 'pri', type: 'button', onclick: () => empezar(estado, clave, lunes) }, 'Empezar')));
  }

  const lugar = estado.ajustes.lugar || 'gym';
  salida.push(h('div', { class: 'selector', role: 'group', 'aria-label': 'Dónde entrenas' },
    [['gym', 'Gimnasio'], ['casa', 'En casa'], ['mochila', 'Con mochila']].map(([v, t]) => h('button', {
      type: 'button', class: lugar === v ? 'pri' : 'sec', 'aria-pressed': String(lugar === v),
      onclick: async () => { estado.ajustes.lugar = v; await estado.guardarAjustes(); estado.pintar(); } }, t))));
  if (lugar === 'casa') salida.push(h('p', { class: 'nota' }, 'Sin implementos: solo suelo y pared. Para subir la dificultad, baja más lento y haz pausas. El agarre y los tirones se trabajan mejor en el gimnasio.'));
  if (lugar === 'mochila') salida.push(h('p', { class: 'nota' }, 'En casa con una mochila cargada y dos bidones. Revisa que las asas y tapas estén firmes antes de levantar.'));

  const semana = estado.prog.semanas[info.n - 1];
  const plan = P.planSemana(estado, lunes);
  const dia = plan.dias[P.diaSemana(f)];
  const fase = ['Base', 'Base', 'Base', 'Descarga', 'Carga', 'Carga', 'Pico', 'Descarga'][info.n - 1];
  salida.push(h('div', { class: 'fase' },
    h('p', { class: 'sub' }, `Fase ${fase} · Ciclo ${info.ciclo} · Semana ${info.n} de 8 · ${semana.objetivo}${plan.cfg.pretemporada ? ' · Pretemporada' : ''}`),
    h('progress', { max: 8, value: info.n, 'aria-label': `Semana ${info.n} de 8` })));

  const avisos = [];
  if (plan.cfg.porDefecto) {
    const habituales = !!estado.ajustes.diasCancha?.length;
    avisos.push(h('div', { class: habituales ? 'tarjeta' : 'tarjeta atencion' },
      h('p', {}, habituales ? 'Esta semana usa tus días habituales. Si cambió la cancha o el partido, ajústala.'
        : 'Esta semana no está programada: indica los días de cancha y de partido.'),
      h('a', { class: 'boton sec', href: '#programa' }, 'Programar semana')));
  }

  if (semana.test && !estado.saltos.some(s => (s.tipo || 'vertical') === 'vertical' && P.lunesDe(s.fecha) === lunes)) avisos.push(h('div', { class: 'tarjeta atencion' },
    h('p', {}, 'Semana de test: mide tu salto vertical antes de una sesión.'),
    h('a', { class: 'boton sec', href: '#progreso' }, 'Registrar salto')));

  if (dia.hechas.length) {
    const lista = dia.hechas.some(P.cuenta);
    salida.push(h('div', { class: 'tarjeta' }, h('h2', {}, lista ? '✔ Sesión de hoy completada' : '◐ Sesión parcial guardada'),
      h('p', {}, dia.hechas.map(s => estado.prog.sesiones[s.sesion]?.nombre).join(', ')),
      !lista && h('p', { class: 'nota' }, 'Sigue pendiente. Puedes repetirla desde "Elegir otra sesión".')));
  } else if (dia.sesion) {
    salida.push(tarjetaSesion(estado, dia.sesion, lunes, f, true));
  } else {
    const prox = plan.dias.find(d => d.fecha > f && d.sesion);
    salida.push(h('div', { class: 'tarjeta' },
      h('h2', {}, dia.partido ? 'Día de partido' : 'Hoy no toca gimnasio'),
      h('p', {}, dia.cancha ? 'Hoy hay cancha.' : 'Aprovecha para descansar.'),
      prox && h('p', {}, `Próxima: ${prox.nombre} ${P.corta(prox.fecha)}, ${estado.prog.sesiones[prox.sesion].nombre}.`)));
  }

  salida.push(...tarjetasCancha(estado, dia, f));
  const arquero = trabajoArquero(estado, dia, lunes, f);
  if (arquero) salida.push(arquero);

  salida.push(...avisos, h('h2', {}, 'Elegir otra sesión'), h('div', { class: 'rejilla' },
    Object.entries(estado.prog.sesiones).map(([k, s]) => h('button', { class: 'sec', type: 'button', onclick: () => empezar(estado, k) },
      h('b', {}, k), `${s.nombre}${P.hecha(estado, lunes, k) ? ' ✔' : ''}`))));
  return salida;
}

// Golpe en la cabeza: nada se puede empezar hasta que se confirme la autorización.
function paradaPorGolpe(estado) {
  quitarReloj(estado);
  const liberar = async (titulo, texto, si) => {
    if (!await confirmar(titulo, texto, si)) return;
    estado.ajustes.golpe = null;
    await estado.guardarAjustes();
    estado.pintar();
  };
  return [
    h('header', { class: 'cabecera' }, h('h1', {}, 'Hoy'), h('p', {}, fechaLarga(P.hoy()))),
    h('div', { class: 'tarjeta atencion' },
      h('h2', {}, 'No entrenes ni juegues'),
      h('p', {}, `Se anotó un golpe en la cabeza el ${P.corta(estado.ajustes.golpe)}.`),
      h('p', {}, C.TEXTO_GOLPE),
      h('button', { class: 'pri', type: 'button', onclick: () => liberar('Autorización médica', '¿Te revisó un médico y te autorizó a volver?', 'Sí, me autorizó') }, 'Un médico me autorizó a volver'),
      h('button', { class: 'enlace', type: 'button', onclick: () => liberar('Marcado por error', '¿Seguro que no hubo ningún golpe en la cabeza?', 'No hubo golpe') }, 'Lo marqué por error'),
      estado.activa && h('button', { class: 'enlace peligro', type: 'button', onclick: () => descartar(estado) }, 'Descartar la sesión abierta'))
  ];
}

// Anotar la cancha, y el ejercicio que conviene si un error se repite.
function tarjetasCancha(estado, dia, f) {
  const partido = P.distancias(estado, f).hasta === 0;
  const deHoy = estado.cancha.filter(c => c.fecha === f);
  const boton = (clase, texto) => h('button', { class: clase, type: 'button', onclick: () => C.anotarCancha(estado, partido) }, texto);
  const salida = [
    deHoy.length ? h('div', { class: 'tarjeta' }, h('h2', {}, '✔ Cancha anotada'), deHoy.map(c => h('p', {}, C.describir(estado.prog, c))), boton('enlace', 'Anotar otra'))
      : dia.cancha || partido ? h('div', { class: 'tarjeta' }, h('h2', {}, partido ? 'Después del partido' : 'Después de la cancha'),
        h('p', {}, 'Anótalo en 30 segundos: con eso la app ajusta lo que viene.'), boton('pri', 'Anotar'))
        : boton('sec', '+ Anotar cancha o partido')
  ];
  const costo = !partido && C.errorRepetido(estado, f);
  const id = costo && C.EJERCICIO_DE[costo];
  const lunes = P.lunesDe(f);
  // Si una lesión quitó ese ejercicio, no se sugiere.
  if (id && P.construirSesion(estado, 'G', lunes, f).some(p => p.id === id)) {
    const nombre = estado.prog.ejercicios[id].nombre;
    salida.push(h('div', { class: 'tarjeta atencion' },
      h('p', {}, {
        manos: `Dos veces seguidas te costaron las manos. Prueba «${nombre}» y el resto de «Manos y pared».`,
        pies: `Dos veces seguidas te costaron los pies. Prueba «${nombre}».`,
        salida: `Dos veces seguidas te costó la salida. En «${nombre}», lanza alto contra la pared y atrápalo arriba. Las salidas con rival, con un entrenador.`
      }[costo]),
      h('button', { class: 'sec', type: 'button', onclick: () => empezar(estado, 'G', lunes) }, 'Hacer «Manos y pared»')));
  }
  return salida;
}

// Manos y hombro: se ofrecen hasta cumplir las veces de la semana, nunca el día de partido.
function trabajoArquero(estado, dia, lunes, f) {
  if (P.distancias(estado, f).hasta === 0) return null;
  const sinGimnasio = !dia.hechas.length && (!dia.sesion || dia.sesion === 'M');
  const botones = Object.entries(estado.prog.sesiones).flatMap(([k, s]) => {
    if (!s.porSemana || !(sinGimnasio || (s.antesDeCancha && dia.cancha))) return [];
    const hechas = estado.sesiones.filter(x => x.sesion === k && x.lunes === lunes && P.cuenta(x));
    const pasos = P.construirSesion(estado, k, lunes, f);
    if (hechas.length >= s.porSemana || hechas.some(x => x.fecha === f) || !pasos.length) return [];
    return [h('button', { class: 'sec', type: 'button', onclick: () => empezar(estado, k, lunes) }, `${s.nombre} · ${P.minutos(pasos)} min`),
      h('p', { class: 'nota' }, `${hechas.length} de ${s.porSemana} esta semana`)];
  });
  return botones.length ? h('div', { class: 'tarjeta' }, h('h2', {}, 'Trabajo de arquero'), botones) : null;
}

// Una sesión de otro día que quedó abierta hace horas. Pasar la medianoche entrenando no cuenta.
const olvidada = a => a.fecha !== P.hoy() && a.retomada !== P.hoy() && Date.now() - a.inicio > 6 * 3600e3;

async function descartar(estado) {
  if (!await confirmar('Descartar sesión', 'No se guardará nada de esta sesión.', 'Descartar')) return;
  quitarReloj(estado);
  estado.activa = null;
  await estado.guardarActiva();
  estado.pintar();
}

function sesionPendiente(estado) {
  const a = estado.activa;
  const series = a.pasos.reduce((n, p) => n + p.hechas.length, 0);
  quitarReloj(estado);
  return [
    h('header', { class: 'cabecera' }, h('h1', {}, 'Hoy'), h('p', {}, fechaLarga(P.hoy()))),
    h('div', { class: 'tarjeta atencion' },
      h('h2', {}, 'Quedó una sesión sin terminar'),
      h('p', {}, `${estado.prog.sesiones[a.sesion].nombre}, del ${fechaLarga(a.fecha).toLowerCase().replace(',', '')}, con ${series} ${series === 1 ? 'serie anotada' : 'series anotadas'}.`),
      h('button', { class: 'pri', type: 'button', onclick: () => registrar(estado) }, 'Guardar lo hecho'),
      h('button', { class: 'sec', type: 'button', onclick: async () => { a.retomada = P.hoy(); await estado.guardarActiva(); estado.pintar(); } }, 'Continuar'),
      h('button', { class: 'enlace peligro', type: 'button', onclick: () => descartar(estado) }, 'Descartar'))
  ];
}

const fechaLarga = f => {
  const t = P.fecha(f).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' });
  return t[0].toUpperCase() + t.slice(1);
};

function tarjetaSesion(estado, clave, lunes, f) {
  const s = estado.prog.sesiones[clave];
  const pasos = P.construirSesion(estado, clave, lunes, f);
  const propios = pasos.filter(p => p.bloque !== 'Calentamiento');
  const foto = rutas(estado.prog.ejercicios[(propios[0] || pasos[0]).id])[1];
  const series = pasos.reduce((n, p) => n + p.series, 0);
  return h('div', { class: 'tarjeta destacada' },
    h('div', { class: 'portada', style: `background-image:url("${foto}")` },
      h('p', { class: 'etiqueta' }, `Sesión ${clave} · carga ${s.carga}${P.enCasa(estado.ajustes.lugar) ? ' · en casa' : ''}`),
      h('h2', {}, s.nombre),
      h('p', { class: 'resumen' }, `${pasos.length} ejercicios · ${series} series · unos ${P.minutos(pasos)} min`)),
    h('div', { class: 'contenido' },
      C.cargaAyer(estado, f) > 0 && h('p', { class: 'indicacion' }, 'Ayer la carga en cancha fue alta: al empezar te propondré una serie menos.'),
      h('button', { class: 'pri grande', type: 'button', onclick: () => empezar(estado, clave, lunes) }, 'Empezar sesión'),
      h('ol', { class: 'lista-pasos' }, propios.map(p =>
        h('li', {}, `${estado.prog.ejercicios[p.id].nombre} · ${p.series} × ${p.reps}${p.unidad === 'reps' ? '' : ' ' + p.unidad}`)))));
}

function perfilRapido(estado) {
  const edad = h('input', { type: 'number', min: 8, max: 99, inputmode: 'numeric', id: 'edad-rapida' });
  const nivel = h('select', { id: 'nivel-rapido' }, Object.keys(estado.prog.niveles).map(n => h('option', { value: n }, n)));
  nivel.value = estado.ajustes.perfil.nivel;
  const partido = h('select', { id: 'partido-rapido' }, h('option', { value: '' }, 'Sin día fijo'), P.DIAS.map((n, i) => h('option', { value: i }, n)));
  partido.value = estado.ajustes.partido ?? '';
  const casillas = (nombre, titulo, opciones, marcadas) => h('fieldset', {}, h('legend', {}, titulo),
    opciones.map(([v, t]) => h('label', { class: 'opcion' },
      h('input', { type: 'checkbox', name: nombre, value: String(v), checked: marcadas.includes(v) }), h('span', {}, t))));
  const dias = P.DIAS.map((n, i) => [i, n]);
  return h('form', { class: 'tarjeta atencion', onsubmit: async e => {
    e.preventDefault();
    const v = Number(edad.value);
    if (!(v >= 8 && v <= 99)) return aviso('Escribe una edad entre 8 y 99.');
    const d = new FormData(e.currentTarget);
    Object.assign(estado.ajustes.perfil, { edad: v, nivel: nivel.value, lesiones: d.getAll('lesion').sort() });
    Object.assign(estado.ajustes, {
      diasGym: d.getAll('gym').map(Number), diasCancha: d.getAll('cancha').map(Number),
      partido: partido.value === '' ? null : Number(partido.value)
    });
    await estado.guardarAjustes();
    estado.pintar();
  } },
    h('h2', {}, 'Antes de empezar'),
    h('label', { for: 'edad-rapida' }, 'Edad del arquero'), edad,
    h('label', { for: 'nivel-rapido' }, 'Nivel en el gimnasio'), nivel,
    casillas('lesion', '¿Alguna lesión o molestia? Si no hay, deja todo sin marcar',
      Object.entries(estado.prog.lesiones).map(([k, l]) => [k, l.nombre]), estado.ajustes.perfil.lesiones),
    casillas('gym', 'Días de gimnasio', dias, estado.ajustes.diasGym),
    casillas('cancha', 'Días de cancha', dias, estado.ajustes.diasCancha || []),
    h('label', { for: 'partido-rapido' }, 'Día de partido'), partido,
    h('p', { class: 'nota' }, 'Con estos datos se ajustan cargas, saltos y qué sesión toca. Se cambian después en Ajustes. Un principiante debe aprender la técnica con un entrenador presente.'),
    h('button', { class: 'pri', type: 'submit' }, 'Guardar'));
}

// ------------------------------------------------------------ sesión guiada
function sesionVista(estado) {
  const a = estado.activa;
  const total = a.pasos.length;
  const paso = a.pasos[a.idx];
  const ej = estado.prog.ejercicios[paso.id];
  const hechas = paso.hechas.length;
  const unidad = { reps: 'reps', s: 'segundos', m: 'metros', min: 'minutos' }[paso.unidad] || paso.unidad;
  const sug = ej.carga ? P.pesoSugerido(estado, paso.id, a.descarga, paso.reps) : null;
  const previo = paso.hechas[hechas - 1];
  const valor = {
    peso: previo ? previo.peso : paso.peso ?? sug?.peso ?? 0,
    reps: previo ? previo.reps : paso.elegido ?? paso.reps
  };
  const guardar = () => estado.guardarActiva();
  const ir = i => { a.idx = i; guardar(); estado.pintar(); scrollTo(0, 0); };

  const sesion = estado.prog.sesiones[a.sesion];
  const guiada = !!sesion.cronometrada;      // calentamiento de partido: un toque por bloque
  const conTiempo = !guiada && (paso.unidad === 's' || paso.unidad === 'min');
  const meta = dato((paso.unidad === 'reps' ? 'Reps' : unidad) + (paso.porLado ? ' / lado' : ''), valor.reps);
  const textoCrono = () => `⏱ Cronometrar ${num(valor.reps)} ${paso.unidad}`;
  const crono = conTiempo && h('button', { class: 'sec', type: 'button', disabled: !valor.reps,
    onclick: () => ponerReloj(estado, Math.round(valor.reps * (paso.unidad === 'min' ? 60 : 1)), ej.nombre,
      paso.porLado ? '¡Tiempo! Cambia de lado o marca la serie' : '¡Tiempo! Marca la serie') }, textoCrono());
  // Peso y repeticiones junto al botón «Serie lista», para no anotar a ciegas.
  const salto = ej.incremento || 2.5;
  const textoCarga = () => `${valor.peso > 0 ? num(valor.peso) + ' kg' : 'Sin peso'} × ${num(valor.reps)}${paso.unidad === 'reps' ? '' : ' ' + paso.unidad}`;
  const rotuloCarga = ej.carga && h('output', { class: 'carga-actual' }, textoCarga());
  const textoAproximacion = () => {
    const liviano = parte => Math.max(salto, Math.round(valor.peso * parte / salto) * salto);
    return valor.peso > salto * 2
      ? `Antes de la primera serie, sin cansarte: ${num(liviano(0.5))} kg × 8 y ${num(liviano(0.75))} kg × 4. No se anotan.`
      : 'Antes de la primera serie, haz 1 o 2 series suaves con poco peso. No se anotan.';
  };
  const aproximacion = paso.aproxima && ej.carga && !hechas && h('p', { class: 'indicacion' }, textoAproximacion());
  const anotar = campo => {
    if (campo === 'peso') paso.peso = valor.peso;
    else {
      paso.elegido = valor.reps;
      meta.querySelector('dd').textContent = String(valor.reps);
      if (crono) { crono.textContent = textoCrono(); crono.disabled = !valor.reps; }
    }
    if (rotuloCarga) rotuloCarga.textContent = textoCarga();
    if (aproximacion) aproximacion.textContent = textoAproximacion();
    guardar();
  };

  const entradas = {};
  const fijar = (campo, v) => {
    valor[campo] = Math.max(0, Math.round(v * 100) / 100);
    entradas[campo].value = valor[campo];
    anotar(campo);
  };
  const contador = (etiqueta, campo, paso_) => {
    entradas[campo] = h('input', { type: 'number', inputmode: 'decimal', min: 0, step: 'any', value: valor[campo], id: 'v-' + campo,
      onchange: e => fijar(campo, Number(e.target.value) || 0) });
    return h('div', { class: 'contador' }, h('label', { for: 'v-' + campo }, etiqueta),
      h('button', { type: 'button', 'aria-label': `Menos ${etiqueta}`, onclick: () => fijar(campo, valor[campo] - paso_) }, '−'), entradas[campo],
      h('button', { type: 'button', 'aria-label': `Más ${etiqueta}`, onclick: () => fijar(campo, valor[campo] + paso_) }, '+'));
  };

  const serieLista = async () => {
    if (ej.carga && !(valor.peso > 0) && previo?.peso !== 0
      && !await confirmar('Vas a anotar 0 kg', 'Si usaste peso, cancela y anótalo: así la app lo podrá sugerir la próxima vez.', 'Guardar sin peso')) return;
    paso.hechas.push({ peso: ej.carga ? valor.peso : 0, reps: valor.reps });
    guardar();
    const ultimo = a.idx === total - 1 && paso.hechas.length >= paso.series;
    if (paso.descanso > 0 && !ultimo) ponerReloj(estado, paso.descanso, 'Descanso');
    estado.pintar();
  };

  const puedeCambiar = (otra => !!otra && !P.vetado(estado, ej.alternativa, a.bienestar)
    && (!P.enCasa(a.lugar) || P.sirveEnCasa(otra, a.lugar)))(estado.prog.ejercicios[ej.alternativa]);

  const cambiar = async () => {
    const otra = estado.prog.ejercicios[ej.alternativa];
    if (!puedeCambiar) return;
    if (hechas && !await confirmar('Cambiar ejercicio', 'Se borrarán las series marcadas en este ejercicio.', 'Cambiar')) return;
    paso.id = ej.alternativa;
    P.adaptar(paso, otra);
    paso.hechas = [];
    delete paso.peso;
    delete paso.elegido;
    delete paso.lento;
    delete paso.aterrizaje;
    if (paso.ladoDebil) { paso.series -= 1; delete paso.ladoDebil; }
    guardar();
    estado.pintar();
  };

  const completo = hechas >= paso.series;
  const porSemana = a.n >= 5 ? ej.desdeSemana5 : ej.hastaSemana4;
  return [
    h('header', { class: 'cabecera sesion' },
      h('p', {}, `Sesión ${a.sesion} · ${paso.bloque} · ${a.idx + 1} de ${total}${a.fecha === P.hoy() ? '' : ` · del ${P.corta(a.fecha)}`}`),
      h('progress', { max: total, value: a.pasos.filter(p => p.hechas.length >= p.series).length, 'aria-label': 'Avance de la sesión' })),
    a.aligerada && h('p', { class: 'tarjeta atencion' }, a.porCarga ? 'Sesión con una serie menos: ayer la carga en cancha fue alta.' : 'Sesión aligerada según cómo llegas hoy: menos series y menor esfuerzo.'),
    a.bienestar?.dolor && h('p', { class: 'tarjeta atencion' }, textoDolor(estado.prog, a.bienestar)),
    a.idx === 0 && estado.prog.sesiones[a.sesion].nota && h('p', { class: 'nota' }, estado.prog.sesiones[a.sesion].nota),
    h('h1', { class: 'nombre-ej' }, ej.nombre),
    animacion(ej, h('div', { class: 'claves' },
      h('h2', { class: 'oculto' }, 'Claves técnicas'), h('ul', {}, ej.claves.map(c => h('li', {}, c))),
      h('p', {}, h('strong', {}, 'Error común: '), ej.error))),
    !guiada && h('dl', { class: 'datos' },
      dato('Series', paso.series),
      meta,
      dato('Descanso', paso.descanso ? `${paso.descanso} s` : '—'),
      dato('Esfuerzo', `${num(paso.rpe)}/10`)),
    !guiada && h('p', { class: 'nota esfuerzo' }, ej.notaEsfuerzo || (paso.unidad === 'reps' && paso.rpe >= 5
      ? `Esfuerzo ${num(paso.rpe)} de 10: termina cada serie pudiendo hacer unas ${Math.round(10 - paso.rpe)} repeticiones más.`
      : `Esfuerzo de 1 a 10: 1 es muy suave y 10 es el máximo.`)),
    porSemana && h('p', { class: 'indicacion' }, porSemana),
    paso.ladoDebil && h('p', { class: 'indicacion' }, `La última serie es solo hacia la ${paso.ladoDebil}: en tu test saltas menos hacia ese lado.`),
    paso.lento && h('p', { class: 'indicacion' }, 'Sin peso: baja en 3 segundos en cada repetición.'),
    paso.aterrizaje && h('p', { class: 'indicacion' }, paso.aterrizaje === 'encadena'
      ? 'Al caer, vuelve a saltar sin pausa. En el último, quédate quieto.'
      : 'Al aterrizar, quédate quieto 2 segundos antes de seguir.'),
    !guiada && h('div', { class: 'tarjeta' },
      ej.carga && h('p', { class: 'ultima' }, sug
        ? `Última vez: ${num(sug.ultimo)} kg (${P.corta(sug.fecha)}). Sugerido: ${num(sug.peso)} kg, ${sug.motivo}.`
        : 'Primera vez: elige un peso cómodo y anótalo.'),
      h('div', { class: 'contadores' }, ej.carga && contador('Peso (kg)', 'peso', salto), contador(unidad, 'reps', 1)),
      aproximacion,
      crono,
      ej.reaccion && h('button', { class: 'sec', type: 'button', onclick: () => senales(estado, valor.reps, ej.reaccion === 'arranque') },
        ej.reaccion === 'arranque' ? '⚡ Dar la salida' : '⚡ Iniciar señales'),
      completo && h('button', { class: 'sec', type: 'button', onclick: serieLista }, `✔ ${hechas} ${hechas === 1 ? 'serie hecha' : 'series hechas'} · añadir otra`),
      hechas > 0 && h('button', { class: 'enlace', type: 'button', onclick: () => { paso.hechas.pop(); guardar(); quitarReloj(estado); estado.pintar(); } }, 'Deshacer última serie'),
      completo && paso.sensacion && h('button', { class: 'enlace', type: 'button', onclick: () => { paso.sensacion = null; guardar(); estado.pintar(); } },
        `Sensación: ${{ facil: 'fácil', bien: 'bien', duro: 'muy duro' }[paso.sensacion]} · cambiar`)),
    bloqueVideo(paso.id),
    puedeCambiar
      && h('button', { class: 'sec', type: 'button', onclick: cambiar }, `⇄ Cambiar por: ${estado.prog.ejercicios[ej.alternativa]?.nombre || '—'}`),
    h('div', { class: 'fila navegar' },
      h('button', { class: 'sec', type: 'button', disabled: a.idx === 0, onclick: () => ir(a.idx - 1) }, '‹ Anterior'),
      a.idx < total - 1
        ? h('button', { class: completo ? 'pri' : 'sec', type: 'button', onclick: () => ir(a.idx + 1) }, 'Siguiente ›')
        : h('button', { class: 'pri', type: 'button', onclick: () => terminar(estado) }, 'Terminar sesión')),
    h('div', { class: 'fila' },
      h('button', { class: 'enlace', type: 'button', onclick: () => listaPasos(estado, ir) }, 'Ver toda la sesión'),
      a.idx < total - 1 && h('button', { class: 'enlace', type: 'button', onclick: () => terminar(estado) }, 'Terminar ahora'),
      h('button', { class: 'enlace peligro', type: 'button', onclick: () => descartar(estado) }, 'Descartar')),
    barraFija()
  ];

  // La acción que toca ahora, siempre al alcance del pulgar.
  function barraFija() {
    let contenido;
    if (!completo && guiada) {
      // Con el reloj en marcha, sus botones bastan.
      if (a.reloj?.bloque === a.idx) return null;
      contenido = h('button', { class: 'pri grande', type: 'button', onclick: () => {
        ponerReloj(estado, paso.reps * 60, ej.nombre, '¡Tiempo! Sigue con lo próximo', a.idx);
        estado.pintar();
      } }, `▶ Empezar · ${paso.reps} min`);
    } else if (!completo) contenido = [
      ej.carga && h('div', { class: 'carga-rapida' },
        h('button', { type: 'button', class: 'sec', 'aria-label': 'Menos peso', onclick: () => fijar('peso', valor.peso - salto) }, '−'),
        rotuloCarga,
        h('button', { type: 'button', class: 'sec', 'aria-label': 'Más peso', onclick: () => fijar('peso', valor.peso + salto) }, '+')),
      h('button', { class: 'pri grande', type: 'button', onclick: serieLista }, `Serie lista (${hechas + 1} de ${paso.series})`)
    ];
    else if (paso.bloque !== 'Calentamiento' && !sesion.extra && !paso.sensacion) contenido = h('fieldset', { class: 'sensacion' }, h('legend', {}, '¿Cómo se sintió?'),
      [['facil', 'Fácil'], ['bien', 'Bien'], ['duro', 'Muy duro']].map(([v, t]) => h('button', {
        type: 'button', class: 'sec', onclick: () => { paso.sensacion = v; guardar(); estado.pintar(); } }, t)));
    else if (a.idx < total - 1) contenido = h('button', { class: 'pri grande', type: 'button', onclick: () => ir(a.idx + 1) }, 'Siguiente ejercicio ›');
    else contenido = h('button', { class: 'pri grande', type: 'button', onclick: () => terminar(estado) }, 'Terminar sesión');
    return h('div', { class: 'accion-fija' }, contenido);
  }
}

const dato = (t, v) => h('div', {}, h('dt', {}, t), h('dd', {}, String(v)));

function textoDolor(prog, b) {
  const nombres = (b.zonas || []).map(z => prog.lesiones[z]?.nombre.toLowerCase()).filter(Boolean);
  return `${nombres.length ? `Indicaste dolor en ${nombres.join(', ')}: se quitaron los saltos y los ejercicios que cargan esa zona.` : 'Indicaste dolor: se quitaron los saltos.'} Si duele al moverte, detente y consulta a un profesional.`;
}

function listaPasos(estado, ir) {
  let cerrar;
  cerrar = dialogo('Sesión completa', h('ol', { class: 'lista-pasos' }, estado.activa.pasos.map((p, i) =>
    h('li', {}, h('button', { class: 'enlace', type: 'button', onclick: () => { cerrar(); ir(i); } },
      `${p.hechas.length >= p.series ? '✔ ' : ''}${estado.prog.ejercicios[p.id].nombre} (${p.hechas.length}/${p.series})`)))));
}

async function terminar(estado) {
  const a = estado.activa;
  const faltan = a.pasos.filter(p => p.hechas.length < p.series).length;
  const series = a.pasos.reduce((n, p) => n + p.hechas.length, 0);
  if (!series) return aviso('Marca al menos una serie antes de terminar.');
  const parcial = P.avanceDe(a.pasos) < P.MINIMO_HECHA;
  if (faltan && !await confirmar('Terminar sesión', `Quedan ${faltan} ejercicios sin completar.${parcial ? ' Se guardará como parcial y la sesión seguirá pendiente.' : ''}`, 'Guardar')) return;
  await registrar(estado);
}

async function registrar(estado) {
  const a = estado.activa;
  const faltan = a.pasos.some(p => p.hechas.length < p.series);
  const series = a.pasos.reduce((n, p) => n + p.hechas.length, 0);
  const minutos = Math.max(1, Math.round((Date.now() - a.inicio) / 60000));
  const registro = {
    id: `${a.fecha}-${a.sesion}-${a.inicio}`, sesion: a.sesion, lunes: a.lunes, fecha: a.fecha, inicio: a.inicio,
    lugar: a.lugar, ciclo: a.ciclo, n: a.n, descarga: a.descarga, completa: !faltan, avance: P.avanceDe(a.pasos), bienestar: a.bienestar, aligerada: a.aligerada,
    ejercicios: a.pasos.filter(p => p.hechas.length).map(p => ({ id: p.id, tipo: p.tipo, series: p.series, reps: p.reps, hechas: p.hechas, sensacion: p.sensacion }))
  };
  await db.guardar('sesiones', registro);
  estado.sesiones.push(registro);
  quitarReloj(estado);
  estado.activa = null;
  await estado.guardarActiva();
  estado.pintar();
  // En una sesión guardada días después, la duración no significa nada.
  const unidadHecha = estado.prog.sesiones[a.sesion].cronometrada ? 'bloque' : 'serie';
  dialogo('¡Sesión guardada!', [h('p', {}, `${series} ${series === 1 ? unidadHecha : unidadHecha + 's'}${minutos < 360 ? ` en ${minutos} min` : ''}.`),
    h('p', { class: 'nota' }, 'Si anotaste algo mal, corrígelo en Progreso → Mis sesiones.')], [{ texto: 'Cerrar', clase: 'pri' }]);
}
