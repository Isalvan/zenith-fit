/**
 * Constantes de un entreno (pulso y oxígeno) a partir de las muestras de Health Connect.
 * Funciones puras: no tocan el plugin ni Firestore, así se prueban sin móvil.
 *
 * Documento: workout_vitals/{uid}/workouts/{workoutId}.
 */
import { addDaysToDateId, startOfZonedDate, toDateId } from './dateUtils';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const round = (v, d = 0) => Math.round(v * 10 ** d) / 10 ** d;

/** Un entreno de más de esto no se cruza con el reloj (hora mal puesta). */
export const MAX_WORKOUT_MINUTES = 6 * 60;
/** Puntos de la serie: uno por minuto, como mucho las 6 h de arriba. */
export const MAX_SERIES_POINTS = MAX_WORKOUT_MINUTES;

const HR_RANGE = [25, 250];
const SPO2_RANGE = [50, 100];
const inRange = ([min, max], v) => isNum(v) && v >= min && v <= max;

const TIME_PATTERN = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/;

/** 'HH:mm' o 'HH:mm:ss' de un día de Madrid → instante. */
export function madridInstant(dateId, time) {
    const m = typeof time === 'string' ? TIME_PATTERN.exec(time.trim()) : null;
    if (!m || !dateId) return null;
    const [h, min, s] = [Number(m[1]), Number(m[2]), Number(m[3] || 0)];
    if (h > 23 || min > 59 || s > 59) return null;
    const base = startOfZonedDate(dateId);
    // Sumar horas a la medianoche local falla solo en la madrugada del cambio de hora, sin entrenos.
    return new Date(base.getTime() + ((h * 60 + min) * 60 + s) * 1000);
}

const workoutDateId = (workout) => {
    try {
        return toDateId(workout?.date ?? workout?.createdAt);
    } catch {
        return null;
    }
};

/** Horas de las series ('HH:mm:ss'), en orden, por ejercicio. */
const setTimes = (exercise) => (exercise?.sets || [])
    .map((s) => (typeof s?.timestamp === 'string' ? s.timestamp : null))
    .filter((t) => t && TIME_PATTERN.test(t));

/**
 * Pone un instante del entreno en su día: si es anterior al inicio, el entreno cruzó la medianoche.
 */
const after = (dateId, time, start) => {
    const t = madridInstant(dateId, time);
    if (!t || !start) return t;
    return t < start ? madridInstant(addDaysToDateId(dateId, 1), time) : t;
};

/**
 * Ventana del entreno: inicio y fin con sus horas, o con la primera y la última serie si faltan.
 * Devuelve null si no hay forma de saber cuándo fue o si dura algo absurdo.
 */
export function workoutWindow(workout) {
    const dateId = workoutDateId(workout);
    if (!dateId) return null;
    const allSetTimes = (workout.exercises || []).flatMap(setTimes);

    const start = madridInstant(dateId, workout.startTime) || madridInstant(dateId, allSetTimes[0]);
    if (!start) return null;
    const lastSet = allSetTimes.length ? allSetTimes[allSetTimes.length - 1] : null;
    let end = after(dateId, workout.endTime, start) || after(dateId, lastSet, start);
    if (!end && isNum(workout.cardioStats?.duration)) end = new Date(start.getTime() + workout.cardioStats.duration * 60000);
    if (!end) return null;

    const minutes = (end - start) / 60000;
    if (!(minutes >= 1) || minutes > MAX_WORKOUT_MINUTES) return null;
    return { dateId, start, end };
}

const sampleTime = (s) => new Date(s?.startDate || s?.timestamp || s?.date).getTime();

/** Muestras válidas dentro de [start, end], ordenadas por hora. */
function within(samples, start, end, range) {
    const a = start.getTime();
    const b = end.getTime();
    return (samples || [])
        .map((s) => ({ t: sampleTime(s), v: s?.value }))
        .filter((s) => isNum(s.t) && s.t >= a && s.t <= b && inRange(range, s.v))
        .sort((x, y) => x.t - y.t);
}

const stats = (points, decimals) => {
    if (!points.length) return null;
    const values = points.map((p) => p.v);
    return {
        avg: round(values.reduce((x, y) => x + y, 0) / values.length, decimals),
        min: round(Math.min(...values), decimals),
        max: round(Math.max(...values), decimals),
    };
};

/** Media por minuto desde el inicio: [{ m, v }], con `m` el minuto del entreno. */
function perMinute(points, start, decimals) {
    const buckets = new Map();
    for (const p of points) {
        const m = Math.floor((p.t - start.getTime()) / 60000);
        const b = buckets.get(m) || { sum: 0, n: 0 };
        b.sum += p.v;
        b.n += 1;
        buckets.set(m, b);
    }
    return [...buckets.entries()]
        .sort((a, b) => a[0] - b[0])
        .slice(0, MAX_SERIES_POINTS)
        .map(([m, b]) => ({ m, v: round(b.sum / b.n, decimals) }));
}

/**
 * Pulso de cada ejercicio de fuerza: desde que acabó el anterior (o el inicio) hasta su última serie.
 * Así entra el descanso previo y el esfuerzo de sus series.
 */
function perExercise(workout, window, hrPoints) {
    if (!hrPoints.length) return [];
    const out = [];
    let from = window.start;
    (workout.exercises || []).forEach((ex, index) => {
        const times = setTimes(ex);
        if (!times.length) return;
        const to = after(window.dateId, times[times.length - 1], window.start);
        if (!to || to <= from) return;
        const s = stats(hrPoints.filter((p) => p.t >= from.getTime() && p.t <= to.getTime()), 0);
        if (s) out.push({ index, name: String(ex.name || '').slice(0, 200), avg: s.avg, max: s.max });
        from = to;
    });
    return out.slice(0, 50);
}

/**
 * Resumen de constantes del entreno. Solo incluye lo que tiene dato; null si el reloj no midió nada.
 */
export function buildWorkoutVitals(workout, { heartRate = [], spo2 = [] } = {}, window = workoutWindow(workout)) {
    if (!window) return null;
    const hr = within(heartRate, window.start, window.end, HR_RANGE);
    const ox = within(spo2, window.start, window.end, SPO2_RANGE);
    if (!hr.length && !ox.length) return null;

    const doc = {
        workoutId: String(workout.id),
        date: window.dateId,
        start: window.start.toISOString(),
        end: window.end.toISOString(),
    };
    if (hr.length) {
        doc.heartRate = { ...stats(hr, 0), series: perMinute(hr, window.start, 0) };
        const exercises = perExercise(workout, window, hr);
        if (exercises.length) doc.exercises = exercises;
    }
    if (ox.length) doc.spo2 = { ...stats(ox, 1), series: perMinute(ox, window.start, 1) };
    return doc;
}

/** Entrenos a los que buscar constantes: con ventana conocida, ya terminados y que se cruzan con [from, to]. */
export function workoutsToMatch(workouts, { from, to = new Date() }) {
    return (workouts || [])
        .map((w) => ({ workout: w, window: workoutWindow(w) }))
        .filter(({ window }) => window && window.end <= to && window.end >= from);
}
