/**
 * Entrenamientos (workouts ↔ /zenith/workouts).
 *
 * La interfaz necesita los entrenos completos (ejercicios y series) para
 * estadísticas, historial y logros: la API los lista completos con
 * `include=exercises`, de 100 en 100.
 */
import { collection, deleteDoc, doc, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase';
import { isApiMode } from '../source';
import { api, getAllPages } from '../api/client';
import {
  cardioWorkoutToApi, frontExerciseId, strengthWorkoutToApi, workoutFromApi,
} from '../api/mappers';
import { loadCatalog, prepareResolver, snapshotsOf } from '../api/catalog';
import { invalidate, subscribeResource } from '../api/live';
import { getApiUser } from '../api/session';
import { enqueue, registerOutboxHandler } from '../offline/outbox';
import { kvGet } from '../offline/kv';

const LEGACY_CACHE_KEY = 'zenith.apiWorkoutCache.v1';

/** Borra la caché de detalles de versiones anteriores (ya no hace falta). */
export function clearWorkoutCache() {
  try { localStorage.removeItem(LEGACY_CACHE_KEY); } catch { /* Ignorado */ }
}

/** Cambia los UUID de ejercicio por los ids de la interfaz ('bench-press' en los del sistema). */
function withFrontIds(workout, catalog) {
  if (!workout.exercises || !catalog) return workout;
  return {
    ...workout,
    exercises: workout.exercises.map((ex) => {
      const known = catalog.byBackend.get(ex.backendExerciseId);
      return known ? { ...ex, exerciseId: frontExerciseId(known) } : ex;
    }),
  };
}

/** Carga todos los entrenos con sus ejercicios y series. */
export async function loadApiWorkouts() {
  const [items, catalog] = await Promise.all([
    getAllPages('/zenith/workouts', { include: 'exercises' }, { perPage: 100 }),
    loadCatalog(),
  ]);
  clearWorkoutCache();
  return items.map((w) => withFrontIds(workoutFromApi(w), catalog));
}

export function subscribeApiWorkouts(onData, onError) {
  return subscribeResource(['workouts', 'exercises'], () => loadApiWorkouts(), onData, onError, { cacheKey: 'workouts' });
}

/** Ids de la API de los entrenos creados en este dispositivo (client_id → id del backend). */
const WORKOUT_IDS_KEY = 'zenith_workout_ids';

export function rememberWorkoutId(clientId, backendId) {
  if (!clientId || !backendId || clientId === backendId) return;
  try {
    const map = JSON.parse(localStorage.getItem(WORKOUT_IDS_KEY) || '{}');
    map[clientId] = backendId;
    const entries = Object.entries(map);
    // Basta con los recientes: los antiguos ya vienen del backend con su clientId.
    localStorage.setItem(WORKOUT_IDS_KEY, JSON.stringify(Object.fromEntries(entries.slice(-200))));
  } catch { /* Sin almacenamiento */ }
}

export function backendWorkoutId(id) {
  try {
    return JSON.parse(localStorage.getItem(WORKOUT_IDS_KEY) || '{}')[id] || id;
  } catch {
    return id;
  }
}

const matchesWorkout = (workout, id) => workout?.id === id || (workout?.clientId && workout.clientId === id);

registerOutboxHandler('workout.delete', {
  apply: { workouts: (list, { id }) => (Array.isArray(list) ? list.filter((w) => !matchesWorkout(w, id)) : list) },
  invalidates: ['workouts', 'streak', 'personal_bests'],
  async run({ id }, { uid, resolveId }) {
    // Si el entreno se creó en este dispositivo, se borra por su id real del backend.
    let target = backendWorkoutId(resolveId(id));
    if (target === id) {
      const cached = await kvGet(`${uid}:workouts`).catch(() => null);
      const found = Array.isArray(cached?.data) ? cached.data.find((w) => matchesWorkout(w, id)) : null;
      if (found) target = found.id;
    }
    try {
      await api.delete(`/zenith/workouts/${target}`);
    } catch (error) {
      if (error?.status !== 404) throw error;
    }
  },
});

/* ─── Escrituras ───────────────────────────────────────────────────── */

/**
 * Crea un entreno ya terminado. `data` tiene la forma de Firestore. `clientId` es el id que la app
 * generó al guardar: si un reintento repite el envío, la API devuelve el mismo entreno sin duplicarlo.
 * Devuelve el id del backend.
 */
export async function createApiWorkout(data, sessionDate, clientId, { replaces } = {}) {
  const workout = { ...data, date: sessionDate, ...(clientId ? { clientId } : {}) };
  let res;
  if (data.sessionType === 'cardio') {
    res = await api.post('/zenith/workouts/cardio', cardioWorkoutToApi(workout));
  } else {
    // El backend actual toma la escala del ajuste de la cuenta al crear la sesión.
    // Puede haber cambiado desde que se escribió el borrador o se encoló el entreno.
    const [resolveId, settings] = await Promise.all([
      prepareResolver(snapshotsOf(data.exercises)),
      data.effortScale ? api.get('/zenith/settings') : null,
    ]);
    const body = strengthWorkoutToApi(workout, resolveId, { storedEffortScale: settings?.data?.effort_scale });
    // Fusión: el backend borra los sustituidos en la misma transacción (como el writeBatch de Firestore).
    if (replaces?.length) body.replaces = replaces;
    res = await api.post('/zenith/workouts/log', body);
  }
  const backendId = res?.data?.id;
  rememberWorkoutId(clientId, backendId);
  invalidate('workouts', 'streak', 'personal_bests');
  return backendId;
}

/** Documento actual de un entreno (forma de la interfaz), con su `version`. */
export async function getApiWorkout(id) {
  const [detail, catalog] = await Promise.all([api.get(`/zenith/workouts/${id}`), loadCatalog()]);
  return withFrontIds(workoutFromApi(detail?.data), catalog);
}

/**
 * Reemplaza el documento de un entreno. La interfaz no conserva los ids de filas
 * y series, así que el backend recrea las series (sus completed_at viajan en el cuerpo).
 */
export async function replaceApiWorkout(id, data, version, { storedEffortScale } = {}) {
  let res;
  if (data.sessionType === 'cardio') {
    res = await api.put(`/zenith/workouts/${id}/cardio`, cardioWorkoutToApi(data, { version }));
  } else {
    const resolveId = await prepareResolver(snapshotsOf(data.exercises));
    res = await api.put(`/zenith/workouts/${id}`, strengthWorkoutToApi(data, resolveId, { version, storedEffortScale }));
  }
  invalidate('workouts', 'streak', 'personal_bests');
  return res?.data;
}

export async function deleteWorkout(id) {
  if (isApiMode()) {
    // Un entreno que aún no ha salido del dispositivo se borra solo en local.
    const { discardPendingWorkout } = await import('../../utils/workoutPersistence');
    if (discardPendingWorkout(id)) return;
    const uid = getApiUser()?.uid;
    if (!uid) throw new Error('Sin sesión.');
    enqueue(uid, 'workout.delete', { id });
    return;
  }
  await deleteDoc(doc(db, 'workouts', id));
}

/** Corrige un cardio ya guardado (CardioLogger en modo edición). */
export async function updateCardioWorkout(id, data, firestoreUpdate, base) {
  if (!isApiMode()) return firestoreUpdate();
  if (base?.version == null) throw new Error('Falta la versión de la sesión de cardio.');
  const updated = { ...data, date: base.date ?? base.createdAt, startTime: base.startTime };
  await replaceApiWorkout(id, updated, base.version);
  return 'synced';
}

/** Fusiona varios entrenos en uno nuevo y borra los originales. */
export async function mergeWorkoutsInto(uid, mergedData, deleteIds = []) {
  if (isApiMode()) {
    const date = mergedData.date instanceof Date ? mergedData.date
      : (mergedData.date?.toDate?.() || mergedData.createdAt?.toDate?.() || mergedData.createdAt || new Date());
    await createApiWorkout({ ...mergedData, sessionType: 'strength' }, new Date(date), undefined, { replaces: deleteIds });
    return;
  }
  const batch = writeBatch(db);
  batch.set(doc(collection(db, 'workouts')), { ...mergedData, userId: uid });
  deleteIds.forEach((id) => batch.delete(doc(db, 'workouts', id)));
  await batch.commit();
}
