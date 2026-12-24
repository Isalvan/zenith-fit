import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
await fs.mkdir('artifacts', { recursive: true })
const b = await chromium.launch({ channel: process.env.BROWSER || 'chrome' })
const p = await b.newPage({ locale: 'es-ES', timezoneId: 'Europe/Madrid', reducedMotion: 'reduce' })
p.setDefaultTimeout(5000)
await p.goto(pathToFileURL(resolve('dist/index.html')).href + '?demo' + '#home')
await p.locator('nav[aria-label="Navegación principal"]').waitFor()
await p.evaluate(() => document.fonts.ready)
for (const width of [801, 980, 981, 1283, 1440, 2048, 2560]) {
  await p.setViewportSize({ width, height: width > 2000 ? 1440 : 900 })
  const header = p.locator('header.top')
  await p.waitForTimeout(100)
  const boxes = await header
    .locator('.brand-link,nav button,.nav-tools')
    .evaluateAll((elements) => elements.map((e) => e.getBoundingClientRect().toJSON()))
  assert.equal(boxes.length, 7)
  assert(
    boxes.every((r, i) => !i || r.left >= boxes[i - 1].right),
    String(width) + ' botones superpuestos',
  )
  assert(Math.abs((boxes[1].left + boxes[5].right - width) / 2) < 1)
  await header.screenshot({ path: 'artifacts/' + width + '-nav.png' })
  if (width === 2560) await p.screenshot({ path: 'artifacts/2560-home.png' })
}
console.log('Navegación centrada, sin solapes')
await b.close()
