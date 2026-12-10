import { doc, setDoc, Timestamp, serverTimestamp, waitForPendingWrites, getDocFromServer, runTransaction } from 'firebase/firestore';
import { db } from '../firebase';
import { mergeWorkout3, sameWorkoutVersion } from './workoutMerge3';
import { getExerciseVolume } from './setMetrics';
import { isApiMode } from '../data/source';
import { backendWorkoutId, createApiWorkout, getApiWorkout, replaceApiWorkout } from '../data/repos/workouts';
import { isNetworkError } from '../data/offline/network';

export const PENDING_PREFIX = 'zenith_workout_pending_';
export const DRAFT_KEY = 'zenith_workout_draft';
export const SCHEMA_VERSION = 1;
export const MAX_RECOVERY_ATTEMPTS = 5;
export const UNSYNCABLE_PREFIX = 'zenith_workout_unsyncable_';
export const PERSISTENCE_EVENT = 'zenith:workout-persistence';

export function notifyWorkoutPersistence() {
  globalThis.window?.dispatchEvent(new Event(PERSISTENCE_EVENT));
}

export function saveWorkoutDraft(draft) {
  localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...draft, schemaVersion: SCHEMA_VERSION }));
  notifyWorkoutPersistence();
}

export function clearWorkoutDraft() {
  localStorage.removeItem(DRAFT_KEY);
  notifyWorkoutPersistence();
}

export function getPendingWorkoutIds(userId, storage = localStorage, prefix = PENDING_PREFIX) {
  const ids = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    try {
      const backup = JSON.parse(storage.getItem(key));
      if (backup.userId === userId) ids.push(backup.id);
    } catch { /* Conservamos las copias ilegibles. */ }
  }
  return ids;
}

export function isPermanentWorkoutError(error) {
  // Sesión caducada o sin red: se reintenta al volver a entrar o al recuperar la conexión.
  if (error?.status === 401 || error?.status === 419 || isNetworkError(error)) return false;
  const code = (error?.code || error?.message || '').replace(/^firestore\//, '');
  return ['permission-denied', 'invalid-argument', 'unauthenticated', 'not-found', 'unimplemented'].includes(code);
}

function migrateBackup(backup) {
  return { ...backup, schemaVersion: backup.schemaVersion ?? SCHEMA_VERSION,
    attempts: Number.isInteger(backup.attempts) ? backup.attempts : 0,
    draft: backup.draft ? { ...backup.draft, schemaVersion: backup.draft.schemaVersion ?? SCHEMA_VERSION } : null };
}

export function migrateWorkoutDraft(storage = localStorage) {
  try {
    const draft = JSON.parse(storage.getItem(DRAFT_KEY));
    if (draft && !draft.schemaVersion) storage.setItem(DRAFT_KEY, JSON.stringify({ ...draft, schemaVersion: SCHEMA_VERSION }));
  } catch { /* Un borrador ilegible se conserva. */ }
}

async function requestPersistentStorage(storage) {
  const marker = 'zenith_storage_persist_requested';
  try {
    if (!navigator.storage?.persist || storage.getItem(marker)) return;
    storage.setItem(marker, '1');
    if (!await navigator.storage.persisted?.()) await navigator.storage.persist();
  } catch { /* El guardado no depende de esta mejora del navegador. */ }
}

function retainFailure(key, backup, error, storage) {
  const failed = { ...backup, lastError: error?.code || error?.message || 'unknown' };
  if (isPermanentWorkoutError(error) || backup.attempts >= MAX_RECOVERY_ATTEMPTS) {
    // Primero se guarda la copia definitiva; solo después se retira de la cola.
    storage.setItem(UNSYNCABLE_PREFIX + backup.id, JSON.stringify(failed));
    storage.removeItem(key);
    return true;
  }
  storage.setItem(key, JSON.stringify(failed));
  return false;
}

export function newWorkoutId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const n = globalThis.crypto?.getRandomValues
      ? globalThis.crypto.getRandomValues(new Uint8Array(1))[0] % 16
      : Math.floor(Math.random() * 16);
    return (c === 'x' ? n : (n & 3) | 8).toString(16);
  });
}

