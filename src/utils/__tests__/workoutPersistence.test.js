// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { setDoc, Timestamp, getDocFromServer, waitForPendingWrites } from 'firebase/firestore';
import { newWorkoutId, UNSYNCABLE_PREFIX, MAX_RECOVERY_ATTEMPTS, SCHEMA_VERSION, PENDING_PREFIX, resolveSessionDate, saveNewWorkout, settleOrQueue, recoverPendingWorkouts, synchronizeWorkouts } from '../workoutPersistence';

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
const options = { id: 'stable-id', userId: 'user-1', kind: 'strength', data: { userId: 'user-1', notes: 'SesiÃ³n' }, sessionDate: new Date(1000), draft };
const denied = Object.assign(new Error('permission-denied'), { code: 'permission-denied' });
const emptySummary = { confirmed: 0, retried: 0, unsyncable: 0, pending: 0 };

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


describe('persistencia sin pérdida', () => {
  it('confirma y limpia solo después del guardado', async () => {
    const onConfirmed = vi.fn();
    expect(await saveNewWorkout({ ...options, onConfirmed })).toBe('synced');
    await Promise.resolve();
    expect(onConfirmed).toHaveBeenCalledOnce();
    expect(localStorage.getItem(key)).toBeNull();
    expect(Timestamp.fromDate).toHaveBeenCalledWith(options.sessionDate);
    expect(newWorkoutId()).not.toBe(newWorkoutId());
  });
  it('mantiene la copia tras un rechazo temprano transitorio', async () => {
    setDoc.mockRejectedValue({ code: 'unavailable' });
    await expect(saveNewWorkout(options)).rejects.toMatchObject({ code: 'unavailable' });
    expect(JSON.parse(localStorage.getItem(key))).toMatchObject({ schemaVersion: SCHEMA_VERSION });
  });
  it('encola sin confirmar y conserva todos los datos', async () => {
    const write = deferred();
    setDoc.mockReturnValue(write.promise);
    const saving = saveNewWorkout(options);
    await vi.advanceTimersByTimeAsync(4000);
    expect(await saving).toBe('queued');
    expect(JSON.parse(localStorage.getItem(key))).toMatchObject({ data: options.data, draft, attempts: 0 });
    expect(await recoverPendingWorkouts({ userId: options.userId })).toMatchObject({ pending: 1 });
    expect(getDocFromServer).not.toHaveBeenCalled();
    expect(setDoc).toHaveBeenCalledOnce();
    write.resolve();
    await Promise.resolve();
  });
  it('migra copias y borrador antiguos sin perder el origen de rutina', async () => {
    backup({ data: { ...options.data, routineId: 'r1' } });
    localStorage.setItem(draftKey, JSON.stringify(draft));
    getDocFromServer.mockRejectedValue({ code: 'unavailable' });
    expect(await recoverPendingWorkouts({ userId: 'user-1' })).toEqual({ ...emptySummary, pending: 1 });
    expect(JSON.parse(localStorage.getItem(key))).toMatchObject({ schemaVersion: 1, attempts: 1, data: { routineId: 'r1' }, draft: { schemaVersion: 1 } });
    expect(JSON.parse(localStorage.getItem(draftKey))).toMatchObject({ ...draft, schemaVersion: 1 });
  });
  it.each(['unavailable', 'deadline-exceeded', 'resource-exhausted', 'firestore/unavailable', 'network-request-failed'])('conserva y reintenta %s', async code => {
    backup();
    setDoc.mockRejectedValueOnce({ code });
    expect(await recoverPendingWorkouts({ userId: 'user-1' })).toEqual({ ...emptySummary, pending: 1 });
    expect(JSON.parse(localStorage.getItem(key)).attempts).toBe(1);
    expect(await recoverPendingWorkouts({ userId: 'user-1' })).toEqual({ ...emptySummary, retried: 1 });
    expect(localStorage.getItem(key)).toBeNull();
  });
  it.each(['permission-denied', 'invalid-argument'])('archiva %s sin pisar el borrador ni reintentar', async code => {
    backup();
    localStorage.setItem(draftKey, JSON.stringify({ exercises: ['otro'], schemaVersion: 1 }));
    setDoc.mockRejectedValue({ code });
    expect(await recoverPendingWorkouts({ userId: 'user-1' })).toEqual({ ...emptySummary, unsyncable: 1 });
    expect(JSON.parse(localStorage.getItem(UNSYNCABLE_PREFIX + options.id))).toMatchObject({ data: options.data, lastError: code });
    expect(localStorage.getItem(key)).toBeNull();
    expect(JSON.parse(localStorage.getItem(draftKey)).exercises).toEqual(['otro']);
    await recoverPendingWorkouts({ userId: 'user-1' });
    expect(setDoc).toHaveBeenCalledOnce();
  });
  it('limita los intentos conservando la copia no sincronizable', async () => {
    backup({ attempts: MAX_RECOVERY_ATTEMPTS - 1 });
    setDoc.mockRejectedValue({ code: 'unavailable' });
    await recoverPendingWorkouts({ userId: 'user-1' });
    expect(JSON.parse(localStorage.getItem(UNSYNCABLE_PREFIX + options.id)).attempts).toBe(MAX_RECOVERY_ATTEMPTS);
    await recoverPendingWorkouts({ userId: 'user-1' });
    expect(setDoc).toHaveBeenCalledOnce();
  });
  it('conserva un rechazo tardío de la recuperación', async () => {
    backup();
    const write = deferred();
    setDoc.mockReturnValue(write.promise);
    const recovering = recoverPendingWorkouts({ userId: 'user-1' });
    await vi.advanceTimersByTimeAsync(4000);
    expect(await recovering).toMatchObject({ pending: 1 });
    write.reject(denied);
    await Promise.resolve();
    expect(localStorage.getItem(UNSYNCABLE_PREFIX + options.id)).not.toBeNull();
  });
  it('confirma documentos existentes sin reescribir', async () => {
    backup();
    getDocFromServer.mockResolvedValue({ exists: () => true });
    expect(await recoverPendingWorkouts({ userId: 'user-1' })).toEqual({ ...emptySummary, confirmed: 1 });
    expect(setDoc).not.toHaveBeenCalled();
  });
  it('ignora copias de otro usuario y copias ilegibles', async () => {
    backup({ userId: 'otro' });
    localStorage.setItem(PENDING_PREFIX + 'broken', '{');
    expect(await recoverPendingWorkouts({ userId: 'user-1' })).toEqual(emptySummary);
    expect(getDocFromServer).not.toHaveBeenCalled();
  });
  it('settleOrQueue propaga errores', async () => {
    await expect(settleOrQueue(Promise.reject(denied))).rejects.toBe(denied);
  });
  it('sincronizar ahora espera también las escrituras pendientes del SDK', async () => {
    const waiting = deferred();
    waitForPendingWrites.mockReturnValue(waiting.promise);
    let completed = false;
    const syncing = synchronizeWorkouts('user-1').then(() => { completed = true; });
    await Promise.resolve();
    await Promise.resolve();
    expect(completed).toBe(false);
    waiting.resolve();
    await syncing;
    expect(waitForPendingWrites).toHaveBeenCalledOnce();
    expect(completed).toBe(true);
  });
  it('solicita persistencia solo una vez tras guardar', async () => {
    const persist = vi.fn().mockResolvedValue(true);
    Object.defineProperty(navigator, 'storage', { configurable: true, value: { persisted: vi.fn().mockResolvedValue(false), persist } });
    await saveNewWorkout(options);
    await saveNewWorkout(options);
    expect(persist).toHaveBeenCalledOnce();
  });
  it('no solicita persistencia si ya está concedida', async () => {
    const persist = vi.fn();
    Object.defineProperty(navigator, 'storage', { configurable: true, value: { persisted: vi.fn().mockResolvedValue(true), persist } });
    await saveNewWorkout(options);
    expect(persist).not.toHaveBeenCalled();
  });
});
