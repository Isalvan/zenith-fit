// @vitest-environment jsdom
import React, { StrictMode } from 'react';
import { describe, test, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';
import { CountUp } from '../CountUp';

// requestAnimationFrame controlado a mano para avanzar la animación.
let now = 0;
let queue = [];
const flushFrames = (ms) => {
  now += ms;
  const pending = queue;
  queue = [];
  pending.forEach(({ cb }) => cb(now));
};

describe('CountUp', () => {
  beforeEach(() => {
    now = 0;
    queue = [];
    let id = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('requestAnimationFrame', (cb) => { queue.push({ id: ++id, cb }); return id; });
    vi.stubGlobal('cancelAnimationFrame', (cancelId) => { queue = queue.filter((f) => f.id !== cancelId); });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  test('llega al valor final en StrictMode (efecto montado dos veces)', () => {
    render(<StrictMode><span data-testid="n"><CountUp value={2} /></span></StrictMode>);
    act(() => { flushFrames(1000); flushFrames(1000); });
    expect(screen.getByTestId('n').textContent).toBe('2');
  });

  test('si el valor cambia a mitad de animación, acaba en el último', () => {
    const { rerender } = render(<span data-testid="n"><CountUp value={10} /></span>);
    act(() => flushFrames(100));
    rerender(<span data-testid="n"><CountUp value={3} /></span>);
    act(() => { flushFrames(1000); flushFrames(1000); });
    expect(screen.getByTestId('n').textContent).toBe('3');
  });

  test('vuelve a mostrar el valor aunque no cambie tras una interrupción', () => {
    const { rerender } = render(<span data-testid="n"><CountUp value={5} /></span>);
    rerender(<span data-testid="n"><CountUp value={5} duration={500} /></span>);
    act(() => { flushFrames(1000); flushFrames(1000); });
    expect(screen.getByTestId('n').textContent).toBe('5');
  });
});
