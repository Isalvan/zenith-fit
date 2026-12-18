/**
 * Health Connect (solo en la app Android). Lee del móvil lo que guardan el reloj y otras apps
 * y lo guarda como un resumen por día en aether-backend (/zenith/health/days).
 * Health Connect no tiene API web: estos datos solo se pueden leer desde una app instalada.
 */
import { isNativeApp } from '../native/platform'
import { api, allPages } from '../api/client'
import { type Workout, uid } from '../model'
import {
  bucketsByDay,
  samplesByDay,
  sleepByDay,
  weightByDay,
  buildDailyDocs,
  syncWindow,
  chunkRange,
  importedWorkoutId,
  workoutToCardio,
  isStrengthWorkout,
} from './daily'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = Record<string, any>

export const READ_TYPES = [
  'steps',
  'distance',
  'calories',
  'heartRate',
  'restingHeartRate',
  'oxygenSaturation',
  'heartRateVariability',
  'respiratoryRate',
  'vo2Max',
  'sleep',
  'weight',
  'workouts',
]
const lastSyncKey = (id: string) => `zenith_health_last_sync_${id}`
const historyKey = 'zenith_health_history'
const SAMPLE_LIMIT = 10000
// Un plugin de Capacitor no puede salir de una función async: al resolver la promesa se consulta su
// .then(), el proxy lo manda al nativo y falla ("Health.then() is not implemented on android").
const plugin = async (): Promise<{ Health: Any }> => ({ Health: (await import('@capgo/capacitor-health')).Health as never })

export type Status = { state: 'unsupported' | 'needs-permission' | 'ready'; reason?: string }

export async function healthStatus(): Promise<Status> {
  if (!isNativeApp()) return { state: 'unsupported', reason: 'web' }
  const { Health } = await plugin()
  const available = await Health.isAvailable().catch((e: Error) => ({ available: false, reason: e?.message }))
  if (!available.available) return { state: 'unsupported', reason: available.reason || 'Health Connect no está disponible' }
  const auth = await Health.checkAuthorization({ read: READ_TYPES }).catch(() => null)
  return { state: auth?.readAuthorized?.length ? 'ready' : 'needs-permission' }
}

/** Abre la hoja de permisos de Health Connect (incluido el historial de más de 30 días). */
export async function requestHealthAccess() {
  const { Health } = await plugin()
  const result = await Health.requestAuthorization({ read: READ_TYPES, requestHistoryAccess: true })
  localStorage.setItem(historyKey, result.historyAccessAuthorized ? '1' : '0')
  return result
}

export async function openHealthSettings() {
  await (await plugin()).Health.openHealthConnectSettings()
}

export const lastHealthSync = (id: string) => {
  const v = Number(localStorage.getItem(lastSyncKey(id)))
  return Number.isFinite(v) && v > 0 ? v : null
}

const startOfDay = (date: Date) => {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}
const safe = <T>(p: Promise<T>) => p.catch(() => null)

async function readRange(Health: Any, start: Date, end: Date) {
  const range = { startDate: start.toISOString(), endDate: end.toISOString() }
  const agg = (dataType: string, aggregation: string | string[]) =>
    safe(Health.queryAggregated({ ...range, dataType, bucket: 'day', aggregation }))
  const samples = (dataType: string) => safe(Health.readSamples({ ...range, dataType, limit: SAMPLE_LIMIT, ascending: true }))
  const [steps, distance, calories, heartRate, resting, spo2, hrv, resp, vo2, sleep, weight] = (await Promise.all([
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
  ])) as (Any | null)[]
  return {
    docs: buildDailyDocs({
      steps: bucketsByDay(steps?.samples),
      distance: bucketsByDay(distance?.samples),
      calories: bucketsByDay(calories?.samples),
      heartRate: bucketsByDay(heartRate?.samples),
      restingHeartRate: bucketsByDay(resting?.samples),
      spo2: samplesByDay(spo2?.samples),
      hrv: samplesByDay(hrv?.samples),
      respiratoryRate: samplesByDay(resp?.samples),
      vo2max: samplesByDay(vo2?.samples),
      sleep: sleepByDay(sleep?.samples),
    }) as Any[],
    weights: weightByDay(weight?.samples) as Record<string, number>,
  }
}

