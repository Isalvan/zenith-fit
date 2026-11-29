/**
 * Catálogo de ejercicios de la API en memoria, para traducir los ids de la
 * interfaz ('bench-press', 'custom-…', UUID) al UUID del backend.
 */
import { api } from './client';
import { exerciseFromApi, exerciseToApi, frontExerciseId, isUuid, muscleToCode, equipmentToCode } from './mappers';
import { invalidate } from './live';

let cache = null;      // { list, byFront, byBackend, byKey }
let loading = null;

const normalizeName = (name) => String(name || '').trim().toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const keyOf = (name, muscleCode, equipmentCode) => `${normalizeName(name)}|${muscleCode}|${equipmentCode}`;
const nameKey = (name) => normalizeName(name);

function build(list) {
  const byFront = new Map();
  const byBackend = new Map();
  const byKey = new Map();
  const byName = new Map();
  list.forEach((ex) => {
    byFront.set(frontExerciseId(ex), ex);
    byBackend.set(ex.id, ex);
    byKey.set(keyOf(ex.name, ex.muscle_code, ex.equipment_code), ex);
    if (!byName.has(nameKey(ex.name))) byName.set(nameKey(ex.name), ex);
  });
  return { list, byFront, byBackend, byKey, byName };
}

export async function loadCatalog({ force = false } = {}) {
  if (cache && !force) return cache;
  if (!loading) {
    loading = api.get('/zenith/exercises', { status: 'all' })
      .then((res) => { cache = build(res?.data || []); return cache; })
      .finally(() => { loading = null; });
  }
  return loading;
}

export function resetCatalog() {
  cache = null;
}

/** Ejercicios propios (activos) con la forma de custom_exercises. */
export async function listCustomExercises() {
  const { list } = await loadCatalog();
  return list.filter((ex) => !ex.is_system && ex.is_active !== false).map(exerciseFromApi);
}

/** UUID del backend para un snapshot de la interfaz, o null si no existe. */
export function findBackendId(snapshot, catalog = cache) {
  if (!catalog || !snapshot) return null;
  const id = snapshot.exerciseId || snapshot.id;
  if (id && catalog.byFront.has(id)) return catalog.byFront.get(id).id;
  if (isUuid(id) && catalog.byBackend.has(id)) return id;
  const key = keyOf(snapshot.name, muscleToCode(snapshot.muscle), equipmentToCode(snapshot.type));
  if (catalog.byKey.has(key)) return catalog.byKey.get(key).id;
  const byName = catalog.byName.get(nameKey(snapshot.name));
  return byName ? byName.id : null;
}

export async function createCustomExercise(snapshot) {
  const res = await api.post('/zenith/exercises', exerciseToApi(snapshot));
  const created = res?.data;
  if (cache && created) {
    cache = build([...cache.list, created]);
  }
  invalidate('exercises');
  return created;
}

/**
 * Resuelve todos los snapshots a UUID, creando como ejercicio propio los que no
 * existan en el backend (pasa con ejercicios propios de Firestore). Devuelve la
 * función síncrona resolveId que esperan los mapeadores.
 */
export async function prepareResolver(snapshots) {
  let catalog = await loadCatalog();
  const missing = [];
  snapshots.filter(Boolean).forEach((s) => {
    if (!s.name && !s.exerciseId) return;
    if (!findBackendId(s, catalog) && !missing.some((m) => nameKey(m.name) === nameKey(s.name))) missing.push(s);
  });
  for (const snapshot of missing) {
    if (!snapshot.name) continue;
    try {
      await createCustomExercise(snapshot);
    } catch (error) {
      // 422 por duplicado: el catálogo estaba desfasado. Se recarga y se sigue.
      if (error?.status !== 422) throw error;
    }
  }
  if (missing.length) catalog = await loadCatalog({ force: true });
  return (snapshot) => findBackendId(snapshot, catalog);
}

/** Snapshots que contiene una rutina o un entreno (principal, elegido y alternativas). */
export function snapshotsOf(exercises = []) {
  return exercises.flatMap((ex) => [
    ex,
    ex.mainExerciseId || ex.mainName ? { exerciseId: ex.mainExerciseId, name: ex.mainName, muscle: ex.mainMuscle, type: ex.mainType } : null,
    ...(ex.alternatives || []),
  ]).filter(Boolean);
}
