// Almacenamiento local en IndexedDB.
const NOMBRE = 'arquero-gym';
const LISTA = 'arquero-gym-arqueros';

// El primer arquero usa la base original, así se conservan los datos ya guardados.
export function arqueros() {
  try {
    const r = JSON.parse(localStorage.getItem(LISTA));
    if (r?.lista?.some(a => a.id === r.actual)) return r;
  } catch (e) { /* lista dañada o inexistente */ }
  return { actual: '', lista: [{ id: '', nombre: '' }] };
}
export const guardarArqueros = r => localStorage.setItem(LISTA, JSON.stringify(r));
const nombreBase = id => id ? `${NOMBRE}-${id}` : NOMBRE;
export const borrarBase = id => indexedDB.deleteDatabase(nombreBase(id));
export const ALMACENES = { kv: 'k', semanas: 'lunes', sesiones: 'id', saltos: 'id' };
let base;

export function abrir() {
  return new Promise((ok, mal) => {
    const req = indexedDB.open(nombreBase(arqueros().actual), 1);
    req.onupgradeneeded = () => {
      for (const [n, clave] of Object.entries(ALMACENES)) req.result.createObjectStore(n, { keyPath: clave });
    };
    req.onsuccess = () => { base = req.result; base.onversionchange = () => base.close(); ok(); };
    req.onerror = () => mal(req.error);
  });
}

function tx(almacenes, modo, fn) {
  return new Promise((ok, mal) => {
    const t = base.transaction(almacenes, modo);
    const r = fn(t);
    t.oncomplete = () => ok(r && r.result);
    t.onerror = t.onabort = () => mal(t.error);
  });
}

export const todos = n => tx([n], 'readonly', t => t.objectStore(n).getAll());
export const guardar = (n, v) => tx([n], 'readwrite', t => { t.objectStore(n).put(v); });
export const borrar = (n, k) => tx([n], 'readwrite', t => { t.objectStore(n).delete(k); });

// Sustituye todo el contenido en una sola transacción (para importar respaldos).
export const reemplazarTodo = datos => tx(Object.keys(ALMACENES), 'readwrite', t => {
  for (const n of Object.keys(ALMACENES)) {
    const s = t.objectStore(n);
    s.clear();
    for (const v of datos[n] || []) s.put(v);
  }
});
