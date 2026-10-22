// Bloqueo local de la app (huella/Face ID con WebAuthn + PIN de respaldo).
// Es una barrera de comodidad por dispositivo, no criptográfica: todo vive en localStorage.

export const LOCK_STORAGE_KEY = 'zenith_app_lock';
export const LOCK_FAILS_KEY = 'zenith_app_lock_fails';
export const DEFAULT_LOCK_AFTER_MS = 5 * 60 * 1000;
export const PIN_ITERATIONS = 100000;
export const MAX_FREE_ATTEMPTS = 5;
export const BASE_WAIT_MS = 30 * 1000;
export const PIN_PATTERN = /^\d{4,8}$/;

export const isValidPin = (pin) => typeof pin === 'string' && PIN_PATTERN.test(pin);

// --- Base64 ---------------------------------------------------------------

const toBase64 = (bytes) => {
  let bin = '';
  new Uint8Array(bytes).forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin);
};

const fromBase64 = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));

const toBase64Url = (bytes) => toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const fromBase64Url = (str) => {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  return fromBase64(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
};

// --- Almacenamiento -------------------------------------------------------

export const readLockConfig = () => {
  try {
    const raw = localStorage.getItem(LOCK_STORAGE_KEY);
    if (!raw) return null;
    const cfg = JSON.parse(raw);
    return cfg && typeof cfg === 'object' ? cfg : null;
  } catch {
    return null;
  }
};

const writeLockConfig = (cfg) => {
  localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify(cfg));
};

export const isLockEnabled = () => {
  const cfg = readLockConfig();
  return !!(cfg && cfg.enabled && cfg.pinHash && cfg.pinSalt);
};

// --- PIN ------------------------------------------------------------------

export const hashPin = async (pin, saltB64) => {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64(saltB64), iterations: PIN_ITERATIONS },
    key,
    256
  );
  return toBase64(bits);
};

export const createPinRecord = async (pin) => {
  if (!isValidPin(pin)) throw new Error('El PIN debe tener entre 4 y 8 dígitos');
  const pinSalt = toBase64(crypto.getRandomValues(new Uint8Array(16)));
  return { pinSalt, pinHash: await hashPin(pin, pinSalt) };
};

export const verifyPin = async (pin, cfg = readLockConfig()) => {
  if (!cfg || !cfg.pinHash || !cfg.pinSalt || typeof pin !== 'string') return false;
  const hash = await hashPin(pin, cfg.pinSalt);
  // Comparación sin cortocircuito
  let diff = hash.length ^ cfg.pinHash.length;
  for (let i = 0; i < hash.length; i++) diff |= hash.charCodeAt(i) ^ (cfg.pinHash.charCodeAt(i) || 0);
  return diff === 0;
};

// --- Espera progresiva ----------------------------------------------------

export const readFailState = () => {
  try {
    const s = JSON.parse(localStorage.getItem(LOCK_FAILS_KEY) || 'null');
    return { count: Number(s?.count) || 0, until: Number(s?.until) || 0 };
  } catch {
    return { count: 0, until: 0 };
  }
};

// Espera tras el fallo número `count`: nada hasta el 5.º; 30 s en el 5.º y se duplica con cada nuevo fallo
export const waitAfterFailure = (count) => (
  count < MAX_FREE_ATTEMPTS ? 0 : BASE_WAIT_MS * 2 ** (count - MAX_FREE_ATTEMPTS)
);

export const registerFailure = (now = Date.now()) => {
  const count = readFailState().count + 1;
  const state = { count, until: now + waitAfterFailure(count) };
  try { localStorage.setItem(LOCK_FAILS_KEY, JSON.stringify(state)); } catch { /* sin almacenamiento */ }
  return state;
};

export const clearFailures = () => {
  try { localStorage.removeItem(LOCK_FAILS_KEY); } catch { /* sin almacenamiento */ }
};

export const getRemainingWaitMs = (now = Date.now()) => Math.max(0, readFailState().until - now);

// --- Cuándo bloquear ------------------------------------------------------

// Al volver de segundo plano se bloquea si estuvo oculta más de lockAfterMs
export const shouldLockAfterBackground = (hiddenAt, now = Date.now(), lockAfterMs = DEFAULT_LOCK_AFTER_MS) => (
  typeof hiddenAt === 'number' && now - hiddenAt > lockAfterMs
);

// --- Activar / desactivar -------------------------------------------------

export const enableLock = async ({ pin, credentialId = null, lockAfterMs = DEFAULT_LOCK_AFTER_MS }) => {
  const record = await createPinRecord(pin);
  writeLockConfig({ enabled: true, ...record, credentialId, lockAfterMs });
  clearFailures();
};

// Desactivar exige desbloquear antes: con el PIN actual (o una biometría ya verificada)
export const disableLock = async ({ pin, biometricVerified = false } = {}) => {
  const cfg = readLockConfig();
  if (!cfg) return true;
  const ok = biometricVerified || (await verifyPin(pin, cfg));
  if (!ok) return false;
  forceDisableLock();
  return true;
};

// Solo para «He olvidado el PIN», cuando ya se cierra la sesión
export const forceDisableLock = () => {
  try {
    localStorage.removeItem(LOCK_STORAGE_KEY);
    localStorage.removeItem(LOCK_FAILS_KEY);
  } catch { /* sin almacenamiento */ }
};

// --- WebAuthn -------------------------------------------------------------

export const isBiometricAvailable = async () => {
  try {
    if (typeof window === 'undefined' || !window.PublicKeyCredential || !navigator.credentials) return false;
    return !!(await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch {
    return false;
  }
};

// Registra la biometría y devuelve solo el id de la credencial (o null si se cancela)
export const registerBiometric = async () => {
  try {
    const credential = await navigator.credentials.create({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rp: { name: 'ZenithFit', id: window.location.hostname },
        user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'zenith-local', displayName: 'ZenithFit' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
        timeout: 60000
      }
    });
    return credential ? toBase64Url(credential.rawId) : null;
  } catch {
    return null;
  }
};

export const authenticateBiometric = async (credentialId) => {
  if (!credentialId) return false;
  try {
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rpId: window.location.hostname,
        allowCredentials: [{ type: 'public-key', id: fromBase64Url(credentialId) }],
        userVerification: 'required',
        timeout: 60000
      }
    });
    return !!assertion;
  } catch {
    return false;
  }
};
