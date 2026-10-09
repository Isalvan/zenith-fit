/**
 * Servidor de autorización OAuth 2.1 para el MCP de ZenithFit.
 *
 * - Metadatos: RFC 9728 (protected resource) y RFC 8414 (authorization server).
 * - Registro dinámico de clientes públicos (RFC 7591), PKCE S256 obligatorio.
 * - El consentimiento se da en la app de ZenithFit (sesión de Google): /authorize crea una
 *   solicitud pendiente en Firestore (solo el Worker puede crearlas), la app la aprueba con el
 *   SDK y firestore.rules verifican la identidad. El ID token del usuario nunca sale de la app.
 * - Access tokens de 1 h; refresh tokens rotatorios con detección de reutilización.
 * Solo se guardan hashes SHA-256 de códigos y tokens.
 */
import { sha256Hex, MCP_SCOPES } from '../tokenUtils.js';

export const ACCESS_TOKEN_TTL_SEC = 3600;
export const REFRESH_TOKEN_TTL_DAYS = 30;
export const AUTH_CODE_TTL_SEC = 300;
export const AUTH_REQUEST_TTL_SEC = 600;
export const SUPPORTED_SCOPES = [MCP_SCOPES.READ, MCP_SCOPES.WRITE];

const DAY_MS = 24 * 60 * 60 * 1000;
const VERIFIER_PATTERN = /^[A-Za-z0-9\-._~]{43,128}$/;
const CHALLENGE_PATTERN = /^[A-Za-z0-9\-_]{43,128}$/;

const randomHex = (bytes = 32) => {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, b => b.toString(16).padStart(2, '0')).join('');
};
const randomToken = (prefix) => `${prefix}${randomHex(32)}`;

export async function pkceS256(verifier) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  let bin = '';
  for (const b of new Uint8Array(digest)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Quita caracteres de control y < > (el nombre del cliente se muestra en la pantalla de consentimiento).
const cleanText = (value, max) => Array.from(String(value ?? ''))
  .filter(ch => ch.charCodeAt(0) >= 0x20 && ch.charCodeAt(0) !== 0x7F && ch !== '<' && ch !== '>')
  .join('')
  .trim()
  .slice(0, max);

function isAllowedRedirectUri(raw) {
  if (typeof raw !== 'string' || raw.length > 512) return false;
  let url;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.hash || url.username || url.password) return false;
  const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  return url.protocol === 'https:' || (url.protocol === 'http:' && isLoopback);
}

function parseScopes(raw) {
  const list = String(raw || '').split(/\s+/).filter(Boolean);
  const scopes = list.length ? list : [MCP_SCOPES.READ];
  if (!scopes.every(s => SUPPORTED_SCOPES.includes(s))) return null;
  const set = new Set(scopes);
  set.add(MCP_SCOPES.READ); // escritura siempre implica lectura
  return SUPPORTED_SCOPES.filter(s => set.has(s));
}

function withParams(base, params) {
  const url = new URL(base);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
  }
  return url.toString();
}

const oauthError = (status, error, description) => ({ status, json: { error, error_description: description } });

export class OAuthServer {
  /**
   * @param {Object} options
   * @param {import('../firestoreRest.js').FirestoreRestClient} options.db
   * @param {string} options.issuer   origen público del Worker (https://zenith-mcp.x.workers.dev)
   * @param {string} options.appUrl   origen de la app ZenithFit donde se da el consentimiento
   * @param {() => number} [options.now]
   */
  constructor({ db, issuer, appUrl, now = () => Date.now() }) {
    this.db = db;
    this.issuer = issuer.replace(/\/$/, '');
    this.appUrl = appUrl.replace(/\/$/, '');
    this.now = now;
    this.resource = `${this.issuer}/mcp`;
  }

  protectedResourceMetadata() {
    return {
      resource: this.resource,
      authorization_servers: [this.issuer],
      scopes_supported: SUPPORTED_SCOPES,
      bearer_methods_supported: ['header'],
      resource_name: 'ZenithFit'
    };
  }

  authorizationServerMetadata() {
    return {
      issuer: this.issuer,
      authorization_endpoint: `${this.issuer}/authorize`,
      token_endpoint: `${this.issuer}/token`,
      registration_endpoint: `${this.issuer}/register`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      scopes_supported: SUPPORTED_SCOPES
    };
  }

  /* ───────────────────────── Registro dinámico (RFC 7591) ───────────────────────── */

