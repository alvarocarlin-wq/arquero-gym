import * as db from '../db.js';
import * as P from '../plan.js';
import { h, num, aviso, confirmar, plegable, desplegar } from '../ui.js';
import { bajando, imcDe, DEFICIT, IMC_PISO } from '../cuerpo.js';

const COMIDAS = { d: 'Desayuno', a: 'Almuerzo', c: 'Colación', e: 'Colación 2', n: 'Cena' };
// Comidas que se pueden dejar fuera del día (el almuerzo se mantiene siempre).
const NUNCA = { d: '¿Nunca tomas desayuno?', c: '¿Nunca tomas colación?', n: '¿Nunca cenas?' };
const PESTANAS = { hoy: 'Hoy', semana: 'Semana', compras: 'Compras', mios: 'Mis alimentos' };
let pestana = 'hoy', tipoElegido = null;   // { fecha, tipo }: la elección vale solo por el día

export function tipoDe(estado, f) {
  const lunes = P.lunesDe(f), i = P.diaSemana(f);
  const d = P.planSemana(estado, lunes).dias[i];
  if (d.partido) return 'partido';
  if (P.distancias(estado, f).hasta === 1) return 'vispera';
  if (d.cancha) return 'cancha';
  return d.gym || d.sesion || d.hechas.length ? 'gimnasio' : 'descanso';
}

const PERFIL = { peso: null, estatura: null, alergias: [], fuera: [], propios: [], ayuno: 'no', cuidado: false, creatina: false, pesos: [], bebidas: [], sinComidas: [], sexo: '', cintura: null, objetivo: 'mantener', meta: null };
export const perfilDe = estado => ({ ...PERFIL, ...estado.comidaPerfil });
export const anotarPerfil = (estado, p) => {
  estado.comidaPerfil = p;
  return db.guardar('kv', { k: 'perfil-comida', v: p });
};
export const guardarPerfil = async (estado, p) => {
  await anotarPerfil(estado, p);
  estado.pintar();
};
const marcaDe = (estado, f) => ({ agua: 0, hechos: [], cambios: {}, libres: [], saltadas: [], bebidas: {}, comido: {}, ...estado.comida['comida-' + f] });
const guardarMarca = async (estado, f, m) => {
  estado.comida['comida-' + f] = m;
  await db.guardar('kv', { k: 'comida-' + f, v: m });
  estado.pintar();
};

// ---------- menú armado con los alimentos disponibles
function disponibles(n, perfil) {
  const todos = [...n.alimentos, ...perfil.propios];
  return todos.filter(a => !a.oculto && !perfil.fuera.includes(a.id) && !(a.alergia || []).some(x => perfil.alergias.includes(x)));
}

function rellenar(plato, hay, turno) {
  const de = grupo => hay.filter(a => a.grupo === grupo);
  const usados = [];
  let ok = true;
  for (const u of plato.usa) {
    if (u.startsWith('{')) continue;
    if (hay.some(a => a.id === u)) usados.push(u); else ok = false;
  }
  const texto = plato.texto.replace(/\{([vfk])\}/g, (_, g) => {
    // {k} es una verdura para cocinar.
    const lista = de(g === 'f' ? 'fruta' : 'verdura').filter(a => g !== 'k' || !a.crudo);
    if (!lista.length) { ok = false; return ''; }
    const a = lista[turno % lista.length];
    usados.push(a.id);
    return a.nombre.toLowerCase();
  });
  return ok ? { id: plato.id, texto: texto[0].toUpperCase() + texto.slice(1), usados } : null;
}

// Plato de reserva cuando ninguno calza: combina un alimento de cada grupo.
function libreArmado(comida, hay, turno) {
  const grupos = comida === 'd' || comida === 'c' ? ['proteina', 'carbo', 'fruta'] : ['proteina', 'carbo', 'verdura'];
  const partes = grupos.map(g => hay.filter(a => a.grupo === g)).filter(l => l.length).map(l => l[turno % l.length]);
  if (!partes.length) return { id: '', texto: 'Marca alimentos en «Mis alimentos»', usados: [] };
  const texto = partes.map(a => a.nombre.toLowerCase()).join(' + ');
  return { id: 'armado', texto: texto[0].toUpperCase() + texto.slice(1), usados: partes.map(a => a.id) };
}

function opciones(estado, f, tipo, comida) {
  const n = estado.nutricion, hay = disponibles(n, perfilDe(estado));
  const turno = P.diaSemana(f) + 'dacne'.indexOf(comida);
  const liviano = tipo === 'vispera' || tipo === 'partido';
  const momento = comida === 'e' ? 'c' : comida;
  return n.platos.filter(x => x.comida === momento && !(liviano && x.pesado)).map(x => rellenar(x, hay, turno)).filter(Boolean);
}

function menuDelDia(estado, f, tipo = tipoDe(estado, f)) {
  const n = estado.nutricion, perfil = perfilDe(estado), marca = marcaDe(estado, f);
  const lunes = P.lunesDe(f);
  let antes = 0;
  for (let i = 0; i < P.diaSemana(f); i++) if (tipoDe(estado, P.sumar(lunes, i)) === tipo) antes++;
  const base = n.menu[tipo][antes % n.menu[tipo].length];
  const armar = (c, evitar) => {
    const lista = opciones(estado, f, tipo, c);
    const elegido = lista.find(x => x.id === marca.cambios[c]) || lista.find(x => x.id === base[c]) ||
      lista.find(x => x.id !== evitar) || lista[0] || libreArmado(c, disponibles(n, perfil), P.diaSemana(f));
    return { comida: c, lista, ...elegido };
  };
  const fuera = sinComidasDe(estado);
  const menu = ['d', 'a', 'c', 'n'].filter(c => !fuera.includes(c)).map(c => armar(c));
  // Quien no toma colación tampoco recibe una segunda: se agrandan las porciones.
  return porcionar(estado, tipo, menu, fuera.includes('c') ? null : () => armar('e', menu.find(m => m.comida === 'c').id));
}

// Menores y quienes han tenido problemas con la alimentación no sacan comidas del día.
export const sinComidasDe = estado => conEnergia(estado) ? perfilDe(estado).sinComidas : [];

