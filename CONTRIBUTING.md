# Contribuir a Zenith Fit

## Antes de empezar

- Busca una issue existente.
- Para cambios grandes, acuerda primero alcance y modelo de datos.
- No incluyas secretos ni datos reales de usuarios.
- Mantén cada PR enfocado en una sola causa raíz.

## Preparación

```bash
npm ci
npm run dev
```

Para el MCP:

```bash
cd zenith-mcp
npm ci
```

## Ramas y commits

Utiliza nombres descriptivos como:

- `fix/owner-check-routines`
- `docs/architecture`
- `feat/workout-pagination`

Los mensajes pueden seguir Conventional Commits: `fix:`, `feat:`, `docs:`, `test:`, `chore:` y `security:`.

## Validación

Como mínimo:

```bash
npm run lint
npm run build
```

Ejecuta también pruebas manuales del flujo afectado. Los cambios de Firebase deben probar propietario, otro usuario y usuario anónimo mediante emuladores cuando la infraestructura esté disponible.

## Pull requests

Incluye:

- Problema y objetivo.
- Solución y alternativas descartadas.
- Riesgos de seguridad, privacidad y compatibilidad.
- Evidencia de pruebas.
- Capturas para cambios visuales.
- Migración y rollback si cambian datos.
- Issues relacionadas.

No mezcles actualizaciones masivas de dependencias con cambios funcionales sin necesidad.

## Seguridad

No publiques vulnerabilidades explotables, tokens o información personal en una issue. Sigue [`SECURITY.md`](SECURITY.md).

## Documentación

Actualiza el documento canónico correspondiente en `docs/`. Los archivos históricos bajo `docs/maestro/state/archive/` deben conservar el contexto de la época y enlazar al estado actual cuando sea necesario.
