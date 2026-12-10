/**
 * Avisos de cambio para la fuente API. Sustituye a onSnapshot: cada lector se
 * suscribe a uno o varios recursos y vuelve a pedirlos por REST cuando:
 *  - la propia app escribe (invalidate tras cada escritura),
 *  - la ventana recupera el foco o vuelve la conexión,
 *  - llega un evento `resource.changed` por websocket (Reverb), si se conecta.
 *
 * El websocket es un extra: sin él todo sigue funcionando.
 */
import { getApiUser } from './session';
import { kvGet, kvSet } from '../offline/kv';
import { isNetworkError, isOnline, offlineError } from '../offline/network';
import { applyPending, onOutboxChange, settleFresh } from '../offline/outbox';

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

let windowHooks = false;
function hookWindow() {
  if (windowHooks || typeof window === 'undefined') return;
  windowHooks = true;
  // Volver a la app o recuperar la red refresca en segundo plano, sin repetir lecturas recientes.
  const all = () => invalidateSoft('*');
  window.addEventListener('focus', all);
  window.addEventListener('online', all);
  document.addEventListener?.('visibilitychange', () => {
    if (document.visibilityState === 'visible') all();
  });
}

const SOFT_REFRESH_MS = 30_000;
let softFlag = false;

/** Como invalidate, pero los lectores que leyeron hace menos de 30 s no repiten. */
export function invalidateSoft(...resources) {
  softFlag = true;
  try { invalidate(...resources); } finally { softFlag = false; }
}

const cacheKeyFor = (uid, cacheKey) => `${uid}:${cacheKey}`;

/**
 * Lector vivo: llama a `load()` al empezar y en cada aviso de los recursos dados.
 * Devuelve la baja, como onSnapshot. Ignora respuestas que lleguen fuera de orden.
 *
 * Con `cacheKey` es «offline-first»:
 *  - pinta al instante la última copia guardada en el dispositivo (IndexedDB),
 *  - refresca en segundo plano y guarda la respuesta,
 *  - sin red se queda con la copia (no avisa de error si hay algo que mostrar),
 *  - aplica encima las escrituras pendientes de la cola de envíos.
 */
export function subscribeResource(resources, load, onData, onError, { cacheKey } = {}) {
  hookWindow();
  let active = true;
  let seq = 0;
  let base;
  let hasBase = false;
  let lastLoadAt = 0;
  const uid = cacheKey ? getApiUser()?.uid ?? null : null;
  const offline = Boolean(cacheKey && uid);

  const emit = () => {
    if (!active || !hasBase) return;
    onData(offline ? applyPending(uid, cacheKey, base) : base);
  };

  const run = () => {
    if (softFlag && hasBase && Date.now() - lastLoadAt < SOFT_REFRESH_MS) return;
    if (offline && !isOnline() && hasBase) return;
    const mine = ++seq;
    const startedAt = Date.now();
    Promise.resolve().then(load).then((data) => {
      if (!active || mine !== seq) return;
      lastLoadAt = Date.now();
      base = data;
      hasBase = true;
      if (offline) {
        settleFresh(uid, cacheKey, startedAt);
        void kvSet(cacheKeyFor(uid, cacheKey), { data, savedAt: Date.now() });
      }
      emit();
    }, (error) => {
      if (!active || mine !== seq) return;
      if (offline && isNetworkError(error) && hasBase) return;
      (onError || console.error)(error);
    });
  };

  const off = onResourceChange(resources, run);
  const offOutbox = offline ? onOutboxChange((changed) => { if (changed === uid) emit(); }) : () => {};
  if (offline) {
    // Primero la copia local (milisegundos) y después la red, para no mostrar errores
    // de conexión cuando hay algo guardado que enseñar.
    kvGet(cacheKeyFor(uid, cacheKey)).catch(() => undefined).then((cached) => {
      if (!active) return;
      if (!hasBase && cached && 'data' in cached) {
        base = cached.data;
        hasBase = true;
        lastLoadAt = 0;
        emit();
      }
      if (seq === 0) run();
    });
  } else {
    run();
  }
  return () => {
    active = false;
    off();
    offOutbox();
  };
}

/**
 * Lectura puntual con la misma caché: devuelve lo del servidor y lo guarda; sin red,
 * la última copia (con las escrituras pendientes aplicadas).
 */
export async function loadCached(cacheKey, load) {
  const uid = getApiUser()?.uid ?? null;
  if (!uid) return load();
  const key = cacheKeyFor(uid, cacheKey);
  const fromCache = async (error) => {
    const cached = await kvGet(key);
    if (!cached || !('data' in cached)) throw error;
    return applyPending(uid, cacheKey, cached.data);
  };
  if (!isOnline()) return fromCache(offlineError());
  try {
    const startedAt = Date.now();
    const data = await load();
    settleFresh(uid, cacheKey, startedAt);
    void kvSet(key, { data, savedAt: Date.now() });
    return applyPending(uid, cacheKey, data);
  } catch (error) {
    if (!isNetworkError(error)) throw error;
    return fromCache(error);
  }
}

/** Evento de Reverb: { app, resource, action, ids }. */
export function handleRealtimeEvent(event) {
  if (!event || event.app !== 'zenith') return;
  invalidate(event.resource === '*' ? '*' : event.resource);
}
