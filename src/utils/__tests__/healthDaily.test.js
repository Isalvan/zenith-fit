import { describe, it, expect } from 'vitest';
import {
    bucketsByDay, samplesByDay, sleepByDay, weightByDay, buildDailyDocs,
    syncWindow, chunkRange, importedWorkoutId, workoutToCardio, isStrengthWorkout, cardioTypeFor,
} from '../healthDaily';

describe('bucketsByDay', () => {
    it('agrupa los cubos diarios por fecha de Madrid', () => {
        const out = bucketsByDay([
            { startDate: '2026-12-06T23:00:00.000Z', endDate: '2026-12-07T23:00:00.000Z', value: 8000, values: { sum: 8000 } },
        ]);
        expect(out['2026-12-07']).toEqual({ sum: 8000, value: 8000 });
    });
});

describe('samplesByDay', () => {
    it('calcula media, mínimo y último valor', () => {
        const out = samplesByDay([
            { value: 97, startDate: '2026-12-07T02:00:00Z' },
            { value: 93, startDate: '2026-12-07T03:00:00Z' },
            { value: 98, startDate: '2026-12-07T08:00:00Z' },
            { value: 'x', startDate: '2026-12-07T09:00:00Z' },
        ]);
        expect(out['2026-12-07'].avg).toBeCloseTo(96);
        expect(out['2026-12-07'].min).toBe(93);
        expect(out['2026-12-07'].last).toBe(98);
    });
});

describe('sleepByDay', () => {
    it('asigna la noche al día en que te despiertas y suma las fases', () => {
        const out = sleepByDay([{
            startDate: '2026-12-06T22:30:00Z',
            endDate: '2026-12-07T06:30:00Z',
            stages: [
                { stage: 'light', durationMinutes: 240 },
                { stage: 'deep', durationMinutes: 90 },
                { stage: 'rem', durationMinutes: 110 },
                { stage: 'awake', durationMinutes: 40 },
            ],
        }]);
        expect(out['2026-12-07']).toMatchObject({ minutes: 440, inBedMinutes: 480, deep: 90, rem: 110, light: 240, awake: 40 });
        expect(out['2026-12-06']).toBeUndefined();
    });

    it('sin fases, el tiempo dormido es el tiempo en cama', () => {
        const out = sleepByDay([{ startDate: '2026-12-07T00:00:00Z', endDate: '2026-12-07T07:00:00Z' }]);
        expect(out['2026-12-07']).toMatchObject({ minutes: 420, inBedMinutes: 420 });
        expect(out['2026-12-07'].deep).toBeUndefined();
    });

    it('suma la siesta y conserva el horario de la sesión más larga', () => {
        const out = sleepByDay([
            { startDate: '2026-12-06T23:00:00Z', endDate: '2026-12-07T06:00:00Z' },
            { startDate: '2026-12-07T14:00:00Z', endDate: '2026-12-07T14:30:00Z' },
        ]);
        expect(out['2026-12-07'].minutes).toBe(450);
        expect(out['2026-12-07'].start).toBe('2026-12-06T23:00:00.000Z');
    });
});

describe('weightByDay', () => {
    it('se queda con el último pesaje del día y descarta valores imposibles', () => {
        const out = weightByDay([
            { value: 80.04, startDate: '2026-12-07T07:00:00Z' },
            { value: 79.66, startDate: '2026-12-07T20:00:00Z' },
            { value: 2, startDate: '2026-12-08T07:00:00Z' },
        ]);
        expect(out).toEqual({ '2026-12-07': 79.7 });
    });
});

describe('buildDailyDocs', () => {
    it('junta las fuentes y omite campos vacíos o fuera de rango', () => {
        const docs = buildDailyDocs({
            steps: { '2026-12-07': { sum: 9123.4 } },
            distance: { '2026-12-07': { sum: 6543 } },
            heartRate: { '2026-12-07': { average: 71.6, min: 48, max: 300 } },
            restingHeartRate: { '2026-12-07': { average: 52.2 } },
            spo2: { '2026-12-07': { avg: 96.44, min: 91 } },
            hrv: { '2026-12-08': { avg: 41.3 } },
            sleep: { '2026-12-07': { minutes: 430, inBedMinutes: 470, start: null, end: null } },
        });
        expect(docs).toEqual([
            {
                date: '2026-12-07',
                steps: 9123,
                distanceKm: 6.54,
                heartRate: { avg: 72, min: 48 },
                restingHr: 52,
                spo2: { avg: 96.4, min: 91 },
                sleep: { minutes: 430, inBedMinutes: 470, start: null, end: null },
            },
            { date: '2026-12-08', hrv: 41 },
        ]);
    });

    it('no genera días sin datos', () => {
        expect(buildDailyDocs({ steps: { '2026-12-07': { sum: -5 } } })).toEqual([]);
    });
});

describe('syncWindow y chunkRange', () => {
    const now = Date.UTC(2026, 11, 8, 12);
    const day = 86400000;

    it('la primera vez pide los últimos 30 días', () => {
        expect(syncWindow({ now }).start.getTime()).toBe(now - 30 * day);
    });

    it('después repite los 3 últimos días, sin pasar del límite', () => {
        expect(syncWindow({ lastSyncMs: now - day, now }).start.getTime()).toBe(now - 4 * day);
        expect(syncWindow({ lastSyncMs: now - 100 * day, now }).start.getTime()).toBe(now - 30 * day);
    });

    it('trocea en tramos semanales', () => {
        const parts = chunkRange(new Date(now - 10 * day), new Date(now), 7);
        expect(parts).toHaveLength(2);
        expect(parts[1].end.getTime()).toBe(now);
    });
});

describe('entrenos del reloj', () => {
    const run = {
        workoutType: 'running', duration: 1830, totalDistance: 5230, totalEnergyBurned: 401.6,
        startDate: '2026-12-07T17:00:00Z', endDate: '2026-12-07T17:30:30Z',
        sourceName: 'Galaxy Watch', platformId: 'ab:cd-12',
    };

    it('genera un id estable y válido', () => {
        expect(importedWorkoutId(run)).toBe('hc-abcd-12');
    });

    it('convierte a cardio de Zenith', () => {
        expect(workoutToCardio(run, { avgHeartRate: 151.4, steps: 5100 })).toEqual({
            name: 'Cardio: Correr',
            sessionType: 'cardio',
            startTime: '18:00',
            endTime: '18:30',
            notes: 'Importado de Health Connect (Galaxy Watch)',
            cardioStats: { type: 'Correr', duration: 31, distance: 5.23, calories: 402, heartRate: 151, steps: 5100 },
        });
    });

    it('distingue fuerza y tipos sin equivalente', () => {
        expect(isStrengthWorkout({ workoutType: 'weightlifting' })).toBe(true);
        expect(isStrengthWorkout(run)).toBe(false);
        expect(cardioTypeFor('swimming')).toBe('Otro');
    });
});