// ---------- porciones de cada comida según el día y la meta
// Se prueban combinaciones de carbohidrato, proteína y aceite, y queda la más cercana a la meta.
function porcionar(estado, tipo, menu, otraColacion) {
  const lista = alimentosTodos(estado), perfil = perfilDe(estado);
  const de = id => lista.find(a => a.id === id);
  const conAceite = !perfil.fuera.includes('aceite');
  const clase = a => a.grupo === 'carbo' ? 'carbo'
    : a.grupo === 'proteina' && !(a.alergia || []).includes('lacteos') ? 'proteina' : 'resto';
  const armar = (comidas, q) => comidas.map(m => {
    const porciones = Object.fromEntries(m.usados.map(id => [id, de(id) ? q[clase(de(id))] : 1]));
    if (conAceite && q.aceite && (m.comida === 'a' || m.comida === 'n')) porciones.aceite = q.aceite;
    return { ...m, porciones };
  });
  const suma = comidas => comidas.reduce((t, m) => {
    for (const [id, v] of Object.entries(m.porciones)) {
      const a = de(id);
      if (a) for (const k in t) t[k] += (a[k] || 0) * v;
    }
    return t;
  }, { kcal: 0, prot: 0, carb: 0 });

  const o = objetivos(estado, tipo);
  // Sin meta de calorías (menor de edad, datos incompletos) se usan las porciones del tipo de día.
  if (!o?.kcal) return armar(menu, { carbo: { descanso: 1, gimnasio: 2, cancha: 2, vispera: 2.5, partido: 2.5 }[tipo], proteina: 1, resto: 1, aceite: 0.5 });

  const mejor = (comidas, maxCarbo = 2.5, restos = [1]) => {
    let elegida = null;
    for (const carbo of [0.5, 1, 1.5, 2, 2.5, 3].filter(x => x <= maxCarbo)) for (const proteina of [0.5, 1, 1.5, 2]) for (const aceite of [0, 0.5, 1]) for (const resto of restos) {
      const r = armar(comidas, { carbo, proteina, aceite, resto }), s = suma(r);
      const error = Math.abs(s.kcal - o.kcal) / o.kcal + 0.8 * Math.max(0, o.prot - s.prot) / o.prot
        + 0.5 * Math.max(0, s.prot - 1.15 * o.prot) / o.prot + 0.3 * Math.abs(s.carb - o.carb) / o.carb
        + 0.02 * (carbo - 1.5) ** 2 + 0.01 * (proteina - 1) ** 2 + 0.005 * (aceite - 0.5) ** 2 + 0.01 * (resto - 1) ** 2;
      if (!elegida || error < elegida.error) elegida = { comidas: r, error, kcal: s.kcal };
    }
    return elegida;
  };
  // Con pocas comidas, si ni así alcanza, se agranda también el resto del plato.
  const llenar = comidas => {
    const grande = mejor(comidas, 3);
    return o.kcal - grande.kcal > 250 ? mejor(comidas, 3, [1, 1.5, 2]) : grande;
  };
  const base = mejor(menu);
  if (o.kcal - base.kcal <= 200) return base.comidas;
  if (!otraColacion) return llenar(menu).comidas;
  // La segunda colación va antes de la cena.
  const cena = menu.findIndex(m => m.comida === 'n');
  const conColacion = cena < 0 ? [...menu, otraColacion()] : [...menu.slice(0, cena), otraColacion(), ...menu.slice(cena)];
  const cinco = mejor(conColacion);
  // Solo si aun así falta mucho se agranda la porción de carbohidrato.
  return (o.kcal - cinco.kcal > 250 ? llenar(conColacion) : cinco).comidas;
}

const FRACCIONES = { 0.25: '¼', 0.5: '½', 0.75: '¾' };
const cantidad = x => { const entero = Math.floor(x), f = FRACCIONES[x - entero]; return f ? `${entero || ''}${f}` : num(x); };
const plural = w => w.endsWith('ión') ? w.slice(0, -3) + 'iones' : /[aeiouáéíóú]$/.test(w) ? w + 's' : w + 'es';

// «1 puño cocido» × 2½ se lee «2½ puños cocidos».
function medidaDe(porcion, v) {
  const m = porcion.match(/^(½|¼|\d+) (.+)$/);
  if (v === 1 || !m) return v === 1 ? porcion : `${cantidad(v)} × ${porcion}`;
  const base = m[1] === '½' ? 0.5 : m[1] === '¼' ? 0.25 : Number(m[1]);
  const total = base * v;
  let resto = m[2];
  // Solo cambia la medida; «cocido» o «cocida» concuerda con el alimento.
  if (total > 1 && base <= 1) resto = resto.replace(/^\S+/, plural).replace(/ (cocid[oa])$/, ' ($1)');
  if (total <= 1 && base > 1) resto = resto.split(' ').map(w => w.replace(/s$/, '')).join(' ');
  return `${cantidad(total)} ${resto}`;
}

function detalle(estado, porciones) {
  const lista = alimentosTodos(estado);
  return Object.entries(porciones).map(([id, v]) => {
    const a = lista.find(x => x.id === id);
    return a ? `${a.nombre}: ${medidaDe(a.porcion || '1 porción', v)}` : null;
  }).filter(Boolean).join(' · ');
}

// ---------- pantalla
export function comidaVista(estado) {
  const n = estado.nutricion;
  const chips = h('div', { class: 'chips pestanas' }, Object.entries(PESTANAS).map(([k, t]) => h('button', {
    type: 'button', class: k === pestana ? 'activo' : '', 'aria-pressed': String(k === pestana),
    onclick: () => { pestana = k; estado.pintar(); } }, t)));
  const vista = { hoy: vistaHoy, semana: vistaSemana, compras: vistaCompras, mios: vistaMios }[pestana];
  return [
    h('header', { class: 'cabecera' }, h('h1', {}, 'Comida'), h('p', {}, 'Según tu día')),
    chips,
    vista(estado),
    h('p', { class: 'nota' }, n.aviso)
  ].flat(Infinity);
}

// La comida que corresponde a la hora: es la única que aparece abierta.
export const comidaDe = hora => hora < 11 ? 'd' : hora < 16 ? 'a' : hora < 19 ? 'c' : 'n';

