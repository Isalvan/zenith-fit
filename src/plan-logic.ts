import { catalog, byAlias } from './catalog'
import {
  add,
  duration,
  estimate,
  monday,
  muscles,
  norm,
  same,
  today,
  uid,
  weekIndex,
  type Cycle,
  type Effort,
  type Entry,
  type Exercise,
  type Kind,
  type Move,
  type Plan,
  type Rest,
  type Routine,
  type SetRow,
  type Template,
  type Week,
  type Workout,
} from './model'

export const EQUIPMENTS = [
  'Barra',
  'Mancuerna',
  'Máquina',
  'Cable',
  'Peso corporal',
  'Banda',
  'Kettlebell',
  'Otro',
] as const
export const REST_KEYS: ['W', 'R', 'F', 'D'] = ['W', 'R', 'F', 'D']
export const REST_MIN = 15
export const REST_MAX = 600
export const REST_DEFAULTS: Record<Kind | 'D', number> = { W: 60, R: 120, F: 120, D: 150 }
export const REST_LABELS: Record<Kind | 'D', string> = {
  W: 'Calentamiento (W)',
  R: 'Efectiva (R)',
  F: 'Fallo (F)',
  D: 'Descendente (D)',
}
export const KIND_LABELS: Record<Kind, string> = {
  W: 'Calentamiento',
  R: 'Efectiva',
  F: 'Fallo',
}
export const MIN_WEEKS = 1
export const MAX_WEEKS = 12
export const MAX_ALTERNATIVES = 4
export const MAX_EXERCISE_NAME = 60

export type PlanHistoryEntry = { from: string; cycle: Cycle }

const catalogIds = new Set(catalog.map((e) => e.id))
const catalogNorms = new Set(catalog.map((e) => norm(e.name)))

export function isCatalogExercise(ex: Exercise): boolean {
  return catalogIds.has(ex.id)
}

export function allExercises(custom: Exercise[]): Exercise[] {
  const ids = new Set<string>(),
    names = new Set<string>()
  return [...custom, ...catalog].filter((ex) => {
    const name = norm(ex.name)
    if (ids.has(ex.id) || names.has(name)) return false
    ids.add(ex.id)
    names.add(name)
    return true
  })
}

export function cleanRest(rest?: Rest): Rest | undefined {
  if (!rest) return undefined
  const next: Rest = {}
  let hasAny = false
  for (const k of REST_KEYS) {
    const v = rest[k]
    if (typeof v === 'number' && Number.isFinite(v)) {
      next[k] = Math.round(v)
      hasAny = true
    }
  }
  return hasAny ? next : undefined
}

export function validateRestValue(v: number | undefined): string | null {
  if (v === undefined) return null
  if (!Number.isFinite(v) || !Number.isInteger(v)) return 'El descanso debe ser un número entero en segundos.'
  if (v < REST_MIN || v > REST_MAX) return `El descanso debe estar entre ${REST_MIN} y ${REST_MAX} s.`
  return null
}

export function validateRestMap(rest?: Rest): string | null {
  if (!rest) return null
  for (const k of REST_KEYS) {
    const err = validateRestValue(rest[k])
    if (err) return `${REST_LABELS[k]}: ${err}`
  }
  return null
}

export function formatRestSummary(rest?: Rest): string {
  if (!rest) return ''
  return REST_KEYS.filter((k) => rest[k] !== undefined)
    .map((k) => `${k} ${rest[k]}s`)
    .join(' · ')
}

export function validateExerciseDraft(
  name: string,
  muscle: string,
  equipment: string,
  rest: Rest | undefined,
  custom: Exercise[],
  editingId?: string,
): string | null {
  const trimmed = name.trim()
  if (!trimmed) return 'Introduce un nombre para el ejercicio.'
  if (trimmed.length > MAX_EXERCISE_NAME)
    return `El nombre admite un máximo de ${MAX_EXERCISE_NAME} caracteres.`
  const key = norm(trimmed)
  if (!key) return 'El nombre debe incluir letras o números.'
  if (!muscles.includes(muscle)) return 'Selecciona un grupo muscular válido.'
  if (!equipment.trim()) return 'Selecciona un material o tipo.'
  const sameExisting = custom.some((ex) => ex.id === editingId && norm(ex.name) === key)
  if (!sameExisting && (catalogNorms.has(key) || byAlias(key)))
    return 'Ya existe un ejercicio con ese nombre en el catálogo.'
  const duplicateCustom = custom.find((e) => e.id !== editingId && norm(e.name) === key)
  if (duplicateCustom) return 'Ya existe un ejercicio propio con ese nombre.'
  return validateRestMap(rest)
}

export function findExerciseInLibrary(ref: string | Partial<Exercise>, custom: Exercise[]): Exercise | null {
  const pool = allExercises(custom)
  if (typeof ref === 'string') {
    const trimmed = ref.trim()
    if (!trimmed) return null
    const byId = pool.find((e) => e.id === trimmed)
    if (byId) return byId
    const key = norm(trimmed)
    if (!key) return null
    return pool.find((e) => norm(e.name) === key) || byAlias(key) || null
  }
  if (ref.id) {
    const byId = pool.find((e) => e.id === ref.id)
    if (byId) return byId
  }
  if (ref.name) {
    const key = norm(ref.name)
    if (key) {
      const byName = pool.find((e) => norm(e.name) === key)
      if (byName) return byName
      return byAlias(key) || null
    }
  }
  return null
}

