import { describe, expect, it } from 'vitest';
import { countsTowardQuota, derivePenaltyView, toZonedDateId } from '../penaltyView';

const status = { penaltyAmount: 10, timezone: 'Europe/Madrid', flexibleWeekly: true, evaluatedAt: new Date('2026-10-07T09:00:00Z'), lastRun: { ok: true, at: new Date('2026-10-07T09:00:00Z') } };
const plan = (...days) => Object.fromEntries(days.map((day) => [day, 'routine']));
const workout = (date, sessionType) => ({ createdAt: new Date(date), sessionType });
const derive = (overrides = {}) => derivePenaltyView({ status, weeklyPlan: plan(1, 3, 5), now: new Date('2026-10-07T12:00:00Z'), ...overrides });

describe('derivePenaltyView', () => {
    it('cuenta la gracia como cubierta una vez y usa la multa escalada en riesgo', () => {
        const view = derive({ status: { ...status, nextPenaltyAmount: 14.4, cleanWeeksStreak: 2,
            rewardWeeks: 4, rewardAmount: 20, graceDaysLeftThisMonth: 0, currentMultiplier: 1.44,
            rewardsTotal: 40, protectedAmountYear: 100 },
        protections: [{ date: '2026-10-05' }], days: [
            { date: '2026-10-05', status: 'GRACIA', amount: 0 },
            { date: '2026-10-06', status: 'RECOMPENSA', amount: 20 }
        ] });
        expect(view.week).toMatchObject({ protectedCount: 1, needed: 2, atRisk: 28.8 });
        expect(view.rules).toMatchObject({ cleanWeeksStreak: 2, rewardWeeks: 4, graceDaysLeftThisMonth: 0,
            currentMultiplier: 1.44, nextPenaltyAmount: 14.4, rewardsTotal: 40, protectedAmountYear: 100 });
        expect(view.totals).toMatchObject({ graceCount: 1, rewardCount: 1, rewardAmount: 20, finedCount: 0 });
    });
    it.each([
        ['rest', {}, '2026-10-07T12:00:00Z', []],
        ['done', plan(1), '2026-10-07T12:00:00Z', [workout('2026-10-06T10:00:00Z')]],
        ['on_track', plan(1, 3, 5), '2026-10-07T12:00:00Z', []],
        ['no_margin', plan(1, 3, 5), '2026-10-09T12:00:00Z', []],
        ['deficit', plan(1, 3, 5), '2026-10-10T12:00:00Z', []]
    ])('deriva el estado %s', (state, weeklyPlan, now, workouts) => {
        expect(derive({ weeklyPlan, now: new Date(now), workouts }).week.state).toBe(state);
    });

    it('cuenta protecciones pasadas y futuras una vez, y reduce las sesiones pendientes', () => {
        const view = derive({ protections: [{ date: '2026-10-05' }, { date: '2026-10-11' }, { date: '2026-10-11' }, { date: '2026-10-12' }, null] });
        expect(view.week.protectedCount).toBe(2);
        expect(view.week.needed).toBe(1);
        expect(view.week.atRisk).toBe(10);
    });

    it('excluye cardio y cuenta dos entrenos el mismo día', () => {
        const view = derive({ workouts: [workout('2026-10-07T08:00:00Z'), workout('2026-10-07T09:00:00Z', 'strength'), workout('2026-10-07T10:00:00Z', 'cardio'), workout('2026-10-04T10:00:00Z'), null] });
        expect(view.week.done).toBe(2);
        expect(view.week.needed).toBe(1);
        expect(countsTowardQuota({ sessionType: 'cardio' })).toBe(false);
    });

    it('incluye hoy solo si no hay un entreno que cuente', () => {
        expect(derive().week.remainingDays).toBe(5);
        expect(derive({ workouts: [workout('2026-10-07T10:00:00Z')] }).week.remainingDays).toBe(4);
        expect(derive({ workouts: [workout('2026-10-07T10:00:00Z', 'cardio')] }).week.remainingDays).toBe(5);
    });

    it('mantiene una oportunidad el domingo por la noche', () => {
        const view = derive({ now: new Date('2026-10-11T21:59:58Z') });
        expect(view.week).toMatchObject({ remainingDays: 1, deficit: 2, startId: '2026-10-05', endId: '2026-10-11' });
        expect(view.week.deadline.toISOString()).toBe('2026-10-11T21:59:59.000Z');
    });

    it('usa Madrid en el límite de semana, aunque el instante sea domingo UTC', () => {
        const now = new Date('2026-10-11T22:30:00Z');
        expect(toZonedDateId(now, 'Europe/Madrid')).toBe('2026-10-12');
        expect(toZonedDateId(now, 'UTC')).toBe('2026-10-11');
        const view = derive({ now, workouts: [workout('2026-10-11T22:10:00Z')] });
        expect(view.week).toMatchObject({ startId: '2026-10-12', endId: '2026-10-18', done: 1, remainingDays: 6, todayScheduled: true });
        expect(derive({ now, status: { ...status, timezone: 'UTC' } }).week.startId).toBe('2026-10-05');
    });

    it.each([
        ['2026-03-25T12:00:00Z', '2026-03-29T21:59:59.000Z'],
        ['2026-10-21T12:00:00Z', '2026-10-25T22:59:59.000Z']
    ])('convierte el plazo durante cambios DST (%s)', (now, deadline) => {
        expect(derive({ now: new Date(now) }).week.deadline.toISOString()).toBe(deadline);
    });

    it('resuelve planes de varias semanas con días civiles', () => {
        const weeklyPlan = { weeksCount: 2, startDate: '2026-03-23', weeks: { 0: plan(1), 1: plan(2, 4) } };
        expect(derive({ weeklyPlan, now: new Date('2026-03-30T08:00:00Z') }).week.quota).toBe(2);
        expect(derive({ weeklyPlan: { ...weeklyPlan, manualActiveWeek: 0 }, now: new Date('2026-03-30T08:00:00Z') }).week.quota).toBe(1);
    });

    it('desactiva el módulo hasta planEffectiveFrom', () => {
        expect(derive({ status: { ...status, planEffectiveFrom: '2026-10-08' } }).active).toBe(false);
        expect(derive({ status: { ...status, planEffectiveFrom: '2026-10-07' } }).active).toBe(true);
    });

    it('funciona sin espejo y con entradas vacías o null', () => {
        const view = derive({ status: null });
        expect(view).toMatchObject({ configured: false, active: true, amount: null, flexibleWeekly: true, lastRun: null, history: [] });
        expect(view.week.atRisk).toBeNull();
        expect(derive({ status: null, days: [{ date: '2026-10-05', status: 'MULTADO', amount: 10 }] }).history).toEqual([]);
        expect(derivePenaltyView(null).week.state).toBe('rest');
        expect(derivePenaltyView({ status: null, days: null, weeklyPlan: null, workouts: null, protections: null, now: null }).week.state).toBe('rest');
        expect(toZonedDateId(null)).toBeNull();
        expect(toZonedDateId(new Date('invalid'))).toBeNull();
    });

    it('ordena el historial y suma multas, reversiones y días', () => {
        const days = [
            { date: '2026-10-05', status: 'MULTADO', amount: 10 },
            { date: '2026-10-06', status: 'PROTEGIDO', amount: 10, refundedAmount: 10, reason: 'sick' },
            { date: '2026-10-07', status: 'COMPLETADO', amount: 0 },
            { date: '2026-10-08', status: 'PROTEGIDO', amount: 0, refundedAmount: null, reason: 'vacation' },
            { date: '2026-10-04', status: 'MULTADO', amount: 7 }, null
        ];
        const view = derive({ days, now: new Date('2026-10-11T12:00:00Z') });
        expect(view.history.map((d) => d.kind)).toEqual(['protected', 'completed', 'refunded', 'fined', 'fined']);
        expect(view.totals).toEqual({ finedCount: 2, finedAmount: 17, refundedCount: 1, refundedAmount: 10, completedCount: 1, protectedCount: 1, graceCount: 0, rewardCount: 0, rewardAmount: 0 });
        expect(view.week).toMatchObject({ finedThisWeek: 1, deficit: 2, pendingDeficit: 1 });
    });

    it('marca evaluaciones ausentes y de más de 36 horas como obsoletas', () => {
        expect(derive().lastRun.stale).toBe(false);
        expect(derive({ now: new Date('2026-10-08T21:00:00Z') }).lastRun.stale).toBe(false);
        expect(derive({ now: new Date('2026-10-08T21:00:01Z') }).lastRun.stale).toBe(true);
        expect(derive({ status: {} }).lastRun).toMatchObject({ at: null, stale: true });
    });

    it('modo estricto: ayer y hoy usan ventanas hasta el final del día siguiente', () => {
        const strictStatus = { ...status, flexibleWeekly: false };
        const view = derive({ status: strictStatus, weeklyPlan: plan(2, 3) });
        expect(view.strict.pending.map((p) => p.dateId)).toEqual(['2026-10-06', '2026-10-07']);
        expect(view.strict.pending[0].deadline.toISOString()).toBe('2026-10-07T21:59:59.000Z');
        expect(view.strict.pending[1].deadline.toISOString()).toBe('2026-10-08T21:59:59.000Z');
        expect(derive({ status: strictStatus, weeklyPlan: plan(2, 3), workouts: [workout('2026-10-07T10:00:00Z')] }).strict.pending).toEqual([]);
        expect(derive({ status: strictStatus, weeklyPlan: plan(2, 3), protections: [{ date: '2026-10-06' }], workouts: [workout('2026-10-07T10:00:00Z', 'cardio')] }).strict.pending.map((p) => p.dateId)).toEqual(['2026-10-07']);
        expect(derive().strict).toBeUndefined();
    });
});
