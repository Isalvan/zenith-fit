/**
 * Resolver for 'progresion_ejercicio' section.
 */

import { filterByRange, parseItemDate } from '../rangeResolver.js';
import { filterExercises } from '../filterUtils.js';
import { getCanonicalDisplayName, getExerciseGroupingKey } from '../../exerciseResolution.js';
import { calculate1RM, getSetVolume } from '../../setMetrics.js';

export function resolveProgressionSection(sectionConfig = {}, rawData = {}) {
  const rawWorkouts = Array.isArray(rawData.workouts) ? rawData.workouts : [];
  const customExercises = Array.isArray(rawData.customExercises) ? rawData.customExercises : [];
  const rangeConfig = sectionConfig.range || 'all';
  const filters = sectionConfig.filters || {};

  const rangeWorkouts = filterByRange(rawWorkouts, rangeConfig);

  // Sort ascending by date
  rangeWorkouts.sort((a, b) => {
    const da = parseItemDate(a)?.getTime() || 0;
    const db = parseItemDate(b)?.getTime() || 0;
    return da - db;
  });

  const progressionMap = {};

  rangeWorkouts.forEach(w => {
    if (w.sessionType === 'cardio') return;

    const wDate = parseItemDate(w);
    const dateIsoStr = wDate ? wDate.toISOString().split('T')[0] : '';

    const filteredExercises = filterExercises(w.exercises || [], filters, customExercises);

    filteredExercises.forEach(ex => {
      const canonicalName = ex.canonicalName || getCanonicalDisplayName(ex);
      const groupingKey = getExerciseGroupingKey(ex) || canonicalName.toUpperCase();
      const muscleGroup = ex.muscleGroup || ex.muscle || 'OTROS';

      let maxWeight = 0;
      let maxRm = 0;
      let totalVolume = 0;
      let rpeSum = 0;
      let rpeCount = 0;
      let setTokensCount = 0;

      (ex.sets || []).forEach(s => {
        setTokensCount += 1;
        const setVol = getSetVolume(s);
        totalVolume += setVol;

        const mainWeight = Number(s.weight) || 0;
        const mainReps = Number(s.reps) || 0;
        const rpe = s.rpe !== '' && s.rpe !== null && s.rpe !== undefined ? Number(s.rpe) : null;

        if (rpe !== null && rpe >= 1 && rpe <= 10) {
          rpeSum += rpe;
          rpeCount += 1;
        }

        if (mainWeight > maxWeight) maxWeight = mainWeight;

        if (mainWeight > 0 && mainReps > 0 && s.setType !== 'W') {
          let rir = (rpe !== null && rpe >= 1 && rpe <= 10) ? 10 - rpe : 0;
          const rm = calculate1RM(mainWeight, mainReps + rir);
          if (rm > maxRm) maxRm = rm;
        }

        (s.drops || []).forEach(d => {
          const dWeight = Number(d.weight) || 0;
          const dReps = Number(d.reps) || 0;
          const dRpe = d.rpe !== '' && d.rpe !== null && d.rpe !== undefined ? Number(d.rpe) : null;

          if (dRpe !== null && dRpe >= 1 && dRpe <= 10) {
            rpeSum += dRpe;
            rpeCount += 1;
          }

          if (dWeight > maxWeight) maxWeight = dWeight;

          if (dWeight > 0 && dReps > 0 && s.setType !== 'W') {
            let rir = (dRpe !== null && dRpe >= 1 && dRpe <= 10) ? 10 - dRpe : 0;
            const rm = calculate1RM(dWeight, dReps + rir);
            if (rm > maxRm) maxRm = rm;
          }
        });
      });

      if (!progressionMap[groupingKey]) {
        progressionMap[groupingKey] = {
          nombre_ejercicio: canonicalName,
          grupo_muscular: muscleGroup,
          historial_sesiones: []
        };
      }

      progressionMap[groupingKey].historial_sesiones.push({
        fecha: dateIsoStr,
        peso_max_kg: maxWeight,
        "1rm_max_kg": maxRm,
        volumen_total_kg: totalVolume,
        total_series: setTokensCount,
        rpe_promedio: rpeCount > 0 ? Math.round((rpeSum / rpeCount) * 10) / 10 : null
      });
    });
  });

  // Calculate summary progression metrics per exercise
  const result = {};
  Object.values(progressionMap).forEach(p => {
    const sessions = p.historial_sesiones;
    const totalSessions = sessions.length;

    let deltaPeso = null;
    let deltaRm = null;

    if (totalSessions >= 2) {
      const first = sessions[0];
      const last = sessions[totalSessions - 1];
      deltaPeso = Number((last.peso_max_kg - first.peso_max_kg).toFixed(1));
      deltaRm = Number((last["1rm_max_kg"] - first["1rm_max_kg"]).toFixed(1));
    }

    result[p.nombre_ejercicio] = {
      nombre_ejercicio: p.nombre_ejercicio,
      grupo_muscular: p.grupo_muscular,
      total_sesiones_registradas: totalSessions,
      progreso: {
        peso_inicial_kg: sessions.length > 0 ? sessions[0].peso_max_kg : null,
        peso_actual_kg: sessions.length > 0 ? sessions[sessions.length - 1].peso_max_kg : null,
        variacion_peso_kg: deltaPeso,
        "1rm_inicial_kg": sessions.length > 0 ? sessions[0]["1rm_max_kg"] : null,
        "1rm_actual_kg": sessions.length > 0 ? sessions[sessions.length - 1]["1rm_max_kg"] : null,
        variacion_1rm_kg: deltaRm
      },
      historial_sesiones: sessions
    };
  });

  return {
    total_ejercicios_analizados: Object.keys(result).length,
    progresion: result
  };
}
