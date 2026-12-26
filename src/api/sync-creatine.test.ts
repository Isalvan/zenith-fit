/* ZENITH-CREATINA-5: el registro se guarda en la cuenta, también si se marca sin conexión. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Data } from '../model'
import { seed } from '../seed'
import { profileFromApi, settingsToApi } from './mappers'
import { changes, emptySync, Remote } from './sync'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
let data: Data
let calls: string[]

beforeEach(() => {
  data = seed(false)
  calls = []
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=x' })
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/zenith/exercises')) return json({ data: [{ id: 'e1', name: 'Sentadilla' }], meta: { last_page: 1 } })
      calls.push(`${init?.method ?? 'GET'} ${url.replace(/^.*\/api\/v1/, '').replace(/\?.*/, '')} ${init?.body ?? ''}`.trim())
      if (init?.method === 'DELETE') return new Response(null, { status: 204 })
      if (!init?.method || init.method === 'GET')
        return json({ data: [{ date: '2026-12-24', time: '10:00' }], meta: { last_page: 1 } })
      return json({ data: {} })
    }),
  )
})
afterEach(() => vi.unstubAllGlobals())

const remote = () => {
  const r = new Remote('u1', 'Ana', () => data)
  r.state = emptySync()
  return r
}

it('ZENITH-CREATINA-5 marcar y desmarcar un día llega al servidor', async () => {
  const r = remote()
  const before = data
  data = { ...data, creatine: [{ date: '2026-12-26', time: '10:05' }] }
  expect(changes(before, data)).toEqual(['creatine:2026-12-26'])
  r.track(before, data)
  await r.flush()
  expect(calls).toContain('PUT /zenith/creatine/2026-12-26 {"time":"10:05"}')

  const marked = data
  data = { ...data, creatine: [] }
  r.track(marked, data)
  await r.flush()
  expect(calls).toContain('DELETE /zenith/creatine/2026-12-26')
  expect(r.pending).toBe(0)
})

it('ZENITH-CREATINA-5 al leer manda el servidor, salvo lo que aún no se ha enviado', async () => {
  const r = remote()
  r.state.ops = ['creatine:2026-12-25', 'creatine:2026-12-24']
  data = { ...data, creatine: [{ date: '2026-12-25' }, { date: '2026-12-20' }] }
  const snap = await r.pull(['creatine'])
  const merged = r.merge(data, snap, ['creatine'])
  // El 24 se desmarcó aquí sin enviar aún; el 20 se desmarcó en otro sitio.
  expect(merged.creatine).toEqual([{ date: '2026-12-25' }])
})

it('los ajustes de creatina solo se envían cuando el dispositivo los conoce', () => {
  expect(settingsToApi(data.profile)).not.toHaveProperty('creatine_enabled')
  const creatine = { on: true, time: '09:00', last: '22:00', periods: [{ from: '2026-12-26', to: null }] }
  const body = settingsToApi({ ...data.profile, creatine })
  expect(body).toMatchObject({ creatine_enabled: true, creatine_time: '09:00', creatine_last_time: '22:00' })
  expect(profileFromApi(body, 'Ana').creatine).toEqual(creatine)
  // Un servidor que aún no sabe de la creatina no borra lo que hay en el móvil.
  expect(profileFromApi({}, 'Ana', { ...data.profile, creatine }).creatine).toEqual(creatine)
})
