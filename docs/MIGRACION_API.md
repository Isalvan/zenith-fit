# Migración de Zenith a aether-backend

Estado a 30/11/2026. Rama de trabajo, sin fusionar: **Firebase sigue siendo la fuente por defecto** y la app publicada no cambia mientras nadie elija la otra fuente.

Guía del backend: `aether-backend/docs/API.md` (sección Zenith) y `aether-backend/docs/zenith/importacion.md`.

## Cómo probarlo en local

1. Arrancar el backend (`docker compose up -d` en `aether-backend`). En su `.env`:
   - `SANCTUM_STATEFUL_DOMAINS` y `CORS_ALLOWED_ORIGINS` con `localhost:5173` (ya vienen en `.env.example`).
   - `AETHER_GOOGLE_RETURN_URL=http://localhost:5173/` si se entra con Google (por defecto vuelve a la consola del backend).
2. En `zenith-fit`: `npm run dev` y abrir `http://localhost:5173/?source=api`. La elección se recuerda en el dispositivo; `?source=firestore` vuelve a Firebase. También hay un interruptor en **Ajustes → Fuente de datos** (visible en desarrollo, o con `VITE_SHOW_DATA_SOURCE=true`).
3. Entrar con la cuenta del backend (correo y contraseña, o Google). Si Zenith está concedido pero no activado, la app lo activa sola (`POST /applications/zenith/activation`).
4. Para ver datos reales hay que importar antes la exportación de Firebase en el backend (guía de importación del backend). Sin importar, la API empieza vacía.

El proxy de Vite sirve `/api`, `/sanctum`, `/broadcasting` y `/mcp/` desde el mismo origen (`VITE_BACKEND_PROXY_TARGET`, por defecto `http://localhost:8000`), así que no hay CORS. Para otro origen: `VITE_API_BASE_URL`.

## Publicar en modo API

La CSP de `firebase.json` solo deja conectar con Firebase y los Workers. Para publicar con el backend en otro origen, define en GitHub (Repository Variables) `VITE_API_BASE_URL`, `VITE_DATA_SOURCE=api` si debe ser la fuente por defecto y, con tiempo real, `VITE_REVERB_APP_KEY`/`VITE_REVERB_HOST`/`VITE_REVERB_PORT`/`VITE_REVERB_SCHEME`; `AETHER_CSP_CONNECT_SRC` añade otros orígenes. Antes de desplegar, `scripts/apply-backend-csp.mjs` añade esos orígenes (https y wss) al `connect-src`. Sin ellas la CSP no cambia.

## Cómo está hecho

- `src/data/source.js`: el interruptor (`?source=`, `localStorage['zenith.dataSource']`, `VITE_DATA_SOURCE`; por defecto `firestore`).
- `src/data/api/client.js`: `fetch` con cookies de Sanctum, `GET /sanctum/csrf-cookie` antes de escribir, cabecera `X-XSRF-TOKEN`, reintento ante 419 y errores `ApiError` con el mismo `code` que usaría Firestore (así la cola sin conexión distingue fallos permanentes).
- `src/data/api/session.js` y `src/data/session.js`: el usuario en sesión con la forma `{ uid, email, displayName }` sea cual sea la fuente. `authSession.currentUser` sustituye a `auth.currentUser`.
- `src/data/api/mappers.js`: traducción entre la forma de Firestore (la que sigue usando toda la interfaz) y la de la API. Probado en `src/data/__tests__/`.
- `src/data/api/catalog.js`: catálogo de ejercicios para pasar de los ids de la interfaz (`bench-press`, `custom-…`) al UUID del backend. Los ejercicios propios que no existan en el backend se crean al guardar.
- `src/data/repos/*`: una función por operación con las dos implementaciones (Firestore, la de antes movida tal cual; y API). Las pantallas solo llaman a estas funciones.
- `src/data/api/live.js`: sustituto de `onSnapshot`. Cada lector vuelve a pedir su recurso tras una escritura propia, al recuperar el foco, al volver la conexión y con cada aviso de tiempo real.
- `src/data/api/realtime.js`: canal privado `users.{id}` de Reverb (`laravel-echo` + `pusher-js`, variables `VITE_REVERB_*`). Sin clave, todo sigue funcionando sin websocket.
- `src/data/apiBackup.js`: copia JSON con la API, en el mismo formato que la de Firebase.

La cola sin conexión de entrenos (`utils/workoutPersistence.js`) se mantiene: con la API, el guardado es `POST /workouts/log` (o `/workouts/cardio`) y la corrección `PUT /workouts/{id}` con su `version`; si otra sesión cambió el entreno, se fusiona con la misma lógica de tres vías que con Firestore.

## Pantallas