const compact = (o: Any) => {
  const out = Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined))
  return Object.keys(out).length ? out : undefined
}

/** Día de la app → cuerpo de PUT /zenith/health/days (solo los campos con dato; el backend fusiona). */
export function healthToApi(d: Any) {
  return compact({
    date: d.date,
    steps: d.steps,
    distance_km: d.distanceKm,
    active_kcal: d.activeKcal,
    heart_rate: d.heartRate && compact({ avg: d.heartRate.avg, min: d.heartRate.min, max: d.heartRate.max }),
    resting_heart_rate: d.restingHr,
    hrv_ms: d.hrv,
    spo2: d.spo2 && compact({ avg: d.spo2.avg, min: d.spo2.min }),
    respiratory_rate: d.respRate,
    vo2max: d.vo2max,
    sleep:
      d.sleep &&
      compact({
        minutes: d.sleep.minutes,
        in_bed_minutes: d.sleep.inBedMinutes,
        deep_minutes: d.sleep.deep,
        rem_minutes: d.sleep.rem,
        light_minutes: d.sleep.light,
        awake_minutes: d.sleep.awake,
        start: d.sleep.start,
        end: d.sleep.end,
      }),
  })!
}

export interface Day {
  date: string
  steps?: number
  distanceKm?: number
  activeKcal?: number
  heartRate?: { avg?: number; min?: number; max?: number }
  restingHr?: number
  hrv?: number
  spo2?: { avg?: number; min?: number }
  respRate?: number
  vo2max?: number
  sleep?: { minutes?: number; inBedMinutes?: number; deep?: number; rem?: number; light?: number; awake?: number; start?: string; end?: string }
}

export function healthFromApi(d: Any): Day {
  return compact({
    date: d.date,
    steps: d.steps,
    distanceKm: d.distance_km,
    activeKcal: d.active_kcal,
    heartRate: d.heart_rate && compact(d.heart_rate),
    restingHr: d.resting_heart_rate,
    hrv: d.hrv_ms,
    spo2: d.spo2 && compact(d.spo2),
    respRate: d.respiratory_rate,
    vo2max: d.vo2max,
    sleep:
      d.sleep?.minutes != null
        ? compact({
            minutes: d.sleep.minutes,
            inBedMinutes: d.sleep.in_bed_minutes,
            deep: d.sleep.deep_minutes,
            rem: d.sleep.rem_minutes,
            light: d.sleep.light_minutes,
            awake: d.sleep.awake_minutes,
            start: d.sleep.start,
            end: d.sleep.end,
          })
        : undefined,
  }) as unknown as Day
}

/** Últimos `days` días guardados en la cuenta, del más antiguo al más reciente. */
export async function loadHealthDays(days = 90): Promise<Day[]> {
  const res = await api.get('/zenith/health/days', { per_page: Math.min(days, 400) })
  return ((res?.data || []) as Any[]).map(healthFromApi).sort((a, b) => a.date.localeCompare(b.date))
}

let running: Promise<{ state: Status['state']; days: number; weights: Record<string, number> }> | null = null

/**
 * Health Connect → backend. Si ya hay una sincronización en marcha devuelve esa. Repite siempre
 * los últimos días porque el reloj sube datos con retraso. Devuelve los pesajes leídos por día.
 */
