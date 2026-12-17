import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
const b = await chromium.launch({ channel: process.env.BROWSER || 'chrome' })
const url = pathToFileURL(resolve('dist/Zenith Fit.html')).href
await fs.mkdir('artifacts', { recursive: true })
const errors = []
for (const [width, height] of [
  [320, 667],
  [390, 844],
  [1440, 1000],
]) {
  const p = await b.newPage({
    viewport: { width, height },
    colorScheme: 'light',
    reducedMotion: 'reduce',
    isMobile: width < 600,
    hasTouch: width < 600,
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
  })
  p.setDefaultTimeout(5800)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('request', (req) => {
    if (/^http/.test(req.url())) errors.push(req.url())
  })
  const btn = (name) => p.getByRole('button', { name, exact: typeof name === 'string' }).first()
  const click = (name) => btn(name).click()
  const snap = async (key) => {
    await p.waitForTimeout(150)
    await p.evaluate(() => document.fonts.ready)
    await p.evaluate(() =>
      Promise.all(
        Array.from(document.querySelectorAll('img'))
          .filter((i) => i.getBoundingClientRect().width > 0 && i.getBoundingClientRect().top < innerHeight)
          .map((i) => i.decode().catch(() => {})),
      ),
    )
    if (
      await p.evaluate(
        () =>
          document.documentElement.scrollWidth > innerWidth ||
          [...document.querySelectorAll('dialog[open]')].some((d) => d.scrollWidth > d.clientWidth + 1),
      )
    )
      errors.push(key + ' overflow ' + width)
    await p.screenshot({ path: 'artifacts/' + width + '-' + key + '.png', animations: 'disabled' })
  }
  try {
    await p.goto(url)
    await btn('Crear rutina').waitFor()
    await snap('primer-inicio')
    await click(/Perfil y ajustes/)
    await click('Oscuro')
    await snap('tema')
    await click('Cerrar')
    await p.reload()
    await btn('Crear rutina').waitFor()
    assert.equal(await p.locator('html').getAttribute('data-theme'), 'dark')
    await click('Crear rutina')
    await p.locator('main input').first().fill('Empuje A')
    await click('Añadir primer ejercicio')
    const search = p.getByLabel('Buscar ejercicio', { exact: true })
    await search.fill('bench press')
    await p.locator('.xf-choice').first().click()
    await search.fill('laterales')
    await p.locator('.xf-choice').first().click()
    await snap('multiple')
    await click('Añadir 2 ejercicios')
    await snap('editor-dark')
    if (width < 800) {
      const footer = p.locator('.pl-editor-footer')
      await footer.scrollIntoViewIfNeeded()
      const [add, cancel, save] = await footer
        .locator('button')
        .evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect().toJSON()))
      assert.equal(cancel.top, save.top)
      assert.equal(add.left, cancel.left)
      assert.ok(Math.abs(add.right - save.right) < 1)
      assert.ok(add.bottom < cancel.top)
      await snap('pie-editor')
      if (width === 390) await footer.screenshot({ path: 'artifacts/botones-editor.png' })
    }
    await click('Guardar rutina')
    await click('Inicio')
    await p.locator('.hero').getByText('Empuje A', { exact: true }).first().waitFor()
    await click('Empezar sesión')
    await snap('entreno-dark')
    await click(/Ver ilustración de Press de banca/)
    await click('Inicio')
    await snap('guia-dark')
    await click('Cerrar')
    await p.goto(url + '?demo#library')
    await p.locator('.xf-grid').waitFor()
    await snap('biblioteca-dark')
    await click('Favorito · Press de banca')
    await click('Favoritos')
    assert.equal(await p.locator('.xf-choice').count(), 1)
    await p.locator('.xf-choice').first().click()
    await snap('dos-fases')
    await click('Cerrar')
    await click('Progreso')
    await click(/Logros/)
    await snap('logros-dark')
    await click('Árbol')
    await snap('arbol-dark')
    assert.equal(await p.locator('.skill').count(), 10)
    assert.ok(
      await p
        .locator('.branch-names')
        .evaluate(
          (el) =>
            el.getBoundingClientRect().bottom <=
            (document.querySelector('.nav-bar nav').getBoundingClientRect().top > 100
              ? document.querySelector('.nav-bar nav').getBoundingClientRect().top
              : innerHeight),
        ),
    )
    await click(/APEX/)
    await p.locator('.skill-info h2').getByText('Zenith Prime').waitFor()
    await click(/Perfil y ajustes/)
    await click('Claro')
    await click('Cerrar')
    await click('Logros')
    await p.locator('.award-tile').first().click()
    await snap('nivel')
    console.log('OK', width)
  } catch (e) {
    console.error(width, e.message.slice(0, 240))
    await snap('revision-error')
    process.exitCode = 1
  }
  await p.close()
}
await b.close()
assert.deepEqual(errors, [])
