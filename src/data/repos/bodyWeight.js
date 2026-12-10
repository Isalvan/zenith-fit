/**
 * Peso corporal (weight_logs/{uid}/entries/{fecha} ↔ /zenith/body-weight).
 */
import { collection, deleteDoc, doc, getDocs, onSnapshot, orderBy, query, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { COLLECTIONS } from '../../db/models';
import { isApiMode } from '../source';
import { api, getAllPages } from '../api/client';
import { bodyWeightFromApi, bodyWeightToApi } from '../api/mappers';
import { loadCached, subscribeResource } from '../api/live';
import { getApiUser } from '../api/session';
import { enqueue, registerOutboxHandler } from '../offline/outbox';

const sortByDate = (list) => [...list].sort((a, b) => String(a.date).localeCompare(String(b.date)));

// Sin conexión: el pesaje se ve al momento y se envía en cuanto haya red (PUT por fecha, sin duplicados).
registerOutboxHandler('bodyWeight.upsert', {
  apply: {
    body_weight: (list, { id, weight, note, time }) => {
      if (!Array.isArray(list)) return list;
      const entry = { id, date: id, weight: Number(Number(weight).toFixed(1)), note: note?.trim() || '', time: time?.trim() || '', pending: true };
      const found = list.some((e) => e.id === id);
      return sortByDate(found ? list.map((e) => (e.id === id ? { ...e, ...entry } : e)) : [...list, entry]);
    },
  },
  invalidates: ['body_weight'],
  run: ({ id, weight, note, time }) => api.put(`/zenith/body-weight/${id}`, bodyWeightToApi({ date: id, weight, note, time })),
});

registerOutboxHandler('bodyWeight.delete', {
  apply: { body_weight: (list, { id }) => (Array.isArray(list) ? list.filter((e) => e.id !== id) : list) },
  invalidates: ['body_weight'],
  async run({ id }) {
    try { await api.delete(`/zenith/body-weight/${id}`); } catch (error) {
      if (error?.status !== 404) throw error;
    }
  },
});

const requireUid = () => {
  const uid = getApiUser()?.uid;
  if (!uid) throw new Error('Sin sesión.');
  return uid;
};

async function loadApiBodyWeight() {
  const list = await getAllPages('/zenith/body-weight', {}, { perPage: 200 });
  return list.map(bodyWeightFromApi).sort((a, b) => a.date.localeCompare(b.date));
}

/** onData recibe [{ id: 'YYYY-MM-DD', date, weight, note, time, ... }] en orden ascendente. */
export function subscribeBodyWeight(uid, onData, onError) {
  if (isApiMode()) {
    return subscribeResource('body_weight', loadApiBodyWeight, onData, onError, { cacheKey: 'body_weight' });
  }
  const q = query(collection(db, COLLECTIONS.WEIGHT_LOGS, uid, 'entries'), orderBy('date', 'asc'));
  return onSnapshot(q, (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), onError);
}

export async function upsertBodyWeight(uid, { id, weight, note, time, isNew }) {
  if (isApiMode()) {
    enqueue(requireUid(), 'bodyWeight.upsert', { id, weight, note: note ?? '', time: time ?? '' });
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
    enqueue(requireUid(), 'bodyWeight.delete', { id });
    return;
  }
  await deleteDoc(doc(db, COLLECTIONS.WEIGHT_LOGS, uid, 'entries', id));
}

export async function listBodyWeight(uid) {
  if (isApiMode()) return loadCached('body_weight', loadApiBodyWeight);
  const snap = await getDocs(query(collection(db, COLLECTIONS.WEIGHT_LOGS, uid, 'entries'), orderBy('date', 'asc')));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
