# Migración de Zenith a aether-backend

Estado a 29/11/2026. Rama de trabajo, sin fusionar: **Firebase sigue siendo la fuente por defecto** y la app publicada no cambia mientras nadie elija la otra fuente.

Guía del backend: `aether-backend/docs/API.md` (sección Zenith) y `aether-backend/docs/zenith/importacion.md`.

## Cómo probarlo en local

1. Arrancar el backend (`docker compose up -d` en `aether-backend`). En su `.env`:
   - `SANCTUM_STATEFUL_DOMAINS` y `CORS_ALLOWED_ORIGINS` con `localhost:5173` (ya vienen en `.env.example`).
   - `AETHER_GOOGLE_RETURN_URL=http://localhost:5173/` si se entra con Google (por defecto vuelve a la consola del backend).
2. En `zenith-fit`: `npm run dev` y abrir `http://localhost:5173/?source=api`. La elección se recuerda en el dispositivo; `?source=firestore` vuelve a Firebase. También hay un interruptor en **Ajustes → Fuente de datos** (visible en desarrollo, o con `VITE_SHOW_DATA_SOURCE=true`).
3. Entrar con la cuenta del backend (correo y contraseña, o Google). Si Zenith está concedido pero no activado, la app lo activa sola (`POST /applications/zenith/activation`).
4. Para ver datos reales hay que importar antes la exportación de Firebase en el backend (guía de importación del backend). Sin importar, la API empieza vacía.

El proxy de Vite sirve `/api`, `/sanctum` y `/broadcasting` desde el mismo origen (`VITE_BACKEND_PROXY_TARGET`, por defecto `http://localhost:8000`), así que no hay CORS. Para otro origen: `VITE_API_BASE_URL`.

## Cómo está hecho

- `src/data/source.js`: el interruptor (`?source=`, `localStorage['zenith.dataSource']`, `VITE_DATA_SOURCE`; por defecto `firestore`).
- `src/data/api/client.js`: `fetch` con cookies de Sanctum, `GET /sanctum/csrf-cookie` antes de escribir, cabecera `X-XSRF-TOKEN`, reintento ante 419 y errores `ApiError` con el mismo `code` que usaría Firestore (así la cola sin conexión distingue fallos permanentes).
- `src/data/api/session.js` y `src/data/session.js`: el usuario en sesión con la forma `{ uid, email, displayName }` sea cual sea la fuente. `authSession.currentUser` sustituye a `auth.currentUser`.
- `src/data/api/mappers.js`: traducción entre la forma de Firestore (la que sigue usando toda la interfaz) y la de la API. Probado en `src/data/__tests__/`.
- `src/data/api/catalog.js`: catálogo de ejercicios para pasar de los ids de la interfaz (`bench-press`, `custom-…`) al UUID del backend. Los ejercicios propios que no existan en el backend se crean al guardar.
- `src/data/repos/*`: una función por operación con las dos implementaciones (Firestore, la de antes movida tal cual; y API). Las pantallas solo llaman a estas funciones.
- `src/data/api/live.js`: sustituto de `onSnapshot`. Cada lector vuelve a pedir su recurso tras una escritura propia, al recuperar el foco y al volver la conexión.

La cola sin conexión de entrenos (`utils/workoutPersistence.js`) se mantiene: con la API, el guardado es `POST /workouts/log` (o `/workouts/cardio`) y la corrección `PUT /workouts/{id}` con su `version`; si otra sesión cambió el entreno, se fusiona con la misma lógica de tres vías que con Firestore.

## Pantallas

| Pantalla | Con la API |
|---|---|
| Acceso | Correo y contraseña o Google (redirección, no ventana). Cerrar sesión cierra la del backend. |
| Inicio | Plan del día, rutinas, entrenos, racha y métricas (calculadas en la app como antes). |
| Registro de entreno | Guardar, corregir, crear ejercicio propio, editar rutina desde el registro. El borrador sigue en el dispositivo. |
| Cardio | Guardar y corregir. |
| Historial | Lista, borrar, fusionar (se crea el nuevo y se borran los dos; no es atómico). Justificantes. |
| Rutinas | Listar, crear, editar, borrar, importar desde JSON (los ejercicios que falten se crean). |
| Plan semanal y plantillas | Leer, cambiar, activar plantilla, guardar y borrar plantillas. |
| Peso | Pesajes y peso objetivo. |
| Perfil y ajustes | Perfil, escala de esfuerzo, objetivo semanal, recordatorio diario (ajuste guardado en el backend). |
| Biblioteca | Ejercicios propios: crear, editar, borrar (si está en una rutina, el backend lo archiva). |
| Logros | Se calculan en la app con el catálogo de 36 niveles, como hoy; los del backend (provisionales) no se usan. |
| Copia JSON, MCP (ChatGPT), avisos push | Siguen siendo solo de Firebase; con la API se muestra un aviso. |

