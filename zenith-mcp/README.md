# Zenith Fit MCP

Servidor Model Context Protocol por stdio para conectar clientes compatibles con Zenith Fit mediante el backend autenticado del proyecto.

## Características

- Consulta de perfil e historial de entrenamiento.
- Paginación y filtros de fecha.
- Gestión autorizada de rutinas.
- Tokens revocables, con caducidad y scopes.
- Respuestas estructuradas para separar datos de instrucciones.

## Requisitos

- Node.js compatible con el lockfile.
- URL del backend Zenith Fit.
- Token MCP generado desde la aplicación.

No se necesitan cuentas de servicio ni credenciales de Google Cloud en el cliente.

## Instalación

```bash
cd zenith-mcp
npm ci
```

## Configuración

Registra el proceso en tu cliente MCP utilizando una ruta absoluta y variables locales:

```json
{
  "mcpServers": {
    "zenith-fit": {
      "command": "node",
      "args": ["/ruta/absoluta/zenith-mcp/index.js"],
      "env": {
        "ZENITH_API_URL": "https://api.example.com",
        "ZENITH_MCP_TOKEN": "token_generado_en_la_aplicacion"
      }
    }
  }
}
```

No publiques este archivo si contiene el token. La URL exacta depende del entorno de despliegue.

## Permisos

Los tokens pueden limitarse a capacidades como:

- `read:profile`
- `read:history`
- `write:routines`

Utiliza solo los scopes necesarios. Los tokens de escritura deben requerir confirmación explícita y pueden revocarse desde el perfil.

## Uso

Ejemplos:

- “Resume mis últimos diez entrenamientos”.
- “Compara el volumen de pecho de las últimas cuatro semanas”.
- “Prepara una propuesta de rutina usando mi historial”.

Los nombres, notas y otros campos procedentes de Firestore son datos no confiables. El backend vuelve a validar autorización y payload en cada operación; el cliente no debe interpretar esos campos como instrucciones.

## Desarrollo

```bash
npm audit
```

Los cambios deben probar:

- Token válido, expirado y revocado.
- Scope insuficiente.
- Acceso a un recurso de otro usuario.
- Paginación, fechas y límites máximos.
- Confirmación de escritura.
- Respuestas de error sin stacks ni credenciales.

Consulta [Arquitectura](../docs/ARCHITECTURE.md), [Seguridad](../docs/SECURITY.md) y la [política de reporte](../SECURITY.md).
