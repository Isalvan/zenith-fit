/* Con mala cobertura no se pierde nada: ni lo que se cambia mientras se envía, ni mientras se lee. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Data } from '../model'
import { seed } from '../seed'
import { TIMEOUT, isNetworkError, request } from './client'
import { emptySync, Remote } from './sync'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
let data: Data
let sent: { goal?: string; height_cm?: number }[]
let hold: (() => void) | null
let holding: boolean

beforeEach(() => {
  data = seed(false)
  sent = []
  hold = null
  holding = false
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=x' })
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/zenith/exercises')) return json({ data: [{ id: 'e1', name: 'Sentadilla' }], meta: { last_page: 1 } })
      if (init?.method === 'PUT') {
        sent.push(JSON.parse(init.body as string))
        if (holding) await new Promise<void>((r) => (hold = r))
      }
      return json({ data: {} })
    }),
  )
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const change = (r: Remote, height: number) => {
  const prev = data
  data = { ...data, profile: { ...data.profile, height } }
  r.track(prev, data)
}
const remote = () => {
  const r = new Remote('u1', 'Ana', () => data)
  r.state = emptySync()
  return r
}

it('lo que se cambia mientras se está enviando también se envía', async () => {
  const r = remote()
  holding = true
  change(r, 171)
  await vi.waitFor(() => expect(hold).toBeTruthy())
  change(r, 172)
  holding = false
  hold!()
  expect(await r.flush()).toBe(true)
  expect(sent).toHaveLength(2)
  expect(sent[1]).not.toEqual(sent[0])
})

it('lo que se cambia y se envía mientras se leen los datos no se pisa con la lectura', async () => {
  const r = remote()
  const snap = await r.pull(['settings'])
  const read = snap.data.profile!.height
  change(r, 190)
  expect(await r.flush()).toBe(true)
  expect(r.merge(data, snap, ['settings']).profile.height).toBe(190)
  // La siguiente lectura ya manda.
  expect(r.merge(data, await r.pull(['settings']), ['settings']).profile.height).toBe(read)
})

it('una petición sin respuesta se corta y cuenta como falta de red', async () => {
  vi.useFakeTimers()
  vi.stubGlobal(
    'fetch',
    vi.fn(
      (_: string, init?: RequestInit) =>
        new Promise((_ok, fail) => init?.signal?.addEventListener('abort', () => fail(init.signal!.reason))),
    ),
  )
  const result = request('GET', '/auth/me').catch((e) => e)
  await vi.advanceTimersByTimeAsync(TIMEOUT)
  expect(isNetworkError(await result)).toBe(true)
})
