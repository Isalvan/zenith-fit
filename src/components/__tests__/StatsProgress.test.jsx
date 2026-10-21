// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ workouts: [], weights: [] }));
vi.mock('../../firebase', () => ({ auth: { currentUser: null }, db: {} }));
vi.mock('../../context/WorkoutsContext', () => ({
    useWorkouts: () => ({ workouts: mocks.workouts, loading: false })
}));
vi.mock('../../hooks/useWeightLog', () => ({ useWeightLog: () => ({ entries: mocks.weights, loading: false }) }));
vi.mock('../../hooks/usePenaltyStatus', () => ({ usePenaltyStatus: () => ({ status: null, days: [], weeklyPlan: null, loading: false }) }));
vi.mock('../../hooks/useStreakProtections', () => ({ useStreakProtections: () => ({ protections: [] }) }));
vi.mock('../../hooks/useDashboardMetrics', () => ({ useDashboardMetrics: () => ({ metrics: { targetSessions: 3 } }) }));
vi.mock('recharts', () => ({
    ResponsiveContainer: ({ children }) => <div>{children}</div>,
    LineChart: ({ data }) => <pre data-testid="relative-chart">{JSON.stringify(data)}</pre>,
    BarChart: () => null, AreaChart: () => null, Area: () => null, Line: () => null, XAxis: () => null,
    YAxis: () => null, CartesianGrid: () => null, Tooltip: () => null, Bar: () => null
}));

import StatsView from '../StatsView';

const at = (dateId) => new Date(`${dateId}T09:00:00Z`);

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-21T10:00:00Z'));
    mocks.weights = [];
    mocks.workouts = [
        { id: 'w1', createdAt: at('2026-09-02'), exercises: [{ name: 'SENTADILLA', sets: [{ weight: 60, reps: 3, setType: 'W' }, { weight: 120, reps: 3 }, { weight: 90, reps: 10 }] }] },
        { id: 'w2', createdAt: at('2026-10-05'), exercises: [{ name: 'SENTADILLA', sets: [{ weight: 100, reps: 6 }] }] }
    ];
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('estadísticas de progreso', () => {
    it('muestra el mejor peso por rango de repeticiones con su fecha', async () => {
        render(<StatsView />);
        const card = await screen.findByText('Récords por rango de repeticiones');
        const ranges = card.closest('#rep-range-prs').querySelectorAll('.rep-range-pr');
        expect([...ranges].map((r) => r.textContent)).toEqual([
            '1-3 reps120KG× 3 · 02/09/2026',
            '4-8 reps100KG× 6 · 05/10/2026',
            '9+ reps90KG× 10 · 02/09/2026'
        ]);
    });

    it('avisa si no hay pesajes para la fuerza relativa', async () => {
        render(<StatsView />);
        expect((await screen.findByText(/Registra tu peso corporal/)).closest('#relative-strength-no-weights')).toBeTruthy();
    });

    it('con pesajes pinta la fuerza relativa y el DOTS', async () => {
        mocks.weights = [{ date: '2026-09-01', weight: 80 }];
        render(<StatsView />);
        const chart = JSON.parse((await screen.findByTestId('relative-chart')).textContent);
        expect(chart[0]).toMatchObject({ dateId: '2026-09-02', squat: 1.59, bodyweight: 80 });
        fireEvent.click(screen.getByRole('tab', { name: 'DOTS' }));
        expect(screen.getByRole('tab', { name: 'DOTS' }).getAttribute('aria-selected')).toBe('true');
    });

    it('permite volver a abrir el Wrapped de un mes cerrado', async () => {
        render(<StatsView />);
        const select = await screen.findByLabelText('Mes del resumen');
        expect([...select.options].map((o) => o.value)).toEqual(['2026-09']);
        fireEvent.click(screen.getByRole('button', { name: /Ver Wrapped/ }));
        const dialog = await screen.findByRole('dialog', { name: 'Tu septiembre en Zenith' }, { timeout: 8000 });
        expect(dialog.textContent).toMatch(/Septiembre 2026/);
    });
});
