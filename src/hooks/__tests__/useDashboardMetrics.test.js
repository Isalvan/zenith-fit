// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDashboardMetrics } from '../useDashboardMetrics';

const mocks = vi.hoisted(() => ({ workouts: [] }));
vi.mock('../../firebase', () => ({ auth: { currentUser: { uid: 'u1' } }, db: {} }));
vi.mock('firebase/firestore', () => ({
    doc: vi.fn(),
    onSnapshot: (_ref, callback) => {
        callback({ exists: () => true, data: () => ({ weeklyTarget: 1 }) });
        return () => {};
    }
}));
vi.mock('../../context/WorkoutsContext', () => ({
    useWorkouts: () => ({ workouts: mocks.workouts, loading: false })
}));

beforeEach(() => { vi.useFakeTimers(); mocks.workouts = []; });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('useDashboardMetrics en Madrid', () => {
    it('agrupa por fecha efectiva y limita las sesiones a lunes-domingo', () => {
        vi.setSystemTime(new Date('2026-07-05T23:30:00Z'));
        mocks.workouts = [
            { date: '2026-07-05T23:30:00Z', createdAt: new Date('2026-06-24T12:00:00Z'), exercises: [{ sets: [{ reps: 8, rpe: 9 }] }] },
            { date: '2026-07-13', createdAt: new Date('2026-07-06T12:00:00Z') }
        ];
        const { result } = renderHook(() => useDashboardMetrics());
        expect(result.current.metrics).toMatchObject({ sessionsWeek: 1, effectiveSetsWeek: 1, currentStreak: 1 });
        expect(result.current.metrics.weekDays[0]).toMatchObject({ id: '2026-07-06', trained: true, isToday: true });
        expect(result.current.metrics.weekDays[6].id).toBe('2026-07-12');
    });

    it.each([
        ['2026-03-28T22:59:59Z', '2026-03-29'],
        ['2026-10-24T21:59:59Z', '2026-10-25']
    ])('recalcula a medianoche de Madrid desde %s', (instant, expected) => {
        vi.setSystemTime(new Date(instant));
        const { result } = renderHook(() => useDashboardMetrics());
        act(() => vi.advanceTimersByTime(2000));
        expect(result.current.metrics.weekDays.find(day => day.isToday).id).toBe(expected);
    });
});
