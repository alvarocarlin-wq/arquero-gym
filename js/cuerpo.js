// Peso, evaluación y seguimiento. Orientativo: no reemplaza a un médico ni a un nutricionista.
import * as db from './db.js';
import * as P from './plan.js';
import { h, num, aviso, confirmar, plegable } from './ui.js';
import { grafico } from './vistas/progreso.js';

export const IMC_PISO = 20;            // bajo esto no se ofrece déficit a un deportista
export const DEFICIT = 400;            // kcal al día

const uno = v => Math.round(v * 10) / 10;
export const imcDe = p => p.peso && p.estatura ? p.peso / (p.estatura / 100) ** 2 : null;

// Cintura/estatura distingue mejor que el IMC entre músculo y grasa.
export function evaluar(p) {
  const imc = imcDe(p);
  if (!imc) return null;
  const ice = p.cintura ? p.cintura / p.estatura : null;
  const categoria = imc < 18.5 ? 'bajo peso' : imc < 25 ? 'rango normal' : imc < 30 ? 'sobrepeso' : 'obesidad';
  let nivel = 'ok', texto;
  if (imc < 18.5) { nivel = 'atencion'; texto = 'Estás bajo el peso recomendado. No necesitas bajar; conviene que lo vea un médico o nutricionista.'; }
  else if (ice >= 0.6) { nivel = 'bajar'; texto = 'Tu cintura indica exceso de grasa importante. Conviene bajar, idealmente con control de un profesional.'; }
  else if (ice >= 0.5) { nivel = 'bajar'; texto = 'Tu cintura indica algo de grasa de más. Te conviene bajar de forma gradual.'; }
  else if (ice) texto = imc >= 25 ? 'El IMC sale alto, pero tu cintura está en rango: probablemente es músculo. No necesitas bajar.' : 'No necesitas bajar de peso.';
  else if (imc >= 25) { nivel = imc >= 30 ? 'bajar' : 'medir'; texto = imc >= 30 ? 'El IMC indica exceso de peso. Mide tu cintura para confirmarlo.' : 'El IMC sale alto, pero en deportistas puede ser músculo. Mide tu cintura para saberlo.'; }
  else texto = 'No necesitas bajar de peso. Mide tu cintura para confirmarlo.';
  return { imc, ice, categoria, nivel, texto, sano: [uno(18.5 * (p.estatura / 100) ** 2), uno(24.9 * (p.estatura / 100) ** 2)], minimo: Math.ceil(IMC_PISO * (p.estatura / 100) ** 2) };
}

export function puedeBajar(estado, p) {
  const e = evaluar(p);
  // Con IMC entre 25 y 30 hace falta la cintura: en deportistas el peso alto puede ser músculo.
  return !!e && estado.ajustes.perfil.edad >= 18 && !p.cuidado && e.imc > IMC_PISO && e.nivel === 'bajar';
}

// Verdadero mientras el objetivo sea bajar y todavía tenga sentido.
export const bajando = (estado, p) => p.objetivo === 'bajar' && puedeBajar(estado, p) && !(p.meta && p.peso <= p.meta);

async function borrarPesaje(p, x, guardar) {
  if (!await confirmar('Borrar pesaje', `¿Borrar ${num(x.kg)} kg del ${P.corta(x.fecha)}?`, 'Borrar')) return;
  const pesos = p.pesos.filter(y => y !== x);
  guardar({ ...p, pesos, peso: pesos.length ? pesos[pesos.length - 1].kg : null });
}

