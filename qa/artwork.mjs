import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'

const browser = await chromium.launch({
  channel: process.env.BROWSER || 'chrome',
})
const url = pathToFileURL(resolve('dist/index.html')).href + '?demo#library'
await fs.mkdir('artifacts', { recursive: true })
try {
  for (const width of [390, 320, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: width < 600 ? 844 : 1000 },
      colorScheme: 'light',
      isMobile: width < 600,
      hasTouch: width < 600,
      reducedMotion: 'reduce',
    })
    page.setDefaultTimeout(4500)
    await page.goto(url)
    const grid = page.locator('.xf-grid')
    await grid.waitFor()
    await page.evaluate(() => document.fonts.ready)
    for (const theme of ['light', 'dark']) {
      if (theme === 'dark') {
        await page.getByRole('button', { name: /Perfil y ajustes/ }).click()
        await page.getByRole('button', { name: 'Oscuro' }).click()
        await page.getByRole('button', { name: 'Cerrar', exact: true }).click()
      }
      const tiles = grid.locator('.xf-art')
      const boxes = await tiles.evaluateAll(async (nodes) =>
        Promise.all(
          nodes.slice(0, 10).map(async (node) => {
            const img = node.querySelector('img')
            await img.decode()
            const { width, height } = img.getBoundingClientRect()
            return {
              width,
              height,
              natural: img.naturalWidth / img.naturalHeight,
              frameWidth: node.clientWidth,
              frameHeight: node.clientHeight,
            }
          }),
        ),
      )
      for (const box of boxes) {
        assert(Math.abs(box.natural - box.width / box.height) < 0.02, 'Figura deformada')
        assert(box.height <= box.frameHeight + 1, 'Recorte vertical')
      }
      assert(boxes[0].width > boxes[0].frameWidth * 1.8, 'El press de banca queda pequeño')
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      await page.screenshot({
        path: 'artifacts/' + width + '-figuras-' + theme + '.png',
      })
      if (width === 390 && theme === 'dark') {
        const { x, y, width: gridWidth } = await grid.boundingBox()
        const end = await grid.locator('.xf-label').nth(1).boundingBox()
        await page.screenshot({
          path: 'artifacts/press-movil.png',
          clip: {
            x: x - 8,
            y,
            width: gridWidth + 16,
            height: end.y + end.height - y + 8,
          },
        })
      }
    }
    await page.close()
    console.log(width, 'px · figuras verticales, horizontales y panorámicas en claro y oscuro')
  }
} finally {
  await browser.close()
}
