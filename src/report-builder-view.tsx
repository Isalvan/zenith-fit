import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileJson,
  FileText,
  Files,
  Info,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react'
import { goal, muscles, num, type Kind, type Page, type Props } from './model'
import { Confirm, Empty, Header, Modal } from './ui'
import {
  collectAvailableExercises,
  countActiveSectionFilters,
  createNewCustomConfig,
  deleteReportConfig,
  detailLabel,
  duplicateReportConfig,
  formatBytes,
  generateReport,
  loadReportConfigs,
  periodShortLabel,
  renameCustomReportConfig,
  restoreBuiltInPresets,
  upsertReportConfig,
} from './report-builder'
import { copyToClipboard, downloadTextFile, useCloseOnHide } from './report-dom'
import {
  PERIOD_OPTIONS,
  PREVIEW_CHAR_LIMIT,
  REPORT_SECTION_IDS,
  REPORT_SECTION_LABELS,
  type CustomDetailOptions,
  type PeriodConfig,
  type PeriodMode,
  type ReportConfig,
  type ReportDetailLevel,
  type ReportFormat,
  type ReportSectionId,
  type WorkoutModalityFilter,
} from './report-types'

type ReportModalState =
  null | { kind: 'save-as' } | { kind: 'rename' } | { kind: 'delete' } | { kind: 'restore' }

function cloneConfig<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

function configSignature(c: ReportConfig): string {
  const copy = { ...c }
  delete copy.updatedAt
  return JSON.stringify(copy)
}

function firstEnabledSection(c: ReportConfig): ReportSectionId {
  return REPORT_SECTION_IDS.find((id) => c.sections[id].enabled) ?? 'workouts'
}

const DETAIL_OPTIONS: { value: ReportDetailLevel; label: string }[] = [
  { value: 'summary', label: 'Resumen' },
  { value: 'analysis', label: 'Análisis' },
  { value: 'full', label: 'Completo' },
  { value: 'custom', label: 'Personalizado' },
]

const SET_KIND_META: { value: Kind; label: string }[] = [
  { value: 'R', label: 'Efectiva (R)' },
  { value: 'F', label: 'Fallo (F)' },
  { value: 'W', label: 'Calentamiento (W)' },
]

const CUSTOM_DETAIL_TOGGLES: { key: keyof CustomDetailOptions; label: string }[] = [
  { key: 'includeNotes', label: 'Notas de sesiones y pesajes' },
  { key: 'includeSets', label: 'Desglose serie a serie' },
  { key: 'includeDropSets', label: 'Reducciones (descendentes)' },
  { key: 'includeCardioMetrics', label: 'Métricas detalladas de cardio' },
  { key: 'includeMuscleBreakdown', label: 'Reparto por grupo muscular' },
  { key: 'includeWeightEntries', label: 'Tabla de pesajes individuales' },
  { key: 'includeWeightTrend', label: 'Media móvil de 7 días (peso)' },
  { key: 'includeRepRangeRecords', label: 'Récords por rango (1–3 / 4–8 / 9+)' },
  { key: 'includeProgressionTimeline', label: 'Histórico sesión a sesión (progresión)' },
  { key: 'includeAdherenceByWeekday', label: 'Adherencia por día de la semana' },
  { key: 'includeAdherenceWeeklyTable', label: 'Tabla semanal de adherencia' },
]

