import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ZenithMcpService, ZENITH_MCP_TOOLS } from '../zenithMcpCore.js';
import { FirestoreRestClient, nativeToFirestoreValue } from '../firestoreRest.js';
import { requiredScopeForTool } from '../tokenUtils.js';
import { buildMergedWorkoutData, resolveSetConflict } from '../../utils/mergeHelpers.js';
import { toMadridDateId } from '../../utils/dateUtils.js';

const auth = { userId: 'u1', scopes: ['read', 'write'] };
const now = '2026-01-02T10:00:00.000Z';
const typed = code => Object.assign(new Error(code), { code });
const allowed = {
  custom_exercises: ['id', 'userId', 'exerciseId', 'name', 'muscle', 'type', 'createdAt', 'updatedAt'],
  weekly_plans: ['0', '1', '2', '3', '4', '5', '6', 'id', 'userId', 'updatedAt', 'createdAt', 'weeksCount', 'startDate', 'manualActiveWeek', 'weeks', 'pendingPlan'],
  weekly_templates: ['id', 'userId', 'name', 'days', 'plan', 'weeksCount', 'weeks', 'createdAt', 'updatedAt'],
  workouts: ['id', 'userId', 'name', 'title', 'date', 'sessionType', 'startTime', 'endTime', 'notes', 'effortScale', 'totalVolume', 'exercises', 'cardioStats', 'createdAt', 'updatedAt']
};
class Db {
  docs = new Map();
  version = 0;
  writes = [];
  afterRead = null;
  put(path, data) { this.docs.set(path, { data: structuredClone(data), updateTime: `v${++this.version}` }); }
  native(path, snap) { return snap ? { ...structuredClone(snap), data: { ...JSON.parse(JSON.stringify(snap.data)), id: path.split('/').at(-1) } } : null; }
  async getDocument(path) { return this.native(path, this.docs.get(path))?.data || null; }
  async getDocumentWithMeta(path) {
    const snap = this.native(path, this.docs.get(path));
    const hook = this.afterRead;
    this.afterRead = null;
    hook?.(path);
    return snap;
  }
  async runQuery({ collectionId, where, parent }) {
    const prefix = parent ? `${parent}/${collectionId}/` : `${collectionId}/`;
    return [...this.docs].filter(([path, snap]) => path.startsWith(prefix) && (!where || snap.data.userId === where.fieldFilter.value.stringValue))
      .map(([path, snap]) => ({ ...this.native(path, snap).data, ...(collectionId === 'custom_exercises' ? { exerciseDocId: path.split('/').at(-1) } : {}) }));
  }
  validate(path, data) {
    const collection = path.split('/')[0];
    if (allowed[collection]) expect(Object.keys(data).every(key => allowed[collection].includes(key))).toBe(true);
    if (collection !== 'weekly_plans') expect(data.userId).toBe('u1');
    for (const key of ['name', 'muscle', 'type', 'exerciseId']) if (data[key]) expect(nativeToFirestoreValue(data[key])).toHaveProperty('stringValue');
    if (data.startDate) expect(nativeToFirestoreValue(data.startDate)).toHaveProperty('stringValue');
    if (data.weeksCount) expect(data.weeksCount).toBeGreaterThanOrEqual(1);
    if (data.weeks) expect(nativeToFirestoreValue(data.weeks)).toHaveProperty('mapValue');
  }
  async createDocument(collection, data, documentId) {
    for (const key of ['updatedAt', 'createdAt']) if (data[key]) expect(nativeToFirestoreValue(data[key])).toHaveProperty('timestampValue');
    const path = `${collection}/${documentId || `auto${this.version}`}`;
    if (this.docs.has(path)) throw typed('ALREADY_EXISTS');
    this.validate(path, data);
    this.writes.push({ path, data: structuredClone(data) });
    this.put(path, data);
    return this.getDocument(path);
  }
  check(path, pre) {
    if (!this.docs.has(path)) throw typed('NOT_FOUND');
    if (!pre?.updateTime || pre.updateTime !== this.docs.get(path).updateTime) throw typed('PRECONDITION_FAILED');
  }
  async patchDocument(path, data, mask, pre) {
    for (const key of ['updatedAt', 'createdAt']) if (data[key]) expect(nativeToFirestoreValue(data[key])).toHaveProperty('timestampValue');
    this.check(path, pre);
    const merged = { ...this.docs.get(path).data };
    mask.forEach(key => { if (data[key] === undefined) delete merged[key]; else merged[key] = data[key]; });
    this.validate(path, merged);
    this.writes.push({ path, data: structuredClone(data), pre });
    this.put(path, merged);
  }
  async deleteDocument(path, pre) {
    this.check(path, pre);
    this.writes.push({ path, deleted: true, pre });
    this.docs.delete(path);
  }
  async commitPlanWrites(operations) {
    for (const { path, preconditions: pre } of operations) {
      if (pre?.updateTime) this.check(path, pre);
      if (pre?.exists === false && this.docs.has(path)) throw typed('ALREADY_EXISTS');
    }
    for (const { path, data, preconditions: pre } of operations) {
      if (path.split('/').length === 2 && data) this.validate(path, data);
      this.writes.push({ path, data: structuredClone(data), pre });
      if (data === null) this.docs.delete(path);
      else this.put(path, data);
    }
  }
}
const custom = { userId: 'u1', id: 'custom-123', exerciseId: 'custom-123', name: 'MI PRESS', muscle: 'PECHO', type: 'BARRA', updatedAt: now };
const weeks = { 0: { 0: null, 1: 'r1', 2: null, 3: null, 4: null, 5: null, 6: null } };
const plan = { weeksCount: 1, weeks, startDate: '2026-01-01', manualActiveWeek: null, updatedAt: now };
const template = { userId: 'u1', name: 'Plantilla', weeksCount: 1, weeks, createdAt: now, updatedAt: now };
const workout = (weight = 20) => ({ userId: 'u1', name: 'Entreno', createdAt: now, updatedAt: now,
  exercises: [{ exerciseId: 'bench-press', name: 'PRESS DE BANCA', muscle: 'PECHO', type: 'BARRA',
    sets: [{ setKind: 'dropset', setType: 'F', weight, reps: 8, targetRpe: 0, timestamp: 123,
      drops: [{ id: 'd1', weight: 10, reps: 10, targetRpe: 0 }] }] }] });

