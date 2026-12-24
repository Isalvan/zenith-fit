/* Subida por minuto con un Health Connect simulado: total correcto y corrección única de lo ya subido. */
import { beforeEach, expect, it, vi } from 'vitest'

const HOUR = 3600_000
const now = Date.parse('2026-12-24T10:30:00Z')
const read = vi.fn()
const sent = new Map<string, number>()
let store: Map<string, string>

vi.mock('../native/platform', () => ({ isNativeApp: () => true, insideAether: () => false }))
vi.mock('../api/client', () => ({
  allPages: vi.fn(),
  api: {
    put: vi.fn(async (path: string, body: { series?: { metric: string; points: [string, number][] }[] }) => {
      if (path.endsWith('/minutes')) body.series!.forEach((s) => s.points.forEach((p) => sent.set(s.metric + ' ' + p[0], p[1])))
    }),
  },
}))

// Una caminata de 10 minutos y 1000 pasos cada día a las 09:00, contada por tres apps.
let walks: number[]
let failFrom: string | null
const inside = (o: { startDate: string; endDate: string }) =>
  walks.filter((t) => t >= Date.parse(o.startDate) && t < Date.parse(o.endDate))
const iso = (t: number) => new Date(t).toISOString()
vi.mock('@capgo/capacitor-health', () => ({
  Health: {
    isAvailable: async () => ({ available: true }),
    checkAuthorization: async () => ({ readAuthorized: ['steps'] }),
    readSamples: async (o: { dataType: string; startDate: string; endDate: string }) => {
      read(o)
      if (failFrom && o.startDate > failFrom && o.startDate < '2026-12-20') throw new Error('Health Connect ocupado')
      if (o.dataType !== 'steps') return { samples: [] }
      return {
        samples: inside(o).flatMap((t) =>
          ['reloj', 'movil', 'copia'].map((sourceId) => ({ sourceId, value: 1000, startDate: iso(t), endDate: iso(t + 600_000) })),
        ),
      }
    },
    queryAggregated: async (o: { dataType: string; startDate: string; endDate: string }) => ({
      samples: o.dataType === 'steps' ? inside(o).map((t) => ({ startDate: iso(t), value: 1000 })) : [],
    }),
  },
}))

const day = (d: string) =>
  [...sent].filter(([k]) => k.startsWith('steps ' + d)).reduce((s, [, v]) => s + v, 0)
const sync = async () => {
  vi.resetModules()
  const { syncHealth } = await import('./connect')
  await syncHealth('u1')
}

beforeEach(() => {
  vi.useFakeTimers({ now, toFake: ['Date'] })
  read.mockClear()
  sent.clear()
  failFrom = null
  walks = Array.from({ length: 60 }, (_, d) => Date.parse('2026-12-24T09:00:00Z') - d * 24 * HOUR)
  store = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  })
  vi.stubGlobal('window', { dispatchEvent: () => true })
})

it('los minutos de un día suman lo mismo que el total del día', async () => {
  await sync()
  expect(day('2026-12-24')).toBeCloseTo(1000)
  expect(day('2026-12-01')).toBeCloseTo(1000)
})

it('lo que ya se subió de más se corrige una sola vez, desde la primera subida', async () => {
  store.set('zenith_health_minutes_sync_u1', String(now - HOUR))
  await sync()
  expect(day('2026-11-20')).toBeCloseTo(1000)
  expect(day('2026-12-23')).toBeCloseTo(1000)
  // Solo se releen pasos y kcal: el pulso ya estaba bien.
  expect(read.mock.calls.some(([o]) => o.dataType === 'heartRate' && o.startDate < '2026-12-20')).toBe(false)

  sent.clear()
  vi.setSystemTime(now + HOUR)
  await sync()
  expect(day('2026-12-01')).toBe(0)
  expect(day('2026-12-24')).toBeCloseTo(1000)
})

it('si la corrección se corta, sigue en la siguiente sincronización sin dejar huecos', async () => {
  store.set('zenith_health_minutes_sync_u1', String(now - HOUR))
  failFrom = '2026-12-05'
  await sync()
  expect(day('2026-11-20')).toBeCloseTo(1000)
  expect(day('2026-12-10')).toBe(0)

  failFrom = null
  vi.setSystemTime(now + HOUR)
  await sync()
  expect(day('2026-12-05')).toBeCloseTo(1000)
  expect(day('2026-12-10')).toBeCloseTo(1000)
})

it('una caminata a caballo entre dos lecturas no se cuenta dos veces', async () => {
  // Con cualquier corte en punto, alguna de estas cae a caballo.
  walks = Array.from({ length: 24 }, (_, h) => Date.parse('2026-12-20T00:55:00Z') + h * HOUR)
  await sync()
  const total = [...sent].filter(([k]) => k.startsWith('steps ')).reduce((s, [, v]) => s + v, 0)
  expect(total / 24000).toBeCloseTo(1, 2)
})

it('el cardio importado del reloj lleva los pasos una sola vez', async () => {
  const { watchWorkoutToCardio } = await import('./connect')
  const w = { id: 'w1', date: '2026-12-24', startDate: '2026-12-24T09:00:00Z', endDate: '2026-12-24T09:10:00Z', workoutType: 'walking', duration: 600 }
  expect(JSON.stringify(await watchWorkoutToCardio(w))).toMatch(/"steps":1000\b/)
})
