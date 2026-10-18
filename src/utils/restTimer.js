export const REST_MAX_SECONDS = 600;
export const REST_ADJUST_STEP = 15;
export const REST_MIN_TARGET = 15;

export const getRecommendedRest = (exercise, set) => {
  // El descanso de la rutina tiene prioridad.
  if (Number(exercise?.restSeconds) > 0) return Number(exercise.restSeconds);
  if (set?.setType === 'W') return 60;
  if (set?.setKind === 'dropset') return 150;
  return 120;
};

export const formatRest = (seconds) => {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};
