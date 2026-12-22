# Zenith Fit

Aplicación de entrenamiento en español: React 19, TypeScript estricto y Vite. La cuenta real vive en **aether-backend** (`/api/v1/zenith`); la app guarda una copia en el dispositivo, funciona sin conexión y envía los cambios al volver la red. La cuenta de ejemplo (`?demo`) sigue funcionando entera en el navegador.

## Con el backend

| Variable de build | Uso |
|---|---|
| `VITE_API_BASE_URL` | Origen de la API, p. ej. `https://api.aetherhub.es`. Vacía en desarrollo: Vite reenvía `/api`, `/sanctum`, `/broadcasting` y `/mcp/` a `VITE_BACKEND_PROXY_TARGET` (por defecto `http://localhost:8000`). |
| `VITE_REVERB_APP_KEY`, `VITE_REVERB_HOST`, `VITE_REVERB_PORT`, `VITE_REVERB_SCHEME` | Tiempo real (Reverb). Sin clave, la app vuelve a leer al volver a la ventana y al recuperar la red. |
| `VITE_XSRF_COOKIE_NAME` | Solo si el backend usa otro nombre de cookie CSRF (sandbox). |
| `VITE_DATA_SOURCE=local` | Opcional: todo en el navegador, sin servidor (pruebas). |

- **Acceso**: Google (redirección al backend en la web; ID token de Credential Manager en Android → `POST /auth/google/id-token`). Si Zenith no está activado para la cuenta, se activa al entrar.
- **Sincronización** (`src/api/sync.ts`): cada cambio deja en una cola persistente la clave de lo que cambió (`workout:<id>`, `plan`, `settings`…). Se envía en orden (ejercicios → rutinas → plantillas → plan → sesiones → peso → días protegidos → ajustes) leyendo el estado del momento, así que varios cambios seguidos del mismo elemento viajan juntos. La app genera los ids (UUID) y el backend los conserva. Ante un conflicto de versión gana el dispositivo; lo que el servidor rechaza queda a la vista en Ajustes → Sincronización.
- **Lectura**: al abrir, al volver a la ventana (cada 30 s como mucho), con cada aviso de tiempo real (solo el recurso que cambió) y desde Sincronización. Lo que tiene un envío pendiente se conserva tal como está en el dispositivo.
- **Logros**: el backend calcula los mismos 33 logros que `src/stat-logic.ts` (prueba de paridad en aether-backend). Los niveles ya celebrados se guardan en `/zenith/achievements/seen`.
- **Avisos**: Web Push con la clave VAPID del backend (`/zenith/push/*`, service worker de la PWA); en Android el fin de descanso es una notificación local.
- **MCP**: consentimiento OAuth en `/mcp-authorize`, tokens personales y conexiones en Ajustes → Aplicaciones y tokens.
- **Salud** (Progreso → Salud): resumen diario de Health Connect que sube la app Android (`/zenith/health/days`), pesajes del reloj o la báscula y entrenos de cardio del reloj. Ver [docs/ANDROID.md](docs/ANDROID.md).

La especificación de la app está en `docs/app/` (`Zenith-Fit.md`, `Cobertura.md`, `Diseno.md`…).

## Abrir y probar la demo


El archivo autónomo `Zenith Fit.html` se puede abrir directamente en Chrome. Para usar los fuentes, instala Node.js 22.12 o posterior, entra en la carpeta del proyecto y ejecuta lo siguiente.

```sh
npm ci
npm run dev
```

Para comparar en escritorio dos vistas móviles, abre `/qa/movil.html` en la dirección que muestra `npm run dev`. La primera usa la cuenta de ejemplo y la segunda, tus rutinas de ese origen. Cada vista mide hasta 390 px de ancho. Los cambios se guardan en la cuenta correspondiente del navegador.

Para compilar un único archivo con JavaScript, estilos, imágenes y fuentes incrustados, ejecuta `npm run build:standalone` (`npm run build` genera la app servida, con PWA). El archivo autónomo aparece en `dist/Zenith Fit.html`. En el servidor local se usa `dist/index.html` junto con `dist/guia/` para cargar las figuras bajo demanda. Puedes servirlo por HTTP con `npm run preview`. Los datos guardados al abrir un archivo y los de un servidor local pertenecen a orígenes diferentes.

Al abrir la aplicación por primera vez verás un espacio vacío. Pulsa **Crear rutina**, escribe un nombre y elige varios ejercicios en orden. Pulsa **Ver ejemplo** en Inicio o **Ver cuenta de ejemplo** en el menú del perfil para abrir en otra pestaña la cuenta ficticia de Álex Martín. La dirección con `?demo` conserva la clave de la primera versión y permite recuperar sus rutinas. La apariencia se comparte entre ambos espacios. Desde el avatar puedes abrir los ajustes, cambiar la escala de esfuerzo o cerrar sesión. El acceso público se puede visitar con `#login`. En la cuenta de ejemplo, en Ajustes → Sincronización y demo puedes empezar con una cuenta vacía, restablecer el ejemplo, simular una desconexión, provocar errores o probar un cambio de versión. Las dos opciones de sustitución de la cuenta piden confirmación.

## Biblioteca y selector

