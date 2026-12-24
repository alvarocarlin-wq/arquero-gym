// Reglas del programa: fechas, calendario semanal, cargas y progresión.
export const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export function iso(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function fecha(s) { const [a, m, d] = s.split('-').map(Number); return new Date(a, m - 1, d); }
export function sumar(s, n) { const d = fecha(s); d.setDate(d.getDate() + n); return iso(d); }
export const diaSemana = s => (fecha(s).getDay() + 6) % 7;            // 0 = lunes
export const lunesDe = s => sumar(s, -diaSemana(s));
export const hoy = () => iso(new Date());
export const corta = s => fecha(s).toLocaleDateString('es', { day: 'numeric', month: 'short' });

export function infoSemana(estado, lunes) {
  const idx = Math.round((fecha(lunes) - fecha(lunesDe(estado.ajustes.fechaInicio))) / 6048e5);
  return { idx, lunes, ciclo: Math.floor(idx / 8) + 1, n: (((idx % 8) + 8) % 8) + 1 };
}

export function config(estado, lunes) {
  const a = estado.ajustes;
  return estado.semanas[lunes] || { lunes, cancha: a.diasCancha || [], partido: a.partido, gym: a.diasGym, pretemporada: false, porDefecto: true };
}

const esPartido = (estado, f) => config(estado, lunesDe(f)).partido === diaSemana(f);

export function distancias(estado, f) {
  let hasta = 99, desde = 99;
  for (let i = 0; i < 8; i++) if (esPartido(estado, sumar(f, i))) { hasta = i; break; }
  for (let i = 1; i < 8; i++) if (esPartido(estado, sumar(f, -i))) { desde = i; break; }
  return { hasta, desde };
}

export function permitidas({ hasta, desde }) {
  if (hasta === 0) return [];
  if (hasta === 1) return ['B'];
  if (desde === 1) return ['B', 'M'];
  if (hasta === 2) return ['B', 'C'];
  return ['A', 'B', 'C'];
}

// Una sesión cuenta como hecha desde el 70 % de las series (sin contar el calentamiento).
export const MINIMO_HECHA = 0.7;
export const cuenta = s => s.avance === undefined || s.avance >= MINIMO_HECHA;
export const hecha = (estado, lunes, clave) => estado.sesiones.find(s => s.lunes === lunes && s.sesion === clave && cuenta(s));

export function avanceDe(pasos) {
  const propios = pasos.filter(p => p.tipo !== 'calentamiento');
  const total = propios.reduce((n, p) => n + p.series, 0);
  return total ? propios.reduce((n, p) => n + Math.min(p.hechas.length, p.series), 0) / total : 1;
}

// Estimación: 40 s por serie y por lado, más los descansos y 45 s para cambiar de ejercicio
// (20 s en el calentamiento y en las rutinas sin máquinas) y 2 min para las series de aproximación.
export const minutos = pasos => Math.round(pasos.reduce((t, p) => {
  const trabajo = p.unidad === 'min' ? p.reps * 60 : 40 * (p.porLado ? 2 : 1);
  return t + p.series * (trabajo + p.descanso) + (p.tipo === 'calentamiento' || p.corto ? 20 : 45) + (p.aproxima ? 120 : 0);
}, 0) / 60);

// Si la sesión no cabe en el tiempo, recorta de menor a mayor impacto hasta que quepa.
export function recortar(pasos, limite) {
  if (!limite) return pasos;
  const recortes = [
    p => p.tipo === 'accesorio' && { descanso: Math.min(p.descanso, 45) },
    p => p.tipo === 'principal' && { descanso: Math.min(p.descanso, 75) },
    p => p.tipo === 'accesorio' && !p.protegido && { series: Math.min(p.series, 2) },
    p => p.opcional && null,
    p => p.tipo === 'principal' && { series: Math.min(p.series, 3) },
    p => (p.tipo === 'potencia' || p.tipo === 'salto') && { series: Math.min(p.series, 3), descanso: Math.min(p.descanso, 60) },
    p => p.tipo === 'principal' && { descanso: Math.min(p.descanso, 60) },
    p => p.prescindible && null,
    p => p.tipo === 'principal' && { series: Math.min(p.series, 2) }
  ];
  let actual = pasos;
  for (const regla of recortes) {
    if (minutos(actual) <= limite) break;
    actual = actual.flatMap(p => {
      const cambio = regla(p);
      return cambio === null ? [] : [{ ...p, ...cambio }];
    });
  }
  return actual;
}

// Una alternativa puede medirse distinto (segundos en vez de metros, o por lado).
export function adaptar(paso, ej) {
  if ('porLado' in ej) paso.porLado = ej.porLado;
  if (ej.unidad) { paso.unidad = ej.unidad; paso.reps = ej.reps; }
  return paso;
}

// Devuelve, para los 7 días, qué sesión de gimnasio corresponde.
// «supuestas» son sesiones de semanas futuras que se dan por hechas al mostrar el programa.
export function planSemana(estado, lunes, supuestas = []) {
  const cfg = config(estado, lunes);
  const dias = DIAS.map((nombre, i) => {
    const f = sumar(lunes, i);
    return {
      nombre, fecha: f, cancha: cfg.cancha.includes(i), partido: cfg.partido === i,
      gym: cfg.gym.includes(i), sesion: null,
      hechas: estado.sesiones.filter(s => s.fecha === f && GIMNASIO.includes(s.sesion)), ...distancias(estado, f)
    };
  });
  const realizadas = new Set(estado.sesiones.filter(s => s.lunes === lunes && cuenta(s)).map(s => s.sesion));
  const actual = lunes === lunesDe(hoy());
  const libres = dias.filter(d => d.gym && !d.hechas.length && !(actual && d.fecha < hoy()) && !d.partido);
  const faltan = ['A', 'B', 'C'].filter(k => !realizadas.has(k));

  // Semanas desde la última vez de cada sesión (máximo 4): con pocos días, gana la más atrasada.
  const atraso = k => Math.min(4, ...[...estado.sesiones, ...supuestas].filter(s => s.sesion === k && cuenta(s) && s.lunes < lunes)
    .map(s => Math.round((fecha(lunes) - fecha(s.lunes)) / 6048e5)));

  // Las piernas pesadas (A) se alejan de la cancha cuando queda otro día libre donde quepan.
  const sinCancha = libres.some(d => !d.cancha && permitidas(d).includes('A'));

  // Prueba todas las combinaciones y se queda con la mejor.
  let mejor = { puntos: -1, plan: [] };
  (function probar(i, plan, usadas, puntos) {
    if (i === libres.length) { if (puntos > mejor.puntos) mejor = { puntos, plan: [...plan] }; return; }
    const d = libres[i];
    for (const k of [...permitidas(d), null]) {
      if (k && k !== 'M' && (!faltan.includes(k) || usadas.has(k))) continue;
      let p = 0;
      if (k && k !== 'M') p = 100 + atraso(k) * 20 + (k === 'A' ? Math.min(d.hasta, 7) * 3 - i - (sinCancha && d.cancha ? 40 : 0) : k === 'C' ? -Math.abs(i - 2) : -Math.abs(i - 1));
      else if (k === 'M') p = 1;
      if (k && k !== 'M') usadas.add(k);
      plan[i] = k;
      probar(i + 1, plan, usadas, puntos + p);
      if (k && k !== 'M') usadas.delete(k);
    }
  })(0, [], new Set(), 0);
  libres.forEach((d, i) => { d.sesion = mejor.plan[i] || (d.hasta > 1 ? 'M' : null); });

  const pendientes = faltan.filter(k => !dias.some(d => d.sesion === k));
  return { cfg, dias, pendientes };
}

const medio = v => Math.round(v * 2) / 2;

export const perfilEdad = (prog, edad) => prog.edades.find(e => edad <= e.hasta) || prog.edades[prog.edades.length - 1];

// Compara el último salto lateral de cada lado. Sobre 10 % se refuerza el corto (regla práctica).
export function compararLados(saltos) {
  const ultimo = tipo => saltos.filter(s => s.tipo === tipo).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id - b.id).pop();
  const izq = ultimo('lateral_izq'), der = ultimo('lateral_der');
  if (!izq || !der) return null;
  const a = izq.valor ?? izq.cm, b = der.valor ?? der.cm;
  const dif = Math.round(Math.abs(a - b) / Math.max(a, b) * 100);
  return { izq: a, der: b, dif, lado: dif > 10 ? (a < b ? 'izquierda' : 'derecha') : null };
}

