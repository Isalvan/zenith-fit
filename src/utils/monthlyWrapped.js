import { toZonedDateId, addDaysToDateId, startOfWeekMondayId, isValidDateId } from './dateUtils';
import { getWorkoutDate } from './workoutDate';
import { getExerciseVolume, getEligiblePREntries } from './setMetrics';
import { getExerciseGroupingKey, resolveExercise } from './exerciseResolution';
import { calculateCanonicalStreak, evaluateWeek } from './streakCalculator';
import { knownSessionMinutes, DEFAULT_SESSION_MINUTES } from './trainingLoad';

/* ─── Meses ─────────────────────────────────────────────────────────────── */

export const MONTH_NAMES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const WRAPPED_WINDOW_DAYS = 7;

const MONTH_ID = /^\d{4}-\d{2}$/;
export const isValidMonthId = (monthId) => typeof monthId === 'string' && MONTH_ID.test(monthId) && isValidDateId(`${monthId}-01`);

export const monthIdOf = (date) => {
    const id = toZonedDateId(date);
    return id ? id.slice(0, 7) : null;
};

export const shiftMonthId = (monthId, delta) => {
    const [year, month] = monthId.split('-').map(Number);
    const index = year * 12 + (month - 1) + delta;
    return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
};

export const monthBounds = (monthId) => {
    const first = `${monthId}-01`;
    return { first, last: addDaysToDateId(`${shiftMonthId(monthId, 1)}-01`, -1) };
};

export const monthName = (monthId) => MONTH_NAMES[Number(monthId.slice(5, 7)) - 1] || '';

