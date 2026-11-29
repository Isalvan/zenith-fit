/**
 * Zenith MCP Cloudflare Worker Entry Point
 * Implements WebStandardStreamableHTTPServerTransport and JSON-RPC 2.0 handling.
 * Compatible con ChatGPT Custom Actions / MCP Connect.
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import {
  CallToolRequestSchema,
  ListPromptsRequestSchema,
  GetPromptRequestSchema,
  ListToolsRequestSchema
} from '@modelcontextprotocol/sdk/types.js';

import { resolveDb } from './resolveDb.js';
import { MCP_PROMPTS, getMcpPrompt } from './prompts.js';
export { RestAlarm } from './restAlarm.js';
import { ZenithMcpService, ZENITH_MCP_TOOLS, READ_TOOL_NAMES } from './zenithMcpCore.js';
import { MCP_SCOPES, requiredScopeForTool } from './tokenUtils.js';
import { createRateLimiter } from './rateLimiter.js';
import { OAuthServer, SUPPORTED_SCOPES } from './oauth/oauthServer.js';
import { runPushReminders, sendToDevices, TEST_PAYLOAD } from './pushReminders.js';

export function createMcpServer(service, fixedAuthContext = null) {
  const server = new Server(
    { name: "zenith-mcp", version: "2.0.0" },
    { capabilities: { tools: {}, prompts: {} } }
  );

  server.setRequestHandler(ListPromptsRequestSchema, async () => ({ prompts: MCP_PROMPTS }));
  server.setRequestHandler(GetPromptRequestSchema, async request => getMcpPrompt(request.params.name));

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
      tools: ZENITH_MCP_TOOLS
    };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
    const { name, arguments: args } = request.params;
    const authContext = fixedAuthContext || extra?.authContext || extra?.authInfo?.extra;
    if (!authContext || !authContext.userId) {
      throw new Error("No autenticado: Se requiere token de acceso válido");
    }

    // El protocolo MCP solo transmite los datos estructurados en `structuredContent`.
    const { structured, ...res } = await service.callTool(name, args, authContext);
    return structured ? { ...res, structuredContent: structured } : res;
  });

  return server;
}

// Límites por isolate (#21): por IP antes de autenticar y por usuario en llamadas a herramientas.
export const RATE_LIMITS = { perIpPerMinute: 120, perUserToolCallsPerMinute: 60 };
const ipLimiter = createRateLimiter({ limit: RATE_LIMITS.perIpPerMinute, windowMs: 60_000 });
const userLimiter = createRateLimiter({ limit: RATE_LIMITS.perUserToolCallsPerMinute, windowMs: 60_000 });

function tooManyRequests(id, retryAfterSec) {
  return new Response(JSON.stringify({
    jsonrpc: '2.0',
    id: id ?? null,
    error: { code: -32029, message: 'Too many requests. Try again later.' }
  }), {
    status: 429,
    headers: {
      'Content-Type': 'application/json',
      'Retry-After': String(retryAfterSec),
      'Access-Control-Allow-Origin': '*'
    }
  });
}

/**
 * Mensajes JSON-RPC de una petición (admite lotes).
 */
function toMessages(body) {
  if (Array.isArray(body)) return body.filter(m => m && typeof m === 'object');
  return body && typeof body === 'object' ? [body] : [];
}

/**
 * Scope mínimo que necesita una petición: WRITE si cualquier mensaje del lote
 * llama a una herramienta que no es de solo lectura.
 */
export function requiredScopeForBody(body) {
  const needsWrite = toMessages(body).some(m =>
    m.method === 'tools/call' &&
    requiredScopeForTool(m.params?.name, READ_TOOL_NAMES) === MCP_SCOPES.WRITE
  );
  return needsWrite ? MCP_SCOPES.WRITE : MCP_SCOPES.READ;
}

const DEFAULT_APP_URL = 'https://zenithfit-gym.web.app';
const MCP_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Accept, MCP-Protocol-Version, Mcp-Session-Id',
  'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id'
};

const jsonResponse = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers }
});

export async function verifyFirebaseIdToken(idToken, env, fetchFn = fetch) {
  const lookup = await fetchFn(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(env.FIREBASE_WEB_API_KEY)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken })
  });
  if (!lookup.ok) return null;
  const uid = (await lookup.json()).users?.[0]?.localId;
  return typeof uid === 'string' && uid && !uid.includes('/') ? uid : null;
}

/**
 * Crea el Worker. `deps.now` permite controlar el reloj en los tests.
 * @param {{ now?: () => number }} [deps]
 */
