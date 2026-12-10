// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ schedule: vi.fn(async () => true), cancel: vi.fn(async () => {}) }));
vi.mock('../../native/platform', () => ({ isNativeApp: () => true }));
vi.mock('../../native/restAlarm', () => ({ scheduleNativeRestAlarm: native.schedule, cancelNativeRestAlarm: native.cancel }));
vi.mock('../../data/session', () => ({ authSession: { currentUser: { uid: 'u1' } } }));
vi.mock('../../data/source', () => ({ isApiMode: () => true }));
vi.mock('../../data/api/client', () => ({ api: { put: vi.fn(), delete: vi.fn() } }));

import { createRestPushController } from '../restPush';
import { api } from '../../data/api/client';

afterEach(() => vi.useRealTimers());

describe('aviso de descanso en la app Android', () => {
  it('programa una notificación local sin pasar por el servidor', async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const controller = createRestPushController();
    controller.update({ enabled: true, active: true, completedAt: 1_000_000, targetSeconds: 90, exerciseName: 'Press' });
    await vi.advanceTimersByTimeAsync(400);
    expect(native.schedule).toHaveBeenCalledWith({ fireAt: 1_090_000, exerciseName: 'Press', targetSeconds: 90 });
    expect(api.put).not.toHaveBeenCalled();
    controller.cancel();
    await vi.advanceTimersByTimeAsync(0);
    expect(native.cancel).toHaveBeenCalled();
  });
});
