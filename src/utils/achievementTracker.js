import { collection, doc, getDoc, getDocs, query, setDoc, where } from 'firebase/firestore';
import { db } from '../firebase';
import { evaluateAchievements, getUnseenLevels, mergeSeen } from './achievements/engine';
import { celebrateAchievements } from './achievements/celebrations';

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
export async function loadAchievementExtras(uid) {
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
  const snap = await getDoc(seenRef(uid));
  const seen = snap.exists() ? snap.data()?.seen : null;
  return seen && typeof seen === 'object' ? { seen, initialized: true } : { seen: {}, initialized: false };
}

// Sobrescribe el documento entero: así desaparecen los contadores del tracker antiguo
export const saveSeenLevels = (uid, seen) => setDoc(seenRef(uid), { seen });

const loadWorkouts = async (uid) => {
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
    const [workouts, extras, seenState] = await Promise.all([loadWorkouts(uid), loadAchievementExtras(uid), loadSeenLevels(uid)]);
    // Si la lectura aún no trae el entreno recién guardado, se añade (solo si tiene id: sin id no se puede deduplicar)
    if (workoutData?.id && !workouts.some((w) => w.id === workoutData.id)) workouts.push(workoutData);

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
