import * as db from '../db.js';
import * as P from '../plan.js';
import { h, num, aviso } from '../ui.js';

const COMIDAS = { d: 'Desayuno', a: 'Almuerzo', c: 'Colación', n: 'Cena' };
const PESTANAS = { hoy: 'Hoy', semana: 'Semana', compras: 'Compras', mios: 'Mis alimentos' };
let pestana = 'hoy', tipoElegido = null;

export function tipoDe(estado, f) {
  const lunes = P.lunesDe(f), i = P.diaSemana(f);
  const d = P.planSemana(estado, lunes).dias[i];
  if (d.partido) return 'partido';
  if (P.distancias(estado, f).hasta === 1) return 'vispera';
  if (d.cancha) return 'cancha';
  return d.gym || d.sesion || d.hechas.length ? 'gimnasio' : 'descanso';
}

const PERFIL = { peso: null, estatura: null, alergias: [], fuera: [], propios: [], ayuno: 'no', cuidado: false, creatina: false, pesos: [] };
const perfilDe = estado => ({ ...PERFIL, ...estado.comidaPerfil });
const guardarPerfil = async (estado, p) => {
  estado.comidaPerfil = p;
  await db.guardar('kv', { k: 'perfil-comida', v: p });
  estado.pintar();
};
const marcaDe = (estado, f) => ({ agua: 0, hechos: [], cambios: {}, libres: [], ...estado.comida['comida-' + f] });
const guardarMarca = async (estado, f, m) => {
  estado.comida['comida-' + f] = m;
  await db.guardar('kv', { k: 'comida-' + f, v: m });
  estado.pintar();
};

// ---------- menú armado con los alimentos disponibles
function disponibles(n, perfil) {
  const todos = [...n.alimentos, ...perfil.propios];
  return todos.filter(a => !perfil.fuera.includes(a.id) && !(a.alergia || []).some(x => perfil.alergias.includes(x)));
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
  const turno = P.diaSemana(f) + 'dacn'.indexOf(comida);
  const liviano = tipo === 'vispera' || tipo === 'partido';
  return n.platos.filter(x => x.comida === comida && !(liviano && x.pesado)).map(x => rellenar(x, hay, turno)).filter(Boolean);
}

