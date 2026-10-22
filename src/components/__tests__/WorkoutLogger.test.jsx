// @vitest-environment jsdom
import React, { useState } from 'react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('../../firebase', () => ({ auth: { currentUser: null }, db: {} }));
vi.mock('../../context/WorkoutsContext', () => ({ useWorkouts: () => ({ workouts: [] }) }));
vi.mock('../ui/Toast', () => ({ useToast: () => vi.fn() }));
vi.mock('../../utils/achievementTracker', () => ({ checkAchievements: vi.fn() }));
vi.mock('../../utils/workoutPersistence', () => ({
  saveWorkoutDraft: draft => localStorage.setItem('zenith_workout_draft', JSON.stringify({ ...draft, schemaVersion: 1 })), clearWorkoutDraft: () => localStorage.removeItem('zenith_workout_draft'),
  newWorkoutId: () => 'workout-1', resolveSessionDate: vi.fn(), saveNewWorkout: vi.fn(), saveWorkoutEdit: vi.fn(), settleOrQueue: vi.fn()
}));

import WorkoutLogger from '../WorkoutLogger';
import { auth } from '../../firebase';
import { saveNewWorkout, saveWorkoutEdit, settleOrQueue } from '../../utils/workoutPersistence';
import { updateDoc } from 'firebase/firestore';

vi.mock('firebase/firestore', async importOriginal => ({
  ...await importOriginal(),
  doc: vi.fn((db, collection, id) => ({ collection, id })),
  collection: vi.fn(), query: vi.fn(), where: vi.fn(),
  onSnapshot: vi.fn(() => () => {}), updateDoc: vi.fn(),
  serverTimestamp: vi.fn(() => 'server-timestamp'), setDoc: vi.fn()
}));

const draft = {
  workoutId: 'draft-1', startedAt: Date.now(), startTime: '09:35',
  exercises: [{ id: 1, name: 'PRESS BANCA', muscle: 'PECHO', sets: [{ weight: '', reps: '', setType: 'R' }] }]
};

beforeEach(() => {
  auth.currentUser = null;
  vi.clearAllMocks();
  saveNewWorkout.mockResolvedValue('synced');
  saveWorkoutEdit.mockResolvedValue('synced');
  settleOrQueue.mockResolvedValue('synced');
  localStorage.setItem('zenith_workout_draft', JSON.stringify(draft));
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); vi.useRealTimers(); });

const Navigation = () => {
  const [view, setView] = useState('logger');
  return view === 'logger' ? <WorkoutLogger onBack={() => setView('today')} /> : <h1>Hoy</h1>;
};

describe('borrador del registro', () => {
  it.each(['salir', 'guardar'])('editar un entreno pasado y %s conserva intacto el borrador activo', async action => {
    auth.currentUser = { uid: 'user-1' };
    const activeDraft = localStorage.getItem('zenith_workout_draft');
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const onBack = vi.fn();
    render(<WorkoutLogger onBack={onBack} editData={{
      id: 'past-1', name: 'Entreno anterior', routineId: 'old-routine', routineName: 'Rutina anterior',
      exercises: [{ ...draft.exercises[0], sets: [{ weight: 40, reps: 8 }] }]
    }} />);
    fireEvent.change(document.querySelector('input[id^="input-weight-"]'), { target: { value: '60' } });
    fireEvent(document, new Event('visibilitychange'));
    expect(localStorage.getItem('zenith_workout_draft')).toBe(activeDraft);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: action === 'guardar' ? 'Actualizar' : 'Cancelar' }));
    });
    expect(onBack).toHaveBeenCalledOnce();
    expect(localStorage.getItem('zenith_workout_draft')).toBe(activeDraft);
    if (action === 'guardar') expect(saveWorkoutEdit).toHaveBeenCalledWith(expect.objectContaining({
      id: 'past-1',
      data: expect.objectContaining({ routineId: 'old-routine', routineName: 'Rutina anterior' }),
      base: expect.objectContaining({ exercises: [expect.objectContaining({ sets: [{ weight: 40, reps: 8 }] })] }),
    }));
  });

  it('guarda el origen de la rutina en el borrador y el entreno tras restaurarlo', async () => {
    auth.currentUser = { uid: 'user-1' };
    localStorage.clear();
    const routine = { id: 'routine-1', name: 'Empuje', exercises: draft.exercises };
    const mounted = render(<WorkoutLogger config={{ routine }} />);
    expect(JSON.parse(localStorage.getItem('zenith_workout_draft'))).toMatchObject({
      routineId: routine.id, routineName: routine.name
    });
    mounted.unmount();
    render(<WorkoutLogger />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Guardar' })); });
    expect(saveNewWorkout).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ routineId: routine.id, routineName: routine.name }),
      draft: expect.objectContaining({ routineId: routine.id, routineName: routine.name })
    }));
  });

  it('restaurar otro borrador desde una rutina conserva su origen real', () => {
    render(<WorkoutLogger config={{ routine: { id: 'other', name: 'Otra', exercises: [] } }} />);
    const restored = JSON.parse(localStorage.getItem('zenith_workout_draft'));
    expect(restored.routineId).toBeUndefined();
    expect(restored.routineName).toBeUndefined();
  });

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

