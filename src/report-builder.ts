import { catalog } from './catalog'
import {
  add,
  dateOf,
  days,
  desc,
  duration,
  entries,
  fmt,
  goal,
  monday,
  norm,
  num,
  rm,
  same,
  today,
  tonnage,
  uid,
  weekday,
  type Data,
  type Effort,
  type Entry,
  type Exercise,
  type Kind,
  type Move,
  type SetRow,
  type Weight,
  type Workout,
} from './model'
import { isValidYmd } from './report-backup'
import {
  PREVIEW_CHAR_LIMIT,
  REPORT_KIND,
  REPORT_SECTION_IDS,
  REPORT_SECTION_LABELS,
  type AdherenceSectionConfig,
  type BuiltInPresetId,
  type CustomDetailOptions,
  type GeneratedReport,
  type PeriodConfig,
  type PeriodMode,
  type ProgressionSectionConfig,
  type RecordsSectionConfig,
  type ReportConfig,
  type ReportDetailLevel,
  type ReportFormat,
  type ReportSectionId,
  type ReportSectionsConfig,
  type ReportValidationError,
  type WeightSectionConfig,
  type WorkoutsSectionConfig,
} from './report-types'

/* ==================== Defaults & Built-in Presets ==================== */

export function defaultCustomDetail(): CustomDetailOptions {
  return {
    includeProfileContext: true,
    includeNotes: true,
    includeSets: true,
    includeDropSets: true,
    includeCardioMetrics: true,
    includeMuscleBreakdown: true,
    includeWeightEntries: true,
    includeWeightTrend: true,
    includeRepRangeRecords: true,
    includeProgressionTimeline: true,
    includeAdherenceByWeekday: true,
    includeAdherenceWeeklyTable: true,
  }
}

export function defaultSections(period: PeriodConfig = { mode: '30d' }): ReportSectionsConfig {
  return {
    weight: {
      enabled: false,
      period: { ...period },
      onlyWithNotes: false,
    },
    workouts: {
      enabled: false,
      period: { ...period },
      modality: 'all',
      muscles: [],
      exerciseIds: [],
      setTypes: ['R', 'F', 'W'],
      onlyWithRecords: false,
      onlyWithNotes: false,
    },
    records: {
      enabled: false,
      period: { ...period },
      muscles: [],
      exerciseIds: [],
      setTypes: ['R', 'F'],
    },
    progression: {
      enabled: false,
      period: { ...period },
      muscles: [],
      exerciseIds: [],
      setTypes: ['R', 'F'],
      onlyWithRecords: false,
      onlyWithNotes: false,
    },
    adherence: {
      enabled: false,
      period: { ...period },
      includeCardio: true,
    },
  }
}

function cloneConfig<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

export function createBuiltInPresets(): ReportConfig[] {
  const weeklySections = defaultSections({ mode: '30d' })
  weeklySections.weight = { enabled: true, period: { mode: '7d' }, onlyWithNotes: false }
  weeklySections.workouts = {
    enabled: true,
    period: { mode: 'current-week' },
    modality: 'all',
    muscles: [],
    exerciseIds: [],
    setTypes: ['R', 'F', 'W'],
    onlyWithRecords: false,
    onlyWithNotes: false,
  }
  weeklySections.records = {
    enabled: true,
    period: { mode: '30d' },
    muscles: [],
    exerciseIds: [],
    setTypes: ['R', 'F'],
  }
  weeklySections.progression = {
    enabled: true,
    period: { mode: '30d' },
    muscles: [],
    exerciseIds: [],
    setTypes: ['R', 'F'],
    onlyWithRecords: false,
    onlyWithNotes: false,
  }
  weeklySections.adherence = {
    enabled: true,
    period: { mode: 'current-week' },
    includeCardio: true,
  }

  const weightOnlySections = defaultSections({ mode: '30d' })
  weightOnlySections.weight = { enabled: true, period: { mode: '30d' }, onlyWithNotes: false }

  const recentWorkoutsSections = defaultSections({ mode: '30d' })
  recentWorkoutsSections.workouts = {
    enabled: true,
    period: { mode: 'last-n', lastN: 5 },
    modality: 'all',
    muscles: [],
    exerciseIds: [],
    setTypes: ['R', 'F', 'W'],
    onlyWithRecords: false,
    onlyWithNotes: false,
  }

  const progressionSections = defaultSections({ mode: '90d' })
  progressionSections.progression = {
    enabled: true,
    period: { mode: '90d' },
    muscles: [],
    exerciseIds: [],
    setTypes: ['R', 'F'],
    onlyWithRecords: false,
    onlyWithNotes: false,
  }
  progressionSections.records = {
    enabled: true,
    period: { mode: '90d' },
    muscles: [],
    exerciseIds: [],
    setTypes: ['R', 'F'],
  }

  const fullBackupSections = defaultSections({ mode: 'all' })
  fullBackupSections.weight.enabled = true
  fullBackupSections.workouts.enabled = true
  fullBackupSections.records.enabled = true
  fullBackupSections.progression.enabled = true
  fullBackupSections.adherence.enabled = true

  return [
    {
      id: 'preset-weekly-chatgpt',
      name: 'Seguimiento semanal para ChatGPT',
      builtIn: true,
      presetId: 'weekly-chatgpt',
      description: 'Resumen semanal con contexto de perfil, sesiones, peso, récords y adherencia.',
      format: 'markdown',
      detail: 'analysis',
      includeProfileContext: true,
      customDetail: defaultCustomDetail(),
      sections: weeklySections,
    },
    {
      id: 'preset-weight-only',
      name: 'Solo peso',
      builtIn: true,
      presetId: 'weight-only',
      description: 'Evolución corporal, tendencia de 7 días, extremos y distancia al objetivo.',
      format: 'markdown',
      detail: 'analysis',
      includeProfileContext: false,
      customDetail: defaultCustomDetail(),
      sections: weightOnlySections,
    },
    {
      id: 'preset-recent-workouts',
      name: 'Últimos entrenamientos',
      builtIn: true,
      presetId: 'recent-workouts',
      description: 'Detalle completo serie a serie de las últimas 5 sesiones registradas.',
      format: 'markdown',
      detail: 'full',
      includeProfileContext: false,
      customDetail: defaultCustomDetail(),
      sections: recentWorkoutsSections,
    },
    {
      id: 'preset-exercise-progression',
      name: 'Progresión de ejercicios',
      builtIn: true,
      presetId: 'exercise-progression',
      description: 'Evolución de 1RM estimado, tonelaje y récords en los últimos 90 días.',
      format: 'markdown',
      detail: 'analysis',
      includeProfileContext: false,
      customDetail: defaultCustomDetail(),
      sections: progressionSections,
    },
    {
      id: 'preset-full-backup',
      name: 'Backup completo',
      builtIn: true,
      presetId: 'full-backup',
      description: 'Informe JSON completo de todo el histórico para archivo o análisis externo.',
      format: 'json',
      detail: 'full',
      includeProfileContext: true,
      customDetail: defaultCustomDetail(),
      sections: fullBackupSections,
    },
  ]
}

/* ==================== Config Persistence (data.reportConfigs) ==================== */

const VALID_PERIOD_MODES = new Set<string>([
  '7d',
  '30d',
  '90d',
  'current-week',
  'previous-week',
  'current-month',
  'previous-month',
  'last-n',
  'custom',
  'all',
])
const VALID_FORMATS = new Set<string>(['markdown', 'json'])
const VALID_DETAILS = new Set<string>(['summary', 'analysis', 'full', 'custom'])
const VALID_PRESETS = new Set<string>([
  'weekly-chatgpt',
  'weight-only',
  'recent-workouts',
  'exercise-progression',
  'full-backup',
])
const VALID_KINDS = new Set<string>(['R', 'F', 'W'])

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function sanitizePeriod(raw: unknown, fallback: PeriodConfig): PeriodConfig {
  if (!isRecord(raw)) return { ...fallback }
  const mode =
    typeof raw.mode === 'string' && VALID_PERIOD_MODES.has(raw.mode)
      ? (raw.mode as PeriodMode)
      : fallback.mode
  const out: PeriodConfig = { mode }
  if (typeof raw.lastN === 'number' && Number.isFinite(raw.lastN)) {
    out.lastN = raw.lastN
  } else if (mode === 'last-n') {
    out.lastN = fallback.lastN ?? 5
  }
  if (typeof raw.from === 'string') out.from = raw.from
  if (typeof raw.to === 'string') out.to = raw.to
  return out
}

function sanitizeStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
}

function sanitizeSetTypes(raw: unknown, fallback: Kind[]): Kind[] {
  if (!Array.isArray(raw)) return [...fallback]
  return raw.filter((x): x is Kind => typeof x === 'string' && VALID_KINDS.has(x))
}

function sanitizeOptionalNum(raw: unknown): number | undefined {
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : undefined
}

