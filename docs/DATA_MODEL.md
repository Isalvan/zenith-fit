# Modelo de datos de Firestore

Este documento describe el modelo observado en el código y las reglas actuales. No sustituye `firestore.rules`; cualquier discrepancia debe corregirse antes del despliegue.

## Propiedad

Existen dos patrones:

1. **Documento identificado por UID**: la ruta contiene el UID autenticado.
2. **Documento con `userId`**: el documento almacena el propietario y las consultas filtran por ese campo.

El propietario debe fijarse al crear y permanecer inmutable.

## Colecciones

| Ruta | Propiedad | Uso |
| --- | --- | --- |
| `user_settings/{uid}` | ID = UID | Perfil, preferencias y configuración |
| `weekly_plans/{uid}` | ID = UID | Plan semanal activo |
| `weekly_templates/{templateId}` | `userId` | Plantillas semanales |
| `users/{uid}` | ID = UID | Datos del usuario |
| `users/{uid}/stats/{document}` | UID de la ruta | Logros y estadísticas derivadas |
| `workouts/{workoutId}` | `userId` | Sesiones de fuerza y cardio |
| `routines/{routineId}` | `userId` | Rutinas reutilizables |
| `custom_exercises/{exerciseId}` | `userId` | Ejercicios creados por el usuario |
| `personalBests/{pbId}` | `userId` | Récords personales |
| `weight_logs/{uid}` | ID = UID | Contenedor del registro de peso |
| `weight_logs/{uid}/entries/{entryId}` | UID de la ruta | Pesos por fecha |

## Workouts

Un entrenamiento contiene normalmente:

- `userId`
- `name`
- `createdAt` y `updatedAt`
- `startTime`, `endTime` y `notes`
- tipo de sesión cuando corresponde
- `exercises[]`
  - `name`, `muscle`, `type`
  - `sets[]`: `weight`, `reps`, `rpe`, `setType`

Las reglas objetivo deben limitar número de ejercicios, series, longitudes y rangos numéricos. El documento completo debe permanecer por debajo del límite de Firestore.

## Índices

`firestore.indexes.json` define consultas de `workouts` por:

- `userId` ascendente + `createdAt` ascendente.
- `userId` ascendente + `createdAt` descendente.

## Migraciones

Firestore no impone un esquema automáticamente. Para cambios incompatibles:

1. Añade una versión de documento cuando sea necesario.
2. Haz que el lector tolere temporalmente la versión anterior.
3. Migra mediante un proceso controlado e idempotente.
4. No ejecutes migraciones administrativas desde clientes finales.
5. Actualiza reglas e índices antes de activar la nueva escritura.
6. Documenta rollback y métricas de verificación.

## Datos derivados

Estadísticas, logros y récords derivados deben actualizarse de forma transaccional o poder reconstruirse de manera idempotente. Evita mantener dos colecciones como fuentes de verdad para el mismo concepto.
