// @vitest-environment jsdom
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import StatsView from '../StatsView';
import { WorkoutHeatmap } from '../history/WorkoutHeatmap';

const mocks = vi.hoisted(() => ({ workouts: [] }));
vi.mock('../../context/WorkoutsContext', () => ({
    useWorkouts: () => ({ workouts: mocks.workouts, loading: false })
}));
vi.mock('../../hooks/useStreakProtections', () => ({ REASON_LABELS: {} }));
vi.mock('recharts', () => ({
    ResponsiveContainer: ({ children }) => <div>{children}</div>,
    BarChart: ({ data }) => <pre data-testid="frequency">{JSON.stringify(data)}</pre>,
    AreaChart: () => null, Area: () => null, XAxis: () => null,
    YAxis: () => null, CartesianGrid: () => null, Tooltip: () => null, Bar: () => null
}));

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-07-05T23:30:00Z'));
    mocks.workouts = [{
        date: '2026-07-05T23:30:00Z', createdAt: new Date('2026-06-24T12:00:00Z'), exercises: []
    }];
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('estadísticas con calendario de Madrid', () => {
    it('muestra la frecuencia de lunes a domingo con la fecha efectiva', () => {
        render(<StatsView embed type="frequency" />);
        expect(JSON.parse(screen.getByTestId('frequency').textContent)).toEqual([
            { name: 'LUN', sesiones: 1 }, { name: 'MAR', sesiones: 0 },
            { name: 'MIÉ', sesiones: 0 }, { name: 'JUE', sesiones: 0 },
            { name: 'VIE', sesiones: 0 }, { name: 'SÁB', sesiones: 0 },
            { name: 'DOM', sesiones: 0 }
        ]);
    });

    it('sitúa el entreno en el lunes del heatmap y lo marca como hoy', () => {
        render(<WorkoutHeatmap workouts={mocks.workouts} />);
        const day = screen.getByRole('button', { name: '2026-07-06: 1 entrenamientos' });
        expect(day.disabled).toBe(false);
        expect(day.querySelector('span.border')).toBeTruthy();
        expect(screen.getByRole('button', { name: '2026-06-24: 0 entrenamientos' })).toBeTruthy();
        expect(screen.getAllByRole('button')).toHaveLength(371);
    });
});
