import { defineConfig, devices } from '@playwright/test'

/**
 * End-to-end tests against a real aether-backend (no mocks): the account's data is saved in
 * PostgreSQL and comes back after a reload. The backend must already be running
 * (VITE_BACKEND_PROXY_TARGET, default http://localhost:8000) with the accounts of
 * e2e-backend/seed.php; the E2E workflow sets it up with e2e-backend/start-backend.sh.
 * Vite proxies /api, /sanctum, /broadcasting and /mcp to it, as Caddy does on the VPS.
 */
const port = Number(process.env.E2E_PORT ?? 4174)
const baseURL = `http://localhost:${port}`
const preview = Boolean(process.env.CI || process.env.E2E_PREVIEW)
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined

export default defineConfig({
  testDir: './e2e-backend',
  testMatch: '**/*.e2e.ts',
  // Each test signs in with its own account, but sign-in is limited to 10 per minute and IP.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  timeout: 60_000,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never', outputFolder: 'playwright-report-backend' }]] : 'list',
  outputDir: 'test-results-backend',
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 1000 },
    baseURL,
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { executablePath },
  },
  webServer: {
    command: preview ? `npm run build && npx vite preview --port ${port} --strictPort` : `npx vite --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
})