function menuDelDia(estado, f, tipo = tipoDe(estado, f)) {
  const n = estado.nutricion, perfil = perfilDe(estado), marca = marcaDe(estado, f);
  const lunes = P.lunesDe(f);
  let antes = 0;
  for (let i = 0; i < P.diaSemana(f); i++) if (tipoDe(estado, P.sumar(lunes, i)) === tipo) antes++;
  const base = n.menu[tipo][antes % n.menu[tipo].length];
  return Object.keys(COMIDAS).map(c => {
    const lista = opciones(estado, f, tipo, c);
    const elegido = lista.find(x => x.id === marca.cambios[c]) || lista.find(x => x.id === base[c]) || lista[0] ||
      libreArmado(c, disponibles(n, perfil), P.diaSemana(f));
    return { comida: c, lista, ...elegido };
  });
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

function vistaHoy(estado) {
  const n = estado.nutricion, perfil = perfilDe(estado);
  const hoy = P.hoy(), marca = marcaDe(estado, hoy);
  const real = tipoDe(estado, hoy), tipo = tipoElegido || real, dia = n.dias[tipo];
  const adulto = estado.ajustes.perfil.edad >= 18;
  const selector = h('select', { id: 'tipo-dia', 'aria-label': 'Tipo de día', onchange: e => { tipoElegido = e.target.value; estado.pintar(); } },
    Object.entries(n.dias).map(([k, d]) => h('option', { value: k }, d.nombre + (k === real ? ' (hoy)' : ''))));
  selector.value = tipo;
  const por = n.porciones[tipo];
  const menu = menuDelDia(estado, hoy, tipo);
  const habitos = adulto && perfil.creatina ? [...n.diario, 'Creatina (3 a 5 g)'] : n.diario;

  return [
    selector,
    tarjetaAyuno(estado, tipo, adulto),
    h('section', { class: 'tarjeta' }, h('h2', {}, 'Menú'), menu.map(m => {
      const libre = marca.libres.includes(m.comida);
      return h('div', { class: 'plato' },
        h('p', { class: 'etiqueta' }, COMIDAS[m.comida]),
        h('p', { class: 'plato-texto' }, libre ? 'Comida libre: disfrútala' : m.texto),
        h('div', { class: 'fila' },
          !libre && m.lista.length > 1 && h('button', { class: 'sec', type: 'button', 'aria-label': `Cambiar ${COMIDAS[m.comida].toLowerCase()}`, onclick: () => {
            const i = m.lista.findIndex(x => x.id === m.id);
            marca.cambios = { ...marca.cambios, [m.comida]: m.lista[(i + 1) % m.lista.length].id };
            guardarMarca(estado, hoy, marca);
          } }, '⇄ Cambiar'),
          h('button', { class: libre ? 'pri' : 'sec', type: 'button', 'aria-pressed': String(libre), onclick: () => {
            marca.libres = libre ? marca.libres.filter(x => x !== m.comida) : [...marca.libres, m.comida];
            if (!libre) avisarLibre(estado, hoy, tipo);
            guardarMarca(estado, hoy, marca);
          } }, 'Comida libre')));
    }),
    h('p', { class: 'nota' }, `Comidas libres esta semana: ${libresSemana(estado, hoy)}. Lo recomendable son 1 o 2, sin compensar después.`)),
    h('section', { class: 'tarjeta' }, h('h2', {}, 'Cuánto servir'),
      h('ul', {}, h('li', {}, `Arroz, pasta o papas: ${por.carbo}`), h('li', {}, `Carne, pescado o huevo: ${por.proteina}`), h('li', {}, `Verduras: ${por.verdura}`)),
      perfil.peso ? h('p', {}, h('strong', {}, `En todo el día: unos ${Math.round(perfil.peso * 1.6)} g de proteína y ${Math.round(perfil.peso * n.carbos[tipo][0])} a ${Math.round(perfil.peso * n.carbos[tipo][1])} g de carbohidratos.`))
        : h('p', { class: 'nota' }, 'Anota tu peso en «Mis alimentos» para ver los gramos del día.')),
    h('section', { class: 'tarjeta' }, h('h2', {}, dia.nombre), h('ul', {}, dia.consejos.map(c => h('li', {}, c)))),
    h('section', { class: 'tarjeta' }, h('h2', {}, 'Agua de hoy'),
      h('p', { class: 'vasos' }, `${marca.agua} ${marca.agua === 1 ? 'vaso' : 'vasos'}`),
      h('div', { class: 'fila' },
        h('button', { class: 'sec', type: 'button', disabled: !marca.agua, onclick: () => { marca.agua--; guardarMarca(estado, hoy, marca); } }, '− Quitar'),
        h('button', { class: 'pri', type: 'button', onclick: () => { marca.agua++; guardarMarca(estado, hoy, marca); } }, '+ Un vaso')),
      h('p', { class: 'nota' }, 'Bebe según la sed, el calor y el esfuerzo. La orina muy oscura indica que falta agua.')),
    h('section', { class: 'tarjeta' }, h('h2', {}, 'Mis hábitos de hoy'),
      habitos.map(t => h('label', { class: 'opcion ancha' },
        h('input', { type: 'checkbox', checked: marca.hechos.includes(t), onchange: e => {
          marca.hechos = e.target.checked ? [...marca.hechos, t] : marca.hechos.filter(x => x !== t);
          guardarMarca(estado, hoy, marca);
        } }), h('span', {}, t)))),
    h('section', { class: 'tarjeta' }, h('h2', {}, 'El plato del arquero'),
      n.plato.map(x => [h('h3', {}, x.titulo), h('p', {}, x.texto)]))
  ];
}

function tarjetaAyuno(estado, tipo, adulto) {
  const perfil = perfilDe(estado), a = estado.nutricion.ayuno[perfil.ayuno];
  if (!a || !adulto || perfil.cuidado) return null;
  const toca = a.dias.includes(tipo);
  return h('section', { class: toca ? 'tarjeta' : 'tarjeta atencion' },
    h('h2', {}, `Ayuno ${a.nombre}`),
    h('p', {}, toca ? `Hoy puedes comer ${a.horario}. Junta las comidas en ese horario sin comer menos en total.`
      : 'Hoy no hagas ayuno: come a tus horarios normales.'),
    toca && h('p', { class: 'nota' }, 'Si te sientes débil, mareado o rindes menos, déjalo.'));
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
    d.menu.map(m => h('p', {}, h('strong', {}, COMIDAS[m.comida] + ': '), marcaDe(estado, d.f).libres.includes(m.comida) ? 'Comida libre' : m.texto))));
}

