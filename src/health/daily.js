/**
 * Resumen diario de salud a partir de lo que devuelve Health Connect (plugin @capgo/capacitor-health).
 * Funciones puras: no tocan el plugin ni Firestore, así se prueban sin móvil.
 *
 * Documento: health_daily/{uid}/days/{YYYY-MM-DD} (día en Europe/Madrid, ver toDateId).
 */
// Día de Madrid (como toda la app) de un instante.
const toDateId = (date) => new Date(date).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });

const round = (value, decimals = 0) => {
    const f = 10 ** decimals;
    return Math.round(value * f) / f;
};

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** Rango razonable por campo; lo que quede fuera se descarta (lecturas erróneas del reloj). */
const LIMITS = {
    steps: [0, 200000],
    distanceKm: [0, 500],
    activeKcal: [0, 20000],
    hrAvg: [20, 250],
    hrMin: [20, 250],
    hrMax: [20, 250],
    restingHr: [20, 200],
    hrv: [1, 500],
    spo2Avg: [50, 100],
    spo2Min: [50, 100],
    respRate: [3, 80],
    vo2max: [5, 100],
    sleepMinutes: [1, 1440],
};

const inRange = (key, v) => isNum(v) && v >= LIMITS[key][0] && v <= LIMITS[key][1];

/** Cubos diarios de queryAggregated → { [dateId]: valores por agregación }. */
export function bucketsByDay(samples = []) {
    const out = {};
    for (const s of samples) {
        if (!s?.startDate) continue;
        const id = toDateId(new Date(s.startDate));
        if (!id) continue;
        out[id] = { ...(s.values || {}), value: s.value };
    }
    return out;
}

/** Muestras sueltas (SpO2, VFC, frecuencia respiratoria, VO2 máx.) → media/mín./último por día. */
export function samplesByDay(samples = []) {
    const out = {};
    for (const s of samples) {
        if (!isNum(s?.value) || !s.startDate) continue;
        const id = toDateId(new Date(s.startDate));
        if (!id) continue;
        const day = out[id] || (out[id] = { sum: 0, count: 0, min: Infinity, last: null, lastAt: '' });
        day.sum += s.value;
        day.count += 1;
        day.min = Math.min(day.min, s.value);
        if (s.startDate >= day.lastAt) {
            day.last = s.value;
            day.lastAt = s.startDate;
        }
    }
    for (const day of Object.values(out)) day.avg = day.sum / day.count;
    return out;
}

const STAGE_KEYS = { deep: 'deep', rem: 'rem', light: 'light', awake: 'awake' };

/**
 * Sesiones de sueño → resumen por día. Cada noche cuenta para el día en que te despiertas.
 * Si hay varias sesiones ese día (siesta incluida), se suman; inicio y fin son los de la más larga.
 */
export function sleepByDay(samples = []) {
    const out = {};
    for (const s of samples) {
        if (!s?.startDate || !s?.endDate) continue;
        const start = new Date(s.startDate);
        const end = new Date(s.endDate);
        const total = (end - start) / 60000;
        if (!(total > 0)) continue;
        const id = toDateId(end);
        if (!id) continue;
        const day = out[id] || (out[id] = { inBed: 0, deep: 0, rem: 0, light: 0, awake: 0, staged: false, longest: 0, start: null, end: null });
        day.inBed += total;
        if (Array.isArray(s.stages) && s.stages.length) {
            day.staged = true;
            for (const st of s.stages) {
                const key = STAGE_KEYS[st.stage];
                if (key && isNum(st.durationMinutes)) day[key] += st.durationMinutes;
            }
        }
        if (total > day.longest) {
            day.longest = total;
            day.start = start.toISOString();
            day.end = end.toISOString();
        }
    }
    const result = {};
    for (const [id, d] of Object.entries(out)) {
        const asleep = d.staged ? d.deep + d.rem + d.light : d.inBed - d.awake;
        const sleep = { minutes: round(asleep), inBedMinutes: round(d.inBed), start: d.start, end: d.end };
        if (d.staged) Object.assign(sleep, { deep: round(d.deep), rem: round(d.rem), light: round(d.light), awake: round(d.awake) });
        if (inRange('sleepMinutes', sleep.minutes)) result[id] = sleep;
    }
    return result;
}

/** Último peso de cada día (kg, 1 decimal). */
export function weightByDay(samples = []) {
    const byDay = samplesByDay(samples);
    const out = {};
    for (const [id, d] of Object.entries(byDay)) {
        if (isNum(d.last) && d.last >= 20 && d.last <= 400) out[id] = round(d.last, 1);
    }
    return out;
}

/**
 * Junta todas las fuentes en un documento por día. Solo incluye los campos con dato,
 * para no pisar con vacíos lo que ya se guardó (se escribe con merge).
 */
