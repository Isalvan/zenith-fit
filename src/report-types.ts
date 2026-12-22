import type { Exercise, Kind, Plan, Protection, Routine, Template, Weight, Workout } from './model'

export const BACKUP_SCHEMA_VERSION = 1 as const
export const BACKUP_KIND = 'zenith-fit-backup' as const
export const REPORT_KIND = 'zenith-fit-report' as const
export const PREVIEW_CHAR_LIMIT = 6000

export const BACKUP_COLLECTION_KEYS = [
  'workouts',
  'routines',
  'weekly_plans',
  'weekly_templates',
  'custom_exercises',
  'weight_logs',
  'streak_protections',
] as const

export type BackupCollectionKey = (typeof BACKUP_COLLECTION_KEYS)[number]

export interface BackupCollectionMeta {
  key: BackupCollectionKey
  label: string
  description: string
}

export const BACKUP_COLLECTIONS_META: BackupCollectionMeta[] = [
  {
    key: 'workouts',
    label: 'Entrenamientos',
    description: 'Sesiones de fuerza y cardio con ejercicios, series, volumen y notas',
  },
  {
    key: 'routines',
    label: 'Rutinas',
    description: 'Plantillas reutilizables con ejercicios, alternativas, objetivos y descansos',
  },
  {
    key: 'weekly_plans',
    label: 'Plan semanal principal',
    description: 'Documento principal del ciclo activo (id «main»), sin histórico de versiones',
  },
  {
    key: 'weekly_templates',
    label: 'Plantillas semanales',
    description: 'Ciclos semanales guardados con nombre para reutilizar',
  },
  {
    key: 'custom_exercises',
    label: 'Ejercicios propios',
    description: 'Ejercicios personalizados de tu biblioteca con grupo, material y descansos',
  },
  {
    key: 'weight_logs',
    label: 'Registros de peso',
    description: 'Pesajes corporales por fecha, kilos, hora y nota',
  },
  {
    key: 'streak_protections',
    label: 'Protecciones de racha',
    description: 'Días protegidos con fecha, motivo, zona y notas',
  },
]

export const BACKUP_EXCLUDED_ITEMS: { name: string; detail: string }[] = [
  {
    name: 'user_settings (Perfil y ajustes)',
    detail: 'Altura, nacimiento, objetivos, peso objetivo, escala RPE/RIR y avisos',
  },
  {
    name: 'Versiones y logros',
    detail: 'Histórico de versiones del plan (planHistory), estado de logros y novedades vistas',
  },
  {
    name: 'Identidad y accesos',
    detail: 'Cuenta de Google, sesión, autorizaciones MCP, tokens y suscripciones de aviso',
  },
  {
    name: 'Dispositivo',
    detail: 'Caché local, borrador activo, escrituras pendientes, plantillas de informes y bloqueo',
  },
]

export interface BackupCollections {
  workouts: Workout[]
  routines: Routine[]
  weekly_plans: Plan[]
  weekly_templates: Template[]
  custom_exercises: Exercise[]
  weight_logs: Weight[]
  streak_protections: Protection[]
}

export interface BackupDocument {
  app: 'zenith-fit'
  kind: typeof BACKUP_KIND
  schemaVersion: typeof BACKUP_SCHEMA_VERSION
  exportedAt: string
  source: {
    timezone: 'Europe/Madrid'
    scope: 'account-collections'
  }
  collections: BackupCollections
}

export interface BackupValidationError {
  path: string
  message: string
}

export interface BackupValidationResult {
  valid: boolean
  isReportExport?: boolean
  errors: BackupValidationError[]
  document?: BackupDocument
}

export interface BackupCollectionDiff {
  key: BackupCollectionKey
  label: string
  inBackup: number
  existing: number
  toAdd: number
  skipped: number
  note?: string
}

export interface BackupImportPlan {
  document: BackupDocument
  rows: BackupCollectionDiff[]
  totalInBackup: number
  totalToAdd: number
  totalSkipped: number
  willRestoreMainPlan: boolean
  keptExistingPlan: boolean
  patch: Partial<{
    workouts: Workout[]
    routines: Routine[]
    plan: Plan
    templates: Template[]
    custom: Exercise[]
    weights: Weight[]
    protections: Protection[]
  }>
}

/* ==================== Report Builder Types ==================== */

export type ReportFormat = 'markdown' | 'json'

export type ReportDetailLevel = 'summary' | 'analysis' | 'full' | 'custom'

