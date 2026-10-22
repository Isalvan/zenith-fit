import { EXERCISES } from '../db/exercises';
import { resolveExercise } from './exerciseResolution';
import { getWorkoutDate } from './workoutDate';
import { toMadridDateId, daysBetweenDateIds } from './dateUtils';

export const MUSCLE_GROUPS = ['PECHO', 'ESPALDA', 'PIERNAS', 'HOMBROS', 'BRAZOS', 'CORE'];

export const ANTERIOR_CHAIN = ['PECHO', 'HOMBROS', 'CORE'];
export const POSTERIOR_CHAIN = ['ESPALDA', 'PIERNAS'];

// Mapeo precomputado de ejercicios del catálogo base a su grupo muscular
const EXERCISE_TO_MUSCLE = {};
Object.values(EXERCISES).flat().forEach((ex) => {
  if (ex.name && ex.muscle) {
    EXERCISE_TO_MUSCLE[ex.name.toUpperCase()] = ex.muscle.toUpperCase();
  }
  if (ex.exerciseId && ex.muscle) {
    EXERCISE_TO_MUSCLE[ex.exerciseId.toUpperCase()] = ex.muscle.toUpperCase();
  }
});

/**
 * Resuelve el grupo muscular asignado a un ejercicio reutilizando el catálogo base
 * y la lógica de resolución canónica de la app.
 *
 * @param {Object|string} ex Ejercicio u objeto con nombre/id/músculo
 * @returns {string} Grupo muscular en mayúsculas (ej. 'PECHO', 'ESPALDA', etc.)
 */
export const getExerciseMuscleGroup = (ex) => {
  if (!ex) return 'OTROS';

  const name = typeof ex === 'string' ? ex : (ex.name || '');
  const id = typeof ex === 'object' ? (ex.exerciseId || '') : '';
  const directMuscle = typeof ex === 'object' ? (ex.muscle || '') : '';

  // 1. Coincidencia directa en el catálogo base (por nombre o por exerciseId)
  if (EXERCISE_TO_MUSCLE[name.toUpperCase()]) {
    return EXERCISE_TO_MUSCLE[name.toUpperCase()];
  }
  if (id && EXERCISE_TO_MUSCLE[id.toUpperCase()]) {
    return EXERCISE_TO_MUSCLE[id.toUpperCase()];
  }

  // 2. Resolución canónica (alias, variantes normalizadas sin acentos)
  try {
    const resolved = resolveExercise(ex);
    if (resolved && resolved.muscle && resolved.muscle !== 'OTROS') {
      return resolved.muscle.toUpperCase();
    }
  } catch {
    // Fallback defensivo ante objetos atípicos
  }

  // 3. Músculo explícito guardado con el ejercicio
  if (directMuscle) {
    return directMuscle.toUpperCase();
  }

  return 'OTROS';
};

/**
 * Determina si una serie es efectiva para estímulo muscular.
 * Las series de calentamiento ('W') no cuentan como estímulo.
 *
 * @param {Object} set Serie a evaluar
 * @returns {boolean} True si es una serie efectiva
 */
export const isEffectiveSet = (set) => {
  if (!set || typeof set !== 'object') return false;
  return set.setType !== 'W';
};

/**
 * Devuelve, por grupo muscular, los días transcurridos desde el último
 * entreno con alguna serie efectiva de ese grupo (null si nunca se ha trabajado).
 *
 * @param {Array} workouts Lista de entrenamientos
 * @param {Date|string|number} [now] Fecha de referencia (por defecto Date actual)
 * @returns {Record<string, number|null>} Días por grupo muscular
 */
export const getDaysSinceStimulus = (workouts = [], now = new Date()) => {
  const result = {
    PECHO: null,
    ESPALDA: null,
    PIERNAS: null,
    HOMBROS: null,
    BRAZOS: null,
    CORE: null,
  };

  if (!Array.isArray(workouts) || workouts.length === 0) {
    return result;
  }

  let nowDateId;
  try {
    nowDateId = toMadridDateId(now || new Date());
  } catch {
    nowDateId = toMadridDateId(new Date());
  }

  workouts.forEach((w) => {
    if (!w || !Array.isArray(w.exercises)) return;

    const wDate = getWorkoutDate(w);
    let wDateId;
    try {
      wDateId = toMadridDateId(wDate);
    } catch {
      return;
    }

    const days = daysBetweenDateIds(wDateId, nowDateId);
    // Ignorar entrenos fechados en el futuro
    if (days < 0) return;

    w.exercises.forEach((ex) => {
      if (!ex) return;
      const sets = Array.isArray(ex.sets) ? ex.sets : [];
      const hasEffective = sets.some(isEffectiveSet);
      if (!hasEffective) return;

      const group = getExerciseMuscleGroup(ex);
      if (!(group in result)) {
        result[group] = days;
      } else if (result[group] === null || days < result[group]) {
        result[group] = days;
      }
    });
  });

  return result;
};

/**
 * Calcula si existe desequilibrio entre la cadena anterior (pecho, hombros, core)
 * y la posterior (espalda, piernas) superando 7 días de media.
 *
 * @param {Record<string, number|null>} daysSince Días transcurridos por grupo
 * @param {number} [nullFallback=14] Días imputados a un grupo si nunca se ha trabajado
 * @returns {{ type: 'anterior'|'posterior', message: string, diff: number, anteriorAvg: number, posteriorAvg: number } | null}
 */
export const getChainImbalance = (daysSince, nullFallback = 14) => {
  if (!daysSince) return null;

  const getChainAvg = (chain) => {
    const known = chain
      .map((g) => daysSince[g])
      .filter((v) => typeof v === 'number');
    if (known.length > 0) {
      return known.reduce((sum, v) => sum + v, 0) / known.length;
    }
    return null;
  };

  const anteriorAvg = getChainAvg(ANTERIOR_CHAIN);
  const posteriorAvg = getChainAvg(POSTERIOR_CHAIN);

  if (anteriorAvg === null && posteriorAvg === null) {
    return null;
  }

  const effAnterior = anteriorAvg !== null ? anteriorAvg : nullFallback;
  const effPosterior = posteriorAvg !== null ? posteriorAvg : nullFallback;

  const diff = effPosterior - effAnterior;

  if (diff > 7) {
    return {
      type: 'posterior',
      message: 'Cadena posterior olvidada',
      diff,
      anteriorAvg: effAnterior,
      posteriorAvg: effPosterior,
    };
  }

  if (diff < -7) {
    return {
      type: 'anterior',
      message: 'Cadena anterior olvidada',
      diff: Math.abs(diff),
      anteriorAvg: effAnterior,
      posteriorAvg: effPosterior,
    };
  }

  return null;
};
