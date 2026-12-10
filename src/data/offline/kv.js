/**
 * Almacén clave → valor en IndexedDB para la caché sin conexión del modo API.
 *
 * Guarda copias de lo que la app ya ha leído del backend para pintarlo al
 * instante y poder entrenar sin red. Si IndexedDB no está disponible (tests,
 * navegación privada…), cae a un Map en memoria: la app sigue funcionando,
 * solo que sin caché entre arranques.
 */
const DB_NAME = 'zenith-offline';
const STORE = 'kv';

let dbPromise = null;
const memory = new Map();

function openDb() {
  if (dbPromise) return dbPromise;
  const idb = globalThis.indexedDB;
  if (!idb) return (dbPromise = Promise.resolve(null));
  dbPromise = new Promise((resolve) => {
    let request;
    try {
      request = idb.open(DB_NAME, 1);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
  return dbPromise;
}

function run(mode, fn) {
  return openDb().then((db) => {
    if (!db) return undefined;
    return new Promise((resolve, reject) => {
      let result;
      const tx = db.transaction(STORE, mode);
      const store = tx.objectStore(STORE);
      const request = fn(store);
      if (request) request.onsuccess = () => { result = request.result; };
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  });
}

export async function kvGet(key) {
  if (memory.has(key)) return memory.get(key);
  try {
    const db = await openDb();
    if (!db) return memory.get(key);
    const value = await run('readonly', (store) => store.get(key));
    if (value !== undefined && !memory.has(key)) memory.set(key, value);
    return value;
  } catch {
    return memory.get(key);
  }
}

export async function kvSet(key, value) {
  memory.set(key, value);
  try {
    await run('readwrite', (store) => store.put(value, key));
  } catch (error) {
    // Un valor que no se puede clonar no rompe la app: se queda en memoria.
    console.warn('No se pudo guardar la caché sin conexión.', error);
  }
}

export async function kvDelete(key) {
  memory.delete(key);
  try {
    await run('readwrite', (store) => store.delete(key));
  } catch { /* Ignorado */ }
}

/** Borra todas las claves que empiezan por `prefix` (al cerrar sesión). */
export async function kvClearPrefix(prefix) {
  [...memory.keys()].filter((key) => key.startsWith(prefix)).forEach((key) => memory.delete(key));
  try {
    const keys = (await run('readonly', (store) => store.getAllKeys())) || [];
    const mine = keys.filter((key) => typeof key === 'string' && key.startsWith(prefix));
    if (mine.length) await run('readwrite', (store) => { mine.forEach((key) => store.delete(key)); return null; });
  } catch { /* Ignorado */ }
}

/** Solo para tests. */
export function __resetKv() {
  memory.clear();
  dbPromise = null;
}
