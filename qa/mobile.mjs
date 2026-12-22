import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome' })
const url = pathToFileURL(resolve('dist/index.html')).href + '?demo'
await fs.mkdir('artifacts', { recursive: true })
const checks = []
async function check(view, screen, run) {
  if (process.argv[2] && !process.argv[2].split(',').includes(screen)) return
  const p = await browser.newPage({
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
    hasTouch: true,
    isMobile: true,
    viewport: { width: 320, height: 667 },
    reducedMotion: 'reduce',
  })
  p.setDefaultTimeout(4000)
  try {
    await p.goto(url + '#' + view)
    await p.locator('main,.gate').waitFor()
    await p.evaluate(() => document.fonts.ready)
    const button = (name, root = p) =>
      root.getByRole('button', { name, exact: typeof name === 'string' }).first()
    const tap = (name, root) => button(name, root).tap()
    const settle = () =>
      p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))))
    const reachable = async (l) => {
      await settle()
      const result = await l.evaluate((el) => {
        const { left, top, bottom, width, height } = el.getBoundingClientRect()
        const point = document.elementFromPoint(left + width / 2, top + height / 2)
        return {
          ok: top >= 0 && bottom <= innerHeight && width >= 24 && height >= 24 && el.contains(point),
          top,
          bottom,
          width,
          height,
          coveredBy: point?.outerHTML.slice(0, 90),
        }
      })
      assert.ok(result.ok, JSON.stringify(result))
    }
    const snap = async (key) => {
      await settle()
      await p.screenshot({ path: 'artifacts/320-' + key + '.png', animations: 'disabled' })
    }
    const dialog = () => p.locator('dialog[open]').last()
    await run({ p, button, tap, settle, reachable, snap, dialog })
    await settle()
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, screen)
    checks.push(screen)
  } catch (e) {
    await p.screenshot({ path: 'artifacts/320-ERROR-' + screen + '.png' })
    console.error(screen, e.message)
    process.exitCode = 1
  } finally {
    await p.close()
  }
}
await check('home', 'strength', async ({ p, tap, button, reachable, snap }) => {
  await tap('Empezar sesión')
  const next = button('Siguiente ejercicio')
  await snap('strength')
  await reachable(next)
  await tap('Completar serie 1')
  await p.getByRole('timer').waitFor()
  await snap('descanso')
  await reachable(next)
  assert.equal(await p.locator('input:focus').count(), 0)
  await tap('Siguiente ejercicio')
  await p.locator('#lg-move-1').waitFor()
  await tap('Ejercicio anterior')
  await p.locator('#lg-move-0').waitFor()
  assert.equal(await button('Desmarcar serie 1').getAttribute('aria-pressed'), 'true')
})
await check('cardio', 'cardio', async ({ tap, button, p, dialog, reachable, settle, snap }) => {
  const choices = p.getByRole('radio')
  assert.equal(await choices.count(), 8)
  await choices.nth(4).tap()
  assert.equal(await choices.nth(4).getAttribute('aria-checked'), 'true')
  await p.getByPlaceholder('45').fill('1441')
  await tap('Guardar sesión')
  await p.locator('[aria-invalid=true]').first().waitFor()
  await settle()
  assert.equal(await p.locator('input[aria-invalid=true]:focus').count(), 1)
  await snap('cardio-error')
})

await check('home', 'home', async ({ tap, button, p, dialog, reachable, settle, snap }) => {
  for (const name of ['Empezar sesión', /libre/i, 'Cardio', /Importar/]) await reachable(button(name))
  await tap('Ver rutina')
  await dialog().waitFor()
  await snap('rutina')
  await tap('Empezar sesión', dialog())
  await p.locator('.lg-strength').waitFor()
})

await check('routines', 'routines', async ({ tap, button, p, dialog, reachable, settle, snap }) => {
  await p.getByLabel('Buscar rutinas').fill('Torso')
  await tap('Editar Torso A')
  await button('Guardar rutina').waitFor()
  await snap('editor')
})

await check('plan', 'plan', async ({ tap, button, p, dialog, reachable, settle, snap }) => {
  const day = p.locator('.pl-days-grid select').first()
  await day.selectOption((await day.inputValue()) ? '' : 'leg')
  await tap('Aplicar plan')
  await button(/Descartar pendiente/).waitFor()
  await snap('cambio-plan')
})

await check('library', 'library', async ({ tap, button, p, dialog, reachable, settle, snap }) => {
  await tap('Propios')
  await p.getByText('Sin ejercicios propios').waitFor()
  await tap('Crear ejercicio propio')
  await dialog().waitFor()
  await dialog().locator('input[type=text]').first().fill('Plancha lateral con arrastre de disco')
  await tap('Crear ejercicio')
  await button('Editar Plancha lateral con arrastre de disco').waitFor()
})

await check('history', 'history', async ({ tap, button, p, dialog, reachable, settle, snap }) => {
  const filter = p.getByLabel('Tipo de actividad')
  await filter.selectOption('Fuerza')
  await tap('Calendario')
  await snap('calendario')
  await tap('Lista')
  assert.equal(await filter.inputValue(), 'Fuerza')
  await p.locator('.entry').first().tap()
  await button('Editar sesión').waitFor()
  await snap('detalle')
})

