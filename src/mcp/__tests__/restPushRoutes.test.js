import { describe, expect, it, vi } from 'vitest';
import { createWorker } from '../worker.js';
const now = 1800000000000;
const origin = 'https://zenithfit-gym.web.app';
function setup() {
  const stub = { fetch: vi.fn(async () => Response.json({ ok: true })) };
  const env = { FIREBASE_WEB_API_KEY: 'test', REST_ALARM: {
    idFromName: vi.fn(uid => `id:${uid}`), get: vi.fn(() => stub)
  } };
  const fetchFn = vi.fn(async () => Response.json({ users: [{ localId: 'u1' }] }));
  return { stub, env, fetchFn, worker: createWorker({ fetchFn, now: () => now }) };
}
const request = (path, body, method = 'POST', ip = 'rest-routes') => new Request(`https://worker.test/push/rest${path}`, {
  method, headers: { Origin: origin, 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
  ...(method === 'POST' ? { body: JSON.stringify({ idToken: 'token', ...body }) } : {})
});
describe('rutas de descanso', () => {
  it.each(['', '/cancel'])('rechaza tokens inválidos en %s', async path => {
    const { worker, env, fetchFn, stub } = setup();
    fetchFn.mockResolvedValueOnce(new Response('{}', { status: 400 }));
    const res = await worker.fetch(request(path, { fireAt: now + 10000 }), env);
    expect(res.status).toBe(401);
    expect(stub.fetch).not.toHaveBeenCalled();
  });
  it.each([null, 'future', now + 4999, now + 900001])('rechaza fireAt %s', async fireAt => {
    const { worker, env, stub } = setup();
    expect((await worker.fetch(request('', { fireAt }), env)).status).toBe(400);
    expect(stub.fetch).not.toHaveBeenCalled();
  });
  it.each([5000, 900000])('acepta el límite %s y recorta el nombre', async offset => {
    const { worker, env, stub } = setup();
    const fireAt = now + offset;
    const res = await worker.fetch(request('', { fireAt, exerciseName: ' x'.repeat(121), targetSeconds: 120 }), env);
    expect(await res.json()).toEqual({ scheduled: true, fireAt });
    expect(env.REST_ALARM.idFromName).toHaveBeenCalledWith('u1');
    expect(env.REST_ALARM.get).toHaveBeenCalledWith('id:u1');
    const internal = stub.fetch.mock.calls[0][0];
    expect(new URL(internal.url).pathname).toBe('/schedule');
    expect(await internal.json()).toEqual({ uid: 'u1', fireAt, exerciseName: (' x'.repeat(121)).trim().slice(0, 120), targetSeconds: 120 });
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(origin);
  });
  it('cancela en el DO del usuario autenticado', async () => {
    const { worker, env, stub } = setup();
    expect(await (await worker.fetch(request('/cancel'), env)).json()).toEqual({ cancelled: true });
    expect(new URL(stub.fetch.mock.calls[0][0].url).pathname).toBe('/cancel');
  });
  it.each([{ exerciseName: 2 }, { targetSeconds: -1 }, { targetSeconds: '60' }])('rechaza campos opcionales inválidos %s', async body => {
    const { worker, env } = setup();
    expect((await worker.fetch(request('', { fireAt: now + 60000, ...body }), env)).status).toBe(400);
  });
  it.each(['', '/cancel'])('comparte preflight, método y limitador IP en %s', async path => {
    const { worker, env } = setup();
    expect((await worker.fetch(request(path, {}, 'OPTIONS'), env)).headers.get('Access-Control-Allow-Origin')).toBe(origin);
    expect((await worker.fetch(request(path, {}, 'GET'), env)).status).toBe(405);
    let res;
    for (let i = 0; i < 121; i++) res = await worker.fetch(request(path, { idToken: '' }, 'POST', `rest-rate${path}`), env);
    expect(res.status).toBe(429);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(origin);
  });
});
