import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { FirestoreRestClient } from '../firestoreRest';
import { callPlanTool } from '../planTools';
import { createFakeFirestore } from './helpers/fakeFirestoreRest';
import { decideWeeklyPlanChange } from '../../utils/weeklyPlanVersions';

const plan = { weeksCount: 1, startDate: '2026-01-01', manualActiveWeek: null, weeks: { 0: { 1: 'r', 3: 'r' } } };
describe('versiones del plan mediante MCP', () => {
  let fake, db;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-21T12:00:00Z'));
    fake = createFakeFirestore();
    db = new FirestoreRestClient({ projectId: 'p', getAccessToken: 'test', fetchFn: fake.fetch });
    fake.set('weekly_plans/u', plan);
    fake.set('routines/r', { userId: 'u', name: 'Rutina' });
  });
  afterEach(() => vi.useRealTimers());
  it.each([[1, 3, 5], [2, 4]])('usa la misma decisión que la app para %j', async (...days) => {
    const proposed = { ...plan, weeks: { 0: Object.fromEntries(days.map(day => [day, 'r'])) } };
    const decision = decideWeeklyPlanChange(plan, proposed);
    const result = await callPlanTool(db, 'update_weekly_plan', { weeks: proposed.weeks }, 'u');
    const stored = await db.getDocument('weekly_plans/u');
    expect(stored.weeks).toMatchObject(decision.document.weeks);
    const version = await db.getDocument(`weekly_plans/u/versions/${decision.effectiveFrom}`);
    for (const day of days) expect(version.weeks[0][day]).toBe('r');
    expect(await db.getDocument('weekly_plans/u/versions/1970-01-05')).toMatchObject(plan);
    if (decision.deferred) expect(result.content[0].text).toContain('Cambios desde el lunes 26/10');
  });
  it('editar pendientes conserva el vigente y reemplaza la versión futura', async () => {
    await callPlanTool(db, 'update_weekly_plan', { weeks: { 0: { 1: 'r', 3: 'r', 5: 'r' } } }, 'u');
    await callPlanTool(db, 'update_weekly_plan', { weeks: { 0: { 1: 'r', 3: 'r', 6: 'r', deload: true } } }, 'u');
    expect((await db.getDocument('weekly_plans/u')).weeks).toEqual(plan.weeks);
    expect((await db.getDocument('weekly_plans/u/versions/2026-10-26')).weeks[0]).toMatchObject({ 6: 'r', deload: true });
  });
  it('volver a la cuota vigente elimina los pendientes y su versión', async () => {
    await callPlanTool(db, 'update_weekly_plan', { weeks: { 0: { 1: 'r', 3: 'r', 5: 'r' } } }, 'u');
    await callPlanTool(db, 'update_weekly_plan', { weeks: plan.weeks }, 'u');
    expect(await db.getDocument('weekly_plans/u')).not.toHaveProperty('pendingPlan');
    expect(await db.getDocument('weekly_plans/u/versions/2026-10-26')).toBeNull();
  });
  it('una carrera rechaza el lote entero sin publicar versiones', async () => {
    const commit = db.commitPlanWrites.bind(db);
    db.commitPlanWrites = async operations => {
      fake.set('weekly_plans/u', { ...plan, updatedAt: new Date() });
      return commit(operations);
    };
    await expect(callPlanTool(db, 'update_weekly_plan', { weeks: { 0: { 1: 'r' } } }, 'u')).rejects.toMatchObject({ statusCode: 409 });
    expect(await db.getDocument('weekly_plans/u/versions/1970-01-05')).toBeNull();
    expect(await db.getDocument('weekly_plans/u/versions/2026-10-26')).toBeNull();
  });
  it('no rellena huecos históricos con el plan actual cuando ya existen versiones', async () => {
    fake.set('weekly_plans/u/versions/2026-10-19', { ...plan, createdAt: new Date() });
    await callPlanTool(db, 'update_weekly_plan', { weeks: { 0: { 1: 'r', 3: 'r', 5: 'r' } } }, 'u');
    expect(await db.getDocument('weekly_plans/u/versions/1970-01-05')).toBeNull();
  });
});