  async registerClient(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return oauthError(400, 'invalid_client_metadata', 'Body must be a JSON object.');
    }
    const uris = body.redirect_uris;
    if (!Array.isArray(uris) || uris.length === 0 || uris.length > 5 || !uris.every(isAllowedRedirectUri)) {
      return oauthError(400, 'invalid_redirect_uri', 'redirect_uris must be 1-5 https (or loopback http) URLs without fragments.');
    }
    if (body.token_endpoint_auth_method && body.token_endpoint_auth_method !== 'none') {
      return oauthError(400, 'invalid_client_metadata', 'Only public clients (token_endpoint_auth_method=none) are supported.');
    }
    const grantTypes = body.grant_types || ['authorization_code', 'refresh_token'];
    if (!Array.isArray(grantTypes) || !grantTypes.every(g => ['authorization_code', 'refresh_token'].includes(g))) {
      return oauthError(400, 'invalid_client_metadata', 'Unsupported grant_types.');
    }
    const responseTypes = body.response_types || ['code'];
    if (!Array.isArray(responseTypes) || !responseTypes.every(r => r === 'code')) {
      return oauthError(400, 'invalid_client_metadata', 'Unsupported response_types.');
    }

    const clientId = `zfc_${randomHex(16)}`;
    const issuedAt = Math.floor(this.now() / 1000);
    const client = {
      clientId,
      clientName: cleanText(body.client_name, 100) || 'Cliente MCP',
      redirectUris: [...new Set(uris)],
      createdAt: new Date(this.now()).toISOString()
    };
    await this.db.createDocument('mcp_oauth_clients', client, clientId);

