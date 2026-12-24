import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LINGER, MIN_BUSY, createSyncStatus } from './sync-status-logic'

describe('animación de sincronización', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('no da por terminado lo que sigue en marcha', () => {
    const s = createSyncStatus()
    const finish = s.start('Enviando')
    vi.advanceTimersByTime(60_000)
    expect(s.get()).toEqual({ phase: 'busy', step: 'Enviando' })
    finish('done')
    vi.advanceTimersByTime(0)
    expect(s.get().phase).toBe('done')
    vi.advanceTimersByTime(LINGER)
    expect(s.get().phase).toBe('idle')
  })

  it('una sincronización instantánea se ve un momento', () => {
    const s = createSyncStatus()
    s.start()('done')
    vi.advanceTimersByTime(MIN_BUSY - 1)
    expect(s.get().phase).toBe('busy')
    vi.advanceTimersByTime(1)
    expect(s.get().phase).toBe('done')
  })

  it('con varias a la vez espera a la última y enseña el peor resultado', () => {
    const s = createSyncStatus()
    const a = s.start()
    const b = s.start()
    a('offline')
    a('done')
    vi.advanceTimersByTime(MIN_BUSY * 2)
    expect(s.get().phase).toBe('busy')
    b('done')
    vi.advanceTimersByTime(0)
    expect(s.get().phase).toBe('offline')
  })

  it('una nueva olvida el resultado anterior', () => {
    const s = createSyncStatus()
    s.start()('error')
    vi.advanceTimersByTime(MIN_BUSY)
    const finish = s.start()
    vi.advanceTimersByTime(LINGER)
    expect(s.get().phase).toBe('busy')
    finish('done')
    vi.advanceTimersByTime(MIN_BUSY)
    expect(s.get().phase).toBe('done')
  })

  it('los pasos solo cuentan mientras está en marcha', () => {
    const s = createSyncStatus()
    s.step('Tarde')
    expect(s.get()).toEqual({ phase: 'idle', step: '' })
  })
})