export function resolveSessionDate(startedAtMs, now = Date.now()) {
  return new Date(typeof startedAtMs === 'number' && Number.isFinite(startedAtMs)
    && startedAtMs <= now && now - startedAtMs < 12 * 60 * 60 * 1000 ? startedAtMs : now);
}

export function settleOrQueue(promise, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve('queued'), timeoutMs);
    Promise.resolve(promise).then(() => {
      clearTimeout(timer);
      resolve('synced');
    }, error => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

function workoutData(backup, deps) {
  return {
    ...backup.data,
    date: deps.Timestamp.fromDate(new Date(backup.dateMs)),
    createdAt: deps.serverTimestamp(),
    updatedAt: deps.serverTimestamp(),
  };
}

// Evita reenviar una escritura que el SDK todavía está intentando confirmar.
const activeWrites = new Set();

/** Con la API, la versión del documento sustituye a la transacción de Firestore. */
export async function commitApiWorkoutEdit(backup, deps = {}) {
  const apiDeps = { getApiWorkout, replaceApiWorkout, ...deps };
  // Un entreno creado en este dispositivo se edita por su id del backend.
  const id = backendWorkoutId(backup.id);
  const current = await apiDeps.getApiWorkout(id);
  const result = backup.base?.version === current.version
    ? { data: { ...backup.data }, conflicts: 0 }
    : mergeWorkout3(backup.base, backup.data, current);
  await apiDeps.replaceApiWorkout(id, { ...current, ...result.data, sessionType: current.sessionType },
    current.version, { storedEffortScale: current.effortScale });
  return result.conflicts;
}

export function commitWorkoutEdit(backup, deps = {}) {
  if (isApiMode() && !deps.runTransaction) return commitApiWorkoutEdit(backup, deps);
  const api = { db, doc, runTransaction, serverTimestamp, ...deps };
  const ref = api.doc(api.db, 'workouts', backup.id);
  return api.runTransaction(api.db, async transaction => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw Object.assign(new Error('Entreno eliminado'), { code: 'not-found' });
    const current = snapshot.data();
    const result = sameWorkoutVersion(backup.base.updatedAt, current.updatedAt)
      ? { data: { ...backup.data }, conflicts: 0 }
      : mergeWorkout3(backup.base, backup.data, current);
    if ('totalVolume' in current || 'totalVolume' in result.data) {
      result.data.totalVolume = (result.data.exercises || []).reduce((sum, ex) => sum + getExerciseVolume(ex), 0);
    }
    transaction.update(ref, { ...result.data, updatedAt: api.serverTimestamp() });
    return result.conflicts;
  });
}

function startEditWrite(key, backup, api, onConflicts) {
  activeWrites.add(key);
  const write = Promise.resolve().then(() => commitWorkoutEdit(backup, api));
  write.then(conflicts => {
    activeWrites.delete(key);
    api.storage.removeItem(key);
    api.storage.removeItem(UNSYNCABLE_PREFIX + backup.id);
    notifyWorkoutPersistence();
    if (conflicts) {
      if (onConflicts) onConflicts(conflicts);
      else globalThis.window?.dispatchEvent(new CustomEvent('zenith:workout-merge', { detail: { userId: backup.userId, conflicts } }));
    }
  }, error => {
    activeWrites.delete(key);
    const unsyncable = retainFailure(key, backup, error, api.storage);
    notifyWorkoutPersistence();
    // Sin red no es un fallo: la copia sigue en cola y se reintenta sola.
    if (isApiMode() && !isPermanentWorkoutError(error) && !unsyncable) return;
    globalThis.window?.dispatchEvent(new CustomEvent('zenith:workout-sync-failed', {
      detail: { id: backup.id, userId: backup.userId, unsyncable }
    }));
  });
  return write;
}

/* ─── Modo API: guardar primero en el dispositivo y enviar en segundo plano ─── */

