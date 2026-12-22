import { test as base, expect, type Page } from '@playwright/test'

export { expect }
export type { Page }

/** Accounts created by e2e-backend/seed.php: e2eN@example.test / e2e-password-N. */
export function account(n: number) {
  return { email: `e2e${n}@example.test`, password: `e2e-password-${n}` }
}

/** Other hosts are cut so a run does not depend on the network; the backend is same-origin. */
export const test = base.extend<{ page: Page }>({
  page: async ({ page, baseURL }, use) => {
    const origin = new URL(baseURL ?? 'http://localhost').origin
    await page.route(
      (url) => url.origin !== origin && !url.protocol.startsWith('data') && !url.protocol.startsWith('blob'),
      (route) => route.abort(),
    )
    await use(page)
  },
})

async function xsrf(page: Page): Promise<string> {
  await page.request.get('/sanctum/csrf-cookie')
  const cookie = (await page.context().cookies()).find((c) => c.name === 'XSRF-TOKEN')
  if (!cookie) throw new Error('Sin cookie XSRF-TOKEN')
  return decodeURIComponent(cookie.value)
}

/**
 * Zenith only offers Google in its sign-in screen. The backend's email login sets the same
 * session cookie, so the test signs in through the API and then opens the app.
 */
export async function signIn(page: Page, who: ReturnType<typeof account>): Promise<void> {
  const response = await page.request.post('/api/v1/auth/login', {
    data: who,
    headers: { Accept: 'application/json', 'X-XSRF-TOKEN': await xsrf(page) },
  })
  expect(response.status(), 'login').toBe(200)
  await page.goto('/#home')
  await expect(page.getByRole('heading', { name: /^Hola, E2E/, level: 1 })).toBeVisible()
}

/** GET on the backend with the page's session; returns the JSON as text for simple checks. */
export async function apiText(page: Page, path: string): Promise<string> {
  const response = await page.request.get(path, { headers: { Accept: 'application/json' } })
  expect(response.status(), `${path} → ${response.status()}`).toBe(200)
  return response.text()
}
