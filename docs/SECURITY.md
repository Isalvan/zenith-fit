# Seguridad

Este documento describe el modelo técnico de seguridad. Para comunicar una vulnerabilidad, consulta el [`SECURITY.md` de la raíz](../SECURITY.md).

## Modelo de confianza

- El navegador y los clientes MCP se consideran no confiables.
- Las validaciones React mejoran la experiencia, pero no autorizan operaciones.
- Firestore Rules protegen el acceso directo del cliente.
- Las operaciones administrativas se ejecutan únicamente en infraestructura controlada.
- Imports, nombres, notas y respuestas externas se tratan como datos no confiables.

## Identidad y autorización

- Firebase Authentication gestiona la identidad web.
- App Check reduce solicitudes de clientes no autorizados.
- El UID se deriva de la identidad verificada, nunca de un parámetro libre.
- Las reglas y el backend comprueban el propietario antes de leer o escribir.
- `userId` y los campos de propiedad son inmutables.
- Las actualizaciones utilizan allowlists de campos y operaciones atómicas cuando existe riesgo de carrera.

## Validación y abuso

Las escrituras validan:

- Campos obligatorios y permitidos.
- Tipos y enums.
- Longitud de strings.
- Número de ejercicios y series.
- Rangos de pesos, repeticiones, tiempos y esfuerzo.
- Fechas y timestamps.

App Check, rate limiting, paginación, cuotas, presupuestos y alertas reducen abuso y consumo inesperado.

## MCP

- El cliente nunca recibe cuentas de servicio ni credenciales IAM.
- Los tokens MCP se generan con entropía criptográfica suficiente.
- El servidor conserva únicamente un hash del bearer token.
- Cada token tiene identificador, scopes, caducidad, última actividad y estado de revocación.
- Lectura y escritura se autorizan por separado.
- Las escrituras requieren propietario válido y confirmación cuando corresponde.
- Los resultados estructurados separan instrucciones del sistema y contenido no confiable.

## Secretos

Nunca versionar:

- Cuentas de servicio Firebase.
- Bearer tokens MCP.
- Tokens de depuración de App Check.
- API keys privadas de terceros.
- Archivos `.env` con valores reales.
- Claves PEM o credenciales cloud.

Los secretos se almacenan en el gestor correspondiente, se rotan y se limitan al entorno necesario. Secret scanning y push protection cubren commits nuevos.

## Dependencias y cadena de suministro

Los dos árboles se auditan de forma independiente:

```bash
npm audit --omit=dev
cd zenith-mcp
npm audit
```

Las actualizaciones automáticas se agrupan y revisan. No se utiliza `npm audit fix --force` sin analizar cambios incompatibles. El pipeline bloquea secretos y vulnerabilidades críticas o altas que incumplan la política del proyecto.

## Navegador y privacidad

- CSP restringe scripts, conexiones, framing y objetos.
- Hosting añade `nosniff`, Referrer-Policy y Permissions-Policy.
- El cierre de sesión ofrece borrado de datos locales.
- Los borradores se separan por usuario, tienen versión y caducidad.
- Exportaciones y logs excluyen credenciales.

## Verificación continua

El pipeline ejecuta lint, build, auditoría de dependencias, escaneo de secretos y pruebas de autorización. Firebase Emulator Suite cubre propietario, otro usuario, anónimo, campos inválidos y límites.

Ningún control aislado demuestra ausencia total de vulnerabilidades. Los cambios sensibles requieren revisión y pruebas proporcionales al riesgo.

## Respuesta a incidentes

1. Contener y revocar credenciales afectadas.
2. Preservar evidencia sin trasladar secretos a issues públicas.
3. Determinar alcance en accesos, logs, clones y backups.
4. Corregir la causa raíz.
5. Rotar credenciales relacionadas.
6. Validar, desplegar y monitorizar.
7. Documentar acciones preventivas.

Eliminar un secreto del historial no sustituye su revocación.
