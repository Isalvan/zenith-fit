import { test as base, expect, type Page } from '@playwright/test'

/**
 * Same origin as the app, like on the VPS (Caddy sends /api to aether-backend). There is no
 * backend here: it answers 401, as it does before anyone signs in. Other hosts are cut, so a
 * run does not depend on the network.
 */
export const test = base.extend<{ page: Page }>({
  page: async ({ page, baseURL }, use) => {
    const origin = new URL(baseURL ?? 'http://localhost').origin
    await page.route(
      (url) => url.origin !== origin && !url.protocol.startsWith('data') && !url.protocol.startsWith('blob'),
      (route) => route.abort(),
    )
    await page.route((url) => url.pathname === '/sanctum/csrf-cookie', (route) => route.fulfill({ status: 204 }))
    await page.route((url) => /^\/(api|broadcasting|mcp)\//.test(url.pathname), (route) =>
      route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ message: 'Unauthenticated.' }) }),
    )
    await use(page)
  },
})

export { expect }
export type { Page }

/** Opens the demo account (data only in this browser) on a screen, e.g. 'history'. */
export async function openDemo(page: Page, view = 'home'): Promise<void> {
  await page.goto(`/?demo#${view}`)
  await expect(page.getByRole('main')).toBeVisible()
}

/** Main navigation: top bar on desktop, bottom bar on mobile. */
export function nav(page: Page) {
  return page.getByRole('navigation', { name: 'Navegación principal' })
}

/** The demo's data as the app keeps it in localStorage. */
export async function demoData(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('zenith-fit.demo.1') ?? 'null'))
}

/** No horizontal scroll on the page or inside an open dialog. */
export async function hasOverflow(page: Page): Promise<boolean> {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth > innerWidth ||
      [...document.querySelectorAll('dialog[open]')].some((d) => d.scrollWidth > d.clientWidth + 1),
  )
}