function seguimiento(p, bajandoAhora, conMeta, guardar) {
  const pesos = p.pesos;
  if (!pesos.length) return h('p', {}, 'Anota tu peso una vez por semana, en ayunas y el mismo día, para ver la tendencia.');
  const ultimo = pesos[pesos.length - 1];
  const hace4 = P.sumar(ultimo.fecha, -28);
  const base = pesos.find(x => x.fecha >= hace4) || pesos[0];
  const dias = Math.round((P.fecha(ultimo.fecha) - P.fecha(base.fecha)) / 86400000);
  const porSemana = dias >= 7 ? (ultimo.kg - base.kg) / dias * 7 : null;
  const cambio = (ultimo.kg - pesos[0].kg);
  return [
    grafico(pesos.map(x => ({ fecha: x.fecha, v: x.kg })), 'kg'),
    pesos.length > 1 && h('p', {}, `Desde el ${P.corta(pesos[0].fecha)}: ${cambio > 0 ? '+' : ''}${num(uno(cambio))} kg.`),
    porSemana !== null && h('p', {}, `Ritmo reciente: ${porSemana > 0 ? '+' : ''}${num(uno(porSemana))} kg por semana.`),
    porSemana !== null && porSemana < -ultimo.kg * 0.01 && h('p', { class: 'tarjeta atencion' }, 'Estás bajando muy rápido. Come un poco más y, si sigue, consulta a un profesional.'),
    bajandoAhora && ultimo.kg > p.meta && p.meta && h('p', {}, h('strong', {}, `Faltan ${num(uno(ultimo.kg - p.meta))} kg para tu meta`), ` (unas ${Math.ceil((ultimo.kg - p.meta) / 0.4)} semanas a 0,4 kg por semana).`),
    conMeta && p.meta && ultimo.kg <= p.meta && h('p', {}, h('strong', {}, 'Llegaste a tu meta. La app vuelve a calcular para mantener.')),
    h('ul', { class: 'registros' }, [...pesos].reverse().slice(0, 8).map(x => h('li', {},
      h('span', {}, `${P.corta(x.fecha)}: ${num(x.kg)} kg${x.cintura ? ` · cintura ${num(x.cintura)} cm` : ''}`),
      h('button', { type: 'button', class: 'enlace peligro', 'aria-label': `Borrar el pesaje del ${P.corta(x.fecha)}`, onclick: () => borrarPesaje(p, x, guardar) }, 'Borrar'))))
  ];
}

