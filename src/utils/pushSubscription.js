import { deleteDoc, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { VAPID_PUBLIC_KEY } from './pushConfig';
import { isApiMode } from '../data/source';
import { api } from '../data/api/client';

export function isPushSupported() {
  return typeof navigator !== 'undefined' && 'serviceWorker' in navigator
    && typeof window !== 'undefined' && 'PushManager' in window && 'Notification' in window;
}

export const getTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export async function pushDeviceId(endpoint) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
}

function applicationServerKey(publicKey = VAPID_PUBLIC_KEY) {
  if (!publicKey || publicKey === 'REPLACE_WITH_VAPID_PUBLIC_KEY') throw new Error('Falta configurar la clave pública VAPID.');
  const base64 = publicKey.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')), c => c.charCodeAt(0));
}

export async function subscribeToPush(uid) {
  if (!uid) throw new Error('Se requiere una sesión activa.');
  if (!isPushSupported()) throw new Error('Este navegador no admite notificaciones.');
  const registration = await navigator.serviceWorker.ready;
  if (isApiMode()) return subscribeWithApi(registration);
  const subscription = await registration.pushManager.getSubscription()
    || await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: applicationServerKey() });
  const data = subscription.toJSON();
  const ref = doc(db, 'push_subscriptions', uid, 'devices', await pushDeviceId(data.endpoint));
  const previous = await getDoc(ref);
  await setDoc(ref, {
    endpoint: data.endpoint, keys: { p256dh: data.keys.p256dh, auth: data.keys.auth },
    userAgent: navigator.userAgent.slice(0, 300),
    createdAt: previous.exists() ? previous.data().createdAt : serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  return subscription;
}

export async function unsubscribeFromPush(uid) {
  if (!uid) throw new Error('Se requiere una sesión activa.');
  if (!isPushSupported()) return;
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return;
  if (isApiMode()) {
    await api.delete('/zenith/push/subscriptions', { body: { endpoint: subscription.endpoint } });
    await subscription.unsubscribe();
    return;
  }
  await deleteDoc(doc(db, 'push_subscriptions', uid, 'devices', await pushDeviceId(subscription.endpoint)));
  await subscription.unsubscribe();
}

/** Con la API: la clave pública la da el backend y el dispositivo se registra en /zenith/push. */
async function subscribeWithApi(registration) {
  const config = (await api.get('/zenith/push/config'))?.data;
  if (!config?.enabled) throw new Error('Las notificaciones push no están configuradas en el servidor.');
  const subscription = await registration.pushManager.getSubscription()
    || await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: applicationServerKey(config.vapid_public_key) });
  const data = subscription.toJSON();
  await api.put('/zenith/push/subscriptions', {
    endpoint: data.endpoint, keys: { p256dh: data.keys.p256dh, auth: data.keys.auth },
    user_agent: navigator.userAgent.slice(0, 300),
  });
  return subscription;
}

/** Notificación de prueba a todos los dispositivos de la cuenta: { sent, failed, removed }. */
export async function sendTestPushWithApi() {
  return (await api.post('/zenith/push/test', {}))?.data || { sent: 0, failed: 0, removed: 0 };
}
