// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';

const fetchMock = vi.fn();

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

const ok = (body) => ({ ok: true, status: 200, text: async () => JSON.stringify(body) });

describe('sesión sin conexión', () => {
  it('sin red entra con la última cuenta del dispositivo', async () => {
    const session = await import('../api/session');
    fetchMock.mockResolvedValueOnce(ok({ user: { id: 'u1', email: 'a@b.c', name: 'Alvaro' } }));
    await session.refreshApiSession();
    expect(session.getApiUser().uid).toBe('u1');

    vi.resetModules();
    const fresh = await import('../api/session');
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const user = await fresh.refreshApiSession();
    expect(user.uid).toBe('u1');
    expect(fresh.isOfflineSession()).toBe(true);
    await expect(fresh.ensureZenithAccess()).resolves.toBe(true);
  });

  it('un 401 sí cierra la sesión y olvida la cuenta', async () => {
    localStorage.setItem('zenith.api.lastUser', JSON.stringify({ uid: 'u1', id: 'u1' }));
    const session = await import('../api/session');
    fetchMock.mockResolvedValueOnce({ ok: false, status: 401, text: async () => '{}' });
    await expect(session.refreshApiSession()).resolves.toBeNull();
    expect(localStorage.getItem('zenith.api.lastUser')).toBeNull();
    expect(ApiError).toBeDefined();
  });

  it('sin red y sin cuenta guardada sigue avisando del error', async () => {
    const session = await import('../api/session');
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(session.refreshApiSession()).rejects.toThrow();
    expect(session.getApiUser()).toBeNull();
  });
});