// Altas en vuelo (clave → promesa) y altas recién confirmadas que el listado del
// backend aún no trae: la interfaz las sigue viendo sin parpadeos.
const activeCreates = new Map();
const confirmedCreates = new Map();
const CONFIRMED_TTL_MS = 5 * 60 * 1000;

const readBackup = (key, storage = localStorage) => {
  try { return JSON.parse(storage.getItem(key)); } catch { return null; }
};

/** Entrenos del dispositivo pendientes de subir o recién subidos (para pintarlos ya). */
export function getLocalWorkoutBackups(userId, storage = globalThis.localStorage) {
  if (!storage) return [];
  const now = Date.now();
  for (const [id, entry] of confirmedCreates) if (now - entry.at > CONFIRMED_TTL_MS) confirmedCreates.delete(id);
  const pending = getPendingWorkoutIds(userId, storage).map(id => ({ ...readBackup(PENDING_PREFIX + id, storage), pending: true }))
    .filter(backup => backup?.id);
  const confirmed = [...confirmedCreates.values()].filter(entry => entry.backup.userId === userId && !pending.some(b => b.id === entry.backup.id))
    .map(entry => ({ ...entry.backup, pending: false }));
  return [...pending, ...confirmed];
}

/** El listado del backend ya trae ese entreno: deja de hacer falta la copia confirmada. */
export function forgetConfirmedWorkouts(ids) {
  ids.forEach(id => confirmedCreates.delete(id));
}

/**
 * Borra un entreno que todavía no ha salido del dispositivo. Devuelve true si era
 * solo local (no hay nada que borrar en el backend).
 */
export function discardPendingWorkout(id) {
  const key = PENDING_PREFIX + id;
  const backup = readBackup(key);
  confirmedCreates.delete(id);
  if (!backup) return false;
  if (backup.operation === 'edit') {
    localStorage.removeItem(key);
    notifyWorkoutPersistence();
    return false;
  }
  if (activeWrites.has(key)) return false;
  localStorage.removeItem(key);
  localStorage.removeItem(UNSYNCABLE_PREFIX + id);
  notifyWorkoutPersistence();
  return true;
}

function startApiCreate(key, backup, onConfirmed) {
  activeWrites.add(key);
  const write = Promise.resolve()
    .then(() => createApiWorkout(backup.data, new Date(backup.dateMs), backup.id))
    .then(() => {
      localStorage.removeItem(key);
      localStorage.removeItem(UNSYNCABLE_PREFIX + backup.id);
      confirmedCreates.set(backup.id, { backup, at: Date.now() });
      notifyWorkoutPersistence();
      if (onConfirmed) Promise.resolve().then(onConfirmed).catch(error => console.error(error));
      return 'synced';
    }, error => {
      if (isNetworkError(error) || error?.status === 401 || error?.status === 419) return 'queued';
      const unsyncable = retainFailure(key, backup, error, localStorage);
      notifyWorkoutPersistence();
      globalThis.window?.dispatchEvent(new CustomEvent('zenith:workout-sync-failed', {
        detail: { id: backup.id, kind: backup.kind, userId: backup.userId, unsyncable }
      }));
      return 'failed';
    })
    .finally(() => {
      activeWrites.delete(key);
      activeCreates.delete(key);
    });
  activeCreates.set(key, write);
  return write;
}

async function saveApiWorkoutEdit({ id, userId, data, base, onConflicts }) {
  const key = PENDING_PREFIX + id;
  const existing = readBackup(key);
  if (existing && existing.operation !== 'edit') {
    // Editar un entreno que aún no ha subido: se corrige la copia pendiente.
    if (activeCreates.has(key)) {
      void activeCreates.get(key).then(() => saveApiWorkoutEdit({ id, userId, data, base, onConflicts }));
      return 'local';
    }
    localStorage.setItem(key, JSON.stringify({ ...existing, data: { ...existing.data, ...data }, savedAt: Date.now() }));
    notifyWorkoutPersistence();
    return globalThis.navigator?.onLine === false ? 'queued' : 'local';
  }
  const backup = migrateBackup({ id, userId, operation: 'edit', data, base: existing?.base ?? base, savedAt: Date.now() });
  localStorage.setItem(key, JSON.stringify(backup));
  notifyWorkoutPersistence();
  if (globalThis.navigator?.onLine === false) return 'queued';
  if (!activeWrites.has(key)) void startEditWrite(key, backup, { storage: localStorage }, onConflicts).catch(() => {});
  return 'local';
}

