/**
 * Cola de envíos del modo API («outbox»).
 *
 * Cada escritura se guarda primero en el dispositivo (localStorage, síncrono para
 * que la interfaz la vea al momento) y se envía después, en orden, cuando hay red.
 * Mientras tanto, cada tipo de operación sabe aplicarse sobre los datos en caché
 * (`apply`), así que la interfaz pinta el resultado sin esperar al servidor.
 *
 * - Un fallo de red no gasta intentos: la cola se para y se reintenta más tarde.
 * - Un error permanente (4xx) o demasiados intentos mueven la operación a «fallidas»
 *   y avisan con el evento `zenith:outbox-failed`.
 * - Las altas sin conexión usan ids temporales (`local-…`); al confirmarse, el id
 *   real queda apuntado y las operaciones siguientes lo usan.
 * - Una operación confirmada sigue aplicándose hasta que llega una lectura fresca
 *   del recurso posterior a la confirmación (sin parpadeos al refrescar).
 */
import { isNetworkError, isOnline } from './network';

export const OUTBOX_EVENT = 'zenith:outbox-change';
export const OUTBOX_FAILED_EVENT = 'zenith:outbox-failed';
export const MAX_ATTEMPTS = 5;
const SETTLED_TTL_MS = 10 * 60 * 1000;

const queueKey = (uid) => `zenith.outbox.v1:${uid}`;
const failedKey = (uid) => `zenith.outbox.failed.v1:${uid}`;
const idsKey = (uid) => `zenith.outbox.ids.v1:${uid}`;

const handlers = new Map();
const listeners = new Set();

function storage() {
  try { return globalThis.localStorage || null; } catch { return null; }
}

