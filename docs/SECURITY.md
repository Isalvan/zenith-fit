# Arquitectura y estado de seguridad

Este documento explica los controles técnicos. Para reportar una vulnerabilidad, consulta el [`SECURITY.md` de la raíz](../SECURITY.md).

## Modelo de confianza

- El navegador no es confiable.
- Las validaciones React son experiencia de usuario, no autorización.
- Firestore Rules protegen el acceso directo del cliente.
- Firebase Admin omite esas reglas y solo puede ejecutarse en infraestructura confiable.
- Los JSON importados, nombres, notas y otros textos se consideran datos no confiables.

## Controles existentes

- Autenticación Firebase.
- Reglas con separación básica por UID o `userId`.
- Denegación por defecto de rutas no declaradas.
- React escapa los strings renderizados normalmente.
- El repositorio no debe contener cuentas de servicio.

## Limitaciones conocidas

La auditoría estática de julio de 2026 identificó, entre otros:

- Credencial Context7 versionada que debe revocarse y eliminarse.
- Arquitectura MCP basada en Firebase Admin y cuentas de servicio.
- Falta de autorización de propietario en `update_routine`.
- Dependencias con advisories críticos y altos.
- Ausencia visible de App Check y controles completos contra abuso.
- Validación de esquema insuficiente en Firestore Rules.
- Tokens MCP permanentes, sin hash, expiración ni scopes.
- Consultas MCP sin límites suficientes.
- Persistencia local de datos sensibles.
- Falta de CSP, cabeceras y pruebas de seguridad continuas.

Consulta las issues abiertas por prioridad. No presentes el sistema como apto para un MCP público o multiusuario hasta resolver los P0 y validar los P1 relevantes.

## Secretos

Nunca versionar:

- Cuentas de servicio Firebase.
- Tokens MCP reales.
- Tokens de App Check para depuración.
- API keys privadas de terceros.
- Archivos `.env` con valores reales.
- Claves PEM, certificados privados o credenciales cloud.

La configuración web de Firebase identifica el proyecto pero no concede por sí sola acceso autorizado. Debe restringirse a las APIs necesarias y acompañarse de reglas, App Check y monitorización.

## Autorización

Toda operación debe:

1. Verificar una identidad autenticada.
2. Derivar el UID desde la identidad, no desde entrada del cliente.
3. Comprobar el propietario del recurso antes de leer o escribir.
4. Impedir cambios del propietario.
5. Aplicar allowlists de campos, tipos, tamaños y rangos.
6. Registrar denegaciones sin guardar tokens ni datos sensibles.

## Dependencias

Ejecuta auditorías sobre ambos árboles:

```bash
npm audit --omit=dev
cd zenith-mcp
npm audit
```

La presencia de un advisory requiere análisis de alcance, pero las vulnerabilidades críticas y altas no deben ignorarse. No utilices `--force` sin revisar los cambios incompatibles.

## Respuesta a incidentes

1. Contener: revocar credenciales y deshabilitar la capacidad afectada.
2. Preservar evidencia sin copiar secretos a issues públicas.
3. Determinar alcance: accesos, logs, clones y backups.
4. Corregir la causa raíz.
5. Rotar credenciales relacionadas.
6. Validar y desplegar.
7. Documentar el incidente y las acciones preventivas.

Eliminar un secreto de Git no sustituye su revocación.
