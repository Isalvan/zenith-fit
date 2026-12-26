/**
 * Traducción entre el modelo de la app (model.ts) y los recursos de aether-backend (/api/v1/zenith).
 * Reglas: pesos en kg; fechas YYYY-MM-DD y horas HH:mm de Madrid en la app; instantes ISO UTC en la API.
 * La app genera los ids (UUID) y el backend los conserva, así que no hay que traducir ids.
 */
import { DEFAULT_CREATINE } from '../creatine-logic'
import {
  type Cardio,
  type Cycle,
  type Entry,
  type Exercise,
  type Kind,
  type Move,
  type Plan,
  type Profile,
  type Protection,
  type Rest,
  type Routine,
  type SetRow,
  type Template,
  type Weight,
  type Workout,
  add,
  modes,
  monday,
  today,
  volume,
} from '../model'
import { catalog } from '../catalog'
import { madridDate, madridIso, madridTime } from './tz'

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Row = Record<string, any>

export const isUuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)

const n = (v: unknown): number | undefined => {
  if (v === null || v === undefined || v === '') return undefined
  const x = typeof v === 'number' ? v : Number(String(v).replace(',', '.'))
  return Number.isFinite(x) ? x : undefined
}
const kg = (v: unknown) => {
  const x = n(v)
  return x === undefined || x <= 0 ? null : Math.round(Math.min(x, 1000) * 100) / 100
}
const int = (v: unknown, min = 0, max = 32767) => {
  const x = n(v)
  return x === undefined ? null : Math.min(max, Math.max(min, Math.round(x)))
}
const effort = (v: unknown) => {
  const x = n(v)
  return x === undefined ? null : Math.round(Math.min(10, Math.max(0, x)) * 10) / 10
}
const text = (v: unknown, max: number) => {
  const s = typeof v === 'string' ? v.trim() : ''
  return s ? s.slice(0, max) : null
}
const clean = <T extends object>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null)) as T

/* ─── Catálogo ─────────────────────────────────────────────────────── */

const MUSCLE: Record<string, string> = {
  Pecho: 'chest',
  Espalda: 'back',
  Piernas: 'legs',
  Hombros: 'shoulders',
  Brazos: 'arms',
  Core: 'core',
}
const MUSCLE_BACK: Record<string, string> = Object.fromEntries(Object.entries(MUSCLE).map(([k, v]) => [v, k]))
const EQUIPMENT: Record<string, string> = {
  barra: 'barbell',
  'barra z': 'barbell',
  'barra hexagonal': 'barbell',
  mancuerna: 'dumbbell',
  cable: 'cable',
  polea: 'cable',
  máquina: 'machine',
  multipower: 'machine',
  'peso corporal': 'bodyweight',
}
const EQUIPMENT_BACK: Record<string, string> = {
  barbell: 'Barra',
  dumbbell: 'Mancuerna',
  cable: 'Cable',
  machine: 'Máquina',
  bodyweight: 'Peso corporal',
}
export const muscleCode = (m: string) => MUSCLE[m] || 'other'
export const equipmentCode = (e: string) => EQUIPMENT[(e || '').toLowerCase()] || 'other'

const byKey = new Map(catalog.map((e) => [e.id, e]))

/** Ejercicios del backend: claves de la biblioteca (system_key) y UUID de los propios. */
export class ExerciseIndex {
  byKey = new Map<string, Row>()
  byId = new Map<string, Row>()
  constructor(rows: Row[] = []) {
    rows.forEach((r) => this.add(r))
  }
  add(r: Row) {
    this.byId.set(r.id, r)
    if (r.system_key) this.byKey.set(r.system_key, r)
  }
  /** UUID del backend para un ejercicio de la app; null si el backend no lo conoce. */
  backendId(ex: Pick<Exercise, 'id'>): string | null {
    return this.byKey.get(ex.id)?.id ?? (this.byId.has(ex.id) ? ex.id : null)
  }
  /** Ejercicio de la app a partir del id del backend y, si no se conoce, de la copia guardada. */
  front(id: string | null | undefined, snapshot?: Row): Exercise {
    const row = id ? this.byId.get(id) : undefined
    const local = row?.system_key ? byKey.get(row.system_key) : undefined
    const rest = restFromApi(row?.rest)
    if (local) return rest ? { ...local, rest } : local
    const src = snapshot || row || {}
    return clean({
      id: row?.system_key || id || src.exercise_id || src.id,
      name: src.name || row?.name || 'Ejercicio',
      muscle: MUSCLE_BACK[src.muscle_code] || 'Core',
      equipment: EQUIPMENT_BACK[src.equipment_code] || 'Otro',
      rest,
    }) as Exercise
  }
}

