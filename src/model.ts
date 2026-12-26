import type { Creatine, CreatineIntake } from './creatine-logic'
export type Kind = 'R' | 'F' | 'W'
export type Effort = 'RPE' | 'RIR'
export type Rest = Partial<Record<Kind | 'D', number>>
export interface Exercise {
  id: string
  name: string
  muscle: string
  equipment: string
  rest?: Rest
}
export interface Entry {
  kg?: number
  reps?: number
  rpe?: number
}
export interface SetRow extends Entry {
  id: string
  type: Kind
  time?: string
  drops?: Entry[]
  target?: Entry
  done?: boolean
}
export interface Move {
  exercise: Exercise
  sets: SetRow[]
  alternatives?: Exercise[]
  restSeconds?: number
  rest?: Rest
}
export interface Routine {
  id: string
  name: string
  moves: Move[]
  created?: string
}
export const modes = [
  'Cinta',
  'Correr',
  'Ciclismo',
  'Bici estática',
  'Remo',
  'Elíptica',
  'Caminar',
  'Otro',
] as const
export interface Cardio {
  mode: (typeof modes)[number]
  minutes: number
  km?: number
  kcal?: number
  bpm?: number
  steps?: number
}
export interface Workout {
  id: string
  name: string
  date: string
  created: string
  start: string
  end: string
  notes: string
  routineId?: string
  source?: string
  /** Id externo (p. ej. `hc-…` de Health Connect): evita importar dos veces lo mismo. */
  clientId?: string
  moves: Move[]
  cardio?: Cardio
  volume?: number
  updated?: string
  index?: number
}
export interface Week {
  days: (string | null)[]
  deload: boolean
}
export interface Cycle {
  weeks: Week[]
  start: string
  manual?: number
}
export interface Plan extends Cycle {
  id: string
  pending?: { from: string; cycle: Cycle }
}
export interface Template {
  id: string
  name: string
  cycle: Cycle
}
export interface Weight {
  id: string
  kg: number
  date: string
  time?: string
  note?: string
}
export interface Protection {
  id: string
  date: string
  reason: string
  area?: string
  note?: string
}
export interface Profile {
  name: string
  days: number[]
  goal: string
  height: number
  birth: string
  limits: string
  notes: string
  scale: Effort
  target?: number
  legacyWeight?: number
  weekly?: number
  monthly?: number
  notifyRest: boolean
  notifyDays: number[]
  notifyTime: string
  notify: boolean
  creatine?: Creatine
}
export interface Data {
  workouts: Workout[]
  routines: Routine[]
  custom: Exercise[]
  weights: Weight[]
  protections: Protection[]
  /** Días en que se tomó la creatina. */
  creatine?: CreatineIntake[]
  templates: Template[]
  plan: Plan
  profile: Profile
  draft?: Workout
  favorites?: string[]
  seen?: number[]
  reportConfigs?: unknown[]
  planHistory?: { from: string; cycle: Cycle }[]
}
export type Page =
  | 'home'
  | 'routines'
  | 'plan'
  | 'library'
  | 'history'
  | 'weight'
  | 'stats'
  | 'achievements'
  | 'monthly'
  | 'reports'
  | 'backup'
  | 'settings'
  | 'strength'
  | 'cardio'
  | 'profile'
  | 'access'
  | 'consent'
  | 'sync'
  | 'alerts'
  | 'security'
  | 'health'
export type Patch = (changes: Partial<Data>, message?: string) => void
export type Nav = (page: Page) => void
export interface Props {
  data: Data
  patch: Patch
  go: Nav
  toast: (message: string) => void
}
export interface RoutineProps extends Props {
  start: (routine: Routine, once?: boolean) => void
}
export interface LogProps extends Props {
  initial: Workout
  editing: boolean
  save: (workout: Workout, conflicts?: number) => void
  leave: () => void
  discard: () => void
}
export const uid = () => crypto.randomUUID()
export const muscles = ['Pecho', 'Espalda', 'Piernas', 'Hombros', 'Brazos', 'Core']
export const days = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
export const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
export const same = (a: Exercise, b: Exercise) => a.id === b.id || norm(a.name) === norm(b.name)
export const num = (n: number, d = 1) =>
  n.toLocaleString('es-ES', { maximumFractionDigits: d, useGrouping: 'always' })
export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })
export const now = () =>
  new Date().toLocaleTimeString('es-ES', {
    timeZone: 'Europe/Madrid',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
export const dateOf = (d: string) => new Date(d.slice(0, 10) + 'T12:00:00Z')
export const add = (date: string, n: number) =>
  new Date(+dateOf(date) + 86400000 * n).toISOString().slice(0, 10)
export const weekday = (date: string) => (dateOf(date).getUTCDay() + 6) % 7
export const monday = (date = today()) => add(date, -weekday(date))
export const fmt = (d: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) =>
  dateOf(d)
    .toLocaleDateString('es-ES', { ...opts, timeZone: 'UTC' })
    .replaceAll('.', '')
export const weekIndex = (p: Cycle, date = today()) =>
  p.manual ??
  ((Math.floor((+dateOf(monday(date)) - +dateOf(monday(p.start))) / 604800000) % p.weeks.length) +
    p.weeks.length) %
    p.weeks.length
export const goal = (p: Profile) => p.days.length || p.weekly || Math.round((p.monthly || 0) / 4) || 4
export const entries = (s: SetRow): Entry[] => [s, ...(s.drops || [])]
export const tonnage = (s: SetRow) => entries(s).reduce((n, x) => n + (x.kg || 0) * (x.reps || 0), 0)
export const volume = (w: Pick<Workout, 'moves'>) =>
  w.moves.flatMap((m) => m.sets).reduce((n, s) => n + tonnage(s), 0)
export const rm = (v: Entry) =>
  !v.kg || !v.reps ? 0 : Math.round((10 * v.kg * 36) / (37 - Math.min(v.reps, 30))) / 10
export const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
export const duration = (w: Workout) =>
  w.cardio?.minutes ?? (!w.start || !w.end ? 0 : (minutes(w.end) - minutes(w.start) + 1440) % 1440)
export const desc = (a: { date: string; start?: string }, b: { date: string; start?: string }) =>
  (b.date + (b.start || '')).localeCompare(a.date + (a.start || ''))
export const estimate = (r: Routine) =>
  Math.round(
    r.moves.reduce(
      (n, m) =>
        n +
        m.sets.reduce(
          (z, s) => z + 48 + (m.restSeconds ?? m.rest?.[s.type] ?? m.exercise.rest?.[s.type] ?? 120),
          0,
        ),
      0,
    ) / 60,
  )
export const sorted = (ws: Workout[]) => [...ws].sort(desc)