function vistaHoy(estado) {
  const n = estado.nutricion, perfil = perfilDe(estado);
  const hoy = P.hoy(), marca = marcaDe(estado, hoy);
  const real = tipoDe(estado, hoy), tipo = tipoElegido?.fecha === hoy ? tipoElegido.tipo : real, dia = n.dias[tipo];
  const adulto = estado.ajustes.perfil.edad >= 18;
  const selector = h('select', { id: 'tipo-dia', 'aria-label': 'Tipo de día', onchange: e => { tipoElegido = { fecha: hoy, tipo: e.target.value }; estado.pintar(); } },
    Object.entries(n.dias).map(([k, d]) => h('option', { value: k }, d.nombre + (k === real ? ' (hoy)' : ''))));
  selector.value = tipo;
  const menu = menuDelDia(estado, hoy, tipo);
  const o = perfil.cuidado ? null : objetivos(estado, tipo);
  const totalMenu = menu.reduce((t, m) => t + Object.entries(m.porciones)
    .reduce((s, [id, v]) => s + (alimentosTodos(estado).find(a => a.id === id)?.kcal || 0) * v, 0), 0);
  const fuera = sinComidasDe(estado);
  const habitos = (adulto && perfil.creatina ? [...n.diario, 'Creatina (3 a 5 g)'] : n.diario).filter(t => !(t === 'Desayuné' && fuera.includes('d')));
  const libres = libresSemana(estado, hoy);
  // Las comidas fuera del día igual se muestran, por si una vez se hacen.
  const tarjetas = ['d', 'a', 'c', 'e', 'n'].map(c => menu.find(m => m.comida === c)
    || (fuera.includes(c) ? { comida: c, fuera: true, lista: [], usados: [], porciones: {}, texto: '' } : null)).filter(Boolean);
  // Se abre la comida de la hora, o la que sigue si esa no se hace.
  const orden = ['d', 'a', 'c', 'n'];
  const ahora = orden.slice(orden.indexOf(comidaDe(new Date().getHours()))).find(c => !fuera.includes(c));
  const respondidas = tarjetas.filter(m => !m.fuera && (marca.saltadas.includes(m.comida) || marca.libres.includes(m.comida) || Object.keys(marca.comido[m.comida] || {}).length)).length;

  return [
    selector,
    tarjetaEnergia(estado, tipo, adulto),
    tarjetaBebidas(estado, tipo, adulto),
    tarjetaAyuno(estado, tipo, adulto),
    h('section', { class: 'tarjeta' }, h('h2', {}, 'Mis comidas'),
      h('p', { class: 'nota' }, `Toca una comida y anota qué comiste, o marca «No comí». Llevas ${respondidas} de ${tarjetas.filter(m => !m.fuera).length}.`),
      tarjetas.map(m => tarjetaPlato(estado, m, marca, tipo, ahora)),
      libres > 0 && h('p', { class: 'nota' }, `Comidas libres esta semana: ${libres}. Lo recomendable son 1 o 2, sin compensar después.`)),
    h('section', { class: 'tarjeta' }, h('h2', {}, 'Mis hábitos de hoy'),
      habitos.map(t => h('label', { class: 'opcion ancha' },
        h('input', { type: 'checkbox', checked: marca.hechos.includes(t), onchange: e => {
          marca.hechos = e.target.checked ? [...marca.hechos, t] : marca.hechos.filter(x => x !== t);
          guardarMarca(estado, hoy, marca);
        } }), h('span', {}, t)))),
    plegable('comida-guia', h('h2', {}, 'Consejos y plato'), [
      !perfil.cuidado && [h('h3', {}, 'Tu día en números'),
        o ? h('p', {}, h('strong', {}, `En todo el día: unos ${o.prot} g de proteína y ${o.kcal ? `${o.carb} g de carbohidratos, con ${o.grasa} g de grasa` : `${o.carb} g de carbohidratos`}.`))
          : h('p', { class: 'nota' }, 'Anota tu peso en Ajustes para ver los gramos del día.'),
        o?.kcal && h('p', { class: 'nota' }, `El menú sugerido, completo, suma unas ${num(Math.round(totalMenu / 50) * 50)} kcal; la meta son ${num(o.kcal)}.`)],
      h('h3', {}, dia.nombre), h('ul', {}, dia.consejos.map(c => h('li', {}, c))),
      h('h3', {}, 'El plato del arquero'), n.plato.map(x => [h('h4', {}, x.titulo), h('p', {}, x.texto)])
    ])
  ];
}

