import { defineConfig, devices } from '@playwright/test'

/**
 * End-to-end tests of the build the VPS serves (`npm run build`: PWA, API mode against
 * aether-backend). Without a session the backend is simulated with 401; the rest goes
 * through the demo (?demo), which needs no account. The older qa/ scripts cover the
 * portable demo file in depth; this suite covers the served app.
 *
 * - CI: `npm run build` + `vite preview`. Locally: Vite dev (E2E_PREVIEW=1 uses the build).
 * - E2E_BASE_URL: test an app that is already running (no web server is started).
 * - PLAYWRIGHT_CHROMIUM_PATH: use a Chromium already on the machine.
 */
const port = Number(process.env.E2E_PORT ?? 4174)
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${port}`
const preview = Boolean(process.env.CI || process.env.E2E_PREVIEW)
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined

export default defineConfig({
  testDir: './e2e',
  // *.e2e.ts so that Vitest (which picks up *.spec.ts / *.test.ts) leaves them alone.
  testMatch: '**/*.e2e.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { executablePath },
  },
  projects: [
    { name: 'escritorio', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 } } },
    { name: 'movil', use: { ...devices['Pixel 7'] } },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: preview
          ? `npm run build && npx vite preview --port ${port} --strictPort`
          : `npx vite --port ${port} --strictPort`,
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 240_000,
      },
})
