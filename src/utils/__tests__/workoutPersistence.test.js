// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { setDoc, Timestamp, getDocsFromServer, waitForPendingWrites, runTransaction } from 'firebase/firestore';
import { saveWorkoutEdit } from '../workoutPersistence';
import { newWorkoutId, UNSYNCABLE_PREFIX, MAX_RECOVERY_ATTEMPTS, SCHEMA_VERSION, PENDING_PREFIX, resolveSessionDate, saveNewWorkout, settleOrQueue, recoverPendingWorkouts, retryArchivedWorkouts, synchronizeWorkouts } from '../workoutPersistence';

vi.mock('../../firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  doc: vi.fn((db, collection, id) => ({ collection, id })),
  setDoc: vi.fn(),
  serverTimestamp: vi.fn(() => 'server-sentinel'),
  Timestamp: { fromDate: vi.fn(date => ({ dateMs: date.getTime() })) },
  waitForPendingWrites: vi.fn(),
  collection: vi.fn((db, name) => ({ name })),
  documentId: vi.fn(() => '__name__'),
  query: vi.fn((ref, ...filters) => ({ ref, filters })),
  where: vi.fn((field, operator, value) => ({ field, operator, value })),
  orderBy: vi.fn(field => ({ orderBy: field })),
  startAt: vi.fn(id => ({ startAt: id })),
  limit: vi.fn(count => ({ limit: count })),
  getDocsFromServer: vi.fn(),
  runTransaction: vi.fn(),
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
  getDocsFromServer.mockResolvedValue({ docs: [] });
});

