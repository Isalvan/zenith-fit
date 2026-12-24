/**
 * Cliente HTTP de aether-backend: sesión de primera parte (Sanctum con cookies).
 *
 * - GET /sanctum/csrf-cookie antes de la primera escritura (deja la cookie XSRF).
 * - Toda petición no GET lleva X-XSRF-TOKEN (sin ella el backend responde 419).
 * - credentials: 'include' y Accept: application/json siempre.
 *
 * En desarrollo el proxy de Vite sirve /api, /sanctum y /broadcasting desde el mismo
 * origen, así que la base por defecto es relativa. VITE_API_BASE_URL apunta a otro
 * origen (que tendrá que estar en CORS y en SANCTUM_STATEFUL_DOMAINS).
 */
import { noticeResponse } from './access'

const env = (import.meta as { env?: Record<string, string | undefined> }).env ?? {}
export const API_BASE = (env.VITE_API_BASE_URL || '').replace(/\/$/, '')
export const API_PREFIX = '/api/v1'
// Nombre de la cookie CSRF del backend (SESSION_XSRF_COOKIE): el sandbox usa otro para no pisar la de producción.
export const XSRF_COOKIE_NAME = env.VITE_XSRF_COOKIE_NAME || 'XSRF-TOKEN'

type Body = Record<string, unknown> | unknown[] | null

export class ApiError extends Error {
  status: number
  body: { message?: string; errors?: Record<string, string[]> } | null
  path = ''
  constructor(status: number, body: ApiError['body'], message?: string) {
    super(message || body?.message || `HTTP ${status}`)
    this.name = 'ApiError'
    this.status = status
    this.body = body
  }
  get errors() {
    return this.body?.errors ?? null
  }
}

/** Fallo de red (sin conexión, CORS, servidor caído): el envío se reintenta más tarde. */
export const isNetworkError = (e: unknown) =>
  e instanceof TypeError || (e instanceof ApiError && (e.status === 0 || e.status >= 500 || e.status === 429))

export function readXsrfToken(cookie = globalThis.document?.cookie || '', name = XSRF_COOKIE_NAME) {
  const match = cookie.split(/;\s*/).find((part) => part.startsWith(`${name}=`))
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null
}

let csrf: Promise<void> | null = null
export function ensureCsrfCookie(force = false, timeout = TIMEOUT) {
  if (!force && readXsrfToken()) return Promise.resolve()
  if (!csrf || force) {
    csrf = fetch(`${API_BASE}/sanctum/csrf-cookie`, {
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(timeout),
    })
      .catch((e) => {
        throw e instanceof DOMException ? new ApiError(0, null, 'El servidor no responde.') : e
      })
      .then((res) => {
        if (!res.ok && res.status !== 204) throw new ApiError(res.status, null, 'No se pudo preparar la sesión.')
      })
      .finally(() => {
        csrf = null
      })
  }
  return csrf
}

export function url(path: string, query?: Record<string, unknown>) {
  const base = /^\/(sanctum|broadcasting|api\/)/.test(path) ? `${API_BASE}${path}` : `${API_BASE}${API_PREFIX}${path}`
  const params = new URLSearchParams()
  Object.entries(query || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') params.set(k, String(v))
  })
  const qs = params.toString()
  return qs ? `${base}?${qs}` : base
}

async function parse(res: Response) {
  if (res.status === 204) return null
  const text = await res.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return { message: text }
  }
}

/** Sin respuesta en este tiempo la petición se corta y cuenta como falta de red. */
export const TIMEOUT = 60_000

export interface Options {
  timeout?: number
  body?: Body
  query?: Record<string, unknown>
  keepalive?: boolean
  retryCsrf?: boolean
}

/** Petición genérica: devuelve el cuerpo JSON completo ({ data, meta… }). Reintenta una vez ante 419. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function request(method: string, path: string, opts: Options = {}): Promise<any> {
  const upper = method.toUpperCase()
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (upper !== 'GET') {
    await ensureCsrfCookie(false, opts.timeout)
    const token = readXsrfToken()
    if (token) headers['X-XSRF-TOKEN'] = token
  }
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(new ApiError(0, null, 'El servidor no responde.')), opts.timeout ?? TIMEOUT)
  let res: Response
  let parsed
  try {
    res = await fetch(url(path, opts.query), {
      method: upper,
      credentials: 'include',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: abort.signal,
      ...(opts.keepalive ? { keepalive: true } : {}),
    })
    if (res.status !== 419 || opts.retryCsrf === false) parsed = await parse(res)
  } finally {
    clearTimeout(timer)
  }
  if (res.status === 419 && opts.retryCsrf !== false) {
    await ensureCsrfCookie(true)
    return request(method, path, { ...opts, retryCsrf: false })
  }
  if (!res.ok) {
    const error = new ApiError(res.status, parsed)
    error.path = path
    noticeResponse(res.status, path)
    if (res.status === 401) globalThis.window?.dispatchEvent(new CustomEvent('zenith:unauthenticated'))
    throw error
  }
  // El código (200 = ya existía con ese id, 201 = creado) va aparte para no mezclarse con el cuerpo.
  if (parsed && typeof parsed === 'object') Object.defineProperty(parsed, 'status', { value: res.status })
  return parsed
}

export const api = {
  get: (path: string, query?: Record<string, unknown>, timeout?: number) => request('GET', path, { query, timeout }),
  post: (path: string, body?: Body, timeout?: number) => request('POST', path, { body, timeout }),
  put: (path: string, body?: Body, keepalive = false) => request('PUT', path, { body, keepalive }),
  patch: (path: string, body?: Body) => request('PATCH', path, { body }),
  delete: (path: string, body?: Body, keepalive = false) => request('DELETE', path, { body, keepalive }),
}

/** Recorre todas las páginas de un listado ({ data, meta.last_page }). */
export async function allPages<T = Record<string, unknown>>(
  path: string,
  query: Record<string, unknown> = {},
  perPage = 100,
): Promise<T[]> {
  const out: T[] = []
  for (let page = 1; page <= 500; page++) {
    const res = await api.get(path, { ...query, per_page: perPage, page })
    out.push(...((res?.data as T[]) || []))
    if (page >= (res?.meta?.last_page ?? 1)) break
  }
  return out
}

/** Primer mensaje legible de un error de la API. */
export function errorMessage(error: unknown, fallback = 'No se pudo completar la operación.') {
  if (!(error instanceof ApiError)) return fallback
  const first = error.errors && Object.values(error.errors).flat()[0]
  if (first) return first
  if (error.status === 403) return 'Zenith no está activado para esta cuenta.'
  return error.body?.message || fallback
}
