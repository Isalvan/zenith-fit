// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  penalty: { status: null, days: [], weeklyPlan: null, loading: false },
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
vi.mock('../../hooks/usePenaltyStatus', () => ({ usePenaltyStatus: () => mocks.penalty }));
vi.mock('../../context/WorkoutsContext', () => ({ useWorkouts: () => ({ workouts: mocks.workouts, loading: false, error: null }) }));
vi.mock('../StatsView', () => ({ default: ({ type }) => <div data-testid={`stats-${type}`} /> }));
vi.mock('../workout-logger/SingleUseImportModal', () => ({ default: () => null }));
vi.mock('../streak/ProtectStreakModal', () => ({ default: () => null }));

import Dashboard from '../Dashboard';

// Lunes 12 de octubre de 2026, 10:00 en Madrid
const MONDAY = new Date('2026-10-12T08:00:00Z');
const PLAN = { 1: 'r1', 3: 'r2', 5: 'r3' };
const STATUS = {
  timezone: 'Europe/Madrid', penaltyAmount: 10, currency: 'EUR', flexibleWeekly: true,
  planEffectiveFrom: '2026-07-27', evaluatedAt: new Date('2026-10-12T02:00:00Z'),
  lastRun: { ok: true, at: new Date('2026-10-12T02:00:00Z'), message: null }
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(MONDAY);
  mocks.penalty = { status: null, days: [], weeklyPlan: null, loading: false };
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

  it('sin plan semanal no pinta la tarjeta de plazo y multas', () => {
    render(<Dashboard onNavigate={vi.fn()} onViewChange={vi.fn()} />);
    expect(screen.queryByLabelText('Plazo y multas')).toBeNull();
  });

  it('con plan pero sin espejo del worker muestra el plazo sin importes', () => {
    mocks.penalty = { status: null, days: [], weeklyPlan: PLAN, loading: false };
    render(<Dashboard onNavigate={vi.fn()} onViewChange={vi.fn()} />);
    const card = screen.getByLabelText('Plazo y multas');
    expect(card.textContent).toMatch(/Te faltan 3 sesiones esta semana/);
    expect(card.textContent).toMatch(/Quedan 7 días/);
    expect(card.textContent).not.toMatch(/€/);
  });

  it('con espejo muestra el dinero en juego, descuenta los entrenos y abre el historial', () => {
    mocks.penalty = {
      status: STATUS, weeklyPlan: PLAN, loading: false,
      days: [{ date: '2026-10-07', status: 'MULTADO', amount: 10, refundedAmount: null, reason: null }]
    };
    mocks.workouts = [
      { id: 'w1', createdAt: new Date('2026-10-12T07:00:00Z'), sessionType: 'strength' },
      { id: 'c1', createdAt: new Date('2026-10-12T07:30:00Z'), sessionType: 'cardio' }
    ];
    render(<Dashboard onNavigate={vi.fn()} onViewChange={vi.fn()} />);
    const card = screen.getByLabelText('Plazo y multas');
    expect(card.textContent).toMatch(/Te faltan 2 sesiones esta semana/);
    expect(card.textContent).toMatch(/Quedan 6 días/);
    expect(card.textContent).toMatch(/En juego: 20,00\s€/);

    fireEvent.click(screen.getByRole('button', { name: 'Ver historial' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toMatch(/Multa −10,00\s€/);
  });

  it('usa el singular cuando falta una sesión y queda un día', () => {
    // Domingo 18 de octubre, sin entreno hoy: queda 1 día y falta 1 sesión
    vi.setSystemTime(new Date('2026-10-18T08:00:00Z'));
    mocks.penalty = { status: STATUS, days: [], weeklyPlan: PLAN, loading: false };
    mocks.workouts = [
      { id: 'w1', createdAt: new Date('2026-10-13T07:00:00Z'), sessionType: 'strength' },
      { id: 'w2', createdAt: new Date('2026-10-15T07:00:00Z'), sessionType: 'strength' }
    ];
    render(<Dashboard onNavigate={vi.fn()} onViewChange={vi.fn()} />);
    const card = screen.getByLabelText('Plazo y multas');
    expect(card.textContent).toMatch(/Sin margen: te toca entrenar hoy/);
    expect(card.textContent).toMatch(/Queda 1 día/);
    expect(card.textContent).toMatch(/En juego: 10,00\s€/);
  });
});
