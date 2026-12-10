/**
 * Ajustes y perfil de entrenamiento (user_settings/{uid} ↔ /zenith/settings).
 */
import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { isApiMode } from '../source';
import { api } from '../api/client';
import { settingsFromApi, settingsToApi } from '../api/mappers';
import { invalidate, loadCached, subscribeResource } from '../api/live';
import { getApiUser } from '../api/session';
import { enqueue, registerOutboxHandler } from '../offline/outbox';
import { readExtra, writeExtras } from './localExtras';

// Preferencias de esta pantalla que no son ajustes de la cuenta: se guardan en el dispositivo.
const LOCAL_FIELDS = ['exportOptions', 'weight'];

const withLocal = (data) => {
  const local = readExtra('settings', {}) || {};
  const out = { ...data };
  LOCAL_FIELDS.forEach((field) => { if (field in local) out[field] = local[field]; });
  return out;
};

async function loadApiSettings() {
  const [res, prefs] = await Promise.all([
    api.get('/zenith/settings'),
    api.get('/account/preferences').catch(() => null),
  ]);
  const data = settingsFromApi(res?.data || {});
  if (prefs?.data?.timezone) data.timeZone = prefs.data.timezone;
  return withLocal(data);
}

// Los ajustes se fusionan al momento en local y se envían en cuanto haya red.
registerOutboxHandler('settings.merge', {
  apply: { settings: (data, { partial }) => ({ ...(data || {}), ...partial }) },
  invalidates: ['settings'],
  async run({ partial }) {
    const body = settingsToApi(partial);
    if (Object.keys(body).length) await api.put('/zenith/settings', body);
    if (typeof partial.timeZone === 'string' && partial.timeZone) {
      await api.put('/account/preferences', { timezone: partial.timeZone }).catch((error) => {
        if (error?.status === undefined || error.status >= 500) throw error;
        console.warn('No se pudo guardar la zona horaria.');
      });
    }
  },
});

/** onData recibe el documento (forma de Firestore) o null si no existe. */
export function subscribeSettings(uid, onData, onError) {
  if (isApiMode()) return subscribeResource('settings', loadApiSettings, onData, onError, { cacheKey: 'settings' });
  return onSnapshot(doc(db, 'user_settings', uid), (snap) => onData(snap.exists() ? snap.data() : null), onError);
}

export async function getSettings(uid) {
  if (isApiMode()) return loadCached('settings', loadApiSettings);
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
  if (Object.keys(local).length) {
    writeExtras({ settings: { ...(readExtra('settings', {}) || {}), ...local } });
    invalidate('settings');
  }
  const remote = Object.fromEntries(Object.entries(partial).filter(([field]) => !LOCAL_FIELDS.includes(field)));
  if (!Object.keys(remote).length) return;
  const owner = getApiUser()?.uid ?? uid;
  if (!owner) throw new Error('Sin sesión.');
  enqueue(owner, 'settings.merge', { partial: JSON.parse(JSON.stringify(remote)) });
}
