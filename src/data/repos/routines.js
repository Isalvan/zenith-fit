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
import { loadCached, subscribeResource } from '../api/live';
import { getApiUser } from '../api/session';
import { enqueue, newLocalId, registerOutboxHandler } from '../offline/outbox';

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

/* ─── Cola sin conexión ─────────────────────────────────────────────── */

const sameRoutine = (routine, id, resolveId) => routine.id === id || routine.id === resolveId(id);

registerOutboxHandler('routine.create', {
  createsId: 'id',
  apply: {
    routines: (list, { id, routine }, { resolveId }) => {
      if (!Array.isArray(list)) return list;
      // Ya confirmada y presente en el listado del backend: no se duplica.
      if (list.some((r) => sameRoutine(r, id, resolveId))) return list;
      return [...list, { exercises: [], ...routine, id, isActive: true, pending: true }];
    },
  },
  invalidates: ['routines'],
  async run({ routine, clientId }) {
    const resolveId = await prepareResolver(snapshotsOf(routine.exercises));
    const { body } = routineToApi(routine, resolveId, { keepIds: false });
    const res = await api.post('/zenith/routines', clientId ? { ...body, client_id: clientId } : body);
    return { id: res?.data?.id };
  },
});

registerOutboxHandler('routine.update', {
  apply: {
    routines: (list, { id, patch }, { resolveId }) => (Array.isArray(list)
      ? list.map((r) => (sameRoutine(r, id, resolveId) ? { ...r, ...patch, pending: true } : r))
      : list),
  },
  invalidates: ['routines'],
  async run({ id, patch }, { resolveId }) {
    await sendRoutineUpdate(resolveId(id), patch);
  },
});

registerOutboxHandler('routine.delete', {
  apply: {
    routines: (list, { id }, { resolveId }) => (Array.isArray(list) ? list.filter((r) => !sameRoutine(r, id, resolveId)) : list),
  },
  invalidates: ['routines', 'plan'],
  async run({ id }, { resolveId }) {
    try { await api.delete(`/zenith/routines/${resolveId(id)}`); } catch (error) {
      if (error?.status !== 404) throw error;
    }
  },
});

const requireUid = () => {
  const uid = getApiUser()?.uid;
  if (!uid) throw new Error('Sin sesión.');
  return uid;
};

async function sendRoutineUpdate(id, patch) {
  const current = await getApiRoutine(id);
  const next = { ...current, ...patch };
  // Al cambiar los ejercicios, los ids de huecos y series de la interfaz no son fiables.
  const keepIds = !('exercises' in patch);
  const resolveId = await prepareResolver(snapshotsOf(next.exercises));
  const { body, warnings } = routineToApi(next, resolveId, { version: current.version, keepIds });
  await api.put(`/zenith/routines/${id}`, body);
  return warnings;
}

export function subscribeRoutines(uid, onData, onError) {
  if (isApiMode()) return subscribeResource(['routines', 'exercises'], loadApiRoutines, onData, onError, { cacheKey: 'routines' });
  const q = query(collection(db, 'routines'), where('userId', '==', uid));
  return onSnapshot(q, (snapshot) => onData(snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))), onError);
}

export async function listRoutines(uid) {
  if (isApiMode()) return loadCached('routines', loadApiRoutines);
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
    // Se ve al momento con un id temporal y se crea en el backend en cuanto haya red.
    const id = newLocalId();
    const plain = JSON.parse(JSON.stringify({ ...routine, createdAt: undefined }));
    enqueue(requireUid(), 'routine.create', { id, clientId: id.slice(6), routine: plain });
    return { id, warnings: [] };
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
    enqueue(requireUid(), 'routine.update', { id, patch: JSON.parse(JSON.stringify(patch)) });
    return { warnings: [] };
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
    enqueue(requireUid(), 'routine.delete', { id });
    return;
  }
  await deleteDoc(doc(db, 'routines', id));
}

