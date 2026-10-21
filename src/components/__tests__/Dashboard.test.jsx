// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  penalty: { status: null, days: [], weeklyPlan: null, loading: false },
  workouts: [],
  plan: null,
  routines: []
}));

vi.mock('../../firebase', () => ({ auth: { currentUser: { uid: 'u1', displayName: 'Ana Pérez' } }, db: {} }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...path) => ({ path }),
  collection: (_db, ...path) => ({ path }),
  query: (ref) => ref,
  where: () => null,
  getDoc: vi.fn(async (ref) => (ref.path[0] === 'weekly_plans' && mocks.plan
    ? { exists: () => true, data: () => mocks.plan }
    : { exists: () => false })),
  getDocs: vi.fn(async () => ({ docs: mocks.routines.map((r) => ({ id: r.id, data: () => r })) }))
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
  mocks.plan = null;
  mocks.routines = [];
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

  it('sugiere la rutina pendiente más antigua y permite cambiar a la de hoy', async () => {
    vi.setSystemTime(new Date('2026-10-14T08:00:00Z')); // miércoles 14
    mocks.plan = { 1: 'r1', 2: 'r2', 3: 'r3' };
    mocks.routines = [
      { id: 'r1', name: 'Pierna', exercises: [{ name: 'SENTADILLA', sets: [{}, {}, {}] }] },
      { id: 'r2', name: 'Empuje', exercises: [{ name: 'PRESS DE BANCA', sets: [{}] }] },
      { id: 'r3', name: 'Tirón', exercises: [{ name: 'DOMINADAS', sets: [{}] }] }
    ];
    const onNavigate = vi.fn();
    render(<Dashboard onNavigate={onNavigate} onViewChange={vi.fn()} />);
    expect((await screen.findByText('Pendiente del lunes:')).id).toBe('today-pending-label');
    expect(screen.getByRole('heading', { name: 'Pierna' })).toBeTruthy();
    expect(screen.getByText('+1 pendiente')).toBeTruthy();
    expect(document.getElementById('today-duration').textContent).toBe('≈ 8 min');

    fireEvent.click(screen.getByRole('button', { name: 'Empezar' }));
    expect(onNavigate).toHaveBeenCalledWith({ routine: expect.objectContaining({ id: 'r1' }) });

    fireEvent.click(screen.getByRole('button', { name: 'Cambiar a la de hoy: Tirón' }));
    expect(screen.getByText('Hoy toca')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Tirón' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Volver a la pendiente: Pierna' })).toBeTruthy();
  });

  it('sin pendientes muestra la rutina de hoy como siempre', async () => {
    vi.setSystemTime(new Date('2026-10-13T08:00:00Z')); // martes 13
    mocks.plan = { 1: 'r1', 2: 'r2' };
    mocks.routines = [{ id: 'r1', name: 'Pierna', exercises: [] }, { id: 'r2', name: 'Empuje', exercises: [] }];
    mocks.workouts = [{ id: 'w1', createdAt: new Date('2026-10-12T08:00:00Z'), routineId: 'r1', startTime: '10:00', endTime: '11:00' }];
    render(<Dashboard onNavigate={vi.fn()} onViewChange={vi.fn()} />);
    expect(await screen.findByText('Hoy toca')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Empuje' })).toBeTruthy();
    expect(screen.queryByText(/Pendiente del/)).toBeNull();
    expect(document.getElementById('today-switch-routine')).toBeNull();
  });

  it('indica la carga de la semana frente a las 4 anteriores', () => {
    const at = (iso) => ({ id: iso, createdAt: new Date(iso), sessionType: 'strength', exercises: [] });
    mocks.workouts = [
      at('2026-09-14T08:00:00Z'), at('2026-09-21T08:00:00Z'), at('2026-09-28T08:00:00Z'), at('2026-10-05T08:00:00Z'),
      at('2026-10-12T06:00:00Z'), at('2026-10-12T07:00:00Z')
    ];
    render(<Dashboard onNavigate={vi.fn()} onViewChange={vi.fn()} />);
    const load = document.getElementById('training-load');
    expect(load.textContent).toBe('Carga alta');
    expect(load.dataset.state).toBe('high');
  });

  it('del 1 al 7 muestra el Wrapped del mes anterior y lo abre a pantalla completa', async () => {
    vi.setSystemTime(new Date('2026-11-03T09:00:00Z'));
    mocks.workouts = [
      { id: 'w1', createdAt: new Date('2026-10-20T08:00:00Z'), startTime: '10:00', endTime: '11:30', exercises: [{ name: 'Sentadilla', sets: [{ weight: 100, reps: 5 }] }] }
    ];
    render(<Dashboard onNavigate={vi.fn()} onViewChange={vi.fn()} />);
    const card = document.getElementById('wrapped-card');
    expect(card.textContent).toMatch(/Tu octubre en Zenith/);
    expect(card.textContent).toMatch(/1 sesión · 1,5 h/);
    fireEvent.click(card);
    // Las diapositivas se cargan en diferido: con la suite completa en paralelo pueden tardar
    const dialog = await screen.findByRole('dialog', { name: 'Tu octubre en Zenith' }, { timeout: 8000 });
    expect(dialog.textContent).toMatch(/sesión/);
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar resumen' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Tu octubre en Zenith' })).toBeNull());
  });

  it('fuera de los 7 primeros días no muestra el Wrapped', () => {
    mocks.workouts = [{ id: 'w1', createdAt: new Date('2026-09-20T08:00:00Z'), exercises: [] }];
    render(<Dashboard onNavigate={vi.fn()} onViewChange={vi.fn()} />);
    expect(document.getElementById('wrapped-card')).toBeNull();
  });
});
