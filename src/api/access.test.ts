/*
 * AETHER-ACCESO-3 (vault: 15 Comportamiento/Aether/Aether - Acceso.md): si a alguien le quitan Zenith mientras
 * lo tiene abierto, la pantalla se cierra sola. Manda la regla, no el código.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { noticeChange, noticeResponse, onAccessLost } from './access'
import { request } from './client'

let off = () => {}
const watch = () => {
  const lost = vi.fn()
  off = onAccessLost(lost)
  return lost
}
afterEach(() => {
  off()
  vi.unstubAllGlobals()
})

describe('AETHER-ACCESO-3: se corta al instante', () => {
  it('avisa cuando el servidor dice que se ha quitado Zenith', () => {
    const lost = watch()
    noticeChange({ app: 'zenith', resource: 'access', action: 'revoked', ids: [] })
    expect(lost).toHaveBeenCalledTimes(1)
  })
  it.each([
    { app: 'flowt', resource: 'access', action: 'revoked' },
    { app: 'zenith', resource: 'access', action: 'granted' },
    { app: 'zenith', resource: 'workouts', action: 'updated' },
    {},
  ])('no hace caso de otros avisos: %o', (change) => {
    const lost = watch()
    noticeChange(change)
    expect(lost).not.toHaveBeenCalled()
  })
  it('sin websocket se entera por el primer 403 de Zenith, no por los de otras rutas', () => {
    const lost = watch()
    noticeResponse(403, '/account/mcp-tokens')
    noticeResponse(404, '/zenith/workouts')
    noticeResponse(500, '/zenith/workouts')
    expect(lost).not.toHaveBeenCalled()
    noticeResponse(403, '/zenith/workouts')
    expect(lost).toHaveBeenCalledTimes(1)
  })
  it('el cliente HTTP lo comprueba en cada respuesta', async () => {
    const lost = watch()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ message: 'No tienes acceso a esta aplicación.' }), { status: 403 })))
    await expect(request('GET', '/zenith/workouts')).rejects.toThrow()
    expect(lost).toHaveBeenCalledTimes(1)
  })
  it('deja de avisar al darse de baja', () => {
    const lost = watch()
    off()
    noticeChange({ app: 'zenith', resource: 'access', action: 'revoked' })
    expect(lost).not.toHaveBeenCalled()
  })
})
