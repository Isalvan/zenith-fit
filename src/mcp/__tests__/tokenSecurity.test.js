import { describe, it, expect, beforeEach } from 'vitest';
import { ZenithMcpService } from '../zenithMcpCore.js';
import { requiredScopeForBody } from '../worker.js';
import { generateMcpTokenPair, validateTokenMetadata, requiredScopeForTool, MCP_SCOPES, MAX_TOKEN_LIFETIME_DAYS } from '../tokenUtils.js';

class TinyDb {
  constructor() { this.docs = new Map(); this.patches = []; this.failGet = false; }
  async getDocument(path) {
    if (this.failGet) throw new Error('network down');
    return this.docs.has(path) ? JSON.parse(JSON.stringify(this.docs.get(path))) : null;
  }
  async runQuery() { return []; }
  async createDocument(collection, data) {
    const id = `doc_${this.docs.size}`;
    this.docs.set(`${collection}/${id}`, { id, ...data });
    return { id, ...data };
  }
  async patchDocument(path, data) {
    this.patches.push({ path, data });
    this.docs.set(path, { ...(this.docs.get(path) || {}), ...data });
  }
}

const DAY = 24 * 60 * 60 * 1000;

describe('MCP token security (#23)', () => {
  let db;
  let service;
  let readToken;
  let readHash;
  let writeToken;

  beforeEach(async () => {
    db = new TinyDb();
    service = new ZenithMcpService({ db });
    db.docs.set('user_settings/userA', { id: 'userA', mcpKey: 'zf_sk_legacyplaintext' });

    const read = await generateMcpTokenPair({ userId: 'userA', scopes: [MCP_SCOPES.READ] });
    readToken = read.rawToken; readHash = read.tokenHash;
    db.docs.set(`mcp_tokens/${read.tokenHash}`, read.tokenMeta);

    const write = await generateMcpTokenPair({ userId: 'userA', scopes: [MCP_SCOPES.READ, MCP_SCOPES.WRITE] });
    writeToken = write.rawToken;
    db.docs.set(`mcp_tokens/${write.tokenHash}`, write.tokenMeta);
  });

  it('1. Un token de lectura no puede escribir aunque llegue directamente al servicio', async () => {
    const auth = await service.authenticateToken(readToken, MCP_SCOPES.READ);
    expect(auth.authenticated).toBe(true);
    expect(auth.scopes).toEqual(['read']);

    const before = db.docs.size;
    const attempt = service.callTool('create_routine', { name: 'X', exercises: [{ name: 'PRESS', sets: [] }] },
      { userId: auth.userId, scopes: auth.scopes });
    await expect(attempt).rejects.toMatchObject({ statusCode: 403 });
    await expect(service.callTool('update_routine', { routineId: 'r1', name: 'X', exercises: [] },
      { userId: auth.userId, scopes: auth.scopes })).rejects.toThrow(/Insufficient scope/);
    expect(db.docs.size).toBe(before);
  });

  it('2. Un token de escritura sí puede crear rutinas', async () => {
    const auth = await service.authenticateToken(writeToken, MCP_SCOPES.WRITE);
    expect(auth.authenticated).toBe(true);
    const res = await service.callTool('create_routine', { name: 'Push', exercises: [{ name: 'PRESS BANCA', sets: [] }] },
      { userId: auth.userId, scopes: auth.scopes });
    expect(res.structured.routine.userId).toBe('userA');
  });

  it('3. Las claves legacy en texto claro ya no autentican', async () => {
    const res = await service.authenticateToken('zf_sk_legacyplaintext');
    expect(res).toMatchObject({ authenticated: false, status: 401 });
  });

  it('4. Tokens sin caducidad o con caducidad excesiva son rechazados', () => {
    const now = new Date('2026-10-01T00:00:00Z');
    const base = { userId: 'u', scopes: ['read'] };
    expect(validateTokenMetadata({ ...base }, 'read', now).error).toMatch(/no valid expiration/);
    expect(validateTokenMetadata({ ...base, expiresAt: 'nope' }, 'read', now).valid).toBe(false);
    expect(validateTokenMetadata({ ...base, expiresAt: new Date(now.getTime() + 400 * DAY).toISOString() }, 'read', now).error)
      .toMatch(/lifetime/);
    expect(validateTokenMetadata({ ...base, expiresAt: new Date(now.getTime() + 30 * DAY).toISOString() }, 'read', now).valid).toBe(true);
  });

  it('5. La generación nunca supera la vida máxima', async () => {
    const pair = await generateMcpTokenPair({ userId: 'u', expiresInDays: 10000 });
    const lifetime = new Date(pair.tokenMeta.expiresAt) - new Date(pair.tokenMeta.createdAt);
    expect(lifetime).toBeLessThanOrEqual(MAX_TOKEN_LIFETIME_DAYS * DAY + 1000);
    expect(pair.tokenMeta.scopes).toEqual(['read']); // por defecto, solo lectura
  });

  it('6. Registra lastUsedAt como mucho una vez por hora y sin guardar el token', async () => {
    await service.authenticateToken(readToken);
    await service.authenticateToken(readToken);
    const touches = db.patches.filter(p => p.path === `mcp_tokens/${readHash}`);
    expect(touches).toHaveLength(1);
    expect(JSON.stringify(db.patches)).not.toContain(readToken);
  });

  it('7. Si Firestore no responde, no autentica (503) en lugar de dejar pasar', async () => {
    db.failGet = true;
    const res = await service.authenticateToken(readToken);
    expect(res).toMatchObject({ authenticated: false, status: 503 });
  });

  it('8. El token pasado como argumento nunca llega a la herramienta ni a la respuesta', async () => {
    const res = await service.callTool('get_user_profile', { token: readToken }, { userId: 'userA', scopes: ['read'] });
    expect(JSON.stringify(res)).not.toContain(readToken);
    // Tampoco se filtra un mcpKey legacy guardado en user_settings
    expect(JSON.stringify(res)).not.toContain('zf_sk_legacyplaintext');
    expect(res.structured.profile.mcpKey).toBeUndefined();
  });

  it('9. El scope de la petición considera lotes JSON-RPC y herramientas desconocidas', () => {
    const call = (name) => ({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: {} } });
    expect(requiredScopeForBody(call('get_routines'))).toBe('read');
    expect(requiredScopeForBody(call('create_routine'))).toBe('write');
    expect(requiredScopeForBody([call('get_routines'), call('update_routine')])).toBe('write');
    expect(requiredScopeForBody({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).toBe('read');
    expect(requiredScopeForBody(call('delete_everything'))).toBe('write');
    expect(requiredScopeForTool('get_routines')).toBe('read');
  });

  it('10. Una herramienta desconocida exige escritura (denegación por defecto)', async () => {
    await expect(service.callTool('delete_everything', {}, { userId: 'userA', scopes: ['read'] }))
      .rejects.toMatchObject({ statusCode: 403 });
  });
});
