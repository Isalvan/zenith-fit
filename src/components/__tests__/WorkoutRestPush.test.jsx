// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ restEnabled: true }));
vi.mock('../../firebase', () => ({ db: {}, auth: { currentUser: { uid: 'u1', getIdToken: async () => 'token' } } }));
vi.mock('firebase/firestore', async importOriginal => ({
  ...await importOriginal(),
  doc: vi.fn((db, collection, id) => `${collection}/${id}`),
  collection: vi.fn(), query: vi.fn(), where: vi.fn(),
  onSnapshot: vi.fn((ref, callback) => {
    callback(ref === 'user_settings/u1'
      ? { exists: () => true, data: () => ({ restPushEnabled: mocks.restEnabled }) } : { docs: [] });
    return vi.fn();
  })
}));
vi.mock('../../utils/pushConfig', () => ({ PUSH_API_URL: 'https://push.test' }));
vi.mock('../../utils/pushSubscription', () => ({ isPushSupported: () => true }));
vi.mock('../../context/WorkoutsContext', () => ({ useWorkouts: () => ({ workouts: [] }) }));
vi.mock('../ui/Toast', () => ({ useToast: () => vi.fn() }));
vi.mock('../../utils/achievementTracker', () => ({ checkAchievements: vi.fn() }));
vi.mock('../../utils/workoutPersistence', () => ({
  saveWorkoutDraft: draft => localStorage.setItem('zenith_workout_draft', JSON.stringify({ ...draft, schemaVersion: 1 })), clearWorkoutDraft: () => localStorage.removeItem('zenith_workout_draft'),
  newWorkoutId: () => 'workout-1', resolveSessionDate: vi.fn(), saveNewWorkout: vi.fn(async () => 'saved'), settleOrQueue: vi.fn()
}));
import WorkoutLogger from '../WorkoutLogger';
const now = 1800000000000;
const exercise = { id: 1, name: 'PRESS BANCA', muscle: 'PECHO', sets: [{ weight: 60, reps: '' }] };
const advance = ms => act(() => vi.advanceTimersByTimeAsync(ms));
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(now); mocks.restEnabled = true;
  sessionStorage.clear();
  localStorage.setItem('zenith_workout_draft', JSON.stringify({ workoutId: 'draft', startedAt: now, exercises: [exercise] }));
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.stubGlobal('Notification', { permission: 'granted' });
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { ready: Promise.resolve({
    pushManager: { getSubscription: async () => ({}) }
  }) } });
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true })));
});
afterEach(async () => { cleanup(); await vi.runAllTimersAsync(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear(); });
const complete = () => fireEvent.change(document.getElementById('input-reps-1-0'), { target: { value: '10' } });
describe('push en WorkoutLogger', () => {
  it('apuntar reps programa, ajustar reprograma y ocultar cancela', async () => {
    render(<WorkoutLogger />); complete(); await advance(800);
    expect(JSON.parse(fetch.mock.calls[0][1].body).fireAt).toBe(now + 120000);
    fireEvent.click(screen.getByRole('button', { name: 'Sumar 15 segundos' })); await advance(800);
    expect(JSON.parse(fetch.mock.calls[1][1].body).fireAt).toBe(now + 135000);
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar descanso' })); await advance(0);
    expect(fetch.mock.calls[2][0]).toMatch(/cancel$/);
  });
  it.each(['guardar', 'descartar'])('%s cancela antes de salir', async action => {
    const onBack = vi.fn(); render(<WorkoutLogger onBack={onBack} />); complete(); await advance(800);
    if (action === 'guardar') fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    else {
      fireEvent.click(screen.getByRole('button', { name: 'Descartar entreno' }));
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Descartar entreno' }));
    }
    await advance(0);
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[1][0]).toMatch(/cancel$/);
  });
  it('no programa sin el ajuste del usuario', async () => {
    mocks.restEnabled = false; render(<WorkoutLogger />); complete(); await advance(800);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('editar rutina nunca programa, aunque incluya completedAt', async () => {
    render(<WorkoutLogger config={{ isEditingRoutine: true, routine: {
      id: 'routine', name: 'Rutina', exercises: [{ ...exercise, sets: [{ weight: 60, reps: 10, completedAt: now }] }]
    } }} />); await advance(2000);
    expect(fetch).not.toHaveBeenCalled();
  });
});
