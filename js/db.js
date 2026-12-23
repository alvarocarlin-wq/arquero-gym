// Almacenamiento local en IndexedDB.
const NOMBRE = 'arquero-gym';
export const ALMACENES = { kv: 'k', semanas: 'lunes', sesiones: 'id', saltos: 'id' };
let base;

export function abrir() {
  return new Promise((ok, mal) => {
    const req = indexedDB.open(NOMBRE, 1);
    req.onupgradeneeded = () => {
      for (const [n, clave] of Object.entries(ALMACENES)) req.result.createObjectStore(n, { keyPath: clave });
    };
    req.onsuccess = () => { base = req.result; ok(); };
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
