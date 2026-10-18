import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createWorker } from '../worker.js';
import { localReminderDate, REMINDER_PAYLOAD, TEST_PAYLOAD } from '../pushReminders.js';

const NOW = Date.parse('2026-10-18T16:05:00Z'); // Domingo, 18:05 en Madrid.
const settings = (id = 'u1', extra = {}) => ({ id, notificationEnabled: true, notificationTime: '18:00', ...extra });
const env = { FIREBASE_WEB_API_KEY: 'public-test-key', VAPID_PUBLIC_KEY: 'public', VAPID_PRIVATE_KEY: 'private', VAPID_SUBJECT: 'https://zenithfit-gym.web.app' };

function setup(users = [settings()]) {
  const states = new Map();
  const db = {
    runQuery: vi.fn(async ({ collectionId }) => collectionId === 'user_settings' ? users : [{ id: 'd1', endpoint: 'hidden', keys: {} }]),
    getDocument: vi.fn(async path => states.get(path) || null),
    patchDocument: vi.fn(async (path, value) => states.set(path, value)),
    deleteDocument: vi.fn().mockResolvedValue(true)
  };
  const sendPush = vi.fn().mockResolvedValue({ ok: true, status: 201, gone: false });
  const fetchFn = vi.fn().mockResolvedValue(new Response(JSON.stringify({ users: [{ localId: 'u1' }] })));
  return { db, states, sendPush, fetchFn, worker: createWorker({ db, sendPush, fetchFn, now: () => NOW }) };
}

describe('ventana local del recordatorio', () => {
  it.each([
    ['2026-10-18T15:59:00Z', false], ['2026-10-18T16:00:00Z', true],
    ['2026-10-18T16:09:59Z', true], ['2026-10-18T16:10:00Z', false]
  ])('respeta el inicio inclusivo y fin exclusivo: %s', (time, due) => {
    expect(localReminderDate(settings(), Date.parse(time))).toBe(due ? '2026-10-18' : null);
  });
  it('usa Madrid por defecto, los días por defecto y una lista vacía desactiva todos', () => {
    expect(localReminderDate(settings(), NOW)).toBe('2026-10-18');
    expect(localReminderDate(settings('u', { notificationDays: [0] }), NOW)).toBe('2026-10-18');
    expect(localReminderDate(settings('u', { notificationDays: [1] }), NOW)).toBeNull();
    expect(localReminderDate(settings('u', { notificationDays: [] }), NOW)).toBeNull();
  });
  it('usa la fecha y el día locales aunque difieran de UTC y respeta el cambio de hora', () => {
    expect(localReminderDate(settings('u', { timeZone: 'Asia/Tokyo', notificationTime: '00:00', notificationDays: [1] }), Date.parse('2026-10-18T15:05:00Z'))).toBe('2026-10-19');
    expect(localReminderDate(settings('u', { notificationTime: '02:30' }), Date.parse('2026-10-25T01:35:00Z'))).toBe('2026-10-25');
    expect(localReminderDate(settings('u', { timeZone: 'America/New_York', notificationTime: '12:00' }), NOW)).toBe('2026-10-18');
  });
  it.each(['', '25:00', '18:99', 'bad'])('ignora una hora inválida %s', notificationTime => {
    expect(localReminderDate(settings('u', { notificationTime }), NOW)).toBeNull();
  });
  it('ignora notificaciones desactivadas', () => {
    expect(localReminderDate(settings('u', { notificationEnabled: false }), NOW)).toBeNull();
  });
});

describe('cron del Worker', () => {
  beforeEach(() => { vi.restoreAllMocks(); });

  it('consulta usuarios activos, envía el payload, escribe estado separado y usa waitUntil', async () => {
    const { db, sendPush, worker } = setup();
    const ctx = { waitUntil: vi.fn() };
    await worker.scheduled({}, env, ctx);
    expect(ctx.waitUntil).toHaveBeenCalledWith(expect.any(Promise));
    expect(db.runQuery).toHaveBeenCalledWith({ collectionId: 'user_settings', where: {
      fieldFilter: { field: { fieldPath: 'notificationEnabled' }, op: 'EQUAL', value: { booleanValue: true } }
    } });
    expect(sendPush).toHaveBeenCalledWith(expect.any(Object), REMINDER_PAYLOAD, expect.objectContaining({ publicKey: 'public' }), expect.objectContaining({ now: NOW }));
    expect(db.patchDocument).toHaveBeenCalledExactlyOnceWith('notification_state/u1', { lastReminderOn: '2026-10-18' });
    await worker.scheduled({}, env, ctx);
    expect(sendPush).toHaveBeenCalledTimes(1);
  });

  it('no envía fuera de ventana, días excluidos ni duplicados y permite el día siguiente', async () => {
    const { worker, sendPush, states } = setup([settings('early', { notificationTime: '19:00' }), settings('wrongDay', { notificationDays: [1] }), settings('duplicate'), settings('yesterday')]);
    states.set('notification_state/duplicate', { lastReminderOn: '2026-10-18' });
    states.set('notification_state/yesterday', { lastReminderOn: '2026-10-17' });
    await worker.scheduled({}, env);
    expect(sendPush).toHaveBeenCalledTimes(1);
  });

  it('borra 404/410, tolera errores de dispositivo y continúa con otros usuarios sin filtrar secretos en logs', async () => {
    const { worker, db, sendPush } = setup([settings('invalid', { timeZone: 'Invalid/Zone' }), settings('u1'), settings('u2')]);
    db.runQuery.mockImplementation(async ({ collectionId }) => collectionId === 'user_settings'
      ? [settings('invalid', { timeZone: 'Invalid/Zone' }), settings('u1'), settings('u2')]
      : [{ id: 'gone404', endpoint: 'SECRET_ENDPOINT' }, { id: 'gone410' }, { id: 'broken' }, { id: 'ok' }]);
    sendPush.mockImplementation(async device => {
      if (device.id === 'broken') throw new Error('SECRET_KEY');
      return { ok: device.id === 'ok', gone: device.id.startsWith('gone'), status: device.id === 'gone404' ? 404 : 410 };
    });
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await worker.scheduled({}, env);
    expect(db.deleteDocument).toHaveBeenCalledTimes(4);
    expect(db.deleteDocument).toHaveBeenCalledWith('push_subscriptions/u2/devices/gone410');
    expect(db.patchDocument).toHaveBeenCalledTimes(2);
    expect(JSON.stringify([...log.mock.calls, ...error.mock.calls])).not.toMatch(/SECRET_/);
  });

  it('un fallo de Firestore de un usuario no corta al siguiente', async () => {
    const { worker, db, sendPush } = setup([settings('u1'), settings('u2')]);
    db.getDocument.mockRejectedValueOnce(new Error('network'));
    await worker.scheduled({}, env);
    expect(sendPush).toHaveBeenCalledTimes(1);
    expect(db.patchDocument).toHaveBeenCalledWith('notification_state/u2', expect.any(Object));
  });

  it('no repite el envío cuando el horario de invierno repite la misma hora local', async () => {
    const { db, sendPush } = setup([settings('u1', { notificationTime: '02:30' })]);
    let time = Date.parse('2026-10-25T00:35:00Z');
    const worker = createWorker({ db, sendPush, now: () => time });
    await worker.scheduled({}, env);
    time = Date.parse('2026-10-25T01:35:00Z');
    await worker.scheduled({}, env);
    expect(sendPush).toHaveBeenCalledTimes(1);
  });
});

