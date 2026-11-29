/**
 * Entrenamientos (workouts ↔ /zenith/workouts).
 *
 * La interfaz necesita los entrenos completos (ejercicios y series) para
 * estadísticas, historial y logros. La API lista solo resúmenes, así que la
 * fuente API pide el detalle de cada uno y lo guarda en caché por firma del
 * resumen (los entrenos cerrados casi nunca cambian). Las peticiones de detalle
 * se reparten para no pasar del límite de 120 por minuto de la API.
 */
import { collection, deleteDoc, doc, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase';
import { isApiMode } from '../source';
import { api, getAllPages } from '../api/client';
import {
  cardioWorkoutToApi, frontExerciseId, strengthWorkoutToApi, workoutFromApi, workoutSignature,
} from '../api/mappers';
import { loadCatalog, prepareResolver, snapshotsOf } from '../api/catalog';
import { invalidate, subscribeResource } from '../api/live';

/* ─── Caché de detalles ────────────────────────────────────────────── */

const CACHE_KEY = 'zenith.apiWorkoutCache.v1';
const DETAIL_BUDGET_PER_MINUTE = 80;

let memoryCache = null; // { [id]: { sig, data } }

function readCache() {
  if (memoryCache) return memoryCache;
  try { memoryCache = JSON.parse(localStorage.getItem(CACHE_KEY)) || {}; } catch { memoryCache = {}; }
  return memoryCache;
}

function persistCache() {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(memoryCache || {})); } catch { /* Sin espacio: queda en memoria. */ }
}

export function clearWorkoutCache() {
  memoryCache = {};
  try { localStorage.removeItem(CACHE_KEY); } catch { /* Ignorado */ }
}

const requestTimes = [];
async function throttle() {
  for (;;) {
    const now = Date.now();
    while (requestTimes.length && now - requestTimes[0] > 60000) requestTimes.shift();
    if (requestTimes.length < DETAIL_BUDGET_PER_MINUTE) {
      requestTimes.push(now);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 60000 - (now - requestTimes[0]) + 50));
  }
}

async function fetchDetail(id) {
  await throttle();
  const res = await api.get(`/zenith/workouts/${id}`);
  return res?.data;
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

const reviveDates = (w) => ({
  ...w,
  date: new Date(w.date),
  createdAt: new Date(w.createdAt),
  updatedAt: w.updatedAt ? new Date(w.updatedAt) : null,
});

/**
 * Carga todos los entrenos completados. `onProgress(parcial)` recibe la lista
 * con lo que ya hay en caché mientras llegan los detalles que faltan.
 */
export async function loadApiWorkouts({ onProgress } = {}) {
  const [summaries, catalog] = await Promise.all([
    getAllPages('/zenith/workouts', {}, { perPage: 100 }),
    loadCatalog(),
  ]);
  const cache = readCache();
  const result = new Map();
  const missing = [];
  summaries.forEach((summary) => {
    const sig = workoutSignature(summary);
    const hit = cache[summary.id];
    if (hit && hit.sig === sig) result.set(summary.id, reviveDates(hit.data));
    else missing.push({ summary, sig });
  });
  const ordered = () => summaries.map((s) => result.get(s.id) || workoutFromApi(s));
  if (missing.length && onProgress) onProgress(ordered().map((w) => withFrontIds(w, catalog)));

  const queue = [...missing];
  const workers = Array.from({ length: Math.min(4, queue.length) }, async () => {
    while (queue.length) {
      const { summary, sig } = queue.shift();
      try {
        const detail = await fetchDetail(summary.id);
        const front = workoutFromApi(detail);
        result.set(summary.id, front);
        cache[summary.id] = { sig, data: front };
      } catch (error) {
        console.warn('No se pudo cargar el entreno', summary.id, error);
      }
    }
  });
  await Promise.all(workers);
  // Se olvidan los entrenos que ya no existen.
  const alive = new Set(summaries.map((s) => s.id));
  Object.keys(cache).forEach((id) => { if (!alive.has(id)) delete cache[id]; });
  persistCache();
  return ordered().map((w) => withFrontIds(w, catalog));
}

export function subscribeApiWorkouts(onData, onError) {
  return subscribeResource(['workouts', 'exercises'], () => loadApiWorkouts({ onProgress: onData }), onData, onError);
}

/* ─── Escrituras ───────────────────────────────────────────────────── */

/** Crea un entreno ya terminado. `data` tiene la forma de Firestore. Devuelve el id del backend. */
export async function createApiWorkout(data, sessionDate) {
  const workout = { ...data, date: sessionDate };
  let res;
  if (data.sessionType === 'cardio') {
    res = await api.post('/zenith/workouts/cardio', cardioWorkoutToApi(workout));
  } else {
    const resolveId = await prepareResolver(snapshotsOf(data.exercises));
    res = await api.post('/zenith/workouts/log', strengthWorkoutToApi(workout, resolveId));
  }
  invalidate('workouts', 'streak', 'personal_bests');
  return res?.data?.id;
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
export async function replaceApiWorkout(id, data, version) {
  let res;
  if (data.sessionType === 'cardio') {
    res = await api.put(`/zenith/workouts/${id}/cardio`, cardioWorkoutToApi(data, { version }));
  } else {
    const resolveId = await prepareResolver(snapshotsOf(data.exercises));
    res = await api.put(`/zenith/workouts/${id}`, strengthWorkoutToApi(data, resolveId, { version }));
  }
  invalidate('workouts', 'streak', 'personal_bests');
  return res?.data;
}

export async function deleteWorkout(id) {
  if (isApiMode()) {
    await api.delete(`/zenith/workouts/${id}`);
    invalidate('workouts', 'streak', 'personal_bests');
    return;
  }
  await deleteDoc(doc(db, 'workouts', id));
}

/** Corrige un cardio ya guardado (CardioLogger en modo edición). */
export async function updateCardioWorkout(id, data, firestoreUpdate) {
  if (!isApiMode()) return firestoreUpdate();
  const current = await getApiWorkout(id);
  const merged = { ...current, ...data, date: current.date, startTime: current.startTime };
  await replaceApiWorkout(id, merged, current.version);
  return 'synced';
}

/** Fusiona varios entrenos en uno nuevo y borra los originales. */
export async function mergeWorkoutsInto(uid, mergedData, deleteIds = []) {
  if (isApiMode()) {
    const date = mergedData.date instanceof Date ? mergedData.date
      : (mergedData.date?.toDate?.() || mergedData.createdAt?.toDate?.() || mergedData.createdAt || new Date());
    await createApiWorkout({ ...mergedData, sessionType: 'strength' }, new Date(date));
    for (const id of deleteIds) await api.delete(`/zenith/workouts/${id}`);
    invalidate('workouts', 'streak', 'personal_bests');
    return;
  }
  const batch = writeBatch(db);
  batch.set(doc(collection(db, 'workouts')), { ...mergedData, userId: uid });
  deleteIds.forEach((id) => batch.delete(doc(db, 'workouts', id)));
  await batch.commit();
}
