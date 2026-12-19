import { test, expect, account, signIn, apiText } from './fixtures'

test.describe('Zenith con aether-backend', () => {
  test('una cuenta nueva entra y ve su inicio vacío', async ({ page }) => {
    await signIn(page, account(1))
    await expect(page.getByRole('button', { name: 'Crear rutina' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Aún no hay sesiones' })).toBeVisible()
    expect(await apiText(page, '/api/v1/auth/me')).toContain(account(1).email)
  })

  test('el peso se guarda en el backend y sigue al recargar', async ({ page }) => {
    await signIn(page, account(2))
    await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('button', { name: 'Peso', exact: true }).click()
    await page.getByRole('button', { name: /Actualizar hoy|Registrar peso|Añadir peso/ }).first().click()
    const dialog = page.locator('dialog[open]').last()
    await dialog.locator('input[type=number]').fill('81.4')
    await dialog.getByRole('button', { name: 'Guardar peso' }).click()
    await expect(dialog).toBeHidden()
    await expect.poll(() => apiText(page, '/api/v1/zenith/body-weight'), { timeout: 15_000 }).toMatch(/81\.4/)
    await page.reload()
    await expect(page.getByRole('main')).toContainText('81,4')
  })

  test('una sesión de cardio llega al backend y vuelve al recargar', async ({ page }) => {
    await signIn(page, account(3))
    await page.getByRole('button', { name: 'Cardio', exact: true }).click()
    await page.getByPlaceholder('45').fill('33')
    await page.getByRole('button', { name: 'Guardar sesión' }).first().click()
    const saved = page.getByRole('dialog', { name: 'Sesión guardada' })
    await expect(saved).toBeVisible()
    await saved.getByRole('button', { name: 'Listo' }).click()
    await expect.poll(() => apiText(page, '/api/v1/zenith/workouts'), { timeout: 15_000 }).toMatch(/"duration[^,]*33|33 ?min|1980/)
    // Same account in a clean browser: the data can only come from the backend.
    await page.evaluate(() => localStorage.clear())
    await page.reload()
    await expect(page.getByRole('main').getByText(/33 min/).first()).toBeVisible({ timeout: 15_000 })
  })

  test('una rutina creada se guarda en el backend', async ({ page }) => {
    await signIn(page, account(4))
    await page.getByRole('button', { name: 'Crear rutina' }).click()
    await page.locator('main input').first().fill('Empuje E2E')
    await page.getByRole('button', { name: 'Añadir primer ejercicio' }).click()
    const search = page.getByLabel('Buscar ejercicio', { exact: true })
    await search.fill('bench press')
    await page.locator('.xf-choice').first().click()
    await page.getByRole('button', { name: /^Añadir 1 ejercicio/ }).click()
    await page.getByRole('button', { name: 'Guardar rutina' }).last().click()
    await expect.poll(() => apiText(page, '/api/v1/zenith/routines'), { timeout: 15_000 }).toContain('Empuje E2E')
    await page.evaluate(() => localStorage.clear())
    await page.reload()
    await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('button', { name: 'Rutinas', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Empuje E2E' })).toBeVisible({ timeout: 15_000 })
  })

  test('cerrar sesión vuelve a la entrada y no queda sesión', async ({ page }) => {
    await signIn(page, account(5))
    // Logging out while the first sync is still loading can leave the session alive (a request
    // in flight saves it again): that race is tracked on its own; here the account has loaded.
    await page.waitForLoadState('networkidle')
    await page.getByRole('button', { name: /Perfil y ajustes/ }).click()
    await page.getByRole('button', { name: 'Cerrar sesión' }).first().click()
    const loggedOut = page.waitForResponse((r) => r.url().endsWith('/api/v1/auth/logout'))
    await page.getByRole('button', { name: 'Salir conservando la caché' }).click()
    expect((await loggedOut).status()).toBe(204)
    await expect(page.getByRole('button', { name: 'Continuar con Google' })).toBeVisible()
    const me = await page.request.get('/api/v1/auth/me', { headers: { Accept: 'application/json' } })
    expect(me.status()).toBe(401)
  })
})