| Pantalla | Con la API |
|---|---|
| Acceso | Correo y contraseña o Google (redirección, no ventana). Cerrar sesión cierra la del backend. |
| Inicio | Plan del día, rutinas, entrenos, racha y métricas (calculadas en la app como antes). |
| Registro de entreno | Guardar, corregir, crear ejercicio propio, editar rutina desde el registro. El borrador sigue en el dispositivo. |
| Cardio | Guardar y corregir. |
| Historial | Lista, borrar, fusionar (el nuevo se crea con `replaces` y el backend borra los originales en la misma transacción, como el `writeBatch` de Firestore). Justificantes. |
| Rutinas | Listar, crear, editar, borrar, importar desde JSON (los ejercicios que falten se crean). |
| Plan semanal y plantillas | Leer, cambiar, activar plantilla, guardar y borrar plantillas. |
| Peso | Pesajes y peso objetivo. |
| Perfil y ajustes | Perfil, escala de esfuerzo, recordatorio diario y aviso de fin de descanso por push, zona horaria (preferencias de la cuenta). Tema y título del árbol de logros: `theme` y `title` de `/zenith/settings` (backend PR de ajustes de recompensas). |
| Biblioteca | Ejercicios propios: crear, editar, borrar (si está en una rutina, el backend lo archiva). |
| Logros | Se calculan en la app con el catálogo de 36 niveles, como hoy, con el historial del plan (`/plan/versions`). Los niveles vistos se guardan en el backend (`/achievements/seen`). |
| Avisos push | Suscripción, prueba y alarma de fin de descanso por `/zenith/push`. El backend necesita las claves VAPID del Worker (`ZENITH_VAPID_*`) para que los dispositivos ya suscritos sigan valiendo. |
| Copia JSON | Exportar e importar con el mismo formato que en Firebase. Importar no sobrescribe: los entrenos llevan su id como `client_id` (repetir no duplica) y las rutinas nuevas reciben id del backend, traducido en plan y plantillas. |
| MCP | Tokens personales de `/account/mcp-tokens` para `/mcp/zenith`. Conexión de ChatGPT por OAuth: la pantalla `/mcp-authorize` usa `/account/mcp-oauth/preview` y `/decision`, y Ajustes lista y desconecta las apps con `/account/mcp-connections` (PR #87 del backend, ya fusionado; en el despliegue el backend debe tener `AETHER_MCP_ZENITH_CONSENT_URL` apuntando a `/mcp-authorize` de la app). Si se entra con Google desde esa pantalla, la app vuelve a ella tras el inicio de sesión. |

## Huecos de la API

Lo que faltaba se cerró en el backend (PR #75, #78 y #84 de aether-backend) y la app ya usa el formato nativo:

| # | Qué faltaba | Estado |
|---|---|---|
| 1 | Entrenos completos en el listado | `GET /workouts?include=exercises`, de 100 en 100; sin caché ni límite de peticiones |
| 2 | Idempotencia al guardar | `client_id` (el id local del entreno) |
| 3 | `completed_at` al corregir | Enviado con la hora de fin |
| 4 | Lesión con zona en justificantes | `reason: injury` y `zone` nativos |
| 5 | Semanas de descarga | `deload_weeks` |
| 6 | Cambio diferido e historial del plan | `effective_from`, `pending`, `DELETE /plan/pending` y `/plan/versions` (logros) |
| 7, 8 | Rangos de repeticiones y objetivos por descenso | `entry` y `drops` guardan los valores tal como se escriben |
| 9 | Hasta 10 alternativas | Sí |
| 10 | Descanso del ejercicio propio | `rest` en el ejercicio (lo guardado antes en el dispositivo se sube una vez) |
| 11 | Logros vistos | `/achievements/seen` (lo guardado antes en el dispositivo se sube una vez) |
| 12 | Catálogo de logros | La app los sigue calculando ella, igual que con Firebase |
| 13 | Push y aviso de descanso | `/zenith/push` |
| 14 | Conexión MCP | Tokens personales y OAuth hechos en la app. El OAuth del backend es el PR #87, en borrador hasta que Alvaro decida |
| 15 | Copia JSON | Hecha en la app con los repositorios |
| 16 | Tiempo real | Avisos `resource.changed` de Zenith y canal de Reverb en la app |
| 17 | URL de vuelta de Google por aplicación | Hecho en el backend (#75) |
| 18 | Listados con el detalle | `GET /routines?include=slots` y `GET /plan-templates?include=weeks` |
| 19 | Corregir cardio antiguo | Hecho en el backend |

## Pendiente en esta rama

- Probarlo contra el backend de verdad en el PC (aquí solo hay pruebas unitarias y una prueba en navegador con un backend simulado).
- Comparar cifras (volumen, racha, marcas) con la app en Firebase sobre los mismos datos importados antes de pensar en cambiar el valor por defecto.
- Entreno en curso en el servidor (`/workouts/current`) en vez del borrador local: opcional, no hace falta para el corte.
