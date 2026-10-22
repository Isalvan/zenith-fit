// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ toast: vi.fn(), recover: vi.fn(async () => ({ unsyncable: 0 })) }));
vi.mock('../../components/ui/Toast', () => ({ useToast: () => mocks.toast }));
vi.mock('../../utils/workoutPersistence', () => ({ recoverPendingWorkouts: mocks.recover }));
import { usePendingWorkoutRecovery } from '../usePendingWorkoutRecovery';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('avisa de los conflictos recuperados del usuario activo y retira el listener al salir', async () => {
  const { unmount } = await act(async () => renderHook(() => usePendingWorkoutRecovery({ uid: 'u1' })));
  const notify = userId => window.dispatchEvent(new CustomEvent('zenith:workout-merge', { detail: { userId, conflicts: 2 } }));
  act(() => notify('otro'));
  expect(mocks.toast).not.toHaveBeenCalled();
  act(() => notify('u1'));
  expect(mocks.toast).toHaveBeenCalledWith('Se fusionaron cambios hechos desde otro sitio (2 series en conflicto: se mantuvo tu versión)', 'warning');
  unmount();
  act(() => notify('u1'));
  expect(mocks.toast).toHaveBeenCalledOnce();
});
