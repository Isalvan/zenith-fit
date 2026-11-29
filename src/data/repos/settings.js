/**
 * Ajustes y perfil de entrenamiento (user_settings/{uid} ↔ /zenith/settings).
 */
import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { isApiMode } from '../source';
import { api } from '../api/client';
import { settingsFromApi, settingsToApi } from '../api/mappers';
import { invalidate, subscribeResource } from '../api/live';
import { readExtra, writeExtras } from './localExtras';

// Campos que la API no conoce: se guardan en el dispositivo.
const LOCAL_FIELDS = ['restPushEnabled', 'timeZone', 'exportOptions', 'weight'];

const withLocal = (data) => ({ ...data, ...(readExtra('settings', {}) || {}) });

async function loadApiSettings() {
  const res = await api.get('/zenith/settings');
  return withLocal(settingsFromApi(res?.data || {}));
}

/** onData recibe el documento (forma de Firestore) o null si no existe. */
export function subscribeSettings(uid, onData, onError) {
  if (isApiMode()) return subscribeResource('settings', loadApiSettings, onData, onError);
  return onSnapshot(doc(db, 'user_settings', uid), (snap) => onData(snap.exists() ? snap.data() : null), onError);
}

export async function getSettings(uid) {
  if (isApiMode()) return loadApiSettings();
  const snap = await getDoc(doc(db, 'user_settings', uid));
  return snap.exists() ? snap.data() : null;
}

/** Igual que setDoc(..., { merge: true }). */
export async function mergeSettings(uid, partial) {
  if (!isApiMode()) {
    await setDoc(doc(db, 'user_settings', uid), partial, { merge: true });
    return;
  }
  const local = {};
  LOCAL_FIELDS.forEach((field) => { if (field in partial) local[field] = partial[field]; });
  if (Object.keys(local).length) writeExtras({ settings: { ...(readExtra('settings', {}) || {}), ...local } });
  const body = settingsToApi(partial);
  if (Object.keys(body).length) await api.put('/zenith/settings', body);
  invalidate('settings');
}
