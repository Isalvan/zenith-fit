// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, ApiError, getAllPages, readXsrfToken, apiErrorMessage, api, clearGetCache } from '../api/client';

const response = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => (body === undefined ? '' : JSON.stringify(body)),
});

afterEach(() => {
  document.cookie = 'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  vi.unstubAllGlobals();
  clearGetCache();
});

describe('cliente de la API', () => {
  it('lee y decodifica la cookie XSRF-TOKEN', () => {
    expect(readXsrfToken('a=1; XSRF-TOKEN=abc%3D%3D; b=2')).toBe('abc==');
    expect(readXsrfToken('a=1')).toBeNull();
  });

  it('pide la cookie CSRF y manda X-XSRF-TOKEN en escrituras', async () => {
    const fetchImpl = vi.fn(async (url) => {
      if (url.endsWith('/sanctum/csrf-cookie')) {
        document.cookie = 'XSRF-TOKEN=tok%2Bken';
        return response(204);
      }
      return response(201, { data: { id: 'x' } });
    });
    const body = await apiRequest('POST', '/zenith/exercises', { body: { name: 'A' }, fetchImpl });
    expect(body.data.id).toBe('x');
    expect(fetchImpl.mock.calls[0][0]).toBe('/sanctum/csrf-cookie');
    const [url, init] = fetchImpl.mock.calls[1];
    expect(url).toBe('/api/v1/zenith/exercises');
    expect(init.credentials).toBe('include');
    expect(init.headers['X-XSRF-TOKEN']).toBe('tok+ken');
    expect(init.headers.Accept).toBe('application/json');
  });

  it('no pide CSRF en lecturas y añade la consulta sin vacíos', async () => {
    const fetchImpl = vi.fn(async () => response(200, { data: [] }));
    await apiRequest('GET', '/zenith/workouts', { query: { page: 2, from: '', to: null }, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][0]).toBe('/api/v1/zenith/workouts?page=2');
  });

  it('reintenta una vez ante 419', async () => {
    document.cookie = 'XSRF-TOKEN=viejo';
    let writes = 0;
    const fetchImpl = vi.fn(async (url) => {
      if (url.endsWith('/sanctum/csrf-cookie')) {
        document.cookie = 'XSRF-TOKEN=nuevo';
        return response(204);
      }
      writes++;
      return writes === 1 ? response(419, { message: 'CSRF' }) : response(204);
    });
    await apiRequest('DELETE', '/zenith/routines/1', { fetchImpl });
    expect(writes).toBe(2);
    expect(fetchImpl.mock.calls.at(-1)[1].headers['X-XSRF-TOKEN']).toBe('nuevo');
  });

  it('convierte los errores en ApiError con código al estilo de Firestore', async () => {
    document.cookie = 'XSRF-TOKEN=t';
    const fetchImpl = vi.fn(async () => response(422, { message: 'Inválido', errors: { name: ['El nombre es obligatorio.'] } }));
    const error = await apiRequest('POST', '/zenith/exercises', { body: {}, fetchImpl }).catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(422);
    expect(error.code).toBe('invalid-argument');
    expect(apiErrorMessage(error)).toBe('El nombre es obligatorio.');
  });

  it('recorre todas las páginas', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      const page = Number(new URL(url, 'http://x').searchParams.get('page'));
      return response(200, { data: [page], meta: { last_page: 3 } });
    }));
    await expect(getAllPages('/zenith/workouts')).resolves.toEqual([1, 2, 3]);
    expect(api).toBeTruthy();
  });

  it('comparte un GET idéntico entre lectores y cada uno recibe su copia', async () => {
    const fetchMock = vi.fn(async () => response(200, { data: { unit: 'kg' } }));
    vi.stubGlobal('fetch', fetchMock);
    const [a, b] = await Promise.all([api.get('/zenith/settings'), api.get('/zenith/settings')]);
    const c = await api.get('/zenith/settings');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
    a.data.unit = 'lb';
    expect(b.data.unit).toBe('kg');
    expect(c.data.unit).toBe('kg');
  });

  it('una escritura vacía las lecturas guardadas', async () => {
    document.cookie = 'XSRF-TOKEN=t';
    const fetchMock = vi.fn(async () => response(200, { data: {} }));
    vi.stubGlobal('fetch', fetchMock);
    await api.get('/zenith/settings');
    await api.put('/zenith/settings', { weight_unit: 'lb' });
    await api.get('/zenith/settings');
    expect(fetchMock.mock.calls.filter(([, init]) => init.method === 'GET')).toHaveLength(2);
  });

  it('un GET fallido no se reutiliza', async () => {
    let calls = 0;
    vi.stubGlobal('fetch', vi.fn(async () => (++calls === 1 ? response(500, {}) : response(200, { data: 1 }))));
    await expect(api.get('/zenith/plan')).rejects.toBeInstanceOf(ApiError);
    await expect(api.get('/zenith/plan')).resolves.toEqual({ data: 1 });
  });
});
