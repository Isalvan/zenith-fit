import { readFileSync, writeFileSync } from 'node:fs'
// El navegador carga solo la ilustración solicitada. El archivo portátil incorpora las 796 en su interior.
const index = JSON.parse(readFileSync('src/illustrations.json', 'utf8'))
const scripts = index.map(({ id, frames }) => {
  const payload = Object.fromEntries(
    frames.map((key) => [key, readFileSync('public/guia/' + id + '/' + key + '.webp').toString('base64')]),
  )
  return '<script type="application/json" id="guide-' + id + '">' + JSON.stringify(payload) + '</script>'
})
const standalone = readFileSync('dist/index.html', 'utf8').replace(
  '</body>',
  () => scripts.join('\n') + '\n</body>',
)
writeFileSync('dist/Zenith Fit.html', standalone)
