import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FirestoreRestClient, nativeToFirestoreValue } from '../firestoreRest.js';
import { callWorkoutTool } from '../workoutTools.js';
import { callBodyTool } from '../bodyTools.js';
import { callPlanTool } from '../planTools.js';
import { callMergeTool } from '../mergeTools.js';
import { createFakeFirestore } from './helpers/fakeFirestoreRest.js';

const iso = '2026-01-01T10:00:00Z';
const exercise = (set = {}) => ({ name: 'Press', sets: [{ weight: 20, reps: 8, ...set }] });
describe('regresiones de la revisión de escrituras MCP', () => {
  let fake, fetchFn, db;
  beforeEach(() => {
    fake = createFakeFirestore();
    fetchFn = vi.fn(fake.fetch);
    db = new FirestoreRestClient({ projectId: 'p', getAccessToken: 'test', fetchFn });
  });

  it('1: timestamp de serie es hora local o null; completedAt conserva milisegundos', async () => {
    for (const [timestamp, expected] of [['10:23:45', '10:23:45'], ['09:12', '09:12:00'], [null, null]]) {
      const result = await callWorkoutTool(db, 'log_workout', { exercises: [exercise({ timestamp, completedAt: 123456 })] }, 'u1');
      const set = result.structured.workout.exercises[0].sets[0];
      expect(set).toMatchObject({ timestamp: expected, completedAt: 123456 });
      if (expected) expect(nativeToFirestoreValue(set.timestamp)).toEqual({ stringValue: expected });
    }
    for (const timestamp of [123456, iso, '2026-01-01', '24:00:00', '12:60:00', '12:30:60', '']) {
      await expect(callWorkoutTool(db, 'log_workout', { exercises: [exercise({ timestamp })] }, 'u1')).rejects.toMatchObject({ statusCode: 400 });
    }
  });

  it('2: acepta ISO exactos como texto tras sanear en entrenos, cuerpo y plantillas', async () => {
    const unsafe = `\u200B${iso}`;
    const cases = [
      { name: unsafe }, { notes: unsafe },
      ...['name', 'exerciseId', 'muscle', 'type'].map(key => ({ exercises: [{ ...exercise(), [key]: unsafe }] })),
      { exercises: [exercise({ id: unsafe })] },
      { exercises: [exercise({ drops: [{ id: unsafe, weight: 10, reps: 5 }] })] }
    ];
    for (const fields of cases) {
      await expect(callWorkoutTool(db, 'log_workout', { exercises: [exercise()], ...fields }, 'u1')).resolves.toHaveProperty('structured.workout');
    }
    const weight = await callBodyTool(db, 'log_weight', { date: '2026-01-01', weight: 75, note: unsafe }, 'u1');
    expect(nativeToFirestoreValue(weight.structured.document.note)).toEqual({ stringValue: iso });
    const protection = await callBodyTool(db, 'add_streak_protection', { date: '2026-01-01', reason: 'sick', notes: unsafe }, 'u1');
    expect(nativeToFirestoreValue(protection.structured.document.notes)).toEqual({ stringValue: iso });
    const template = await callPlanTool(db, 'save_weekly_template', { name: unsafe }, 'u1');
    expect(nativeToFirestoreValue(template.structured.template.name)).toEqual({ stringValue: iso });
  });

  it('3: guardar y aplicar rechazan rutinas ajenas existentes y conservan referencias borradas', async () => {
    const plan = { weeksCount: 1, weeks: { 0: { 1: 'r1', 2: 'deleted' } }, startDate: '2026-01-01', manualActiveWeek: null };
    fake.set('weekly_plans/u1', plan);
    fake.set('weekly_templates/t1', { ...plan, userId: 'u1', name: 'Plantilla' });
    fake.set('routines/r1', { userId: 'u2' });
    for (const [tool, args] of [['save_weekly_template', { name: 'Plantilla' }], ['apply_weekly_template', { templateId: 't1' }]]) {
      await expect(callPlanTool(db, tool, args, 'u1')).rejects.toMatchObject({ statusCode: 403 });
    }
    fake.set('routines/r1', { userId: 'u1' });
    const saved = await callPlanTool(db, 'save_weekly_template', { name: 'Plantilla' }, 'u1');
    expect(saved.structured.template.weeks[0][2]).toBe('deleted');
    const applied = await callPlanTool(db, 'apply_weekly_template', { templateId: 't1' }, 'u1');
    expect(applied.structured.plan.weeks[0][2]).toBe('deleted');
  });

  it('4: la fusión prioriza date de A o B sobre createdAt y admite el fallback', async () => {
    fake.set('workouts/a', { userId: 'u1', name: 'A', date: '2026-01-02T10:00:00Z', createdAt: iso, exercises: [exercise()] });
    fake.set('workouts/b', { userId: 'u1', name: 'B', date: '2026-01-03T10:00:00Z', createdAt: iso, exercises: [exercise()] });
    for (const [dateChoice, day] of [['A', '02'], ['B', '03']]) {
      const result = await callMergeTool(db, 'merge_workouts', { workoutIds: ['a', 'b'], dateChoice }, 'u1');
      expect(result.structured.workout.date).toBe(`2026-01-${day}T10:00:00.000Z`);
    }
    fake.set('workouts/a', { userId: 'u1', name: 'A', date: 'invalid', createdAt: iso, exercises: [exercise()] });
    const result = await callMergeTool(db, 'merge_workouts', { workoutIds: ['a', 'b'] }, 'u1');
    expect(result.structured.workout.date).toBe('2026-01-01T10:00:00.000Z');
  });

  it('5: protecciones usan commit REQUEST_TIME y conservan precondiciones de alta y edición', async () => {
    const args = { date: '2026-01-01', reason: 'sick', notes: 'Reposo' };
    const path = 'streak_protections/u1/entries/2026-01-01';
    const created = await callBodyTool(db, 'add_streak_protection', args, 'u1');
    const first = JSON.parse(fetchFn.mock.calls[0][1].body).writes[0];
    expect(fetchFn.mock.calls[0][0]).toMatch(/\/documents:commit$/);
    expect(first.currentDocument).toEqual({ exists: false });
    expect(first.updateTransforms).toEqual(['createdAt', 'updatedAt'].map(fieldPath => ({ fieldPath, setToServerValue: 'REQUEST_TIME' })));
    expect(first.update.fields).not.toHaveProperty('createdAt');
    expect(first.update.fields).not.toHaveProperty('updatedAt');
    const snapshot = await db.getDocumentWithMeta(path);
    expect(created.structured.document.createdAt).toBe(snapshot.updateTime);
    await callBodyTool(db, 'update_streak_protection', { ...args, notes: '' }, 'u1');
    const last = JSON.parse(fetchFn.mock.calls.at(-1)[1].body).writes[0];
    expect(last.currentDocument).toEqual({ updateTime: snapshot.updateTime });
    expect(last.updateTransforms).toEqual([{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }]);
    expect(fake.get(path)).toMatchObject({ createdAt: snapshot.updateTime });
    expect(fake.get(path)).not.toHaveProperty('notes');
    await expect(callBodyTool(db, 'add_streak_protection', args, 'u1')).rejects.toMatchObject({ statusCode: 409 });
    await expect(db.commitDocument(path, { reason: 'other' }, ['reason'], { updateTime: snapshot.updateTime }, ['updatedAt'])).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
  });
});
