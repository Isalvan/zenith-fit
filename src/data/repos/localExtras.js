/**
 * Datos que la API todavía no guarda y que, con la fuente API, se quedan en este
 * dispositivo para que la función siga funcionando (ver docs/MIGRACION_API.md).
 */
const KEY = 'zenith.apiLocalExtras';

export function readExtras() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}

export function writeExtras(patch) {
  const next = { ...readExtras(), ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* Sin almacenamiento */ }
  return next;
}

export function readExtra(name, fallback = null) {
  const value = readExtras()[name];
  return value === undefined ? fallback : value;
}
