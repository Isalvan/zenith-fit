// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cardioWorkoutToApi } from '../../data/api/mappers';
import { refreshApiSession } from '../../data/api/session';
import { resetDataSourceCache, setDataSource } from '../../data/source';
import { PENDING_PREFIX, recoverPendingWorkouts } from '../../utils/workoutPersistence';
import CardioLogger from '../CardioLogger';

const toast = vi.hoisted(() => vi.fn());
vi.mock('../../firebase', () => ({ db: {}, auth: {} }));
vi.mock('../ui/Toast', () => ({ useToast: () => toast }));

const userId = 'cardio-user';
const workoutPath = '/zenith/workouts/c1';
const newCardioPath = '/zenith/workouts/cardio';
const editCardioPath = workoutPath + '/cardio';
const editData = {
  id: 'c1',
  version: 7,
  date: new Date('2026-10-14T08:00:00Z'),
  cardioStats: { type: 'Remo', duration: 25 },
};

async function connect(handleWorkoutRequest) {
  vi.stubGlobal('fetch', vi.fn(async (url, init) => {
    const path = new URL(url, 'http://localhost').pathname.replace(/^\/api\/v1/, '');
    if (path === '/auth/me') return Response.json({ user: { id: userId } });
    if (path === '/sanctum/csrf-cookie') return new Response(null, { status: 204 });
    return handleWorkoutRequest(path, init);
  }));
  await refreshApiSession();
}

const durationInput = () => screen.getByPlaceholderText('ej. 30');
const fillDuration = (value) => fireEvent.change(durationInput(), { target: { value } });
const save = () => fireEvent.click(screen.getByRole('button', { name: /Guardar sesión/ }));

beforeEach(() => {
  localStorage.clear();
  setDataSource('api');
  toast.mockClear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  resetDataSourceCache();
  vi.unstubAllGlobals();
});

it('envía la versión inicial del cardio y pide recargar si el servidor responde 409', async () => {
  const updates = vi.fn((body) => body.version === 8
    ? Response.json({ data: { id: 'c1', version: 9 } })
    : Response.json({ message: 'Conflict', data: { current_version: 8 } }, { status: 409 }));
  await connect((path, init) => {
    if (path === editCardioPath && init.method === 'PUT') return updates(JSON.parse(init.body));
    if (path === '/zenith/exercises') return Response.json({ data: [] });
    if (path === workoutPath) {
      return Response.json({ data: { id: 'c1', version: 8, session_type: 'cardio', started_at: editData.date.toISOString() } });
    }
    throw new Error(`Petición inesperada: ${init.method} ${path}`);
  });
  const onBack = vi.fn();
  const { rerender } = render(<CardioLogger onBack={onBack} editData={editData} />);
  fillDuration('35');
  rerender(<CardioLogger onBack={onBack} editData={{ ...editData, version: 8 }} />);
  fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));

  await waitFor(() => expect(toast).toHaveBeenCalledWith(
    'La sesión de cardio cambió en otro dispositivo. Recarga la página y vuelve a intentarlo.', 'error'
  ));
  expect(updates).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ version: 7, duration_seconds: 2100 }));
  expect(onBack).not.toHaveBeenCalled();
  expect(durationInput().value).toBe('35');
});

it('reutiliza el client_id del cardio en el reintento manual y en la cola API', async () => {
  const writes = vi.fn()
    .mockRejectedValueOnce(new TypeError('Network error'))
    .mockRejectedValueOnce(new TypeError('Network error'))
    .mockResolvedValueOnce(Response.json({ data: { id: 'servidor' } }, { status: 201 }));
  await connect((path, init) => {
    expect(path).toBe(newCardioPath);
    expect(init.method).toBe('POST');
    return writes(JSON.parse(init.body));
  });

  render(<CardioLogger onBack={vi.fn()} />);
  fillDuration('30');
  save();
  await waitFor(() => expect(toast).toHaveBeenCalledTimes(1));
  save();
  await waitFor(() => expect(toast).toHaveBeenCalledTimes(2));

  const clientId = writes.mock.calls[0][0].client_id;
  expect(clientId).toBeTruthy();
  expect(JSON.parse(localStorage.getItem(PENDING_PREFIX + clientId)).id).toBe(clientId);
  await expect(recoverPendingWorkouts({ userId })).resolves.toMatchObject({ retried: 1 });
  expect(writes.mock.calls.map(([body]) => body.client_id)).toEqual([clientId, clientId, clientId]);
  expect(localStorage.getItem(PENDING_PREFIX + clientId)).toBeNull();
});

it('valida el máximo API de 720 minutos y guarda el límite sin recortarlo', async () => {
  const writes = vi.fn(() => Response.json({ data: { id: 'servidor' } }, { status: 201 }));
  await connect((path, init) => {
    expect(path).toBe(newCardioPath);
    return writes(JSON.parse(init.body));
  });
  const onBack = vi.fn();
  render(<CardioLogger onBack={onBack} />);
  expect(durationInput().max).toBe('720');
  fillDuration('721');
  save();
  expect(screen.getByRole('alert').textContent).toBe('La duración debe estar entre 1 y 720 min');
  expect(writes).not.toHaveBeenCalled();
  expect(() => cardioWorkoutToApi({ cardioStats: { duration: 721 } })).toThrow(RangeError);

  fillDuration('720');
  save();
  await waitFor(() => expect(onBack).toHaveBeenCalledTimes(1));
  expect(writes).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ duration_seconds: 43200 }));
});
