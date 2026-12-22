import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  BookOpen,
  Bookmark,
  Calendar,
  Clock,
  Copy,
  FileJson,
  Layers,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react'
import {
  days,
  estimate,
  fmt,
  norm,
  today,
  weekIndex,
  weekday,
  type Cycle,
  type Routine,
  type RoutineProps,
  type Template,
} from './model'
import { Confirm, Empty, Header, Modal } from './ui'
import { photo } from './photos'
import { RoutineEditor } from './plan-editor'
import { RoutinesJsonModal, SingleImport } from './plan-json'
import { useCloseOnHide } from './plan-hooks'
import {
  MAX_WEEKS,
  MIN_WEEKS,
  allExercises,
  applyImmediateCycleUpdate,
  applyPlanChange,
  cloneCycle,
  cloneRoutine,
  countRoutineUsesInPlan,
  countScheduledDays,
  createTemplate,
  cyclesEqual,
  discardPendingPlan,
  duplicateWeekInCycle,
  ensurePlan,
  previewPlanChange,
  removeRoutineFromPlanAndTemplates,
  resizeCycleWeeks,
  routineActualDuration,
  routineMuscles,
  routineSetCount,
} from './plan-logic'
import './plan-ui.css'

export { SingleImport }

export function Routines(props: RoutineProps & { creating?: boolean; consumed?: () => void }) {
  const { data, patch, go, start } = props
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Routine | 'new' | null>(null)
  useEffect(() => {
    if (props.creating) {
      setEditing((prev) => prev ?? 'new')
      props.consumed?.()
    }
  }, [props.creating])
  const [jsonOpen, setJsonOpen] = useState(false)
  const [deleting, setDeleting] = useState<Routine | null>(null)

  const closeModals = () => {
    setJsonOpen(false)
    setDeleting(null)
  }

  const pageRef = useCloseOnHide(closeModals)

  const navigate = (page: Parameters<typeof go>[0]) => {
    closeModals()
    go(page)
  }

  const safePlan = useMemo(() => ensurePlan(data.plan), [data.plan])
  const curWeekIdx = useMemo(() => weekIndex(safePlan), [safePlan])
  const curWeekDays = countScheduledDays(safePlan.weeks[curWeekIdx])
  const libCount = useMemo(() => allExercises(data.custom).length, [data.custom])

  const filtered = useMemo(() => {
    const q = norm(query)
    if (!q) return data.routines
    return data.routines.filter((r) => {
      if (norm(r.name).includes(q)) return true
      return r.moves.some((m) => norm(m.exercise.name).includes(q) || norm(m.exercise.muscle).includes(q))
    })
  }, [data.routines, query])

  if (editing) {
    return (
      <RoutineEditor
        data={data}
        patch={patch}
        go={navigate}
        toast={props.toast}
        initial={editing === 'new' ? undefined : editing}
        onDone={() => {
          setEditing(null)
          setQuery('')
          window.scrollTo(0, 0)
        }}
      />
    )
  }

  const handleDuplicate = (routine: Routine) => {
    const copy = cloneRoutine(routine)
    patch({ routines: [...data.routines, copy] }, `Rutina «${copy.name}» duplicada`)
  }

  const handleConfirmDelete = () => {
    if (!deleting) return
    const nextRoutines = data.routines.filter((r) => r.id !== deleting.id)
    const cleaned = removeRoutineFromPlanAndTemplates(deleting.id, data.plan, data.templates)
    patch(
      { routines: nextRoutines, plan: cleaned.plan, templates: cleaned.templates },
      `Rutina «${deleting.name}» eliminada`,
    )
    setDeleting(null)
  }

  const deletingPlanUses = deleting ? countRoutineUsesInPlan(deleting.id, safePlan) : 0

  return (
    <div className="pl-page" ref={pageRef}>
      <Header title="Mis rutinas" eyebrow="Entrenamiento">
        <button type="button" className="btn" onClick={() => setJsonOpen(true)}>
          <FileJson size={19} aria-hidden="true" />
          <span>JSON</span>
        </button>
        <button type="button" className="btn primary" onClick={() => setEditing('new')}>
          <Plus size={19} aria-hidden="true" />
          <span>Nueva rutina</span>
        </button>
      </Header>

      <nav className="pl-strip" aria-label="Accesos rápidos">
        <button type="button" className="pl-link-tile" onClick={() => navigate('plan')}>
          <div className="row" style={{ minWidth: 0 }}>
            <Calendar size={19} aria-hidden="true" />
            <div style={{ minWidth: 0 }}>
              <div className="pl-tile-title">Planificación semanal</div>
              <div className="pl-tile-sub">
                Semana {curWeekIdx + 1} de {safePlan.weeks.length} · {curWeekDays} día
                {curWeekDays === 1 ? '' : 's'} esta semana
                {safePlan.pending ? ' · Cambio pendiente' : ''}
              </div>
            </div>
          </div>
          <ArrowRight size={19} aria-hidden="true" />
        </button>

        <button type="button" className="pl-link-tile" onClick={() => navigate('library')}>
          <div className="row" style={{ minWidth: 0 }}>
            <BookOpen size={19} aria-hidden="true" />
            <div style={{ minWidth: 0 }}>
              <div className="pl-tile-title">Biblioteca</div>
              <div className="pl-tile-sub">{libCount} ejercicios · Guía visual</div>
            </div>
          </div>
          <ArrowRight size={19} aria-hidden="true" />
        </button>
      </nav>

      {data.routines.length > 0 && (
        <div className="pl-toolbar">
          <div className="pl-search">
            <Search size={19} className="pl-search-icon" aria-hidden="true" />
            <input
              type="search"
              value={query}
              placeholder="Buscar rutina, ejercicio o grupo muscular..."
              aria-label="Buscar rutinas"
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <span className="small muted">
            {filtered.length} de {data.routines.length} rutina{data.routines.length === 1 ? '' : 's'}
          </span>
        </div>
      )}

      {data.routines.length === 0 ? (
        <Empty title="Todavía no tienes rutinas">
          <p className="muted">
            Crea una plantilla reutilizable con tus ejercicios, objetivos y descansos, o impórtala en JSON.
          </p>
          <div className="row wrap mt">
            <button type="button" className="btn primary" onClick={() => setEditing('new')}>
              <Plus size={19} aria-hidden="true" />
              <span>Crear primera rutina</span>
            </button>
            <button type="button" className="btn" onClick={() => setJsonOpen(true)}>
              <FileJson size={19} aria-hidden="true" />
              <span>Importar JSON</span>
            </button>
          </div>
        </Empty>
      ) : filtered.length === 0 ? (
        <Empty title="Sin coincidencias">
          <p className="muted">Ninguna rutina coincide con «{query}».</p>
          <div className="mt">
            <button type="button" className="btn" onClick={() => setQuery('')}>
              Limpiar búsqueda
            </button>
          </div>
        </Empty>
      ) : (
        <div className="pl-routine-list" role="list">
          {filtered.map((routine) => {
            const sets = routineSetCount(routine)
            const est = estimate(routine)
            const actual = routineActualDuration(routine.id, data.workouts)
            const groups = routineMuscles(routine)
            const altCount = routine.moves.reduce((n, m) => n + (m.alternatives?.length || 0), 0)
            const previewMoves = routine.moves.slice(0, 4).map((m) => `${m.exercise.name} ×${m.sets.length}`)
            const extraMoves = routine.moves.length - previewMoves.length

            return (
              <article key={routine.id} className="pl-routine-row" role="listitem">
                <div className="pl-thumb-wrap">
                  <img className="pl-thumb" src={photo(routine.name)} alt="" loading="lazy" />
                </div>

                <div className="pl-routine-body">
                  <div className="row wrap" style={{ gap: 8 }}>
                    <h2 className="pl-routine-name">{routine.name}</h2>
                    {altCount > 0 && <span className="pl-badge">{altCount} alt.</span>}
                  </div>

                  <div className="pl-meta-line">
                    <span>
                      {routine.moves.length} ejercicio{routine.moves.length === 1 ? '' : 's'}
                    </span>
                    <span>
                      {sets} serie{sets === 1 ? '' : 's'}
                    </span>
                    <span className="pl-meta-item">
                      <Clock size={14} aria-hidden="true" />
                      <span>~{est} min</span>
                    </span>
                    {actual && (
                      <span>
                        Media real: {actual.avg} min ({actual.count})
                      </span>
                    )}
                    {groups.length > 0 && <span>{groups.join(' · ')}</span>}
                  </div>

                  <div className="pl-preview-moves">
                    {previewMoves.join(' · ')}
                    {extraMoves > 0 && <span className="muted"> · +{extraMoves} más</span>}
                  </div>
                </div>

                <div className="pl-routine-actions">
                  <button type="button" className="btn primary" onClick={() => start(routine)}>
                    <Play size={19} aria-hidden="true" />
                    <span>Iniciar</span>
                  </button>
                  <button
                    type="button"
                    className="pl-icon-btn"
                    aria-label={`Editar ${routine.name}`}
                    title="Editar rutina"
                    onClick={() => setEditing(routine)}
                  >
                    <Pencil size={19} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="pl-icon-btn"
                    aria-label={`Duplicar ${routine.name}`}
                    title="Duplicar rutina"
                    onClick={() => handleDuplicate(routine)}
                  >
                    <Copy size={19} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="pl-icon-btn pl-danger-icon"
                    aria-label={`Eliminar ${routine.name}`}
                    title="Eliminar rutina"
                    onClick={() => setDeleting(routine)}
                  >
                    <Trash2 size={19} aria-hidden="true" />
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {jsonOpen && (
        <RoutinesJsonModal
          data={data}
          patch={patch}
          go={navigate}
          toast={props.toast}
          onClose={() => setJsonOpen(false)}
        />
      )}

      {deleting && (
        <Confirm
          title="Eliminar rutina"
          label="Eliminar"
          danger
          onClose={() => setDeleting(null)}
          onConfirm={handleConfirmDelete}
        >
          <p>
            ¿Seguro que quieres eliminar <strong>{deleting.name}</strong>? Las sesiones ya registradas en el
            historial no se ven afectadas.
          </p>
          {deletingPlanUses > 0 && (
            <p className="pl-warning mt">
              Esta rutina está asignada a {deletingPlanUses} día{deletingPlanUses === 1 ? '' : 's'} del plan
              semanal, que pasarán a descanso.
            </p>
          )}
        </Confirm>
      )}
    </div>
  )
}

function summarizeWeekDays(weekDays: (string | null)[], routines: Routine[]): string {
  const map = new Map(routines.map((r) => [r.id, r.name]))
  const parts: string[] = []
  for (let i = 0; i < 7; i++) {
    const rid = weekDays[i]
    if (!rid) continue
    const shortDay = days[i].slice(0, 3)
    parts.push(`${shortDay}: ${map.get(rid) || 'Rutina'}`)
  }
  return parts.length ? parts.join(' · ') : 'Toda la semana de descanso'
}

export function Planner({ data, patch, go, start }: RoutineProps) {
  const safePlan = useMemo(() => ensurePlan(data.plan), [data.plan])
  const planKey = useMemo(
    () => JSON.stringify({ weeks: safePlan.weeks, start: safePlan.start, manual: safePlan.manual }),
    [safePlan],
  )

  const [draft, setDraft] = useState<Cycle>(() => cloneCycle(safePlan))
  const [showPendingDetails, setShowPendingDetails] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [saveTplOpen, setSaveTplOpen] = useState(false)
  const [tplName, setTplName] = useState('')
  const [tplError, setTplError] = useState<string | null>(null)
  const [confirmDiscardPending, setConfirmDiscardPending] = useState(false)
  const [activatingTpl, setActivatingTpl] = useState<Template | null>(null)
  const [deletingTpl, setDeletingTpl] = useState<Template | null>(null)

  useEffect(() => {
    setDraft(cloneCycle(safePlan))
  }, [planKey])

  const closeModals = () => {
    setSaveTplOpen(false)
    setConfirmDiscardPending(false)
    setActivatingTpl(null)
    setDeletingTpl(null)
  }

  const pageRef = useCloseOnHide(closeModals)

  const navigate = (page: Parameters<typeof go>[0]) => {
    closeModals()
    go(page)
  }

  const activeWeekIdx = useMemo(() => weekIndex(safePlan), [safePlan])
  const draftWeekIdx = useMemo(() => weekIndex(draft), [draft])
  const activeDaysCount = countScheduledDays(safePlan.weeks[activeWeekIdx])
  const todayIdx = weekday(today())
  const todayRoutineId = safePlan.weeks[activeWeekIdx]?.days[todayIdx] ?? null
  const todayRoutine = useMemo(
    () => (todayRoutineId ? data.routines.find((r) => r.id === todayRoutineId) || null : null),
    [data.routines, todayRoutineId],
  )

  const dirty = useMemo(() => !cyclesEqual(safePlan, draft), [draft, safePlan])
  const changePreview = useMemo(() => previewPlanChange(safePlan, draft), [draft, safePlan])

  const routineIds = useMemo(() => new Set(data.routines.map((r) => r.id)), [data.routines])

  const handleDayChange = (wIdx: number, dIdx: number, val: string) => {
    setDraft((prev) => ({
      ...prev,
      weeks: prev.weeks.map((w, i) => {
        if (i !== wIdx) return w
        const nextDays = [...w.days]
        nextDays[dIdx] = val || null
        return { ...w, days: nextDays }
      }),
    }))
  }

  const handleToggleDeload = (wIdx: number) => {
    setDraft((prev) => ({
      ...prev,
      weeks: prev.weeks.map((w, i) => (i === wIdx ? { ...w, deload: !w.deload } : w)),
    }))
  }

  const handleResizeWeeks = (count: number) => {
    setDraft((prev) => resizeCycleWeeks(prev, count))
  }

  const handleDuplicateWeek = (wIdx: number) => {
    setDraft((prev) => duplicateWeekInCycle(prev, wIdx))
  }

  const handleApplyPlan = () => {
    const res = applyPlanChange(safePlan, draft, data.planHistory, today())
    patch({ plan: res.plan, planHistory: res.planHistory }, res.message)
    if (res.pending) setDraft(cloneCycle(res.plan))
  }

  const handleSetRotationMode = (manualIndex: number | undefined) => {
    const nextCycle: Cycle = {
      weeks: safePlan.weeks,
      start: safePlan.start,
      ...(manualIndex !== undefined ? { manual: manualIndex } : {}),
    }
    const { plan, planHistory } = applyImmediateCycleUpdate(safePlan, nextCycle, data.planHistory, today())
    patch(
      { plan, planHistory },
      manualIndex !== undefined
        ? `Semana fijada manualmente en Semana ${manualIndex + 1}`
        : 'Rotación automática activada',
    )
  }

  const handleResetAutoFromToday = () => {
    const nextCycle: Cycle = {
      weeks: safePlan.weeks,
      start: today(),
    }
    const { plan, planHistory } = applyImmediateCycleUpdate(safePlan, nextCycle, data.planHistory, today())
    patch({ plan, planHistory }, 'Ciclo automático reiniciado desde hoy')
  }

  const handleConfirmDiscardPending = () => {
    const nextPlan = discardPendingPlan(safePlan)
    patch({ plan: nextPlan }, 'Cambio pendiente descartado')
    setConfirmDiscardPending(false)
    setShowPendingDetails(false)
  }

  const handleSaveTemplate = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = tplName.trim()
    if (!trimmed) {
      setTplError('Indica un nombre para la plantilla.')
      return
    }
    if (trimmed.length > 60) {
      setTplError('Máximo 60 caracteres.')
      return
    }
    const tpl = createTemplate(trimmed, draft)
    patch({ templates: [...data.templates, tpl] }, `Plantilla «${tpl.name}» guardada`)
    setTplName('')
    setTplError(null)
    setSaveTplOpen(false)
  }

  const templateAsCycle = (tpl: Template): Cycle => ({
    weeks: cloneCycle(tpl.cycle).weeks,
    start: today(),
  })

  const activatingPreview = useMemo(
    () => (activatingTpl ? previewPlanChange(safePlan, templateAsCycle(activatingTpl), today()) : null),
    [activatingTpl, safePlan],
  )

  const handleConfirmActivateTemplate = () => {
    if (!activatingTpl) return
    const nextCycle = templateAsCycle(activatingTpl)
    const res = applyPlanChange(safePlan, nextCycle, data.planHistory, today())
    patch(
      { plan: res.plan, planHistory: res.planHistory },
      res.pending
        ? `Plantilla «${activatingTpl.name}» programada para el lunes ${res.plan.pending?.from}`
        : `Plantilla «${activatingTpl.name}» activada esta semana`,
    )
    setActivatingTpl(null)
  }

  const handleConfirmDeleteTemplate = () => {
    if (!deletingTpl) return
    const next = data.templates.filter((t) => t.id !== deletingTpl.id)
    patch({ templates: next }, `Plantilla «${deletingTpl.name}» eliminada`)
    setDeletingTpl(null)
  }

  const historyList = data.planHistory || []

  return (
    <div className="pl-page" ref={pageRef}>
      <Header title="Planificación" eyebrow="Ciclo semanal" back={() => navigate('routines')}>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setTplName('')
            setTplError(null)
            setSaveTplOpen(true)
          }}
        >
          <Bookmark size={19} aria-hidden="true" />
          <span>Guardar plantilla</span>
        </button>
        {todayRoutine && (
          <button type="button" className="btn primary" onClick={() => start(todayRoutine)}>
            <Play size={19} aria-hidden="true" />
            <span>Iniciar hoy</span>
          </button>
        )}
      </Header>

      <section className="pl-status-bar" aria-label="Estado actual del ciclo">
        <div className="pl-stat-cell">
          <span className="kicker">Semana en curso</span>
          <div className="row wrap" style={{ gap: 8 }}>
            <span className="pl-stat-value">
              Semana {activeWeekIdx + 1} de {safePlan.weeks.length}
            </span>
            {safePlan.weeks[activeWeekIdx]?.deload && (
              <span className="pl-badge pl-badge-accent">Descarga</span>
            )}
          </div>
          <span className="small muted">
            {safePlan.manual !== undefined ? 'Fijada manualmente' : `Rotación desde ${fmt(safePlan.start)}`}
          </span>
        </div>

        <div className="pl-stat-cell">
          <span className="kicker">Esta semana</span>
          <span className="pl-stat-value">
            {activeDaysCount} día{activeDaysCount === 1 ? '' : 's'}
          </span>
          <span className="small muted">
            Hoy ({days[todayIdx]}): {todayRoutine ? todayRoutine.name : 'Descanso'}
          </span>
        </div>

        <div className="pl-stat-cell">
          <span className="kicker">Control de rotación</span>
          <div className="row wrap" style={{ gap: 8, marginTop: 4 }}>
            <select
              aria-label="Modo de rotación semanal"
              value={safePlan.manual === undefined ? 'auto' : String(safePlan.manual)}
              style={{ height: 40, flex: '1 1 130px' }}
              onChange={(e) => {
                const v = e.target.value
                handleSetRotationMode(v === 'auto' ? undefined : Number(v))
              }}
            >
              <option value="auto">Automático</option>
              {safePlan.weeks.map((_, idx) => (
                <option key={idx} value={String(idx)}>
                  Fijar Semana {idx + 1}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn"
              style={{ height: 40 }}
              title="Reiniciar rotación automática desde hoy"
              onClick={handleResetAutoFromToday}
            >
              <RotateCcw size={17} aria-hidden="true" />
              <span>Desde hoy</span>
            </button>
          </div>
        </div>
      </section>

      {safePlan.pending && (
        <div className="pl-callout" role="status">
          <div className="stack" style={{ gap: 4, flex: '1 1 260px' }}>
            <div className="row wrap" style={{ gap: 8 }}>
              <span className="pl-badge pl-badge-accent">Cambio pendiente</span>
              <strong>
                Vigente desde el lunes {fmt(safePlan.pending.from, { day: 'numeric', month: 'short' })} (
                {safePlan.pending.from})
              </strong>
            </div>
            <p className="small muted">
              {safePlan.pending.cycle.weeks.length} semana
              {safePlan.pending.cycle.weeks.length === 1 ? '' : 's'} ·{' '}
              {countScheduledDays(safePlan.pending.cycle.weeks[0])} día
              {countScheduledDays(safePlan.pending.cycle.weeks[0]) === 1 ? '' : 's'} en semana 1. Esta semana
              sigue activo tu plan actual.
            </p>
            {showPendingDetails && (
              <div className="stack" style={{ gap: 6, marginTop: 6 }}>
                {safePlan.pending.cycle.weeks.map((w, i) => (
                  <div key={i} className="small">
                    <strong>
                      Semana {i + 1}
                      {w.deload ? ' (Descarga)' : ''}:
                    </strong>{' '}
                    {summarizeWeekDays(w.days, data.routines)}
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="row wrap">
            <button type="button" className="btn" onClick={() => setShowPendingDetails((v) => !v)}>
              {showPendingDetails ? 'Ocultar detalle' : 'Ver detalle'}
            </button>
            <button type="button" className="btn danger" onClick={() => setConfirmDiscardPending(true)}>
              Descartar pendiente
            </button>
          </div>
        </div>
      )}

      {data.routines.length === 0 && (
        <div className="pl-callout">
          <div>
            <strong>Aún no hay rutinas disponibles</strong>
            <p className="small muted">Crea al menos una rutina para asignarla a los días de la semana.</p>
          </div>
          <button type="button" className="btn primary" onClick={() => navigate('routines')}>
            Ir a rutinas
          </button>
        </div>
      )}

      <div className="pl-plan-controls">
        <div className="row wrap" style={{ gap: 16 }}>
          <div>
            <div className="kicker" style={{ marginBottom: 6 }}>
              Duración del ciclo (1–12 semanas)
            </div>
            <div className="pl-stepper">
              <button
                type="button"
                aria-label="Reducir semanas"
                disabled={draft.weeks.length <= MIN_WEEKS}
                onClick={() => handleResizeWeeks(draft.weeks.length - 1)}
              >
                −
              </button>
              <span>
                {draft.weeks.length} semana{draft.weeks.length === 1 ? '' : 's'}
              </span>
              <button
                type="button"
                aria-label="Añadir semana"
                disabled={draft.weeks.length >= MAX_WEEKS}
                onClick={() => handleResizeWeeks(draft.weeks.length + 1)}
              >
                +
              </button>
            </div>
          </div>

          <label style={{ minWidth: 180 }}>
            <span className="kicker">Inicio del ciclo</span>
            <input
              type="date"
              value={draft.start}
              onChange={(e) => {
                if (e.target.value) setDraft((prev) => ({ ...prev, start: e.target.value }))
              }}
            />
          </label>
        </div>

        {dirty && (
          <div className="row wrap">
            <button type="button" className="btn" onClick={() => setDraft(cloneCycle(safePlan))}>
              Descartar borrador
            </button>
            <button type="button" className="btn primary" onClick={handleApplyPlan}>
              Aplicar plan
            </button>
          </div>
        )}
      </div>

      {dirty && (
        <div
          className={changePreview.immediate ? 'pl-callout pl-callout-ok' : 'pl-callout'}
          aria-live="polite"
        >
          <div>
            <strong>
              {changePreview.immediate
                ? 'Efecto inmediato esta semana'
                : 'Quedará pendiente para el próximo lunes'}
            </strong>
            <p className="small muted">{changePreview.reason}</p>
          </div>
          <button type="button" className="btn primary" onClick={handleApplyPlan}>
            Aplicar cambios
          </button>
        </div>
      )}

      <div className="pl-weeks">
        {draft.weeks.map((week, wIdx) => {
          const isCurrent = wIdx === draftWeekIdx
          const scheduled = countScheduledDays(week)
          return (
            <section
              key={wIdx}
              className={isCurrent ? 'pl-week pl-week-active' : 'pl-week'}
              aria-label={`Semana ${wIdx + 1}`}
            >
              <div className="between wrap">
                <div className="row wrap" style={{ gap: 8 }}>
                  <h3>Semana {wIdx + 1}</h3>
                  {isCurrent && <span className="pl-badge pl-badge-dark">Actual</span>}
                  {week.deload && <span className="pl-badge pl-badge-accent">Descarga</span>}
                  <span className="small muted">
                    {scheduled} día{scheduled === 1 ? '' : 's'} programado{scheduled === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="row wrap" style={{ gap: 12 }}>
                  <label className="pl-check-row">
                    <input type="checkbox" checked={week.deload} onChange={() => handleToggleDeload(wIdx)} />
                    <span>Semana de descarga</span>
                  </label>

                  {draft.weeks.length < MAX_WEEKS && (
                    <button type="button" className="link small" onClick={() => handleDuplicateWeek(wIdx)}>
                      Duplicar semana
                    </button>
                  )}
                </div>
              </div>

              {week.deload && (
                <p className="pl-inline-note">
                  Marca informativa del periodo de descarga; no reduce automáticamente los pesos registrados.
                </p>
              )}

              <div className="pl-days-grid">
                {days.map((dayName, dIdx) => {
                  const val = week.days[dIdx] || ''
                  const missing = Boolean(val && !routineIds.has(val))
                  return (
                    <label key={dayName} className="pl-day-cell">
                      <span className="pl-day-label">{dayName}</span>
                      <select
                        aria-label={`Semana ${wIdx + 1}, ${dayName}`}
                        value={val}
                        onChange={(e) => handleDayChange(wIdx, dIdx, e.target.value)}
                      >
                        <option value="">Descanso</option>
                        {missing && <option value={val}>Rutina eliminada</option>}
                        {data.routines.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>

      <section className="panel mt" aria-label="Plantillas guardadas">
        <div className="between wrap">
          <div>
            <div className="kicker">Reutilizar ciclos</div>
            <h2>Plantillas semanales ({data.templates.length})</h2>
          </div>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setTplName('')
              setTplError(null)
              setSaveTplOpen(true)
            }}
          >
            <Bookmark size={19} aria-hidden="true" />
            <span>Guardar actual como plantilla</span>
          </button>
        </div>

        {data.templates.length === 0 ? (
          <p className="small muted mt">
            No tienes plantillas guardadas. Guarda una planificación con nombre para alternar bloques
            rápidamente.
          </p>
        ) : (
          <div className="pl-template-list" role="list">
            {data.templates.map((tpl) => {
              const deloads = tpl.cycle.weeks.filter((w) => w.deload).length
              return (
                <div key={tpl.id} className="pl-template-row" role="listitem">
                  <div className="pl-lib-main">
                    <div className="row wrap" style={{ gap: 8 }}>
                      <span className="pl-lib-name">{tpl.name}</span>
                      <span className="pl-badge">{tpl.cycle.weeks.length} sem.</span>
                      {deloads > 0 && <span className="pl-badge pl-badge-accent">{deloads} descarga</span>}
                    </div>
                    <span className="small muted">
                      Sem. 1: {summarizeWeekDays(tpl.cycle.weeks[0]?.days || [], data.routines)}
                    </span>
                  </div>
                  <div className="row wrap">
                    <button type="button" className="btn" onClick={() => setActivatingTpl(tpl)}>
                      Activar
                    </button>
                    <button
                      type="button"
                      className="pl-icon-btn pl-danger-icon"
                      aria-label={`Eliminar plantilla ${tpl.name}`}
                      onClick={() => setDeletingTpl(tpl)}
                    >
                      <Trash2 size={19} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {historyList.length > 0 && (
        <section className="mt" aria-label="Historial de versiones del plan">
          <button
            type="button"
            className="link small"
            aria-expanded={showHistory}
            onClick={() => setShowHistory((v) => !v)}
          >
            <Layers size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} aria-hidden="true" />
            {showHistory ? 'Ocultar' : 'Ver'} historial de versiones ({historyList.length})
          </button>
          {showHistory && (
            <div className="pl-history-list">
              {[...historyList].reverse().map((h, i) => (
                <div key={`${h.from}-${i}`} className="pl-history-item">
                  <strong>Vigencia desde {h.from}</strong>
                  <span className="muted">
                    {h.cycle.weeks.length} semana{h.cycle.weeks.length === 1 ? '' : 's'} ·{' '}
                    {countScheduledDays(h.cycle.weeks[0])} día
                    {countScheduledDays(h.cycle.weeks[0]) === 1 ? '' : 's'} en sem. 1
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {saveTplOpen && (
        <Modal title="Guardar plantilla semanal" onClose={() => setSaveTplOpen(false)}>
          <form className="stack" onSubmit={handleSaveTemplate} noValidate>
            <p className="pl-inline-note">
              Se guardarán las {draft.weeks.length} semana{draft.weeks.length === 1 ? '' : 's'} configuradas
              actualmente en el editor.
            </p>
            <label>
              <span>Nombre de la plantilla</span>
              <input
                type="text"
                value={tplName}
                maxLength={60}
                autoFocus
                placeholder="Ej. Bloque hipertrofia 4 semanas"
                onChange={(e) => {
                  setTplName(e.target.value)
                  if (tplError) setTplError(null)
                }}
              />
            </label>
            {tplError && (
              <p className="error" role="alert">
                {tplError}
              </p>
            )}
            <div className="row end">
              <button type="button" className="btn" onClick={() => setSaveTplOpen(false)}>
                Cancelar
              </button>
              <button type="submit" className="btn primary">
                Guardar plantilla
              </button>
            </div>
          </form>
        </Modal>
      )}

      {confirmDiscardPending && (
        <Confirm
          title="Descartar cambio pendiente"
          label="Descartar"
          danger
          onClose={() => setConfirmDiscardPending(false)}
          onConfirm={handleConfirmDiscardPending}
        >
          <p>
            Se cancelará la programación pendiente para el lunes {safePlan.pending?.from} y seguirá vigente tu
            plan actual.
          </p>
        </Confirm>
      )}

      {activatingTpl && activatingPreview && (
        <Confirm
          title="Activar plantilla semanal"
          label="Activar plantilla"
          onClose={() => setActivatingTpl(null)}
          onConfirm={handleConfirmActivateTemplate}
        >
          <p>
            ¿Quieres activar <strong>{activatingTpl.name}</strong> ({activatingTpl.cycle.weeks.length} semana
            {activatingTpl.cycle.weeks.length === 1 ? '' : 's'})?
          </p>
          <p className="small muted mt">{activatingPreview.reason}</p>
        </Confirm>
      )}

      {deletingTpl && (
        <Confirm
          title="Eliminar plantilla guardada"
          label="Eliminar"
          danger
          onClose={() => setDeletingTpl(null)}
          onConfirm={handleConfirmDeleteTemplate}
        >
          <p>
            ¿Seguro que quieres eliminar la plantilla <strong>{deletingTpl.name}</strong>? Esta acción no
            elimina rutinas ni entrenamientos registrados.
          </p>
        </Confirm>
      )}
    </div>
  )
}