// Arma la lista de ejercicios de una sesión con series, repeticiones y esfuerzo ajustados.
export const enCasa = lugar => lugar === 'casa' || lugar === 'mochila';
export const sirveEnCasa = (ej, lugar) => !!(ej.casa || (lugar === 'mochila' && ej.mochila));
export const GIMNASIO = ['A', 'B', 'C', 'M'];

// Lesiones del perfil más las zonas que duelen hoy.
const zonas = (estado, dolor = []) => [...new Set([...estado.ajustes.perfil.lesiones, ...dolor])]
  .map(l => estado.prog.lesiones[l]).filter(Boolean);

export function construirSesion(estado, clave, lunes, f, lugar = estado.ajustes.lugar, dolor = []) {
  const prog = estado.prog, perfil = estado.ajustes.perfil;
  const info = infoSemana(estado, lunes);
  const semana = prog.semanas[info.n - 1];
  const pre = config(estado, lunes).pretemporada;
  const nivel = prog.niveles[perfil.nivel] || prog.niveles.principiante;
  const edad = perfilEdad(prog, perfil.edad || 18);
  const lesiones = zonas(estado, dolor);
  const { hasta } = distancias(estado, f);
  const vispera = hasta === 1;
  const sesion = prog.sesiones[clave];
  // Las rutinas de partido no usan implementos ni dependen de dónde se entrena.
  if (sesion.extra) lugar = null;
  const items = [
    ...(clave === 'M' || sesion.extra ? [] : prog.calentamiento.map(e => ({ ...e, bloque: 'Calentamiento', tipo: 'calentamiento' }))),
    ...sesion.bloques.flatMap(b => b.ejercicios.map(e => ({ ...e, bloque: b.nombre })))
  ].filter(it => pre || !it.soloPretemporada);
  // En los ciclos pares cambian algunos ejercicios por variantes, solo en el gimnasio.
  const variantes = info.ciclo % 2 === 0 && !enCasa(lugar) ? prog.ciclo2 || {} : {};

  const pasos = [];
  for (const it of items) {
    const propio = variantes[it.id] || it.id;
    let id = (edad.reemplazar || {})[propio] || propio;
    let porLesion = false;
    const sustituir = () => { for (const l of lesiones) if (l.reemplazar[id]) { id = l.reemplazar[id]; porLesion = true; } };
    sustituir();
    if (lesiones.some(l => l.quitar.includes(id))) continue;
    if (enCasa(lugar)) {
      id = (lugar === 'mochila' && prog.mochila[id]) || prog.casa[id] || id;
      // Hay lesiones que piden otra variante solo para lo que se hace en casa.
      for (const l of lesiones) if (l.enCasa?.[id]) id = l.enCasa[id];
      sustituir();
      if (lesiones.some(l => l.quitar.includes(id)) || !sirveEnCasa(prog.ejercicios[id], lugar)) continue;
    }
    if (hasta === 2 && id === 'nordico') continue;
    if (pasos.some(p => p.id === id && p.bloque === it.bloque)) continue;

    let { series, reps, rpe } = it;
    // En casa, un salto que reemplaza a un lanzamiento se trata como salto.
    const tipo = enCasa(lugar) && it.tipo === 'potencia' && prog.ejercicios[id].impacto ? 'salto' : it.tipo;
    const fijo = it.tipo === 'calentamiento' || it.tipo === 'movilidad';
    if (!fijo) {
      if (it.progresion) [series, reps] = prog.progresiones[it.progresion][info.n - 1];
      else if (it.tipo === 'principal') { series = semana.series; reps = semana.reps + (it.reps - 8); }
      else if (it.tipo === 'salto') {
        series = semana.descarga ? 2 : it.series;
        reps = Math.max(2, Math.round(it.reps * semana.saltos * edad.factorSaltos * (pre ? prog.pretemporada.factorSaltos : 1)));
      } else if (semana.series <= 2) series = Math.min(it.series, 2);
      if (pre && !semana.descarga && it.tipo !== 'accesorio') series += prog.pretemporada.seriesExtra;
      rpe = it.rpe + (semana.rpe - 7) + nivel.rpeExtra + (pre ? prog.pretemporada.rpeExtra : 0);
      rpe = Math.max(3, medio(Math.min(rpe, nivel.rpeMax, edad.rpeMax)));
      if (vispera) { series = Math.min(series, 2); rpe = Math.max(3, rpe - 1); }
    }
    const ej = prog.ejercicios[id];
    // Un reemplazo sin peso se hace con más repeticiones y bajando lento.
    const lento = !fijo && id !== it.id && !!ej.altas && !ej.unidad;
    if (lento) { series = Math.min(series, 3); reps = semana.repsSinPeso || reps; }
    const paso = {
      id, bloque: it.bloque, tipo, series, reps, rpe, unidad: it.unidad || 'reps',
      porLado: !!it.porLado, descanso: it.descanso, opcional: !!it.opcional, hechas: [], sensacion: null,
      ...(it.progresion && { protegido: true }), ...(lento && { lento: true }), ...(sesion.extra && { corto: true }), ...(it.previo && { previo: true }), ...(it.prescindible && { prescindible: true }),
      ...(tipo === 'salto' && { aterrizaje: semana.encadena && ej.encadena && !edad.aterrizajeQuieto ? 'encadena' : 'quieto' })
    };
    // Un sustituto por lesión nunca hereda la dosis completa; algunas lesiones fijan la suya.
    if (porLesion && !fijo && id !== it.id) { paso.series = Math.min(paso.series, 3); paso.rpe = Math.min(paso.rpe, 6); }
    for (const l of lesiones) {
      const d = l.dosis?.[id];
      if (d) Object.assign(paso, { series: fijo ? d.series : Math.min(paso.series, d.series), reps: d.reps, rpe: Math.min(paso.rpe, d.rpe) });
    }
    pasos.push(id === it.id ? paso : adaptar(paso, prog.ejercicios[id]));
  }
  // El primer ejercicio de fuerza con peso lleva series de aproximación.
  const primero = pasos.find(p => p.tipo === 'principal' && prog.ejercicios[p.id].carga);
  if (primero) primero.aproxima = true;
  // En pretemporada se permiten 15 minutos más.
  const limite = sesion.extra ? 0 : estado.ajustes.minutos ?? 60;
  const listos = recortar(pasos, limite && limite + (pre ? 15 : 0));
  // El lado que salta menos hace una serie más, salvo en descarga o la víspera. Va después del recorte.
  const lado = clave === 'C' && !semana.descarga && !vispera && compararLados(estado.saltos)?.lado;
  // Si una lesión deja solo la preparación, no hay rutina que hacer.
  if (listos.every(p => p.previo)) return [];
  return lado ? listos.map(p => p.id === 'salto_lateral' ? { ...p, series: p.series + 1, ladoDebil: lado } : p) : listos;
}

