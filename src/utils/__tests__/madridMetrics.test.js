import { describe, expect, it } from 'vitest';
import { toMadridDateId, madridDayOfWeek, startOfWeekMondayId, addDaysToDateId, daysBetweenDateIds, nextMadridMidnight } from '../dateUtils';
import { calculateCanonicalStreak } from '../streakCalculator';
import { calculate1RM } from '../setMetrics';
import { derivePenaltyView } from '../penaltyView';
import { getCurrentCycleWeek, getAssignedRoutineIdForDate } from '../routineUtils';

describe('calendario y métricas en Madrid', () => {
    it('cuenta el domingo a las 23:30 UTC de verano como lunes en Madrid', () => {
        const date = new Date('2026-07-05T23:30:00Z');
        expect(toMadridDateId(date)).toBe('2026-07-06');
        expect(madridDayOfWeek(date)).toBe(1);
        expect(startOfWeekMondayId(date)).toBe('2026-07-06');
        const plan = { startDate: '2026-07-06', weeks: { 0: { 1: 'lunes', 0: 'domingo' } } };
        expect(getAssignedRoutineIdForDate(plan, date)).toBe('lunes');
        expect(getAssignedRoutineIdForDate(plan, '2026-07-06')).toBe('lunes');
    });

    it.each([
        ['2026-03-29T20:00:00Z', '2026-03-23', '2026-03-30', '2026-03-29T22:00:00.000Z'],
        ['2026-10-25T20:00:00Z', '2026-10-19', '2026-10-26', '2026-10-25T23:00:00.000Z']
    ])('mantiene semanas civiles al cruzar %s', (instant, monday, nextMonday, midnight) => {
        expect(startOfWeekMondayId(instant)).toBe(monday);
        expect(addDaysToDateId(monday, 7)).toBe(nextMonday);
        expect(daysBetweenDateIds(monday, nextMonday)).toBe(7);
        expect(startOfWeekMondayId(addDaysToDateId(monday, 6))).toBe(monday);
        expect(nextMadridMidnight(instant).toISOString()).toBe(midnight);
        const plan = { startDate: monday, weeksCount: 2, weeks: { 0: {}, 1: {} } };
        expect(getCurrentCycleWeek(plan, instant)).toBe(0);
        expect(getCurrentCycleWeek(plan, nextMonday)).toBe(1);
        expect(getCurrentCycleWeek(plan, addDaysToDateId(nextMonday, 7))).toBe(0);
    });

    it.each([
        ['2026-03-28T23:00:00Z', '2026-03-29T22:00:00.000Z'],
        ['2026-10-24T22:00:00Z', '2026-10-25T23:00:00.000Z']
    ])('calcula la medianoche tras un día de 23 o 25 horas: %s', (instant, expected) => {
        expect(nextMadridMidnight(instant).toISOString()).toBe(expected);
    });

    it('la racha usa date aunque createdAt pertenezca a otra semana', () => {
        expect(calculateCanonicalStreak({
            workouts: [{ date: '2026-07-05T23:30:00Z', createdAt: new Date('2026-06-24T12:00:00Z') }],
            weeklyTarget: 1,
            referenceDate: new Date('2026-07-06T12:00:00Z')
        })).toBe(1);
    });

    it('acepta un entreno con date sin createdAt', () => {
        expect(calculateCanonicalStreak({
            workouts: [{ date: '2026-07-06' }], weeklyTarget: 1,
            referenceDate: new Date('2026-07-06T12:00:00Z')
        })).toBe(1);
    });

    it('el panel de penalización cuenta la fecha efectiva en Madrid', () => {
        const view = derivePenaltyView({
            now: new Date('2026-07-06T12:00:00Z'),
            workouts: [{ date: '2026-07-05T23:30:00Z', createdAt: new Date('2026-07-01T12:00:00Z') }]
        });
        expect(view.week.startId).toBe('2026-07-06');
        expect(view.week.done).toBe(1);
    });

    it('conserva un decimal en el 1RM y el peso exacto con una repetición', () => {
        expect(calculate1RM(80, 8)).toBe(99.3);
        expect(calculate1RM(80.5, 1)).toBe(80.5);
        expect(calculate1RM(0, 8)).toBe(0);
    });
});
