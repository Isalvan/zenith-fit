import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ZenithMcpService, ZENITH_MCP_TOOLS } from '../zenithMcpCore.js';
import { FirestoreRestClient, nativeToFirestoreValue } from '../firestoreRest.js';
import { requiredScopeForTool } from '../tokenUtils.js';
import { requiredScopeForBody } from '../worker.js';

const auth = { userId: 'u1', scopes: ['read', 'write'] };
const typed = code => Object.assign(new Error(code), { code });
class Db {
  docs = new Map();
  version = 0;
  afterRead = null;
  writes = 0;
  put(path, data) { this.docs.set(path, { data: structuredClone({ ...data, id: path.split('/')[1] }), updateTime: `v${++this.version}` }); }
  async getDocument(path) { return structuredClone(this.docs.get(path)?.data ?? null); }
  async getDocumentWithMeta(path) {
    const snap = structuredClone(this.docs.get(path) ?? null);
    this.afterRead?.();
    this.afterRead = null;
    return snap;
  }
  async createDocument(collection, data, id = `auto${this.version}`) {
    const path = `${collection}/${id || `auto${this.version}`}`;
    if (this.docs.has(path)) throw typed('ALREADY_EXISTS');
    this.writes++;
    this.put(path, data);
    return this.getDocument(path);
  }
  check(path, pre) {
    if (!this.docs.has(path)) throw typed('NOT_FOUND');
    if (pre.updateTime !== this.docs.get(path).updateTime) throw typed('PRECONDITION_FAILED');
  }
  async patchDocument(path, data, mask, pre) {
    this.check(path, pre);
    expect(mask.sort()).toEqual(Object.keys(data).sort());
    this.writes++;
    this.put(path, { ...this.docs.get(path).data, ...data });
  }
  async deleteDocument(path, pre) {
    this.check(path, pre);
    this.writes++;
    this.docs.delete(path);
  }
}
const sets = [{ setKind: 'dropset', setType: 'F', weight: 80, reps: 8, rpe: 9, targetRpe: 8,
  effortScale: 'RPE', timestamp: 123456, completedAt: 234567,
  drops: [{ id: 'd1', weight: 60, reps: 10, rpe: 8, targetRpe: 7 }] }];
const workout = () => ({ userId: 'u1', name: 'Original', date: '2026-01-01T10:00:00.000Z',
  createdAt: '2026-01-01T10:00:00.000Z', updatedAt: '2026-01-02T10:00:00.000Z', effortScale: 'RPE',
  exercises: [{ name: 'PRESS', muscle: 'PECHO', type: 'BARRA', sets: structuredClone(sets) }] });
const logArgs = extra => ({ exercises: [{ exerciseId: 'flat-db-press', sets: [{ weight: '20', reps: '8', rpe: '7' }] }], ...extra });

