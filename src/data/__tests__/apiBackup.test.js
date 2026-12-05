import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ routines: [], created: [], workouts: [], plan: null, templates: [] }));

vi.mock('../repos/workouts', () => ({
  loadApiWorkouts: vi.fn(async () => []),
  createApiWorkout: vi.fn(async (data, date, clientId) => { state.workouts.push({ ...data, clientId }); return {}; }),
}));
vi.mock('../repos/routines', () => ({
  listRoutines: vi.fn(async () => state.routines),
  createRoutine: vi.fn(async (uid, routine) => {
    const id = `backend-${state.created.length + 1}`;
    state.created.push({ ...routine, id });
    return { id };
  }),
}));
vi.mock('../repos/plan', () => ({
  getPlan: vi.fn(async () => null),
  listTemplates: vi.fn(async () => []),
  createTemplate: vi.fn(async (uid, template) => { state.templates.push(template); }),
  savePlan: vi.fn(async (uid, plan) => { state.plan = plan; }),
}));
vi.mock('../repos/customExercises', () => ({ listCustomExercises: vi.fn(async () => []), createCustomExercise: vi.fn() }));
vi.mock('../repos/bodyWeight', () => ({ listBodyWeight: vi.fn(async () => []), upsertBodyWeight: vi.fn() }));
vi.mock('../repos/streakProtections', () => ({ listProtections: vi.fn(async () => []), createProtection: vi.fn() }));

import { existingApiIds, importApiDocuments } from '../apiBackup';
import { selectNewBackupDocuments } from '../../utils/backupJson';

const backup = () => ({
  workouts: [{ id: 'w1', routineId: 'firestore-r1', date: '2026-11-02T10:00:00Z', exercises: [] }],
  routines: [{ id: 'firestore-r1', name: 'Torso', exercises: [] }, { id: 'firestore-r2', name: 'Pierna', exercises: [] }],
  weekly_plans: [{ id: 'u1', weeksCount: 1, startDate: '2026-11-02', weeks: { 0: { mon: 'firestore-r1', tue: 'firestore-r2' } } }],
  weekly_templates: [],
  custom_exercises: [],
  weight_logs: [],
  streak_protections: [],
});

beforeEach(() => {
  state.routines = []; state.created = []; state.workouts = []; state.plan = null; state.templates = [];
});

describe('importar una copia en modo API', () => {
  it('reconoce por nombre las rutinas ya importadas y no las duplica', async () => {
    state.routines = [{ id: 'backend-a', name: ' torso ' }];
    const parsed = backup();
    const existing = await existingApiIds('u1', parsed);

    expect(existing.routines.has('firestore-r1')).toBe(true);
    expect(existing.routines.has('firestore-r2')).toBe(false);

    await importApiDocuments('u1', selectNewBackupDocuments(parsed, existing), existing.routineIds);

    expect(state.created.map((r) => r.name)).toEqual(['Pierna']);
    expect(state.workouts[0].routineId).toBe('backend-a');
    expect(state.plan.weeks[0]).toEqual({ mon: 'backend-a', tue: 'backend-1' });
  });

  it('reconoce por id las rutinas de una copia hecha en modo API', async () => {
    state.routines = [{ id: 'firestore-r1', name: 'Otro nombre' }];
    const existing = await existingApiIds('u1', backup());
    expect(existing.routineIds.get('firestore-r1')).toBe('firestore-r1');
  });

  it('sigue aceptando la lista de ids de antes', async () => {
    const parsed = backup();
    await importApiDocuments('u1', { ...parsed, routines: [] }, ['firestore-r1']);
    expect(state.workouts[0].routineId).toBe('firestore-r1');
  });
});
