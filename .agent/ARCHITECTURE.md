# Herramientas auxiliares de `.agent`

La carpeta `.agent/` contiene agentes, skills, datos de referencia, scripts y workflows genéricos que pueden asistir durante el desarrollo. **No forma parte de la aplicación desplegada ni define la arquitectura de Zenith Fit.**

La documentación del producto vive en:

- [`../README.md`](../README.md)
- [`../docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md)
- [`../docs/DEVELOPMENT.md`](../docs/DEVELOPMENT.md)
- [`../docs/SECURITY.md`](../docs/SECURITY.md)

## Estructura

```text
.agent/
├─ agents/       roles auxiliares
├─ skills/       guías de dominio genéricas
├─ workflows/    procedimientos para herramientas compatibles
├─ rules/        instrucciones auxiliares
├─ scripts/      validadores y utilidades
└─ .shared/      datasets de apoyo
```

## Reglas de uso

- No confiar en recuentos históricos de agentes o skills; consulta el árbol actual.
- No asumir que una capacidad descrita aquí está implementada en Zenith Fit.
- Revisar scripts antes de ejecutarlos y no concederles secretos innecesarios.
- No versionar configuraciones locales con tokens.
- Los scripts no sustituyen lint, build, tests de emulador ni revisión humana.
- No publicar resultados como garantías de seguridad.

## Validadores

Los scripts de `.agent/scripts/` pueden proporcionar señales auxiliares. Su cobertura y dependencias deben verificarse antes de integrarlos en CI. Un resultado limpio no demuestra ausencia de vulnerabilidades.

## Seguridad

`.agent/mcp_config.json` y configuraciones equivalentes no deben contener valores reales. Utiliza variables de entorno o un almacén de secretos local y sigue [`../SECURITY.md`](../SECURITY.md).