export function normalizeMuscle(raw?: string): string {
  if (!raw) return 'Core'
  const key = norm(raw)
  for (const m of muscles) {
    if (norm(m) === key) return m
  }
  if (key.includes('chest') || key.includes('pector')) return 'Pecho'
  if (key.includes('back') || key.includes('dorsal') || key.includes('espald')) return 'Espalda'
  if (
    key.includes('leg') ||
    key.includes('piern') ||
    key.includes('cuadr') ||
    key.includes('glute') ||
    key.includes('femor')
  )
    return 'Piernas'
  if (key.includes('shoulder') || key.includes('deltoid') || key.includes('hombr')) return 'Hombros'
  if (key.includes('arm') || key.includes('bicep') || key.includes('tricep') || key.includes('braz'))
    return 'Brazos'
  return 'Core'
}

export function normalizeEquipment(raw?: string): string {
  if (!raw || !raw.trim()) return 'Otro'
  const key = norm(raw)
  for (const eq of EQUIPMENTS) {
    if (norm(eq) === key) return eq
  }
  if (key.includes('barbell') || key.includes('barr')) return 'Barra'
  if (key.includes('dumbbell') || key.includes('mancuern')) return 'Mancuerna'
  if (key.includes('machine') || key.includes('maquin') || key.includes('smith')) return 'Máquina'
  if (key.includes('cable') || key.includes('polea')) return 'Cable'
  if (key.includes('bodyweight') || key.includes('corporal')) return 'Peso corporal'
  if (key.includes('band')) return 'Banda'
  if (key.includes('kettle')) return 'Kettlebell'
  return raw.trim().slice(0, 30)
}

export function toDisplayEffort(rpe: number | undefined, scale: Effort): number | undefined {
  if (rpe === undefined || !Number.isFinite(rpe)) return undefined
  return scale === 'RIR' ? Math.round((10 - rpe) * 10) / 10 : Math.round(rpe * 10) / 10
}

export function fromDisplayEffort(value: number | undefined, scale: Effort): number | undefined {
  if (value === undefined || !Number.isFinite(value)) return undefined
  const rpe = scale === 'RIR' ? 10 - value : value
  return Math.round(Math.min(10, Math.max(0, rpe)) * 10) / 10
}

export function getSetTarget(s: SetRow): Entry {
  return {
    kg: s.target?.kg ?? s.kg,
    reps: s.target?.reps ?? s.reps,
    rpe: s.target?.rpe ?? s.rpe,
  }
}

export function cleanEntry(entry?: Entry): Entry | undefined {
  if (!entry) return undefined
  const next: Entry = {}
  if (typeof entry.kg === 'number' && Number.isFinite(entry.kg)) next.kg = entry.kg
  if (typeof entry.reps === 'number' && Number.isFinite(entry.reps)) next.reps = Math.round(entry.reps)
  if (typeof entry.rpe === 'number' && Number.isFinite(entry.rpe)) next.rpe = Math.round(entry.rpe * 10) / 10
  return Object.keys(next).length ? next : undefined
}

export function createDefaultSet(type: Kind = 'R', template?: SetRow): SetRow {
  const prev = template ? getSetTarget(template) : undefined
  const target = cleanEntry(prev)
  return { id: uid(), type, ...(target ? { target } : {}) }
}

export function createDefaultMove(exercise: Exercise): Move {
  return {
    exercise,
    sets: [createDefaultSet('R'), createDefaultSet('R'), createDefaultSet('R')],
    alternatives: [],
  }
}

export function cloneRoutine(r: Routine, nameSuffix = ' (copia)'): Routine {
  return {
    id: uid(),
    name: (r.name.trim() + nameSuffix).slice(0, 80),
    created: new Date().toISOString(),
    moves: r.moves.map((m) => ({
      exercise: { ...m.exercise, ...(m.exercise.rest ? { rest: { ...m.exercise.rest } } : {}) },
      sets: m.sets.map((s) => {
        const t = cleanEntry(getSetTarget(s))
        return { id: uid(), type: s.type, ...(t ? { target: t } : {}) }
      }),
      ...(m.alternatives?.length ? { alternatives: m.alternatives.map((a) => ({ ...a })) } : {}),
      ...(m.restSeconds !== undefined ? { restSeconds: m.restSeconds } : {}),
      ...(m.rest ? { rest: { ...m.rest } } : {}),
    })),
  }
}

export function routineSetCount(r: Routine): number {
  return r.moves.reduce((n, m) => n + m.sets.length, 0)
}

export function routineMuscles(r: Routine): string[] {
  const seen = new Set<string>()
  const list: string[] = []
  for (const m of r.moves) {
    if (m.exercise.muscle && !seen.has(m.exercise.muscle)) {
      seen.add(m.exercise.muscle)
      list.push(m.exercise.muscle)
    }
  }
  return list
}

export function routineActualDuration(
  routineId: string,
  workouts: Workout[],
): { avg: number; count: number } | null {
  const mins: number[] = []
  for (const w of workouts) {
    if (w.routineId !== routineId || w.cardio) continue
    const d = duration(w)
    if (d > 0) mins.push(d)
  }
  if (!mins.length) return null
  const total = mins.reduce((a, b) => a + b, 0)
  return { avg: Math.round(total / mins.length), count: mins.length }
}

export function effectiveRestSeconds(move: Move, type: Kind | 'D'): number {
  if (move.restSeconds !== undefined) return move.restSeconds
  if (move.rest?.[type] !== undefined) return move.rest[type]!
  if (move.exercise.rest?.[type] !== undefined) return move.exercise.rest[type]!
  return REST_DEFAULTS[type]
}

