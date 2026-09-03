const IMAGE_BASE = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises';

const normaliseName = (name = '') => name
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .trim()
  .toUpperCase();

const visual = (sourceId, options = {}) => ({
  start: `${IMAGE_BASE}/${sourceId}/0.jpg`,
  end: `${IMAGE_BASE}/${sourceId}/1.jpg`,
  sourceId,
  ...options
});

// The keys deliberately use the names already stored in Zenith. This keeps old
// workouts and personal-best lookups compatible while giving every current
// library entry a stable visual reference.
const EXERCISE_VISUALS = {
  'PRESS DE BANCA': visual('Barbell_Bench_Press_-_Medium_Grip'),
  'PRESS INCLINADO MANCUERNAS': visual('Incline_Dumbbell_Press'),
  'CRUCES EN POLEA': visual('Cable_Crossover'),
  'PRESS PECHO MAQUINA': visual('Leverage_Chest_Press'),
  'DOMINADAS': visual('Pullups'),
  'JALON AL PECHO': visual('Wide-Grip_Lat_Pulldown'),
  'REMO CON BARRA': visual('Bent_Over_Barbell_Row'),
  'REMO EN POLEA': visual('Seated_Cable_Rows'),
  'SENTADILLA': visual('Barbell_Squat'),
  'PRENSA DE PIERNAS': visual('Leg_Press'),
  'EXTENSION DE PIERNAS': visual('Leg_Extensions'),
  'CURL FEMORAL': visual('Seated_Leg_Curl'),
  'ELEVACION DE TALONES': visual('Standing_Calf_Raises'),
  'PRESS MILITAR': visual('Standing_Military_Press'),
  'ELEVACIONES LATERALES': visual('Side_Lateral_Raise'),
  'FACE PULLS': visual('Face_Pull'),
  'CURL DE BICEPS': visual('Dumbbell_Bicep_Curl'),
  'TRICEP PUSHDOWN': visual('Triceps_Pushdown_-_Rope_Attachment'),
  'CURL MARTILLO': visual('Hammer_Curls'),

  'TRICEPS TRASNUCA POLEA': visual('Cable_Rope_Overhead_Triceps_Extension'),
  'REMO EN MAQUINA': visual('Leverage_Iso_Row'),
  'EXTENSION DE TRICEPS': visual('Machine_Triceps_Extension'),
  'DORSAL CONVERGENTE UNILATERAL': visual('One_Arm_Lat_Pulldown'),
  'JALON CON POLEA': visual('Close-Grip_Front_Lat_Pulldown'),
  'HIP THRUST EN MAQUINA': visual('Barbell_Hip_Thrust'),
  'ABDUCCION DE CADERA': visual('Thigh_Abductor'),
  'PRESS PLANO MAQUINA': visual('Machine_Bench_Press'),
  'REMO CON MANCUERNAS': visual('One-Arm_Dumbbell_Row'),
  'CURL BICEPS MAQUINA': visual('Machine_Bicep_Curl'),
  'PRESS PLANO': visual('Dumbbell_Bench_Press', { label: 'PRESS PLANO MANCUERNAS' }),
  'APERTURAS DE PECHO': visual('Butterfly'),
  'ABDUCTORES MAQUINA': visual('Thigh_Adductor', { label: 'ADUCTORES MÁQUINA' }),
  'PRESS INCLINADO MAQUINA': visual('Leverage_Incline_Chest_Press'),
  'REMO SUPINO': visual('Reverse_Grip_Bent-Over_Rows'),
  'PRESS MILITAR MANCUERNAS': visual('Dumbbell_Shoulder_Press')
};

export const getExerciseVisual = (exerciseOrName) => {
  const name = typeof exerciseOrName === 'string' ? exerciseOrName : exerciseOrName?.name;
  return EXERCISE_VISUALS[normaliseName(name)] || null;
};

export const getExerciseDisplayName = (exerciseOrName) => {
  const name = typeof exerciseOrName === 'string' ? exerciseOrName : exerciseOrName?.name;
  return getExerciseVisual(name)?.label || name;
};

