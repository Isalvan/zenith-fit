import { describe, it, expect } from 'vitest';
import {
    buildMonthlyWrapped, getWrappedMonthForToday, listWrappedMonths, tonnageComparison,
    shiftMonthId, monthBounds, monthLabel
} from '../monthlyWrapped';

const at = (dateId, hour = '08:00') => new Date(`${dateId}T${hour}:00Z`);
const WORKOUTS = [
    { createdAt: at('2026-08-20'), startTime: '10:00', endTime: '11:00', exercises: [{ name: 'Sentadilla', sets: [{ weight: 100, reps: 5 }] }] },
    {
        createdAt: at('2026-09-01'), startTime: '10:00', endTime: '11:30',
        exercises: [
            { name: 'SENTADILLA', sets: [{ weight: 60, reps: 5, setType: 'W' }, { weight: 110, reps: 5 }] },
            { name: 'Press de banca', sets: [{ weight: 80, reps: 5 }] }
        ]
    },
    { createdAt: at('2026-09-03'), exercises: [{ name: 'Sentadilla', sets: [{ weight: 100, reps: 5 }, { weight: 100, reps: 5 }, { weight: 100, reps: 5 }] }] },
    { createdAt: at('2026-09-10'), sessionType: 'cardio', cardioStats: { duration: 30 } },
    { createdAt: at('2026-09-24'), exercises: [] },
    { createdAt: at('2026-10-02'), exercises: [] }
];
const PENALTY_DAYS = [
    { date: '2026-09-09', status: 'MULTADO', amount: 10, refundedAmount: null },
    { date: '2026-09-16', status: 'PROTEGIDO', amount: 10, refundedAmount: 10 },
    { date: '2026-10-01', status: 'MULTADO', amount: 10 }
];

describe('meses del Wrapped', () => {
    it('solo del día 1 al 7 (Madrid) propone el mes anterior', () => {
        expect(getWrappedMonthForToday(at('2026-11-03', '10:00'))).toBe('2026-10');
        expect(getWrappedMonthForToday(new Date('2026-10-31T23:30:00Z'))).toBe('2026-10'); // 1 de noviembre en Madrid
        expect(getWrappedMonthForToday(at('2027-01-07', '10:00'))).toBe('2026-12');
        expect(getWrappedMonthForToday(at('2026-11-08', '10:00'))).toBeNull();
    });

    it('lista los meses cerrados con entrenos y calcula sus límites', () => {
        expect(listWrappedMonths(WORKOUTS, at('2026-10-05'))).toEqual(['2026-09', '2026-08']);
        expect(shiftMonthId('2026-01', -1)).toBe('2025-12');
        expect(monthBounds('2028-02')).toEqual({ first: '2028-02-01', last: '2028-02-29' });
        expect(monthLabel('2026-10')).toBe('Octubre 2026');
    });

    it('compara el tonelaje con algo divertido', () => {
        expect(tonnageComparison(4500).text).toBe('como levantar 3 coches');
        expect(tonnageComparison(160000).text).toBe('como levantar 3 Boeing 737');
        expect(tonnageComparison(2450).text).toBe('como levantar 5 osos polares');
        expect(tonnageComparison(0)).toBeNull();
    });
});

describe('buildMonthlyWrapped', () => {
    const wrapped = buildMonthlyWrapped({
        workouts: WORKOUTS,
        monthId: '2026-09',
        now: at('2026-10-03'),
        weeklyTarget: 1,
        penaltyStatus: { rewardsTotal: 25 },
        penaltyDays: PENALTY_DAYS
    });

    it('cuenta sesiones, horas y tonelaje del mes (como el resto de la app, con calentamientos)', () => {
        expect(wrapped.label).toBe('Septiembre 2026');
        expect(wrapped.isEmpty).toBe(false);
        expect(wrapped.sessions).toMatchObject({ total: 4, strength: 3, cardio: 1, activeDays: 4, hours: 4 });
        expect(wrapped.tonnage).toMatchObject({ kg: 2750, tons: 2.8 });
        expect(wrapped.tonnage.comparison.text).toBe('como levantar 6 osos polares');
    });

    it('elige el ejercicio estrella y los PRs (sin calentamientos y con historial previo)', () => {
        expect(wrapped.star).toMatchObject({ volume: 2350, sessions: 2, sets: 4 });
        expect(wrapped.prs).toHaveLength(1);
        expect(wrapped.prs[0]).toMatchObject({ weight: 110, previous: 100, gain: 10, dateId: '2026-09-01' });
    });

    it('calcula racha y semanas limpias (cumplidas y sin multa)', () => {
        expect(wrapped.streak.weeks.map((w) => `${w.mondayId}:${w.clean}`)).toEqual([
            '2026-08-31:true', '2026-09-07:false', '2026-09-14:false', '2026-09-21:true'
        ]);
        expect(wrapped.streak).toMatchObject({ cleanWeeks: 2, days: 1 });
    });

    it('resume el dinero del mes y los acumulados si existen', () => {
        expect(wrapped.money).toEqual({
            configured: true, lost: 10, finedDays: 1, refunded: 10, rewardsTotal: 25, protectedAmountYear: null
        });
    });

    it('compara con el mes anterior', () => {
        expect(wrapped.comparison).toMatchObject({
            previousMonthName: 'agosto',
            hasPrevious: true,
            sessions: { current: 4, previous: 1, delta: 300 },
            hours: { current: 4, previous: 1, delta: 300 },
            tonnage: { current: 2750, previous: 500, delta: 450 }
        });
    });

    it('marca vacío un mes sin entrenos y rechaza meses inválidos', () => {
        expect(buildMonthlyWrapped({ workouts: WORKOUTS, monthId: '2026-07', now: at('2026-10-03') }).isEmpty).toBe(true);
        expect(buildMonthlyWrapped({ workouts: WORKOUTS, monthId: '2026-13' })).toBeNull();
    });
});
