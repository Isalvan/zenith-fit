/**
 * Qué cuenta como «sin conexión» en el modo API.
 *
 * fetch lanza TypeError cuando no hay red, y una petición que se corta por
 * tiempo lanza AbortError/TimeoutError. Un 5xx, 408 o 429 también es pasajero:
 * se reintenta más tarde y no gasta intentos de la cola.
 */
export function isNetworkError(error) {
  if (!error) return false;
  if (typeof error.status === 'number') {
    return error.status === 0 || error.status === 408 || error.status === 429 || error.status >= 500;
  }
  const name = error.name || '';
  if (name === 'TypeError' || name === 'AbortError' || name === 'TimeoutError' || name === 'NetworkError') return true;
  return /network|failed to fetch|load failed|fetch/i.test(String(error.message || ''));
}

export const isOnline = () => globalThis.navigator?.onLine !== false;

/** Error con forma de los de la API para lo que no se puede hacer sin conexión. */
export function offlineError(message = 'Necesitas conexión para hacer esto.') {
  return Object.assign(new Error(message), { code: 'offline', offline: true });
}
