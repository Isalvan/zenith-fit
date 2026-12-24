import { describe, it, expect } from 'vitest'
import { originalCatalog as catalog } from './catalog'
import { goal, add, volume, duration, monday, today, rm, type Workout, type Move, type SetRow } from './model'
import { seed, blankWorkout } from './seed'
import { streak, pending, weekStats } from './metrics'
import {
  baseRest,
  restFor,
  progression,
  plates,
  dropErrors,
  merge3,
  cardioErrors,
  fromCardio,
  normalize,
  rirToRpe,
  isRecord,
} from './log-core'
import { activate, fresh, retry, saveLocal, clearDevice } from './repository'
import { createBackupDocument, parseAndValidateBackupJson, serializeBackup } from './report-backup'
const day = '2026-12-16'
const row: SetRow = { type: 'R', id: 's', kg: 80, reps: 10, rpe: 8 }
const move: Move = { exercise: catalog[0], sets: [row] }
const session = (date = day): Workout => ({
  ...blankWorkout(),
  date,
  moves: [structuredClone(move)],
  start: '23:35',
  end: '00:35',
})
describe('Catálogo y métricas', () => {
  it('incluye 35 identificadores únicos y 5 grupos poblados', () => {
    expect(new Set(catalog.map((x) => x.id)).size).toBe(35)
    expect(new Set(catalog.map((x) => x.muscle)).size).toBe(5)
  })
  it('prioriza la meta de días, semanal, mensual y de reserva', () => {
    const p = seed(true).profile
    expect(goal({ ...p, days: [1, 3], weekly: 5 })).toBe(2)
    expect(goal({ ...p, weekly: 3, monthly: 25 })).toBe(3)
    expect(goal({ ...p, monthly: 19 })).toBe(5)
    expect(goal(p)).toBe(4)
  })
  it('separa fechas, sesiones y carga de cardio al cruzar medianoche', () => {
    const s = seed(true),
      w = session()
    s.workouts = [
      w,
      session(),
      session('2026-12-14'),
      { ...session(), cardio: { mode: 'Remo', minutes: 30 }, moves: [] },
    ]
    const stats = weekStats(s, monday(day), day)
    expect(stats.lifts.length).toBe(3)
    expect(stats.dates.size).toBe(2)
    expect(stats.load).toBe(3 * 60 * 8 + 30 * 7)
    expect(duration(w)).toBe(60)
  })
  it('protección futura, pasada y fuerza con precedencia', () => {
    const data = seed(true)
    data.workouts = [session('2026-12-14'), session(day)]
    data.protections = [{ id: 'p', date: '2026-12-18', reason: 'Vacaciones' }]
    expect(weekStats(data, monday(day), day).required).toBe(4)
    expect(weekStats(data, monday(day), '2026-12-18').required).toBe(3)
    data.workouts.push(session('2026-12-18'))
    expect(weekStats(data, monday(day), '2026-12-18').required).toBe(4)
  })
  it('una semana justificada enlaza sin sumar días', () => {
    const data = seed(true)
    data.profile.days = [1, 3]
    data.workouts = [session('2026-12-01'), session('2026-12-03'), session(day)]
    data.protections = [8, 10].map((i) => ({ date: add('2026-11-30', i), id: String(i), reason: 'Personal' }))
    expect(streak(data, day)).toBe(3)
    data.protections = []
    expect(streak(data, day)).toBe(1)
  })
  it('una ejecución cubre la aparición más antigua', () => {
    const data = seed()
    data.plan = {
      id: 'main',
      start: day,
      weeks: [{ deload: false, days: ['torso', null, 'torso', null, null, null, null] }],
    }
    data.workouts = [{ ...session(), routineId: 'torso' }]
    expect(pending(data, day).map((p) => p.d)).toEqual([2])
  })
  it('Brzycki limita a treinta repeticiones', () => {
    expect(rm({ kg: 90, reps: 1 })).toBe(90)
    expect(rm(row)).toBe(106.7)
    expect(rm({ ...row, reps: 70 })).toBe(rm({ ...row, reps: 30 }))
  })
})
describe('Registro', () => {
  it('discos, esfuerzo y progresión', () => {
    expect(plates(82.5)).toEqual({ side: [25, 5, 1.25], rest: 0 })
    expect(rirToRpe(2)).toBe(8)
    expect(progression(row)).toMatchObject({ kg: 82.5, reps: 10 })
    expect(progression({ ...row, rpe: 9 })).toMatchObject({ kg: 80, reps: 11 })
    expect(progression({ ...row, rpe: undefined })).toMatchObject({ kg: 80, reps: 11 })
  })
  it('orden de descansos y valores base', () => {
    expect(baseRest).toEqual({ W: 60, R: 120, F: 120, D: 150 })
    const ex = { ...catalog[0], rest: { R: 50 } }
    expect(restFor(move, row, [ex])).toBe(50)
    expect(restFor({ ...move, rest: { R: 55 } }, row, [ex])).toBe(55)
    expect(restFor({ ...move, restSeconds: 100, rest: { R: 55 } }, row, [ex])).toBe(100)
    expect(restFor(move, { type: 'R', drops: [row] })).toBe(150)
  })
  it('impide reducciones parciales y cuenta las completas', () => {
    const w = session()
    w.moves[0].sets[0].drops = [{ kg: 45 }, { rpe: 7 }]
    expect(dropErrors(w)).toHaveLength(2)
    w.moves[0].sets[0].drops = [
      { kg: 40, reps: 6 },
      { kg: 30, reps: 5 },
    ]
    expect(dropErrors(w)).toHaveLength(0)
    expect(normalize(w).volume).toBe(1190)
  })
  it('respeta el mínimo histórico de una marca', () => {
    const hist = { rm: 77, set: row, date: day }
    expect(isRecord(row, 0, move)).toBe(false)
    expect(isRecord(row, 0, move, hist)).toBe(true)
    expect(isRecord({ ...row, type: 'W' }, 0, move, hist)).toBe(false)
    expect(isRecord(row, 1, move, hist)).toBe(false)
  })
  it('combina ediciones compatibles y cuenta la colisión local', () => {
    const base = session(),
      local = structuredClone(base),
      remote = structuredClone(base)
    local.moves[0].sets[0].kg = 85
    remote.moves[0].sets[0].kg = 90
    remote.notes = 'Con cinturón'
    remote.moves[0].sets.push({ ...row, id: 'extra' })
    const { workout, conflicts } = merge3(base, local, remote)
    expect(conflicts).toBe(1)
    expect(workout.notes).toBe(remote.notes)
    expect(workout.moves[0].sets[0].kg).toBe(85)
    expect(volume(workout)).toBe(1650)
  })
  it('los extremos de cardio se validan de forma inclusiva', () => {
    const form = fromCardio({ mode: 'Correr', minutes: 1440, steps: 200000, bpm: 30, km: 500, kcal: 10000 })
    expect(cardioErrors(form)).toEqual({})
    expect(
      Object.keys(
        cardioErrors({ ...form, minutes: '0', steps: '200001', bpm: '251', km: '501', kcal: '10001' }),
      ),
    ).toHaveLength(5)
  })
})
describe('Recuperación', () => {
  it('importa la copia propia con sus colecciones y valida la cuenta precargada', () => {
    const data = seed()
    const result = parseAndValidateBackupJson(serializeBackup(createBackupDocument(data)))
    expect(result.valid, JSON.stringify(result.errors).slice(0, 400)).toBe(true)
  })
  it('activa el plan el lunes de vigencia', () => {
    const store = fresh(true)
    store.data.plan.pending = {
      from: today(),
      cycle: { start: today(), weeks: [{ days: Array(7).fill(null), deload: true }] },
    }
    const { data } = activate(store)
    expect(data.plan.pending).toBeUndefined()
    expect(data.plan.weeks[0].deload).toBe(true)
  })
  it('reintentar dos veces no duplica el registro', () => {
    const store = fresh(true),
      w = session()
    store.data.draft = w
    const queued = saveLocal(store, w, false, true)
    expect(queued.data.draft).toBeUndefined()
    expect(queued.data.workouts).toHaveLength(0)
    const done = retry(retry(queued))
    expect(done.data.workouts.map((w) => w.id)).toEqual([w.id])
  })
  it('tras cinco intentos solo se reanuda manualmente', () => {
    let s = saveLocal(fresh(true), session(), false, true)
    for (let i = 0; i < 5; i++) s = retry(s, false, true)
    expect(retry(s).queue[0].failed).toBe(true)
    expect(retry(s, true).data.workouts).toHaveLength(1)
  })
  it('editar o añadir cardio no borra el borrador y limpiar no borra el historial confirmado', () => {
    const s = fresh(true)
    s.data.draft = session()
    const t = saveLocal(s, { ...session(), moves: [], cardio: { mode: 'Remo', minutes: 20 } }, false, false)
    expect(t.data.draft).toBe(s.data.draft)
    expect(saveLocal(t, session(), true, false).data.draft).toBe(s.data.draft)
    expect(clearDevice(t).data.draft).toBeUndefined()
    expect(clearDevice(t).data.workouts.length).toBe(1)
  })
})