export function validateRoutineDraft(name: string, moves: Move[]): string | null {
  const trimmed = name.trim()
  if (!trimmed) return 'Indica un nombre para la rutina.'
  if (trimmed.length > 80) return 'El nombre de la rutina admite un máximo de 80 caracteres.'
  if (!moves.length) return 'Añade al menos un ejercicio a la rutina.'
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i]
    if (!m.sets.length) return `El ejercicio «${m.exercise.name}» necesita al menos una serie.`
    if ((m.alternatives?.length || 0) > MAX_ALTERNATIVES) {
      return `«${m.exercise.name}» supera el máximo de ${MAX_ALTERNATIVES} alternativas.`
    }
    if (m.restSeconds !== undefined) {
      const err = validateRestValue(m.restSeconds)
      if (err) return `«${m.exercise.name}»: ${err}`
    }
    const restErr = validateRestMap(m.rest)
    if (restErr) return `«${m.exercise.name}»: ${restErr}`
    for (let j = 0; j < m.sets.length; j++) {
      const t = getSetTarget(m.sets[j])
      if (t.kg !== undefined && (!Number.isFinite(t.kg) || t.kg < 0)) {
        return `«${m.exercise.name}», serie ${j + 1}: el peso objetivo no puede ser negativo.`
      }
      if (t.reps !== undefined && (!Number.isFinite(t.reps) || t.reps < 1 || !Number.isInteger(t.reps))) {
        return `«${m.exercise.name}», serie ${j + 1}: las repeticiones deben ser un entero mayor o igual que 1.`
      }
      if (t.rpe !== undefined && (!Number.isFinite(t.rpe) || t.rpe < 0 || t.rpe > 10)) {
        return `«${m.exercise.name}», serie ${j + 1}: el esfuerzo debe estar entre 0 y 10.`
      }
    }
  }
  return null
}

export function sanitizeRoutineForSave(
  id: string | undefined,
  name: string,
  moves: Move[],
  created?: string,
): Routine {
  return {
    id: id || uid(),
    name: name.trim(),
    created: created || new Date().toISOString(),
    moves: moves.map((m) => {
      const alts = (m.alternatives || [])
        .filter((a, idx, arr) => !same(a, m.exercise) && arr.findIndex((x) => same(x, a)) === idx)
        .slice(0, MAX_ALTERNATIVES)
      const rest = cleanRest(m.rest)
      return {
        exercise: m.exercise,
        sets: m.sets.map((s) => {
          const target = cleanEntry(getSetTarget(s))
          return { id: s.id || uid(), type: s.type, ...(target ? { target } : {}) }
        }),
        ...(alts.length ? { alternatives: alts } : {}),
        ...(m.restSeconds !== undefined ? { restSeconds: Math.round(m.restSeconds) } : {}),
        ...(rest ? { rest } : {}),
      }
    }),
  }
}

// ---------------------------------------------------------------------------
// JSON Exchange (Routines §4 & Single-use §3)
// ---------------------------------------------------------------------------

export const ROUTINE_EXAMPLE_JSON = JSON.stringify(
  {
    routines: [
      {
        name: 'Empuje A',
        moves: [
          {
            exercise: 'Press de banca',
            alternatives: ['Press plano mancuernas', 'Press plano máquina'],
            rest: { W: 60, R: 150, F: 180 },
            sets: [
              { type: 'W', kg: 40, reps: 10 },
              { type: 'R', kg: 75, reps: 8, rpe: 8 },
              { type: 'R', kg: 75, reps: 8, rpe: 8.5 },
              { type: 'F', kg: 70, reps: 10, rpe: 9.5 },
            ],
          },
          {
            exercise: 'Press militar mancuernas',
            restSeconds: 120,
            sets: [
              { type: 'R', kg: 20, reps: 10, rpe: 8 },
              { type: 'R', kg: 20, reps: 10, rpe: 8.5 },
              { type: 'R', kg: 20, reps: 10, rpe: 9 },
            ],
          },
          {
            exercise: 'Elevaciones laterales',
            sets: [
              { type: 'R', kg: 10, reps: 14, rpe: 8.5 },
              { type: 'R', kg: 10, reps: 14, rpe: 9 },
            ],
          },
        ],
      },
    ],
  },
  null,
  2,
)

export const SINGLE_EXAMPLE_JSON = JSON.stringify(
  {
    name: 'Sesión exprés tren superior',
    moves: [
      {
        exercise: 'Press inclinado mancuernas',
        sets: [
          { type: 'W', kg: 18, reps: 12 },
          { type: 'R', kg: 28, reps: 10, rpe: 8 },
          { type: 'R', kg: 28, reps: 10, rpe: 9 },
        ],
      },
      {
        exercise: 'Jalón al pecho',
        alternatives: ['Dominadas'],
        sets: [
          { type: 'R', kg: 55, reps: 10, rpe: 8 },
          { type: 'R', kg: 55, reps: 10, rpe: 8.5 },
          { type: 'R', kg: 55, reps: 10, rpe: 9 },
        ],
      },
      {
        exercise: 'Curl martillo',
        sets: [
          { type: 'R', kg: 14, reps: 12, rpe: 8.5 },
          { type: 'R', kg: 14, reps: 12, rpe: 9 },
        ],
      },
    ],
  },
  null,
  2,
)