    return {
      status: 201,
      json: {
        client_id: clientId,
        client_id_issued_at: issuedAt,
        client_name: client.clientName,
        redirect_uris: client.redirectUris,
        grant_types: grantTypes,
        response_types: ['code'],
        token_endpoint_auth_method: 'none'
      }
    };
  }

  /* ───────────────────────── Autorización ───────────────────────── */

  /**
   * Valida una petición de autorización. Los errores con `redirectable: false` nunca deben
   * redirigir (redirect_uri no verificado).
   */
  async validateAuthorizeRequest(params) {
    const get = (k) => (typeof params.get === 'function' ? params.get(k) : params[k]) ?? undefined;
    const clientId = get('client_id');
    if (!clientId || !/^zfc_[0-9a-f]{32}$/.test(clientId)) {
      return { error: 'invalid_client', description: 'Unknown client_id.', redirectable: false };
    }
    const client = await this.db.getDocument(`mcp_oauth_clients/${clientId}`);
    if (!client) return { error: 'invalid_client', description: 'Unknown client_id.', redirectable: false };

    let redirectUri = get('redirect_uri');
    if (!redirectUri && client.redirectUris?.length === 1) redirectUri = client.redirectUris[0];
    if (!redirectUri || !client.redirectUris?.includes(redirectUri)) {
      return { error: 'invalid_request', description: 'redirect_uri is not registered for this client.', redirectable: false };
    }

    const state = get('state');
    const fail = (error, description) => ({ error, description, redirectable: true, redirectUri, state });
    if (state && String(state).length > 1024) return fail('invalid_request', 'state too long.');
    if (get('response_type') !== 'code') return fail('unsupported_response_type', 'Only response_type=code is supported.');
    const challenge = get('code_challenge');
    if (!challenge || !CHALLENGE_PATTERN.test(challenge) || get('code_challenge_method') !== 'S256') {
      return fail('invalid_request', 'PKCE with code_challenge_method=S256 is required.');
    }
    const scopes = parseScopes(get('scope'));
    if (!scopes) return fail('invalid_scope', `Supported scopes: ${SUPPORTED_SCOPES.join(' ')}.`);
    const resource = get('resource');
    if (resource && resource !== this.resource && resource !== this.issuer) {
      return fail('invalid_target', 'Unknown resource.');
    }

    return { ok: true, client, redirectUri, state, codeChallenge: challenge, scopes, resource: resource || null };
  }

  /**
   * GET /authorize: crea una solicitud pendiente y redirige a la pantalla de consentimiento.
   */
  async authorize(params) {
    const v = await this.validateAuthorizeRequest(params);
    if (!v.ok) {
      if (!v.redirectable) return { status: 400, text: `Solicitud de autorización no válida: ${v.description}` };
      return { status: 302, location: withParams(v.redirectUri, { error: v.error, error_description: v.description, state: v.state }) };
    }
    const requestId = `zfr_${randomHex(16)}`;
    const nowMs = this.now();
    await this.db.createDocument('mcp_oauth_requests', {
      requestId,
      issuer: this.issuer,
      clientId: v.client.clientId,
      clientName: v.client.clientName,
      redirectUri: v.redirectUri,
      state: v.state || null,
      codeChallenge: v.codeChallenge,
      scopes: v.scopes,
      resource: v.resource,
      createdAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + AUTH_REQUEST_TTL_SEC * 1000).toISOString(),
      decision: null,
      approvedBy: null,
      grantedScopes: null,
      approvedAt: null
    }, requestId);
    return { status: 302, location: withParams(`${this.appUrl}/mcp-authorize`, { request: requestId }) };
  }

  /**
   * GET /authorize/complete?request=…: tras la decisión en la app, consume la solicitud
   * (una sola vez) y redirige al cliente con el código o con access_denied.
   */
  async completeAuthorization(params) {
    const get = (k) => (typeof params.get === 'function' ? params.get(k) : params[k]) ?? undefined;
    const requestId = get('request');
    if (!requestId || !/^zfr_[0-9a-f]{32}$/.test(requestId)) {
      return { status: 400, text: 'Solicitud de autorización no válida.' };
    }
    const path = `mcp_oauth_requests/${requestId}`;
    const snap = await this.db.getDocumentWithMeta(path);
    if (!snap) return { status: 400, text: 'La solicitud no existe o ya se ha usado. Vuelve a conectar desde la aplicación.' };
    const r = snap.data;
    if (!r.decision) return { status: 400, text: 'Todavía no has aprobado ni denegado esta solicitud en ZenithFit.' };

    try {
      await this.db.deleteDocument(path, { updateTime: snap.updateTime });
    } catch {
      return { status: 400, text: 'La solicitud ya se ha usado.' };
    }

    if (new Date(r.expiresAt).getTime() <= this.now()) {
      return { status: 302, location: withParams(r.redirectUri, { error: 'access_denied', error_description: 'Authorization request expired.', state: r.state }) };
    }
    if (r.decision !== 'approve' || !r.approvedBy) {
      return { status: 302, location: withParams(r.redirectUri, { error: 'access_denied', state: r.state }) };
    }

    // El usuario puede conceder menos de lo pedido (p. ej. sin escritura), nunca más.
    const chosen = Array.isArray(r.grantedScopes) ? r.grantedScopes : [];
    const granted = r.scopes.filter(s => chosen.includes(s));
    if (!granted.includes(MCP_SCOPES.READ)) granted.unshift(MCP_SCOPES.READ);

    const code = randomToken('zf_ac_');
    const nowMs = this.now();
    await this.db.createDocument('mcp_oauth_codes', {
      clientId: r.clientId,
      userId: r.approvedBy,
      redirectUri: r.redirectUri,
      codeChallenge: r.codeChallenge,
      scopes: [...new Set(granted)],
      resource: r.resource || null,
      createdAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + AUTH_CODE_TTL_SEC * 1000).toISOString()
    }, await sha256Hex(code));

    return { status: 302, location: withParams(r.redirectUri, { code, state: r.state }) };
  }

  /* ───────────────────────── Token endpoint ───────────────────────── */

  async token(form) {
    const get = (k) => (typeof form.get === 'function' ? form.get(k) : form[k]) ?? undefined;
    const grantType = get('grant_type');
    if (grantType === 'authorization_code') return this._exchangeCode(get);
    if (grantType === 'refresh_token') return this._refresh(get);
    return oauthError(400, 'unsupported_grant_type', 'Use authorization_code or refresh_token.');
  }

  async _exchangeCode(get) {
    const code = get('code');
    const verifier = get('code_verifier');
    const clientId = get('client_id');
    if (!code || !verifier || !clientId) return oauthError(400, 'invalid_request', 'code, code_verifier and client_id are required.');
    if (!VERIFIER_PATTERN.test(verifier)) return oauthError(400, 'invalid_grant', 'Invalid code_verifier.');

    const path = `mcp_oauth_codes/${await sha256Hex(code)}`;
    const snap = await this.db.getDocumentWithMeta(path);
    if (!snap) return oauthError(400, 'invalid_grant', 'Invalid or used authorization code.');

    // Consumo atómico: si dos peticiones usan el mismo código, solo una lo borra.
    try {
      await this.db.deleteDocument(path, { updateTime: snap.updateTime });
    } catch {
      return oauthError(400, 'invalid_grant', 'Invalid or used authorization code.');
    }

    const c = snap.data;
    const redirectUri = get('redirect_uri');
    if (new Date(c.expiresAt).getTime() <= this.now()) return oauthError(400, 'invalid_grant', 'Authorization code expired.');
    if (c.clientId !== clientId) return oauthError(400, 'invalid_grant', 'Code was issued to another client.');
    if (redirectUri && redirectUri !== c.redirectUri) return oauthError(400, 'invalid_grant', 'redirect_uri mismatch.');
    if ((await pkceS256(verifier)) !== c.codeChallenge) return oauthError(400, 'invalid_grant', 'PKCE verification failed.');
    const resource = get('resource');
    if (resource && c.resource && resource !== c.resource) return oauthError(400, 'invalid_target', 'resource mismatch.');

    const client = await this.db.getDocument(`mcp_oauth_clients/${clientId}`);
    const grantId = `zfg_${randomHex(16)}`;
    const refreshToken = randomToken('zf_rt_');
    const nowMs = this.now();
    await this.db.createDocument('mcp_oauth_grants', {
      grantId,
      userId: c.userId,
      clientId,
      clientName: client?.clientName || 'Cliente MCP',
      scopes: c.scopes,
      refreshTokenHash: await sha256Hex(refreshToken),
      previousRefreshTokenHash: null,
      createdAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + REFRESH_TOKEN_TTL_DAYS * DAY_MS).toISOString(),
      revokedAt: null,
      lastUsedAt: null
    }, grantId);

    const accessToken = await this._issueAccessToken({ userId: c.userId, clientId, clientName: client?.clientName, scopes: c.scopes, grantId });
    return this._tokenResponse(accessToken, refreshToken, c.scopes);
  }

  async _refresh(get) {
    const refreshToken = get('refresh_token');
    const clientId = get('client_id');
    if (!refreshToken || !clientId) return oauthError(400, 'invalid_request', 'refresh_token and client_id are required.');
    const hash = await sha256Hex(refreshToken);

    const findBy = async (field) => (await this.db.runQuery({
      collectionId: 'mcp_oauth_grants',
      where: { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: { stringValue: hash } } },
      limit: 1
    }))[0] || null;

    let grant = await findBy('refreshTokenHash');
    if (!grant) {
      // Un refresh token ya rotado se ha vuelto a usar: posible robo → se revoca la conexión.
      const reused = await findBy('previousRefreshTokenHash');
      if (reused && !reused.revokedAt) {
        await this.db.patchDocument(`mcp_oauth_grants/${reused.id}`, { revokedAt: new Date(this.now()).toISOString() }, ['revokedAt'], { mustExist: true }).catch(() => {});
      }
      return oauthError(400, 'invalid_grant', 'Invalid refresh token.');
    }
    if (grant.clientId !== clientId) return oauthError(400, 'invalid_grant', 'Refresh token was issued to another client.');
    if (grant.revokedAt) return oauthError(400, 'invalid_grant', 'This connection was revoked.');
    if (new Date(grant.expiresAt).getTime() <= this.now()) return oauthError(400, 'invalid_grant', 'Refresh token expired.');

    let scopes = grant.scopes;
    const requested = get('scope');
    if (requested) {
      const asked = parseScopes(requested);
      if (!asked || !asked.every(s => grant.scopes.includes(s))) return oauthError(400, 'invalid_scope', 'Cannot widen scopes.');
      scopes = asked;
    }

    // Rotación atómica: si dos peticiones usan el mismo refresh token, solo una gana.
    const path = `mcp_oauth_grants/${grant.id}`;
    const snap = await this.db.getDocumentWithMeta(path);
    if (!snap || snap.data.refreshTokenHash !== hash) return oauthError(400, 'invalid_grant', 'Invalid refresh token.');
    const newRefresh = randomToken('zf_rt_');
    try {
      // Caducidad deslizante: cada renovación extiende la conexión; 30 días sin uso la caducan.
      await this.db.patchDocument(path, {
        refreshTokenHash: await sha256Hex(newRefresh),
        previousRefreshTokenHash: hash,
        lastUsedAt: new Date(this.now()).toISOString(),
        expiresAt: new Date(this.now() + REFRESH_TOKEN_TTL_DAYS * DAY_MS).toISOString()
      }, ['refreshTokenHash', 'previousRefreshTokenHash', 'lastUsedAt', 'expiresAt'], { updateTime: snap.updateTime });
    } catch {
      return oauthError(400, 'invalid_grant', 'Refresh token already used.');
    }

    const accessToken = await this._issueAccessToken({ userId: grant.userId, clientId, clientName: grant.clientName, scopes, grantId: grant.id });
    return this._tokenResponse(accessToken, newRefresh, scopes);
  }

  async _issueAccessToken({ userId, clientId, clientName, scopes, grantId }) {
    const accessToken = randomToken('zf_at_');
    const tokenHash = await sha256Hex(accessToken);
    const nowMs = this.now();
    await this.db.createDocument('mcp_tokens', {
      tokenId: `oauth_${tokenHash.slice(0, 12)}`,
      tokenHash,
      userId,
      name: clientName || 'Cliente MCP',
      scopes,
      kind: 'oauth',
      grantId,
      clientId,
      createdAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + ACCESS_TOKEN_TTL_SEC * 1000).toISOString(),
      revokedAt: null,
      lastUsedAt: null
    }, tokenHash);
    return accessToken;
  }

  _tokenResponse(accessToken, refreshToken, scopes) {
    return {
      status: 200,
      json: {
        access_token: accessToken,
        token_type: 'Bearer',
        expires_in: ACCESS_TOKEN_TTL_SEC,
        refresh_token: refreshToken,
        scope: scopes.join(' ')
      }
    };
  }
}
