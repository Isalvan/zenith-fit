import { collection, doc, getDoc, getDocs, onSnapshot, query, setDoc, where } from 'firebase/firestore';
import { db } from '../firebase';
import { evaluateAchievements, firstPlanWeek, getUnseenLevels, mergeSeen } from './achievements/engine';
import { celebrateAchievements } from './achievements/celebrations';
import { isApiMode } from '../data/source';
import { listBodyWeight } from '../data/repos/bodyWeight';
import { listProtections } from '../data/repos/streakProtections';
import { getPlan, listPlanVersions } from '../data/repos/plan';
import { loadApiWorkouts } from '../data/repos/workouts';
import { api } from '../data/api/client';
import { loadCached, subscribeResource } from '../data/api/live';
import { readExtra, writeExtras } from '../data/repos/localExtras';
import { enqueue, registerOutboxHandler } from '../data/offline/outbox';
import { kvGet } from '../data/offline/kv';
import { getLocalWorkoutBackups } from './workoutPersistence';
import { overlayLocalWorkouts } from './workoutOverlay';

// Lo ya celebrado se apunta al momento en el dispositivo y se sube cuando haya red.
registerOutboxHandler('achievements.seen', {
  apply: { achievements_seen: (state, { seen }) => ({ seen: { ...(state?.seen || {}), ...seen }, initialized: true }) },
  invalidates: ['achievements'],
  run: ({ seen }) => api.put('/zenith/achievements/seen', { seen }),
});

// Única persistencia de logros: el nivel ya enseñado de cada uno. Nunca contadores.
const seenRef = (uid) => doc(db, 'users', uid, 'stats', 'achievements');

const readList = async (ref, label) => {
  try {
    const snap = await getDocs(ref);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    console.warn(`Logros: no se pudo leer ${label}`, err);
    return [];
  }
};

// Datos de logros que no son entrenos: pesajes, protecciones y plan semanal con sus versiones
async function loadApiAchievementExtras(uid, from) {
  const safe = (promise, label, fallback) => promise.catch((err) => {
    console.warn(`Logros: no se pudo leer ${label}`, err);
    return fallback;
  });
  const [weightLogs, protections, weeklyPlan, planVersions] = await Promise.all([
    safe(listBodyWeight(uid), 'peso', []),
    from ? safe(listProtections(uid, { from }), 'justificantes', []) : [],
    safe(getPlan(uid), 'plan', null),
    safe(listPlanVersions(), 'weekly_plans/versions', []),
  ]);
  return { weightLogs, protections, weeklyPlan, planVersions };
}

export function subscribeApiAchievementExtras(uid, from, onData) {
  return subscribeResource(['body_weight', 'streak_protections', 'plan', 'routines'],
    () => loadApiAchievementExtras(uid, from), onData);
}

export async function loadAchievementExtras(uid, { from } = {}) {
  if (isApiMode()) return loadApiAchievementExtras(uid, from);
  const planRef = doc(db, 'weekly_plans', uid);
  const [weightLogs, protections, planVersions, weeklyPlan] = await Promise.all([
    readList(collection(db, 'weight_logs', uid, 'entries'), 'weight_logs'),
    readList(collection(db, 'streak_protections', uid, 'entries'), 'streak_protections'),
    readList(collection(planRef, 'versions'), 'weekly_plans/versions'),
    getDoc(planRef).then((snap) => (snap.exists() ? snap.data() : null)).catch((err) => {
      console.warn('Logros: no se pudo leer weekly_plans', err);
      return null;
    }),
  ]);
  return { weightLogs, protections, weeklyPlan, planVersions };
}

// Lee el mapa de vistos; `initialized` es false si aún no existe (documento antiguo o vacío)
export async function loadSeenLevels(uid) {
  if (isApiMode()) return loadCached('achievements_seen', () => loadApiSeenLevels());
  const snap = await getDoc(seenRef(uid));
  const seen = snap.exists() ? snap.data()?.seen : null;
  return seen && typeof seen === 'object' ? { seen, initialized: true } : { seen: {}, initialized: false };
}

