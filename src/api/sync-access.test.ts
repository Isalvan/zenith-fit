/* AETHER-ACCESO-2 y 5: al quitar Zenith no se pierde nada de lo pendiente, y al devolverlo sigue donde estaba. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { seed } from '../seed'
import { emptySync, enqueue, Remote } from './sync'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
let apps: string[]
let rejects: boolean

beforeEach(() => {
  apps = ['aether-hub', 'zenith']
  rejects = true
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=x' })
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.endsWith('/applications')) return json({ data: apps.map((key) => ({ key })) })
      if (url.includes('/zenith/exercises')) return json({ data: [{ id: 'e1', name: 'Sentadilla' }], meta: { last_page: 1 } })
      return rejects ? json({ message: 'No.' }, 403) : json({ data: {} })
    }),
  )
})
afterEach(() => vi.unstubAllGlobals())

const remote = () => {
  const r = new Remote('u1', 'Ana', () => seed(false))
  r.state = enqueue(emptySync(), ['settings'])
  return r
}

it('sin acceso, el cambio espera en la cola y sale al devolverlo', async () => {
  const r = remote()
  apps = ['aether-hub']
  expect(await r.flush()).toBe(false)
  expect(r.state.ops).toEqual(['settings'])
  expect(r.state.failed).toEqual([])

  apps = ['aether-hub', 'zenith']
  rejects = false
  expect(await r.flush()).toBe(true)
})

it('con acceso, un 403 por otro motivo se rechaza y no atasca la cola', async () => {
  const r = remote()
  expect(await r.flush()).toBe(true)
  expect(r.state.failed.map((f) => f.key)).toEqual(['settings'])
})
