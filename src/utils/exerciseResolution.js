import { EXERCISES } from '../db/exercises';

/**
 * Normaliza cadenas de nombres de ejercicios eliminando tildes,
 * espacios extras, mayúsculas/minúsculas.
 */
export const normalizeExerciseString = (str = '') => {
  if (typeof str !== 'string') return '';
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
};

/**
 * Genera un slug simplificado para agrupación segura.
 */
export const slugifyExerciseName = (str = '') => {
  const norm = normalizeExerciseString(str);
  return norm.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
};

// Índice plano de ejercicios base por exerciseId y por nombre normalizado
const BASE_EXERCISES_BY_ID = new Map();
const BASE_EXERCISES_BY_NORM_NAME = new Map();

Object.values(EXERCISES).flat().forEach(ex => {
  if (ex.exerciseId) {
    BASE_EXERCISES_BY_ID.set(ex.exerciseId, ex);
  }
  const norm = normalizeExerciseString(ex.name);
  if (norm) {
    BASE_EXERCISES_BY_NORM_NAME.set(norm, ex);
  }
});

/**
 * Tabla de alias confirmados hacia IDs canónicos de ejercicios base.
 * Clave: Nombre histórico normalizado.
 * Valor: exerciseId canónico.
 *
 * Casos obligatorios:
 * - 'PRESS PLANO' -> 'flat-db-press' (PRESS PLANO MANCUERNAS)
 * - 'ABDUCTORES MAQUINA' -> 'machine-adductors' (ADUCTORES MÁQUINA)
 */
export const EXERCISE_ALIASES = {
  'PRESS PLANO': 'flat-db-press',
  'ABDUCTORES MAQUINA': 'machine-adductors'
};

/**
 * Comprueba si un exerciseId pertenece al catálogo base.
 */
export const isBaseExerciseId = (exerciseId) => {
  if (!exerciseId || typeof exerciseId !== 'string') return false;
  return BASE_EXERCISES_BY_ID.has(exerciseId);
};

/**
 * Obtiene la definición base por exerciseId si existe.
 */
export const getBaseExerciseById = (exerciseId) => {
  if (!exerciseId) return null;
  return BASE_EXERCISES_BY_ID.get(exerciseId) || null;
};

/**
 * Resuelve cualquier referencia de ejercicio (objeto o string) al catálogo base si coincide.
 * Si es un ejercicio personalizado desconocido, devuelve un objeto descriptivo preservando su identidad.
 *
 * @param {Object|string} exerciseOrName
 * @returns {Object} { exerciseId, name, muscle, type, isBase, isCustomUnknown, original }
 */