describe('POST /push/test', () => {
  const request = (body = { idToken: 'firebase-id-token' }, origin = 'https://zenithfit-gym.web.app', method = 'POST') => new Request('https://worker.test/push/test', {
    method, headers: { Origin: origin, 'Content-Type': 'application/json', 'CF-Connecting-IP': 'push-test' },
    ...(method === 'POST' ? { body: JSON.stringify(body) } : {})
  });

  it('verifica el ID token mediante lookup y envía únicamente a sus dispositivos', async () => {
    const { worker, db, fetchFn, sendPush } = setup();
    const response = await worker.fetch(request(), env);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ sent: 1, failed: 0, removed: 0 });
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('https://zenithfit-gym.web.app');
    expect(fetchFn).toHaveBeenCalledWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=public-test-key', expect.objectContaining({ body: JSON.stringify({ idToken: 'firebase-id-token' }) }));
    expect(db.runQuery).toHaveBeenCalledExactlyOnceWith({ parent: 'push_subscriptions/u1', collectionId: 'devices' });
    expect(sendPush).toHaveBeenCalledWith(expect.any(Object), TEST_PAYLOAD, expect.any(Object), expect.any(Object));
    expect(db.patchDocument).not.toHaveBeenCalled();
  });
  it('devuelve contadores y elimina una suscripción caducada', async () => {
    const { worker, db, sendPush } = setup();
    sendPush.mockResolvedValue({ ok: false, status: 410, gone: true });
    expect(await (await worker.fetch(request(), env)).json()).toEqual({ sent: 0, failed: 1, removed: 1 });
    expect(db.deleteDocument).toHaveBeenCalledWith('push_subscriptions/u1/devices/d1');
  });
  it('continúa ante errores de envío o borrado sin contar dos veces un mismo fallo', async () => {
    const { worker, db, sendPush } = setup();
    db.runQuery.mockResolvedValue([{ id: 'gone' }, { id: 'broken' }, { id: 'ok' }]);
    db.deleteDocument.mockRejectedValue(new Error('offline'));
    sendPush.mockResolvedValueOnce({ ok: false, gone: true, status: 410 })
      .mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({ ok: true, gone: false, status: 201 });
    expect(await (await worker.fetch(request(), env)).json()).toEqual({ sent: 1, failed: 2, removed: 0 });
  });
  it.each([{}, { idToken: 12 }])('rechaza cuerpos inválidos', async body => {
    const { worker, fetchFn } = setup();
    expect((await worker.fetch(request(body), env)).status).toBe(400);
    expect(fetchFn).not.toHaveBeenCalled();
  });
  it('rechaza ID tokens inválidos y respuestas sin uid', async () => {
    const { worker, fetchFn, db } = setup();
    fetchFn.mockResolvedValueOnce(new Response('{}', { status: 400 })).mockResolvedValueOnce(new Response('{}'));
    expect((await worker.fetch(request(), env)).status).toBe(401);
    expect((await worker.fetch(request(), env)).status).toBe(401);
    expect(db.runQuery).not.toHaveBeenCalled();
  });
  it.each(['https://zenithfit-gym.web.app', 'http://localhost:5199', 'https://other.test'])('limita CORS para %s', async origin => {
    const { worker } = setup();
    const response = await worker.fetch(request(undefined, origin, 'OPTIONS'), env);
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(origin === 'https://other.test' ? null : origin);
  });
  it('respeta el limitador por IP y devuelve CORS también en 429', async () => {
    const { worker } = setup();
    let response;
    for (let i = 0; i < 121; i++) {
      const req = request({});
      req.headers.set('CF-Connecting-IP', 'push-rate-test');
      response = await worker.fetch(req, env);
    }
    expect(response.status).toBe(429);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('https://zenithfit-gym.web.app');
  });
});
