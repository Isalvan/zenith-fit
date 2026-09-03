const IMAGE_BASE = 'https://raw.githubusercontent.com/bryllim/workout-guide/main/packages/workout-guide/assets';

const normaliseName = (name = '') => name
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .trim()
  .toUpperCase();

const visual = (sourceId, options = {}) => ({
  start: `${IMAGE_BASE}/${sourceId}/frame-1.svg`,
  end: `${IMAGE_BASE}/${sourceId}/frame-3.svg`,
  sourceId,
  ...options
});

// The keys deliberately use the names already stored in Zenith. This keeps old
// workouts and personal-best lookups compatible while giving every current
// library entry a stable visual reference.
const EXERCISE_VISUALS = {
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
  const name = typeof exerciseOrName === 'string' ? exerciseOrName : exerciseOrName?.name;
  return EXERCISE_VISUALS[normaliseName(name)] || null;
};

export const getExerciseDisplayName = (exerciseOrName) => {
  const name = typeof exerciseOrName === 'string' ? exerciseOrName : exerciseOrName?.name;
  return getExerciseVisual(name)?.label || name;
};
