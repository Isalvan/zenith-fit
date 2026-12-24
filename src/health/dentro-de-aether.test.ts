// Regla HUB-APP-MOVIL-4, contestada por Alvaro (aether-vault, 15 Comportamiento). No se cambia sin él.
import { beforeEach, expect, it, vi } from 'vitest'

let inside = true
const isInstalled = vi.fn<(o: { packageName: string }) => Promise<{ installed: boolean }>>()
const health = {
  isAvailable: vi.fn(async () => ({ available: true })),
  checkAuthorization: vi.fn(async () => ({ readAuthorized: ['steps'] })),
}
const put = vi.fn()

vi.mock('../native/platform', () => ({ isNativeApp: () => true, insideAether: () => inside }))
vi.mock('@capacitor/core', () => ({ registerPlugin: () => ({ isInstalled }) }))
vi.mock('@capgo/capacitor-health', () => ({ Health: health }))
vi.mock('../api/client', () => ({ api: { put, get: vi.fn() }, allPages: vi.fn() }))

const { healthStatus, syncHealth } = await import('./connect')

beforeEach(() => {
  inside = true
  isInstalled.mockReset()
  health.isAvailable.mockClear()
  put.mockReset()
})

it('HUB-APP-MOVIL-4: dentro de Aether con Zenith suelta instalada, Aether no lee ni sube la salud', async () => {
  isInstalled.mockResolvedValue({ installed: true })
  expect(await healthStatus()).toEqual({ state: 'standalone' })
  expect(await syncHealth('u1')).toEqual({ state: 'standalone', days: 0, weights: {} })
  expect(isInstalled).toHaveBeenCalledWith({ packageName: 'com.isalvan.zenithfit' })
  expect(health.isAvailable).not.toHaveBeenCalled()
  expect(put).not.toHaveBeenCalled()
})

it('HUB-APP-MOVIL-4: dentro de Aether sin Zenith suelta, la salud la lleva Aether', async () => {
  isInstalled.mockResolvedValue({ installed: false })
  expect(await healthStatus()).toEqual({ state: 'ready' })
})

it('HUB-APP-MOVIL-4: Zenith suelta sigue llevando la salud', async () => {
  inside = false
  expect(await healthStatus()).toEqual({ state: 'ready' })
  expect(isInstalled).not.toHaveBeenCalled()
})

it('si no se puede saber si está instalada, Aether no sube nada: mejor de menos que dos veces', async () => {
  isInstalled.mockRejectedValue(new Error('not implemented'))
  expect(await healthStatus()).toEqual({ state: 'standalone' })
})
