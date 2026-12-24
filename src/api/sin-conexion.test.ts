/* Reglas contestadas por Alvaro (2026-12-24). No se cambian sin que él cambie la regla. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Data, Workout } from '../model'
import { seed } from '../seed'
import { Remote } from './sync'

const ID = '00000000-0000-7000-8000-0000000000aa'
const ROUTINE = '00000000-0000-7000-8000-0000000000bb'
const json = (body: unknown, status = 200) => new Response(body === null ? null : JSON.stringify(body), { status })

let online: boolean
let store: Map<string, string>
let data: Data
/** Lo que guarda el servidor: una sesión de cardio y una rutina (null = borradas). */
let server: { version: number; notes: string } | null
let routine: { version: number; name: string }
let session: boolean

const row = () => ({
  id: ID,
  version: server!.version,
  name: 'Paseo',
  notes: server!.notes,
  local_date: '2026-12-01',
  started_at: '2026-12-01T09:00:00Z',
  completed_at: '2026-12-01T09:30:00Z',
  created_at: '2026-12-01T09:30:00Z',
  updated_at: '2026-12-02T10:00:00Z',
  status: 'completed',
  session_type: 'cardio',
  duration_seconds: 1800,
  cardio: { activity_type: 'walking' },
})
const routineRow = () => ({ id: ROUTINE, version: routine.version, name: routine.name, slots: [] })

beforeEach(() => {
  online = true
  session = true
  store = new Map()
  server = { version: 1, notes: 'original' }
  routine = { version: 1, name: 'Torso' }
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=x' })
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      if (!online) throw new TypeError('Failed to fetch')
      const method = init.method || 'GET'
      const body = init.body ? JSON.parse(init.body as string) : {}
      if (url.endsWith('/auth/logout')) {
        session = false
        return json(null, 204)
      }
      if (url.endsWith('/auth/me')) return session ? json({ user: { id: 'u1', name: 'Ana' } }) : json({}, 401)
      if (url.includes('/zenith/exercises')) return json({ data: [{ id: 'e1', name: 'Sentadilla' }], meta: { last_page: 1 } })
      const item = url.includes('/zenith/routines') ? 'routine' : 'workout'
      if (method === 'POST') {
        server = { version: 1, notes: body.notes }
        return json({ data: row() }, 201)
      }
      const list = !url.includes(ID) && !url.includes(ROUTINE)
      if (item === 'routine') {
        if (method === 'PUT') {
          if (body.version !== routine.version) return json({ data: { current_version: routine.version } }, 409)
          routine = { version: routine.version + 1, name: body.name }
        }
        return json(list ? { data: [routineRow()], meta: { last_page: 1 } } : { data: routineRow() })
      }
      if (list) return json({ data: server ? [row()] : [], meta: { last_page: 1 } })
      if (!server) return json({ message: 'No existe.' }, 404)
      if (method === 'DELETE') {
        server = null
        return json(null, 204)
      }
      if (method === 'PUT') {
        if (body.version !== server.version)
          return json({ message: 'Ha cambiado.', data: { current_version: server.version } }, 409)
        server = { version: server.version + 1, notes: body.notes }
      }
      return json({ data: row() })
    }),
  )
  data = { ...seed(false), workouts: [], routines: [] }
})
afterEach(() => vi.unstubAllGlobals())

const LIST = ['routines', 'workouts'] as const
const open = async () => {
  const r = new Remote('u1', 'Ana', () => data)
  data = r.merge(data, await r.pull([...LIST]), [...LIST])
  return r
}
const set = (r: Remote, delta: Partial<Data>) => {
  const prev = data
  data = { ...data, ...delta }
  r.track(prev, data)
}
const note = (r: Remote, notes: string) => set(r, { workouts: data.workouts.map((w) => ({ ...w, notes })) })
const back = async (r: Remote) => {
  online = true
  await r.flush()
  data = r.merge(data, await r.pull([...LIST]), [...LIST])
}

