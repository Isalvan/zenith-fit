import { describe, it, expect } from 'vitest';
import { decideWeeklyPlanChange, currentWeeklyPlan, pendingPlanNotice } from '../weeklyPlanVersions';
import { getAssignedRoutineIdForDate } from '../routineUtils';

const plan = days => ({ weeksCount: 1, startDate: '2026-01-01', manualActiveWeek: null,
  weeks: { 0: Object.fromEntries(days.map(d => [d, 'r'])) } });

describe('vigencia compartida por app y MCP (Madrid)', () => {
  it.each([
    ['2026-10-21T12:00:00Z', [1, 3], [1, 3, 5], true, '2026-10-26'],
    ['2026-10-21T12:00:00Z', [1, 3], [2, 4], false, '2026-10-19'],
    ['2026-10-25T23:30:00Z', [1], [1, 2], true, '2026-11-02'],
  ])('%s congela cambios de cuota', (now, before, after, deferred, effectiveFrom) => {
    const decision = decideWeeklyPlanChange(plan(before), plan(after), new Date(now));
    expect(decision).toMatchObject({ deferred, effectiveFrom });
    expect(decision.document.weeks).toEqual(deferred ? plan(before).weeks : plan(after).weeks);
  });
  it('resuelve ciclos y manualActiveWeek sin contar deload como un día', () => {
    const before = { ...plan([1, 3]), weeksCount: 2, manualActiveWeek: 1,
      weeks: { 0: { 1: 'r' }, 1: { 1: 'r', 3: 'r', deload: true } } };
    expect(decideWeeklyPlanChange(before, plan([2, 4]), new Date('2026-10-21')).deferred).toBe(false);
  });
  it('promueve los pendientes vencidos antes de comparar y conserva la copia vigente antes del lunes', () => {
    const data = { ...plan([1]), pendingPlan: { plan: plan([1, 2]), effectiveFrom: '2026-10-26' } };
    expect(currentWeeklyPlan(data, new Date('2026-10-25T12:00Z')).weeks[0][2]).toBeUndefined();
    expect(currentWeeklyPlan(data, new Date('2026-10-26T00:00Z')).weeks[0][2]).toBe('r');
    expect(decideWeeklyPlanChange(data, plan([2, 3]), new Date('2026-10-26T00:00Z')).deferred).toBe(false);
    expect(pendingPlanNotice(data.pendingPlan)).toBe('Cambios desde el lunes 26/10');
    expect(getAssignedRoutineIdForDate(data, '2026-10-27')).toBe('r');
    expect(getAssignedRoutineIdForDate(data, '2026-10-20')).toBeNull();
  });
});
