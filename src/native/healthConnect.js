/**
 * Health Connect (solo en la app Android). Lee del móvil lo que guardan el reloj y otras apps
 * y lo deja en Firestore como un resumen por día: health_daily/{uid}/days/{YYYY-MM-DD}.
 *
 * Health Connect no tiene API web: estos datos solo se pueden leer desde una app instalada.
 */
import {
    collection, doc, getDoc, getDocs, query, setDoc, Timestamp, where, writeBatch, serverTimestamp,
} from 'firebase/firestore';
import { db } from '../firebase';
import { isNativeApp } from './platform';
import {
    bucketsByDay, samplesByDay, sleepByDay, weightByDay, buildDailyDocs,
    syncWindow, chunkRange, importedWorkoutId, workoutToCardio, isStrengthWorkout,
} from '../utils/healthDaily';
import { buildWorkoutVitals, workoutsToMatch } from '../utils/workoutVitals';
import { toDateId } from '../utils/dateUtils';
import { saveNewWorkout } from '../utils/workoutPersistence';

export const HEALTH_DAILY = 'health_daily';
export const WORKOUT_VITALS = 'workout_vitals';
/** Hasta dónde se buscan constantes de entrenos antiguos en una sincronización completa. */
const VITALS_MAX_DAYS = 60;

export const READ_TYPES = [
    'steps', 'distance', 'calories', 'heartRate', 'restingHeartRate', 'oxygenSaturation',
    'heartRateVariability', 'respiratoryRate', 'vo2Max', 'sleep', 'weight', 'workouts',
];

const lastSyncKey = (uid) => `zenith_health_last_sync_${uid}`;
const historyKey = 'zenith_health_history';
const SAMPLE_LIMIT = 10000;

const plugin = async () => (await import('@capgo/capacitor-health')).Health;

/** 'unsupported' (web o sin Health Connect) · 'needs-permission' · 'ready'. */
export async function healthStatus() {
    if (!isNativeApp()) return { state: 'unsupported', reason: 'web' };
    const Health = await plugin();
    const availability = await Health.isAvailable().catch((e) => ({ available: false, reason: e?.message }));
    if (!availability.available) return { state: 'unsupported', reason: availability.reason || 'Health Connect no está disponible' };
    const auth = await Health.checkAuthorization({ read: READ_TYPES }).catch(() => null);
    const granted = auth?.readAuthorized || [];
    return { state: granted.length ? 'ready' : 'needs-permission', granted };
}

/** Abre la hoja de permisos de Health Connect (incluido el historial de más de 30 días). */
export async function requestHealthAccess() {
    const Health = await plugin();
    const result = await Health.requestAuthorization({ read: READ_TYPES, requestHistoryAccess: true });
    localStorage.setItem(historyKey, result.historyAccessAuthorized ? '1' : '0');
    return result;
}

export async function openHealthConnectSettings() {
    const Health = await plugin();
    await Health.openHealthConnectSettings();
}

export const lastHealthSync = (uid) => {
    const v = Number(localStorage.getItem(lastSyncKey(uid)));
    return Number.isFinite(v) && v > 0 ? v : null;
};

/** Medianoche local del día de `date`: los cubos diarios tienen que empezar ahí. */
const startOfDay = (date) => {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return d;
};

const iso = (d) => d.toISOString();

/** Pide un tipo y, si falla (permiso denegado, tipo no soportado), sigue con el resto. */
const safe = (promise) => promise.catch(() => null);

async function readRange(Health, start, end) {
    const range = { startDate: iso(start), endDate: iso(end) };
    const agg = (dataType, aggregation) => safe(Health.queryAggregated({ ...range, dataType, bucket: 'day', aggregation }));
    const samples = (dataType) => safe(Health.readSamples({ ...range, dataType, limit: SAMPLE_LIMIT, ascending: true }));

    const [steps, distance, calories, heartRate, restingHeartRate, spo2, hrv, resp, vo2, sleep, weight] = await Promise.all([
        agg('steps', 'sum'),
        agg('distance', 'sum'),
        agg('calories', 'sum'),
        agg('heartRate', ['average', 'min', 'max']),
        agg('restingHeartRate', 'average'),
        samples('oxygenSaturation'),
        samples('heartRateVariability'),
        samples('respiratoryRate'),
        samples('vo2Max'),
        samples('sleep'),
        samples('weight'),
    ]);

    return {
        docs: buildDailyDocs({
            steps: bucketsByDay(steps?.samples),
            distance: bucketsByDay(distance?.samples),
            calories: bucketsByDay(calories?.samples),
            heartRate: bucketsByDay(heartRate?.samples),
            restingHeartRate: bucketsByDay(restingHeartRate?.samples),
            spo2: samplesByDay(spo2?.samples),
            hrv: samplesByDay(hrv?.samples),
            respiratoryRate: samplesByDay(resp?.samples),
            vo2max: samplesByDay(vo2?.samples),
            sleep: sleepByDay(sleep?.samples),
        }),
        weights: weightByDay(weight?.samples),
    };
}