export function createWorker(deps = {}) {
  const now = deps.now || (() => Date.now());
  const getDb = env => deps.db || resolveDb(env).db;
  const pushOptions = () => ({ now: now(), fetchFn: deps.fetchFn || fetch, sendPush: deps.sendPush });

  return {
    async scheduled(_controller, env = {}, ctx = {}) {
      const task = Promise.resolve().then(() => runPushReminders(getDb(env), env, pushOptions()));
      ctx.waitUntil?.(task);
      return task;
    },
    async fetch(request, env = {}) {
      const url = new URL(request.url);
      const issuer = (env.PUBLIC_ORIGIN || url.origin).replace(/\/$/, '');
      const appUrl = (env.APP_URL || DEFAULT_APP_URL).replace(/\/$/, '');
      const path = url.pathname.replace(/\/+$/, '') || '/';

      const pushCors = {
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin'
      };
      if (['https://zenithfit-gym.web.app', 'http://localhost:5199'].includes(request.headers.get('Origin'))) {
        pushCors['Access-Control-Allow-Origin'] = request.headers.get('Origin');
      }

      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: path.startsWith('/push/') ? pushCors : MCP_CORS });
      }

      if (path === '/' || path === '/health') {
        return jsonResponse({ status: 'healthy', server: 'zenith-mcp', version: '2.1.0', timestamp: new Date().toISOString() }, 200, { 'Access-Control-Allow-Origin': '*' });
      }

      const known = ['/mcp', '/register', '/authorize', '/authorize/complete', '/token', '/push/test', '/push/rest', '/push/rest/cancel',
        '/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp',
        '/.well-known/oauth-authorization-server'];
      if (!known.includes(path)) return new Response('Not Found', { status: 404 });

      const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
      const ipCheck = ipLimiter.check(`ip:${clientIp}`);
      if (!ipCheck.allowed) {
        console.warn(JSON.stringify({ event: 'mcp_rate_limited', scope: 'ip' }));
        const response = tooManyRequests(null, ipCheck.retryAfterSec);
        if (!path.startsWith('/push/')) return response;
        return new Response(response.body, { status: 429, headers: { ...pushCors, 'Content-Type': 'application/json', 'Retry-After': String(ipCheck.retryAfterSec) } });
      }

      if (path.startsWith('/push/')) {
        const reply = (body, status = 200) => jsonResponse(body, status, pushCors);
        if (request.method !== 'POST') return reply({ error: 'invalid_request' }, 405);
        const body = await request.json().catch(() => null);
        if (typeof body?.idToken !== 'string' || !body.idToken) return reply({ error: 'invalid_request' }, 400);
        try {
          const uid = await verifyFirebaseIdToken(body.idToken, env, deps.fetchFn || fetch);
          if (!uid) return reply({ error: 'unauthorized' }, 401);
          if (path !== '/push/test') {
            const cancel = path === '/push/rest/cancel';
            const time = now();
            if (!cancel && (typeof body.fireAt !== 'number' || !Number.isFinite(body.fireAt)
              || body.fireAt < time + 5000 || body.fireAt > time + 15 * 60_000
              || (body.exerciseName !== undefined && typeof body.exerciseName !== 'string')
              || (body.targetSeconds !== undefined && (typeof body.targetSeconds !== 'number'
                || !Number.isFinite(body.targetSeconds) || body.targetSeconds < 0 || body.targetSeconds > 900)))) {
              return reply({ error: 'invalid_request' }, 400);
            }
            const stub = env.REST_ALARM.get(env.REST_ALARM.idFromName(uid));
            const data = cancel ? {} : { uid, fireAt: body.fireAt,
              exerciseName: body.exerciseName?.trim().slice(0, 120) || '', targetSeconds: body.targetSeconds ?? 0 };
            const response = await stub.fetch(new Request(`https://rest.internal/${cancel ? 'cancel' : 'schedule'}`, {
              method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' }
            }));
            if (!response.ok) throw new Error('rest_alarm_failed');
            return reply(cancel ? { cancelled: true } : { scheduled: true, fireAt: body.fireAt });
          }
          const result = await sendToDevices(getDb(env), uid, TEST_PAYLOAD, env, pushOptions());
          console.log(JSON.stringify({ event: 'push_test', userId: uid, ...result }));
          return reply(result);
        } catch {
          console.error(JSON.stringify({ event: 'push_request', error: 'request_failed' }));
          return reply({ error: 'server_error' }, 500);
        }
      }

      let db;
      try {
        ({ db } = resolveDb(env));
      } catch {
        return jsonResponse({ error: 'server_error', error_description: 'Configuración inválida de Firebase en Worker' }, 500);
      }
      const oauth = new OAuthServer({ db, issuer, appUrl, now });
      const resourceMetadataUrl = `${issuer}/.well-known/oauth-protected-resource`;

      // ───── Metadatos OAuth (públicos) ─────
      if (path.startsWith('/.well-known/oauth-protected-resource')) {
        return jsonResponse(oauth.protectedResourceMetadata(), 200, { 'Access-Control-Allow-Origin': '*' });
      }
      if (path === '/.well-known/oauth-authorization-server') {
        return jsonResponse(oauth.authorizationServerMetadata(), 200, { 'Access-Control-Allow-Origin': '*' });
      }

      try {
        // ───── Registro dinámico de clientes ─────
        if (path === '/register') {
          if (request.method !== 'POST') return jsonResponse({ error: 'invalid_request' }, 405);
          const body = await request.json().catch(() => null);
          const res = await oauth.registerClient(body);
          return jsonResponse(res.json, res.status, { 'Access-Control-Allow-Origin': '*' });
        }

        // ───── Autorización: solicitud pendiente + consentimiento en la app ─────
        if (path === '/authorize' || path === '/authorize/complete') {
          const res = path === '/authorize'
            ? await oauth.authorize(url.searchParams)
            : await oauth.completeAuthorization(url.searchParams);
          if (res.location) return new Response(null, { status: 302, headers: { Location: res.location, 'Cache-Control': 'no-store' } });
          return new Response(res.text, { status: res.status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
        }

        // ───── Token endpoint ─────
        if (path === '/token') {
          if (request.method !== 'POST') return jsonResponse({ error: 'invalid_request' }, 405);
          const type = request.headers.get('Content-Type') || '';
          const form = type.includes('application/json')
            ? await request.json().catch(() => ({}))
            : new URLSearchParams(await request.text());
          const res = await oauth.token(form);
          return jsonResponse(res.json, res.status, { 'Access-Control-Allow-Origin': '*', Pragma: 'no-cache' });
        }
      } catch (err) {
        console.error(JSON.stringify({ event: 'oauth_error', path, message: err?.message }));
        return jsonResponse({ error: 'server_error', error_description: 'Unexpected error.' }, 500);
      }

      // ───── MCP (Streamable HTTP): siempre autenticado ─────
      const service = new ZenithMcpService({ db });
      let reqBody = null;
      if (request.method === 'POST') {
        reqBody = await request.clone().json().catch(() => null);
      }
      const messages = toMessages(reqBody);
      const isCallTool = messages.some(m => m.method === 'tools/call');
      const requiredScope = requiredScopeForBody(reqBody);

      const unauthorized = (status, message, extra = '') => new Response(JSON.stringify({
        jsonrpc: '2.0',
        id: Array.isArray(reqBody) ? null : reqBody?.id ?? null,
        error: { code: -32001, message }
      }), {
        status,
        headers: {
          ...MCP_CORS,
          'Content-Type': 'application/json',
          // Descubrimiento OAuth (RFC 9728): el cliente encuentra aquí cómo autenticarse.
          'WWW-Authenticate': `Bearer resource_metadata="${resourceMetadataUrl}"${extra}`
        }
      });

      const authHeader = request.headers.get('Authorization') || '';
      if (!/^Bearer\s+\S+/i.test(authHeader)) {
        return unauthorized(401, 'Authentication required.');
      }

      const authResult = await service.authenticateToken(authHeader, requiredScope);
      if (!authResult.authenticated) {
        // Auditoría sin credenciales: nunca se registra el token.
        console.warn(JSON.stringify({ event: 'mcp_auth_denied', status: authResult.status || 401, reason: authResult.error || 'unknown' }));
        const status = authResult.status || 401;
        const extra = status === 403
          ? `, error="insufficient_scope", scope="${SUPPORTED_SCOPES.join(' ')}"`
          : status === 401 ? ', error="invalid_token"' : '';
        return unauthorized(status, authResult.error || 'Authentication required.', extra);
      }

      const authContext = { userId: authResult.userId, scopes: authResult.scopes || [] };
      if (isCallTool) {
        const userCheck = userLimiter.check(`user:${authResult.userId}`);
        if (!userCheck.allowed) {
          console.warn(JSON.stringify({ event: 'mcp_rate_limited', scope: 'user', userId: authResult.userId }));
          return tooManyRequests(Array.isArray(reqBody) ? null : reqBody?.id, userCheck.retryAfterSec);
        }
        const tools = messages.filter(m => m.method === 'tools/call').map(m => m.params?.name);
        console.log(JSON.stringify({ event: 'mcp_tool_call', userId: authResult.userId, tools }));
      }

      const server = createMcpServer(service, authContext);
      const transport = new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: undefined, // stateless para Workers Free
        enableJsonResponse: true
      });
      await server.connect(transport);

      // Admitir clientes que no envían ambos tipos en Accept
      let modifiedRequest = request;
      const acceptHeader = request.headers.get('accept') || '';
      if (!acceptHeader.includes('text/event-stream') || !acceptHeader.includes('application/json')) {
        const newHeaders = new Headers(request.headers);
        newHeaders.set('accept', 'application/json, text/event-stream');
        modifiedRequest = new Request(request, { headers: newHeaders });
      }

      const response = await transport.handleRequest(modifiedRequest, {
        parsedBody: reqBody,
        authInfo: { clientId: authContext.userId, extra: authContext }
      });

      const resHeaders = new Headers(response.headers);
      for (const [k, v] of Object.entries(MCP_CORS)) resHeaders.set(k, v);
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers: resHeaders });
    }
  };
}

export default createWorker();
