import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome' })
const url = pathToFileURL(resolve('dist/Zenith Fit.html')).href
await fs.mkdir('artifacts', { recursive: true })
const before = process.argv.includes('--before')
try {
  for (const width of before ? [1440] : [1440, 390, 320]) {
    const page = await browser.newPage({
      viewport: { width, height: width > 600 ? 960 : width === 320 ? 667 : 844 },
      hasTouch: width < 600,
      isMobile: width < 600,
      reducedMotion: 'reduce',
    })
    page.setDefaultTimeout(4500)
    await page.goto(url)
    const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
    const example = page.getByRole('link', { name: 'Ver ejemplo' })
    const [demo] = await Promise.all([page.waitForEvent('popup'), example.click()])
    await demo.getByRole('button', { name: 'Empezar sesión' }).first().waitFor()
    await demo.close()
    await click('Crear rutina')
    await click('Añadir primer ejercicio')
    const marker = page.locator('.xf-tile > .xf-star').first()
    await marker.click()
    assert.equal(await marker.getAttribute('aria-pressed'), 'true')
    assert.equal(await page.locator('.xf-choice[aria-pressed=true]').count(), 0)
    await marker.hover()
    await page.waitForTimeout(200)
    await page.screenshot({ path: 'artifacts/' + width + '-marcador.png' })
    if (width === 1440) {
      const box = await page.locator('dialog[open]').last().boundingBox()
      await page.screenshot({
        path: 'artifacts/ejemplo-marcador.png',
        clip: { x: box.x, y: box.y, width: box.width, height: 278 },
      })
    }
    await marker.click()
    await page.getByLabel('Buscar ejercicio', { exact: true }).fill('Jalón al pecho')
    await click('Ver ilustración de Jalón al pecho')
    const modal = page.locator('dialog[open]').last()
    const fav = modal.locator('.xf-star')
    await fav.hover()
    await modal.locator('img').evaluate((i) => i.decode())
    const bounds = await fav.boundingBox()
    console.log(width, bounds)
    await page.screenshot({ path: 'artifacts/' + width + (before ? '-antes' : '-favorito') + '.png' })
    if (!before) {
      const photo = await modal.locator('.xf-image').boundingBox()
      assert(bounds.width <= 44 && bounds.height <= 44 && bounds.y + bounds.height <= photo.y + 1)
      await fav.click()
      assert.equal(await fav.getAttribute('aria-pressed'), 'true')
      await modal.getByRole('button', { name: 'Cerrar' }).click()
      await click('Favoritos')
      assert.equal(await page.locator('.xf-choice').count(), 1)
      await page.locator('.xf-choice').first().click()
      await click('Añadir 1 ejercicio')
      await page.locator('.pl-move-title').filter({ hasText: 'Jalón al pecho' }).waitFor()
      await page.goto(url + '?personal#library')
      await click('Favoritos')
      assert.equal(await page.locator('.xf-choice').count(), 1)
      await page.locator('.xf-choice').first().click()
      await fav.click()
      assert.equal(await fav.getAttribute('aria-pressed'), 'false')
    }
    await page.close()
  }
} finally {
  await browser.close()
}
