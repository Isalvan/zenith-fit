import { describe, expect, it } from 'vitest'
import { hourTotals, sleepStages, toMinutePoints, toMinuteTotals, type Point } from './minutes'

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

describe('pasos y kcal contados por varias apps a la vez', () => {
  const at = (t: string) => `2026-12-23T${t}Z`
  const rec = (sourceId: string, from: string, to: string, value: number) => ({ sourceId, startDate: at(from), endDate: at(to), value })
  // La misma caminata contada por el reloj, el móvil y una app que copia de los dos.
  const samples = [
    rec('reloj', '11:00:00', '11:02:00', 200),
    rec('movil', '11:00:00', '11:01:00', 100),
    rec('movil', '11:01:00', '11:02:00', 90),
    rec('copia', '11:00:00', '11:02:00', 200),
    rec('movil', '12:10:00', '12:11:00', 40),
  ]
  const total = (points: Point[]) => points.reduce((s, p) => s + p[1], 0)

  it('no suma la misma caminata tres veces', () => {
    expect(toMinuteTotals(samples, null, [0, 5000]).map((p) => [p[0], p[1]])).toEqual([
      ['2026-12-23T11:00:00Z', 100],
      ['2026-12-23T11:01:00Z', 100],
      ['2026-12-23T12:10:00Z', 40],
    ])
  })
  it('cada hora suma lo que dice Health Connect, que es lo que usa el total del día', () => {
    const hours = hourTotals([
      { startDate: at('11:00:00'), value: 190 },
      { startDate: at('12:00:00'), value: 40 },
    ])
    const points = toMinuteTotals(samples, hours, [0, 5000])
    expect(total(points.filter((p) => p[0] < '2026-12-23T12'))).toBeCloseTo(190)
    expect(total(points)).toBeCloseTo(230)
  })
  it('un minuto que ya no cuenta va a cero, para corregir el que se subió de más', () => {
    const points = toMinuteTotals(samples, hourTotals([{ startDate: at('11:00:00'), value: 200 }]), [0, 5000])
    expect(points[2].slice(0, 2)).toEqual(['2026-12-23T12:10:00Z', 0])
  })
})
