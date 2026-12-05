/**
 * Interruptor de la fuente de datos de Zenith.
 *
 * - 'firestore' (por defecto): la app de siempre sobre Firebase.
 * - 'api': aether-backend (/api/v1/zenith) con sesión Sanctum por cookies.
 *
 * Orden de prioridad: ?source=api|firestore en la URL (se recuerda), localStorage
 * 'zenith.dataSource' y la variable VITE_DATA_SOURCE del build. Firebase sigue
 * siendo la fuente hasta el corte: no cambies el valor por defecto sin decidirlo.
 */
export const DATA_SOURCES = ['firestore', 'api'];
export const DATA_SOURCE_KEY = 'zenith.dataSource';

const valid = (value) => (DATA_SOURCES.includes(value) ? value : null);

export function resolveDataSource({ search = '', stored = null, env = {} } = {}) {
  const fromUrl = valid(new URLSearchParams(search).get('source'));
  return fromUrl || valid(stored) || valid(env.VITE_DATA_SOURCE) || 'firestore';
}

let cached = null;

export function getDataSource() {
  if (cached) return cached;
  let stored = null;
  let search = '';
  try {
    search = globalThis.location?.search || '';
    stored = globalThis.localStorage?.getItem(DATA_SOURCE_KEY) ?? null;
    const fromUrl = valid(new URLSearchParams(search).get('source'));
    if (fromUrl) globalThis.localStorage?.setItem(DATA_SOURCE_KEY, fromUrl);
  } catch { /* Sin almacenamiento: se usa el valor del build. */ }
  cached = resolveDataSource({ search, stored, env: import.meta.env || {} });
  return cached;
}

export const isApiMode = () => getDataSource() === 'api';

export function setDataSource(source) {
  if (!valid(source)) throw new RangeError('INVALID_DATA_SOURCE');
  try { globalThis.localStorage?.setItem(DATA_SOURCE_KEY, source); } catch { /* Ignorado */ }
  cached = source;
}

/** Solo para pruebas. */
export function resetDataSourceCache() {
  cached = null;
}

/** Aether Hub de cada modo: con aether-backend, el del VPS (misma sesión); con Firebase, el de siempre. */
export const hubUrl = () => (isApiMode() ? 'https://aetherhub.es' : 'https://aether-hub-1234.web.app');
