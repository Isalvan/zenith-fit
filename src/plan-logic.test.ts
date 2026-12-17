import { describe, expect, it } from 'vitest'
import { catalog } from './catalog'
import { type Cycle, type Exercise, type Plan, type Routine, type Template, type Workout } from './model'
import {
  ROUTINE_EXAMPLE_JSON,
  SINGLE_EXAMPLE_JSON,
  allExercises,
  applyImmediateCycleUpdate,
  applyPlanChange,
  applyRoutinesImport,
  cloneRoutine,
  countScheduledDays,
  createDefaultMove,
  createTemplate,
  discardPendingPlan,
  effectiveRestSeconds,
  ensurePlan,
  exportRoutinesJson,
  findExerciseInLibrary,
  fromDisplayEffort,
  nextMonday,
  parseRoutinesJson,
  parseSingleWorkoutJson,
  removeRoutineFromPlanAndTemplates,
  resizeCycleWeeks,
  routineActualDuration,
  sanitizeRoutineForSave,
  toDisplayEffort,
  validateExerciseDraft,
  validateRoutineDraft,
} from './plan-logic'

const bench = catalog.find((e) => e.id === 'bench-press')!
const squat = catalog.find((e) => e.id === 'squat')!

describe('Biblioteca y resolución de ejercicios', () => {
  it('resuelve coincidencias por ID estable y por nombre normalizado sin acentos', () => {
    const custom: Exercise[] = [
      { id: 'c-1', name: 'Hip Thrust Barra', muscle: 'Piernas', equipment: 'Barra' },
    ]
    expect(findExerciseInLibrary('bench-press', custom)?.id).toBe('bench-press')
    expect(findExerciseInLibrary('press de banca', custom)?.id).toBe('bench-press')
    expect(findExerciseInLibrary('  JALON   AL PECHO ', custom)?.id).toBe('lat-pulldown')
    expect(findExerciseInLibrary('hip thrust barra', custom)?.id).toBe('c-1')
    expect(findExerciseInLibrary('No existe', custom)).toBeNull()
  })

  it('combina catálogo y propios evitando duplicados', () => {
    const custom: Exercise[] = [
      { id: 'c-1', name: 'Remo Pendlay con pausa de 3 s', muscle: 'Espalda', equipment: 'Barra' },
      { id: 'dup', name: 'Press de banca', muscle: 'Pecho', equipment: 'Barra' },
    ]
    const list = allExercises(custom)
    expect(list.length).toBe(catalog.length + 1)
  })

  it('valida nombre único <= 60 caracteres y descansos entre 15 y 600 s', () => {
    const custom: Exercise[] = [
      { id: 'c-1', name: 'Fondos en paralelas', muscle: 'Pecho', equipment: 'Peso corporal' },
    ]
    expect(validateExerciseDraft('', 'Pecho', 'Barra', undefined, custom)).toBeTruthy()
    expect(validateExerciseDraft('a'.repeat(61), 'Pecho', 'Barra', undefined, custom)).toBeTruthy()
    expect(validateExerciseDraft('Press de banca', 'Pecho', 'Barra', undefined, custom)).toBeTruthy()
    expect(
      validateExerciseDraft('fondos en paralelas', 'Pecho', 'Peso corporal', undefined, custom),
    ).toBeTruthy()
    expect(
      validateExerciseDraft('Fondos en paralelas', 'Pecho', 'Peso corporal', undefined, custom, 'c-1'),
    ).toBeNull()
    expect(
      validateExerciseDraft('Remo Pendlay con pausa de 3 s', 'Espalda', 'Barra', { R: 10 }, custom),
    ).toBeTruthy()
    expect(
      validateExerciseDraft('Remo Pendlay con pausa de 3 s', 'Espalda', 'Barra', { R: 605 }, custom),
    ).toBeTruthy()
    expect(
      validateExerciseDraft('Remo Pendlay con pausa de 3 s', 'Espalda', 'Barra', { R: 90.5 }, custom),
    ).toBeTruthy()
    expect(
      validateExerciseDraft(
        'Remo Pendlay con pausa de 3 s',
        'Espalda',
        'Barra',
        { W: 60, R: 150, F: 180, D: 150 },
        custom,
      ),
    ).toBeNull()
  })

  it('respeta la prioridad de descansos (fijo > tipo rutina > biblioteca > base)', () => {
    const exWithRest: Exercise = { ...bench, rest: { W: 45, R: 135 } }
    expect(
      effectiveRestSeconds({ exercise: exWithRest, sets: [], restSeconds: 180, rest: { R: 150 } }, 'R'),
    ).toBe(180)
    expect(effectiveRestSeconds({ exercise: exWithRest, sets: [], rest: { R: 150 } }, 'R')).toBe(150)
    expect(effectiveRestSeconds({ exercise: exWithRest, sets: [] }, 'R')).toBe(135)
    expect(effectiveRestSeconds({ exercise: exWithRest, sets: [] }, 'D')).toBe(150)
    expect(effectiveRestSeconds({ exercise: bench, sets: [] }, 'W')).toBe(60)
    expect(effectiveRestSeconds({ exercise: bench, sets: [] }, 'F')).toBe(120)
  })
})

