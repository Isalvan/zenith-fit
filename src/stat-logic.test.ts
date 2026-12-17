import { describe, it, expect } from 'vitest'
import {
  type Data,
  type Exercise,
  type Move,
  type SetRow,
  type Workout,
  type Cardio,
  add,
  monday,
  num,
  rm,
} from './model'
import {
  analyze,
  basics,
  cardioStats,
  chainOf,
  closedMonths,
  computeAchievements,
  diffDays,
  dots,
  dotsNow,
  families,
  fresh,
  freshness,
  hm,
  levels,
  liftSummary,
  longestWeekStreak,
  monthOf,
  monthly,
  nearestWeight,
  nextMonth,
  prevMonth,
  ranges,
  relative,
  tons,
  tree,
} from './stat-logic'

const ex = (id: string, name: string, muscle = 'Pecho', equipment = 'Barra'): Exercise => ({
  id,
  name,
  muscle,
  equipment,
})
const bench = ex('bench-press', 'Press de banca', 'Pecho', 'Barra')
const squat = ex('squat', 'Sentadilla', 'Piernas', 'Barra')
const deadlift = ex('deadlift', 'Peso muerto', 'Piernas', 'Barra')
const ohp = ex('overhead-press', 'Press militar', 'Hombros', 'Barra')
const pullups = ex('pull-ups', 'Dominadas', 'Espalda', 'Peso corporal')
const row = ex('barbell-row', 'Remo con barra', 'Espalda', 'Barra')
const dips = ex('dips', 'Fondos en paralelas', 'Pecho', 'Peso corporal')

const mkSet = (
  id: string,
  kg: number,
  reps: number,
  type: SetRow['type'] = 'R',
  extra: Partial<SetRow> = {},
): SetRow => ({ id, kg, reps, type, ...extra })

const mkStrength = (id: string, date: string, moves: Move[], extra: Partial<Workout> = {}): Workout => ({
  id,
  name: 'Fuerza',
  date,
  created: `${date}T10:00:00.000Z`,
  start: '10:00',
  end: '11:00',
  notes: '',
  moves,
  ...extra,
})

const mkCardio = (id: string, date: string, cardio: Cardio, extra: Partial<Workout> = {}): Workout => ({
  id,
  name: cardio.mode,
  date,
  created: `${date}T10:00:00.000Z`,
  start: '10:00',
  end: '10:45',
  notes: '',
  moves: [],
  cardio,
  ...extra,
})

const baseData = (over: Partial<Data> = {}): Data => ({
  workouts: [],
  routines: [],
  custom: [],
  weights: [],
  protections: [],
  templates: [],
  plan: {
    id: 'p1',
    start: '2026-01-05',
    weeks: [{ days: ['r1', null, 'r2', null, 'r3', null, null], deload: false }],
  },
  profile: {
    name: 'Tester',
    days: [0, 2, 4],
    goal: 'Fuerza',
    height: 178,
    birth: '1995-01-01',
    limits: '',
    notes: '',
    scale: 'RPE',
    notifyRest: false,
    notifyDays: [],
    notifyTime: '18:00',
    notify: false,
  },
  ...over,
})

