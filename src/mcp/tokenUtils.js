/**
 * Zenith MCP Token Utilities (Web Crypto compatible)
 * Implements token hashing, verification and token creation helpers.
 */

export const MCP_SCOPES = {
  READ: 'read',
  WRITE: 'write'
};

export const DEFAULT_TOKEN_SCOPES = [MCP_SCOPES.READ];

/** Maximum lifetime of any MCP token (also enforced by firestore.rules on creation). */
export const MAX_TOKEN_LIFETIME_DAYS = 90;

/** Tools that modify data. Every other tool only needs the read scope. */
export const WRITE_TOOLS = new Set(['create_routine', 'update_routine', 'log_workout', 'update_workout', 'delete_workout',
  'create_custom_exercise', 'update_custom_exercise', 'delete_custom_exercise', 'delete_routine',
  'update_weekly_plan', 'save_weekly_template', 'apply_weekly_template', 'delete_weekly_template', 'merge_workouts',
  'log_weight', 'update_weight_entry', 'delete_weight_entry', 'update_user_profile',
  'add_streak_protection', 'update_streak_protection', 'delete_streak_protection']);

/**
 * Scope a tool requires. Unknown tools default to WRITE so a new mutating tool
 * can never be exposed to read-only tokens by accident.
 * @param {string} toolName
 * @param {Set<string>} [readTools] - names of known read-only tools
 */
export function requiredScopeForTool(toolName, readTools = null) {
  if (WRITE_TOOLS.has(toolName)) return MCP_SCOPES.WRITE;
  if (readTools && !readTools.has(toolName)) return MCP_SCOPES.WRITE;
  return MCP_SCOPES.READ;
}

/**
 * Computes SHA-256 hex digest of a token string using Web Crypto API.
 * @param {string} token
 * @returns {Promise<string>} 64-char lowercase hex hash
 */
export async function sha256Hex(text) {
  const data = new TextEncoder().encode(String(text));
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function hashMcpToken(token) {
  if (typeof token !== 'string' || !token) {
    throw new Error('Token must be a non-empty string');
  }
  const encoder = new TextEncoder();
  const data = encoder.encode(token.trim());
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Constant-time comparison between two hex strings to prevent timing attacks.
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
export function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Generates a new secure random MCP token with metadata.
 * Returns rawToken (only shown once to the user) and tokenMeta (stored in DB).
 * @param {Object} options
 * @param {string} options.userId
 * @param {string[]} [options.scopes=['read']]
 * @param {number} [options.expiresInDays=90]
 * @param {string} [options.name='ChatGPT Session']
 * @returns {Promise<{ rawToken: string, tokenMeta: Object, tokenHash: string }>}
 */
export async function generateMcpTokenPair({
  userId,
  scopes = DEFAULT_TOKEN_SCOPES,
  expiresInDays = 90,
  name = 'ChatGPT Session'
}) {
  if (!userId || typeof userId !== 'string') {
    throw new Error('userId is required');
  }

  // 32 random bytes (256 bits) for cryptographic entropy
  const randomBytes = new Uint8Array(32);
  crypto.getRandomValues(randomBytes);
  const hexPart = Array.from(randomBytes).map(b => b.toString(16).padStart(2, '0')).join('');
  const rawToken = `zf_sk_${hexPart}`;

  const tokenHash = await hashMcpToken(rawToken);
  const now = new Date();
  const lifetimeDays = Math.min(expiresInDays, MAX_TOKEN_LIFETIME_DAYS);
  const expiresAt = new Date(now.getTime() + lifetimeDays * 24 * 60 * 60 * 1000);

  const tokenMeta = {
    tokenId: `mcp_${hexPart.slice(0, 12)}`,
    tokenHash,
    userId,
    name,
    scopes: Array.from(new Set(scopes)),
    createdAt: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
    revokedAt: null,
    lastUsedAt: null
  };

  return { rawToken, tokenMeta, tokenHash };
}

/**
 * Verifies if token metadata record is currently valid and satisfies requested scope.
 * @param {Object} tokenMeta
 * @param {string} [requiredScope='read']
 * @param {Date} [now=new Date()]
 * @returns {{ valid: boolean, error?: string }}
 */
export function validateTokenMetadata(tokenMeta, requiredScope = MCP_SCOPES.READ, now = new Date()) {
  if (!tokenMeta || typeof tokenMeta !== 'object') {
    return { valid: false, error: 'Token not found' };
  }

  if (tokenMeta.revokedAt) {
    return { valid: false, error: 'Token has been revoked' };
  }

  // Every token must expire: a missing or unparsable expiry is treated as invalid.
  const expDate = tokenMeta.expiresAt ? new Date(tokenMeta.expiresAt) : null;
  if (!expDate || isNaN(expDate.getTime())) {
    return { valid: false, error: 'Token has no valid expiration' };
  }
  if (now.getTime() > expDate.getTime()) {
    return { valid: false, error: 'Token has expired' };
  }
  const maxExpiry = now.getTime() + (MAX_TOKEN_LIFETIME_DAYS + 1) * 24 * 60 * 60 * 1000;
  if (expDate.getTime() > maxExpiry) {
    return { valid: false, error: 'Token expiration exceeds the allowed lifetime' };
  }

  const scopes = Array.isArray(tokenMeta.scopes) ? tokenMeta.scopes : [];
  if (requiredScope && !scopes.includes(requiredScope)) {
    return { valid: false, error: `Insufficient scope: requires '${requiredScope}'` };
  }

  return { valid: true };
}
