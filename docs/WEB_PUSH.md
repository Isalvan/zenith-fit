# Recordatorios Web Push

El móvil recibe los recordatorios desde el cron del Worker, incluso con la página cerrada.
El service worker generado por Workbox importa `public/push-sw.js`; no se usa FCM.

## Configuración

- Mantener la configuración VAPID existente del cliente. Configurar los valores del Worker mediante secretos, sin copiar claves a nuevos ficheros versionados.
- `VAPID_PRIVATE_KEY`: solo el escalar `d` base64url; nunca incluirlo en el frontend.
- `FIREBASE_WEB_API_KEY` se configura como secreto para verificar los ID tokens mediante `accounts:lookup`.
- Configurar `VITE_PUSH_API_URL` con el origen HTTPS real de `zenith-mcp`, sin `/mcp`, o completar la constante `PUSH_API_URL`.
  El repositorio solo contiene `https://zenith-mcp.<tu-subdominio>.workers.dev` en `zenith-mcp/README.md` y URLs ficticias en tests.
  El valor por defecto es `REPLACE_WITH_PUSH_API_URL` para no dirigir tokens a un servidor supuesto.
- Publicar las reglas, el Worker y la app mediante el proceso habitual. Esta implementación no realiza despliegues ni genera claves.

## Comportamiento

Al activar, se pide permiso, se guarda la suscripción del dispositivo y se persisten los ajustes con la zona horaria del navegador.
Al guardar preferencias también se actualiza la zona. Al iniciar sesión se vuelve a sincronizar una vez si el permiso sigue concedido.
El identificador del dispositivo son los primeros 40 caracteres hexadecimales del SHA-256 del endpoint.

El cron consulta usuarios con `notificationEnabled == true` cada cinco minutos. Usa `Europe/Madrid` si falta la zona,
todos los días si no hay lista y una ventana de diez minutos desde la hora configurada, con el final excluido.
Una lista de días vacía desactiva los envíos. Las horas mal formadas se ignoran; una zona inválida produce un error aislado a ese usuario.
El estado diario se guarda en `notification_state`, sin añadir campos de servidor a `user_settings`.
Después de intentar todos los dispositivos se marca la fecha, incluso si no quedan suscripciones o todos fallan,
siguiendo la política de un intento diario. Los errores que impiden completar la consulta de un usuario no lo marcan.
Las respuestas 404/410 eliminan el dispositivo. Un error de envío o limpieza no detiene los demás dispositivos ni usuarios.

`POST /push/test` verifica el Firebase ID token mediante `accounts:lookup`, envía a todos los dispositivos de ese uid
y devuelve `{ sent, failed, removed }`, sin modificar el estado del recordatorio. CORS permite la app y `http://localhost:5199`.

## Verificación

### Alarma de descanso

`user_settings.restPushEnabled` es un booleano independiente de `notificationEnabled` (recordatorio diario).
«Avisar al terminar el descanso» pide permiso y registra el dispositivo. La suscripción solo se elimina cuando
ambos interruptores quedan apagados; «Enviar prueba» aparece si cualquiera está activo.
Al iniciar sesión, la suscripción se sincroniza también si solo está habilitado el descanso.

El binding `REST_ALARM` selecciona una instancia `RestAlarm` por `idFromName(uid)`. La migración `v1` usa
`new_sqlite_classes`, compatible con el plan gratuito. Las llamadas internas usan `stub.fetch`; no hay rutas
públicas directas al objeto. `resolveDb` es compartido con el Worker. El cron diario y el cifrado no cambian.

- `POST /push/rest`: `{ idToken, fireAt, exerciseName?, targetSeconds? }`; `fireAt` debe estar entre
  cinco segundos y quince minutos desde la recepción (límites incluidos). El nombre se recorta a 120 caracteres;
  el objetivo opcional admite segundos entre 0 y 900. Devuelve `{ scheduled: true, fireAt }`.
- `POST /push/rest/cancel`: `{ idToken }`; devuelve `{ cancelled: true }`.
- Ambas rutas comparten verificación Firebase, CORS y limitador por IP con `/push/test`.

El cliente usa `completedAt + targetSeconds * 1000`, debounce de 800 ms, token actual y `keepalive: true`.
Solo programa con el ajuste activo, permiso concedido y una suscripción existente. No programa al editar rutinas.
Modificar el objetivo reprograma; si quedan menos de cinco segundos, cancela. Borrar reps recupera el descanso
anterior vigente o cancela si ya no hay ninguno. Descartar el descanso, guardar o descartar el entreno cancela.
Salir del registro conserva la alarma. La restauración espera a cargar el borrador y los ajustes antes de actuar.
Una marca por uid en `sessionStorage` evita repetir el mismo `fireAt` tras recargar; el storage bloqueado se tolera.
Las operaciones se serializan para que una cancelación siga a cualquier programación ya en vuelo.
Los errores solo generan un aviso genérico en consola y no bloquean el registro.

