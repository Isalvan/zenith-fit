import { getSetVolume, normalizeSet, getValOrFallback } from './setMetrics';
import { canonicalizeExerciseSnapshot } from './exerciseResolution';

/**
 * Compara si dos series son idénticas en su estructura completa (setKind, setType, principal, targetRpe y drops).
 */
export function areSetsIdentical(setA, setB) {
  if (!setA && !setB) return true;
  if (!setA || !setB) return false;

  const normA = normalizeSet(setA);
  const normB = normalizeSet(setB);

  if (normA.setKind !== normB.setKind) return false;
  if (normA.setType !== normB.setType) return false;
  if (Number(normA.weight) !== Number(normB.weight)) return false;
  if (Number(normA.reps) !== Number(normB.reps)) return false;
  if (normA.rpe !== normB.rpe) return false;
  if (getValOrFallback(normA.targetRpe) !== getValOrFallback(normB.targetRpe)) return false;

  const dropsA = normA.drops || [];
  const dropsB = normB.drops || [];
  if (dropsA.length !== dropsB.length) return false;

  for (let i = 0; i < dropsA.length; i++) {
    const dA = dropsA[i];
    const dB = dropsB[i];
    if (Number(dA.weight) !== Number(dB.weight)) return false;
    if (Number(dA.reps) !== Number(dB.reps)) return false;
    if (dA.rpe !== dB.rpe) return false;
    if (getValOrFallback(dA.targetRpe) !== getValOrFallback(dB.targetRpe)) return false;
  }

  return true;
}

/**
 * Propone la serie elegida entre sA y sB basándose en el volumen total del bloque completo (principal + drops).
 * Si los bloques difieren en volumen o drops, registra conflicto.
 * Si hay empate de volumen > 0, se aplica el criterio determinista de preferir la opción A.
 */
export function resolveSetConflict(sA, sB) {
  if (sA && !sB) return { chosen: { ...sA, _source: 'A' }, isConflict: false };
  if (sB && !sA) return { chosen: { ...sB, _source: 'B' }, isConflict: false };

  const volA = getSetVolume(sA);
  const volB = getSetVolume(sB);

  if (volA > 0 && volB === 0) return { chosen: { ...sA, _source: 'A' }, isConflict: false };
  if (volB > 0 && volA === 0) return { chosen: { ...sB, _source: 'B' }, isConflict: false };

  if (volA > 0 && volB > 0) {
    const identical = areSetsIdentical(sA, sB);
    if (identical) {
      return { chosen: { ...sA, _source: 'A' }, isConflict: false };
    } else {
      const chosenSource = volA >= volB ? 'A' : 'B';
      const chosenSet = chosenSource === 'A' ? sA : sB;
      const chosen = {
        ...chosenSet,
        _source: chosenSource,
        _hasConflict: true,
        _conflictDesc: `A (${volA}kg vol) vs B (${volB}kg vol)`
      };
      return { chosen, isConflict: true };
    }
  }

  return { chosen: { ...sA, _source: 'A' }, isConflict: false };
}

/**
 * Construye el objeto completo de la sesión fusionada garantizando la preservación de exerciseId, setKind, setType, targetRpe (conservando 0), timestamp global y drops.
 */
export function buildMergedWorkoutData({ workoutA, workoutB, mergedExercises, options = {} }) {
  const { dateChoice = 'A', customDate = '', startTimeChoice = 'A', endTimeChoice = 'B', notesChoice = 'both', customNotes = '' } = options;

  let finalDate;
  if (dateChoice === 'A') {
    finalDate = workoutA?.createdAt instanceof Date ? workoutA.createdAt : workoutA?.createdAt?.toDate?.() || new Date();
  } else if (dateChoice === 'B') {
    finalDate = workoutB?.createdAt instanceof Date ? workoutB.createdAt : workoutB?.createdAt?.toDate?.() || new Date();
  } else {
    finalDate = new Date(customDate);
  }

  let startTime = startTimeChoice === 'B' ? (workoutB?.startTime || null) : (workoutA?.startTime || null);
  let endTime = endTimeChoice === 'A' ? (workoutA?.endTime || workoutB?.endTime || null) : (workoutB?.endTime || workoutA?.endTime || null);

  let notes = '';
  if (notesChoice === 'A') notes = workoutA?.notes || '';
  else if (notesChoice === 'B') notes = workoutB?.notes || '';
  else if (notesChoice === 'both') {
    const parts = [workoutA?.notes, workoutB?.notes].filter(Boolean);
    notes = parts.join(' | ');
  } else if (notesChoice === 'custom') {
    notes = customNotes;
  }

  return {
    name: `${workoutA?.name || 'A'} + ${workoutB?.name || 'B'}`,
    sessionType: workoutA?.sessionType === 'cardio' && workoutB?.sessionType === 'cardio' ? 'cardio' : 'strength',
    startTime,
    endTime,
    notes: notes || null,
    createdAt: finalDate,
    date: finalDate,
    exercises: (mergedExercises || []).map(ex => {
      const canonicalEx = canonicalizeExerciseSnapshot(ex);
      return {
        ...(canonicalEx.exerciseId ? { exerciseId: canonicalEx.exerciseId } : {}),
        name: canonicalEx.name,
        muscle: canonicalEx.muscle,
        type: canonicalEx.type,
        sets: (ex.sets || []).map(s => {
          const norm = normalizeSet(s);
          return {
            setKind: norm.setKind,
            setType: norm.setType,
            weight: Number(norm.weight) || 0,
            reps: Number(norm.reps) || 0,
            rpe: norm.rpe !== '' && norm.rpe !== null && norm.rpe !== undefined ? Number(norm.rpe) : null,
            targetRpe: getValOrFallback(norm.targetRpe, null),
            effortScale: norm.effortScale || workoutA?.effortScale || workoutB?.effortScale || 'RPE',
            timestamp: norm.timestamp || null,
            drops: (norm.drops || []).map(d => ({
              id: d.id,
              weight: Number(d.weight) || 0,
              reps: Number(d.reps) || 0,
              rpe: d.rpe !== '' && d.rpe !== null && d.rpe !== undefined ? Number(d.rpe) : null,
              targetRpe: getValOrFallback(d.targetRpe, null)
            }))
          };
        })
      };
    }),
    ...(workoutA?.sessionType === 'cardio' || workoutB?.sessionType === 'cardio' ? {
      cardioStats: {
        duration: (workoutA?.cardioStats?.duration || 0) + (workoutB?.cardioStats?.duration || 0),
        distance: (workoutA?.cardioStats?.distance || 0) + (workoutB?.cardioStats?.distance || 0),
        calories: (workoutA?.cardioStats?.calories || 0) + (workoutB?.cardioStats?.calories || 0),
      }
    } : {})
  };
}