export const JSON_DICTIONARY: { field: string; type: string; desc: string }[] = [
  {
    field: 'routines',
    type: 'Array',
    desc: 'Lista de rutinas. También se acepta una rutina única o una lista directa.',
  },
  { field: 'name', type: 'string', desc: 'Nombre de la rutina o sesión puntual.' },
  { field: 'moves (o exercises)', type: 'Array', desc: 'Lista ordenada de ejercicios de la rutina.' },
  {
    field: 'exercise',
    type: 'string | object',
    desc: 'Nombre o ID de biblioteca, u objeto { name, muscle, equipment, rest }.',
  },
  {
    field: 'muscle / equipment',
    type: 'string (opc.)',
    desc: 'Grupo muscular y material si se crea un ejercicio propio nuevo.',
  },
  {
    field: 'alternatives',
    type: 'Array (máx. 4)',
    desc: 'Ejercicios alternativos distintos al principal (nombre, ID u objeto).',
  },
  {
    field: 'sets',
    type: 'Array | number',
    desc: 'Series con { type: W|R|F, kg, reps, rpe o rir } o número entero de series R.',
  },
  {
    field: 'restSeconds',
    type: '15–600 (opc.)',
    desc: 'Descanso fijo en segundos para todo el ejercicio en esta rutina.',
  },
  {
    field: 'rest',
    type: '{ W, R, F, D }',
    desc: 'Descansos por tipo de serie en segundos (enteros de 15 a 600).',
  },
]

export function exportRoutinesJson(routines: Routine[]): string {
  const payload = {
    routines: routines.map((r) => ({
      name: r.name,
      moves: r.moves.map((m) => ({
        exercise: m.exercise.name,
        id: m.exercise.id,
        muscle: m.exercise.muscle,
        equipment: m.exercise.equipment,
        ...(m.alternatives?.length ? { alternatives: m.alternatives.map((a) => a.name) } : {}),
        ...(m.restSeconds !== undefined ? { restSeconds: m.restSeconds } : {}),
        ...(m.rest && Object.keys(m.rest).length ? { rest: m.rest } : {}),
        sets: m.sets.map((s) => {
          const t = getSetTarget(s)
          return {
            type: s.type,
            ...(t.kg !== undefined ? { kg: t.kg } : {}),
            ...(t.reps !== undefined ? { reps: t.reps } : {}),
            ...(t.rpe !== undefined ? { rpe: t.rpe } : {}),
          }
        }),
      })),
    })),
  }
  return JSON.stringify(payload, null, 2)
}

export interface ParsedRoutinesOk {
  ok: true
  routines: Routine[]
  createdExercises: Exercise[]
  matchedCount: number
  warnings: string[]
}

export interface ParsedError {
  ok: false
  error: string
}

export type ParseRoutinesResult = ParsedRoutinesOk | ParsedError

export interface ParseSingleOk {
  ok: true
  routine: Routine
  matchedCount: number
  createdCount: number
  estimatedMinutes: number
  warnings: string[]
}

export type ParseSingleResult = ParseSingleOk | ParsedError

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function parseKind(raw: unknown): Kind {
  if (typeof raw === 'string') {
    const u = raw.trim().toUpperCase()
    if (u === 'W' || u === 'WARMUP' || u === 'CALENTAMIENTO') return 'W'
    if (u === 'F' || u === 'FAILURE' || u === 'FALLO') return 'F'
  }
  return 'R'
}

function parseOptionalNumber(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined
  const n = typeof raw === 'number' ? raw : Number(raw)
  return Number.isFinite(n) ? n : Number.NaN
}

function parseRestObject(raw: unknown, label: string): { rest?: Rest; error?: string } {
  if (raw === undefined || raw === null) return {}
  if (!isRecord(raw)) return { error: `${label}: el campo rest debe ser un objeto con claves W, R, F o D.` }
  const out: Rest = {}
  for (const k of REST_KEYS) {
    const v = parseOptionalNumber(raw[k] ?? raw[k.toLowerCase()])
    if (v === undefined) continue
    const err = validateRestValue(v)
    if (err) return { error: `${label} (${k}): ${err}` }
    out[k] = v
  }
  return { rest: cleanRest(out) }
}

function resolveOrCreate(
  rawRef: unknown,
  fallbackMuscle: unknown,
  fallbackEquipment: unknown,
  existingCustom: Exercise[],
  createdMap: Map<string, Exercise>,
): { exercise: Exercise; matched: boolean; error?: string } {
  let id: string | undefined
  let name = ''
  let muscleRaw = typeof fallbackMuscle === 'string' ? fallbackMuscle : undefined
  let equipRaw = typeof fallbackEquipment === 'string' ? fallbackEquipment : undefined
  let restRaw: unknown

  if (typeof rawRef === 'string') {
    name = rawRef.trim()
  } else if (isRecord(rawRef)) {
    if (typeof rawRef.id === 'string' && rawRef.id.trim()) id = rawRef.id.trim()
    if (typeof rawRef.name === 'string') name = rawRef.name.trim()
    if (typeof rawRef.muscle === 'string') muscleRaw = rawRef.muscle
    if (typeof rawRef.equipment === 'string') equipRaw = rawRef.equipment
    restRaw = rawRef.rest
  }

  if (!name && !id) {
    return {
      exercise: { id: '', name: '', muscle: 'Core', equipment: 'Otro' },
      matched: false,
      error: 'Falta el nombre del ejercicio.',
    }
  }

  const found = findExerciseInLibrary({ id, name }, existingCustom)
  if (found) return { exercise: found, matched: true }

  const key = norm(name || id || '')
  if (!key)
    return {
      exercise: { id: '', name: '', muscle: 'Core', equipment: 'Otro' },
      matched: false,
      error: 'Nombre de ejercicio no válido.',
    }

  const prevCreated = createdMap.get(key)
  if (prevCreated) return { exercise: prevCreated, matched: false }

  const parsedRest = parseRestObject(restRaw, name || 'Ejercicio')
  if (parsedRest.error) {
    return {
      exercise: { id: '', name: '', muscle: 'Core', equipment: 'Otro' },
      matched: false,
      error: parsedRest.error,
    }
  }

  const created: Exercise = {
    id: uid(),
    name: (name || id || '').trim().slice(0, MAX_EXERCISE_NAME),
    muscle: normalizeMuscle(muscleRaw),
    equipment: normalizeEquipment(equipRaw),
    ...(parsedRest.rest ? { rest: parsedRest.rest } : {}),
  }
  createdMap.set(key, created)
  return { exercise: created, matched: false }
}

