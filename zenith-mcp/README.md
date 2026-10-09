# ZenithFit MCP Server (Cloudflare Workers & ChatGPT Connect)

Servidor Model Context Protocol (MCP) para ZenithFit adaptado a **Cloudflare Workers Free** y compatible con **ChatGPT Custom Actions / Developer Mode**, Claude Desktop y clientes MCP estándar.

Permite consultar entrenamientos, registrar rutinas, analizar volumen y evolución sin necesidad de tener un ordenador encendido y sin costes de hosting o servicios de pago.

---

## 🌟 Arquitectura y Mejoras de Seguridad

1. **Sin cuentas de servicio distribuidas en clientes**:
   - La credencial administrativa de Firebase Service Account reside exclusivamente como un secreto encriptado en Cloudflare Workers (`FIREBASE_SERVICE_ACCOUNT`).
   - El cliente de ChatGPT o Claude únicamente utiliza un `Bearer Token` (`zf_sk_...`) con permisos limitados (scopes `read` o `read`+`write`).
2. **Hash criptográfico de tokens**:
   - El backend nunca almacena tokens en texto claro. Almacena únicamente el hash `SHA-256` en la colección `mcp_tokens/{hash}` con fecha de expiración y revocación.
3. **Control de concurrencia y autorización estricta (Anti-IDOR)**:
   - `update_routine` verifica existencia y propietario de forma atómica antes de actualizar; rechaza con `403` IDs ajenos y con `404` IDs inexistentes (sin crear documentos fantasma).
   - Los campos `userId` y `createdAt` son estrictamente inmutables.
4. **Paginación y límites defensivos**:
   - `get_fitness_history` aplica límites (default 20, máximo 100), ordenación determinista por fecha e ID, y validación estricta de filtros temporales (`startDate <= endDate`).

---

## 🛠️ Despliegue en Cloudflare Workers (Plan Gratuito)

### 1. Requisitos Previos
- Cuenta gratuita en [Cloudflare](https://dash.cloudflare.com/)
- Node.js 18+ instalado
- CLI de Wrangler (incluido como devDependency):
  ```bash
  npx wrangler login
  ```

### 2. Configurar Secretos en Cloudflare Workers
Carga el JSON de la cuenta de servicio de Firebase como secreto encriptado (no se expone en código ni en Git):

```bash
npx wrangler secret put FIREBASE_SERVICE_ACCOUNT
# Pega el contenido JSON de tu cuenta de servicio de Firebase y presiona Enter
```

*(Opcional si tu proyecto no es `zenithfit-gym`)*:
```bash
npx wrangler secret put FIREBASE_PROJECT_ID
```

### 3. Desplegar
```bash
npx wrangler deploy
```
Obtendrás una URL del tipo:
`https://zenith-mcp.<tu-subdominio>.workers.dev/mcp`

Puedes verificar el estado en:
`https://zenith-mcp.<tu-subdominio>.workers.dev/health`

---

## 🔐 Mínimo privilegio de la cuenta de servicio del Worker

La única credencial administrativa vive como secreto del Worker (`FIREBASE_SERVICE_ACCOUNT`), nunca en clientes.

1. Crea una cuenta de servicio **dedicada** al Worker (no reutilices la de Hosting ni la de `firebase-adminsdk`).
2. Dale solo el rol **Cloud Datastore User** (`roles/datastore.user`). No necesita ningún otro.
3. Crea una clave JSON, cárgala con `npx wrangler secret put FIREBASE_SERVICE_ACCOUNT` y **borra el archivo local**.
4. Rotación: crea una clave nueva, actualiza el secreto, despliega y elimina la clave antigua en
   [IAM → Cuentas de servicio](https://console.cloud.google.com/iam-admin/serviceaccounts?project=zenithfit-gym).

Cualquier clave de cuenta de servicio que se haya descargado antes para el servidor local (`zenith-mcp` con
`firebase-admin`) **debe revocarse** en esa misma pantalla: el adaptador local ya no la usa.

---

## 🤖 Conexión con ChatGPT

1. En ZenithFit: **Ajustes → Zenith AI Sync** → **Generar Nuevo Token**. Es de solo lectura salvo que marques
   *Permitir escritura*. Caduca a los 90 días y se puede revocar desde la misma pantalla.
2. Copia la clave `zf_sk_...` (solo se muestra una vez).
3. En ChatGPT añade el conector MCP con la URL `https://zenith-mcp.<tu-subdominio>.workers.dev/mcp`
   y autenticación Bearer con esa clave.

---

## 💻 Clientes MCP locales (Claude Desktop, etc.)

`zenith-mcp/index.js` es un **adaptador stdio sin dependencias**: reenvía cada mensaje al Worker por HTTPS con tu
token personal. No accede a Firebase ni necesita cuentas de servicio.

```json
{
  "mcpServers": {
    "zenith": {
      "command": "node",
      "args": ["/ruta/a/zenith-fit/zenith-mcp/index.js"],
      "env": {
        "ZENITH_MCP_URL": "https://zenith-mcp.<tu-subdominio>.workers.dev/mcp",
        "ZENITH_MCP_TOKEN": "zf_sk_..."
      }
    }
  }
}
```

Requiere Node.js 18+. Si revocas el token en ZenithFit, el adaptador deja de funcionar inmediatamente.

---

## 🧪 Pruebas Locales y Verificación

Ejecutar la suite completa de pruebas de protocolo, autorización, transporte y adaptador stdio:
```bash
npx vitest run src/mcp/__tests__/
```

Validar el empaquetado y tamaño del Worker para Cloudflare:
```bash
npx wrangler deploy --dry-run
```
