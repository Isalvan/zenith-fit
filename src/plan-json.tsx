import { useMemo, useState } from 'react'
import { Check, Clipboard, Copy, Play } from 'lucide-react'
import { type Props, type RoutineProps } from './model'
import { Modal, Tabs } from './ui'
import {
  JSON_DICTIONARY,
  ROUTINE_EXAMPLE_JSON,
  SINGLE_EXAMPLE_JSON,
  applyRoutinesImport,
  exportRoutinesJson,
  parseRoutinesJson,
  parseSingleWorkoutJson,
  routineSetCount,
} from './plan-logic'

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}

async function readClipboard(): Promise<string | null> {
  try {
    if (navigator.clipboard?.readText) {
      return await navigator.clipboard.readText()
    }
    return null
  } catch {
    return null
  }
}

export function RoutinesJsonModal({ data, patch, toast, onClose }: Props & { onClose: () => void }) {
  const [tab, setTab] = useState<string>('Importar')
  const [raw, setRaw] = useState('')
  const [mode, setMode] = useState<'add' | 'replace'>('add')
  const [targetId, setTargetId] = useState<string>(data.routines[0]?.id ?? '')
  const [exportScope, setExportScope] = useState<string>('all')
  const [copied, setCopied] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const parsed = useMemo(() => (raw.trim() ? parseRoutinesJson(raw, data.custom) : null), [data.custom, raw])

  const exportedText = useMemo(() => {
    if (exportScope === 'all') return exportRoutinesJson(data.routines)
    const one = data.routines.find((r) => r.id === exportScope)
    return exportRoutinesJson(one ? [one] : [])
  }, [data.routines, exportScope])

  const handlePaste = async () => {
    const clip = await readClipboard()
    if (clip === null) {
      toast('No se pudo leer el portapapeles; pega manualmente con Ctrl+V.')
      return
    }
    setRaw(clip)
    setActionError(null)
  }

  const handleCopyExport = async () => {
    const ok = await copyText(exportedText)
    if (ok) {
      setCopied(true)
      toast('JSON copiado al portapapeles')
      setTimeout(() => setCopied(false), 1800)
    } else {
      toast('No se pudo copiar automáticamente; selecciona y copia el texto.')
    }
  }

  const handleApplyImport = () => {
    if (!parsed || !parsed.ok) {
      setActionError(parsed ? parsed.error : 'Pega un JSON válido antes de continuar.')
      return
    }
    const result = applyRoutinesImport(
      data.routines,
      data.custom,
      parsed,
      mode,
      mode === 'replace' ? targetId : undefined,
    )
    if ('error' in result) {
      setActionError(result.error)
      return
    }
    patch({ routines: result.routines, custom: result.custom }, result.summary)
    onClose()
  }

  const canApply = Boolean(
    parsed &&
    parsed.ok &&
    (mode === 'add' || (mode === 'replace' && targetId && data.routines.some((r) => r.id === targetId))),
  )

  return (
    <Modal title="Intercambio JSON de rutinas" onClose={onClose} wide>
      <div className="stack">
        <Tabs items={['Importar', 'Exportar', 'Ejemplo y diccionario']} value={tab} onChange={setTab} />

        {tab === 'Importar' && (
          <div className="stack">
            <div className="pl-mode-grid" role="group" aria-label="Modo de importación">
              <button
                type="button"
                className="pl-mode-btn"
                aria-pressed={mode === 'add'}
                onClick={() => {
                  setMode('add')
                  setActionError(null)
                }}
              >
                <strong>Incorporar rutinas</strong>
                <span className="pl-mode-desc">Añade las rutinas del JSON a tu inventario.</span>
              </button>
              <button
                type="button"
                className="pl-mode-btn"
                aria-pressed={mode === 'replace'}
                disabled={data.routines.length === 0}
                onClick={() => {
                  setMode('replace')
                  if (!targetId && data.routines[0]) setTargetId(data.routines[0].id)
                  setActionError(null)
                }}
              >
                <strong>Sustituir ejercicios</strong>
                <span className="pl-mode-desc">
                  {data.routines.length === 0
                    ? 'Crea primero una rutina para poder sustituirla.'
                    : 'Reemplaza los ejercicios de una rutina existente.'}
                </span>
              </button>
            </div>

            {mode === 'replace' && (
              <label>
                <span>Rutina de destino</span>
                <select
                  value={targetId}
                  onChange={(e) => {
                    setTargetId(e.target.value)
                    setActionError(null)
                  }}
                >
                  <option value="">Selecciona una rutina…</option>
                  {data.routines.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.moves.length} ejercicios)
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="row wrap">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setRaw(ROUTINE_EXAMPLE_JSON)
                  setActionError(null)
                }}
              >
                Cargar ejemplo
              </button>
              <button type="button" className="btn" onClick={handlePaste}>
                <Clipboard size={19} aria-hidden="true" />
                <span>Pegar portapapeles</span>
              </button>
              {raw && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setRaw('')
                    setActionError(null)
                  }}
                >
                  Limpiar
                </button>
              )}
            </div>

            <label>
              <span>Datos JSON</span>
              <textarea
                className="pl-code"
                value={raw}
                placeholder='{"routines": [{"name": "Empuje A", "moves": [...]}]}'
                onChange={(e) => {
                  setRaw(e.target.value)
                  setActionError(null)
                }}
              />
            </label>

            {parsed && !parsed.ok && (
              <p className="error" role="alert">
                {parsed.error}
              </p>
            )}
            {actionError && (
              <p className="error" role="alert">
                {actionError}
              </p>
            )}

            {parsed && parsed.ok && (
              <div className="pl-preview-box" aria-live="polite">
                <div className="between wrap">
                  <strong>
                    {mode === 'replace'
                      ? `Se sustituirán los ejercicios usando «${parsed.routines[0].name}» (${parsed.routines[0].moves.length} ejercicios)`
                      : `${parsed.routines.length} rutina${parsed.routines.length === 1 ? '' : 's'} lista${parsed.routines.length === 1 ? '' : 's'} para importar`}
                  </strong>
                  <span className="pl-badge pl-badge-green">JSON válido</span>
                </div>

                <div className="small muted">
                  Coincidencias con biblioteca: {parsed.matchedCount} · Ejercicios propios nuevos a crear:{' '}
                  {parsed.createdExercises.length}
                </div>

                {parsed.createdExercises.length > 0 && (
                  <div className="small">
                    <strong>Nuevos propios:</strong>{' '}
                    {parsed.createdExercises.map((e) => `${e.name} (${e.muscle})`).join(', ')}
                  </div>
                )}

                {parsed.routines.map((r, idx) => (
                  <div key={r.id} className="small">
                    <strong>
                      {idx + 1}. {r.name}
                    </strong>{' '}
                    — {r.moves.length} ejercicio{r.moves.length === 1 ? '' : 's'}, {routineSetCount(r)} series
                  </div>
                ))}

                {parsed.warnings.map((w, i) => (
                  <div key={i} className="pl-warning">
                    {w}
                  </div>
                ))}
              </div>
            )}

            <div className="row end">
              <button type="button" className="btn" onClick={onClose}>
                Cancelar
              </button>
              <button type="button" className="btn primary" disabled={!canApply} onClick={handleApplyImport}>
                {mode === 'replace' ? 'Sustituir ejercicios' : 'Incorporar rutinas'}
              </button>
            </div>
          </div>
        )}

        {tab === 'Exportar' && (
          <div className="stack">
            <div className="between wrap">
              <label style={{ flex: '1 1 220px' }}>
                <span>Alcance de la exportación</span>
                <select value={exportScope} onChange={(e) => setExportScope(e.target.value)}>
                  <option value="all">Todas las rutinas ({data.routines.length})</option>
                  {data.routines.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="btn primary"
                disabled={data.routines.length === 0}
                onClick={handleCopyExport}
              >
                {copied ? <Check size={19} aria-hidden="true" /> : <Copy size={19} aria-hidden="true" />}
                <span>{copied ? 'Copiado' : 'Copiar JSON'}</span>
              </button>
            </div>

            {data.routines.length === 0 ? (
              <p className="muted">Todavía no tienes rutinas para exportar.</p>
            ) : (
              <textarea
                className="pl-code"
                readOnly
                aria-label="Exportación JSON de rutinas"
                value={exportedText}
              />
            )}

            <div className="row end">
              <button type="button" className="btn" onClick={onClose}>
                Cerrar
              </button>
            </div>
          </div>
        )}

        {tab === 'Ejemplo y diccionario' && (
          <div className="stack">
            <div className="between wrap">
              <div>
                <div className="kicker">Ejemplo válido</div>
                <p className="pl-inline-note">
                  Resuelve ejercicios del catálogo por nombre o ID y crea propios si no existen.
                </p>
              </div>
              <div className="row wrap">
                <button
                  type="button"
                  className="btn"
                  onClick={async () => {
                    const ok = await copyText(ROUTINE_EXAMPLE_JSON)
                    toast(ok ? 'Ejemplo copiado' : 'No se pudo copiar automáticamente')
                  }}
                >
                  <Copy size={19} aria-hidden="true" />
                  <span>Copiar ejemplo</span>
                </button>
                <button
                  type="button"
                  className="btn dark"
                  onClick={() => {
                    setRaw(ROUTINE_EXAMPLE_JSON)
                    setTab('Importar')
                  }}
                >
                  Usar en importar
                </button>
              </div>
            </div>

            <textarea className="pl-code" readOnly aria-label="Ejemplo JSON" value={ROUTINE_EXAMPLE_JSON} />

            <div>
              <div className="kicker" style={{ marginBottom: 8 }}>
                Diccionario de campos
              </div>
              <table className="pl-dict">
                <thead>
                  <tr>
                    <th>Campo</th>
                    <th>Tipo</th>
                    <th>Uso</th>
                  </tr>
                </thead>
                <tbody>
                  {JSON_DICTIONARY.map((row) => (
                    <tr key={row.field}>
                      <td>
                        <code>{row.field}</code>
                      </td>
                      <td>{row.type}</td>
                      <td>{row.desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="row end">
              <button type="button" className="btn" onClick={onClose}>
                Cerrar
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}

export function SingleImport({ data, toast, start, onClose }: RoutineProps & { onClose: () => void }) {
  const [raw, setRaw] = useState('')

  const parsed = useMemo(
    () => (raw.trim() ? parseSingleWorkoutJson(raw, data.custom) : null),
    [data.custom, raw],
  )

  const handlePaste = async () => {
    const clip = await readClipboard()
    if (clip === null) {
      toast('No se pudo leer el portapapeles; pega manualmente con Ctrl+V.')
      return
    }
    setRaw(clip)
  }

  const handleStart = () => {
    if (!parsed || !parsed.ok) return
    start(parsed.routine, true)
    onClose()
  }

  return (
    <Modal title="Sesión puntual desde JSON" onClose={onClose} wide>
      <div className="stack">
        <p className="pl-inline-note">
          Pega un JSON para abrir una sesión editable de un solo uso. No se incorpora a tu inventario de
          rutinas.
        </p>

        <div className="row wrap">
          <button type="button" className="btn" onClick={() => setRaw(SINGLE_EXAMPLE_JSON)}>
            Cargar ejemplo
          </button>
          <button type="button" className="btn" onClick={handlePaste}>
            <Clipboard size={19} aria-hidden="true" />
            <span>Pegar portapapeles</span>
          </button>
          {raw && (
            <button type="button" className="btn" onClick={() => setRaw('')}>
              Limpiar
            </button>
          )}
        </div>

        <label>
          <span>JSON de la sesión</span>
          <textarea
            className="pl-code"
            value={raw}
            autoFocus
            placeholder='{"name": "Sesión puntual", "moves": [{"exercise": "Press de banca", "sets": [{"type": "R", "kg": 80, "reps": 8}]}]}'
            onChange={(e) => setRaw(e.target.value)}
          />
        </label>

        {parsed && !parsed.ok && (
          <p className="error" role="alert">
            {parsed.error}
          </p>
        )}

        {parsed && parsed.ok && (
          <div className="pl-preview-box" aria-live="polite">
            <div className="between wrap">
              <strong>{parsed.routine.name}</strong>
              <span className="pl-badge pl-badge-green">Listo para empezar</span>
            </div>
            <div className="small muted">
              {parsed.routine.moves.length} ejercicio{parsed.routine.moves.length === 1 ? '' : 's'} ·{' '}
              {routineSetCount(parsed.routine)} series · ~{parsed.estimatedMinutes} min
            </div>
            <div className="small">
              {parsed.routine.moves.map((m) => `${m.exercise.name} (${m.sets.length})`).join(' · ')}
            </div>
            {parsed.warnings.map((w, i) => (
              <div key={i} className="pl-warning">
                {w}
              </div>
            ))}
          </div>
        )}

        <div className="row end">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={!parsed || !parsed.ok}
            onClick={handleStart}
          >
            <Play size={19} aria-hidden="true" />
            <span>Iniciar sesión puntual</span>
          </button>
        </div>
      </div>
    </Modal>
  )
}