export type ReportSectionId = 'weight' | 'workouts' | 'records' | 'progression' | 'adherence'

export const REPORT_SECTION_IDS: ReportSectionId[] = [
  'weight',
  'workouts',
  'records',
  'progression',
  'adherence',
]

export const REPORT_SECTION_LABELS: Record<ReportSectionId, string> = {
  weight: 'Peso corporal',
  workouts: 'Entrenamientos',
  records: 'Récords personales',
  progression: 'Progresión por ejercicio',
  adherence: 'Adherencia',
}

export type PeriodMode =
  | '7d'
  | '30d'
  | '90d'
  | 'current-week'
  | 'previous-week'
  | 'current-month'
  | 'previous-month'
  | 'last-n'
  | 'custom'
  | 'all'

export const PERIOD_OPTIONS: { value: PeriodMode; label: string }[] = [
  { value: '7d', label: 'Últimos 7 días' },
  { value: '30d', label: 'Últimos 30 días' },
  { value: '90d', label: 'Últimos 90 días' },
  { value: 'current-week', label: 'Semana actual' },
  { value: 'previous-week', label: 'Semana anterior' },
  { value: 'current-month', label: 'Mes actual' },
  { value: 'previous-month', label: 'Mes anterior' },
  { value: 'last-n', label: 'Últimos N registros' },
  { value: 'custom', label: 'Intervalo personalizado' },
  { value: 'all', label: 'Todo el histórico' },
]

export interface PeriodConfig {
  mode: PeriodMode
  lastN?: number
  from?: string
  to?: string
}

export type WorkoutModalityFilter = 'all' | 'strength' | 'cardio'

export interface CustomDetailOptions {
  includeProfileContext: boolean
  includeNotes: boolean
  includeSets: boolean
  includeDropSets: boolean
  includeCardioMetrics: boolean
  includeMuscleBreakdown: boolean
  includeWeightEntries: boolean
  includeWeightTrend: boolean
  includeRepRangeRecords: boolean
  includeProgressionTimeline: boolean
  includeAdherenceByWeekday: boolean
  includeAdherenceWeeklyTable: boolean
}

export interface WeightSectionConfig {
  enabled: boolean
  period: PeriodConfig
  onlyWithNotes: boolean
}

export interface WorkoutsSectionConfig {
  enabled: boolean
  period: PeriodConfig
  modality: WorkoutModalityFilter
  muscles: string[]
  exerciseIds: string[]
  setTypes: Kind[]
  minEffort?: number
  maxEffort?: number
  onlyWithRecords: boolean
  onlyWithNotes: boolean
}

export interface RecordsSectionConfig {
  enabled: boolean
  period: PeriodConfig
  muscles: string[]
  exerciseIds: string[]
  setTypes: Kind[]
  minEffort?: number
  maxEffort?: number
}

export interface ProgressionSectionConfig {
  enabled: boolean
  period: PeriodConfig
  muscles: string[]
  exerciseIds: string[]
  setTypes: Kind[]
  minEffort?: number
  maxEffort?: number
  onlyWithRecords: boolean
  onlyWithNotes: boolean
}

export interface AdherenceSectionConfig {
  enabled: boolean
  period: PeriodConfig
  weeklyGoal?: number
  includeCardio: boolean
}

export interface ReportSectionsConfig {
  weight: WeightSectionConfig
  workouts: WorkoutsSectionConfig
  records: RecordsSectionConfig
  progression: ProgressionSectionConfig
  adherence: AdherenceSectionConfig
}

export type BuiltInPresetId =
  'weekly-chatgpt' | 'weight-only' | 'recent-workouts' | 'exercise-progression' | 'full-backup'

export interface ReportConfig {
  id: string
  name: string
  builtIn: boolean
  presetId?: BuiltInPresetId
  description?: string
  format: ReportFormat
  detail: ReportDetailLevel
  includeProfileContext: boolean
  customDetail: CustomDetailOptions
  sections: ReportSectionsConfig
  updatedAt?: string
}

export interface ReportValidationError {
  section?: ReportSectionId
  message: string
}

export interface GeneratedReport {
  valid: boolean
  errors: ReportValidationError[]
  emptySections: ReportSectionId[]
  enabledSections: ReportSectionId[]
  content: string
  preview: string
  truncated: boolean
  charCount: number
  byteSize: number
  lineCount: number
  estimatedTokens: number
  filename: string
  mimeType: string
  sectionCounts: Record<ReportSectionId, number>
}
