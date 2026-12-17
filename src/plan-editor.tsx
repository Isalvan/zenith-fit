import { GuideTrigger } from './ExerciseGuide'
import { useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, Clock, Plus, RefreshCw, SlidersHorizontal, Trash2, X } from 'lucide-react'
import {
  estimate,
  same,
  uid,
  type Exercise,
  type Kind,
  type Move,
  type Props,
  type Rest,
  type Routine,
} from './model'
import { Confirm, Empty, Header } from './ui'
import { Picker } from './library'
import { useCloseOnHide } from './plan-hooks'
import {
  KIND_LABELS,
  MAX_ALTERNATIVES,
  REST_DEFAULTS,
  REST_KEYS,
  REST_LABELS,
  REST_MAX,
  REST_MIN,
  cleanRest,
  createDefaultMove,
  createDefaultSet,
  fromDisplayEffort,
  getSetTarget,
  routineActualDuration,
  sanitizeRoutineForSave,
  toDisplayEffort,
  validateRoutineDraft,
} from './plan-logic'

type PickerMode =
  { kind: 'add' } | { kind: 'replace'; moveIndex: number } | { kind: 'alt'; moveIndex: number }

interface RoutineEditorProps extends Props {
  initial?: Routine
  onDone: () => void
}

function parseNumInput(raw: string): number | undefined {
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  const n = Number(trimmed.replace(',', '.'))
  return Number.isFinite(n) ? n : undefined
}

function cloneInitialMoves(r?: Routine): Move[] {
  if (!r) return []
  return r.moves.map((m) => ({
    exercise: m.exercise,
    sets: m.sets.map((s) => {
      const t = getSetTarget(s)
      return { id: s.id || uid(), type: s.type, target: { ...t } }
    }),
    alternatives: m.alternatives ? [...m.alternatives] : [],
    ...(m.restSeconds !== undefined ? { restSeconds: m.restSeconds } : {}),
    ...(m.rest ? { rest: { ...m.rest } } : {}),
  }))
}

