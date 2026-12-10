/**
 * Salud diaria de Health Connect (health_daily/{uid}/days/{fecha} ↔ /zenith/health/days).
 * La forma de la interfaz es la de Firestore (camelCase, ver src/utils/healthDaily.js).
 */
import { collection, doc, getDoc, limit, onSnapshot, orderBy, query, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase';
import { isApiMode } from '../source';
import { api, getAllPages } from '../api/client';
import { invalidate, subscribeResource } from '../api/live';

export const HEALTH_DAILY = 'health_daily';
const BATCH = 400;

const compact = (obj) => {
    const out = Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== null && v !== undefined));
    return Object.keys(out).length ? out : undefined;
};

/** API → interfaz. Los bloques sin ningún dato desaparecen, como en Firestore. */
export function healthFromApi(d) {
    const day = {
        id: d.date,
        date: d.date,
        steps: d.steps ?? undefined,
        distanceKm: d.distance_km ?? undefined,
        activeKcal: d.active_kcal ?? undefined,
        heartRate: compact(d.heart_rate || {}),
        restingHr: d.resting_heart_rate ?? undefined,
        hrv: d.hrv_ms ?? undefined,
        spo2: compact(d.spo2 || {}),
        respRate: d.respiratory_rate ?? undefined,
        vo2max: d.vo2max ?? undefined,
        sleep: d.sleep?.minutes != null ? compact({
            minutes: d.sleep.minutes, inBedMinutes: d.sleep.in_bed_minutes,
            deep: d.sleep.deep_minutes, rem: d.sleep.rem_minutes, light: d.sleep.light_minutes, awake: d.sleep.awake_minutes,
            start: d.sleep.start, end: d.sleep.end,
        }) : undefined,
        source: d.source,
    };
    return Object.fromEntries(Object.entries(day).filter(([, v]) => v !== undefined));
}

/** Interfaz → API. Solo se envían los campos con dato: el backend conserva el resto (merge). */
export function healthToApi(day) {
    const out = { date: day.date };
    const put = (key, value) => { if (value !== undefined && value !== null) out[key] = value; };
    put('steps', day.steps);
    put('distance_km', day.distanceKm);
    put('active_kcal', day.activeKcal);
    if (day.heartRate) out.heart_rate = compact({ avg: day.heartRate.avg, min: day.heartRate.min, max: day.heartRate.max });
    put('resting_heart_rate', day.restingHr);
    put('hrv_ms', day.hrv);
    if (day.spo2) out.spo2 = compact({ avg: day.spo2.avg, min: day.spo2.min });
    put('respiratory_rate', day.respRate);
    put('vo2max', day.vo2max);
    if (day.sleep) {
        out.sleep = compact({
            minutes: day.sleep.minutes, in_bed_minutes: day.sleep.inBedMinutes,
            deep_minutes: day.sleep.deep, rem_minutes: day.sleep.rem, light_minutes: day.sleep.light, awake_minutes: day.sleep.awake,
            start: day.sleep.start, end: day.sleep.end,
        });
    }
    return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
}

const sortAsc = (list) => list.sort((a, b) => a.date.localeCompare(b.date));

/** onData recibe los últimos `days` días en orden ascendente. */
export function subscribeHealthDays(uid, days, onData, onError) {
    if (isApiMode()) {
        return subscribeResource('health', async () => {
            const res = await api.get('/zenith/health/days', { per_page: Math.min(days, 400) });
            return sortAsc((res?.data || []).map(healthFromApi));
        }, onData, onError, { cacheKey: `health:${days}` });
    }
    const q = query(collection(db, HEALTH_DAILY, uid, 'days'), orderBy('date', 'desc'), limit(days));
    return onSnapshot(q, (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() })).reverse()), onError);
}

/** Guarda días del resumen (fusionando con lo que ya hubiera). */
export async function saveHealthDays(uid, days) {
    for (let i = 0; i < days.length; i += BATCH) {
        const chunk = days.slice(i, i + BATCH);
        if (isApiMode()) {
            await api.put('/zenith/health/days', { days: chunk.map(healthToApi) });
            continue;
        }
        const batch = writeBatch(db);
        for (const d of chunk) {
            batch.set(doc(db, HEALTH_DAILY, uid, 'days', d.date), { ...d, source: 'health_connect', syncedAt: serverTimestamp() }, { merge: true });
        }
        await batch.commit();
    }
    if (isApiMode()) invalidate('health');
}

/** Ids (`hc-…`) de los entrenos del reloj que ya están en Zenith. */
export async function importedWorkoutIds(ids) {
    if (!ids.length) return new Set();
    if (isApiMode()) {
        // En la API el id del reloj viaja como client_id del entreno.
        const list = await getAllPages('/zenith/workouts', {}, { perPage: 100 });
        const known = new Set(list.map((w) => w.client_id).filter(Boolean));
        return new Set(ids.filter((id) => known.has(id)));
    }
    const found = await Promise.all(ids.map((id) => getDoc(doc(db, 'workouts', id)).then((s) => (s.exists() ? id : null)).catch(() => null)));
    return new Set(found.filter(Boolean));
}