// Una comida plegada es una línea: cómo va y qué comiste (o la idea para ella).
function tarjetaPlato(estado, m, marca, tipo, ahora) {
  const hoy = P.hoy(), c = m.comida, nombre = COMIDAS[c].toLowerCase();
  const libre = marca.libres.includes(c), saltada = marca.saltadas.includes(c);
  const lista = alimentosTodos(estado);
  const puestos = Object.entries(marca.comido[c] || {}).map(([id, v]) => [lista.find(a => a.id === id), v]).filter(([a]) => a);
  const kcal = Math.round(puestos.reduce((t, [a, v]) => t + (a.kcal || 0) * v, 0));
  const anotado = puestos.length > 0;
  const comoVa = anotado ? (conEnergia(estado) ? `✔ ${num(kcal)} kcal` : '✔ Anotado')
    : saltada ? 'No comí' : libre ? 'Libre' : m.fuera ? 'No tomo' : 'Sin anotar';
  const linea = anotado ? puestos.map(([a]) => a.nombre).join(', ')
    : saltada ? 'No comiste' : libre ? 'Comida libre' : m.fuera ? 'No está en tu día' : `Idea: ${m.texto}`;

  const guardar = () => guardarMarca(estado, hoy, marca);
  const sin = id => id !== c;
  const saltar = si => {
    marca.saltadas = si ? [...marca.saltadas, c] : marca.saltadas.filter(sin);
    if (si) marca.libres = marca.libres.filter(sin);
    guardar();
  };
  const ponerLibre = si => {
    marca.libres = si ? [...marca.libres, c] : marca.libres.filter(sin);
    if (si) { marca.saltadas = marca.saltadas.filter(sin); avisarLibre(estado, hoy, tipo); }
    guardar();
  };
  // Dejar una comida fuera (o volver a incluirla) vale para todos los días.
  const fuera = si => {
    const perfil = perfilDe(estado);
    marca.saltadas = marca.saltadas.filter(sin);
    estado.comida['comida-' + hoy] = marca;
    db.guardar('kv', { k: 'comida-' + hoy, v: marca });
    guardarPerfil(estado, { ...perfil, sinComidas: si ? [...perfil.sinComidas, c] : perfil.sinComidas.filter(sin) });
  };
  const boton = (texto, clase, al) => h('button', { class: clase, type: 'button', onclick: al }, texto);
  const picker = loComido(estado, m, puestos, kcal);

  let cuerpo;
  if (anotado) cuerpo = [picker, boton(libre ? 'Quitar comida libre' : 'Era comida libre', 'enlace', () => ponerLibre(!libre))];
  else if (saltada) cuerpo = [
    h('p', { class: 'nota' }, 'Quedó anotado.'),
    boton('Deshacer', 'sec', () => saltar(false)),
    conEnergia(estado) && !m.fuera && NUNCA[c] && boton(`${NUNCA[c]} Sacarlo de mi día`, 'enlace', () => fuera(true))
  ];
  else if (libre) cuerpo = [
    h('p', {}, 'Comida libre: disfrútala. Si quieres, anota qué fue.'),
    picker,
    boton('Quitar comida libre', 'enlace', () => ponerLibre(false))
  ];
  else if (m.fuera) cuerpo = [
    h('p', { class: 'nota' }, 'Fuera de tu día: la energía se reparte en las otras comidas.'),
    tipo === 'partido' && c === 'd' && h('p', { class: 'nota atencion' }, 'Hoy hay partido: si juegas en la mañana, come algo antes.'),
    h('h3', {}, 'Si hoy sí comiste'),
    picker,
    boton('Volver a incluir en mi día', 'enlace', () => fuera(false))
  ];
  else cuerpo = [
    // La idea ya está en el título: aquí van las cantidades.
    h('p', { class: 'nota' }, detalle(estado, m.porciones)),
    m.lista.length > 1 && h('button', { class: 'enlace', type: 'button', 'aria-label': `Otra idea para ${nombre}`, onclick: () => {
      const i = m.lista.findIndex(x => x.id === m.id);
      marca.cambios = { ...marca.cambios, [c]: m.lista[(i + 1) % m.lista.length].id };
      guardar();
    } }, '⇄ Otra idea'),
    h('h3', {}, '¿Qué comiste?'),
    picker
  ];
  // Sin nada anotado, las respuestas rápidas van primero.
  const rapidas = !anotado && !saltada && !libre && !m.fuera && h('div', { class: 'rapidas' },
    m.usados.length > 0 && boton('Comí la idea', 'pri', () => anotarComida(estado, c, { ...m.porciones })),
    boton('No comí', 'sec', () => saltar(true)),
    hayLoDeAyer(estado, c) && boton('Lo de ayer', 'sec', () => anotarComida(estado, c, { ...loDeAyer(estado, c) })),
    boton('Comida libre', 'sec', () => ponerLibre(true)));
  if (rapidas) cuerpo.splice(cuerpo.length - 1, 0, rapidas, h('p', { class: 'nota' }, 'O elige lo que comiste:'));

  return plegable(`comida-${hoy}-${c}`, h('span', { class: 'resumen-plato' },
    h('span', { class: 'etiqueta' }, COMIDAS[c], h('b', { class: comoVa === 'Sin anotar' ? 'pendiente' : null }, comoVa)),
    h('span', { class: anotado || libre ? 'plato-texto' : 'plato-texto idea' }, linea)), cuerpo,
  { abierto: c === ahora, clase: 'plato' });
}

// Cambia lo anotado en una comida de hoy; si comiste algo, deja de estar saltada.
function anotarComida(estado, c, alimentos) {
  const hoy = P.hoy(), marca = marcaDe(estado, hoy);
  marca.comido = { ...marca.comido, [c]: alimentos };
  if (Object.keys(alimentos).length) marca.saltadas = marca.saltadas.filter(x => x !== c);
  guardarMarca(estado, hoy, marca);
}
const loDeAyer = (estado, c) => marcaDe(estado, P.sumar(P.hoy(), -1)).comido[c] || {};
const hayLoDeAyer = (estado, c) => Object.keys(loDeAyer(estado, c)).some(id => alimentosTodos(estado).some(a => a.id === id));

// ---------- lo que se comió y sus calorías
const alimentosTodos = (estado) => [...estado.nutricion.alimentos, ...perfilDe(estado).propios];
const conEnergia = estado => estado.ajustes.perfil.edad >= 18 && !perfilDe(estado).cuidado;

// Los alimentos más anotados: primero los de esa comida y se completa con los demás.
export function frecuentes(estado, comida, max = 6) {
  const cuenta = {};
  for (const m of Object.values(estado.comida))
    for (const [c, alimentos] of Object.entries(m.comido || {}))
      for (const id of Object.keys(alimentos)) {
        cuenta[id] ||= [0, 0];
        if (c === comida) cuenta[id][0]++;
        cuenta[id][1]++;
      }
  const lista = alimentosTodos(estado), ya = marcaDe(estado, P.hoy()).comido[comida] || {};
  return Object.keys(cuenta).filter(id => !ya[id]).sort((a, b) => cuenta[b][0] - cuenta[a][0] || cuenta[b][1] - cuenta[a][1])
    .map(id => lista.find(a => a.id === id)).filter(a => a && !a.oculto).slice(0, max);
}

function loComido(estado, m, puestos, kcal) {
  const hoy = P.hoy(), marca = marcaDe(estado, hoy), c = m.comida;
  const lista = alimentosTodos(estado), comido = marca.comido[c] || {};
  const poner = (id, v) => {
    const nuevo = { ...comido, [id]: v };
    if (v <= 0) delete nuevo[id];
    anotarComida(estado, c, nuevo);
  };
  const habituales = frecuentes(estado, c);
  const elegir = h('select', { 'aria-label': `Agregar alimento a ${COMIDAS[c].toLowerCase()}`, onchange: e => { const id = e.target.value; if (id) poner(id, (comido[id] || 0) + 1); } },
    h('option', { value: '' }, puestos.length ? '+ Agregar otro alimento…' : '+ Buscar alimento…'),
    Object.entries(estado.nutricion.grupos).map(([g, titulo]) => h('optgroup', { label: titulo },
      lista.filter(a => a.grupo === g && !a.oculto).map(a => h('option', { value: a.id }, a.porcion ? `${a.nombre} (${a.porcion})` : a.nombre)))));

  return h('div', { class: 'comido' },
    puestos.map(([a, v]) => h('div', { class: 'bebida' },
      h('span', {}, a.nombre, h('small', {}, [a.porcion, conEnergia(estado) && (a.kcal ? `${Math.round(a.kcal * v)} kcal` : 'sin calorías')].filter(Boolean).join(' · '))),
      h('button', { class: 'sec', type: 'button', 'aria-label': `Quitar ${a.nombre}`, onclick: () => poner(a.id, v - 1) }, '−'),
      h('b', {}, num(v)),
      h('button', { class: 'sec', type: 'button', 'aria-label': `Sumar ${a.nombre}`, onclick: () => poner(a.id, v + 1) }, '+'))),
    habituales.length > 0 && [h('p', { class: 'nota' }, 'Frecuentes'), h('div', { class: 'chips' }, habituales.map(a =>
      h('button', { type: 'button', 'aria-label': `Agregar ${a.nombre}`, onclick: () => poner(a.id, (comido[a.id] || 0) + 1) }, a.nombre)))],
    elegir,
    puestos.length > 0 && [conEnergia(estado) && h('p', { class: 'nota' }, `${COMIDAS[c]}: ${kcal} kcal aprox.`),
      h('button', { class: 'enlace', type: 'button', onclick: () => anotarComida(estado, c, {}) }, 'Borrar lo anotado')]);
}