function parseSetsList(
  rawSets: unknown,
  label: string,
  warnings: string[],
): { sets?: SetRow[]; error?: string } {
  if (rawSets === undefined || rawSets === null) {
    warnings.push(`${label}: sin series definidas, se añadieron 3 series efectivas.`)
    return { sets: [createDefaultSet('R'), createDefaultSet('R'), createDefaultSet('R')] }
  }
  if (typeof rawSets === 'number') {
    if (!Number.isInteger(rawSets) || rawSets < 1 || rawSets > 30) {
      return { error: `${label}: el número de series debe ser un entero entre 1 y 30.` }
    }
    return { sets: Array.from({ length: rawSets }, () => createDefaultSet('R')) }
  }
  if (!Array.isArray(rawSets) || rawSets.length === 0) {
    return { error: `${label}: debe incluir al menos una serie.` }
  }
  const sets: SetRow[] = []
  for (let i = 0; i < rawSets.length; i++) {
    const item = rawSets[i]
    if (!isRecord(item)) return { error: `${label}, serie ${i + 1}: formato de serie no válido.` }
    const srcTarget = isRecord(item.target) ? item.target : item
    const type = parseKind(item.type)
    const kg = parseOptionalNumber(srcTarget.kg ?? srcTarget.weight ?? item.kg ?? item.weight)
    const reps = parseOptionalNumber(srcTarget.reps ?? item.reps)
    const rpeRaw = parseOptionalNumber(srcTarget.rpe ?? item.rpe)
    const rirRaw = parseOptionalNumber(srcTarget.rir ?? item.rir)

    if (kg !== undefined && (Number.isNaN(kg) || kg < 0)) {
      return { error: `${label}, serie ${i + 1}: kg debe ser un número mayor o igual que 0.` }
    }
    if (reps !== undefined && (Number.isNaN(reps) || !Number.isInteger(reps) || reps < 1)) {
      return { error: `${label}, serie ${i + 1}: reps debe ser un entero positivo.` }
    }
    let rpe = rpeRaw
    if (rpe === undefined && rirRaw !== undefined) {
      if (Number.isNaN(rirRaw) || rirRaw < 0 || rirRaw > 10) {
        return { error: `${label}, serie ${i + 1}: rir debe estar entre 0 y 10.` }
      }
      rpe = Math.round((10 - rirRaw) * 10) / 10
    }
    if (rpe !== undefined && (Number.isNaN(rpe) || rpe < 0 || rpe > 10)) {
      return { error: `${label}, serie ${i + 1}: rpe debe estar entre 0 y 10.` }
    }
    const target = cleanEntry({ kg, reps, rpe })
    sets.push({ id: uid(), type, ...(target ? { target } : {}) })
  }
  return { sets }
}

