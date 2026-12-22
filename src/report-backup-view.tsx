import { useCallback, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import {
  AlertCircle,
  Check,
  Copy,
  Database,
  Download,
  FileJson,
  Info,
  ShieldCheck,
  Upload,
} from 'lucide-react'
import { fmt, num, type Page, type Props } from './model'
import { Confirm, Header, Tabs } from './ui'
import {
  backupFilename,
  buildBackupImportPlan,
  createBackupDocument,
  getAccountCollectionCounts,
  parseAndValidateBackupJson,
  serializeBackup,
} from './report-backup'
import { copyToClipboard, downloadTextFile, useCloseOnHide } from './report-dom'
import {
  BACKUP_COLLECTIONS_META,
  BACKUP_EXCLUDED_ITEMS,
  BACKUP_SCHEMA_VERSION,
  type BackupDocument,
  type BackupValidationResult,
} from './report-types'

const TAB_FILE = 'Subir archivo JSON'
const TAB_PASTE = 'Pegar JSON'

export function Backup({ data, patch, go, toast }: Props) {
  const rootRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [inputMode, setInputMode] = useState<string>(TAB_FILE)
  const [rawPaste, setRawPaste] = useState('')
  const [sourceName, setSourceName] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [validation, setValidation] = useState<BackupValidationResult | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [lastImportedMsg, setLastImportedMsg] = useState<string | null>(null)

  const closeModals = useCallback(() => {
    setConfirmOpen(false)
  }, [])

  useCloseOnHide(rootRef, closeModals, confirmOpen)

  const navigate = (page: Page) => {
    closeModals()
    go(page)
  }

  const accountCounts = useMemo(() => getAccountCollectionCounts(data), [data])
  const totalAccountDocs = useMemo(
    () => Object.values(accountCounts).reduce((a, b) => a + b, 0),
    [accountCounts],
  )

  const validatedDoc: BackupDocument | undefined = validation?.valid ? validation.document : undefined

  const importPlan = useMemo(
    () => (validatedDoc ? buildBackupImportPlan(data, validatedDoc) : null),
    [data, validatedDoc],
  )

  const handleDownloadBackup = () => {
    const doc = createBackupDocument(data)
    const json = serializeBackup(doc)
    const filename = backupFilename()
    const ok = downloadTextFile(json, filename, 'application/json;charset=utf-8')
    if (ok) {
      toast(`Copia descargada (${filename})`)
    } else {
      toast('No se pudo iniciar la descarga del archivo JSON.')
    }
  }

  const handleCopyBackup = async () => {
    const doc = createBackupDocument(data)
    const json = serializeBackup(doc)
    const ok = await copyToClipboard(json)
    toast(ok ? 'Copia JSON copiada al portapapeles.' : 'No se pudo copiar al portapapeles.')
  }

  const analyzeText = (text: string, label: string) => {
    setLastImportedMsg(null)
    setSourceName(label)
    const result = parseAndValidateBackupJson(text)
    setValidation(result)
    if (!result.valid) {
      toast('La copia contiene errores de validación. Revisa el detalle.')
    }
  }

  const processFile = async (file: File) => {
    try {
      const text = await file.text()
      analyzeText(text, file.name)
    } catch {
      setSourceName(file.name)
      setValidation({
        valid: false,
        errors: [{ path: 'archivo', message: 'No se pudo leer el archivo seleccionado.' }],
      })
      toast('Error al leer el archivo.')
    }
  }

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      void processFile(file)
    }
    e.target.value = ''
  }

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setIsDragging(false)
    const file = e.dataTransfer.files?.[0]
    if (file) {
      void processFile(file)
    }
  }

  const handleClearImport = () => {
    setValidation(null)
    setSourceName(null)
    setRawPaste('')
    setLastImportedMsg(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleConfirmImport = () => {
    if (!importPlan || importPlan.totalToAdd === 0) {
      setConfirmOpen(false)
      return
    }
    const addedCount = importPlan.totalToAdd
    const summaryParts = importPlan.rows
      .filter((r) => r.toAdd > 0)
      .map((r) => `${r.toAdd} en ${r.label.toLowerCase()}`)
    const msg = `Copia importada: ${addedCount} documento${addedCount === 1 ? '' : 's'} incorporado${addedCount === 1 ? '' : 's'} (${summaryParts.join(', ')}).`

    patch(importPlan.patch, msg)
    toast(msg)
    setLastImportedMsg(msg)
    setConfirmOpen(false)
  }

  const exportedDateLabel = useMemo(() => {
    if (!validatedDoc?.exportedAt) return '—'
    const iso = validatedDoc.exportedAt
    const ymd = iso.slice(0, 10)
    const time = iso.length >= 16 ? iso.slice(11, 16) : ''
    try {
      return `${fmt(ymd, { day: 'numeric', month: 'short', year: 'numeric' })}${time ? ` · ${time} UTC` : ''}`
    } catch {
      return iso
    }
  }, [validatedDoc])

  return (
    <div className="zf-bkp-root" ref={rootRef}>
      <Header eyebrow="Seguridad y recuperación" title="Copia de seguridad" back={() => navigate('settings')}>
        <button type="button" className="btn primary" onClick={handleDownloadBackup}>
          <Download size={19} aria-hidden="true" />
          Descargar copia JSON
        </button>
      </Header>

      <div className="zf-bkp-grid">
        {/* ==================== EXPORT PANEL ==================== */}
        <section className="panel zf-bkp-panel" aria-labelledby="bkp-export-heading">
          <div className="between wrap">
            <div>
              <div className="kicker">Exportación · Esquema v{BACKUP_SCHEMA_VERSION}</div>
              <h2 id="bkp-export-heading">Colecciones de la cuenta</h2>
            </div>
            <span className="zf-rep-pill">
              <Database size={19} aria-hidden="true" />
              {num(totalAccountDocs, 0)} documento{totalAccountDocs === 1 ? '' : 's'}
            </span>
          </div>

          <p className="muted small">
            Descarga una copia JSON versionada con las 7 colecciones de datos de tu cuenta. Incluye el
            documento principal del plan semanal (id «main»), sin recorrer el histórico de versiones.
          </p>

          <div className="zf-bkp-table-wrap">
            <table className="zf-bkp-table">
              <thead>
                <tr>
                  <th>Colección</th>
                  <th className="is-num">Registros</th>
                </tr>
              </thead>
              <tbody>
                {BACKUP_COLLECTIONS_META.map((meta) => {
                  const count = accountCounts[meta.key]
                  return (
                    <tr key={meta.key}>
                      <td>
                        <div>
                          <strong>{meta.label}</strong> <span className="zf-bkp-col-key">{meta.key}</span>
                        </div>
                        <div className="muted small">{meta.description}</div>
                        {meta.key === 'weekly_plans' && count === 0 && (
                          <div className="muted small">
                            Sin plan asignado actualmente (semana vacía sin cambios pendientes ni histórico).
                          </div>
                        )}
                      </td>
                      <td className="is-num">
                        <strong>{num(count, 0)}</strong>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="row wrap">
            <button type="button" className="btn primary" onClick={handleDownloadBackup}>
              <Download size={19} aria-hidden="true" />
              Descargar JSON
            </button>
            <button type="button" className="btn" onClick={() => void handleCopyBackup()}>
              <Copy size={19} aria-hidden="true" />
              Copiar JSON
            </button>
          </div>

          <div className="zf-bkp-excluded">
            <div className="kicker">No incluido en la copia JSON</div>
            <ul className="zf-bkp-excluded-list">
              {BACKUP_EXCLUDED_ITEMS.map((item) => (
                <li key={item.name}>
                  <strong>{item.name}</strong>
                  <span className="muted">{item.detail}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ==================== IMPORT / RESTORE PANEL ==================== */}
        <section className="panel zf-bkp-panel" aria-labelledby="bkp-import-heading">
          <div>
            <div className="kicker">Recuperación aditiva</div>
            <h2 id="bkp-import-heading">Importar copia de seguridad</h2>
          </div>

          <div className="zf-rep-notice">
            <ShieldCheck size={19} aria-hidden="true" />
            <div>
              <strong>Nunca sustituye datos existentes.</strong> Al importar se validan formato, versión,
              colecciones e identificadores y solo se incorporan documentos ausentes. Si ya tienes un plan en
              la cuenta, se conserva. Volver a importar el mismo archivo no revierte ediciones posteriores.
            </div>
          </div>

          <p className="muted small">
            El informe «Backup completo» pertenece al{' '}
            <button type="button" className="link" onClick={() => navigate('reports')}>
              Constructor de informes
            </button>{' '}
            y no sirve para restaurar. Usa aquí una copia JSON generada desde esta pantalla.
          </p>

          <Tabs items={[TAB_FILE, TAB_PASTE]} value={inputMode} onChange={(next) => setInputMode(next)} />

          {inputMode === TAB_FILE ? (
            <div
              className="zf-bkp-dropzone"
              data-drag={isDragging ? 'true' : 'false'}
              onDragOver={(e) => {
                e.preventDefault()
                setIsDragging(true)
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="zf-bkp-file-input"
                aria-label="Seleccionar archivo JSON de copia de seguridad"
                onChange={handleFileChange}
              />
              <Upload size={19} aria-hidden="true" />
              <strong>
                {sourceName ? `Archivo cargado: ${sourceName}` : 'Selecciona o arrastra tu archivo .json'}
              </strong>
              <span className="muted small">
                Se validará completamente antes de mostrar el recuento y pedir confirmación.
              </span>
            </div>
          ) : (
            <div className="stack">
              <label>
                <span>Contenido JSON de la copia</span>
                <textarea
                  className="zf-bkp-textarea"
                  value={rawPaste}
                  onChange={(e) => setRawPaste(e.target.value)}
                  placeholder='{"app":"zenith-fit","kind":"zenith-fit-backup","schemaVersion":1,"collections":{...}}'
                  spellCheck={false}
                />
              </label>
              <div className="row wrap">
                <button
                  type="button"
                  className="btn dark"
                  onClick={() => analyzeText(rawPaste, 'JSON pegado')}
                >
                  <FileJson size={19} aria-hidden="true" />
                  Validar y comparar
                </button>
                {(rawPaste || validation) && (
                  <button type="button" className="btn" onClick={handleClearImport}>
                    Limpiar
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Validation Errors */}
          {validation && !validation.valid && (
            <div className="zf-rep-notice is-err" role="alert">
              <AlertCircle size={19} aria-hidden="true" />
              <div>
                <strong>
                  No se puede importar la copia ({validation.errors.length}{' '}
                  {validation.errors.length === 1 ? 'error' : 'errores'})
                </strong>
                <ul className="zf-bkp-error-list">
                  {validation.errors.slice(0, 20).map((err, idx) => (
                    <li key={`${err.path}-${idx}`}>
                      <span className="zf-bkp-mono">{err.path}</span>: {err.message}
                    </li>
                  ))}
                  {validation.errors.length > 20 && (
                    <li>… y {validation.errors.length - 20} error(es) adicional(es).</li>
                  )}
                </ul>
                {validation.isReportExport && (
                  <div className="mt">
                    <button type="button" className="link" onClick={() => navigate('reports')}>
                      Ir al Constructor de informes
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Post-import confirmation */}
          {lastImportedMsg && (
            <div className="zf-rep-notice is-ok" role="status">
              <Check size={19} aria-hidden="true" />
              <div>{lastImportedMsg}</div>
            </div>
          )}

          {/* Valid Diff Preview */}
          {importPlan && (
            <div className="stack">
              <div className="zf-bkp-meta-strip">
                <span>
                  <strong>Origen:</strong> {sourceName ?? 'Copia JSON'}
                </span>
                <span>
                  <strong>Versión:</strong> v{importPlan.document.schemaVersion}
                </span>
                <span>
                  <strong>Exportada:</strong> {exportedDateLabel}
                </span>
              </div>

              <div className="zf-bkp-summary-bar">
                <div className="zf-bkp-summary-cell">
                  <span className="kicker">En copia</span>
                  <span className="zf-rep-kpi-val">{num(importPlan.totalInBackup, 0)}</span>
                </div>
                <div className="zf-bkp-summary-cell">
                  <span className="kicker">Nuevos</span>
                  <span className={'zf-rep-kpi-val ' + (importPlan.totalToAdd > 0 ? 'is-ok' : '')}>
                    +{num(importPlan.totalToAdd, 0)}
                  </span>
                </div>
                <div className="zf-bkp-summary-cell">
                  <span className="kicker">Omitidos</span>
                  <span className="zf-rep-kpi-val">{num(importPlan.totalSkipped, 0)}</span>
                </div>
              </div>

              <div className="zf-bkp-table-wrap">
                <table className="zf-bkp-table">
                  <thead>
                    <tr>
                      <th>Colección</th>
                      <th className="is-num">Copia</th>
                      <th className="is-num">Cuenta</th>
                      <th className="is-num">Nuevos</th>
                      <th className="is-num">Omitidos</th>
                    </tr>
                  </thead>
                  <tbody>
                    {importPlan.rows.map((row) => (
                      <tr key={row.key}>
                        <td>
                          <div>
                            <strong>{row.label}</strong> <span className="zf-bkp-col-key">{row.key}</span>
                          </div>
                          {row.note && <div className="muted small">{row.note}</div>}
                        </td>
                        <td className="is-num">{num(row.inBackup, 0)}</td>
                        <td className="is-num">{num(row.existing, 0)}</td>
                        <td className="is-num">
                          <span className={row.toAdd > 0 ? 'zf-bkp-add' : 'zf-bkp-skip'}>
                            {row.toAdd > 0 ? `+${num(row.toAdd, 0)}` : '0'}
                          </span>
                        </td>
                        <td className="is-num zf-bkp-skip">{num(row.skipped, 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {importPlan.totalToAdd === 0 ? (
                <div className="zf-rep-notice">
                  <Info size={19} aria-hidden="true" />
                  <div>
                    <strong>Sin documentos nuevos que incorporar.</strong> Todos los identificadores de esta
                    copia ya existen en la cuenta (y el plan actual se mantiene intacto).
                  </div>
                </div>
              ) : null}

              <div className="between wrap">
                <button type="button" className="btn" onClick={handleClearImport}>
                  Descartar archivo
                </button>
                <button
                  type="button"
                  className="btn primary"
                  disabled={importPlan.totalToAdd === 0}
                  onClick={() => setConfirmOpen(true)}
                >
                  <ShieldCheck size={19} aria-hidden="true" />
                  Incorporar {num(importPlan.totalToAdd, 0)} nuevo
                  {importPlan.totalToAdd === 1 ? '' : 's'}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {confirmOpen && importPlan && (
        <Confirm
          title="Confirmar importación de copia"
          label={`Incorporar ${num(importPlan.totalToAdd, 0)}`}
          onClose={() => setConfirmOpen(false)}
          onConfirm={handleConfirmImport}
        >
          <div className="stack">
            <p>
              Se añadirán únicamente los documentos ausentes en tu cuenta. Ningún registro existente será
              modificado ni sustituido.
            </p>
            <div className="zf-bkp-table-wrap">
              <table className="zf-bkp-table">
                <thead>
                  <tr>
                    <th>Colección</th>
                    <th className="is-num">A añadir</th>
                    <th className="is-num">Omitidos</th>
                  </tr>
                </thead>
                <tbody>
                  {importPlan.rows
                    .filter((r) => r.toAdd > 0 || r.skipped > 0)
                    .map((r) => (
                      <tr key={r.key}>
                        <td>
                          <strong>{r.label}</strong>
                        </td>
                        <td className="is-num">
                          <span className={r.toAdd > 0 ? 'zf-bkp-add' : 'zf-bkp-skip'}>
                            {r.toAdd > 0 ? `+${num(r.toAdd, 0)}` : '0'}
                          </span>
                        </td>
                        <td className="is-num zf-bkp-skip">{num(r.skipped, 0)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            {importPlan.keptExistingPlan && (
              <p className="muted small">El plan semanal actual de la cuenta se conservará sin cambios.</p>
            )}
            {importPlan.willRestoreMainPlan && (
              <p className="muted small">
                Se restaurará el plan semanal principal (id «main») porque tu cuenta no tiene plan asignado.
              </p>
            )}
          </div>
        </Confirm>
      )}
    </div>
  )
}