El marcador a la izquierda de **+** guarda el ejercicio en Favoritos. Puedes tocarlo sin seleccionar el ejercicio ni abrir su ficha. Pulsa la imagen para abrir las ilustraciones. El marcador de la ficha está junto a su título. La biblioteca y el selector muestran tandas de 24 ejercicios al desplazarte. Se conservan las selecciones al buscar o filtrar.

## Recorridos de prueba con la cuenta de ejemplo

1. En Inicio pulsa **Empezar sesión**. El número de cada serie abre su tipo, hora, reducciones y borrado. La marca de verificación puede tomar la carga y las repeticiones de referencia. El esfuerzo real se introduce aparte. El botón de ajustes de sesión da acceso a horas, notas y descarte.
2. Vuelve a Inicio con la flecha. Continúa el borrador y prueba el guardado con una reducción incompleta. Complétala y revisa el resultado en Historial.
3. En Rutinas → Planificación semanal, añade un día y aplica el cambio. Descarta la versión pendiente. Mueve luego una sesión entre días conservando el número de asignaciones para comparar el efecto.
4. En Sincronización y demo selecciona **Sin conexión**. Guarda una sesión de cardio y abre **Revisar envío**. Vuelve a **Con conexión** y sincroniza. Con rechazo permanente tendrás que reintentar la subida.
5. Con la misma sesión de fuerza abierta para edición en dos pestañas del mismo origen, cambia una serie en ambas y una nota en una. Guarda primero una pestaña y luego la otra. La segunda conserva la serie local y avisa del conflicto.
6. Abre Progreso para consultar fuerza, cardio y cuerpo. En una pantalla pequeña toca **Buscar ejercicio** para desplegar resultados. En Resumen mensual el selector permite reabrir meses cerrados.
7. Para probar permisos, usa Ajustes → Aplicaciones y tokens → Simular solicitud. El modo de lectura es el inicial. También se admite `#mcp-authorize` y la ruta `/mcp-authorize` al servir la SPA con Vite.
8. Para recuperar datos usa Ajustes → Copia de seguridad. La plantilla de informes «Backup completo» genera un informe destinado a lectura.

## Estructura

| Área | Archivos en `src/` |
|---|---|
| Contrato y ayuda de dominio | `model.ts`, `catalog.ts`, `metrics.ts`, `seed.ts` |
| Persistencia de demostración | `repository.ts`, con carga, escritura, suscripción, cola y estado de dispositivo |
| Coordinación de vistas y sesión | `main.tsx`, `ui.tsx`, `Access.tsx`, `Settings.tsx` |
| Entrenamiento | `Home.tsx`, `logger.tsx`, `log-core.ts` |
| Biblioteca y ciclo | `library.tsx`, `routines.tsx`, módulos `plan-*` |
| Registros | `History.tsx`, `Weight.tsx`, `chart.tsx` |
| Análisis | `stats.tsx`, `stat-logic.ts`, `stat-chart.tsx` |
| Informes y copias | `reports.tsx` y módulos `report-*` |

Las vistas reciben datos y funciones de actualización. El repositorio simula cuenta y dispositivo dentro de una misma clave de almacenamiento, con una marca independiente para recordar el acceso. Al sustituirlo por un servicio remoto harán falta un adaptador asíncrono, identidad y resolución de permisos en servidor, migración de esquemas y verificación de los flujos de sincronización. No hay peticiones de red en la ejecución del HTML.

## Comprobaciones

```sh
npm test
npm run build
npm run test:flows
npm run test:mobile
npm run test:revision
node qa/favorite.mjs
node qa/scroll.mjs
npm run captures
npm run test:a11y
npm run test:e2e
```

`npm run test:e2e` lanza la suite de Playwright de `e2e/` contra la app servida (la del VPS, en modo API): sin sesión simula el backend con 401 y el resto lo recorre con la demo, en escritorio y móvil. Antes, `npx playwright install chromium`. Las pruebas de `qa/` usan el HTML portátil: compílalo con `VITE_DATA_SOURCE=local npm run build:standalone` para que `test:revision` encuentre la cuenta vacía. El workflow `E2E` ejecuta ambas en cada pull request.

Las pruebas visuales y de flujo necesitan Google Chrome instalado. Playwright lo abre en perfiles temporales. Si prefieres otro canal local compatible, configura la variable `BROWSER`. `qa/capture.mjs` admite una lista de vistas y otra de anchos separadas por comas. Ejemplo de ejecución acotada, `node qa/capture.mjs home,strength 390,1440`. La carpeta `artifacts/` recibe las capturas y los resultados de axe. Se usa el horario de Madrid.

## Límites deliberados

Los nombres y datos son ficticios. La biometría, Google, MCP, Strava, las notificaciones push y la nube son simulaciones. El bloqueo es una demostración de interacción, sin cifrado del historial. Los tokens carecen de validez fuera de la aplicación. Usa únicamente datos de prueba. No se ha desplegado ningún servicio ni verificado compatibilidad con el formato privado de una instalación real.

Para la revisión pendiente en teléfonos físicos, consulta [PENDIENTE.md](PENDIENTE.md). Consulta `Cobertura.md` para el desglose funcional, `Diseno.md` para el sistema visual y `Recursos.md` para la procedencia de las imágenes.
