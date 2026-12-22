import {
  type Data,
  type Workout,
  type Exercise,
  type SetRow,
  type Entry,
  type Cardio,
  norm,
  tonnage,
  rm,
  duration,
  weekday,
  monday,
  add,
  today,
  goal,
  weekIndex,
  dateOf,
  fmt,
  num,
  volume,
} from './model'
import { streak } from './metrics'

/* ---------- utilidades ---------- */
export const isStrength = (w: Workout) => !w.cardio
export const effective = (s: SetRow) => s.type !== 'W'
export const filled = (e: Entry) => !!e.reps && e.reps > 0
export const diffDays = (from: string, to: string) => Math.round((+dateOf(to) - +dateOf(from)) / 86400000)
export const asc = (ws: Workout[]) =>
  [...ws].sort((a, b) => (a.date + (a.start || '')).localeCompare(b.date + (b.start || '')))
export const hm = (min: number) => {
  const h = Math.floor(min / 60),
    m = Math.round(min % 60)
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`
}
export const tons = (kg: number) => (kg >= 1000 ? `${num(kg / 1000, 1)} t` : `${num(kg, 0)} kg`)
const memo = <T>(fn: (d: Data) => T) => {
  const cache = new WeakMap<Data, T>()
  return (d: Data) => {
    let v = cache.get(d)
    if (v === undefined) {
      v = fn(d)
      cache.set(d, v)
    }
    return v
  }
}
const has = (e: Exercise, ...words: string[]) => {
  const n = norm(e.name)
  return words.some((w) => n.includes(w))
}

export const basics = {
  bench: (e: Exercise) =>
    e.id === 'bench-press' ||
    (has(e, 'press de banca', 'press banca', 'bench press') && !has(e, 'inclin', 'mancuern', 'maquina')),
  squat: (e: Exercise) =>
    e.id === 'squat' ||
    (has(e, 'sentadilla', 'squat') && !has(e, 'bulgara', 'goblet', 'hack', 'maquina', 'smith')),
  deadlift: (e: Exercise) => has(e, 'peso muerto', 'deadlift'),
  ohp: (e: Exercise) =>
    e.id === 'overhead-press' ||
    (has(e, 'press militar', 'overhead press') && !has(e, 'mancuern', 'maquina', 'sentado')),
  pull: (e: Exercise) => e.id === 'pull-ups' || has(e, 'dominada', 'pull up', 'chin up'),
  row: (e: Exercise) => e.id === 'barbell-row' || has(e, 'remo con barra', 'pendlay'),
  dip: (e: Exercise) => has(e, 'fondos', 'dips'),
}
export const bigThree = [
  { id: 'squat', label: 'Sentadilla', test: basics.squat },
  { id: 'bench', label: 'Banca', test: basics.bench },
  { id: 'deadlift', label: 'Peso muerto', test: basics.deadlift },
] as const

/* ---------- fuerza por ejercicio ---------- */
export interface LiftSession {
  workout: string
  date: string
  kg: number
  reps: number
  e1rm: number
  volume: number
  sets: number
}
export interface RangeRecord {
  kg: number
  reps: number
  date: string
}
export interface Lift {
  key: string
  name: string
  muscle: string
  exercise: Exercise
  sessions: LiftSession[]
  records: (RangeRecord | null)[]
}
export interface PR {
  workout: string
  date: string
  key: string
  name: string
  e1rm: number
  previous: number
}
export const ranges = [
  { label: '1–3 reps', min: 1, max: 3 },
  { label: '4–8 reps', min: 4, max: 8 },
  { label: '9+ reps', min: 9, max: Infinity },
]

export function keyer() {
  const ids = new Map<string, string>(),
    names = new Map<string, string>()
  return (e: Exercise) => {
    const n = norm(e.name)
    const k = (e.id && ids.get(e.id)) || names.get(n) || e.id || n
    if (e.id) ids.set(e.id, k)
    names.set(n, k)
    return k
  }
}

export const analyze = memo((data: Data) => {
  const key = keyer(),
    map = new Map<string, Lift>(),
    prs: PR[] = []
  for (const w of asc(data.workouts.filter(isStrength))) {
    const per = new Map<string, LiftSession>()
    for (const m of w.moves) {
      const k = key(m.exercise)
      let lift = map.get(k)
      if (!lift) {
        lift = {
          key: k,
          name: m.exercise.name,
          muscle: m.exercise.muscle,
          exercise: m.exercise,
          sessions: [],
          records: ranges.map(() => null),
        }
        map.set(k, lift)
      }
      lift.name = m.exercise.name
      lift.muscle = m.exercise.muscle
      lift.exercise = m.exercise
      let s = per.get(k)
      if (!s) {
        s = { workout: w.id, date: w.date, kg: 0, reps: 0, e1rm: 0, volume: 0, sets: 0 }
        per.set(k, s)
      }
      for (const set of m.sets) {
        s.volume += tonnage(set)
        if (!effective(set) || !filled(set)) continue
        const kg = set.kg || 0,
          reps = set.reps || 0
        s.sets++
        if (kg > s.kg || (kg === s.kg && reps > s.reps)) {
          s.kg = kg
          s.reps = reps
        }
        s.e1rm = Math.max(s.e1rm, rm(set))
        const r = ranges.findIndex((x) => reps >= x.min && reps <= x.max),
          cur = lift.records[r]
        if (kg > 0 && (!cur || kg > cur.kg || (kg === cur.kg && reps > cur.reps)))
          lift.records[r] = { kg, reps, date: w.date }
      }
    }
    for (const [k, s] of per) {
      const lift = map.get(k)!
      const previous = Math.max(0, ...lift.sessions.map((x) => x.e1rm))
      if (previous > 0 && s.e1rm > previous)
        prs.push({ workout: w.id, date: w.date, key: k, name: lift.name, e1rm: s.e1rm, previous })
      if (s.sets > 0 || s.volume > 0) lift.sessions.push(s)
    }
  }
  const lifts = [...map.values()]
    .filter((l) => l.sessions.length)
    .sort(
      (a, b) =>
        b.sessions.at(-1)!.date.localeCompare(a.sessions.at(-1)!.date) || a.name.localeCompare(b.name),
    )
  return { lifts, prs }
})

export function liftSummary(l: Lift) {
  return {
    kg: Math.max(0, ...l.sessions.map((s) => s.kg)),
    e1rm: Math.max(0, ...l.sessions.map((s) => s.e1rm)),
    volume: l.sessions.reduce((n, s) => n + s.volume, 0),
    sessions: l.sessions.length,
    last: l.sessions.at(-1)?.date,
  }
}

/* ---------- cardio ---------- */
export type CardioFilter = Cardio['mode'] | 'Todas'
export function cardioStats(data: Data, mode: CardioFilter = 'Todas') {
  const list = data.workouts
    .filter((w) => w.cardio && (mode === 'Todas' || w.cardio.mode === mode))
    .sort((a, b) => (b.date + (b.start || '')).localeCompare(a.date + (a.start || '')))
  const sum = (f: (c: Cardio) => number | undefined) => list.reduce((n, w) => n + (f(w.cardio!) || 0), 0)
  return {
    list,
    sessions: list.length,
    minutes: sum((c) => c.minutes),
    km: sum((c) => c.km),
    kcal: sum((c) => c.kcal),
    steps: sum((c) => c.steps),
  }
}

/* ---------- peso y fuerza relativa ---------- */
export function nearestWeight(data: Data, date: string) {
  let best: number | undefined,
    dist = Infinity
  for (const w of data.weights) {
    const d = Math.abs(diffDays(w.date, date))
    if (d < dist || (d === dist && best !== undefined && w.date <= date)) {
      dist = d
      best = w.kg
    }
  }
  return best
}
export function dots(total: number, bw: number) {
  const a = -0.000001093,
    b = 0.0007391293,
    c = -0.1918759221,
    d = 24.0900756,
    e = -307.75076
  const den = a * bw ** 4 + b * bw ** 3 + c * bw ** 2 + d * bw + e
  return den > 0 && total > 0 ? Math.round(((total * 500) / den) * 10) / 10 : 0
}
export interface RelPoint {
  date: string
  e1rm: number
  bw: number
  ratio: number
}
export function relative(data: Data) {
  const { lifts } = analyze(data)
  return bigThree.map((b) => {
    const byDate = new Map<string, RelPoint>()
    for (const l of lifts.filter((l) => b.test(l.exercise)))
      for (const s of l.sessions) {
        const bw = nearestWeight(data, s.date)
        if (!bw || !s.e1rm) continue
        const cur = byDate.get(s.workout)
        if (!cur || s.e1rm > cur.e1rm)
          byDate.set(s.workout, {
            date: s.date,
            e1rm: s.e1rm,
            bw,
            ratio: Math.round((s.e1rm / bw) * 100) / 100,
          })
      }
    const points = [...byDate.values()].sort((x, y) => x.date.localeCompare(y.date))
    const best = Math.max(0, ...lifts.filter((l) => b.test(l.exercise)).map((l) => liftSummary(l).e1rm))
    return { id: b.id, label: b.label, points, best }
  })
}
export function dotsNow(data: Data) {
  const latest = [...data.weights].sort((a, b) =>
    (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')),
  )[0]
  const rel = relative(data),
    total = rel.reduce((n, r) => n + r.best, 0)
  return {
    bw: latest?.kg,
    total: Math.round(total * 10) / 10,
    missing: rel.filter((r) => !r.best).map((r) => r.label),
    score: latest ? dots(total, latest.kg) : 0,
  }
}

/* ---------- estímulo muscular ---------- */
export const muscleGroups = ['Pecho', 'Espalda', 'Piernas', 'Hombros', 'Brazos', 'Core']
export const chainOf = (e: Exercise): 'anterior' | 'posterior' => {
  if (e.muscle === 'Espalda') return 'posterior'
  if (
    has(
      e,
      'femoral',
      'hip thrust',
      'peso muerto',
      'glute',
      'abduccion',
      'talones',
      'gemelo',
      'tricep',
      'face pull',
      'pajaro',
      'posterior',
      'hiperextension',
      'buenos dias',
    )
  )
    return 'posterior'
  return 'anterior'
}
export function freshness(data: Data, ref = today()) {
  const last = new Map<string, string>(),
    sets = new Map<string, number>(),
    chain = { anterior: 0, posterior: 0 }
  for (const w of data.workouts)
    if (isStrength(w) && w.date <= ref)
      for (const m of w.moves) {
        const n = m.sets.filter((s) => effective(s) && filled(s)).length
        if (!n) continue
        const g = m.exercise.muscle || 'Otro'
        if (!last.has(g) || last.get(g)! < w.date) last.set(g, w.date)
        const age = diffDays(w.date, ref)
        if (age < 30) {
          sets.set(g, (sets.get(g) || 0) + n)
          chain[chainOf(m.exercise)] += n
        }
      }
  const groups = [...new Set([...muscleGroups, ...last.keys()])].map((g) => {
    const l = last.get(g),
      days = l ? diffDays(l, ref) : null
    return { muscle: g, last: l, days, sets30: sets.get(g) || 0, stale: days === null || days >= 7 }
  })
  return { groups, chain }
}

/* ---------- semanas ---------- */
interface WeekInfo {
  monday: string
  days: Set<string>
  strength: number
  sessions: number
  volume: number
  protected: number
}
const plannedFor = (data: Data, date: string) => {
  const p = data.plan
  if (!p?.weeks?.length) return null
  const w = p.weeks[weekIndex(p, date)]
  return w ? w : null
}
export const weeks = memo((data: Data) => {
  const map = new Map<string, WeekInfo>(),
    t = today()
  const get = (d: string) => {
    const m = monday(d)
    let w = map.get(m)
    if (!w) {
      w = { monday: m, days: new Set(), strength: 0, sessions: 0, volume: 0, protected: 0 }
      map.set(m, w)
    }
    return w
  }
  const strengthDays = new Set<string>()
  for (const w of data.workouts) {
    const wk = get(w.date)
    wk.sessions++
    if (isStrength(w)) {
      wk.days.add(w.date)
      wk.strength++
      wk.volume += w.volume ?? volume(w)
      strengthDays.add(w.date)
    }
  }
  for (const p of data.protections) if (p.date <= t && !strengthDays.has(p.date)) get(p.date).protected++
  const keys = [...map.keys()].sort()
  if (!keys.length) return [] as WeekInfo[]
  const out: WeekInfo[] = []
  for (let m = keys[0]; m <= monday(t); m = add(m, 7))
    out.push(map.get(m) || { monday: m, days: new Set(), strength: 0, sessions: 0, volume: 0, protected: 0 })
  return out
})
export function longestWeekStreak(data: Data) {
  const g = goal(data.profile),
    cur = monday()
  let run = 0,
    best = 0
  for (const w of weeks(data)) {
    const need = Math.max(0, g - w.protected)
    if (need === 0) continue
    if (w.days.size >= need) {
      run++
      best = Math.max(best, run)
    } else if (w.monday !== cur) run = 0
  }
  return best
}

/* ---------- logros ---------- */
export const families = [
  'Constancia y Hábitos',
  'Fuerza por Ejercicio',
  'Volumen y Carga de Trabajo',
  'Cardio y Resistencia',
  'Récords Personales y Superación',
  'Curiosos y Secretos',
] as const
export type Family = (typeof families)[number]
export interface Achievement {
  id: string
  index: number
  family: Family
  name: string
  criterion: string
  tiers: string[]
  level: number
  progress: number
  current: string
  next?: string
  secret?: boolean
}

const levelOf = (v: number, t: number[]) => t.filter((x) => v >= x).length
const prog = (v: number, t: number[]) => {
  const l = levelOf(v, t)
  if (l >= t.length) return 1
  const lo = l ? t[l - 1] : 0
  return Math.max(0, Math.min(1, (v - lo) / (t[l] - lo)))
}

export const computeAchievements = memo((data: Data): Achievement[] => {
  const t = today(),
    ws = data.workouts,
    strength = ws.filter(isStrength),
    cardio = ws.filter((w) => w.cardio)
  const { prs, lifts } = analyze(data),
    wk = weeks(data),
    g = goal(data.profile)
  const allSets = strength.flatMap((w) =>
    w.moves.flatMap((m) => m.sets.map((s) => ({ s, e: m.exercise, w }))),
  )
  const done = allSets.filter((x) => effective(x.s) && filled(x.s))
  const maxKg = (test: (e: Exercise) => boolean, minReps = 1) =>
    Math.max(0, ...done.filter((x) => test(x.e) && (x.s.reps || 0) >= minReps).map((x) => x.s.kg || 0))
  const maxReps = (test: (e: Exercise) => boolean) =>
    Math.max(0, ...done.filter((x) => test(x.e)).map((x) => x.s.reps || 0))
  const setsIn = (w: Workout) =>
    w.moves.reduce((n, m) => n + m.sets.filter((s) => effective(s) && filled(s)).length, 0)
  // constancia
  const architect = wk.filter((w) => {
    const p = plannedFor(data, w.monday),
      n = p ? p.days.filter(Boolean).length : g
    return n > 0 && w.strength >= n
  }).length
  const deload = wk.filter((w) => {
    const p = plannedFor(data, w.monday)
    if (!p?.deload) return false
    const n = p.days.filter(Boolean).length
    return n > 0 && w.strength >= Math.ceil(n / 2)
  }).length
  const strengthDays = new Set(strength.map((w) => w.date))
  const anyPlan = !!data.plan?.weeks?.some((w) => w.days.some(Boolean))
  const shield = data.protections.filter((p) => {
    if (p.date > t || strengthDays.has(p.date)) return false
    if (!anyPlan) return true
    return !!plannedFor(data, p.date)?.days[weekday(p.date)]
  }).length
  const wdates = [...new Set(data.weights.map((w) => w.date))].sort()
  let wrun = 0,
    wbest = 0
  wdates.forEach((d, i) => {
    wrun = i && diffDays(wdates[i - 1], d) === 1 ? wrun + 1 : 1
    wbest = Math.max(wbest, wrun)
  })
  // volumen
  const vols = strength.map((w) => w.volume ?? volume(w)),
    lifeVol = vols.reduce((n, v) => n + v, 0)
  // récords
  const prBySession = new Map<string, number>()
  prs.forEach((p) => prBySession.set(p.workout, (prBySession.get(p.workout) || 0) + 1))
  const basicTests = [basics.bench, basics.squat, basics.deadlift, basics.ohp, basics.row]
  const growth = Math.max(
    0,
    ...lifts
      .filter((l) => basicTests.some((f) => f(l.exercise)))
      .map((l) => {
        const first = l.sessions.find((s) => s.e1rm > 0)?.e1rm || 0,
          best = liftSummary(l).e1rm
        return first ? Math.round((best / first - 1) * 1000) / 10 : 0
      }),
  )
  const relBest = bigThree.map((b) =>
    Math.max(
      0,
      ...done
        .filter((x) => b.test(x.e))
        .map((x) => {
          const bw = nearestWeight(data, x.w.date)
          return bw ? (x.s.kg || 0) / bw : 0
        }),
    ),
  )
  const relT = [
    [0.5, 0.3, 0.6],
    [0.75, 0.5, 0.9],
    [1, 0.75, 1.2],
    [1.4, 1, 1.65],
  ]
  const relLevel = relT.filter((row) => row.some((v, i) => relBest[i] >= v)).length
  const useCounts = new Map<string, number>()
  for (const w of strength) if (w.routineId) useCounts.set(w.routineId, 1 + (useCounts.get(w.routineId) ?? 0))
  const pullR = maxReps(basics.pull),
    pullK = maxKg(basics.pull),
    dipR = maxReps(basics.dip),
    dipK = maxKg(basics.dip)
  const dual = (r: number, k: number, rt: number[], kt: number[]) =>
    [0, 1, 2, 3].filter((i) => r >= rt[i] || k >= kt[i]).length

  const list: Omit<Achievement, 'index'>[] = []
  const T = (
    id: string,
    family: Family,
    name: string,
    criterion: string,
    value: number,
    th: number[],
    unit: string,
    dec = 0,
    secret = false,
  ) => {
    const level = levelOf(value, th)
    const singular: Record<string, string> = {
      sesiones: 'sesión',
      semanas: 'semana',
      series: 'serie',
      días: 'día',
      pasos: 'paso',
    }
    const amount = (v: number) => num(v, dec) + ' ' + (v === 1 ? (singular[unit] ?? unit) : unit)
    list.push({
      id,
      family,
      name,
      criterion,
      secret,
      tiers: th.map(amount),
      level,
      progress: prog(value, th),
      current: amount(value),
      next: level < 4 ? amount(th[level]) : undefined,
    })
  }
  const C = (
    id: string,
    family: Family,
    name: string,
    criterion: string,
    level: number,
    tiers: string[],
    current: string,
    progress: number,
    secret = false,
  ) =>
    list.push({
      id,
      family,
      name,
      criterion,
      secret,
      tiers,
      level,
      progress: level >= 4 ? 1 : progress,
      current,
      next: tiers[level],
    })
  const F = families
  T(
    'discipline',
    F[0],
    'Día a día',
    'Sesiones completadas de fuerza o cardio.',
    ws.length,
    [1, 10, 40, 100],
    'sesiones',
  )
  T(
    'fire',
    F[0],
    'En racha',
    'Mejor racha de semanas consecutivas cumpliendo la meta semanal.',
    longestWeekStreak(data),
    [1, 4, 12, 26],
    'semanas',
  )
  T(
    'architect',
    F[0],
    'Semana completa',
    'Semanas en las que igualas o superas las sesiones del plan.',
    architect,
    [2, 8, 20, 52],
    'semanas',
  )
  T(
    'dawn',
    F[0],
    'Antes del desayuno',
    'Sesiones iniciadas antes de las 08:30.',
    ws.filter((w) => w.start && w.start < '08:30').length,
    [5, 20, 50, 100],
    'sesiones',
  )
  T(
    'scale',
    F[0],
    'Seguimiento de peso',
    'Días consecutivos registrando el peso.',
    wbest,
    [7, 30, 90, 180],
    'días',
  )
  T(
    'deload',
    F[0],
    'Bajar el ritmo',
    'Semanas de descarga cumpliendo la cuota reducida (mitad del plan).',
    deload,
    [1, 3, 6, 12],
    'semanas',
  )
  T(
    'shield',
    F[0],
    'Pausa prevista',
    'Días del plan cubiertos con una protección justificada.',
    shield,
    [2, 6, 12, 24],
    'días',
  )
  T(
    'bench',
    F[1],
    'Press de banca',
    'Carga máxima en press de banca con barra, serie efectiva.',
    maxKg(basics.bench),
    [20, 40, 60, 85],
    'kg',
    1,
  )
  T(
    'squat',
    F[1],
    'Sentadilla',
    'Carga máxima en sentadilla con barra, serie efectiva.',
    maxKg(basics.squat),
    [30, 55, 80, 110],
    'kg',
    1,
  )
  T(
    'deadlift',
    F[1],
    'Peso muerto',
    'Carga máxima en peso muerto (convencional, sumo o rumano).',
    maxKg(basics.deadlift),
    [40, 70, 100, 140],
    'kg',
    1,
  )
  T(
    'ohp',
    F[1],
    'Press militar',
    'Carga máxima en press militar de pie con barra.',
    maxKg(basics.ohp),
    [10, 20, 35, 50],
    'kg',
    1,
  )
  {
    const rt = [1, 4, 8, 12],
      kt = [5, 10, 15, 25],
      l = dual(pullR, pullK, rt, kt)
    C(
      'pullups',
      F[1],
      'Gravedad Cero',
      'Dominadas en una serie: repeticiones o lastre añadido.',
      l,
      rt.map((r, i) => `${r} reps o +${kt[i]} kg`),
      `${pullR} reps · +${num(pullK)} kg`,
      l < 4 ? Math.min(1, Math.max(pullR / rt[l], pullK / kt[l])) : 1,
    )
  }
  T(
    'row',
    F[1],
    'Remo con barra',
    'Carga máxima en remo con barra, serie efectiva de 3 o más repeticiones.',
    maxKg(basics.row, 3),
    [20, 35, 55, 75],
    'kg',
    1,
  )
  {
    const rt = [2, 6, 10, 15],
      kt = [5, 10, 20, 30],
      l = dual(dipR, dipK, rt, kt)
    C(
      'dips',
      F[1],
      'Bastión de Fondos',
      'Fondos en paralelas en una serie efectiva: repeticiones o lastre.',
      l,
      rt.map((r, i) => `${r} reps o +${kt[i]} kg`),
      `${dipR} reps · +${num(dipK)} kg`,
      l < 4 ? Math.min(1, Math.max(dipR / rt[l], dipK / kt[l])) : 1,
    )
  }
  T(
    'leviathan',
    F[2],
    'Volumen de sesión',
    'Tonelaje en una sola sesión de fuerza.',
    Math.max(0, ...vols),
    [2500, 4500, 7000, 10000],
    'kg',
  )
  T(
    'forge',
    F[2],
    'Serie a serie',
    'Series completadas en toda tu historia.',
    done.length,
    [25, 150, 500, 1500],
    'series',
  )
  T(
    'tonnage',
    F[2],
    'Volumen acumulado',
    'Volumen acumulado de por vida.',
    lifeVol / 1000,
    [10, 75, 250, 750],
    't',
    1,
  )
  T(
    'steelweek',
    F[2],
    'Volumen semanal',
    'Volumen en una semana natural de lunes a domingo.',
    Math.max(0, ...wk.map((w) => w.volume)),
    [5000, 12000, 20000, 30000],
    'kg',
  )
  T(
    'density',
    F[2],
    'Series en una sesión',
    'Series completadas en un mismo entrenamiento de fuerza.',
    Math.max(0, ...strength.map(setsIn)),
    [4, 8, 12, 16],
    'series',
  )
  T(
    'asphalt',
    F[3],
    'Kilómetros de ruta',
    'Distancia máxima en una sesión de cardio.',
    Math.max(0, ...cardio.map((w) => w.cardio!.km || 0)),
    [1, 3, 5, 10],
    'km',
    1,
  )
  T(
    'endurance',
    F[3],
    'Minutos en movimiento',
    'Minutos acumulados de cardio.',
    cardio.reduce((n, w) => n + (w.cardio!.minutes || 0), 0),
    [30, 180, 600, 1500],
    'min',
  )
  T(
    'combustion',
    F[3],
    'Energía en movimiento',
    'Calorías en una sola sesión de cardio.',
    Math.max(0, ...cardio.map((w) => w.cardio!.kcal || 0)),
    [75, 150, 300, 500],
    'kcal',
  )
  T(
    'cadence',
    F[3],
    'Paso a paso',
    'Pasos acumulados en sesiones de cardio.',
    cardio.reduce((n, w) => n + (w.cardio!.steps || 0), 0),
    [5000, 25000, 100000, 300000],
    'pasos',
  )
  T(
    'aerobic',
    F[3],
    'Tiempo en zona',
    'Sesión de cardio más larga con pulso medio de 110 lpm o más.',
    Math.max(0, ...cardio.filter((w) => (w.cardio!.bpm || 0) >= 110).map((w) => w.cardio!.minutes)),
    [10, 20, 35, 60],
    'min',
  )
  T(
    'hunter',
    F[4],
    'Cazador de Récords',
    'Récords personales de máximo estimado superados.',
    prs.length,
    [1, 5, 15, 40],
    'PR',
  )
  T(
    'storm',
    F[4],
    'Día de marcas',
    'Récords batidos en una única sesión.',
    Math.max(0, ...prBySession.values()),
    [2, 3, 4, 5],
    'PR',
  )
  T(
    'growth',
    F[4],
    'Mejora personal',
    'Mejora del 1RM estimado en un básico frente a tu primera sesión.',
    growth,
    [2, 5, 10, 20],
    '%',
    1,
  )
  {
    const tiers = relT.map(
      (r) => `Sentadilla ${num(r[0], 2)}× · Banca ${num(r[1], 2)}× · Peso muerto ${num(r[2], 2)}×`,
    )
    const p = relLevel >= 4 ? 1 : Math.min(1, Math.max(...relBest.map((v, i) => v / relT[relLevel][i])))
    C(
      'relative',
      F[4],
      'Fuerza relativa',
      'Carga levantada ÷ peso corporal en un básico (basta uno).',
      relLevel,
      tiers,
      bigThree.map((b, i) => `${b.label} ${num(relBest[i], 2)}×`).join(' · '),
      p,
    )
  }
  T(
    'night',
    F[5],
    'Guardia Nocturna',
    'Sesiones iniciadas a partir de las 21:00.',
    ws.filter((w) => w.start && w.start >= '21:00').length,
    [5, 15, 30, 60],
    'sesiones',
    0,
    true,
  )
  T(
    'weekend',
    F[5],
    'Guerrero del Fin de Semana',
    'Sesiones completadas en sábado o domingo.',
    ws.filter((w) => weekday(w.date) >= 5).length,
    [5, 15, 35, 70],
    'sesiones',
    0,
    true,
  )
  T(
    'effort',
    F[5],
    'Con criterio',
    'Sesiones en las que anotaste el esfuerzo de al menos una serie efectiva.',
    strength.filter((w) =>
      w.moves.some((m) => m.sets.some((s) => effective(s) && filled(s) && s.rpe != null)),
    ).length,
    [1, 5, 15, 40],
    'sesiones',
    0,
    true,
  )
  T(
    'repeat',
    F[5],
    'A tu medida',
    'Veces que has completado tu rutina más repetida.',
    Math.max(0, ...useCounts.values()),
    [2, 5, 12, 25],
    'sesiones',
    0,
    true,
  )
  T(
    'lightning',
    F[5],
    'Un hueco en el día',
    'Sesiones de fuerza de hasta 45 minutos con al menos una serie efectiva.',
    strength.filter((w) => duration(w) > 0 && duration(w) <= 45 && setsIn(w) > 0).length,
    [1, 5, 15, 30],
    'sesiones',
    0,
    true,
  )
  return list.map((a, index) => ({ ...a, index }))
})

export const levels = (data: Data) => computeAchievements(data).map((a) => a.level)
export const fresh = (data: Data) => {
  const s = data.seen || []
  return computeAchievements(data).filter((a) => a.level > (s[a.index] || 0))
}

/* ---------- árbol ---------- */
export interface TreeNode {
  id: string
  name: string
  branch: 'Fuerza' | 'Constancia' | 'Cardio' | 'Cima'
  reqs: { label: string; ok: boolean }[]
  done: boolean
}
export const tree = memo((data: Data): TreeNode[] => {
  const a = computeAchievements(data),
    L = (id: string) => a.find((x) => x.id === id)?.level || 0,
    name = (id: string) => a.find((x) => x.id === id)?.name || id
  const lv = (id: string, n: number) => ({ label: `${name(id)} nivel ${n}`, ok: L(id) >= n })
  const some = (ids: string[], n: number, k: number) => ({
    label: `${k} de: ${ids.map(name).join(', ')} a nivel ${n}`,
    ok: ids.filter((i) => L(i) >= n).length >= k,
  })
  const nodes: TreeNode[] = []
  const node = (
    id: string,
    nm: string,
    branch: TreeNode['branch'],
    reqs: { label: string; ok: boolean }[],
    prev?: string,
  ) => {
    const p = prev ? nodes.find((n) => n.id === prev) : undefined
    const all = p ? [{ label: `${p.id} · ${p.name}`, ok: p.done }, ...reqs] : reqs
    nodes.push({ id, name: nm, branch, reqs: all, done: all.every((r) => r.ok) })
  }
  node('T1', 'Primeros pesos', 'Fuerza', [lv('discipline', 1), lv('leviathan', 1)])
  node(
    'T2',
    'Fuerza constante',
    'Fuerza',
    [lv('forge', 2), some(['bench', 'squat', 'deadlift', 'growth', 'row'], 2, 2)],
    'T1',
  )
  node(
    'T3',
    'Fuerza consolidada',
    'Fuerza',
    [lv('tonnage', 3), some(['bench', 'squat', 'deadlift', 'ohp', 'pullups', 'growth'], 3, 1)],
    'T2',
  )
  node('G1', 'Primera semana', 'Constancia', [lv('fire', 1)])
  node('G2', 'Hábito estable', 'Constancia', [lv('architect', 2), lv('discipline', 2)], 'G1')
  node('G3', 'Tres meses en racha', 'Constancia', [lv('fire', 3)], 'G2')
  node('M1', 'Ritmo Constante', 'Cardio', [lv('asphalt', 1), lv('endurance', 1)])
  node('M2', 'Motor Híbrido', 'Cardio', [lv('asphalt', 2), lv('endurance', 2)], 'M1')
  node('M3', 'Fondo acumulado', 'Cardio', [lv('asphalt', 3), lv('endurance', 3)], 'M2')
  const tops = nodes.filter((n) => ['T3', 'G3', 'M3'].includes(n.id) && n.done).length,
    fours = a.filter((x) => x.level >= 4).length
  node('APEX', 'Zenith Prime', 'Cima', [
    { label: `2 de los nodos T3, G3 y M3 (${tops}/2)`, ok: tops >= 2 },
    { label: `4 logros de nivel IV (${fours}/4)`, ok: fours >= 4 },
  ])
  return nodes
})

/* ---------- resumen mensual ---------- */
export const monthOf = (d: string) => d.slice(0, 7)
export const nextMonth = (m: string) => {
  const [y, n] = m.split('-').map(Number)
  return n === 12 ? `${y + 1}-01` : `${y}-${String(n + 1).padStart(2, '0')}`
}
export const prevMonth = (m: string) => {
  const [y, n] = m.split('-').map(Number)
  return n === 1 ? `${y - 1}-12` : `${y}-${String(n - 1).padStart(2, '0')}`
}
export const monthLabel = (m: string) => {
  const s = fmt(m + '-01', { month: 'long', year: 'numeric' })
  return s.charAt(0).toUpperCase() + s.slice(1)
}
export const closedMonths = (data: Data, ref = today()) =>
  [...new Set(data.workouts.map((w) => monthOf(w.date)))]
    .filter((m) => m < monthOf(ref))
    .sort()
    .reverse()

export function monthly(data: Data, month: string) {
  const first = month + '-01',
    last = add(nextMonth(month) + '-01', -1)
  const list = data.workouts.filter((w) => monthOf(w.date) === month)
  const strength = list.filter(isStrength),
    cardio = list.filter((w) => w.cardio)
  const { prs } = analyze(data)
  const byEx = new Map<string, number>()
  for (const w of strength)
    for (const m of w.moves)
      byEx.set(m.exercise.name, (byEx.get(m.exercise.name) || 0) + m.sets.reduce((n, s) => n + tonnage(s), 0))
  const topE = [...byEx].sort((a, b) => b[1] - a[1])[0]
  const monthPrs = new Map<string, PR>()
  for (const p of prs)
    if (monthOf(p.date) === month) {
      const c = monthPrs.get(p.key)
      if (!c || p.e1rm > c.e1rm) monthPrs.set(p.key, c ? { ...p, previous: c.previous } : p)
    }
  const g = goal(data.profile),
    mondays: string[] = []
  for (let m = monday(first); m <= last; m = add(m, 7)) mondays.push(m)
  const weekInfo = mondays.map((m) => {
    const ds = new Set(strength.filter((w) => w.date >= m && w.date <= add(m, 6)).map((w) => w.date))
    const any = list.some((w) => w.date >= m && w.date <= add(m, 6))
    return { monday: m, days: ds.size, active: any, met: ds.size >= g }
  })
  return {
    month,
    label: monthLabel(month),
    first,
    last,
    sessions: list.length,
    strength: strength.length,
    cardio: cardio.length,
    days: new Set(list.map((w) => w.date)).size,
    minutes: list.reduce((n, w) => n + duration(w), 0),
    tonnage: strength.reduce((n, w) => n + (w.volume ?? volume(w)), 0),
    km: cardio.reduce((n, w) => n + (w.cardio!.km || 0), 0),
    top: topE && topE[1] > 0 ? { name: topE[0], volume: topE[1] } : undefined,
    prs: [...monthPrs.values()].sort((a, b) => b.e1rm / b.previous - a.e1rm / a.previous),
    weeks: weekInfo,
    activeWeeks: weekInfo.filter((w) => w.active).length,
    goalWeeks: weekInfo.filter((w) => w.met).length,
    goal: g,
    protections: data.protections.filter((p) => monthOf(p.date) === month).length,
    streak: streak(data, last),
  }
}
export type MonthSummary = ReturnType<typeof monthly>
