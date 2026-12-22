import {
  modes,
  muscles,
  today,
  type Cardio,
  type Cycle,
  type Data,
  type Entry,
  type Exercise,
  type Kind,
  type Move,
  type Plan,
  type Protection,
  type Rest,
  type Routine,
  type SetRow,
  type Template,
  type Week,
  type Weight,
  type Workout,
} from './model'
import {
  BACKUP_COLLECTION_KEYS,
  BACKUP_COLLECTIONS_META,
  BACKUP_KIND,
  BACKUP_SCHEMA_VERSION,
  REPORT_KIND,
  type BackupCollectionDiff,
  type BackupCollectionKey,
  type BackupCollections,
  type BackupDocument,
  type BackupImportPlan,
  type BackupValidationError,
  type BackupValidationResult,
} from './report-types'

const VALID_SET_KINDS = new Set<string>(['R', 'F', 'W'])
const VALID_REST_KEYS = new Set<string>(['R', 'F', 'W', 'D'])
const VALID_MODES = new Set<string>(modes)
const VALID_MUSCLES = new Set<string>(muscles)
const COLLECTION_KEY_SET = new Set<string>(BACKUP_COLLECTION_KEYS)

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

export function isValidYmd(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const y = Number(v.slice(0, 4))
  const m = Number(v.slice(5, 7))
  const d = Number(v.slice(8, 10))
  if (m < 1 || m > 12 || d < 1 || d > 31) return false
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

export function isValidHm(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{2}:\d{2}$/.test(v)) return false
  const hh = Number(v.slice(0, 2))
  const mm = Number(v.slice(3, 5))
  return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59
}

export function isValidIso(v: unknown): v is string {
  if (!isNonEmptyString(v)) return false
  return !Number.isNaN(Date.parse(v))
}

/**
 * Determines whether the account plan is empty ("plan sin datos"):
 * single week with 7 null days, deload=false, no pending, no manual, no planHistory.
 */