export function RoutineEditor({ data, patch, go, toast, initial, onDone }: RoutineEditorProps) {
  const scale = data.profile.scale || 'RPE'
  const [name, setName] = useState(initial?.name ?? '')
  const [moves, setMoves] = useState<Move[]>(() => cloneInitialMoves(initial))
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [picker, setPicker] = useState<PickerMode | null>(null)
  const [openRest, setOpenRest] = useState<Record<number, boolean>>({})
  const [confirmLeave, setConfirmLeave] = useState(false)
  const editorRef = useCloseOnHide(() => {
    setPicker(null)
    setConfirmLeave(false)
  })

  const draftRoutine = useMemo<Routine>(
    () => ({ id: initial?.id || 'draft', name: name || 'Borrador', moves }),
    [initial?.id, moves, name],
  )
  const estMin = useMemo(() => estimate(draftRoutine), [draftRoutine])
  const totalSets = useMemo(() => moves.reduce((n, m) => n + m.sets.length, 0), [moves])
  const actualDur = useMemo(
    () => (initial ? routineActualDuration(initial.id, data.workouts) : null),
    [data.workouts, initial],
  )

  const updateMoves = (updater: (prev: Move[]) => Move[]) => {
    setMoves((prev) => updater(prev))
    setDirty(true)
    if (error) setError(null)
  }

  const handlePick = (ex: Exercise) => {
    if (!picker) return
    if (picker.kind === 'add') {
      updateMoves((prev) => [...prev, createDefaultMove(ex)])
    } else if (picker.kind === 'replace') {
      const idx = picker.moveIndex
      updateMoves((prev) =>
        prev.map((m, i) => {
          if (i !== idx) return m
          const filteredAlts = (m.alternatives || []).filter((a) => !same(a, ex))
          return { ...m, exercise: ex, alternatives: filteredAlts }
        }),
      )
    } else if (picker.kind === 'alt') {
      const idx = picker.moveIndex
      updateMoves((prev) =>
        prev.map((m, i) => {
          if (i !== idx) return m
          const cur = m.alternatives || []
          if (same(m.exercise, ex) || cur.some((a) => same(a, ex)) || cur.length >= MAX_ALTERNATIVES) return m
          return { ...m, alternatives: [...cur, ex] }
        }),
      )
    }
    setPicker(null)
  }

  const pickerExclude = useMemo(() => {
    if (!picker) return []
    if (picker.kind === 'add') return moves.map((m) => m.exercise.id)
    const target = moves[picker.moveIndex]
    if (!target) return []
    if (picker.kind === 'replace')
      return [target.exercise.id, ...(target.alternatives || []).map((a) => a.id)]
    return [target.exercise.id, ...(target.alternatives || []).map((a) => a.id)]
  }, [moves, picker])

  const moveOrder = (index: number, delta: -1 | 1) => {
    const next = index + delta
    if (next < 0 || next >= moves.length) return
    updateMoves((prev) => {
      const copy = [...prev]
      const [item] = copy.splice(index, 1)
      copy.splice(next, 0, item)
      return copy
    })
    setOpenRest((prev) => {
      const a = prev[index]
      const b = prev[next]
      return { ...prev, [index]: Boolean(b), [next]: Boolean(a) }
    })
  }

  const removeMove = (index: number) => {
    updateMoves((prev) => prev.filter((_, i) => i !== index))
  }

  const removeAlt = (moveIdx: number, altId: string) => {
    updateMoves((prev) =>
      prev.map((m, i) =>
        i !== moveIdx ? m : { ...m, alternatives: (m.alternatives || []).filter((a) => a.id !== altId) },
      ),
    )
  }

  const addSet = (moveIdx: number) => {
    updateMoves((prev) =>
      prev.map((m, i) => {
        if (i !== moveIdx) return m
        const last = m.sets[m.sets.length - 1]
        return { ...m, sets: [...m.sets, createDefaultSet(last?.type || 'R', last)] }
      }),
    )
  }

  const removeSet = (moveIdx: number, setIdx: number) => {
    updateMoves((prev) =>
      prev.map((m, i) => {
        if (i !== moveIdx || m.sets.length <= 1) return m
        return { ...m, sets: m.sets.filter((_, j) => j !== setIdx) }
      }),
    )
  }

  const updateSetType = (moveIdx: number, setIdx: number, type: Kind) => {
    updateMoves((prev) =>
      prev.map((m, i) =>
        i !== moveIdx
          ? m
          : {
              ...m,
              sets: m.sets.map((s, j) => (j === setIdx ? { ...s, type } : s)),
            },
      ),
    )
  }

  const updateSetTarget = (moveIdx: number, setIdx: number, field: 'kg' | 'reps' | 'effort', raw: string) => {
    const parsed = parseNumInput(raw)
    updateMoves((prev) =>
      prev.map((m, i) =>
        i !== moveIdx
          ? m
          : {
              ...m,
              sets: m.sets.map((s, j) => {
                if (j !== setIdx) return s
                const t = getSetTarget(s)
                if (field === 'kg') return { ...s, target: { ...t, kg: parsed } }
                if (field === 'reps') return { ...s, target: { ...t, reps: parsed } }
                return { ...s, target: { ...t, rpe: fromDisplayEffort(parsed, scale) } }
              }),
            },
      ),
    )
  }

  const updateMoveRestSeconds = (moveIdx: number, raw: string) => {
    const trimmed = raw.trim()
    const n = trimmed ? Number(trimmed) : undefined
    updateMoves((prev) =>
      prev.map((m, i) => {
        if (i !== moveIdx) return m
        const next = { ...m }
        if (n === undefined || !Number.isFinite(n)) delete next.restSeconds
        else next.restSeconds = n
        return next
      }),
    )
  }

  const updateMoveRestKind = (moveIdx: number, key: Kind | 'D', raw: string) => {
    const trimmed = raw.trim()
    const n = trimmed ? Number(trimmed) : undefined
    updateMoves((prev) =>
      prev.map((m, i) => {
        if (i !== moveIdx) return m
        const nextRest: Rest = { ...(m.rest || {}) }
        if (n === undefined || !Number.isFinite(n)) delete nextRest[key]
        else nextRest[key] = n
        const cleaned = cleanRest(nextRest)
        const next = { ...m }
        if (cleaned) next.rest = cleaned
        else delete next.rest
        return next
      }),
    )
  }

  const handleSave = () => {
    const err = validateRoutineDraft(name, moves)
    if (err) {
      setError(err)
      return
    }
    const saved = sanitizeRoutineForSave(initial?.id, name, moves, initial?.created)
    const exists = data.routines.some((r) => r.id === saved.id)
    const nextRoutines = exists
      ? data.routines.map((r) => (r.id === saved.id ? saved : r))
      : [...data.routines, saved]
    patch({ routines: nextRoutines }, exists ? 'Rutina actualizada' : 'Rutina creada')
    setDirty(false)
    onDone()
  }

  const requestClose = () => {
    if (dirty) setConfirmLeave(true)
    else onDone()
  }

  return (
    <div className="pl-page pl-editor" ref={editorRef}>
      <Header
        title={initial ? 'Editar rutina' : 'Nueva rutina'}
        eyebrow="Plantilla reutilizable"
        back={requestClose}
      >
        <button type="button" className="btn pl-top-cancel" onClick={requestClose}>
          Cancelar
        </button>
        <button
          type="button"
          className="btn primary pl-top-save"
          onClick={handleSave}
          disabled={!moves.length}
          aria-label="Guardar rutina"
        >
          <span>
            Guardar<span className="pl-top-long"> rutina</span>
          </span>
        </button>
      </Header>

      <div className="pl-editor-head">
        <label>
          <span>Nombre de la rutina</span>
          <input
            type="text"
            value={name}
            maxLength={80}
            placeholder="Ej. Empuje A · Tren superior"
            onChange={(e) => {
              setName(e.target.value)
              setDirty(true)
              if (error) setError(null)
            }}
          />
        </label>

        <div className="pl-editor-stats" aria-live="polite">
          <span>
            <strong>{moves.length}</strong> ejercicio{moves.length === 1 ? '' : 's'}
          </span>
          <span>
            <strong>{totalSets}</strong> serie{totalSets === 1 ? '' : 's'}
          </span>
          <span className="pl-meta-item">
            <Clock size={16} aria-hidden="true" />
            <strong>~{estMin} min</strong>
          </span>
          {actualDur && (
            <span>
              Media real: <strong>{actualDur.avg} min</strong> ({actualDur.count})
            </span>
          )}
        </div>
      </div>

      {error && (
        <p className="error mt" role="alert">
          {error}
        </p>
      )}

      {moves.length === 0 ? (
        <div className="mt">
          <Empty title="Sin ejercicios en la rutina">
            <p className="muted">
              Añade ejercicios de la biblioteca para configurar series, objetivos y descansos.
            </p>
            <div className="mt">
              <button type="button" className="btn primary" onClick={() => setPicker({ kind: 'add' })}>
                <Plus size={19} aria-hidden="true" />
                <span>Añadir primer ejercicio</span>
              </button>
            </div>
          </Empty>
        </div>
      ) : (
        <div className="pl-moves">
          {moves.map((move, moveIdx) => {
            const alts = move.alternatives || []
            const restExpanded = Boolean(openRest[moveIdx])
            const hasCustomRest =
              move.restSeconds !== undefined || Boolean(move.rest && Object.keys(move.rest).length)

            return (
              <section
                key={`${move.exercise.id}-${moveIdx}`}
                className="pl-move"
                aria-label={move.exercise.name}
              >
                <div className="pl-move-top">
                  <div className="row" style={{ alignItems: 'flex-start', minWidth: 0 }}>
                    <GuideTrigger ex={move.exercise} />
                    <div style={{ minWidth: 0 }}>
                      <div className="pl-move-title">{move.exercise.name}</div>
                      <div className="small muted">
                        {move.exercise.muscle} · {move.exercise.equipment}
                      </div>
                    </div>
                  </div>

                  <div className="pl-move-controls">
                    <button
                      type="button"
                      className="pl-icon-btn"
                      aria-label={`Subir ${move.exercise.name}`}
                      disabled={moveIdx === 0}
                      onClick={() => moveOrder(moveIdx, -1)}
                    >
                      <ChevronUp size={19} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="pl-icon-btn"
                      aria-label={`Bajar ${move.exercise.name}`}
                      disabled={moveIdx === moves.length - 1}
                      onClick={() => moveOrder(moveIdx, 1)}
                    >
                      <ChevronDown size={19} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="pl-icon-btn"
                      aria-label={`Cambiar ejercicio ${move.exercise.name}`}
                      title="Cambiar ejercicio principal"
                      onClick={() => setPicker({ kind: 'replace', moveIndex: moveIdx })}
                    >
                      <RefreshCw size={19} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="pl-icon-btn pl-danger-icon"
                      aria-label={`Quitar ${move.exercise.name}`}
                      onClick={() => removeMove(moveIdx)}
                    >
                      <Trash2 size={19} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="pl-sets-wrap">
                  <div className="pl-sets-head" aria-hidden="true">
                    <span>#</span>
                    <span>Tipo</span>
                    <span>Kg obj.</span>
                    <span>Reps obj.</span>
                    <span>{scale} obj.</span>
                    <span />
                  </div>

                  {move.sets.map((s, setIdx) => {
                    const t = getSetTarget(s)
                    const effortVal = toDisplayEffort(t.rpe, scale)
                    return (
                      <div key={s.id} className="pl-set-row">
                        <span className="pl-set-num">{setIdx + 1}</span>
                        <select
                          className="pl-set-kind"
                          aria-label={`Tipo serie ${setIdx + 1}`}
                          value={s.type}
                          onChange={(e) => updateSetType(moveIdx, setIdx, e.target.value as Kind)}
                        >
                          <option value="R">R · {KIND_LABELS.R}</option>
                          <option value="W">W · {KIND_LABELS.W}</option>
                          <option value="F">F · {KIND_LABELS.F}</option>
                        </select>
                        <label className="pl-set-cell pl-set-kg">
                          <span aria-hidden="true">kg</span>
                          <input
                            type="number"
                            inputMode="decimal"
                            min={0}
                            step={0.5}
                            placeholder="kg"
                            aria-label={`Kg objetivo serie ${setIdx + 1}`}
                            value={t.kg ?? ''}
                            onChange={(e) => updateSetTarget(moveIdx, setIdx, 'kg', e.target.value)}
                          />
                        </label>
                        <label className="pl-set-cell pl-set-reps">
                          <span aria-hidden="true">Reps</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            step={1}
                            placeholder="reps"
                            aria-label={`Repeticiones objetivo serie ${setIdx + 1}`}
                            value={t.reps ?? ''}
                            onChange={(e) => updateSetTarget(moveIdx, setIdx, 'reps', e.target.value)}
                          />
                        </label>
                        <label className="pl-set-cell pl-set-effort">
                          <span aria-hidden="true">{scale}</span>
                          <input
                            type="number"
                            inputMode="decimal"
                            min={0}
                            max={10}
                            step={0.5}
                            placeholder={scale}
                            aria-label={`${scale} objetivo serie ${setIdx + 1}`}
                            value={effortVal ?? ''}
                            onChange={(e) => updateSetTarget(moveIdx, setIdx, 'effort', e.target.value)}
                          />
                        </label>
                        <button
                          type="button"
                          className="pl-icon-btn pl-danger-icon pl-set-del"
                          style={{ width: 38, height: 38 }}
                          aria-label={`Eliminar serie ${setIdx + 1}`}
                          disabled={move.sets.length <= 1}
                          onClick={() => removeSet(moveIdx, setIdx)}
                        >
                          <X size={16} aria-hidden="true" />
                        </button>
                      </div>
                    )
                  })}

                  <div className="row wrap" style={{ marginTop: 4 }}>
                    <button type="button" className="btn" onClick={() => addSet(moveIdx)}>
                      <Plus size={19} aria-hidden="true" />
                      <span>Añadir serie</span>
                    </button>
                    <button
                      type="button"
                      className="btn"
                      aria-expanded={restExpanded}
                      onClick={() => setOpenRest((p) => ({ ...p, [moveIdx]: !p[moveIdx] }))}
                    >
                      <SlidersHorizontal size={19} aria-hidden="true" />
                      <span>{hasCustomRest ? 'Descansos (personalizado)' : 'Descansos'}</span>
                    </button>
                  </div>
                </div>

                <div className="pl-subbar">
                  <div className="pl-alts-list">
                    <span className="small muted">
                      Alternativas ({alts.length}/{MAX_ALTERNATIVES}):
                    </span>
                    {alts.map((alt) => (
                      <span key={alt.id} className="pl-alt-pill">
                        <span>{alt.name}</span>
                        <button
                          type="button"
                          aria-label={`Quitar alternativa ${alt.name}`}
                          onClick={() => removeAlt(moveIdx, alt.id)}
                        >
                          <X size={14} aria-hidden="true" />
                        </button>
                      </span>
                    ))}
                    {alts.length === 0 && <span className="small muted">Ninguna</span>}
                  </div>

                  <button
                    type="button"
                    className="link small"
                    disabled={alts.length >= MAX_ALTERNATIVES}
                    onClick={() => setPicker({ kind: 'alt', moveIndex: moveIdx })}
                  >
                    + Añadir alternativa
                  </button>
                </div>

                {restExpanded && (
                  <div className="stack">
                    <p className="pl-inline-note">
                      Prioridad del temporizador: descanso fijo del ejercicio &gt; por tipo en rutina &gt;
                      biblioteca &gt; base (W 60 s, R/F 120 s, D 150 s). Enteros entre {REST_MIN} y {REST_MAX}{' '}
                      s.
                    </p>
                    <div className="pl-rest-grid">
                      <label>
                        <span>Fijo (todos)</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={REST_MIN}
                          max={REST_MAX}
                          step={1}
                          placeholder="Opcional"
                          value={move.restSeconds ?? ''}
                          onChange={(e) => updateMoveRestSeconds(moveIdx, e.target.value)}
                        />
                      </label>
                      {REST_KEYS.map((k) => {
                        const fallback = move.exercise.rest?.[k] ?? REST_DEFAULTS[k]
                        return (
                          <label key={k}>
                            <span>{REST_LABELS[k]}</span>
                            <input
                              type="number"
                              inputMode="numeric"
                              min={REST_MIN}
                              max={REST_MAX}
                              step={1}
                              placeholder={`${fallback} s`}
                              value={move.rest?.[k] ?? ''}
                              onChange={(e) => updateMoveRestKind(moveIdx, k, e.target.value)}
                            />
                          </label>
                        )
                      })}
                    </div>
                  </div>
                )}
              </section>
            )
          })}
        </div>
      )}

      <div className="pl-editor-footer" hidden={!moves.length}>
        <button type="button" className="btn dark" onClick={() => setPicker({ kind: 'add' })}>
          <Plus size={19} aria-hidden="true" />
          <span>Añadir ejercicio</span>
        </button>
        <div className="row wrap">
          <button type="button" className="btn" onClick={requestClose}>
            Cancelar
          </button>
          <button type="button" className="btn primary" onClick={handleSave}>
            Guardar rutina
          </button>
        </div>
      </div>

      {picker && (
        <Picker
          data={data}
          patch={patch}
          go={go}
          toast={toast}
          exclude={pickerExclude}
          onPick={handlePick}
          onBatch={
            picker.kind === 'add'
              ? (items) => {
                  updateMoves((prev) => [...prev, ...items.map((e) => createDefaultMove(e))])
                  setPicker(null)
                }
              : undefined
          }
          onClose={() => setPicker(null)}
        />
      )}

      {confirmLeave && (
        <Confirm
          title="Salir sin guardar"
          label="Descartar cambios"
          danger
          onClose={() => setConfirmLeave(false)}
          onConfirm={() => {
            setConfirmLeave(false)
            onDone()
          }}
        >
          <p>Tienes cambios sin guardar en esta rutina. Si sales ahora se perderán.</p>
        </Confirm>
      )}
    </div>
  )
}