export async function saveWorkoutEdit({ id, userId, data, base, timeoutMs, onConflicts }) {
  if (isApiMode()) return saveApiWorkoutEdit({ id, userId, data, base, onConflicts });
  const key = PENDING_PREFIX + id;
  const backup = migrateBackup({ id, userId, operation: 'edit', data, base, savedAt: Date.now() });
  localStorage.setItem(key, JSON.stringify(backup));
  notifyWorkoutPersistence();
  if (globalThis.navigator?.onLine === false) return 'queued';
  try {
    return await settleOrQueue(startEditWrite(key, backup, { storage: localStorage }, onConflicts), timeoutMs);
  } catch (error) {
    if (isPermanentWorkoutError(error)) throw error;
    return 'queued';
  }
}

export async function saveNewWorkout({ id, userId, kind, data, sessionDate, draft = null, timeoutMs, onConfirmed }) {
  const key = PENDING_PREFIX + id;
  const apiMode = isApiMode();
  // El reintento manual de un cardio puede coincidir con la recuperación de la misma copia.
  if (apiMode && kind === 'cardio' && activeWrites.has(key)) return 'queued';
  const backup = migrateBackup({ id, userId, kind, data, dateMs: sessionDate.getTime(), draft, savedAt: Date.now() });
  localStorage.setItem(key, JSON.stringify(backup));
  notifyWorkoutPersistence();
  void requestPersistentStorage(localStorage);
  if (apiMode) {
    // Guardado instantáneo: la copia del dispositivo ya es el entreno; se sube en segundo plano.
    // Los logros se calculan en el dispositivo: no esperan a que el entreno suba.
    if (onConfirmed) Promise.resolve().then(onConfirmed).catch(error => console.error(error));
    if (globalThis.navigator?.onLine === false) return 'queued';
    void startApiCreate(key, backup);
    return 'local';
  }
  try {
    const write = apiMode
      ? createApiWorkout(backup.data, new Date(backup.dateMs), id)
      : setDoc(doc(db, 'workouts', id), workoutData(backup, { Timestamp, serverTimestamp }));
    activeWrites.add(key);
    write.then(() => {
      activeWrites.delete(key);
      localStorage.removeItem(key);
      localStorage.removeItem(UNSYNCABLE_PREFIX + id);
      notifyWorkoutPersistence();
      if (onConfirmed) Promise.resolve().then(onConfirmed).catch(error => console.error(error));
    }, error => {
      activeWrites.delete(key);
      const unsyncable = retainFailure(key, backup, error, localStorage);
      notifyWorkoutPersistence();
      window.dispatchEvent(new CustomEvent('zenith:workout-sync-failed', { detail: { id, kind, userId, unsyncable } }));
    });
    return await settleOrQueue(write, timeoutMs);
  } catch (error) {
    // También conserva los fallos síncronos de construcción de la escritura.
    if (localStorage.getItem(key)) retainFailure(key, backup, error, localStorage);
    notifyWorkoutPersistence();
    throw error;
  }
}

function restoreAttempt(key, backup, storage) {
  if (!storage.getItem(key)) return;
  backup.attempts = Math.max(0, (backup.attempts || 1) - 1);
  storage.setItem(key, JSON.stringify(backup));
}

const recoveries = new Map();
export function recoverPendingWorkouts({ userId, deps = {} }) {
  if (recoveries.has(userId)) return recoveries.get(userId);
  const recovery = recover({ userId, deps }).finally(() => recoveries.delete(userId));
  recoveries.set(userId, recovery);
  return recovery;
}

