/**
 * Ejercicios propios (custom_exercises ↔ /zenith/exercises?scope=custom).
 * El descanso por tipo de serie (rest) viaja con el ejercicio en las dos fuentes.
 */
import { addDoc, collection, deleteDoc, doc, getDocs, onSnapshot, query, setDoc, where } from 'firebase/firestore';
import { db } from '../../firebase';
import { isApiMode } from '../source';
import { api } from '../api/client';
import { exerciseToApi } from '../api/mappers';
import { createCustomExercise as apiCreate, listCustomExercises as apiList, loadCatalog } from '../api/catalog';
import { loadCached, subscribeResource } from '../api/live';
import { getApiUser } from '../api/session';
import { enqueue, newLocalId, registerOutboxHandler } from '../offline/outbox';

/* ─── Cola sin conexión ─────────────────────────────────────────────── */

const sameExercise = (ex, id, resolveId) => ex.docId === id || ex.docId === resolveId(id);
const normalized = (name) => String(name || '').trim().toUpperCase();

registerOutboxHandler('customExercise.create', {
  createsId: 'id',
  apply: {
    custom_exercises: (list, { id, data }, { resolveId }) => {
      if (!Array.isArray(list) || list.some((ex) => sameExercise(ex, id, resolveId))) return list;
      return [...list, { ...data, id, docId: id, exerciseId: id, pending: true }];
    },
  },
  invalidates: ['exercises'],
  async run({ data }) {
    try {
      const created = await apiCreate(data);
      return { id: created?.id };
    } catch (error) {
      // 422: ya existe (p. ej. lo creó al subir un entreno que lo usaba). Se toma ese.
      if (error?.status !== 422) throw error;
      const { list } = await loadCatalog({ force: true });
      const found = list.find((ex) => !ex.is_system && normalized(ex.name) === normalized(data.name));
      if (!found) throw error;
      return { id: found.id };
    }
  },
});

registerOutboxHandler('customExercise.update', {
  apply: {
    custom_exercises: (list, { id, data }, { resolveId }) => (Array.isArray(list)
      ? list.map((ex) => (sameExercise(ex, id, resolveId) ? { ...ex, ...data, pending: true } : ex))
      : list),
  },
  invalidates: ['exercises'],
  async run({ id, data }, { resolveId }) {
    await api.patch(`/zenith/exercises/${resolveId(id)}`, exerciseToApi(data));
    await loadCatalog({ force: true });
  },
});

registerOutboxHandler('customExercise.delete', {
  apply: {
    custom_exercises: (list, { id }, { resolveId }) => (Array.isArray(list) ? list.filter((ex) => !sameExercise(ex, id, resolveId)) : list),
  },
  invalidates: ['exercises'],
  async run({ id }, { resolveId }) {
    // Si está en una rutina, el backend lo archiva en vez de borrarlo.
    try { await api.delete(`/zenith/exercises/${resolveId(id)}`); } catch (error) {
      if (error?.status !== 404) throw error;
    }
    await loadCatalog({ force: true });
  },
});

const requireUid = () => {
  const uid = getApiUser()?.uid;
  if (!uid) throw new Error('Sin sesión.');
  return uid;
};
import { readExtra, writeExtras } from './localExtras';

const fromDoc = (customDoc) => {
  const data = customDoc.data();
  return { ...data, docId: customDoc.id, exerciseId: data.exerciseId || data.id || customDoc.id };
};

// Versiones anteriores guardaban el descanso en el dispositivo: se sube una vez al backend.
const LEGACY_REST_KEY = 'exerciseRest';
async function migrateLegacyRest(list) {
  const legacy = readExtra(LEGACY_REST_KEY, null);
  if (!legacy || typeof legacy !== 'object' || !Object.keys(legacy).length) return list;
  writeExtras({ [LEGACY_REST_KEY]: null });
  const pending = list.filter((ex) => legacy[ex.docId] && !ex.rest);
  await Promise.all(pending.map((ex) => api.patch(`/zenith/exercises/${ex.docId}`, { rest: legacy[ex.docId] }).catch(() => null)));
  if (!pending.length) return list;
  await loadCatalog({ force: true });
  return apiList();
}
const withRest = (list) => migrateLegacyRest(list);

export function subscribeCustomExercises(uid, onData, onError) {
  if (isApiMode()) return subscribeResource('exercises', async () => withRest(await apiList()), onData, onError, { cacheKey: 'custom_exercises' });
  const q = query(collection(db, 'custom_exercises'), where('userId', '==', uid));
  return onSnapshot(q, (snap) => onData(snap.docs.map(fromDoc)), onError);
}

export async function listCustomExercises(uid) {
  if (isApiMode()) return loadCached('custom_exercises', async () => withRest(await apiList()));
  const snap = await getDocs(query(collection(db, 'custom_exercises'), where('userId', '==', uid)));
  return snap.docs.map(fromDoc);
}

/**
 * Crea un ejercicio propio. Devuelve { docId, exerciseId } (con la API, ambos son
 * el UUID del backend). `data` lleva name, muscle, type y opcionalmente rest.
 */
export async function createCustomExercise(uid, data) {
  if (isApiMode()) {
    // Se puede usar al momento (también en un entreno sin conexión) y se crea al haber red.
    const id = newLocalId();
    enqueue(requireUid(), 'customExercise.create', { id, data: JSON.parse(JSON.stringify(data)) });
    return { docId: id, exerciseId: id };
  }
  const ref = await addDoc(collection(db, 'custom_exercises'), { ...data, userId: uid });
  return { docId: ref.id, exerciseId: data.exerciseId || data.id || ref.id };
}

/** Variante que fija el id del documento antes de escribir (cola sin conexión de Firestore). */
export function createCustomExerciseWithRef(uid, data) {
  if (isApiMode()) return { ref: null, write: createCustomExercise(uid, data) };
  const ref = doc(collection(db, 'custom_exercises'));
  return { ref, docId: ref.id, write: setDoc(ref, { ...data, userId: uid }) };
}

export async function updateCustomExercise(uid, docId, data) {
  if (isApiMode()) {
    enqueue(requireUid(), 'customExercise.update', { id: docId, data: JSON.parse(JSON.stringify(data)) });
    return;
  }
  await setDoc(doc(db, 'custom_exercises', docId), { ...data, userId: uid }, { merge: true });
}

export async function deleteCustomExercise(docId) {
  if (isApiMode()) {
    enqueue(requireUid(), 'customExercise.delete', { id: docId });
    return;
  }
  await deleteDoc(doc(db, 'custom_exercises', docId));
}