await check('stats', 'stats', async ({ tap, button, p, dialog, reachable, settle, snap }) => {
  const search = p.getByPlaceholder('Buscar ejercicio')
  await search.tap()
  await search.fill('banca')
  await p.locator('.st-option').first().tap()
  await tap('Volumen')
  await tap('Cardio')
  await snap('stats-cardio')
  await tap('Cuerpo')
  await snap('stats-cuerpo')
})

await check('weight', 'weight', async ({ tap, button, p, dialog, reachable, settle, snap }) => {
  await tap('Todo')
  await p.locator('main select').first().selectOption('Semanal')
  await tap('Actualizar hoy')
  await dialog().locator('input[type=number]').fill('76.1')
  await tap('Guardar peso')
  await p.getByText(/76,1/).first().waitFor()
})

await check('achievements', 'achievements', async ({ tap, button, p, dialog, reachable, settle, snap }) => {
  await tap('Árbol')
  await p.getByText(/APEX/i).first().waitFor()
  await snap('arbol')
  await tap('Logros')
  await button(/Antes del desayuno/).waitFor()
})

await check('monthly', 'monthly', async ({ tap, button, p, dialog, reachable, settle, snap }) => {
  await tap('Pausar')
  await tap('Siguiente')
  await p.locator('[data-slide="1"]').waitFor()
  await snap('mes-2')
  await tap('Anterior')
  await p.locator('[data-slide="0"]').waitFor()
})

await check('settings', 'settings', async ({ tap, button, p, dialog, reachable, settle, snap }) => {
  await tap('Cerrar sesión')
  await tap('Cancelar', dialog())
  await dialog().waitFor({ state: 'hidden' })
  await tap(/Perfil deportivo/)
  await button('Guardar perfil').waitFor()
})

await check('profile', 'profile', async ({ tap, button, p, dialog, reachable, settle, snap }) => {
  await p.locator('main select').last().selectOption('RIR')
  await tap('Guardar perfil')
  await tap('Inicio')
  await tap('Empezar sesión')
  await p.getByLabel('RIR serie 1', { exact: true }).waitFor()
})

await check('alerts', 'alerts', async ({ tap, button, p, dialog, reachable, settle, snap }) => {
  await p.getByLabel('Avisos de entrenamiento').check()
  await p.locator('main select').selectOption('Denegado')
  assert(await button('Guardar avisos').isDisabled())
  await p.locator('main select').selectOption('Concedido')
  await tap('Enviar prueba')
  await p.getByText(/1 envío · 0 fallos/).waitFor()
})

await check('access', 'access', async ({ tap, button, p, dialog, reachable, settle, snap }) => {
  await tap('Generar token')
  await dialog().waitFor()
  await dialog().locator('input').first().fill('Móvil')
  assert(await button('Generar solo lectura').isEnabled())
})

await check('consent', 'consent', async ({ tap, button, p, dialog, reachable, settle, snap }) => {
  await p.getByRole('checkbox').check()
  await button('Permitir lectura y escritura').waitFor()
  await tap('Denegar')
  await p.getByText('Acceso denegado').waitFor()
  await tap('Volver')
  await button('Simular solicitud').waitFor()
  assert.equal(await button('Desconectar').count(), 0)
})

await check('security', 'security', async ({ tap, button, p, dialog, reachable, settle, snap }) => {
  const fields = p.locator('input[type=password]')
  await fields.nth(0).fill('8263')
  await fields.nth(1).fill('8263')
  await tap('Activar bloqueo')
  await tap('Bloquear ahora')
  await button('Desbloquear').waitFor()
  await snap('bloqueo')
})

await check('sync', 'sync', async ({ tap, button, p, dialog, reachable, settle, snap }) => {
  await tap('Probar con una cuenta vacía')
  await tap('Sustituir')
  await button(/libre/i).waitFor()
  await snap('vacio')
  await tap('Peso')
  await p.getByText('Registra tu primer peso').waitFor()
  await snap('vacio-peso')
})

await check('reports', 'reports', async ({ tap, button, p, dialog, reachable, settle, snap }) => {
  await tap(/Solo peso/)
  await tap('JSON')
  const [file] = await Promise.all([p.waitForEvent('download'), tap(/Descargar .json/)])
  assert.ok(JSON.parse(await fs.readFile(await file.path(), 'utf8')))
})

await check('backup', 'backup', async ({ tap, button, p, dialog, reachable, settle, snap }) => {
  const [file] = await Promise.all([p.waitForEvent('download'), tap(/Descargar copia JSON/)])
  await p.locator('input[type=file]').setInputFiles({
    name: 'copia.json',
    mimeType: 'application/json',
    buffer: await fs.readFile(await file.path()),
  })
  await p.waitForTimeout(300)
  assert.equal(await p.locator('main .error').count(), 0)
})

await check('login', 'login', async ({ tap, button, p, dialog, reachable, settle, snap }) => {
  await tap('Acceder')
  await p.locator('select').selectOption({ index: 2 })
  await tap('Continuar con Google')
  await p
    .getByText(/lista de acceso/)
    .first()
    .waitFor()
  await snap('acceso-denegado')
})

// Fin de recorridos
await browser.close()
console.log('Pantallas a 320 × 667', checks)