export const resolveExercise = (exerciseOrName) => {
  if (!exerciseOrName) {
    return {
      exerciseId: null,
      name: '',
      muscle: 'OTROS',
      type: 'FUERZA',
      isBase: false,
      isCustomUnknown: false
    };
  }

  const isObject = typeof exerciseOrName === 'object';
  const rawExerciseId = isObject ? (exerciseOrName.exerciseId || null) : null;
  const rawName = isObject ? (exerciseOrName.name || '') : exerciseOrName;
  const normName = normalizeExerciseString(rawName);

  // 1. Si tiene un exerciseId válido del catálogo base
  if (rawExerciseId && BASE_EXERCISES_BY_ID.has(rawExerciseId)) {
    const base = BASE_EXERCISES_BY_ID.get(rawExerciseId);
    return {
      exerciseId: base.exerciseId,
      name: base.name,
      muscle: base.muscle,
      type: base.type,
      isBase: true,
      isCustomUnknown: false,
      original: exerciseOrName
    };
  }

  // 2. Si el objeto contiene id y dicho id coincide con un exerciseId base
  // (solo lectura para resolver catálogo directo, pero cuidando no tomar Date.now())
  const rawId = isObject ? (exerciseOrName.id || null) : null;
  if (typeof rawId === 'string' && BASE_EXERCISES_BY_ID.has(rawId)) {
    const base = BASE_EXERCISES_BY_ID.get(rawId);
    return {
      exerciseId: base.exerciseId,
      name: base.name,
      muscle: base.muscle,
      type: base.type,
      isBase: true,
      isCustomUnknown: false,
      original: exerciseOrName
    };
  }

  // 3. Comprobar tabla de alias
  if (normName && EXERCISE_ALIASES[normName]) {
    const aliasTargetId = EXERCISE_ALIASES[normName];
    if (BASE_EXERCISES_BY_ID.has(aliasTargetId)) {
      const base = BASE_EXERCISES_BY_ID.get(aliasTargetId);
      return {
        exerciseId: base.exerciseId,
        name: base.name,
        muscle: base.muscle,
        type: base.type,
        isBase: true,
        isCustomUnknown: false,
        original: exerciseOrName
      };
    }
  }

  // 4. Búsqueda directa por nombre normalizado en la base
  if (normName && BASE_EXERCISES_BY_NORM_NAME.has(normName)) {
    const base = BASE_EXERCISES_BY_NORM_NAME.get(normName);
    return {
      exerciseId: base.exerciseId,
      name: base.name,
      muscle: base.muscle,
      type: base.type,
      isBase: true,
      isCustomUnknown: false,
      original: exerciseOrName
    };
  }

  // 5. Ejercicio personalizado desconocido
  // Priorizar exerciseId existente (si venía asignado).
  // Después, el ID real del documento Firestore (si ex.id es string y no numérico/temporal).
  let customId = null;
  if (rawExerciseId) {
    customId = rawExerciseId;
  } else if (typeof rawId === 'string' && !/^\d+$/.test(rawId)) {
    customId = rawId;
  }

  const fallbackName = isObject ? (exerciseOrName.name || 'EJERCICIO') : String(exerciseOrName);
  const fallbackMuscle = isObject ? (exerciseOrName.muscle || exerciseOrName.muscleGroup || 'OTROS') : 'OTROS';
  const fallbackType = isObject ? (exerciseOrName.type || 'FUERZA') : 'FUERZA';

  return {
    exerciseId: customId, // puede ser null si aún no tiene ID permanente
    name: fallbackName,
    muscle: fallbackMuscle,
    type: fallbackType,
    isBase: false,
    isCustomUnknown: true,
    original: exerciseOrName
  };
};

/**
 * Devuelve una clave unificada y estable para agrupaciones en estadísticas,
 * PRs, historial y resolución de duplicados.
 *
 * Si es base -> exerciseId canónico (ej: 'flat-db-press').
 * Si es custom desconocido:
 *   - Si tiene exerciseId o docId -> se usa ese ID.
 *   - En su defecto, se deriva un 'custom-{slug}' como clave provisional de agrupación.
 */
export const getExerciseGroupingKey = (exerciseOrName) => {
  const res = resolveExercise(exerciseOrName);
  if (res.isBase) {
    return res.exerciseId;
  }
  if (res.exerciseId) {
    return res.exerciseId;
  }
  const slug = slugifyExerciseName(res.name);
  return `custom-${slug || 'unknown'}`;
};

/**
 * Devuelve el ID canónico si es base o si ya tiene ID permanente.
 */
export const getCanonicalExerciseId = (exerciseOrName) => {
  const res = resolveExercise(exerciseOrName);
  return res.exerciseId || null;
};

/**
 * Devuelve el nombre visible estándar (snapshot legible).
 * Resuelve alias (ej. 'PRESS PLANO' -> 'PRESS PLANO MANCUERNAS').
 */
export const getCanonicalDisplayName = (exerciseOrName) => {
  const res = resolveExercise(exerciseOrName);
  return res.name || (typeof exerciseOrName === 'string' ? exerciseOrName : exerciseOrName?.name || '');
};

/**
 * Determina si un ejercicio pertenece al catálogo base.
 */
export const isBaseExercise = (exerciseOrName) => {
  const res = resolveExercise(exerciseOrName);
  return res.isBase;
};

