// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ get: vi.fn(), pages: vi.fn() }));
vi.mock('../../firebase', () => ({ db: {} }));
vi.mock('../api/session', () => ({ getApiUser: () => ({ uid: 'u1' }) }));
vi.mock('../api/client', () => ({ api: { get: mocks.get, post: vi.fn(), put: vi.fn(), delete: vi.fn() }, getAllPages: mocks.pages }));
vi.mock('../api/catalog', () => ({
  loadCatalog: async () => ({ byBackend: new Map() }), prepareResolver: vi.fn(), snapshotsOf: () => [],
}));

import { loadApiWorkoutsIncremental, mergeWorkoutChanges } from '../repos/workouts';
import { __resetKv, kvGet, kvSet } from '../offline/kv';

const apiWorkout = (id, startedAt, extra = {}) => ({ id, session_type: 'strength', started_at: startedAt, version: 1, ...extra });

beforeEach(() => {
  __resetKv();
  mocks.get.mockReset();
  mocks.pages.mockReset();
});

describe('sincronización de entrenos por cambios', () => {
  it('fusiona cambios y borrados (también por client_id)', () => {
    const cached = [
      { id: 'a', createdAt: new Date(1) }, { id: 'b', createdAt: new Date(2) }, { id: 'c', clientId: 'phone', createdAt: new Date(3) },
    ];
    const merged = mergeWorkoutChanges(cached, [{ id: 'b', createdAt: new Date(2), name: 'nuevo' }, { id: 'd', createdAt: new Date(4) }],
      [{ id: 'a', client_id: null }]);
    expect(merged.map((w) => w.id)).toEqual(['d', 'c', 'b']);
    expect(merged.find((w) => w.id === 'b').name).toBe('nuevo');
  });

  it('la primera vez lo pide todo y después solo lo cambiado', async () => {
    mocks.pages.mockResolvedValueOnce([apiWorkout('a', '2026-12-01T10:00:00Z'), apiWorkout('b', '2026-12-02T10:00:00Z')]);
    const first = await loadApiWorkoutsIncremental({ now: () => Date.parse('2026-12-10T10:00:00Z') });
    expect(first.map((w) => w.id).sort()).toEqual(['a', 'b']);
    expect(mocks.pages.mock.calls[0][1]).toEqual({ include: 'exercises' });
    await kvSet('u1:workouts', { data: first });

    mocks.get.mockResolvedValueOnce({ data: [{ id: 'a', client_id: null, deleted_at: '2026-12-10T10:30:00Z' }] });
    mocks.pages.mockResolvedValueOnce([apiWorkout('c', '2026-12-10T09:00:00Z')]);
    const second = await loadApiWorkoutsIncremental({ now: () => Date.parse('2026-12-10T11:00:00Z') });
    expect(mocks.get).toHaveBeenCalledWith('/zenith/workouts/deleted', { since: '2026-12-10T09:55:00.000Z' });
    expect(mocks.pages.mock.calls[1][1]).toEqual({ include: 'exercises', updated_since: '2026-12-10T09:55:00.000Z' });
    expect(second.map((w) => w.id)).toEqual(['c', 'b']);
    expect((await kvGet('u1:workouts:sync')).at).toBe(Date.parse('2026-12-10T11:00:00Z'));
  });

  it('con un backend sin el endpoint de borrados vuelve a la carga completa', async () => {
    await kvSet('u1:workouts', { data: [] });
    await kvSet('u1:workouts:sync', { at: Date.now(), fullAt: Date.now() });
    mocks.get.mockRejectedValueOnce(Object.assign(new Error('no'), { status: 404 }));
    mocks.pages.mockResolvedValueOnce([apiWorkout('z', '2026-12-01T10:00:00Z')]);
    const list = await loadApiWorkoutsIncremental();
    expect(list.map((w) => w.id)).toEqual(['z']);
    expect(mocks.pages.mock.calls[0][1]).toEqual({ include: 'exercises' });
  });
});
