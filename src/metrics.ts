import {
  type Data,
  type Workout,
  add,
  today,
  weekIndex,
  weekday,
  monday,
  goal,
  duration,
  entries,
} from './model'
export const strength = (ws: Workout[]) => ws.filter((w) => !w.cardio)
export function weekStats(data: Data, start: string, until = today()) {
  const end = add(start, 7)
  const ws = data.workouts.filter((w) => w.date >= start && w.date < end && w.date <= until)
  const lifts = strength(ws)
  const dates = new Set(lifts.map((w) => w.date))
  const protectedDates = new Set(
    data.protections
      .filter((p) => p.date >= start && p.date < end && p.date <= until && !dates.has(p.date))
      .map((p) => p.date),
  )
  const required = Math.max(0, goal(data.profile) - protectedDates.size)
  const load = ws.reduce((n, w) => {
    const intensities = w.moves.flatMap((m) =>
      m.sets.flatMap((s) => entries(s).flatMap((e) => (e.rpe != null ? [e.rpe] : []))),
    )
    return (
      n +
      (duration(w) || 60) *
        (intensities.length ? intensities.reduce((a, b) => a + b, 0) / intensities.length : 7)
    )
  }, 0)
  return {
    ws,
    lifts,
    dates,
    protectedDates,
    required,
    load,
    hard: lifts
      .flatMap((w) => w.moves.flatMap((m) => m.sets))
      .filter((s) => s.type !== 'W' && entries(s).some((e) => (e.rpe || 0) >= 8)).length,
  }
}
export function streak(data: Data, date = today()) {
  let total = 0
  const from = data.workouts.reduce((s, w) => (w.date < s ? w.date : s), date)
  for (let start = monday(date); start >= monday(from); start = add(start, -7)) {
    const { dates, required, protectedDates } = weekStats(data, start, date)
    const left =
      start === monday(date) ? 6 - weekday(date) + (!dates.has(date) && !protectedDates.has(date) ? 1 : 0) : 0
    if (dates.size + left < required) break
    total += dates.size
  }
  return total
}
export function pending(data: Data, date = today()) {
  const week = data.plan.weeks[weekIndex(data.plan, date)]
  const { lifts } = weekStats(data, monday(date), date)
  const used = lifts.map((w) => w.routineId)
  return week.days.flatMap((id, d) => {
    const routine = data.routines.find((r) => r.id === id)
    if (!id || !routine || d > weekday(date)) return []
    const match = used.indexOf(id)
    if (match !== -1) {
      used.splice(match, 1)
      return []
    }
    return [{ routine, d }]
  })
}
