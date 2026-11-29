// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ toast: vi.fn(), recover: vi.fn() }));
vi.mock('./Toast', () => ({ useToast: () => mocks.toast }));
vi.mock('../../utils/workoutPersistence', () => ({ recoverPendingWorkouts: mocks.recover }));
import { usePendingWorkoutRecovery } from '../../hooks/usePendingWorkoutRecovery';
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('avisa del número de entrenos no sincronizables y reintenta al reconectar', async () => {
  mocks.recover.mockResolvedValueOnce({ unsyncable: 2 }).mockResolvedValue({ unsyncable: 0 });
  await act(async () => renderHook(() => usePendingWorkoutRecovery({ uid: 'u1' })));
  expect(mocks.toast).toHaveBeenCalledWith('2 entrenos no sincronizables. Conservamos una copia en este dispositivo.', 'error');
  await act(async () => window.dispatchEvent(new Event('online')));
  expect(mocks.recover).toHaveBeenCalledTimes(2);
});