export function seccionCuerpo(estado, p, guardar) {
  const marco = (...contenido) => {
    const caja = plegable('ajustes-cuerpo', h('h2', {}, 'Peso y alimentación'), contenido);
    caja.id = 'cuerpo';
    return caja;
  };
  const edad = estado.ajustes.perfil.edad;
  const entrada = (id, min, max, paso, valor) => h('input', { type: 'number', id, min, max, step: paso, inputmode: 'decimal', value: valor ?? '' });
  // El peso parte vacío: solo se crea un pesaje si se escribe uno.
  const peso = entrada('peso', 30, 200, '0.1', null), estatura = entrada('estatura', 120, 230, '1', p.estatura), cintura = entrada('cintura', 40, 180, '0.5', p.cintura);
  const sexo = h('select', { id: 'sexo' }, h('option', { value: '' }, 'Sin indicar'), h('option', { value: 'h' }, 'Hombre'), h('option', { value: 'm' }, 'Mujer'));
  sexo.value = p.sexo || '';
  const e = evaluar(p), adulto = edad >= 18;

  if (p.peso) peso.placeholder = `Último: ${num(p.peso)}`;
  const formulario = h('form', { onsubmit: ev => {
    ev.preventDefault();
    const kg = Number(peso.value) || null, cm = Number(estatura.value) || null, c = Number(cintura.value) || null;
    const pesos = kg ? [...p.pesos.filter(x => x.fecha !== P.hoy()), { fecha: P.hoy(), kg, ...(c && { cintura: c }) }] : p.pesos;
    for (const campo of ev.target.querySelectorAll('input, select')) delete campo.dataset.escrito;
    guardar({ ...p, peso: kg ?? p.peso, estatura: cm, cintura: c, sexo: sexo.value, pesos });
    aviso(kg ? 'Pesaje guardado' : 'Datos guardados');
  } },
    h('label', { for: 'sexo' }, 'Sexo'), sexo,
    h('label', { for: 'estatura' }, 'Estatura (cm)'), estatura,
    h('label', { for: 'cintura' }, 'Cintura (cm), a la altura del ombligo'), cintura,
    h('label', { for: 'peso' }, 'Peso de hoy (kg). Déjalo vacío si no te pesaste'), peso,
    h('button', { class: 'pri', type: 'submit' }, 'Guardar'));

  let resultado;
  if (!adulto) resultado = h('p', {}, 'En menores de 18 años el peso se evalúa según edad y sexo con curvas de crecimiento. Consulta a un médico o nutricionista; la app no propone bajar de peso.');
  else if (!e) resultado = h('p', {}, 'Anota peso y estatura para ver tu evaluación.');
  else {
    const objetivo = h('select', { id: 'objetivo', onchange: ev => guardar({ ...p, objetivo: ev.target.value }) },
      h('option', { value: 'mantener' }, 'Mantener mi peso'), h('option', { value: 'bajar' }, 'Bajar de forma gradual'));
    objetivo.value = p.objetivo === 'bajar' && puedeBajar(estado, p) ? 'bajar' : 'mantener';
    const meta = entrada('meta', e.minimo, 200, '0.5', p.meta);
    resultado = [
      h('p', { class: 'vasos' }, `IMC ${num(uno(e.imc))}`),
      h('p', {}, `Según el IMC: ${e.categoria}. Rango normal para tu estatura: ${num(e.sano[0])} a ${num(e.sano[1])} kg.`),
      e.ice && h('p', {}, `Cintura / estatura: ${e.ice.toFixed(2).replace('.', ',')} (lo recomendable es menos de 0,50).`),
      h('p', { class: e.nivel === 'ok' ? '' : 'tarjeta atencion' }, h('strong', {}, e.texto)),
      puedeBajar(estado, p) && [
        h('label', { for: 'objetivo' }, 'Mi objetivo'), objetivo,
        objetivo.value === 'bajar' && h('form', { onsubmit: ev => {
          ev.preventDefault();
          const v = Number(meta.value) || null;
          if (v && v < e.minimo) return aviso(`Para tu estatura, la meta mínima es ${e.minimo} kg.`);
          guardar({ ...p, meta: v });
          aviso('Meta guardada');
        } },
          h('label', { for: 'meta' }, `Peso meta (kg), mínimo ${e.minimo}`), meta,
          h('button', { class: 'sec', type: 'submit' }, 'Guardar meta'),
          h('p', { class: 'nota' }, `En Comida el objetivo diario baja unas ${DEFICIT} kcal y sube la proteína. La víspera y el día de partido se come completo.`))
      ]
    ];
  }

  // Se pregunta antes de mostrar cualquier cifra del cuerpo.
  const cuidado = adulto && h('label', { class: 'opcion ancha' },
    h('input', { type: 'checkbox', checked: p.cuidado, onchange: ev => guardar({ ...p, cuidado: ev.target.checked, ...(ev.target.checked && { ayuno: 'no' }) }) }),
    h('span', {}, 'He tenido problemas con la alimentación'));
  const enlace = h('a', { class: 'boton sec', href: '#comida' }, 'Alimentos, alergias y ayuno ›');
  if (adulto && p.cuidado) return marco(cuidado,
    h('p', {}, 'La app no muestra peso, IMC, calorías ni gramos, y no propone bajar de peso. Conversa este tema con un profesional.'),
    enlace);

  return marco(
    cuidado,
    formulario,
    resultado,
    h('h3', {}, 'Seguimiento'),
    seguimiento(p, bajando(estado, p), adulto && p.objetivo === 'bajar', guardar),
    h('p', { class: 'nota' }, 'El IMC y la cintura son orientativos. No reemplazan la evaluación de un médico o nutricionista.'),
    enlace);
}
