import { describe, expect, it } from 'vitest'
import type { Data, Workout } from './model'
import {
  createBuiltInPresets,
  createNewCustomConfig,
  deleteReportConfig,
  duplicateReportConfig,
  generateReport,
  loadReportConfigs,
  renameCustomReportConfig,
  resolvePeriod,
  restoreBuiltInPresets,
  validateReportConfig,
} from './report-builder'
import { PREVIEW_CHAR_LIMIT, REPORT_KIND } from './report-types'

function makeSampleData(scale: 'RPE' | 'RIR' = 'RPE'): Data {
  const workouts: Workout[] = [
    {
      id: 'w-old',
      name: 'Empuje inicial',
      date: '2026-11-20',
      created: '2026-11-20T18:00:00.000Z',
      start: '18:00',
      end: '19:00',
      notes: '',
      moves: [
        {
          exercise: { id: 'bench-press', name: 'Press de banca', muscle: 'Pecho', equipment: 'Barra' },
          sets: [
            { id: 's-o1', type: 'W', kg: 60, reps: 10 },
            { id: 's-o2', type: 'R', kg: 80, reps: 6, rpe: 7.5 },
          ],
        },
      ],
    },
    {
      id: 'w-pr',
      name: 'Empuje récord',
      date: '2026-12-14',
      created: '2026-12-14T18:00:00.000Z',
      start: '18:00',
      end: '19:10',
      notes: 'Récord en banca',
      moves: [
        {
          exercise: { id: 'bench-press', name: 'Press de banca', muscle: 'Pecho', equipment: 'Barra' },
          sets: [
            { id: 's-p1', type: 'W', kg: 60, reps: 8 },
            { id: 's-p2', type: 'F', kg: 90, reps: 6, rpe: 9.5 },
            { id: 's-p3', type: 'R', kg: 80, reps: 10, rpe: 8 },
          ],
        },
        {
          exercise: { id: 'squat', name: 'Sentadilla', muscle: 'Piernas', equipment: 'Barra' },
          sets: [{ id: 's-p4', type: 'R', kg: 120, reps: 3, rpe: 8.5 }],
        },
      ],
    },
    {
      id: 'w-cardio',
      name: 'Carrera suave',
      date: '2026-12-15',
      created: '2026-12-15T08:00:00.000Z',
      start: '08:00',
      end: '08:40',
      notes: 'Ritmo aeróbico',
      moves: [],
      cardio: { mode: 'Correr', minutes: 40, km: 7.5, kcal: 480, bpm: 145, steps: 6400 },
    },
    {
      id: 'w-same-day',
      name: 'Espalda tarde',
      date: '2026-12-15',
      created: '2026-12-15T19:00:00.000Z',
      start: '19:00',
      end: '19:50',
      notes: '',
      moves: [
        {
          exercise: { id: 'pull-ups', name: 'Dominadas', muscle: 'Espalda', equipment: 'Peso corporal' },
          sets: [{ id: 's-d1', type: 'R', kg: 10, reps: 8, rpe: 7 }],
        },
      ],
    },
  ]

  return {
    workouts,
    routines: [],
    custom: [],
    weights: [
      { id: 'wt-1', kg: 78.6, date: '2026-12-09', note: 'Post viaje' },
      { id: 'wt-2', kg: 78.0, date: '2026-12-15', time: '07:45' },
    ],
    protections: [{ id: 'p-1', date: '2026-12-16', reason: 'Personal' }],
    templates: [],
    plan: {
      id: 'main',
      start: '2026-12-14',
      weeks: [{ days: [null, null, null, null, null, null, null], deload: false }],
    },
    profile: {
      name: 'Lucía',
      days: [0, 2, 4],
      goal: 'fuerza',
      height: 170,
      birth: '1992-03-14',
      limits: '',
      notes: 'Preparando ciclo de fuerza',
      scale,
      target: 76,
      notifyRest: false,
      notifyDays: [],
      notifyTime: '18:00',
      notify: false,
    },
  }
}

