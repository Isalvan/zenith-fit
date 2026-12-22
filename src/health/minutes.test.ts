import { describe, expect, it } from 'vitest'
import { sleepStages, toMinutePoints } from './minutes'

describe('series por minuto', () => {
  it('promedia el pulso por minuto con mínimo, máximo y muestras', () => {
    const points = toMinutePoints(
      [
        { value: 70, startDate: '2026-12-18T10:00:05Z', endDate: '2026-12-18T10:00:05Z' },
        { value: 80, startDate: '2026-12-18T10:00:40Z', endDate: '2026-12-18T10:00:40Z' },
        { value: 300, startDate: '2026-12-18T10:00:50Z', endDate: '2026-12-18T10:00:50Z' },
        { value: 90, startDate: '2026-12-18T10:01:10Z', endDate: '2026-12-18T10:01:10Z' },
      ],
      false,
      [20, 250],
    )
    expect(points).toEqual([
      ['2026-12-18T10:00:00Z', 75, 70, 80, 2],
      ['2026-12-18T10:01:00Z', 90, 90, 90, 1],
    ])
  })

  it('reparte los pasos de un registro largo entre sus minutos', () => {
    const points = toMinutePoints([{ value: 300, startDate: '2026-12-18T10:00:30Z', endDate: '2026-12-18T10:03:30Z' }], true)
    expect(points).toEqual([
      ['2026-12-18T10:00:00Z', 50, null, null, 1],
      ['2026-12-18T10:01:00Z', 100, null, null, 1],
      ['2026-12-18T10:02:00Z', 100, null, null, 1],
      ['2026-12-18T10:03:00Z', 50, null, null, 1],
    ])
  })

  it('convierte las fases del sueño', () => {
    expect(
      sleepStages([
        { startDate: '2026-12-17T23:00:00Z', endDate: '2026-12-18T00:00:00Z', sleepState: 'deep' },
        { startDate: '2026-12-18T00:00:00Z', endDate: '2026-12-18T00:30:00Z', sleepState: 'inBed' },
        { startDate: '2026-12-18T01:00:00Z', endDate: '2026-12-18T01:00:00Z', sleepState: 'rem' },
      ]),
    ).toEqual([
      { start: '2026-12-17T23:00:00.000Z', end: '2026-12-18T00:00:00.000Z', stage: 'deep' },
      { start: '2026-12-18T00:00:00.000Z', end: '2026-12-18T00:30:00.000Z', stage: 'in_bed' },
    ])
  })
})
