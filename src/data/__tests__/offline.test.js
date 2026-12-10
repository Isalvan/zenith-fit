// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  __resetOutbox, applyPending, enqueue, flushOutbox, pendingCount, readFailed, readQueue, registerOutboxHandler,
  resolveId, settleFresh,
} from '../offline/outbox';
import { __resetKv, kvGet, kvSet } from '../offline/kv';
import { isNetworkError } from '../offline/network';
import { ApiError } from '../api/client';

const UID = 'u1';
const networkDown = () => Object.assign(new TypeError('Failed to fetch'));

function setOnline(value) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => value });
}

beforeEach(() => {
  localStorage.clear();
  __resetKv();
  setOnline(true);
});

afterEach(() => {
  __resetOutbox();
  vi.useRealTimers();
});

describe('errores de red', () => {
  it('distingue lo pasajero de lo permanente', () => {
    expect(isNetworkError(networkDown())).toBe(true);
    expect(isNetworkError(new ApiError(503, {}))).toBe(true);
    expect(isNetworkError(new ApiError(429, {}))).toBe(true);
    expect(isNetworkError(Object.assign(new Error('x'), { name: 'AbortError' }))).toBe(true);
    expect(isNetworkError(new ApiError(422, {}))).toBe(false);
    expect(isNetworkError(new ApiError(404, {}))).toBe(false);
  });
});

describe('cola de envíos', () => {
  it('aplica al momento lo pendiente y lo envía en orden', async () => {
    const sent = [];
    registerOutboxHandler('t.add', {
      apply: { items: (list, { value }) => [...list, value] },
      run: async ({ value }) => { sent.push(value); },
    });
    setOnline(false);
    enqueue(UID, 't.add', { value: 'a' });
    enqueue(UID, 't.add', { value: 'b' });
    expect(applyPending(UID, 'items', [])).toEqual(['a', 'b']);
    expect(pendingCount(UID)).toBe(2);

    setOnline(true);
    const summary = await flushOutbox(UID);
    expect(summary.sent).toBe(2);
    expect(sent).toEqual(['a', 'b']);
    expect(pendingCount(UID)).toBe(0);
    // Confirmadas, se siguen viendo hasta que llegue una lectura fresca posterior.
    expect(applyPending(UID, 'items', [])).toEqual(['a', 'b']);
    settleFresh(UID, 'items', Date.now() + 1);
    expect(readQueue(UID)).toEqual([]);
  });

  it('sin red se para sin gastar intentos', async () => {
    vi.useFakeTimers();
    const run = vi.fn().mockRejectedValue(networkDown());
    registerOutboxHandler('t.net', { run });
    enqueue(UID, 't.net', {});
    await flushOutbox(UID);
    expect(run).toHaveBeenCalledTimes(1);
    expect(readQueue(UID)[0].attempts).toBe(0);
    expect(readFailed(UID)).toEqual([]);
  });

  it('una sesión caducada (401) tampoco descarta nada', async () => {
    registerOutboxHandler('t.auth', { run: vi.fn().mockRejectedValue(new ApiError(401, {})) });
    vi.useFakeTimers();
    enqueue(UID, 't.auth', {});
    await flushOutbox(UID);
    expect(pendingCount(UID)).toBe(1);
    expect(readFailed(UID)).toEqual([]);
  });

  it('un 422 pasa a fallidas y avisa', async () => {
    const onFailed = vi.fn();
    window.addEventListener('zenith:outbox-failed', onFailed);
    registerOutboxHandler('t.bad', { run: vi.fn().mockRejectedValue(new ApiError(422, { message: 'mal' })) });
    registerOutboxHandler('t.ok', { run: vi.fn().mockResolvedValue() });
    enqueue(UID, 't.bad', {});
    enqueue(UID, 't.ok', {});
    await flushOutbox(UID);
    expect(readFailed(UID)).toHaveLength(1);
    expect(pendingCount(UID)).toBe(0);
    expect(onFailed).toHaveBeenCalled();
    window.removeEventListener('zenith:outbox-failed', onFailed);
  });

  it('las altas sin conexión cambian su id temporal por el del backend', async () => {
    const seen = [];
    registerOutboxHandler('t.create', { createsId: 'id', run: async () => ({ id: 'real-1' }) });
    registerOutboxHandler('t.update', { run: async ({ id }, ctx) => { seen.push(ctx.resolveId(id)); } });
    setOnline(false);
    enqueue(UID, 't.create', { id: 'local-abc' });
    enqueue(UID, 't.update', { id: 'local-abc' });
    setOnline(true);
    await flushOutbox(UID);
    expect(seen).toEqual(['real-1']);
    expect(resolveId(UID, 'local-abc')).toBe('real-1');
  });

  it('espera a que se cargue el tipo de una operación en vez de descartarla', async () => {
    vi.useFakeTimers();
    localStorage.setItem(`zenith.outbox.v1:${UID}`, JSON.stringify([{ id: 'x', type: 't.unknown', args: {}, createdAt: 1, attempts: 0 }]));
    await flushOutbox(UID);
    expect(pendingCount(UID)).toBe(1);
    expect(readFailed(UID)).toEqual([]);
  });
});

describe('caché del dispositivo', () => {
  it('sin IndexedDB guarda en memoria', async () => {
    await kvSet('k', { data: [1] });
    expect(await kvGet('k')).toEqual({ data: [1] });
  });
});
