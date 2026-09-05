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

## 🤖 Conexión con ChatGPT

1. Ve a **ChatGPT** > **Ajustes** > **Funciones avanzadas** (o a tu GPT personalizado > **Acciones**).
2. Añade un nuevo servidor MCP o Acción con la URL del Worker:
   - **URL MCP:** `https://zenith-mcp.<tu-subdominio>.workers.dev/mcp`
   - **Tipo de autenticación:** `Bearer Token` (o API Key en encabezado `Authorization: Bearer <token>`)
3. En la aplicación ZenithFit:
   - Ve a **Ajustes** > **Zenith AI Sync (MCP Cloud & ChatGPT)**.
   - Pulsa **Generar Nuevo Token Seguro**, copia la clave `zf_sk_...` e introdúcela en ChatGPT.
   - Pulsa **Aplicar Ajustes** para registrar el hash en tu base de datos.
4. Listo: ChatGPT se conectará a ZenithFit de forma fluida y autónoma.

---

## 🧪 Pruebas Locales y Verificación

Ejecutar la suite completa de pruebas de protocolo, autorización y transporte:
```bash
npx vitest run src/mcp/__tests__/
```

Validar el empaquetado y tamaño del Worker para Cloudflare:
```bash
npx wrangler deploy --dry-run
```