// Control de bienestar: cada respuesta vale 0 (bien), 1 (regular) o 2 (mal).
export function evaluarBienestar(b) {
  if (!b) return { aligerar: false, sinSaltos: false };
  const valores = [b.sueno, b.cansancio, b.musculos];
  return { aligerar: valores.includes(2) || valores.reduce((a, v) => a + v, 0) >= 2, sinSaltos: !!b.dolor };
}

// ¿Está prohibido por la edad, una lesión o el dolor de hoy?
export function vetado(estado, id, bienestar) {
  const prog = estado.prog, perfil = estado.ajustes.perfil;
  if ((perfilEdad(prog, perfil.edad || 18).reemplazar || {})[id]) return true;
  if (zonas(estado, bienestar?.zonas).some(l => l.quitar.includes(id) || l.reemplazar[id])) return true;
  return !!(bienestar?.dolor && prog.ejercicios[id]?.evitarConDolor);
}

// Una serie menos, sin tocar calentamiento ni movilidad. La serie extra del lado corto se quita primero.
export const unaSerieMenos = pasos => pasos.map(p => {
  if (p.tipo === 'calentamiento' || p.tipo === 'movilidad') return p;
  const { ladoDebil, ...resto } = p;
  return { ...resto, series: Math.max(1, p.series - (ladoDebil ? 2 : 1)) };
});