export function isEmptyPlan(
  plan: Plan | undefined | null,
  planHistory?: { from: string; cycle: Cycle }[],
): boolean {
  if (planHistory && planHistory.length > 0) return false
  if (!plan) return true
  if (plan.pending !== undefined) return false
  if (plan.manual !== undefined) return false
  if (plan.weeks.length === 0) return true
  if (plan.weeks.length !== 1) return false
  const onlyWeek = plan.weeks[0]
  if (onlyWeek.deload) return false
  if (onlyWeek.days.length !== 7) return false
  return onlyWeek.days.every((d) => d === null)
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export function createBackupDocument(data: Data, exportedAt = new Date().toISOString()): BackupDocument {
  const includeMainPlan = !isEmptyPlan(data.plan, data.planHistory)
  const mainPlan: Plan[] = includeMainPlan ? [deepClone({ ...data.plan, id: 'main' })] : []

  return {
    app: 'zenith-fit',
    kind: BACKUP_KIND,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt,
    source: {
      timezone: 'Europe/Madrid',
      scope: 'account-collections',
    },
    collections: {
      workouts: deepClone(data.workouts),
      routines: deepClone(data.routines),
      weekly_plans: mainPlan,
      weekly_templates: deepClone(data.templates),
      custom_exercises: deepClone(data.custom),
      weight_logs: deepClone(data.weights),
      streak_protections: deepClone(data.protections),
    },
  }
}

export function serializeBackup(doc: BackupDocument): string {
  return JSON.stringify(doc, null, 2)
}

export function backupFilename(dateStr = today()): string {
  return `zenith-fit-copia-${dateStr}.json`
}

export function getAccountCollectionCounts(data: Data): Record<BackupCollectionKey, number> {
  return {
    workouts: data.workouts.length,
    routines: data.routines.length,
    weekly_plans: isEmptyPlan(data.plan, data.planHistory) ? 0 : 1,
    weekly_templates: data.templates.length,
    custom_exercises: data.custom.length,
    weight_logs: data.weights.length,
    streak_protections: data.protections.length,
  }
}

/* ==================== Deep Validators ==================== */

function validateRest(raw: unknown, path: string, errors: BackupValidationError[]): Rest | undefined {
  if (raw === undefined) return undefined
  if (!isPlainObject(raw)) {
    errors.push({ path, message: 'El mapa de descansos debe ser un objeto.' })
    return undefined
  }
  const out: Rest = {}
  for (const [k, v] of Object.entries(raw)) {
    if (!VALID_REST_KEYS.has(k)) {
      errors.push({
        path: `${path}.${k}`,
        message: `Clave de descanso no admitida («${k}»). Usa R, F, W o D.`,
      })
      continue
    }
    if (v === undefined) continue
    if (!isFiniteNumber(v) || !Number.isInteger(v) || v < 15 || v > 600) {
      errors.push({
        path: `${path}.${k}`,
        message: 'El descanso debe ser un entero entre 15 y 600 segundos.',
      })
      continue
    }
    out[k as keyof Rest] = v
  }
  return out
}

function validateExercise(
  raw: unknown,
  path: string,
  errors: BackupValidationError[],
  strictMuscle: boolean,
): Exercise | undefined {
  if (!isPlainObject(raw)) {
    errors.push({ path, message: 'El ejercicio debe ser un objeto válido.' })
    return undefined
  }
  const startLen = errors.length
  if (!isNonEmptyString(raw.id)) {
    errors.push({ path: `${path}.id`, message: 'Falta un identificador de ejercicio válido.' })
  }
  if (!isNonEmptyString(raw.name)) {
    errors.push({ path: `${path}.name`, message: 'Falta el nombre del ejercicio.' })
  }
  if (!isNonEmptyString(raw.muscle)) {
    errors.push({ path: `${path}.muscle`, message: 'Falta el grupo muscular del ejercicio.' })
  } else if (strictMuscle && !VALID_MUSCLES.has(raw.muscle)) {
    errors.push({
      path: `${path}.muscle`,
      message: `Grupo muscular no reconocido («${raw.muscle}»).`,
    })
  }
  if (!isNonEmptyString(raw.equipment)) {
    errors.push({ path: `${path}.equipment`, message: 'Falta el material o tipo del ejercicio.' })
  }
  const rest = validateRest(raw.rest, `${path}.rest`, errors)
  if (errors.length > startLen) return undefined

  const ex: Exercise = {
    id: (raw.id as string).trim(),
    name: (raw.name as string).trim(),
    muscle: (raw.muscle as string).trim(),
    equipment: (raw.equipment as string).trim(),
  }
  if (rest !== undefined) ex.rest = rest
  return ex
}

function validateEntry(raw: unknown, path: string, errors: BackupValidationError[]): Entry | undefined {
  if (!isPlainObject(raw)) {
    errors.push({ path, message: 'La entrada de serie debe ser un objeto.' })
    return undefined
  }
  const startLen = errors.length
  const out: Entry = {}
  if (raw.kg !== undefined) {
    if (!isFiniteNumber(raw.kg) || raw.kg < 0 || raw.kg > 2000) {
      errors.push({ path: `${path}.kg`, message: 'El peso (kg) debe ser un número entre 0 y 2.000.' })
    } else {
      out.kg = raw.kg
    }
  }
  if (raw.reps !== undefined) {
    if (!isFiniteNumber(raw.reps) || !Number.isInteger(raw.reps) || raw.reps < 0 || raw.reps > 1000) {
      errors.push({ path: `${path}.reps`, message: 'Las repeticiones deben ser un entero entre 0 y 1.000.' })
    } else {
      out.reps = raw.reps
    }
  }
  if (raw.rpe !== undefined) {
    if (!isFiniteNumber(raw.rpe) || raw.rpe < 0 || raw.rpe > 10) {
      errors.push({ path: `${path}.rpe`, message: 'El esfuerzo (RPE) debe estar entre 0 y 10.' })
    } else {
      out.rpe = raw.rpe
    }
  }
  return errors.length > startLen ? undefined : out
}

function validateSetRow(raw: unknown, path: string, errors: BackupValidationError[]): SetRow | undefined {
  if (!isPlainObject(raw)) {
    errors.push({ path, message: 'La serie debe ser un objeto válido.' })
    return undefined
  }
  const startLen = errors.length
  if (!isNonEmptyString(raw.id)) {
    errors.push({ path: `${path}.id`, message: 'Falta el identificador de la serie.' })
  }
  if (typeof raw.type !== 'string' || !VALID_SET_KINDS.has(raw.type)) {
    errors.push({ path: `${path}.type`, message: 'Tipo de serie inválido (usa R, F o W).' })
  }
  const entry = validateEntry(raw, path, errors)
  if (raw.time !== undefined && raw.time !== '' && !isValidHm(raw.time)) {
    errors.push({ path: `${path}.time`, message: 'La hora de serie debe tener formato HH:mm.' })
  }
  if (raw.done !== undefined && typeof raw.done !== 'boolean') {
    errors.push({ path: `${path}.done`, message: 'El campo done debe ser booleano.' })
  }
  let target: Entry | undefined
  if (raw.target !== undefined) {
    target = validateEntry(raw.target, `${path}.target`, errors)
  }
  let drops: Entry[] | undefined
  if (raw.drops !== undefined) {
    if (!Array.isArray(raw.drops)) {
      errors.push({ path: `${path}.drops`, message: 'Las reducciones (drops) deben ser una lista.' })
    } else {
      if (raw.drops.length > 14) {
        errors.push({
          path: `${path}.drops`,
          message: 'Una serie descendente admite como máximo 14 reducciones.',
        })
      }
      if (raw.type === 'W' && raw.drops.length > 0) {
        errors.push({
          path: `${path}.drops`,
          message: 'Una serie de calentamiento (W) no admite reducciones.',
        })
      }
      drops = []
      raw.drops.forEach((d, idx) => {
        const parsed = validateEntry(d, `${path}.drops[${idx}]`, errors)
        if (parsed) drops!.push(parsed)
      })
    }
  }

  if (errors.length > startLen || !entry) return undefined
  const row: SetRow = {
    id: (raw.id as string).trim(),
    type: raw.type as Kind,
    ...entry,
  }
  if (typeof raw.time === 'string' && raw.time !== '') row.time = raw.time
  if (typeof raw.done === 'boolean') row.done = raw.done
  if (target !== undefined) row.target = target
  if (drops !== undefined) row.drops = drops
  return row
}

function validateMove(raw: unknown, path: string, errors: BackupValidationError[]): Move | undefined {
  if (!isPlainObject(raw)) {
    errors.push({ path, message: 'Cada bloque de ejercicio debe ser un objeto.' })
    return undefined
  }
  const startLen = errors.length
  const exercise = validateExercise(raw.exercise, `${path}.exercise`, errors, false)
  if (!Array.isArray(raw.sets)) {
    errors.push({ path: `${path}.sets`, message: 'El ejercicio debe contener una lista de series.' })
  }
  const sets: SetRow[] = []
  if (Array.isArray(raw.sets)) {
    raw.sets.forEach((s, i) => {
      const parsed = validateSetRow(s, `${path}.sets[${i}]`, errors)
      if (parsed) sets.push(parsed)
    })
  }
  let alternatives: Exercise[] | undefined
  if (raw.alternatives !== undefined) {
    if (!Array.isArray(raw.alternatives)) {
      errors.push({ path: `${path}.alternatives`, message: 'Las alternativas deben ser una lista.' })
    } else {
      alternatives = []
      raw.alternatives.forEach((alt, i) => {
        const parsed = validateExercise(alt, `${path}.alternatives[${i}]`, errors, false)
        if (parsed) alternatives!.push(parsed)
      })
    }
  }
  if (raw.restSeconds !== undefined) {
    if (!isFiniteNumber(raw.restSeconds) || raw.restSeconds < 0 || raw.restSeconds > 3600) {
      errors.push({
        path: `${path}.restSeconds`,
        message: 'El descanso explícito debe estar entre 0 y 3.600 s.',
      })
    }
  }
  const rest = validateRest(raw.rest, `${path}.rest`, errors)

  if (errors.length > startLen || !exercise) return undefined
  const move: Move = { exercise, sets }
  if (alternatives !== undefined) move.alternatives = alternatives
  if (isFiniteNumber(raw.restSeconds)) move.restSeconds = raw.restSeconds
  if (rest !== undefined) move.rest = rest
  return move
}

function validateCardio(raw: unknown, path: string, errors: BackupValidationError[]): Cardio | undefined {
  if (raw === undefined) return undefined
  if (!isPlainObject(raw)) {
    errors.push({ path, message: 'Los datos de cardio deben ser un objeto.' })
    return undefined
  }
  const startLen = errors.length
  if (typeof raw.mode !== 'string' || !VALID_MODES.has(raw.mode)) {
    errors.push({ path: `${path}.mode`, message: `Modalidad de cardio no admitida («${String(raw.mode)}»).` })
  }
  if (!isFiniteNumber(raw.minutes) || raw.minutes < 1 || raw.minutes > 1440) {
    errors.push({
      path: `${path}.minutes`,
      message: 'La duración de cardio debe estar entre 1 y 1.440 minutos.',
    })
  }
  if (raw.km !== undefined && (!isFiniteNumber(raw.km) || raw.km < 0 || raw.km > 500)) {
    errors.push({ path: `${path}.km`, message: 'La distancia debe estar entre 0 y 500 km.' })
  }
  if (raw.kcal !== undefined && (!isFiniteNumber(raw.kcal) || raw.kcal < 0 || raw.kcal > 10000)) {
    errors.push({ path: `${path}.kcal`, message: 'La energía debe estar entre 0 y 10.000 kcal.' })
  }
  if (raw.bpm !== undefined && (!isFiniteNumber(raw.bpm) || raw.bpm < 30 || raw.bpm > 250)) {
    errors.push({ path: `${path}.bpm`, message: 'La frecuencia cardíaca debe estar entre 30 y 250 lpm.' })
  }
  if (
    raw.steps !== undefined &&
    (!isFiniteNumber(raw.steps) || !Number.isInteger(raw.steps) || raw.steps < 0 || raw.steps > 200000)
  ) {
    errors.push({ path: `${path}.steps`, message: 'Los pasos deben ser un entero entre 0 y 200.000.' })
  }
  if (errors.length > startLen) return undefined
  const out: Cardio = {
    mode: raw.mode as Cardio['mode'],
    minutes: raw.minutes as number,
  }
  if (isFiniteNumber(raw.km)) out.km = raw.km
  if (isFiniteNumber(raw.kcal)) out.kcal = raw.kcal
  if (isFiniteNumber(raw.bpm)) out.bpm = raw.bpm
  if (isFiniteNumber(raw.steps)) out.steps = raw.steps
  return out
}

function validateWorkout(raw: unknown, path: string, errors: BackupValidationError[]): Workout | undefined {
  if (!isPlainObject(raw)) {
    errors.push({ path, message: 'El entrenamiento debe ser un objeto.' })
    return undefined
  }
  const startLen = errors.length
  if (!isNonEmptyString(raw.id)) {
    errors.push({ path: `${path}.id`, message: 'Falta el identificador del entrenamiento.' })
  }
  if (!isNonEmptyString(raw.name)) {
    errors.push({ path: `${path}.name`, message: 'Falta el nombre del entrenamiento.' })
  }
  if (!isValidYmd(raw.date)) {
    errors.push({ path: `${path}.date`, message: 'La fecha debe tener formato YYYY-MM-DD válido.' })
  }
  if (!isValidIso(raw.created)) {
    errors.push({ path: `${path}.created`, message: 'La fecha de creación (ISO) no es válida.' })
  }
  if (typeof raw.start !== 'string' || (raw.start !== '' && !isValidHm(raw.start))) {
    errors.push({ path: `${path}.start`, message: 'La hora de inicio debe ser vacía o HH:mm válida.' })
  }
  if (typeof raw.end !== 'string' || (raw.end !== '' && !isValidHm(raw.end))) {
    errors.push({ path: `${path}.end`, message: 'La hora de salida debe ser vacía o HH:mm válida.' })
  }
  if (typeof raw.notes !== 'string') {
    errors.push({ path: `${path}.notes`, message: 'El campo notes debe ser texto.' })
  }
  if (!Array.isArray(raw.moves)) {
    errors.push({ path: `${path}.moves`, message: 'Falta la lista de ejercicios (moves).' })
  }
  const moves: Move[] = []
  if (Array.isArray(raw.moves)) {
    raw.moves.forEach((m, i) => {
      const parsed = validateMove(m, `${path}.moves[${i}]`, errors)
      if (parsed) moves.push(parsed)
    })
  }
  const cardio = validateCardio(raw.cardio, `${path}.cardio`, errors)

  if (raw.routineId !== undefined && typeof raw.routineId !== 'string') {
    errors.push({ path: `${path}.routineId`, message: 'routineId debe ser texto.' })
  }
  if (raw.source !== undefined && typeof raw.source !== 'string') {
    errors.push({ path: `${path}.source`, message: 'source debe ser texto.' })
  }
  if (raw.updated !== undefined && !isValidIso(raw.updated)) {
    errors.push({ path: `${path}.updated`, message: 'updated debe ser una fecha ISO válida.' })
  }
  if (raw.volume !== undefined && (!isFiniteNumber(raw.volume) || raw.volume < 0)) {
    errors.push({ path: `${path}.volume`, message: 'volume debe ser un número no negativo.' })
  }
  if (raw.index !== undefined && !isFiniteNumber(raw.index)) {
    errors.push({ path: `${path}.index`, message: 'index debe ser numérico.' })
  }

  if (errors.length > startLen) return undefined
  const out: Workout = {
    id: (raw.id as string).trim(),
    name: (raw.name as string).trim(),
    date: raw.date as string,
    created: raw.created as string,
    start: raw.start as string,
    end: raw.end as string,
    notes: raw.notes as string,
    moves,
  }
  if (cardio !== undefined) out.cardio = cardio
  if (typeof raw.routineId === 'string') out.routineId = raw.routineId
  if (typeof raw.source === 'string') out.source = raw.source
  if (typeof raw.updated === 'string') out.updated = raw.updated
  if (isFiniteNumber(raw.volume)) out.volume = raw.volume
  if (isFiniteNumber(raw.index)) out.index = raw.index
  return out
}

function validateRoutine(raw: unknown, path: string, errors: BackupValidationError[]): Routine | undefined {
  if (!isPlainObject(raw)) {
    errors.push({ path, message: 'La rutina debe ser un objeto.' })
    return undefined
  }
  const startLen = errors.length
  if (!isNonEmptyString(raw.id)) {
    errors.push({ path: `${path}.id`, message: 'Falta el identificador de la rutina.' })
  }
  if (!isNonEmptyString(raw.name)) {
    errors.push({ path: `${path}.name`, message: 'Falta el nombre de la rutina.' })
  }
  if (!Array.isArray(raw.moves)) {
    errors.push({ path: `${path}.moves`, message: 'La rutina debe contener una lista de ejercicios.' })
  }
  const moves: Move[] = []
  if (Array.isArray(raw.moves)) {
    raw.moves.forEach((m, i) => {
      const parsed = validateMove(m, `${path}.moves[${i}]`, errors)
      if (parsed) moves.push(parsed)
    })
  }
  if (raw.created !== undefined && !isValidIso(raw.created)) {
    errors.push({ path: `${path}.created`, message: 'La fecha created de la rutina no es válida.' })
  }
  if (errors.length > startLen) return undefined
  const out: Routine = {
    id: (raw.id as string).trim(),
    name: (raw.name as string).trim(),
    moves,
  }
  if (typeof raw.created === 'string') out.created = raw.created
  return out
}

function validateWeek(raw: unknown, path: string, errors: BackupValidationError[]): Week | undefined {
  if (!isPlainObject(raw)) {
    errors.push({ path, message: 'Cada semana debe ser un objeto.' })
    return undefined
  }
  const startLen = errors.length
  if (!Array.isArray(raw.days) || raw.days.length !== 7) {
    errors.push({
      path: `${path}.days`,
      message: 'Cada semana debe tener exactamente 7 días (lunes a domingo).',
    })
  } else {
    raw.days.forEach((d, idx) => {
      if (d !== null && !isNonEmptyString(d)) {
        errors.push({
          path: `${path}.days[${idx}]`,
          message: 'Cada día debe ser null (descanso) o un identificador de rutina válido.',
        })
      }
    })
  }
  if (typeof raw.deload !== 'boolean') {
    errors.push({ path: `${path}.deload`, message: 'El indicador de descarga (deload) debe ser booleano.' })
  }
  if (errors.length > startLen) return undefined
  return {
    days: (raw.days as (string | null)[]).map((d) => (d === null ? null : d.trim())),
    deload: raw.deload as boolean,
  }
}

function validateCycle(raw: unknown, path: string, errors: BackupValidationError[]): Cycle | undefined {
  if (!isPlainObject(raw)) {
    errors.push({ path, message: 'El ciclo semanal debe ser un objeto.' })
    return undefined
  }
  const startLen = errors.length
  if (!isValidYmd(raw.start)) {
    errors.push({
      path: `${path}.start`,
      message: 'La fecha de inicio del ciclo debe ser YYYY-MM-DD válida.',
    })
  }
  if (!Array.isArray(raw.weeks) || raw.weeks.length < 1 || raw.weeks.length > 12) {
    errors.push({ path: `${path}.weeks`, message: 'El ciclo debe contener entre 1 y 12 semanas.' })
  }
  const weeks: Week[] = []
  if (Array.isArray(raw.weeks)) {
    raw.weeks.forEach((w, i) => {
      const parsed = validateWeek(w, `${path}.weeks[${i}]`, errors)
      if (parsed) weeks.push(parsed)
    })
  }
  if (raw.manual !== undefined) {
    if (
      !isFiniteNumber(raw.manual) ||
      !Number.isInteger(raw.manual) ||
      raw.manual < 0 ||
      (Array.isArray(raw.weeks) && raw.manual >= raw.weeks.length)
    ) {
      errors.push({
        path: `${path}.manual`,
        message: 'La semana manual debe ser un índice entero dentro del rango de semanas del ciclo.',
      })
    }
  }
  if (errors.length > startLen) return undefined
  const out: Cycle = {
    start: raw.start as string,
    weeks,
  }
  if (isFiniteNumber(raw.manual)) out.manual = raw.manual
  return out
}

function validatePlan(raw: unknown, path: string, errors: BackupValidationError[]): Plan | undefined {
  if (!isPlainObject(raw)) {
    errors.push({ path, message: 'El documento de plan semanal debe ser un objeto.' })
    return undefined
  }
  const startLen = errors.length
  if (!isNonEmptyString(raw.id) || raw.id.trim() !== 'main') {
    errors.push({
      path: `${path}.id`,
      message: 'El documento principal de weekly_plans debe tener id «main».',
    })
  }
  const cycle = validateCycle(raw, path, errors)
  let pending: { from: string; cycle: Cycle } | undefined
  if (raw.pending !== undefined) {
    if (!isPlainObject(raw.pending)) {
      errors.push({ path: `${path}.pending`, message: 'El cambio pendiente del plan debe ser un objeto.' })
    } else {
      if (!isValidYmd(raw.pending.from)) {
        errors.push({
          path: `${path}.pending.from`,
          message: 'La fecha de vigencia del plan pendiente debe ser YYYY-MM-DD válida.',
        })
      }
      const pendingCycle = validateCycle(raw.pending.cycle, `${path}.pending.cycle`, errors)
      if (isValidYmd(raw.pending.from) && pendingCycle) {
        pending = { from: raw.pending.from, cycle: pendingCycle }
      }
    }
  }
  if (errors.length > startLen || !cycle) return undefined
  const out: Plan = { id: 'main', ...cycle }
  if (pending !== undefined) out.pending = pending
  return out
}

function validateTemplate(raw: unknown, path: string, errors: BackupValidationError[]): Template | undefined {
  if (!isPlainObject(raw)) {
    errors.push({ path, message: 'La plantilla semanal debe ser un objeto.' })
    return undefined
  }
  const startLen = errors.length
  if (!isNonEmptyString(raw.id)) {
    errors.push({ path: `${path}.id`, message: 'Falta el identificador de la plantilla.' })
  }
  if (!isNonEmptyString(raw.name)) {
    errors.push({ path: `${path}.name`, message: 'Falta el nombre de la plantilla.' })
  }
  const cycle = validateCycle(raw.cycle, `${path}.cycle`, errors)
  if (errors.length > startLen || !cycle) return undefined
  return {
    id: (raw.id as string).trim(),
    name: (raw.name as string).trim(),
    cycle,
  }
}

function validateWeight(raw: unknown, path: string, errors: BackupValidationError[]): Weight | undefined {
  if (!isPlainObject(raw)) {
    errors.push({ path, message: 'El pesaje debe ser un objeto.' })
    return undefined
  }
  const startLen = errors.length
  if (!isNonEmptyString(raw.id)) {
    errors.push({ path: `${path}.id`, message: 'Falta el identificador del pesaje.' })
  }
  if (!isFiniteNumber(raw.kg) || raw.kg <= 0) {
    errors.push({ path: `${path}.kg`, message: 'El peso corporal debe ser un número positivo.' })
  }
  if (!isValidYmd(raw.date)) {
    errors.push({ path: `${path}.date`, message: 'La fecha del pesaje debe ser YYYY-MM-DD válida.' })
  }
  if (raw.time !== undefined && raw.time !== '' && !isValidHm(raw.time)) {
    errors.push({ path: `${path}.time`, message: 'La hora del pesaje debe tener formato HH:mm.' })
  }
  if (raw.note !== undefined && typeof raw.note !== 'string') {
    errors.push({ path: `${path}.note`, message: 'La nota del pesaje debe ser texto.' })
  }
  if (errors.length > startLen) return undefined
  const out: Weight = {
    id: (raw.id as string).trim(),
    kg: raw.kg as number,
    date: raw.date as string,
  }
  if (typeof raw.time === 'string' && raw.time !== '') out.time = raw.time
  if (typeof raw.note === 'string') out.note = raw.note
  return out
}

function validateProtection(
  raw: unknown,
  path: string,
  errors: BackupValidationError[],
): Protection | undefined {
  if (!isPlainObject(raw)) {
    errors.push({ path, message: 'La protección de racha debe ser un objeto.' })
    return undefined
  }
  const startLen = errors.length
  if (!isNonEmptyString(raw.id)) {
    errors.push({ path: `${path}.id`, message: 'Falta el identificador de la protección.' })
  }
  if (!isValidYmd(raw.date)) {
    errors.push({ path: `${path}.date`, message: 'La fecha de la protección debe ser YYYY-MM-DD válida.' })
  }
  if (!isNonEmptyString(raw.reason)) {
    errors.push({ path: `${path}.reason`, message: 'Falta el motivo de la protección.' })
  }
  if (raw.area !== undefined) {
    if (typeof raw.area !== 'string' || raw.area.length > 100) {
      errors.push({
        path: `${path}.area`,
        message: 'La zona afectada debe ser texto de hasta 100 caracteres.',
      })
    }
  }
  if (raw.note !== undefined) {
    if (typeof raw.note !== 'string' || raw.note.length > 500) {
      errors.push({ path: `${path}.note`, message: 'Las notas de protección admiten hasta 500 caracteres.' })
    }
  }
  if (errors.length > startLen) return undefined
  const out: Protection = {
    id: (raw.id as string).trim(),
    date: raw.date as string,
    reason: (raw.reason as string).trim(),
  }
  if (typeof raw.area === 'string' && raw.area !== '') out.area = raw.area
  if (typeof raw.note === 'string' && raw.note !== '') out.note = raw.note
  return out
}

function checkDuplicateIds<T extends { id: string }>(
  items: T[],
  collection: BackupCollectionKey,
  errors: BackupValidationError[],
): void {
  const seen = new Set<string>()
  items.forEach((item, idx) => {
    if (seen.has(item.id)) {
      errors.push({
        path: `collections.${collection}[${idx}].id`,
        message: `Identificador duplicado en ${collection}: «${item.id}».`,
      })
    } else {
      seen.add(item.id)
    }
  })
}

export function parseAndValidateBackupJson(rawText: string): BackupValidationResult {
  const trimmed = rawText.trim()
  if (!trimmed) {
    return {
      valid: false,
      errors: [
        { path: 'archivo', message: 'El contenido está vacío. Selecciona o pega un archivo JSON de copia.' },
      ],
    }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'sintaxis no válida'
    return {
      valid: false,
      errors: [{ path: 'json', message: `JSON inválido: no se pudo analizar el archivo (${detail}).` }],
    }
  }

  return validateBackupObject(parsed)
}

export function validateBackupObject(parsed: unknown): BackupValidationResult {
  const errors: BackupValidationError[] = []

  if (!isPlainObject(parsed)) {
    return {
      valid: false,
      errors: [{ path: 'raíz', message: 'El archivo debe contener un objeto JSON en la raíz.' }],
    }
  }

  // Detect Report Builder exports (including "Backup completo") explicitly per §10
  if (parsed.kind === REPORT_KIND || (isPlainObject(parsed.sections) && !isPlainObject(parsed.collections))) {
    return {
      valid: false,
      isReportExport: true,
      errors: [
        {
          path: 'kind',
          message:
            'Este archivo pertenece al Constructor de informes (por ejemplo, «Backup completo») y no es una copia de seguridad restaurable. Para restaurar datos usa un JSON exportado desde Copia de seguridad.',
        },
      ],
    }
  }

  if (parsed.app !== 'zenith-fit' || parsed.kind !== BACKUP_KIND) {
    errors.push({
      path: 'kind',
      message: `Formato no reconocido. Se esperaba app="zenith-fit" y kind="${BACKUP_KIND}".`,
    })
  }

  if (parsed.schemaVersion === undefined) {
    errors.push({
      path: 'schemaVersion',
      message: 'Falta la versión de esquema (schemaVersion).',
    })
  } else if (parsed.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    errors.push({
      path: 'schemaVersion',
      message: `Versión de copia no compatible (${String(parsed.schemaVersion)}). Esta aplicación admite la versión ${BACKUP_SCHEMA_VERSION}.`,
    })
  }

  if (parsed.exportedAt !== undefined && !isValidIso(parsed.exportedAt)) {
    errors.push({
      path: 'exportedAt',
      message: 'La fecha de exportación (exportedAt) no es un timestamp ISO válido.',
    })
  }

  if (!isPlainObject(parsed.collections)) {
    errors.push({
      path: 'collections',
      message: 'Falta el objeto «collections» con las colecciones de la copia.',
    })
    return { valid: false, errors }
  }

  const rawCollections = parsed.collections
  for (const key of Object.keys(rawCollections)) {
    if (!COLLECTION_KEY_SET.has(key)) {
      errors.push({
        path: `collections.${key}`,
        message: `Colección desconocida o no admitida en la copia: «${key}».`,
      })
    }
  }

  for (const key of BACKUP_COLLECTION_KEYS) {
    if (!(key in rawCollections)) {
      errors.push({
        path: `collections.${key}`,
        message: `Falta la colección obligatoria «${key}».`,
      })
    } else if (!Array.isArray(rawCollections[key])) {
      errors.push({
        path: `collections.${key}`,
        message: `La colección «${key}» debe ser una lista (array).`,
      })
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors }
  }

  const workouts: Workout[] = []
  ;(rawCollections.workouts as unknown[]).forEach((item, i) => {
    const valid = validateWorkout(item, `collections.workouts[${i}]`, errors)
    if (valid) workouts.push(valid)
  })
  checkDuplicateIds(workouts, 'workouts', errors)

  const routines: Routine[] = []
  ;(rawCollections.routines as unknown[]).forEach((item, i) => {
    const valid = validateRoutine(item, `collections.routines[${i}]`, errors)
    if (valid) routines.push(valid)
  })
  checkDuplicateIds(routines, 'routines', errors)

  const rawPlans = rawCollections.weekly_plans as unknown[]
  const weekly_plans: Plan[] = []
  if (rawPlans.length > 1) {
    errors.push({
      path: 'collections.weekly_plans',
      message:
        'La colección weekly_plans solo admite como máximo 1 documento (el plan principal con id «main»).',
    })
  }
  rawPlans.forEach((item, i) => {
    const valid = validatePlan(item, `collections.weekly_plans[${i}]`, errors)
    if (valid) weekly_plans.push(valid)
  })
  checkDuplicateIds(weekly_plans, 'weekly_plans', errors)

  const weekly_templates: Template[] = []
  ;(rawCollections.weekly_templates as unknown[]).forEach((item, i) => {
    const valid = validateTemplate(item, `collections.weekly_templates[${i}]`, errors)
    if (valid) weekly_templates.push(valid)
  })
  checkDuplicateIds(weekly_templates, 'weekly_templates', errors)

  const custom_exercises: Exercise[] = []
  ;(rawCollections.custom_exercises as unknown[]).forEach((item, i) => {
    const valid = validateExercise(item, `collections.custom_exercises[${i}]`, errors, true)
    if (valid) custom_exercises.push(valid)
  })
  checkDuplicateIds(custom_exercises, 'custom_exercises', errors)

  const weight_logs: Weight[] = []
  ;(rawCollections.weight_logs as unknown[]).forEach((item, i) => {
    const valid = validateWeight(item, `collections.weight_logs[${i}]`, errors)
    if (valid) weight_logs.push(valid)
  })
  checkDuplicateIds(weight_logs, 'weight_logs', errors)

  const streak_protections: Protection[] = []
  ;(rawCollections.streak_protections as unknown[]).forEach((item, i) => {
    const valid = validateProtection(item, `collections.streak_protections[${i}]`, errors)
    if (valid) streak_protections.push(valid)
  })
  checkDuplicateIds(streak_protections, 'streak_protections', errors)

  if (errors.length > 0) {
    return { valid: false, errors }
  }

  const collections: BackupCollections = {
    workouts,
    routines,
    weekly_plans,
    weekly_templates,
    custom_exercises,
    weight_logs,
    streak_protections,
  }

  return {
    valid: true,
    errors: [],
    document: {
      app: 'zenith-fit',
      kind: BACKUP_KIND,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
      source: {
        timezone: 'Europe/Madrid',
        scope: 'account-collections',
      },
      collections,
    },
  }
}

/* ==================== Diff & Non-Destructive Merge Plan ==================== */

function diffById<T extends { id: string }>(existing: T[], incoming: T[]): { toAdd: T[]; skipped: number } {
  const existingIds = new Set(existing.map((item) => item.id))
  const toAdd: T[] = []
  let skipped = 0
  for (const item of incoming) {
    if (existingIds.has(item.id)) {
      skipped++
    } else {
      toAdd.push(deepClone(item))
    }
  }
  return { toAdd, skipped }
}

export function buildBackupImportPlan(data: Data, doc: BackupDocument): BackupImportPlan {
  const workoutsDiff = diffById(data.workouts, doc.collections.workouts)
  const routinesDiff = diffById(data.routines, doc.collections.routines)
  const templatesDiff = diffById(data.templates, doc.collections.weekly_templates)
  const customDiff = diffById(data.custom, doc.collections.custom_exercises)
  const weightsDiff = diffById(data.weights, doc.collections.weight_logs)
  const protectionsDiff = diffById(data.protections, doc.collections.streak_protections)

  const accountHasPlan = !isEmptyPlan(data.plan, data.planHistory)
  const incomingPlan = doc.collections.weekly_plans[0]
  const backupHasUsablePlan = Boolean(incomingPlan && !isEmptyPlan(incomingPlan))

  let planToAdd = 0
  let planSkipped = 0
  let planNote: string | undefined
  let willRestoreMainPlan = false
  let keptExistingPlan = false

  if (backupHasUsablePlan && incomingPlan) {
    if (accountHasPlan) {
      planToAdd = 0
      planSkipped = 1
      keptExistingPlan = true
      planNote = 'La cuenta ya tiene un plan asignado; se conserva sin cambios.'
    } else {
      planToAdd = 1
      planSkipped = 0
      willRestoreMainPlan = true
      planNote = 'La cuenta no tiene plan asignado; se restaurará el plan principal.'
    }
  } else if (incomingPlan) {
    planSkipped = 1
    planNote = 'El plan de la copia no tiene días ni ajustes asignados.'
  }

  const labelOf = (key: BackupCollectionKey) =>
    BACKUP_COLLECTIONS_META.find((m) => m.key === key)?.label ?? key

  const rows: BackupCollectionDiff[] = [
    {
      key: 'workouts',
      label: labelOf('workouts'),
      inBackup: doc.collections.workouts.length,
      existing: data.workouts.length,
      toAdd: workoutsDiff.toAdd.length,
      skipped: workoutsDiff.skipped,
    },
    {
      key: 'routines',
      label: labelOf('routines'),
      inBackup: doc.collections.routines.length,
      existing: data.routines.length,
      toAdd: routinesDiff.toAdd.length,
      skipped: routinesDiff.skipped,
    },
    {
      key: 'weekly_plans',
      label: labelOf('weekly_plans'),
      inBackup: doc.collections.weekly_plans.length,
      existing: accountHasPlan ? 1 : 0,
      toAdd: planToAdd,
      skipped: planSkipped,
      note: planNote,
    },
    {
      key: 'weekly_templates',
      label: labelOf('weekly_templates'),
      inBackup: doc.collections.weekly_templates.length,
      existing: data.templates.length,
      toAdd: templatesDiff.toAdd.length,
      skipped: templatesDiff.skipped,
    },
    {
      key: 'custom_exercises',
      label: labelOf('custom_exercises'),
      inBackup: doc.collections.custom_exercises.length,
      existing: data.custom.length,
      toAdd: customDiff.toAdd.length,
      skipped: customDiff.skipped,
    },
    {
      key: 'weight_logs',
      label: labelOf('weight_logs'),
      inBackup: doc.collections.weight_logs.length,
      existing: data.weights.length,
      toAdd: weightsDiff.toAdd.length,
      skipped: weightsDiff.skipped,
    },
    {
      key: 'streak_protections',
      label: labelOf('streak_protections'),
      inBackup: doc.collections.streak_protections.length,
      existing: data.protections.length,
      toAdd: protectionsDiff.toAdd.length,
      skipped: protectionsDiff.skipped,
    },
  ]

  const patch: BackupImportPlan['patch'] = {}
  if (workoutsDiff.toAdd.length > 0) {
    patch.workouts = [...data.workouts, ...workoutsDiff.toAdd]
  }
  if (routinesDiff.toAdd.length > 0) {
    patch.routines = [...data.routines, ...routinesDiff.toAdd]
  }
  if (willRestoreMainPlan && incomingPlan) {
    patch.plan = deepClone({ ...incomingPlan, id: 'main' })
  }
  if (templatesDiff.toAdd.length > 0) {
    patch.templates = [...data.templates, ...templatesDiff.toAdd]
  }
  if (customDiff.toAdd.length > 0) {
    patch.custom = [...data.custom, ...customDiff.toAdd]
  }
  if (weightsDiff.toAdd.length > 0) {
    patch.weights = [...data.weights, ...weightsDiff.toAdd]
  }
  if (protectionsDiff.toAdd.length > 0) {
    patch.protections = [...data.protections, ...protectionsDiff.toAdd]
  }

  return {
    document: doc,
    rows,
    totalInBackup: rows.reduce((acc, r) => acc + r.inBackup, 0),
    totalToAdd: rows.reduce((acc, r) => acc + r.toAdd, 0),
    totalSkipped: rows.reduce((acc, r) => acc + r.skipped, 0),
    willRestoreMainPlan,
    keptExistingPlan,
    patch,
  }
}
