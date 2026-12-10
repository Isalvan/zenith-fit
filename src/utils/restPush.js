import { authSession } from '../data/session';
import { PUSH_API_URL } from './pushConfig';
import { isPushSupported } from './pushSubscription';
import { isApiMode } from '../data/source';
import { api } from '../data/api/client';
import { isNativeApp } from '../native/platform';

// En la app Android el aviso es una notificación local del móvil: sin red y sin servidor.
const nativeAlarm = () => import('../native/restAlarm');

const queues = new Map();
const keyFor = uid => `zenith-rest-fireAt:${uid}`;
const warn = () => console.warn('No se pudo actualizar la alarma del descanso.');
function read(uid) {
  try { return Number(sessionStorage.getItem(keyFor(uid))) || null; } catch { return null; }
}
function remember(uid, fireAt) {
  try {
    if (fireAt === null) sessionStorage.removeItem(keyFor(uid));
    else sessionStorage.setItem(keyFor(uid), String(fireAt));
  } catch { /* El almacenamiento puede estar bloqueado. */ }
}
function enqueue(uid, task) {
  const next = (queues.get(uid) || Promise.resolve()).then(task).catch(warn);
  queues.set(uid, next);
  void next.then(() => { if (queues.get(uid) === next) queues.delete(uid); });
  return next;
}
/** Con la API: PUT /zenith/push/rest programa (sustituye la anterior) y DELETE cancela. */
async function sendWithApi(path, data, isCurrent) {
  if (!isCurrent()) return false;
  if (path === '/cancel') {
    await api.delete('/zenith/push/rest', { keepalive: true });
    return true;
  }
  if (data.fireAt < Date.now() + 5000) {
    await api.delete('/zenith/push/rest', { keepalive: true });
    return false;
  }
  await api.put('/zenith/push/rest', {
    fire_at: new Date(data.fireAt).toISOString(),
    exercise_name: String(data.exerciseName || '').slice(0, 120),
    target_seconds: Math.max(0, Math.min(900, Math.round(Number(data.targetSeconds) || 0))),
  }, { keepalive: true });
  return true;
}

async function post(user, path, data = {}, isCurrent = () => true) {
  if (isApiMode()) {
    const sent = await sendWithApi(path, data, isCurrent);
    if (path === '' && !sent && isCurrent()) remember(user.uid, null);
    return sent;
  }
  const idToken = await user.getIdToken();
  if (!isCurrent()) return false;
  // El token puede tardar en renovarse; volver a comprobar antes de enviar.
  if (path === '' && data.fireAt < Date.now() + 5000) {
    await post(user, '/cancel');
    remember(user.uid, null);
    return false;
  }
  if (!PUSH_API_URL.startsWith('https://')) throw new Error('Worker sin configurar');
  const response = await fetch(`${PUSH_API_URL.replace(/\/$/, '')}/push/rest${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken, ...data }), keepalive: true
  });
  if (!response.ok) throw new Error('Error de alarma');
  return true;
}

export function cancelRestPush() {
  if (isNativeApp()) return nativeAlarm().then((m) => m.cancelNativeRestAlarm()).catch(warn);
  const user = authSession.currentUser;
  if (!user) return Promise.resolve();
  return enqueue(user.uid, async () => {
    await post(user, '/cancel');
    remember(user.uid, null);
  });
}

export function createRestPushController() {
  let timer;
  let version = 0;
  let requested = false;
  let lastFireAt = null;
  let pending = 0;
  const clear = () => { clearTimeout(timer); version++; };
  const cancel = (force = true) => {
    clear();
    const user = authSession.currentUser;
    if (!user || (!force && !requested && !lastFireAt && !read(user.uid))) return;
    requested = false;
    lastFireAt = null;
    return cancelRestPush();
  };
  return {
    update({ enabled, active, completedAt, targetSeconds, exerciseName }) {
      clear();
      const user = authSession.currentUser;
      const fireAt = completedAt + targetSeconds * 1000;
      if (!enabled || !active || completedAt === null || fireAt < Date.now() + 5000 || fireAt > Date.now() + 900_000) {
        cancel(false);
        return;
      }
      if (user && isNativeApp()) {
        if (lastFireAt === fireAt) return;
        const revision = version;
        timer = setTimeout(() => {
          if (revision !== version) return;
          requested = true;
          void nativeAlarm()
            .then((m) => m.scheduleNativeRestAlarm({ fireAt, exerciseName, targetSeconds }))
            .then((scheduled) => { if (scheduled && revision === version) lastFireAt = fireAt; })
            .catch(warn);
        }, 300);
        return;
      }
      if (!user || !isPushSupported() || Notification.permission !== 'granted') {
        cancel(false);
        return;
      }
      if (pending === 0 && (lastFireAt === fireAt || read(user.uid) === fireAt)) return;
      const revision = version;
      timer = setTimeout(() => {
        requested = true;
        pending++;
        void enqueue(user.uid, async () => {
          try {
            const registration = await navigator.serviceWorker.ready;
            const subscription = await registration.pushManager.getSubscription();
            if (revision !== version || authSession.currentUser?.uid !== user.uid) return;
            if (!subscription || Notification.permission !== 'granted' || fireAt < Date.now() + 5000) {
              await post(user, '/cancel');
              remember(user.uid, null);
              lastFireAt = null;
              return;
            }
            const sent = await post(user, '', { fireAt, exerciseName, targetSeconds },
              () => revision === version && authSession.currentUser?.uid === user.uid);
            if (!sent) return;
            lastFireAt = fireAt;
            remember(user.uid, fireAt);
          } finally {
            pending--;
          }
        });
      }, 800);
    },
    cancel,
    // Al salir o recargar se conserva la alarma ya enviada.
    dispose: clear
  };
}
