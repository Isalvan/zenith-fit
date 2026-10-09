/**
 * Resolver for 'entrenamientos' section.
 */

import { filterByRange, parseItemDate } from '../rangeResolver.js';
import { filterWorkouts } from '../filterUtils.js';
import { getSetCompletionTimestamp, getValOrFallback } from '../../setMetrics.js';

const SET_TYPE_MAP = { W: 'calentamiento', R: 'efectiva', F: 'al_fallo' };

export function resolveWorkoutsSection(sectionConfig = {}, rawData = {}, globalConfig = {}) {
  const rawWorkouts = Array.isArray(rawData.workouts) ? rawData.workouts : [];
  const customExercises = Array.isArray(rawData.customExercises) ? rawData.customExercises : [];
  const rangeConfig = sectionConfig.range || 'all';
  const filters = sectionConfig.filters || {};
  const detailLevel = sectionConfig.detailLevel || globalConfig.detailLevel || 'full';

  // 1. Filter by range
  const rangeFiltered = filterByRange(rawWorkouts, rangeConfig);

  // 2. Filter by workout/exercise/set rules
  const filteredWorkouts = filterWorkouts(rangeFiltered, filters, customExercises);

  // Sort chronologically ascending
  filteredWorkouts.sort((a, b) => {
    const da = parseItemDate(a)?.getTime() || 0;
    const db = parseItemDate(b)?.getTime() || 0;
    return da - db;
  });

  const firstDate = filteredWorkouts.length > 0 ? parseItemDate(filteredWorkouts[0]) : new Date();

  let totalVolumeGlobal = 0;
  let totalRepsGlobal = 0;
  let globalRpeSum = 0;
  let globalRpeCount = 0;

  const parseTs = (ts) => {
    if (!ts) return null;
    if (typeof ts === 'number') return ts;
    if (ts instanceof Date) return ts.getTime();
    if (typeof ts === 'string') {
      if (ts.includes(':')) {
        const parts = ts.split(':').map(Number);
        if (parts.length >= 2) return (parts[0] * 3600 + parts[1] * 60 + (parts[2] || 0)) * 1000;
      }
      const d = new Date(ts);
      if (!isNaN(d.getTime())) return d.getTime();
    }
    return null;
  };

  const sesiones_detalle = filteredWorkouts.map(w => {
    const wDate = parseItemDate(w) || new Date();
    const diffTime = Math.abs(wDate.getTime() - (firstDate?.getTime() || wDate.getTime()));
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    const weekNum = Math.floor(diffDays / 7) + 1;
    const fechaIsoStr = wDate.toISOString().split('T')[0];

    const isCardio = w.sessionType === 'cardio';
    let sessionVolume = 0;
    let sessionReps = 0;
    let sessionRpeSum = 0;
    let sessionRpeCount = 0;

    const ejercicios = (w.exercises || []).map(ex => {
      const canonicalName = ex.canonicalName || ex.name;
      const rawSets = ex.sets || [];

      let exVolume = 0;
      let exReps = 0;

      const series_procesadas = rawSets.map((s, idx) => {
        const peso = Number(s.weight) || 0;
        const reps = Number(s.reps) || 0;
        const rpe = s.rpe !== '' && s.rpe !== null && s.rpe !== undefined ? Number(s.rpe) : null;
        const tipo_serie = SET_TYPE_MAP[s.setType] || 'efectiva';

        if (rpe !== null && rpe >= 1 && rpe <= 10) {
          sessionRpeSum += rpe;
          sessionRpeCount += 1;
          globalRpeSum += rpe;
          globalRpeCount += 1;
        }

        let rm_estimado = null;
        if (peso > 0 && reps > 0) {
          let rir = 0;
          if (rpe !== null && rpe >= 1 && rpe <= 10) rir = 10 - rpe;
          const repeticiones_efectivas = reps + rir;
          if (repeticiones_efectivas <= 30) rm_estimado = Math.round(peso * (36 / (37 - repeticiones_efectivas)));
        }

        const drops_procesadas = (s.drops || []).map(d => {
          const d_peso = Number(d.weight) || 0;
          const d_reps = Number(d.reps) || 0;
          const d_rpe = d.rpe !== '' && d.rpe !== null && d.rpe !== undefined ? Number(d.rpe) : null;

          if (d_rpe !== null && d_rpe >= 1 && d_rpe <= 10) {
            sessionRpeSum += d_rpe;
            sessionRpeCount += 1;
            globalRpeSum += d_rpe;
            globalRpeCount += 1;
          }

          const dropVol = d_peso * d_reps;
          exVolume += dropVol;
          exReps += d_reps;
          sessionVolume += dropVol;
          sessionReps += d_reps;
          totalVolumeGlobal += dropVol;
          totalRepsGlobal += d_reps;

          let d_rm = null;
          if (d_peso > 0 && d_reps > 0) {
            let rir = 0;
            if (d_rpe !== null && d_rpe >= 1 && d_rpe <= 10) rir = 10 - d_rpe;
            const effReps = d_reps + rir;
            if (effReps <= 30) d_rm = Math.round(d_peso * (36 / (37 - effReps)));
          }

          return {
            id: d.id,
            peso_kg: d_peso,
            repeticiones_completadas: d_reps,
            esfuerzo: d_rpe,
            escala_esfuerzo: s.effortScale || w.effortScale || 'RPE',
            target_rpe: getValOrFallback(d.targetRpe, null),
            "1rm_estimado_kg": d_rm
          };
        });

        const setVol = peso * reps;
        exVolume += setVol;
        exReps += reps;
        sessionVolume += setVol;
        sessionReps += reps;
        totalVolumeGlobal += setVol;
        totalRepsGlobal += reps;

        let descanso_previo_segundos = null;
        if (idx > 0) {
          const prevTimestamp = getSetCompletionTimestamp(rawSets[idx - 1]);
          const tPrev = parseTs(prevTimestamp);
          const tCurr = parseTs(s.timestamp);
          if (tPrev && tCurr && tCurr > tPrev) {
            const diffSec = Math.round((tCurr - tPrev) / 1000);
            if (diffSec > 0 && diffSec < 3600) descanso_previo_segundos = diffSec;
          }
        }

        const activeScale = s.effortScale || w.effortScale || 'RPE';

        return {
          setKind: s.setKind || (drops_procesadas.length > 0 ? 'dropset' : 'normal'),
          setType: s.setType || 'R',
          tipo_serie,
          peso_kg: peso,
          repeticiones_completadas: reps,
          esfuerzo: rpe,
          target_rpe: getValOrFallback(s.targetRpe, null),
          escala_esfuerzo: activeScale,
          esfuerzo_rpe: rpe,
          "1rm_estimado_kg": rm_estimado,
          hora_registro: s.timestamp || null,
          descanso_previo_segundos,
          ...(drops_procesadas.length > 0 ? { drops: drops_procesadas } : {})
        };
      });

      let hora_fin = null;
      if (rawSets.length > 0) {
        hora_fin = getSetCompletionTimestamp(rawSets[rawSets.length - 1]);
      }

      return {
        nombre_ejercicio: canonicalName,
        grupo_muscular: ex.muscleGroup || ex.muscle || 'OTROS',
        etiqueta_equipo: ex.type || null,
        total_series: series_procesadas.length,
        volumen_ejercicio_kg: exVolume,
        repeticiones_ejercicio: exReps,
        hora_finalizacion: hora_fin,
        ...(detailLevel === 'summary' || detailLevel === 'analysis' ? {} : { series: series_procesadas })
      };
    });

    const duracion_minutos = (() => {
      if (w.startTime && w.endTime) {
        const [sh, sm] = w.startTime.split(':').map(Number);
        const [eh, em] = w.endTime.split(':').map(Number);
        let diff = (eh * 60 + em) - (sh * 60 + sm);
        if (diff < 0) diff += 24 * 60;
        return diff;
      }
      return w.duration || (isCardio ? w.cardioStats?.duration : null) || null;
    })();

    const rpe_promedio_sesion = sessionRpeCount > 0 ? Math.round((sessionRpeSum / sessionRpeCount) * 10) / 10 : null;
    const densidad_volumen_kg_min = (duracion_minutos && duracion_minutos > 0 && sessionVolume > 0) ? Math.round((sessionVolume / duracion_minutos) * 10) / 10 : null;

    return {
      id_sesion: w.id,
      fecha: fechaIsoStr,
      sessionType: w.sessionType || 'strength',
      etiqueta_temporal: `Semana ${weekNum}`,
      mesociclo_relativo: weekNum,
      contexto: {
        hora_entrada: w.startTime || null,
        hora_salida: w.endTime || null,
        duracion_minutos,
        rpe_promedio_sesion,
        densidad_volumen_kg_min,
        notas_atleta: w.notes || null,
        volumen_sesion_kg: sessionVolume
      },
      cardioStats: isCardio ? w.cardioStats || null : null,
      ...(detailLevel === 'summary' ? { total_ejercicios: ejercicios.length } : { ejercicios })
    };
  });

  return {
    total_sesiones: sesiones_detalle.length,
    volumen_acumulado_kg: totalVolumeGlobal,
    repeticiones_totales: totalRepsGlobal,
    rpe_promedio_global: globalRpeCount > 0 ? Math.round((globalRpeSum / globalRpeCount) * 10) / 10 : null,
    sesiones_detalle
  };
}