export const restFromApi = (rest: Row | null | undefined): Rest | undefined => {
  if (!rest || typeof rest !== 'object') return undefined
  const out: Rest = {}
  ;(['W', 'R', 'F'] as const).forEach((k) => {
    if (n(rest[k]) !== undefined) out[k] = n(rest[k])
  })
  return Object.keys(out).length ? out : undefined
}
export const restToApi = (rest?: Rest) => {
  const out: Record<string, number> = {}
  ;(['W', 'R', 'F'] as const).forEach((k) => {
    const v = int(rest?.[k])
    if (v !== null && v >= 15 && v <= 600) out[k] = v
  })
  return Object.keys(out).length ? out : null
}

export const customFromApi = (r: Row): Exercise =>
  clean({
    id: r.id,
    name: r.name,
    muscle: MUSCLE_BACK[r.muscle_code] || 'Core',
    equipment: EQUIPMENT_BACK[r.equipment_code] || 'Otro',
    rest: restFromApi(r.rest),
  }) as Exercise

export const customToApi = (e: Exercise, create: boolean) => ({
  ...(create ? { id: e.id } : {}),
  name: String(e.name || 'Ejercicio').trim().slice(0, 100),
  muscle_code: muscleCode(e.muscle),
  equipment_code: equipmentCode(e.equipment),
  rest: restToApi(e.rest),
})

/* ─── Ajustes y perfil ─────────────────────────────────────────────── */

// La API cuenta los días desde el domingo (0); la app, desde el lunes (0).
export const daysFromApi = (d: unknown) =>
  Array.isArray(d) ? [...new Set(d.map((x) => (Number(x) + 6) % 7))].sort((a, b) => a - b) : []
export const daysToApi = (d: number[]) => [...new Set(d.map((x) => (x + 1) % 7))].sort((a, b) => a - b)

export function profileFromApi(s: Row, name: string, local?: Profile): Profile {
  return {
    ...(local || {}),
    name: name || local?.name || 'Atleta',
    days: daysFromApi(s.available_days),
    goal: s.goal || local?.goal || 'Hipertrofia',
    height: n(s.height_cm) ?? 0,
    birth: s.birth_date || '',
    limits: s.injuries || '',
    notes: s.description || '',
    scale: s.effort_scale === 'rir' ? 'RIR' : 'RPE',
    target: n(s.target_weight_kg),
    notifyRest: !!s.rest_push_enabled,
    notify: !!s.internal_reminders_enabled,
    notifyDays: daysFromApi(s.reminder_days),
    notifyTime: s.reminder_time || '',
    // Sin el campo (servidor anterior) se conserva lo del dispositivo.
    ...('creatine_enabled' in s
      ? {
          creatine: {
            on: !!s.creatine_enabled,
            time: s.creatine_time || DEFAULT_CREATINE.time,
            last: s.creatine_last_time || DEFAULT_CREATINE.last,
            periods: Array.isArray(s.creatine_periods) ? s.creatine_periods : [],
          },
        }
      : {}),
  }
}

