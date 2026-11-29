import { describe, it, expect } from 'vitest';
import { sessionRpe, sessionLoad, weeklyLoad, getLoadTrend } from '../trainingLoad';

const session = (dateId, { start = '10:00', end = '11:00', rpe = 8, ...extra } = {}) => ({
    createdAt: new Date(`${dateId}T08:00:00Z`),
    startTime: start,
    endTime: end,
    exercises: [{ name: 'X', sets: [{ weight: 50, reps: 5, rpe: 9, setType: 'W' }, { weight: 60, reps: 5, rpe }] }],
    ...extra
});
const NOW = new Date('2026-10-21T08:00:00Z'); // miércoles 21
const BASE = ['2026-10-13', '2026-10-06', '2026-09-29', '2026-09-22'].map((d) => session(d));

describe('carga de entrenamiento', () => {
    it('multiplica duración por RPE medio, sin calentamientos y con valores por defecto', () => {
        expect(sessionRpe(session('2026-10-01'))).toBe(8);
        expect(sessionLoad(session('2026-10-01'))).toBe(480);
        expect(sessionLoad({ exercises: [{ sets: [{ rpe: '' }] }] })).toBe(420); // 60 min × RPE 7
        expect(sessionLoad({ startTime: '10:00', endTime: '15:30' })).toBe(420); // duración incoherente → 60
        expect(sessionLoad({ sessionType: 'cardio', cardioStats: { duration: 45 } })).toBe(315);
    });

    it('suma la carga de una semana de lunes a domingo en Madrid', () => {
        const workouts = [
            session('2026-10-19'),
            // Domingo 18 a las 23:30 en Madrid: semana anterior
            { ...session('2026-10-18'), createdAt: new Date('2026-10-18T21:30:00Z') }
        ];
        expect(weeklyLoad(workouts, '2026-10-19')).toBe(480);
        expect(weeklyLoad(workouts, '2026-10-12')).toBe(480);
    });

    it('compara la semana en curso con la media de las 4 anteriores', () => {
        const high = getLoadTrend([...BASE, session('2026-10-19'), session('2026-10-20')], NOW);
        expect(high).toMatchObject({ state: 'high', label: 'Carga alta', ratio: 2, baseline: 480 });
        expect(getLoadTrend([...BASE, session('2026-10-20')], NOW)).toMatchObject({ state: 'ok', label: 'En rango' });
        expect(getLoadTrend([...BASE, session('2026-10-20', { end: '10:30' })], NOW)).toMatchObject({ state: 'low', label: 'Bajando el ritmo' });
        expect(getLoadTrend([session('2026-10-20')], NOW)).toMatchObject({ state: null, ratio: null });
    });
});
