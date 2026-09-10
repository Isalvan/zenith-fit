/* eslint-disable no-control-regex */
/**
 * Security and Input Sanitization Utilities for ZenithFit
 * Prevents stored prompt injection, strips control characters, and enforces strict schema limits.
 */

// Non-printable ASCII control characters except \t, \n, \r, plus unicode control/zero-width chars
const CONTROL_CHARS_REGEX = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\u200B-\u200D\uFEFF]/g;
// ANSI escape sequences
const ANSI_ESCAPE_REGEX = /\x1B\[[0-9;]*[a-zA-Z]/g;

/**
 * Sanitizes a string input by coercing type, stripping control chars, and enforcing max length.
 * @param {any} val - The input value to sanitize.
 * @param {number} [maxLength=500] - Maximum allowed length.
 * @returns {string} Sanitized string.
 */
export function sanitizeString(val, maxLength = 500) {
  if (val === null || val === undefined) return '';
  let str = String(val);
  str = str.replace(ANSI_ESCAPE_REGEX, '');
  str = str.replace(CONTROL_CHARS_REGEX, '');
  if (maxLength && str.length > maxLength) {
    str = str.slice(0, maxLength);
  }
  return str;
}

/**
 * Wraps untrusted user content inside explicit XML delimiters for LLM/MCP markdown responses.
 * Escapes any embedded closing tags to prevent delimiter breakout.
 * @param {any} val - Untrusted text.
 * @param {string} [fallback=''] - Text if sanitized input is empty.
 * @returns {string} Wrapped string.
 */
export function wrapUntrustedData(val, fallback = '') {
  const clean = sanitizeString(val, 2000);
  if (!clean) return fallback ? `<user_data>${fallback}</user_data>` : '';
  const escaped = clean.replace(/<\/user_data>/gi, '&lt;/user_data&gt;');
  return `<user_data>${escaped}</user_data>`;
}

/**
 * Validates and sanitizes a single set object.
 */
export function validateAndSanitizeSet(s) {
  if (!s || typeof s !== 'object') return null;

  const setKind = s.setKind === 'dropset' ? 'dropset' : 'normal';
  const setType = ['W', 'R', 'F'].includes(s.setType) ? s.setType : 'R';

  let rawDrops = Array.isArray(s.drops) ? s.drops : [];
  if (rawDrops.length > 14) rawDrops = rawDrops.slice(0, 14);

  const drops = rawDrops.map(d => {
    if (!d || typeof d !== 'object') return null;
    return {
      ...(d.id ? { id: sanitizeString(d.id, 50) } : {}),
      weight: typeof d.weight === 'number' && !isNaN(d.weight) ? Math.max(0, Math.min(d.weight, 1000)) : (d.weight ? sanitizeString(d.weight, 20) : null),
      reps: typeof d.reps === 'number' && !isNaN(d.reps) ? Math.max(0, Math.min(d.reps, 1000)) : (d.reps ? sanitizeString(d.reps, 20) : ''),
      rpe: typeof d.rpe === 'number' && !isNaN(d.rpe) ? Math.max(0, Math.min(d.rpe, 10)) : (d.rpe !== undefined && d.rpe !== null ? sanitizeString(d.rpe, 20) : null),
      targetRpe: typeof d.targetRpe === 'number' && !isNaN(d.targetRpe) ? Math.max(0, Math.min(d.targetRpe, 10)) : (d.targetRpe !== undefined && d.targetRpe !== null ? sanitizeString(d.targetRpe, 20) : null)
    };
  }).filter(Boolean);

  return {
    ...(s.id ? { id: sanitizeString(s.id, 50) } : {}),
    setKind,
    setType,
    reps: typeof s.reps === 'number' && !isNaN(s.reps) ? Math.max(0, Math.min(s.reps, 1000)) : sanitizeString(s.reps, 20),
    weight: typeof s.weight === 'number' && !isNaN(s.weight) ? Math.max(0, Math.min(s.weight, 1000)) : (s.weight ? sanitizeString(s.weight, 20) : null),
    rpe: typeof s.rpe === 'number' && !isNaN(s.rpe) ? Math.max(0, Math.min(s.rpe, 10)) : (s.rpe !== undefined && s.rpe !== null ? sanitizeString(s.rpe, 20) : null),
    targetRpe: typeof s.targetRpe === 'number' && !isNaN(s.targetRpe) ? Math.max(0, Math.min(s.targetRpe, 10)) : (s.targetRpe !== undefined && s.targetRpe !== null ? sanitizeString(s.targetRpe, 20) : null),
    drops
  };
}

/**
 * Validates and sanitizes a single exercise snapshot object.
 */
export function validateAndSanitizeExercise(ex) {
  if (!ex || typeof ex !== 'object') return null;

  const name = sanitizeString(ex.name || ex.mainName, 100);
  if (!name) return null;

  const muscle = sanitizeString(ex.muscle || ex.mainMuscle, 50) || 'OTROS';
  const type = sanitizeString(ex.type || ex.mainType, 50) || 'FUERZA';
  const exerciseId = ex.exerciseId ? sanitizeString(ex.exerciseId, 100) : null;

  let rawAlts = Array.isArray(ex.alternatives) ? ex.alternatives : [];
  if (rawAlts.length > 10) rawAlts = rawAlts.slice(0, 10);

  const alternatives = rawAlts.map(alt => {
    if (!alt || typeof alt !== 'object') return null;
    const altName = sanitizeString(alt.name, 100);
    if (!altName) return null;
    return {
      ...(alt.exerciseId ? { exerciseId: sanitizeString(alt.exerciseId, 100) } : {}),
      name: altName,
      muscle: sanitizeString(alt.muscle, 50) || 'OTROS',
      type: sanitizeString(alt.type, 50) || 'FUERZA'
    };
  }).filter(Boolean);

  let rawSets = Array.isArray(ex.sets) ? ex.sets : [];
  if (rawSets.length > 30) rawSets = rawSets.slice(0, 30);

  const sets = rawSets.map(s => validateAndSanitizeSet(s)).filter(Boolean);

  return {
    ...(exerciseId ? { exerciseId } : {}),
    name,
    muscle,
    type,
    mainName: name,
    mainMuscle: muscle,
    mainType: type,
    ...(ex.mainExerciseId ? { mainExerciseId: sanitizeString(ex.mainExerciseId, 100) } : {}),
    alternatives,
    sets
  };
}

/**
 * Validates and sanitizes a single routine object.
 */
export function validateAndSanitizeRoutine(routine) {
  if (!routine || typeof routine !== 'object') {
    throw new Error("Formato de rutina inválido: debe ser un objeto.");
  }

  const name = sanitizeString(routine.name, 100);
  if (!name) {
    throw new Error("El nombre de la rutina es obligatorio y debe contener caracteres válidos.");
  }

  let rawExercises = Array.isArray(routine.exercises) ? routine.exercises : [];
  if (rawExercises.length > 50) {
    rawExercises = rawExercises.slice(0, 50);
  }

  const exercises = rawExercises.map(ex => validateAndSanitizeExercise(ex)).filter(Boolean);

  return {
    ...(routine.id ? { id: sanitizeString(routine.id, 100) } : {}),
    name,
    exercises
  };
}

/**
 * Validates and sanitizes a list/array of routines for JSON import.
 */
export function validateAndSanitizeRoutinesList(routines) {
  if (!Array.isArray(routines)) {
    throw new Error("El JSON debe ser una lista (array) de rutinas.");
  }

  if (routines.length === 0) {
    throw new Error("El JSON no contiene rutinas para importar.");
  }

  if (routines.length > 50) {
    routines = routines.slice(0, 50);
  }

  return routines.map(r => validateAndSanitizeRoutine(r));
}
