import { getEligiblePREntries, calculate1RM } from './setMetrics';
import { getExerciseGroupingKey, normalizeExerciseString } from './exerciseResolution';
import { toZonedDateId, isValidDateId, daysBetweenDateIds } from './dateUtils';
import { getWorkoutDate } from './workoutDate';

/* ─── PRs por rango de repeticiones ─────────────────────────────────────── */

export const REP_RANGES = [
    { id: '1-3', label: '1-3 reps', min: 1, max: 3 },
    { id: '4-8', label: '4-8 reps', min: 4, max: 8 },
    { id: '9+', label: '9+ reps', min: 9, max: Infinity }
];

/** Entradas válidas para PR (sin calentamientos) de un ejercicio: { weight, reps, dateId }. */
export function collectExerciseEntries(workouts, groupingKey) {
    const entries = [];
    (Array.isArray(workouts) ? workouts : []).forEach((workout) => {
        const dateId = toZonedDateId(getWorkoutDate(workout));
        (workout?.exercises || []).forEach((exercise) => {
            if (!exercise?.name && !exercise?.exerciseId) return;
            if (getExerciseGroupingKey(exercise) !== groupingKey) return;
            (exercise.sets || []).forEach((set) => {
                getEligiblePREntries(set).forEach((entry) => entries.push({ weight: entry.weight, reps: entry.reps, dateId }));
            });
        });
    });
    return entries;
}

/**
 * Mejor peso por rango (1-3, 4-8, 9+). A igual peso gana más reps y, después, la fecha más antigua.
 */
export function getRepRangePRs(entries = []) {
    return REP_RANGES.map((range) => {
        let best = null;
        entries.forEach((entry) => {
            const weight = Number(entry?.weight) || 0;
            const reps = Number(entry?.reps) || 0;
            if (weight <= 0 || reps < range.min || reps > range.max) return;
            const better = !best
                || weight > best.weight
                || (weight === best.weight && reps > best.reps)
                || (weight === best.weight && reps === best.reps && (entry.dateId || '') < (best.dateId || ''));
            if (better) best = { weight, reps, dateId: entry.dateId || null };
        });
        return { ...range, best };
    });
}

/* ─── Fuerza relativa ───────────────────────────────────────────────────── */

// Coeficientes estándar DOTS (masculino).
const DOTS_MALE = [-0.000001093, 0.0007391293, -0.1918759221, 24.0900756, -307.75076];

/** Puntuación DOTS (masculina) de un levantamiento con un peso corporal dado. */
export function calculateDots(liftedKg, bodyweightKg) {
    const lifted = Number(liftedKg);
    const bodyweight = Number(bodyweightKg);
    if (!(lifted > 0) || !(bodyweight > 0)) return null;
    const x = Math.min(Math.max(bodyweight, 40), 210);
    const [a, b, c, d, e] = DOTS_MALE;
    const denominator = a * x ** 4 + b * x ** 3 + c * x ** 2 + d * x + e;
    return Math.round((lifted * 500 / denominator) * 10) / 10;
}

/** Pesaje más cercano a una fecha (a igual distancia, el anterior). */
export function findClosestBodyweight(entries = [], dateId) {
    if (!isValidDateId(dateId)) return null;
    let best = null;
    entries.forEach((entry) => {
        const id = entry?.date;
        const weight = Number(entry?.weight);
        if (!isValidDateId(id) || !(weight > 0)) return;
        const distance = Math.abs(daysBetweenDateIds(id, dateId));
        if (!best || distance < best.distance || (distance === best.distance && id < best.date)) {
            best = { date: id, weight, distance };
        }
    });
    return best;
}

export const BIG_LIFTS = [
    { id: 'squat', label: 'Sentadilla' },
    { id: 'bench', label: 'Press banca' },
    { id: 'deadlift', label: 'Peso muerto' }
];

const LIFT_RULES = {
    squat: { include: [/\bSENTADILLA\b/, /\bSQUAT\b/], exclude: /BULGAR|GOBLET|HACK|SISSY|ZANCADA|SPLIT|PISTOL|SMITH|MULTIPOWER|MAQUINA|MANCUERNA|BOX/ },
    bench: { include: [/\bPRESS (DE |EN )?BANCA\b/, /\bBENCH PRESS\b/], exclude: /INCLINAD|DECLINAD|INCLINE|DECLINE|MANCUERNA|MAQUINA|SMITH|MULTIPOWER|DUMBBELL/ },
    deadlift: { include: [/\bPESO MUERTO\b/, /\bDEADLIFT\b/], exclude: /RUMANO|ROMANIAN|RIGIDAS|STIFF|MANCUERNA|UNA PIERNA|UNILATERAL|DEFICIT/ }
};

/** Identifica sentadilla, press banca o peso muerto por el nombre (sin acentos ni mayúsculas). */
export function identifyBigLift(exerciseOrName) {
    const raw = typeof exerciseOrName === 'string' ? exerciseOrName : exerciseOrName?.name;
    const name = normalizeExerciseString(raw || '');
    if (!name) return null;
    const match = Object.entries(LIFT_RULES).find(([, rule]) => rule.include.some((re) => re.test(name)) && !rule.exclude.test(name));
    return match ? match[0] : null;
}

const formatShortDate = (dateId) => `${dateId.slice(8, 10)}/${dateId.slice(5, 7)}`;

/**
 * Serie temporal de fuerza relativa: por sesión, el mejor 1RM estimado de cada gran
 * levantamiento dividido por el pesaje más cercano, y su DOTS.
 * Devuelve { hasWeights, lifts: ['squat', …], points: [{ dateId, label, squat, squatDots, squat1RM, bodyweight, … }] }.
 */
export function buildRelativeStrengthSeries(workouts = [], weightEntries = []) {
    const validWeights = (Array.isArray(weightEntries) ? weightEntries : []).filter((e) => isValidDateId(e?.date) && Number(e?.weight) > 0);
    const byDate = new Map();
    (Array.isArray(workouts) ? workouts : []).forEach((workout) => {
        const dateId = toZonedDateId(getWorkoutDate(workout));
        if (!dateId) return;
        (workout?.exercises || []).forEach((exercise) => {
            const lift = identifyBigLift(exercise);
            if (!lift) return;
            let best = 0;
            (exercise.sets || []).forEach((set) => getEligiblePREntries(set).forEach((entry) => {
                best = Math.max(best, calculate1RM(entry.weight, entry.reps));
            }));
            if (best <= 0) return;
            const day = byDate.get(dateId) || {};
            day[lift] = Math.max(day[lift] || 0, best);
            byDate.set(dateId, day);
        });
    });

    const lifts = new Set();
    const points = [];
    if (validWeights.length) {
        [...byDate.keys()].sort().forEach((dateId) => {
            const bodyweight = findClosestBodyweight(validWeights, dateId);
            if (!bodyweight) return;
            const point = { dateId, label: formatShortDate(dateId), bodyweight: bodyweight.weight };
            Object.entries(byDate.get(dateId)).forEach(([lift, oneRM]) => {
                lifts.add(lift);
                point[`${lift}1RM`] = oneRM;
                point[lift] = Math.round((oneRM / bodyweight.weight) * 100) / 100;
                point[`${lift}Dots`] = calculateDots(oneRM, bodyweight.weight);
            });
            points.push(point);
        });
    }
    return {
        hasWeights: validWeights.length > 0,
        hasLifts: byDate.size > 0,
        lifts: BIG_LIFTS.map((l) => l.id).filter((id) => lifts.has(id)),
        points
    };
}
