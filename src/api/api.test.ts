import { describe, expect, it } from 'vitest'
import { seed } from '../seed'
import { type Data } from '../model'
import { madridIso, madridTime, madridDate } from './tz'
import {
  ExerciseIndex,
  cycleFromApi,
  cycleToApi,
  daysFromApi,
  daysToApi,
  instants,
  routineFromApi,
  routineToApi,
  strengthToApi,
  workoutFromApi,
  cardioToApi,
  cardioStart,
  protectionFromApi,
  protectionToApi,
} from './mappers'
import { changes, enqueue, emptySync } from './sync'

const index = new ExerciseIndex([
  { id: '00000000-0000-7000-8000-000000000001', system_key: 'bench-press', name: 'Press de banca', muscle_code: 'chest', equipment_code: 'barbell', is_system: true },
  { id: '00000000-0000-7000-8000-000000000002', system_key: 'squat', name: 'Sentadilla', muscle_code: 'legs', equipment_code: 'barbell', is_system: true },
])

describe('zona horaria de Madrid', () => {
  it('convierte fecha y hora locales a UTC en invierno y en verano', () => {
    expect(madridIso('2026-12-17', '07:30')).toBe('2026-12-17T06:30:00.000Z')
    expect(madridIso('2026-07-01', '07:30')).toBe('2026-07-01T05:30:00.000Z')
    expect(madridTime('2026-12-17T06:30:00.000Z')).toBe('07:30')
    expect(madridDate('2026-12-17T23:30:00.000Z')).toBe('2026-12-18')
  })
  it('una sesión que acaba después de medianoche termina al día siguiente', () => {
    const { started, completed } = instants({ date: '2026-11-17', start: '23:30', end: '00:30' })
    expect(started).toBe('2026-11-17T22:30:00.000Z')
    expect(completed).toBe('2026-11-17T23:30:00.000Z')
  })
})

describe('días de la semana', () => {
  it('la API empieza en domingo y la app en lunes', () => {
    expect(daysToApi([0, 6])).toEqual([0, 1])
    expect(daysFromApi([0, 1])).toEqual([0, 6])
  })
  it('el plan conserva cada rutina en su día', () => {
    const cycle = { weeks: [{ days: ['r-lunes', null, null, null, null, null, 'r-domingo'], deload: true }], start: '2026-12-14' }
    const ids = { 'r-lunes': '00000000-0000-7000-8000-00000000000a', 'r-domingo': '00000000-0000-7000-8000-00000000000b' }
    const withIds = { ...cycle, weeks: [{ ...cycle.weeks[0], days: cycle.weeks[0].days.map((d) => (d ? ids[d as keyof typeof ids] : null)) }] }
    const body = cycleToApi(withIds, () => true)
    expect(body.weeks[0]['1']).toBe(ids['r-lunes'])
    expect(body.weeks[0]['0']).toBe(ids['r-domingo'])
    expect(body.deload_weeks).toEqual([0])
    expect(cycleFromApi({ ...body, start_date: '2026-12-14' }).weeks[0]).toEqual(withIds.weeks[0])
  })
})