describe('biblioteca, planificación y fusión MCP', () => {
  let db, service;
  const call = (name, args = {}, context = auth) => service.callTool(name, args, context);
  beforeEach(() => {
    db = new Db();
    db.put('custom_exercises/e1', custom);
    db.put('routines/r1', { userId: 'u1', name: 'Rutina uno', updatedAt: now });
    db.put('weekly_plans/u1', plan);
    db.put('weekly_templates/t1', template);
    db.put('workouts/w1', workout());
    db.put('workouts/w2', workout(40));
    service = new ZenithMcpService({ db });
  });
  it('crea con ID de app, separa ID documental y repite requestId sin duplicar', async () => {
    const args = { name: '  Mi remo  ', muscle: 'ESPALDA', type: 'BANDA', requestId: 'request_123' };
    const result = await call('create_custom_exercise', args);
    expect(result.structured.exercise).toMatchObject({ name: 'MI REMO', exerciseDocId: expect.stringMatching(/^mcp_/), exerciseId: expect.stringMatching(/^custom-\d+$/) });
    const repeated = await call('create_custom_exercise', args);
    expect(repeated.structured.idempotentReplay).toBe(true);
    expect(db.writes).toHaveLength(1);
    expect(result.content[0].text).toContain(result.structured.exercise.updatedAt);
  });
  it.each([
    ['create_custom_exercise', { name: 'Nuevo', muscle: 'CORE', type: 'BANDA', requestId: 'request_123' }, 'custom_exercises', 'exercise'],
    ['save_weekly_template', { name: 'Nueva', requestId: 'request_123' }, 'weekly_templates', 'template']
  ])('%s rechaza replay cuyo documento sea ajeno', async (name, args, collection, key) => {
    const result = await call(name, args);
    const docId = result.structured[key].exerciseDocId || result.structured[key].id;
    db.put(`${collection}/${docId}`, { ...db.docs.get(`${collection}/${docId}`).data, userId: 'u2' });
    db.writes = [];
    await expect(call(name, args)).rejects.toMatchObject({ statusCode: 403 });
    expect(db.writes).toHaveLength(0);
  });
  it('actualiza solo la biblioteca preservando la identidad y las copias', async () => {
    const previousWorkouts = await db.getDocument('workouts/w1');
    const result = await call('update_custom_exercise', { exerciseDocId: 'e1', name: 'Nuevo press', expectedUpdatedAt: now });
    expect(result.structured.exercise).toMatchObject({ exerciseId: 'custom-123', exerciseDocId: 'e1', name: 'NUEVO PRESS' });
    expect(await db.getDocument('workouts/w1')).toEqual(previousWorkouts);
    expect(db.writes).toHaveLength(1);
  });
  it.each(['create_custom_exercise', 'update_custom_exercise'])('%s rechaza duplicados con tildes, espacios y mayúsculas', async name => {
    const args = { exerciseDocId: 'e1', name: ' press   dé BANCA ', muscle: 'PECHO', type: 'BARRA' };
    await expect(call(name, args)).rejects.toMatchObject({ statusCode: 409 });
    db.put('custom_exercises/e2', { ...custom, name: 'OTRÓ NOMBRE' });
    await expect(call(name, { ...args, name: ' otro  nombre ' })).rejects.toMatchObject({ statusCode: 409 });
    expect(db.writes).toHaveLength(0);
  });
  it.each(['update_custom_exercise', 'delete_custom_exercise'])('%s impide modificar base', async name => {
    await expect(call(name, { exerciseDocId: 'bench-press', name: 'Nuevo' })).rejects.toMatchObject({ statusCode: 400 });
    expect(db.writes).toHaveLength(0);
  });
  it.each([
    { name: 'delete_custom_exercise', args: { exerciseDocId: 'e1' }, path: 'custom_exercises/e1', key: 'exercise' },
    { name: 'delete_routine', args: { routineId: 'r1' }, path: 'routines/r1', key: 'routine' },
    { name: 'delete_weekly_template', args: { templateId: 't1' }, path: 'weekly_templates/t1', key: 'template' }
  ])('$name borra condicionalmente, devuelve copia y conserva referencias', async ({ name, args, path, key }) => {
    const original = await db.getDocument(path);
    const result = await call(name, { ...args, expectedUpdatedAt: now });
    expect(result.structured[key]).toMatchObject(original);
    expect(result.structured.deleted).toEqual(original);
    expect(await db.getDocument(path)).toBeNull();
    expect(await db.getDocument('weekly_plans/u1')).toMatchObject(plan);
    expect(db.writes).toHaveLength(1);
  });
  it('lee nombres de rutinas y versiones en texto y structured', async () => {
    const result = await call('get_weekly_plan');
    expect(result.structured.assignments[0][1]).toEqual({ routineId: 'r1', routineName: 'Rutina uno' });
    expect(result.content[0].text).toContain('Rutina uno');
    expect(result.content[0].text).toContain('t1');
    expect(result.content[0].text).toContain(now);
    expect(db.writes).toHaveLength(0);
  });
  it('get_weekly_plan rechaza un campo de propietario contradictorio', async () => {
    db.put('weekly_plans/u1', { ...plan, userId: 'u2' });
    await expect(call('get_weekly_plan')).rejects.toMatchObject({ statusCode: 403 });
  });
  it('actualiza semanas, crea plan ausente y guarda plantillas idempotentes', async () => {
    const result = await call('update_weekly_plan', { weeksCount: 2, weeks: { ...weeks, 1: { 2: 'r1' } }, manualActiveWeek: 1, expectedUpdatedAt: now });
    expect(result.structured.plan.weeks[1][2]).toBe('r1');
    const saved = await call('save_weekly_template', { name: 'Mi ciclo', requestId: 'template_123' });
    expect(saved.structured.template.weeksCount).toBe(2);
    await call('save_weekly_template', { name: 'Mi ciclo', requestId: 'template_123' });
    expect(db.writes).toHaveLength(4);
    db.docs.delete('weekly_plans/u1');
    const created = await call('update_weekly_plan', { weeks });
    expect(created.structured.plan.pendingPlan.plan.weeks[0][1]).toBe('r1');
  });
  it('aplica plantilla y legado, reinicia ciclo y conserva copia del plan reemplazado', async () => {
    const result = await call('apply_weekly_template', { templateId: 't1', expectedUpdatedAt: now, expectedTemplateUpdatedAt: now });
    expect(result.structured.plan).toMatchObject({ manualActiveWeek: null, startDate: toMadridDateId(new Date()), weeks });
    expect(result.structured.previousPlan).toMatchObject(plan);
    db.put('weekly_templates/legacy', { userId: 'u1', name: 'Vieja', plan: { 1: 'r1' } });
    const legacy = await call('apply_weekly_template', { templateId: 'legacy' });
    expect(legacy.structured.plan.weeks[0][1]).toBe('r1');
  });
  const targets = [
    ['update_custom_exercise', { exerciseDocId: 'e1', name: 'Otro' }, 'custom_exercises/e1'],
    ['delete_custom_exercise', { exerciseDocId: 'e1' }, 'custom_exercises/e1'],
    ['delete_routine', { routineId: 'r1' }, 'routines/r1'],
    ['update_weekly_plan', { weeksCount: 2 }, 'weekly_plans/u1'],
    ['save_weekly_template', { name: 'Otra' }, 'weekly_plans/u1'],
    ['apply_weekly_template', { templateId: 't1' }, 'weekly_templates/t1'],
    ['delete_weekly_template', { templateId: 't1' }, 'weekly_templates/t1'],
    ['merge_workouts', { workoutIds: ['w1', 'w2'] }, 'workouts/w2']
  ];
  it.each(targets)('%s rechaza documento ajeno sin escribir', async (name, args, path) => {
    db.put(path, { ...db.docs.get(path).data, userId: 'u2' });
    await expect(call(name, args)).rejects.toMatchObject({ statusCode: 403 });
    expect(db.writes).toHaveLength(0);
  });
  it.each(targets)('%s rechaza versión esperada desfasada sin escribir', async (name, args) => {
    const stale = '2025-01-01T00:00:00.000Z';
    const expectedUpdatedAt = name === 'merge_workouts' ? { w2: stale } : stale;
    await expect(call(name, { ...args, expectedUpdatedAt })).rejects.toMatchObject({ statusCode: 409 });
    expect(db.writes).toHaveLength(0);
  });
  it.each(targets.filter(([name]) => !['update_weekly_plan', 'save_weekly_template'].includes(name)))('%s devuelve 404 si falta documento', async (name, args, path) => {
    db.docs.delete(path);
    await expect(call(name, args)).rejects.toMatchObject({ statusCode: 404 });
    expect(db.writes).toHaveLength(0);
  });
  it.each([
    ['update_custom_exercise', { exerciseDocId: 'e1', name: 'Otro' }, 'custom_exercises/e1'],
    ['delete_custom_exercise', { exerciseDocId: 'e1' }, 'custom_exercises/e1'],
    ['delete_routine', { routineId: 'r1' }, 'routines/r1'],
    ['update_weekly_plan', { weeksCount: 2 }, 'weekly_plans/u1'],
    ['delete_weekly_template', { templateId: 't1' }, 'weekly_templates/t1'],
    ['apply_weekly_template', { templateId: 't1' }, 'weekly_plans/u1']
  ])('%s detecta carrera durante escritura', async (name, args, path) => {
    db.afterRead = () => db.put(path, db.docs.get(path).data);
    await expect(call(name, args)).rejects.toMatchObject({ statusCode: 409 });
    expect(db.writes).toHaveLength(0);
  });
  it('update_weekly_plan no acepta rutinas ajenas en asignaciones', async () => {
    db.put('routines/r1', { userId: 'u2', name: 'Ajena' });
    await expect(call('update_weekly_plan', { weeks })).rejects.toMatchObject({ statusCode: 403 });
    expect(db.writes).toHaveLength(0);
  });
  it('guardar y activar plantillas conservan referencias de rutinas borradas como la app', async () => {
    db.docs.delete('routines/r1');
    const saved = await call('save_weekly_template', { name: 'Con referencia antigua' });
    expect(saved.structured.template.weeks[0][1]).toBe('r1');
    const applied = await call('apply_weekly_template', { templateId: 't1' });
    expect(applied.structured.plan.weeks[0][1]).toBe('r1');
    const read = await call('get_weekly_plan');
    expect(read.structured.assignments[0][1]).toEqual({ routineId: 'r1', routineName: null });
  });
  it('valida valores de ejercicio y no convierte nombres ISO en timestamps', async () => {
    for (const extra of [{ name: 'x'.repeat(61) }, { muscle: 'NO' }, { type: 'NO' }]) {
      await expect(call('create_custom_exercise', { name: 'Nuevo', muscle: 'PECHO', type: 'BARRA', ...extra })).rejects.toMatchObject({ statusCode: 400 });
    }
    expect(db.writes).toHaveLength(0);
    const result = await call('create_custom_exercise', { name: now, muscle: 'PECHO', type: 'BARRA' });
    expect(nativeToFirestoreValue(result.structured.exercise.name)).toEqual({ stringValue: now });
  });
  it('valida mapas, fechas y límites del plan', async () => {
    for (const args of [{ weeksCount: 13 }, { weeks: { 0: { 7: 'r1' } } }, { weeks: { 12: {} } }, { startDate: '2026-02-30' }, { manualActiveWeek: 1 }]) {
      await expect(call('update_weekly_plan', args)).rejects.toMatchObject({ statusCode: 400 });
    }
    expect(db.writes).toHaveLength(0);
  });
  it('actualizar el plan requiere que exista cada rutina', async () => {
    await expect(call('update_weekly_plan', { weeks: { 0: { 1: 'missing' } } })).rejects.toMatchObject({ statusCode: 404 });
    expect(db.writes).toHaveLength(0);
  });
  it('aplicar plantilla comprueba también la versión de la plantilla', async () => {
    await expect(call('apply_weekly_template', { templateId: 't1', expectedTemplateUpdatedAt: '2025-01-01T00:00:00Z' })).rejects.toMatchObject({ statusCode: 409 });
    expect(db.writes).toHaveLength(0);
  });
  it('activar plantilla reemplaza los campos legacy del plan', async () => {
    db.put('weekly_plans/u1', { 1: 'r1', createdAt: now, userId: 'u1', updatedAt: now });
    await call('apply_weekly_template', { templateId: 't1' });
    const data = db.docs.get('weekly_plans/u1').data;
    expect(data).not.toHaveProperty('1');
    expect(data).not.toHaveProperty('createdAt');
    expect(data).not.toHaveProperty('userId');
    expect(data.weeks).toEqual(weeks);
  });
  it('fusiona usando helpers, conserva drops, targetRpe=0, timestamps y originales por defecto', async () => {
    const result = await call('merge_workouts', { workoutIds: ['w1', 'w2'], expectedUpdatedAt: { w1: now, w2: now } });
    const chosen = resolveSetConflict(workout().exercises[0].sets[0], workout(40).exercises[0].sets[0]).chosen;
    const expected = buildMergedWorkoutData({ workoutA: { ...workout(), createdAt: new Date(now) }, workoutB: { ...workout(40), createdAt: new Date(now) }, mergedExercises: [{ ...workout().exercises[0], sets: [chosen] }] });
    expect(result.structured.workout.exercises).toEqual(expected.exercises);
    expect(result.structured.workout.createdAt).toBe(now);
    expect(result.structured.conflicts).toBe(1);
    expect(result.structured.originals.every(o => o.status === 'conservado')).toBe(true);
    expect(db.writes).toHaveLength(1);
  });
  it('fusión destructiva devuelve copias y borra ambos con updateTime', async () => {
    const result = await call('merge_workouts', { workoutIds: ['w1', 'w2'], deleteOriginals: true, name: 'Fusionado' });
    expect(result.structured.deleted).toHaveLength(2);
    expect(result.structured.partial).toBe(false);
    expect(await db.getDocument('workouts/w1')).toBeNull();
    expect(await db.getDocument('workouts/w2')).toBeNull();
    expect(db.writes).toHaveLength(3);
  });
  it('fusiona cardio con opciones de fecha y notas del modal', async () => {
    for (const workoutId of ['w1', 'w2']) db.put(`workouts/${workoutId}`, { userId: 'u1', sessionType: 'cardio', name: 'Cardio', createdAt: now, cardioStats: { duration: 10, distance: 2, calories: 50 } });
    const result = await call('merge_workouts', { workoutIds: ['w1', 'w2'], dateChoice: 'custom', customDate: '2026-01-05', notesChoice: 'custom', customNotes: 'Notas' });
    expect(result.structured.workout).toMatchObject({ sessionType: 'cardio', exercises: [], date: '2026-01-05T00:00:00.000Z', notes: 'Notas', cardioStats: { duration: 20, distance: 4, calories: 100 } });
  });
  it('fusión rechaza IDs inválidos, repetidos y fechas inválidas; admite notas ISO', async () => {
    for (const args of [{ workoutIds: ['w1', 'w1'] }, { workoutIds: ['../w1', 'w2'] }, { dateChoice: 'custom', customDate: 'no' }]) {
      await expect(call('merge_workouts', { workoutIds: ['w1', 'w2'], ...args })).rejects.toMatchObject({ statusCode: 400 });
    }
    expect(db.writes).toHaveLength(0);
    const result = await call('merge_workouts', { workoutIds: ['w1', 'w2'], notesChoice: 'custom', customNotes: now });
    expect(nativeToFirestoreValue(result.structured.workout.notes)).toEqual({ stringValue: now });
  });
  it('expone fusión creada y borrado parcial si cambia un original tras crear', async () => {
    const create = db.createDocument.bind(db);
    vi.spyOn(db, 'createDocument').mockImplementation(async (...args) => {
      const result = await create(...args);
      db.put('workouts/w1', { ...workout(), name: 'Cambio concurrente' });
      return result;
    });
    const result = await call('merge_workouts', { workoutIds: ['w1', 'w2'], deleteOriginals: true });
    expect(result.structured.partial).toBe(true);
    expect(result.structured.originals).toMatchObject([{ workoutId: 'w1', status: 'borrado_fallido', statusCode: 409 }, { workoutId: 'w2', status: 'borrado' }]);
    expect(await db.getDocument(`workouts/${result.structured.workout.id}`)).not.toBeNull();
    expect(result.content[0].text).toContain('No repitas la fusión');
  });
  it('expone exerciseDocId real aun cuando id guardado tapa el ID REST', async () => {
    const raw = { name: 'projects/p/databases/(default)/documents/custom_exercises/realDoc', fields: Object.fromEntries(Object.entries(custom).map(([k, v]) => [k, nativeToFirestoreValue(v)])) };
    const rest = new FirestoreRestClient({ projectId: 'p', getAccessToken: 'test', fetchFn: async () => new Response(JSON.stringify([{ document: raw }]), { status: 200 }) });
    const result = await new ZenithMcpService({ db: rest }).callTool('get_exercise_catalog', { search: 'MI PRESS' }, auth);
    expect(result.structured.exercises[0]).toMatchObject({ id: 'realDoc', exerciseId: 'custom-123', exerciseDocId: 'realDoc', updatedAt: now });
    expect(result.content[0].text).toContain('realDoc');
    expect(result.content[0].text).toContain(now);
  });
  it('anota lecturas, borrados y scopes; los tokens de lectura no escriben', async () => {
    for (const tool of ZENITH_MCP_TOOLS.filter(t => targets.some(([name]) => name === t.name) || t.name === 'create_custom_exercise')) {
      expect(requiredScopeForTool(tool.name)).toBe('write');
      await expect(call(tool.name, {}, { userId: 'u1', scopes: ['read'] })).rejects.toMatchObject({ statusCode: 403 });
      if (tool.name.startsWith('delete_') || tool.name === 'merge_workouts') expect(tool.annotations.destructiveHint).toBe(true);
    }
    expect(ZENITH_MCP_TOOLS.find(t => t.name === 'get_weekly_plan').annotations.readOnlyHint).toBe(true);
    expect(db.writes).toHaveLength(0);
  });
});
