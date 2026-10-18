// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useRestTimer from '../useRestTimer';

const now = 1_800_000_000_000;
const exercisesAt = (completedAt, restSeconds = 120) => [{ name: 'Press', restSeconds, sets: [{ completedAt }] }];
const advance = seconds => act(() => vi.advanceTimersByTime(seconds * 1000));

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(now); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('useRestTimer', () => {
  it('elige la serie más reciente de todos los ejercicios y cuenta segundos', () => {
    const exercises = [
      { name: 'Remo', sets: [{ completedAt: now - 9000 }, {}] },
      { name: 'Press', sets: [{ completedAt: now - 5000, setType: 'W' }, { completedAt: now - 7000 }] }
    ];
    const { result } = renderHook(() => useRestTimer(exercises, { enabled: true }));
    expect(result.current).toMatchObject({ active: true, exerciseName: 'Press', targetSeconds: 60, elapsedSeconds: 5 });
    advance(3);
    expect(result.current.elapsedSeconds).toBe(8);
  });

  it('ajusta con mínimo, descarta y reinicia con un sello nuevo', () => {
    const { result, rerender } = renderHook(({ exercises }) => useRestTimer(exercises, { enabled: true }), {
      initialProps: { exercises: exercisesAt(now) }
    });
    act(() => result.current.adjust(-1000));
    expect(result.current.targetSeconds).toBe(15);
    act(() => result.current.adjust(15));
    expect(result.current.targetSeconds).toBe(30);
    act(() => result.current.dismiss());
    expect(result.current.active).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    advance(1);
    rerender({ exercises: exercisesAt(now + 1000, 150) });
    expect(result.current).toMatchObject({ active: true, elapsedSeconds: 0, targetSeconds: 150 });
  });

  it('se desactiva a los 600 segundos y limpia su intervalo', () => {
    const { result } = renderHook(() => useRestTimer(exercisesAt(now - 599000), { enabled: true }));
    expect(result.current.active).toBe(true);
    advance(1);
    expect(result.current.active).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('no crea intervalos sin sello o deshabilitado y los limpia al desmontar', () => {
    const { rerender, unmount } = renderHook(({ exercises, enabled }) => useRestTimer(exercises, { enabled }), {
      initialProps: { exercises: [], enabled: true }
    });
    expect(vi.getTimerCount()).toBe(0);
    rerender({ exercises: exercisesAt(now), enabled: false });
    expect(vi.getTimerCount()).toBe(0);
    rerender({ exercises: exercisesAt(now), enabled: true });
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('vibra una sola vez al cruzar el objetivo', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { vibrate });
    const { result } = renderHook(() => useRestTimer(exercisesAt(now, 15), { enabled: true }));
    advance(14);
    expect(vibrate).not.toHaveBeenCalled();
    advance(1);
    expect(vibrate).toHaveBeenCalledExactlyOnceWith([200, 100, 200]);
    act(() => result.current.adjust(15));
    advance(30);
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it('no vibra al restaurar con el objetivo superado', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { vibrate });
    renderHook(() => useRestTimer(exercisesAt(now - 150000), { enabled: true }));
    advance(5);
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('tolera dispositivos que rechazan la vibración', () => {
    vi.stubGlobal('navigator', { vibrate: () => { throw new Error('No disponible'); } });
    renderHook(() => useRestTimer(exercisesAt(now, 15), { enabled: true }));
    expect(() => advance(15)).not.toThrow();
  });
});
