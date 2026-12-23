/**
 * Tiempo real: canal privado `users.{id}` de Reverb. Cada aviso `resource.changed` de Zenith
 * dice qué recurso cambió y la app lo vuelve a leer por REST. Sin websocket todo sigue
 * funcionando: volver a la ventana y recuperar la conexión también recargan.
 */
import { noticeChange } from './access'
import { API_BASE, ensureCsrfCookie, readXsrfToken } from './client'

const env = (import.meta as { env?: Record<string, string | undefined> }).env ?? {}

type Callback = (error: Error | null, auth: unknown) => void

/** Autoriza el canal con la sesión (cookies) y el token CSRF del momento. */
async function authorize(
  { socketId, channelName }: { socketId: string; channelName: string },
  callback: Callback,
  retried = false,
): Promise<void> {
  try {
    await ensureCsrfCookie(retried)
    const res = await fetch(`${API_BASE}/broadcasting/auth`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-XSRF-TOKEN': readXsrfToken() ?? '',
      },
      body: JSON.stringify({ socket_id: socketId, channel_name: channelName }),
    })
    if (res.status === 419 && !retried) return authorize({ socketId, channelName }, callback, true)
    if (!res.ok) throw new Error(`No se pudo autorizar el canal (${res.status}).`)
    callback(null, await res.json())
  } catch (error) {
    callback(error instanceof Error ? error : new Error(String(error)), null)
  }
}

export interface Change {
  app?: string
  resource?: string
  action?: string
  ids?: string[]
}

/** Se suscribe a los cambios de la cuenta. Devuelve la baja. */
export function listen(userId: string, onChange: (c: Change) => void): () => void {
  const key = env.VITE_REVERB_APP_KEY
  if (!key) return () => {}
  let closed = false
  let leave = () => {}
  void (async () => {
    try {
      const [{ default: Echo }, { default: Pusher }] = await Promise.all([import('laravel-echo'), import('pusher-js')])
      await ensureCsrfCookie()
      if (closed) return
      const scheme = env.VITE_REVERB_SCHEME ?? (location.protocol === 'https:' ? 'https' : 'http')
      const port = Number(env.VITE_REVERB_PORT ?? (scheme === 'https' ? 443 : 6001))
      const echo = new Echo({
        broadcaster: 'reverb',
        key,
        Pusher,
        wsHost: env.VITE_REVERB_HOST ?? location.hostname,
        wsPort: port,
        wssPort: port,
        forceTLS: scheme === 'https',
        enabledTransports: ['ws', 'wss'],
        // La API puede estar en otro dominio: pusher-js no manda cookies, así que se autoriza con fetch.
        channelAuthorization: {
          endpoint: `${API_BASE}/broadcasting/auth`,
          transport: 'ajax',
          customHandler: authorize,
        },
      } as never)
      echo.private(`users.${userId}`).listen('.resource.changed', (e: Change) => {
        // Un aviso de acceso no es un recurso que recargar.
        if (e?.resource === 'access') noticeChange(e)
        else if (!e?.app || e.app === 'zenith') onChange(e)
      })
      leave = () => {
        echo.leave(`users.${userId}`)
        echo.disconnect()
      }
    } catch (error) {
      console.warn('Tiempo real no disponible; se recargará al volver a la ventana.', error)
    }
  })()
  return () => {
    closed = true
    leave()
  }
}
