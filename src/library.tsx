import { useState, type FormEvent } from 'react'

import { ExerciseBrowser } from './ExerciseBrowser'
import { muscles, same, uid, type Exercise, type Kind, type Props, type Rest } from './model'
import { Confirm, Header, Modal } from './ui'
import {
  EQUIPMENTS,
  MAX_EXERCISE_NAME,
  REST_DEFAULTS,
  REST_KEYS,
  REST_LABELS,
  REST_MAX,
  REST_MIN,
  cleanRest,
  validateExerciseDraft,
} from './plan-logic'
import { useCloseOnHide } from './plan-hooks'
import './plan-ui.css'

export type PickerProps = Props & {
  onPick: (e: Exercise) => void
  onClose: () => void
  exclude?: string[]
  onBatch?: (list: Exercise[]) => void
}

interface ExerciseFormState {
  name: string
  muscle: string
  equipment: string
  rest: Record<Kind | 'D', string>
}

function makeFormState(initial?: Exercise, prefillName = ''): ExerciseFormState {
  return {
    name: initial?.name ?? prefillName,
    muscle: initial?.muscle ?? muscles[0],
    equipment: initial?.equipment ?? EQUIPMENTS[0],
    rest: {
      W: initial?.rest?.W !== undefined ? String(initial.rest.W) : '',
      R: initial?.rest?.R !== undefined ? String(initial.rest.R) : '',
      F: initial?.rest?.F !== undefined ? String(initial.rest.F) : '',
      D: initial?.rest?.D !== undefined ? String(initial.rest.D) : '',
    },
  }
}

function parseRestFields(fields: Record<Kind | 'D', string>): { rest?: Rest; error?: string } {
  const out: Rest = {}
  for (const k of REST_KEYS) {
    const raw = fields[k].trim()
    if (!raw) continue
    const n = Number(raw)
    if (!Number.isFinite(n) || !Number.isInteger(n)) {
      return { error: `${REST_LABELS[k]}: introduce un número entero en segundos.` }
    }
    if (n < REST_MIN || n > REST_MAX) {
      return { error: `${REST_LABELS[k]}: debe estar entre ${REST_MIN} y ${REST_MAX} s.` }
    }
    out[k] = n
  }
  return { rest: cleanRest(out) }
}

function ExerciseForm({
  initial,
  prefillName = '',
  custom,
  submitLabel,
  onCancel,
  onSubmit,
}: {
  initial?: Exercise
  prefillName?: string
  custom: Exercise[]
  submitLabel: string
  onCancel: () => void
  onSubmit: (exercise: Exercise) => void
}) {
  const [form, setForm] = useState<ExerciseFormState>(() => makeFormState(initial, prefillName))
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    const parsedRest = parseRestFields(form.rest)
    if (parsedRest.error) {
      setError(parsedRest.error)
      return
    }
    const err = validateExerciseDraft(
      form.name,
      form.muscle,
      form.equipment,
      parsedRest.rest,
      custom,
      initial?.id,
    )
    if (err) {
      setError(err)
      return
    }
    const saved: Exercise = {
      id: initial?.id ?? uid(),
      name: form.name.trim(),
      muscle: form.muscle,
      equipment: form.equipment,
      ...(parsedRest.rest ? { rest: parsedRest.rest } : {}),
    }
    setError(null)
    onSubmit(saved)
  }

  return (
    <form className="stack" onSubmit={handleSubmit} noValidate>
      <label>
        <span>Nombre del ejercicio</span>
        <input
          type="text"
          value={form.name}
          maxLength={MAX_EXERCISE_NAME}
          placeholder="Ej. Press inclinado multipower"
          autoFocus
          onChange={(e) => {
            setForm((f) => ({ ...f, name: e.target.value }))
            if (error) setError(null)
          }}
        />
        <span className="small muted">
          {form.name.trim().length}/{MAX_EXERCISE_NAME} caracteres · único en biblioteca
        </span>
      </label>

      <div className="pl-form-grid">
        <label>
          <span>Grupo muscular</span>
          <select value={form.muscle} onChange={(e) => setForm((f) => ({ ...f, muscle: e.target.value }))}>
            {muscles.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>

        <label>
          <span>Material / tipo</span>
          <select
            value={form.equipment}
            onChange={(e) => setForm((f) => ({ ...f, equipment: e.target.value }))}
          >
            {EQUIPMENTS.map((eq) => (
              <option key={eq} value={eq}>
                {eq}
              </option>
            ))}
            {!EQUIPMENTS.includes(form.equipment as (typeof EQUIPMENTS)[number]) && (
              <option value={form.equipment}>{form.equipment}</option>
            )}
          </select>
        </label>
      </div>

      <div className="stack">
        <div>
          <div className="kicker">Descansos opcionales (segundos)</div>
          <p className="pl-inline-note">
            Enteros entre {REST_MIN} y {REST_MAX} s. Vacío usa el valor base.
          </p>
        </div>
        <div className="pl-rest-grid-4">
          {REST_KEYS.map((k) => (
            <label key={k}>
              <span>{REST_LABELS[k]}</span>
              <input
                type="number"
                inputMode="numeric"
                min={REST_MIN}
                max={REST_MAX}
                step={1}
                placeholder={String(REST_DEFAULTS[k])}
                value={form.rest[k]}
                onChange={(e) => {
                  const v = e.target.value
                  setForm((f) => ({ ...f, rest: { ...f.rest, [k]: v } }))
                  if (error) setError(null)
                }}
              />
            </label>
          ))}
        </div>
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <div className="row end">
        <button type="button" className="btn" onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" className="btn primary">
          {submitLabel}
        </button>
      </div>
    </form>
  )
}

