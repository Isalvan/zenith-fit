import { toZonedDateId, startOfWeekMondayId, addDaysToDateId, madridDayOfWeek } from './dateUtils';
import { getAssignedRoutineIdForDate } from './routineUtils';
import { getWorkoutDate } from './workoutDate';
import { resolveWorkoutRoutine } from './routineMatching';

export const DAY_NAMES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/**
 * Rutinas programadas en días anteriores a hoy (semana en curso, lunes a domingo)
 * de las que no hay entreno en la semana. Ordenadas de la más antigua a la más reciente.
 * Si una rutina se programa dos veces, cada entreno cubre un día, empezando por el más antiguo.
 */
export function findPendingRoutines({ plan, workouts = [], routines = [], now = new Date() } = {}) {
    if (!plan) return [];
    const todayId = toZonedDateId(now);
    if (!todayId) return [];
    const mondayId = startOfWeekMondayId(todayId);
    const sundayId = addDaysToDateId(mondayId, 6);

    const doneByRoutine = new Map();
    (Array.isArray(workouts) ? workouts : []).forEach((workout) => {
        if (!workout || workout.sessionType === 'cardio') return;
        const dateId = toZonedDateId(getWorkoutDate(workout, null));
        if (!dateId || dateId < mondayId || dateId > sundayId) return;
        const origin = resolveWorkoutRoutine(workout, routines);
        if (origin?.routineId) doneByRoutine.set(origin.routineId, (doneByRoutine.get(origin.routineId) || 0) + 1);
    });

    const byId = new Map((Array.isArray(routines) ? routines : []).map((r) => [r.id, r]));
    const pending = [];
    for (let dateId = mondayId; dateId < todayId; dateId = addDaysToDateId(dateId, 1)) {
        const routineId = getAssignedRoutineIdForDate(plan, dateId);
        if (!routineId) continue;
        const done = doneByRoutine.get(routineId) || 0;
        if (done > 0) {
            doneByRoutine.set(routineId, done - 1);
            continue;
        }
        pending.push({
            dateId,
            routineId,
            dayName: DAY_NAMES[madridDayOfWeek(dateId)],
            routine: byId.get(routineId) || null
        });
    }
    return pending;
}