describe('Report presets & config management', () => {
  it('loads all 5 §10 built-in presets when reportConfigs is undefined or empty', () => {
    const presets = loadReportConfigs(undefined)
    expect(presets).toHaveLength(5)
    expect(presets.map((p) => p.name)).toEqual([
      'Seguimiento semanal para ChatGPT',
      'Solo peso',
      'Últimos entrenamientos',
      'Progresión de ejercicios',
      'Backup completo',
    ])
    expect(loadReportConfigs([])).toHaveLength(5)
    expect(loadReportConfigs(['corrupt', null, 42])).toHaveLength(5)
  })

  it('supports duplicate, rename custom only, delete, and restore built-ins keeping custom', () => {
    const base = createBuiltInPresets()
    const dup = duplicateReportConfig(base, base[0].id)!
    expect(dup.created.builtIn).toBe(false)
    expect(dup.created.name).toContain('(copia)')

    // Renaming a built-in must have no effect
    const attemptBuiltInRename = renameCustomReportConfig(dup.configs, base[0].id, 'Hackeada')
    expect(attemptBuiltInRename.find((c) => c.id === base[0].id)?.name).toBe(base[0].name)

    // Renaming custom succeeds
    const renamed = renameCustomReportConfig(dup.configs, dup.created.id, 'Mi semanal')
    expect(renamed.find((c) => c.id === dup.created.id)?.name).toBe('Mi semanal')

    // Deleting a built-in and restoring brings back all 5 built-ins AND keeps custom
    const afterDelete = deleteReportConfig(renamed, base[1].id)
    expect(afterDelete.some((c) => c.id === base[1].id)).toBe(false)

    const restored = restoreBuiltInPresets(afterDelete)
    expect(restored.filter((c) => c.builtIn)).toHaveLength(5)
    expect(restored.some((c) => c.name === 'Mi semanal')).toBe(true)

    // Creating custom config directly works
    const custom = createNewCustomConfig(base[2], 'Solo fuerza reciente')
    expect(custom.builtIn).toBe(false)
    expect(custom.name).toBe('Solo fuerza reciente')
  })
})

describe('resolvePeriod', () => {
  it('resolves all 10 period modes accurately in YYYY-MM-DD', () => {
    const ref = '2026-12-16' // Wednesday
    expect(resolvePeriod({ mode: '7d' }, ref)).toMatchObject({ from: '2026-12-10', to: '2026-12-16' })
    expect(resolvePeriod({ mode: '30d' }, ref)).toMatchObject({ from: '2026-11-17', to: '2026-12-16' })
    expect(resolvePeriod({ mode: '90d' }, ref)).toMatchObject({ from: '2026-09-18', to: '2026-12-16' })
    expect(resolvePeriod({ mode: 'current-week' }, ref)).toMatchObject({
      from: '2026-12-14',
      to: '2026-12-20',
    })
    expect(resolvePeriod({ mode: 'previous-week' }, ref)).toMatchObject({
      from: '2026-12-07',
      to: '2026-12-13',
    })
    expect(resolvePeriod({ mode: 'current-month' }, ref)).toMatchObject({
      from: '2026-12-01',
      to: '2026-12-31',
    })
    expect(resolvePeriod({ mode: 'previous-month' }, ref)).toMatchObject({
      from: '2026-11-01',
      to: '2026-11-30',
    })
    expect(resolvePeriod({ mode: 'previous-month' }, '2026-01-10')).toMatchObject({
      from: '2025-12-01',
      to: '2025-12-31',
    })
    expect(resolvePeriod({ mode: 'last-n', lastN: 7 }, ref)).toMatchObject({ kind: 'last-n', lastN: 7 })
    expect(resolvePeriod({ mode: 'custom', from: '2026-12-01', to: '2026-12-15' }, ref)).toMatchObject({
      from: '2026-12-01',
      to: '2026-12-15',
    })
    expect(resolvePeriod({ mode: 'all' }, ref)).toMatchObject({ kind: 'all' })
  })
})

describe('validateReportConfig', () => {
  it('detects empty sections, bad custom range, invalid lastN, invalid effort bounds and goal', () => {
    const cfg = createBuiltInPresets()[0]
    // Disable all
    cfg.sections.weight.enabled = false
    cfg.sections.workouts.enabled = false
    cfg.sections.records.enabled = false
    cfg.sections.progression.enabled = false
    cfg.sections.adherence.enabled = false
    expect(validateReportConfig(cfg, 'RPE')).toHaveLength(1)

    // Re-enable with invalid values
    cfg.sections.workouts.enabled = true
    cfg.sections.workouts.period = { mode: 'custom', from: '2026-12-20', to: '2026-12-10' }
    cfg.sections.workouts.minEffort = 9
    cfg.sections.workouts.maxEffort = 6
    cfg.sections.workouts.setTypes = []

    cfg.sections.records.enabled = true
    cfg.sections.records.period = { mode: 'last-n', lastN: 0 }
    cfg.sections.records.setTypes = ['W']

    cfg.sections.adherence.enabled = true
    cfg.sections.adherence.weeklyGoal = 9

    const errs = validateReportConfig(cfg, 'RPE')
    expect(errs.length).toBeGreaterThanOrEqual(6)
  })
})

