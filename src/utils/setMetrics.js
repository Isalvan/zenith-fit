export const MAX_DROPS_PER_SET = 14;
export const MAX_TOTAL_ENTRIES = 15;

/**
 * Retorna el valor si no es null, undefined o cadena vacía (conservando 0 y "0").
 * De lo contrario, devuelve el fallback.
 */
export function getValOrFallback(val, fallback = null) {
  if (val === null || val === undefined || val === '') return fallback;
  return val;
}

/**
 * Comprueba si un valor de repeticiones es válido y mayor que cero.
 */
export function isValidCompletedReps(val) {
  if (val === undefined || val === null || val === '') return false;
  const num = Number(val);
  return !isNaN(num) && num > 0;
}

/**
 * Normaliza un drop individual conservando RIR 0 y sin timestamp propio.
 */
export function normalizeDrop(drop) {
  if (!drop) return null;
  const targetRpe = getValOrFallback(drop.targetRpe, getValOrFallback(drop.rpe, ''));
  return {
    id: drop.id || crypto.randomUUID(),
    weight: drop.weight !== undefined ? drop.weight : '',
    reps: drop.reps !== undefined ? drop.reps : '',
    rpe: drop.rpe !== undefined ? drop.rpe : '',
    targetRpe,
  };
}

/**
 * Normaliza una serie garantizando tipo explícito (setKind), tipo W/R/F, array de drops y límites defensivos.
 */
export function normalizeSet(set) {
  if (!set) return null;

  const rawDrops = Array.isArray(set.drops) ? set.drops : [];
  let drops = rawDrops.map(normalizeDrop).filter(Boolean);

  if (drops.length > MAX_DROPS_PER_SET) {
    drops = drops.slice(0, MAX_DROPS_PER_SET);
  }

  let setKind = set.setKind;
  if (setKind !== 'normal' && setKind !== 'dropset') {
    setKind = drops.length > 0 ? 'dropset' : 'normal';
  }

  if (setKind === 'dropset' && drops.length === 0) {
    drops = [{
      id: crypto.randomUUID(),
      weight: '',
      reps: '',
      rpe: '',
      targetRpe: ''
    }];
  }

  let setType = set.setType || 'R';
  if (setKind === 'dropset' && setType === 'W') {
    setType = 'R';
  }

  const targetRpe = getValOrFallback(set.targetRpe, getValOrFallback(set.rpe, ''));

  return {
    ...set,
    id: set.id || crypto.randomUUID(),
    setKind,
    setType,
    weight: set.weight !== undefined ? set.weight : '',
    reps: set.reps !== undefined ? set.reps : '',
    rpe: set.rpe !== undefined ? set.rpe : '',
    targetRpe,
    timestamp: typeof set.timestamp === 'string' ? set.timestamp : (set.timestamp || null),
    drops,
  };
}

/**
 * Retorna solo los drops válidos (peso > 0 y reps > 0)
 */
export function getValidDrops(set) {
  if (!set || !Array.isArray(set.drops)) return [];
  return set.drops.filter((d) => d && (Number(d.weight) || 0) > 0 && (Number(d.reps) || 0) > 0);
}

/**
 * Calcula el volumen total de una serie (principal + drops válidos)
 */
export function getSetVolume(set) {
  if (!set) return 0;

  let volume = 0;
  const mainWeight = Number(set.weight) || 0;
  const mainReps = Number(set.reps) || 0;

  if (mainWeight > 0 && mainReps > 0) {
    volume += mainWeight * mainReps;
  }

  const validDrops = getValidDrops(set);
  for (const drop of validDrops) {
    volume += (Number(drop.weight) || 0) * (Number(drop.reps) || 0);
  }

  return volume;
}

/**
 * Calcula las repeticiones totales de una serie (principal + drops válidos)
 */
