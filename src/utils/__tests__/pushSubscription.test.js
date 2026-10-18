import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../firebase', () => ({ db: {} }));
vi.mock('../pushConfig', () => ({ VAPID_PUBLIC_KEY: 'BAECAwQFBgcICQoLDA0ODw' }));
vi.mock('firebase/firestore', () => ({
  doc: vi.fn((...args) => args.slice(1).join('/')),
  getDoc: vi.fn(), setDoc: vi.fn(), deleteDoc: vi.fn(), serverTimestamp: vi.fn(() => 'SERVER_TIME')
}));

import { deleteDoc, getDoc, setDoc } from 'firebase/firestore';
import { isPushSupported, pushDeviceId, subscribeToPush, unsubscribeFromPush } from '../pushSubscription';

const endpoint = 'https://push.example.net/device/1';
let subscription, manager;

beforeEach(() => {
  vi.clearAllMocks();
  subscription = {
    endpoint, toJSON: () => ({ endpoint, keys: { p256dh: 'public-key', auth: 'auth-secret' } }),
    unsubscribe: vi.fn().mockResolvedValue(true)
  };
  manager = { getSubscription: vi.fn().mockResolvedValue(null), subscribe: vi.fn().mockResolvedValue(subscription) };
  vi.stubGlobal('window', { PushManager: function () {}, Notification: function () {} });
  vi.stubGlobal('navigator', { userAgent: 'Browser', serviceWorker: { ready: Promise.resolve({ pushManager: manager }) } });
  getDoc.mockResolvedValue({ exists: () => false });
  setDoc.mockResolvedValue();
  deleteDoc.mockResolvedValue();
});

describe('suscripciones push del cliente', () => {
  it('detecta soporte sin acceder a APIs ausentes', () => {
    expect(isPushSupported()).toBe(true);
    vi.stubGlobal('window', {});
    expect(isPushSupported()).toBe(false);
    vi.stubGlobal('navigator', {});
    expect(isPushSupported()).toBe(false);
  });
  it('usa los primeros 40 hex de SHA-256 del endpoint', async () => {
    expect(await pushDeviceId('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a3');
  });
  it('espera al SW, crea una suscripción con VAPID y guarda el documento exacto', async () => {
    expect(await subscribeToPush('user-1')).toBe(subscription);
    expect(manager.subscribe).toHaveBeenCalledExactlyOnceWith({ userVisibleOnly: true, applicationServerKey: expect.any(Uint8Array) });
    expect(setDoc).toHaveBeenCalledExactlyOnceWith(`push_subscriptions/user-1/devices/${await pushDeviceId(endpoint)}`, {
      endpoint, keys: { p256dh: 'public-key', auth: 'auth-secret' }, userAgent: 'Browser', createdAt: 'SERVER_TIME', updatedAt: 'SERVER_TIME'
    });
  });
  it('reutiliza la suscripción existente y conserva createdAt, limitando userAgent', async () => {
    manager.getSubscription.mockResolvedValue(subscription);
    getDoc.mockResolvedValue({ exists: () => true, data: () => ({ createdAt: 'ORIGINAL_TIME' }) });
    navigator.userAgent = 'a'.repeat(500);
    await subscribeToPush('user-1');
    expect(manager.subscribe).not.toHaveBeenCalled();
    expect(setDoc).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ createdAt: 'ORIGINAL_TIME', userAgent: 'a'.repeat(300) }));
  });
  it('borra solo el dispositivo actual y cancela su suscripción', async () => {
    manager.getSubscription.mockResolvedValue(subscription);
    await unsubscribeFromPush('user-1');
    expect(deleteDoc).toHaveBeenCalledExactlyOnceWith(`push_subscriptions/user-1/devices/${await pushDeviceId(endpoint)}`);
    expect(subscription.unsubscribe).toHaveBeenCalledTimes(1);
  });
  it('desactivar sin suscripción no escribe nada', async () => {
    await unsubscribeFromPush('user-1');
    expect(deleteDoc).not.toHaveBeenCalled();
  });
  it('no pierde la suscripción si falla borrar el documento y propaga errores de guardado', async () => {
    manager.getSubscription.mockResolvedValue(subscription);
    deleteDoc.mockRejectedValueOnce(new Error('offline'));
    await expect(unsubscribeFromPush('user-1')).rejects.toThrow('offline');
    expect(subscription.unsubscribe).not.toHaveBeenCalled();
    setDoc.mockRejectedValueOnce(new Error('denied'));
    await expect(subscribeToPush('user-1')).rejects.toThrow('denied');
  });
  it('rechaza la suscripción sin usuario o sin soporte', async () => {
    await expect(subscribeToPush('')).rejects.toThrow('sesión');
    vi.stubGlobal('window', {});
    await expect(subscribeToPush('user-1')).rejects.toThrow('navegador');
  });
});