async function recover({ userId, deps }) {
  const api = { db, storage: globalThis.localStorage, doc, setDoc, Timestamp, serverTimestamp, getDocFromServer, ...deps };
  const summary = { confirmed: 0, retried: 0, unsyncable: 0, pending: 0 };
  migrateWorkoutDraft(api.storage);
  const backups = getPendingWorkoutIds(userId, api.storage).map(id => {
    const key = PENDING_PREFIX + id;
    const backup = migrateBackup(JSON.parse(api.storage.getItem(key)));
    api.storage.setItem(key, JSON.stringify(backup));
    return { key, backup };
  });
  for (const { key, backup } of backups) {
    if (activeWrites.has(key)) {
      summary.pending++;
      continue;
    }
    if (backup.attempts >= MAX_RECOVERY_ATTEMPTS) {
      retainFailure(key, backup, { code: 'retry-limit' }, api.storage);
      summary.unsyncable++;
      continue;
    }
    backup.attempts++;
    api.storage.setItem(key, JSON.stringify(backup));
    try {
      if (backup.operation === 'edit' && isApiMode() && !deps.runTransaction) {
        try {
          await startEditWrite(key, backup, api);
          summary.retried++;
        } catch (error) {
          if (isPermanentWorkoutError(error)) summary.unsyncable++;
          else {
            restoreAttempt(key, backup, api.storage);
            summary.pending++;
          }
        }
        continue;
      }
      if (backup.operation === 'edit') {
        const result = await settleOrQueue(startEditWrite(key, backup, api));
        if (result === 'queued') summary.pending++;
        else summary.retried++;
        continue;
      }
      if (isApiMode() && !deps.getDocFromServer) {
        // El id local viaja como client_id: si el envío anterior llegó, la API devuelve ese entreno.
        activeWrites.add(key);
        try {
          await createApiWorkout(backup.data, new Date(backup.dateMs), backup.id);
          api.storage.removeItem(key);
          api.storage.removeItem(UNSYNCABLE_PREFIX + backup.id);
          confirmedCreates.set(backup.id, { backup, at: Date.now() });
          summary.retried++;
        } catch (error) {
          if (!isPermanentWorkoutError(error)) {
            // Sin red o sesión caducada: no gasta intento.
            restoreAttempt(key, backup, api.storage);
            summary.pending++;
            continue;
          }
          throw error;
        } finally {
          activeWrites.delete(key);
        }
        continue;
      }
      const ref = api.doc(api.db, 'workouts', backup.id);
      const snapshot = await api.getDocFromServer(ref);
      if (snapshot.exists()) {
        api.storage.removeItem(key);
        api.storage.removeItem(UNSYNCABLE_PREFIX + backup.id);
        summary.confirmed++;
      } else {
        const write = api.setDoc(ref, workoutData(backup, api));
        activeWrites.add(key);
        let queued = false;
        write.then(() => {
          activeWrites.delete(key);
          api.storage.removeItem(key);
          api.storage.removeItem(UNSYNCABLE_PREFIX + backup.id);
          notifyWorkoutPersistence();
        }, error => {
          activeWrites.delete(key);
          if (!queued) return;
          retainFailure(key, backup, error, api.storage);
          notifyWorkoutPersistence();
          globalThis.window?.dispatchEvent(new CustomEvent('zenith:workout-sync-failed', {
            detail: { id: backup.id, userId, unsyncable: isPermanentWorkoutError(error) || backup.attempts >= MAX_RECOVERY_ATTEMPTS }
          }));
        });
        queued = await settleOrQueue(write) === 'queued';
        if (queued) summary.pending++;
        else summary.retried++;
      }
    } catch (error) {
      if (api.storage.getItem(UNSYNCABLE_PREFIX + backup.id) || retainFailure(key, backup, error, api.storage)) summary.unsyncable++;
      else summary.pending++;
    }
  }
  notifyWorkoutPersistence();
  return summary;
}

export async function synchronizeWorkouts(userId) {
  const summary = await recoverPendingWorkouts({ userId });
  if (isApiMode()) {
    const { flushOutbox } = await import('../data/offline/outbox');
    const outbox = await flushOutbox(userId);
    summary.unsyncable += outbox.failed;
    summary.pending += outbox.pending;
  }
  if (!isApiMode()) await waitForPendingWrites(db);
  return summary;
}
