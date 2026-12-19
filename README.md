# ZenithFit 🏋️‍♂️⚡

ZenithFit es una aplicación web personal para el registro y seguimiento de entrenamientos de fuerza y cardio, con acceso restringido mediante una lista de correos autorizados y autenticación con Google.

## Características

- **Registro de fuerza y cardio:** Registro de sesiones de fuerza con ejercicios, series, repeticiones, peso, RPE, escala de esfuerzo y dropsets, así como sesiones de cardio con tiempo, distancia, pulsaciones y calorías.
- **Fecha real de la sesión:** Cada entrenamiento registra tanto `date` (hora real de la sesión fijada por el cliente) como `createdAt` (marca de tiempo del servidor). La fecha efectiva en toda la aplicación y el servidor MCP es `date ?? createdAt`.
- **Guardado sin conexión:** La acción de guardado no bloquea la interfaz esperando confirmación del servidor. Si no hay conexión de red, el entrenamiento se encola localmente y se sincroniza en segundo plano con un identificador estable que evita duplicados (`src/utils/workoutPersistence.js`).
- **Fuente única de entrenamientos:** Suscripción reactiva centralizada en `src/context/WorkoutsContext.jsx`, compartida por todas las pantallas de la aplicación para evitar lecturas redundantes y desincronizaciones.
- **Rutinas y planificación semanal:** Diseñador de rutinas, plantillas multisemana y asignación de días de entrenamiento en `src/components/RoutinesView.jsx`.
- **Historial y fusión de sesiones:** Consulta cronológica de entrenamientos con soporte para fusionar sesiones en `src/components/HistoryView.jsx`.
- **Estadísticas y récords personales:** Visualización de volumen, frecuencia y seguimiento de máximos históricos por peso y volumen (PBs) mediante gráficos interactivos con Recharts.
- **Seguimiento de peso corporal:** Registro diario de peso y visualización de progreso temporal en `src/components/WeightView.jsx`.
- **Logros y protecciones de racha:** Sistema de hitos conseguidos (`src/components/AchievementsView.jsx`) y registro de protecciones por descanso justificado, enfermedad o vacaciones.
- **Diálogos de confirmación propios:** Sustitución de los cuadros de diálogo nativos del navegador por componentes integrados y accesibles (`src/components/ui/ConfirmDialog.jsx`).
- **Portada pública y soporte PWA:** Portada explicativa (`src/components/Landing.jsx`) antes del inicio de sesión y configuración PWA con `vite-plugin-pwa` para instalación y uso sin conexión.
- **Exportación e informes:** Generación de informes y exportación de datos en `src/components/ExportView.jsx`.

## Arquitectura

### Aplicación web
El cliente está desarrollado con React 19, Vite y Tailwind CSS 4, junto con Framer Motion para animaciones y Lucide React para iconografía. La navegación entre pantallas no utiliza librerías externas de enrutamiento; el estado de la vista activa se gestiona de forma centralizada en `src/App.jsx`, con carga diferida (`React.lazy`) y componentes modulares ubicados en `src/components/`. La configuración como Progressive Web App (PWA) reside en `vite.config.js`.

### Datos y seguridad
La persistencia de datos se apoya en Cloud Firestore y Firebase Authentication. La inicialización y la configuración de persistencia local (`persistentLocalCache` y `experimentalForceLongPolling`) se encuentran en `src/firebase.js`. La estructura de las colecciones está documentada en `src/db/models.js`.

La seguridad del acceso está definida en `firestore.rules`, garantizando que únicamente usuarios autenticados mediante Google, con correo verificado y presentes en la lista de permitidos de Firestore (`config/access`) puedan leer o escribir datos. Adicionalmente, el proyecto incorpora protección de peticiones mediante Firebase App Check con reCAPTCHA Enterprise (`docs/APP_CHECK.md`), cabeceras HTTP de seguridad con Content Security Policy en `firebase.json` y auditoría automatizada contra filtraciones de credenciales (`docs/SECRETS.md`).

### Servidor MCP
El directorio `src/mcp/` implementa un servidor Model Context Protocol sobre Cloudflare Workers (`wrangler.json`). Permite a asistentes de inteligencia artificial (como ChatGPT o Claude) consultar y gestionar entrenamientos (registro, edición granular, borrado y fusión), biblioteca de ejercicios, rutinas y planes semanales con plantillas, pesajes corporales, protecciones de racha, perfil, récords personales y logros. Cada operación de escritura replica la lógica de la aplicación y garantiza la propiedad y coherencia de versiones en Firestore. Soporta autenticación mediante OAuth 2.1 con PKCE (`src/mcp/oauth/`), pantalla de consentimiento en la app (`/mcp-authorize`), y tokens personales revocables almacenados como hash SHA-256 (`mcp_tokens`). Para clientes que operan a través de terminal o procesos locales, `zenith-mcp/` proporciona un adaptador stdio ligero y sin dependencias externas que se comunica con el Worker.

