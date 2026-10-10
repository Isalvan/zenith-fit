import { describe, it, expect, beforeEach } from 'vitest';
import { ZenithMcpService } from '../zenithMcpCore.js';
import { FirestoreRestClient } from '../firestoreRest.js';

const FULL = { scopes: ['read', 'write'] };
const typed = (code) => Object.assign(new Error(code), { code });

/** Firestore en memoria con versiones (updateTime) y precondiciones como la API REST. */
class VersionedDb {
  constructor() {
    this.docs = new Map();
    this.version = 0;
    this.afterRead = null;
    this.autoId = 0;
  }
  put(path, data) { this.docs.set(path, { data: { ...data, id: path.split('/').pop() }, updateTime: `v${++this.version}` }); }
  async getDocument(path) { return this.docs.get(path)?.data ?? null; }
  async getDocumentWithMeta(path) {
    const d = this.docs.get(path);
    const snap = d ? { data: { ...d.data }, updateTime: d.updateTime } : null;
    if (this.afterRead) { const fn = this.afterRead; this.afterRead = null; fn(); }
    return snap;
  }
  async runQuery() { return []; }
  async createDocument(collection, data, id = null) {
    const docId = id || `auto${++this.autoId}`;
    const path = `${collection}/${docId}`;
    if (this.docs.has(path)) throw typed('ALREADY_EXISTS');
    this.put(path, data);
    return { ...this.docs.get(path).data };
  }
  async patchDocument(path, data, mask, pre = {}) {
    const d = this.docs.get(path);
    if (pre.updateTime && (!d || d.updateTime !== pre.updateTime)) throw typed(d ? 'PRECONDITION_FAILED' : 'NOT_FOUND');
    if (pre.mustExist && !d) throw typed('NOT_FOUND');
    this.put(path, { ...(d?.data || {}), ...data });
  }
}

const routineArgs = (extra = {}) => ({ name: 'Push', exercises: [{ name: 'PRESS BANCA', sets: [{ reps: 8 }] }], ...extra });

describe('create_routine idempotente y update_routine concurrente (#59)', () => {
  let db;
  let service;

  beforeEach(() => {
    db = new VersionedDb();
    service = new ZenithMcpService({ db });
    db.put('routines/r1', { userId: 'userA', name: 'Original', exercises: [], updatedAt: '2026-10-01T10:00:00.000Z', createdAt: '2026-09-01T10:00:00.000Z' });
  });

  const routinesCount = () => [...db.docs.keys()].filter(k => k.startsWith('routines/')).length;

  it('1. Reintentar con el mismo requestId no duplica la rutina', async () => {
    const first = await service.callTool('create_routine', routineArgs({ requestId: 'req-12345678' }), { userId: 'userA', ...FULL });
    const again = await service.callTool('create_routine', routineArgs({ requestId: 'req-12345678' }), { userId: 'userA', ...FULL });
    expect(again.structured.routine.id).toBe(first.structured.routine.id);
    expect(again.structured.idempotentReplay).toBe(true);
    expect(routinesCount()).toBe(2); // r1 + la nueva
  });

  it('2. El mismo requestId de otro usuario crea su propia rutina; sin requestId no hay deduplicación', async () => {
    const a = await service.callTool('create_routine', routineArgs({ requestId: 'shared-req-01' }), { userId: 'userA', ...FULL });
    const b = await service.callTool('create_routine', routineArgs({ requestId: 'shared-req-01' }), { userId: 'userB', ...FULL });
    expect(a.structured.routine.id).not.toBe(b.structured.routine.id);
    expect(b.structured.routine.userId).toBe('userB');
    await service.callTool('create_routine', routineArgs(), { userId: 'userA', ...FULL });
    await service.callTool('create_routine', routineArgs(), { userId: 'userA', ...FULL });
    expect(routinesCount()).toBe(5);
  });

  it('3. requestId inválido se rechaza antes de escribir', async () => {
    await expect(service.callTool('create_routine', routineArgs({ requestId: 'x' }), { userId: 'userA', ...FULL }))
      .rejects.toMatchObject({ statusCode: 400 });
    await expect(service.callTool('create_routine', routineArgs({ requestId: '../../bad-id' }), { userId: 'userA', ...FULL }))
      .rejects.toMatchObject({ statusCode: 400 });
    expect(routinesCount()).toBe(1);
  });

  it('4. expectedUpdatedAt desactualizado → 409 y la rutina no cambia', async () => {
    await expect(service.callTool('update_routine', routineArgs({ routineId: 'r1', expectedUpdatedAt: '2026-09-30T00:00:00.000Z' }), { userId: 'userA', ...FULL }))
      .rejects.toMatchObject({ statusCode: 409 });
    expect(db.docs.get('routines/r1').data.name).toBe('Original');

    const ok = await service.callTool('update_routine', routineArgs({ routineId: 'r1', expectedUpdatedAt: '2026-10-01T10:00:00Z' }), { userId: 'userA', ...FULL });
    expect(ok.structured.routine.name).toBe('Push');
  });

  it('5. Un cambio concurrente entre lectura y escritura se detecta (409) sin pisarlo', async () => {
    db.afterRead = () => db.put('routines/r1', { ...db.docs.get('routines/r1').data, name: 'Editada en la app' });
    await expect(service.callTool('update_routine', routineArgs({ routineId: 'r1' }), { userId: 'userA', ...FULL }))
      .rejects.toMatchObject({ statusCode: 409 });
    expect(db.docs.get('routines/r1').data.name).toBe('Editada en la app');
  });

  it('6. Si la rutina se borra entre lectura y escritura, no se crea un documento fantasma', async () => {
    db.afterRead = () => db.docs.delete('routines/r1');
    await expect(service.callTool('update_routine', routineArgs({ routineId: 'r1' }), { userId: 'userA', ...FULL }))
      .rejects.toMatchObject({ statusCode: 404 });
    expect(db.docs.has('routines/r1')).toBe(false);
  });

  it('7. routineId con separadores de ruta se rechaza (no se puede salir de routines/)', async () => {
    db.put('mcp_tokens/abc', { userId: 'userA' });
    for (const bad of ['../mcp_tokens/abc', 'r1/../../x', 'a b', '']) {
      await expect(service.callTool('update_routine', routineArgs({ routineId: bad }), { userId: 'userA', ...FULL })).rejects.toThrow();
    }
    expect(db.docs.get('mcp_tokens/abc').data.name).toBeUndefined();
  });
});

