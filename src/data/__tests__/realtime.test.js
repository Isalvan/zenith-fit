// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { authorizeChannel } from '../api/realtime';

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const fakeFetch = (authResponses) => {
  const calls = [];
  const impl = vi.fn((url, init) => {
    if (String(url).endsWith('/sanctum/csrf-cookie')) return Promise.resolve(new Response(null, { status: 204 }));
    calls.push(init);
    return Promise.resolve(authResponses[Math.min(calls.length, authResponses.length) - 1]());
  });
  return { impl, calls };
};

describe('authorizeChannel (Reverb)', () => {
  it('autoriza con las cookies de la sesión y el token CSRF', async () => {
    document.cookie = 'XSRF-TOKEN=abc%3D%3D; path=/';
    const { impl, calls } = fakeFetch([() => json(200, { auth: 'key:firma' })]);
    const callback = vi.fn();
    await authorizeChannel({ socketId: '1.2', channelName: 'private-users.7' }, callback, { fetchImpl: impl });
    expect(calls[0].credentials).toBe('include');
    expect(calls[0].headers['X-XSRF-TOKEN']).toBe('abc==');
    expect(JSON.parse(calls[0].body)).toEqual({ socket_id: '1.2', channel_name: 'private-users.7' });
    expect(callback).toHaveBeenCalledWith(null, { auth: 'key:firma' });
  });

  it('renueva la cookie CSRF y reintenta una vez ante un 419', async () => {
    const { impl, calls } = fakeFetch([() => json(419, {}), () => json(200, { auth: 'key:nueva' })]);
    const callback = vi.fn();
    await authorizeChannel({ socketId: '1.2', channelName: 'private-users.7' }, callback, { fetchImpl: impl });
    expect(calls).toHaveLength(2);
    expect(callback).toHaveBeenCalledWith(null, { auth: 'key:nueva' });
  });

  it('devuelve el error a Pusher si la API lo rechaza', async () => {
    const { impl, calls } = fakeFetch([() => json(403, {})]);
    const callback = vi.fn();
    await authorizeChannel({ socketId: '1.2', channelName: 'private-users.7' }, callback, { fetchImpl: impl });
    expect(callback).toHaveBeenCalledWith(expect.any(Error), null);
    expect(calls).toHaveLength(1);
  });
});
