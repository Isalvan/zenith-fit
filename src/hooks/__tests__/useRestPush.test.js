// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../../firebase', () => ({ auth: { currentUser: { uid: 'u1', getIdToken: async () => 'token' } } }));
vi.mock('../../utils/pushConfig', () => ({ PUSH_API_URL: 'https://push.test' }));
vi.mock('../../utils/pushSubscription', () => ({ isPushSupported: () => true }));
import useRestTimer from '../useRestTimer';
import { useRestPush } from '../useRestPush';
const now = 1800000000000;
const exercisesAt = completedAt => [{ name: 'Press', sets: [{ completedAt }] }];
const advance = ms => act(() => vi.advanceTimersByTimeAsync(ms));
function mount(extra = {}) {
  return renderHook(({ exercises, restPushEnabled, enabled, ready }) => {
    const rest = useRestTimer(exercises, { enabled });
    const cancel = useRestPush(rest, { restPushEnabled, enabled, ready });
    return { ...rest, cancel };
  }, { initialProps: { exercises: [], restPushEnabled: true, enabled: true, ready: true, ...extra } });
}
const props = { restPushEnabled: true, enabled: true, ready: true };
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(now); sessionStorage.clear();
  vi.stubGlobal('Notification', { permission: 'granted' });
  vi.stubGlobal('navigator', { serviceWorker: { ready: Promise.resolve({ pushManager: { getSubscription: async () => ({}) } }) } });
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true })));
});
afterEach(async () => { cleanup(); await vi.runAllTimersAsync(); vi.useRealTimers(); vi.unstubAllGlobals(); });
describe('integración del temporizador con push', () => {
  it('nuevo descanso programa, adjust reprograma y dismiss cancela', async () => {
    const { result, rerender } = mount();
    rerender({ ...props, exercises: exercisesAt(now) }); await advance(800);
    expect(JSON.parse(fetch.mock.calls[0][1].body).fireAt).toBe(now + 120000);
    act(() => result.current.adjust(15)); await advance(800);
    expect(JSON.parse(fetch.mock.calls[1][1].body).fireAt).toBe(now + 135000);
    act(() => result.current.dismiss()); await advance(0);
    expect(fetch.mock.calls[2][0]).toMatch(/cancel$/);
  });
  it('debounce entre nuevas series y no repite cada segundo', async () => {
    const { rerender } = mount({ exercises: exercisesAt(now) }); await advance(400);
    rerender({ ...props, exercises: exercisesAt(now + 400) }); await advance(800);
    expect(fetch).toHaveBeenCalledTimes(1);
    await advance(5000); expect(fetch).toHaveBeenCalledTimes(1);
  });
  it.each([{ restPushEnabled: false }, { enabled: false }, { ready: false }])('no programa desactivado, editando rutina o sin restaurar %s', async extra => {
    mount({ exercises: exercisesAt(now), ...extra }); await advance(2000);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('borrar reps vuelve al descanso anterior vigente; sin descanso cancela', async () => {
    const { rerender } = mount({ exercises: exercisesAt(now) }); await advance(800);
    rerender({ ...props, exercises: exercisesAt(now - 20000) }); await advance(800);
    expect(JSON.parse(fetch.mock.calls[1][1].body).fireAt).toBe(now + 100000);
    rerender({ ...props, exercises: [] }); await advance(0);
    expect(fetch.mock.calls[2][0]).toMatch(/cancel$/);
  });
  it('guardar o descartar cancela incluso si el componente se desmonta', async () => {
    const { result, unmount } = mount({ exercises: exercisesAt(now) }); await advance(800);
    act(() => { void result.current.cancel(); }); unmount(); await advance(0);
    expect(fetch.mock.calls[1][0]).toMatch(/cancel$/);
  });
  it('recargar conserva una alarma idéntica sin cancelar durante la hidratación', async () => {
    const first = mount({ exercises: exercisesAt(now) }); await advance(800); first.unmount();
    const { rerender } = mount({ ready: false }); await advance(800);
    rerender({ ...props, exercises: exercisesAt(now) }); await advance(800);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