export const settingsToApi = (p: Profile, favorites: string[] = [], reportConfigs: unknown[] = []) => ({
  available_days: daysToApi(p.days),
  goal: text(p.goal, 200),
  height_cm: n(p.height) && p.height > 0 ? Math.round(Math.min(p.height, 300) * 10) / 10 : null,
  birth_date: p.birth || null,
  injuries: text(p.limits, 2000),
  description: text(p.notes, 2000),
  effort_scale: p.scale === 'RIR' ? 'rir' : 'rpe',
  target_weight_kg: kg(p.target),
  rest_push_enabled: !!p.notifyRest,
  internal_reminders_enabled: !!p.notify,
  reminder_days: daysToApi(p.notifyDays || []),
  reminder_time: /^\d{2}:\d{2}$/.test(p.notifyTime || '') ? p.notifyTime : null,
  favorite_exercises: [...new Set(favorites)].slice(0, 500),
  report_configs: (reportConfigs || []).slice(0, 50),
  ...(p.creatine
    ? {
        creatine_enabled: p.creatine.on,
        creatine_time: p.creatine.time,
        creatine_last_time: p.creatine.last,
        creatine_periods: p.creatine.periods.slice(-200),
      }
    : {}),
})

/* ─── Peso y justificantes ─────────────────────────────────────────── */

export const weightFromApi = (r: Row): Weight =>
  clean({
    id: r.id,
    date: r.log_date,
    kg: Number(r.weight_kg),
    time: r.measured_at ? madridTime(r.measured_at) : undefined,
    note: r.note || undefined,
  }) as Weight

export const weightToApi = (w: Weight) => ({
  weight_kg: kg(w.kg),
  note: text(w.note, 1000),
  measured_at: w.time ? madridIso(w.date, w.time) : null,
})

const REASONS: Record<string, string> = {
  Lesión: 'injury',
  Enfermedad: 'sick',
  Vacaciones: 'vacation',
  Personal: 'personal',
  Otro: 'other',
}
const REASONS_BACK: Record<string, string> = Object.fromEntries(Object.entries(REASONS).map(([k, v]) => [v, k]))

export const protectionFromApi = (r: Row): Protection =>
  clean({
    id: r.id,
    date: r.date,
    reason: REASONS_BACK[r.reason] || 'Otro',
    area: r.zone || undefined,
    note: r.notes || undefined,
  }) as Protection

export const protectionToApi = (p: Protection) => {
  const reason = REASONS[p.reason] || 'other'
  return { reason, notes: text(p.note, 500), zone: reason === 'injury' ? text(p.area, 100) : null }
}

/* ─── Plan y plantillas ────────────────────────────────────────────── */

const dayId = (v: unknown) => (typeof v === 'string' ? v : ((v as Row | null)?.id ?? null))

/** Semanas de la API (día 0 = domingo) → semanas de la app (lunes primero). */
export function cycleFromApi(p: Row): Cycle {
  const deload = new Set<number>(Array.isArray(p.deload_weeks) ? p.deload_weeks : [])
  const weeks = (Array.isArray(p.weeks) ? p.weeks : []).map((w: Row, i: number) => ({
    days: Array.from({ length: 7 }, (_, d) => dayId(w?.[String((d + 1) % 7)])),
    deload: deload.has(i),
  }))
  if (!weeks.length) weeks.push({ days: Array(7).fill(null), deload: false })
  return clean({
    weeks,
    start: p.start_date || monday(),
    manual: typeof p.manual_active_week === 'number' ? p.manual_active_week : undefined,
  }) as Cycle
}

export function cycleToApi(c: Cycle, known: (id: string) => boolean) {
  const weeks = c.weeks.slice(0, 12).map((w) =>
    Object.fromEntries(
      Array.from({ length: 7 }, (_, d) => {
        const id = w.days[(d + 6) % 7]
        return [String(d), id && isUuid(id) && known(id) ? id : null]
      }),
    ),
  )
  return {
    weeks_count: weeks.length,
    weeks,
    deload_weeks: c.weeks.slice(0, 12).flatMap((w, i) => (w.deload ? [i] : [])),
    start_date: c.start,
    manual_active_week: typeof c.manual === 'number' && c.manual < weeks.length ? c.manual : null,
  }
}