export function aplicarBienestar(pasos, b, prog) {
  const { aligerar, sinSaltos } = evaluarBienestar(b);
  return pasos
    // Con dolor articular los jumping jacks del calentamiento pasan a marcha; los demás saltos se quitan.
    .map(p => sinSaltos && p.id === 'jumping_jacks' ? { ...p, id: 'marcha' } : p)
    .filter(p => !(sinSaltos && (p.tipo === 'salto' || prog?.ejercicios[p.id]?.evitarConDolor)))
    .map(p => !aligerar || p.tipo === 'calentamiento' || p.tipo === 'movilidad' ? p
      : { ...unaSerieMenos([p])[0], rpe: Math.max(3, p.rpe - 1) });
}

// Historial de un ejercicio, del más antiguo al más nuevo.
export function historial(estado, id) {
  return estado.sesiones
    .flatMap(s => s.ejercicios.filter(e => e.id === id && e.hechas.length).map(e => ({ ...e, fecha: s.fecha, inicio: s.inicio, descarga: s.descarga || s.aligerada })))
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.inicio - b.inicio);
}

export const pesoMax = e => Math.max(0, ...e.hechas.map(h => h.peso || 0));

// Peso equivalente al cambiar de repeticiones (fórmula de Epley).
const equivalente = (peso, reps) => peso * (30 + reps) / 30;
const completa = e => e.hechas.length >= e.series && e.hechas.every(x => x.reps >= e.reps);
const comoda = e => e.sensacion === 'facil' || e.sensacion === 'bien';