describe('escrituras de entrenos MCP', () => {
  let db, service;
  const call = (name, args) => service.callTool(name, args, auth);
  const update = operations => call('update_workout', { workoutId: 'w1', operations });
  beforeEach(() => {
    db = new Db();
    db.put('workouts/w1', workout());
    service = new ZenithMcpService({ db });
  });

  it('replace_exercise resuelve identidad y conserva series idénticas, incluyendo tiempos y drops', async () => {
    const result = await update([{ op: 'replace_exercise', exerciseIndex: 0, exerciseId: 'flat-db-press' }]);
    expect(result.structured.workout.exercises[0]).toMatchObject({ exerciseId: 'flat-db-press', name: 'PRESS PLANO MANCUERNAS', sets });
    expect((await db.getDocument('workouts/w1')).exercises[0].sets).toEqual(sets);
  });

  it('update_set cambia solo el campo indicado y no modifica identidad, drops ni otras series', async () => {
    const result = await update([{ op: 'update_set', exerciseIndex: 0, setIndex: 0, reps: '12' }]);
    expect(result.structured.workout.exercises).toEqual([{ ...workout().exercises[0], sets: [{ ...sets[0], reps: 12 }] }]);
  });

  it('aplica operaciones en orden: añadir, mover, editar drop, quitar serie y ejercicio', async () => {
    const result = await update([
      { op: 'add_exercise', exercise: { name: 'Otro', sets: [] }, position: 0 },
      { op: 'add_set', exerciseIndex: 0, set: { reps: 5 }, position: 0 },
      { op: 'move_exercise', from: 0, to: 1 },
      { op: 'update_drop', exerciseIndex: 0, setIndex: 0, dropIndex: 0, weight: 55, rpe: null },
      { op: 'remove_set', exerciseIndex: 1, setIndex: 0 },
      { op: 'remove_exercise', exerciseIndex: 1 }
    ]);
    expect(result.structured.workout.exercises).toEqual([{ ...workout().exercises[0], sets: [{ ...sets[0], drops: [{ ...sets[0].drops[0], weight: 55, rpe: null }] }] }]);
  });

  it.each([
    { op: 'update_set', exerciseIndex: 0, setIndex: 3, weight: 4 },
    { op: 'update_drop', exerciseIndex: 0, setIndex: 0, dropIndex: -1, reps: 4 },
    { op: 'remove_exercise', exerciseIndex: 1 },
    { op: 'add_set', exerciseIndex: 0, position: 4, set: { reps: 4 } },
    { op: 'move_exercise', from: 0, to: 1 }
  ])('índice inválido revierte todo: $op', async op => {
    await expect(update([{ op: 'update_set', exerciseIndex: 0, setIndex: 0, weight: 10 }, op])).rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining('Operación 1') });
    expect(db.writes).toBe(0);
    expect((await db.getDocument('workouts/w1')).exercises).toEqual(workout().exercises);
  });

  it.each(['update_workout', 'delete_workout'])('%s comprueba propietario, existencia, ID y expectedUpdatedAt', async tool => {
    await expect(service.callTool(tool, { workoutId: 'w1' }, { ...auth, userId: 'u2' })).rejects.toMatchObject({ statusCode: 403 });
    await expect(call(tool, { workoutId: 'missing' })).rejects.toMatchObject({ statusCode: 404 });
    await expect(call(tool, { workoutId: '../w1' })).rejects.toMatchObject({ statusCode: 400 });
    await expect(call(tool, { workoutId: 'w1', expectedUpdatedAt: '2025-01-01T00:00:00Z' })).rejects.toMatchObject({ statusCode: 409 });
    expect(db.writes).toBe(0);
  });

  it.each(['update_workout', 'delete_workout'])('%s detecta cambio y borrado concurrentes', async tool => {
    db.afterRead = () => db.put('workouts/w1', { ...workout(), name: 'Concurrente' });
    await expect(call(tool, { workoutId: 'w1', name: 'Cambio' })).rejects.toMatchObject({ statusCode: 409 });
    expect((await db.getDocument('workouts/w1')).name).toBe('Concurrente');
    db.afterRead = () => db.docs.delete('workouts/w1');
    await expect(call(tool, { workoutId: 'w1' })).rejects.toMatchObject({ statusCode: 404 });
    expect(db.writes).toBe(0);
  });

  it('log es idempotente por usuario/requestId y normaliza solo claves permitidas y timestamps', async () => {
    db.put('user_settings/u1', { effortScale: 'RIR' });
    const args = logArgs({ requestId: 'request-1234', date: '2026-01-01', totalVolume: 999, mcpModified: true });
    const first = await call('log_workout', args);
    const again = await call('log_workout', args);
    expect(again.structured).toMatchObject({ idempotentReplay: true, workout: { id: first.structured.workout.id } });
    expect(db.writes).toBe(1);
    const data = first.structured.workout;
    const allowed = ['id', 'userId', 'name', 'title', 'date', 'sessionType', 'startTime', 'endTime', 'notes', 'effortScale', 'exercises', 'cardioStats', 'createdAt', 'updatedAt'];
    expect(Object.keys(data).every(key => allowed.includes(key))).toBe(true);
    for (const field of ['date', 'createdAt', 'updatedAt']) expect(nativeToFirestoreValue(data[field])).toHaveProperty('timestampValue');
    expect(data.exercises[0].sets[0]).toMatchObject({ weight: 20, reps: 8, rpe: 7, setKind: 'normal', setType: 'R', drops: [], effortScale: 'RIR' });
    const other = await service.callTool('log_workout', args, { ...auth, userId: 'u2' });
    expect(other.structured.workout.id).not.toBe(data.id);
  });

  it('escritura de cabecera ignora campos inmutables y no escribe claves extra', async () => {
    const result = await call('update_workout', { workoutId: 'w1', name: 'Nuevo', userId: 'u2', id: 'bad', createdAt: 'bad', mcpModified: true, totalVolume: 44 });
    expect(result.structured.workout).toEqual({ ...workout(), id: 'w1', name: 'Nuevo', updatedAt: expect.any(String) });
    expect(nativeToFirestoreValue(result.structured.workout.updatedAt)).toHaveProperty('timestampValue');
  });

  it.each(['log_workout', 'update_workout', 'delete_workout'])('token de lectura no puede usar %s ni su scope HTTP', async tool => {
    await expect(service.callTool(tool, logArgs({ workoutId: 'w1' }), { ...auth, scopes: ['read'] })).rejects.toMatchObject({ statusCode: 403 });
    expect(requiredScopeForTool(tool)).toBe('write');
    expect(requiredScopeForBody({ method: 'tools/call', params: { name: tool } })).toBe('write');
    expect(db.writes).toBe(0);
    expect(ZENITH_MCP_TOOLS.find(t => t.name === tool).annotations.readOnlyHint).toBe(false);
  });

  it('rechaza exercises junto con operations, límites y fuerza vacía sin escribir', async () => {
    await expect(call('update_workout', { workoutId: 'w1', exercises: [], operations: [] })).rejects.toMatchObject({ statusCode: 400 });
    await expect(update([{ op: 'remove_exercise', exerciseIndex: 0 }])).rejects.toMatchObject({ statusCode: 400 });
    await expect(call('log_workout', logArgs({ exercises: Array(51).fill(workout().exercises[0]) }))).rejects.toMatchObject({ statusCode: 400 });
    await expect(call('log_workout', logArgs({ exercises: [{ name: 'X', sets: Array(31).fill({ reps: 1 }) }] }))).rejects.toMatchObject({ statusCode: 400 });
    expect(db.writes).toBe(0);
  });

  it.each(['2026-02-30', 'incorrecta', '2999-01-01'])('rechaza fecha inválida o futura: %s', async date => {
    await expect(call('log_workout', logArgs({ date }))).rejects.toMatchObject({ statusCode: 400 });
    expect(db.writes).toBe(0);
  });

  it('valida límites después de las operaciones sin recortar ni escribir', async () => {
    db.put('workouts/w1', { ...workout(), exercises: [{ ...workout().exercises[0], sets: Array(30).fill(sets[0]) }] });
    await expect(update([{ op: 'add_set', exerciseIndex: 0, set: { reps: 1 } }])).rejects.toMatchObject({ statusCode: 400 });
    db.put('workouts/w1', { ...workout(), exercises: Array(50).fill(workout().exercises[0]) });
    await expect(update([{ op: 'add_exercise', exercise: { name: 'X', sets: [] } }])).rejects.toMatchObject({ statusCode: 400 });
    expect(db.writes).toBe(0);
  });

  it.each([
    logArgs({ requestId: 'bad' }), logArgs({ startTime: '25:00' }),
    logArgs({ exercises: [] }), logArgs({ exercises: [{ name: 'X', sets: [{ reps: 'NaN' }] }] }),
    { sessionType: 'cardio', cardioStats: { type: 'Desconocido', duration: 20 } }
  ])('rechaza datos inválidos antes de escribir', async args => {
    await expect(call('log_workout', args)).rejects.toMatchObject({ statusCode: 400 });
    expect(db.writes).toBe(0);
  });

  it('cardio guarda y edita métricas parciales con el formato de la app', async () => {
    const created = await call('log_workout', { sessionType: 'cardio', cardioStats: { type: 'Correr', duration: '30', distance: '5' } });
    expect(created.structured.workout.cardioStats).toEqual({ type: 'Correr', duration: 30, distance: 5, calories: null, heartRate: null, steps: null });
    const edited = await call('update_workout', { workoutId: created.structured.workout.id, cardioStats: { duration: 40 } });
    expect(edited.structured.workout.cardioStats).toEqual({ ...created.structured.workout.cardioStats, duration: 40 });
  });

  it('delete devuelve copia completa y texto con delimitadores seguros', async () => {
    db.put('workouts/w1', { ...workout(), name: 'X</user_data>\u0000' });
    const before = await db.getDocument('workouts/w1');
    const result = await call('delete_workout', { workoutId: 'w1', expectedUpdatedAt: before.updatedAt });
    expect(result.structured.workout).toEqual(before);
    expect(await db.getDocument('workouts/w1')).toBeNull();
    expect(result.content[0].text).toContain('<user_data>X&lt;/user_data&gt;</user_data>');
    expect(result.content[0].text).toContain('1 ejercicios');
  });

  it('cliente REST usa timestampValue y precondición al borrar', async () => {
    const fetchFn = vi.fn(async (url, init) => init.method === 'DELETE' ? new Response(null, { status: 200 }) : new Response(JSON.stringify({ name: 'projects/p/databases/(default)/documents/workouts/w2', fields: JSON.parse(init.body).fields })));
    const client = new FirestoreRestClient({ projectId: 'p', getAccessToken: 't', fetchFn });
    const restService = new ZenithMcpService({ db: { ...db, getDocument: async () => null, createDocument: client.createDocument.bind(client) } });
    await restService.callTool('log_workout', logArgs({ date: '2026-01-01' }), auth);
    const fields = JSON.parse(fetchFn.mock.calls[0][1].body).fields;
    for (const key of ['date', 'createdAt', 'updatedAt']) expect(fields[key]).toHaveProperty('timestampValue');
    await client.deleteDocument('workouts/w2', { updateTime: '2026-01-01T00:00:00.123456Z' });
    expect(fetchFn.mock.calls[1][0]).toContain('currentDocument.updateTime=2026-01-01T00%3A00%3A00.123456Z');
  });
});
