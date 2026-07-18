# Despliegue

## Principios

- Desplegar desde una rama revisada y un commit identificable.
- No desplegar si lint, build o las pruebas aplicables fallan.
- Separar desarrollo y producción.
- No introducir secretos en el repositorio o el bundle del navegador.
- Probar reglas antes de desplegarlas.

## Build

```bash
npm ci
npm run lint
npm run build
npm run preview
```

El artefacto estático se genera en `dist/`.

## Firebase Hosting

```bash
firebase login
firebase use <project-id>
firebase deploy --only hosting
```

Antes de producción, verifica:

- Proyecto seleccionado.
- Dominios autorizados de Authentication.
- Proveedores de autenticación necesarios.
- App Check y su modo de enforcement.
- Cabeceras HTTP.
- Presupuestos, alertas y cuotas.
- Ausencia de URLs `localhost` en el bundle.

## Firestore

```bash
npm run deploy:rules
```

No despliegues reglas basándote solo en una lectura manual. La dirección objetivo es ejecutar tests con Firebase Emulator Suite para propietarios, otros usuarios, anónimos, campos inválidos y límites.

Los índices se despliegan por separado cuando cambien:

```bash
firebase deploy --only firestore:indexes
```

## Rollback

- Hosting: conserva el release anterior en Firebase Hosting para restaurarlo.
- Reglas: versiona cada cambio y vuelve a desplegar el archivo previamente validado.
- Datos: evita migraciones irreversibles; realiza backup y usa procesos idempotentes.
- Credenciales: la respuesta a una exposición es revocar y rotar, no solo revertir Git.

## MCP

No existe actualmente un despliegue público aprobado del MCP. No distribuyas cuentas de servicio. El componente solo puede utilizarse de forma experimental por el propietario hasta completar el backend autenticado y los controles descritos en `docs/SECURITY.md`.

## Checklist posterior

- Cargar la aplicación desde cero y como PWA instalada.
- Probar autenticación y cierre de sesión.
- Crear, editar y borrar un entrenamiento propio.
- Confirmar que un usuario no puede acceder a datos ajenos.
- Revisar consola, errores y métricas de Firebase.
- Verificar cabeceras y service worker.
- Confirmar que el commit desplegado coincide con el aprobado.
