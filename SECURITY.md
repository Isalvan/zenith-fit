# Política de seguridad

## Versiones mantenidas

El proyecto está en desarrollo activo y no publica todavía una matriz formal de versiones soportadas. Los arreglos se aplican sobre la rama por defecto.

## Reportar una vulnerabilidad

No abras una issue pública si el informe contiene:

- Secretos o credenciales.
- Datos de usuarios.
- Un bypass de autorización reproducible.
- Ejecución de código o acceso administrativo.
- Instrucciones que faciliten explotación inmediata.

Utiliza **GitHub Private Vulnerability Reporting** desde la pestaña Security del repositorio. Si el formulario no está disponible, abre una issue sin detalles sensibles solicitando habilitar un canal privado; no incluyas la vulnerabilidad, datos personales ni credenciales en esa issue.

Incluye:

- Componente y commit afectados.
- Prerrequisitos.
- Impacto observado.
- Reproducción mínima y segura.
- Mitigación sugerida.
- Si se accedió accidentalmente a datos reales.

## Respuesta esperada

El mantenimiento intentará confirmar recepción, clasificar severidad, contener el riesgo y coordinar una corrección. Los tiempos dependen de disponibilidad y criticidad; este documento no establece un SLA contractual.

## Alcance prioritario

- Firestore Rules y aislamiento entre usuarios.
- Firebase Authentication y App Check.
- Backend/MCP y cuentas de servicio.
- Tokens, exportaciones y almacenamiento local.
- Dependencias y cadena de suministro.
- Hosting, service worker y cabeceras.

## Divulgación

Espera confirmación antes de publicar detalles. Tras corregir, puede publicarse un advisory sin secretos ni datos personales.

Consulta [`docs/SECURITY.md`](docs/SECURITY.md) para el modelo técnico y las limitaciones conocidas.