export function planFromApi(p: Row): Plan {
  const plan: Plan = { id: 'plan', ...cycleFromApi(p) }
  if (p.pending?.effective_from) plan.pending = { from: p.pending.effective_from, cycle: cycleFromApi(p.pending) }
  return plan
}

export const historyFromApi = (versions: Row[]) =>
  versions
    .filter((v) => v.effective_from)
    .map((v) => ({ from: v.effective_from as string, cycle: cycleFromApi(v) }))
    .sort((a, b) => a.from.localeCompare(b.from))

export const templateFromApi = (t: Row): Template => ({ id: t.id, name: t.name, cycle: cycleFromApi(t) })
export const templateToApi = (t: Template, known: (id: string) => boolean, create: boolean) => {
  const { weeks_count, weeks, deload_weeks } = cycleToApi(t.cycle, known)
  return { ...(create ? { id: t.id } : {}), name: String(t.name || 'Plantilla').slice(0, 100), weeks_count, weeks, deload_weeks }
}

/* ─── Rutinas ──────────────────────────────────────────────────────── */

const KINDS: Kind[] = ['W', 'R', 'F']
const kind = (v: unknown): Kind => (KINDS.includes(v as Kind) ? (v as Kind) : 'R')

export function routineFromApi(r: Row, index: ExerciseIndex): Routine {
  const slots = [...(r.slots || [])].sort((a: Row, b: Row) => a.position - b.position)
  const routineRest = restFromApi(r.rest)
  return clean({
    id: r.id,
    name: r.name,
    created: r.created_at ? madridDate(r.created_at) : undefined,
    moves: slots.map((slot: Row): Move => {
      const options = [...(slot.options || [])]
        .sort((a: Row, b: Row) => a.position - b.position)
        .map((o: Row) => index.front(o.exercise?.id ?? o.exercise_id, o.exercise))
      const sets = [...(slot.sets || [])].sort((a: Row, b: Row) => a.position - b.position)
      const rest: Rest = {}
      sets.forEach((s: Row) => {
        const k = kind(s.set_type)
        if (s.rest_seconds && rest[k] === undefined) rest[k] = s.rest_seconds
      })
      const merged = { ...(routineRest || {}), ...rest }
      return clean({
        exercise: options[0] || index.front(null, { name: 'Ejercicio' }),
        alternatives: options.slice(1),
        rest: Object.keys(merged).length ? merged : undefined,
        sets: sets.map(
          (s: Row): SetRow => ({
            id: s.id,
            type: kind(s.set_type),
            target: clean({
              kg: n(s.entry?.weight) ?? n(s.target_weight_kg),
              reps: n(s.entry?.reps) ?? n(s.target_reps),
              rpe: n(s.entry?.target_rpe) ?? n(s.target_rpe),
            }),
          }),
        ),
      }) as Move
    }),
  }) as Routine
}

const entryText = (v: unknown) => (v === undefined || v === null || v === '' ? null : String(v).slice(0, 20))

export function routineToApi(r: Routine, index: ExerciseIndex, create: boolean, version?: number) {
  const slots = r.moves.slice(0, 50).flatMap((m) => {
    const options = [...new Set([m.exercise, ...(m.alternatives || [])].map((e) => index.backendId(e)))].filter(
      (x): x is string => !!x,
    )
    if (!options.length) return []
    return [
      {
        options: options.slice(0, 11),
        sets: m.sets.slice(0, 30).map((s) => {
          const t: Entry = s.target || { kg: s.kg, reps: s.reps, rpe: s.rpe }
          const rest = m.restSeconds ?? m.rest?.[s.type]
          const reps = int(t.reps, 1)
          return {
            set_type: kind(s.type),
            set_kind: 'normal',
            target_weight_kg: kg(t.kg),
            target_reps: reps && reps >= 1 ? reps : null,
            target_rpe: n(t.rpe) ? Math.min(10, Math.max(1, Math.round(n(t.rpe)! * 2) / 2)) : null,
            rest_seconds: rest ? int(rest, 0, 3600) : null,
            entry: { weight: entryText(t.kg), reps: entryText(t.reps), rpe: null, target_rpe: entryText(t.rpe) },
            drops: [],
          }
        }),
      },
    ]
  })
  return {
    ...(create ? { id: r.id } : { version }),
    name: String(r.name || 'Rutina').trim().slice(0, 160) || 'Rutina',
    slots,
  }
}

