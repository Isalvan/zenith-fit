import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import fs from 'node:fs/promises'
import { createRequire } from 'node:module'
const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', headless: true })
const url = pathToFileURL(resolve('dist/index.html')).href + '?demo'
const p = await browser.newPage({
  colorScheme: process.argv[3] === 'dark' ? 'dark' : 'light',
  viewport: { width: Number(process.argv[2] || 390), height: 844 },
  reducedMotion: 'reduce',
})
await fs.mkdir('artifacts', { recursive: true })
const issues = []
for (const view of 'home routines plan library history stats weight cardio settings profile security access alerts consent sync reports backup achievements monthly login strength'.split(
  ' ',
)) {
  await p.goto(url + '#' + (view === 'strength' ? 'home' : view))
  await p.reload()
  await p.locator('main,.gate').waitFor({ timeout: 3000 })
  if (view === 'strength') await p.getByRole('button', { name: 'Empezar sesión' }).click()
  await p.addScriptTag({ path: createRequire(import.meta.url).resolve('axe-core/axe.min.js') })
  const v = await p.evaluate(async () => {
    const a = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    })
    return a.violations.map((v) => [
      v.id,
      v.nodes.length,
      ...v.nodes.slice(0, 8).map((n) => n.target.join(' ') + ': ' + n.failureSummary.slice(0, 180)),
    ])
  })
  if (v.length) issues.push([view, v])
}
await browser.close()
if (issues.length) process.exitCode = 1
await fs.writeFile(
  `artifacts/axe-${process.argv[2] || 390}-${process.argv[3] || 'light'}.json`,
  JSON.stringify(issues, null, 2),
)
console.log(issues.map(([page, v]) => [page, ...v.map((x) => x[0] + ' ' + x[1])]))
