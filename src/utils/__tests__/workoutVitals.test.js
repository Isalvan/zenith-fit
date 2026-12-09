import { describe, expect, it } from 'vitest';
import { buildWorkoutVitals, madridInstant, workoutWindow, workoutsToMatch } from '../workoutVitals';

// 10 de diciembre de 2026: invierno, Madrid = UTC+1.
const date = new Date('2026-12-10T17:00:00Z');
const at = (hhmmss) => new Date(`2026-12-10T${hhmmss}+01:00`).toISOString();
const sample = (hhmmss, value) => ({ startDate: at(hhmmss), endDate: at(hhmmss), value });

const strength = (overrides = {}) => ({
    id: 'w1',
    date,
    startTime: '18:00',
    endTime: '19:00',
    exercises: [
        { name: 'Press banca', sets: [{ timestamp: '18:10:00' }, { timestamp: '18:20:00' }] },
        { name: 'Sentadilla', sets: [{ timestamp: '18:35:00' }, { timestamp: '18:50:00' }] },
    ],
    ...overrides,
});

describe('madridInstant', () => {
    it('convierte la hora de Madrid en el instante correcto', () => {
        expect(madridInstant('2026-12-10', '18:00').toISOString()).toBe('2026-12-10T17:00:00.000Z');
        expect(madridInstant('2026-07-10', '18:00:30').toISOString()).toBe('2026-07-10T16:00:30.000Z');
    });

    it('rechaza horas inválidas', () => {
        expect(madridInstant('2026-12-10', '25:00')).toBeNull();
        expect(madridInstant('2026-12-10', '')).toBeNull();
        expect(madridInstant('2026-12-10', null)).toBeNull();
    });
});

describe('workoutWindow', () => {
    it('usa la hora de inicio y fin del entreno', () => {
        const w = workoutWindow(strength());
        expect(w.dateId).toBe('2026-12-10');
        expect(w.start.toISOString()).toBe(at('18:00:00'));
        expect(w.end.toISOString()).toBe(at('19:00:00'));
    });

    it('sin horas, usa la primera y la última serie', () => {
        const w = workoutWindow(strength({ startTime: '', endTime: null }));
        expect(w.start.toISOString()).toBe(at('18:10:00'));
        expect(w.end.toISOString()).toBe(at('18:50:00'));
    });

    it('cardio sin hora de fin: inicio + duración', () => {
        const w = workoutWindow({ id: 'c', date, startTime: '07:00', cardioStats: { duration: 30 }, sessionType: 'cardio' });
        expect((w.end - w.start) / 60000).toBe(30);
    });

    it('entreno que cruza la medianoche', () => {
        const w = workoutWindow(strength({ startTime: '23:30', endTime: '00:30', exercises: [] }));
        expect((w.end - w.start) / 60000).toBe(60);
    });

    it('descarta entrenos sin hora o de duración absurda', () => {
        expect(workoutWindow({ id: 'x', date, exercises: [] })).toBeNull();
        expect(workoutWindow(strength({ startTime: '08:00', endTime: '20:00' }))).toBeNull();
    });
});

describe('buildWorkoutVitals', () => {
    it('resume el pulso y el oxígeno dentro de la ventana y deja fuera lo de antes y después', () => {
        const heartRate = [
            sample('17:55:00', 70), // antes
            sample('18:05:00', 100),
            sample('18:05:30', 110),
            sample('18:15:00', 140),
            sample('18:40:00', 160),
            sample('18:45:00', 300), // lectura errónea
            sample('19:10:00', 80), // después
        ];
        const spo2 = [sample('18:30:00', 97), sample('18:31:00', 95)];
        const v = buildWorkoutVitals(strength(), { heartRate, spo2 });

        expect(v.workoutId).toBe('w1');
        expect(v.date).toBe('2026-12-10');
        expect(v.heartRate).toMatchObject({ avg: 128, min: 100, max: 160 });
        expect(v.heartRate.series).toEqual([{ m: 5, v: 105 }, { m: 15, v: 140 }, { m: 40, v: 160 }]);
        expect(v.spo2).toMatchObject({ avg: 96, min: 95, max: 97 });
        expect(v.spo2.series).toEqual([{ m: 30, v: 97 }, { m: 31, v: 95 }]);
    });

    it('calcula el pulso de cada ejercicio desde el fin del anterior hasta su última serie', () => {
        const heartRate = [sample('18:05:00', 100), sample('18:15:00', 120), sample('18:30:00', 150), sample('18:45:00', 170)];
        const v = buildWorkoutVitals(strength(), { heartRate });
        expect(v.exercises).toEqual([
            { index: 0, name: 'Press banca', avg: 110, max: 120 },
            { index: 1, name: 'Sentadilla', avg: 160, max: 170 },
        ]);
    });

    it('devuelve null si el reloj no midió nada en el entreno', () => {
        expect(buildWorkoutVitals(strength(), { heartRate: [sample('20:00:00', 90)] })).toBeNull();
        expect(buildWorkoutVitals({ id: 'x', date }, { heartRate: [sample('18:05:00', 90)] })).toBeNull();
    });

    it('no incluye campos vacíos', () => {
        const v = buildWorkoutVitals(strength({ exercises: [] }), { spo2: [sample('18:30:00', 98)] });
        expect(v.heartRate).toBeUndefined();
        expect(v.exercises).toBeUndefined();
        expect(v.spo2.avg).toBe(98);
    });
});

describe('workoutsToMatch', () => {
    it('solo entrenos terminados y dentro del rango', () => {
        const workouts = [
            strength({ id: 'hecho' }),
            strength({ id: 'en-curso', startTime: '18:30', endTime: '20:00' }),
            strength({ id: 'viejo', date: new Date('2026-11-01T17:00:00Z') }),
            { id: 'sin-hora', date },
        ];
        const ids = workoutsToMatch(workouts, { from: new Date('2026-12-05T00:00:00Z'), to: new Date(at('19:30:00')) })
            .map(({ workout }) => workout.id);
        expect(ids).toEqual(['hecho']);
    });
});