export function sanitizeReportConfig(raw: unknown): ReportConfig | undefined {
  if (!isRecord(raw)) return undefined
  if (typeof raw.id !== 'string' || !raw.id.trim()) return undefined
  if (typeof raw.name !== 'string' || !raw.name.trim()) return undefined
  if (!isRecord(raw.sections)) return undefined

  const base = defaultSections()
  const s = raw.sections

  const rw = isRecord(s.weight) ? s.weight : {}
  const weight: WeightSectionConfig = {
    enabled: Boolean(rw.enabled),
    period: sanitizePeriod(rw.period, base.weight.period),
    onlyWithNotes: Boolean(rw.onlyWithNotes),
  }

  const rwk = isRecord(s.workouts) ? s.workouts : {}
  const workouts: WorkoutsSectionConfig = {
    enabled: Boolean(rwk.enabled),
    period: sanitizePeriod(rwk.period, base.workouts.period),
    modality: rwk.modality === 'strength' || rwk.modality === 'cardio' ? rwk.modality : 'all',
    muscles: sanitizeStringArray(rwk.muscles),
    exerciseIds: sanitizeStringArray(rwk.exerciseIds),
    setTypes: sanitizeSetTypes(rwk.setTypes, ['R', 'F', 'W']),
    minEffort: sanitizeOptionalNum(rwk.minEffort),
    maxEffort: sanitizeOptionalNum(rwk.maxEffort),
    onlyWithRecords: Boolean(rwk.onlyWithRecords),
    onlyWithNotes: Boolean(rwk.onlyWithNotes),
  }

  const rrec = isRecord(s.records) ? s.records : {}
  const records: RecordsSectionConfig = {
    enabled: Boolean(rrec.enabled),
    period: sanitizePeriod(rrec.period, base.records.period),
    muscles: sanitizeStringArray(rrec.muscles),
    exerciseIds: sanitizeStringArray(rrec.exerciseIds),
    setTypes: sanitizeSetTypes(rrec.setTypes, ['R', 'F']),
    minEffort: sanitizeOptionalNum(rrec.minEffort),
    maxEffort: sanitizeOptionalNum(rrec.maxEffort),
  }

  const rprog = isRecord(s.progression) ? s.progression : {}
  const progression: ProgressionSectionConfig = {
    enabled: Boolean(rprog.enabled),
    period: sanitizePeriod(rprog.period, base.progression.period),
    muscles: sanitizeStringArray(rprog.muscles),
    exerciseIds: sanitizeStringArray(rprog.exerciseIds),
    setTypes: sanitizeSetTypes(rprog.setTypes, ['R', 'F']),
    minEffort: sanitizeOptionalNum(rprog.minEffort),
    maxEffort: sanitizeOptionalNum(rprog.maxEffort),
    onlyWithRecords: Boolean(rprog.onlyWithRecords),
    onlyWithNotes: Boolean(rprog.onlyWithNotes),
  }

  const radh = isRecord(s.adherence) ? s.adherence : {}
  const adherence: AdherenceSectionConfig = {
    enabled: Boolean(radh.enabled),
    period: sanitizePeriod(radh.period, base.adherence.period),
    weeklyGoal: sanitizeOptionalNum(radh.weeklyGoal),
    includeCardio: radh.includeCardio === undefined ? true : Boolean(radh.includeCardio),
  }

  const defCustom = defaultCustomDetail()
  const rawCustom = isRecord(raw.customDetail) ? raw.customDetail : {}
  const customDetail: CustomDetailOptions = {
    includeProfileContext:
      rawCustom.includeProfileContext === undefined
        ? defCustom.includeProfileContext
        : Boolean(rawCustom.includeProfileContext),
    includeNotes:
      rawCustom.includeNotes === undefined ? defCustom.includeNotes : Boolean(rawCustom.includeNotes),
    includeSets: rawCustom.includeSets === undefined ? defCustom.includeSets : Boolean(rawCustom.includeSets),
    includeDropSets:
      rawCustom.includeDropSets === undefined
        ? defCustom.includeDropSets
        : Boolean(rawCustom.includeDropSets),
    includeCardioMetrics:
      rawCustom.includeCardioMetrics === undefined
        ? defCustom.includeCardioMetrics
        : Boolean(rawCustom.includeCardioMetrics),
    includeMuscleBreakdown:
      rawCustom.includeMuscleBreakdown === undefined
        ? defCustom.includeMuscleBreakdown
        : Boolean(rawCustom.includeMuscleBreakdown),
    includeWeightEntries:
      rawCustom.includeWeightEntries === undefined
        ? defCustom.includeWeightEntries
        : Boolean(rawCustom.includeWeightEntries),
    includeWeightTrend:
      rawCustom.includeWeightTrend === undefined
        ? defCustom.includeWeightTrend
        : Boolean(rawCustom.includeWeightTrend),
    includeRepRangeRecords:
      rawCustom.includeRepRangeRecords === undefined
        ? defCustom.includeRepRangeRecords
        : Boolean(rawCustom.includeRepRangeRecords),
    includeProgressionTimeline:
      rawCustom.includeProgressionTimeline === undefined
        ? defCustom.includeProgressionTimeline
        : Boolean(rawCustom.includeProgressionTimeline),
    includeAdherenceByWeekday:
      rawCustom.includeAdherenceByWeekday === undefined
        ? defCustom.includeAdherenceByWeekday
        : Boolean(rawCustom.includeAdherenceByWeekday),
    includeAdherenceWeeklyTable:
      rawCustom.includeAdherenceWeeklyTable === undefined
        ? defCustom.includeAdherenceWeeklyTable
        : Boolean(rawCustom.includeAdherenceWeeklyTable),
  }

  const presetId =
    typeof raw.presetId === 'string' && VALID_PRESETS.has(raw.presetId)
      ? (raw.presetId as BuiltInPresetId)
      : undefined

  return {
    id: raw.id.trim(),
    name: raw.name.trim(),
    builtIn: Boolean(raw.builtIn),
    presetId,
    description: typeof raw.description === 'string' ? raw.description : undefined,
    format:
      typeof raw.format === 'string' && VALID_FORMATS.has(raw.format)
        ? (raw.format as ReportFormat)
        : 'markdown',
    detail:
      typeof raw.detail === 'string' && VALID_DETAILS.has(raw.detail)
        ? (raw.detail as ReportDetailLevel)
        : 'analysis',
    includeProfileContext: Boolean(raw.includeProfileContext),
    customDetail,
    sections: { weight, workouts, records, progression, adherence },
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
  }
}

export function loadReportConfigs(raw: unknown[] | undefined): ReportConfig[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return createBuiltInPresets()
  }
  const parsed: ReportConfig[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    const clean = sanitizeReportConfig(item)
    if (clean && !seen.has(clean.id)) {
      seen.add(clean.id)
      parsed.push(clean)
    }
  }
  return parsed.length > 0 ? parsed : createBuiltInPresets()
}

export function upsertReportConfig(configs: ReportConfig[], next: ReportConfig): ReportConfig[] {
  const stamped: ReportConfig = {
    ...cloneConfig(next),
    updatedAt: new Date().toISOString(),
  }
  const idx = configs.findIndex((c) => c.id === stamped.id)
  if (idx === -1) return [...configs, stamped]
  return configs.map((c, i) => (i === idx ? stamped : c))
}

export function createNewCustomConfig(base: ReportConfig, name: string): ReportConfig {
  return {
    ...cloneConfig(base),
    id: `custom-${uid()}`,
    name: name.trim(),
    builtIn: false,
    presetId: undefined,
    description: 'Plantilla personalizada guardada en este dispositivo.',
    updatedAt: new Date().toISOString(),
  }
}

export function duplicateReportConfig(
  configs: ReportConfig[],
  sourceId: string,
): { configs: ReportConfig[]; created: ReportConfig } | undefined {
  const idx = configs.findIndex((c) => c.id === sourceId)
  if (idx === -1) return undefined
  const src = configs[idx]
  const existingNames = new Set(configs.map((c) => c.name.toLowerCase()))
  let candidate = `${src.name} (copia)`
  let n = 2
  while (existingNames.has(candidate.toLowerCase())) {
    candidate = `${src.name} (copia ${n})`
    n++
  }
  const created = createNewCustomConfig(src, candidate)
  const next = [...configs.slice(0, idx + 1), created, ...configs.slice(idx + 1)]
  return { configs: next, created }
}

export function renameCustomReportConfig(
  configs: ReportConfig[],
  id: string,
  newName: string,
): ReportConfig[] {
  const trimmed = newName.trim()
  if (!trimmed) return configs
  return configs.map((c) =>
    c.id === id && !c.builtIn ? { ...c, name: trimmed, updatedAt: new Date().toISOString() } : c,
  )
}

export function deleteReportConfig(configs: ReportConfig[], id: string): ReportConfig[] {
  if (configs.length <= 1) return configs
  return configs.filter((c) => c.id !== id)
}

export function restoreBuiltInPresets(configs: ReportConfig[]): ReportConfig[] {
  const customOnly = configs.filter((c) => !c.builtIn)
  return [...createBuiltInPresets(), ...customOnly]
}

/* ==================== Period Resolution ==================== */

export interface ResolvedPeriod {
  kind: 'range' | 'last-n' | 'all'
  from?: string
  to?: string
  lastN?: number
  label: string
}

function lastDayOfMonth(year: number, month1Based: number): string {
  const dt = new Date(Date.UTC(year, month1Based, 0))
  return dt.toISOString().slice(0, 10)
}

export function resolvePeriod(period: PeriodConfig, refToday = today()): ResolvedPeriod {
  switch (period.mode) {
    case '7d': {
      const from = add(refToday, -6)
      return { kind: 'range', from, to: refToday, label: `Últimos 7 días (${from} a ${refToday})` }
    }
    case '30d': {
      const from = add(refToday, -29)
      return { kind: 'range', from, to: refToday, label: `Últimos 30 días (${from} a ${refToday})` }
    }
    case '90d': {
      const from = add(refToday, -89)
      return { kind: 'range', from, to: refToday, label: `Últimos 90 días (${from} a ${refToday})` }
    }
    case 'current-week': {
      const from = monday(refToday)
      const to = add(from, 6)
      return { kind: 'range', from, to, label: `Semana actual (${from} a ${to})` }
    }
    case 'previous-week': {
      const from = add(monday(refToday), -7)
      const to = add(from, 6)
      return { kind: 'range', from, to, label: `Semana anterior (${from} a ${to})` }
    }
    case 'current-month': {
      const y = Number(refToday.slice(0, 4))
      const m = Number(refToday.slice(5, 7))
      const from = `${refToday.slice(0, 7)}-01`
      const to = lastDayOfMonth(y, m)
      return { kind: 'range', from, to, label: `Mes actual (${from} a ${to})` }
    }
    case 'previous-month': {
      const y = Number(refToday.slice(0, 4))
      const m = Number(refToday.slice(5, 7))
      const prevY = m === 1 ? y - 1 : y
      const prevM = m === 1 ? 12 : m - 1
      const ym = `${String(prevY).padStart(4, '0')}-${String(prevM).padStart(2, '0')}`
      const from = `${ym}-01`
      const to = lastDayOfMonth(prevY, prevM)
      return { kind: 'range', from, to, label: `Mes anterior (${from} a ${to})` }
    }
    case 'last-n': {
      const count = period.lastN ?? 5
      return { kind: 'last-n', lastN: count, label: `Últimos ${count} registros` }
    }
    case 'custom': {
      const from = period.from ?? ''
      const to = period.to ?? ''
      return { kind: 'range', from, to, label: `Personalizado (${from} a ${to})` }
    }
    case 'all':
    default:
      return { kind: 'all', label: 'Todo el histórico' }
  }
}