export function Reports({ data, patch, go, toast }: Props) {
  const rootRef = useRef<HTMLDivElement>(null)
  const prevRawConfigsRef = useRef<unknown[] | undefined>(data.reportConfigs)

  const savedConfigs = useMemo(() => loadReportConfigs(data.reportConfigs), [data.reportConfigs])

  const [draft, setDraft] = useState<ReportConfig>(() => cloneConfig(savedConfigs[0]))
  const [activeSection, setActiveSection] = useState<ReportSectionId>(() =>
    firstEnabledSection(savedConfigs[0]),
  )
  const [exerciseSearch, setExerciseSearch] = useState('')
  const [modal, setModal] = useState<ReportModalState>(null)
  const [nameInput, setNameInput] = useState('')
  const [nameError, setNameError] = useState<string | null>(null)

  const closeModals = useCallback(() => {
    setModal(null)
    setNameError(null)
  }, [])

  useCloseOnHide(rootRef, closeModals, modal !== null)

  // Reset active draft if cache/reportConfigs was cleared or active template disappeared
  useEffect(() => {
    const cacheCleared = data.reportConfigs === undefined && prevRawConfigsRef.current !== undefined
    prevRawConfigsRef.current = data.reportConfigs

    const exists = savedConfigs.some((c) => c.id === draft.id)
    if (cacheCleared || !exists) {
      const next = cloneConfig(savedConfigs[0])
      setDraft(next)
      setActiveSection(firstEnabledSection(next))
    }
  }, [data.reportConfigs, savedConfigs, draft.id])

  const navigate = (page: Page) => {
    closeModals()
    go(page)
  }

  const savedMatch = useMemo(() => savedConfigs.find((c) => c.id === draft.id), [savedConfigs, draft.id])
  const isDirty = useMemo(
    () => (savedMatch ? configSignature(savedMatch) !== configSignature(draft) : true),
    [savedMatch, draft],
  )

  const availableExercises = useMemo(() => collectAvailableExercises(data), [data])
  const filteredExercisePool = useMemo(() => {
    const q = exerciseSearch.trim().toLowerCase()
    if (!q) return availableExercises
    return availableExercises.filter(
      (ex) =>
        ex.name.toLowerCase().includes(q) ||
        ex.muscle.toLowerCase().includes(q) ||
        ex.equipment.toLowerCase().includes(q),
    )
  }, [availableExercises, exerciseSearch])

  const report = useMemo(() => generateReport(data, draft), [data, draft])
  const scale = data.profile.scale
  const profileFallbackGoal = useMemo(() => goal(data.profile), [data.profile])

  const persistConfigs = (next: ReportConfig[], message: string) => {
    patch({ reportConfigs: next }, message)
    toast(message)
  }

  /* ==================== Config CRUD Actions ==================== */

  const handleSelectConfig = (cfg: ReportConfig) => {
    const cloned = cloneConfig(cfg)
    setDraft(cloned)
    setActiveSection(firstEnabledSection(cloned))
    setExerciseSearch('')
  }

  const handleSaveCurrent = () => {
    const next = upsertReportConfig(savedConfigs, draft)
    const updated = next.find((c) => c.id === draft.id) ?? draft
    setDraft(cloneConfig(updated))
    persistConfigs(next, `Configuración «${draft.name}» guardada.`)
  }

  const openSaveAs = () => {
    setNameInput(`${draft.name} personalizada`)
    setNameError(null)
    setModal({ kind: 'save-as' })
  }

  const handleConfirmSaveAs = () => {
    const trimmed = nameInput.trim()
    if (!trimmed) {
      setNameError('Introduce un nombre para guardar la plantilla.')
      return
    }
    if (trimmed.length > 60) {
      setNameError('El nombre admite hasta 60 caracteres.')
      return
    }
    const created = createNewCustomConfig(draft, trimmed)
    const next = [...savedConfigs, created]
    setDraft(cloneConfig(created))
    persistConfigs(next, `Plantilla «${created.name}» guardada.`)
    closeModals()
  }

  const handleDuplicate = () => {
    // Save in-memory tweaks into the duplicate without mutating the source
    const baseList = savedConfigs.map((c) => (c.id === draft.id ? cloneConfig(draft) : c))
    const res = duplicateReportConfig(baseList, draft.id)
    if (!res) return
    // Restore original saved item at source index so only the new copy is persisted
    const cleanNext = res.configs.map((c) => {
      if (c.id === draft.id && savedMatch) return savedMatch
      return c
    })
    setDraft(cloneConfig(res.created))
    persistConfigs(cleanNext, `Plantilla duplicada como «${res.created.name}».`)
  }

  const openRename = () => {
    if (draft.builtIn) return
    setNameInput(draft.name)
    setNameError(null)
    setModal({ kind: 'rename' })
  }

  const handleConfirmRename = () => {
    const trimmed = nameInput.trim()
    if (!trimmed) {
      setNameError('El nombre no puede estar vacío.')
      return
    }
    if (trimmed.length > 60) {
      setNameError('El nombre admite hasta 60 caracteres.')
      return
    }
    const next = renameCustomReportConfig(savedConfigs, draft.id, trimmed)
    setDraft((prev) => ({ ...prev, name: trimmed }))
    persistConfigs(next, `Plantilla renombrada a «${trimmed}».`)
    closeModals()
  }

  const handleConfirmDelete = () => {
    if (savedConfigs.length <= 1) {
      closeModals()
      return
    }
    const deletedName = draft.name
    const next = deleteReportConfig(savedConfigs, draft.id)
    const fallback = cloneConfig(next[0])
    setDraft(fallback)
    setActiveSection(firstEnabledSection(fallback))
    persistConfigs(next, `Plantilla «${deletedName}» eliminada.`)
    closeModals()
  }

  const handleConfirmRestore = () => {
    const next = restoreBuiltInPresets(savedConfigs)
    const matching = next.find((c) => c.id === draft.id) ?? next[0]
    setDraft(cloneConfig(matching))
    setActiveSection(firstEnabledSection(matching))
    persistConfigs(next, 'Plantillas predefinidas restauradas.')
    closeModals()
  }

  /* ==================== Draft Updaters ==================== */

  const updateFormat = (format: ReportFormat) => setDraft((prev) => ({ ...prev, format }))

  const updateDetail = (detail: ReportDetailLevel) => setDraft((prev) => ({ ...prev, detail }))

  const toggleSectionEnabled = (id: ReportSectionId) => {
    setDraft((prev) => ({
      ...prev,
      sections: {
        ...prev.sections,
        [id]: {
          ...prev.sections[id],
          enabled: !prev.sections[id].enabled,
        },
      },
    }))
  }

  const updateSectionPeriod = (id: ReportSectionId, patchPeriod: Partial<PeriodConfig>) => {
    setDraft((prev) => {
      const current = prev.sections[id].period
      const merged: PeriodConfig = { ...current, ...patchPeriod }
      if (merged.mode === 'last-n' && merged.lastN === undefined) {
        merged.lastN = 5
      }
      return {
        ...prev,
        sections: {
          ...prev.sections,
          [id]: {
            ...prev.sections[id],
            period: merged,
          },
        },
      }
    })
  }

  const applyActivePeriodToAll = () => {
    const targetPeriod = cloneConfig(draft.sections[activeSection].period)
    setDraft((prev) => ({
      ...prev,
      sections: {
        weight: { ...prev.sections.weight, period: cloneConfig(targetPeriod) },
        workouts: { ...prev.sections.workouts, period: cloneConfig(targetPeriod) },
        records: { ...prev.sections.records, period: cloneConfig(targetPeriod) },
        progression: { ...prev.sections.progression, period: cloneConfig(targetPeriod) },
        adherence: { ...prev.sections.adherence, period: cloneConfig(targetPeriod) },
      },
    }))
    toast('Periodo aplicado a todas las secciones.')
  }

  const toggleMuscle = (id: 'workouts' | 'records' | 'progression', muscle: string) => {
    setDraft((prev) => {
      const list = prev.sections[id].muscles
      const next = list.includes(muscle) ? list.filter((m) => m !== muscle) : [...list, muscle]
      return {
        ...prev,
        sections: {
          ...prev.sections,
          [id]: { ...prev.sections[id], muscles: next },
        },
      }
    })
  }

  const toggleExercise = (id: 'workouts' | 'records' | 'progression', exId: string) => {
    setDraft((prev) => {
      const list = prev.sections[id].exerciseIds
      const next = list.includes(exId) ? list.filter((x) => x !== exId) : [...list, exId]
      return {
        ...prev,
        sections: {
          ...prev.sections,
          [id]: { ...prev.sections[id], exerciseIds: next },
        },
      }
    })
  }

  const toggleSetType = (id: 'workouts' | 'records' | 'progression', kind: Kind) => {
    setDraft((prev) => {
      const list = prev.sections[id].setTypes
      const next = list.includes(kind) ? list.filter((x) => x !== kind) : [...list, kind]
      return {
        ...prev,
        sections: {
          ...prev.sections,
          [id]: { ...prev.sections[id], setTypes: next },
        },
      }
    })
  }

  const setEffortBound = (
    id: 'workouts' | 'records' | 'progression',
    bound: 'minEffort' | 'maxEffort',
    rawValue: string,
  ) => {
    const trimmed = rawValue.trim()
    const parsed = trimmed === '' ? undefined : Number(trimmed)
    setDraft((prev) => ({
      ...prev,
      sections: {
        ...prev.sections,
        [id]: {
          ...prev.sections[id],
          [bound]: parsed !== undefined && Number.isFinite(parsed) ? parsed : undefined,
        },
      },
    }))
  }

  const clearSectionFilters = (id: ReportSectionId) => {
    setDraft((prev) => {
      if (id === 'weight') {
        return {
          ...prev,
          sections: {
            ...prev.sections,
            weight: { ...prev.sections.weight, onlyWithNotes: false },
          },
        }
      }
      if (id === 'workouts') {
        return {
          ...prev,
          sections: {
            ...prev.sections,
            workouts: {
              ...prev.sections.workouts,
              modality: 'all',
              muscles: [],
              exerciseIds: [],
              setTypes: ['R', 'F', 'W'],
              minEffort: undefined,
              maxEffort: undefined,
              onlyWithRecords: false,
              onlyWithNotes: false,
            },
          },
        }
      }
      if (id === 'records') {
        return {
          ...prev,
          sections: {
            ...prev.sections,
            records: {
              ...prev.sections.records,
              muscles: [],
              exerciseIds: [],
              setTypes: ['R', 'F'],
              minEffort: undefined,
              maxEffort: undefined,
            },
          },
        }
      }
      if (id === 'progression') {
        return {
          ...prev,
          sections: {
            ...prev.sections,
            progression: {
              ...prev.sections.progression,
              muscles: [],
              exerciseIds: [],
              setTypes: ['R', 'F'],
              minEffort: undefined,
              maxEffort: undefined,
              onlyWithRecords: false,
              onlyWithNotes: false,
            },
          },
        }
      }
      return {
        ...prev,
        sections: {
          ...prev.sections,
          adherence: {
            ...prev.sections.adherence,
            weeklyGoal: undefined,
            includeCardio: true,
          },
        },
      }
    })
  }

  /* ==================== Export Actions ==================== */

  const handleCopyReport = async () => {
    if (!report.valid) return
    const ok = await copyToClipboard(report.content)
    toast(
      ok
        ? `Informe completo copiado (${num(report.charCount, 0)} caracteres).`
        : 'No se pudo copiar al portapapeles.',
    )
  }

  const handleDownloadReport = () => {
    if (!report.valid) return
    const ok = downloadTextFile(report.content, report.filename, report.mimeType)
    toast(ok ? `Informe descargado (${report.filename}).` : 'No se pudo descargar el informe.')
  }

  /* ==================== Active Section Rendering Helpers ==================== */

  const currentPeriod = draft.sections[activeSection].period
  const activeFilterCount = countActiveSectionFilters(draft, activeSection)
  const sectionErrors = useMemo(() => {
    const map = new Set<ReportSectionId>()
    report.errors.forEach((e) => {
      if (e.section) map.add(e.section)
    })
    return map
  }, [report.errors])

  const renderStrengthFilters = (id: 'workouts' | 'records' | 'progression') => {
    const sec = draft.sections[id]
    const setKindOptions = id === 'records' ? SET_KIND_META.filter((k) => k.value !== 'W') : SET_KIND_META

    return (
      <div className="stack">
        {id === 'workouts' && (
          <div>
            <div className="kicker">Modalidad</div>
            <div className="zf-rep-seg mt" role="group" aria-label="Filtro de modalidad">
              {(
                [
                  ['all', 'Todas'],
                  ['strength', 'Solo fuerza'],
                  ['cardio', 'Solo cardio'],
                ] as [WorkoutModalityFilter, string][]
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  aria-pressed={draft.sections.workouts.modality === val}
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      sections: {
                        ...prev.sections,
                        workouts: { ...prev.sections.workouts, modality: val },
                      },
                    }))
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <div className="between">
            <span className="kicker">Grupos musculares</span>
            {sec.muscles.length > 0 && (
              <span className="small muted">{sec.muscles.length} seleccionado(s)</span>
            )}
          </div>
          <div className="zf-rep-chips" style={{ marginTop: 8 }}>
            {muscles.map((m) => (
              <button
                key={m}
                type="button"
                className="zf-rep-chip"
                aria-pressed={sec.muscles.includes(m)}
                onClick={() => toggleMuscle(id, m)}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="between">
            <span className="kicker">Ejercicios específicos</span>
            {sec.exerciseIds.length > 0 && (
              <button
                type="button"
                className="link small"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    sections: {
                      ...prev.sections,
                      [id]: { ...prev.sections[id], exerciseIds: [] },
                    },
                  }))
                }
              >
                Limpiar ({sec.exerciseIds.length})
              </button>
            )}
          </div>
          <div style={{ marginTop: 8, display: 'grid', gap: 8 }}>
            <input
              type="search"
              value={exerciseSearch}
              onChange={(e) => setExerciseSearch(e.target.value)}
              placeholder="Buscar ejercicio por nombre, grupo o material…"
              aria-label="Filtrar lista de ejercicios"
            />
            <div className="zf-rep-ex-list" role="group" aria-label="Ejercicios">
              {filteredExercisePool.length === 0 ? (
                <span className="muted small">Sin coincidencias para «{exerciseSearch}».</span>
              ) : (
                filteredExercisePool.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    className="zf-rep-chip"
                    aria-pressed={sec.exerciseIds.includes(ex.id)}
                    onClick={() => toggleExercise(id, ex.id)}
                  >
                    {ex.name}
                  </button>
                ))
              )}
            </div>
          </div>
        </div>

        <div>
          <span className="kicker">Tipos de serie</span>
          <div className="row wrap" style={{ marginTop: 6 }}>
            {setKindOptions.map((opt) => (
              <label key={opt.value} className="zf-rep-check">
                <input
                  type="checkbox"
                  checked={sec.setTypes.includes(opt.value)}
                  onChange={() => toggleSetType(id, opt.value)}
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>
          {id === 'records' && (
            <p className="muted small">
              Las series de calentamiento (W) se excluyen del cálculo de récords personales.
            </p>
          )}
        </div>

        <div className="zf-rep-grid-2">
          <label>
            <span>{scale} mínimo (0–10)</span>
            <input
              type="number"
              min={0}
              max={10}
              step={0.5}
              value={sec.minEffort ?? ''}
              placeholder="Sin mínimo"
              onChange={(e) => setEffortBound(id, 'minEffort', e.target.value)}
            />
          </label>
          <label>
            <span>{scale} máximo (0–10)</span>
            <input
              type="number"
              min={0}
              max={10}
              step={0.5}
              value={sec.maxEffort ?? ''}
              placeholder="Sin máximo"
              onChange={(e) => setEffortBound(id, 'maxEffort', e.target.value)}
            />
          </label>
        </div>

        {(id === 'workouts' || id === 'progression') && (
          <div className="row wrap">
            <label className="zf-rep-check">
              <input
                type="checkbox"
                checked={draft.sections[id].onlyWithRecords}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    sections: {
                      ...prev.sections,
                      [id]: {
                        ...prev.sections[id],
                        onlyWithRecords: e.target.checked,
                      },
                    },
                  }))
                }
              />
              <span>Solo sesiones con récord (PR)</span>
            </label>
            <label className="zf-rep-check">
              <input
                type="checkbox"
                checked={draft.sections[id].onlyWithNotes}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    sections: {
                      ...prev.sections,
                      [id]: {
                        ...prev.sections[id],
                        onlyWithNotes: e.target.checked,
                      },
                    },
                  }))
                }
              />
              <span>Solo sesiones con notas</span>
            </label>
          </div>
        )}
      </div>
    )
  }

  const statusText = !report.valid ? 'Con errores' : report.emptySections.length > 0 ? 'Con vacías' : 'Válido'
  const statusClass = !report.valid ? 'is-err' : report.emptySections.length > 0 ? 'is-warn' : 'is-ok'

  return (
    <div className="zf-rep-root" ref={rootRef}>
      <Header
        eyebrow="Informes y exportación"
        title="Constructor de informes"
        back={() => navigate('settings')}
      >
        <button
          type="button"
          className="btn"
          disabled={!report.valid}
          onClick={() => void handleCopyReport()}
        >
          <Copy size={19} aria-hidden="true" />
          Copiar
        </button>
        <button type="button" className="btn primary" disabled={!report.valid} onClick={handleDownloadReport}>
          <Download size={19} aria-hidden="true" />
          Descargar {draft.format === 'json' ? '.json' : '.md'}
        </button>
      </Header>

      {/* ==================== PRESETS & SAVED CONFIGS BAR ==================== */}
      <section className="panel zf-rep-presets-panel" aria-label="Plantillas de informe">
        <div className="between wrap">
          <div>
            <div className="kicker">Plantillas guardadas en este dispositivo</div>
            <p className="muted small">
              {draft.description || 'Configura secciones, periodos y filtros y guárdalos para reutilizarlos.'}
            </p>
          </div>
          {isDirty && <span className="zf-rep-pill zf-rep-pill-accent">Cambios sin guardar</span>}
        </div>

        <div className="zf-rep-presets-list" role="group" aria-label="Elegir plantilla">
          {savedConfigs.map((cfg) => {
            const selected = cfg.id === draft.id
            return (
              <button
                key={cfg.id}
                type="button"
                className="zf-rep-preset-btn"
                aria-pressed={selected}
                onClick={() => handleSelectConfig(cfg)}
              >
                {selected && isDirty && <span className="zf-rep-dirty-dot" aria-hidden="true" />}
                <span>{cfg.name}</span>
                <span className="zf-rep-preset-tag">{cfg.builtIn ? 'Base' : 'Propia'}</span>
              </button>
            )
          })}
        </div>

        <div className="zf-rep-preset-actions">
          <div className="zf-rep-action-group">
            <button
              type="button"
              className="btn dark zf-rep-btn-sm"
              disabled={!isDirty}
              onClick={handleSaveCurrent}
            >
              <Save size={19} aria-hidden="true" />
              Guardar
            </button>
            <button type="button" className="btn zf-rep-btn-sm" onClick={openSaveAs}>
              <Plus size={19} aria-hidden="true" />
              Guardar como
            </button>
            <button type="button" className="btn zf-rep-btn-sm" onClick={handleDuplicate}>
              <Files size={19} aria-hidden="true" />
              Duplicar
            </button>
            {!draft.builtIn && (
              <button type="button" className="btn zf-rep-btn-sm" onClick={openRename}>
                <Pencil size={19} aria-hidden="true" />
                Renombrar
              </button>
            )}
            <button
              type="button"
              className="btn zf-rep-btn-sm"
              disabled={savedConfigs.length <= 1}
              onClick={() => setModal({ kind: 'delete' })}
            >
              <Trash2 size={19} aria-hidden="true" />
              Eliminar
            </button>
          </div>
          <button type="button" className="btn zf-rep-btn-sm" onClick={() => setModal({ kind: 'restore' })}>
            <RotateCcw size={19} aria-hidden="true" />
            Restaurar predefinidas
          </button>
        </div>
      </section>

      {/* ==================== MAIN TWO-COLUMN EDITORIAL WORKSPACE ==================== */}
      <div className="zf-rep-workspace">
        {/* LEFT COLUMN: SINGLE PANEL DIVIDED BY HAIRLINES */}
        <section className="panel zf-rep-config-panel" aria-label="Configuración del informe">
          {/* Block 1: Format & Detail */}
          <div className="zf-rep-block">
            <div className="zf-rep-block-head">
              <div>
                <div className="kicker">Paso 1 · Salida</div>
                <h2>Formato y nivel de detalle</h2>
              </div>
              <span className="small muted">Escala activa: {scale}</span>
            </div>

            <div className="zf-rep-grid-2">
              <div>
                <div className="small muted" style={{ marginBottom: 6 }}>
                  Formato de archivo
                </div>
                <div className="zf-rep-seg" role="group" aria-label="Formato del informe">
                  <button
                    type="button"
                    aria-pressed={draft.format === 'markdown'}
                    onClick={() => updateFormat('markdown')}
                  >
                    <FileText size={19} aria-hidden="true" />
                    Markdown
                  </button>
                  <button
                    type="button"
                    aria-pressed={draft.format === 'json'}
                    onClick={() => updateFormat('json')}
                  >
                    <FileJson size={19} aria-hidden="true" />
                    JSON
                  </button>
                </div>
              </div>

              <div>
                <div className="small muted" style={{ marginBottom: 6 }}>
                  Detalle: {detailLabel(draft.detail)}
                </div>
                <div className="zf-rep-seg zf-rep-seg-wrap" role="group" aria-label="Nivel de detalle">
                  {DETAIL_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={draft.detail === opt.value}
                      onClick={() => updateDetail(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <label className="zf-rep-check">
              <input
                type="checkbox"
                checked={draft.includeProfileContext}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    includeProfileContext: e.target.checked,
                  }))
                }
              />
              <span>Incluir contexto del perfil (objetivo, días disponibles, lesiones y notas)</span>
            </label>

            {draft.presetId === 'full-backup' && (
              <div className="zf-rep-notice">
                <Info size={19} aria-hidden="true" />
                <div>
                  El informe <strong>«Backup completo»</strong> sirve para análisis o archivo externo, pero no
                  se puede restaurar en Zenith Fit. Para descargar una copia restaurable abre{' '}
                  <button type="button" className="link" onClick={() => navigate('backup')}>
                    Copia de seguridad
                  </button>
                  .
                </div>
              </div>
            )}
          </div>

          {/* Block 2: Sections Selector */}
          <div className="zf-rep-block">
            <div className="zf-rep-block-head">
              <div>
                <div className="kicker">Paso 2 · Secciones</div>
                <h2>Contenido y periodo por sección</h2>
              </div>
              <span className="small muted">
                {report.enabledSections.length} de {REPORT_SECTION_IDS.length} activas
              </span>
            </div>

            <div className="zf-rep-sections-list">
              {REPORT_SECTION_IDS.map((id) => {
                const sec = draft.sections[id]
                const isSelected = activeSection === id
                const filtersCount = countActiveSectionFilters(draft, id)
                const hasErr = sectionErrors.has(id)
                const isEmpty = sec.enabled && report.valid && report.sectionCounts[id] === 0
                const count = report.sectionCounts[id]

                return (
                  <div
                    key={id}
                    className="zf-rep-section-row"
                    data-active={isSelected ? 'true' : 'false'}
                    data-enabled={sec.enabled ? 'true' : 'false'}
                  >
                    <input
                      type="checkbox"
                      checked={sec.enabled}
                      aria-label={`Incluir sección ${REPORT_SECTION_LABELS[id]}`}
                      onChange={() => {
                        toggleSectionEnabled(id)
                        setActiveSection(id)
                      }}
                      style={{ width: 18, height: 18, accentColor: 'var(--ink)' }}
                    />
                    <button
                      type="button"
                      className="zf-rep-section-select"
                      aria-current={isSelected ? 'true' : undefined}
                      onClick={() => setActiveSection(id)}
                    >
                      <span className="zf-rep-section-name">{REPORT_SECTION_LABELS[id]}</span>
                      <span className="zf-rep-section-meta">
                        <span className="zf-rep-pill">{periodShortLabel(sec.period)}</span>
                        {filtersCount > 0 && (
                          <span className="zf-rep-pill zf-rep-pill-accent">
                            {filtersCount} filtro{filtersCount === 1 ? '' : 's'}
                          </span>
                        )}
                        {hasErr && <span className="zf-rep-pill zf-rep-pill-err">Error</span>}
                        {isEmpty && <span className="zf-rep-pill">Vacía</span>}
                        {sec.enabled && report.valid && count > 0 && (
                          <span className="zf-rep-pill zf-rep-pill-ok">{num(count, 0)}</span>
                        )}
                      </span>
                    </button>
                    <SlidersHorizontal
                      size={19}
                      aria-hidden="true"
                      style={{ opacity: isSelected ? 1 : 0.35 }}
                    />
                  </div>
                )
              })}
            </div>
          </div>

          {/* Block 3: Active Section Period & Filters */}
          <div className="zf-rep-block">
            <div className="zf-rep-block-head">
              <div>
                <div className="kicker">Paso 3 · Ajustes de sección</div>
                <h3>{REPORT_SECTION_LABELS[activeSection]}</h3>
              </div>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  className="link small"
                  onClick={() => clearSectionFilters(activeSection)}
                >
                  Limpiar filtros ({activeFilterCount})
                </button>
              )}
            </div>

            {!draft.sections[activeSection].enabled && (
              <div className="zf-rep-notice">
                <Info size={19} aria-hidden="true" />
                <div className="between wrap" style={{ width: '100%' }}>
                  <span>Esta sección está desactivada en el informe actual.</span>
                  <button type="button" className="link" onClick={() => toggleSectionEnabled(activeSection)}>
                    Activar sección
                  </button>
                </div>
              </div>
            )}

            <div className="zf-rep-grid-2">
              <label>
                <span>Periodo de la sección</span>
                <select
                  value={currentPeriod.mode}
                  onChange={(e) =>
                    updateSectionPeriod(activeSection, {
                      mode: e.target.value as PeriodMode,
                    })
                  }
                >
                  {PERIOD_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              {currentPeriod.mode === 'last-n' ? (
                <label>
                  <span>Cantidad (N)</span>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    step={1}
                    value={currentPeriod.lastN ?? ''}
                    onChange={(e) =>
                      updateSectionPeriod(activeSection, {
                        lastN: e.target.value === '' ? undefined : Number(e.target.value),
                      })
                    }
                  />
                </label>
              ) : (
                <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn"
                    style={{ width: '100%' }}
                    onClick={applyActivePeriodToAll}
                  >
                    Aplicar periodo a todas
                  </button>
                </div>
              )}
            </div>

            {currentPeriod.mode === 'custom' && (
              <div className="zf-rep-grid-2">
                <label>
                  <span>Desde</span>
                  <input
                    type="date"
                    value={currentPeriod.from ?? ''}
                    onChange={(e) => updateSectionPeriod(activeSection, { from: e.target.value })}
                  />
                </label>
                <label>
                  <span>Hasta</span>
                  <input
                    type="date"
                    value={currentPeriod.to ?? ''}
                    onChange={(e) => updateSectionPeriod(activeSection, { to: e.target.value })}
                  />
                </label>
              </div>
            )}

            {currentPeriod.mode === 'last-n' && (
              <div>
                <button type="button" className="link small" onClick={applyActivePeriodToAll}>
                  Aplicar «Últimos {currentPeriod.lastN ?? 5}» a todas las secciones
                </button>
              </div>
            )}

            <hr className="zf-rep-divider" />

            {/* Section-specific Filters */}
            {activeSection === 'weight' && (
              <label className="zf-rep-check">
                <input
                  type="checkbox"
                  checked={draft.sections.weight.onlyWithNotes}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      sections: {
                        ...prev.sections,
                        weight: {
                          ...prev.sections.weight,
                          onlyWithNotes: e.target.checked,
                        },
                      },
                    }))
                  }
                />
                <span>Solo pesajes con nota</span>
              </label>
            )}

            {(activeSection === 'workouts' ||
              activeSection === 'records' ||
              activeSection === 'progression') &&
              renderStrengthFilters(activeSection)}

            {activeSection === 'adherence' && (
              <div className="stack">
                <div className="zf-rep-grid-2">
                  <label>
                    <span>Meta semanal del informe (1–7 días)</span>
                    <input
                      type="number"
                      min={1}
                      max={7}
                      step={1}
                      value={draft.sections.adherence.weeklyGoal ?? ''}
                      placeholder={`Automática: ${profileFallbackGoal} días/sem`}
                      onChange={(e) => {
                        const raw = e.target.value.trim()
                        setDraft((prev) => ({
                          ...prev,
                          sections: {
                            ...prev.sections,
                            adherence: {
                              ...prev.sections.adherence,
                              weeklyGoal: raw === '' ? undefined : Number(raw),
                            },
                          },
                        }))
                      }}
                    />
                  </label>
                  <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                    <label className="zf-rep-check">
                      <input
                        type="checkbox"
                        checked={draft.sections.adherence.includeCardio}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            sections: {
                              ...prev.sections,
                              adherence: {
                                ...prev.sections.adherence,
                                includeCardio: e.target.checked,
                              },
                            },
                          }))
                        }
                      />
                      <span>Incluir sesiones de cardio</span>
                    </label>
                  </div>
                </div>
                <p className="muted small">
                  La adherencia cuenta sesiones y fechas ISO activas por día de la semana (lunes a domingo)
                  usando la meta del informe o del perfil (4 como reserva). Puede diferir de la racha de
                  fuerza de Inicio.
                </p>
              </div>
            )}
          </div>

          {/* Block 4: Custom Detail Granular Toggles */}
          {draft.detail === 'custom' && (
            <div className="zf-rep-block">
              <div>
                <div className="kicker">Detalle personalizado</div>
                <h3>Bloques incluidos en la salida</h3>
              </div>
              <div className="zf-rep-check-grid">
                {CUSTOM_DETAIL_TOGGLES.map((item) => (
                  <label key={item.key} className="zf-rep-check">
                    <input
                      type="checkbox"
                      checked={draft.customDetail[item.key]}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          customDetail: {
                            ...prev.customDetail,
                            [item.key]: e.target.checked,
                          },
                        }))
                      }
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* RIGHT COLUMN: DIAGNOSTICS & LIVE PREVIEW */}
        <aside className="panel zf-rep-preview-panel" aria-label="Diagnóstico y previsualización">
          <div className="zf-rep-kpis">
            <div className="zf-rep-kpi">
              <span className="kicker">Estado</span>
              <span className={`zf-rep-kpi-val ${statusClass}`}>{statusText}</span>
            </div>
            <div className="zf-rep-kpi">
              <span className="kicker">Secciones</span>
              <span className="zf-rep-kpi-val">{report.enabledSections.length}/5</span>
            </div>
            <div className="zf-rep-kpi">
              <span className="kicker">Tamaño</span>
              <span className="zf-rep-kpi-val">{formatBytes(report.byteSize)}</span>
            </div>
            <div className="zf-rep-kpi">
              <span className="kicker">Tokens est.</span>
              <span className="zf-rep-kpi-val">~{num(report.estimatedTokens, 0)}</span>
            </div>
          </div>

          <div className="zf-rep-block">
            <div className="between wrap">
              <div>
                <div className="kicker">Previsualización</div>
                <h3>{report.filename}</h3>
              </div>
              <span className="small muted">
                {num(report.charCount, 0)} car. · {num(report.lineCount, 0)} líneas
              </span>
            </div>

            {!report.valid && (
              <div className="zf-rep-notice is-err" role="alert">
                <AlertCircle size={19} aria-hidden="true" />
                <div>
                  <strong>Corrige estos errores antes de copiar o descargar:</strong>
                  <ul>
                    {report.errors.map((err, i) => (
                      <li key={i}>{err.message}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {report.valid && report.emptySections.length > 0 && (
              <div className="zf-rep-notice is-warn" role="status">
                <AlertTriangle size={19} aria-hidden="true" />
                <div>
                  <strong>
                    {report.emptySections.length === report.enabledSections.length
                      ? 'Todas las secciones seleccionadas están vacías.'
                      : 'Hay secciones sin datos en este periodo o filtro:'}
                  </strong>{' '}
                  {report.emptySections.map((id) => REPORT_SECTION_LABELS[id]).join(', ')}.
                </div>
              </div>
            )}

            {report.valid && report.truncated && (
              <div className="zf-rep-notice">
                <Info size={19} aria-hidden="true" />
                <div>
                  Previsualización acortada a <strong>{num(PREVIEW_CHAR_LIMIT, 0)} caracteres</strong> de{' '}
                  {num(report.charCount, 0)} totales. Al copiar o descargar se conserva el informe completo.
                </div>
              </div>
            )}

            {report.valid ? (
              <pre className="zf-rep-pre" tabIndex={0} aria-label="Vista previa del informe">
                {report.preview}
              </pre>
            ) : (
              <Empty title="Informe pendiente de corrección">
                <p className="muted small">
                  Ajusta las opciones marcadas en rojo para previsualizar, copiar o descargar el informe.
                </p>
              </Empty>
            )}

            <div className="row wrap">
              <button
                type="button"
                className="btn primary"
                disabled={!report.valid}
                onClick={() => void handleCopyReport()}
              >
                <Copy size={19} aria-hidden="true" />
                Copiar completo
              </button>
              <button
                type="button"
                className="btn dark"
                disabled={!report.valid}
                onClick={handleDownloadReport}
              >
                <Download size={19} aria-hidden="true" />
                Descargar {draft.format === 'json' ? 'JSON' : 'Markdown'}
              </button>
            </div>

            <p className="muted small row">
              <Check size={19} aria-hidden="true" style={{ flexShrink: 0 }} />
              <span>
                Generar o copiar un informe para ChatGPT no lo envía automáticamente a ningún servicio
                externo.
              </span>
            </p>
          </div>
        </aside>
      </div>

      {/* ==================== MODALS (UNMOUNTED ON NAVIGATION) ==================== */}
      {modal?.kind === 'save-as' && (
        <Modal title="Guardar plantilla nueva" onClose={closeModals}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              handleConfirmSaveAs()
            }}
          >
            <label>
              <span>Nombre de la plantilla</span>
              <input
                type="text"
                maxLength={60}
                value={nameInput}
                autoFocus
                onChange={(e) => {
                  setNameInput(e.target.value)
                  setNameError(null)
                }}
              />
            </label>
            {nameError && <p className="error small">{nameError}</p>}
            <p className="muted small">
              Se guarda localmente en este dispositivo y se restablece al borrar la caché local.
            </p>
            <div className="row end">
              <button type="button" className="btn" onClick={closeModals}>
                Cancelar
              </button>
              <button type="submit" className="btn primary">
                Guardar plantilla
              </button>
            </div>
          </form>
        </Modal>
      )}

      {modal?.kind === 'rename' && (
        <Modal title="Renombrar plantilla propia" onClose={closeModals}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              handleConfirmRename()
            }}
          >
            <label>
              <span>Nuevo nombre</span>
              <input
                type="text"
                maxLength={60}
                value={nameInput}
                autoFocus
                onChange={(e) => {
                  setNameInput(e.target.value)
                  setNameError(null)
                }}
              />
            </label>
            {nameError && <p className="error small">{nameError}</p>}
            <div className="row end">
              <button type="button" className="btn" onClick={closeModals}>
                Cancelar
              </button>
              <button type="submit" className="btn primary">
                Renombrar
              </button>
            </div>
          </form>
        </Modal>
      )}

      {modal?.kind === 'delete' && (
        <Confirm
          title="Eliminar plantilla"
          label="Eliminar"
          danger
          onClose={closeModals}
          onConfirm={handleConfirmDelete}
        >
          <p>
            ¿Eliminar la plantilla <strong>«{draft.name}»</strong>?{' '}
            {draft.builtIn
              ? 'Podrás recuperarla en cualquier momento con «Restaurar predefinidas».'
              : 'Esta acción elimina la configuración guardada localmente.'}
          </p>
        </Confirm>
      )}

      {modal?.kind === 'restore' && (
        <Confirm
          title="Restaurar plantillas predefinidas"
          label="Restaurar"
          onClose={closeModals}
          onConfirm={handleConfirmRestore}
        >
          <p>
            Se restaurarán las cinco plantillas base (Seguimiento semanal para ChatGPT, Solo peso, Últimos
            entrenamientos, Progresión de ejercicios y Backup completo) a sus ajustes originales. Tus
            plantillas propias se conservarán.
          </p>
        </Confirm>
      )}
    </div>
  )
}
