/**
 * Avisos de cambio para la fuente API. Sustituye a onSnapshot: cada lector se
 * suscribe a uno o varios recursos y vuelve a pedirlos por REST cuando:
 *  - la propia app escribe (invalidate tras cada escritura),
 *  - la ventana recupera el foco o vuelve la conexión,
 *  - llega un evento `resource.changed` por websocket (Reverb), si se conecta.
 *
 * El websocket es un extra: sin él todo sigue funcionando.
 */
const listeners = new Map(); // recurso → Set<fn>

export function invalidate(...resources) {
  const fired = new Set();
  resources.flat().forEach((resource) => {
    const keys = resource === '*' ? [...listeners.keys()] : [resource];
    keys.forEach((key) => listeners.get(key)?.forEach((fn) => {
      if (fired.has(fn)) return;
      fired.add(fn);
      try { fn(); } catch (error) { console.error(error); }
    }));
  });
}

export function onResourceChange(resources, fn) {
  const list = Array.isArray(resources) ? resources : [resources];
  list.forEach((r) => {
    if (!listeners.has(r)) listeners.set(r, new Set());
    listeners.get(r).add(fn);
  });
  return () => list.forEach((r) => listeners.get(r)?.delete(fn));
}

// Al volver a la ventana llegan juntos focus y visibilitychange, y cambiar de pestaña a menudo
// volvía a descargar todo (también el historial completo de entrenos) cada vez. Los cambios de
// otros dispositivos llegan por Reverb; esto es solo el respaldo, como mucho una vez cada 30 s.
export const WINDOW_REFRESH_MS = 30_000;
let lastWindowRefresh = Date.now();

let windowHooks = false;
function hookWindow() {
  if (windowHooks || typeof window === 'undefined') return;
  windowHooks = true;
  const all = () => {
    const now = Date.now();
    if (now - lastWindowRefresh < WINDOW_REFRESH_MS) return;
    lastWindowRefresh = now;
    invalidate('*');
  };
  window.addEventListener('focus', all);
  window.addEventListener('online', all);
  document.addEventListener?.('visibilitychange', () => {
    if (document.visibilityState === 'visible') all();
  });
}

/**
 * Lector vivo: llama a `load()` al empezar y en cada aviso de los recursos dados.
 * Devuelve la baja, como onSnapshot. Ignora respuestas que lleguen fuera de orden.
 */
export function subscribeResource(resources, load, onData, onError) {
  hookWindow();
  let active = true;
  let seq = 0;
  const run = () => {
    const mine = ++seq;
    Promise.resolve().then(load).then((data) => {
      if (active && mine === seq) onData(data);
    }, (error) => {
      if (active && mine === seq) (onError || console.error)(error);
    });
  };
  const off = onResourceChange(resources, run);
  run();
  return () => {
    active = false;
    off();
  };
}

/** Evento de Reverb: { app, resource, action, ids }. */
export function handleRealtimeEvent(event) {
  if (!event || event.app !== 'zenith') return;
  invalidate(event.resource === '*' ? '*' : event.resource);
}
