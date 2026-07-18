# Roadmap

GitHub Issues es la fuente de verdad para planificación y seguimiento. Este documento resume las líneas de evolución del producto.

## Base completada

- Autenticación y aislamiento multiusuario.
- Validación estricta de documentos Firestore.
- App Check y controles contra abuso.
- Backend autenticado para el MCP.
- Tokens MCP revocables y limitados por scopes.
- Paginación y límites de entrada/salida.
- Protección de almacenamiento local y exportaciones.
- CSP, cabeceras HTTP y prevención de secretos.
- CI con pruebas de autorización y auditorías de dependencias.

## Próximas líneas

### Experiencia de entrenamiento

- Recuperación de sesiones con control de dispositivo y caducidad.
- Mejoras en planificación, cardio y progresión.
- Estadísticas derivadas idempotentes y explicables.
- Exportaciones visuales accesibles.

### Plataforma

- Observabilidad y métricas operativas.
- Estrategia formal de versiones y migraciones.
- Mejoras de rendimiento y tamaño del bundle.
- Internacionalización.
- Cobertura E2E de los flujos principales.

### Integraciones

- Ampliación controlada del MCP.
- Integraciones externas mediante OAuth y permisos mínimos.
- Webhooks o sincronizaciones idempotentes con trazabilidad.

## Criterios para nuevas funcionalidades

Una funcionalidad nueva debe definir problema, datos, permisos, límites, pruebas, observabilidad, migración, rollback y documentación antes de considerarse terminada.