export function consumo(estado, f) {
  const marca = marcaDe(estado, f), lista = alimentosTodos(estado);
  const total = { kcal: 0, prot: 0, carb: 0 };
  for (const comida of Object.values(marca.comido)) for (const [id, v] of Object.entries(comida)) {
    const a = lista.find(x => x.id === id);
    if (a) for (const k in total) total[k] += (a[k] || 0) * v;
  }
  for (const b of [...estado.nutricion.bebidas, ...perfilDe(estado).bebidas]) total.kcal += (b.kcal || 0) * (marca.bebidas[b.id] || 0);
  for (const k in total) total[k] = Math.round(total[k]);
  return total;
}

// Bebidas con alcohol y sus calorías en los «dias» que parten en «desde».
export function alcoholEn(estado, desde, dias) {
  const bebidas = [...estado.nutricion.bebidas, ...perfilDe(estado).bebidas].filter(b => b.alcohol);
  // La cerveza que se anotó como alimento, antes de tener su propio contador.
  const comida = estado.nutricion.alimentos.find(a => a.id === 'cerveza');
  let n = 0, kcal = 0;
  const sumar = (v, k) => { n += v; kcal += v * (k || 0); };
  for (let i = 0; i < dias; i++) {
    const marca = marcaDe(estado, P.sumar(desde, i));
    for (const b of bebidas) sumar(marca.bebidas[b.id] || 0, b.kcal);
    for (const c of Object.values(marca.comido)) sumar(c.cerveza || 0, comida?.kcal);
  }
  return { n, kcal: Math.round(kcal) };
}

// La víspera y el día de partido no se recorta.
const conDeficit = (estado, tipo) => bajando(estado, perfilDe(estado)) && tipo !== 'vispera' && tipo !== 'partido';

// Mifflin-St Jeor por un factor según el día. Es una estimación.
function meta(estado, tipo) {
  const p = perfilDe(estado), edad = estado.ajustes.perfil.edad;
  if (!p.peso || !p.estatura || !p.sexo) return null;
  const basal = 10 * p.peso + 6.25 * p.estatura - 5 * edad + (p.sexo === 'h' ? 5 : -161);
  const mantener = basal * estado.nutricion.actividad[tipo];
  const kcal = conDeficit(estado, tipo) ? Math.max(basal, mantener - DEFICIT) : mantener;
  return Math.round(kcal / 50) * 50;
}

// Proteína según el peso (con tope si el peso es alto para la estatura), 25 % de grasa y el resto carbohidratos.
export function objetivos(estado, tipo) {
  const p = perfilDe(estado);
  if (!p.peso) return null;
  const referencia = p.estatura ? Math.min(p.peso, 27 * (p.estatura / 100) ** 2) : p.peso;
  const prot = Math.round(referencia * (bajando(estado, p) ? 2 : 1.6));
  const kcal = conEnergia(estado) ? meta(estado, tipo) : null;
  if (!kcal) {
    const [desde, hasta] = estado.nutricion.carbos[tipo];
    return { kcal: null, prot, carb: `${Math.round(referencia * desde)} a ${Math.round(referencia * hasta)}` };
  }
  const grasa = Math.round(kcal * 0.25 / 9);
  return { kcal, prot, grasa, carb: Math.round((kcal - prot * 4 - grasa * 9) / 4 / 5) * 5 };
}

function tarjetaEnergia(estado, tipo, adulto) {
  if (!adulto) return h('section', { class: 'tarjeta' }, h('p', {}, 'El conteo de calorías está disponible solo para mayores de 18 años. Antes de eso, que lo vea un nutricionista.'));
  if (perfilDe(estado).cuidado) return null;
  const hay = consumo(estado, P.hoy()), tope = meta(estado, tipo), o = objetivos(estado, tipo);
  const falta = tope - hay.kcal, alcohol = alcoholEn(estado, P.hoy(), 1).kcal;
  return h('section', { class: 'tarjeta' }, h('h2', {}, 'Energía de hoy'),
    h('p', {}, h('b', { class: 'cifra-energia' }, num(hay.kcal)), tope ? ` de ${num(tope)} kcal` : ' kcal anotadas'),
    tope ? [
      h('progress', { max: tope, value: Math.min(hay.kcal, tope), 'aria-label': 'Calorías consumidas respecto del objetivo' }),
      h('p', {}, h('strong', {}, falta > 0 ? `Te faltan unas ${num(falta)} kcal.` : `Ya llegaste (${num(-falta)} kcal sobre lo estimado).`),
        ` Proteína ${hay.prot} de ${o.prot} g · carbohidratos ${hay.carb} de ${o.carb} g.`)
    ] : [h('p', {}, 'Para saber cuánto te falta, anota sexo, peso y estatura en Ajustes.'),
      h('a', { class: 'boton sec', href: '#ajustes', onclick: () => desplegar('ajustes-cuerpo') }, 'Anotar en Ajustes ›')],
    alcohol > 0 && h('p', { class: 'nota' }, `Incluye unas ${num(alcohol)} kcal de alcohol, que no reemplazan una comida.`),
    h('p', { class: 'nota' }, `Aproximado (15 % o más de margen), ${conDeficit(estado, tipo) ? 'para bajar de forma gradual' : 'para mantener el peso'}. No cuenta lo que no anotes.`));
}

function tarjetaAyuno(estado, tipo, adulto) {
  const perfil = perfilDe(estado), a = estado.nutricion.ayuno[perfil.ayuno];
  if (!a || !adulto || perfil.cuidado) return null;
  const impide = sinAyuno(perfil);
  const trasPartido = P.distancias(estado, P.hoy()).desde === 1;
  const toca = !impide && !trasPartido && a.dias.includes(tipo);
  return h('section', { class: toca ? 'tarjeta' : 'tarjeta atencion' },
    h('h2', {}, `Ayuno ${a.nombre}`),
    h('p', {}, impide || (toca ? `Hoy puedes comer ${a.horario}. Junta las comidas en ese horario sin comer menos en total.`
      : trasPartido ? 'Ayer hubo partido: hoy come a tus horarios normales para recuperarte.' : 'Hoy no hagas ayuno: come a tus horarios normales.')),
    toca && h('p', { class: 'nota' }, 'Si te sientes débil, mareado o rindes menos, déjalo.'));
}

