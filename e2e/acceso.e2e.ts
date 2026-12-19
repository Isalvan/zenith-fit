import { test, expect } from './fixtures'

test.describe('Acceso con la cuenta de Aether', () => {
  test('sin sesión pide entrar con Google', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Tu entrenamiento', level: 1 })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Continuar con Google' })).toBeVisible()
    await expect(page.getByRole('main')).toHaveCount(0)
  })

  test('Google vuelve a Zenith y no a la app por defecto del backend', async ({ page, baseURL }) => {
    const origin = new URL(baseURL!).origin
    let requested: URL | null = null
    await page.route(
      (url) => url.pathname === '/api/v1/auth/google/redirect',
      async (route) => {
        requested = new URL(route.request().url())
        await route.fulfill({ status: 200, contentType: 'text/html', body: '<p>Google</p>' })
      },
    )
    await page.goto('/')
    await page.getByRole('button', { name: 'Continuar con Google' }).click()
    await expect.poll(() => requested?.searchParams.get('return')).toBe(`${origin}/`)
    expect(requested!.searchParams.get('intent')).toBe('login')
  })
})
