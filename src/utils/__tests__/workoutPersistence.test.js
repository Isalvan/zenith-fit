// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { setDoc, Timestamp, getDocFromServer, waitForPendingWrites } from 'firebase/firestore';
import { newWorkoutId, PENDING_PREFIX, resolveSessionDate, saveNewWorkout, settleOrQueue, recoverPendingWorkouts } from '../workoutPersistence';

vi.mock('../../firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  doc: vi.fn((db, collection, id) => ({ collection, id })),
  setDoc: vi.fn(),
  serverTimestamp: vi.fn(() => 'server-sentinel'),
  Timestamp: { fromDate: vi.fn(date => ({ dateMs: date.getTime() })) },
  waitForPendingWrites: vi.fn(),
  getDocFromServer: vi.fn(),
}));

const draftKey = 'zenith_workout_draft';
const key = PENDING_PREFIX + 'stable-id';
const draft = { workoutId: 'stable-id', startedAt: 1000, exercises: [{ name: 'Press' }] };
const options = { id: 'stable-id', userId: 'user-1', kind: 'strength', data: { userId: 'user-1', notes: 'Sesión' }, sessionDate: new Date(1000), draft };
const denied = new Error('permission-denied');
const emptySummary = { confirmed: 0, retried: 0, restored: 0, dropped: 0 };

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function backup(overrides = {}) {
  localStorage.setItem(key, JSON.stringify({ ...options, dateMs: 1000, savedAt: 2000, ...overrides }));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  localStorage.clear();
  setDoc.mockResolvedValue(undefined);
  waitForPendingWrites.mockResolvedValue(undefined);
  getDocFromServer.mockResolvedValue({ exists: () => false });
});
afterEach(() => vi.useRealTimers());