// Motivo por el que no corresponde ofrecer ayuno, o nada si se puede.
function sinAyuno(p) {
  const imc = imcDe(p);
  if (!imc) return 'Anota peso y estatura en Ajustes antes de usar el ayuno.';
  return imc <= IMC_PISO ? 'Con tu peso actual no se recomienda hacer ayuno.' : null;
}

function tarjetaBebidas(estado, tipo, adulto) {
  const perfil = perfilDe(estado), hoy = P.hoy(), marca = marcaDe(estado, hoy), ayer = marcaDe(estado, P.sumar(hoy, -1));
  const lista = [{ id: 'agua', nombre: 'Agua (vaso)', ml: 250, cafeina: 0 }, ...[...estado.nutricion.bebidas, ...perfil.bebidas].filter(x => adulto || !x.adulto)];
  const cuantas = id => id === 'agua' ? marca.agua : marca.bebidas[id] || 0;
  const poner = (id, v) => {
    if (id === 'agua') marca.agua = v; else marca.bebidas = { ...marca.bebidas, [id]: v };
    guardarMarca(estado, hoy, marca);
  };
  // El alcohol no cuenta como líquido para hidratarse.
  const ml = lista.reduce((t, x) => t + (x.alcohol ? 0 : x.ml * cuantas(x.id)), 0);
  const cafeina = lista.reduce((t, x) => t + x.cafeina * cuantas(x.id), 0);
  const entrena = ['gimnasio', 'cancha', 'partido'].includes(tipo);
  const meta = perfil.peso ? Math.round((perfil.peso * 35 + (entrena ? 750 : 0)) / 100) * 100 : null;
  const tope = adulto ? 400 : perfil.peso ? Math.round(perfil.peso * 3) : null;
  const litros = v => `${num(Math.round(v / 100) / 10)} L`;
  // «Igual que ayer» repite lo que se toma a diario, nunca el alcohol.
  const conAlcohol = bebidas => Object.entries(bebidas).filter(([id]) => lista.find(x => x.id === id)?.alcohol);
  const sinAlcohol = bebidas => Object.entries(bebidas).filter(([id]) => !lista.find(x => x.id === id)?.alcohol);
  const vacio = !ml, hayAyer = ayer.agua > 0 || sinAlcohol(ayer.bebidas).some(([, v]) => v > 0);

  const nombre = h('input', { type: 'text', id: 'bebida-nombre', maxlength: 30, placeholder: 'Ej.: kombucha', required: true });
  const tam = h('input', { type: 'number', id: 'bebida-ml', min: 30, max: 2000, inputmode: 'numeric', value: 250, required: true });
  const mg = h('input', { type: 'number', id: 'bebida-mg', min: 0, max: 400, inputmode: 'numeric', value: 0 });
  const cal = h('input', { type: 'number', id: 'bebida-kcal', min: 0, max: 1500, inputmode: 'numeric', value: 0 });
  const conGrado = h('input', { type: 'checkbox' });
  const fila = x => h('div', { class: 'bebida' },
    h('span', {}, x.nombre, x.kcal > 0 && conEnergia(estado) && h('small', {}, `${x.kcal} kcal`)),
    h('button', { class: 'sec', type: 'button', 'aria-label': `Quitar ${x.nombre}`, disabled: !cuantas(x.id), onclick: () => poner(x.id, cuantas(x.id) - 1) }, '−'),
    h('b', {}, String(cuantas(x.id))),
    h('button', { class: 'sec', type: 'button', 'aria-label': `Sumar ${x.nombre}`, onclick: () => poner(x.id, cuantas(x.id) + 1) }, '+'));
  const deCerveza = x => x.cerveza || x.alcohol;
  const semana = alcoholEn(estado, P.lunesDe(hoy), 7), deHoy = alcoholEn(estado, hoy, 1).n;
  const ojo = estado.ajustes.golpe ? 'Con un golpe en la cabeza sin alta médica, nada de alcohol.'
    : tipo === 'vispera' ? 'Mañana hay partido: hoy mejor sin alcohol.'
    : tipo === 'partido' ? 'Antes de jugar, nada de alcohol. Después, primero agua y comida.'
    : deHoy >= 3 ? 'Varias en un mismo día empeoran el sueño y la recuperación.' : null;

  const otras = lista.slice(1).filter(x => !deCerveza(x)), cervezas = lista.filter(deCerveza);
  return h('section', { class: 'tarjeta' }, h('h2', {}, 'Lo que tomé hoy'),
    h('p', {}, h('b', { class: 'cifra-energia' }, litros(ml)), meta ? ` de ${litros(meta)}. Con calor, más.` : ' de líquido'),
    h('div', { class: 'agua' },
      h('button', { class: 'sec', type: 'button', 'aria-label': 'Quitar un vaso de agua', disabled: !marca.agua, onclick: () => poner('agua', marca.agua - 1) }, '−'),
      h('button', { class: 'pri', type: 'button', onclick: () => poner('agua', marca.agua + 1) }, `+ 1 vaso de agua (${marca.agua})`)),
    tope && cafeina > tope && h('p', { class: 'nota atencion' }, 'Pasaste el máximo recomendado de cafeína. Sigue con agua.'),
    vacio && hayAyer && h('button', { class: 'sec', type: 'button', onclick: () => {
      marca.agua = ayer.agua; marca.bebidas = Object.fromEntries([...sinAlcohol(ayer.bebidas), ...conAlcohol(marca.bebidas)]); guardarMarca(estado, hoy, marca);
    } }, 'Igual que ayer'),
    deHoy > 0 && ojo && h('p', { class: 'nota atencion' }, ojo),
    adulto && plegable('comida-cerveza', h('span', {}, `Cerveza y alcohol · esta semana: ${semana.n}${semana.n && conEnergia(estado) ? ` (unas ${num(semana.kcal)} kcal)` : ''}`), [
      !deHoy && ojo && h('p', { class: 'nota atencion' }, ojo),
      cervezas.map(fila),
      h('ul', { class: 'nota' },
        h('li', {}, 'No cuenta como líquido para hidratarte.'),
        h('li', {}, 'Después de entrenar o jugar, primero agua, proteína y carbohidratos: el alcohol frena la recuperación del músculo.'),
        h('li', {}, 'Ninguna cantidad es del todo segura: mientras menos, mejor. Las calorías cambian según la marca.'))
    ], { clase: 'sub-plegable', abierto: deHoy > 0 }),
    plegable('comida-bebidas', h('span', {}, `Otras bebidas${cafeina ? ` · cafeína ${cafeina} mg` : ''}`), [
      tope && h('p', { class: 'nota' }, `Cafeína aproximada: ${cafeina} de un máximo de ${tope} mg.`),
      otras.map(fila),
      h('details', {}, h('summary', {}, 'Agregar otra bebida'),
        h('form', { onsubmit: e => {
          e.preventDefault();
          const t = nombre.value.trim();
          if (!t) return;
          guardarPerfil(estado, { ...perfil, bebidas: [...perfil.bebidas, { id: 'beb_' + Date.now().toString(36), nombre: t, ml: Number(tam.value) || 250, cafeina: Number(mg.value) || 0, kcal: Number(cal.value) || 0, ...(conGrado.checked && { alcohol: true, adulto: true }) }] });
        } },
          h('label', { for: 'bebida-nombre' }, 'Nombre'), nombre,
          h('label', { for: 'bebida-ml' }, 'Tamaño (ml)'), tam,
          h('label', { for: 'bebida-mg' }, 'Cafeína (mg), si la sabes'), mg,
          conEnergia(estado) && [h('label', { for: 'bebida-kcal' }, 'Calorías, si las sabes'), cal],
          adulto && h('label', { class: 'opcion' }, conGrado, h('span', {}, 'Tiene alcohol')),
          h('button', { class: 'sec', type: 'submit' }, 'Agregar')),
        perfil.bebidas.map(x => h('button', { class: 'enlace peligro', type: 'button', onclick: async () => {
          if (await confirmar('Borrar bebida', `¿Borrar ${x.nombre}?`, 'Borrar')) guardarPerfil(estado, { ...perfil, bebidas: perfil.bebidas.filter(y => y.id !== x.id) });
        } }, `Borrar ${x.nombre}`))),
      h('ul', { class: 'nota' },
        h('li', {}, 'El café, el mate y la bebida zero también suman líquido, pero que el agua sea la base.'),
        h('li', {}, 'Evita la cafeína en las 6 horas antes de dormir.'),
        h('li', {}, 'El mate o café muy caliente irrita: déjalo entibiar.'),
        tipo === 'partido' && h('li', {}, 'Antes de jugar, evita las bebidas con gas.'))
    ], { clase: 'sub-plegable' }));
}