/** Un pesaje del reloj o la báscula solo se apunta si ese día no hay ya uno en Zenith. */
async function importWeights(uid, weights) {
    let added = 0;
    for (const [date, weight] of Object.entries(weights)) {
        const ref = doc(db, 'weight_logs', uid, 'entries', date);
        const existing = await getDoc(ref).catch(() => null);
        if (!existing || existing.exists()) continue;
        await setDoc(ref, { date, weight, note: 'Health Connect', time: '', createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        added += 1;
    }
    return added;
}

let running = null;

/**
 * Sincroniza Health Connect → Firestore. Se puede llamar a menudo: si ya hay una en marcha,
 * devuelve esa. Repite siempre los últimos días porque el reloj sube datos con retraso.
 */
export function syncHealth(uid, { force = false } = {}) {
    if (running) return running;
    running = (async () => {
        const status = await healthStatus();
        if (status.state !== 'ready') return { ...status, days: 0, weights: 0 };
        const Health = await plugin();
        const firstDays = localStorage.getItem(historyKey) === '1' ? 365 : 30;
        const lastSyncMs = force ? null : lastHealthSync(uid);
        const { start, end } = syncWindow({ lastSyncMs, firstDays });

        const allDocs = new Map();
        const allWeights = {};
        for (const part of chunkRange(startOfDay(start), end, 7)) {
            const { docs, weights } = await readRange(Health, part.start, part.end);
            for (const d of docs) allDocs.set(d.date, { ...(allDocs.get(d.date) || {}), ...d });
            Object.assign(allWeights, weights);
        }

        const docs = [...allDocs.values()];
        for (let i = 0; i < docs.length; i += 400) {
            const batch = writeBatch(db);
            for (const d of docs.slice(i, i + 400)) {
                batch.set(doc(db, HEALTH_DAILY, uid, 'days', d.date), { ...d, source: 'health_connect', syncedAt: serverTimestamp() }, { merge: true });
            }
            await batch.commit();
        }
        const weights = await importWeights(uid, allWeights);
        const vitals = await syncWorkoutVitals(Health, uid, { from: start, to: end }).catch((error) => {
            console.error('Constantes de entrenos:', error);
            return 0;
        });
        localStorage.setItem(lastSyncKey(uid), String(end.getTime()));
        return { state: 'ready', days: docs.length, weights, vitals };
    })().finally(() => { running = null; });
    return running;
}

/* ─── Constantes de cada entreno ─────────────────────────────────────── */

/** Pulso y SpO2 de una ventana de tiempo. */
async function readVitalSamples(Health, window) {
    const range = { startDate: iso(window.start), endDate: iso(window.end), limit: SAMPLE_LIMIT, ascending: true };
    const [hr, spo2] = await Promise.all([
        safe(Health.readSamples({ ...range, dataType: 'heartRate' })),
        safe(Health.readSamples({ ...range, dataType: 'oxygenSaturation' })),
    ]);
    return { heartRate: hr?.samples || [], spo2: spo2?.samples || [] };
}

/**
 * Cruza los entrenos de Zenith del rango con el pulso y el oxígeno del reloj y guarda
 * workout_vitals/{uid}/workouts/{id}. Repite los últimos días (el reloj sube datos tarde):
 * cada vez se reescribe el documento entero con lo que haya.
 */
export async function syncWorkoutVitals(Health, uid, { from, to = new Date() }) {
    const since = new Date(Math.max(from.getTime(), to.getTime() - VITALS_MAX_DAYS * 86400000));
    // Un día de margen: `date` es el inicio del entreno y la ventana se mira por su final.
    const snap = await getDocs(query(collection(db, 'workouts'),
        where('userId', '==', uid), where('date', '>=', Timestamp.fromDate(new Date(since.getTime() - 86400000)))));
    const workouts = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    let saved = 0;
    for (const { workout, window } of workoutsToMatch(workouts, { from: since, to })) {
        const vitals = buildWorkoutVitals(workout, await readVitalSamples(Health, window), window);
        if (!vitals) continue;
        await setDoc(doc(db, WORKOUT_VITALS, uid, 'workouts', workout.id), { ...vitals, source: 'health_connect', syncedAt: serverTimestamp() });
        saved += 1;
    }
    return saved;
}

/* ─── Entrenos del reloj ──────────────────────────────────────────────── */

/** Entrenos de cardio de los últimos `days` días que aún no están en Zenith. */
export async function listWatchWorkouts(uid, { days = 14 } = {}) {
    const Health = await plugin();
    const end = new Date();
    const start = new Date(end.getTime() - days * 86400000);
    const { workouts = [] } = await Health.queryWorkouts({ startDate: iso(start), endDate: iso(end), limit: 200, ascending: false });
    const pending = [];
    for (const w of workouts) {
        if (isStrengthWorkout(w)) continue;
        const id = importedWorkoutId(w);
        const existing = await getDoc(doc(db, 'workouts', id)).catch(() => null);
        if (existing?.exists()) continue;
        pending.push({ ...w, id, date: toDateId(new Date(w.startDate)) });
    }
    return pending;
}

const average = (samples) => {
    const values = (samples || []).map((s) => s.value).filter((v) => Number.isFinite(v));
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
};

/** Añade un entreno del reloj como sesión de cardio, con su pulso medio y pasos. */
export async function importWatchWorkout(uid, workout) {
    const Health = await plugin();
    const range = { startDate: workout.startDate, endDate: workout.endDate };
    const [hr, steps] = await Promise.all([
        safe(Health.readSamples({ ...range, dataType: 'heartRate', limit: SAMPLE_LIMIT })),
        safe(Health.readSamples({ ...range, dataType: 'steps', limit: SAMPLE_LIMIT })),
    ]);
    const stepTotal = (steps?.samples || []).reduce((sum, s) => sum + (Number.isFinite(s.value) ? s.value : 0), 0);
    const data = { userId: uid, ...workoutToCardio(workout, { avgHeartRate: average(hr?.samples), steps: stepTotal || null }) };
    return saveNewWorkout({ id: workout.id || importedWorkoutId(workout), userId: uid, kind: 'cardio', data, sessionDate: new Date(workout.startDate) });
}
