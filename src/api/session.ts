/**
 * Sesión contra aether-backend (cookies de Sanctum). En la web Google es una redirección al
 * backend; en la app Android, Credential Manager da un ID token que se envía a /auth/google/id-token.
 */
import { api, ApiError, API_BASE, API_PREFIX, ensureCsrfCookie, isNetworkError } from './client'
import { isNativeApp } from '../native/platform'

export interface User {
  id: string
  name: string
  email: string
}
export const LAST_USER = 'zenith-fit.api.user'
const CLOSING = 'zenith-fit.api.closing'
const RETURN = 'zenith-fit.returnAfterLogin'

export function lastUser(): User | null {
  try {
    const u = JSON.parse(localStorage.getItem(LAST_USER) || 'null')
    return u?.id ? u : null
  } catch {
    return null
  }
}
function rememberUser(u: User | null) {
  if (u) localStorage.setItem(LAST_USER, JSON.stringify(u))
  else localStorage.removeItem(LAST_USER)
}

const toUser = (u: Record<string, string> | null | undefined): User | null =>
  u?.id ? { id: u.id, name: u.name || u.email || 'Atleta', email: u.email || '' } : null

export type Who = { user: User | null; offline: boolean }

/** Con una cuenta ya en el dispositivo, abrir la app no espera más que esto a una red que no responde. */
export const START_TIMEOUT = 5_000

/** Quién tiene sesión. Sin red se entra con la última cuenta del dispositivo. */
export async function whoAmI(): Promise<Who> {
  try {
    await finishLogout()
    const res = await api.get('/auth/me', undefined, lastUser() ? START_TIMEOUT : undefined)
    const user = toUser(res?.user)
    rememberUser(user)
    return { user, offline: false }
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      rememberUser(null)
      return { user: null, offline: false }
    }
    if (isNetworkError(error)) return { user: lastUser(), offline: true }
    throw error
  }
}

/** Activa Zenith para la cuenta si aún no lo está (403 → POST /applications/zenith/activation). */
export async function ensureZenith(timeout?: number) {
  try {
    await api.get('/zenith/settings', undefined, timeout)
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 403) throw error
    await api.post('/applications/zenith/activation')
  }
}

type CatalogApp = { key?: string; frontend_url?: string }
const catalog = async (): Promise<CatalogApp[]> => (await api.get('/applications')).data

/** Un 403 de Zenith también puede ser otra cosa (p. ej. un ejercicio del sistema): manda el catálogo de la cuenta. */
export const zenithRemoved = async () => !(await catalog()).some((a) => a.key === 'zenith')

/** Dirección del Hub: la del catálogo (aether-hub) o, si no la hay, VITE_AETHER_HUB_URL. */
export async function hubUrl(): Promise<string> {
  try {
    const hub = (await catalog()).find((a) => a.key === 'aether-hub')
    if (hub?.frontend_url) return hub.frontend_url
  } catch {
    /* Sin catálogo queda la alternativa de la compilación. */
  }
  const env = (import.meta as { env?: Record<string, string | undefined> }).env ?? {}
  return env.VITE_AETHER_HUB_URL || ''
}

/** Google vuelve a la portada de esta app (debe estar en AETHER_GOOGLE_RETURN_URLS del backend). */
export const googleRedirectUrl = (base: string, origin: string) =>
  `${base}${API_PREFIX}/auth/google/redirect?intent=login&return=${encodeURIComponent(`${origin}/`)}`

export async function loginWithGoogle(): Promise<User | null> {
  // Entrar de nuevo anula el cierre que quedó a medias: no debe cerrar la sesión nueva.
  if (closing()) {
    await finishLogout().catch(() => {})
    localStorage.removeItem(CLOSING)
  }
  if (isNativeApp()) {
    const { nativeGoogleIdToken } = await import('../native/googleSignIn')
    const idToken = await nativeGoogleIdToken()
    await ensureCsrfCookie(true)
    await api.post('/auth/google/id-token', { id_token: idToken, intent: 'login' })
    return (await whoAmI()).user
  }
  // Google vuelve siempre a la portada: la pantalla de consentimiento del MCP perdería su dirección.
  if (location.pathname.endsWith('/mcp-authorize')) sessionStorage.setItem(RETURN, location.href)
  location.assign(googleRedirectUrl(API_BASE, location.origin))
  return null
}

/** Tras entrar con Google, vuelve a la pantalla que lo pidió (solo del mismo origen). Devuelve si navega. */
export function resumeAfterLogin() {
  const target = sessionStorage.getItem(RETURN)
  sessionStorage.removeItem(RETURN)
  if (!target) return false
  try {
    const url = new URL(target)
    if (url.origin !== location.origin || !url.pathname.endsWith('/mcp-authorize') || url.href === location.href)
      return false
    location.replace(url.href)
    return true
  } catch {
    return false
  }
}

async function closeSession() {
  try {
    await api.post('/auth/logout', undefined, START_TIMEOUT)
  } catch (error) {
    if (!(error instanceof ApiError) || ![401, 419].includes(error.status)) throw error
  }
}

/** Se cerró sesión sin conexión y falta decírselo al servidor. */
export const closing = () => !!localStorage.getItem(CLOSING)

/** Termina de cerrar en el servidor (y con él en las demás apps) lo que se cerró sin conexión. */
export async function finishLogout() {
  if (!closing()) return
  await closeSession()
  localStorage.removeItem(CLOSING)
}

/** Sin conexión se sale igual de este dispositivo y el resto se cierra al volver (ZENITH-SIN-CONEXION-3). */
export async function logout() {
  try {
    await closeSession()
  } catch (error) {
    if (!isNetworkError(error)) throw error
    localStorage.setItem(CLOSING, '1')
  }
  rememberUser(null)
  if (isNativeApp()) {
    const { signOutOfGoogle } = await import('../native/googleSignIn')
    await signOutOfGoogle()
  }
}

/** Resultado de volver de Google (?google=ok|error&code=…). Limpia la dirección. */
export function loginReturn(): string {
  const params = new URLSearchParams(location.search)
  const google = params.get('google')
  if (!google) return ''
  const code = params.get('code') || ''
  ;['google', 'action', 'code'].forEach((k) => params.delete(k))
  const qs = params.toString()
  history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash)
  if (google === 'ok') return ''
  const messages: Record<string, string> = {
    not_allowed: 'Esta cuenta no tiene acceso a Zenith.',
    not_configured: 'El acceso con Google no está configurado en el servidor.',
    unauthenticated: 'La sesión con Google ha caducado. Vuelve a intentarlo.',
    provider_error: 'Google no ha completado el acceso. Vuelve a intentarlo.',
  }
  return messages[code] || 'No se pudo completar el acceso con Google.'
}
