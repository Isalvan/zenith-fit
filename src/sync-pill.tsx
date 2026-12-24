/** Aviso animado mientras se sincroniza. Fuera de eso no existe en la página. */
import { useSyncExternalStore } from 'react'
import { syncStatus, type SyncView } from './sync-status-logic'
import './sync-pill.css'

const TEXT: Record<Exclude<SyncView['phase'], 'idle'>, [string, string]> = {
  busy: ['Sincronizando', 'Conectando con el servidor…'],
  done: ['Todo al día', 'Sincronización completada'],
  pending: ['Quedan cambios', 'Míralos en Sincronización'],
  offline: ['Sin conexión', 'Se enviará solo al volver'],
  error: ['No se pudo sincronizar', 'Se reintentará'],
}

export function SyncPill() {
  const { phase, step } = useSyncExternalStore(syncStatus.subscribe, syncStatus.get)
  if (phase === 'idle') return null
  const [title, detail] = TEXT[phase]
  return (
    <div className={'sync-pill ' + phase} role="status">
      <span className="sync-orb" aria-hidden="true">
        <i className="sync-ring" />
        <svg viewBox="0 0 42 32" className="sync-z">
          <path d="M7 1H42L34 9H2ZM18 11H31L13 29H0ZM18 31L26 23H39L34 31Z" />
        </svg>
        <svg viewBox="0 0 24 24" className="sync-mark">
          <path pathLength="1" d={phase === 'done' ? 'M5 13l4.5 4.5L19 7' : 'M12 6v8M12 18v.1'} />
        </svg>
        {phase === 'done' && (
          <span className="sync-burst">
            {Array.from({ length: 8 }, (_, i) => (
              <b key={i} style={{ rotate: i * 45 + 'deg' }} />
            ))}
          </span>
        )}
      </span>
      <span className="sync-text">
        <strong>{title}</strong>
        <small>{(phase === 'busy' && step) || detail}</small>
      </span>
      <i className="sync-bar" aria-hidden="true" />
    </div>
  )
}
