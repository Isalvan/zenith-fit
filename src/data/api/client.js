/**
 * Cliente HTTP de aether-backend: sesión de primera parte (Sanctum con cookies).
 *
 * - GET /sanctum/csrf-cookie antes de la primera escritura (deja XSRF-TOKEN).
 * - Toda petición no GET lleva X-XSRF-TOKEN (sin ella el backend responde 419).
 * - credentials: 'include' y Accept: application/json siempre.
 *
 * En desarrollo, el proxy de Vite sirve /api, /sanctum y /broadcasting desde el
 * mismo origen, así que la base por defecto es relativa. VITE_API_BASE_URL permite
 * apuntar a otro origen (que tendrá que estar en CORS y SANCTUM_STATEFUL_DOMAINS).
 */
export const API_BASE = (import.meta.env?.VITE_API_BASE_URL || '').replace(/\/$/, '');
export const API_PREFIX = '/api/v1';

export class ApiError extends Error {
  constructor(status, body, message) {
    super(message || body?.message || `HTTP ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
    this.errors = body?.errors || null;
    // Compatibilidad con el código que mira error.code de Firestore.
    this.code = codeForStatus(status);
  }
}

export function codeForStatus(status) {
  if (status === 401) return 'unauthenticated';
  if (status === 403) return 'permission-denied';
  if (status === 404) return 'not-found';
  if (status === 409) return 'aborted';
  if (status === 419) return 'csrf-mismatch';
  if (status === 422) return 'invalid-argument';
  if (status === 423) return 'resource-exhausted';
  if (status === 429) return 'resource-exhausted';
  if (status >= 500) return 'unavailable';
  return 'unknown';
}

export function readXsrfToken(cookie = globalThis.document?.cookie || '') {
  const match = cookie.split(/;\s*/).find((part) => part.startsWith('XSRF-TOKEN='));
  return match ? decodeURIComponent(match.slice('XSRF-TOKEN='.length)) : null;
}

let csrfPromise = null;

export function ensureCsrfCookie({ force = false, fetchImpl = globalThis.fetch } = {}) {
  if (!force && readXsrfToken()) return Promise.resolve();
  if (!csrfPromise || force) {
    csrfPromise = fetchImpl(`${API_BASE}/sanctum/csrf-cookie`, {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    }).then((res) => {
      if (!res.ok && res.status !== 204) throw new ApiError(res.status, null, 'No se pudo preparar la sesión.');
    }).finally(() => { csrfPromise = null; });
  }
  return csrfPromise;
}

function buildUrl(path, query) {
  const url = path.startsWith('/sanctum') || path.startsWith('/broadcasting') || path.startsWith(API_PREFIX)
    ? `${API_BASE}${path}`
    : `${API_BASE}${API_PREFIX}${path}`;
  if (!query) return url;
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    params.set(key, String(value));
  });
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

async function parseBody(res) {
  if (res.status === 204) return null;
  const text = await res.text();
  if (!text) return null;
  try { return JSON.parse(text); } catch { return { message: text }; }
}

/*
 * Lecturas compartidas: varias pantallas leen lo mismo a la vez (ajustes, plan, rutinas…)
 * y cada una lanzaba su propio GET. Un GET idéntico en curso, o resuelto hace menos de
 * GET_REUSE_MS, se reutiliza. Cualquier escritura vacía la caché para que lo siguiente
 * que se lea ya incluya el cambio.
 */
export const GET_REUSE_MS = 1500;
const recentGets = new Map(); // url → { promise, at }

export function clearGetCache() {
  recentGets.clear();
}

/**
 * Petición genérica. Devuelve el cuerpo JSON completo ({ data, meta, ... }).
 * Reintenta una vez ante 419 (cookie CSRF caducada).
 */
export async function apiRequest(method, path, options = {}) {
  const { query, fetchImpl = globalThis.fetch } = options;
  if (method.toUpperCase() !== 'GET') {
    clearGetCache();
    return sendRequest(method, path, options);
  }
  // Solo se comparte con el fetch real del navegador: las pruebas que inyectan uno ven cada llamada.
  if (fetchImpl !== globalThis.fetch) return sendRequest(method, path, options);
  const url = buildUrl(path, query);
  const now = Date.now();
  const cached = recentGets.get(url);
  // Cada lector recibe su copia: así nadie modifica el resultado que ve otro.
  if (cached && (cached.at === null || now - cached.at < GET_REUSE_MS)) return cached.promise.then(copy);
  const entry = { promise: null, at: null };
  entry.promise = sendRequest(method, path, options).then((result) => {
    entry.at = Date.now();
    return result;
  }, (error) => {
    if (recentGets.get(url) === entry) recentGets.delete(url);
    throw error;
  });
  recentGets.set(url, entry);
  return entry.promise.then(copy);
}

const copy = (value) => (value === null || typeof value !== 'object' ? value : structuredClone(value));

async function sendRequest(method, path, { body, query, fetchImpl = globalThis.fetch, retryCsrf = true, keepalive = false } = {}) {
  const upper = method.toUpperCase();
  const headers = { Accept: 'application/json' };
  if (upper !== 'GET' && upper !== 'HEAD') {
    await ensureCsrfCookie({ fetchImpl });
    const token = readXsrfToken();
    if (token) headers['X-XSRF-TOKEN'] = token;
  }
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetchImpl(buildUrl(path, query), {
    method: upper,
    credentials: 'include',
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    ...(keepalive ? { keepalive: true } : {}),
  });

  if (res.status === 419 && retryCsrf) {
    await ensureCsrfCookie({ force: true, fetchImpl });
    return sendRequest(method, path, { body, query, fetchImpl, retryCsrf: false, keepalive });
  }

  const parsed = await parseBody(res);
  if (!res.ok) {
    const error = new ApiError(res.status, parsed);
    if (res.status === 401) globalThis.window?.dispatchEvent(new CustomEvent('zenith:api-unauthenticated'));
    throw error;
  }
  return parsed;
}

export const api = {
  get: (path, query, opts) => apiRequest('GET', path, { ...opts, query }),
  post: (path, body, opts) => apiRequest('POST', path, { ...opts, body }),
  put: (path, body, opts) => apiRequest('PUT', path, { ...opts, body }),
  patch: (path, body, opts) => apiRequest('PATCH', path, { ...opts, body }),
  delete: (path, opts) => apiRequest('DELETE', path, opts),
};

/** Recorre todas las páginas de un listado paginado ({ data, meta.last_page }). */
export async function getAllPages(path, query = {}, { perPage = 100, maxPages = 200 } = {}) {
  const out = [];
  let page = 1;
  for (;;) {
    const res = await api.get(path, { ...query, per_page: perPage, page });
    out.push(...(res?.data || []));
    const last = res?.meta?.last_page ?? 1;
    if (page >= last || page >= maxPages) break;
    page++;
  }
  return out;
}

/** Primer mensaje de validación legible de un 422, o el mensaje general. */
export function apiErrorMessage(error, fallback = 'No se pudo completar la operación.') {
  if (!(error instanceof ApiError)) return fallback;
  if (error.errors) {
    const first = Object.values(error.errors).flat()[0];
    if (first) return first;
  }
  if (error.status === 403) return 'Zenith no está activado para esta cuenta en el backend.';
  return error.body?.message || fallback;
}
