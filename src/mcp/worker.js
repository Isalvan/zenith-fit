/**
 * Zenith MCP Cloudflare Worker Entry Point
 * Implements WebStandardStreamableHTTPServerTransport and JSON-RPC 2.0 handling.
 * Compatible con ChatGPT Custom Actions / MCP Connect.
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema
} from '@modelcontextprotocol/sdk/types.js';

import { GoogleAuthClient } from './googleAuth.js';
import { FirestoreRestClient } from './firestoreRest.js';
import { ZenithMcpService, ZENITH_MCP_TOOLS, READ_TOOL_NAMES } from './zenithMcpCore.js';
import { MCP_SCOPES, requiredScopeForTool } from './tokenUtils.js';
import { createRateLimiter } from './rateLimiter.js';

export function createMcpServer(service, fixedAuthContext = null) {
  const server = new Server(
    { name: "zenith-mcp", version: "2.0.0" },
    { capabilities: { tools: {} } }
  );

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

    const res = await service.callTool(name, args, authContext);
    return res;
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

export default {
  async fetch(request, env) {
    // 1. Manejo de preflight CORS para clientes Web / ChatGPT
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization, Accept, MCP-Protocol-Version, X-Session-Id'
        }
      });
    }

    const url = new URL(request.url);

    // Health check endpoint
    if (url.pathname === '/health' || url.pathname === '/') {
      return new Response(JSON.stringify({
        status: 'healthy',
        server: 'zenith-mcp',
        version: '2.0.0',
        timestamp: new Date().toISOString()
      }), {
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
      });
    }

    if (url.pathname !== '/mcp') {
      return new Response('Not Found', { status: 404 });
    }

    const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
    const ipCheck = ipLimiter.check(`ip:${clientIp}`);
    if (!ipCheck.allowed) {
      console.warn(JSON.stringify({ event: 'mcp_rate_limited', scope: 'ip' }));
      return tooManyRequests(null, ipCheck.retryAfterSec);
    }

    // 2. Resolver credenciales de servicio (Service Account de Firebase almacenada en env de Worker)
    let serviceAccount = null;
    if (env.FIREBASE_SERVICE_ACCOUNT) {
      try {
        serviceAccount = typeof env.FIREBASE_SERVICE_ACCOUNT === 'string'
          ? JSON.parse(env.FIREBASE_SERVICE_ACCOUNT)
          : env.FIREBASE_SERVICE_ACCOUNT;
      } catch {
        return new Response(JSON.stringify({ error: 'Configuración inválida de Firebase en Worker' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' }
        });
      }
    }

    const projectId = serviceAccount?.project_id || env.FIREBASE_PROJECT_ID || 'zenithfit-gym';
    let getAccessToken = null;

    if (serviceAccount) {
      const authClient = new GoogleAuthClient(serviceAccount);
      getAccessToken = () => authClient.getAccessToken();
    } else {
      getAccessToken = () => Promise.resolve(env.FIREBASE_AUTH_TOKEN || '');
    }

    const db = new FirestoreRestClient({ projectId, getAccessToken });
    const service = new ZenithMcpService({ db });

    // 3. Autenticación Bearer
    const authHeader = request.headers.get('Authorization') || '';
    const isPost = request.method === 'POST';

    let reqBody = null;
    if (isPost) {
      try {
        reqBody = await request.clone().json();
      } catch {
        // Puede no ser JSON válido aún
      }
    }

    const messages = toMessages(reqBody);
    const isCallTool = messages.some(m => m.method === 'tools/call');
    const requiredScope = requiredScopeForBody(reqBody);

    // Permitir initialize y tools/list sin autenticación para descubrimiento de conectores (ChatGPT/Claude)
    let authContext = null;
    const argToken = messages.map(m => m.params?.arguments?.token).find(t => typeof t === 'string' && t);
    const effectiveToken = authHeader || argToken;

    if (effectiveToken) {
      const authResult = await service.authenticateToken(effectiveToken, requiredScope);
      if (!authResult.authenticated) {
        // Auditoría sin credenciales: nunca se registra el token.
        console.warn(JSON.stringify({ event: 'mcp_auth_denied', status: authResult.status || 401, reason: authResult.error || 'unknown' }));
        return new Response(JSON.stringify({
          jsonrpc: '2.0',
          id: reqBody?.id ?? null,
          error: {
            code: -32001,
            message: authResult.error || 'Authentication required'
          }
        }), {
          status: authResult.status || 401,
          headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*'
          }
        });
      }
      authContext = { userId: authResult.userId, scopes: authResult.scopes || [] };
      if (isCallTool) {
        const userCheck = userLimiter.check(`user:${authResult.userId}`);
        if (!userCheck.allowed) {
          console.warn(JSON.stringify({ event: 'mcp_rate_limited', scope: 'user', userId: authResult.userId }));
          return tooManyRequests(Array.isArray(reqBody) ? null : reqBody?.id, userCheck.retryAfterSec);
        }
        const tools = messages.filter(m => m.method === 'tools/call').map(m => m.params?.name);
        console.log(JSON.stringify({ event: 'mcp_tool_call', userId: authResult.userId, tools }));
      }
    } else if (isCallTool) {
      // tools/call exige autenticación obligatoria
      return new Response(JSON.stringify({
        jsonrpc: '2.0',
        id: reqBody?.id ?? null,
        error: {
          code: -32001,
          message: 'Authentication required: Se requiere token de acceso válido (pasa tu token zf_sk_... en los argumentos o como Bearer token)'
        }
      }), {
        status: 401,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        }
      });
    }

    // 4. Instanciar Servidor MCP y procesar petición
    const server = createMcpServer(service, authContext);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined, // stateless para Workers Free
      enableJsonResponse: true
    });

    await server.connect(transport);

    // Ajustar encabezados para permitir JSON responses estándar si el cliente omite text/event-stream
    let modifiedRequest = request;
    const acceptHeader = request.headers.get('accept') || '';
    if (!acceptHeader.includes('text/event-stream') || !acceptHeader.includes('application/json')) {
      const newHeaders = new Headers(request.headers);
      newHeaders.set('accept', 'application/json, text/event-stream');
      modifiedRequest = new Request(request, { headers: newHeaders });
    }

    const response = await transport.handleRequest(modifiedRequest, {
      parsedBody: reqBody,
      authInfo: authContext ? { clientId: authContext.userId, extra: authContext } : undefined
    });

    // Inyectar CORS a la respuesta
    const resHeaders = new Headers(response.headers);
    resHeaders.set('Access-Control-Allow-Origin', '*');
    resHeaders.set('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: resHeaders
    });
  }
};
