import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Lee el .env junto a este fichero ('' = todas las variables, no solo las VITE_)
  const env = loadEnv(mode, import.meta.dirname, '')
  // Con la fuente API, el backend se sirve desde el mismo origen: sin CORS y con la cookie de sesión de Sanctum
  const backend = env.VITE_BACKEND_PROXY_TARGET || 'http://localhost:8000'
  const proxied = { target: backend, changeOrigin: false }
  return {
    server: {
      proxy: {
        '/api': proxied,
        '/sanctum': proxied,
        '/broadcasting': proxied,
        // Con barra final: /mcp-authorize es una pantalla de la app.
        '/mcp/': proxied,
      }
    },
    plugins: [
      react(),
      VitePWA({
        registerType: 'prompt',
        includeAssets: ['zenithfit-logo.png', 'apple-touch-icon.png'],
        manifest: {
          name: 'Zenith Fit',
          short_name: 'Zenith',
          description: 'Intelligence OS for Training',
          theme_color: '#0A0A0B',
          background_color: '#0A0A0B',
          display: 'standalone',
          orientation: 'portrait',
          icons: [
            {
              src: 'pwa-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any'
            },
            {
              src: 'pwa-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any'
            },
            {
              src: 'pwa-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable'
            }
          ]
        },
        workbox: {
          importScripts: ['push-sw.js'],
          globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
          // Sin uso en la app: no merece ocupar 1 MB de la caché inicial
          globIgnores: ['**/flowt-logo.png'],
          cleanupOutdatedCaches: true,
        // El inicio de sesión con Google del backend es una navegación a /api: no debe servirse index.html
        navigateFallbackDenylist: [/^\/api\//, /^\/sanctum\//, /^\/broadcasting\//],
          clientsClaim: false,
          skipWaiting: false,
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365 // 1 year
                },
                cacheableResponse: {
                  statuses: [0, 200]
                }
              }
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365 // 1 year
                },
                cacheableResponse: {
                  statuses: [0, 200]
                }
              }
            }
          ]
        }
      })
    ],
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            // Cada grupo arrastra también sus dependencias, así que el orden importa: lo que comparte
            // el arranque con Recharts (clsx) debe capturarse antes, o la portada precarga Recharts entero
            groups: [
              { name: 'vendor-react', test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 50 },
              { name: 'vendor-ui', test: /[\\/]node_modules[\\/](clsx|tailwind-merge)[\\/]/, priority: 40 },
              { name: 'vendor-firebase', test: /[\\/]node_modules[\\/](firebase|@firebase)[\\/]/, priority: 30 },
              { name: 'vendor-motion', test: /[\\/]node_modules[\\/]framer-motion[\\/]/, priority: 20 },
              { name: 'vendor-lucide', test: /[\\/]node_modules[\\/]lucide-react[\\/]/, priority: 20 },
              { name: 'vendor-recharts', test: /[\\/]node_modules[\\/]recharts[\\/]/, priority: 10 }
            ]
          }
        }
      }
    }
  }
})