describe('utilidades y clasificación de ejercicios', () => {
  it('formatea duraciones, tonelaje y diferencias de días', () => {
    expect(hm(45)).toBe('45 min')
    expect(hm(60)).toBe('1 h')
    expect(hm(95)).toBe('1 h 35 min')
    expect(tons(850)).toBe(`${num(850, 0)} kg`)
    expect(tons(1500)).toBe(`${num(1.5, 1)} t`)
    expect(diffDays('2026-01-01', '2026-01-10')).toBe(9)
    expect(diffDays('2026-01-10', '2026-01-01')).toBe(-9)
    expect(diffDays('2026-03-01', '2026-03-01')).toBe(0)
  })

  it('navega meses con cambios de año', () => {
    expect(monthOf('2026-03-15')).toBe('2026-03')
    expect(nextMonth('2026-12')).toBe('2027-01')
    expect(nextMonth('2026-05')).toBe('2026-06')
    expect(prevMonth('2026-01')).toBe('2025-12')
    expect(prevMonth('2026-05')).toBe('2026-04')
  })

  it('reconoce básicos y excluye variantes no válidas', () => {
    expect(basics.bench(bench)).toBe(true)
    expect(basics.bench(ex('incline-db-press', 'Press inclinado mancuernas'))).toBe(false)
    expect(basics.bench(ex('m', 'Press banca máquina'))).toBe(false)
    expect(basics.squat(squat)).toBe(true)
    expect(basics.squat(ex('bulg', 'Sentadilla búlgara', 'Piernas'))).toBe(false)
    expect(basics.deadlift(ex('rdl', 'Peso muerto rumano', 'Piernas'))).toBe(true)
    expect(basics.ohp(ohp)).toBe(true)
    expect(basics.ohp(ex('db-ohp', 'Press militar mancuernas', 'Hombros'))).toBe(false)
    expect(basics.pull(pullups)).toBe(true)
    expect(basics.row(row)).toBe(true)
    expect(basics.dip(dips)).toBe(true)
  })

  it('clasifica cadena anterior y posterior', () => {
    expect(chainOf(row)).toBe('posterior')
    expect(chainOf(ex('leg-curl', 'Curl femoral', 'Piernas'))).toBe('posterior')
    expect(chainOf(ex('hip', 'Hip thrust en máquina', 'Piernas'))).toBe('posterior')
    expect(chainOf(ex('fp', 'Face pulls', 'Hombros'))).toBe('posterior')
    expect(chainOf(ex('tp', 'Tricep pushdown', 'Brazos'))).toBe('posterior')
    expect(chainOf(bench)).toBe('anterior')
    expect(chainOf(squat)).toBe('anterior')
  })
})

describe('análisis de fuerza, récords por rango y PRs', () => {
  it('unifica ejercicios por nombre, excluye calentamiento de marcas y registra PRs', () => {
    const w1 = mkStrength('w1', '2026-02-01', [
      {
        exercise: bench,
        sets: [mkSet('s0', 60, 10, 'W'), mkSet('s1', 80, 5, 'R'), mkSet('s2', 70, 10, 'R')],
      },
    ])
    const w2 = mkStrength('w2', '2026-02-08', [
      {
        exercise: ex('custom-bench', 'Press de banca', 'Pecho', 'Barra'),
        sets: [mkSet('s3', 95, 2, 'R')],
      },
    ])
    const c1 = mkCardio('c1', '2026-02-05', { mode: 'Correr', minutes: 30, km: 5 })
    const { lifts, prs } = analyze(baseData({ workouts: [w2, c1, w1] }))

    expect(lifts).toHaveLength(1)
    expect(ranges).toHaveLength(3)

    const summary = liftSummary(lifts[0])
    expect(summary).toEqual({
      kg: 95,
      e1rm: rm({ kg: 95, reps: 2 }),
      volume: 1890,
      sessions: 2,
      last: '2026-02-08',
    })

    expect(lifts[0].records[0]).toEqual({ kg: 95, reps: 2, date: '2026-02-08' })
    expect(lifts[0].records[1]).toEqual({ kg: 80, reps: 5, date: '2026-02-01' })
    expect(lifts[0].records[2]).toEqual({ kg: 70, reps: 10, date: '2026-02-01' })

    expect(prs).toHaveLength(1)
    expect(prs[0]).toMatchObject({
      workout: 'w2',
      date: '2026-02-08',
      e1rm: rm({ kg: 95, reps: 2 }),
      previous: rm({ kg: 70, reps: 10 }),
    })
  })
})

describe('estadísticas de cardio', () => {
  it('agrega todas las modalidades y filtra por modalidad concreta', () => {
    const data = baseData({
      workouts: [
        mkCardio('c1', '2026-02-02', {
          mode: 'Correr',
          minutes: 40,
          km: 8,
          kcal: 500,
          steps: 7200,
          bpm: 145,
        }),
        mkCardio('c2', '2026-02-10', { mode: 'Ciclismo', minutes: 60, km: 22, kcal: 620 }),
        mkStrength('s1', '2026-02-04', [{ exercise: bench, sets: [mkSet('a', 80, 5)] }]),
      ],
    })
    const all = cardioStats(data)
    expect(all.sessions).toBe(2)
    expect(all.minutes).toBe(100)
    expect(all.km).toBe(30)
    expect(all.kcal).toBe(1120)
    expect(all.steps).toBe(7200)
    expect(all.list[0].id).toBe('c2')

    const run = cardioStats(data, 'Correr')
    expect(run.sessions).toBe(1)
    expect(run.km).toBe(8)

    const rowing = cardioStats(data, 'Remo')
    expect(rowing.sessions).toBe(0)
    expect(rowing.minutes).toBe(0)
  })
})

