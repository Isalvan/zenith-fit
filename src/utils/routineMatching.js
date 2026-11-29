import { normalizeExerciseString } from './exerciseResolution';

/**
 * Origen de los entrenos: los nuevos guardan routineId; a los antiguos se les
 * deduce la rutina por coincidencia de ejercicios. Todo en memoria, nada se escribe.
 */

export const ROUTINE_MATCH_THRESHOLD = 0.7;

// Un ejercicio de la rutina cuenta como hecho si aparece por su nombre, el principal o una alternativa.
const routineExerciseNames = (exercise) => [
    exercise?.name,
    exercise?.mainName,
    ...(Array.isArray(exercise?.alternatives) ? exercise.alternatives.map((alt) => alt?.name) : [])
].map(normalizeExerciseString).filter(Boolean);

/**
 * Proporción de coincidencia (0..1) entre los ejercicios de un entreno y los de una rutina.
 * Se divide entre el mayor de los dos tamaños: ni sobran ni faltan muchos ejercicios.
 */
export function routineMatchScore(workout, routine) {
    const done = new Set((workout?.exercises || []).map((ex) => normalizeExerciseString(ex?.name)).filter(Boolean));
    const planned = (routine?.exercises || []).map(routineExerciseNames).filter((names) => names.length > 0);
    if (done.size === 0 || planned.length === 0) return 0;
    const matched = planned.filter((names) => names.some((name) => done.has(name))).length;
    return matched / Math.max(planned.length, done.size);
}

/**
 * Rutina de origen de un entreno: { routineId, routineName, inferred, score } o null.
 */
export function resolveWorkoutRoutine(workout, routines = []) {
    if (!workout) return null;
    const list = Array.isArray(routines) ? routines : [];
    if (workout.routineId) {
        const known = list.find((r) => r?.id === workout.routineId);
        return { routineId: workout.routineId, routineName: workout.routineName || known?.name || null, inferred: false, score: 1 };
    }
    if (workout.sessionType === 'cardio') return null;

    let best = null;
    list.forEach((routine) => {
        if (!routine?.id) return;
        const score = routineMatchScore(workout, routine);
        if (score >= ROUTINE_MATCH_THRESHOLD && (!best || score > best.score)) {
            best = { routineId: routine.id, routineName: routine.name || null, inferred: true, score };
        }
    });
    return best;
}
