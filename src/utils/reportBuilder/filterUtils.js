/**
 * Specific filtering utilities for Report Builder sections.
 */

import { normalizeSet, getEligiblePREntries } from '../setMetrics.js';
import { getCanonicalDisplayName, resolveExercise } from '../exerciseResolution.js';

const SET_TYPE_MAP = {
  W: 'calentamiento',
  R: 'efectiva',
  F: 'al_fallo',
  calentamiento: 'W',
  efectiva: 'R',
  al_fallo: 'F'
};

/**
 * Checks if a set entry (weight, reps) is valid.
 */
export function isValidSetEntry(weight, reps) {
  const w = Number(weight);
  const r = Number(reps);
  return !isNaN(w) && w > 0 && !isNaN(r) && r > 0;
}

/**
 * Filters a list of set objects according to set-level filters.
 */
export function filterSets(sets = [], filters = {}) {
  if (!Array.isArray(sets)) return [];

  const {
    setTypes = [],
    minRpe = null,
    maxRpe = null,
    minRir = null,
    maxRir = null,
    onlyValidSets = false
  } = filters;

  return sets.map(rawSet => {
    const norm = normalizeSet(rawSet);

    // 1. Filter main set validity
    if (onlyValidSets && !isValidSetEntry(norm.weight, norm.reps)) {
      return null;
    }

    // 2. Filter set types
    if (Array.isArray(setTypes) && setTypes.length > 0) {
      const canonicalSetType = norm.setType || 'R';
      const mappedTypeName = SET_TYPE_MAP[canonicalSetType] || canonicalSetType;
      const setKind = norm.setKind || 'normal';

      const matchType = setTypes.some(t => {
        const tLower = String(t).toLowerCase();
        return (
          tLower === canonicalSetType.toLowerCase() ||
          tLower === mappedTypeName.toLowerCase() ||
          tLower === setKind.toLowerCase()
        );
      });

      if (!matchType) return null;
    }

    // 3. Filter RPE / RIR
    const rpe = norm.rpe !== '' && norm.rpe !== null && norm.rpe !== undefined ? Number(norm.rpe) : null;
    if (minRpe !== null && minRpe !== undefined && (rpe === null || rpe < minRpe)) return null;
    if (maxRpe !== null && maxRpe !== undefined && (rpe !== null && rpe > maxRpe)) return null;

    let rir = null;
    if (rpe !== null && rpe >= 1 && rpe <= 10) rir = 10 - rpe;
    if (minRir !== null && minRir !== undefined && (rir === null || rir < minRir)) return null;
    if (maxRir !== null && maxRir !== undefined && (rir !== null && rir > maxRir)) return null;

    // Filter drops if present
    let filteredDrops = norm.drops || [];
    if (onlyValidSets && filteredDrops.length > 0) {
      filteredDrops = filteredDrops.filter(d => isValidSetEntry(d.weight, d.reps));
    }

    return {
      ...norm,
      drops: filteredDrops
    };
  }).filter(Boolean);
}

/**
 * Filters a list of exercises according to exercise & muscle filters.
 */
export function filterExercises(exercises = [], filters = {}, customExercises = []) {
  if (!Array.isArray(exercises)) return [];

  const {
    exercises: selectedExercises = [],
    muscles: selectedMuscles = []
  } = filters;

  return exercises.map(ex => {
    const canonicalName = getCanonicalDisplayName(ex) || ex.name || '';
    const resolved = resolveExercise(ex, customExercises);
    const muscleGroup = resolved.muscle || ex.muscle || ex.muscleGroup || 'OTROS';

    // Muscle group check
    if (Array.isArray(selectedMuscles) && selectedMuscles.length > 0) {
      const matchMuscle = selectedMuscles.some(m => String(m).toUpperCase() === muscleGroup.toUpperCase());
      if (!matchMuscle) return null;
    }

    // Specific exercise check
    if (Array.isArray(selectedExercises) && selectedExercises.length > 0) {
      const matchEx = selectedExercises.some(sEx => {
        if (!sEx) return false;
        const sNorm = String(sEx).trim().toUpperCase();
        return (
          sNorm === canonicalName.toUpperCase() ||
          sNorm === String(ex.name || '').trim().toUpperCase()
        );
      });
      if (!matchEx) return null;
    }

    // Filter sets inside exercise
    const filteredSets = filterSets(ex.sets || [], filters);
    if (filteredSets.length === 0) return null;

    return {
      ...ex,
      canonicalName,
      muscleGroup,
      sets: filteredSets
    };
  }).filter(Boolean);
}

/**
 * Checks if a session contains at least one PR entry.
 */
export function sessionHasPR(workout) {
  if (!workout || !Array.isArray(workout.exercises)) return false;
  for (const ex of workout.exercises) {
    for (const s of ex.sets || []) {
      const eligible = getEligiblePREntries(s);
      if (eligible.length > 0) return true;
    }
  }
  return false;
}

/**
 * Filters workouts based on session level and nested exercise/set level filters.
 */
export function filterWorkouts(workouts = [], filters = {}, customExercises = []) {
  if (!Array.isArray(workouts)) return [];

  const {
    onlySessionsWithNotes = false,
    onlyPrSessions = false
  } = filters;

  return workouts.map(w => {
    // Session notes filter
    if (onlySessionsWithNotes && (!w.notes || String(w.notes).trim() === '')) {
      return null;
    }

    // Cardio sessions
    if (w.sessionType === 'cardio') {
      if (onlyPrSessions) return null; // Cardio has no PR entries
      return w;
    }

    // PR session filter
    if (onlyPrSessions && !sessionHasPR(w)) {
      return null;
    }

    const filteredExercises = filterExercises(w.exercises || [], filters, customExercises);
    if (filteredExercises.length === 0) return null;

    return {
      ...w,
      exercises: filteredExercises
    };
  }).filter(Boolean);
}