export function periodShortLabel(period: PeriodConfig): string {
  switch (period.mode) {
    case '7d':
      return '7 días'
    case '30d':
      return '30 días'
    case '90d':
      return '90 días'
    case 'current-week':
      return 'Sem. actual'
    case 'previous-week':
      return 'Sem. anterior'
    case 'current-month':
      return 'Mes actual'
    case 'previous-month':
      return 'Mes anterior'
    case 'last-n':
      return `Últimos ${period.lastN ?? 5}`
    case 'custom':
      return period.from && period.to ? `${period.from} → ${period.to}` : 'Personalizado'
    case 'all':
      return 'Todo'
  }
}

/* ==================== Validation ==================== */

function validatePeriod(
  period: PeriodConfig,
  section: ReportSectionId,
  errors: ReportValidationError[],
): void {
  const name = REPORT_SECTION_LABELS[section]
  if (period.mode === 'custom') {
    if (!period.from || !period.to || !isValidYmd(period.from) || !isValidYmd(period.to)) {
      errors.push({
        section,
        message: `${name}: indica una fecha de inicio y fin válidas (YYYY-MM-DD).`,
      })
    } else if (period.from > period.to) {
      errors.push({
        section,
        message: `${name}: la fecha de inicio no puede ser posterior a la fecha de fin.`,
      })
    }
  } else if (period.mode === 'last-n') {
    const n = period.lastN
    if (n === undefined || !Number.isInteger(n) || n < 1 || n > 500) {
      errors.push({
        section,
        message: `${name}: «Últimos N» requiere un número entero entre 1 y 500.`,
      })
    }
  }
}

function validateEffortBounds(
  minEffort: number | undefined,
  maxEffort: number | undefined,
  section: ReportSectionId,
  scale: Effort,
  errors: ReportValidationError[],
): void {
  const name = REPORT_SECTION_LABELS[section]
  if (minEffort !== undefined && (!Number.isFinite(minEffort) || minEffort < 0 || minEffort > 10)) {
    errors.push({
      section,
      message: `${name}: el ${scale} mínimo debe estar entre 0 y 10.`,
    })
  }
  if (maxEffort !== undefined && (!Number.isFinite(maxEffort) || maxEffort < 0 || maxEffort > 10)) {
    errors.push({
      section,
      message: `${name}: el ${scale} máximo debe estar entre 0 y 10.`,
    })
  }
  if (
    minEffort !== undefined &&
    maxEffort !== undefined &&
    Number.isFinite(minEffort) &&
    Number.isFinite(maxEffort) &&
    minEffort > maxEffort
  ) {
    errors.push({
      section,
      message: `${name}: el ${scale} mínimo (${minEffort}) no puede superar al máximo (${maxEffort}).`,
    })
  }
}

export function validateReportConfig(config: ReportConfig, scale: Effort): ReportValidationError[] {
  const errors: ReportValidationError[] = []
  const enabled = REPORT_SECTION_IDS.filter((id) => config.sections[id].enabled)

  if (enabled.length === 0) {
    errors.push({
      message: 'Selecciona al menos una sección para generar el informe.',
    })
    return errors
  }

  for (const id of enabled) {
    validatePeriod(config.sections[id].period, id, errors)
  }

  if (config.sections.workouts.enabled) {
    const s = config.sections.workouts
    if (s.modality !== 'cardio' && s.setTypes.length === 0) {
      errors.push({
        section: 'workouts',
        message: 'Entrenamientos: selecciona al menos un tipo de serie (R, F o W).',
      })
    }
    validateEffortBounds(s.minEffort, s.maxEffort, 'workouts', scale, errors)
  }

  if (config.sections.records.enabled) {
    const s = config.sections.records
    const effectiveTypes = s.setTypes.filter((t) => t !== 'W')
    if (effectiveTypes.length === 0) {
      errors.push({
        section: 'records',
        message:
          'Récords personales: selecciona al menos un tipo efectivo (R o F); los calentamientos no computan como récord.',
      })
    }
    validateEffortBounds(s.minEffort, s.maxEffort, 'records', scale, errors)
  }

  if (config.sections.progression.enabled) {
    const s = config.sections.progression
    if (s.setTypes.length === 0) {
      errors.push({
        section: 'progression',
        message: 'Progresión por ejercicio: selecciona al menos un tipo de serie (R, F o W).',
      })
    }
    validateEffortBounds(s.minEffort, s.maxEffort, 'progression', scale, errors)
  }

  if (config.sections.adherence.enabled) {
    const g = config.sections.adherence.weeklyGoal
    if (g !== undefined && (!Number.isInteger(g) || g < 1 || g > 7)) {
      errors.push({
        section: 'adherence',
        message: 'Adherencia: la meta semanal personalizada debe ser un entero entre 1 y 7.',
      })
    }
  }

  return errors
}

/* ==================== Shared Helpers & Exercise Directory ==================== */

export function collectAvailableExercises(data: Data): Exercise[] {
  const list: Exercise[] = []
  const addUnique = (ex: Exercise) => {
    if (!list.some((existing) => same(existing, ex))) {
      list.push(ex)
    }
  }
  catalog.forEach(addUnique)
  data.custom.forEach(addUnique)
  data.routines.forEach((r) => r.moves.forEach((m) => addUnique(m.exercise)))
  data.workouts.forEach((w) => w.moves.forEach((m) => addUnique(m.exercise)))
  return list.sort((a, b) => a.name.localeCompare(b.name, 'es-ES'))
}

export function toDisplayEffort(rpe: number, scale: Effort): number {
  if (scale === 'RIR') return Math.round((10 - rpe) * 10) / 10
  return Math.round(rpe * 10) / 10
}

function matchesEffortFilter(
  setRow: SetRow,
  minEffort: number | undefined,
  maxEffort: number | undefined,
  scale: Effort,
): boolean {
  if (minEffort === undefined && maxEffort === undefined) return true
  const rpes = entries(setRow)
    .map((e) => e.rpe)
    .filter((v): v is number => v !== undefined && Number.isFinite(v))
  if (rpes.length === 0) return false
  return rpes.some((rpe) => {
    const val = toDisplayEffort(rpe, scale)
    if (minEffort !== undefined && val < minEffort) return false
    if (maxEffort !== undefined && val > maxEffort) return false
    return true
  })
}

function inDateRange(date: string, period: ResolvedPeriod): boolean {
  if (period.kind !== 'range') return true
  const d = date.slice(0, 10)
  if (period.from && d < period.from) return false
  if (period.to && d > period.to) return false
  return true
}

function matchesExerciseFilter(exercise: Exercise, selectedIds: string[], allExercises: Exercise[]): boolean {
  if (selectedIds.length === 0) return true
  if (selectedIds.includes(exercise.id)) return true
  const selectedObjects = allExercises.filter((e) => selectedIds.includes(e.id))
  return selectedObjects.some((sel) => same(sel, exercise))
}

function matchesMuscleFilter(exercise: Exercise, selectedMuscles: string[]): boolean {
  if (selectedMuscles.length === 0) return true
  return selectedMuscles.includes(exercise.muscle)
}

function bestEntryRm(s: SetRow): number {
  return entries(s).reduce((best, e) => Math.max(best, rm(e)), 0)
}

export interface SessionPrHit {
  exerciseName: string
  previousBestRm: number
  newBestRm: number
}

/**
 * Computes PR hits chronologically across full workout history per §5:
 * - Excludes warmups ('W')
 * - Requires prior history for that exercise (first appearance does not trigger a PR)
 * - Must beat previous historical best AND earlier sets of the same session
 */
export function computeSessionPrMap(workouts: Workout[]): Map<string, SessionPrHit[]> {
  const chronological = [...workouts].sort((a, b) =>
    (a.date + (a.start || '') + a.created).localeCompare(b.date + (b.start || '') + b.created),
  )
  const bestByExercise = new Map<string, number>()
  const hasPriorHistory = new Set<string>()
  const hitsByWorkout = new Map<string, SessionPrHit[]>()

  for (const w of chronological) {
    const seenInSession = new Set<string>()
    const sessionHits: SessionPrHit[] = []

    for (const m of w.moves) {
      const key = norm(m.exercise.name) || m.exercise.id
      const hadHistory = hasPriorHistory.has(key)

      for (const s of m.sets) {
        if (s.type === 'W') continue
        const setRm = bestEntryRm(s)
        if (setRm <= 0) continue

        const prevBest = bestByExercise.get(key) ?? 0
        if (hadHistory && setRm > prevBest) {
          sessionHits.push({
            exerciseName: m.exercise.name,
            previousBestRm: prevBest,
            newBestRm: setRm,
          })
        }
        if (setRm > prevBest) {
          bestByExercise.set(key, setRm)
        }
        seenInSession.add(key)
      }
    }

    seenInSession.forEach((k) => hasPriorHistory.add(k))
    if (sessionHits.length > 0) {
      hitsByWorkout.set(w.id, sessionHits)
    }
  }

  return hitsByWorkout
}

/* ==================== Section Computations ==================== */

interface WeightReportData {
  periodLabel: string
  count: number
  latest?: Weight
  earliest?: Weight
  deltaKg?: number
  minKg?: number
  maxKg?: number
  avgKg?: number
  avg7dKg?: number
  targetKg?: number
  distanceToTargetKg?: number
  entries: Weight[]
}

