import { describe, expect, it, vi } from 'vitest';
import { createVapidJwt, encryptWebPush, fromBase64url, publicKeyJwk, sendWebPush, toBase64url } from '../webPush.js';

// RFC 8291 §5 y apéndice A: https://www.rfc-editor.org/rfc/rfc8291#appendix-A
const senderPublic = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
const senderPrivate = 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw';
const subscription = {
  endpoint: 'https://push.example.net/send/123',
  keys: {
    p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
    auth: 'BTBZMqHH6r4Tts7J_aSIgg'
  }
};
const vapid = { publicKey: senderPublic, privateKey: senderPrivate, subject: 'https://zenithfit-gym.web.app' };

describe('Web Push con WebCrypto', () => {
  it('reproduce byte a byte el cuerpo completo del vector RFC 8291, apéndice A', async () => {
    const jwk = publicKeyJwk(senderPublic);
    const algorithm = { name: 'ECDH', namedCurve: 'P-256' };
    const ephemeralKeyPair = {
      publicKey: await crypto.subtle.importKey('jwk', jwk, algorithm, true, []),
      privateKey: await crypto.subtle.importKey('jwk', { ...jwk, d: senderPrivate }, algorithm, false, ['deriveBits'])
    };
    const body = await encryptWebPush(subscription, 'When I grow up, I want to be a watermelon', {
      salt: fromBase64url('DGv6ra1nlYgDCS1FRnbzlw'), ephemeralKeyPair
    });
    const expected = fromBase64url(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml' +
      'mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT' +
      'pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN'
    );
    expect(body).toEqual(expected);
    expect(body).toHaveLength(144);
  });

  it('firma un JWT ES256 verificable con la clave pública y claims VAPID', async () => {
    const now = Date.UTC(2026, 9, 18, 10);
    const jwt = await createVapidJwt(subscription.endpoint, vapid, now);
    const [header, claims, signature] = jwt.split('.');
    const decode = value => JSON.parse(new TextDecoder().decode(fromBase64url(value)));
    expect(decode(header)).toEqual({ typ: 'JWT', alg: 'ES256' });
    expect(decode(claims)).toEqual({ aud: 'https://push.example.net', exp: now / 1000 + 43200, sub: vapid.subject });
    const publicKey = await crypto.subtle.importKey('jwk', publicKeyJwk(senderPublic), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey,
      fromBase64url(signature), new TextEncoder().encode(`${header}.${claims}`))).toBe(true);
    expect(toBase64url(fromBase64url(signature))).toBe(signature);
  });

  it.each([201, 404, 410, 503])('envía las cabeceras y clasifica la respuesta %s', async status => {
    const fetchFn = vi.fn().mockResolvedValue(new Response(null, { status }));
    expect(await sendWebPush(subscription, { title: 'Prueba' }, vapid, { fetchFn }))
      .toEqual({ ok: status === 201, status, gone: [404, 410].includes(status) });
    expect(fetchFn).toHaveBeenCalledWith(subscription.endpoint, expect.objectContaining({
      method: 'POST', body: expect.any(Uint8Array),
      headers: expect.objectContaining({ 'Content-Encoding': 'aes128gcm', TTL: '3600', Urgency: 'high', Authorization: expect.stringContaining(`, k=${senderPublic}`) })
    }));
  });
});