describe('Rutinas, esfuerzo y duración real', () => {
  it('convierte correctamente RPE y RIR (RPE = 10 - RIR)', () => {
    expect(toDisplayEffort(8, 'RPE')).toBe(8)
    expect(toDisplayEffort(8, 'RIR')).toBe(2)
    expect(fromDisplayEffort(2, 'RIR')).toBe(8)
    expect(fromDisplayEffort(8.5, 'RPE')).toBe(8.5)
  })

  it('calcula la media real excluyendo cardio y soportando cruce de medianoche', () => {
    const workouts: Workout[] = [
      {
        id: 'w1',
        name: 'Empuje',
        date: '2026-12-10',
        created: '',
        start: '18:00',
        end: '19:00',
        notes: '',
        routineId: 'r1',
        moves: [],
      },
      {
        id: 'w2',
        name: 'Empuje',
        date: '2026-12-12',
        created: '',
        start: '23:30',
        end: '00:20',
        notes: '',
        routineId: 'r1',
        moves: [],
      },
      {
        id: 'w3',
        name: 'Cardio',
        date: '2026-12-13',
        created: '',
        start: '08:00',
        end: '08:40',
        notes: '',
        routineId: 'r1',
        moves: [],
        cardio: { mode: 'Correr', minutes: 40 },
      },
    ]
    expect(routineActualDuration('r1', workouts)).toEqual({ avg: 55, count: 2 })
    expect(routineActualDuration('r-none', workouts)).toBeNull()
  })

  it('valida borrador de rutina y clona generando nuevos identificadores', () => {
    const move = createDefaultMove(bench)
    expect(validateRoutineDraft('', [move])).toBeTruthy()
    expect(validateRoutineDraft('Empuje', [])).toBeTruthy()
    expect(validateRoutineDraft('Empuje', [move])).toBeNull()
    const saved = sanitizeRoutineForSave(undefined, 'Empuje A', [move])
    const copy = cloneRoutine(saved)
    expect(copy.id).not.toBe(saved.id)
    expect(copy.moves[0].sets[0].id).not.toBe(saved.moves[0].sets[0].id)
    expect(copy.name).toBe('Empuje A (copia)')
  })
})

