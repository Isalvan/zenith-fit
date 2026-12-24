import { describe, expect, it } from 'vitest'
import type { Data, Plan, Workout } from './model'
import {
  buildBackupImportPlan,
  createBackupDocument,
  isEmptyPlan,
  parseAndValidateBackupJson,
  serializeBackup,
} from './report-backup'
import { BACKUP_COLLECTION_KEYS, BACKUP_KIND, BACKUP_SCHEMA_VERSION } from './report-types'
import { createBuiltInPresets, generateReport } from './report-builder'

function makeEmptyPlan(start = '2026-12-14'): Plan {
  return {
    id: 'main',
    start,
    weeks: [{ days: [null, null, null, null, null, null, null], deload: false }],
  }
}

function makeActivePlan(): Plan {
  return {
    id: 'main',
    start: '2026-12-07',
    weeks: [
      { days: ['r-push', null, 'r-pull', null, 'r-legs', null, null], deload: false },
      { days: ['r-push', null, 'r-pull', null, null, null, null], deload: true },
    ],
    manual: 0,
    pending: {
      from: '2026-12-21',
      cycle: {
        start: '2026-12-21',
        weeks: [{ days: ['r-push', 'r-pull', null, 'r-legs', null, null, null], deload: false }],
      },
    },
  }
}

function makeWorkout(overrides: Partial<Workout> = {}): Workout {
  return {
    id: 'w-1',
    name: 'Empuje A',
    date: '2026-12-15',
    created: '2026-12-15T18:00:00.000Z',
    start: '18:00',
    end: '19:05',
    notes: 'Buenas sensaciones',
    moves: [
      {
        exercise: {
          id: 'bench-press',
          name: 'Press de banca',
          muscle: 'Pecho',
          equipment: 'Barra',
        },
        sets: [
          { id: 's-1', type: 'W', kg: 60, reps: 8 },
          {
            id: 's-2',
            type: 'R',
            kg: 90,
            reps: 6,
            rpe: 8,
            time: '18:15',
            drops: [{ kg: 70, reps: 8, rpe: 9 }],
          },
        ],
      },
    ],
    ...overrides,
  }
}

function makeBaseData(overrides: Partial<Data> = {}): Data {
  return {
    workouts: [makeWorkout()],
    routines: [
      {
        id: 'r-push',
        name: 'Empuje',
        created: '2026-11-01T10:00:00.000Z',
        moves: makeWorkout().moves,
      },
    ],
    custom: [
      {
        id: 'cust-1',
        name: 'Fondos lastrados',
        muscle: 'Pecho',
        equipment: 'Peso corporal',
        rest: { R: 120, W: 60 },
      },
    ],
    weights: [{ id: 'wt-1', kg: 78.4, date: '2026-12-15', time: '08:00', note: 'En ayunas' }],
    protections: [{ id: 'pr-1', date: '2026-12-12', reason: 'Vacaciones', note: 'Viaje' }],
    templates: [
      {
        id: 'tpl-1',
        name: 'Torso/Pierna 4d',
        cycle: {
          start: '2026-12-01',
          weeks: [{ days: ['r-push', null, 'r-push', null, null, null, null], deload: false }],
        },
      },
    ],
    plan: makeActivePlan(),
    profile: {
      name: 'Alex',
      days: [0, 2, 4],
      goal: 'hipertrofia',
      height: 178,
      birth: '1994-05-10',
      limits: 'Hombro derecho sensible',
      notes: 'Priorizar técnica',
      scale: 'RPE',
      target: 76,
      notifyRest: false,
      notifyDays: [0, 2, 4],
      notifyTime: '18:00',
      notify: false,
    },
    draft: makeWorkout({ id: 'draft-1', name: 'Borrador activo' }),
    seen: [1, 2],
    reportConfigs: [{ id: 'x', name: 'local' }],
    planHistory: [
      {
        from: '2026-10-01',
        cycle: {
          start: '2026-10-01',
          weeks: [{ days: ['r-push', null, null, null, null, null, null], deload: false }],
        },
      },
    ],
    ...overrides,
  }
}

