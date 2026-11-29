// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  auth: { currentUser: null },
  authCallback: null,
  unsubscribeAuth: vi.fn(),
  listeners: [],
  onSnapshot: vi.fn(),
  onAuthStateChanged: vi.fn()
}));

vi.mock('../../firebase', () => ({ auth: mocks.auth, db: {} }));
vi.mock('firebase/auth', () => ({ onAuthStateChanged: mocks.onAuthStateChanged }));
vi.mock('firebase/firestore', () => ({
  collection: (_db, path) => ({ type: 'collection', path }),
  where: (...args) => ({ type: 'where', args }),
  orderBy: (...args) => ({ type: 'orderBy', args }),
  query: (...args) => ({ type: 'query', args }),
  doc: (_db, ...path) => ({ type: 'doc', path }),
  onSnapshot: mocks.onSnapshot
}));

import { WorkoutsProvider, useWorkouts } from '../WorkoutsContext';
import { useDashboardMetrics } from '../../hooks/useDashboardMetrics';
import { calculateCanonicalStreak } from '../../utils/streakCalculator';

const wrapper = ({ children }) => <WorkoutsProvider>{children}</WorkoutsProvider>;
const changeUser = (user) => act(() => {
  mocks.auth.currentUser = user;
  mocks.authCallback(user);
});
const workoutListener = () => mocks.listeners.findLast(listener => listener.ref.type === 'query');
const makeDocument = (id, data, hasPendingWrites = false) => ({
  id,
  data: vi.fn(() => data),
  metadata: { hasPendingWrites }
});
const emitWorkouts = (docs) => act(() => workoutListener().next({ docs }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.currentUser = null;
  mocks.listeners = [];
  mocks.onAuthStateChanged.mockImplementation((_auth, callback) => {
    mocks.authCallback = callback;
    callback(mocks.auth.currentUser);
    return mocks.unsubscribeAuth;
  });
  mocks.onSnapshot.mockImplementation((ref, optionsOrNext, nextOrError, error) => {
    const unsubscribe = vi.fn();
    mocks.listeners.push({
      ref,
      next: typeof optionsOrNext === 'function' ? optionsOrNext : nextOrError,
      error: typeof optionsOrNext === 'function' ? nextOrError : error,
      unsubscribe
    });
    return unsubscribe;
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('WorkoutsProvider', () => {
  it('ofrece un valor estable fuera del proveedor', () => {
    const { result, rerender } = renderHook(() => useWorkouts());
    const value = result.current;
    expect(value).toMatchObject({ workouts: [], loading: false, error: null });
    rerender();
    expect(result.current).toBe(value);
  });

  it('normaliza y ordena por fecha efectiva con una sola consulta compartida', () => {
    const { result, rerender } = renderHook(() => [useWorkouts(), useWorkouts(), useWorkouts()], { wrapper });
    changeUser({ uid: 'u1' });
    expect(result.current[0].loading).toBe(true);
    expect(mocks.onSnapshot).toHaveBeenCalledTimes(1);
    expect(mocks.onSnapshot.mock.calls[0][0].args).toEqual([
      { type: 'collection', path: 'workouts' },
      { type: 'where', args: ['userId', '==', 'u1'] },
      { type: 'orderBy', args: ['createdAt', 'desc'] }
    ]);
    expect(mocks.onSnapshot.mock.calls[0][1]).toEqual({ includeMetadataChanges: true });
    const date = { toDate: () => new Date('2026-10-09T08:00:00Z') };
    const docs = [
      makeDocument('server-newest', { createdAt: { toDate: () => new Date('2026-10-10T08:00:00Z') }, date: '2026-10-07T08:00:00Z' }),
      makeDocument('effective-newest', { createdAt: new Date('2026-10-08T08:00:00Z'), date }, true),
      makeDocument('legacy', { createdAt: new Date('2026-10-08T09:00:00Z') }),
      makeDocument('invalid', { date: 'inválida', createdAt: 0 })
    ];
    emitWorkouts(docs);
    const value = result.current[0];
    expect(value.loading).toBe(false);
    expect(value.error).toBeNull();
    expect(value.workouts.map(workout => workout.id)).toEqual(['effective-newest', 'legacy', 'server-newest', 'invalid']);
    expect(value.workouts[0]).toMatchObject({ date, createdAt: new Date('2026-10-09T08:00:00Z'), hasPendingWrites: true });
    expect(value.workouts[1].hasPendingWrites).toBe(false);
    docs.forEach(document => expect(document.data).toHaveBeenCalledWith({ serverTimestamps: 'estimate' }));
    expect(result.current[1]).toBe(value);
    rerender();
    expect(result.current[0]).toBe(value);

    docs[1].metadata.hasPendingWrites = false;
    emitWorkouts(docs);
    expect(result.current[0].workouts[0].hasPendingWrites).toBe(false);
  });

  it('conserva el array y no lee datos cuando cambian solo metadatos', () => {
    const { result } = renderHook(() => useWorkouts(), { wrapper });
    changeUser({ uid: 'u1' });
    const document = makeDocument('w1', { createdAt: new Date() }, true);
    emitWorkouts([document]);
    const workouts = result.current.workouts;
    document.data.mockClear();
    document.metadata.hasPendingWrites = false;
    act(() => workoutListener().next({ docs: [document], docChanges: () => [], metadata: { fromCache: false } }));
    expect(result.current.workouts).toBe(workouts);
    expect(result.current.hasPendingWrites).toBe(false);
    expect(result.current.pendingWorkoutIds).toEqual([]);
    expect(result.current.workouts[0].hasPendingWrites).toBe(false);
    expect(result.current.syncReady).toBe(true);
    expect(document.data).not.toHaveBeenCalled();
  });

  it('vacía al cerrar sesión y descarta callbacks de la sesión anterior', () => {
    const { result, unmount } = renderHook(() => useWorkouts(), { wrapper });
    changeUser({ uid: 'u1' });
    const previousListener = workoutListener();
    emitWorkouts([makeDocument('w1', { createdAt: new Date() })]);
    changeUser(null);
    expect(previousListener.unsubscribe).toHaveBeenCalledOnce();
    expect(result.current).toMatchObject({ workouts: [], loading: false, error: null });
    act(() => previousListener.next({ docs: [makeDocument('stale', { createdAt: new Date() })] }));
    expect(result.current.workouts).toEqual([]);

    changeUser({ uid: 'u2' });
    emitWorkouts([makeDocument('w2', { createdAt: new Date() })]);
    expect(result.current.workouts.map(workout => workout.id)).toEqual(['w2']);
    const activeListener = workoutListener();
    unmount();
    expect(activeListener.unsubscribe).toHaveBeenCalledOnce();
    expect(mocks.unsubscribeAuth).toHaveBeenCalledOnce();
  });

  it('expone errores de lectura y los limpia al cambiar de usuario', () => {
    const { result } = renderHook(() => useWorkouts(), { wrapper });
    changeUser({ uid: 'u1' });
    const error = new Error('sin conexión');
    act(() => workoutListener().error(error));
    expect(result.current).toMatchObject({ workouts: [], loading: false, error });
    changeUser({ uid: 'u2' });
    expect(result.current).toMatchObject({ workouts: [], loading: true, error: null });
  });

  it('el dashboard conserva la racha de 128 entrenos y recalcula a medianoche', () => {
    vi.useFakeTimers();
    // Hora de Madrid explícita: la semana se cuenta en Europe/Madrid aunque la CI vaya en UTC
    vi.setSystemTime(new Date('2026-10-11T23:59:59+02:00'));
    const { result } = renderHook(() => ({ shared: useWorkouts(), dashboard: useDashboardMetrics() }), { wrapper });
    changeUser({ uid: 'u1' });
    const settingsListener = mocks.listeners.find(listener => listener.ref.type === 'doc');
    act(() => settingsListener.next({ exists: () => true, data: () => ({ availableDays: [1, 2, 3, 4] }) }));
    const docs = Array.from({ length: 128 }, (_, index) => {
      const date = new Date(2026, 9, 5 - Math.floor(index / 4) * 7 + index % 4, 10);
      return makeDocument(`w${index}`, {
        createdAt: { toDate: () => date },
        sessionType: 'strength',
        exercises: [{ sets: [{ rpe: 8 }] }]
      });
    });
    emitWorkouts(docs);
    expect(result.current.dashboard.loading).toBe(false);
    expect(result.current.dashboard.metrics).toMatchObject({ currentStreak: 128, sessionsWeek: 4, effectiveSetsWeek: 4, consistencyScore: 100 });
    expect(calculateCanonicalStreak({ workouts: result.current.shared.workouts.slice(0, 100) })).toBe(100);
    expect(mocks.listeners.filter(listener => listener.ref.type === 'query')).toHaveLength(1);
    act(() => vi.advanceTimersByTime(2000));
    expect(result.current.dashboard.metrics).toMatchObject({ currentStreak: 128, sessionsWeek: 0, effectiveSetsWeek: 0 });
    expect(mocks.listeners.filter(listener => listener.ref.type === 'doc')).toHaveLength(1);
  });
});
