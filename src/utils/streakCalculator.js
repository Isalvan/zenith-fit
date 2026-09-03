import { toDateId } from './dateUtils';

/**
 * Evaluates a single week (7 days from startOfWeek Monday to Sunday)
 * against a weekly target, workouts and active protections.
 *
 * @param {Date} startOfWeek Monday of the week
 * @param {Set<string>} trainingDates Set of YYYY-MM-DD training dates (non-cardio)
 * @param {Set<string>} protectedDates Set of YYYY-MM-DD active protected dates
 * @param {number} weeklyTarget User weekly target (e.g. 4)
 * @param {string} todayStr Reference today string (YYYY-MM-DD)
 */
export const evaluateWeek = (startOfWeek, trainingDates, protectedDates, weeklyTarget, todayStr) => {
    let trainingDaysCount = 0;
    let protectedDaysCount = 0;

    for (let offset = 0; offset < 7; offset++) {
        const day = new Date(startOfWeek);
        day.setDate(day.getDate() + offset);
        const dayId = toDateId(day);

        // Future dates do not alter streaks until they arrive
        if (dayId > todayStr) continue;

        if (trainingDates.has(dayId)) {
            // Training has absolute priority over protection on the same day
            trainingDaysCount++;
        } else if (protectedDates.has(dayId)) {
            protectedDaysCount++;
        }
    }

    const effectiveTarget = Math.max(0, weeklyTarget - protectedDaysCount);
    // If the entire required target was protected/justified with 0 training sessions,
    // this week acts as a neutral bridge: does not add days, but does NOT break the streak.
    const isBridgeWeek = effectiveTarget === 0 && trainingDaysCount === 0;
    const isCompleted = isBridgeWeek || trainingDaysCount >= effectiveTarget;

    return {
        trainingDaysCount,
        protectedDaysCount,
        effectiveTarget,
        isBridgeWeek,
        isCompleted
    };
};

/**
 * Calculates Zenith's single canonical currentStreak based on weekly targets,
 * actual workout sessions and justified protected days.
 *
 * @param {Object} params
 * @param {Array} params.workouts Array of workout objects { createdAt, sessionType, ... }
 * @param {Array} params.protections Array of streak protection objects { date, reason, ... }
 * @param {number} params.weeklyTarget Weekly target of sessions (default 4)
 * @param {Date} [params.referenceDate] Reference date for calculation (default new Date())
 * @returns {number} The currentStreak (accumulated training days in unbroken chain of valid weeks)
 */
export const calculateCanonicalStreak = ({
    workouts = [],
    protections = [],
    weeklyTarget = 4,
    referenceDate = new Date()
}) => {
    const today = new Date(referenceDate);
    today.setHours(0, 0, 0, 0);
    const todayStr = toDateId(today);
    const target = Math.max(1, weeklyTarget);

    // 1. Días únicos con entrenamiento completado (no cardio)
    const trainingDates = new Set(
        workouts
            .filter((w) => w.sessionType !== 'cardio' && w.createdAt)
            .map((w) => toDateId(w.createdAt))
    );

    // 2. Días protegidos activos (fecha <= hoy)
    // Si coincide con entrenamiento, entrenamiento tiene prioridad (completed > protected)
    const protectedDates = new Set(
        protections
            .filter((p) => p.date && p.date <= todayStr && !trainingDates.has(p.date))
            .map((p) => p.date)
    );

    const getMonday = (d) => {
        const date = new Date(d);
        const day = date.getDay();
        const diff = date.getDate() - day + (day === 0 ? -6 : 1);
        const monday = new Date(date.setDate(diff));
        monday.setHours(0, 0, 0, 0);
        return monday;
    };

    const currentMonday = getMonday(today);

    let currentDayOfWeek = today.getDay();
    if (currentDayOfWeek === 0) currentDayOfWeek = 7; // Monday = 1, Sunday = 7

    const trainedToday = trainingDates.has(todayStr);
    const protectedToday = protectedDates.has(todayStr);
    const remainingDaysToTrain = (8 - currentDayOfWeek) - (trainedToday || protectedToday ? 1 : 0);

    const currentWeekEval = evaluateWeek(currentMonday, trainingDates, protectedDates, target, todayStr);
    const needed = Math.max(0, currentWeekEval.effectiveTarget - currentWeekEval.trainingDaysCount);

    let currentStreak = 0;
    let currentWeekIsAlive = true;

    if (needed > remainingDaysToTrain) {
        currentWeekIsAlive = false;
        currentStreak = 0;
    } else {
        currentStreak = currentWeekEval.trainingDaysCount;
    }

    // Si la semana actual sigue viva, sumamos las sesiones de las semanas consecutivas pasadas completadas
    if (currentWeekIsAlive) {
        let i = 1;
        while (true) {
            const pastWeekMonday = new Date(currentMonday);
            pastWeekMonday.setDate(pastWeekMonday.getDate() - i * 7);

            const pastEval = evaluateWeek(pastWeekMonday, trainingDates, protectedDates, target, todayStr);

            if (pastEval.isCompleted) {
                // Las sesiones de entrenamiento suman; las semanas puente neutras aportan 0 pero continúan la cadena
                currentStreak += pastEval.trainingDaysCount;
                i++;
            } else {
                break;
            }
        }
    }

    return currentStreak;
};
