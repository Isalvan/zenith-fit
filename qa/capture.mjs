import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import fs from 'node:fs/promises'
const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', headless: true })
const url = pathToFileURL(resolve('dist/index.html')).href + '?demo'
const pages = (
  process.argv[2] ||
  'home,strength,routines,plan,library,history,stats,weight,cardio,settings,profile,security,access,alerts,consent,sync,reports,backup,achievements,monthly,login'
).split(',')
const sizes = (process.argv[3] || '320,390,768,1280,1440').split(',').map(Number)
const dir = process.env.CAPTURE_DIR || 'artifacts'
await fs.mkdir(dir, { recursive: true })
const issues = []
for (const width of sizes) {
  const height =
    { 320: 667, 360: 800, 390: 844, 430: 932, 768: 1024, 1024: 768, 1280: 800, 1440: 1000, 1920: 1080 }[
      width
    ] || 900
  const context = await browser.newContext({
    viewport: { width, height },
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
    reducedMotion: 'reduce',
    isMobile: width < 600,
    hasTouch: width < 600,
  })
  const p = await context.newPage()
  p.setDefaultTimeout(4500)
  p.on('pageerror', (e) => issues.push([width, p.url().slice(-15), e.message]))
  p.on('console', (m) => {
    if (m.type() === 'error') issues.push([width, m.text().slice(0, 200)])
  })
  for (const view of pages) {
    try {
      await p.goto(url + '#' + (view === 'strength' ? 'home' : view))
      await p.reload()
      await p.locator('main,.gate').waitFor()
      if (view === 'strength') await p.getByRole('button', { name: 'Empezar sesión' }).first().click()
      await p.evaluate(() => document.fonts.ready)
      await p.waitForTimeout(120)
      const results = await p.evaluate(() => {
        const bad = [...document.querySelectorAll('body *')]
          .filter((el) => {
            // Las panorámicas pueden tener márgenes fuera del marco. Comprobar el área visible.
            const frame = el.matches('img.xf-figure') && el.closest('.xf-art, .xf-image, .xf-guide-button')
            const clipped = frame && getComputedStyle(frame).overflowX === 'hidden'
            const b = (clipped ? frame : el).getBoundingClientRect()
            return (
              b.width > 0 && b.height > 0 && (b.right > innerWidth + 2 || b.left < -2) && !el.closest('.tabs')
            )
          })
          .slice(0, 5)
          .map(
            (el) =>
              el.tagName + '.' + el.className.toString().slice(0, 28) + ' ' + el.textContent.slice(0, 22),
          )
        return {
          bad,
          overflow: document.documentElement.scrollWidth > innerWidth,
          title: document.querySelector('h1')?.innerText,
          error: document.body.innerText.includes('No se pudo abrir la sección'),
        }
      })
      if (results.bad.length || results.overflow || results.error) issues.push([width, view, results])
      await p.screenshot({
        path: dir + '/' + width + '-' + view + '.png',
        fullPage: process.env.FULL === '1',
        animations: 'disabled',
      })
      if (view === 'strength')
        await p.evaluate(() => {
          let k = 'zenith-fit.demo.1',
            s = JSON.parse(localStorage[k])
          delete s.data.draft
          localStorage[k] = JSON.stringify(s)
        })
    } catch (err) {
      issues.push([view, width, err.message.slice(0, 250)])
    }
  }
  await context.close()
}
await browser.close()
console.log(JSON.stringify({ views: pages.length * sizes.length, issues }, null, 2))
if (issues.length) process.exitCode = 1