describe('rutinas y sesiones', () => {
  const data = seed(false)
  it('una rutina vuelve igual (objetivos, descansos y alternativas)', () => {
    const r = {
      id: '00000000-0000-7000-8000-0000000000aa',
      name: 'Pierna',
      moves: [
        {
          exercise: { id: 'squat', name: 'Sentadilla', muscle: 'Piernas', equipment: 'Barra' },
          alternatives: [{ id: 'bench-press', name: 'Press de banca', muscle: 'Pecho', equipment: 'Barra' }],
          rest: { R: 150 },
          sets: [{ id: 's1', type: 'R' as const, target: { kg: 100, reps: 5, rpe: 8 } }],
        },
      ],
    }
    const body = routineToApi(r, index, true)
    expect(body.slots[0].options).toEqual(['00000000-0000-7000-8000-000000000002', '00000000-0000-7000-8000-000000000001'])
    const api = {
      id: r.id,
      name: 'Pierna',
      slots: [
        {
          position: 0,
          options: body.slots[0].options.map((id, position) => ({ position, exercise: { id } })),
          sets: body.slots[0].sets.map((s, position) => ({ ...s, id: 's1', position })),
        },
      ],
    }
    const back = routineFromApi(api, index)
    expect(back.moves[0].exercise.id).toBe('squat')
    expect(back.moves[0].alternatives?.[0].id).toBe('bench-press')
    expect(back.moves[0].rest).toEqual({ R: 150 })
    expect(back.moves[0].sets[0].target).toEqual({ kg: 100, reps: 5, rpe: 8 })
  })
  it('una sesión de fuerza conserva series, descensos y esfuerzo', () => {
    const w = {
      id: '00000000-0000-7000-8000-0000000000bb',
      name: 'Torso',
      date: '2026-12-01',
      created: '2026-12-01T08:00:00Z',
      start: '09:00',
      end: '10:05',
      notes: '',
      moves: [
        {
          exercise: { id: 'bench-press', name: 'Press de banca', muscle: 'Pecho', equipment: 'Barra' },
          sets: [
            { id: 'a', type: 'W' as const, kg: 40, reps: 10, time: '09:05', done: true },
            { id: 'b', type: 'F' as const, kg: 80, reps: 6, rpe: 9, time: '09:10', done: true, drops: [{ kg: 60, reps: 5 }] },
          ],
        },
      ],
    }
    const body = strengthToApi(w, index, 'RPE', { create: true, knownRoutine: () => false })
    expect(body.id).toBe(w.id)
    expect(body.started_at).toBe('2026-12-01T08:00:00.000Z')
    expect(body.exercises[0].sets[1]).toMatchObject({ set_kind: 'dropset', weight_kg: 80, reps: 6, rpe: 9, drops: [{ weight_kg: 60, reps: 5 }] })
    const api = {
      id: w.id,
      name: 'Torso',
      local_date: '2026-12-01',
      started_at: body.started_at,
      completed_at: body.completed_at,
      session_type: 'strength',
      effort_scale: 'rpe',
      exercises: [
        {
          position: 0,
          exercise_id: '00000000-0000-7000-8000-000000000001',
          name: 'Press de banca',
          sets: body.exercises[0].sets.map((s: object, position: number) => ({ ...s, id: 'x' + position, position })),
        },
      ],
    }
    const back = workoutFromApi(api, index, 'RPE')
    expect(back).toMatchObject({ date: '2026-12-01', start: '09:00', end: '10:05' })
    expect(back.moves[0].exercise.id).toBe('bench-press')
    expect(back.moves[0].sets.map((s) => [s.type, s.kg, s.reps, s.rpe, s.time])).toEqual([
      ['W', 40, 10, undefined, '09:05'],
      ['F', 80, 6, 9, '09:10'],
    ])
    expect(back.moves[0].sets[1].drops).toEqual([{ kg: 60, reps: 5 }])
    // Guardada en RPE y vista con el perfil en RIR: 10 − 9.
    expect(workoutFromApi(api, index, 'RIR').moves[0].sets[1].rpe).toBe(1)
  })
  it('el cardio usa los tipos del backend y limita la duración a 12 h', () => {
    const body = cardioToApi(
      { ...data.workouts[0], date: '2026-12-17', start: '18:00', cardio: { mode: 'Bici estática', minutes: 900, km: 12.5 } },
      { create: true },
    )
    expect(body).toMatchObject({ activity_type: 'stationary_bike', duration_seconds: 720 * 60, distance_meters: 12500 })
  })
  it('un cardio que acabaría en el futuro se apunta terminando ahora', () => {
    const now = Date.parse('2026-12-17T17:00:00Z')
    expect(cardioStart('2026-12-17', '17:50', 35, now)).toBe('2026-12-17T16:24:59.000Z')
    expect(cardioStart('2026-12-17', '09:00', 35, now)).toBe('2026-12-17T08:00:00.000Z')
  })
  it('los motivos de los días protegidos', () => {
    expect(protectionToApi({ id: 'x', date: '2026-12-01', reason: 'Lesión', area: 'Hombro' })).toEqual({ reason: 'injury', notes: null, zone: 'Hombro' })
    expect(protectionFromApi({ id: 'x', date: '2026-12-01', reason: 'vacation' }).reason).toBe('Vacaciones')
  })
})

describe('cola de cambios', () => {
  const base: Data = seed(false)
  it('apunta solo lo que cambia', () => {
    const next = {
      ...base,
      workouts: [{ ...base.workouts[0], notes: 'cambio' }, ...base.workouts.slice(2)],
      profile: { ...base.profile, goal: 'Fuerza' },
    }
    expect(changes(base, next).sort()).toEqual(
      ['settings', `workout:${base.workouts[0].id}`, `workout:${base.workouts[1].id}`].sort(),
    )
    expect(changes(base, { ...base, draft: base.workouts[0] })).toEqual([])
  })
  it('un mismo elemento solo aparece una vez y al final', () => {
    const s = enqueue(enqueue(emptySync(), ['workout:a', 'plan']), ['workout:a'])
    expect(s.ops).toEqual(['plan', 'workout:a'])
  })
})

describe('login con Google', () => {
  it('vuelve a la portada de esta app', async () => {
    const { googleRedirectUrl } = await import('./session')
    expect(googleRedirectUrl('https://api.aetherhub.es', 'https://zenith.aetherhub.es')).toBe(
      'https://api.aetherhub.es/api/v1/auth/google/redirect?intent=login&return=https%3A%2F%2Fzenith.aetherhub.es%2F',
    )
  })
})