function libresSemana(estado, f) {
  const lunes = P.lunesDe(f);
  return [0, 1, 2, 3, 4, 5, 6].reduce((t, i) => t + marcaDe(estado, P.sumar(lunes, i)).libres.length, 0);
}

function avisarLibre(estado, f, tipo) {
  if (tipo === 'vispera' || tipo === 'partido') aviso('Mejor dejar la comida libre para después del partido.');
  else if (libresSemana(estado, f) >= 2) aviso('Ya van 2 esta semana. Sigue con el menú sin compensar.');
}

const semana = estado => [0, 1, 2, 3, 4, 5, 6].map(i => {
  const f = P.sumar(P.lunesDe(P.hoy()), i), tipo = tipoDe(estado, f);
  return { f, i, tipo, menu: menuDelDia(estado, f, tipo) };
});

function vistaSemana(estado) {
  return semana(estado).map(d => h('details', { class: 'tarjeta', open: d.f === P.hoy() },
    h('summary', {}, h('strong', {}, `${P.DIAS[d.i]} ${P.corta(d.f)}`), h('span', {}, estado.nutricion.dias[d.tipo].nombre)),
    d.menu.map(m => h('p', {}, h('strong', {}, COMIDAS[m.comida] + ': '), marcaDe(estado, d.f).libres.includes(m.comida) ? 'Comida libre' : marcaDe(estado, d.f).saltadas.includes(m.comida) ? 'No comí' : m.texto))));
}

// Lo marcado vale por la semana: al empezar otra, la lista parte limpia.
export const marcadosDe = (estado, lunes) => estado.compras?.lunes === lunes ? estado.compras.marcados : [];
export const guardarCompras = (estado, lunes, marcados) => {
  estado.compras = { lunes, marcados };
  return db.guardar('kv', { k: 'compras', v: estado.compras });
};

function vistaCompras(estado) {
  const n = estado.nutricion, perfil = perfilDe(estado);
  const cuenta = {};
  for (const d of semana(estado)) for (const m of d.menu) for (const id of m.usados) cuenta[id] = (cuenta[id] || 0) + 1;
  const todos = [...n.alimentos, ...perfil.propios];
  const grupos = Object.entries(n.grupos).map(([g, titulo]) => ({ titulo, items: todos.filter(a => a.grupo === g && cuenta[a.id]) })).filter(g => g.items.length);
  const texto = grupos.map(g => `${g.titulo.toUpperCase()}\n` + g.items.map(a => `- ${a.nombre} (${cuenta[a.id]} ${cuenta[a.id] === 1 ? 'comida' : 'comidas'})`).join('\n')).join('\n\n');

  const lunes = P.lunesDe(P.hoy()), items = grupos.flatMap(g => g.items);
  const avance = h('p', { class: 'nota' });
  const limpiar = h('button', { class: 'enlace', type: 'button', onclick: async () => { await guardarCompras(estado, lunes, []); estado.pintar(); } }, 'Desmarcar todo');
  const contar = () => {
    const marcados = marcadosDe(estado, lunes), hechos = items.filter(a => marcados.includes(a.id)).length;
    avance.textContent = `${hechos} de ${items.length} marcados. Se limpia sola cada lunes.`;
    limpiar.disabled = !hechos;
  };
  contar();

  return h('section', { class: 'tarjeta' }, h('h2', {}, 'Lista de la semana'),
    avance,
    grupos.map(g => [h('h3', {}, g.titulo), g.items.map(a => h('label', { class: 'opcion ancha' },
      h('input', { type: 'checkbox', checked: marcadosDe(estado, lunes).includes(a.id), onchange: async e => {
        const antes = marcadosDe(estado, lunes).filter(x => x !== a.id);
        await guardarCompras(estado, lunes, e.target.checked ? [...antes, a.id] : antes);
        contar();
      } }), h('span', {}, `${a.nombre} · ${cuenta[a.id]} ${cuenta[a.id] === 1 ? 'comida' : 'comidas'}`)))]),
    limpiar,
    h('button', { class: 'sec', type: 'button', onclick: async () => {
      try {
        if (navigator.share) await navigator.share({ title: 'Lista de compras', text: texto });
        else { await navigator.clipboard.writeText(texto); aviso('Lista copiada'); }
      } catch (e) { if (e.name !== 'AbortError') aviso('No se pudo compartir la lista'); }
    } }, 'Compartir lista'));
}

