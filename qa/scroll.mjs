import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
const b = await chromium.launch({ channel: process.env.BROWSER || 'chrome' })
const url = pathToFileURL(resolve('dist/Zenith Fit.html')).href
try {
  for (const width of [390, 1440]) {
    const p = await b.newPage({
      viewport: { width, height: width === 390 ? 844 : 960 },
      hasTouch: width < 600,
      isMobile: width < 600,
      reducedMotion: 'reduce',
    })
    p.setDefaultTimeout(5000)
    const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
    for (const picker of [false, true]) {
      await p.goto(url + (picker ? '?personal#home' : '#library'))
      if (picker) {
        await click('Crear rutina')
        await click('Añadir primer ejercicio')
        await p.locator('.xf-choice').first().click()
      }
      await p.locator('.xf-choice').first().waitFor()
      const list = p.locator('.xf-results')
      assert.equal(await p.getByText('Ver más ejercicios', { exact: false }).count(), 0)
      let n = await list.locator('.xf-choice').count()
      assert.ok(n > 0 && n < 419)
      while (n < 419) {
        await list.evaluate((el, picker) => {
          if (picker) el.scrollTop = el.scrollHeight
          else window.scrollTo(0, document.documentElement.scrollHeight)
        }, picker)
        await list.locator('.xf-choice').nth(n).waitFor({ state: 'attached' })
        n = await list.locator('.xf-choice').count()
      }
      assert.equal(n, 419)
      assert.equal(await list.locator('.xf-tail').count(), 0)
      if (picker) {
        await list.locator('.xf-choice').last().click()
        await p.getByLabel('Buscar ejercicio', { exact: true }).fill('bench press')
        await p.locator('.xf-choice').first().waitFor()
        assert.ok((await list.locator('.xf-choice').count()) < 24)
        assert.equal(await list.evaluate((e) => e.scrollTop), 0)
        await click('Añadir 2 ejercicios')
        assert.equal(await p.locator('.pl-move-title').count(), 2)
      }
      console.log(width, picker ? 'selector' : 'biblioteca', n)
    }
    await p.close()
  }
} finally {
  await b.close()
}
