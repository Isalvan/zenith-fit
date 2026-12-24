/**
 * Series de Health Connect 24/7 agrupadas por minuto para /zenith/health/minutes, y fases del sueño
 * para /zenith/health/sleep-stages. Funciones puras (probadas) y la lectura por tramos del plugin.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = Record<string, any>

export type Metric = 'heart_rate' | 'hrv' | 'spo2' | 'respiratory_rate' | 'steps' | 'active_kcal'
/** [instante del minuto, valor, mínimo, máximo, muestras] */
export type Point = [string, number, number | null, number | null, number]

/** Tipo de Health Connect → métrica del backend, y si se suma (pasos, kcal) o se promedia. */
export const SERIES: { type: string; metric: Metric; sum: boolean; range: [number, number] }[] = [
  { type: 'heartRate', metric: 'heart_rate', sum: false, range: [20, 250] },
  { type: 'heartRateVariability', metric: 'hrv', sum: false, range: [1, 500] },
  { type: 'oxygenSaturation', metric: 'spo2', sum: false, range: [50, 100] },
  { type: 'respiratoryRate', metric: 'respiratory_rate', sum: false, range: [3, 80] },
  { type: 'steps', metric: 'steps', sum: true, range: [0, 5000] },
  { type: 'calories', metric: 'active_kcal', sum: true, range: [0, 500] },
]

const MINUTE = 60_000
const floorMinute = (ms: number) => Math.floor(ms / MINUTE) * MINUTE
const iso = (ms: number) => new Date(ms).toISOString().replace('.000Z', 'Z')
const round = (n: number) => Math.round(n * 100) / 100

/**
 * Muestras → un punto por minuto. Las medias (pulso…) van al minuto en que empieza la muestra; las sumas
 * (pasos, kcal) se reparten entre los minutos que cubre el registro, en proporción al tiempo.
 */
export function toMinutePoints(samples: Any[] | undefined, sum: boolean, range: [number, number] = [-Infinity, Infinity]): Point[] {
  const acc = new Map<number, { total: number; min: number; max: number; n: number }>()
  const add = (minute: number, value: number) => {
    const a = acc.get(minute)
    if (a) {
      a.total += value
      a.min = Math.min(a.min, value)
      a.max = Math.max(a.max, value)
      a.n++
    } else acc.set(minute, { total: value, min: value, max: value, n: 1 })
  }
  for (const s of samples || []) {
    const value = Number(s?.value)
    const start = Date.parse(s?.startDate)
    if (!Number.isFinite(value) || !Number.isFinite(start)) continue
    if (!sum) {
      if (value >= range[0] && value <= range[1]) add(floorMinute(start), value)
      continue
    }
    const end = Math.max(start, Math.min(Date.parse(s?.endDate) || start, start + 24 * 60 * MINUTE))
    if (end - start <= MINUTE && floorMinute(start) === floorMinute(Math.max(start, end - 1))) {
      add(floorMinute(start), value)
      continue
    }
    for (let m = floorMinute(start); m < end; m += MINUTE) {
      const overlap = Math.min(end, m + MINUTE) - Math.max(start, m)
      if (overlap > 0) add(m, (value * overlap) / (end - start))
    }
  }
  return [...acc.entries()]
    .sort(([a], [b]) => a - b)
    .map(([m, a]): Point => {
      const value = sum ? round(Math.min(a.total, range[1])) : round(a.total / a.n)
      return sum ? [iso(m), value, null, null, a.n] : [iso(m), value, round(a.min), round(a.max), a.n]
    })
    .filter((p) => !sum || p[1] > 0)
}

export const HOUR = 60 * MINUTE
export const floorHour = (ms: number) => Math.floor(ms / HOUR) * HOUR

/** Totales por hora de Health Connect (queryAggregated), por instante de inicio de la hora. */
export const hourTotals = (buckets: Any[] | undefined) =>
  new Map((buckets || []).map((b): [number, number] => [floorHour(Date.parse(b.startDate)), Number(b.value) || 0]))

/**
 * Pasos y kcal por minuto. Health Connect devuelve los registros de todas las apps (reloj, móvil, las que copian
 * de otras), así que sumarlos cuenta lo mismo varias veces. El reparto entre minutos sale de la app que más cuenta
 * en cada uno, y cada hora se ajusta al total de Health Connect, que ya descarta lo repetido y es el que usa el
 * resumen del día. Un minuto que se queda sin nada se envía a cero para corregir el que se hubiera subido antes.
 * Sin totales (`hours` null) se queda en el reparto. `window` recorta a [desde, hasta), en horas enteras.
 */
export function toMinuteTotals(samples: Any[] | undefined, hours: Map<number, number> | null, range: [number, number], window = [-Infinity, Infinity]): Point[] {
  const sources = new Map<string, Any[]>()
  for (const s of samples || []) {
    const id = String(s?.sourceId ?? '')
    const list = sources.get(id)
    if (list) list.push(s)
    else sources.set(id, [s])
  }
  const best = new Map<string, Point>()
  for (const list of sources.values())
    for (const p of toMinutePoints(list, true, range)) if (p[1] > (best.get(p[0])?.[1] ?? 0)) best.set(p[0], p)
  const inWindow = (p: Point) => Date.parse(p[0]) >= window[0] && Date.parse(p[0]) < window[1]
  const points = [...best.values()].filter(inWindow).sort((a, b) => a[0].localeCompare(b[0]))
  if (!hours) return points
  const counted = new Map<number, number>()
  for (const p of points) {
    const hour = floorHour(Date.parse(p[0]))
    counted.set(hour, (counted.get(hour) || 0) + p[1])
  }
  return points.map(([t, value, , , n]): Point => {
    const hour = floorHour(Date.parse(t))
    return [t, round(Math.min((value * (hours.get(hour) || 0)) / counted.get(hour)!, range[1])), null, null, n]
  })
}

const STAGE: Record<string, string> = { inBed: 'in_bed', asleep: 'asleep', awake: 'awake', light: 'light', deep: 'deep', rem: 'rem' }

/** Muestras de sueño → fases para el backend (las que no tienen fase cuentan como dormido). */
export function sleepStages(samples: Any[] | undefined) {
  return (samples || [])
    .map((s) => ({ start: s?.startDate, end: s?.endDate, stage: STAGE[s?.sleepState] || 'asleep' }))
    .filter((s) => Number.isFinite(Date.parse(s.start)) && Date.parse(s.end) > Date.parse(s.start))
    .map((s) => ({ start: new Date(s.start).toISOString(), end: new Date(s.end).toISOString(), stage: s.stage }))
}

const LIMIT = 20000

/** Lee todas las muestras de un tipo entre dos fechas, partiendo el tramo si llega al límite del plugin. */
export async function readAll(Health: Any, dataType: string, start: number, end: number): Promise<Any[]> {
  const res = await Health.readSamples({ dataType, startDate: new Date(start).toISOString(), endDate: new Date(end).toISOString(), limit: LIMIT, ascending: true })
  const samples = (res?.samples || []) as Any[]
  if (samples.length < LIMIT || end - start <= 15 * MINUTE) return samples
  const mid = start + Math.floor((end - start) / 2)
  return [...(await readAll(Health, dataType, start, mid)), ...(await readAll(Health, dataType, mid, end))]
}
