/* Lo que se programa en el móvil: ids, cancelaciones y el botón «Tomada». */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { scheduleCreatine, onCreatineTaken } from './creatine'

let pending: { id: number }[]
let tap: (e: unknown) => void
const cancelled: number[] = []

vi.mock('./platform', () => ({ isNativeApp: () => true, insideAether: () => false }))
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    checkPermissions: async () => ({ display: 'granted' }),
    createChannel: async () => {},
    registerActionTypes: async () => {},
    getPending: async () => ({ notifications: pending }),
    cancel: async ({ notifications }: { notifications: { id: number }[] }) => {
      cancelled.push(...notifications.map((n) => n.id))
      pending = pending.filter((p) => !notifications.some((n) => n.id === p.id))
    },
    schedule: async ({ notifications }: { notifications: { id: number }[] }) => void pending.push(...notifications),
    addListener: async (_: string, fn: (e: unknown) => void) => {
      tap = fn
      return { remove: async () => {} }
    },
  },
}))

const settings = { on: true, time: '10:00', last: '23:00', periods: [{ from: '2026-12-26', to: null }] }
const todays = () => (pending as { schedule?: { at: Date } }[]).filter((p) => p.schedule?.at.toDateString() === new Date().toDateString())

beforeEach(() => {
  pending = [{ id: 4101 }]
  cancelled.length = 0
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-26T08:00:00+01:00'))
})
afterEach(() => vi.useRealTimers())

it('ZENITH-CREATINA-3 al marcarla se quitan los avisos de hoy y se quedan los de mañana', async () => {
  await scheduleCreatine(settings, [])
  const scheduled = pending.length
  expect(scheduled).toBe(121)
  expect(todays()).toHaveLength(2)
  await scheduleCreatine(settings, [{ date: '2026-12-26' }])
  expect(todays()).toHaveLength(0)
  expect(pending).toHaveLength(scheduled - 2)
  // El aviso del descanso (4101) no se toca.
  expect(cancelled).not.toContain(4101)
})

it('ZENITH-CREATINA-3 el botón «Tomada» del aviso la marca', () => {
  const taken = vi.fn()
  onCreatineTaken(taken)
  tap({ actionId: 'tap', notification: { actionTypeId: 'zenith-creatine' } })
  tap({ actionId: 'taken', notification: { actionTypeId: 'otro' } })
  expect(taken).not.toHaveBeenCalled()
  tap({ actionId: 'taken', notification: { actionTypeId: 'zenith-creatine' } })
  expect(taken).toHaveBeenCalledOnce()
})