/* ─── Entrenamientos ───────────────────────────────────────────────── */

const CARDIO: Record<string, string> = {
  Cinta: 'treadmill',
  Correr: 'running',
  Ciclismo: 'cycling',
  'Bici estática': 'stationary_bike',
  Remo: 'rowing',
  Elíptica: 'elliptical',
  Caminar: 'walking',
  Otro: 'other',
}
const CARDIO_BACK: Record<string, Cardio['mode']> = Object.fromEntries(
  Object.entries(CARDIO).map(([k, v]) => [v, k as Cardio['mode']]),
)
export const CARDIO_MAX_MINUTES = 720

/** Instantes de inicio y fin; si el fin es anterior al inicio, cruza la medianoche (máximo 12 h). */
export function instants(w: Pick<Workout, 'date' | 'start' | 'end'>) {
  let started = madridIso(w.date, w.start || '12:00')
  let completed = w.end ? madridIso(w.date, w.end) : started
  if (completed < started) completed = madridIso(add(w.date, 1), w.end)
  if (completed <= started) completed = new Date(+new Date(started) + 60000).toISOString()
  const max = +new Date(started) + 12 * 3600000
  if (+new Date(completed) > max) completed = new Date(max).toISOString()
  // Un fin en el futuro (reloj del móvil adelantado) se corrige a ahora, como exige el backend.
  const late = +new Date(completed) - (Date.now() - 1000)
  if (late > 0) {
    completed = new Date(+new Date(completed) - late).toISOString()
    started = new Date(Math.min(+new Date(started), +new Date(completed) - 60000)).toISOString()
  }
  return { started, completed }
}

/** Esfuerzo guardado en otra escala que la del perfil: RIR = 10 − RPE. */
const convert = (v: number | undefined, from: string | undefined, to: string) =>
  v === undefined || !from || from === to.toLowerCase() ? v : Math.round((10 - v) * 10) / 10

export function workoutFromApi(w: Row, index: ExerciseIndex, scale: Profile['scale']): Workout {
  const date = w.local_date || (w.started_at ? madridDate(w.started_at) : today())
  const out: Workout = clean({
    id: w.id,
    name: w.name || 'Entrenamiento',
    date,
    created: w.created_at || w.started_at || new Date().toISOString(),
    updated: w.updated_at || undefined,
    start: w.started_at ? madridTime(w.started_at) : '',
    end: w.completed_at ? madridTime(w.completed_at) : '',
    notes: w.notes || '',
    routineId: w.routine_id || undefined,
    source: w.client_id?.startsWith('hc-') ? 'Health Connect' : undefined,
    clientId: w.client_id || undefined,
    moves: [],
  }) as Workout
  if (w.session_type === 'cardio' && w.cardio) {
    out.cardio = clean({
      mode: CARDIO_BACK[w.cardio.activity_type] || 'Otro',
      minutes: Math.max(1, Math.round((w.duration_seconds || 0) / 60)),
      km: w.cardio.distance_meters != null ? Math.round(w.cardio.distance_meters / 10) / 100 : undefined,
      kcal: n(w.cardio.calories),
      bpm: n(w.cardio.average_heart_rate),
      steps: n(w.cardio.steps),
    }) as Cardio
    return out
  }
  out.moves = [...(w.exercises || [])]
    .sort((a: Row, b: Row) => a.position - b.position)
    .map(
      (ex: Row): Move => ({
        exercise: index.front(ex.exercise_id, ex),
        sets: [...(ex.sets || [])]
          .sort((a: Row, b: Row) => a.position - b.position)
          .map((s: Row) => {
            const drops = [...(s.drops || [])]
              .sort((a: Row, b: Row) => a.position - b.position)
              .map((d: Row) =>
                clean({ kg: n(d.weight_kg), reps: n(d.reps), rpe: convert(n(d.rpe), w.effort_scale, scale) }),
              )
            return clean({
              id: s.id,
              type: kind(s.set_type),
              kg: n(s.weight_kg),
              reps: n(s.reps),
              rpe: convert(n(s.rpe), w.effort_scale, scale),
              time: s.completed_at ? madridTime(s.completed_at) : undefined,
              drops: drops.length ? drops : undefined,
              target: n(s.target_rpe) !== undefined ? { rpe: convert(n(s.target_rpe), w.effort_scale, scale) } : undefined,
              done: true,
            }) as SetRow
          }),
      }),
    )
  // El volumen se calcula como en la app (el del servidor va redondeado).
  out.volume = volume(out)
  return out
}

