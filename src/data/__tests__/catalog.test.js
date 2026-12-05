// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { loadCatalog, resetCatalog } from '../api/catalog';
import { refreshApiSession } from '../api/session';

afterEach(() => {
  resetCatalog();
  vi.unstubAllGlobals();
});

it('aísla la caché y descarta las peticiones del catálogo de la cuenta anterior', async () => {
  let user = { id: 'a' };
  let finishOldRequest;
  const pendingOldResponse = new Promise((resolve) => { finishOldRequest = resolve; });
  const exerciseA = { id: 'ex-a', name: 'Ejercicio de A' };
  const exerciseB = { id: 'ex-b', name: 'Ejercicio de B' };
  const exercises = vi.fn()
    .mockResolvedValueOnce(Response.json({ data: [exerciseA] }))
    .mockReturnValueOnce(pendingOldResponse)
    .mockResolvedValueOnce(Response.json({ data: [exerciseB] }));
  vi.stubGlobal('fetch', vi.fn((url) => {
    if (url.endsWith('/auth/me')) return Promise.resolve(Response.json({ user }));
    return exercises();
  }));

  await refreshApiSession();
  expect((await loadCatalog()).list).toEqual([exerciseA]);
  const oldRequest = loadCatalog({ force: true });

  user = { id: 'b' };
  await refreshApiSession();
  expect((await loadCatalog()).list).toEqual([exerciseB]);

  finishOldRequest(Response.json({ data: [exerciseA] }));
  await expect(oldRequest).rejects.toThrow('sesión anterior');
  expect((await loadCatalog()).list).toEqual([exerciseB]);
  expect(exercises).toHaveBeenCalledTimes(3);
});
