import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * - `npm run build`: la app servida (PWA con service worker para los avisos push).
 * - `npm run build:standalone`: el HTML autónomo de la demo (STANDALONE=1, todo en un archivo).
 * En desarrollo, /api, /sanctum, /broadcasting y /mcp/ van al backend (VITE_BACKEND_PROXY_TARGET),
 * así la cookie de sesión es del mismo origen.
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, '')
  const standalone = !!process.env.STANDALONE
  const backend = { target: env.VITE_BACKEND_PROXY_TARGET || 'http://localhost:8000', changeOrigin: false }
  return {
    base: standalone ? './' : '/',
    server: { proxy: { '/api': backend, '/sanctum': backend, '/broadcasting': backend, '/mcp/': backend } },
    plugins: [
      react(),
      standalone
        ? viteSingleFile()
        : VitePWA({
            registerType: 'prompt',
            injectRegister: false, // se registra en main.tsx, solo fuera de la app Android
            includeAssets: ['zenithfit-logo.png', 'apple-touch-icon.png'],
            manifest: {
              name: 'Zenith Fit',
              short_name: 'Zenith',
              description: 'Planifica tu semana, registra las series y compara tus marcas.',
              theme_color: '#f6f6f4',
              background_color: '#f6f6f4',
              display: 'standalone',
              orientation: 'portrait',
              icons: [
                { src: 'pwa-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
                { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
                { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
              ],
            },
            workbox: {
              importScripts: ['push-sw.js'],
              globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
              // Las ilustraciones de la guía (26 MB) se piden una a una y se guardan al verlas.
              globIgnores: ['**/flowt-logo.png', 'guia/**'],
              maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
              cleanupOutdatedCaches: true,
              // El acceso con Google es una navegación a /api: no debe servirse index.html.
              navigateFallbackDenylist: [/^\/api\//, /^\/sanctum\//, /^\/broadcasting\//, /^\/mcp\//, /^\/oauth\//],
              runtimeCaching: [
                {
                  urlPattern: ({ url }) => url.pathname.startsWith('/guia/'),
                  handler: 'CacheFirst',
                  options: { cacheName: 'guia', expiration: { maxEntries: 900 } },
                },
              ],
            },
          }),
    ],
    build: standalone
      ? { assetsInlineLimit: 10000000 }
      : {
          // Aparte, como código ajeno: Sentry nombra localhost y scripts/check-dist-loopback.mjs solo vigila el nuestro.
          rollupOptions: {
            output: { manualChunks: (id) => (id.includes('/node_modules/@sentry/') ? 'vendor-sentry' : undefined) },
          },
        },
  }
})