describe('isEmptyPlan', () => {
  it('detects empty plan (single unassigned week, no deload, no pending, no manual, no planHistory)', () => {
    expect(isEmptyPlan(makeEmptyPlan(), [])).toBe(true)
    expect(isEmptyPlan(makeEmptyPlan(), undefined)).toBe(true)
  })

  it('returns false when plan has assigned day, multiple weeks, deload, manual, pending or planHistory', () => {
    expect(isEmptyPlan(makeActivePlan())).toBe(false)

    const withDay = makeEmptyPlan()
    withDay.weeks[0].days[2] = 'r-push'
    expect(isEmptyPlan(withDay)).toBe(false)

    const withDeload = makeEmptyPlan()
    withDeload.weeks[0].deload = true
    expect(isEmptyPlan(withDeload)).toBe(false)

    const withManual = { ...makeEmptyPlan(), manual: 0 }
    expect(isEmptyPlan(withManual)).toBe(false)

    const withPending: Plan = {
      ...makeEmptyPlan(),
      pending: { from: '2026-12-21', cycle: makeEmptyPlan() },
    }
    expect(isEmptyPlan(withPending)).toBe(false)

    const withTwoWeeks: Plan = {
      id: 'main',
      start: '2026-12-14',
      weeks: [
        { days: [null, null, null, null, null, null, null], deload: false },
        { days: [null, null, null, null, null, null, null], deload: false },
      ],
    }
    expect(isEmptyPlan(withTwoWeeks)).toBe(false)

    expect(isEmptyPlan(makeEmptyPlan(), [{ from: '2026-11-01', cycle: makeEmptyPlan('2026-11-01') }])).toBe(
      false,
    )
  })
})

describe('createBackupDocument & validation', () => {
  it('exports the exact 7 §12 collections and excludes non-backup entities', () => {
    const data = makeBaseData()
    const doc = createBackupDocument(data, '2026-12-16T12:00:00.000Z')

    expect(doc.app).toBe('zenith-fit')
    expect(doc.kind).toBe(BACKUP_KIND)
    expect(doc.schemaVersion).toBe(BACKUP_SCHEMA_VERSION)
    expect(Object.keys(doc.collections).sort()).toEqual([...BACKUP_COLLECTION_KEYS].sort())

    expect(doc.collections.workouts).toHaveLength(1)
    expect(doc.collections.routines).toHaveLength(1)
    expect(doc.collections.weekly_plans).toHaveLength(1)
    expect(doc.collections.weekly_plans[0].id).toBe('main')
    expect(doc.collections.weekly_templates).toHaveLength(1)
    expect(doc.collections.custom_exercises).toHaveLength(1)
    expect(doc.collections.weight_logs).toHaveLength(1)
    expect(doc.collections.streak_protections).toHaveLength(1)

    // Excluded fields must not appear
    const raw = serializeBackup(doc)
    expect(raw).not.toContain('draft-1')
    expect(raw).not.toContain('reportConfigs')
    expect(raw).not.toContain('planHistory')
    expect(raw).not.toContain('Hombro derecho sensible')

    // Round-trip validation passes
    const validation = parseAndValidateBackupJson(raw)
    expect(validation.valid).toBe(true)
    expect(validation.errors).toEqual([])
    expect(validation.document?.collections.weekly_plans[0].id).toBe('main')
  })

  it('exports empty weekly_plans when the account has an empty plan without history', () => {
    const data = makeBaseData({ plan: makeEmptyPlan(), planHistory: [] })
    const doc = createBackupDocument(data)
    expect(doc.collections.weekly_plans).toEqual([])
  })

  it('rejects Report Builder "Backup completo" JSON with a dedicated message', () => {
    const data = makeBaseData()
    const fullBackupPreset = createBuiltInPresets().find((p) => p.presetId === 'full-backup')!
    const report = generateReport(data, fullBackupPreset, '2026-12-16')
    expect(report.valid).toBe(true)

    const validation = parseAndValidateBackupJson(report.content)
    expect(validation.valid).toBe(false)
    expect(validation.isReportExport).toBe(true)
    expect(validation.errors[0].message).toContain('Constructor de informes')
  })

  it('rejects corrupt JSON, wrong versions, duplicate IDs, and out-of-range fields', () => {
    expect(parseAndValidateBackupJson('{malformed').valid).toBe(false)
    expect(parseAndValidateBackupJson('[]').valid).toBe(false)

    const validDoc = createBackupDocument(makeBaseData())

    // Unsupported version
    const wrongVersion = { ...validDoc, schemaVersion: 99 }
    const vRes = parseAndValidateBackupJson(JSON.stringify(wrongVersion))
    expect(vRes.valid).toBe(false)
    expect(vRes.errors.some((e) => e.path === 'schemaVersion')).toBe(true)

    // Duplicate IDs
    const dupDoc = createBackupDocument(makeBaseData())
    dupDoc.collections.weight_logs.push({ ...dupDoc.collections.weight_logs[0] })
    const dupRes = parseAndValidateBackupJson(JSON.stringify(dupDoc))
    expect(dupRes.valid).toBe(false)
    expect(dupRes.errors.some((e) => e.message.includes('duplicado'))).toBe(true)

    // Corrupt date, warmup with drops, invalid cardio, wrong plan id, bad muscle
    const corrupt = createBackupDocument(makeBaseData())
    corrupt.collections.workouts[0].date = '2026-02-30'
    corrupt.collections.workouts[0].moves[0].sets[0].drops = [{ kg: 40, reps: 10 }]
    corrupt.collections.workouts[0].cardio = { mode: 'Correr', minutes: 2000 }
    corrupt.collections.weekly_plans[0].id = 'other-id'
    corrupt.collections.custom_exercises[0].muscle = 'Inventado'
    corrupt.collections.weight_logs[0].kg = -5

    const cRes = parseAndValidateBackupJson(JSON.stringify(corrupt))
    expect(cRes.valid).toBe(false)
    expect(cRes.errors.some((e) => e.path.includes('workouts[0].date'))).toBe(true)
    expect(cRes.errors.some((e) => e.path.includes('.drops'))).toBe(true)
    expect(cRes.errors.some((e) => e.path.includes('cardio.minutes'))).toBe(true)
    expect(cRes.errors.some((e) => e.path.includes('weekly_plans[0].id'))).toBe(true)
    expect(cRes.errors.some((e) => e.path.includes('custom_exercises[0].muscle'))).toBe(true)
    expect(cRes.errors.some((e) => e.path.includes('weight_logs[0].kg'))).toBe(true)
  })
})