describe('retomar, guardado y descanso por tipo', () => {
  const partial = [
    { id: 1, name: 'PRESS BANCA', muscle: 'PECHO', sets: [{ weight: 60, reps: 10, setType: 'R' }, { weight: 60, reps: 10, setType: 'R' }] },
    { id: 2, name: 'REMO CON BARRA', muscle: 'ESPALDA', sets: [{ weight: 50, reps: 8, setType: 'R' }, { weight: '', reps: '', setType: 'R' }] }
  ];

  it('muestra la tarjeta «Retomando» con minutos, series y siguiente ejercicio', () => {
    localStorage.setItem('zenith_workout_draft', JSON.stringify({ ...draft, startedAt: Date.now() - 42 * 60000, exercises: partial }));
    render(<WorkoutLogger onBack={vi.fn()} />);
    const card = screen.getByTestId('resume-card');
    expect(card.textContent).toContain('Retomando: 42 min · 3/4 series · siguiente: Remo con barra');
    fireEvent.click(within(card).getByRole('button', { name: 'Continuar' }));
    expect(screen.queryByTestId('resume-card')).toBeNull();
    expect(localStorage.getItem('zenith_workout_draft')).not.toBeNull();
  });

  it('«Descartar» de la tarjeta pide confirmación antes de borrar el borrador', () => {
    localStorage.setItem('zenith_workout_draft', JSON.stringify({ ...draft, exercises: partial }));
    const onBack = vi.fn();
    render(<WorkoutLogger onBack={onBack} />);
    fireEvent.click(within(screen.getByTestId('resume-card')).getByRole('button', { name: 'Descartar' }));
    expect(localStorage.getItem('zenith_workout_draft')).not.toBeNull();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Descartar entreno' }));
    expect(localStorage.getItem('zenith_workout_draft')).toBeNull();
    expect(onBack).toHaveBeenCalled();
  });

  it('no muestra la tarjeta si el borrador no tiene series apuntadas ni al editar un entreno pasado', () => {
    const { unmount } = render(<WorkoutLogger onBack={vi.fn()} />);
    expect(screen.queryByTestId('resume-card')).toBeNull();
    unmount();
    localStorage.setItem('zenith_workout_draft', JSON.stringify({ ...draft, exercises: partial }));
    render(<WorkoutLogger onBack={vi.fn()} editData={{ id: 'p1', name: 'Pasado', exercises: partial }} />);
    expect(screen.queryByTestId('resume-card')).toBeNull();
    expect(screen.queryByTestId('draft-status')).toBeNull();
  });

  it('indica «Guardado hace N s» y «Sin guardar» si falla la escritura del borrador', () => {
    vi.useFakeTimers();
    render(<WorkoutLogger onBack={vi.fn()} />);
    expect(screen.getByTestId('draft-status').textContent).toBe('Guardado hace 0 s');
    act(() => vi.advanceTimersByTime(10000));
    expect(screen.getByTestId('draft-status').textContent).toBe('Guardado hace 10 s');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('cuota'); });
    fireEvent.change(document.getElementById('input-weight-1-0'), { target: { value: '60' } });
    expect(screen.getByTestId('draft-status').textContent).toBe('Sin guardar');
  });

  it('en la rutina no hay indicador de guardado y sus descansos se guardan con ella', async () => {
    auth.currentUser = { uid: 'user-1' };
    render(<WorkoutLogger onBack={vi.fn()} config={{ isEditingRoutine: true, routine: {
      id: 'r1', name: 'Rutina', rest: { R: 100 }, exercises: draft.exercises
    } }} />);
    expect(screen.queryByTestId('draft-status')).toBeNull();
    expect(screen.getByLabelText('Descanso: normal').value).toBe('100');
    fireEvent.change(screen.getByLabelText('Descanso: fallo'), { target: { value: '200' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Actualizar' })); });
    expect(updateDoc).toHaveBeenCalledWith(
      { collection: 'routines', id: 'r1' },
      expect.objectContaining({ rest: { R: 100, F: 200 } })
    );
  });

  it('rechaza un descanso de rutina fuera de rango sin guardar', async () => {
    auth.currentUser = { uid: 'user-1' };
    render(<WorkoutLogger onBack={vi.fn()} config={{ isEditingRoutine: true, routine: { id: 'r1', name: 'Rutina', exercises: draft.exercises } }} />);
    fireEvent.change(screen.getByLabelText('Descanso: normal'), { target: { value: '5' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Actualizar' })); });
    expect(updateDoc).not.toHaveBeenCalled();
  });

  it('el descanso toma el valor de la rutina según el tipo de serie', () => {
    vi.useFakeTimers();
    const routine = { id: 'r1', name: 'Rutina', rest: { R: 100 }, exercises: draft.exercises };
    localStorage.clear();
    render(<WorkoutLogger onBack={vi.fn()} config={{ routine }} />);
    fireEvent.change(document.getElementById('input-weight-1-0') || document.querySelector('input[id^="input-weight-"]'), { target: { value: '60' } });
    fireEvent.change(document.querySelector('input[id^="input-reps-"]'), { target: { value: '10' } });
    expect(screen.getByRole('timer').textContent).toBe('0:00 / 1:40');
  });
});
