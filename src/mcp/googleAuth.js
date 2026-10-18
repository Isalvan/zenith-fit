/**
 * Web Crypto Google Service Account Token Generator
 * Funciona nativamente en Cloudflare Workers y navegadores sin bibliotecas Node dependientes.
 */

function pemToBinary(pem) {
  const b64 = pem.replace(/-----[^\n]+-----/g, '').replace(/\s+/g, '');
  const raw = atob(b64);
  const buf = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) buf[i] = raw.charCodeAt(i);
  return buf.buffer;
}

function base64UrlEncode(data) {
  const str = typeof data === 'string' ? data : String.fromCharCode(...new Uint8Array(data));
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export class GoogleAuthClient {
  /**
   * @param {Object} serviceAccount - Objeto con client_email, private_key y project_id
   * @param {Function} [fetchFn=fetch]
   */
  constructor(serviceAccount, fetchFn = fetch) {
    this.serviceAccount = serviceAccount;
    // En Workers, llamar al fetch nativo como método (this.fetch) lanza "Illegal invocation".
    this.fetch = (...args) => fetchFn(...args);
    this._cachedToken = null;
    this._cachedExpiry = 0;
  }

  async getAccessToken() {
    const now = Math.floor(Date.now() / 1000);
    // Reutilizar token si a�n le quedan m�s de 5 minutos de vida
    if (this._cachedToken && this._cachedExpiry > now + 300) {
      return this._cachedToken;
    }

    const binaryDer = pemToBinary(this.serviceAccount.private_key);
    const privateKey = await crypto.subtle.importKey(
      'pkcs8',
      binaryDer,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['sign']
    );

    const header = { alg: 'RS256', typ: 'JWT' };
    const claim = {
      iss: this.serviceAccount.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      exp: now + 3600,
      iat: now
    };

    const encHeader = base64UrlEncode(JSON.stringify(header));
    const encClaim = base64UrlEncode(JSON.stringify(claim));
    const payload = new TextEncoder().encode(`${encHeader}.${encClaim}`);

    const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, payload);
    const encSig = base64UrlEncode(signature);
    const jwt = `${encHeader}.${encClaim}.${encSig}`;

    const res = await this.fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: jwt
      })
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Google OAuth2 token request failed (${res.status}): ${errText}`);
    }

    const data = await res.json();
    this._cachedToken = data.access_token;
    this._cachedExpiry = now + (data.expires_in || 3600);
    return this._cachedToken;
  }
}
