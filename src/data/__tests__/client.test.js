// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, ApiError, getAllPages, readXsrfToken, apiErrorMessage, api } from '../api/client';

const response = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => (body === undefined ? '' : JSON.stringify(body)),
});

afterEach(() => {
  document.cookie = 'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  vi.unstubAllGlobals();
});

describe('cliente de la API', () => {
  it('lee y decodifica la cookie XSRF-TOKEN', () => {
    expect(readXsrfToken('a=1; XSRF-TOKEN=abc%3D%3D; b=2')).toBe('abc==');
    expect(readXsrfToken('a=1')).toBeNull();
    expect(readXsrfToken('XSRF-TOKEN=prod; AETHER-SANDBOX-XSRF=sand%3D', 'AETHER-SANDBOX-XSRF')).toBe('sand=');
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
});
