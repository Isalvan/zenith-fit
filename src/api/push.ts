/**
 * Avisos: recordatorios de entreno y fin de descanso.
 * - Web/PWA: Web Push con la clave VAPID del backend (/zenith/push/*) y el service worker de la PWA.
 * - App Android: el descanso es una notificación local del móvil (sin red); los recordatorios
 *   no existen dentro del WebView, así que solo llegan a los navegadores suscritos.
 */
import { useEffect } from 'react'
import { api } from './client'
import { isNativeApp } from '../native/platform'

export const pushSupported = () =>
  typeof navigator !== 'undefined' &&
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window

export function permission(): 'Concedido' | 'Denegado' | 'Pendiente' | 'No compatible' {
  if (isNativeApp()) return 'Concedido'
  if (!pushSupported()) return 'No compatible'
  return Notification.permission === 'granted'
    ? 'Concedido'
    : Notification.permission === 'denied'
      ? 'Denegado'
      : 'Pendiente'
}

const key = (publicKey: string) => {
  const b64 = publicKey.replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, '=')), (c) => c.charCodeAt(0))
}

/** Pide permiso y registra este navegador en la cuenta. */
export async function subscribe() {
  if (isNativeApp()) {
    const { requestNativeRestPermission } = await import('../native/restAlarm')
    return requestNativeRestPermission()
  }
  if (!pushSupported()) throw new Error('Este navegador no admite notificaciones.')
  if ((await Notification.requestPermission()) !== 'granted') return false
  const config = (await api.get('/zenith/push/config'))?.data
  if (!config?.enabled) throw new Error('Las notificaciones no están configuradas en el servidor.')
  const reg = await navigator.serviceWorker.ready
  const sub =
    (await reg.pushManager.getSubscription()) ||
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(config.vapid_public_key) }))
  const data = sub.toJSON()
  await api.put('/zenith/push/subscriptions', {
    endpoint: data.endpoint!,
    keys: { p256dh: data.keys!.p256dh, auth: data.keys!.auth },
    user_agent: navigator.userAgent.slice(0, 300),
  })
  return true
}

export async function unsubscribe() {
  if (isNativeApp() || !pushSupported()) return
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.getSubscription()
  if (!sub) return
  await api.delete('/zenith/push/subscriptions', { endpoint: sub.endpoint })
  await sub.unsubscribe()
}

/** Notificación de prueba a todos los dispositivos: { sent, failed, removed }. */
export async function sendTest(): Promise<{ sent: number; failed: number; removed: number }> {
  return (await api.post('/zenith/push/test', {}))?.data || { sent: 0, failed: 0, removed: 0 }
}

let queue: Promise<unknown> = Promise.resolve()
const run = (task: () => Promise<unknown>) => {
  queue = queue.then(task).catch(() => console.warn('No se pudo actualizar el aviso del descanso.'))
  return queue
}

/** Programa (o cancela con end = null) el aviso de fin de descanso. */
export function scheduleRest(end: number | null, label = '', seconds = 0) {
  if (isNativeApp())
    return run(async () => {
      const alarm = await import('../native/restAlarm')
      if (end && end > Date.now() + 3000) await alarm.scheduleNativeRestAlarm({ fireAt: end, exerciseName: label })
      else await alarm.cancelNativeRestAlarm()
    })
  if (!pushSupported() || Notification.permission !== 'granted') return Promise.resolve()
  return run(async () => {
    if (!end || end < Date.now() + 5000) await api.delete('/zenith/push/rest', undefined, true)
    else
      await api.put(
        '/zenith/push/rest',
        {
          fire_at: new Date(end).toISOString(),
          exercise_name: label.slice(0, 120),
          target_seconds: Math.max(0, Math.min(900, Math.round(seconds))),
        },
        true,
      )
  })
}

/** Mantiene el aviso del descanso en curso; se activa con «Aviso al terminar cada descanso». */
export function useRestAlarm(rest: { end: number; total: number; label: string } | null, enabled: boolean, online: boolean) {
  const end = rest?.end ?? null
  useEffect(() => {
    if (!enabled || !online) return
    if (!end) return
    const t = setTimeout(() => void scheduleRest(end, rest?.label, rest?.total), 400)
    return () => {
      clearTimeout(t)
      void scheduleRest(null)
    }
  }, [end, enabled, online])
}