## Lo que falta en la API

Para que el contrato se cambie en un solo sitio, la app no parchea el backend: lo que falta se apunta aquí. Donde se puede, la app se adapta sin perder datos (columna «Mientras tanto»).

| # | Pantalla | Qué falta | Por qué | Mientras tanto |
|---|---|---|---|---|
| 1 | Toda la app (historial, estadísticas, logros) | Listado de entrenos con ejercicios y series (`GET /workouts?include=exercises`) o un listado incremental (`updated_since`), y `updated_at`/`version` en el resumen | La app necesita los entrenos completos. Con solo resúmenes hay que pedir cada detalle: con cientos de entrenos, la primera carga choca con el límite de 120 peticiones por minuto | Se piden los detalles a 80 por minuto y se guardan en caché en el dispositivo (firma del resumen). La primera carga con mucho historial es lenta |
| 2 | Registro de entreno | Idempotencia en `POST /workouts/log` y `/workouts/cardio` (`client_id` o cabecera `Idempotency-Key`) | Si la respuesta se pierde, la cola sin conexión reintenta y puede duplicar el entreno (con Firestore, el id lo pone el cliente) | Riesgo aceptado: solo pasa si la conexión cae justo tras guardar |
| 3 | Corregir entreno | `completed_at` en `PUT /workouts/{id}` | Cambiar la hora de fin de un entreno ya guardado no se puede enviar | La hora de fin no cambia al corregir |
| 4 | Justificantes | Motivo `injury` y campo `zone` | La app los tiene desde octubre (lesión con zona) | Se guarda como `other` con la nota «Lesión (zona): …» y se lee de vuelta como lesión |
| 5 | Plan semanal | Semana de descarga (`deload`) por semana | Lo usa el plan multisemana desde octubre | No se guarda |
| 6 | Plan semanal | Cambio diferido (`pending` con `effective_from`) e historial de versiones | Con Firestore, un cambio a mitad de semana entra el lunes siguiente y queda historial (lo usan los logros de constancia con el plan) | El cambio entra al momento; los logros ven solo el plan vigente |
| 7 | Rutinas | Repeticiones objetivo como rango (`8-10`) | La app admite texto | Se guarda el primer número y se avisa |
| 8 | Rutinas | Objetivos por descenso en series descendentes (peso, repeticiones) | La API solo guarda el número de descensos | Se pierden los objetivos de cada descenso |
| 9 | Rutinas | Más de 4 alternativas por hueco | La app admite hasta 10 | Se guardan las 4 primeras y se avisa |
| 10 | Biblioteca | Descanso por tipo de serie del ejercicio propio | Lo usa el temporizador si la rutina no define el suyo | Se guarda en el dispositivo |
| 11 | Logros | Niveles ya vistos (para no celebrar dos veces) | Hoy está en `users/{uid}/stats/achievements.seen` | Se guarda en el dispositivo |
| 12 | Logros | Catálogo definitivo | Los 6 logros del backend son provisionales; la app tiene 36 niveles | La app los sigue calculando ella |
| 13 | Ajustes | Aviso de fin de descanso, suscripciones Web Push y envío de pruebas | Hoy van por el Worker con el token de Firebase | No disponible con la API; el recordatorio diario se guarda como `internal_reminders_enabled` |
| 14 | Ajustes | Conexión MCP (ChatGPT) | Hoy son tokens y OAuth en Firestore | Por migrar a `/account/mcp-tokens` y `/mcp/zenith` del backend |
| 15 | Ajustes | Copia JSON (exportar e importar) | Es de Firestore | Solo con Firebase |
| 16 | Toda la app | Avisos `resource.changed` de Zenith por Reverb | El módulo Zenith no los emite | Se recarga al recuperar el foco y tras cada escritura propia |
| 17 | Acceso | URL de vuelta de Google por aplicación (`AETHER_GOOGLE_RETURN_URL` es una sola) | Flowt y Zenith en local usan el mismo puerto por defecto (5173) y el mismo retorno | Cambiar el `.env` del backend según la app que se pruebe |
| 18 | Rutinas y plantillas | Listados con el detalle | Los listados son resumidos: una petición por rutina y por plantilla | Caché por `version` en las rutinas |
| 19 | Cardio | Corregir un cardio de hace más de 12 horas | La creación exige `started_at` de las últimas 12 horas; si la corrección aplica la misma regla, falla | Sin comprobar contra el backend |

## Pendiente en esta rama

- Probarlo contra el backend de verdad en el PC (aquí solo hay pruebas unitarias y una prueba en navegador con un backend simulado).
- Comparar cifras (volumen, racha, marcas) con la app en Firebase sobre los mismos datos importados antes de pensar en cambiar el valor por defecto.
- Entreno en curso en el servidor (`/workouts/current`) en vez del borrador local: opcional, no hace falta para el corte.
