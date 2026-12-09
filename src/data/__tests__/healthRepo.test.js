import { describe, it, expect, vi } from 'vitest';

vi.mock('../../firebase', () => ({ db: {} }));

const { healthFromApi, healthToApi } = await import('../repos/health');

const apiDay = {
    id: '0193-uuid', date: '2026-12-07', steps: 9123, distance_km: 6.54, active_kcal: 420,
    heart_rate: { avg: 72, min: 48, max: null }, resting_heart_rate: 52, hrv_ms: null,
    spo2: { avg: 96.4, min: 91 }, respiratory_rate: null, vo2max: 44.1,
    sleep: { minutes: 440, in_bed_minutes: 480, deep_minutes: 90, rem_minutes: 110, light_minutes: 240, awake_minutes: 40,
        start: '2026-12-06T22:30:00.000000Z', end: '2026-12-07T06:30:00.000000Z' },
    source: 'health_connect', synced_at: '2026-12-08T10:00:00.000000Z',
};

describe('repositorio de salud', () => {
    it('convierte la API a la forma de la interfaz sin campos vacíos', () => {
        expect(healthFromApi(apiDay)).toEqual({
            id: '2026-12-07', date: '2026-12-07', steps: 9123, distanceKm: 6.54, activeKcal: 420,
            heartRate: { avg: 72, min: 48 }, restingHr: 52, spo2: { avg: 96.4, min: 91 }, vo2max: 44.1,
            sleep: { minutes: 440, inBedMinutes: 480, deep: 90, rem: 110, light: 240, awake: 40,
                start: '2026-12-06T22:30:00.000000Z', end: '2026-12-07T06:30:00.000000Z' },
            source: 'health_connect',
        });
    });

    it('un día sin sueño ni pulso no trae bloques vacíos', () => {
        const day = healthFromApi({ date: '2026-12-08', steps: 10, heart_rate: { avg: null, min: null, max: null }, spo2: { avg: null, min: null },
            sleep: { minutes: null, in_bed_minutes: null, start: null, end: null } });
        expect(day).toEqual({ id: '2026-12-08', date: '2026-12-08', steps: 10 });
    });

    it('envía a la API solo los campos con dato, para que el backend conserve el resto', () => {
        expect(healthToApi({ date: '2026-12-07', steps: 9123, heartRate: { avg: 72 }, sleep: { minutes: 430, inBedMinutes: 470, start: null, end: null } }))
            .toEqual({ date: '2026-12-07', steps: 9123, heart_rate: { avg: 72 }, sleep: { minutes: 430, in_bed_minutes: 470 } });
    });

    it('ida y vuelta conserva los datos', () => {
        const ui = healthFromApi(apiDay);
        expect(healthFromApi({ ...healthToApi(ui), source: 'health_connect' })).toEqual(ui);
    });
});