describe('generateReport: filters, metrics, adherence, JSON/MD & truncation', () => {
  it('filters workouts by PR, notes, muscles, set types and RPE/RIR equivalence', () => {
    const dataRir = makeSampleData('RIR')
    const cfg = createBuiltInPresets()[2] // recent-workouts
    cfg.sections.workouts.period = { mode: 'all' }
    cfg.sections.workouts.onlyWithRecords = true

    const prOnly = generateReport(dataRir, cfg, '2026-12-16')
    expect(prOnly.valid).toBe(true)
    expect(prOnly.sectionCounts.workouts).toBe(1) // Only w-pr beat prior bench-press history
    expect(prOnly.content).toContain('Empuje récord')
    expect(prOnly.content).not.toContain('Empuje inicial')

    // Filter by RIR <= 1 (equivalent to RPE >= 9 -> matches only the 9.5 RPE set on bench press!)
    cfg.sections.workouts.onlyWithRecords = false
    cfg.sections.workouts.maxEffort = 1
    cfg.format = 'json'
    const rirReport = generateReport(dataRir, cfg, '2026-12-16')
    expect(rirReport.valid).toBe(true)
    const parsed = JSON.parse(rirReport.content) as {
      kind: string
      restorableAsBackup: boolean
      sections: { workouts: { summary: { totalSessions: number; totalSets: number } } }
    }
    expect(parsed.kind).toBe(REPORT_KIND)
    expect(parsed.restorableAsBackup).toBe(false)
    expect(parsed.sections.workouts.summary.totalSessions).toBe(1)
    expect(parsed.sections.workouts.summary.totalSets).toBe(1)
  })

  it('computes adherence with cardio, unique ISO dates, weekday breakdown and goal fallback', () => {
    const data = makeSampleData()
    // Remove profile days/weekly/monthly to verify fallback to 4
    data.profile.days = []
    const cfg = createBuiltInPresets()[0]
    cfg.format = 'json'
    cfg.sections.weight.enabled = false
    cfg.sections.workouts.enabled = false
    cfg.sections.records.enabled = false
    cfg.sections.progression.enabled = false
    cfg.sections.adherence = {
      enabled: true,
      period: { mode: 'current-week' },
      includeCardio: true,
    }

    const rep = generateReport(data, cfg, '2026-12-16')
    expect(rep.valid).toBe(true)
    const json = JSON.parse(rep.content) as {
      sections: {
        adherence: {
          totalSessions: number
          activeDays: number
          weeklyGoal: number
          goalSource: string
          byWeekday: { day: string; sessions: number; activeDays: number }[]
        }
      }
    }
    // 2026-12-14 (Mon: w-pr) + 2026-12-15 (Tue: w-cardio + w-same-day) -> 3 sessions, 2 distinct ISO dates
    expect(json.sections.adherence.totalSessions).toBe(3)
    expect(json.sections.adherence.activeDays).toBe(2)
    expect(json.sections.adherence.weeklyGoal).toBe(4)
    expect(json.sections.adherence.goalSource).toBe('fallback')
    expect(json.sections.adherence.byWeekday[0]).toEqual({ day: 'Lunes', sessions: 1, activeDays: 1 })
    expect(json.sections.adherence.byWeekday[1]).toEqual({ day: 'Martes', sessions: 2, activeDays: 1 })

    // Report custom weeklyGoal overrides profile/fallback
    cfg.sections.adherence.weeklyGoal = 5
    const repOverride = generateReport(data, cfg, '2026-12-16')
    const jsonOverride = JSON.parse(repOverride.content) as {
      sections: { adherence: { weeklyGoal: number; goalSource: string } }
    }
    expect(jsonOverride.sections.adherence.weeklyGoal).toBe(5)
    expect(jsonOverride.sections.adherence.goalSource).toBe('report')
  })

  it('truncates preview at 6,000 characters while preserving full content for copy/download', () => {
    const data = makeSampleData()
    // Add many workouts with detailed notes to exceed 6,000 chars
    for (let i = 0; i < 30; i++) {
      data.workouts.push({
        ...data.workouts[1],
        id: `w-bulk-${i}`,
        name: `Sesión volumen extenso #${i + 1}`,
        date: '2026-12-14',
        notes:
          'Detalle extenso de sensaciones, técnica, velocidad concéntrica y fatiga acumulada en el bloque principal.',
      })
    }
    const cfg = createBuiltInPresets()[2]
    cfg.sections.workouts.period = { mode: 'all' }
    cfg.detail = 'full'

    const rep = generateReport(data, cfg, '2026-12-16')
    expect(rep.valid).toBe(true)
    expect(rep.charCount).toBeGreaterThan(PREVIEW_CHAR_LIMIT)
    expect(rep.truncated).toBe(true)
    expect(rep.preview.length).toBe(PREVIEW_CHAR_LIMIT)
    expect(rep.content.length).toBe(rep.charCount)
    expect(rep.estimatedTokens).toBe(Math.ceil(rep.charCount / 4))
  })

  it('reports empty sections clearly when filters match zero records', () => {
    const data = makeSampleData()
    const cfg = createBuiltInPresets()[0]
    cfg.sections.weight.onlyWithNotes = true
    cfg.sections.weight.period = { mode: '7d' } // wt-1 (with note) is 2026-12-09, outside 7d of 2026-12-16

    const rep = generateReport(data, cfg, '2026-12-16')
    expect(rep.valid).toBe(true)
    expect(rep.emptySections).toContain('weight')
  })
})
