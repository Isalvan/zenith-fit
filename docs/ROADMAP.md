# Roadmap técnico

Las issues de GitHub son la fuente de verdad operativa. Este documento agrupa el orden recomendado.

## P0 — Bloqueantes

1. Revocar y eliminar la credencial Context7 versionada.
2. Sustituir cuentas de servicio distribuidas por un backend autenticado para el MCP.
3. Corregir la autorización de propietario en `update_routine`.
4. Actualizar y depurar dependencias vulnerables.

## P1 — Antes de ampliar usuarios

- App Check, límites de abuso, presupuestos y alertas.
- Esquemas estrictos de Firestore Rules.
- Tokens MCP con hash, expiración y scopes.
- Paginación y límites en herramientas MCP.
- Controles frente a contenido no confiable y prompt injection.
- CI y pruebas de autorización.

## P2 — Endurecimiento

- Política y limpieza de persistencia local.
- CSP y cabeceras HTTP.
- Higiene Git y prevención automática de secretos.
- Documentación legal de privacidad.

## P3 — Mantenimiento

- Eliminar `shell=True` innecesario.
- Corregir mensajes de autenticación.
- Eliminar URLs localhost del build.
- Separar el correo personal del soporte del proyecto.

## Criterio de salida para el MCP público

El MCP solo debería considerarse apto para distribución cuando:

- Ningún usuario necesite credenciales administrativas.
- La identidad y los scopes se verifiquen en backend.
- Existan pruebas negativas entre usuarios.
- Las escrituras requieran autorización y confirmación.
- Haya límites, auditoría, revocación e incident response.
- No existan vulnerabilidades críticas o altas alcanzables conocidas.
