# Plan histórico: baseline de Firestore Rules

> Estado: completado como baseline, con trabajo posterior pendiente.

## Implementación original

1. Sustituir Test Mode por reglas con autenticación y propiedad.
2. Proteger colecciones por UID o `userId`.
3. Denegar rutas no declaradas.
4. Desplegar y archivar la sesión.

## Verificación disponible entonces

La sesión histórica documentó validación manual/sintáctica, pero no conserva evidencia de una suite del emulador. No debe describirse como prueba exhaustiva.

## Seguimiento actual

- Validación estricta de esquemas.
- Tests automatizados multiusuario.
- App Check y controles de abuso.
- Autorización independiente para el backend/MCP.
- Revisión de reglas desplegadas frente al repositorio.

El seguimiento operativo vive en GitHub Issues y [`../../ROADMAP.md`](../../ROADMAP.md).
