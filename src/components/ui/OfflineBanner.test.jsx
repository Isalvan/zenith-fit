// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ context: {}, toast: vi.fn(), sync: vi.fn(), retryArchived: vi.fn() }));
vi.mock('../../context/WorkoutsContext', () => ({ useWorkouts: () => mocks.context }));
vi.mock('../../firebase', () => ({ db: {} }));
vi.mock('./Toast', () => ({ useToast: () => mocks.toast }));
vi.mock('../../utils/workoutPersistence', async original => ({ ...await original(), synchronizeWorkouts: mocks.sync, retryArchivedWorkouts: mocks.retryArchived }));
import { OfflineBanner } from './OfflineBanner';
import { PENDING_PREFIX, UNSYNCABLE_PREFIX } from '../../utils/workoutPersistence';

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  mocks.context = { pendingWorkoutIds: ['w1'], hasPendingWrites: true, syncReady: true };
  mocks.sync.mockResolvedValue({ unsyncable: 0 });
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('estado de sincronización', () => {
  it('online no anuncia sincronizado si quedan escrituras y deduplica la cola', () => {
    localStorage.setItem(PENDING_PREFIX + 'w1', JSON.stringify({ id: 'w1', userId: 'u1' }));
    const { rerender } = render(<OfflineBanner userId="u1" />);
    act(() => window.dispatchEvent(new Event('online')));
    expect(screen.queryByText(/Datos sincronizados/)).toBeNull();
    expect(screen.getByText('1 entreno pendiente')).toBeTruthy();
    mocks.context = { pendingWorkoutIds: [], hasPendingWrites: false, syncReady: true };
    rerender(<OfflineBanner userId="u1" />);
    expect(screen.queryByText(/Datos sincronizados/)).toBeNull();
    act(() => {
      localStorage.clear();
      window.dispatchEvent(new Event('zenith:workout-persistence'));
    });
    expect(screen.getByText(/Datos sincronizados/)).toBeTruthy();
    act(() => vi.advanceTimersByTime(4000));
    expect(screen.queryByText(/Datos sincronizados/)).toBeNull();
  });
  it('espera al botón de sincronización', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    render(<OfflineBanner userId="u1" />);
    await act(async () => fireEvent.click(screen.getByText('Sincronizar ahora')));
    expect(mocks.sync).toHaveBeenCalledWith('u1');
  });
  it('ofrece reintentar una copia archivada aunque no haya escrituras pendientes', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    mocks.context = { pendingWorkoutIds: [], hasPendingWrites: false, syncReady: true };
    const archive = UNSYNCABLE_PREFIX + 'w1';
    localStorage.setItem(archive, JSON.stringify({ id: 'w1', userId: 'u1' }));
    mocks.retryArchived.mockImplementation(async () => {
      localStorage.removeItem(archive);
      window.dispatchEvent(new Event('zenith:workout-persistence'));
      return { retried: 1, pending: 0, unsyncable: 0 };
    });
    render(<OfflineBanner userId="u1" />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Reintentar subida' })));
    expect(mocks.retryArchived).toHaveBeenCalledExactlyOnceWith('u1');
    expect(screen.queryByText(/no sincronizables/)).toBeNull();
  });
  it('no anuncia sincronizado a partir de una lectura de caché', () => {
    mocks.context = { pendingWorkoutIds: [], hasPendingWrites: false, syncReady: false };
    render(<OfflineBanner userId="u1" />);
    act(() => window.dispatchEvent(new Event('online')));
    expect(screen.queryByText(/Datos sincronizados/)).toBeNull();
  });
});
