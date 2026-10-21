import { beforeEach, describe, expect, it } from 'vitest';
import { ZenithMcpService, ZENITH_MCP_TOOLS } from '../zenithMcpCore.js';
import { personalRecords, achievementProgress } from '../statusTools.js';
import { calculate1RM, getEligiblePREntries } from '../../utils/setMetrics.js';
import { FirestoreRestClient, nativeToFirestoreValue } from '../firestoreRest.js';

const old = '2026-01-01T12:00:00.000Z';
const date = '2026-01-01';
const weightPath = `weight_logs/u1/entries/${date}`;
const protectionPath = `streak_protections/u1/entries/${date}`;
const auth = { userId: 'u1', scopes: ['read', 'write'] };
const typed = code => Object.assign(new Error(code), { code });
class Db {
  docs = new Map();
  version = 0;
  writes = [];
  afterRead = null;
  put(path, data) { this.docs.set(path, { data: structuredClone(data), updateTime: `v${++this.version}` }); }
  documentName(path) { return `projects/test/databases/(default)/documents/${path}`; }
  async getDocument(path) { return structuredClone(this.docs.get(path)?.data ?? null); }
  async getDocumentWithMeta(path) {
    const snap = structuredClone(this.docs.get(path) ?? null);
    this.afterRead?.(path);
    this.afterRead = null;
    return snap;
  }
  async createDocument(collection, data, id) {
    const path = `${collection}/${id}`;
    if (this.docs.has(path)) throw typed('ALREADY_EXISTS');
    this.writes.push({ path, data });
    this.put(path, data);
    return { id, ...await this.getDocument(path) };
  }
  async commitDocument(path, data, mask, pre, serverTimestampFields) {
    const changes = { ...data, ...Object.fromEntries(serverTimestampFields.map(key => [key, new Date().toISOString()])) };
    if (pre.exists === false) return this.createDocument(path.slice(0, path.lastIndexOf('/')), changes, path.split('/').pop());
    await this.patchDocument(path, changes, mask, pre);
    return changes;
  }
  check(path, pre) {
    if (!this.docs.has(path)) throw typed('NOT_FOUND');
    if (this.docs.get(path).updateTime !== pre.updateTime) throw typed('PRECONDITION_FAILED');
  }
  async patchDocument(path, data, mask, pre) {
    this.check(path, pre);
    this.writes.push({ path, data, mask, pre });
    const merged = { ...this.docs.get(path).data };
    for (const key of mask) {
      if (data[key] === undefined) delete merged[key];
      else merged[key] = data[key];
    }
    this.put(path, merged);
  }
  async deleteDocument(path, pre) {
    this.check(path, pre);
    this.writes.push({ path, pre });
    this.docs.delete(path);
  }
  async runQuery(q) {
    const prefix = q.parent ? `${q.parent}/${q.collectionId}/` : `${q.collectionId}/`;
    let docs = [...this.docs].filter(([path]) => path.startsWith(prefix)).map(([path, snap]) => ({ id: path.split('/').pop(), ...snap.data }));
    if (q.collectionId === 'workouts') docs = docs.filter(w => w.userId === q.where.fieldFilter.value.stringValue);
    docs.sort((a, b) => (b.createdAt || b.date || '').localeCompare(a.createdAt || a.date || '') || b.id.localeCompare(a.id));
    if (q.startAt) {
      const id = q.startAt.values[1].referenceValue.split('/').pop();
      docs = docs.slice(docs.findIndex(d => d.id === id) + 1);
    }
    return docs.slice(0, q.limit);
  }
}
const protection = () => ({ id: date, userId: 'u1', date, reason: 'sick', notes: 'Reposo', createdAt: old, updatedAt: old });
const weight = () => ({ id: date, date, weight: 70, note: 'Inicial', time: '10:00', createdAt: old, updatedAt: old });
const cases = [
  ['log_weight', { date, weight: 71.25 }, weightPath],
  ['update_weight_entry', { date, weight: 71.25 }, weightPath],
  ['delete_weight_entry', { date }, weightPath],
  ['update_user_profile', { height: 180 }, 'user_settings/u1'],
  ['update_streak_protection', { date, reason: 'other' }, protectionPath],
  ['delete_streak_protection', { date }, protectionPath]
];
describe('peso, perfil, protecciones y estado MCP', () => {
  let db, service;
  const call = (name, args = {}, context = auth) => service.callTool(name, args, context);
  beforeEach(() => {
    db = new Db();
    db.put(weightPath, weight());
    db.put(protectionPath, protection());
    db.put('user_settings/u1', { height: 170, mcpKey: 'no-devolver', notificationEnabled: true, updatedAt: old });
    service = new ZenithMcpService({ db });
  });
  it.each(cases)('%s caso feliz, máscara limitada y copia al borrar', async (name, args, path) => {
    const previous = await db.getDocument(path);
    const result = await call(name, { ...args, expectedUpdatedAt: old });
    expect(db.writes).toHaveLength(1);
    expect(db.writes[0].path).toBe(path);
    if (name.startsWith('delete_')) expect(result.structured.document).toEqual(previous);
    else {
      const data = await db.getDocument(path);
      expect(data.updatedAt).not.toBe(old);
      expect(result.content[0].text).toContain(new Date(data.updatedAt).toISOString());
      expect(db.writes[0].mask).toEqual(Object.keys(db.writes[0].data));
      if (name === 'update_user_profile') {
        expect(db.writes[0].mask.sort()).toEqual(['height', 'updatedAt']);
        expect(data.mcpKey).toBe('no-devolver');
        expect(JSON.stringify(result)).not.toContain('no-devolver');
      }
    }
  });
  it.each(cases)('%s rechaza versión desfasada y carreras', async (name, args, path) => {
    await expect(call(name, { ...args, expectedUpdatedAt: '2025-01-01' })).rejects.toMatchObject({ statusCode: 409 });
    db.afterRead = () => db.put(path, { ...db.docs.get(path).data, updatedAt: new Date().toISOString() });
    await expect(call(name, args)).rejects.toMatchObject({ statusCode: 409 });
    db.afterRead = () => db.docs.delete(path);
    await expect(call(name, args)).rejects.toMatchObject({ statusCode: 404 });
    expect(db.writes).toHaveLength(0);
  });
  it.each(cases)('%s no admite uid ni rutas arbitrarias, ni token de lectura', async (name, args) => {
    await expect(call(name, { ...args, userId: 'u2' })).rejects.toMatchObject({ statusCode: 400 });
    if (args.date) await expect(call(name, { ...args, date: '../u2' })).rejects.toMatchObject({ statusCode: 400 });
    await expect(call(name, args, { userId: 'u1', scopes: ['read'] })).rejects.toMatchObject({ statusCode: 403 });
    expect(db.writes).toHaveLength(0);
  });
  it.each(cases)('%s rechaza documento con propietario distinto', async (name, args, path) => {
    db.put(path, { ...db.docs.get(path).data, userId: 'u2' });
    await expect(call(name, args)).rejects.toMatchObject({ statusCode: 403 });
  });
  it('crea peso sin documento padre ni efectos sobre ajustes y sobrescribe el día', async () => {
    const result = await call('log_weight', { date: '2026-01-02', weight: 72.26 });
    expect(result.structured.document).toMatchObject({ id: '2026-01-02', date: '2026-01-02', weight: 72.3, note: '', time: '' });
    expect(Object.keys(db.writes[0].data).sort()).toEqual(['createdAt', 'date', 'note', 'time', 'updatedAt', 'weight']);
    await call('log_weight', { date: '2026-01-02', weight: 73 });
    expect((await db.getDocument('weight_logs/u1/entries/2026-01-02')).weight).toBe(73);
    expect(db.writes.every(w => w.path.startsWith('weight_logs/u1/entries/'))).toBe(true);
  });
  it('fecha por defecto es hoy en Madrid; valida fechas, rangos y notas', async () => {
    const result = await call('log_weight', { weight: 75 });
    expect(result.structured.document.date).toBe(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date()));
    for (const args of [{ date: '2026-02-30', weight: 70 }, { date: '2999-01-01', weight: 70 }, { weight: 0 }, { weight: 1001 }, { weight: 70, note: 'x'.repeat(1001) }]) {
      await expect(call('log_weight', args)).rejects.toMatchObject({ statusCode: 400 });
    }
  });
  it('crea protección con claves exactas, falla duplicada y elimina notes vacías', async () => {
    db.docs.delete(protectionPath);
    const result = await call('add_streak_protection', { date, reason: 'vacation', notes: '  Viaje  ' });
    expect(result.structured.document).toMatchObject({ id: date, date, userId: 'u1', notes: 'Viaje' });
    expect(Object.keys(db.writes[0].data).sort()).toEqual(['createdAt', 'date', 'id', 'notes', 'reason', 'updatedAt', 'userId']);
    expect(db.writes[0].data.createdAt).toEqual(expect.any(String)); // Resultado del timestamp del servidor.
    expect(nativeToFirestoreValue(date)).toEqual({ stringValue: date });
    await expect(call('add_streak_protection', { date, reason: 'sick' })).rejects.toMatchObject({ statusCode: 409 });
    await call('update_streak_protection', { date, reason: 'personal', notes: '  ' });
    expect(await db.getDocument(protectionPath)).not.toHaveProperty('notes');
  });
  it('alta de protección valida reason, notas, uid y scope; admite fechas futuras sin cupo', async () => {
    for (const args of [{ date, reason: 'invalid' }, { date, reason: 'sick', notes: 'x'.repeat(501) }, { date: '../u2', reason: 'sick' }, { date, reason: 'sick', userId: 'u2' }]) {
      await expect(call('add_streak_protection', args)).rejects.toMatchObject({ statusCode: 400 });
    }
    await expect(call('add_streak_protection', { date, reason: 'sick' }, { userId: 'u1', scopes: ['read'] })).rejects.toMatchObject({ statusCode: 403 });
    await call('add_streak_protection', { date: '2999-01-01', reason: 'other' });
    expect(db.writes).toHaveLength(1);
  });
  it('perfil valida lista de campos, días, meta, escala, rangos y longitudes', async () => {
    for (const args of [{ mcpKey: 'x' }, { notificationEnabled: false }, { height: 301 }, { weight: 1001 }, { targetWeight: -1 }, { availableDays: [1, 1], weeklyTarget: 2 }, { availableDays: [1] }, { weeklyTarget: 8 }, { effortScale: 'X' }, { goal: 'X' }, { injuries: 'x'.repeat(2001) }]) {
      await expect(call('update_user_profile', args)).rejects.toMatchObject({ statusCode: 400 });
    }
    await call('update_user_profile', { availableDays: [0, 3], weeklyTarget: 2, effortScale: 'RIR', targetWeight: null });
    expect((await db.getDocument('user_settings/u1')).weeklyTarget).toBe(2);
  });
  it('historial incluye ID y updatedAt en texto', async () => {
    const result = await call('get_weight_history');
    expect(result.content[0].text).toContain(date);
    expect(result.content[0].text).toContain(old);
  });
  it('récords coinciden con referencia, agrupan alias, incluyen drops y excluyen calentamiento', async () => {
    const workouts = [
      { id: 'w1', userId: 'u1', createdAt: old, exercises: [{ exerciseId: 'flat-db-press', name: 'Press', sets: [
        { id: 's1', weight: 200, reps: 5, setType: 'W' },
        { id: 's2', weight: 80, reps: 5, setKind: 'dropset', drops: [{ id: 'd1', weight: 90, reps: 2 }] }
      ] }] },
      { id: 'w2', userId: 'u1', createdAt: old, exercises: [{ exerciseId: 'flat-db-press', name: 'Alias', sets: [{ id: 's3', weight: 60, reps: 20 }] }] }
    ];
    const eligible = workouts.flatMap(w => w.exercises.flatMap(ex => ex.sets.flatMap(getEligiblePREntries)));
    const [record] = personalRecords(workouts);
    expect(record.maxWeight).toBe(Math.max(...eligible.map(e => e.weight)));
    expect(record.max1RM).toBe(Math.max(...eligible.map(e => calculate1RM(e.weight, e.reps))));
    for (const w of workouts) db.put(`workouts/${w.id}`, w);
    const result = await call('get_personal_records', { exercise: 'flat-db-press', muscle: 'PECHO' });
    expect(result.structured.records).toHaveLength(1);
    expect(result.structured.records[0]).toMatchObject({ maxWeight: 90, max1RM: record.max1RM });
  });
  it('pagina más de 100 entrenos y declara truncamiento por encima de 1000', async () => {
    for (let i = 0; i < 1001; i++) db.put(`workouts/w${String(i).padStart(4, '0')}`, { userId: 'u1', createdAt: old, exercises: [] });
    const result = await call('get_personal_records');
    expect(result.structured).toMatchObject({ workoutsScanned: 1000, truncated: true });
    db.docs.delete('workouts/w0000');
    expect((await call('get_personal_records')).structured).toMatchObject({ workoutsScanned: 1000, truncated: false });
  });
  it('logros reproduce umbrales y progreso con stats persistidos, sin escribir', async () => {
    db.put('users/u1/stats/achievements', { sessions_total: 10, max_session_volume: 2600, unlocked_ids: ['ton_club'] });
    const result = await call('get_achievements');
    expect(result.structured.achievements[0]).toMatchObject({ current: 10, target: 50, level: 2, unlocked: true, progressPct: 20 });
    expect(achievementProgress({ max_weight_lifted: 200 })[4]).toMatchObject({ level: 5, progressPct: 100 });
    expect(result.structured.unlockedIds).toEqual(['ton_club']);
    expect(db.writes).toHaveLength(0);
  });
  it('penalización devuelve la vista compartida, consulta días y no escribe', async () => {
    db.put('penalty_status/u1', { penaltyAmount: 5, flexibleWeekly: true });
    db.put('penalty_status/u1/days/2026-01-01', { date, status: 'MULTADO', amount: 5 });
    const result = await call('get_penalty_status', { limit: 5 });
    expect(result.structured.view).toMatchObject({ configured: true, amount: 5, totals: { finedCount: 1, finedAmount: 5 } });
    expect(db.writes).toHaveLength(0);
    await expect(call('get_penalty_status', { limit: 181 })).rejects.toMatchObject({ statusCode: 400 });
  });
  it('anotaciones de lectura y borrado', () => {
    for (const name of ['get_penalty_status', 'get_personal_records', 'get_achievements']) expect(ZENITH_MCP_TOOLS.find(t => t.name === name).annotations.readOnlyHint).toBe(true);
    for (const name of ['delete_weight_entry', 'delete_streak_protection']) expect(ZENITH_MCP_TOOLS.find(t => t.name === name).annotations.destructiveHint).toBe(true);
  });
  it('adaptador REST elimina notes mediante máscara y omisión de fields', async () => {
    const calls = [];
    const client = new FirestoreRestClient({ projectId: 'test', getAccessToken: async () => 'test', fetchFn: async (url, init) => {
      calls.push({ url, init });
      return { ok: true, json: async () => ({ name: 'projects/test/databases/(default)/documents/streak_protections/u1/entries/2026-01-01', fields: {} }) };
    } });
    await client.patchDocument(protectionPath, { reason: 'sick', notes: undefined }, ['reason', 'notes'], { updateTime: old });
    expect(calls[0].url).toContain('updateMask.fieldPaths=notes');
    expect(JSON.parse(calls[0].init.body).fields).not.toHaveProperty('notes');
  });
});
