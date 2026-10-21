import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FirestoreRestClient, documentToNative, nativeToFirestoreValue } from '../firestoreRest.js';
import { callMergeTool } from '../mergeTools.js';
import { callWorkoutTool } from '../workoutTools.js';
import { callPlanTool } from '../planTools.js';
import { callBodyTool } from '../bodyTools.js';
import { callExerciseTool } from '../exerciseTools.js';
import { ZenithMcpService } from '../zenithMcpCore.js';
import { createFakeFirestore } from './helpers/fakeFirestoreRest.js';
import { createProxy } from '../../../zenith-mcp/proxy.cjs';

const iso = '2026-01-02T10:00:00.000Z';
const exercises = [{ name: 'Press', sets: [{ weight: 20, reps: 8 }] }];
describe('Fase 2-A', () => {
  let fake, db, fetchFn;
  beforeEach(() => {
    fake = createFakeFirestore();
    fetchFn = vi.fn(fake.fetch);
    db = new FirestoreRestClient({ projectId: 'p', getAccessToken: 'test', fetchFn });
  });

  it('#16: reintenta la fusión incluso después de borrar los originales', async () => {
    for (const id of ['a', 'b']) fake.set(`workouts/${id}`, { userId: 'u1', name: id, createdAt: iso, exercises });
    const args = { workoutIds: ['a', 'b'], requestId: 'merge-0001', deleteOriginals: true };
    const first = await callMergeTool(db, 'merge_workouts', args, 'u1');
    const second = await callMergeTool(db, 'merge_workouts', args, 'u1');
    expect(second.structured.workout).toEqual(first.structured.workout);
    expect(second.structured.idempotentReplay).toBe(true);
    expect(fake.paths()).toEqual([`workouts/${first.structured.workout.id}`]);
    for (const id of ['c', 'd']) fake.set(`workouts/${id}`, { userId: 'u1', name: id, createdAt: iso, exercises });
    const concurrent = { workoutIds: ['c', 'd'], requestId: 'merge-0002' };
    const results = await Promise.all([callMergeTool(db, 'merge_workouts', concurrent, 'u1'), callMergeTool(db, 'merge_workouts', concurrent, 'u1')]);
    expect(results[0].structured.workout).toEqual(results[1].structured.workout);
    expect(results.map(r => r.structured.idempotentReplay).sort()).toEqual([false, true]);
  });

  it('#17: filtra y pagina por fecha efectiva con empates y registros tardíos', async () => {
    const sessions = [
      ['z', '2026-01-01', '2026-01-30'], ['b', '2026-01-02', '2026-02-01'],
      ['a', '2026-01-02', '2025-12-01'], ['fallback', null, '2026-01-02'],
      ['out', '2025-12-01', '2026-01-02']
    ];
    for (const [id, date, createdAt] of sessions) fake.set(`workouts/${id}`, { userId: 'u1', name: id, date: date ? new Date(date) : null, createdAt: new Date(createdAt), exercises });
    fake.set('workouts/foreign', { userId: 'u2', createdAt: iso });
    const service = new ZenithMcpService({ db });
    const args = { startDate: '2026-01-01', endDate: '2026-01-03', limit: 2 };
    const call = extra => service.callTool('get_fitness_history', { ...args, ...extra }, { userId: 'u1', scopes: ['read'] });
    const first = (await call({})).structured;
    expect(first.workouts.map(w => w.id)).toEqual(['fallback', 'b']);
    expect(first.hasMore).toBe(true);
    // Una nueva sesión por delante del cursor no desplaza la segunda página.
    fake.set('workouts/new', { userId: 'u1', date: '2026-01-03', createdAt: iso });
    const second = (await call({ cursor: first.nextCursor })).structured;
    expect(second.workouts.map(w => w.id)).toEqual(['a', 'z']);
    expect(second.hasMore).toBe(false);
    await expect(call({ cursor: 'foreign' })).rejects.toThrow(/Invalid cursor/);
  });

  it('#18: ISO textual sigue siendo string y solo Date se guarda como timestamp', async () => {
    expect(nativeToFirestoreValue(iso)).toEqual({ stringValue: iso });
    expect(nativeToFirestoreValue(new Date(iso))).toEqual({ timestampValue: iso });
    await callWorkoutTool(db, 'log_workout', { name: iso, notes: iso, date: '2026-01-01', exercises }, 'u1');
    await callBodyTool(db, 'log_weight', { date: '2026-01-01', weight: 75, note: iso }, 'u1');
    await callPlanTool(db, 'save_weekly_template', { name: iso }, 'u1');
    await callExerciseTool(db, 'create_custom_exercise', { name: iso, muscle: 'PECHO', type: 'BARRA' }, 'u1');
    const bodies = fetchFn.mock.calls.filter(([, init]) => init?.method === 'POST' && !String(init.body).includes('structuredQuery'))
      .map(([, init]) => JSON.parse(init.body).fields);
    expect(bodies).toHaveLength(4);
    for (const fields of bodies) {
      expect(fields.createdAt).toHaveProperty('timestampValue');
      expect(fields.updatedAt).toHaveProperty('timestampValue');
      for (const key of ['name', 'notes', 'note']) if (fields[key]) expect(fields[key]).toEqual({ stringValue: iso });
    }
    expect(bodies[0].date).toHaveProperty('timestampValue');
  });

  it('#19: prevalece el ID REST y conserva la identidad de ejercicios antiguos', () => {
    const doc = collection => ({ name: `projects/p/databases/(default)/documents/${collection}/real`, fields: { id: { stringValue: 'guardado' } } });
    expect(documentToNative(doc('workouts')).id).toBe('real');
    expect(documentToNative(doc('custom_exercises'))).toMatchObject({ id: 'real', exerciseId: 'guardado' });
  });

  it('#20: limita el tiempo del cuerpo después de cabeceras y su tamaño', async () => {
    const options = { url: 'https://example.com/mcp', token: 'test', timeoutMs: 20 };
    let cancelled = false;
    const stalled = createProxy({ ...options, fetchImpl: async () => new Response(new ReadableStream({ cancel() { cancelled = true; } })) });
    const result = await Promise.race([stalled({ id: 1 }), new Promise(resolve => setTimeout(() => resolve('colgado'), 200))]);
    expect(result).toHaveProperty('error.message', expect.stringContaining('tiempo de espera'));
    expect(cancelled).toBe(true);
    const large = createProxy({ ...options, maxResponseBytes: 10, fetchImpl: async () => new Response(JSON.stringify({ id: 1, result: 'x'.repeat(100) })) });
    expect(await large({ id: 1 })).toHaveProperty('error.code', -32603);
    const broken = createProxy({ ...options, fetchImpl: async () => new Response(new ReadableStream({ start(c) { c.error(new Error('token secreto')); } })) });
    expect(await broken({ id: 1 })).toHaveProperty('error.code', -32603);
  });
});