export function getSetReps(set) {
  if (!set) return 0;

  let reps = 0;
  const mainReps = Number(set.reps) || 0;
  if (mainReps > 0) {
    reps += mainReps;
  }

  const validDrops = getValidDrops(set);
  for (const drop of validDrops) {
    reps += Number(drop.reps) || 0;
  }

  return reps;
}

/**
 * Volumen total de un ejercicio
 */
export function getExerciseVolume(exercise) {
  if (!exercise || !Array.isArray(exercise.sets)) return 0;
  return exercise.sets.reduce((total, set) => total + getSetVolume(set), 0);
}

/**
 * Repeticiones totales de un ejercicio
 */
export function getExerciseReps(exercise) {
  if (!exercise || !Array.isArray(exercise.sets)) return 0;
  return exercise.sets.reduce((total, set) => total + getSetReps(set), 0);
}

/**
 * Obtiene todas las entradas de una serie (principal + drops) formateadas
 */
export function getSetEntries(set) {
  if (!set) return [];
  const norm = normalizeSet(set);
  const entries = [];

  entries.push({
    label: 'Principal',
    isDrop: false,
    dropIndex: null,
    weight: Number(norm.weight) || 0,
    reps: Number(norm.reps) || 0,
    rpe: norm.rpe !== '' && norm.rpe !== null && norm.rpe !== undefined ? Number(norm.rpe) : null,
    targetRpe: norm.targetRpe,
    setType: norm.setType,
    setKind: norm.setKind
  });

  if (norm.setKind === 'dropset' && Array.isArray(norm.drops)) {
    norm.drops.forEach((d, idx) => {
      entries.push({
        label: `D${idx + 1}`,
        isDrop: true,
        dropIndex: idx,
        id: d.id,
        weight: Number(d.weight) || 0,
        reps: Number(d.reps) || 0,
        rpe: d.rpe !== '' && d.rpe !== null && d.rpe !== undefined ? Number(d.rpe) : null,
        targetRpe: d.targetRpe,
        setType: norm.setType,
        setKind: 'dropset'
      });
    });
  }

  return entries;
}

/**
 * Retorna las entradas elegibles para PR individual (peso > 0, reps > 0 y setType != 'W')
 */
export function getEligiblePREntries(set) {
  if (!set) return [];
  const norm = normalizeSet(set);
  if (norm.setType === 'W') return [];

  const entries = getSetEntries(norm);
  return entries.filter(e => e.weight > 0 && e.reps > 0);
}

/**
 * Calcula el 1RM estimado (fórmula Brzycki, con un decimal)
 */
export function calculate1RM(weight, reps) {
  const w = Number(weight) || 0;
  const r = Number(reps) || 0;
  if (w <= 0 || r <= 0) return 0;
  if (r === 1) return w;
  const effectiveReps = Math.min(r, 30);
  return Math.round(w * (36 / (37 - effectiveReps)) * 10) / 10;
}

/**
 * Obtiene la hora global de finalización de la serie
 */
export function getSetCompletionTimestamp(set) {
  if (!set) return null;
  return set.timestamp || null;
}

/**
 * Comprueba si una entrada dada es la última entrada existente en la serie.
 */
export function isLastEntryOfSet(set, isDrop = false, dropIndex = null) {
  if (!set) return false;
  const norm = normalizeSet(set);
  if (norm.setKind !== 'dropset' || !Array.isArray(norm.drops) || norm.drops.length === 0) {
    return !isDrop;
  }
  return isDrop && dropIndex === norm.drops.length - 1;
}

/**
 * Helper puro utilizado por WorkoutLogger para determinar si una acción debe registrar o actualizar la hora global de la serie.
 */
export function shouldUpdateSetTimestamp(set, { isDrop = false, dropIndex = null, reps = null } = {}) {
  if (!isValidCompletedReps(reps)) return false;
  const norm = normalizeSet(set);
  if (norm.setKind !== 'dropset' || !Array.isArray(norm.drops) || norm.drops.length === 0) {
    return !isDrop;
  }
  return isDrop && dropIndex === norm.drops.length - 1;
}