describe('buildBackupImportPlan (non-destructive & idempotent)', () => {
  it('adds only missing IDs, never overwrites existing records, and preserves an existing plan', () => {
    const current = makeBaseData()
    const editedExisting = makeWorkout({ id: 'w-1', name: 'Versión antigua en copia' })
    const incomingNew = makeWorkout({ id: 'w-2', name: 'Sesión recuperada', date: '2026-12-10' })

    const backupDoc = createBackupDocument(
      makeBaseData({
        workouts: [editedExisting, incomingNew],
        weights: [
          { id: 'wt-1', kg: 99, date: '2026-12-15' },
          { id: 'wt-2', kg: 78.1, date: '2026-12-14' },
        ],
      }),
    )

    const plan = buildBackupImportPlan(current, backupDoc)
    expect(plan.totalToAdd).toBe(2) // w-2 and wt-2
    expect(plan.keptExistingPlan).toBe(true)
    expect(plan.willRestoreMainPlan).toBe(false)
    expect(plan.patch.plan).toBeUndefined()
    expect(plan.patch.workouts?.map((w) => w.id)).toEqual(['w-1', 'w-2'])
    // Existing workout keeps its current name, NOT the older backup version
    expect(plan.patch.workouts?.[0].name).toBe('Empuje A')
    // Existing weight keeps 78.4, NOT 99
    expect(plan.patch.weights?.[0].kg).toBe(78.4)
    expect(plan.patch.weights?.[1].id).toBe('wt-2')

    // Re-importing the same backup after applying patch is completely idempotent
    const afterImport: Data = { ...current, ...plan.patch }
    const secondPass = buildBackupImportPlan(afterImport, backupDoc)
    expect(secondPass.totalToAdd).toBe(0)
    expect(secondPass.patch).toEqual({})
  })

  it('restores main plan only when the account plan has no data and no planHistory', () => {
    const backupDoc = createBackupDocument(makeBaseData({ plan: makeActivePlan() }))

    // Empty account plan + no planHistory -> restores main plan
    const emptyAccount = makeBaseData({
      workouts: [],
      routines: [],
      templates: [],
      custom: [],
      weights: [],
      protections: [],
      plan: makeEmptyPlan(),
      planHistory: [],
    })
    const restorePlan = buildBackupImportPlan(emptyAccount, backupDoc)
    expect(restorePlan.willRestoreMainPlan).toBe(true)
    expect(restorePlan.keptExistingPlan).toBe(false)
    expect(restorePlan.patch.plan?.id).toBe('main')
    expect(restorePlan.patch.plan?.weeks).toHaveLength(2)

    // Empty current plan BUT has planHistory -> keeps account plan, does NOT overwrite
    const accountWithHistory = makeBaseData({
      plan: makeEmptyPlan(),
      planHistory: [{ from: '2026-10-01', cycle: makeEmptyPlan('2026-10-01') }],
    })
    const keepPlan = buildBackupImportPlan(accountWithHistory, backupDoc)
    expect(keepPlan.willRestoreMainPlan).toBe(false)
    expect(keepPlan.keptExistingPlan).toBe(true)
    expect(keepPlan.patch.plan).toBeUndefined()
  })
})
