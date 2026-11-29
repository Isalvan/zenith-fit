import { describe, it, expect } from 'vitest';
import {
    estimateRoutineMinutes, sessionMinutes, parseClock, averageRoutineMinutes,
    formatRoutineDuration, buildRoutineDurations
} from '../routineDuration';

const routine = {
    id: 'r1',
    name: 'Pierna',
    exercises: [
        { name: 'SENTADILLA', restSeconds: 180, sets: [{ setType: 'W' }, {}, {}, {}] },
        { name: 'CURL FEMORAL', sets: [{}, {}, { setKind: 'dropset' }] }
    ]
};

describe('duración estimada', () => {
    it('suma series × (40 s + descanso recomendado)', () => {
        // Sentadilla: 4 × (40 + 180) = 880 s; curl: 2 × 160 + 190 = 510 s → 1390 s ≈ 23 min
        expect(estimateRoutineMinutes(routine)).toBe(23);
    });

    it('tolera otra firma del descanso y valores raros', () => {
        expect(estimateRoutineMinutes(routine, () => ({ seconds: 20 }))).toBe(7); // 7 × 60 s
        expect(estimateRoutineMinutes(routine, () => { throw new Error('x'); })).toBe(19); // 7 × 160 s
        expect(estimateRoutineMinutes({ exercises: [{ name: 'X' }] })).toBeNull();
        expect(estimateRoutineMinutes(null)).toBeNull();
    });
});

describe('duración real', () => {
    it('calcula salida − entrada y descarta incoherencias', () => {
        expect(parseClock('09:05')).toBe(545);
        expect(parseClock('25:00')).toBeNull();
        expect(sessionMinutes({ startTime: '18:00', endTime: '19:02' })).toBe(62);
        expect(sessionMinutes({ startTime: '23:30', endTime: '00:30' })).toBe(60);
        expect(sessionMinutes({ startTime: '10:00', endTime: '09:00' })).toBeNull(); // 23 h
        expect(sessionMinutes({ startTime: '10:00', endTime: '15:00' })).toBeNull(); // > 4 h
        expect(sessionMinutes({ startTime: '10:00', endTime: '10:00' })).toBeNull();
        expect(sessionMinutes({ startTime: '10:00' })).toBeNull();
    });

    it('promedia las 5 últimas sesiones válidas de la rutina', () => {
        const day = (d, start, end, extra = {}) => ({ createdAt: new Date(`2026-10-${d}T08:00:00Z`), routineId: 'r1', startTime: start, endTime: end, ...extra });
        const workouts = [
            day('01', '10:00', '12:00'), // la más antigua: queda fuera
            day('02', '10:00', '11:00'),
            day('03', '10:00', '11:10'),
            day('04', '10:00', '15:00'), // incoherente
            day('05', '10:00', '10:50'),
            day('06', '10:00', '11:00'),
            day('07', '10:00', '11:00'),
            day('08', '10:00', '11:00', { routineId: 'otra' })
        ];
        expect(averageRoutineMinutes(workouts, 'r1')).toBe(60); // (60 + 70 + 50 + 60 + 60) / 5
        expect(averageRoutineMinutes([], 'r1')).toBeNull();
    });

    it('formatea «≈ 55 min · media 62 min» y lo calcula para varias rutinas', () => {
        expect(formatRoutineDuration({ estimated: 55, average: 62 })).toBe('≈ 55 min · media 62 min');
        expect(formatRoutineDuration({ estimated: 55 })).toBe('≈ 55 min');
        expect(formatRoutineDuration({})).toBeNull();
        const workouts = [{ createdAt: new Date('2026-10-01T08:00:00Z'), startTime: '10:00', endTime: '10:40', exercises: [{ name: 'Sentadilla' }, { name: 'Curl femoral' }] }];
        const durations = buildRoutineDurations([routine], workouts);
        expect(durations.get('r1')).toEqual({ estimated: 23, average: 40, label: '≈ 23 min · media 40 min' });
    });
});