describe('FirestoreRestClient preconditions', () => {
  const makeClient = (responder) => {
    const calls = [];
    const client = new FirestoreRestClient({
      projectId: 'p',
      getAccessToken: 't',
      fetchFn: async (url, init) => { calls.push({ url, init }); return responder(url, init); }
    });
    return { client, calls };
  };
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

  it('añade currentDocument.updateTime / exists a la URL del PATCH', async () => {
    const { client, calls } = makeClient(() => json({ name: 'projects/p/databases/(default)/documents/routines/r1', fields: {} }));
    await client.patchDocument('routines/r1', { name: 'x' }, ['name'], { updateTime: '2026-10-01T10:00:00.123456Z' });
    expect(calls[0].url).toContain('currentDocument.updateTime=2026-10-01T10%3A00%3A00.123456Z');
    await client.patchDocument('routines/r1', { name: 'x' }, ['name'], { mustExist: true });
    expect(calls[1].url).toContain('currentDocument.exists=true');
  });

  it('traduce los errores REST a códigos tipados', async () => {
    const pre = makeClient(() => json({ error: { code: 400, status: 'FAILED_PRECONDITION' } }, 400)).client;
    await expect(pre.patchDocument('routines/r1', { a: 1 }, ['a'], { updateTime: 'x' })).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
    const missing = makeClient(() => json({ error: { code: 404, status: 'NOT_FOUND' } }, 404)).client;
    await expect(missing.patchDocument('routines/r1', { a: 1 }, ['a'], { mustExist: true })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const dup = makeClient(() => json({ error: { code: 409, status: 'ALREADY_EXISTS' } }, 409)).client;
    await expect(dup.createDocument('routines', { a: 1 }, 'mcp_x')).rejects.toMatchObject({ code: 'ALREADY_EXISTS' });
  });

  it('getDocumentWithMeta devuelve updateTime', async () => {
    const { client } = makeClient(() => json({ name: 'projects/p/databases/(default)/documents/routines/r1', updateTime: '2026-10-01T10:00:00Z', fields: { name: { stringValue: 'A' } } }));
    expect(await client.getDocumentWithMeta('routines/r1')).toEqual({ data: { id: 'r1', name: 'A' }, updateTime: '2026-10-01T10:00:00Z' });
  });
});
