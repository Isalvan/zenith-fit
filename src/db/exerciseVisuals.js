import { resolveExercise, normalizeExerciseString } from '../utils/exerciseResolution';

const IMAGE_BASE = 'https://raw.githubusercontent.com/bryllim/workout-guide/main/packages/workout-guide/assets';

const normaliseName = (name = '') => normalizeExerciseString(name);

const visual = (sourceId, options = {}) => ({
  start: `${IMAGE_BASE}/${sourceId}/frame-1.svg`,
  end: `${IMAGE_BASE}/${sourceId}/frame-3.svg`,
  sourceId,
  ...options
});

// The keys use both canonical exerciseIds and historical/normalized names.
// This keeps old workouts and personal-best lookups compatible while giving every current
// library entry a stable visual reference.
const EXERCISE_VISUALS = {
  'bench-press': visual('bench-press'),
  'incline-db-press': visual('incline-dumbbell-press'),
  'cable-fly': visual('cable-fly'),
  'chest-press-machine': visual('machine-chest-press'),
  'pull-ups': visual('pull-up'),
  'lat-pulldown': visual('wide-grip-lat-pulldown'),
  'barbell-row': visual('barbell-row'),
  'seated-cable-row': visual('seated-row'),
  'squat': visual('squat'),
  'leg-press': visual('leg-press'),
  'leg-extension': visual('leg-extension'),
  'leg-curl': visual('seated-leg-curl'),
  'calf-raise': visual('standing-calf-raise'),
  'overhead-press': visual('overhead-press'),
  'lateral-raise': visual('lateral-raise'),
  'face-pulls': visual('face-pull'),
  'bicep-curl-db': visual('bicep-curl'),
  'tricep-pushdown': visual('rope-tricep-pushdown'),
  'hammer-curl': visual('hammer-curl'),

  'overhead-cable-tricep-extension': visual('overhead-tricep-extension'),
  'machine-row': visual('machine-row'),
  'machine-tricep-extension': visual('tricep-pushdown'),
  'unilateral-lat-pulldown': visual('lat-pulldown'),
  'cable-pulldown': visual('close-grip-lat-pulldown'),
  'machine-hip-thrust': visual('smith-machine-hip-thrust'),
  'hip-abduction-machine': visual('hip-abduction-machine'),
  'flat-machine-press': visual('smith-machine-bench-press'),
  'dumbbell-row': visual('one-arm-dumbbell-row'),
  'machine-bicep-curl': visual('preacher-curl'),
  'flat-db-press': visual('dumbbell-bench-press', { label: 'PRESS PLANO MANCUERNAS' }),
  'chest-fly-machine': visual('dumbbell-fly'),
  'machine-adductors': visual('hip-adduction-machine', { label: 'ADUCTORES MÁQUINA' }),
  'incline-machine-press': visual('incline-bench-press'),
  'underhand-machine-row': visual('machine-row'),
  'seated-db-overhead-press': visual('seated-dumbbell-press'),

  // Mapeo por nombres normalizados para compatibilidad hacia atrás
  'PRESS DE BANCA': visual('bench-press'),
  'PRESS INCLINADO MANCUERNAS': visual('incline-dumbbell-press'),
  'CRUCES EN POLEA': visual('cable-fly'),
  'PRESS PECHO MAQUINA': visual('machine-chest-press'),
  'DOMINADAS': visual('pull-up'),
  'JALON AL PECHO': visual('wide-grip-lat-pulldown'),
  'REMO CON BARRA': visual('barbell-row'),
  'REMO EN POLEA': visual('seated-row'),
  'SENTADILLA': visual('squat'),
  'PRENSA DE PIERNAS': visual('leg-press'),
  'EXTENSION DE PIERNAS': visual('leg-extension'),
  'CURL FEMORAL': visual('seated-leg-curl'),
  'ELEVACION DE TALONES': visual('standing-calf-raise'),
  'PRESS MILITAR': visual('overhead-press'),
  'ELEVACIONES LATERALES': visual('lateral-raise'),
  'FACE PULLS': visual('face-pull'),
  'CURL DE BICEPS': visual('bicep-curl'),
  'TRICEP PUSHDOWN': visual('rope-tricep-pushdown'),
  'CURL MARTILLO': visual('hammer-curl'),

  'TRICEPS TRASNUCA POLEA': visual('overhead-tricep-extension'),
  'REMO EN MAQUINA': visual('machine-row'),
  'EXTENSION DE TRICEPS': visual('tricep-pushdown'),
  'DORSAL CONVERGENTE UNILATERAL': visual('lat-pulldown'),
  'JALON CON POLEA': visual('close-grip-lat-pulldown'),
  'HIP THRUST EN MAQUINA': visual('smith-machine-hip-thrust'),
  'ABDUCCION DE CADERA': visual('hip-abduction-machine'),
  'PRESS PLANO MAQUINA': visual('smith-machine-bench-press'),
  'REMO CON MANCUERNAS': visual('one-arm-dumbbell-row'),
  'CURL BICEPS MAQUINA': visual('preacher-curl'),
  'PRESS PLANO': visual('dumbbell-bench-press', { label: 'PRESS PLANO MANCUERNAS' }),
  'APERTURAS DE PECHO': visual('dumbbell-fly'),
  'ABDUCTORES MAQUINA': visual('hip-adduction-machine', { label: 'ADUCTORES MÁQUINA' }),
  'PRESS INCLINADO MAQUINA': visual('incline-bench-press'),
  'REMO SUPINO': visual('machine-row'),
  'PRESS MILITAR MANCUERNAS': visual('seated-dumbbell-press')
};

export const getExerciseVisual = (exerciseOrName) => {
  if (!exerciseOrName) return null;
  const resolved = resolveExercise(exerciseOrName);
  if (resolved.exerciseId && EXERCISE_VISUALS[resolved.exerciseId]) {
    return EXERCISE_VISUALS[resolved.exerciseId];
  }
  const rawName = typeof exerciseOrName === 'string' ? exerciseOrName : exerciseOrName?.name;
  return EXERCISE_VISUALS[normaliseName(rawName)] || EXERCISE_VISUALS[normaliseName(resolved.name)] || null;
};

export const getExerciseDisplayName = (exerciseOrName) => {
  if (!exerciseOrName) return '';
  const resolved = resolveExercise(exerciseOrName);
  if (resolved.name) {
    return resolved.name;
  }
  const rawName = typeof exerciseOrName === 'string' ? exerciseOrName : exerciseOrName?.name;
  return getExerciseVisual(rawName)?.label || rawName;
};