function vistaMios(estado) {
  const n = estado.nutricion, perfil = perfilDe(estado);
  const adulto = estado.ajustes.perfil.edad >= 18;
  const cambiar = cambio => guardarPerfil(estado, { ...perfil, ...cambio });
  const alternar = (lista, v, si) => si ? [...lista, v] : lista.filter(x => x !== v);
  const casilla = (texto, marcada, al) => h('label', { class: 'opcion' },
    h('input', { type: 'checkbox', checked: marcada, onchange: e => al(e.target.checked) }), h('span', {}, texto));

  const nombre = h('input', { type: 'text', id: 'nuevo-alimento', maxlength: 30, placeholder: 'Ej.: betarraga' });
  // Sin grupo por defecto: una sopaipilla no debe quedar como verdura.
  const grupo = h('select', { id: 'nuevo-grupo', 'aria-label': 'Grupo del alimento' },
    h('option', { value: '' }, 'Elige el grupo…'),
    Object.entries(n.grupos).filter(([g]) => g !== 'extra').map(([g, t]) => h('option', { value: g }, t)));

  const kcal = h('input', { type: 'number', id: 'nuevo-kcal', min: 0, max: 1500, inputmode: 'numeric' });

  return [
    h('a', { class: 'boton sec', href: '#ajustes', onclick: () => desplegar('ajustes-cuerpo') }, 'Peso, evaluación y seguimiento en Ajustes ›'),
    conEnergia(estado) && h('section', { class: 'tarjeta' }, h('h2', {}, 'Comidas que hago'),
      h('p', { class: 'nota' }, 'Desmarca las que no acostumbras. El menú reparte la energía del día en las demás.'),
      h('fieldset', {}, [['d', 'Desayuno'], ['c', 'Colación'], ['n', 'Cena']].map(([c, t]) => casilla(t, !perfil.sinComidas.includes(c), si => cambiar({ sinComidas: alternar(perfil.sinComidas, c, !si) }))))),
    h('section', { class: 'tarjeta' }, h('h2', {}, 'Alergias'),
      h('fieldset', {}, Object.entries(n.alergias).map(([k, t]) => casilla(t, perfil.alergias.includes(k), si => cambiar({ alergias: alternar(perfil.alergias, k, si) })))),
      h('p', { class: 'nota' }, 'Revisa siempre las etiquetas. Los alimentos que agregues tú no se filtran por alergia.')),
    h('section', { class: 'tarjeta' }, h('h2', {}, 'Lo que hay en casa'),
      h('p', { class: 'nota' }, 'Desmarca lo que no comes o no tienes. El menú usa solo lo marcado.'),
      Object.entries(n.grupos).map(([g, t]) => [h('h3', {}, t), h('fieldset', {},
        [...n.alimentos, ...perfil.propios].filter(a => a.grupo === g && !a.oculto).map(a => {
          const vetado = (a.alergia || []).some(x => perfil.alergias.includes(x));
          return casilla(a.nombre + (vetado ? ' (alergia)' : ''), !vetado && !perfil.fuera.includes(a.id), si => cambiar({ fuera: alternar(perfil.fuera, a.id, !si) }));
        }))]),
      h('h3', {}, 'Agregar un alimento'),
      h('form', { onsubmit: e => {
        e.preventDefault();
        const t = nombre.value.trim();
        if (!t) return;
        if (!grupo.value) return aviso('Elige a qué grupo pertenece.');
        if ([...n.alimentos, ...perfil.propios].some(a => a.nombre.toLowerCase() === t.toLowerCase())) return aviso('Ese alimento ya está en la lista');
        cambiar({ propios: [...perfil.propios, { id: 'mio_' + Date.now().toString(36), nombre: t, grupo: grupo.value, kcal: Number(kcal.value) || 0 }] });
      } }, h('label', { for: 'nuevo-alimento' }, 'Nombre'), nombre, grupo,
        h('label', { for: 'nuevo-kcal' }, 'Calorías por porción, si las sabes'), kcal,
        h('button', { class: 'sec', type: 'submit' }, 'Agregar')),
      perfil.propios.map(a => h('button', { class: 'enlace peligro', type: 'button', onclick: async () => {
        if (await confirmar('Borrar alimento', `¿Borrar ${a.nombre}? Dejará de contarse en los días en que lo anotaste.`, 'Borrar')) cambiar({ propios: perfil.propios.filter(x => x.id !== a.id) });
      } }, `Borrar ${a.nombre}`))),
    h('section', { class: 'tarjeta' }, h('h2', {}, 'Ayuno y creatina'),
      !adulto ? h('p', {}, 'Disponibles solo para mayores de 18 años. Antes de eso, consulta a un médico o nutricionista.') : [
        casilla('He tenido problemas con la alimentación', perfil.cuidado, si => cambiar({ cuidado: si, ayuno: si ? 'no' : perfil.ayuno })),
        perfil.cuidado || sinAyuno(perfil) ? h('p', {}, perfil.cuidado ? 'No se ofrece ayuno. Conversa tu alimentación con un profesional.' : sinAyuno(perfil)) : [
          h('label', { for: 'ayuno' }, 'Ayuno intermitente'),
          (() => {
            const s = h('select', { id: 'ayuno', onchange: e => cambiar({ ayuno: e.target.value }) },
              h('option', { value: 'no' }, 'No hacer ayuno'), Object.entries(n.ayuno).map(([k, a]) => h('option', { value: k }, a.nombre)));
            s.value = perfil.ayuno;
            return s;
          })(),
          h('p', { class: 'nota' }, 'Nunca en la víspera ni el día del partido. La evidencia en deportistas es débil.')],
        casilla('Tomo creatina (recordármelo)', perfil.creatina, si => cambiar({ creatina: si })),
        h('p', { class: 'nota' }, 'Creatina monohidrato, 3 a 5 g al día, idealmente con sello antidopaje. Puede subir algo el peso por agua.')
      ])
  ];
}