export const monthLabel = (monthId) => {
    const name = monthName(monthId);
    return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${monthId.slice(0, 4)}`;
};

/** Del día 1 al 7 (Madrid) devuelve el mes anterior, que es el que toca resumir; si no, null. */
export function getWrappedMonthForToday(now = new Date()) {
    const todayId = toZonedDateId(now);
    if (!todayId || Number(todayId.slice(8, 10)) > WRAPPED_WINDOW_DAYS) return null;
    return shiftMonthId(todayId.slice(0, 7), -1);
}

/** Meses ya cerrados con al menos un entreno, del más reciente al más antiguo. */
export function listWrappedMonths(workouts = [], now = new Date()) {
    const current = monthIdOf(now);
    const months = new Set();
    (Array.isArray(workouts) ? workouts : []).forEach((w) => {
        const id = monthIdOf(getWorkoutDate(w));
        if (id && id < current) months.add(id);
    });
    return [...months].sort().reverse();
}

/* ─── Comparación divertida del tonelaje ─────────────────────────────────── */

export const TONNAGE_REFERENCES = [
    { kg: 150000, singular: 'ballena azul', plural: 'ballenas azules', icon: 'whale' },
    { kg: 41000, singular: 'Boeing 737', plural: 'Boeing 737', icon: 'plane' },
    { kg: 12000, singular: 'autobús', plural: 'autobuses', icon: 'bus' },
    { kg: 6000, singular: 'elefante', plural: 'elefantes', icon: 'paw' },
    { kg: 1500, singular: 'coche', plural: 'coches', icon: 'car' },
    { kg: 450, singular: 'oso polar', plural: 'osos polares', icon: 'paw' },
    { kg: 4, singular: 'gato', plural: 'gatos', icon: 'cat' }
];

/** «como levantar 3 coches»: la referencia más grande que quepa al menos dos veces. */
export function tonnageComparison(kg) {
    const total = Number(kg) || 0;
    if (total <= 0) return null;
    const ref = TONNAGE_REFERENCES.find((r) => Math.floor(total / r.kg) >= 2)
        || TONNAGE_REFERENCES.find((r) => total >= r.kg)
        || TONNAGE_REFERENCES[TONNAGE_REFERENCES.length - 1];
    const count = Math.max(1, Math.floor(total / ref.kg));
    const name = count === 1 ? ref.singular : ref.plural;
    const amount = count === 1 ? (ref.singular.startsWith('ballena') ? 'una' : 'un') : String(count);
    return { count, name, icon: ref.icon, text: `como levantar ${amount} ${name}` };
}

/* ─── Resumen de un mes ─────────────────────────────────────────────────── */

const dateIdOf = (workout) => toZonedDateId(getWorkoutDate(workout));
const isStrength = (w) => w?.sessionType !== 'cardio';
const workoutVolume = (w) => (w?.exercises || []).reduce((acc, ex) => acc + getExerciseVolume(ex), 0);
const workoutMinutes = (w) => knownSessionMinutes(w) ?? DEFAULT_SESSION_MINUTES;
const pctChange = (current, previous) => previous > 0 ? Math.round(((current - previous) / previous) * 100) : null;
const numeric = (value) => typeof value === 'number' && Number.isFinite(value) ? value : null;

function monthTotals(workouts, monthId) {
    const { first, last } = monthBounds(monthId);
    const inMonth = workouts.filter((w) => {
        const id = dateIdOf(w);
        return id && id >= first && id <= last;
    });
    const minutes = inMonth.reduce((acc, w) => acc + workoutMinutes(w), 0);
    return {
        workouts: inMonth,
        sessions: inMonth.length,
        strengthSessions: inMonth.filter(isStrength).length,
        cardioSessions: inMonth.filter((w) => !isStrength(w)).length,
        activeDays: new Set(inMonth.map(dateIdOf)).size,
        minutes,
        hours: Math.round((minutes / 60) * 10) / 10,
        tonnage: Math.round(inMonth.reduce((acc, w) => acc + workoutVolume(w), 0))
    };
}

// Ejercicio con más volumen del mes.
function starExercise(monthWorkouts) {
    const byKey = new Map();
    monthWorkouts.forEach((w) => (w.exercises || []).forEach((ex) => {
        if (!ex?.name && !ex?.exerciseId) return;
        const key = getExerciseGroupingKey(ex);
        const item = byKey.get(key) || { name: resolveExercise(ex).name || ex.name, volume: 0, sets: 0, sessions: new Set() };
        item.volume += getExerciseVolume(ex);
        item.sets += (ex.sets || []).filter((s) => s && s.setType !== 'W').length;
        item.sessions.add(w);
        byKey.set(key, item);
    }));
    const best = [...byKey.values()].sort((a, b) => b.volume - a.volume || b.sets - a.sets)[0];
    return best && best.volume > 0 ? { name: best.name, volume: Math.round(best.volume), sets: best.sets, sessions: best.sessions.size } : null;
}

// PRs del mes: peso máximo que supera el mejor anterior al mes (hace falta historial previo).
function monthPRs(workouts, monthId) {
    const { first, last } = monthBounds(monthId);
    const byKey = new Map();
    workouts.forEach((w) => {
        const dateId = dateIdOf(w);
        if (!dateId || dateId > last) return;
        (w.exercises || []).forEach((ex) => {
            if (!ex?.name && !ex?.exerciseId) return;
            const key = getExerciseGroupingKey(ex);
            const item = byKey.get(key) || { name: resolveExercise(ex).name || ex.name, before: 0, best: 0, reps: 0, dateId: null };
            (ex.sets || []).forEach((set) => getEligiblePREntries(set).forEach((entry) => {
                if (dateId < first) {
                    item.before = Math.max(item.before, entry.weight);
                } else if (entry.weight > item.best || (entry.weight === item.best && entry.reps > item.reps)) {
                    item.best = entry.weight;
                    item.reps = entry.reps;
                    item.dateId = dateId;
                }
            }));
            byKey.set(key, item);
        });
    });
    return [...byKey.values()]
        .filter((i) => i.before > 0 && i.best > i.before)
        .map((i) => ({ name: i.name, weight: i.best, reps: i.reps, previous: i.before, gain: Math.round((i.best - i.before) * 10) / 10, dateId: i.dateId }))
        .sort((a, b) => b.gain / b.previous - a.gain / a.previous);
}

/**
 * Datos de las diapositivas del Wrapped de un mes ('YYYY-MM').
 */
export function buildMonthlyWrapped({
    workouts = [],
    monthId,
    now = new Date(),
    protections = [],
    weeklyTarget = 4,
    penaltyStatus = null,
    penaltyDays = []
} = {}) {
    if (!isValidMonthId(monthId)) return null;
    const list = Array.isArray(workouts) ? workouts : [];
    const todayId = toZonedDateId(now);
    const { first, last } = monthBounds(monthId);
    const referenceId = todayId && todayId < last ? todayId : last;
    const totals = monthTotals(list, monthId);
    const previousId = shiftMonthId(monthId, -1);
    const previous = monthTotals(list, previousId);

    // Racha al cierre del mes y semanas limpias (cumplidas y sin multas) que caen en el mes.
    const target = Math.max(1, Number(weeklyTarget) || 4);
    const pastWorkouts = list.filter((w) => (dateIdOf(w) || '') <= referenceId);
    const streak = calculateCanonicalStreak({ workouts: pastWorkouts, protections, weeklyTarget: target, referenceDate: referenceId });
    const trainingDates = new Set(pastWorkouts.filter(isStrength).map(dateIdOf));
    const protectedDates = new Set((protections || []).map((p) => p?.date).filter((d) => d && !trainingDates.has(d)));
    const days = Array.isArray(penaltyDays) ? penaltyDays : [];
    const finedIds = new Set(days.filter((d) => d?.status === 'MULTADO').map((d) => d.date));
    const weeks = [];
    for (let monday = startOfWeekMondayId(first); monday <= last; monday = addDaysToDateId(monday, 7)) {
        const thursday = addDaysToDateId(monday, 3);
        const sunday = addDaysToDateId(monday, 6);
        if (thursday < first || thursday > last || sunday > referenceId) continue;
        const evaluation = evaluateWeek(monday, trainingDates, protectedDates, target, sunday);
        const fined = [0, 1, 2, 3, 4, 5, 6].some((i) => finedIds.has(addDaysToDateId(monday, i)));
        weeks.push({ mondayId: monday, clean: evaluation.isCompleted && !fined, sessions: evaluation.trainingDaysCount });
    }

    // Dinero del mes y acumulados del estado de multas.
    const monthDays = days.filter((d) => d?.date >= first && d?.date <= last);
    const lost = monthDays.filter((d) => d.status === 'MULTADO').reduce((acc, d) => acc + (numeric(d.amount) || 0), 0);
    const refunded = monthDays.reduce((acc, d) => acc + (numeric(d.refundedAmount) > 0 ? d.refundedAmount : 0), 0);

    return {
        monthId,
        monthName: monthName(monthId),
        label: monthLabel(monthId),
        nextMonthName: monthName(shiftMonthId(monthId, 1)),
        isEmpty: totals.sessions === 0,
        sessions: {
            total: totals.sessions,
            strength: totals.strengthSessions,
            cardio: totals.cardioSessions,
            activeDays: totals.activeDays,
            hours: totals.hours,
            minutes: totals.minutes
        },
        tonnage: { kg: totals.tonnage, tons: Math.round(totals.tonnage / 100) / 10, comparison: tonnageComparison(totals.tonnage) },
        star: starExercise(totals.workouts),
        prs: monthPRs(list, monthId),
        streak: { days: streak, weeks, cleanWeeks: weeks.filter((w) => w.clean).length, target },
        money: {
            configured: !!penaltyStatus,
            lost: Math.round(lost * 100) / 100,
            finedDays: monthDays.filter((d) => d.status === 'MULTADO').length,
            refunded: Math.round(refunded * 100) / 100,
            rewardsTotal: numeric(penaltyStatus?.rewardsTotal),
            protectedAmountYear: numeric(penaltyStatus?.protectedAmountYear)
        },
        comparison: {
            previousMonthName: monthName(previousId),
            hasPrevious: previous.sessions > 0,
            sessions: { current: totals.sessions, previous: previous.sessions, delta: pctChange(totals.sessions, previous.sessions) },
            hours: { current: totals.hours, previous: previous.hours, delta: pctChange(totals.hours, previous.hours) },
            tonnage: { current: totals.tonnage, previous: previous.tonnage, delta: pctChange(totals.tonnage, previous.tonnage) }
        }
    };
}