export function pesoSugerido(estado, id, descarga, reps) {
  const h = historial(estado, id).filter(e => pesoMax(e) > 0);
  if (!h.length) return null;
  const ult = h[h.length - 1];
  const normales = h.filter(e => !e.descarga);
  const normal = normales[normales.length - 1] || ult;
  const ej = estado.prog.ejercicios[id] || {};
  const inc = ej.incremento || 2.5;
  const base = pesoMax(normal);
  let peso = base, motivo = 'repite el último peso';

  if (!ej.sinSubida && !ej.unidad && reps && normal.reps && reps !== normal.reps) {
    // Cambiaron las repeticiones: se convierte el peso, redondeando hacia abajo si sube.
    const exacto = equivalente(base, normal.reps) / equivalente(1, reps);
    peso = exacto > base
      ? Math.max(base, Math.floor(exacto / inc + 1e-9) * inc)
      : Math.max(inc, Math.round(exacto / inc) * inc);
    // Si debía bajar de forma clara, el redondeo no puede dejarlo igual.
    if (exacto < base * 0.95 && peso >= base) peso = Math.max(inc, base - inc);
    motivo = `ajustado a ${reps} repeticiones`;
  } else if (!ej.sinSubida && !descarga) {
    // Si un solo salto de peso es más del 10 %, se piden 3 sesiones en vez de 2.
    const hacen = inc > base * 0.1 ? 3 : 2;
    const ultimas = normales.slice(-hacen);
    const nivel = e => equivalente(pesoMax(e), e.reps);
    if (ultimas.length === hacen && ultimas.every(e => completa(e) && comoda(e) && nivel(e) >= nivel(normal) * 0.98)) {
      peso = base + inc;
      motivo = `${hacen} veces completo: sube`;
    }
  }
  if (descarga) { peso = Math.max(inc, Math.round(peso * 0.9 / inc) * inc); motivo = 'semana de descarga'; }
  return { ultimo: pesoMax(ult), peso, motivo, fecha: ult.fecha };
}