describe('peso corporal, fuerza relativa y DOTS', () => {
  it('elige el peso más cercano y en empate prioriza fecha igual o anterior', () => {
    const empty = baseData()
    expect(nearestWeight(empty, '2026-02-06')).toBeUndefined()

    const d1 = baseData({
      weights: [
        { id: 'a', date: '2026-02-01', kg: 80 },
        { id: 'b', date: '2026-02-11', kg: 82 },
      ],
    })
    const d2 = baseData({
      weights: [
        { id: 'b', date: '2026-02-11', kg: 82 },
        { id: 'a', date: '2026-02-01', kg: 80 },
      ],
    })
    expect(nearestWeight(d1, '2026-02-03')).toBe(80)
    expect(nearestWeight(d1, '2026-02-09')).toBe(82)
    expect(nearestWeight(d1, '2026-02-06')).toBe(80)
    expect(nearestWeight(d2, '2026-02-06')).toBe(80)
  })

  it('calcula DOTS y fuerza relativa por básico', () => {
    expect(dots(0, 80)).toBe(0)
    expect(dots(500, 0)).toBe(0)
    expect(dots(500, 80)).toBe(344.8)
    expect(dots(500, 70)).toBeGreaterThan(dots(500, 80))

    const data = baseData({
      weights: [{ id: 'w1', date: '2026-02-10', kg: 80 }],
      workouts: [
        mkStrength('s1', '2026-02-10', [
          { exercise: squat, sets: [mkSet('1', 120, 1)] },
          { exercise: bench, sets: [mkSet('2', 100, 1)] },
        ]),
      ],
    })
    const rel = relative(data)
    expect(rel.find((r) => r.id === 'squat')?.points[0].ratio).toBe(1.5)
    expect(rel.find((r) => r.id === 'bench')?.points[0].ratio).toBe(1.25)
    expect(rel.find((r) => r.id === 'deadlift')?.points).toHaveLength(0)

    const d = dotsNow(data)
    expect(d.bw).toBe(80)
    expect(d.total).toBe(220)
    expect(d.missing).toEqual(['Peso muerto'])
    expect(d.score).toBe(dots(220, 80))

    const noWeight = dotsNow(baseData({ workouts: data.workouts }))
    expect(noWeight.score).toBe(0)
    expect(noWeight.bw).toBeUndefined()
  })
})

describe('estímulo muscular y equilibrio de cadenas', () => {
  it('calcula días desde el último estímulo, series de 30 días, estado stale e ignora fechas futuras', () => {
    const data = baseData({
      workouts: [
        mkStrength('w1', '2026-03-08', [
          {
            exercise: bench,
            sets: [mkSet('1', 60, 10, 'W'), mkSet('2', 80, 8), mkSet('3', 80, 8), mkSet('4', 80, 8)],
          },
        ]),
        mkStrength('w2', '2026-03-01', [
          {
            exercise: row,
            sets: [mkSet('1', 70, 8), mkSet('2', 70, 8), mkSet('3', 70, 8), mkSet('4', 70, 8)],
          },
        ]),
        mkStrength('w3', '2026-01-15', [{ exercise: squat, sets: [mkSet('1', 100, 5), mkSet('2', 100, 5)] }]),
        mkStrength('w4', '2026-03-12', [{ exercise: ohp, sets: [mkSet('1', 50, 5)] }]),
      ],
    })
    const res = freshness(data, '2026-03-10')
    const byName = Object.fromEntries(res.groups.map((g) => [g.muscle, g]))

    expect(byName['Pecho']).toMatchObject({ days: 2, sets30: 3, stale: false })
    expect(byName['Espalda']).toMatchObject({ days: 9, sets30: 4, stale: true })
    expect(byName['Piernas']).toMatchObject({ days: 54, sets30: 0, stale: true })
    expect(byName['Hombros']).toMatchObject({ days: null, sets30: 0, stale: true })
    expect(res.chain).toEqual({ anterior: 3, posterior: 4 })
  })
})

