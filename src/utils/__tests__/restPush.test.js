// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../../firebase', () => ({ auth: { currentUser: { uid: 'u1', getIdToken: vi.fn(async () => 'id-token') } } }));
vi.mock('../pushConfig', () => ({ PUSH_API_URL: 'https://push.test' }));
vi.mock('../pushSubscription', () => ({ isPushSupported: vi.fn(() => true) }));
import { auth } from '../../firebase';
import { createRestPushController } from '../restPush';

const now = 1800000000000;
const rest = { enabled: true, active: true, completedAt: now, targetSeconds: 120, exerciseName: 'Press' };
let subscription;
let controller;
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(now); sessionStorage.clear();
  subscription = vi.fn(async () => ({}));
  vi.stubGlobal('Notification', { permission: 'granted' });
  vi.stubGlobal('navigator', { serviceWorker: { ready: Promise.resolve({ pushManager: { getSubscription: subscription } }) } });
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true })));
  auth.currentUser.getIdToken.mockResolvedValue('id-token');
  controller = createRestPushController();
});
afterEach(async () => { controller.dispose(); await vi.runAllTimersAsync(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const advance = ms => vi.advanceTimersByTimeAsync(ms);
const body = (index = 0) => JSON.parse(fetch.mock.calls[index][1].body);
describe('restPush', () => {
  it('espera 800 ms, verifica la suscripción y envía ID token con keepalive', async () => {
    controller.update(rest);
    await advance(799); expect(fetch).not.toHaveBeenCalled();
    await advance(1);
    expect(subscription).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith('https://push.test/push/rest', expect.objectContaining({ keepalive: true, method: 'POST' }));
    expect(body()).toEqual({ idToken: 'id-token', fireAt: now + 120000, exerciseName: 'Press', targetSeconds: 120 });
    expect(sessionStorage.getItem('zenith-rest-fireAt:u1')).toBe(String(now + 120000));
  });
  it('agrupa cambios y reprograma después del envío', async () => {
    controller.update(rest); await advance(400);
    controller.update({ ...rest, targetSeconds: 135 }); await advance(400);
    controller.update({ ...rest, targetSeconds: 150 }); await advance(800);
    expect(fetch).toHaveBeenCalledTimes(1); expect(body().fireAt).toBe(now + 150000);
    controller.update({ ...rest, targetSeconds: 165 }); await advance(800);
    expect(fetch).toHaveBeenCalledTimes(2); expect(body(1).fireAt).toBe(now + 165000);
  });
  it('no repite la alarma al restaurar la página', async () => {
    controller.update(rest); await advance(800); controller.dispose();
    controller = createRestPushController(); controller.update(rest); await advance(800);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it.each([{ enabled: false }, { active: false }, { completedAt: null }])('no programa %s', async extra => {
    controller.update({ ...rest, ...extra }); await advance(1000);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('no programa sin permiso ni suscripción', async () => {
    Notification.permission = 'denied'; controller.update(rest); await advance(800);
    expect(fetch).not.toHaveBeenCalled();
    Notification.permission = 'granted'; subscription.mockResolvedValue(null);
    controller.update(rest); await advance(800);
    expect(fetch.mock.calls.every(([url]) => url.endsWith('/cancel'))).toBe(true);
  });
  it('cancela inmediatamente y limpia la marca al descartar', async () => {
    controller.update(rest); await advance(800);
    await controller.cancel();
    expect(fetch.mock.calls[1][0]).toBe('https://push.test/push/rest/cancel');
    expect(body(1)).toEqual({ idToken: 'id-token' });
    expect(sessionStorage.getItem('zenith-rest-fireAt:u1')).toBeNull();
  });
  it('cancela un ajuste pasado o a menos de cinco segundos', async () => {
    controller.update(rest); await advance(800);
    controller.update({ ...rest, completedAt: now - 118000 }); await advance(0);
    expect(fetch.mock.calls[1][0]).toMatch(/cancel$/);
  });
  it('descartar durante el debounce impide programar', async () => {
    controller.update(rest); await advance(400); await controller.cancel(); await advance(800);
    expect(fetch).toHaveBeenCalledTimes(1); expect(fetch.mock.calls[0][0]).toMatch(/cancel$/);
  });
  it('serializa cancelar detrás de una programación que está en vuelo', async () => {
    let finish;
    fetch.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    controller.update(rest); await advance(800);
    const pending = controller.cancel();
    finish({ ok: true }); await pending;
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['https://push.test/push/rest', 'https://push.test/push/rest/cancel']);
    expect(sessionStorage.getItem('zenith-rest-fireAt:u1')).toBeNull();
  });
  it('tolera almacenamiento bloqueado y errores de red', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    controller.update(rest); await advance(800);
    expect(fetch).toHaveBeenCalledTimes(1);
    const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
    fetch.mockRejectedValueOnce(new Error('network'));
    await expect(controller.cancel()).resolves.toBeUndefined();
    expect(log).toHaveBeenCalled();
  });
  it('volver al objetivo anterior durante un envío pendiente deja programado el último objetivo', async () => {
    controller.update(rest); await advance(800);
    let finish;
    fetch.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    controller.update({ ...rest, targetSeconds: 150 }); await advance(800);
    controller.update(rest); await advance(800);
    finish({ ok: true }); await advance(0);
    expect(body(2).fireAt).toBe(now + 120000);
    expect(sessionStorage.getItem('zenith-rest-fireAt:u1')).toBe(String(now + 120000));
  });
  it('renovar un token lentamente no programa un objetivo ya pasado', async () => {
    let token;
    auth.currentUser.getIdToken.mockImplementationOnce(() => new Promise(resolve => { token = resolve; }));
    controller.update({ ...rest, targetSeconds: 15 }); await advance(800);
    await advance(12000); token('fresh-token'); await advance(0);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toMatch(/cancel$/);
  });
});