describe('Intercambio JSON (§4) e importación puntual (§3)', () => {
  it('parsea el ejemplo de rutinas y resuelve ejercicios del catálogo', () => {
    const res = parseRoutinesJson(ROUTINE_EXAMPLE_JSON, [])
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.routines).toHaveLength(1)
    expect(res.routines[0].moves).toHaveLength(3)
    expect(res.routines[0].moves[0].exercise.id).toBe('bench-press')
    expect(res.createdExercises).toHaveLength(0)
    expect(res.matchedCount).toBeGreaterThanOrEqual(3)
  })

  it('crea ejercicios propios deduplicados, convierte RIR y limita alternativas a 4', () => {
    const payload = JSON.stringify({
      routines: [
        {
          name: 'Personalizada',
          moves: [
            {
              exercise: 'Prensa inclinada especial',
              muscle: 'Piernas',
              equipment: 'Máquina',
              alternatives: [
                'Sentadilla',
                'Prensa de piernas',
                'Extensión de piernas',
                'Curl femoral',
                'Elevación de talones',
              ],
              sets: [{ type: 'R', kg: 120, reps: 10, rir: 2 }],
            },
            {
              exercise: 'prensa inclinada especial',
              sets: 2,
            },
          ],
        },
      ],
    })
    const parsed = parseRoutinesJson(payload, [])
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.createdExercises).toHaveLength(1)
    expect(parsed.routines[0].moves[0].exercise.id).toBe(parsed.routines[0].moves[1].exercise.id)
    expect(parsed.routines[0].moves[0].sets[0].target?.rpe).toBe(8)
    expect(parsed.routines[0].moves[0].alternatives).toHaveLength(4)
    expect(parsed.routines[0].moves[1].sets).toHaveLength(2)
  })

  it('exporta y vuelve a importar rutinas manteniendo estructura', () => {
    const r: Routine = {
      id: 'r1',
      name: 'Fuerza',
      moves: [createDefaultMove(bench), createDefaultMove(squat)],
    }
    const exported = exportRoutinesJson([r])
    const parsed = parseRoutinesJson(exported, [])
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.routines[0].name).toBe('Fuerza')
    expect(parsed.routines[0].moves.map((m) => m.exercise.id)).toEqual(['bench-press', 'squat'])
  })

  it('rechaza JSON inválido o sin ejercicios aprovechables y valida destino al sustituir', () => {
    expect(parseRoutinesJson('{roto', []).ok).toBe(false)
    expect(parseRoutinesJson('{"routines":[{"name":"Vacía","moves":[]}]}', []).ok).toBe(false)
    const parsed = parseRoutinesJson(ROUTINE_EXAMPLE_JSON, [])
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const existing: Routine[] = [{ id: 'r-dest', name: 'Destino', moves: [createDefaultMove(squat)] }]
    expect('error' in applyRoutinesImport(existing, [], parsed, 'replace', undefined)).toBe(true)
    const replaced = applyRoutinesImport(existing, [], parsed, 'replace', 'r-dest')
    expect('error' in replaced).toBe(false)
    if ('error' in replaced) return
    expect(replaced.routines).toHaveLength(1)
    expect(replaced.routines[0].id).toBe('r-dest')
    expect(replaced.routines[0].name).toBe('Destino')
    expect(replaced.routines[0].moves[0].exercise.id).toBe('bench-press')
  })

  it('importación puntual genera rutina efímera válida sin tocar inventario', () => {
    const res = parseSingleWorkoutJson(SINGLE_EXAMPLE_JSON, [])
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.routine.id.startsWith('once-')).toBe(true)
    expect(res.routine.moves.length).toBe(3)
    expect(res.estimatedMinutes).toBeGreaterThan(0)
  })
})

