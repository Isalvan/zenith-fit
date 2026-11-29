import { describe, it, expect, afterEach, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import process from 'node:process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { createProxy, validateEndpoint, parseSse } from '../../../zenith-mcp/proxy.cjs';
import worker from '../worker.js';
import { generateMcpTokenPair, MCP_SCOPES } from '../tokenUtils.js';
import { nativeToFirestoreValue } from '../firestoreRest.js';

const TOKEN = 'zf_sk_' + 'a'.repeat(64);
const URL_OK = 'https://zenith-mcp.example.workers.dev/mcp';

const fakeFetch = (handler) => {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    return handler(url, init);
  };
  fn.calls = calls;
  return fn;
};
const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('zenith-mcp stdio adapter (#18)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('1. No arranca sin token ni con URLs inseguras', () => {
    expect(() => createProxy({ url: URL_OK, token: '' })).toThrow(/ZENITH_MCP_TOKEN/);
    expect(() => createProxy({ url: 'http://evil.example.com/mcp', token: TOKEN })).toThrow(/HTTPS/);
    expect(() => createProxy({ url: 'not a url', token: TOKEN })).toThrow(/URL/);
    expect(validateEndpoint('http://localhost:8787')).toBe('http://localhost:8787/mcp');
    expect(validateEndpoint('https://x.workers.dev/')).toBe('https://x.workers.dev/mcp');
  });

  it('2. Reenvía el mensaje con el token como Bearer y devuelve la respuesta', async () => {
    const fetchImpl = fakeFetch(() => jsonResponse({ jsonrpc: '2.0', id: 7, result: { ok: true } }));
    const forward = createProxy({ url: URL_OK, token: TOKEN, fetchImpl });
    const res = await forward({ jsonrpc: '2.0', id: 7, method: 'tools/list' });
    expect(res).toEqual({ jsonrpc: '2.0', id: 7, result: { ok: true } });
    const { url, init } = fetchImpl.calls[0];
    expect(url).toBe(URL_OK);
    expect(init.headers.Authorization).toBe(`Bearer ${TOKEN}`);
    expect(JSON.parse(init.body)).toEqual({ jsonrpc: '2.0', id: 7, method: 'tools/list' });
  });

  it('3. Las notificaciones (202) no producen salida', async () => {
    const forward = createProxy({ url: URL_OK, token: TOKEN, fetchImpl: fakeFetch(() => new Response(null, { status: 202 })) });
    expect(await forward({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull();
  });

  it('4. Errores de red y respuestas no JSON se convierten en errores JSON-RPC sin filtrar el token', async () => {
    const down = createProxy({ url: URL_OK, token: TOKEN, fetchImpl: fakeFetch(() => { throw new Error(`boom ${TOKEN}`); }) });
    const res = await down({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    expect(res.error.code).toBe(-32603);
    expect(JSON.stringify(res)).not.toContain(TOKEN);

    const html = createProxy({ url: URL_OK, token: TOKEN, fetchImpl: fakeFetch(() => new Response('<html>502</html>', { status: 502 })) });
    expect((await html({ jsonrpc: '2.0', id: 2, method: 'x' })).error.message).toMatch(/HTTP 502/);
  });

  it('5. Los errores de autenticación del Worker se devuelven tal cual (401)', async () => {
    const body = { jsonrpc: '2.0', id: 3, error: { code: -32001, message: 'Invalid or revoked MCP token' } };
    const forward = createProxy({ url: URL_OK, token: TOKEN, fetchImpl: fakeFetch(() => jsonResponse(body, 401)) });
    expect(await forward({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_routines' } })).toEqual(body);
  });

  it('6. Interpreta respuestas text/event-stream', async () => {
    expect(parseSse('event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{}}\n\n')).toEqual([{ jsonrpc: '2.0', id: 1, result: {} }]);
    const sse = new Response('data: {"jsonrpc":"2.0","id":4,"result":{"a":1}}\n\n', { headers: { 'content-type': 'text/event-stream' } });
    const forward = createProxy({ url: URL_OK, token: TOKEN, fetchImpl: fakeFetch(() => sse) });
    expect(await forward({ jsonrpc: '2.0', id: 4, method: 'x' })).toEqual({ jsonrpc: '2.0', id: 4, result: { a: 1 } });
  });

  it('7. Extremo a extremo: adaptador -> Worker real -> autenticación -> herramienta', async () => {
    const pair = await generateMcpTokenPair({ userId: 'userA', scopes: [MCP_SCOPES.READ] });
    const docs = {
      [`mcp_tokens/${pair.tokenHash}`]: pair.tokenMeta,
      'user_settings/userA': { goal: 'Fuerza', weeklyTarget: 4 }
    };
    const toRest = (path, data) => ({
      name: `projects/zenithfit-gym/databases/(default)/documents/${path}`,
      fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, nativeToFirestoreValue(v)]))
    });
    const writes = [];
    // Firestore REST simulado: ninguna petición sale a la red.
    vi.stubGlobal('fetch', async (input, init = {}) => {
      const url = String(input);
      if (!url.startsWith('https://firestore.googleapis.com/')) throw new Error(`unexpected network call ${url}`);
      if (url.includes(':runQuery')) return jsonResponse([]);
      const path = decodeURIComponent(url.split('/documents/')[1].split('?')[0]);
      const method = init.method || 'GET';
      if (method !== 'GET' && !path.startsWith('mcp_tokens/')) writes.push({ method, path });
      if (method !== 'GET') return jsonResponse(toRest(path, {}));
      return docs[path] ? jsonResponse(toRest(path, docs[path])) : new Response('{}', { status: 404 });
    });

    const viaWorker = (url, init) => worker.fetch(new Request(url, init), { FIREBASE_AUTH_TOKEN: 'test' }, {});
    const forward = createProxy({ url: URL_OK, token: pair.rawToken, fetchImpl: viaWorker });

    const init = await forward({
      jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'stdio-test', version: '1' } }
    });
    expect(init.result.serverInfo.name).toBe('zenith-mcp');

    const list = await forward({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    expect(list.result.tools.map(t => t.name)).toContain('get_user_profile');

    const profile = await forward({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_user_profile', arguments: {} } });
    expect(JSON.stringify(profile.result)).toContain('Fuerza');

    // Un token de lectura no puede escribir, ni siquiera escondiendo la escritura en un lote JSON-RPC
    const create = { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'create_routine', arguments: { name: 'X', exercises: [{ name: 'PRESS', sets: [] }] } } };
    const single = await forward(create);
    expect(single.error.message).toMatch(/Insufficient scope/);
    const batch = await forward([{ jsonrpc: '2.0', id: 6, method: 'tools/list' }, create]);
    expect(JSON.stringify(batch)).toMatch(/Insufficient scope/);
    expect(writes).toEqual([]);

    const bad = createProxy({ url: URL_OK, token: 'zf_sk_' + 'b'.repeat(64), fetchImpl: viaWorker });
    const denied = await bad({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'get_user_profile', arguments: {} } });
    expect(denied.error.code).toBe(-32001);
  });

  it('8. El paquete local no depende de Firebase ni pide credenciales administrativas', () => {
    const pkg = JSON.parse(readFileSync(new URL('../../../zenith-mcp/package.json', import.meta.url), 'utf8'));
    expect(Object.keys(pkg.dependencies || {})).toEqual([]);
    const src = readFileSync(new URL('../../../zenith-mcp/index.js', import.meta.url), 'utf8');
    expect(src).not.toMatch(/firebase-admin|GOOGLE_APPLICATION_CREDENTIALS|serviceAccount/);
  });

  it('9. El binario sale con error claro si falta configuración', () => {
    const entry = fileURLToPath(new URL('../../../zenith-mcp/index.js', import.meta.url));
    const run = spawnSync(process.execPath, [entry], { env: { PATH: process.env.PATH }, input: '', encoding: 'utf8' });
    // El sandbox de Windows puede impedir procesos hijos; ejecutar la misma entrada aislada.
    if (run.error?.code === 'EPERM') {
      const exit = new Error('exit');
      run.stderr = '';
      run.stdout = '';
      expect(() => runInNewContext(readFileSync(entry, 'utf8'), {
        require: createRequire(entry),
        process: { env: {}, stderr: { write: text => { run.stderr += text; } },
          stdout: { write: text => { run.stdout += text; } }, exit: code => { run.status = code; throw exit; } }
      }, { filename: entry })).toThrow(exit);
    }
    expect(run.status).toBe(1);
    expect(run.stderr).toMatch(/ZENITH_MCP_TOKEN/);
    expect(run.stdout).toBe('');
  });
});
