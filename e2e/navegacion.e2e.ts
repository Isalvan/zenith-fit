import { test, expect, openDemo, nav, hasOverflow } from './fixtures'

const screens: [string, string, RegExp][] = [
  ['Rutinas', 'routines', /rutinas/i],
  ['Historial', 'history', /historial/i],
  ['Progreso', 'stats', /progreso|estadísticas/i],
  ['Peso', 'weight', /peso/i],
]

test.describe('Navegación (demo)', () => {
  test('el inicio muestra la rutina de hoy y la semana', async ({ page }) => {
    await openDemo(page)
    await expect(page.getByRole('heading', { name: /^Hola, / , level: 1 })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Empezar sesión' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Esta semana' })).toBeVisible()
    await expect(page.getByRole('progressbar', { name: 'Consistencia' })).toBeVisible()
    expect(await hasOverflow(page)).toBe(false)
  })

  for (const [label, hash, heading] of screens) {
    test(`${label}: se abre desde el menú, con su propia URL y sin desbordar`, async ({ page }) => {
      await openDemo(page)
      await nav(page).getByRole('button', { name: label, exact: true }).click()
      await expect(page).toHaveURL(new RegExp(`#${hash}$`))
      await expect(page.getByRole('main').getByRole('heading', { name: heading }).first()).toBeVisible()
      expect(await hasOverflow(page)).toBe(false)
    })
  }

  test('el botón atrás del navegador vuelve a la pantalla anterior', async ({ page }) => {
    await openDemo(page)
    await nav(page).getByRole('button', { name: 'Historial', exact: true }).click()
    await expect(page).toHaveURL(/#history$/)
    await nav(page).getByRole('button', { name: 'Peso', exact: true }).click()
    await expect(page).toHaveURL(/#weight$/)
    await page.goBack()
    await expect(page).toHaveURL(/#history$/)
    await page.goBack()
    await expect(page).toHaveURL(/#home$|\?demo$/)
    await expect(page.getByRole('button', { name: 'Empezar sesión' })).toBeVisible()
  })

  test('abrir una URL de pantalla directamente', async ({ page }) => {
    await openDemo(page, 'weight')
    await expect(nav(page).getByRole('button', { name: 'Peso', exact: true })).toHaveAttribute('aria-current', /page|true/)
  })
})
