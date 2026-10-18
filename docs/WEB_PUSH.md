# Recordatorios Web Push

El móvil recibe los recordatorios desde el cron del Worker, incluso con la página cerrada.
El service worker generado por Workbox importa `public/push-sw.js`; no se usa FCM.

## Configuración pendiente

- Sustituir `REPLACE_WITH_VAPID_PUBLIC_KEY` en `src/utils/pushConfig.js` y en `wrangler.json` por la misma clave pública base64url.
- Configurar `VAPID_PRIVATE_KEY` como secreto del Worker: solo el escalar `d` base64url. No incluirlo en el frontend.
- `VAPID_SUBJECT` ya es `https://zenithfit-gym.web.app` y `FIREBASE_WEB_API_KEY` coincide con `src/firebase.js`.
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
La validación local usó una precarga temporal en `node_modules/.cache/push-validation/preload.cjs` que omite solo ese descubrimiento,
`--configLoader native` y el pool `threads`. No se cambió ningún fichero de configuración del proyecto para esta adaptación.
El test previo de `stdioProxy.test.js` que usa `spawnSync` sigue bloqueado por el sandbox, y `npm run test:rules`
no puede lanzar `java -version` desde Firebase CLI. Hay que repetir ambos checks fuera del sandbox.

Resultado local final: 355 tests correctos, 49 omitidos (reglas sin emulador) y 1 fallo previo en el subproceso stdio.
Los 55 tests nuevos que no requieren emulador pasan. ESLint: 0 errores y 1 advertencia previa en `WorkoutMergeModal.jsx`.
El build de Vite genera `dist/sw.js` y `dist/push-sw.js` correctamente, con el aviso de tamaño de bundle existente.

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
