# ZenithFit MCP Server (Cloudflare Workers & ChatGPT Connect)

Servidor Model Context Protocol (MCP) para ZenithFit adaptado a **Cloudflare Workers Free** y compatible con **ChatGPT Custom Actions / Developer Mode**, Claude Desktop y clientes MCP estándar.

Permite consultar entrenamientos, registrar rutinas, analizar volumen y evolución sin necesidad de tener un ordenador encendido y sin costes de hosting o servicios de pago.

---

## Escritura de entrenamientos

Las tres herramientas requieren scope `write`. Ninguna guarda `totalVolume` ni `mcpModified`.

- `log_workout`: `requestId?`, `date?` (YYYY-MM-DD o ISO; por defecto ahora), `sessionType?` (`strength` o `cardio`), `name?`, `startTime?`/`endTime?` (HH:mm), `notes?`. Fuerza requiere `exercises` no vacío; cardio requiere `cardioStats` con `type` y `duration`. `requestId` evita duplicados por usuario. La escala de esfuerzo procede de los ajustes (RPE por defecto).
- `update_workout`: `workoutId`, `expectedUpdatedAt?`, cabecera opcional y `exercises` (reemplazo completo) u `operations`, nunca ambos. Cada operación lleva `op`: `replace_exercise`, `update_set`, `add_set`, `remove_set`, `add_exercise`, `remove_exercise`, `move_exercise` o `update_drop`. Índices base 0; `position` opcional inserta al final por defecto. `replace_exercise` cambia solo identidad y conserva las series intactas. `cardioStats` permite modificar métricas parciales de cardio. Devuelve el entreno completo en `structured.workout`.
- `delete_workout`: `workoutId`, `expectedUpdatedAt?`. **El cliente debe confirmar con el usuario antes de borrar.** Devuelve una copia completa en `structured.workout` para recrearlo.

Edición y borrado comprueban propiedad (403), existencia (404) y versión mediante `updateTime` (409 ante cambios concurrentes). `expectedUpdatedAt` desfasado también devuelve 409. Las operaciones son atómicas y se validan antes de escribir; máximo 50 ejercicios y 30 series por ejercicio. `id`, `userId` y `createdAt` son inmutables.

```json
{
  "workoutId": "ID_DEL_ENTRENO",
  "operations": [
    { "op": "replace_exercise", "exerciseIndex": 0, "exerciseId": "flat-db-press" },
    { "op": "update_set", "exerciseIndex": 0, "setIndex": 1, "reps": 10, "rpe": 8 }
  ]
}
```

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

## 🤖 Conexión con ChatGPT (OAuth 2.1)

No hay que copiar ninguna clave:

1. En ChatGPT: **Ajustes → Conectores → Añadir conector MCP** con la URL
   `https://zenith-mcp.<tu-subdominio>.workers.dev/mcp` y autenticación **OAuth**.
2. ChatGPT abre ZenithFit (`/mcp-authorize`). Si no tienes sesión, inicias sesión con Google.
3. Verás qué aplicación pide acceso y a qué dominio volverás. Pulsa **Permitir**.
   La escritura (crear y editar rutinas) es opcional y hay que marcarla.
4. Para desconectarla: **Ajustes → Zenith AI Sync → Apps conectadas → Desconectar** (efecto inmediato).

Cómo funciona:

| Pieza | Detalle |
|---|---|
| Descubrimiento | `/mcp` responde `401` con `WWW-Authenticate: Bearer resource_metadata=…`; metadatos en `/.well-known/oauth-protected-resource` (RFC 9728) y `/.well-known/oauth-authorization-server` (RFC 8414) |
| Registro de clientes | Dinámico (`POST /register`, RFC 7591), solo clientes públicos con redirect `https` |
| Autorización | `GET /authorize` con PKCE S256 obligatorio → solicitud pendiente en Firestore → consentimiento en la app (las reglas verifican que eres tú: Google, email verificado, cuenta permitida) → `GET /authorize/complete` emite el código. El ID token nunca sale de la app. |
| Tokens | Access token de 1 h y refresh token que **rota en cada uso** (la conexión caduca tras 30 días sin usarse); reutilizar uno antiguo revoca la conexión. Solo se guardan hashes SHA-256. |

Mantenimiento recomendado: en Firestore → *TTL* crea políticas sobre el campo `expiresAt` de
`mcp_oauth_requests`, `mcp_oauth_codes` y `mcp_tokens` para que los documentos caducados se borren solos.

Variables opcionales del Worker: `APP_URL` (por defecto `https://zenithfit-gym.web.app`) y `PUBLIC_ORIGIN`
(si el Worker se sirve detrás de un dominio propio).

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
