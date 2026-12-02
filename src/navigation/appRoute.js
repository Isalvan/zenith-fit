/**
 * Cada pantalla tiene su dirección (/, /rutinas, /historial…), así el botón atrás del
 * navegador o del móvil y una recarga te dejan donde estabas.
 *
 * El historial sigue el patrón de las apps de móvil: una pantalla abierta desde Hoy añade
 * un paso, moverse entre las demás lo reemplaza y volver a Hoy deshace los pasos, así que
 * atrás desde cualquier pestaña lleva a Hoy y desde Hoy sale de la app. El registro de
 * entreno y el de cardio se abren encima de la pantalla en la que estabas: atrás vuelve a ella.
 */

const VIEW_PATHS = {
  dashboard: '/',
  routines: '/rutinas',
  stats: '/analisis',
  weight: '/peso',
  history: '/historial',
  profile: '/perfil',
  export: '/ajustes',
  achievements: '/logros',
  logger: '/entreno',
  cardio: '/cardio',
};

/** Pantallas que se abren encima de otra (un paso más) en vez de sustituirla. */
const OVERLAY_VIEWS = ['logger', 'cardio'];

export const isOverlayView = (view) => OVERLAY_VIEWS.includes(view);

/** La pantalla de una dirección, o null si no es una pantalla de la app (/mcp-authorize…). */
export function parseView(pathname) {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/hoy') return 'dashboard';
  const entry = Object.entries(VIEW_PATHS).find(([, p]) => p === path);
  return entry ? entry[0] : null;
}

export const viewPath = (view) => VIEW_PATHS[view] ?? '/';

const stateDepth = () => {
  const depth = window.history.state?.zenithDepth;
  return typeof depth === 'number' ? depth : undefined;
};

function write(path, depth, mode) {
  const state = { ...(window.history.state ?? {}), zenithDepth: depth };
  const url = `${path}${window.location.search}${window.location.hash}`;
  if (mode === 'push') window.history.pushState(state, '', url);
  else window.history.replaceState(state, '', url);
}

const here = () => window.location.pathname.replace(/\/+$/, '') || '/';

/**
 * Deja Hoy debajo cuando la app se abre directamente en otra pantalla (recarga, enlace),
 * para que atrás vaya primero a Hoy. `view` es la pantalla que la app está enseñando.
 */
export function ensureRouteHistory(view) {
  if (parseView(window.location.pathname) === null && here() !== '/') return;
  if (stateDepth() !== undefined) {
    if (parseView(window.location.pathname) !== view) navigateTo(view);
    return;
  }
  if (view === 'dashboard') {
    write('/', 0, 'replace');
    return;
  }
  write('/', 0, 'replace');
  write(viewPath(view), 1, 'push');
}

let pendingReplace = null;
// Pantalla pedida mientras se deshacían pasos (dos toques seguidos): se aplica al terminar.
let queuedView = null;
let pendingTimer = null;
const listeners = new Set();

function finishUnwind() {
  // Hemos retrocedido a propósito para deshacer pasos: ahora toca la pantalla pedida.
  const { path, depth } = pendingReplace;
  pendingReplace = null;
  clearTimeout(pendingTimer);
  if (here() !== path || stateDepth() !== depth) write(path, depth, 'replace');
  if (queuedView) {
    const view = queuedView;
    queuedView = null;
    navigateTo(view);
  }
}

function onPopState() {
  if (pendingReplace) {
    finishUnwind();
    return;
  }
  const view = parseView(window.location.pathname);
  if (view) listeners.forEach((listener) => listener(view));
}

/** Avisa cuando atrás/adelante lleva a otra pantalla de la app. Devuelve la baja. */
export function onRouteChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Siempre a la escucha, para terminar un retroceso aunque la pantalla que lo pidió ya no esté.
if (typeof window !== 'undefined') window.addEventListener('popstate', onPopState);

/** Pone en la barra de direcciones la pantalla que la app acaba de enseñar. */
export function navigateTo(view) {
  if (pendingReplace) {
    queuedView = view;
    return;
  }
  const path = viewPath(view);
  const depth = stateDepth() ?? 0;
  if (path === here()) {
    if (stateDepth() === undefined) write(path, view === 'dashboard' ? 0 : 1, 'replace');
    return;
  }
  const current = parseView(window.location.pathname);
  let target;
  if (view === 'dashboard') target = 0;
  else if (isOverlayView(view)) target = isOverlayView(current) ? depth : depth + 1;
  else target = 1;

  if (target < depth) {
    pendingReplace = { path, depth: target };
    // Si el navegador no llega a retroceder, la dirección se corrige igualmente.
    pendingTimer = setTimeout(() => { if (pendingReplace) finishUnwind(); }, 1000);
    window.history.go(target - depth);
  } else if (target === depth) {
    write(path, target, 'replace');
  } else {
    write(path, target, 'push');
  }
}

/** Solo para pruebas: olvida un retroceso pendiente. */
export function resetRouteForTests() {
  pendingReplace = null;
  queuedView = null;
  clearTimeout(pendingTimer);
}
