// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const repo = vi.hoisted(() => ({ create: vi.fn(), get: vi.fn(), replace: vi.fn() }));
vi.mock('../../firebase', () => ({ db: {} }));
vi.mock('../../data/source', () => ({ isApiMode: () => true }));
vi.mock('../../data/repos/workouts', () => ({
  createApiWorkout: repo.create, getApiWorkout: repo.get, replaceApiWorkout: repo.replace,
  backendWorkoutId: (id) => (id === 'phone-1' ? 'server-1' : id),
}));

import {
  discardPendingWorkout, getLocalWorkoutBackups, PENDING_PREFIX, recoverPendingWorkouts, saveNewWorkout, saveWorkoutEdit,
} from '../workoutPersistence';
import { overlayLocalWorkouts } from '../workoutOverlay';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const setOnline = (value) => Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => value });
const exercises = [{ name: 'Press', sets: [{ weight: 50, reps: 10 }] }];

beforeEach(() => {
  localStorage.clear();
  Object.values(repo).forEach((fn) => fn.mockReset());
  setOnline(true);
});

describe('entrenos en modo API, guardados primero en el dispositivo', () => {
  it('terminar un entreno no espera al servidor', async () => {
    let finish;
    repo.create.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const onConfirmed = vi.fn();
    const result = await saveNewWorkout({ id: 'w1', userId: 'u1', kind: 'strength', data: { exercises }, sessionDate: new Date(1000), onConfirmed });
    expect(result).toBe('local');
    await flush();
    expect(onConfirmed).toHaveBeenCalled();
    expect(localStorage.getItem(PENDING_PREFIX + 'w1')).not.toBeNull();
    finish('server-w1');
    await flush();
    await flush();
    expect(localStorage.getItem(PENDING_PREFIX + 'w1')).toBeNull();
    // Recién confirmado: se sigue viendo hasta que lo traiga el listado.
    expect(getLocalWorkoutBackups('u1').map((b) => b.id)).toEqual(['w1']);
  });

  it('sin red se queda en cola al instante', async () => {
    setOnline(false);
    const result = await saveNewWorkout({ id: 'w2', userId: 'u1', kind: 'strength', data: { exercises }, sessionDate: new Date(1000) });
    expect(result).toBe('queued');
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('un fallo de red al recuperar no gasta intentos', async () => {
    setOnline(false);
    await saveNewWorkout({ id: 'w3', userId: 'u1', kind: 'strength', data: { exercises }, sessionDate: new Date(1000) });
    setOnline(true);
    repo.create.mockRejectedValue(new TypeError('Failed to fetch'));
    const summary = await recoverPendingWorkouts({ userId: 'u1' });
    expect(summary.pending).toBe(1);
    expect(JSON.parse(localStorage.getItem(PENDING_PREFIX + 'w3')).attempts).toBe(0);
  });

  it('editar un entreno que aún no ha subido corrige la copia pendiente', async () => {
    setOnline(false);
    await saveNewWorkout({ id: 'w4', userId: 'u1', kind: 'strength', data: { exercises, notes: 'a' }, sessionDate: new Date(1000) });
    await saveWorkoutEdit({ id: 'w4', userId: 'u1', data: { exercises, notes: 'b' }, base: {} });
    const backup = JSON.parse(localStorage.getItem(PENDING_PREFIX + 'w4'));
    expect(backup.operation).toBeUndefined();
    expect(backup.data.notes).toBe('b');
  });

  it('borrar un entreno que no ha salido del móvil no llama al servidor', async () => {
    setOnline(false);
    await saveNewWorkout({ id: 'w5', userId: 'u1', kind: 'strength', data: { exercises }, sessionDate: new Date(1000) });
    expect(discardPendingWorkout('w5')).toBe(true);
    expect(localStorage.getItem(PENDING_PREFIX + 'w5')).toBeNull();
  });

  it('pinta los pendientes y las ediciones sobre la lista del servidor', () => {
    const list = [{ id: 'server-1', clientId: 'phone-1', createdAt: new Date(5), notes: 'x' }];
    const merged = overlayLocalWorkouts(list, [
      { id: 'phone-1', pending: false, dateMs: 5, data: {} },
      { id: 'new', pending: true, dateMs: 9, kind: 'strength', data: { exercises } },
      { id: 'server-1', operation: 'edit', pending: true, data: { notes: 'y' } },
    ]);
    expect(merged).toHaveLength(2);
    expect(merged.find((w) => w.id === 'server-1').notes).toBe('y');
    const fresh = merged.find((w) => w.id === 'new');
    expect(fresh.hasPendingWrites).toBe(true);
    expect(fresh.totalVolume).toBe(500);
  });
});
