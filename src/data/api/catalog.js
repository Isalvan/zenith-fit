/**
 * Catálogo de ejercicios de la API en memoria, para traducir los ids de la
 * interfaz ('bench-press', 'custom-…', UUID) al UUID del backend.
 */
import { api, getApiSessionRevision } from './client';
import { exerciseFromApi, exerciseToApi, frontExerciseId, isUuid, muscleToCode, equipmentToCode } from './mappers';
import { invalidate } from './live';
import { getApiUser } from './session';
import { kvGet, kvSet } from '../offline/kv';
import { isNetworkError, isOnline, offlineError } from '../offline/network';

let scope = null;

function currentScope() {
  const revision = getApiSessionRevision();
  if (scope?.revision !== revision) scope = { revision, cache: null, loading: null };
  return scope;
}

function checkScope(requestScope) {
  if (requestScope !== currentScope()) throw new Error('El catálogo pertenece a una sesión anterior.');
}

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
  const requestScope = currentScope();
  if (requestScope.cache && !force) return requestScope.cache;
  if (!requestScope.loading) {
    const uid = getApiUser()?.uid ?? null;
    const key = uid ? `${uid}:catalog` : null;
    // Sin red, el catálogo guardado en el dispositivo basta para pintar y registrar entrenos.
    const fromDevice = async (error) => {
      const saved = key ? await kvGet(key) : null;
      if (!Array.isArray(saved?.data)) throw error;
      checkScope(requestScope);
      return { catalog: build(saved.data), fresh: false };
    };
    const request = !isOnline() && key
      ? fromDevice(offlineError())
      : api.get('/zenith/exercises', { status: 'all' }).then((res) => {
        checkScope(requestScope);
        const list = res?.data || [];
        if (key) void kvSet(key, { data: list, savedAt: Date.now() });
        return { catalog: build(list), fresh: true };
      }, (error) => {
        if (!isNetworkError(error)) throw error;
        return fromDevice(error);
      });
    requestScope.loading = request
      .then(({ catalog, fresh }) => {
        // La copia del dispositivo no se fija: la siguiente lectura vuelve a probar la red.
        if (fresh) requestScope.cache = catalog;
        return catalog;
      })
      .finally(() => { requestScope.loading = null; });
  }
  return requestScope.loading;
}

export function resetCatalog() {
  scope = null;
}

/** Ejercicios propios (activos) con la forma de custom_exercises. */
export async function listCustomExercises() {
  const requestScope = currentScope();
  const { list } = await loadCatalog();
  checkScope(requestScope);
  return list.filter((ex) => !ex.is_system && ex.is_active !== false).map(exerciseFromApi);
}

/** UUID del backend para un snapshot de la interfaz, o null si no existe. */
export function findBackendId(snapshot, catalog = currentScope().cache) {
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
  const requestScope = currentScope();
  const res = await api.post('/zenith/exercises', exerciseToApi(snapshot));
  checkScope(requestScope);
  const created = res?.data;
  if (requestScope.cache && created) {
    requestScope.cache = build([...requestScope.cache.list, created]);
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
  const requestScope = currentScope();
  let catalog = await loadCatalog();
  checkScope(requestScope);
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
    checkScope(requestScope);
  }
  if (missing.length) catalog = await loadCatalog({ force: true });
  return (snapshot) => {
    checkScope(requestScope);
    return findBackendId(snapshot, catalog);
  };
}

/** Snapshots que contiene una rutina o un entreno (principal, elegido y alternativas). */
export function snapshotsOf(exercises = []) {
  return exercises.flatMap((ex) => [
    ex,
    ex.mainExerciseId || ex.mainName ? { exerciseId: ex.mainExerciseId, name: ex.mainName, muscle: ex.mainMuscle, type: ex.mainType } : null,
    ...(ex.alternatives || []),
  ]).filter(Boolean);
}
