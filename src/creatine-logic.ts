/* Recordatorio de creatina: qué avisos tocan y qué días se tomó (ZENITH-CREATINA-1 a 5). */
import { add } from './model'

export interface CreatineIntake {
  date: string
  time?: string
}
export interface CreatinePeriod {
  from: string
  to: string | null
}
export interface Creatine {
  on: boolean
  time: string
  /** Segundo aviso, si el día se acaba sin marcarla. */
  last: string
  /** Días con el recordatorio activado: los de fuera no cuentan como olvidados. */
  periods: CreatinePeriod[]
}
export const DEFAULT_CREATINE: Creatine = { on: false, time: '10:00', last: '23:00', periods: [] }

/** Avisos pendientes desde ahora; los días ya marcados no tienen ninguno. */
export function creatineNotices(c: Creatine, intakes: CreatineIntake[], today: string, now: string, days = 60) {
  const out: { date: string; time: string; second: boolean }[] = []
  if (!c.on) return out
  const taken = new Set(intakes.map((x) => x.date))
  for (let i = 0; i < days; i++) {
    const date = add(today, i)
    if (taken.has(date)) continue
    for (const [time, second] of [[c.time, false], [c.last, true]] as const)
      if (time && (i > 0 || time > now)) out.push({ date, time, second })
  }
  return out
}

export const markCreatine = (list: CreatineIntake[], date: string, time?: string): CreatineIntake[] => [
  ...list.filter((x) => x.date !== date),
  { date, ...(time ? { time } : {}) },
]

export function setCreatineOn(c: Creatine, on: boolean, today: string, takenToday: boolean): Creatine {
  if (on === c.on) return c
  const periods = [...c.periods]
  const open = periods.pop()
  if (on) {
    // Si se apagó hoy o ayer, sigue el mismo periodo.
    if (open && (!open.to || open.to >= add(today, -1))) periods.push({ from: open.from, to: null })
    else periods.push(...(open ? [open] : []), { from: today, to: null })
  } else if (open) {
    const to = takenToday ? today : add(today, -1)
    if (to >= open.from) periods.push({ from: open.from, to })
  }
  return { ...c, on, periods }
}

/** Del más reciente al más antiguo. */
export function creatineLog(periods: CreatinePeriod[], intakes: CreatineIntake[], today: string, limit = 90) {
  const byDate = new Map(intakes.map((x) => [x.date, x]))
  const start = [...periods.map((p) => p.from), ...byDate.keys()].sort()[0]
  const out: { date: string; taken: boolean; time?: string }[] = []
  if (!start) return out
  for (let date = today; date >= start && out.length < limit; date = add(date, -1)) {
    const hit = byDate.get(date)
    if (hit) out.push({ date, taken: true, ...(hit.time ? { time: hit.time } : {}) })
    else if (periods.some((p) => date >= p.from && (!p.to || date <= p.to))) out.push({ date, taken: false })
  }
  return out
}
