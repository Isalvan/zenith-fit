export const REST_MAX_SECONDS = 600;
export const REST_ADJUST_STEP = 15;
export const REST_MIN_TARGET = 15;

export const REST_TYPE_MIN = 15;
export const REST_TYPES = ['W', 'R', 'F'];

// Valor válido de descanso por tipo: entero de 15 a 600 s; si no, null.
const toRestValue = (value) => {
  if (value === '' || value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= REST_TYPE_MIN && number <= REST_MAX_SECONDS ? Math.round(number) : null;
};

// Deja solo los tipos W/R/F con valor válido.
export const normalizeRestConfig = (rest) => {
  const clean = {};
  if (!rest || typeof rest !== 'object') return clean;
  REST_TYPES.forEach(type => {
    const value = toRestValue(rest[type]);
    if (value !== null) clean[type] = value;
  });
  return clean;
};

// Valida los campos de un formulario: { rest } (null si no hay ninguno) o { error }.
export const parseRestInputs = (inputs) => {
  const rest = {};
  for (const type of REST_TYPES) {
    const raw = inputs?.[type];
    if (raw === '' || raw === null || raw === undefined) continue;
    const value = toRestValue(raw);
    if (value === null) return { error: `El descanso debe estar entre ${REST_TYPE_MIN} y ${REST_MAX_SECONDS} segundos.` };
    rest[type] = value;
  }
  return { rest: Object.keys(rest).length ? rest : null };
};

// Tipo de serie para el descanso: W calentamiento, F fallo y R el resto (un dropset nunca es W).
const restTypeOf = (set) => {
  if (set?.setKind === 'dropset') return set?.setType === 'F' ? 'F' : 'R';
  return set?.setType === 'W' || set?.setType === 'F' ? set.setType : 'R';
};

/* Prioridad: restSeconds del ejercicio en la rutina, rest de la rutina por tipo,
   rest del ejercicio de la biblioteca por tipo y, por último, los valores base. */
export const getRecommendedRest = (exercise, set, { routineRest, libraryRest } = {}) => {
  if (Number(exercise?.restSeconds) > 0) return Number(exercise.restSeconds);
  const type = restTypeOf(set);
  const fromRoutine = normalizeRestConfig(routineRest)[type];
  if (fromRoutine) return fromRoutine;
  const fromLibrary = normalizeRestConfig(libraryRest)[type];
  if (fromLibrary) return fromLibrary;
  if (set?.setType === 'W') return 60;
  if (set?.setKind === 'dropset') return 150;
  return 120;
};

export const formatRest = (seconds) => {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};
