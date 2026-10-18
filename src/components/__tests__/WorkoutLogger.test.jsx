// @vitest-environment jsdom
import React, { useState } from 'react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('../../firebase', () => ({ auth: { currentUser: null }, db: {} }));
vi.mock('../../context/WorkoutsContext', () => ({ useWorkouts: () => ({ workouts: [] }) }));
vi.mock('../ui/Toast', () => ({ useToast: () => vi.fn() }));
vi.mock('../../utils/achievementTracker', () => ({ checkAchievements: vi.fn() }));
vi.mock('../../utils/workoutPersistence', () => ({
  newWorkoutId: () => 'workout-1', resolveSessionDate: vi.fn(), saveNewWorkout: vi.fn(), settleOrQueue: vi.fn()
}));

import WorkoutLogger from '../WorkoutLogger';

const draft = {
  workoutId: 'draft-1', startedAt: Date.now(), startTime: '09:35',
  exercises: [{ id: 1, name: 'PRESS BANCA', muscle: 'PECHO', sets: [{ weight: '', reps: '', setType: 'R' }] }]
};

beforeEach(() => {
  localStorage.setItem('zenith_workout_draft', JSON.stringify(draft));
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });

const Navigation = () => {
  const [view, setView] = useState('logger');
  return view === 'logger' ? <WorkoutLogger onBack={() => setView('today')} /> : <h1>Hoy</h1>;
};

describe('borrador del registro', () => {
  it('confirma el descarte, borra el borrador y vuelve a Hoy', () => {
    render(<Navigation />);
    fireEvent.click(screen.getByRole('button', { name: 'Descartar entreno' }));
    expect(localStorage.getItem('zenith_workout_draft')).not.toBeNull();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Descartar entreno' }));
    expect(localStorage.getItem('zenith_workout_draft')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Hoy' })).toBeTruthy();
    fireEvent(document, new Event('visibilitychange'));
    expect(localStorage.getItem('zenith_workout_draft')).toBeNull();
  });

  it('cancelar el descarte mantiene el registro y Volver conserva los últimos cambios', () => {
    render(<Navigation />);
    fireEvent.click(screen.getByRole('button', { name: 'Descartar entreno' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.change(screen.getAllByRole('spinbutton')[0], { target: { value: '60' } });
    fireEvent.click(screen.getByRole('button', { name: 'Volver' }));
    expect(JSON.parse(localStorage.getItem('zenith_workout_draft')).exercises[0].sets[0].weight).toBe('60');
    expect(screen.getByRole('heading', { name: 'Hoy' })).toBeTruthy();
  });
});