export function buildDailyDocs({ steps, distance, calories, heartRate, restingHeartRate, spo2, hrv, respiratoryRate, vo2max, sleep } = {}) {
    const days = {};
    const day = (id) => days[id] || (days[id] = { date: id });

    for (const [id, b] of Object.entries(steps || {})) if (inRange('steps', b.sum ?? b.value)) day(id).steps = round(b.sum ?? b.value);
    for (const [id, b] of Object.entries(distance || {})) {
        const km = (b.sum ?? b.value) / 1000;
        if (inRange('distanceKm', km)) day(id).distanceKm = round(km, 2);
    }
    for (const [id, b] of Object.entries(calories || {})) if (inRange('activeKcal', b.sum ?? b.value)) day(id).activeKcal = round(b.sum ?? b.value);
    for (const [id, b] of Object.entries(heartRate || {})) {
        const hr = {};
        if (inRange('hrAvg', b.average)) hr.avg = round(b.average);
        if (inRange('hrMin', b.min)) hr.min = round(b.min);
        if (inRange('hrMax', b.max)) hr.max = round(b.max);
        if (Object.keys(hr).length) day(id).heartRate = hr;
    }
    for (const [id, b] of Object.entries(restingHeartRate || {})) {
        const v = b.average ?? b.value;
        if (inRange('restingHr', v)) day(id).restingHr = round(v);
    }
    for (const [id, d] of Object.entries(spo2 || {})) {
        const o = {};
        if (inRange('spo2Avg', d.avg)) o.avg = round(d.avg, 1);
        if (inRange('spo2Min', d.min)) o.min = round(d.min, 1);
        if (Object.keys(o).length) day(id).spo2 = o;
    }
    for (const [id, d] of Object.entries(hrv || {})) if (inRange('hrv', d.avg)) day(id).hrv = round(d.avg);
    for (const [id, d] of Object.entries(respiratoryRate || {})) if (inRange('respRate', d.avg)) day(id).respRate = round(d.avg, 1);
    for (const [id, d] of Object.entries(vo2max || {})) if (inRange('vo2max', d.last)) day(id).vo2max = round(d.last, 1);
    for (const [id, s] of Object.entries(sleep || {})) day(id).sleep = s;

    return Object.values(days)
        .filter((d) => Object.keys(d).length > 1)
        .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Desde cuándo pedir datos. La primera vez, `firstDays` hacia atrás; después, desde la última
 * sincronización menos un margen, porque el reloj sube datos con retraso (el sueño, sobre todo).
 */
export function syncWindow({ lastSyncMs, now = Date.now(), firstDays = 30, overlapDays = 3 }) {
    const dayMs = 24 * 60 * 60 * 1000;
    const start = isNum(lastSyncMs) && lastSyncMs < now
        ? Math.max(lastSyncMs - overlapDays * dayMs, now - firstDays * dayMs)
        : now - firstDays * dayMs;
    return { start: new Date(start), end: new Date(now) };
}

/** Parte un rango en tramos de `days` días para no pedir miles de muestras de golpe. */
export function chunkRange(start, end, days = 7) {
    const step = days * 24 * 60 * 60 * 1000;
    const out = [];
    for (let t = start.getTime(); t < end.getTime(); t += step) {
        out.push({ start: new Date(t), end: new Date(Math.min(t + step, end.getTime())) });
    }
    return out;
}

/* ─── Entrenos del reloj → cardio de Zenith ───────────────────────────── */

const WORKOUT_TYPE_MAP = {
    running: 'Correr', trackAndField: 'Correr', wheelchairRunPace: 'Correr',
    runningTreadmill: 'Cinta',
    cycling: 'Ciclismo', handCycling: 'Ciclismo',
    bikingStationary: 'Bici estática',
    rowing: 'Remo', rowingMachine: 'Remo',
    elliptical: 'Elíptica',
    walking: 'Caminar', hiking: 'Caminar', wheelchairWalkPace: 'Caminar',
};

/** Entrenos de fuerza: Zenith los registra serie a serie, así que no se ofrecen como cardio. */
const STRENGTH_TYPES = new Set([
    'strengthTraining', 'traditionalStrengthTraining', 'functionalStrengthTraining', 'weightlifting',
    'calisthenics', 'coreTraining', 'benchPress', 'deadlift', 'latPullDown', 'barbellShoulderPress',
]);

export const isStrengthWorkout = (w) => STRENGTH_TYPES.has(w?.workoutType);

export const cardioTypeFor = (workoutType) => WORKOUT_TYPE_MAP[workoutType] || 'Otro';

/** Id estable del entreno importado: el mismo entreno del reloj nunca se duplica. */
export function importedWorkoutId(w) {
    const raw = w?.platformId || `${w?.workoutType}-${w?.startDate}`;
    return `hc-${String(raw).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 90)}`;
}

const hhmm = (date) => new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hour12: false,
}).format(date);

/** Entreno de Health Connect (+ pulso medio y pasos del tramo, si los hay) → datos de cardio de Zenith. */
export function workoutToCardio(w, { avgHeartRate = null, steps = null } = {}) {
    const start = new Date(w.startDate);
    const end = new Date(w.endDate);
    const type = cardioTypeFor(w.workoutType);
    const duration = Math.max(1, Math.min(1440, Math.round((w.duration || (end - start) / 1000) / 60)));
    const km = isNum(w.totalDistance) ? round(w.totalDistance / 1000, 2) : null;
    const kcal = isNum(w.totalEnergyBurned) ? round(w.totalEnergyBurned) : null;
    return {
        name: `Cardio: ${type}`,
        sessionType: 'cardio',
        startTime: hhmm(start),
        endTime: hhmm(end),
        notes: w.sourceName ? `Importado de Health Connect (${w.sourceName})` : 'Importado de Health Connect',
        cardioStats: {
            type,
            duration,
            distance: km != null && km <= 500 ? km : null,
            calories: kcal != null && kcal <= 10000 ? kcal : null,
            heartRate: inRange('hrAvg', avgHeartRate) ? round(avgHeartRate) : null,
            steps: inRange('steps', steps) ? round(steps) : null,
        },
    };
}