## Requisitos e instalación

### Requisitos
- Node.js 18 o superior (se recomienda Node.js 22, utilizado en CI) y npm.
- Proyecto en Firebase con Cloud Firestore y Firebase Authentication (Google Sign-In) configurados.

### Instalación local
1. Clona el repositorio e instala las dependencias del proyecto:
   ```bash
   npm install
   ```
2. La configuración del cliente de Firebase se encuentra en `src/firebase.js`.
3. Inicia el servidor de desarrollo:
   ```bash
   npm run dev
   ```

### Access allowlist

1. **Before deploying the new rules**, create the document `config/access` in the Firebase console (Firestore → collection `config` → document `access`). Add an `allowedEmails` array of lowercase strings, e.g. `{ "allowedEmails": ["alice@example.com", "bob@example.com"] }`. Use the two existing accounts for production. A missing document locks everyone out. Only administrators can manage this document.
2. Set `VITE_ALLOWED_EMAILS=alice@example.com,bob@example.com` in your local `.env` and use the same comma-separated addresses as the GitHub Actions secret `VITE_ALLOWED_EMAILS` for both Hosting workflows. Restart Vite or rebuild after changes. A missing or empty value denies all sign-ins. Vite embeds these addresses in the public browser bundle.
3. Deploy the rules, then publish the rebuilt app. Firestore requires a verified Google email on the list. The MCP Worker authenticates tokens and needs no email variable.

## Scripts disponibles

| Comando | Descripción |
|---|---|
| `npm run dev` | Inicia el servidor de desarrollo local con Vite |
| `npm run build` | Compila la aplicación para producción en el directorio `dist/` |
| `npm run lint` | Ejecuta el análisis estático de código con ESLint |
| `npm run preview` | Previsualiza localmente el paquete generado para producción |
| `npm run test` | Ejecuta la suite de pruebas unitarias con Vitest |
| `npm run test:mcp` | Ejecuta las pruebas del servidor MCP (`src/mcp/__tests__/`) |
| `npm run test:rules` | Ejecuta las pruebas de reglas de Firestore contra el emulador local |
| `npm run deploy:rules` | Despliega únicamente las reglas de seguridad de Firestore |

## Pruebas e integración continua

El flujo principal de integración continua está definido en `.github/workflows/ci.yml` y se ejecuta en cada pull request y push a la rama `main`:
- **test:** Ejecuta ESLint (`npm run lint`), la suite completa de pruebas unitarias y del servidor MCP con Vitest (`npx vitest run`), compila el bundle de producción (`npm run build`) y verifica que el código de producción no contenga referencias a orígenes loopback locales (`node scripts/check-dist-loopback.mjs dist`).
- **firestore-rules:** Inicia el emulador de Firestore con Java 21 y valida las reglas de seguridad con `@firebase/rules-unit-testing` mediante `npm run test:rules`.
- **secret-scan:** Analiza el historial de commits con Gitleaks para detectar credenciales o secretos expuestos.

## Despliegue

- **Firebase Hosting:** La aplicación web se despliega en Firebase Hosting según las directivas de `firebase.json`. Los flujos `.github/workflows/firebase-hosting-merge.yml` y `.github/workflows/firebase-hosting-pull-request.yml` automatizan el despliegue a producción en merge y en canales de previsualización temporales para pull requests.
- **Reglas de seguridad:** Se pueden desplegar directamente mediante `npm run deploy:rules` o con el comando `firebase deploy --only firestore:rules`.
- **Servidor MCP:** Se despliega en Cloudflare Workers utilizando Wrangler (`npx wrangler deploy`).

## Documentación relacionada

- [GEMINI.md](GEMINI.md): Contexto de desarrollo, arquitectura y convenciones del proyecto.
- [APP_CHECK.md](docs/APP_CHECK.md): Configuración de Firebase App Check con reCAPTCHA Enterprise y medidas contra abuso.
- [SECRETS.md](docs/SECRETS.md): Política de gestión, rotación y protección de credenciales y secretos.
- [zenith-mcp/README.md](zenith-mcp/README.md): Documentación del servidor MCP en Cloudflare Workers y su adaptador stdio local.

## Licencia

Código publicado bajo licencia [MIT](LICENSE).