describe('edición transaccional', () => {
  const base = { exercises: [{ name: 'Press', sets: [{ weight: 10, reps: 10 }, { weight: 20, reps: 10 }] }], updatedAt: { seconds: 1, nanoseconds: 0 } };
  const mine = { ...base, exercises: [{ name: 'Press', sets: [{ weight: 15, reps: 10 }, { weight: 20, reps: 10 }] }] };
  const edit = { id: 'stable-id', userId: 'user-1', data: { exercises: mine.exercises }, base };
  function transaction(current) {
    const tx = { get: vi.fn().mockResolvedValue({ exists: () => true, data: () => current }), update: vi.fn() };
    runTransaction.mockImplementation(async (db, callback) => callback(tx));
    return tx;
  }
  it('guarda con la misma versión sin enviar la base al documento', async () => {
    const tx = transaction({ ...base, totalVolume: 0 });
    expect(await saveWorkoutEdit(edit)).toBe('synced');
    expect(tx.get).toHaveBeenCalledOnce();
    expect(tx.update).toHaveBeenCalledWith(expect.anything(), { exercises: mine.exercises, totalVolume: 350, updatedAt: 'server-sentinel' });
    expect(localStorage.getItem(key)).toBeNull();
  });
  it('fusiona el documento leído en la transacción y avisa solo tras confirmar', async () => {
    const tx = transaction({ ...base, updatedAt: { seconds: 2 }, exercises: [{ name: 'Press', sets: [{ weight: 25, reps: 10 }, { weight: 30, reps: 10 }] }] });
    const onConflicts = vi.fn();
    await saveWorkoutEdit({ ...edit, onConflicts });
    expect(tx.update.mock.calls[0][1].exercises[0].sets.map(s => s.weight)).toEqual([15, 30]);
    expect(onConflicts).toHaveBeenCalledWith(1);
  });
  it('recalcula los conflictos si Firestore reintenta la transacción', async () => {
    const tx = transaction(base);
    runTransaction.mockImplementation(async (db, callback) => {
      tx.get.mockResolvedValueOnce({ exists: () => true, data: () => ({ ...mine, updatedAt: { seconds: 2 }, exercises: [{ name: 'Press', sets: [{ weight: 99, reps: 10 }] }] }) });
      await callback(tx);
      return callback(tx);
    });
    const onConflicts = vi.fn();
    await saveWorkoutEdit({ ...edit, onConflicts });
    expect(onConflicts).not.toHaveBeenCalled();
  });
  it('encola sin conexión y al recuperar fusiona aunque el documento ya exista', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(await saveWorkoutEdit(edit)).toBe('queued');
    expect(JSON.parse(localStorage.getItem(key))).toMatchObject({ operation: 'edit', base });
    expect(runTransaction).not.toHaveBeenCalled();
    const tx = transaction({ ...base, updatedAt: { seconds: 2 }, exercises: [{ name: 'Press', sets: [{ weight: 10, reps: 10 }, { weight: 30, reps: 10 }, { weight: 40, reps: 10 }] }] });
    expect(await recoverPendingWorkouts({ userId: 'user-1' })).toMatchObject({ retried: 1 });
    expect(tx.update.mock.calls[0][1].exercises[0].sets.map(s => s.weight)).toEqual([15, 30, 40]);
    expect(getDocsFromServer).not.toHaveBeenCalled();
    expect(localStorage.getItem(key)).toBeNull();
    vi.restoreAllMocks();
  });
  it('mantiene la base tras fallar la transacción y notifica conflictos al recuperar', async () => {
    runTransaction.mockRejectedValueOnce({ code: 'unavailable' });
    expect(await saveWorkoutEdit(edit)).toBe('queued');
    expect(JSON.parse(localStorage.getItem(key)).base).toEqual(base);
    transaction({ ...base, updatedAt: { seconds: 2 }, exercises: [{ name: 'Press', sets: [{ weight: 25, reps: 10 }, { weight: 20, reps: 10 }] }] });
    const onMerge = vi.fn();
    window.addEventListener('zenith:workout-merge', onMerge);
    await recoverPendingWorkouts({ userId: 'user-1' });
    expect(onMerge.mock.calls[0][0].detail).toEqual({ userId: 'user-1', conflicts: 1 });
    window.removeEventListener('zenith:workout-merge', onMerge);
  });
  it('no recrea un entreno eliminado y conserva su copia local', async () => {
    runTransaction.mockImplementation(async (db, callback) => callback({ get: async () => ({ exists: () => false }) }));
    await expect(saveWorkoutEdit(edit)).rejects.toMatchObject({ code: 'not-found' });
    expect(localStorage.getItem(UNSYNCABLE_PREFIX + edit.id)).not.toBeNull();
  });
  it('no duplica una transacción pendiente y conserva su base si falla tarde', async () => {
    const pending = deferred();
    runTransaction.mockReturnValueOnce(pending.promise);
    const saving = saveWorkoutEdit(edit);
    await vi.advanceTimersByTimeAsync(4000);
    expect(await saving).toBe('queued');
    expect(await recoverPendingWorkouts({ userId: 'user-1' })).toMatchObject({ pending: 1 });
    expect(runTransaction).toHaveBeenCalledOnce();
    pending.reject({ code: 'unavailable' });
    await vi.advanceTimersByTimeAsync(0);
    expect(JSON.parse(localStorage.getItem(key)).base).toEqual(base);
    transaction(base);
    expect(await recoverPendingWorkouts({ userId: 'user-1' })).toMatchObject({ retried: 1 });
    expect(localStorage.getItem(key)).toBeNull();
  });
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
    expect(getDocsFromServer).not.toHaveBeenCalled();
    expect(setDoc).toHaveBeenCalledOnce();
    write.resolve();
    await Promise.resolve();
  });
  it('migra copias y borrador antiguos sin perder el origen de rutina', async () => {
    backup({ data: { ...options.data, routineId: 'r1' } });
    localStorage.setItem(draftKey, JSON.stringify(draft));
    getDocsFromServer.mockRejectedValue({ code: 'unavailable' });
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
  it('reintenta la copia archivada del usuario con su ID, fecha y series originales', async () => {
    const archive = UNSYNCABLE_PREFIX + options.id;
    const other = UNSYNCABLE_PREFIX + 'other-id';
    const data = { ...options.data, exercises: [{ name: 'Press', sets: [{ reps: 8, weight: 40 }] }] };
    localStorage.setItem(archive, JSON.stringify({ ...options, data, dateMs: 1000, attempts: MAX_RECOVERY_ATTEMPTS }));
    localStorage.setItem(other, JSON.stringify({ id: 'other-id', userId: 'other-user' }));
    getDocsFromServer.mockResolvedValueOnce({ docs: [{ id: 'subsequent-id' }] });
    expect(await retryArchivedWorkouts(options.userId)).toEqual({ ...emptySummary, retried: 1 });
    expect(getDocsFromServer).toHaveBeenCalledWith({
      ref: { name: 'workouts' },
      filters: [
        { field: 'userId', operator: '==', value: options.userId },
        { orderBy: '__name__' },
        { startAt: options.id },
        { limit: 1 },
      ],
    });
    expect(setDoc).toHaveBeenCalledExactlyOnceWith(
      { collection: 'workouts', id: options.id },
      { ...data, date: { dateMs: 1000 }, createdAt: 'server-sentinel', updatedAt: 'server-sentinel' },
    );
    expect(localStorage.getItem(archive)).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
    expect(localStorage.getItem(other)).not.toBeNull();
  });
  it('vuelve a archivar una copia cuando el reintento recibe un error definitivo', async () => {
    const archive = UNSYNCABLE_PREFIX + options.id;
    localStorage.setItem(archive, JSON.stringify({ ...options, dateMs: 1000, attempts: MAX_RECOVERY_ATTEMPTS }));
    setDoc.mockRejectedValueOnce(denied);
    expect(await retryArchivedWorkouts(options.userId)).toEqual({ ...emptySummary, unsyncable: 1 });
    expect(JSON.parse(localStorage.getItem(archive))).toMatchObject({
      id: options.id, data: options.data, dateMs: 1000, attempts: 1, lastError: 'permission-denied',
    });
    expect(localStorage.getItem(key)).toBeNull();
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
    getDocsFromServer.mockResolvedValue({ docs: [{ id: options.id }] });
    expect(await recoverPendingWorkouts({ userId: 'user-1' })).toEqual({ ...emptySummary, confirmed: 1 });
    expect(setDoc).not.toHaveBeenCalled();
  });
  it('ignora copias de otro usuario y copias ilegibles', async () => {
    backup({ userId: 'otro' });
    localStorage.setItem(PENDING_PREFIX + 'broken', '{');
    expect(await recoverPendingWorkouts({ userId: 'user-1' })).toEqual(emptySummary);
    expect(getDocsFromServer).not.toHaveBeenCalled();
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
