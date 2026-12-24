import { type BrowserContext, type Page, expect, test } from '@playwright/test'

/**
 * La cuenta real sin conexión, con un servidor mínimo en memoria: una sesión de cardio con versión.
 * `red.hay` corta también las peticiones que Playwright contestaría sin red.
 */
const ID = '00000000-0000-7000-8000-0000000000aa'
// Las demás pruebas bloquean el service worker; aquí es lo que abre la app sin red.
test.use({ serviceWorkers: 'allow' })
const preview = Boolean(process.env.CI || process.env.E2E_PREVIEW)

async function servidor(context: BrowserContext, baseURL: string) {
  const red = { hay: true, cuelga: false, tarda: 0, sesion: true, version: 1, notes: 'Suave' }
  const row = () => ({
    id: ID,
    version: red.version,
    name: 'Paseo largo',
    notes: red.notes,
    local_date: '2026-12-01',
    started_at: '2026-12-01T09:00:00Z',
    completed_at: '2026-12-01T09:30:00Z',
    created_at: '2026-12-01T09:30:00Z',
    status: 'completed',
    session_type: 'cardio',
    duration_seconds: 1800,
    cardio: { activity_type: 'walking' },
  })
  const origin = new URL(baseURL).origin
  await context.route((url) => url.origin !== origin && url.protocol.startsWith('http'), (r) => r.abort())
  await context.route(
    (url) => /^\/(api|sanctum|broadcasting)\//.test(url.pathname),
    async (route) => {
      if (!red.hay) return route.abort('internetdisconnected')
      if (red.cuelga) return
      if (red.tarda) await new Promise((r) => setTimeout(r, red.tarda))
      const request = route.request()
      const path = new URL(request.url()).pathname.replace('/api/v1', '')
      const json = (body: unknown, status = 200) => route.fulfill({ status, json: body })
      if (path === '/sanctum/csrf-cookie') return route.fulfill({ status: 204, headers: { 'set-cookie': 'XSRF-TOKEN=x; Path=/' } })
      if (path === '/auth/logout') {
        red.sesion = false
        return route.fulfill({ status: 204 })
      }
      if (!red.sesion) return json({ message: 'Unauthenticated.' }, 401)
      if (path === '/auth/me') return json({ user: { id: 'u1', name: 'Ana', email: 'ana@example.com' } })
      if (path === '/applications') return json({ data: [{ key: 'zenith' }] })
      if (path === `/zenith/workouts/${ID}/cardio`) {
        const body = request.postDataJSON()
        if (body.version !== red.version) return json({ message: 'Ha cambiado.', data: { current_version: red.version } }, 409)
        red.version++
        red.notes = body.notes
        return json({ data: row() })
      }
      if (path === `/zenith/workouts/${ID}`) return json({ data: row() })
      if (path === '/zenith/workouts') return json({ data: [row()], meta: { last_page: 1 } })
      if (path === '/zenith/exercises') return json({ data: [{ id: 'e1', name: 'Sentadilla', is_system: true }], meta: { last_page: 1 } })
      if (['/zenith/settings', '/zenith/plan', '/zenith/achievements/seen'].includes(path)) return json({ data: {} })
      return json({ data: [], meta: { last_page: 1 } })
    },
  )
  return red
}

const cortar = async (context: BrowserContext, red: { hay: boolean }, hay: boolean) => {
  red.hay = hay
  await context.setOffline(!hay)
}

async function editarNotas(page: Page, texto: string) {
  await page.goto('/#history')
  await page.getByText('Paseo largo').first().click()
  await page.getByRole('dialog').getByRole('button', { name: /Editar/ }).click()
  await page.getByLabel(/Notas/).fill(texto)
  await page.getByRole('button', { name: /Guardar/ }).first().click()
  await page.getByRole('button', { name: 'Listo' }).click()
}

test('ZENITH-SIN-CONEXION-1: editada en dos sitios, enseña las dos y sube la elegida', async ({ page, context, baseURL }) => {
  const red = await servidor(context, baseURL!)
  await page.goto('/#history')
  await expect(page.getByText('Paseo largo').first()).toBeVisible()
  await cortar(context, red, false)
  await editarNotas(page, 'Desde el móvil')
  await expect(page.getByText(/1 sin sincronizar/)).toBeVisible()
  red.version = 2
  red.notes = 'Desde el PC'
  await cortar(context, red, true)

  const dialogo = page.getByRole('dialog', { name: '¿Con cuál te quedas?' })
  await expect(dialogo).toContainText('Desde el móvil')
  await expect(dialogo).toContainText('Desde el PC')
  expect(red.notes).toBe('Desde el PC')
  if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/${test.info().project.name}.png` })
  await dialogo.getByRole('button', { name: 'Decidir más tarde' }).click()
  await page.getByRole('button', { name: /Un cambio hecho en dos sitios/ }).click()
  await dialogo.getByRole('button', { name: 'Quedarme con la de este dispositivo' }).click()
  await expect.poll(() => red.notes).toBe('Desde el móvil')
  await expect(page.getByText(/dos sitios|sin sincronizar/)).toHaveCount(0)
})

test('ZENITH-SIN-CONEXION-3: cerrar sesión sin conexión saca al momento y se completa al volver', async ({ page, context, baseURL }) => {
  test.skip(!preview, 'Recargar sin conexión necesita la app compilada.')
  const red = await servidor(context, baseURL!)
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await cortar(context, red, false)
  await page.getByRole('button', { name: /Perfil y ajustes/ }).click()
  await page.getByRole('button', { name: 'Cerrar sesión' }).first().click()
  await page.getByRole('button', { name: 'Salir conservando la caché' }).click()
  await expect(page.getByRole('button', { name: 'Continuar con Google' })).toBeVisible()
  await expect(page.getByRole('status')).toContainText('Al volver la conexión')
  expect(red.sesion).toBe(true)
  await cortar(context, red, true)
  await expect.poll(() => red.sesion).toBe(false)
  await expect(page.getByRole('status')).toHaveCount(0)
})

test('se abre sin conexión con los datos del dispositivo, y sin esperar a una red que no responde', async ({ page, context, baseURL }) => {
  test.skip(!preview, 'Recargar sin conexión necesita la app compilada.')
  const red = await servidor(context, baseURL!)
  await page.goto('/#history')
  await expect(page.getByText('Paseo largo').first()).toBeVisible()
  await page.evaluate(() => navigator.serviceWorker.ready)
  await cortar(context, red, false)
  await page.reload()
  await expect(page.getByText('Paseo largo').first()).toBeVisible()

  await cortar(context, red, true)
  red.cuelga = true
  await page.reload()
  await expect(page.getByText('Paseo largo').first()).toBeVisible({ timeout: 9000 })
})

test('la animación de sincronizar sigue al servidor: gira mientras no contesta y luego dice cómo acabó', async ({ page, context, baseURL }) => {
  const red = await servidor(context, baseURL!)
  red.tarda = 1500
  await page.goto('/#history')
  const aviso = page.locator('.sync-pill')
  await expect(aviso).toContainText('Sincronizando')
  await expect(aviso).toContainText('Todo al día', { timeout: 15_000 })
  await expect(aviso).toHaveCount(0)

  red.tarda = 0
  await page.goto('/#sync')
  await cortar(context, red, false)
  await page.getByRole('button', { name: 'Sincronizar ahora' }).click()
  await expect(aviso).toContainText('Sin conexión')
})
