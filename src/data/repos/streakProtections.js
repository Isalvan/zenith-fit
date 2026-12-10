/**
 * Justificantes de racha (streak_protections/{uid}/entries/{fecha} ↔ /zenith/streak-protections).
 */
import { collection, deleteDoc, deleteField, doc, onSnapshot, orderBy, query, runTransaction, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { COLLECTIONS } from '../../db/models';
import { isApiMode } from '../source';
import { api } from '../api/client';
import { protectionFromApi, protectionToApi } from '../api/mappers';
import { loadCached, subscribeResource } from '../api/live';
import { getApiUser } from '../api/session';
import { enqueue, registerOutboxHandler } from '../offline/outbox';
import { addDaysToDateId, toMadridDateId } from '../../utils/dateUtils';

// La API admite 400 días inclusivos por consulta y devuelve los más recientes primero.
async function loadApiProtections(from, to) {
  const protections = [];
  for (let end = to; end >= from;) {
    const earliest = addDaysToDateId(end, -399);
    const start = earliest < from ? from : earliest;
    const res = await api.get('/zenith/streak-protections', { from: start, to: end });
    protections.push(...(res?.data || []).map(protectionFromApi));
    end = addDaysToDateId(start, -1);
  }
  return protections;
}

function loadRecentApiProtections() {
  const today = toMadridDateId(new Date());
  return loadApiProtections(addDaysToDateId(today, -365), addDaysToDateId(today, 34));
}

// Justificantes: PUT por fecha (idempotente), así que se pueden poner sin conexión.
const upsertLocal = (list, { dateId, reason, notes, zone }) => {
  if (!Array.isArray(list)) return list;
  const entry = { id: dateId, date: dateId, reason, ...(notes ? { notes } : {}), ...(zone ? { zone } : {}), pending: true };
  const found = list.some((p) => p.id === dateId);
  const next = found ? list.map((p) => (p.id === dateId ? { ...p, notes: undefined, zone: undefined, ...entry } : p)) : [entry, ...list];
  return next.sort((a, b) => String(b.date).localeCompare(String(a.date)));
};

registerOutboxHandler('protection.upsert', {
  apply: { streak_protections: upsertLocal },
  invalidates: ['streak_protections', 'streak'],
  run: ({ dateId, reason, notes, zone }) => api.put(`/zenith/streak-protections/${dateId}`, protectionToApi({ reason, notes, zone })),
});

registerOutboxHandler('protection.delete', {
  apply: { streak_protections: (list, { dateId }) => (Array.isArray(list) ? list.filter((p) => p.id !== dateId) : list) },
  invalidates: ['streak_protections', 'streak'],
  async run({ dateId }) {
    try { await api.delete(`/zenith/streak-protections/${dateId}`); } catch (error) {
      if (error?.status !== 404) throw error;
    }
  },
});

const requireUid = () => {
  const uid = getApiUser()?.uid;
  if (!uid) throw new Error('Sin sesión.');
  return uid;
};

export function subscribeProtections(uid, onData, onError) {
  if (isApiMode()) return subscribeResource('streak_protections', loadRecentApiProtections, onData, onError, { cacheKey: 'streak_protections' });
  const q = query(collection(db, COLLECTIONS.STREAK_PROTECTIONS, uid, 'entries'), orderBy('date', 'desc'));
  return onSnapshot(q, (snap) => onData(snap.docs.map((d) => {
    const data = d.data();
    return { id: d.id, ...data, date: data.date || d.id };
  })), onError);
}

const ref = (uid, dateId) => doc(db, COLLECTIONS.STREAK_PROTECTIONS, uid, 'entries', dateId);

/** Crea; falla con PROTECTION_ALREADY_EXISTS si ya hay uno ese día. */
export async function createProtection(uid, { dateId, reason, notes, zone }, existing) {
  if (isApiMode()) {
    if (existing) throw new Error('PROTECTION_ALREADY_EXISTS');
    enqueue(requireUid(), 'protection.upsert', { dateId, reason, notes: notes || null, zone: zone || null });
    return;
  }
  const data = { id: dateId, userId: uid, date: dateId, reason, createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
  if (notes) data.notes = notes;
  if (zone) data.zone = zone;
  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(ref(uid, dateId));
    if (snap.exists()) throw new Error('PROTECTION_ALREADY_EXISTS');
    transaction.set(ref(uid, dateId), data);
  });
}

export async function updateProtectionDoc(uid, { dateId, reason, notes, zone }) {
  if (isApiMode()) {
    // Enviar notes: null borra la nota previa, igual que deleteField().
    enqueue(requireUid(), 'protection.upsert', { dateId, reason, notes: notes || null, zone: zone || null });
    return;
  }
  await updateDoc(ref(uid, dateId), {
    reason,
    updatedAt: serverTimestamp(),
    notes: notes ? notes : deleteField(),
    zone: zone ? zone : deleteField(),
  });
}

export async function deleteProtectionDoc(uid, dateId) {
  if (isApiMode()) {
    enqueue(requireUid(), 'protection.delete', { dateId });
    return;
  }
  await deleteDoc(ref(uid, dateId));
}

export async function listProtections(uid, { from } = {}) {
  if (isApiMode()) return from
    ? loadApiProtections(from, toMadridDateId(new Date()))
    : loadCached('streak_protections', loadRecentApiProtections);
  const { getDocs } = await import('firebase/firestore');
  const snap = await getDocs(collection(db, COLLECTIONS.STREAK_PROTECTIONS, uid, 'entries'));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
