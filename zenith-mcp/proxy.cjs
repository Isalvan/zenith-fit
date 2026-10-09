'use strict';

/**
 * Reenvía mensajes JSON-RPC (MCP) al Worker de ZenithFit por HTTPS.
 *
 * El adaptador local NO tiene credenciales administrativas: solo usa el token
 * personal (zf_sk_..., revocable y con scopes) que el usuario genera en Ajustes.
 * Toda la autorización ocurre en el backend.
 */

const DEFAULT_TIMEOUT_MS = 30000;

function validateEndpoint(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('ZENITH_MCP_URL no es una URL válida.');
  }
  const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(isLocal && url.protocol === 'http:')) {
    throw new Error('ZENITH_MCP_URL debe usar HTTPS (http solo se permite en localhost para desarrollo).');
  }
  if (!url.pathname.endsWith('/mcp')) {
    url.pathname = `${url.pathname.replace(/\/$/, '')}/mcp`;
  }
  return url.toString();
}

function rpcError(id, code, message) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } };
}

/** Extrae los mensajes JSON de una respuesta text/event-stream. */
function parseSse(text) {
  const out = [];
  for (const block of text.split(/\r?\n\r?\n/)) {
    const data = block
      .split(/\r?\n/)
      .filter(line => line.startsWith('data:'))
      .map(line => line.slice(5).trimStart())
      .join('\n');
    if (!data) continue;
    try {
      out.push(JSON.parse(data));
    } catch {
      // Ignorar fragmentos que no sean JSON
    }
  }
  return out;
}

/**
 * @param {{ url: string, token: string, fetchImpl?: Function, timeoutMs?: number }} options
 * @returns {(message: object) => Promise<object|object[]|null>}
 */
function createProxy({ url, token, fetchImpl = globalThis.fetch, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  if (typeof token !== 'string' || !token.trim()) {
    throw new Error('Falta ZENITH_MCP_TOKEN (genéralo en ZenithFit > Ajustes > Zenith AI Sync).');
  }
  if (typeof fetchImpl !== 'function') {
    throw new Error('Se necesita Node.js 18 o superior (fetch global).');
  }
  const endpoint = validateEndpoint(url);
  const authorization = `Bearer ${token.trim()}`;

  return async function forward(message) {
    const id = Array.isArray(message) ? null : message?.id;
    const isNotification = !Array.isArray(message) && (id === undefined || id === null);

    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

    let res;
    try {
      res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Authorization: authorization
        },
        body: JSON.stringify(message),
        signal: controller?.signal
      });
    } catch (err) {
      if (isNotification) return null;
      const reason = err?.name === 'AbortError' ? 'tiempo de espera agotado' : 'error de red';
      return rpcError(id, -32603, `No se pudo contactar con el servidor ZenithFit (${reason}).`);
    } finally {
      if (timer) clearTimeout(timer);
    }

    if (res.status === 202 || res.status === 204) return null;

    const text = await res.text();
    const contentType = res.headers?.get?.('content-type') || '';
    let payload = null;
    if (contentType.includes('text/event-stream')) {
      const messages = parseSse(text);
      payload = messages.length === 1 ? messages[0] : (messages.length ? messages : null);
    } else if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = null;
      }
    }

    if (payload) return payload;
    if (isNotification) return null;
    return rpcError(id, -32603, `Respuesta inesperada del servidor ZenithFit (HTTP ${res.status}).`);
  };
}

module.exports = { createProxy, validateEndpoint, parseSse };