async function loadApiSeenLevels() {
  const res = await api.get('/zenith/achievements/seen');
  let seen = res?.seen;
  // Lo visto que guardaron versiones anteriores en el dispositivo se sube una vez.
  const local = readExtra('achievementsSeen', null);
  if (local && typeof local === 'object' && Object.keys(local).length) {
    seen = { ...(seen && typeof seen === 'object' ? seen : {}) };
    Object.entries(local).forEach(([id, level]) => {
      if (Number.isInteger(level) && level > (seen[id] || 0)) seen[id] = level;
    });
    await api.put('/zenith/achievements/seen', { seen });
    writeExtras({ achievementsSeen: null });
  }
  return seen && typeof seen === 'object' ? { seen, initialized: true } : { seen: {}, initialized: false };
}

// Sobrescribe el documento entero: así desaparecen los contadores del tracker antiguo
export const saveSeenLevels = async (uid, seen) => {
  if (!isApiMode()) return setDoc(seenRef(uid), { seen });
  enqueue(uid, 'achievements.seen', { seen });
};

/** Como onSnapshot del documento de vistos: llama con { seen, initialized } y devuelve la baja. */
export function subscribeSeenLevels(uid, onData) {
  if (isApiMode()) return subscribeResource('achievements', () => loadApiSeenLevels(), onData, () => {}, { cacheKey: 'achievements_seen' });
  return onSnapshot(seenRef(uid), (snap) => {
    const seen = snap.exists() ? snap.data()?.seen : null;
    onData(seen && typeof seen === 'object' ? { seen, initialized: true } : { seen: {}, initialized: false });
  }, () => {});
}

const loadWorkouts = async (uid) => {
  if (isApiMode()) {
    // Lo que ya hay en el dispositivo más lo guardado aquí sin subir: los logros salen al momento, con o sin red.
    const cached = await kvGet(`${uid}:workouts`).catch(() => null);
    const list = Array.isArray(cached?.data) ? cached.data : await loadCached('workouts', loadApiWorkouts);
    return overlayLocalWorkouts(list, getLocalWorkoutBackups(uid));
  }
  const snap = await getDocs(query(collection(db, 'workouts'), where('userId', '==', uid)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
};

/**
 * Se llama al confirmarse un entreno guardado. Recalcula todo con el motor y celebra
 * los niveles nuevos que aún no se habían enseñado.
 * @returns {Promise<Array<{id: string, level: number, previousLevel: number}>|null>}
 */
export const checkAchievements = async (uid, workoutData) => {
  if (!uid) return null;
  try {
    const apiMode = isApiMode();
    const [workouts, firestoreExtras, seenState] = await Promise.all([
      loadWorkouts(uid), apiMode ? null : loadAchievementExtras(uid), loadSeenLevels(uid),
    ]);
    // Si la lectura aún no trae el entreno recién guardado, se añade (solo si tiene id: sin id no se puede deduplicar)
    if (workoutData?.id && !workouts.some((w) => w.id === workoutData.id)) workouts.push(workoutData);

    const extras = apiMode ? await loadApiAchievementExtras(uid, firstPlanWeek(workouts)) : firestoreExtras;
    const result = evaluateAchievements({ workouts, ...extras, now: new Date() });

    // Primera vez con el sistema nuevo: el historial previo se da por visto, sin celebrarlo de golpe
    if (!seenState.initialized) {
      await saveSeenLevels(uid, mergeSeen({}, result));
      return null;
    }

    const fresh = getUnseenLevels(result, seenState.seen);
    if (fresh.length === 0) return null;
    celebrateAchievements(fresh);
    await saveSeenLevels(uid, mergeSeen(seenState.seen, result));
    return fresh;
  } catch (err) {
    console.error('Logros: no se pudieron comprobar', err);
    return null;
  }
};