describe('logros (33 del anexo), niveles, novedades y racha semanal', () => {
  it('devuelve los 33 logros completos ordenados con 4 niveles y 5 secretos', () => {
    const empty = baseData()
    const list = computeAchievements(empty)
    expect(list).toHaveLength(33)
    expect(new Set(list.map((a) => a.id)).size).toBe(33)
    expect(
      list.every((a, i) => a.index === i && a.tiers.length === 4 && a.level === 0 && a.progress === 0),
    ).toBe(true)
    expect(new Set(list.map((a) => a.family)).size).toBe(families.length)
    expect(list.filter((a) => a.secret)).toHaveLength(5)
    expect(levels(empty)).toHaveLength(33)
    expect(levels(empty).every((l) => l === 0)).toBe(true)
  })

  it('calcula racha semanal considerando días protegidos', () => {
    const w1 = add(monday(), -28)
    const w2 = add(monday(), -21)
    const w3 = add(monday(), -14)
    const w4 = add(monday(), -7)
    const workouts = [
      // semana 1: 3 días (cumple meta 3)
      mkStrength('a1', w1, []),
      mkStrength('a2', add(w1, 2), []),
      mkStrength('a3', add(w1, 4), []),
      // semana 2: 2 días + 1 protección (cumple)
      mkStrength('b1', w2, []),
      mkStrength('b2', add(w2, 2), []),
      // semana 3: 1 día (rompe racha)
      mkStrength('c1', w3, []),
      // semana 4: 3 días (nueva racha de 1)
      mkStrength('d1', w4, []),
      mkStrength('d2', add(w4, 2), []),
      mkStrength('d3', add(w4, 4), []),
    ]
    const data = baseData({
      workouts,
      protections: [{ id: 'pr1', date: add(w2, 4), reason: 'Viaje' }],
    })
    expect(longestWeekStreak(data)).toBe(2)
  })

  it('evalúa reglas específicas de fuerza, cardio, récords, secretos y novedades', () => {
    const m0 = add(monday(), -42)
    const workouts: Workout[] = [
      // 5 sesiones madrugadoras (<08:30) y 5 nocturnas (>=21:00), incluyendo fines de semana y relámpago
      ...Array.from({ length: 5 }, (_, i) =>
        mkStrength(`dawn-${i}`, add(m0, i), [{ exercise: bench, sets: [mkSet(`b-${i}`, 90, 5)] }], {
          start: '07:30',
          end: '08:10',
        }),
      ),
      ...Array.from({ length: 5 }, (_, i) =>
        mkStrength(
          `night-${i}`,
          add(m0, 5 + i * 7),
          [
            {
              exercise: row,
              sets: [
                mkSet(`r2-${i}`, 100, 2), // no cuenta para Tracción Pesada (<3 reps)
                mkSet(`r3-${i}`, 80, 3), // sí cuenta: nivel 2
              ],
            },
          ],
          { start: '21:15', end: '21:55' },
        ),
      ),
      // sesión con 12 series al fallo en 40 min (relámpago + fallo + drops + relativos + volumen)
      mkStrength(
        'blitz',
        '2026-02-15',
        [
          {
            exercise: bench,
            sets: [
              mkSet('rb', 120, 1, 'F', {
                drops: [
                  { kg: 100, reps: 5 },
                  { kg: 80, reps: 6 },
                  { kg: 60, reps: 8 },
                ],
              }),
            ],
          },
          { exercise: squat, sets: [mkSet('sq', 150, 1, 'R', { rpe: 10 })] },
          { exercise: deadlift, sets: [mkSet('dl', 220, 1, 'R')] },
          { exercise: pullups, sets: [mkSet('pu', 20, 15, 'R')] },
          { exercise: dips, sets: [mkSet('dp', 0, 25, 'R')] },
          { exercise: ohp, sets: Array.from({ length: 9 }, (_, i) => mkSet(`oh-${i}`, 45, 5, 'F')) },
        ],
        { start: '12:00', end: '12:40', volume: 10500 },
      ),
      // cardio: 1 sesión larga con bpm bajo (no cuenta en aeróbica) + 1 sesión válida de 100 min
      mkCardio('car1', '2026-02-16', {
        mode: 'Caminar',
        minutes: 205,
        km: 6,
        kcal: 320,
        steps: 10000,
        bpm: 102,
      }),
      mkCardio('car2', '2026-02-18', {
        mode: 'Correr',
        minutes: 100,
        km: 12,
        kcal: 650,
        steps: 42000,
        bpm: 138,
      }),
    ]
    const weights = Array.from({ length: 7 }, (_, i) => ({
      id: `w-${i}`,
      date: add('2026-02-10', i),
      kg: 80,
    }))
    const data = baseData({
      workouts,
      weights,
      protections: [
        { id: 'p1', date: add(m0, 7), reason: 'Descanso' }, // lunes (planificado)
        { id: 'p2', date: add(m0, 9), reason: 'Trabajo' }, // miércoles (planificado)
      ],
    })
    const byId = Object.fromEntries(computeAchievements(data).map((a) => [a.id, a]))

    expect(byId.dawn.level).toBe(1)
    expect(byId.scale.level).toBe(1)
    expect(byId.shield.level).toBe(1)
    expect(byId.bench.level).toBe(4)
    expect(byId.squat.level).toBe(4)
    expect(byId.deadlift.level).toBe(4)
    expect(byId.pullups.level).toBe(4)
    expect(byId.row.level).toBe(4)
    expect(byId.dips.level).toBe(4)
    expect(byId.leviathan.level).toBe(4)
    expect(byId.asphalt.level).toBe(4)
    expect(byId.endurance.level).toBe(2)
    expect(byId.combustion.level).toBe(4)
    expect(byId.cadence.level).toBe(2)
    expect(byId.aerobic.level).toBe(4)
    expect(byId.relative.level).toBe(4) // peso muerto 220/80 = 2.75x >= 2.5x
    expect(byId.night.level).toBe(1)
    expect(byId.weekend.level).toBe(1) // 5 sábados/domingos
    expect(byId.repeat.level).toBe(0)
    expect(byId.effort.level).toBeGreaterThan(0)
    expect(byId.lightning.level).toBe(2)

    // novedades respecto a data.seen
    expect(fresh(data).length).toBeGreaterThan(0)
    const cur = levels(data)
    expect(fresh({ ...data, seen: cur })).toHaveLength(0)

    const prevSeen = [...cur]
    const benchIdx = byId.bench.index
    prevSeen[benchIdx] = cur[benchIdx] - 1
    expect(fresh({ ...data, seen: prevSeen }).map((a) => a.id)).toEqual(['bench'])
  })

  it('evalúa Maestro de la Descarga en semanas de descarga del plan', () => {
    const w0 = add(monday(), -14)
    const data = baseData({
      plan: {
        id: 'p-deload',
        start: w0,
        weeks: [{ days: ['r1', 'r2', null, 'r3', 'r4', null, null], deload: true }],
      },
      workouts: [mkStrength('d1', w0, []), mkStrength('d2', add(w0, 2), [])],
    })
    const deload = computeAchievements(data).find((a) => a.id === 'deload')!
    expect(deload.level).toBe(1)
  })
})