export function syncHealth(userId: string, force = false) {
  if (running) return running
  running = (async () => {
    const status = await healthStatus()
    if (status.state !== 'ready') return { state: status.state, days: 0, weights: {} }
    const { Health } = await plugin()
    const firstDays = localStorage.getItem(historyKey) === '1' ? 365 : 30
    const { start, end } = syncWindow({ lastSyncMs: force ? null : lastHealthSync(userId), firstDays })
    const all = new Map<string, Any>()
    const weights: Record<string, number> = {}
    for (const part of chunkRange(startOfDay(start), end, 7) as { start: Date; end: Date }[]) {
      const { docs, weights: w } = await readRange(Health, part.start, part.end)
      for (const d of docs) all.set(d.date, { ...(all.get(d.date) || {}), ...d })
      Object.assign(weights, w)
    }
    const docs = [...all.values()]
    for (let i = 0; i < docs.length; i += 400) await api.put('/zenith/health/days', { days: docs.slice(i, i + 400).map(healthToApi) })
    localStorage.setItem(lastSyncKey(userId), String(end.getTime()))
    window.dispatchEvent(new CustomEvent('zenith:health-sync'))
    return { state: 'ready' as const, days: docs.length, weights }
  })().finally(() => {
    running = null
  })
  return running
}

export interface WatchWorkout {
  id: string
  date: string
  startDate: string
  endDate: string
  workoutType: string
  duration: number
  totalDistance?: number
  totalEnergyBurned?: number
  sourceName?: string
}

/** Entrenos de cardio del reloj de los últimos `days` días que aún no están en Zenith. */
export async function listWatchWorkouts(known: Set<string>, days = 14): Promise<WatchWorkout[]> {
  const { Health } = await plugin()
  const end = new Date()
  const start = new Date(end.getTime() - days * 86400000)
  const { workouts = [] } = await Health.queryWorkouts({
    startDate: start.toISOString(),
    endDate: end.toISOString(),
    limit: 200,
    ascending: false,
  })
  return (workouts as Any[])
    .filter((w) => !isStrengthWorkout(w))
    .map((w) => ({
      ...w,
      id: importedWorkoutId(w),
      date: new Date(w.startDate).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' }),
    }))
    .filter((w) => !known.has(w.id)) as WatchWorkout[]
}

const average = (samples?: Any[]) => {
  const v = (samples || []).map((s) => s.value).filter((x) => Number.isFinite(x))
  return v.length ? v.reduce((a: number, b: number) => a + b, 0) / v.length : null
}

/** Entreno del reloj → sesión de cardio de la app, con su pulso medio y pasos. */
export async function watchWorkoutToCardio(w: WatchWorkout): Promise<Workout> {
  const { Health } = await plugin()
  const range = { startDate: w.startDate, endDate: w.endDate }
  const [hr, steps] = (await Promise.all([
    safe(Health.readSamples({ ...range, dataType: 'heartRate', limit: SAMPLE_LIMIT })),
    safe(Health.readSamples({ ...range, dataType: 'steps', limit: SAMPLE_LIMIT })),
  ])) as (Any | null)[]
  const total = ((steps?.samples || []) as Any[]).reduce((s, x) => s + (Number.isFinite(x.value) ? x.value : 0), 0)
  const toCardio = workoutToCardio as (w: unknown, o: Any) => Any
  const c = toCardio(w, { avgHeartRate: average(hr?.samples), steps: total || null })
  return {
    id: uid(),
    clientId: w.id,
    source: 'Health Connect',
    name: c.cardioStats.type,
    date: w.date,
    created: new Date().toISOString(),
    start: c.startTime,
    end: c.endTime,
    notes: c.notes,
    moves: [],
    cardio: {
      mode: c.cardioStats.type,
      minutes: Math.min(720, c.cardioStats.duration),
      ...(c.cardioStats.distance ? { km: c.cardioStats.distance } : {}),
      ...(c.cardioStats.calories ? { kcal: c.cardioStats.calories } : {}),
      ...(c.cardioStats.heartRate ? { bpm: c.cardioStats.heartRate } : {}),
      ...(c.cardioStats.steps ? { steps: c.cardioStats.steps } : {}),
    },
  }
}

/** Ids `hc-…` de los entrenos del reloj ya registrados (también los de la app anterior). */
export async function importedIds(local: Workout[]): Promise<Set<string>> {
  const ids = new Set(local.flatMap((w) => (w.clientId ? [w.clientId] : [])))
  if (ids.size) return ids
  const list = await allPages<Any>('/zenith/workouts', {}).catch(() => [] as Any[])
  list.forEach((w) => w.client_id && ids.add(w.client_id))
  return ids
}