describe('Planificación semanal y versionado (§4)', () => {
  it('provee un plan vacío válido por defecto si falta o no tiene semanas', () => {
    const p = ensurePlan(undefined, '2026-12-16')
    expect(p.id).toBe('main')
    expect(p.start).toBe('2026-12-16')
    expect(p.weeks).toEqual([{ days: [null, null, null, null, null, null, null], deload: false }])
  })

  it('aplica el plan inicial inmediatamente y guarda planHistory', () => {
    const empty = ensurePlan(undefined, '2026-12-16')
    const nextCycle: Cycle = {
      start: '2026-12-16',
      weeks: [{ days: ['r1', null, 'r2', null, 'r3', null, null], deload: false }],
    }
    const res = applyPlanChange(empty, nextCycle, [], '2026-12-16')
    expect(res.pending).toBe(false)
    expect(countScheduledDays(res.plan.weeks[0])).toBe(3)
    expect(res.planHistory).toHaveLength(1)
    expect(res.planHistory[0].from).toBe('2026-12-14')
  })

  it('mover martes a jueves (mismos 3 días) aplica esta semana; añadir cuarto día queda pendiente para el lunes', () => {
    const active: Plan = {
      id: 'main',
      start: '2026-12-07',
      weeks: [{ days: ['r1', 'r2', null, null, 'r3', null, null], deload: false }],
    }

    // Mover martes (1) a jueves (3): mantiene 3 días -> inmediato
    const movedCycle: Cycle = {
      start: '2026-12-07',
      weeks: [{ days: ['r1', null, null, 'r2', 'r3', null, null], deload: false }],
    }
    const imm = applyPlanChange(active, movedCycle, [], '2026-12-16')
    expect(imm.pending).toBe(false)
    expect(imm.plan.weeks[0].days[3]).toBe('r2')
    expect(imm.plan.pending).toBeUndefined()
    expect(imm.planHistory.length).toBe(2)
    expect(imm.planHistory[0].from).toBe('2026-12-07')
    expect(imm.planHistory[1].from).toBe('2026-12-14')

    // Añadir cuarto día (sábado 5): cambia de 3 a 4 -> pendiente próximo lunes (2026-12-21)
    const fourDays: Cycle = {
      start: '2026-12-07',
      weeks: [{ days: ['r1', null, null, 'r2', 'r3', 'r4', null], deload: false }],
    }
    const pend = applyPlanChange(imm.plan, fourDays, imm.planHistory, '2026-12-16')
    expect(pend.pending).toBe(true)
    expect(pend.plan.pending?.from).toBe(nextMonday('2026-12-16'))
    expect(pend.plan.pending?.from).toBe('2026-12-21')
    expect(countScheduledDays(pend.plan.weeks[0])).toBe(3)
    expect(countScheduledDays(pend.plan.pending?.cycle.weeks[0])).toBe(4)

    // Descartar pendiente mantiene el plan activo sin cambios
    const discarded = discardPendingPlan(pend.plan, '2026-12-16')
    expect(discarded.pending).toBeUndefined()
    expect(countScheduledDays(discarded.weeks[0])).toBe(3)
  })

  it('limita las semanas entre 1 y 12, actualiza rotación manual/automática y limpia rutinas eliminadas', () => {
    const base: Cycle = {
      start: '2026-12-14',
      manual: 2,
      weeks: [
        { days: ['r1', null, null, null, null, null, null], deload: false },
        { days: ['r2', null, null, null, null, null, null], deload: false },
        { days: ['r1', null, null, null, null, null, null], deload: true },
      ],
    }
    expect(resizeCycleWeeks(base, 15).weeks).toHaveLength(12)
    const shrunk = resizeCycleWeeks(base, 2)
    expect(shrunk.weeks).toHaveLength(2)
    expect(shrunk.manual).toBe(1)

    const plan: Plan = { id: 'main', ...base }
    const updated = applyImmediateCycleUpdate(
      plan,
      { weeks: plan.weeks, start: '2026-12-16' },
      [],
      '2026-12-16',
    )
    expect(updated.plan.manual).toBeUndefined()
    expect(updated.plan.start).toBe('2026-12-16')
    expect(updated.planHistory).toHaveLength(1)

    const tpl: Template = createTemplate('Bloque 3 sem', base, '2026-12-16')
    const cleaned = removeRoutineFromPlanAndTemplates('r1', plan, [tpl], '2026-12-16')
    expect(cleaned.plan.weeks[0].days[0]).toBeNull()
    expect(cleaned.plan.weeks[1].days[0]).toBe('r2')
    expect(cleaned.templates[0].cycle.weeks[0].days[0]).toBeNull()
  })
})