function vistaCompras(estado) {
  const n = estado.nutricion, perfil = perfilDe(estado);
  const cuenta = {};
  for (const d of semana(estado)) for (const m of d.menu) for (const id of m.usados) cuenta[id] = (cuenta[id] || 0) + 1;
  const todos = [...n.alimentos, ...perfil.propios];
  const grupos = Object.entries(n.grupos).map(([g, titulo]) => ({ titulo, items: todos.filter(a => a.grupo === g && cuenta[a.id]) })).filter(g => g.items.length);
  const texto = grupos.map(g => `${g.titulo.toUpperCase()}\n` + g.items.map(a => `- ${a.nombre} (${cuenta[a.id]} ${cuenta[a.id] === 1 ? 'comida' : 'comidas'})`).join('\n')).join('\n\n');
  return h('section', { class: 'tarjeta' }, h('h2', {}, 'Lista de la semana'),
    grupos.map(g => [h('h3', {}, g.titulo), g.items.map(a => h('label', { class: 'opcion ancha' },
      h('input', { type: 'checkbox' }), h('span', {}, `${a.nombre} · ${cuenta[a.id]} ${cuenta[a.id] === 1 ? 'comida' : 'comidas'}`)))]),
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
  const grupo = h('select', { id: 'nuevo-grupo', 'aria-label': 'Grupo del alimento' },
    Object.entries(n.grupos).filter(([g]) => g !== 'extra').map(([g, t]) => h('option', { value: g }, t)));

  const peso = h('input', { type: 'number', id: 'peso', min: 30, max: 200, step: '0.1', inputmode: 'decimal', value: perfil.peso ?? '' });
  const estatura = h('input', { type: 'number', id: 'estatura', min: 120, max: 230, inputmode: 'numeric', value: perfil.estatura ?? '' });
  const primero = perfil.pesos[0], ultimo = perfil.pesos[perfil.pesos.length - 1];
  const imc = adulto && perfil.peso && perfil.estatura ? perfil.peso / (perfil.estatura / 100) ** 2 : null;

  return [
    h('section', { class: 'tarjeta' }, h('h2', {}, 'Peso y estatura'),
      h('form', { onsubmit: e => {
        e.preventDefault();
        const kg = Number(peso.value) || null, cm = Number(estatura.value) || null;
        const pesos = kg ? [...perfil.pesos.filter(x => x.fecha !== P.hoy()), { fecha: P.hoy(), kg }] : perfil.pesos;
        cambiar({ peso: kg, estatura: cm, pesos });
      } },
        h('label', { for: 'peso' }, 'Peso (kg)'), peso,
        h('label', { for: 'estatura' }, 'Estatura (cm)'), estatura,
        h('button', { class: 'pri', type: 'submit' }, 'Guardar')),
      imc && h('p', {}, `IMC ${num(Math.round(imc * 10) / 10)}. No distingue músculo de grasa: en deportistas puede salir alto sin que sobre grasa.`),
      perfil.pesos.length > 1 && h('p', {}, `Desde el ${P.corta(primero.fecha)}: ${ultimo.kg > primero.kg ? '+' : ''}${num(Math.round((ultimo.kg - primero.kg) * 10) / 10)} kg.`),
      perfil.pesos.length > 0 && h('ul', {}, perfil.pesos.slice(-5).reverse().map(x => h('li', {}, `${P.corta(x.fecha)}: ${num(x.kg)} kg`)))),
    h('section', { class: 'tarjeta' }, h('h2', {}, 'Alergias'),
      h('fieldset', {}, Object.entries(n.alergias).map(([k, t]) => casilla(t, perfil.alergias.includes(k), si => cambiar({ alergias: alternar(perfil.alergias, k, si) })))),
      h('p', { class: 'nota' }, 'Revisa siempre las etiquetas. Los alimentos que agregues tú no se filtran por alergia.')),
    h('section', { class: 'tarjeta' }, h('h2', {}, 'Lo que hay en casa'),
      h('p', { class: 'nota' }, 'Desmarca lo que no comes o no tienes. El menú usa solo lo marcado.'),
      Object.entries(n.grupos).map(([g, t]) => [h('h3', {}, t), h('fieldset', {},
        [...n.alimentos, ...perfil.propios].filter(a => a.grupo === g).map(a => {
          const vetado = (a.alergia || []).some(x => perfil.alergias.includes(x));
          return casilla(a.nombre + (vetado ? ' (alergia)' : ''), !vetado && !perfil.fuera.includes(a.id), si => cambiar({ fuera: alternar(perfil.fuera, a.id, !si) }));
        }))]),
      h('h3', {}, 'Agregar un alimento'),
      h('form', { onsubmit: e => {
        e.preventDefault();
        const t = nombre.value.trim();
        if (!t) return;
        if ([...n.alimentos, ...perfil.propios].some(a => a.nombre.toLowerCase() === t.toLowerCase())) return aviso('Ese alimento ya está en la lista');
        cambiar({ propios: [...perfil.propios, { id: 'mio_' + Date.now().toString(36), nombre: t, grupo: grupo.value }] });
      } }, h('label', { for: 'nuevo-alimento' }, 'Nombre'), nombre, grupo, h('button', { class: 'sec', type: 'submit' }, 'Agregar')),
      perfil.propios.map(a => h('button', { class: 'enlace peligro', type: 'button', onclick: () => cambiar({ propios: perfil.propios.filter(x => x.id !== a.id) }) }, `Borrar ${a.nombre}`))),
    h('section', { class: 'tarjeta' }, h('h2', {}, 'Ayuno y creatina'),
      !adulto ? h('p', {}, 'Disponibles solo para mayores de 18 años. Antes de eso, consulta a un médico o nutricionista.') : [
        casilla('He tenido problemas con la alimentación', perfil.cuidado, si => cambiar({ cuidado: si, ayuno: si ? 'no' : perfil.ayuno })),
        perfil.cuidado ? h('p', {}, 'No se ofrece ayuno. Conversa tu alimentación con un profesional.') : [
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
