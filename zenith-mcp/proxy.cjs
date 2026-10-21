'use strict';

/**
 * Reenvía mensajes JSON-RPC (MCP) al Worker de ZenithFit por HTTPS.
 *
 * El adaptador local NO tiene credenciales administrativas: solo usa el token
 * personal (zf_sk_..., revocable y con scopes) que el usuario genera en Ajustes.
 * Toda la autorización ocurre en el backend.
 */

const DEFAULT_TIMEOUT_MS = 30000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

async function readLimitedBody(res, signal, maxBytes) {
  const reader = res.body?.getReader();
  if (!reader) return '';
  const cancel = () => { reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  const decoder = new TextDecoder();
  let text = '', size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      size += value.byteLength;
      if (size > maxBytes) {
        cancel();
        throw new Error('Respuesta demasiado grande.');
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    signal.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
}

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
 * @param {{ url: string, token: string, fetchImpl?: Function, timeoutMs?: number, maxResponseBytes?: number }} options
 * @returns {(message: object) => Promise<object|object[]|null>}
 */
function createProxy({ url, token, fetchImpl = globalThis.fetch, timeoutMs = DEFAULT_TIMEOUT_MS, maxResponseBytes = MAX_RESPONSE_BYTES }) {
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

    const controller = new AbortController();
    let timer;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(Object.assign(new Error('Tiempo agotado.'), { name: 'AbortError' }));
        controller.abort();
      }, timeoutMs);
    });

    let res, text;
    try {
      res = await Promise.race([fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Authorization: authorization
        },
        body: JSON.stringify(message),
        signal: controller?.signal
      }), deadline]);
      if (res.status === 202 || res.status === 204) {
        res.body?.cancel().catch(() => {});
        return null;
      }
      text = await Promise.race([readLimitedBody(res, controller.signal, maxResponseBytes), deadline]);
    } catch (err) {
      if (isNotification) return null;
      const reason = err?.name === 'AbortError' ? 'tiempo de espera agotado' : 'error de red';
      return rpcError(id, -32603, `No se pudo contactar con el servidor ZenithFit (${reason}).`);
    } finally {
      if (timer) clearTimeout(timer);
    }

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
