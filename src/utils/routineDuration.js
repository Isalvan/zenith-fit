import { getRecommendedRest } from './restTimer';
import { resolveWorkoutRoutine } from './routineMatching';
import { getWorkoutDate } from './workoutDate';

export const WORK_SECONDS_PER_SET = 40;
export const DEFAULT_REST_SECONDS = 120;
export const MAX_SESSION_MINUTES = 240;
export const REAL_DURATION_SAMPLE = 5;

// Acepta un número o un objeto ({ seconds } / { value }) por si cambia la firma del descanso.
const restSeconds = (exercise, set, getRest, routine) => {
    try {
        const raw = getRest(exercise, set, { routineRest: routine?.rest });
        const value = raw && typeof raw === 'object' ? Number(raw.seconds ?? raw.value) : Number(raw);
        return Number.isFinite(value) && value >= 0 ? value : DEFAULT_REST_SECONDS;
    } catch {
        return DEFAULT_REST_SECONDS;
    }
};

/**
 * Duración estimada (min) de una rutina: Σ series × (40 s de trabajo + descanso recomendado).
 */
export function estimateRoutineMinutes(routine, getRest = getRecommendedRest) {
    let seconds = 0;
    (routine?.exercises || []).forEach((exercise) => {
        (Array.isArray(exercise?.sets) ? exercise.sets : []).forEach((set) => {
            seconds += WORK_SECONDS_PER_SET + restSeconds(exercise, set, getRest, routine);
        });
    });
    return seconds > 0 ? Math.round(seconds / 60) : null;
}

/** 'HH:mm' → minutos desde medianoche, o null. */
export function parseClock(value) {
    const match = typeof value === 'string' ? /^(\d{1,2}):(\d{2})$/.exec(value.trim()) : null;
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours > 23 || minutes > 59) return null;
    return hours * 60 + minutes;
}

/**
 * Minutos reales de una sesión (salida − entrada). Admite pasar la medianoche;
 * descarta valores nulos, incoherentes o de más de 4 h.
 */
export function sessionMinutes(workout) {
    const start = parseClock(workout?.startTime);
    const end = parseClock(workout?.endTime);
    if (start == null || end == null) return null;
    let diff = end - start;
    if (diff < 0) diff += 24 * 60;
    if (diff <= 0 || diff > MAX_SESSION_MINUTES) return null;
    return diff;
}

const average = (values) => values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null;

/**
 * Media real (min) de las últimas sesiones válidas de una rutina.
 * `origins` permite reutilizar la rutina ya resuelta de cada entreno.
 */
export function averageRoutineMinutes(workouts, routineId, routines = [], limit = REAL_DURATION_SAMPLE, origins = null) {
    if (!routineId) return null;
    const durations = (Array.isArray(workouts) ? workouts : [])
        .filter((w) => (origins ? origins.get(w) : resolveWorkoutRoutine(w, routines)?.routineId) === routineId)
        .map((w) => ({ date: getWorkoutDate(w), minutes: sessionMinutes(w) }))
        .filter((s) => s.minutes != null)
        .sort((a, b) => b.date - a.date)
        .slice(0, limit)
        .map((s) => s.minutes);
    return average(durations);
}

/** «≈ 55 min · media 62 min», o la parte disponible; null si no hay ninguna. */
export function formatRoutineDuration({ estimated = null, average: real = null } = {}) {
    const parts = [];
    if (estimated) parts.push(`≈ ${estimated} min`);
    if (real) parts.push(`media ${real} min`);
    return parts.length ? parts.join(' · ') : null;
}

/**
 * Duraciones de varias rutinas a la vez: Map(routineId → { estimated, average, label }).
 * Cada entreno se resuelve una sola vez.
 */
export function buildRoutineDurations(routines = [], workouts = []) {
    const list = Array.isArray(routines) ? routines : [];
    const origins = new Map();
    (Array.isArray(workouts) ? workouts : []).forEach((w) => {
        origins.set(w, resolveWorkoutRoutine(w, list)?.routineId || null);
    });
    const result = new Map();
    list.forEach((routine) => {
        if (!routine?.id) return;
        const estimated = estimateRoutineMinutes(routine);
        const real = averageRoutineMinutes(workouts, routine.id, list, REAL_DURATION_SAMPLE, origins);
        result.set(routine.id, { estimated, average: real, label: formatRoutineDuration({ estimated, average: real }) });
    });
    return result;
}