describe('árbol de progresión (10 nodos)', () => {
  it('mantiene bloqueados los 10 nodos en vacío y respeta dependencias entre nodos', () => {
    const emptyNodes = tree(baseData())
    expect(emptyNodes).toHaveLength(10)
    expect(emptyNodes.every((n) => !n.done)).toBe(true)

    // cumple requisitos propios de T2 (150 series y 2 básicos nivel 2) pero falta el tonelaje por sesión de T1
    const blockedT2 = baseData({
      workouts: Array.from({ length: 10 }, (_, i) =>
        mkStrength(
          `w-${i}`,
          add(monday(), -70 + i),
          [
            {
              exercise: i % 2 === 0 ? bench : squat,
              sets: Array.from({ length: 15 }, (_, j) => mkSet(`s-${i}-${j}`, i % 2 === 0 ? 45 : 55, 2)),
            },
          ],
          { volume: 1650 },
        ),
      ),
    })
    const nodesBlocked = Object.fromEntries(tree(blockedT2).map((n) => [n.id, n]))
    expect(nodesBlocked.T1.done).toBe(false)
    expect(nodesBlocked.T2.done).toBe(false)
  })

  it('desbloquea ramas Fuerza, Cardio y la cima APEX al cumplir 2 nodos finales y 4 logros nivel IV', () => {
    const start = add(monday(), -140)
    const strengthWorkouts: Workout[] = Array.from({ length: 25 }, (_, i) =>
      mkStrength(
        `s-${i}`,
        add(start, i * 2),
        [
          {
            exercise: i === 0 ? deadlift : bench,
            sets: Array.from({ length: 40 }, (_, j) => mkSet(`set-${i}-${j}`, i === 0 ? 220 : 130, 3)),
          },
        ],
        { volume: 60000 },
      ),
    )

    const cardioWorkouts: Workout[] = [
      mkCardio('c-ultra', add(start, 60), { mode: 'Correr', minutes: 3000, km: 42, kcal: 1500, bpm: 130 }),
    ]

    const data = baseData({ workouts: [...strengthWorkouts, ...cardioWorkouts] })
    const nodes = Object.fromEntries(tree(data).map((n) => [n.id, n]))

    expect(nodes.T1.done).toBe(true)
    expect(nodes.T2.done).toBe(true)
    expect(nodes.T3.done).toBe(true)
    expect(nodes.M1.done).toBe(true)
    expect(nodes.M2.done).toBe(true)
    expect(nodes.M3.done).toBe(true)
    expect(nodes.APEX.done).toBe(true)
  })
})

