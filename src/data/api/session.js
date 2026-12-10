/**
 * Sesión contra aether-backend. Expone un usuario con la misma forma mínima que
 * usa la app con Firebase ({ uid, email, displayName }), para que los componentes
 * no tengan que distinguir la fuente.
 */
import {
  api, ApiError, ensureCsrfCookie, API_BASE, API_PREFIX, advanceApiSessionRevision, getApiSessionRevision,
} from './client';
import { isNativeApp } from '../../native/platform';

let currentUser = null;
let resolved = false;
const listeners = new Set();

export const toSessionUser = (user) => (user ? {
  uid: user.id,
  id: user.id,
  email: user.email,
  displayName: user.name || user.email,
  photoURL: null,
  source: 'api',
} : null);

function emit(user, { endSession = false } = {}) {
  if (endSession || user?.uid !== currentUser?.uid) {
    advanceApiSessionRevision();
    accessChecked = null;
    accessPromise = null;
    refreshPromise = null;
  }
  currentUser = user;
  resolved = true;
  listeners.forEach((listener) => {
    try { listener(user); } catch (error) { console.error(error); }
  });
}

export const getApiUser = () => currentUser;
export const isApiSessionResolved = () => resolved;

export function onApiSessionChange(listener) {
  listeners.add(listener);
  if (resolved) listener(currentUser);
  return () => listeners.delete(listener);
}

let accessChecked = null; // id de la cuenta ya comprobada
let accessPromise = null;

/** Comprueba que Zenith está disponible y activado para la cuenta; lo activa si hace falta. */
export async function ensureZenithAccess() {
  const uid = currentUser?.id ?? null;
  if (uid && accessChecked === uid) return true;
  if (!accessPromise) {
    const revision = getApiSessionRevision();
    const pending = checkZenithAccess(revision)
      .then((ok) => {
        if (revision === getApiSessionRevision()) accessChecked = uid;
        return ok;
      })
      .finally(() => { if (accessPromise === pending) accessPromise = null; });
    accessPromise = pending;
  }
  return accessPromise;
}

async function checkZenithAccess(revision) {
  try {
    await api.get('/zenith/settings');
    return true;
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 403) throw error;
  }
  if (revision !== getApiSessionRevision()) return false;
  // 403: la app no está activada (o no está concedida). Se intenta activar.
  await api.post('/applications/zenith/activation');
  if (revision !== getApiSessionRevision()) return false;
  await api.get('/zenith/settings');
  return true;
}

let refreshPromise = null;

/** Pregunta al backend quién hay en sesión. Las llamadas simultáneas comparten petición. */
export function refreshApiSession() {
  if (!refreshPromise) {
    const pending = doRefresh(getApiSessionRevision())
      .finally(() => { if (refreshPromise === pending) refreshPromise = null; });
    refreshPromise = pending;
  }
  return refreshPromise;
}

async function doRefresh(revision) {
  try {
    const res = await api.get('/auth/me');
    if (revision !== getApiSessionRevision()) return currentUser;
    const user = toSessionUser(res?.user);
    if (user && resumeAfterLogin()) return user;
    emit(user);
    return user;
  } catch (error) {
    if (revision !== getApiSessionRevision()) return currentUser;
    if (error instanceof ApiError && error.status === 401) {
      emit(null);
      return null;
    }
    // Backend caído: sin sesión, pero se informa al llamador.
    emit(null);
    throw error;
  }
}

export async function loginWithPassword(email, password) {
  await ensureCsrfCookie({ force: true });
  const res = await api.post('/auth/login', { email, password });
  const user = toSessionUser(res?.user);
  emit(user);
  return user;
}

/** Google es un flujo de redirección (no hay popup): se navega al backend. */
export function googleRedirectUrl() {
  return `${API_BASE}${API_PREFIX}/auth/google/redirect`;
}

const RETURN_KEY = 'zenith.returnAfterLogin';

// Google vuelve siempre a la misma URL: la pantalla de consentimiento del MCP perdería su query.
// En la app Android no hay redirección: Android da un ID token y la sesión se abre aquí mismo.
export async function startGoogleLogin() {
  if (isNativeApp()) {
    const { nativeGoogleIdToken } = await import('../../native/googleSignIn');
    const idToken = await nativeGoogleIdToken();
    await ensureCsrfCookie({ force: true });
    await api.post('/auth/google/id-token', { id_token: idToken, intent: 'login' });
    return refreshApiSession();
  }
  try {
    if (globalThis.location?.pathname === '/mcp-authorize') globalThis.sessionStorage?.setItem(RETURN_KEY, globalThis.location.href);
  } catch { /* Sin almacenamiento */ }
  globalThis.location.assign(googleRedirectUrl());
}

/** Tras entrar con Google, vuelve a la pantalla que lo pidió (solo del mismo origen). Devuelve si navega. */
export function resumeAfterLogin() {
  let target = null;
  try {
    target = globalThis.sessionStorage?.getItem(RETURN_KEY);
    globalThis.sessionStorage?.removeItem(RETURN_KEY);
  } catch { return false; }
  if (!target) return false;
  try {
    const url = new URL(target);
    if (url.origin !== globalThis.location.origin || url.pathname !== '/mcp-authorize' || url.href === globalThis.location.href) return false;
    globalThis.location.replace(url.href);
    return true;
  } catch {
    return false;
  }
}

export async function logoutApi() {
  const revision = getApiSessionRevision();
  const path = '/auth/logout';
  try {
    await api.post(path);
  } catch (error) {
    if (!(error instanceof ApiError) || error.path !== path || ![401, 419].includes(error.status)) throw error;
  }
  if (revision === getApiSessionRevision()) emit(null, { endSession: true });
  else if (currentUser) throw new Error('La sesión de Zenith ha cambiado.');
}

if (typeof window !== 'undefined') {
  window.addEventListener('zenith:api-unauthenticated', () => {
    if (currentUser) emit(null);
  });
}
