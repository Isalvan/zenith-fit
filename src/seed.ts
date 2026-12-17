import {
  type Data,
  type Routine,
  type Workout,
  type Move,
  type Weight,
  add,
  today,
  now,
  weekday,
  monday,
  volume,
  uid,
} from './model'
import { catalog } from './catalog'
function template(id: string, name: string, exercises: number[], kg: number[], alts: number[]): Routine {
  return {
    id,
    name,
    created: add(today(), -100),
    moves: exercises.map((x, i) => ({
      exercise: catalog[x],
      alternatives: alts[i] != null ? [catalog[alts[i]]] : [],
      sets: Array.from({ length: i < 2 ? 4 : 3 }, () => ({
        id: uid(),
        type: 'R',
        target: { kg: kg[i], reps: i < 2 ? 8 : i === 2 ? 10 : 12, rpe: 8 },
      })),
    })),
  }
}
export function blankWorkout(r?: Routine, once = false): Workout {
  return {
    id: uid(),
    name: r?.name || 'Entrenamiento libre',
    date: today(),
    created: new Date().toISOString(),
    start: now(),
    end: '',
    notes: '',
    routineId: once ? undefined : r?.id,
    source: once ? 'JSON' : undefined,
    moves: structuredClone(r?.moves || []).map((m) => ({
      ...m,
      sets: m.sets.map((s) => ({
        id: uid(),
        type: s.type,
        target: s.target || { kg: s.kg, reps: s.reps, rpe: s.rpe },
      })),
    })),
  }
}
const hhmm = (n: number) =>
  String(Math.floor(n / 60) % 24).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0')
