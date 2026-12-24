/** El administrador puede quitar Zenith con la app abierta: aquí se detecta y se avisa a la pantalla. */
import type { Change } from './realtime'

const listeners = new Set<() => void>()

export function onAccessLost(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const lost = () => listeners.forEach((listener) => listener())

export function noticeChange(change: Change) {
  if (change.app === 'zenith' && change.resource === 'access' && change.action === 'revoked') lost()
}

/** Sin websocket: el primer 403 de una ruta de Zenith (path sin /api/v1). */
export function noticeResponse(status: number, path: string) {
  if (status === 403 && path.startsWith('/zenith/')) lost()
}