function computeWeightSection(data: Data, cfg: WeightSectionConfig, refToday: string): WeightReportData {
  const period = resolvePeriod(cfg.period, refToday)
  let list = [...data.weights].sort((a, b) =>
    (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')),
  )
  if (cfg.onlyWithNotes) {
    list = list.filter((w) => Boolean(w.note && w.note.trim().length > 0))
  }
  if (period.kind === 'range') {
    list = list.filter((w) => inDateRange(w.date, period))
  } else if (period.kind === 'last-n') {
    list = list.slice(0, period.lastN ?? 5)
  }

  if (list.length === 0) {
    return { periodLabel: period.label, count: 0, entries: [], targetKg: data.profile.target }
  }

  const latest = list[0]
  const earliest = list[list.length - 1]
  const kgs = list.map((w) => w.kg)
  const minKg = Math.min(...kgs)
  const maxKg = Math.max(...kgs)
  const avgKg = Math.round((kgs.reduce((a, b) => a + b, 0) / kgs.length) * 10) / 10
  const deltaKg = list.length > 1 ? Math.round((latest.kg - earliest.kg) * 10) / 10 : undefined

  const sevenDayStart = add(latest.date, -6)
  const last7 = data.weights.filter((w) => w.date >= sevenDayStart && w.date <= latest.date)
  const avg7dKg =
    last7.length > 0 ? Math.round((last7.reduce((a, b) => a + b.kg, 0) / last7.length) * 10) / 10 : undefined

  const targetKg = data.profile.target
  const distanceToTargetKg = targetKg !== undefined ? Math.round((latest.kg - targetKg) * 10) / 10 : undefined

  return {
    periodLabel: period.label,
    count: list.length,
    latest,
    earliest,
    deltaKg,
    minKg,
    maxKg,
    avgKg,
    avg7dKg,
    targetKg,
    distanceToTargetKg,
    entries: list,
  }
}

interface FilteredWorkoutItem {
  workout: Workout
  filteredMoves: Move[]
  filteredVolume: number
  filteredSets: number
  effectiveSets: number
  durationMin: number
  avgEffort?: number
  prHits: SessionPrHit[]
  isCardio: boolean
}

interface WorkoutsReportData {
  periodLabel: string
  totalSessions: number
  strengthSessions: number
  cardioSessions: number
  totalDurationMin: number
  totalVolumeKg: number
  totalSets: number
  effectiveSets: number
  avgEffort?: number
  cardioMinutes: number
  cardioKm: number
  cardioKcal: number
  cardioSteps: number
  muscleBreakdown: { muscle: string; sets: number; volumeKg: number }[]
  items: FilteredWorkoutItem[]
}

function computeWorkoutsSection(
  data: Data,
  cfg: WorkoutsSectionConfig,
  refToday: string,
  allExercises: Exercise[],
  prMap: Map<string, SessionPrHit[]>,
): WorkoutsReportData {
  const period = resolvePeriod(cfg.period, refToday)
  const scale = data.profile.scale
  const hasStrengthSubFilters =
    cfg.muscles.length > 0 ||
    cfg.exerciseIds.length > 0 ||
    cfg.minEffort !== undefined ||
    cfg.maxEffort !== undefined ||
    cfg.setTypes.length < 3

  const sortedAll = [...data.workouts].sort(desc)
  const items: FilteredWorkoutItem[] = []

  for (const w of sortedAll) {
    if (period.kind === 'range' && !inDateRange(w.date, period)) continue

    const isCardioOnly = Boolean(w.cardio) && w.moves.length === 0
    const hasStrength = w.moves.length > 0

    if (cfg.modality === 'strength' && !hasStrength) continue
    if (cfg.modality === 'cardio' && !w.cardio) continue
    if (cfg.onlyWithNotes && !w.notes.trim()) continue

    const prHits = prMap.get(w.id) ?? []
    if (cfg.onlyWithRecords && prHits.length === 0) continue

    if (isCardioOnly) {
      if (cfg.modality !== 'cardio' && hasStrengthSubFilters) continue
      items.push({
        workout: w,
        filteredMoves: [],
        filteredVolume: 0,
        filteredSets: 0,
        effectiveSets: 0,
        durationMin: duration(w),
        prHits,
        isCardio: true,
      })
      continue
    }

    const filteredMoves: Move[] = []
    for (const m of w.moves) {
      if (!matchesMuscleFilter(m.exercise, cfg.muscles)) continue
      if (!matchesExerciseFilter(m.exercise, cfg.exerciseIds, allExercises)) continue
      const filteredSets = m.sets.filter(
        (s) => cfg.setTypes.includes(s.type) && matchesEffortFilter(s, cfg.minEffort, cfg.maxEffort, scale),
      )
      if (filteredSets.length > 0) {
        filteredMoves.push({ ...m, sets: filteredSets })
      }
    }

    if (filteredMoves.length === 0 && (cfg.modality !== 'cardio' || !w.cardio)) {
      continue
    }

    const allSets = filteredMoves.flatMap((m) => m.sets)
    const filteredVolume = allSets.reduce((acc, s) => acc + tonnage(s), 0)
    const effectiveSets = allSets.filter((s) => s.type !== 'W').length
    const rpeValues = allSets
      .flatMap((s) => entries(s))
      .map((e) => e.rpe)
      .filter((v): v is number => v !== undefined && Number.isFinite(v))
    const avgEffort =
      rpeValues.length > 0
        ? toDisplayEffort(rpeValues.reduce((a, b) => a + b, 0) / rpeValues.length, scale)
        : undefined

    items.push({
      workout: w,
      filteredMoves,
      filteredVolume: Math.round(filteredVolume * 10) / 10,
      filteredSets: allSets.length,
      effectiveSets,
      durationMin: duration(w),
      avgEffort,
      prHits,
      isCardio: Boolean(w.cardio) && filteredMoves.length === 0,
    })
  }

  const finalItems = period.kind === 'last-n' ? items.slice(0, period.lastN ?? 5) : items

  const muscleMap = new Map<string, { sets: number; volumeKg: number }>()
  let totalDurationMin = 0
  let totalVolumeKg = 0
  let totalSets = 0
  let effectiveSets = 0
  let strengthSessions = 0
  let cardioSessions = 0
  let cardioMinutes = 0
  let cardioKm = 0
  let cardioKcal = 0
  let cardioSteps = 0
  const allEffortValues: number[] = []

  for (const item of finalItems) {
    totalDurationMin += item.durationMin
    totalVolumeKg += item.filteredVolume
    totalSets += item.filteredSets
    effectiveSets += item.effectiveSets
    if (item.filteredMoves.length > 0) strengthSessions++
    if (item.workout.cardio) {
      cardioSessions++
      cardioMinutes += item.workout.cardio.minutes
      cardioKm += item.workout.cardio.km ?? 0
      cardioKcal += item.workout.cardio.kcal ?? 0
      cardioSteps += item.workout.cardio.steps ?? 0
    }
    if (item.avgEffort !== undefined) allEffortValues.push(item.avgEffort)

    for (const m of item.filteredMoves) {
      const prev = muscleMap.get(m.exercise.muscle) ?? { sets: 0, volumeKg: 0 }
      const vol = m.sets.reduce((acc, s) => acc + tonnage(s), 0)
      muscleMap.set(m.exercise.muscle, {
        sets: prev.sets + m.sets.length,
        volumeKg: Math.round((prev.volumeKg + vol) * 10) / 10,
      })
    }
  }

  const muscleBreakdown = Array.from(muscleMap.entries())
    .map(([muscle, stats]) => ({ muscle, ...stats }))
    .sort((a, b) => b.sets - a.sets || b.volumeKg - a.volumeKg)

  const avgEffort =
    allEffortValues.length > 0
      ? Math.round((allEffortValues.reduce((a, b) => a + b, 0) / allEffortValues.length) * 10) / 10
      : undefined

  return {
    periodLabel: period.label,
    totalSessions: finalItems.length,
    strengthSessions,
    cardioSessions,
    totalDurationMin,
    totalVolumeKg: Math.round(totalVolumeKg * 10) / 10,
    totalSets,
    effectiveSets,
    avgEffort,
    cardioMinutes,
    cardioKm: Math.round(cardioKm * 100) / 100,
    cardioKcal: Math.round(cardioKcal),
    cardioSteps,
    muscleBreakdown,
    items: finalItems,
  }
}

interface RepRangeRecord {
  kg: number
  reps: number
  date: string
}

interface ExerciseRecordSummary {
  exerciseName: string
  muscle: string
  best1Rm: number
  best1RmKg: number
  best1RmReps: number
  best1RmDate: string
  maxWeightKg: number
  maxWeightReps: number
  maxWeightDate: string
  ranges: {
    '1-3'?: RepRangeRecord
    '4-8'?: RepRangeRecord
    '9+'?: RepRangeRecord
  }
  relative1Rm?: number
}

interface RecordsReportData {
  periodLabel: string
  records: ExerciseRecordSummary[]
}

function isBetterRepRange(candidate: RepRangeRecord, current: RepRangeRecord | undefined): boolean {
  if (!current) return true
  if (candidate.kg !== current.kg) return candidate.kg > current.kg
  if (candidate.reps !== current.reps) return candidate.reps > current.reps
  return candidate.date < current.date // oldest date wins tie per §9
}

function nearestWeightKg(weights: Weight[], date: string): number | undefined {
  if (weights.length === 0) return undefined
  const targetMs = +dateOf(date)
  let best = weights[0]
  let bestDiff = Math.abs(+dateOf(best.date) - targetMs)
  for (let i = 1; i < weights.length; i++) {
    const diff = Math.abs(+dateOf(weights[i].date) - targetMs)
    if (diff < bestDiff) {
      bestDiff = diff
      best = weights[i]
    }
  }
  return best.kg
}

function computeRecordsSection(
  data: Data,
  cfg: RecordsSectionConfig,
  refToday: string,
  allExercises: Exercise[],
): RecordsReportData {
  const period = resolvePeriod(cfg.period, refToday)
  const scale = data.profile.scale
  const effectiveTypes = cfg.setTypes.filter((t) => t !== 'W')

  let ws = [...data.workouts].sort(desc)
  if (period.kind === 'range') {
    ws = ws.filter((w) => inDateRange(w.date, period))
  } else if (period.kind === 'last-n') {
    ws = ws.slice(0, period.lastN ?? 5)
  }

  const byKey = new Map<string, ExerciseRecordSummary>()

  for (const w of ws) {
    for (const m of w.moves) {
      if (!matchesMuscleFilter(m.exercise, cfg.muscles)) continue
      if (!matchesExerciseFilter(m.exercise, cfg.exerciseIds, allExercises)) continue
      const key = norm(m.exercise.name) || m.exercise.id

      for (const s of m.sets) {
        if (s.type === 'W' || !effectiveTypes.includes(s.type)) continue
        if (!matchesEffortFilter(s, cfg.minEffort, cfg.maxEffort, scale)) continue

        for (const e of entries(s)) {
          if (!e.kg || e.kg <= 0 || !e.reps || e.reps <= 0) continue
          const est = rm(e)
          let rec = byKey.get(key)
          if (!rec) {
            rec = {
              exerciseName: m.exercise.name,
              muscle: m.exercise.muscle,
              best1Rm: est,
              best1RmKg: e.kg,
              best1RmReps: e.reps,
              best1RmDate: w.date,
              maxWeightKg: e.kg,
              maxWeightReps: e.reps,
              maxWeightDate: w.date,
              ranges: {},
            }
            byKey.set(key, rec)
          }

          if (est > rec.best1Rm || (est === rec.best1Rm && w.date < rec.best1RmDate)) {
            rec.best1Rm = est
            rec.best1RmKg = e.kg
            rec.best1RmReps = e.reps
            rec.best1RmDate = w.date
          }

          if (
            e.kg > rec.maxWeightKg ||
            (e.kg === rec.maxWeightKg && e.reps > rec.maxWeightReps) ||
            (e.kg === rec.maxWeightKg && e.reps === rec.maxWeightReps && w.date < rec.maxWeightDate)
          ) {
            rec.maxWeightKg = e.kg
            rec.maxWeightReps = e.reps
            rec.maxWeightDate = w.date
          }

          const bucket: '1-3' | '4-8' | '9+' = e.reps <= 3 ? '1-3' : e.reps <= 8 ? '4-8' : '9+'
          const cand: RepRangeRecord = { kg: e.kg, reps: e.reps, date: w.date }
          if (isBetterRepRange(cand, rec.ranges[bucket])) {
            rec.ranges[bucket] = cand
          }
        }
      }
    }
  }

  const records = Array.from(byKey.values())
    .map((rec) => {
      const bw = nearestWeightKg(data.weights, rec.best1RmDate)
      if (bw && bw > 0) {
        rec.relative1Rm = Math.round((rec.best1Rm / bw) * 100) / 100
      }
      return rec
    })
    .sort((a, b) => b.best1Rm - a.best1Rm || a.exerciseName.localeCompare(b.exerciseName, 'es-ES'))

  return { periodLabel: period.label, records }
}

interface ProgressionPoint {
  date: string
  workoutName: string
  best1Rm: number
  maxKg: number
  volumeKg: number
  sets: number
  avgEffort?: number
  hasPr: boolean
}

interface ExerciseProgressionSummary {
  exerciseName: string
  muscle: string
  sessions: number
  first1Rm: number
  latest1Rm: number
  delta1RmKg: number
  delta1RmPct: number
  maxKg: number
  totalVolumeKg: number
  points: ProgressionPoint[]
}

interface ProgressionReportData {
  periodLabel: string
  exercises: ExerciseProgressionSummary[]
}

function computeProgressionSection(
  data: Data,
  cfg: ProgressionSectionConfig,
  refToday: string,
  allExercises: Exercise[],
  prMap: Map<string, SessionPrHit[]>,
): ProgressionReportData {
  const period = resolvePeriod(cfg.period, refToday)
  const scale = data.profile.scale

  let ws = [...data.workouts].sort(desc)
  if (period.kind === 'range') {
    ws = ws.filter((w) => inDateRange(w.date, period))
  }
  if (cfg.onlyWithNotes) {
    ws = ws.filter((w) => Boolean(w.notes.trim()))
  }
  if (cfg.onlyWithRecords) {
    ws = ws.filter((w) => (prMap.get(w.id)?.length ?? 0) > 0)
  }
  if (period.kind === 'last-n') {
    ws = ws.slice(0, period.lastN ?? 5)
  }

  // Chronological order for progression timelines
  const chronological = [...ws].sort((a, b) =>
    (a.date + (a.start || '')).localeCompare(b.date + (b.start || '')),
  )

  const map = new Map<string, { exerciseName: string; muscle: string; points: ProgressionPoint[] }>()

  for (const w of chronological) {
    const workoutPrs = prMap.get(w.id) ?? []
    for (const m of w.moves) {
      if (!matchesMuscleFilter(m.exercise, cfg.muscles)) continue
      if (!matchesExerciseFilter(m.exercise, cfg.exerciseIds, allExercises)) continue
      const matchingSets = m.sets.filter(
        (s) => cfg.setTypes.includes(s.type) && matchesEffortFilter(s, cfg.minEffort, cfg.maxEffort, scale),
      )
      if (matchingSets.length === 0) continue

      const allEntries: Entry[] = matchingSets.flatMap((s) => entries(s))
      const best1Rm = allEntries.reduce((best, e) => Math.max(best, rm(e)), 0)
      const maxKg = allEntries.reduce((best, e) => Math.max(best, e.kg ?? 0), 0)
      const volumeKg = Math.round(matchingSets.reduce((acc, s) => acc + tonnage(s), 0) * 10) / 10
      const rpes = allEntries
        .map((e) => e.rpe)
        .filter((v): v is number => v !== undefined && Number.isFinite(v))
      const avgEffort =
        rpes.length > 0 ? toDisplayEffort(rpes.reduce((a, b) => a + b, 0) / rpes.length, scale) : undefined

      const key = norm(m.exercise.name) || m.exercise.id
      const hasPr = workoutPrs.some((p) => norm(p.exerciseName) === key)
      const entry = map.get(key) ?? {
        exerciseName: m.exercise.name,
        muscle: m.exercise.muscle,
        points: [],
      }
      entry.points.push({
        date: w.date,
        workoutName: w.name,
        best1Rm,
        maxKg,
        volumeKg,
        sets: matchingSets.length,
        avgEffort,
        hasPr,
      })
      map.set(key, entry)
    }
  }

  const exercises: ExerciseProgressionSummary[] = Array.from(map.values())
    .map((item) => {
      const first1Rm = item.points[0]?.best1Rm ?? 0
      const latest1Rm = item.points[item.points.length - 1]?.best1Rm ?? 0
      const delta1RmKg = Math.round((latest1Rm - first1Rm) * 10) / 10
      const delta1RmPct = first1Rm > 0 ? Math.round(((latest1Rm - first1Rm) / first1Rm) * 1000) / 10 : 0
      const maxKg = Math.max(...item.points.map((p) => p.maxKg), 0)
      const totalVolumeKg = Math.round(item.points.reduce((acc, p) => acc + p.volumeKg, 0) * 10) / 10
      return {
        exerciseName: item.exerciseName,
        muscle: item.muscle,
        sessions: item.points.length,
        first1Rm,
        latest1Rm,
        delta1RmKg,
        delta1RmPct,
        maxKg,
        totalVolumeKg,
        points: item.points,
      }
    })
    .sort((a, b) => b.sessions - a.sessions || a.exerciseName.localeCompare(b.exerciseName, 'es-ES'))

  return { periodLabel: period.label, exercises }
}

interface AdherenceWeekRow {
  weekStart: string
  sessions: number
  activeDays: number
  goalDays: number
  compliancePct: number
}

interface AdherenceReportData {
  periodLabel: string
  totalSessions: number
  strengthSessions: number
  cardioSessions: number
  activeDays: number
  weeklyGoal: number
  goalSource: 'report' | 'profile' | 'fallback'
  includeCardio: boolean
  weeksCount: number
  overallCompliancePct: number
  byWeekday: { day: string; sessions: number; activeDays: number }[]
  weeklyRows: AdherenceWeekRow[]
  protectionsInPeriod: number
}

function computeAdherenceSection(
  data: Data,
  cfg: AdherenceSectionConfig,
  refToday: string,
): AdherenceReportData {
  const period = resolvePeriod(cfg.period, refToday)

  let goalSource: 'report' | 'profile' | 'fallback' = 'fallback'
  let weeklyGoal = 4
  if (cfg.weeklyGoal !== undefined) {
    weeklyGoal = cfg.weeklyGoal
    goalSource = 'report'
  } else if (
    data.profile.days.length > 0 ||
    (data.profile.weekly && data.profile.weekly > 0) ||
    (data.profile.monthly && data.profile.monthly > 0)
  ) {
    weeklyGoal = goal(data.profile)
    goalSource = 'profile'
  }

  let ws = [...data.workouts].sort(desc)
  if (!cfg.includeCardio) {
    ws = ws.filter((w) => w.moves.length > 0)
  }
  if (period.kind === 'range') {
    ws = ws.filter((w) => inDateRange(w.date, period))
  } else if (period.kind === 'last-n') {
    ws = ws.slice(0, period.lastN ?? 5)
  }

  const strengthSessions = ws.filter((w) => w.moves.length > 0).length
  const cardioSessions = ws.filter((w) => Boolean(w.cardio) && w.moves.length === 0).length

  const activeIsoDates = new Set<string>()
  const weekdaySessions = [0, 0, 0, 0, 0, 0, 0]
  const weekdayDates: Set<string>[] = Array.from({ length: 7 }, () => new Set<string>())
  const weekBuckets = new Map<string, { sessions: number; dates: Set<string> }>()

  for (const w of ws) {
    const isoDate = w.date.slice(0, 10)
    activeIsoDates.add(isoDate)
    const wd = weekday(isoDate)
    weekdaySessions[wd]++
    weekdayDates[wd].add(isoDate)
    const wk = monday(isoDate)
    const bucket = weekBuckets.get(wk) ?? { sessions: 0, dates: new Set<string>() }
    bucket.sessions++
    bucket.dates.add(isoDate)
    weekBuckets.set(wk, bucket)
  }

  // Determine number of weeks covered in the interval
  let weeksCount = weekBuckets.size
  if (
    period.kind === 'range' &&
    period.from &&
    period.to &&
    isValidYmd(period.from) &&
    isValidYmd(period.to)
  ) {
    const spanDays = Math.max(1, Math.round((+dateOf(period.to) - +dateOf(period.from)) / 86400000) + 1)
    weeksCount = Math.max(1, Math.ceil(spanDays / 7))
  } else if (weeksCount === 0 && ws.length > 0) {
    weeksCount = 1
  }

  const weeklyRows: AdherenceWeekRow[] = Array.from(weekBuckets.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([weekStart, bucket]) => ({
      weekStart,
      sessions: bucket.sessions,
      activeDays: bucket.dates.size,
      goalDays: weeklyGoal,
      compliancePct: Math.min(100, Math.round((bucket.dates.size / weeklyGoal) * 100)),
    }))

  const expectedDays = weeksCount * weeklyGoal
  const overallCompliancePct =
    expectedDays > 0 && ws.length > 0
      ? Math.min(100, Math.round((activeIsoDates.size / expectedDays) * 100))
      : 0

  const protectionsInPeriod =
    period.kind === 'range'
      ? data.protections.filter((p) => inDateRange(p.date, period)).length
      : data.protections.length

  return {
    periodLabel: period.label,
    totalSessions: ws.length,
    strengthSessions,
    cardioSessions,
    activeDays: activeIsoDates.size,
    weeklyGoal,
    goalSource,
    includeCardio: cfg.includeCardio,
    weeksCount,
    overallCompliancePct,
    byWeekday: days.map((day, idx) => ({
      day,
      sessions: weekdaySessions[idx],
      activeDays: weekdayDates[idx].size,
    })),
    weeklyRows,
    protectionsInPeriod,
  }
}

/* ==================== Detail Flag Resolver ==================== */

function resolveDetailFlags(config: ReportConfig): CustomDetailOptions {
  if (config.detail === 'custom') {
    return {
      ...config.customDetail,
      includeProfileContext: config.includeProfileContext,
    }
  }
  if (config.detail === 'summary') {
    return {
      includeProfileContext: config.includeProfileContext,
      includeNotes: false,
      includeSets: false,
      includeDropSets: false,
      includeCardioMetrics: false,
      includeMuscleBreakdown: false,
      includeWeightEntries: false,
      includeWeightTrend: false,
      includeRepRangeRecords: false,
      includeProgressionTimeline: false,
      includeAdherenceByWeekday: false,
      includeAdherenceWeeklyTable: false,
    }
  }
  if (config.detail === 'analysis') {
    return {
      includeProfileContext: config.includeProfileContext,
      includeNotes: true,
      includeSets: false,
      includeDropSets: false,
      includeCardioMetrics: true,
      includeMuscleBreakdown: true,
      includeWeightEntries: false,
      includeWeightTrend: true,
      includeRepRangeRecords: true,
      includeProgressionTimeline: false,
      includeAdherenceByWeekday: true,
      includeAdherenceWeeklyTable: true,
    }
  }
  // 'full'
  return {
    includeProfileContext: config.includeProfileContext,
    includeNotes: true,
    includeSets: true,
    includeDropSets: true,
    includeCardioMetrics: true,
    includeMuscleBreakdown: true,
    includeWeightEntries: true,
    includeWeightTrend: true,
    includeRepRangeRecords: true,
    includeProgressionTimeline: true,
    includeAdherenceByWeekday: true,
    includeAdherenceWeeklyTable: true,
  }
}

/* ==================== Formatters (Markdown & JSON) ==================== */

function formatSetLine(s: SetRow, scale: Effort, includeDrops: boolean): string {
  const kindLabel = s.type === 'W' ? 'Calentamiento' : s.type === 'F' ? 'Fallo' : 'Efectiva'
  const parts: string[] = [`[${s.type} · ${kindLabel}]`]
  if (s.kg !== undefined || s.reps !== undefined) {
    parts.push(`${s.kg !== undefined ? `${num(s.kg)} kg` : '—'} × ${s.reps ?? '—'} reps`)
  }
  if (s.rpe !== undefined) {
    parts.push(`${scale} ${num(toDisplayEffort(s.rpe, scale))}`)
  }
  if (s.time) parts.push(`(${s.time})`)
  const est = rm(s)
  if (est > 0 && s.type !== 'W') parts.push(`1RM est. ${num(est)} kg`)
  if (includeDrops && s.drops && s.drops.length > 0) {
    const dropStr = s.drops
      .map(
        (d) =>
          `${d.kg !== undefined ? `${num(d.kg)} kg` : '—'}×${d.reps ?? '—'}${
            d.rpe !== undefined ? ` @${scale} ${num(toDisplayEffort(d.rpe, scale))}` : ''
          }`,
      )
      .join(' → ')
    parts.push(`| Descendentes: ${dropStr}`)
  }
  return parts.join(' ')
}

function renderMarkdown(
  data: Data,
  config: ReportConfig,
  flags: CustomDetailOptions,
  refToday: string,
  weightData?: WeightReportData,
  workoutsData?: WorkoutsReportData,
  recordsData?: RecordsReportData,
  progressionData?: ProgressionReportData,
  adherenceData?: AdherenceReportData,
): string {
  const scale = data.profile.scale
  const lines: string[] = []
  lines.push(`# Zenith Fit · ${config.name}`)
  lines.push('')
  lines.push(`- **Fecha de generación:** ${refToday} (Europe/Madrid)`)
  lines.push(`- **Nivel de detalle:** ${detailLabel(config.detail)}`)
  lines.push(`- **Escala de esfuerzo:** ${scale}`)
  if (config.presetId === 'full-backup') {
    lines.push(
      '- **Nota:** Este documento es un informe del Constructor de informes; para restaurar una copia en Zenith Fit utiliza el formato de Copia de seguridad.',
    )
  }
  lines.push('')

  if (flags.includeProfileContext) {
    lines.push('## Contexto del perfil')
    lines.push('')
    const p = data.profile
    if (p.name) lines.push(`- **Atleta:** ${p.name}`)
    if (p.goal) lines.push(`- **Objetivo principal:** ${p.goal}`)
    if (p.height) lines.push(`- **Altura:** ${p.height} cm`)
    if (p.target) lines.push(`- **Peso objetivo:** ${num(p.target)} kg`)
    if (p.days.length > 0) {
      lines.push(`- **Días disponibles:** ${p.days.map((d) => days[d] ?? d).join(', ')}`)
    }
    if (p.limits) lines.push(`- **Limitaciones / lesiones:** ${p.limits}`)
    if (p.notes) lines.push(`- **Notas para el análisis:** ${p.notes}`)
    lines.push('')
  }

  if (weightData) {
    lines.push(`## Peso corporal · ${weightData.periodLabel}`)
    lines.push('')
    if (weightData.count === 0) {
      lines.push('_Sin registros de peso en este periodo._')
      lines.push('')
    } else {
      lines.push(`- **Registros:** ${weightData.count}`)
      if (weightData.latest) {
        lines.push(
          `- **Último pesaje:** ${num(weightData.latest.kg)} kg (${weightData.latest.date}${
            weightData.latest.time ? ` ${weightData.latest.time}` : ''
          })`,
        )
      }
      if (weightData.deltaKg !== undefined) {
        const sign = weightData.deltaKg > 0 ? '+' : ''
        lines.push(`- **Variación del periodo:** ${sign}${num(weightData.deltaKg)} kg`)
      }
      if (flags.includeWeightTrend && weightData.avg7dKg !== undefined) {
        lines.push(`- **Media 7 días:** ${num(weightData.avg7dKg)} kg`)
      }
      if (weightData.avgKg !== undefined) {
        lines.push(
          `- **Media / Mín / Máx:** ${num(weightData.avgKg)} kg / ${num(weightData.minKg ?? 0)} kg / ${num(weightData.maxKg ?? 0)} kg`,
        )
      }
      if (weightData.targetKg !== undefined && weightData.distanceToTargetKg !== undefined) {
        const sign = weightData.distanceToTargetKg > 0 ? '+' : ''
        lines.push(
          `- **Objetivo:** ${num(weightData.targetKg)} kg (diferencia ${sign}${num(weightData.distanceToTargetKg)} kg)`,
        )
      }
      if (flags.includeWeightEntries) {
        lines.push('')
        lines.push('| Fecha | Hora | Peso (kg) | Nota |')
        lines.push('|---|---|---|---|')
        for (const w of weightData.entries) {
          const note = flags.includeNotes && w.note ? w.note.replace(/\|/g, '/') : '—'
          lines.push(`| ${w.date} | ${w.time || '—'} | ${num(w.kg)} | ${note} |`)
        }
      }
      lines.push('')
    }
  }

  if (workoutsData) {
    lines.push(`## Entrenamientos · ${workoutsData.periodLabel}`)
    lines.push('')
    if (workoutsData.totalSessions === 0) {
      lines.push('_Sin sesiones que coincidan con el periodo y filtros seleccionados._')
      lines.push('')
    } else {
      lines.push(
        `- **Sesiones totales:** ${workoutsData.totalSessions} (fuerza: ${workoutsData.strengthSessions}, cardio: ${workoutsData.cardioSessions})`,
      )
      lines.push(`- **Tiempo acumulado:** ${workoutsData.totalDurationMin} min`)
      if (workoutsData.totalSets > 0) {
        lines.push(
          `- **Volumen total:** ${num(workoutsData.totalVolumeKg)} kg · **Series:** ${workoutsData.totalSets} (${workoutsData.effectiveSets} efectivas)`,
        )
      }
      if (workoutsData.avgEffort !== undefined) {
        lines.push(`- **Esfuerzo medio:** ${scale} ${num(workoutsData.avgEffort)}`)
      }
      if (flags.includeCardioMetrics && workoutsData.cardioSessions > 0) {
        const cardioParts = [`${workoutsData.cardioMinutes} min`]
        if (workoutsData.cardioKm > 0) cardioParts.push(`${num(workoutsData.cardioKm, 2)} km`)
        if (workoutsData.cardioKcal > 0) cardioParts.push(`${num(workoutsData.cardioKcal, 0)} kcal`)
        if (workoutsData.cardioSteps > 0) cardioParts.push(`${num(workoutsData.cardioSteps, 0)} pasos`)
        lines.push(`- **Totales de cardio:** ${cardioParts.join(' · ')}`)
      }

      if (flags.includeMuscleBreakdown && workoutsData.muscleBreakdown.length > 0) {
        lines.push('')
        lines.push('### Distribución por grupo muscular')
        lines.push('')
        lines.push('| Grupo muscular | Series | Volumen (kg) |')
        lines.push('|---|---:|---:|')
        for (const row of workoutsData.muscleBreakdown) {
          lines.push(`| ${row.muscle} | ${row.sets} | ${num(row.volumeKg)} |`)
        }
      }

      if (config.detail !== 'summary') {
        lines.push('')
        lines.push('### Sesiones')
        lines.push('')
        for (const item of workoutsData.items) {
          const w = item.workout
          const prBadge = item.prHits.length > 0 ? ` · 🏆 ${item.prHits.length} PR` : ''
          const timeRange = w.start && w.end ? ` (${w.start}–${w.end})` : ''
          lines.push(`#### ${w.date} · ${w.name}${timeRange} · ${item.durationMin} min${prBadge}`)
          if (w.cardio && flags.includeCardioMetrics) {
            const c = w.cardio
            const cParts = [c.mode, `${c.minutes} min`]
            if (c.km !== undefined) cParts.push(`${num(c.km, 2)} km`)
            if (c.kcal !== undefined) cParts.push(`${num(c.kcal, 0)} kcal`)
            if (c.bpm !== undefined) cParts.push(`${c.bpm} lpm`)
            if (c.steps !== undefined) cParts.push(`${num(c.steps, 0)} pasos`)
            lines.push(`- **Cardio:** ${cParts.join(' · ')}`)
          }
          if (item.filteredMoves.length > 0) {
            lines.push(
              `- **Fuerza:** ${item.filteredMoves.length} ejercicios · ${item.filteredSets} series (${item.effectiveSets} efectivas) · ${num(item.filteredVolume)} kg${
                item.avgEffort !== undefined ? ` · ${scale} medio ${num(item.avgEffort)}` : ''
              }`,
            )
          }
          if (item.prHits.length > 0) {
            const prDesc = item.prHits
              .map((p) => `${p.exerciseName} (${num(p.previousBestRm)} → ${num(p.newBestRm)} kg 1RM)`)
              .join('; ')
            lines.push(`- **Marcas superadas:** ${prDesc}`)
          }
          if (flags.includeNotes && w.notes.trim()) {
            lines.push(`- **Notas:** ${w.notes.trim()}`)
          }
          if (flags.includeSets && item.filteredMoves.length > 0) {
            for (const m of item.filteredMoves) {
              lines.push(`  - **${m.exercise.name}** (${m.exercise.muscle} · ${m.exercise.equipment})`)
              m.sets.forEach((s, idx) => {
                lines.push(`    ${idx + 1}. ${formatSetLine(s, scale, flags.includeDropSets)}`)
              })
            }
          }
          lines.push('')
        }
      } else {
        lines.push('')
      }
    }
  }

  if (recordsData) {
    lines.push(`## Récords personales · ${recordsData.periodLabel}`)
    lines.push('')
    if (recordsData.records.length === 0) {
      lines.push('_Sin récords en el periodo y filtros seleccionados._')
      lines.push('')
    } else {
      if (flags.includeRepRangeRecords) {
        lines.push('| Ejercicio | Grupo | Mejor 1RM est. | Carga máx. | 1–3 reps | 4–8 reps | 9+ reps |')
        lines.push('|---|---|---:|---:|---|---|---|')
        for (const r of recordsData.records) {
          const fmtRange = (rr?: RepRangeRecord) => (rr ? `${num(rr.kg)} kg×${rr.reps} (${rr.date})` : '—')
          const rel = r.relative1Rm ? ` (${num(r.relative1Rm, 2)}× PC)` : ''
          lines.push(
            `| ${r.exerciseName} | ${r.muscle} | ${num(r.best1Rm)} kg${rel} | ${num(r.maxWeightKg)} kg×${r.maxWeightReps} | ${fmtRange(r.ranges['1-3'])} | ${fmtRange(r.ranges['4-8'])} | ${fmtRange(r.ranges['9+'])} |`,
          )
        }
      } else {
        lines.push('| Ejercicio | Grupo | Mejor 1RM est. | Serie de referencia | Fecha |')
        lines.push('|---|---|---:|---|---|')
        for (const r of recordsData.records) {
          lines.push(
            `| ${r.exerciseName} | ${r.muscle} | ${num(r.best1Rm)} kg | ${num(r.best1RmKg)} kg × ${r.best1RmReps} | ${r.best1RmDate} |`,
          )
        }
      }
      lines.push('')
    }
  }

  if (progressionData) {
    lines.push(`## Progresión por ejercicio · ${progressionData.periodLabel}`)
    lines.push('')
    if (progressionData.exercises.length === 0) {
      lines.push('_Sin datos de progresión en el periodo y filtros seleccionados._')
      lines.push('')
    } else {
      lines.push('| Ejercicio | Grupo | Sesiones | 1RM inicial | 1RM actual | Variación | Volumen acum. |')
      lines.push('|---|---|---:|---:|---:|---:|---:|')
      for (const ex of progressionData.exercises) {
        const sign = ex.delta1RmKg > 0 ? '+' : ''
        const arrow = ex.delta1RmKg > 0 ? '↑' : ex.delta1RmKg < 0 ? '↓' : '→'
        lines.push(
          `| ${ex.exerciseName} | ${ex.muscle} | ${ex.sessions} | ${num(ex.first1Rm)} kg | ${num(ex.latest1Rm)} kg | ${arrow} ${sign}${num(ex.delta1RmKg)} kg (${sign}${num(ex.delta1RmPct)}%) | ${num(ex.totalVolumeKg)} kg |`,
        )
      }
      if (flags.includeProgressionTimeline) {
        lines.push('')
        for (const ex of progressionData.exercises) {
          lines.push(`### ${ex.exerciseName} (${ex.muscle})`)
          lines.push('')
          for (const pt of ex.points) {
            const eff = pt.avgEffort !== undefined ? ` · ${scale} ${num(pt.avgEffort)}` : ''
            const pr = pt.hasPr ? ' · 🏆 PR' : ''
            lines.push(
              `- **${pt.date}** (${pt.workoutName}): 1RM est. ${num(pt.best1Rm)} kg · máx ${num(pt.maxKg)} kg · ${pt.sets} series · ${num(pt.volumeKg)} kg vol.${eff}${pr}`,
            )
          }
          lines.push('')
        }
      } else {
        lines.push('')
      }
    }
  }

  if (adherenceData) {
    lines.push(`## Adherencia · ${adherenceData.periodLabel}`)
    lines.push('')
    if (adherenceData.totalSessions === 0) {
      lines.push('_Sin sesiones registradas para calcular la adherencia en este periodo._')
      lines.push('')
    } else {
      const originLabel =
        adherenceData.goalSource === 'report'
          ? 'meta del informe'
          : adherenceData.goalSource === 'profile'
            ? 'meta del perfil'
            : 'reserva por defecto'
      lines.push(
        `- **Sesiones en el periodo:** ${adherenceData.totalSessions} (fuerza: ${adherenceData.strengthSessions}, cardio: ${adherenceData.cardioSessions})`,
      )
      lines.push(`- **Días activos (fechas ISO distintas):** ${adherenceData.activeDays}`)
      lines.push(`- **Meta semanal aplicada:** ${adherenceData.weeklyGoal} días/sem (${originLabel})`)
      lines.push(
        `- **Cumplimiento estimado:** ${adherenceData.overallCompliancePct}% sobre ${adherenceData.weeksCount} semana(s)`,
      )
      if (adherenceData.protectionsInPeriod > 0) {
        lines.push(`- **Días protegidos en el periodo:** ${adherenceData.protectionsInPeriod}`)
      }
      lines.push(
        `- _Nota:_ Esta métrica ${
          adherenceData.includeCardio ? 'incluye sesiones de cardio y ' : ''
        }agrupa fechas ISO activas; puede diferir de la racha de fuerza de Inicio.`,
      )

      if (flags.includeAdherenceByWeekday) {
        lines.push('')
        lines.push('### Reparto por día de la semana')
        lines.push('')
        lines.push('| Día | Sesiones | Fechas activas |')
        lines.push('|---|---:|---:|')
        for (const row of adherenceData.byWeekday) {
          lines.push(`| ${row.day} | ${row.sessions} | ${row.activeDays} |`)
        }
      }

      if (flags.includeAdherenceWeeklyTable && adherenceData.weeklyRows.length > 0) {
        lines.push('')
        lines.push('### Evolución semanal')
        lines.push('')
        lines.push('| Semana (lunes) | Sesiones | Días activos | Meta | Cumplimiento |')
        lines.push('|---|---:|---:|---:|---:|')
        for (const wk of adherenceData.weeklyRows) {
          lines.push(
            `| ${wk.weekStart} (${fmt(wk.weekStart)}) | ${wk.sessions} | ${wk.activeDays} | ${wk.goalDays} | ${wk.compliancePct}% |`,
          )
        }
      }
      lines.push('')
    }
  }

  return lines.join('\n').trimEnd() + '\n'
}

function renderJson(
  data: Data,
  config: ReportConfig,
  flags: CustomDetailOptions,
  refToday: string,
  weightData?: WeightReportData,
  workoutsData?: WorkoutsReportData,
  recordsData?: RecordsReportData,
  progressionData?: ProgressionReportData,
  adherenceData?: AdherenceReportData,
): string {
  const payload: Record<string, unknown> = {
    app: 'zenith-fit',
    kind: REPORT_KIND,
    generatedAt: new Date().toISOString(),
    referenceDate: refToday,
    timezone: 'Europe/Madrid',
    reportName: config.name,
    presetId: config.presetId ?? null,
    detail: config.detail,
    effortScale: data.profile.scale,
    restorableAsBackup: false,
  }

  if (config.presetId === 'full-backup') {
    payload.notice =
      'Este archivo es un informe completo generado desde el Constructor de informes. Para restaurar en Zenith Fit utiliza una copia de seguridad JSON.'
  }

  if (flags.includeProfileContext) {
    payload.profile = {
      name: data.profile.name,
      goal: data.profile.goal,
      height: data.profile.height,
      targetWeightKg: data.profile.target ?? null,
      availableDays: data.profile.days.map((d) => days[d] ?? d),
      limits: data.profile.limits,
      notes: data.profile.notes,
      scale: data.profile.scale,
    }
  }

  const sections: Record<string, unknown> = {}
  if (weightData) {
    sections.weight = {
      period: weightData.periodLabel,
      count: weightData.count,
      latest: weightData.latest ?? null,
      deltaKg: weightData.deltaKg ?? null,
      avgKg: weightData.avgKg ?? null,
      avg7dKg: flags.includeWeightTrend ? (weightData.avg7dKg ?? null) : undefined,
      minKg: weightData.minKg ?? null,
      maxKg: weightData.maxKg ?? null,
      targetKg: weightData.targetKg ?? null,
      distanceToTargetKg: weightData.distanceToTargetKg ?? null,
      entries: flags.includeWeightEntries
        ? weightData.entries.map((w) =>
            flags.includeNotes ? w : { id: w.id, date: w.date, time: w.time, kg: w.kg },
          )
        : undefined,
    }
  }
  if (workoutsData) {
    sections.workouts = {
      period: workoutsData.periodLabel,
      summary: {
        totalSessions: workoutsData.totalSessions,
        strengthSessions: workoutsData.strengthSessions,
        cardioSessions: workoutsData.cardioSessions,
        totalDurationMin: workoutsData.totalDurationMin,
        totalVolumeKg: workoutsData.totalVolumeKg,
        totalSets: workoutsData.totalSets,
        effectiveSets: workoutsData.effectiveSets,
        avgEffort: workoutsData.avgEffort ?? null,
        cardio: flags.includeCardioMetrics
          ? {
              minutes: workoutsData.cardioMinutes,
              km: workoutsData.cardioKm,
              kcal: workoutsData.cardioKcal,
              steps: workoutsData.cardioSteps,
            }
          : undefined,
      },
      muscleBreakdown: flags.includeMuscleBreakdown ? workoutsData.muscleBreakdown : undefined,
      sessions:
        config.detail === 'summary'
          ? undefined
          : workoutsData.items.map((item) => ({
              id: item.workout.id,
              date: item.workout.date,
              name: item.workout.name,
              start: item.workout.start,
              end: item.workout.end,
              durationMin: item.durationMin,
              volumeKg: item.filteredVolume,
              sets: item.filteredSets,
              effectiveSets: item.effectiveSets,
              avgEffort: item.avgEffort ?? null,
              prs: item.prHits,
              notes: flags.includeNotes ? item.workout.notes : undefined,
              cardio: flags.includeCardioMetrics ? item.workout.cardio : undefined,
              moves: flags.includeSets
                ? item.filteredMoves.map((m) => ({
                    exercise: m.exercise,
                    sets: m.sets.map((s) => (flags.includeDropSets ? s : { ...s, drops: undefined })),
                  }))
                : undefined,
            })),
    }
  }
  if (recordsData) {
    sections.records = {
      period: recordsData.periodLabel,
      count: recordsData.records.length,
      items: recordsData.records.map((r) => ({
        exerciseName: r.exerciseName,
        muscle: r.muscle,
        best1Rm: r.best1Rm,
        best1RmKg: r.best1RmKg,
        best1RmReps: r.best1RmReps,
        best1RmDate: r.best1RmDate,
        maxWeightKg: r.maxWeightKg,
        maxWeightReps: r.maxWeightReps,
        maxWeightDate: r.maxWeightDate,
        relative1Rm: r.relative1Rm ?? null,
        repRanges: flags.includeRepRangeRecords ? r.ranges : undefined,
      })),
    }
  }
  if (progressionData) {
    sections.progression = {
      period: progressionData.periodLabel,
      count: progressionData.exercises.length,
      exercises: progressionData.exercises.map((ex) => ({
        exerciseName: ex.exerciseName,
        muscle: ex.muscle,
        sessions: ex.sessions,
        first1Rm: ex.first1Rm,
        latest1Rm: ex.latest1Rm,
        delta1RmKg: ex.delta1RmKg,
        delta1RmPct: ex.delta1RmPct,
        maxKg: ex.maxKg,
        totalVolumeKg: ex.totalVolumeKg,
        timeline: flags.includeProgressionTimeline ? ex.points : undefined,
      })),
    }
  }
  if (adherenceData) {
    sections.adherence = {
      period: adherenceData.periodLabel,
      totalSessions: adherenceData.totalSessions,
      strengthSessions: adherenceData.strengthSessions,
      cardioSessions: adherenceData.cardioSessions,
      activeDays: adherenceData.activeDays,
      weeklyGoal: adherenceData.weeklyGoal,
      goalSource: adherenceData.goalSource,
      includeCardio: adherenceData.includeCardio,
      weeksCount: adherenceData.weeksCount,
      overallCompliancePct: adherenceData.overallCompliancePct,
      protectionsInPeriod: adherenceData.protectionsInPeriod,
      byWeekday: flags.includeAdherenceByWeekday ? adherenceData.byWeekday : undefined,
      weeklyBreakdown: flags.includeAdherenceWeeklyTable ? adherenceData.weeklyRows : undefined,
    }
  }

  payload.sections = sections
  return JSON.stringify(payload, null, 2) + '\n'
}

export function detailLabel(detail: ReportDetailLevel): string {
  switch (detail) {
    case 'summary':
      return 'Resumen'
    case 'analysis':
      return 'Análisis'
    case 'full':
      return 'Detalle completo'
    case 'custom':
      return 'Personalizado'
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  return `${num(bytes / 1024, 1)} KB`
}

function slugify(s: string): string {
  return norm(s).replace(/\s+/g, '-').slice(0, 48) || 'informe'
}

export function generateReport(data: Data, config: ReportConfig, refToday = today()): GeneratedReport {
  const errors = validateReportConfig(config, data.profile.scale)
  const enabledSections = REPORT_SECTION_IDS.filter((id) => config.sections[id].enabled)
  const ext = config.format === 'json' ? 'json' : 'md'
  const filename = `zenith-fit-${slugify(config.name)}-${refToday}.${ext}`
  const mimeType = config.format === 'json' ? 'application/json;charset=utf-8' : 'text/markdown;charset=utf-8'

  const sectionCounts: Record<ReportSectionId, number> = {
    weight: 0,
    workouts: 0,
    records: 0,
    progression: 0,
    adherence: 0,
  }

  if (errors.length > 0) {
    return {
      valid: false,
      errors,
      emptySections: [],
      enabledSections,
      content: '',
      preview: '',
      truncated: false,
      charCount: 0,
      byteSize: 0,
      lineCount: 0,
      estimatedTokens: 0,
      filename,
      mimeType,
      sectionCounts,
    }
  }

  const allExercises = collectAvailableExercises(data)
  const prMap = computeSessionPrMap(data.workouts)

  const weightData = config.sections.weight.enabled
    ? computeWeightSection(data, config.sections.weight, refToday)
    : undefined
  const workoutsData = config.sections.workouts.enabled
    ? computeWorkoutsSection(data, config.sections.workouts, refToday, allExercises, prMap)
    : undefined
  const recordsData = config.sections.records.enabled
    ? computeRecordsSection(data, config.sections.records, refToday, allExercises)
    : undefined
  const progressionData = config.sections.progression.enabled
    ? computeProgressionSection(data, config.sections.progression, refToday, allExercises, prMap)
    : undefined
  const adherenceData = config.sections.adherence.enabled
    ? computeAdherenceSection(data, config.sections.adherence, refToday)
    : undefined

  if (weightData) sectionCounts.weight = weightData.count
  if (workoutsData) sectionCounts.workouts = workoutsData.totalSessions
  if (recordsData) sectionCounts.records = recordsData.records.length
  if (progressionData) sectionCounts.progression = progressionData.exercises.length
  if (adherenceData) sectionCounts.adherence = adherenceData.totalSessions

  const emptySections = enabledSections.filter((id) => sectionCounts[id] === 0)
  const flags = resolveDetailFlags(config)

  const content =
    config.format === 'json'
      ? renderJson(
          data,
          config,
          flags,
          refToday,
          weightData,
          workoutsData,
          recordsData,
          progressionData,
          adherenceData,
        )
      : renderMarkdown(
          data,
          config,
          flags,
          refToday,
          weightData,
          workoutsData,
          recordsData,
          progressionData,
          adherenceData,
        )

  const truncated = content.length > PREVIEW_CHAR_LIMIT
  const preview = truncated ? content.slice(0, PREVIEW_CHAR_LIMIT) : content
  const byteSize = new TextEncoder().encode(content).length
  const lineCount = content ? content.split('\n').length : 0
  const estimatedTokens = content.length === 0 ? 0 : Math.ceil(content.length / 4)

  return {
    valid: true,
    errors: [],
    emptySections,
    enabledSections,
    content,
    preview,
    truncated,
    charCount: content.length,
    byteSize,
    lineCount,
    estimatedTokens,
    filename,
    mimeType,
    sectionCounts,
  }
}

export function countActiveSectionFilters(config: ReportConfig, section: ReportSectionId): number {
  switch (section) {
    case 'weight':
      return config.sections.weight.onlyWithNotes ? 1 : 0
    case 'workouts': {
      const s = config.sections.workouts
      let n = 0
      if (s.modality !== 'all') n++
      if (s.muscles.length > 0) n++
      if (s.exerciseIds.length > 0) n++
      if (s.setTypes.length < 3) n++
      if (s.minEffort !== undefined || s.maxEffort !== undefined) n++
      if (s.onlyWithRecords) n++
      if (s.onlyWithNotes) n++
      return n
    }
    case 'records': {
      const s = config.sections.records
      let n = 0
      if (s.muscles.length > 0) n++
      if (s.exerciseIds.length > 0) n++
      if (s.setTypes.length !== 2 || !s.setTypes.includes('R') || !s.setTypes.includes('F')) n++
      if (s.minEffort !== undefined || s.maxEffort !== undefined) n++
      return n
    }
    case 'progression': {
      const s = config.sections.progression
      let n = 0
      if (s.muscles.length > 0) n++
      if (s.exerciseIds.length > 0) n++
      if (s.setTypes.length !== 2 || !s.setTypes.includes('R') || !s.setTypes.includes('F')) n++
      if (s.minEffort !== undefined || s.maxEffort !== undefined) n++
      if (s.onlyWithRecords) n++
      if (s.onlyWithNotes) n++
      return n
    }
    case 'adherence': {
      const s = config.sections.adherence
      let n = 0
      if (s.weeklyGoal !== undefined) n++
      if (!s.includeCardio) n++
      return n
    }
  }
}
