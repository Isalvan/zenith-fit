// @vitest-environment jsdom
import React, { useState } from 'react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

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
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); vi.useRealTimers(); });

const Navigation = () => {
  const [view, setView] = useState('logger');
  return view === 'logger' ? <WorkoutLogger onBack={() => setView('today')} /> : <h1>Hoy</h1>;
};

describe('borrador del registro', () => {
  it('inicia el descanso al rellenar la serie y cambiar RPE no lo reinicia', () => {
    vi.useFakeTimers();
    render(<Navigation />);
    fireEvent.change(document.getElementById('input-weight-1-0'), { target: { value: '60' } });
    expect(screen.getByTestId('rest-timer-bar').dataset.state).toBe('idle');
    fireEvent.change(document.getElementById('input-reps-1-0'), { target: { value: '10' } });
    expect(screen.getByTestId('rest-timer-bar').dataset.state).toBe('resting');
    const completedAt = JSON.parse(localStorage.getItem('zenith_workout_draft')).exercises[0].sets[0].completedAt;
    act(() => vi.advanceTimersByTime(5000));
    fireEvent.change(document.getElementById('input-rpe-1-0'), { target: { value: '8' } });
    expect(screen.getByRole('timer').textContent).toBe('0:05 / 2:00');
    expect(JSON.parse(localStorage.getItem('zenith_workout_draft')).exercises[0].sets[0].completedAt).toBe(completedAt);
  });

  it('apuntar el peso de la siguiente serie no corta el descanso; las reps lo reinician', () => {
    vi.useFakeTimers();
    const exercises = [{ ...draft.exercises[0], sets: [{ weight: 60, reps: 10, completedAt: Date.now() }, { weight: '', reps: '' }] }];
    localStorage.setItem('zenith_workout_draft', JSON.stringify({ ...draft, exercises }));
    render(<Navigation />);
    act(() => vi.advanceTimersByTime(30000));
    fireEvent.change(document.getElementById('input-weight-1-1'), { target: { value: '60' } });
    expect(screen.getByRole('timer').textContent).toBe('0:30 / 2:00');
    fireEvent.change(document.getElementById('input-reps-1-1'), { target: { value: '8' } });
    expect(screen.getByRole('timer').textContent).toBe('0:00 / 2:00');
  });

  it('borrar las reps por error sigue contando el descanso anterior', () => {
    vi.useFakeTimers();
    const exercises = [{ ...draft.exercises[0], sets: [{ weight: 60, reps: 10, completedAt: Date.now() }, { weight: 60, reps: '' }] }];
    localStorage.setItem('zenith_workout_draft', JSON.stringify({ ...draft, exercises }));
    render(<Navigation />);
    act(() => vi.advanceTimersByTime(20000));
    fireEvent.change(document.getElementById('input-reps-1-1'), { target: { value: '8' } });
    expect(screen.getByRole('timer').textContent).toBe('0:00 / 2:00');
    act(() => vi.advanceTimersByTime(2000));
    fireEvent.change(document.getElementById('input-reps-1-1'), { target: { value: '' } });
    expect(screen.getByRole('timer').textContent).toBe('0:22 / 2:00');
    expect(JSON.parse(localStorage.getItem('zenith_workout_draft')).exercises[0].sets[1].completedAt).toBeUndefined();
  });

  it('corregir el peso de una serie hecha no reinicia el descanso', () => {
    vi.useFakeTimers();
    const exercises = [{ ...draft.exercises[0], sets: [{ weight: 60, reps: 10, completedAt: Date.now() }] }];
    localStorage.setItem('zenith_workout_draft', JSON.stringify({ ...draft, exercises }));
    render(<Navigation />);
    act(() => vi.advanceTimersByTime(10000));
    fireEvent.change(document.getElementById('input-weight-1-0'), { target: { value: '62.5' } });
    expect(screen.getByRole('timer').textContent).toBe('0:10 / 2:00');
  });

  it('espera a completar todas las drops y conserva el sello al editar su RPE', () => {
    vi.useFakeTimers();
    const exercises = [{ ...draft.exercises[0], sets: [{ setKind: 'dropset', weight: 60, reps: 10, drops: [{ id: 'd1', weight: 40, reps: '' }] }] }];
    localStorage.setItem('zenith_workout_draft', JSON.stringify({ ...draft, exercises }));
    render(<Navigation />);
    expect(screen.getByTestId('rest-timer-bar').dataset.state).toBe('idle');
    fireEvent.change(screen.getAllByRole('spinbutton')[4], { target: { value: '8' } });
    expect(screen.getByRole('timer').textContent).toBe('0:00 / 2:30');
    act(() => vi.advanceTimersByTime(5000));
    fireEvent.change(screen.getAllByRole('spinbutton')[5], { target: { value: '8' } });
    expect(screen.getByRole('timer').textContent).toBe('0:05 / 2:30');
  });

  it('también inicia el descanso desde el modo focus', () => {
    vi.useFakeTimers();
    render(<Navigation />);
    fireEvent.click(screen.getByRole('button', { name: 'Modo focus' }));
    fireEvent.click(screen.getByText('Press banca'));
    fireEvent.change(screen.getAllByPlaceholderText('0')[0], { target: { value: '60' } });
    fireEvent.change(document.getElementById('focus-reps'), { target: { value: '10' } });
    expect(screen.getByTestId('rest-timer-bar').dataset.state).toBe('resting');
  });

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
