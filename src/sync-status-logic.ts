/**
 * Qué enseña la animación de sincronización. Sigue a la sincronización de verdad: se pone en marcha
 * al empezar y solo dice «todo al día» cuando el servidor ha respondido.
 */
export type SyncResult = 'done' | 'pending' | 'offline' | 'error'
export interface SyncView {
  phase: 'idle' | 'busy' | SyncResult
  /** Paso en curso (solo mientras está en marcha). */
  step: string
}

/** Lo mínimo que se ve girar, para que una sincronización instantánea no sea un parpadeo. */
export const MIN_BUSY = 900
/** Lo que se queda el resultado antes de irse. */
export const LINGER = 1800

const SEVERITY: SyncResult[] = ['done', 'pending', 'error', 'offline']
const IDLE: SyncView = { phase: 'idle', step: '' }

export function createSyncStatus() {
  let view = IDLE
  let running = 0
  let since = 0
  let worst: SyncResult = 'done'
  let timer: ReturnType<typeof setTimeout> | undefined
  const listeners = new Set<() => void>()
  const set = (next: SyncView) => {
    view = next
    listeners.forEach((fn) => fn())
  }
  const settle = () => {
    set({ phase: worst, step: '' })
    timer = setTimeout(() => set(IDLE), LINGER)
  }

  return {
    get: () => view,
    subscribe(fn: () => void) {
      listeners.add(fn)
      return () => {
        listeners.delete(fn)
      }
    },
    step(step: string) {
      if (running) set({ phase: 'busy', step })
    },
    /** Empieza una sincronización; devuelve cómo terminarla. Varias a la vez comparten la animación. */
    start(step = '') {
      clearTimeout(timer)
      if (!running) {
        worst = 'done'
        if (view.phase !== 'busy') since = Date.now()
      }
      running++
      set({ phase: 'busy', step: step || view.step })
      let finished = false
      return (result: SyncResult) => {
        if (finished) return
        finished = true
        if (SEVERITY.indexOf(result) > SEVERITY.indexOf(worst)) worst = result
        if (--running) return
        timer = setTimeout(settle, Math.max(0, MIN_BUSY - (Date.now() - since)))
      }
    },
  }
}

export const syncStatus = createSyncStatus()