La alarma envía `zenith-rest` a los dispositivos del usuario y elimina sus datos después del envío.
Sin ejercicio utiliza el texto genérico. Los logs JSON no incluyen endpoints ni claves. Si falla la consulta,
conserva los datos y propaga el error para permitir los reintentos de Cloudflare.
El service worker muestra el aviso también con ventanas abiertas, con `renotify: true` y vibración `[200, 100, 200]`.

La hora se programa con precisión de milisegundos, sin esperar al cron. No es una garantía de entrega al segundo:
[Cloudflare documenta posibles retrasos por mantenimiento o failover](https://developers.cloudflare.com/durable-objects/api/alarms/),
y Web Push depende además de la red y del sistema operativo. Las alarmas tienen ejecución al menos una vez;
un fallo entre el envío y el borrado puede repetir la notificación (el tag agrupa los avisos).

Los tests `restAlarm`, `restPushRoutes`, `restPush` y `useRestPush` simulan storage, alarma, fetch y reloj.
Las pruebas de ajustes, sincronización, service worker y reglas cubren el nuevo booleano y los dos interruptores.
Validar también `npx wrangler deploy --dry-run` antes del despliegue habitual; esta tarea no despliega.

`webPush.test.js` compara byte a byte el cuerpo completo con el vector del apéndice A de
[RFC 8291](https://www.rfc-editor.org/rfc/rfc8291#appendix-A), usando su salt y clave efímera conocidos.
También verifica la firma JWT con la clave pública mediante WebCrypto y comprueba las cabeceras del envío.
El cuerpo base64url del RFC decodifica a 144 bytes, aunque su ejemplo HTTP anuncia `Content-Length: 145`.

Los tests adicionales cubren cron con reloj inyectado, días, zonas, cambio de hora, duplicados,
caducidad, aislamiento de fallos, lookup, CORS, limitación por IP, permisos, ajustes, hook, SW y suscripciones del cliente.
Los tests de reglas requieren el emulador.

```sh
npx vitest run
npm run test:rules
npx eslint .
npx vite build
```

En el sandbox de Windows, Vite intenta ejecutar `net use` para descubrir unidades de red y falla con `spawn EPERM`.
La validación local usó una precarga temporal en `node_modules/.cache/rest-validation/preload.cjs` que omite solo ese descubrimiento,
`--configLoader native` y el pool `threads`. No se cambió ningún fichero de configuración del proyecto para esta adaptación.
El test previo de `stdioProxy.test.js` que usa `spawnSync` sigue bloqueado por el sandbox, y `npm run test:rules`
no puede lanzar `java -version` desde Firebase CLI. Hay que repetir ambos checks fuera del sandbox.

La instalación con `npm ci` no pudo completarse: faltan paquetes en la caché y la red rechaza las conexiones.
Para ejecutar los checks se copiaron dependencias locales ya instaladas al `node_modules` del worktree,
sin modificar manifiestos ni lockfiles (Vitest 4.1.11, Vite 8.3.0). Repetir con `npm ci` en el entorno habitual.
Los ocho ficheros de pruebas de push afectados pasan: 69 tests. Las reglas añaden un test que requiere emulador.
Suite completa: 409 correctos, 50 omitidos y el fallo previo del subproceso `stdioProxy` por el sandbox.
ESLint: 0 errores y 1 advertencia previa en `WorkoutMergeModal.jsx`.
El build de Vite genera `dist/sw.js` y `dist/push-sw.js` correctamente, con el aviso de tamaño de bundle existente.
Wrangler no estaba disponible en el worktree; `npx --offline wrangler deploy --dry-run` falló por caché incompleta.
El ejecutable disponible en la caché global tampoco pudo arrancar: `spawn EPERM`. No se ha validado el dry-run del DO.

## Ficheros modificados o creados

- Cifrado: `src/mcp/webPush.js` y `src/mcp/__tests__/webPush.test.js`.
- Servidor: `src/mcp/pushReminders.js`, `src/mcp/worker.js`, `src/mcp/__tests__/pushReminders.test.js` y `wrangler.json`.
- Reglas: `firestore.rules` y `src/utils/__tests__/firestoreRules.test.js`.
- SW: `public/push-sw.js`, `vite.config.js` y `src/mcp/__tests__/pushServiceWorker.test.js`.
- Cliente: `src/utils/pushConfig.js`, `src/utils/pushSubscription.js`, `src/hooks/useNotifications.js`, `src/App.jsx`,
  `src/components/ExportView.jsx` y `src/components/settings/UserProfileSettings.jsx`.
- Tests del cliente: `src/utils/__tests__/pushSubscription.test.js`, `src/hooks/__tests__/useNotifications.test.js`
  y `src/components/__tests__/PushSettings.test.jsx`.
- Configuración y documentación: `.env.example` y este fichero.
- Alarma: `src/mcp/restAlarm.js`, `src/mcp/resolveDb.js`, `src/utils/restPush.js`, `src/hooks/useRestPush.js`.
- Pruebas de descanso: `src/mcp/__tests__/restAlarm.test.js`, `src/mcp/__tests__/restPushRoutes.test.js`,
  `src/utils/__tests__/restPush.test.js`, `src/hooks/__tests__/useRestPush.test.js`,
  `src/components/__tests__/WorkoutRestPush.test.jsx`.
