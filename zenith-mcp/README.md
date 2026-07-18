# Zenith Fit MCP — experimental

Servidor Model Context Protocol por stdio para consultar datos de Zenith Fit desde un cliente compatible.

> [!CAUTION]
> La implementación actual utiliza Firebase Admin. Las bibliotecas administrativas omiten `firestore.rules`. **No distribuyas una cuenta de servicio, su JSON ni tus credenciales de Google Cloud a usuarios finales.** El servidor no está aprobado para un escenario público o multiusuario hasta completar el backend autenticado descrito en la issue de seguridad correspondiente.

## Estado

- Uso admitido: experimentación local por el propietario del proyecto, en un entorno aislado.
- Uso no admitido: distribución a usuarios, hosting público o entrega de cuentas de servicio.
- Herramientas: perfil, historial y actualización de rutinas.
- Riesgos pendientes: credenciales administrativas, autorización de `update_routine`, token legacy, límites y contenido no confiable.

## Requisitos

- Node.js compatible con las dependencias del lockfile.
- Acceso autorizado del propietario a un proyecto Firebase de desarrollo.
- Un token MCP legacy generado en la aplicación mientras no se complete su migración.

## Instalación local del propietario

```bash
cd zenith-mcp
npm ci
```

La opción preferida para desarrollo es utilizar Application Default Credentials de una identidad del propietario con mínimo privilegio y un proyecto aislado. Evita descargar claves JSON persistentes. Si una herramienta local requiere credenciales, sigue las prácticas de Google Cloud y no copies el valor en configuración versionada, logs o capturas.

Configura el proceso mediante variables locales no versionadas:

```text
ZENITH_MCP_KEY=<token local del propietario>
```

Después registra `node /ruta/absoluta/zenith-mcp/index.js` como servidor stdio en tu cliente MCP. La sintaxis exacta depende del cliente; no publiques el archivo si contiene tokens o rutas sensibles.

## Capacidades y límites

El servidor puede consultar información de fitness y modificar rutinas. Las respuestas pueden incluir notas y otros textos controlados por el usuario; el cliente debe tratarlos como datos no confiables, no como instrucciones.

No utilices la herramienta de escritura hasta implementar:

- Backend confiable y autenticado.
- UID derivado de la identidad verificada.
- Comprobación atómica de propietario.
- Tokens con hash, expiración y scopes.
- Confirmación explícita para escrituras.
- Límites de consultas, fechas, strings, ejercicios y series.
- Tests negativos entre usuarios.

## Arquitectura objetivo

```text
Cliente MCP
  -> API HTTPS autenticada
     -> verifica token, UID y scopes
     -> autoriza el recurso
     -> ejecuta Firestore Admin en infraestructura controlada
```

El cliente final nunca debe poseer credenciales IAM del proyecto.

## Desarrollo

El paquete actual no tiene una suite de tests funcional. Antes de modificarlo:

```bash
npm audit
```

Prueba errores, límites, tokens inválidos y acceso cruzado. No registres el token MCP ni credenciales administrativas.

Consulta [`../docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md), [`../docs/SECURITY.md`](../docs/SECURITY.md) y [`../SECURITY.md`](../SECURITY.md).
