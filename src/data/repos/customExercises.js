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
import { invalidate, subscribeResource } from '../api/live';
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
  if (isApiMode()) return subscribeResource('exercises', async () => withRest(await apiList()), onData, onError);
  const q = query(collection(db, 'custom_exercises'), where('userId', '==', uid));
  return onSnapshot(q, (snap) => onData(snap.docs.map(fromDoc)), onError);
}

export async function listCustomExercises(uid) {
  if (isApiMode()) return withRest(await apiList());
  const snap = await getDocs(query(collection(db, 'custom_exercises'), where('userId', '==', uid)));
  return snap.docs.map(fromDoc);
}

/**
 * Crea un ejercicio propio. Devuelve { docId, exerciseId } (con la API, ambos son
 * el UUID del backend). `data` lleva name, muscle, type y opcionalmente rest.
 */
export async function createCustomExercise(uid, data) {
  if (isApiMode()) {
    const created = await apiCreate(data);
    return { docId: created.id, exerciseId: created.id };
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
    const body = exerciseToApi(data);
    await api.patch(`/zenith/exercises/${docId}`, body);
    await loadCatalog({ force: true });
    invalidate('exercises');
    return;
  }
  await setDoc(doc(db, 'custom_exercises', docId), { ...data, userId: uid }, { merge: true });
}

export async function deleteCustomExercise(docId) {
  if (isApiMode()) {
    // Si está en una rutina, el backend lo archiva en vez de borrarlo.
    await api.delete(`/zenith/exercises/${docId}`);
    await loadCatalog({ force: true });
    invalidate('exercises');
    return;
  }
  await deleteDoc(doc(db, 'custom_exercises', docId));
}