export function parseRoutinesJson(text: string, custom: Exercise[]): ParseRoutinesResult {
  const trimmed = text.trim()
  if (!trimmed) return { ok: false, error: 'Pega un JSON antes de continuar.' }
  let raw: unknown
  try {
    raw = JSON.parse(trimmed)
  } catch {
    return { ok: false, error: 'El formato JSON no es válido. Revisa comillas, comas y llaves.' }
  }

  let rawRoutines: unknown[] = []
  if (Array.isArray(raw)) {
    const looksLikeMoves =
      raw.length > 0 &&
      raw.every(
        (x) => isRecord(x) && ('exercise' in x || 'sets' in x) && !('moves' in x) && !('exercises' in x),
      )
    rawRoutines = looksLikeMoves ? [{ name: 'Rutina importada', moves: raw }] : raw
  } else if (isRecord(raw)) {
    if (Array.isArray(raw.routines)) {
      rawRoutines = raw.routines
    } else if (Array.isArray(raw.moves) || Array.isArray(raw.exercises)) {
      rawRoutines = [raw]
    } else {
      return { ok: false, error: 'No se encontró ninguna rutina ni lista de ejercicios en el JSON.' }
    }
  } else {
    return { ok: false, error: 'El JSON debe contener un objeto o una lista de rutinas.' }
  }

  if (!rawRoutines.length) {
    return { ok: false, error: 'La lista de rutinas está vacía.' }
  }

  const createdMap = new Map<string, Exercise>()
  const warnings: string[] = []
  const routines: Routine[] = []
  let matchedCount = 0

  for (let rIdx = 0; rIdx < rawRoutines.length; rIdx++) {
    const rr = rawRoutines[rIdx]
    if (!isRecord(rr)) return { ok: false, error: `Rutina #${rIdx + 1}: formato no válido.` }
    const routineName =
      typeof rr.name === 'string' && rr.name.trim()
        ? rr.name.trim().slice(0, 80)
        : `Rutina importada ${rIdx + 1}`
    const rawMoves = Array.isArray(rr.moves) ? rr.moves : Array.isArray(rr.exercises) ? rr.exercises : null
    if (!rawMoves || rawMoves.length === 0) {
      return { ok: false, error: `«${routineName}» no contiene ejercicios válidos aprovechables.` }
    }

    const moves: Move[] = []
    for (let mIdx = 0; mIdx < rawMoves.length; mIdx++) {
      const rm = rawMoves[mIdx]
      if (!isRecord(rm))
        return { ok: false, error: `«${routineName}», ejercicio #${mIdx + 1}: formato no válido.` }
      const exRef =
        rm.exercise !== undefined
          ? rm.exercise
          : { id: rm.id, name: rm.name, muscle: rm.muscle, equipment: rm.equipment }
      const resolved = resolveOrCreate(exRef, rm.muscle, rm.equipment, custom, createdMap)
      if (resolved.error)
        return { ok: false, error: `«${routineName}», ejercicio #${mIdx + 1}: ${resolved.error}` }
      if (resolved.matched) matchedCount++

      const setsParsed = parseSetsList(rm.sets, `«${routineName}» · ${resolved.exercise.name}`, warnings)
      if (setsParsed.error || !setsParsed.sets)
        return { ok: false, error: setsParsed.error || 'Series no válidas.' }

      let restSeconds: number | undefined
      if (rm.restSeconds !== undefined && rm.restSeconds !== null) {
        const n = parseOptionalNumber(rm.restSeconds)
        const err = validateRestValue(n)
        if (err) return { ok: false, error: `«${routineName}» · ${resolved.exercise.name}: ${err}` }
        restSeconds = n
      }

      const restObj = parseRestObject(rm.rest, `«${routineName}» · ${resolved.exercise.name}`)
      if (restObj.error) return { ok: false, error: restObj.error }

      const alternatives: Exercise[] = []
      if (Array.isArray(rm.alternatives)) {
        for (const rawAlt of rm.alternatives) {
          const altRes = resolveOrCreate(
            rawAlt,
            resolved.exercise.muscle,
            resolved.exercise.equipment,
            custom,
            createdMap,
          )
          if (altRes.error) continue
          if (same(altRes.exercise, resolved.exercise)) continue
          if (alternatives.some((a) => same(a, altRes.exercise))) continue
          if (alternatives.length >= MAX_ALTERNATIVES) {
            warnings.push(
              `${resolved.exercise.name}: solo se conservan hasta ${MAX_ALTERNATIVES} alternativas.`,
            )
            break
          }
          if (altRes.matched) matchedCount++
          alternatives.push(altRes.exercise)
        }
      }

      moves.push({
        exercise: resolved.exercise,
        sets: setsParsed.sets,
        ...(alternatives.length ? { alternatives } : {}),
        ...(restSeconds !== undefined ? { restSeconds } : {}),
        ...(restObj.rest ? { rest: restObj.rest } : {}),
      })
    }

    if (!moves.length) {
      return { ok: false, error: `«${routineName}» no tiene ejercicios aprovechables.` }
    }

    routines.push({
      id: uid(),
      name: routineName,
      created: new Date().toISOString(),
      moves,
    })
  }

  return {
    ok: true,
    routines,
    createdExercises: [...createdMap.values()],
    matchedCount,
    warnings,
  }
}

export function applyRoutinesImport(
  existingRoutines: Routine[],
  existingCustom: Exercise[],
  parsed: ParsedRoutinesOk,
  mode: 'add' | 'replace',
  targetRoutineId?: string,
): { routines: Routine[]; custom: Exercise[]; summary: string } | { error: string } {
  const mergedCustom = [...existingCustom]
  for (const ex of parsed.createdExercises) {
    if (!mergedCustom.some((c) => same(c, ex))) mergedCustom.push(ex)
  }

  if (mode === 'replace') {
    if (!targetRoutineId)
      return { error: 'Selecciona la rutina de destino cuyos ejercicios quieres sustituir.' }
    const idx = existingRoutines.findIndex((r) => r.id === targetRoutineId)
    if (idx < 0) return { error: 'La rutina de destino ya no existe.' }
    const source = parsed.routines[0]
    if (!source || !source.moves.length)
      return { error: 'El JSON no contiene ejercicios válidos para sustituir.' }
    const nextRoutines = existingRoutines.map((r, i) => (i === idx ? { ...r, moves: source.moves } : r))
    const extra = parsed.createdExercises.length
      ? ` (+${parsed.createdExercises.length} ejercicio${parsed.createdExercises.length > 1 ? 's' : ''} propio${parsed.createdExercises.length > 1 ? 's' : ''})`
      : ''
    return {
      routines: nextRoutines,
      custom: mergedCustom,
      summary: `Ejercicios de «${existingRoutines[idx].name}» sustituidos${extra}.`,
    }
  }

  const nextRoutines = [...existingRoutines, ...parsed.routines]
  const extra = parsed.createdExercises.length
    ? ` y ${parsed.createdExercises.length} ejercicio${parsed.createdExercises.length > 1 ? 's' : ''} propio${parsed.createdExercises.length > 1 ? 's' : ''}`
    : ''
  return {
    routines: nextRoutines,
    custom: mergedCustom,
    summary: `${parsed.routines.length} rutina${parsed.routines.length > 1 ? 's' : ''} incorporada${parsed.routines.length > 1 ? 's' : ''}${extra}.`,
  }
}

