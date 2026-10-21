import { toZonedDateId, startOfWeekMondayId, addDaysToDateId } from './dateUtils';
import { getWorkoutDate } from './workoutDate';
import { sessionMinutes, MAX_SESSION_MINUTES } from './routineDuration';

export const DEFAULT_SESSION_RPE = 7;
export const DEFAULT_SESSION_MINUTES = 60;
export const LOAD_HIGH_RATIO = 1.5;
export const LOAD_LOW_RATIO = 0.8;

/** RPE medio de las series efectivas (sin calentamientos); null si no hay ninguno. */
export function sessionRpe(workout) {
    const values = [];
    (workout?.exercises || []).forEach((exercise) => {
        (exercise?.sets || []).forEach((set) => {
            if (!set || set.setType === 'W') return;
            if (set.rpe === '' || set.rpe == null) return;
            const rpe = Number(set.rpe);
            if (Number.isFinite(rpe) && rpe > 0 && rpe <= 10) values.push(rpe);
        });
    });
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

/** Duración en minutos: entrada/salida, o la del cardio; null si no se conoce. */
export function knownSessionMinutes(workout) {
    const real = sessionMinutes(workout);
    if (real != null) return real;
    const cardio = Number(workout?.cardioStats?.duration);
    return Number.isFinite(cardio) && cardio > 0 && cardio <= MAX_SESSION_MINUTES ? cardio : null;
}

/** Carga de una sesión: minutos × RPE medio (60 min y RPE 7 si faltan). */
export function sessionLoad(workout) {
    const minutes = knownSessionMinutes(workout) ?? DEFAULT_SESSION_MINUTES;
    const rpe = sessionRpe(workout) ?? DEFAULT_SESSION_RPE;
    return minutes * rpe;
}

/** Carga total de la semana que empieza en `mondayId` (calendario de Madrid). */
export function weeklyLoad(workouts, mondayId) {
    const sundayId = addDaysToDateId(mondayId, 6);
    return (Array.isArray(workouts) ? workouts : []).reduce((total, workout) => {
        const dateId = toZonedDateId(getWorkoutDate(workout));
        return dateId && dateId >= mondayId && dateId <= sundayId ? total + sessionLoad(workout) : total;
    }, 0);
}

/**
 * Compara la carga de la semana en curso con la media de las 4 anteriores.
 * state: 'high' (> 1,5×), 'low' (< 0,8×), 'ok', o null si no hay referencia.
 */
export function getLoadTrend(workouts, now = new Date()) {
    const mondayId = startOfWeekMondayId(now);
    const current = weeklyLoad(workouts, mondayId);
    const previous = [1, 2, 3, 4].map((i) => weeklyLoad(workouts, addDaysToDateId(mondayId, -7 * i)));
    const baseline = previous.reduce((a, b) => a + b, 0) / previous.length;
    if (baseline <= 0) return { current, baseline: 0, ratio: null, state: null, label: null };
    const ratio = current / baseline;
    const state = ratio > LOAD_HIGH_RATIO ? 'high' : ratio < LOAD_LOW_RATIO ? 'low' : 'ok';
    const label = state === 'high' ? 'Carga alta' : state === 'low' ? 'Bajando el ritmo' : 'En rango';
    return { current, baseline, ratio, state, label };
}