describe('resumen mensual navegable', () => {
  it('lista solo meses cerrados con actividad en orden descendente', () => {
    const data = baseData({
      workouts: [
        mkStrength('a', '2026-01-20', []),
        mkStrength('b', '2026-03-05', []),
        mkStrength('c', '2026-03-15', []),
        mkStrength('d', '2026-04-02', []),
      ],
    })
    expect(closedMonths(data, '2026-04-10')).toEqual(['2026-03', '2026-01'])
  })

  it('calcula métricas, ejercicio líder, PRs deduplicados, semanas y protecciones del mes', () => {
    const data = baseData({
      workouts: [
        // histórico previo en febrero
        mkStrength('prev', '2026-02-20', [{ exercise: bench, sets: [mkSet('p0', 80, 5)] }]),
        // marzo: semana 1 cumple meta (3 días de fuerza) y dos PRs seguidos en banca
        mkStrength('m1', '2026-03-02', [{ exercise: bench, sets: [mkSet('1', 90, 5)] }], {
          start: '10:00',
          end: '11:00',
        }),
        mkStrength('m2', '2026-03-04', [{ exercise: bench, sets: [mkSet('2', 95, 5)] }], {
          start: '10:00',
          end: '10:45',
        }),
        mkStrength('m3', '2026-03-06', [{ exercise: squat, sets: [mkSet('3', 100, 5)] }], {
          start: '10:00',
          end: '10:30',
        }),
        // semana 2: solo cardio
        mkCardio('m4', '2026-03-10', { mode: 'Correr', minutes: 40, km: 7.5 }),
      ],
      protections: [{ id: 'pr1', date: '2026-03-12', reason: 'Descanso' }],
    })

    const sum = monthly(data, '2026-03')
    expect(sum.month).toBe('2026-03')
    expect(sum.first).toBe('2026-03-01')
    expect(sum.last).toBe('2026-03-31')
    expect(sum.sessions).toBe(4)
    expect(sum.strength).toBe(3)
    expect(sum.cardio).toBe(1)
    expect(sum.days).toBe(4)
    expect(sum.minutes).toBe(175)
    expect(sum.tonnage).toBe(1425)
    expect(sum.km).toBe(7.5)
    expect(sum.top).toEqual({ name: 'Press de banca', volume: 925 })
    expect(sum.prs).toHaveLength(1)
    expect(sum.prs[0]).toMatchObject({
      e1rm: rm({ kg: 95, reps: 5 }),
      previous: rm({ kg: 80, reps: 5 }),
    })
    expect(sum.goal).toBe(3)
    expect(sum.goalWeeks).toBe(1)
    expect(sum.activeWeeks).toBe(2)
    expect(sum.protections).toBe(1)
  })
})