describe('ZENITH-SIN-CONEXION-1: la misma sesión editada en dos sitios', () => {
  const both = async () => {
    const r = await open()
    online = false
    note(r, 'móvil')
    await r.flush()
    server = { version: 2, notes: 'PC' }
    await back(r)
    return r
  }

  it('no se pisa ninguna: quedan las dos a la espera de elegir', async () => {
    const r = await both()
    expect(server).toEqual({ version: 2, notes: 'PC' })
    expect(data.workouts[0].notes).toBe('móvil')
    expect(r.state.conflicts).toHaveLength(1)
    expect((r.state.conflicts[0].theirs as Workout).notes).toBe('PC')
    // Y sigue así al volver a abrir la app.
    expect(new Remote('u1', 'Ana', () => data).state.conflicts).toHaveLength(1)
  })
  it('elegir la de este dispositivo la sube', async () => {
    const r = await both()
    r.resolve(r.state.conflicts[0].key, 'mine')
    expect(await r.flush()).toBe(true)
    expect(server!.notes).toBe('móvil')
    expect(r.state.conflicts).toEqual([])
  })
  it('elegir la otra la trae y no sube nada', async () => {
    const r = await both()
    const theirs = r.resolve(r.state.conflicts[0].key, 'theirs') as Workout
    expect(theirs.notes).toBe('PC')
    expect(await r.flush()).toBe(true)
    expect(server).toEqual({ version: 2, notes: 'PC' })
    expect(r.state.conflicts).toEqual([])
  })
  it('una lectura con el cambio aún sin enviar no esconde el conflicto', async () => {
    const r = await open()
    online = false
    note(r, 'móvil')
    await r.flush()
    server = { version: 2, notes: 'PC' }
    online = true
    data = r.merge(data, await r.pull([...LIST]), [...LIST])
    await r.flush()
    expect(server.notes).toBe('PC')
    expect(r.state.conflicts).toHaveLength(1)
  })
  it('si las dos dicen lo mismo no pregunta', async () => {
    const r = await open()
    online = false
    note(r, 'igual')
    await r.flush()
    server = { version: 2, notes: 'igual' }
    await back(r)
    expect(r.state.conflicts).toEqual([])
    expect(r.state.ops).toEqual([])
  })
  it('un envío propio cuya respuesta se perdió no es un conflicto', async () => {
    const r = await open()
    const real = globalThis.fetch
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      await real(url, init)
      throw new TypeError('Failed to fetch')
    })
    note(r, 'primera')
    await r.flush()
    vi.stubGlobal('fetch', real)
    note(r, 'segunda')
    expect(await r.flush()).toBe(true)
    expect(r.state.conflicts).toEqual([])
    expect(server!.notes).toBe('segunda')
  })
  it('con las rutinas pasa lo mismo', async () => {
    const r = await open()
    online = false
    set(r, { routines: [{ ...data.routines[0], name: 'Torso móvil' }] })
    await r.flush()
    routine = { version: 2, name: 'Torso PC' }
    await back(r)
    expect(routine.name).toBe('Torso PC')
    expect(r.state.conflicts.map((c) => c.theirs.name)).toEqual(['Torso PC'])
  })
})

describe('ZENITH-SIN-CONEXION-2: borrada en un sitio y editada en otro', () => {
  it('borrada en el PC y editada en el móvil: se queda con lo editado', async () => {
    const r = await open()
    online = false
    note(r, 'móvil')
    await r.flush()
    server = null
    await back(r)
    expect(server!.notes).toBe('móvil')
    expect(data.workouts.map((w) => w.notes)).toEqual(['móvil'])
  })
  it('borrada en el móvil y editada en el PC: también se queda, y vuelve a verse', async () => {
    const r = await open()
    online = false
    set(r, { workouts: [] })
    await r.flush()
    server = { version: 2, notes: 'PC' }
    online = true
    expect(await r.flush()).toBe(true)
    expect(server!.notes).toBe('PC')
    expect(r.takeRestored().map((w) => w.notes)).toEqual(['PC'])
  })
  it('borrada sin que nadie la haya tocado: se borra', async () => {
    const r = await open()
    online = false
    set(r, { workouts: [] })
    await back(r)
    expect(server).toBeNull()
    expect(data.workouts).toEqual([])
  })
})

describe('ZENITH-SIN-CONEXION-3: cerrar sesión sin conexión', () => {
  it('sale al momento y se cierra en el servidor al volver la conexión', async () => {
    const { logout, whoAmI } = await import('./session')
    expect((await whoAmI()).user?.id).toBe('u1')
    online = false
    await logout()
    expect((await whoAmI()).user).toBeNull()
    expect(session).toBe(true)
    online = true
    expect((await whoAmI()).user).toBeNull()
    expect(session).toBe(false)
  })
  it('con conexión se cierra en el acto', async () => {
    const { logout, closing } = await import('./session')
    await logout()
    expect(session).toBe(false)
    expect(closing()).toBe(false)
  })
})