export function parseSingleWorkoutJson(text: string, custom: Exercise[]): ParseSingleResult {
  const parsed = parseRoutinesJson(text, custom)
  if (!parsed.ok) return parsed
  const first = parsed.routines[0]
  if (!first || !first.moves.length) {
    return { ok: false, error: 'El JSON no contiene ejercicios válidos aprovechables.' }
  }
  const warnings = [...parsed.warnings]
  if (parsed.routines.length > 1) {
    warnings.push('El JSON contiene varias rutinas; se usará únicamente la primera para la sesión puntual.')
  }
  return {
    ok: true,
    routine: { ...first, id: `once-${uid()}` },
    matchedCount: parsed.matchedCount,
    createdCount: parsed.createdExercises.length,
    estimatedMinutes: estimate(first),
    warnings,
  }
}

// ---------------------------------------------------------------------------
// Weekly Plan & Versioning (§4 Ciclo semanal)
// ---------------------------------------------------------------------------

export function emptyWeek(): Week {
  return { days: Array(7).fill(null), deload: false }
}

export function normalizeWeek(w?: Partial<Week>): Week {
  return {
    days: Array.from({ length: 7 }, (_, i) => {
      const v = w?.days?.[i]
      return typeof v === 'string' && v.trim() ? v : null
    }),
    deload: Boolean(w?.deload),
  }
}

export function cloneCycle(c: Cycle, refDate = today()): Cycle {
  const weeks =
    Array.isArray(c.weeks) && c.weeks.length ? c.weeks.slice(0, MAX_WEEKS).map(normalizeWeek) : [emptyWeek()]
  const manual =
    typeof c.manual === 'number' && Number.isInteger(c.manual) && c.manual >= 0 && c.manual < weeks.length
      ? c.manual
      : undefined
  return {
    weeks,
    start: c.start || refDate,
    ...(manual !== undefined ? { manual } : {}),
  }
}

export function ensurePlan(plan: Plan | undefined, refDate = today()): Plan {
  if (!plan || !Array.isArray(plan.weeks) || plan.weeks.length === 0) {
    return {
      id: plan?.id || 'main',
      start: plan?.start || refDate,
      weeks: [emptyWeek()],
      ...(plan?.pending
        ? { pending: { from: plan.pending.from, cycle: cloneCycle(plan.pending.cycle, refDate) } }
        : {}),
    }
  }
  const cycle = cloneCycle(plan, refDate)
  return {
    id: plan.id || 'main',
    ...cycle,
    ...(plan.pending
      ? { pending: { from: plan.pending.from, cycle: cloneCycle(plan.pending.cycle, refDate) } }
      : {}),
  }
}

export function countScheduledDays(week: Week | undefined): number {
  if (!week) return 0
  return week.days.filter((d) => typeof d === 'string' && d.trim().length > 0).length
}

export function isPlanEmpty(cycle: Cycle): boolean {
  return cycle.weeks.every((w) => countScheduledDays(w) === 0)
}

export function nextMonday(refDate = today()): string {
  return add(monday(refDate), 7)
}

export function cyclesEqual(a: Cycle, b: Cycle): boolean {
  if (a.start !== b.start) return false
  if ((a.manual ?? undefined) !== (b.manual ?? undefined)) return false
  if (a.weeks.length !== b.weeks.length) return false
  for (let i = 0; i < a.weeks.length; i++) {
    if (a.weeks[i].deload !== b.weeks[i].deload) return false
    for (let d = 0; d < 7; d++) {
      if ((a.weeks[i].days[d] ?? null) !== (b.weeks[i].days[d] ?? null)) return false
    }
  }
  return true
}

export function resizeCycleWeeks(cycle: Cycle, nextCount: number): Cycle {
  const count = Math.max(MIN_WEEKS, Math.min(MAX_WEEKS, Math.round(nextCount)))
  const weeks = cycle.weeks.slice(0, count).map(normalizeWeek)
  while (weeks.length < count) weeks.push(emptyWeek())
  const manual = cycle.manual !== undefined ? Math.min(cycle.manual, count - 1) : undefined
  return {
    weeks,
    start: cycle.start,
    ...(manual !== undefined ? { manual } : {}),
  }
}

export function duplicateWeekInCycle(cycle: Cycle, index: number): Cycle {
  if (cycle.weeks.length >= MAX_WEEKS || index < 0 || index >= cycle.weeks.length) return cycle
  const copy = normalizeWeek(cycle.weeks[index])
  const weeks = [...cycle.weeks.slice(0, index + 1), copy, ...cycle.weeks.slice(index + 1)]
  return {
    weeks,
    start: cycle.start,
    ...(cycle.manual !== undefined ? { manual: cycle.manual } : {}),
  }
}

export function recordPlanHistory(
  history: PlanHistoryEntry[] | undefined,
  prevPlan: Plan,
  appliedCycle: Cycle,
  refDate = today(),
): PlanHistoryEntry[] {
  const effectiveFrom = monday(refDate)
  const list: PlanHistoryEntry[] = (history || []).map((h) => ({
    from: h.from,
    cycle: cloneCycle(h.cycle, refDate),
  }))

  if (list.length === 0 && !isPlanEmpty(prevPlan)) {
    const prevFrom = monday(prevPlan.start)
    if (prevFrom < effectiveFrom) {
      list.push({ from: prevFrom, cycle: cloneCycle(prevPlan, refDate) })
    }
  }

  const snapshot = cloneCycle(appliedCycle, refDate)
  const existingIdx = list.findIndex((h) => h.from === effectiveFrom)
  if (existingIdx >= 0) {
    list[existingIdx] = { from: effectiveFrom, cycle: snapshot }
  } else {
    list.push({ from: effectiveFrom, cycle: snapshot })
  }

  return list.sort((a, b) => a.from.localeCompare(b.from))
}