/**
 * Devuelve el ejercicio con exerciseId, name, muscle y type canónicos,
 * conservando intacto todo lo demás: sets, alternativas, dropsets, timestamps, id temporal de UI, etc.
 *
 * @param {Object} exercise Objeto de ejercicio de sesión o rutina
 * @returns {Object} Nuevo objeto canónico con copia segura de propiedades adicionales
 */
export const canonicalizeExerciseSnapshot = (exercise) => {
  if (!exercise || typeof exercise !== 'object') return exercise;

  const resolved = resolveExercise(exercise);

  // Snapshot canónico preservando id de UI temporal (Date.now()) si existía
  const canonical = {
    ...exercise,
    name: resolved.name,
    muscle: resolved.muscle,
    type: resolved.type
  };

  if (resolved.exerciseId) {
    canonical.exerciseId = resolved.exerciseId;
  }

  // Canonicalizar mainName / mainMuscle / mainType / alternatives si existen (rutinas / huecos de alternancia)
  if (exercise.mainName || exercise.mainExerciseId) {
    const mainResolved = resolveExercise({
      exerciseId: exercise.mainExerciseId,
      name: exercise.mainName || exercise.name,
      muscle: exercise.mainMuscle || exercise.muscle,
      type: exercise.mainType || exercise.type
    });
    canonical.mainName = mainResolved.name;
    canonical.mainMuscle = mainResolved.muscle;
    canonical.mainType = mainResolved.type;
    if (mainResolved.exerciseId) {
      canonical.mainExerciseId = mainResolved.exerciseId;
    }
  }

  if (Array.isArray(exercise.alternatives)) {
    canonical.alternatives = exercise.alternatives.map(alt => {
      if (!alt || typeof alt !== 'object') return alt;
      const altResolved = resolveExercise(alt);
      const canonAlt = {
        ...alt,
        name: altResolved.name,
        muscle: altResolved.muscle,
        type: altResolved.type
      };
      if (altResolved.exerciseId) {
        canonAlt.exerciseId = altResolved.exerciseId;
      }
      return canonAlt;
    });
  }

  return canonical;
};

/**
 * Aplica una opción principal/alternativa a una tarjeta activa sin mezclar
 * el id temporal de UI con la identidad persistente del ejercicio.
 */
export const applySelectedExerciseOption = (exercise, selectedOption, altIndex = null) => {
  if (!exercise || typeof exercise !== 'object') return exercise;
  const selected = canonicalizeExerciseSnapshot(selectedOption);
  const next = {
    ...exercise,
    name: selected?.name || '',
    muscle: selected?.muscle || 'OTROS',
    type: selected?.type || 'FUERZA',
    selectedAltIndex: altIndex
  };
  if (selected?.exerciseId) next.exerciseId = selected.exerciseId;
  else delete next.exerciseId;
  return next;
};

/**
 * Filtra la lista de ejercicios personalizados del usuario para no mostrar
 * duplicados que ya existan o resuelvan al catálogo base.
 *
 * @param {Array} customExercises Lista de Firestore custom_exercises
 * @param {Array} [baseExercises] Lista opcional de base
 * @returns {Array} Lista deduplicada de custom_exercises
 */
export const deduplicateCustomExercises = (customExercises = [], baseExercises = null) => {
  if (!Array.isArray(customExercises)) return [];
  const baseKeySet = new Set();

  const bases = baseExercises || Object.values(EXERCISES).flat();
  bases.forEach(b => {
    baseKeySet.add(getExerciseGroupingKey(b));
    baseKeySet.add(normalizeExerciseString(b.name));
  });

  return customExercises.filter(custom => {
    if (!custom) return false;
    const groupingKey = getExerciseGroupingKey(custom);
    const norm = normalizeExerciseString(custom.name);

    if (baseKeySet.has(groupingKey) || baseKeySet.has(norm)) {
      return false;
    }
    return true;
  });
};
