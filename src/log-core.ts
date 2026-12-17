import {
  type Cardio,
  type Entry,
  type Exercise,
  type Kind,
  type Move,
  type SetRow,
  type Workout,
  entries,
  minutes,
  modes,
  rm,
  same,
  sorted,
  uid,
  volume,
} from './model'

/* ---------- Descansos ---------- */
export const baseRest: Record<Kind | 'D', number> = { W: 60, D: 150, R: 120, F: 120 }
export const restKind = (s: Pick<SetRow, 'type' | 'drops'>): Kind | 'D' => (s.drops?.length ? 'D' : s.type)
/** Orden: duración explícita del ejercicio en la rutina → tipo en la rutina → biblioteca → base. */
export function restFor(move: Move, set: Pick<SetRow, 'type' | 'drops'>, library: Exercise[] = []): number {
  const k = restKind(set)
  const lib = library.find((e) => same(e, move.exercise))
  return move.restSeconds ?? move.rest?.[k] ?? lib?.rest?.[k] ?? move.exercise.rest?.[k] ?? baseRest[k]
}
export const clampRest = (n: number) => Math.max(15, Math.min(600, Math.round(n)))
export const clock = (sec: number) => {
  const s = Math.max(0, Math.round(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/* ---------- Esfuerzo ---------- */
export const rirToRpe = (rir: number) => 10 - rir
export const rpeToRir = (rpe: number) => 10 - rpe

/* ---------- Números ---------- */
export function parseNum(text: string): number | undefined | null {
  const t = text.trim().replace(',', '.')
  if (!t) return undefined
  if (!/^\d*\.?\d*$/.test(t) || t === '.') return null
  return Number(t)
}
export const hasValue = (e: Entry) => e.kg != null || e.reps != null || e.rpe != null
export const setLabel = (e: Entry) =>
  e.kg == null && e.reps == null ? '—' : `${e.kg ?? 0}×${e.reps ?? 0}${e.rpe != null ? ` @${e.rpe}` : ''}`

/* ---------- Historial ---------- */
export interface Previous {
  workout: Workout
  move: Move
}
/** Última sesión (distinta de la actual) donde aparece el ejercicio con algún valor. */
export function lastFor(workouts: Workout[], exercise: Exercise, excludeId?: string): Previous | undefined {
  for (const w of sorted(workouts)) {
    if (w.id === excludeId || w.cardio) continue
    const move = w.moves.find(
      (m) => same(m.exercise, exercise) && m.sets.some((s) => s.kg != null || s.reps != null),
    )
    if (move) return { workout: w, move }
  }
}
export interface Record_ {
  rm: number
  set: Entry
  date: string
}
/** Mejor máximo estimado previo (sin calentamientos). */
export function bestFor(workouts: Workout[], exercise: Exercise, excludeId?: string): Record_ | undefined {
  let best: Record_ | undefined
  for (const w of workouts) {
    if (w.id === excludeId || w.cardio) continue
    for (const m of w.moves) {
      if (!same(m.exercise, exercise)) continue
      for (const s of m.sets) {
        if (s.type === 'W') continue
        for (const e of entries(s)) {
          const v = rm(e)
          if (v > 0 && (!best || v > best.rm))
            best = { rm: v, set: { kg: e.kg, reps: e.reps, rpe: e.rpe }, date: w.date }
        }
      }
    }
  }
  return best
}
/** Hay marca si supera el mejor previo histórico y las series anteriores de la sesión. Sin historia, no. */
export function isRecord(set: SetRow, index: number, move: Move, history?: Record_): boolean {
  if (!history || set.type === 'W') return false
  const v = Math.max(0, ...entries(set).map(rm))
  if (v <= history.rm) return false
  const earlier = move.sets
    .slice(0, index)
    .filter((s) => s.type !== 'W')
    .flatMap(entries)
    .map(rm)
  return earlier.every((x) => v > x)
}

/* ---------- Progresión ---------- */
export interface Proposal {
  kg: number
  reps: number
  reason: string
}
export function progression(ref: Entry | undefined, targetReps = 10): Proposal | undefined {
  if (!ref || ref.kg == null || ref.reps == null) return
  if (ref.reps >= targetReps && ref.rpe != null && ref.rpe <= 8)
    return {
      kg: Math.round((ref.kg + 2.5) * 100) / 100,
      reps: ref.reps,
      reason: `Alcanzaste ${targetReps} repeticiones con esfuerzo controlado: sube 2,5 kg.`,
    }
  return { kg: ref.kg, reps: ref.reps + 1, reason: 'Mantén el peso y suma una repetición.' }
}
/** Serie de referencia: la mejor efectiva de la sesión previa (más peso, luego más reps). */
export function referenceSet(move: Move | undefined): Entry | undefined {
  const sets = (move?.sets || []).filter((s) => s.type !== 'W' && s.kg != null && s.reps != null)
  return sets.sort((a, b) => b.kg! - a.kg! || b.reps! - a.reps!)[0]
}

/* ---------- Discos y calentamiento ---------- */
export const plateSizes = [25, 20, 15, 10, 5, 2.5, 1.25]
export function plates(total: number, bar = 20): { side: number[]; rest: number } | null {
  if (!(total >= bar)) return null
  let left = Math.round(((total - bar) / 2) * 100) / 100
  const side: number[] = []
  for (const p of plateSizes)
    while (left + 1e-9 >= p) {
      side.push(p)
      left = Math.round((left - p) * 100) / 100
    }
  return { side, rest: left * 2 }
}
const round25 = (n: number) => Math.round(n / 2.5) * 2.5
export function warmups(work: number, bar = 20): Entry[] {
  if (!(work > 0)) return []
  const steps: [number, number][] = [
    [0, 10],
    [0.5, 8],
    [0.7, 5],
    [0.85, 3],
  ]
  const out: Entry[] = []
  for (const [p, reps] of steps) {
    const kg = p === 0 ? Math.min(bar, work) : Math.max(bar, round25(work * p))
    if (kg >= work || out.some((e) => e.kg === kg)) continue
    out.push({ kg, reps })
  }
  return out
}
export const firstWorkKg = (move: Move) => {
  const s = move.sets.find((x) => x.type !== 'W' && (x.kg ?? x.target?.kg) != null)
  return s?.kg ?? s?.target?.kg
}

/* ---------- Validación y normalización ---------- */
export function dropErrors(w: Pick<Workout, 'moves'>): string[] {
  const out: string[] = []
  w.moves.forEach((m) =>
    m.sets.forEach((s, i) =>
      s.drops?.forEach((d, j) => {
        const filled = [d.kg, d.reps].filter((v) => v != null).length
        if (filled === 1 || (filled === 0 && d.rpe != null))
          out.push(`${m.exercise.name}, serie ${i + 1}: completa la reducción ${j + 1}`)
      }),
    ),
  )
  return out
}
const filled = (e: Entry) => e.kg != null || e.reps != null
export function normalize(w: Workout, end = w.end): Workout {
  const moves = w.moves
    .map((m) => ({
      ...m,
      sets: m.sets
        .filter((s) => filled(s) || s.done)
        .map((s) => {
          const drops = (s.drops || []).filter(filled)
          const { drops: _d, ...rest } = s
          return drops.length && s.type !== 'W' ? { ...rest, drops } : rest
        }),
    }))
    .filter((m) => m.sets.length)
  const out = { ...w, end: w.end || end, moves }
  return { ...out, volume: volume(out) }
}
export const pending = (w: Pick<Workout, 'moves'>) =>
  w.moves.reduce((n, m) => n + m.sets.filter((s) => !s.done).length, 0)
export const doneCount = (w: Pick<Workout, 'moves'>) =>
  w.moves.reduce((n, m) => n + m.sets.filter((s) => s.done).length, 0)
export const blankSet = (type: Kind = 'R', target?: Entry): SetRow => ({
  id: uid(),
  type,
  ...(target ? { target } : {}),
})

/* ---------- Fusión a tres bandas ---------- */
function stable(v: unknown): string {
  if (v === undefined) return 'u'
  if (v === null || typeof v !== 'object') return JSON.stringify(v)
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']'
  const o = v as Record<string, unknown>
  return (
    '{' +
    Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => JSON.stringify(k) + ':' + stable(o[k]))
      .join(',') +
    '}'
  )
}
export const eq = (a: unknown, b: unknown) => stable(a) === stable(b)
const moveKeys = (ms: Move[]) => {
  const seen: Record<string, number> = {}
  return ms.map((m) => {
    const id = m.exercise.id
    seen[id] = (seen[id] || 0) + 1
    return `${id}#${seen[id]}`
  })
}
const byKey = (ms: Move[]) => {
  const k = moveKeys(ms)
  return new Map(ms.map((m, i) => [k[i], m]))
}

function mergeSets(base: SetRow[], local: SetRow[], remote: SetRow[]): { sets: SetRow[]; conflicts: number } {
  const B = new Map(base.map((s) => [s.id, s])),
    R = new Map(remote.map((s) => [s.id, s])),
    L = new Set(local.map((s) => s.id))
  let conflicts = 0
  const sets: SetRow[] = []
  for (const l of local) {
    const b = B.get(l.id),
      r = R.get(l.id)
    if (!b) {
      sets.push(l)
      continue
    }
    if (!r) {
      if (!eq(l, b)) {
        conflicts++
        sets.push(l)
      }
      continue
    }
    if (eq(l, b)) sets.push(r)
    else if (eq(r, b) || eq(l, r)) sets.push(l)
    else {
      conflicts++
      sets.push(l)
    }
  }
  for (const r of remote) {
    if (L.has(r.id)) continue
    const b = B.get(r.id)
    if (!b) sets.push(r)
    else if (!eq(r, b)) conflicts++
  }
  return { sets, conflicts }
}
function pick<T>(b: T, l: T, r: T, count: () => void): T {
  if (eq(l, b)) return r
  if (!eq(r, b) && !eq(l, r)) count()
  return l
}
/** Combina inicial, local y remota. Las series en conflicto conservan la versión local. */
export function merge3(
  base: Workout,
  local: Workout,
  remote: Workout | undefined,
): { workout: Workout; conflicts: number } {
  if (!remote || eq(remote, base)) return { workout: { ...local, volume: volume(local) }, conflicts: 0 }
  let conflicts = 0
  const c = () => {
    conflicts++
  }
  const out: Workout = { ...local }
  for (const f of ['name', 'date', 'start', 'end', 'notes', 'routineId', 'source'] as const)
    (out as unknown as Record<string, unknown>)[f] = pick(base[f], local[f], remote[f], c)
  const B = byKey(base.moves),
    R = byKey(remote.moves),
    lk = moveKeys(local.moves),
    L = new Set(lk)
  const moves: Move[] = []
  local.moves.forEach((l, i) => {
    const k = lk[i],
      b = B.get(k),
      r = R.get(k)
    if (!b) {
      if (r) {
        const m = mergeSets([], l.sets, r.sets)
        conflicts += m.conflicts
        moves.push({ ...l, sets: m.sets })
      } else moves.push(l)
      return
    }
    if (!r) {
      if (!eq(l, b)) {
        c()
        moves.push(l)
      }
      return
    }
    const m = mergeSets(b.sets, l.sets, r.sets)
    conflicts += m.conflicts
    moves.push({
      ...l,
      exercise: pick(b.exercise, l.exercise, r.exercise, c),
      alternatives: pick(b.alternatives, l.alternatives, r.alternatives, c),
      restSeconds: pick(b.restSeconds, l.restSeconds, r.restSeconds, c),
      rest: pick(b.rest, l.rest, r.rest, c),
      sets: m.sets,
    })
  })
  moveKeys(remote.moves).forEach((k, i) => {
    if (L.has(k)) return
    const b = B.get(k),
      r = remote.moves[i]
    if (!b) moves.push(r)
    else if (!eq(r, b)) c()
  })
  out.moves = moves.map((m) => {
    const x = { ...m }
    ;(['alternatives', 'restSeconds', 'rest'] as const).forEach((f) => {
      if (x[f] === undefined) delete x[f]
    })
    return x
  })
  return { workout: { ...out, volume: volume(out) }, conflicts }
}

/* ---------- Cardio ---------- */
export type CardioForm = {
  mode: Cardio['mode']
  minutes: string
  km: string
  kcal: string
  bpm: string
  steps: string
}
type Field = Exclude<keyof CardioForm, 'mode'>
export const cardioRules: Record<
  Field,
  { min: number; max: number; required?: boolean; int?: boolean; label: string; unit: string }
> = {
  minutes: { min: 1, max: 1440, required: true, int: true, label: 'Duración', unit: 'min' },
  km: { min: 0, max: 500, label: 'Distancia', unit: 'km' },
  kcal: { min: 0, max: 10000, int: true, label: 'Energía', unit: 'kcal' },
  bpm: { min: 30, max: 250, int: true, label: 'Frecuencia cardíaca', unit: 'lpm' },
  steps: { min: 0, max: 200000, int: true, label: 'Pasos', unit: 'pasos' },
}
export function cardioErrors(f: CardioForm): Partial<Record<keyof CardioForm, string>> {
  const out: Partial<Record<keyof CardioForm, string>> = {}
  if (!modes.includes(f.mode)) out.mode = 'Elige una modalidad'
  for (const k of Object.keys(cardioRules) as Field[]) {
    const r = cardioRules[k],
      v = parseNum(f[k])
    if (v === undefined) {
      if (r.required) out[k] = `${r.label} obligatoria`
      continue
    }
    if (v === null || (r.int && !Number.isInteger(v)))
      out[k] = r.int ? 'Usa un número entero' : 'Número no válido'
    else if (v < r.min || v > r.max)
      out[k] = `Entre ${r.min.toLocaleString('es-ES')} y ${r.max.toLocaleString('es-ES')} ${r.unit}`
  }
  return out
}
export function toCardio(f: CardioForm): Cardio {
  const c: Cardio = { mode: f.mode, minutes: Number(parseNum(f.minutes)) }
  for (const k of ['km', 'kcal', 'bpm', 'steps'] as const) {
    const v = parseNum(f[k])
    if (typeof v === 'number') c[k] = v
  }
  return c
}
export const fromCardio = (c?: Cardio): CardioForm => ({
  mode: c?.mode ?? 'Correr',
  minutes: c?.minutes != null ? String(c.minutes) : '',
  km: c?.km != null ? String(c.km).replace('.', ',') : '',
  kcal: c?.kcal != null ? String(c.kcal) : '',
  bpm: c?.bpm != null ? String(c.bpm) : '',
  steps: c?.steps != null ? String(c.steps) : '',
})
export const endTime = (start: string, mins: number) => {
  const t = (minutes(start) + Math.round(mins)) % 1440
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}
export const pace = (mins: number, km?: number) => {
  if (!km || !mins) return
  const p = mins / km
  const m = Math.floor(p),
    s = Math.round((p - m) * 60)
  return s === 60 ? `${m + 1}:00` : `${m}:${String(s).padStart(2, '0')}`
}
