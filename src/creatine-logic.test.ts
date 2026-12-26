import { describe, expect, it } from 'vitest'
import { DEFAULT_CREATINE, creatineLog, creatineNotices, markCreatine, setCreatineOn } from './creatine-logic'

const on = { ...DEFAULT_CREATINE, on: true, time: '10:00', periods: [{ from: '2026-12-20', to: null }] }
const on26 = (now: string, taken: string[] = []) =>
  creatineNotices(on, taken.map((date) => ({ date })), '2026-12-26', now, 2)
const slots = (list: { date: string; time: string }[]) => list.map((n) => `${n.date} ${n.time}`)

describe('avisos de creatina', () => {
  it('ZENITH-CREATINA-1 avisa a la hora elegida todos los días si no está marcada', () => {
    expect(slots(on26('08:00'))).toContain('2026-12-26 10:00')
    expect(slots(on26('08:00'))).toContain('2026-12-27 10:00')
    expect(creatineNotices({ ...on, on: false }, [], '2026-12-26', '08:00')).toEqual([])
  })

  it('ZENITH-CREATINA-2 si el día se va a acabar, segundo aviso a las 23:00 o a la hora que ponga', () => {
    expect(DEFAULT_CREATINE.last).toBe('23:00')
    expect(slots(on26('12:00'))).toEqual(['2026-12-26 23:00', '2026-12-27 10:00', '2026-12-27 23:00'])
    expect(slots(creatineNotices({ ...on, last: '22:15' }, [], '2026-12-26', '12:00', 1))).toEqual(['2026-12-26 22:15'])
  })

  it('ZENITH-CREATINA-3 marcada antes de su hora, ese día no suena ninguno', () => {
    expect(slots(on26('08:00', ['2026-12-26']))).toEqual(['2026-12-27 10:00', '2026-12-27 23:00'])
  })

  it('ZENITH-CREATINA-4 marcada a las 00:10, cuenta para el día nuevo y ayer sigue sin tomar', () => {
    const list = markCreatine([], '2026-12-27', '00:10')
    expect(list).toEqual([{ date: '2026-12-27', time: '00:10' }])
    expect(creatineLog(on.periods, list, '2026-12-27').slice(0, 2)).toEqual([
      { date: '2026-12-27', taken: true, time: '00:10' },
      { date: '2026-12-26', taken: false },
    ])
  })
})

describe('registro de creatina', () => {
  it('ZENITH-CREATINA-5 enseña los días que la tomó y los que no desde que la activó', () => {
    const log = creatineLog([{ from: '2026-12-24', to: null }], [{ date: '2026-12-25' }], '2026-12-26')
    expect(log.map((d) => [d.date, d.taken])).toEqual([
      ['2026-12-26', false],
      ['2026-12-25', true],
      ['2026-12-24', false],
    ])
  })

  it('ZENITH-CREATINA-5 los días con el recordatorio apagado no cuentan como olvidados', () => {
    let s = setCreatineOn(DEFAULT_CREATINE, true, '2026-12-01', false)
    s = setCreatineOn(s, false, '2026-12-03', false)
    s = setCreatineOn(s, true, '2026-12-10', false)
    const dates = creatineLog(s.periods, [], '2026-12-11').map((d) => d.date)
    expect(dates).toEqual(['2026-12-11', '2026-12-10', '2026-12-02', '2026-12-01'])
  })

  it('apagarlo y encenderlo el mismo día no parte ni duplica el periodo', () => {
    let s = setCreatineOn(DEFAULT_CREATINE, true, '2026-12-01', false)
    s = setCreatineOn(s, false, '2026-12-05', true)
    expect(s.periods).toEqual([{ from: '2026-12-01', to: '2026-12-05' }])
    s = setCreatineOn(s, true, '2026-12-05', true)
    expect(s.periods).toEqual([{ from: '2026-12-01', to: null }])
    const same = setCreatineOn(setCreatineOn(DEFAULT_CREATINE, true, '2026-12-01', false), false, '2026-12-01', false)
    expect(same.periods).toEqual([])
  })
})
