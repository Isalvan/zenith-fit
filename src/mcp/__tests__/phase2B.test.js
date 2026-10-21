import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { FirestoreRestClient } from '../firestoreRest.js';
import { ZenithMcpService, ZENITH_MCP_TOOLS } from '../zenithMcpCore.js';
import { createMcpServer } from '../worker.js';
import { createFakeFirestore } from './helpers/fakeFirestoreRest.js';

describe('Fase 2-B', () => {
  let fake, db, service;
  const auth = { userId: 'u1', scopes: ['read', 'write'] };
  const call = (name, args = {}) => service.callTool(name, args, auth);
  const putWorkout = (id, data = {}) => fake.set(`workouts/${id}`, {
    userId: 'u1', date: '2026-10-25T12:00:00Z', createdAt: '2026-11-10T12:00:00Z',
    exercises: [{ name: 'Press', muscle: 'PECHO', sets: [{ weight: 30, reps: 10, rpe: 8 }] }], ...data
  });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-25T15:00:00Z'));
    fake = createFakeFirestore();
    db = new FirestoreRestClient({ projectId: 'p', getAccessToken: 'test', fetchFn: fake.fetch });
    service = new ZenithMcpService({ db });
  });
  afterEach(() => vi.useRealTimers());

  it('previsión: ciclo alineado al lunes, cambio de hora y fecha efectiva', async () => {
    fake.set('weekly_plans/u1', { weeksCount: 2, startDate: '2026-10-14', weeks: { 0: { 2: 'r' }, 1: { 1: 'r', 3: 'r', 5: 'r', 0: 'r' } } });
    fake.set('penalty_status/u1', { penaltyAmount: 10, currentMultiplier: 2, nextPenaltyAmount: 25, graceDaysLeftThisMonth: 1, cleanWeeksStreak: 3 });
    fake.set('streak_protections/u1/entries/2026-10-21', { date: '2026-10-21', reason: 'injury' });
    putWorkout('late', { date: '2026-10-19T10:00:00Z' });
    putWorkout('old', { date: '2026-10-11T10:00:00Z', createdAt: '2026-10-25T10:00:00Z' });
    putWorkout('cardio', { sessionType: 'cardio' });
    const result = (await call('get_penalty_forecast')).structured;
    expect(result).toMatchObject({ weekStart: '2026-10-19', weekEnd: '2026-10-25', activeCycleWeek: 1,
      scheduledCount: 4, workoutsCount: 1, protectionsCount: 1, pendingCount: 2, daysLeft: 1,
      deficit: 1, inevitableDeficit: true, amountAtRisk: 50, graceDaysLeftThisMonth: 1, cleanWeeksStreak: 3 });
    expect(result.scheduledDays).toEqual(['2026-10-19', '2026-10-21', '2026-10-23', '2026-10-25']);
    expect(result.pendingDays).toEqual(['2026-10-23', '2026-10-25']);
    expect(fake.paths().filter(p => p.startsWith('penalty_status'))).toHaveLength(1);
  });

  it('previsión: estado antiguo, sin estado y selección manual de semana', async () => {
    expect((await call('get_penalty_forecast')).structured).toMatchObject({ configured: false, amountAtRisk: null, graceDaysLeftThisMonth: null });
    fake.set('penalty_status/u1', { penaltyAmount: 7 });
    fake.set('weekly_plans/u1', { weeksCount: 2, startDate: '2026-10-14', manualActiveWeek: 0, weeks: { 0: { 1: 'r', 2: 'r', 3: 'r' }, 1: {} } });
    expect((await call('get_penalty_forecast')).structured).toMatchObject({ scheduledCount: 3, amountAtRisk: 21, currentMultiplier: null, cleanWeeksStreak: null });
    fake.set('penalty_status/u1', { penaltyAmount: 7, currentMultiplier: 2 });
    expect((await call('get_penalty_forecast')).structured.amountAtRisk).toBe(42);
  });

  it('volumen: excluye W, cuenta dropset una vez y resuelve músculos', async () => {
    fake.set('custom_exercises/custom', { userId: 'u1', exerciseId: 'custom-id', name: 'Remo único', muscle: 'ESPALDA' });
    putWorkout('late', { date: '2026-10-25T23:30:00+01:00', exercises: [
      { name: 'Press', muscle: 'PECHO', sets: [{ setType: 'W', weight: 10, reps: 20 }, { weight: 20, reps: 10, setKind: 'dropset', drops: [{ weight: 10, reps: 8 }] }, { weight: 20, reps: '' }] },
      { exerciseId: 'flat-db-press', sets: [{ weight: 30, reps: 5 }] },
      { exerciseId: 'custom-id', sets: [{ weight: 40, reps: 5 }] },
      { name: 'REMO UNICO', sets: [{ weight: 10, reps: 10 }] },
      { name: 'Inventado', sets: [{ weight: 10, reps: 5 }] }
    ] });
    putWorkout('out', { date: '2026-09-01' });
    putWorkout('foreign', { userId: 'u2' });
    const data = (await call('get_muscle_volume')).structured;
    expect(data.weeks).toHaveLength(4);
    expect(data.weeks[3]).toMatchObject({ weekStart: '2026-10-19', weekEnd: '2026-10-25', partial: true,
      muscles: { PECHO: { effectiveSets: 2, volume: 430 }, ESPALDA: { effectiveSets: 2, volume: 300 }, OTROS: { effectiveSets: 1, volume: 50 } } });
    for (const weeks of [0, 27, 1.5, '4']) await expect(call('get_muscle_volume', { weeks })).rejects.toThrow();
    expect((await call('get_muscle_volume', { weeks: 26 })).structured.weeks).toHaveLength(26);
  });

  it('volumen: límites de semana y cambio horario en Madrid', async () => {
    putWorkout('sunday', { date: '2026-10-25T22:59:59Z' });
    putWorkout('monday', { date: '2026-10-25T23:00:00Z' });
    const weeks = (await call('get_muscle_volume', { weeks: 1 })).structured.weeks;
    expect(weeks[0].muscles.PECHO.effectiveSets).toBe(1);
  });

  it('find_sets: filtros, tildes, drops, fecha efectiva y paginación estable', async () => {
    const exercises = [{ name: 'PrÉss', exerciseId: 'press-id', sets: [
      { weight: 30, reps: 10, rpe: 8, setType: 'W' },
      { weight: 50, reps: 6, rpe: 9, setType: 'F', setKind: 'dropset', drops: [{ weight: 30, reps: 10, rpe: 8 }] }
    ] }];
    putWorkout('a', { date: '2026-10-25T22:59:59Z', exercises });
    putWorkout('b', { date: '2026-10-25T22:59:59Z', exercises });
    putWorkout('old', { date: '2026-10-18', exercises });
    putWorkout('fallback', { date: null, createdAt: '2026-10-24T10:00:00Z', exercises });
    putWorkout('monday', { date: '2026-10-25T23:00:00Z', exercises });
    putWorkout('foreign', { userId: 'u2', exercises });
    const args = { exercise: 'press', from: '2026-10-19', to: '2026-10-25', minWeight: 30, minReps: 6, setType: 'F', limit: 1 };
    const results = [];
    let cursor;
    do {
      const page = (await call('find_sets', { ...args, ...(cursor ? { cursor } : {}) })).structured;
      results.push(...page.sets);
      cursor = page.nextCursor;
    } while (cursor);
    expect(results.map(s => s.workoutId)).toEqual(['b', 'b', 'a', 'a', 'fallback', 'fallback']);
    expect(results[0]).toMatchObject({ date: '2026-10-25T22:59:59.000Z', dateId: '2026-10-25', weight: 50, reps: 6, rpe: 9, dropIndex: null });
    expect(results[1]).toMatchObject({ weight: 30, dropIndex: 0 });
    expect((await call('find_sets', { exercise: 'PRESS-ID', minWeight: 50 })).structured.sets).toHaveLength(5);
  });

  it('find_sets rechaza filtros y cursores inválidos', async () => {
    for (const extra of [{ exercise: '' }, { minWeight: -1 }, { minReps: '5' }, { setType: 'X' }, { from: '2026-02-30' }, { from: '2026-02-30T10:00:00Z' }, { from: '2026-10-26', to: '2026-10-25' }, { limit: 101 }, { cursor: '[]' }]) {
      await expect(call('find_sets', { exercise: 'press', ...extra })).rejects.toThrow();
    }
  });

  it('protección: rango inclusivo de lesión, atómico y timestamps de servidor', async () => {
    const data = (await call('add_streak_protection', { date: '2026-10-20', endDate: '2026-10-26', reason: 'injury', zone: ' hombro derecho ' })).structured;
    expect(data.count).toBe(7);
    for (const entry of data.documents) {
      expect(entry).toMatchObject({ reason: 'injury', zone: 'hombro derecho', userId: 'u1', id: entry.date });
      expect(entry.createdAt).toBe(entry.updatedAt);
      expect(entry.createdAt).not.toBe('2026-10-25T15:00:00.000Z');
    }
    const before = fake.paths();
    await expect(call('add_streak_protection', { date: '2026-10-19', endDate: '2026-10-27', reason: 'injury' })).rejects.toMatchObject({ statusCode: 409 });
    expect(fake.paths()).toEqual(before);
    await call('update_streak_protection', { date: '2026-10-20', reason: 'sick' });
    expect(fake.get('streak_protections/u1/entries/2026-10-20').zone).toBeUndefined();
  });

  it('protección: validación, límite 31 y concurrencia', async () => {
    for (const extra of [{ endDate: '2026-11-01' }, { endDate: '2026-09-30' }, { zone: '' }, { zone: 'x'.repeat(101) }, { zone: 'hombro', reason: 'sick' }]) {
      await expect(call('add_streak_protection', { date: '2026-10-01', reason: 'injury', ...extra })).rejects.toThrow();
    }
    const args = { date: '2026-10-01', endDate: '2026-10-31', reason: 'injury' };
    const results = await Promise.allSettled([call('add_streak_protection', args), call('add_streak_protection', args)]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(fake.paths()).toHaveLength(31);
  });

  it('protocolo: lecturas con structuredContent, anotaciones y prompt', async () => {
    const server = createMcpServer(service, { userId: 'u1', scopes: ['read'] });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    const client = new Client({ name: 'test', version: '1' });
    await client.connect(clientTransport);
    try {
      expect(client.getServerCapabilities().prompts).toEqual({});
      expect((await client.listPrompts()).prompts[0].name).toBe('disenar_mesociclo');
      const prompt = await client.getPrompt({ name: 'disenar_mesociclo' });
      for (const expected of ['get_muscle_volume', 'get_fitness_history', 'get_weekly_plan', 'descarga', 'confirma', 'update_weekly_plan']) expect(prompt.messages[0].content.text).toContain(expected);
      await expect(client.getPrompt({ name: 'missing' })).rejects.toThrow();
      for (const name of ['get_penalty_forecast', 'get_muscle_volume', 'find_sets']) {
        expect(ZENITH_MCP_TOOLS.find(t => t.name === name).annotations.readOnlyHint).toBe(true);
        const result = await client.callTool({ name, arguments: name === 'find_sets' ? { exercise: 'press' } : {} });
        expect(result.structuredContent).toBeDefined();
        expect(result.isError).not.toBe(true);
      }
    } finally { await client.close(); await server.close(); }
  });
});
