import { test, expect, openDemo, nav, demoData } from './fixtures'

test.describe('Registros (demo)', () => {
  test('anotar el peso de hoy', async ({ page }) => {
    await openDemo(page, 'weight')
    await page.getByRole('button', { name: 'Actualizar hoy' }).click()
    const dialog = page.locator('dialog[open]').last()
    await expect(dialog).toBeVisible()
    await dialog.locator('input[type=number]').fill('77.9')
    await dialog.getByRole('button', { name: 'Guardar peso' }).click()
    await expect(dialog).toBeHidden()
    await expect.poll(async () => (await demoData(page)).data.weights[0].kg).toBe(77.9)
    await expect(page.getByRole('main')).toContainText('77,9')
  })

  test('guardar una sesión de cardio y verla en el historial', async ({ page }) => {
    await openDemo(page)
    const before = (await demoData(page)).data.workouts.length
    await page.getByRole('button', { name: 'Cardio', exact: true }).click()
    await page.getByPlaceholder('45').fill('1450')
    await page.getByRole('button', { name: 'Guardar sesión' }).first().click()
    await expect(page.getByText('Hay valores fuera').first()).toBeVisible()
    await page.getByPlaceholder('45').fill('40')
    await page.getByRole('button', { name: 'Guardar sesión' }).first().click()
    const saved = page.getByRole('dialog', { name: 'Sesión guardada' })
    await expect(saved.getByRole('heading', { name: /^Cardio · / })).toBeVisible()
    await saved.getByRole('button', { name: 'Listo' }).click()
    await expect.poll(async () => (await demoData(page)).data.workouts.length).toBe(before + 1)

    await nav(page).getByRole('button', { name: 'Historial', exact: true }).click()
    await expect(page.getByRole('main').getByText(/40 min/).first()).toBeVisible()
  })

  test('una serie de fuerza completada se guarda en la sesión', async ({ page }) => {
    await openDemo(page)
    await page.getByRole('button', { name: 'Empezar sesión' }).first().click()
    const kilos = page.getByLabel('Kilos serie 1', { exact: true }).first()
    await kilos.fill('82,5')
    await page.getByLabel('Repeticiones serie 1', { exact: true }).first().fill('10')
    await page.getByLabel('Completar serie 1', { exact: true }).first().click()
    // The session is a draft until it is finished: it survives a reload.
    await page.waitForTimeout(400)
    await page.reload()
    await expect(page.getByLabel('Kilos serie 1', { exact: true }).first()).toHaveValue(/82[.,]5/)
    const draft = (await demoData(page)).data.draft
    expect(draft).toBeTruthy()
  })

  test('el tema oscuro se mantiene al recargar', async ({ page }) => {
    await openDemo(page)
    await page.getByRole('button', { name: /Perfil y ajustes/ }).click()
    await page.getByRole('button', { name: 'Oscuro', exact: true }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  })
})
