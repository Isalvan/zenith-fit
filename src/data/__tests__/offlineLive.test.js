// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const user = vi.hoisted(() => ({ current: { uid: 'u1' } }));
vi.mock('../api/session', () => ({ getApiUser: () => user.current }));

import { invalidate, loadCached, subscribeResource } from '../api/live';
import { __resetKv, kvGet, kvSet } from '../offline/kv';
import { __resetOutbox, enqueue, registerOutboxHandler } from '../offline/outbox';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const offlineError = () => new TypeError('Failed to fetch');
function setOnline(value) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => value });
}

beforeEach(() => {
  localStorage.clear();
  __resetKv();
  setOnline(true);
});
afterEach(() => __resetOutbox());

describe('lecturas offline-first', () => {
  it('pinta primero la copia del dispositivo y después lo del servidor', async () => {
    await kvSet('u1:things', { data: ['viejo'] });
    let resolveLoad;
    const load = vi.fn(() => new Promise((resolve) => { resolveLoad = resolve; }));
    const onData = vi.fn();
    const stop = subscribeResource('things', load, onData, vi.fn(), { cacheKey: 'things' });
    await flush();
    expect(onData).toHaveBeenLastCalledWith(['viejo']);
    resolveLoad(['nuevo']);
    await flush();
    expect(onData).toHaveBeenLastCalledWith(['nuevo']);
    expect((await kvGet('u1:things')).data).toEqual(['nuevo']);
    stop();
  });

  it('sin red se queda con la copia y no avisa de error', async () => {
    await kvSet('u1:things', { data: ['guardado'] });
    const onError = vi.fn();
    const onData = vi.fn();
    const stop = subscribeResource('things', vi.fn().mockRejectedValue(offlineError()), onData, onError, { cacheKey: 'things' });
    await flush();
    await flush();
    expect(onData).toHaveBeenLastCalledWith(['guardado']);
    expect(onError).not.toHaveBeenCalled();
    stop();
  });

  it('sin copia ni red sí avisa del error', async () => {
    const onError = vi.fn();
    const stop = subscribeResource('things', vi.fn().mockRejectedValue(offlineError()), vi.fn(), onError, { cacheKey: 'things' });
    await flush();
    await flush();
    expect(onError).toHaveBeenCalled();
    stop();
  });

  it('aplica encima las escrituras pendientes y se actualiza al encolar', async () => {
    registerOutboxHandler('things.add', { apply: { things: (list, { v }) => [...list, v] }, run: () => new Promise(() => {}) });
    const onData = vi.fn();
    const stop = subscribeResource('things', async () => ['a'], onData, vi.fn(), { cacheKey: 'things' });
    await flush();
    await flush();
    expect(onData).toHaveBeenLastCalledWith(['a']);
    setOnline(false);
    enqueue('u1', 'things.add', { v: 'b' });
    expect(onData).toHaveBeenLastCalledWith(['a', 'b']);
    stop();
  });

  it('sin red no repite la petición al invalidar', async () => {
    const load = vi.fn().mockResolvedValue(['x']);
    const stop = subscribeResource('things', load, vi.fn(), vi.fn(), { cacheKey: 'things' });
    await flush();
    await flush();
    setOnline(false);
    invalidate('things');
    expect(load).toHaveBeenCalledTimes(1);
    stop();
  });

  it('loadCached devuelve la copia cuando falla la red', async () => {
    await kvSet('u1:plan', { data: { a: 1 } });
    await expect(loadCached('plan', vi.fn().mockRejectedValue(offlineError()))).resolves.toEqual({ a: 1 });
    await expect(loadCached('plan', vi.fn().mockRejectedValue(Object.assign(new Error('x'), { status: 422 }))))
      .rejects.toThrow('x');
  });
});
