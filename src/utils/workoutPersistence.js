import { doc, setDoc, Timestamp, serverTimestamp, waitForPendingWrites, getDocFromServer } from 'firebase/firestore';
import { db } from '../firebase';

export const PENDING_PREFIX = 'zenith_workout_pending_';
const DRAFT_KEY = 'zenith_workout_draft';

export function newWorkoutId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const n = globalThis.crypto?.getRandomValues
      ? globalThis.crypto.getRandomValues(new Uint8Array(1))[0] % 16
      : Math.floor(Math.random() * 16);
    return (c === 'x' ? n : (n & 3) | 8).toString(16);
  });
}

export function resolveSessionDate(startedAtMs, now = Date.now()) {
  return new Date(typeof startedAtMs === 'number' && Number.isFinite(startedAtMs)
    && startedAtMs <= now && now - startedAtMs < 12 * 60 * 60 * 1000 ? startedAtMs : now);
}

export function settleOrQueue(promise, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve('queued'), timeoutMs);
    Promise.resolve(promise).then(() => {
      clearTimeout(timer);
      resolve('synced');
    }, error => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

function workoutData(backup, deps) {
  return {
    ...backup.data,
    date: deps.Timestamp.fromDate(new Date(backup.dateMs)),
    createdAt: deps.serverTimestamp(),
    updatedAt: deps.serverTimestamp(),
  };
}

export async function saveNewWorkout({ id, userId, kind, data, sessionDate, draft = null, timeoutMs, onConfirmed }) {
  const key = PENDING_PREFIX + id;
  const backup = { id, userId, kind, data, dateMs: sessionDate.getTime(), draft, savedAt: Date.now() };
  localStorage.setItem(key, JSON.stringify(backup));
  let queued = false;
  try {
    const write = setDoc(doc(db, 'workouts', id), workoutData(backup, { Timestamp, serverTimestamp }));
    write.then(() => {
      localStorage.removeItem(key);
      if (onConfirmed) Promise.resolve().then(onConfirmed).catch(error => console.error(error));
    }, () => {
      if (!queued) return;
      if (kind === 'strength' && draft && !localStorage.getItem(DRAFT_KEY)) {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
        localStorage.removeItem(key);
      }
      window.dispatchEvent(new CustomEvent('zenith:workout-sync-failed', { detail: { id, kind } }));
    });
    const result = await settleOrQueue(write, timeoutMs);
    queued = result === 'queued';
    return result;
  } catch (error) {
    localStorage.removeItem(key);
    throw error;
  }
}

export async function recoverPendingWorkouts({ userId, deps = {} }) {
  const api = { db, storage: globalThis.localStorage, doc, setDoc, Timestamp, serverTimestamp, waitForPendingWrites, getDocFromServer, ...deps };
  const summary = { confirmed: 0, retried: 0, restored: 0, dropped: 0 };
  const backups = [];
  for (let i = 0; i < api.storage.length; i++) {
    const key = api.storage.key(i);
    if (!key?.startsWith(PENDING_PREFIX)) continue;
    try {
      const backup = JSON.parse(api.storage.getItem(key));
      if (backup?.userId === userId) backups.push({ key, backup });
    } catch {
      // Una copia ilegible se conserva para no perder datos.
    }
  }
  if (!backups.length) return summary;
  try {
    await api.waitForPendingWrites(api.db);
  } catch (error) {
    if (error.code === 'unavailable' || error.code === 'firestore/unavailable') return summary;
    throw error;
  }
  for (const { key, backup } of backups) {
    const ref = api.doc(api.db, 'workouts', backup.id);
    let snapshot;
    try {
      snapshot = await api.getDocFromServer(ref);
    } catch (error) {
      if (error.code === 'unavailable' || error.code === 'firestore/unavailable') return summary;
      throw error;
    }
    if (snapshot.exists()) {
      api.storage.removeItem(key);
      summary.confirmed++;
      continue;
    }
    try {
      await api.setDoc(ref, workoutData(backup, api));
      summary.retried++;
    } catch {
      if (backup.kind === 'strength' && backup.draft && !api.storage.getItem(DRAFT_KEY)) {
        api.storage.setItem(DRAFT_KEY, JSON.stringify(backup.draft));
        summary.restored++;
      } else {
        summary.dropped++;
      }
    }
    api.storage.removeItem(key);
  }
  return summary;
}