export function strengthToApi(
  w: Workout,
  index: ExerciseIndex,
  scale: Profile['scale'],
  opts: { create: boolean; version?: number; knownRoutine: (id: string) => boolean },
) {
  const { started, completed } = instants(w)
  const exercises = w.moves.slice(0, 50).flatMap((m) => {
    const id = index.backendId(m.exercise)
    if (!id) return []
    return [
      {
        exercise_id: id,
        sets: m.sets.slice(0, 30).map((s) => {
          const reps = int(s.reps, 0)
          const drops = s.type !== 'W' ? (s.drops || []).slice(0, 14) : []
          return {
            set_type: kind(s.type),
            set_kind: drops.length ? 'dropset' : 'normal',
            weight_kg: kg(s.kg),
            reps: reps && reps > 0 ? reps : null,
            rpe: effort(s.rpe),
            target_rpe: effort(s.target?.rpe),
            ...(s.time && reps ? { completed_at: madridIso(w.date, s.time) } : {}),
            ...(drops.length
              ? { drops: drops.map((d) => ({ weight_kg: kg(d.kg), reps: int(d.reps, 1) || null, rpe: effort(d.rpe) })) }
              : {}),
          }
        }),
      },
    ]
  })
  const body: Row = {
    name: String(w.name || 'Entrenamiento').trim().slice(0, 200) || 'Entrenamiento',
    notes: text(w.notes, 2000),
    started_at: started,
    completed_at: completed,
    effort_scale: scale === 'RIR' ? 'rir' : 'rpe',
    exercises,
  }
  if (opts.create) {
    body.id = w.id
    if (w.routineId && isUuid(w.routineId) && opts.knownRoutine(w.routineId)) body.routine_id = w.routineId
    if (w.clientId) body.client_id = w.clientId
  } else body.version = opts.version
  return body
}

/** El backend no admite un fin futuro: si la actividad «acaba» después de ahora, se apunta terminando ahora. */
export function cardioStart(date: string, start: string, minutes: number, now = Date.now()) {
  const started = +new Date(madridIso(date, start || '12:00'))
  return new Date(Math.min(started, now - minutes * 60000 - 1000)).toISOString()
}

export function cardioToApi(w: Workout, opts: { create: boolean; version?: number }) {
  const c = w.cardio!
  const minutes = Math.min(CARDIO_MAX_MINUTES, Math.max(1, Math.round(c.minutes || 1)))
  const body: Row = {
    activity_type: CARDIO[c.mode] || (modes.includes(c.mode) ? 'other' : 'other'),
    name: text(w.name, 200),
    started_at: cardioStart(w.date, w.start, minutes),
    duration_seconds: minutes * 60,
    distance_meters: c.km ? Math.round(c.km * 1000) : null,
    calories: int(c.kcal, 0, 20000) || null,
    average_heart_rate: (int(c.bpm, 0, 260) ?? 0) >= 20 ? int(c.bpm, 20, 260) : null,
    steps: int(c.steps, 0, 200000) || null,
    notes: text(w.notes, 2000),
  }
  if (opts.create) {
    body.id = w.id
    if (w.clientId) body.client_id = w.clientId
  } else body.version = opts.version
  return body
}
