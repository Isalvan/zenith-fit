/**
 * Resolver for 'prs' section.
 */

import { filterByRange, parseItemDate } from '../rangeResolver.js';
import { getCanonicalDisplayName, getExerciseGroupingKey } from '../../exerciseResolution.js';
import { getEligiblePREntries, calculate1RM } from '../../setMetrics.js';
import { isValidSetEntry } from '../filterUtils.js';

export function resolvePrsSection(sectionConfig = {}, rawData = {}) {
  const rawWorkouts = Array.isArray(rawData.workouts) ? rawData.workouts : [];
  const rangeConfig = sectionConfig.range || 'all';
  const filters = sectionConfig.filters || {};
  const onlyValidSets = filters.onlyValidSets !== false; // default true for PRs

  const {
    exercises: selectedExercises = [],
    muscles: selectedMuscles = []
  } = filters;

  // Filter workouts by PR section range
  const rangeWorkouts = filterByRange(rawWorkouts, rangeConfig);

  // Sort ascending by date so ultima_vez is latest
  rangeWorkouts.sort((a, b) => {
    const da = parseItemDate(a)?.getTime() || 0;
    const db = parseItemDate(b)?.getTime() || 0;
    return da - db;
  });

  const prs = {};

  rangeWorkouts.forEach(w => {
    if (w.sessionType === 'cardio') return;

    const wDate = parseItemDate(w);
    const dateIsoStr = wDate ? wDate.toISOString().split('T')[0] : '';

    (w.exercises || []).forEach(ex => {
      const canonicalName = getCanonicalDisplayName(ex);
      const muscleGroup = ex.muscle || ex.muscleGroup || 'OTROS';

      // Muscle group check
      if (Array.isArray(selectedMuscles) && selectedMuscles.length > 0) {
        const matchMuscle = selectedMuscles.some(m => String(m).toUpperCase() === muscleGroup.toUpperCase());
        if (!matchMuscle) return;
      }

      // Exercise check
      if (Array.isArray(selectedExercises) && selectedExercises.length > 0) {
        const matchEx = selectedExercises.some(sEx => {
          if (!sEx) return false;
          const sNorm = String(sEx).trim().toUpperCase();
          return sNorm === canonicalName.toUpperCase() || sNorm === String(ex.name || '').trim().toUpperCase();
        });
        if (!matchEx) return;
      }

      const groupingKey = getExerciseGroupingKey(ex) || canonicalName.toUpperCase();

      (ex.sets || []).forEach(s => {
        if (s.setType === 'W') return; // Warmup sets not eligible for PRs

        const eligibleEntries = getEligiblePREntries(s);

        eligibleEntries.forEach(entry => {
          const eWeight = Number(entry.weight) || 0;
          const eReps = Number(entry.reps) || 0;

          // Reject empty/invalid entries
          if (onlyValidSets && !isValidSetEntry(eWeight, eReps)) {
            return;
          }

          if (eWeight <= 0 || eReps <= 0) return;

          let rir = 0;
          if (entry.rpe !== null && entry.rpe >= 1 && entry.rpe <= 10) rir = 10 - entry.rpe;
          const eRm = calculate1RM(eWeight, eReps + rir);

          if (!prs[groupingKey]) {
            prs[groupingKey] = {
              nombre_ejercicio: canonicalName,
              grupo_muscular: muscleGroup,
              peso_max_kg: 0,
              entrada_peso_max: 'Principal',
              "1rm_max_kg": 0,
              entrada_1rm_max: 'Principal',
              ultima_vez: ''
            };
          }

          if (eWeight > prs[groupingKey].peso_max_kg) {
            prs[groupingKey].peso_max_kg = eWeight;
            prs[groupingKey].entrada_peso_max = entry.label;
          }

          if (eRm > prs[groupingKey]["1rm_max_kg"]) {
            prs[groupingKey]["1rm_max_kg"] = eRm;
            prs[groupingKey].entrada_1rm_max = entry.label;
          }

          if (dateIsoStr) {
            prs[groupingKey].ultima_vez = dateIsoStr;
          }
        });
      });
    });
  });

  // Convert grouping map to named map using canonical name
  const prsMap = {};
  Object.values(prs).forEach(pr => {
    prsMap[pr.nombre_ejercicio] = pr;
  });

  return {
    total_prs_identificados: Object.keys(prsMap).length,
    prs: prsMap
  };
}
