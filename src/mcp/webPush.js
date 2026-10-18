// Web Push estándar: RFC 8291, RFC 8188 y VAPID (RFC 8292).
const encoder = new TextEncoder();

export function fromBase64url(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')), c => c.charCodeAt(0));
}

export function toBase64url(value) {
  return btoa(String.fromCharCode(...new Uint8Array(value)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function concat(...arrays) {
  const result = new Uint8Array(arrays.reduce((size, a) => size + a.length, 0));
  let offset = 0;
  for (const a of arrays) { result.set(a, offset); offset += a.length; }
  return result;
}

async function hkdf(secret, salt, info, length) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

export function publicKeyJwk(publicKey) {
  const bytes = fromBase64url(publicKey);
  if (bytes.length !== 65 || bytes[0] !== 4) throw new Error('Clave pública P-256 inválida');
  return { kty: 'EC', crv: 'P-256', x: toBase64url(bytes.slice(1, 33)), y: toBase64url(bytes.slice(33)) };
}

export async function createVapidJwt(endpoint, vapid, now = Date.now()) {
  const header = toBase64url(encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = toBase64url(encoder.encode(JSON.stringify({
    aud: new URL(endpoint).origin,
    exp: Math.floor(now / 1000) + 12 * 60 * 60,
    sub: vapid.subject
  })));
  const key = await crypto.subtle.importKey('jwk', {
    ...publicKeyJwk(vapid.publicKey), d: vapid.privateKey
  }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const data = `${header}.${claims}`;
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, encoder.encode(data));
  return `${data}.${toBase64url(signature)}`;
}

// Salt y clave efímera inyectables para el vector oficial; en producción son aleatorios.
export async function encryptWebPush(subscription, payload, options = {}) {
  const plaintext = typeof payload === 'string' ? encoder.encode(payload) : payload;
  if (plaintext.length > 3993) throw new Error('Payload push demasiado grande');
  const salt = options.salt || crypto.getRandomValues(new Uint8Array(16));
  if (salt.length !== 16) throw new Error('Salt push inválido');
  const ephemeral = options.ephemeralKeyPair || await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']
  );
  const senderPublic = new Uint8Array(await crypto.subtle.exportKey('raw', ephemeral.publicKey));
  const receiverPublic = fromBase64url(subscription.keys.p256dh);
  const receiver = await crypto.subtle.importKey('raw', receiverPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: receiver }, ephemeral.privateKey, 256));
  const ikm = await hkdf(shared, fromBase64url(subscription.keys.auth),
    concat(encoder.encode('WebPush: info\0'), receiverPublic, senderPublic), 32);
  const cek = await hkdf(ikm, salt, encoder.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(ikm, salt, encoder.encode('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce }, aes, concat(plaintext, new Uint8Array([2]))
  ));
  const header = new Uint8Array(21);
  header.set(salt);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = senderPublic.length;
  return concat(header, senderPublic, ciphertext);
}

export async function sendWebPush(subscription, payloadObject, vapid, { fetchFn = fetch, now = Date.now() } = {}) {
  if (new URL(subscription.endpoint).protocol !== 'https:') throw new Error('Endpoint push inválido');
  const body = await encryptWebPush(subscription, JSON.stringify(payloadObject));
  const jwt = await createVapidJwt(subscription.endpoint, vapid, now);
  const response = await fetchFn(subscription.endpoint, {
    method: 'POST', redirect: 'error',
    headers: {
      Authorization: `vapid t=${jwt}, k=${vapid.publicKey}`,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '3600', Urgency: 'high'
    },
    body
  });
  return { ok: response.ok, status: response.status, gone: response.status === 404 || response.status === 410 };
}
