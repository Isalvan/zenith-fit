# Diseño histórico: baseline de seguridad Firestore

> Documento histórico. Describe el primer paso para abandonar Test Mode; no representa el nivel de seguridad objetivo ni sustituye [`../../SECURITY.md`](../../SECURITY.md).

## Problema original

Firestore estaba en Test Mode. La primera corrección debía denegar por defecto y separar documentos mediante UID o `userId`.

## Baseline implementado

- `user_settings/{uid}` y `weekly_plans/{uid}` protegidos por el UID de la ruta.
- `workouts`, `routines`, `custom_exercises`, `weekly_templates` y `personalBests` ligados a `userId`.
- `weight_logs/{uid}` y subcolección de entradas ligados al UID.
- `users/{uid}/stats/**` ligado al UID.
- Denegación por defecto.

## Limitaciones detectadas posteriormente

La auditoría de julio de 2026 confirmó que el baseline no era suficiente:

- Validación superficial de campos, tipos, rangos y tamaños.
- Operaciones que no aplican el helper general.
- Falta de App Check y límites contra abuso.
- Ausencia de tests de reglas con identidades múltiples.
- Firebase Admin del MCP omite por completo estas reglas.

## Diseño objetivo

1. Allowlist de campos por colección y operación.
2. Propietario inmutable.
3. Límites de strings, arrays y números.
4. Tests de propietario, otro usuario y anónimo.
5. Backend autorizado para operaciones que Rules no puede limitar adecuadamente.
6. App Check, monitorización, cuotas y alertas.

Consulta [`../../DATA_MODEL.md`](../../DATA_MODEL.md), [`../../SECURITY.md`](../../SECURITY.md) y las issues P0/P1.