function readJson(key, fallback) {
  try {
    const raw = storage()?.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try { storage()?.setItem(key, JSON.stringify(value)); } catch (error) {
    console.warn('No se pudo guardar la cola de envíos.', error);
  }
}

export function newLocalId() {
  const uuid = globalThis.crypto?.randomUUID?.()
    || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `local-${uuid}`;
}

export const isLocalId = (id) => typeof id === 'string' && id.startsWith('local-');

/**
 * Registra un tipo de operación:
 * - run(args, ctx) → Promise<{ id?: string } | void>: la envía al backend.
 * - apply: { [cacheKey]: (data, args, ctx) => data }: cómo se ve en local.
 * - invalidates: recursos de live.js que hay que refrescar tras confirmarla.
 * - createsId: nombre del argumento con el id temporal que crea (p. ej. 'id').
 */
export function registerOutboxHandler(type, handler) {
  handlers.set(type, handler);
}

export function onOutboxChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify(uid) {
  listeners.forEach((listener) => {
    try { listener(uid); } catch (error) { console.error(error); }
  });
  globalThis.window?.dispatchEvent?.(new CustomEvent(OUTBOX_EVENT, { detail: { uid } }));
}

export function readQueue(uid) {
  const list = readJson(queueKey(uid), []);
  return Array.isArray(list) ? list : [];
}

function writeQueue(uid, list) {
  if (list.length) writeJson(queueKey(uid), list);
  else storage()?.removeItem(queueKey(uid));
}

export function readFailed(uid) {
  const list = readJson(failedKey(uid), []);
  return Array.isArray(list) ? list : [];
}

/** Operaciones que aún no ha confirmado el backend. */
export function pendingCount(uid) {
  return readQueue(uid).filter((op) => !op.doneAt).length;
}

export function resolveId(uid, id) {
  if (!isLocalId(id)) return id;
  return readJson(idsKey(uid), {})[id] || id;
}

function rememberId(uid, localId, realId) {
  const map = readJson(idsKey(uid), {});
  map[localId] = realId;
  writeJson(idsKey(uid), map);
}

const ctxFor = (uid) => ({ uid, resolveId: (id) => resolveId(uid, id) });

/** Añade una operación a la cola y la intenta enviar enseguida. */
export function enqueue(uid, type, args = {}) {
  if (!handlers.has(type)) throw new Error(`Operación sin conexión desconocida: ${type}`);
  const op = { id: newLocalId().slice(6), type, args, createdAt: Date.now(), attempts: 0 };
  writeQueue(uid, [...readQueue(uid), op]);
  notify(uid);
  scheduleFlush(uid);
  return op;
}

/** Aplica sobre `data` (de la caché o del servidor) las operaciones pendientes de ese recurso. */
export function applyPending(uid, cacheKey, data) {
  if (!uid) return data;
  const ctx = ctxFor(uid);
  return readQueue(uid).reduce((acc, op) => {
    const apply = handlers.get(op.type)?.apply?.[cacheKey];
    if (!apply) return acc;
    try { return apply(acc, op.args, ctx); } catch (error) {
      console.error(error);
      return acc;
    }
  }, data);
}

/** Recursos (cacheKey) que toca una operación. */
const keysOf = (op) => Object.keys(handlers.get(op.type)?.apply || {});

/**
 * Llega una lectura fresca de `cacheKey` que empezó en `since`: las operaciones ya
 * confirmadas antes de esa lectura dejan de aplicarse a ese recurso.
 */
export function settleFresh(uid, cacheKey, since) {
  if (!uid) return;
  const now = Date.now();
  let changed = false;
  const next = readQueue(uid).flatMap((op) => {
    if (!op.doneAt) return [op];
    if (now - op.doneAt > SETTLED_TTL_MS) { changed = true; return []; }
    if (op.doneAt >= since || !keysOf(op).includes(cacheKey)) return [op];
    const remaining = (op.unsettled || keysOf(op)).filter((key) => key !== cacheKey);
    changed = true;
    return remaining.length ? [{ ...op, unsettled: remaining }] : [];
  });
  if (changed) writeQueue(uid, next);
}

const flushing = new Map();
const timers = new Map();

function scheduleFlush(uid, delay = 0) {
  if (timers.has(uid)) return;
  timers.set(uid, setTimeout(() => {
    timers.delete(uid);
    void flushOutbox(uid);
  }, delay));
}

/** Envía las operaciones pendientes en orden. Las llamadas simultáneas comparten envío. */
export function flushOutbox(uid) {
  if (!uid) return Promise.resolve({ sent: 0, failed: 0, pending: 0 });
  if (flushing.has(uid)) return flushing.get(uid);
  const run = doFlush(uid).finally(() => flushing.delete(uid));
  flushing.set(uid, run);
  return run;
}

async function doFlush(uid) {
  const summary = { sent: 0, failed: 0, pending: 0 };
  if (!isOnline()) {
    summary.pending = pendingCount(uid);
    return summary;
  }
  for (;;) {
    const op = readQueue(uid).find((item) => !item.doneAt);
    if (!op) break;
    const handler = handlers.get(op.type);
    if (!handler) {
      // Su módulo aún no se ha cargado: se espera en vez de darla por fallida.
      summary.pending = pendingCount(uid);
      scheduleFlush(uid, 5_000);
      return summary;
    }
    try {
      const result = await handler.run(op.args, ctxFor(uid));
      if (handler.createsId && result?.id && isLocalId(op.args[handler.createsId])) {
        rememberId(uid, op.args[handler.createsId], result.id);
      }
      writeQueue(uid, readQueue(uid).map((item) => (item.id === op.id ? { ...item, doneAt: Date.now() } : item)));
      summary.sent++;
      notify(uid);
      if (handler.invalidates?.length) {
        const { invalidate } = await import('../api/live');
        invalidate(...handler.invalidates);
      }
    } catch (error) {
      if (isNetworkError(error) || error?.status === 401 || error?.status === 419) {
        // Sin red, servidor caído o sesión caducada: se para la cola y se reintenta más tarde
        // (tras volver a entrar), sin gastar intentos.
        summary.pending = pendingCount(uid);
        scheduleFlush(uid, 30_000);
        return summary;
      }
      const attempts = (op.attempts || 0) + 1;
      const permanent = typeof error?.status === 'number' && error.status >= 400 && error.status < 500;
      if (permanent || attempts >= MAX_ATTEMPTS) {
        writeQueue(uid, readQueue(uid).filter((item) => item.id !== op.id));
        writeJson(failedKey(uid), [...readFailed(uid), { ...op, attempts, failedAt: Date.now(), lastError: error?.message || String(error) }]);
        summary.failed++;
        notify(uid);
        globalThis.window?.dispatchEvent?.(new CustomEvent(OUTBOX_FAILED_EVENT, {
          detail: { uid, type: op.type, message: handler.describeError?.(error, op.args) || error?.message },
        }));
        continue;
      }
      writeQueue(uid, readQueue(uid).map((item) => (item.id === op.id ? { ...item, attempts, lastError: error?.message } : item)));
      summary.pending = pendingCount(uid);
      scheduleFlush(uid, 30_000);
      return summary;
    }
  }
  return summary;
}

export function discardFailed(uid) {
  storage()?.removeItem(failedKey(uid));
  notify(uid);
}

let started = null;

/** Arranca los reintentos automáticos (al volver la red, al volver a la app y cada 30 s). */
export function startOutboxSync(getUid) {
  if (started || typeof window === 'undefined') return;
  const kick = () => {
    const uid = getUid();
    if (uid && pendingCount(uid)) void flushOutbox(uid);
  };
  window.addEventListener('online', kick);
  window.addEventListener('focus', kick);
  globalThis.document?.addEventListener?.('visibilitychange', () => {
    if (globalThis.document.visibilityState === 'visible') kick();
  });
  started = setInterval(kick, 30_000);
  kick();
}

/** Solo para tests. */
export function __resetOutbox() {
  listeners.clear();
  flushing.clear();
  timers.forEach((timer) => clearTimeout(timer));
  timers.clear();
  if (started) clearInterval(started);
  started = null;
}