export function seed(empty = false): Data {
  const day = today(),
    mon = monday(),
    i = weekday(day)
  const routines = [
    template('torso', 'Torso A', [0, 10, 1, 9, 26, 30], [80, 55, 26, 64, 12, 24], [3, 12, 7, 14, 27, 33]),
    template('leg', 'Tren inferior', [17, 18, 20, 19, 21], [100, 160, 52, 54, 70], [18, 17]),
    template(
      'back',
      'Espalda y bíceps',
      [8, 10, 11, 13, 29, 31],
      [5, 62.5, 50, 45, 16, 14],
      [9, 12, 15, 14, 34],
    ),
    template(
      'push',
      'Pecho y hombros',
      [0, 25, 1, 2, 26, 32],
      [77.5, 40, 26, 15, 12, 20],
      [5, 28, 7, 6, 27, 33],
    ),
    template(
      'full',
      'Cuerpo completo',
      [17, 0, 9, 22, 25, 29],
      [95, 75, 60, 115, 40, 14],
      [18, 3, 8, 20, 28, 31],
    ),
  ]
  const deadlift = { id: 'deadlift', name: 'Peso muerto', muscle: 'Espalda', equipment: 'Barra' }
  routines[1].moves.splice(1, 1, {
    exercise: deadlift,
    sets: [1, 2, 3].map(() => ({ id: uid(), type: 'R', target: { kg: 122.5, reps: 5, rpe: 8 } })),
  })
  const schedule: (string | null)[] = ['push', 'leg', null, 'back', null, 'full', null]
  if (i === 2) {
    schedule[0] = 'back'
    schedule[3] = null
    schedule[4] = 'push'
  }
  if (!schedule[i]) {
    const k = schedule.findLastIndex((x) => !!x)
    schedule[k] = null
  }
  schedule[i] = 'torso'
  const workouts: Workout[] = []
  for (let offset = -12; offset <= 0; offset++) {
    const start = add(mon, offset * 7)
    if (offset === -6) continue
    for (let d = 0; d < 7; d++) {
      const date = add(start, d)
      if (date >= day) break
      const id =
        offset % 2 !== 0 && schedule[d] === 'torso'
          ? 'push'
          : offset % 2 !== 0 && schedule[d] === 'push'
            ? 'torso'
            : schedule[d]
      const j = offset * 7 + d
      const serial = offset + 12
      if (!id) {
        if (d === (schedule[2] ? 4 : 2) || (d === 6 && offset % 2 === 0)) {
          const ride = offset % 3 === 0,
            mins = ride ? 48 + serial : 26 + (serial % 9)
          workouts.push({
            ...blankWorkout(),
            date,
            created: date + 'T06:00:00Z',
            name: ride ? 'Ciclismo' : 'Carrera al aire libre',
            source: 'Strava',
            start: '08:00',
            end: hhmm(480 + mins),
            cardio: {
              mode: ride ? 'Ciclismo' : 'Correr',
              minutes: mins,
              km: +(mins / (ride ? 2.6 : 5.45)).toFixed(2),
              kcal: Math.round(mins * 10.4),
              bpm: 142 + (serial % 12),
              steps: ride ? undefined : mins * 168,
            },
            notes: ride ? 'Ruta por la Casa de Campo.' : 'Rodaje suave por el río.',
          })
        }
        continue
      }
      const r = routines.find((x) => x.id === id)!
      const time = j % 4 === 0 ? 435 : 1055 + d * 7
      const dur = 46 + Math.abs((j * 13) % 21)
      const w: Workout = {
        ...blankWorkout(r),
        date,
        created: date + 'T' + hhmm(time) + ':00Z',
        start: hhmm(time),
        end: hhmm(time + dur),
        notes: j % 3 === 0 ? 'Buena técnica en las primeras series. Alargué el último descanso.' : '',
      }
      let k = 0
      if (offset < 0 && Math.abs(j) % 5 === 0) w.moves = w.moves.slice(0, -1)
      if (offset < 0 && Math.abs(j) % 3 === 0)
        w.moves.forEach((m) => {
          if (m.sets.length > 2) m.sets.pop()
        })
      const count = w.moves.flatMap((m) => m.sets).length
      w.moves = w.moves.map((m, a): Move => ({
        ...m,
        sets: m.sets.map((s, b) => {
          let kg = Math.max(
            0,
            Math.round(
              (s.target!.kg! * (1 + offset * 0.016) + (j % 4 === 0 ? -1 : 0) + Math.sin(a + serial) * 0.7) *
                2,
            ) / 2,
          )
          const reps = s.target!.reps! + Math.round(1.4 * Math.cos(j * 0.8 + a + b))
          const drop = a === 4 && b === 2 && offset % 3 === 0
          return {
            ...s,
            kg,
            reps,
            rpe: 7 + ((a + b + serial) % 3),
            done: true,
            type: b === 2 && a === 3 ? 'F' : 'R',
            time: hhmm(time + Math.round((++k * (dur - 2)) / count)),
            drops: drop
              ? [
                  { kg: kg * 0.75, reps: 8, rpe: 9 },
                  { kg: kg * 0.5, reps: 7, rpe: 10 },
                ]
              : undefined,
          }
        }),
      }))
      w.volume = volume(w)
      workouts.push(w)
    }
  }
  const weights: Weight[] = Array.from({ length: 84 }, (_, n) => ({
    id: uid(),
    kg: +(78.4 + n * 0.027 + Math.sin(n * 0.72) * 0.32).toFixed(1),
    date: add(day, -n),
    time: '07:40',
    note: n === 0 ? 'En ayunas' : '',
  })).filter((_, i) => i % 8 !== 5)
  const weeks = [
    { days: schedule, deload: false },
    { days: schedule.map((id) => (id === 'torso' ? 'push' : id === 'push' ? 'torso' : id)), deload: false },
  ]
  const cycle = { start: add(mon, -84), weeks }
  return {
    workouts: empty ? [] : workouts.reverse(),
    weights: empty ? [] : weights,
    custom: [],
    protections: [],
    routines: empty ? [] : routines,
    plan: empty
      ? { id: 'main', start: day, weeks: [{ deload: false, days: Array(7).fill(null) }] }
      : { id: 'main', ...cycle },
    templates: empty
      ? []
      : [{ id: uid(), name: 'Fuerza · ' + schedule.filter(Boolean).length + ' días', cycle }],
    profile: {
      name: empty ? 'Mi perfil' : 'Álex Martín',
      days: empty ? [] : schedule.flatMap((id, k) => (id ? [k] : [])),
      goal: 'Hipertrofia',
      height: empty ? 0 : 181,
      birth: empty ? '' : '1994-09-11',
      limits: '',
      notes: empty ? '' : 'Prefiero sesiones de menos de una hora.',
      scale: 'RPE',
      target: empty ? undefined : 77,
      legacyWeight: empty ? undefined : 80.2,
      notifyRest: true,
      notifyDays: [0, 1, 3, 5],
      notifyTime: '17:30',
      notify: false,
    },
  }
}
