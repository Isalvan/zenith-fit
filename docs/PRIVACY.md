# Privacidad y almacenamiento local

Zenith Fit procesa información personal de entrenamiento. Este documento describe el comportamiento técnico observado; no constituye por sí solo una política legal de privacidad.

## Datos tratados

Según las funciones utilizadas, pueden almacenarse:

- Identidad básica proporcionada por Google.
- Perfil, fecha de nacimiento y preferencias.
- Entrenamientos, pesos, repeticiones, RPE y notas.
- Rutinas, planificación semanal y ejercicios personalizados.
- Peso corporal, estadísticas, logros y récords.
- Identificadores y metadatos de tokens MCP; los bearer tokens no se conservan en documentos legibles por el cliente.

## Ubicaciones

- Firestore: fuente de verdad remota.
- IndexedDB: caché persistente de Firestore.
- Cache Storage: recursos de la PWA.
- `localStorage`: borradores de entrenamientos y configuración puntual.

Cerrar sesión no equivale necesariamente a borrar todos los datos locales. Debe existir un flujo específico de “cerrar sesión y borrar datos de este dispositivo”.

## Reglas de diseño

- Minimizar los datos guardados.
- No almacenar bearer tokens en documentos legibles por el cliente.
- Separar borradores por UID y establecer caducidad.
- Permitir descartar borradores y limpiar el dispositivo.
- No incluir información personal en logs, analytics o errores.
- Evitar exportar credenciales junto con datos de fitness.
- Documentar cualquier integración externa antes de activarla.

## Dispositivos compartidos

En un navegador compartido, otro usuario con acceso al mismo perfil podría inspeccionar almacenamiento local. Hasta implementar el borrado completo, utiliza un perfil separado del navegador y evita generar tokens MCP en dispositivos compartidos.

## Exportación y eliminación

Las funciones de exportación deben incluir datos del usuario, no secretos técnicos. La eliminación remota y local debe tratarse como flujos separados y verificables.

Antes de un lanzamiento público debe publicarse una política legal que describa responsable, finalidades, base jurídica, proveedores, retención, transferencias y derechos aplicables.