describe('guardado y plazo', () => {
  it('conserva la rutina en la copia pendiente, el reintento y la restauración', async () => {
    const origin = { routineId: 'routine-1', routineName: 'Empuje' };
    setDoc.mockReturnValueOnce(new Promise(() => {}));
    const saving = saveNewWorkout({ ...options, data: { ...options.data, ...origin }, draft: { ...draft, ...origin } });
    await vi.advanceTimersByTimeAsync(4000);
    expect(await saving).toBe('queued');
    expect(JSON.parse(localStorage.getItem(key))).toMatchObject({ data: origin, draft: origin });
    setDoc.mockRejectedValueOnce(denied);
    expect(await recoverPendingWorkouts({ userId: options.userId })).toEqual({ ...emptySummary, restored: 1 });
    expect(setDoc.mock.calls[1][1]).toMatchObject(origin);
    expect(JSON.parse(localStorage.getItem(draftKey))).toMatchObject(origin);
  });

  it('sincroniza antes del plazo y limpia la copia', async () => {
    const onConfirmed = vi.fn();
    expect(await saveNewWorkout({ ...options, onConfirmed })).toBe('synced');
    await Promise.resolve();
    expect(onConfirmed).toHaveBeenCalledOnce();
    expect(localStorage.getItem(key)).toBeNull();
    expect(Timestamp.fromDate).toHaveBeenCalledWith(options.sessionDate);
    expect(setDoc).toHaveBeenCalledWith({ collection: 'workouts', id: 'stable-id' }, {
      ...options.data, date: { dateMs: 1000 }, createdAt: 'server-sentinel', updatedAt: 'server-sentinel',
    });
  });

  it('encola sin confirmación y conserva una copia sin sentinelas', async () => {
    setDoc.mockReturnValue(new Promise(() => {}));
    const saving = saveNewWorkout(options);
    await vi.advanceTimersByTimeAsync(4000);
    expect(await saving).toBe('queued');
    expect(JSON.parse(localStorage.getItem(key))).toMatchObject({ id: options.id, userId: options.userId, kind: 'strength', data: options.data, dateMs: 1000, draft });
  });

  it('relanza un rechazo temprano y conserva el borrador', async () => {
    localStorage.setItem(draftKey, JSON.stringify(draft));
    setDoc.mockRejectedValue(denied);
    await expect(saveNewWorkout(options)).rejects.toBe(denied);
    expect(localStorage.getItem(key)).toBeNull();
    expect(JSON.parse(localStorage.getItem(draftKey))).toEqual(draft);
  });

  it('restaura tras rechazo tardío y emite el evento', async () => {
    const write = deferred();
    setDoc.mockReturnValue(write.promise);
    const event = vi.fn();
    window.addEventListener('zenith:workout-sync-failed', event, { once: true });
    const saving = saveNewWorkout(options);
    await vi.advanceTimersByTimeAsync(4000);
    await saving;
    write.reject(denied);
    await Promise.resolve();
    expect(JSON.parse(localStorage.getItem(draftKey))).toEqual(draft);
    expect(localStorage.getItem(key)).toBeNull();
    expect(event.mock.calls[0][0].detail).toEqual({ id: options.id, kind: 'strength' });
  });

  it('no pisa otro borrador tras rechazo tardío', async () => {
    const write = deferred();
    setDoc.mockReturnValue(write.promise);
    const saving = saveNewWorkout(options);
    await vi.advanceTimersByTimeAsync(4000);
    await saving;
    localStorage.setItem(draftKey, 'otro borrador');
    write.reject(denied);
    await Promise.resolve();
    expect(localStorage.getItem(draftKey)).toBe('otro borrador');
    expect(localStorage.getItem(key)).not.toBeNull();
  });

  it('borra la copia y comprueba logros solo al confirmar una sesión encolada', async () => {
    const write = deferred();
    const onConfirmed = vi.fn().mockRejectedValue(new Error('logros'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    setDoc.mockReturnValue(write.promise);
    const saving = saveNewWorkout({ ...options, onConfirmed });
    await vi.advanceTimersByTimeAsync(4000);
    expect(await saving).toBe('queued');
    expect(onConfirmed).not.toHaveBeenCalled();
    write.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(localStorage.getItem(key)).toBeNull();
    expect(onConfirmed).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it('reutiliza el ID al guardar dos veces el borrador', async () => {
    await saveNewWorkout(options);
    await saveNewWorkout(options);
    expect(setDoc.mock.calls.map(([ref]) => ref.id)).toEqual(['stable-id', 'stable-id']);
  });

  it('settleOrQueue propaga el rechazo y permite un plazo propio', async () => {
    await expect(settleOrQueue(Promise.reject(denied))).rejects.toBe(denied);
    const settling = settleOrQueue(new Promise(() => {}), 10);
    await vi.advanceTimersByTimeAsync(10);
    expect(await settling).toBe('queued');
  });

  it('genera identificadores distintos', () => {
    expect(newWorkoutId()).not.toBe(newWorkoutId());
  });
});

describe('fecha real', () => {
  const now = 100000000;
  it.each([
    [now - 1000, now - 1000], [now, now], [now + 1, now],
    [now - 12 * 60 * 60 * 1000, now], [now - 13 * 60 * 60 * 1000, now],
    ['1000', now], [NaN, now], [Infinity, now], [undefined, now],
  ])('resuelve %s como %s', (input, expected) => {
    expect(resolveSessionDate(input, now).getTime()).toBe(expected);
  });
});

describe('recuperación', () => {
  it('confirma el documento existente sin reescribirlo', async () => {
    backup();
    getDocFromServer.mockResolvedValue({ exists: () => true });
    expect(await recoverPendingWorkouts({ userId: 'user-1' })).toEqual({ ...emptySummary, confirmed: 1 });
    expect(localStorage.getItem(key)).toBeNull();
    expect(setDoc).not.toHaveBeenCalled();
    expect(waitForPendingWrites).toHaveBeenCalledOnce();
  });

  it('reintenta con el mismo ID y fecha', async () => {
    backup();
    expect(await recoverPendingWorkouts({ userId: 'user-1' })).toEqual({ ...emptySummary, retried: 1 });
    expect(setDoc.mock.calls[0][0].id).toBe(options.id);
    expect(setDoc.mock.calls[0][1].date).toEqual({ dateMs: 1000 });
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('restaura si el reintento falla', async () => {
    backup();
    setDoc.mockRejectedValue(denied);
    expect(await recoverPendingWorkouts({ userId: 'user-1' })).toEqual({ ...emptySummary, restored: 1 });
    expect(JSON.parse(localStorage.getItem(draftKey))).toEqual(draft);
    expect(localStorage.getItem(key)).toBeNull();
  });

  it.each([{ kind: 'cardio', draft: null }, {}])('descarta sin pisar el borrador actual', async overrides => {
    backup(overrides);
    localStorage.setItem(draftKey, 'otro');
    setDoc.mockRejectedValue(denied);
    expect(await recoverPendingWorkouts({ userId: 'user-1' })).toEqual({ ...emptySummary, dropped: 1 });
    expect(localStorage.getItem(draftKey)).toBe('otro');
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('sin red conserva la copia', async () => {
    backup();
    getDocFromServer.mockRejectedValue({ code: 'unavailable' });
    expect(await recoverPendingWorkouts({ userId: 'user-1' })).toEqual(emptySummary);
    expect(localStorage.getItem(key)).not.toBeNull();
    expect(setDoc).not.toHaveBeenCalled();
  });

  it('ignora la copia de otro usuario', async () => {
    backup({ userId: 'user-2' });
    expect(await recoverPendingWorkouts({ userId: 'user-1' })).toEqual(emptySummary);
    expect(localStorage.getItem(key)).not.toBeNull();
    expect(waitForPendingWrites).not.toHaveBeenCalled();
    expect(getDocFromServer).not.toHaveBeenCalled();
  });

  it('usa dependencias inyectadas y espera la cola antes de consultar', async () => {
    backup();
    const waiting = deferred();
    const query = vi.fn().mockResolvedValue({ exists: () => true });
    const recovery = recoverPendingWorkouts({ userId: 'user-1', deps: {
      storage: localStorage, waitForPendingWrites: () => waiting.promise, getDocFromServer: query,
    } });
    expect(query).not.toHaveBeenCalled();
    waiting.resolve();
    expect(await recovery).toEqual({ ...emptySummary, confirmed: 1 });
  });
});
