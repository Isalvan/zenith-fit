/**
 * Peso corporal (weight_logs/{uid}/entries/{fecha} ↔ /zenith/body-weight).
 */
import { collection, deleteDoc, doc, getDocs, onSnapshot, orderBy, query, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { COLLECTIONS } from '../../db/models';
import { isApiMode } from '../source';
import { api, getAllPages } from '../api/client';
import { bodyWeightFromApi, bodyWeightToApi } from '../api/mappers';
import { invalidate, subscribeResource } from '../api/live';

/** onData recibe [{ id: 'YYYY-MM-DD', date, weight, note, time, ... }] en orden ascendente. */
export function subscribeBodyWeight(uid, onData, onError) {
  if (isApiMode()) {
    return subscribeResource('body_weight', async () => {
      const list = await getAllPages('/zenith/body-weight', {}, { perPage: 200 });
      return list.map(bodyWeightFromApi).sort((a, b) => a.date.localeCompare(b.date));
    }, onData, onError);
  }
  const q = query(collection(db, COLLECTIONS.WEIGHT_LOGS, uid, 'entries'), orderBy('date', 'asc'));
  return onSnapshot(q, (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), onError);
}

export async function upsertBodyWeight(uid, { id, weight, note, time, isNew }) {
  if (isApiMode()) {
    await api.put(`/zenith/body-weight/${id}`, bodyWeightToApi({ date: id, weight, note, time }));
    invalidate('body_weight');
    return;
  }
  const data = {
    date: id,
    weight: Number(Number(weight).toFixed(1)),
    note: note?.trim() || '',
    time: time?.trim() || '',
    updatedAt: serverTimestamp(),
  };
  if (isNew) data.createdAt = serverTimestamp();
  await setDoc(doc(db, COLLECTIONS.WEIGHT_LOGS, uid, 'entries', id), data, { merge: true });
}

export async function deleteBodyWeight(uid, id) {
  if (isApiMode()) {
    await api.delete(`/zenith/body-weight/${id}`);
    invalidate('body_weight');
    return;
  }
  await deleteDoc(doc(db, COLLECTIONS.WEIGHT_LOGS, uid, 'entries', id));
}

export async function listBodyWeight(uid) {
  if (isApiMode()) {
    const list = await getAllPages('/zenith/body-weight', {}, { perPage: 200 });
    return list.map(bodyWeightFromApi).sort((a, b) => a.date.localeCompare(b.date));
  }
  const snap = await getDocs(query(collection(db, COLLECTIONS.WEIGHT_LOGS, uid, 'entries'), orderBy('date', 'asc')));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
