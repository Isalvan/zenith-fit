// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  workouts: []
}));

vi.mock('../../firebase', () => ({ auth: { currentUser: { uid: 'u1', displayName: 'Ana Pérez' } }, db: {} }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...path) => ({ path }),
  getDoc: vi.fn(async () => ({ exists: () => false }))
}));
vi.mock('../../hooks/useStreakProtections', () => ({
  REASON_LABELS: { sick: 'Enfermedad' },
  useStreakProtections: () => ({
    protections: [], protectionsMap: {},
    addProtection: vi.fn(), updateProtection: vi.fn(), deleteProtection: vi.fn()
  })
}));
vi.mock('../../hooks/useDashboardMetrics', () => ({
  useDashboardMetrics: () => ({
    loading: false,
    metrics: { effectiveSetsWeek: 12, sessionsWeek: 1, consistencyScore: 33, targetSessions: 3, currentStreak: 5, weekDays: [] }
  })
}));
vi.mock('../../context/WorkoutsContext', () => ({ useWorkouts: () => ({ workouts: mocks.workouts, loading: false, error: null }) }));
vi.mock('../StatsView', () => ({ default: ({ type }) => <div data-testid={`stats-${type}`} /> }));
vi.mock('../workout-logger/SingleUseImportModal', () => ({ default: () => null }));
vi.mock('../streak/ProtectStreakModal', () => ({ default: () => null }));

import Dashboard from '../Dashboard';

// Lunes 12 de octubre de 2026, 10:00 en Madrid
const MONDAY = new Date('2026-10-12T08:00:00Z');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(MONDAY);
  mocks.workouts = [];
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Dashboard', () => {
  it('muestra el borrador en curso y permite continuarlo', () => {
    localStorage.setItem('zenith_workout_draft', JSON.stringify({ exercises: [{}, {}], startTime: '09:35' }));
    const onNavigate = vi.fn();
    render(<Dashboard onNavigate={onNavigate} onViewChange={vi.fn()} />);
    expect(screen.getByRole('status').textContent).toBe('Entreno en curso · 2 ejercicios · empezado 09:35');
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(onNavigate).toHaveBeenCalledWith();
    expect(screen.queryByRole('button', { name: 'Empezar' })).toBeNull();
  });

  it('ignora borradores vacíos o ilegibles', () => {
    localStorage.setItem('zenith_workout_draft', '{invalid');
    const { rerender } = render(<Dashboard onNavigate={vi.fn()} onViewChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Empezar' })).toBeTruthy();
    localStorage.setItem('zenith_workout_draft', JSON.stringify({ exercises: [] }));
    rerender(<Dashboard onNavigate={vi.fn()} onViewChange={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Continuar' })).toBeNull();
  });
  it('saluda y carga las gráficas en diferido', async () => {
    render(<Dashboard onNavigate={vi.fn()} onViewChange={vi.fn()} />);
    expect(screen.getByText('Ana')).toBeTruthy();
    expect(await screen.findByTestId('stats-volume')).toBeTruthy();
    expect(await screen.findByTestId('stats-muscle')).toBeTruthy();
  });

  it('ya no pinta ninguna tarjeta de multas', () => {
    render(<Dashboard onNavigate={vi.fn()} onViewChange={vi.fn()} />);
    expect(screen.queryByLabelText('Plazo y multas')).toBeNull();
    expect(document.body.textContent).not.toMatch(/multa|€/i);
  });
});
