/**
 * Ejercicios propios (custom_exercises ↔ /zenith/exercises?scope=custom).
 * El descanso por tipo de serie (rest) no existe en la API: con la fuente API se
 * guarda en el dispositivo, por id de ejercicio.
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

const restMap = () => readExtra('exerciseRest', {}) || {};
const withRest = (list) => {
  const rests = restMap();
  return list.map((ex) => (rests[ex.docId] ? { ...ex, rest: rests[ex.docId] } : ex));
};
const saveRest = (id, rest) => {
  const rests = { ...restMap() };
  if (rest && Object.keys(rest).length) rests[id] = rest;
  else delete rests[id];
  writeExtras({ exerciseRest: rests });
};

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
    if (data.rest) saveRest(created.id, data.rest);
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
    if ('rest' in data) saveRest(docId, data.rest);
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
    saveRest(docId, null);
    await loadCatalog({ force: true });
    invalidate('exercises');
    return;
  }
  await deleteDoc(doc(db, 'custom_exercises', docId));
}