export function Picker({ data, patch, onPick, onBatch, onClose, exclude }: PickerProps) {
  const [newName, create] = useState<string>()
  const [pending, setPending] = useState<Exercise[]>([])
  return (
    <Modal
      title={
        newName !== undefined ? 'Crear ejercicio propio' : onBatch ? 'Añadir ejercicios' : 'Elegir ejercicio'
      }
      onClose={onClose}
      wide
    >
      {newName !== undefined && (
        <ExerciseForm
          prefillName={newName.trim().slice(0, MAX_EXERCISE_NAME)}
          custom={data.custom}
          submitLabel="Crear y seleccionar"
          onCancel={() => create(undefined)}
          onSubmit={(ex) => {
            patch({ custom: [...data.custom, ex] }, 'Ejercicio propio creado')
            if (onBatch) onBatch([...pending, ex])
            else onPick(ex)
          }}
        />
      )}
      <div hidden={newName !== undefined}>
        <ExerciseBrowser
          data={data}
          patch={patch}
          onPick={onPick}
          onBatch={onBatch}
          exclude={exclude}
          create={(q, selected) => {
            setPending(selected)
            create(q)
          }}
        />
      </div>
    </Modal>
  )
}

export function Library({ data, patch, go }: Props) {
  const [prefill, preset] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Exercise | undefined>(undefined)
  const [deleting, setDeleting] = useState<Exercise | null>(null)

  const closeModals = () => {
    setModalOpen(false)
    setEditing(undefined)
    setDeleting(null)
  }

  const pageRef = useCloseOnHide(closeModals)

  const navigate = (page: Parameters<typeof go>[0]) => {
    closeModals()
    go(page)
  }

  const handleSaveExercise = (saved: Exercise) => {
    const exists = data.custom.some((c) => c.id === saved.id)
    const nextCustom = exists
      ? data.custom.map((c) => (c.id === saved.id ? saved : c))
      : [...data.custom, saved]
    patch({ custom: nextCustom }, exists ? 'Ejercicio actualizado' : 'Ejercicio añadido a la biblioteca')
    setModalOpen(false)
    setEditing(undefined)
  }

  const handleConfirmDelete = () => {
    if (!deleting) return
    const nextCustom = data.custom.filter((c) => c.id !== deleting.id)
    patch(
      { custom: nextCustom, favorites: data.favorites?.filter((id) => id !== deleting.id) },
      'Ejercicio propio eliminado',
    )
    setDeleting(null)
  }

  const deletingUsage = deleting
    ? data.routines.filter((r) =>
        r.moves.some(
          (m) => same(m.exercise, deleting) || (m.alternatives || []).some((a) => same(a, deleting)),
        ),
      ).length
    : 0

  return (
    <div className="pl-page" ref={pageRef}>
      <Header title="Biblioteca" eyebrow="Guía de ejercicios" back={() => navigate('routines')} />
      <ExerciseBrowser
        data={data}
        patch={patch}
        edit={(ex) => {
          setEditing(ex)
          setModalOpen(true)
        }}
        remove={setDeleting}
        create={(q) => {
          preset(q)
          setEditing(undefined)
          setModalOpen(true)
        }}
      />
      {modalOpen && (
        <Modal
          title={editing ? 'Editar ejercicio propio' : 'Nuevo ejercicio propio'}
          onClose={() => {
            setModalOpen(false)
            setEditing(undefined)
          }}
        >
          <ExerciseForm
            initial={editing}
            prefillName={prefill}
            custom={data.custom}
            submitLabel={editing ? 'Guardar cambios' : 'Crear ejercicio'}
            onCancel={() => {
              setModalOpen(false)
              setEditing(undefined)
            }}
            onSubmit={handleSaveExercise}
          />
        </Modal>
      )}

      {deleting && (
        <Confirm
          title="Eliminar ejercicio propio"
          label="Eliminar"
          danger
          onClose={() => setDeleting(null)}
          onConfirm={handleConfirmDelete}
        >
          <p>
            ¿Seguro que quieres eliminar <strong>{deleting.name}</strong> de tu biblioteca?
          </p>
          {deletingUsage > 0 && (
            <p className="pl-warning mt">
              Este ejercicio figura en {deletingUsage} rutina{deletingUsage === 1 ? '' : 's'}. Las sesiones ya
              guardadas conservan sus datos originales.
            </p>
          )}
          {deletingUsage === 0 && (
            <p className="small muted mt">
              Las sesiones registradas anteriormente conservan el ejercicio tal como se guardó.
            </p>
          )}
        </Confirm>
      )}
    </div>
  )
}
