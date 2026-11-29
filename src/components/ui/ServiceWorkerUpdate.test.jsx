// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ update: vi.fn(), register: vi.fn(), refresh: null }));
vi.mock('virtual:pwa-register', () => ({ registerSW: mocks.register }));
vi.mock('../../firebase', () => ({ db: {} }));
import { ServiceWorkerUpdate } from './ServiceWorkerUpdate';

beforeEach(() => {
  vi.stubEnv('PROD', true);
  localStorage.clear();
  vi.clearAllMocks();
  mocks.register.mockImplementation(({ onNeedRefresh }) => { mocks.refresh = onNeedRefresh; return mocks.update; });
});
afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

it('no aplica una actualización con borrador y la ofrece al terminar', async () => {
  localStorage.setItem('zenith_workout_draft', '{}');
  await act(async () => render(<ServiceWorkerUpdate />));
  act(() => mocks.refresh());
  fireEvent.click(screen.getByText('Actualizar'));
  expect(mocks.update).not.toHaveBeenCalled();
  expect(screen.getByText('Actualizar').disabled).toBe(true);
  act(() => {
    localStorage.removeItem('zenith_workout_draft');
    window.dispatchEvent(new Event('zenith:workout-persistence'));
  });
  expect(mocks.update).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Actualizar'));
  expect(mocks.update).toHaveBeenCalledWith(true);
});

it('relee el borrador antes de actualizar aunque aún no se haya emitido el evento', async () => {
  await act(async () => render(<ServiceWorkerUpdate />));
  act(() => mocks.refresh());
  localStorage.setItem('zenith_workout_draft', '{}');
  fireEvent.click(screen.getByText('Actualizar'));
  expect(mocks.update).not.toHaveBeenCalled();
});
