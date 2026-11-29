/**
 * Rutinas (routines ↔ /zenith/routines).
 *
 * La interfaz trabaja con la forma de Firestore. Con la API:
 *  - las alternativas pasan a opciones del hueco (el principal y hasta 10 alternativas),
 *  - los valores de cada serie viajan tal como se escribieron (`entry`, `drops`) y el descanso en `rest`,
 *  - cada guardado envía la versión y el backend responde 409 si otra sesión cambió la rutina.
 */
import { addDoc, collection, deleteDoc, doc, getDocs, onSnapshot, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { db } from '../../firebase';
import { isApiMode } from '../source';
import { api } from '../api/client';
import { frontExerciseId, routineFromApi, routineToApi } from '../api/mappers';
import { loadCatalog, prepareResolver, snapshotsOf } from '../api/catalog';
import { invalidate, subscribeResource } from '../api/live';

// Las opciones de una rutina vienen en forma compacta, sin system_key: se pasa el
// UUID de los ejercicios del sistema a su clave ('bench-press'), como en los entrenos.
function withFrontIds(routine, catalog) {
  const front = (id) => {
    const known = id && catalog?.byBackend.get(id);
    return known ? frontExerciseId(known) : id;
  };
  return {
    ...routine,
    exercises: routine.exercises.map((ex) => ({
      ...ex,
      exerciseId: front(ex.exerciseId),
      mainExerciseId: front(ex.mainExerciseId),
      alternatives: ex.alternatives.map((alt) => ({ ...alt, exerciseId: front(alt.exerciseId) })),
    })),
  };
}

async function loadApiRoutines() {
  const [res, catalog] = await Promise.all([api.get('/zenith/routines', { status: 'active', include: 'slots' }), loadCatalog()]);
  // La interfaz no conoce las archivadas: se quedan fuera, como borradas.
  return (res?.data || []).map((r) => withFrontIds(routineFromApi(r), catalog)).filter((r) => r.isActive);
}

export function subscribeRoutines(uid, onData, onError) {
  if (isApiMode()) return subscribeResource(['routines', 'exercises'], loadApiRoutines, onData, onError);
  const q = query(collection(db, 'routines'), where('userId', '==', uid));
  return onSnapshot(q, (snapshot) => onData(snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))), onError);
}

export async function listRoutines(uid) {
  if (isApiMode()) return loadApiRoutines();
  const snap = await getDocs(query(collection(db, 'routines'), where('userId', '==', uid)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

async function getApiRoutine(id) {
  const [res, catalog] = await Promise.all([api.get(`/zenith/routines/${id}`), loadCatalog()]);
  return withFrontIds(routineFromApi(res?.data), catalog);
}

/** Crea una rutina. Devuelve { id, warnings }. */
export async function createRoutine(uid, routine) {
  if (isApiMode()) {
    const resolveId = await prepareResolver(snapshotsOf(routine.exercises));
    const { body, warnings } = routineToApi(routine, resolveId, { keepIds: false });
    const res = await api.post('/zenith/routines', body);
    invalidate('routines');
    return { id: res?.data?.id, warnings };
  }
  const ref = await addDoc(collection(db, 'routines'), { ...routine, userId: uid, createdAt: routine.createdAt || new Date() });
  return { id: ref.id, warnings: [] };
}

/**
 * Actualiza campos de una rutina (name, exercises, rest…), como updateDoc.
 * Con la API se lee la versión vigente, se fusiona y se reemplaza entera.
 */
export async function updateRoutine(uid, id, patch) {
  if (isApiMode()) {
    const current = await getApiRoutine(id);
    const next = { ...current, ...patch };
    // Al cambiar los ejercicios, los ids de huecos y series de la interfaz no son fiables.
    const keepIds = !('exercises' in patch);
    const resolveId = await prepareResolver(snapshotsOf(next.exercises));
    const { body, warnings } = routineToApi(next, resolveId, { version: current.version, keepIds });
    await api.put(`/zenith/routines/${id}`, body);
    invalidate('routines');
    return { warnings };
  }
  await updateDoc(doc(db, 'routines', id), { ...patch, userId: uid, updatedAt: serverTimestamp() });
  return { warnings: [] };
}

/** Promesa de escritura cruda de Firestore (para settleOrQueue en modo sin conexión). */
export function updateRoutineWrite(uid, id, patch) {
  if (isApiMode()) return updateRoutine(uid, id, patch);
  return updateDoc(doc(db, 'routines', id), { ...patch, userId: uid, updatedAt: serverTimestamp() });
}

export async function deleteRoutine(id) {
  if (isApiMode()) {
    await api.delete(`/zenith/routines/${id}`);
    invalidate('routines', 'plan');
    return;
  }
  await deleteDoc(doc(db, 'routines', id));
}