export interface PlanChangePreview {
  immediate: boolean
  effectiveFrom: string
  currentDays: number
  nextDays: number
  reason: string
}

export function previewPlanChange(
  currentPlan: Plan | undefined,
  nextCycleInput: Cycle,
  refDate = today(),
): PlanChangePreview {
  const current = ensurePlan(currentPlan, refDate)
  const nextCycle = cloneCycle(nextCycleInput, refDate)
  const curIdx = weekIndex(current, refDate)
  const nextIdx = weekIndex(nextCycle, refDate)
  const currentDays = countScheduledDays(current.weeks[curIdx])
  const nextDays = countScheduledDays(nextCycle.weeks[nextIdx])

  if (isPlanEmpty(current)) {
    return {
      immediate: true,
      effectiveFrom: monday(refDate),
      currentDays,
      nextDays,
      reason: 'Plan inicial: se aplicará desde esta semana.',
    }
  }

  if (currentDays === nextDays) {
    return {
      immediate: true,
      effectiveFrom: monday(refDate),
      currentDays,
      nextDays,
      reason: `Se mantienen ${nextDays} día${nextDays === 1 ? '' : 's'} programado${nextDays === 1 ? '' : 's'} esta semana: el cambio se aplica de inmediato.`,
    }
  }

  const from = nextMonday(refDate)
  return {
    immediate: false,
    effectiveFrom: from,
    currentDays,
    nextDays,
    reason: `Cambia de ${currentDays} a ${nextDays} día${nextDays === 1 ? '' : 's'} en la semana actual: quedará pendiente para el próximo lunes (${from}).`,
  }
}

export function applyPlanChange(
  currentPlan: Plan | undefined,
  nextCycleInput: Cycle,
  history: PlanHistoryEntry[] | undefined,
  refDate = today(),
): { plan: Plan; planHistory: PlanHistoryEntry[]; pending: boolean; message: string } {
  const current = ensurePlan(currentPlan, refDate)
  const nextCycle = cloneCycle(nextCycleInput, refDate)
  const preview = previewPlanChange(current, nextCycle, refDate)

  if (preview.immediate) {
    const plan: Plan = {
      id: current.id,
      ...nextCycle,
    }
    const planHistory = recordPlanHistory(history, current, nextCycle, refDate)
    return {
      plan,
      planHistory,
      pending: false,
      message: 'Plan actualizado para esta semana.',
    }
  }

  const plan: Plan = {
    ...current,
    pending: {
      from: preview.effectiveFrom,
      cycle: nextCycle,
    },
  }
  return {
    plan,
    planHistory: (history || []).map((h) => ({ from: h.from, cycle: cloneCycle(h.cycle, refDate) })),
    pending: true,
    message: `Cambio guardado como pendiente desde el lunes ${preview.effectiveFrom}.`,
  }
}

export function applyImmediateCycleUpdate(
  currentPlan: Plan | undefined,
  nextCycleInput: Cycle,
  history: PlanHistoryEntry[] | undefined,
  refDate = today(),
): { plan: Plan; planHistory: PlanHistoryEntry[] } {
  const current = ensurePlan(currentPlan, refDate)
  const nextCycle = cloneCycle(nextCycleInput, refDate)
  const plan: Plan = {
    id: current.id,
    ...nextCycle,
    ...(current.pending ? { pending: current.pending } : {}),
  }
  const planHistory = recordPlanHistory(history, current, nextCycle, refDate)
  return { plan, planHistory }
}

export function discardPendingPlan(currentPlan: Plan | undefined, refDate = today()): Plan {
  const current = ensurePlan(currentPlan, refDate)
  return {
    id: current.id,
    weeks: current.weeks,
    start: current.start,
    ...(current.manual !== undefined ? { manual: current.manual } : {}),
  }
}

export function createTemplate(name: string, cycle: Cycle, refDate = today()): Template {
  return {
    id: uid(),
    name: name.trim().slice(0, 60),
    cycle: cloneCycle(cycle, refDate),
  }
}

export function removeRoutineFromPlanAndTemplates(
  routineId: string,
  plan: Plan | undefined,
  templates: Template[],
  refDate = today(),
): { plan: Plan; templates: Template[] } {
  const cleanWeeks = (weeks: Week[]) =>
    weeks.map((w) => ({ ...w, days: w.days.map((d) => (d === routineId ? null : d)) }))
  const safePlan = ensurePlan(plan, refDate)
  const nextPlan: Plan = {
    ...safePlan,
    weeks: cleanWeeks(safePlan.weeks),
    ...(safePlan.pending
      ? {
          pending: {
            ...safePlan.pending,
            cycle: { ...safePlan.pending.cycle, weeks: cleanWeeks(safePlan.pending.cycle.weeks) },
          },
        }
      : {}),
  }
  const nextTemplates = templates.map((t) => ({
    ...t,
    cycle: { ...t.cycle, weeks: cleanWeeks(t.cycle.weeks) },
  }))
  return { plan: nextPlan, templates: nextTemplates }
}

export function countRoutineUsesInPlan(routineId: string, plan: Plan | undefined): number {
  if (!plan) return 0
  let count = 0
  for (const w of plan.weeks || []) {
    for (const d of w.days || []) if (d === routineId) count++
  }
  return count
}
