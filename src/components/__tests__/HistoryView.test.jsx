// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  ctx: { workouts: [], loading: false, error: null },
  batch: { set: vi.fn(), delete: vi.fn(), commit: vi.fn(async () => {}) },
  addDoc: vi.fn(),
  deleteDoc: vi.fn(),
}));
vi.mock('../../firebase', () => ({ db: {}, auth: { currentUser: { uid: 'u1' } } }));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => 'workouts'),
  doc: vi.fn((a, ...path) => (path.length ? path.join('/') : 'workouts/new')),
  onSnapshot: vi.fn(() => () => {}),
  writeBatch: vi.fn(() => mocks.batch),
  addDoc: mocks.addDoc,
  deleteDoc: mocks.deleteDoc,
}));
vi.mock('../../context/WorkoutsContext', () => ({ useWorkouts: () => mocks.ctx }));
vi.mock('../../hooks/useStreakProtections', () => ({
  REASON_LABELS: {},
  useStreakProtections: () => ({ protections: [], protectionsMap: {}, addProtection: vi.fn(), updateProtection: vi.fn(), deleteProtection: vi.fn() }),
}));
vi.mock('../ui/Toast', () => ({ useToast: () => vi.fn() }));
vi.mock('../streak/ProtectStreakModal', () => ({ default: () => null }));
vi.mock('../WorkoutLogger', () => ({ default: () => null }));
vi.mock('../history/WorkoutMergeModal', () => ({
  default: ({ isOpen, onMergeComplete }) => isOpen
    ? <button onClick={() => onMergeComplete({ name: 'fusion' }, { deleteIds: ['a', 'b'] }).catch(() => {})}>confirmar-fusion</button>
    : null,
}));
import HistoryView from '../HistoryView';

const workout = (i, extra = {}) => ({
  id: `w${i}`, sessionType: 'strength', exercises: [],
  createdAt: new Date(Date.UTC(2026, 0, 1 + (i % 28), 10)), ...extra,
});

afterEach(() => { cleanup(); vi.clearAllMocks(); mocks.ctx = { workouts: [], loading: false, error: null }; });

describe('HistoryView', () => {
  it('con error de carga no lo presenta como historial vacío y ofrece reintentar', () => {
    mocks.ctx = { workouts: [], loading: false, error: new Error('permiso') };
    render(<HistoryView />);
    expect(screen.getByText('No se pudo cargar el historial')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy();
    expect(screen.queryByText('Sin registros previos')).toBeNull();
  });

  it('pinta el historial por bloques con «Cargar más»', () => {
    mocks.ctx = { workouts: Array.from({ length: 70 }, (_, i) => workout(i)), loading: false, error: null };
    render(<HistoryView />);
    const rows = () => screen.getAllByText(/ejercicios/).length;
    expect(rows()).toBe(30);
    fireEvent.click(screen.getByRole('button', { name: /Cargar más/ }));
    expect(rows()).toBe(60);
    fireEvent.click(screen.getByRole('button', { name: /Cargar más/ }));
    expect(rows()).toBe(70);
    expect(screen.queryByRole('button', { name: /Cargar más/ })).toBeNull();
  });

  it('muestra el día por la fecha efectiva (date) y no por createdAt', () => {
    mocks.ctx = {
      workouts: [workout(1, { date: new Date(Date.UTC(2020, 4, 5, 10)), createdAt: new Date(Date.UTC(2026, 0, 2, 10)) })],
      loading: false, error: null,
    };
    render(<HistoryView />);
    expect(screen.getByText(/5 de may de 2020/)).toBeTruthy();
  });

  it('editar una sesión de cardio desde el detalle abre el editor de cardio, no el de fuerza', () => {
    const cardio = workout(1, { id: 'c1', sessionType: 'cardio', name: 'Cardio: Remo', cardioStats: { type: 'Remo', duration: 25 } });
    mocks.ctx = { workouts: [cardio], loading: false, error: null };
    const onEditCardio = vi.fn();
    const onEditWorkout = vi.fn();
    render(<HistoryView onEditCardio={onEditCardio} onEditWorkout={onEditWorkout} />);
    fireEvent.click(screen.getByText(/Cardio · 25 min/));
    fireEvent.click(screen.getByTitle('Editar entrenamiento'));
    expect(onEditCardio).toHaveBeenCalledWith(cardio);
    expect(onEditWorkout).not.toHaveBeenCalled();
  });

  it('la fusión crea la sesión y borra las originales en un solo lote', async () => {
    mocks.ctx = { workouts: [workout(1, { id: 'a' }), workout(2, { id: 'b' })], loading: false, error: null };
    render(<HistoryView />);
    fireEvent.click(screen.getByRole('button', { name: /Fusionar/ }));
    fireEvent.click(screen.getAllByText(/ejercicios/)[0]);
    fireEvent.click(screen.getAllByText(/ejercicios/)[1]);
    fireEvent.click(await screen.findByText('confirmar-fusion'));
    await waitFor(() => expect(mocks.batch.commit).toHaveBeenCalledTimes(1));
    expect(mocks.batch.set).toHaveBeenCalledWith('workouts/new', expect.objectContaining({ name: 'fusion', userId: 'u1' }));
    // Cada original se borra junto con sus constantes del reloj, en el mismo lote.
    expect(mocks.batch.delete.mock.calls.map(([ref]) => ref).sort()).toEqual([
      'workout_vitals/u1/workouts/a', 'workout_vitals/u1/workouts/b', 'workouts/a', 'workouts/b',
    ]);
    expect(mocks.addDoc).not.toHaveBeenCalled();
    expect(mocks.deleteDoc).not.toHaveBeenCalled();
  });
});
