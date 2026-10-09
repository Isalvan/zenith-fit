import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createWorker } from '../worker.js';
import { pkceS256, ACCESS_TOKEN_TTL_SEC } from '../oauth/oauthServer.js';
import { createFakeFirestore } from './helpers/fakeFirestoreRest.js';

const ISSUER = 'https://zenith-mcp.example.workers.dev';
const APP = 'https://zenithfit-gym.web.app';
const PROJECT = 'zenithfit-gym';
const REDIRECT = 'https://chatgpt.com/connector_platform_oauth_redirect';
const ENV = { FIREBASE_AUTH_TOKEN: 'test', FIREBASE_PROJECT_ID: PROJECT, APP_URL: APP };

describe('OAuth 2.1 para el MCP (flujo completo a través del Worker)', () => {
  let fs;
  let worker;

  beforeEach(() => {
    fs = createFakeFirestore();
    fs.set('user_settings/uid-alice', { goal: 'Fuerza' });
    vi.stubGlobal('fetch', async (input, init) => {
      if (String(input).startsWith('https://firestore.googleapis.com/')) return fs.fetch(input, init);
      throw new Error(`unexpected network call: ${input}`);
    });
    worker = createWorker();
  });

  afterEach(() => vi.unstubAllGlobals());

  const call = (path, init = {}) => worker.fetch(new Request(`${ISSUER}${path}`, init), ENV);
  const postJson = (path, body, headers = {}) => call(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const postForm = (path, params) => call(path, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params).toString() });
  const mcp = (token, message) => call('/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(message)
  });

  async function register() {
    const res = await postJson('/register', { client_name: 'ChatGPT', redirect_uris: [REDIRECT], token_endpoint_auth_method: 'none' });
    expect(res.status).toBe(201);
    return (await res.json()).client_id;
  }

  /** Simula lo que hace la app: firestore.rules exigen que approvedBy sea el usuario autenticado. */
  const decide = (requestId, decision, grantedScopes = ['read'], uid = 'uid-alice') => {
    const path = `mcp_oauth_requests/${requestId}`;
    fs.set(path, { ...fs.get(path), decision, approvedBy: decision === 'approve' ? uid : null, grantedScopes, approvedAt: new Date().toISOString() });
  };

  async function authorizeAndApprove({ clientId, scope = 'read write', granted = ['read'], decision = 'approve' } = {}) {
    const verifier = 'v'.repeat(20) + crypto.randomUUID().replace(/-/g, '');
    const challenge = await pkceS256(verifier);
    const auth = await call(`/authorize?${new URLSearchParams({
      response_type: 'code', client_id: clientId, redirect_uri: REDIRECT, state: 'xyz', scope,
      code_challenge: challenge, code_challenge_method: 'S256', resource: `${ISSUER}/mcp`
    })}`);
    expect(auth.status).toBe(302);
    const consentUrl = new URL(auth.headers.get('Location'));
    expect(consentUrl.origin + consentUrl.pathname).toBe(`${APP}/mcp-authorize`);
    // La URL de consentimiento solo lleva el id: nada que un atacante pueda manipular
    expect([...consentUrl.searchParams.keys()]).toEqual(['request']);
    const requestId = consentUrl.searchParams.get('request');
    if (decision) decide(requestId, decision, granted);
    const complete = await call(`/authorize/complete?request=${requestId}`);
    return { complete, verifier, requestId };
  }

  async function fullLogin(opts = {}) {
    const clientId = await register();
    const { complete, verifier } = await authorizeAndApprove({ clientId, ...opts });
    expect(complete.status).toBe(302);
    const redirect = new URL(complete.headers.get('Location'));
    expect(redirect.origin + redirect.pathname).toBe(REDIRECT);
    expect(redirect.searchParams.get('state')).toBe('xyz');
    const code = redirect.searchParams.get('code');
    const tokenRes = await postForm('/token', { grant_type: 'authorization_code', code, code_verifier: verifier, client_id: clientId, redirect_uri: REDIRECT });
    expect(tokenRes.status).toBe(200);
    return { clientId, code, verifier, tokens: await tokenRes.json() };
  }

  it('1. Publica los metadatos de descubrimiento (RFC 9728 / RFC 8414)', async () => {
    const pr = await (await call('/.well-known/oauth-protected-resource')).json();
    expect(pr).toMatchObject({ resource: `${ISSUER}/mcp`, authorization_servers: [ISSUER] });
    const as = await (await call('/.well-known/oauth-authorization-server')).json();
    expect(as).toMatchObject({
      issuer: ISSUER,
      authorization_endpoint: `${ISSUER}/authorize`,
      token_endpoint: `${ISSUER}/token`,
      registration_endpoint: `${ISSUER}/register`,
      code_challenge_methods_supported: ['S256']
    });
    const unauth = await mcp(null, { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    expect(unauth.headers.get('WWW-Authenticate')).toContain(`${ISSUER}/.well-known/oauth-protected-resource`);
  });

  it('2. Flujo completo: registro → autorización → consentimiento → token → MCP', async () => {
    const { tokens } = await fullLogin({ granted: ['read'] });
    expect(tokens).toMatchObject({ token_type: 'Bearer', expires_in: ACCESS_TOKEN_TTL_SEC, scope: 'read' });
    expect(tokens.access_token).toMatch(/^zf_at_[0-9a-f]{64}$/);
    expect(tokens.refresh_token).toMatch(/^zf_rt_[0-9a-f]{64}$/);

    const init = await mcp(tokens.access_token, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'chatgpt', version: '1' } } });
    expect((await init.json()).result.serverInfo.name).toBe('zenith-mcp');
    const profile = await mcp(tokens.access_token, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'get_user_profile', arguments: {} } });
    expect(JSON.stringify(await profile.json())).toContain('Fuerza');

    // Solo se concedió lectura: escribir está prohibido
    const write = await mcp(tokens.access_token, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'create_routine', arguments: { name: 'X', exercises: [{ name: 'PRESS', sets: [] }] } } });
    expect(write.status).toBe(403);
    expect(write.headers.get('WWW-Authenticate')).toContain('insufficient_scope');

    // En la base de datos solo hay hashes
    const stored = JSON.stringify(fs.paths().map(p => fs.get(p)));
    expect(stored).not.toContain(tokens.access_token);
    expect(stored).not.toContain(tokens.refresh_token);
  });

  it('3. Con escritura concedida, puede crear rutinas', async () => {
    const { tokens } = await fullLogin({ granted: ['read', 'write'] });
    expect(tokens.scope).toBe('read write');
    const res = await mcp(tokens.access_token, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'create_routine', arguments: { name: 'Push', exercises: [{ name: 'PRESS BANCA', sets: [] }] } } });
    expect(res.status).toBe(200);
    expect(fs.paths().some(p => p.startsWith('routines/'))).toBe(true);
  });

  it('4. El código es de un solo uso y exige el verificador PKCE correcto', async () => {
    const clientId = await register();
    const { complete, verifier } = await authorizeAndApprove({ clientId });
    const code = new URL(complete.headers.get('Location')).searchParams.get('code');

    const wrong = await postForm('/token', { grant_type: 'authorization_code', code, code_verifier: 'w'.repeat(50), client_id: clientId });
    expect((await wrong.json()).error).toBe('invalid_grant');
    // El intento fallido consumió el código: ya no sirve ni con el verificador correcto
    const again = await postForm('/token', { grant_type: 'authorization_code', code, code_verifier: verifier, client_id: clientId });
    expect((await again.json()).error).toBe('invalid_grant');
  });

  it('5. Refresh rota el token; reutilizar uno viejo revoca la conexión', async () => {
    const { clientId, tokens } = await fullLogin();
    const r1 = await (await postForm('/token', { grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: clientId })).json();
    expect(r1.access_token).toBeDefined();
    expect(r1.refresh_token).not.toBe(tokens.refresh_token);
    // Caducidad deslizante: la conexión se extiende con cada renovación
    const grantPath = fs.paths().find(p => p.startsWith('mcp_oauth_grants/'));
    expect(new Date(fs.get(grantPath).expiresAt).getTime()).toBeGreaterThan(Date.now() + 29 * 24 * 3600 * 1000);

    // Reutilización del refresh token anterior → invalid_grant y conexión revocada
    const replay = await postForm('/token', { grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: clientId });
    expect((await replay.json()).error).toBe('invalid_grant');
    const afterReplay = await mcp(r1.access_token, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
    expect(afterReplay.status).toBe(401);
    const r2 = await postForm('/token', { grant_type: 'refresh_token', refresh_token: r1.refresh_token, client_id: clientId });
    expect((await r2.json()).error).toBe('invalid_grant');
  });

  it('6. Revocar la conexión desde la app invalida los tokens al momento', async () => {
    const { tokens } = await fullLogin();
    const grantPath = fs.paths().find(p => p.startsWith('mcp_oauth_grants/'));
    fs.set(grantPath, { ...fs.get(grantPath), revokedAt: new Date().toISOString() });
    const res = await mcp(tokens.access_token, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
    expect(res.status).toBe(401);
  });

  it('7. La solicitud de autorización guarda el emisor y caduca; solo se completa una vez', async () => {
    const clientId = await register();
    const { complete, requestId } = await authorizeAndApprove({ clientId });
    expect(complete.status).toBe(302);
    // Reutilizar la misma solicitud no emite otro código
    const again = await call(`/authorize/complete?request=${requestId}`);
    expect(again.status).toBe(400);
    expect(fs.paths().filter(p => p.startsWith('mcp_oauth_codes/'))).toHaveLength(1);
  });

  it('8. Sin decisión no hay código; denegar devuelve access_denied; una solicitud caducada también', async () => {
    const clientId = await register();
    const pending = await authorizeAndApprove({ clientId, decision: null });
    expect(pending.complete.status).toBe(400);

    const denied = await authorizeAndApprove({ clientId, decision: 'deny' });
    const loc = new URL(denied.complete.headers.get('Location'));
    expect(loc.searchParams.get('error')).toBe('access_denied');
    expect(loc.searchParams.get('state')).toBe('xyz');

    const expired = await authorizeAndApprove({ clientId, decision: null });
    const path = `mcp_oauth_requests/${expired.requestId}`;
    fs.set(path, { ...fs.get(path), expiresAt: new Date(Date.now() - 1000).toISOString() });
    decide(expired.requestId, 'approve');
    const res = await call(`/authorize/complete?request=${expired.requestId}`);
    expect(new URL(res.headers.get('Location')).searchParams.get('error')).toBe('access_denied');
    expect(fs.paths().some(p => p.startsWith('mcp_oauth_codes/'))).toBe(false);
  });

  it('9. No se pueden conceder más permisos de los pedidos', async () => {
    const { tokens } = await fullLogin({ scope: 'read', granted: ['read', 'write'] });
    expect(tokens.scope).toBe('read');
  });

  it('10. Validación de /authorize y /register', async () => {
    const clientId = await register();
    // redirect_uri no registrado: nunca se redirige
    const evil = await call(`/authorize?${new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: 'https://evil.example.com/cb', code_challenge: 'c'.repeat(43), code_challenge_method: 'S256' })}`);
    expect(evil.status).toBe(400);
    expect(evil.headers.get('Location')).toBeNull();
    // Sin PKCE: error redirigido al cliente legítimo
    const noPkce = await call(`/authorize?${new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: REDIRECT, state: 'z' })}`);
    expect(noPkce.status).toBe(302);
    expect(new URL(noPkce.headers.get('Location')).searchParams.get('error')).toBe('invalid_request');
    // Cliente inexistente
    expect((await call('/authorize?client_id=zfc_' + '0'.repeat(32))).status).toBe(400);
    // Scopes desconocidos
    const badScope = await call(`/authorize?${new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: REDIRECT, code_challenge: 'c'.repeat(43), code_challenge_method: 'S256', scope: 'admin' })}`);
    expect(new URL(badScope.headers.get('Location')).searchParams.get('error')).toBe('invalid_scope');
    // Registro con redirect http no local
    const reg = await postJson('/register', { redirect_uris: ['http://evil.example.com/cb'] });
    expect(reg.status).toBe(400);
    const reg2 = await postJson('/register', { redirect_uris: [REDIRECT], token_endpoint_auth_method: 'client_secret_basic' });
    expect(reg2.status).toBe(400);
  });

  it('11. Un código caducado no se puede canjear', async () => {
    const clientId = await register();
    const { complete, verifier } = await authorizeAndApprove({ clientId });
    const code = new URL(complete.headers.get('Location')).searchParams.get('code');
    const codePath = fs.paths().find(p => p.startsWith('mcp_oauth_codes/'));
    fs.set(codePath, { ...fs.get(codePath), expiresAt: new Date(Date.now() - 1000).toISOString() });
    const res = await postForm('/token', { grant_type: 'authorization_code', code, code_verifier: verifier, client_id: clientId });
    expect((await res.json()).error).toBe('invalid_grant');
  });
});
