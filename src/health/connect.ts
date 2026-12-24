/**
 * Health Connect (solo en la app Android). Lee del móvil lo que guardan el reloj y otras apps
 * y lo guarda en aether-backend: resumen por día (/zenith/health/days), series por minuto 24/7
 * (/zenith/health/minutes) y fases del sueño (/zenith/health/sleep-stages).
 * Health Connect no tiene API web: estos datos solo se pueden leer desde una app instalada.
 */
import { insideAether, isNativeApp } from '../native/platform'
import { standaloneInstalled } from '../native/standalone'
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
import { HOUR, SERIES, floorHour, hourTotals, readAll, sleepStages, toMinutePoints, toMinuteTotals, type Point } from './minutes'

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
const lastMinutesKey = (id: string) => `zenith_health_minutes_sync_${id}`
/** Hasta dónde se ha corregido lo que se subió de más antes del 24-12-2026 (pasos o kcal), o 'done'. */
const repairKey = (id: string, metric: string) => `zenith_health_repair_${metric}_${id}`
/** Las primeras series por minuto se subieron el 18-12-2026, con el historial anterior a ese día. */
const FIRST_MINUTES = Date.parse('2026-12-17T00:00:00Z')
const historyKey = 'zenith_health_history'
const SAMPLE_LIMIT = 10000
// Un plugin de Capacitor no puede salir de una función async: al resolver la promesa se consulta su
// .then(), el proxy lo manda al nativo y falla ("Health.then() is not implemented on android").
const plugin = async (): Promise<{ Health: Any }> => ({ Health: (await import('@capgo/capacitor-health')).Health as never })

/** `standalone`: abierta dentro de Aether, pero la salud la lleva la app de Zenith que hay en el móvil. */
export type Status = { state: 'unsupported' | 'standalone' | 'needs-permission' | 'ready'; reason?: string }

export async function healthStatus(): Promise<Status> {
  if (!isNativeApp()) return { state: 'unsupported', reason: 'web' }
  if (insideAether() && (await standaloneInstalled())) return { state: 'standalone' }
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
    // Las series por minuto no deben tumbar el resumen diario: si fallan, se reintentan en la siguiente.
    await syncMinutes(Health, userId, firstDays, force).catch((e) => console.warn('Series de salud:', e))
    window.dispatchEvent(new CustomEvent('zenith:health-sync'))
    return { state: 'ready' as const, days: docs.length, weights }
  })().finally(() => {
    running = null
  })
  return running
}

/**
 * Pulso, HRV, SpO2, respiración, pasos y kcal de Health Connect, 24/7 y agrupados por minuto, más las fases del
 * sueño. La primera vez sube todo el historial disponible; después, desde la última vez con 6 h de solape
 * (el reloj sube con retraso; el backend sustituye los minutos repetidos). Al final, y una sola vez, corrige los
 * pasos y kcal que se subieron contando varias apps a la vez.
 */
async function syncMinutes(Health: Any, userId: string, firstDays: number, force: boolean) {
  const last = Number(localStorage.getItem(lastMinutesKey(userId))) || null
  const { start: from, end } = syncWindow({ lastSyncMs: force ? null : last, firstDays, overlapDays: 0.25 })
  // En punto: los totales de Health Connect se piden por horas enteras.
  const start = new Date(floorHour(from.getTime()))
  // Primera sincronización de este móvil: no hay nada antiguo que corregir.
  const summed = SERIES.filter((s) => s.sum)
  if (!last) for (const s of summed) if (!localStorage.getItem(repairKey(userId, s.metric))) localStorage.setItem(repairKey(userId, s.metric), 'done')
  const pending: Partial<Record<string, Point[]>> = {}
  let count = 0
  const flush = async () => {
    const series = Object.entries(pending).filter(([, points]) => points?.length).map(([metric, points]) => ({ metric, points }))
    for (const k of Object.keys(pending)) delete pending[k]
    count = 0
    if (series.length) await api.put('/zenith/health/minutes', { series })
  }
  // Fases del sueño primero (pocas): no se pierden aunque se corte la subida del historial por minuto.
  for (const part of chunkRange(start, end, 30) as { start: Date; end: Date }[]) {
    const sleep = await readAll(Health, 'sleep', part.start.getTime(), part.end.getTime()).catch(() => null)
    if (sleep)
      await api.put('/zenith/health/sleep-stages', { from: part.start.toISOString(), to: part.end.toISOString(), stages: sleepStages(sleep).slice(0, 5000) })
  }
  // Con `strict`, una lectura fallida corta la subida en vez de saltarse ese tramo.
  const upload = async (series: typeof SERIES, start: Date, end: Date, saved: (until: number) => void, strict = false) => {
    const hours = new Map<string, Map<number, number> | null>()
    for (const s of series.filter((s) => s.sum)) {
      const range = { startDate: start.toISOString(), endDate: end.toISOString() }
      const totals = (await safe(Health.queryAggregated({ ...range, dataType: s.type, bucket: 'hour', aggregation: 'sum' }))) as Any | null
      if (!totals && strict) throw new Error(`Sin totales de ${s.type}`)
      hours.set(s.type, totals && hourTotals(totals.samples))
    }
    const parts = chunkRange(start, end, 0.25) as { start: Date; end: Date }[]
    for (const [i, part] of parts.entries()) {
      for (const s of series) {
        const [from, to] = [part.start.getTime(), part.end.getTime()]
        // Pasos y kcal se leen con una hora de margen: un registro a caballo entre dos tramos cuenta en los dos.
        const samples = await readAll(Health, s.type, s.sum ? from - HOUR : from, s.sum ? Math.min(to + HOUR, end.getTime()) : to).catch((e) => {
          if (strict) throw e
          return []
        })
        const points = s.sum ? toMinuteTotals(samples, hours.get(s.type) ?? null, s.range, [from, to]) : toMinutePoints(samples, false, s.range)
        for (let j = 0; j < points.length; j += 5000) {
          const slice = points.slice(j, j + 5000)
          pending[s.metric] = [...(pending[s.metric] || []), ...slice]
          count += slice.length
          if (count >= 15000) await flush()
        }
      }
      // Cada día subido queda guardado: si se cierra la app a mitad del historial, sigue desde ahí.
      if (i % 4 === 3) {
        await flush()
        saved(part.end.getTime())
      }
    }
    await flush()
  }
  await upload(SERIES, start, end, (until) => localStorage.setItem(lastMinutesKey(userId), String(until + 6 * 60 * 60 * 1000)))
  localStorage.setItem(lastMinutesKey(userId), String(end.getTime()))

  for (const s of summed) {
    const key = repairKey(userId, s.metric)
    const repaired = localStorage.getItem(key)
    if (repaired === 'done') continue
    try {
      const since = new Date(Number(repaired) || FIRST_MINUTES - firstDays * 24 * HOUR)
      await upload([s], since, start, (until) => localStorage.setItem(key, String(until)), true)
      localStorage.setItem(key, 'done')
    } catch (e) {
      // Sigue desde donde se quedó en la próxima sincronización, sin frenar la otra serie.
      for (const k of Object.keys(pending)) delete pending[k]
      count = 0
      console.warn('Corrección de salud:', e)
    }
  }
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
    // El total de Health Connect, no la suma de registros: esa cuenta varias veces lo que apuntan varias apps.
    safe(Health.queryAggregated({ ...range, dataType: 'steps', bucket: 'hour', aggregation: 'sum' })),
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
