/**
 * Tiempo real con la fuente API: canal privado `users.{id}` de Reverb.
 * Cada aviso `resource.changed` de Zenith vuelve a pedir por REST lo que cambió
 * (live.js). Sin websocket todo sigue funcionando: el foco de la ventana, la
 * vuelta de la conexión y cada escritura propia también recargan.
 */
import { API_BASE, ensureCsrfCookie, readXsrfToken } from './client';
import { handleRealtimeEvent } from './live';
import { onApiSessionChange } from './session';

let current = null; // { userId, close }

async function connect(userId) {
  const key = import.meta.env.VITE_REVERB_APP_KEY;
  if (!key || typeof window === 'undefined') return () => {};
  let closed = false;
  let leave = () => {};
  try {
    const [{ default: Echo }, { default: Pusher }] = await Promise.all([import('laravel-echo'), import('pusher-js')]);
    await ensureCsrfCookie();
    if (closed) return () => {};
    const scheme = import.meta.env.VITE_REVERB_SCHEME ?? (window.location.protocol === 'https:' ? 'https' : 'http');
    const port = Number(import.meta.env.VITE_REVERB_PORT ?? (scheme === 'https' ? 443 : 6001));
    const echo = new Echo({
      broadcaster: 'reverb',
      key,
      Pusher,
      wsHost: import.meta.env.VITE_REVERB_HOST ?? window.location.hostname,
      wsPort: port,
      wssPort: port,
      forceTLS: scheme === 'https',
      enabledTransports: ['ws', 'wss'],
      authEndpoint: `${API_BASE}/broadcasting/auth`,
      auth: { headers: { 'X-XSRF-TOKEN': readXsrfToken() ?? '', Accept: 'application/json' } },
    });
    echo.private(`users.${userId}`).listen('.resource.changed', (event) => handleRealtimeEvent(event));
    leave = () => { echo.leave(`users.${userId}`); echo.disconnect(); };
  } catch (error) {
    console.warn('Tiempo real no disponible; se recargará al volver a la ventana y tras cada cambio.', error);
  }
  return () => { closed = true; leave(); };
}

/** Conecta y desconecta el canal según la sesión. Devuelve la baja. */
export function startRealtime() {
  const off = onApiSessionChange((user) => {
    const userId = user?.id ?? null;
    if (current?.userId === userId) return;
    current?.close();
    current = null;
    if (!userId) return;
    const entry = { userId, close: () => {} };
    current = entry;
    connect(userId).then((close) => {
      if (current === entry) entry.close = close;
      else close();
    });
  });
  return () => { off(); current?.close(); current = null; };
}
