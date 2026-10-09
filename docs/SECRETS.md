# Secretos y credenciales

Ningún secreto debe entrar al repositorio. `.gitignore` bloquea los nombres habituales y el job `secret-scan` de CI
(gitleaks, ver `.github/workflows/ci.yml` y `.gitleaks.toml`) revisa cada PR y cada push a `main`.

| Componente | Variable | Dónde vive | Cómo rotarla |
|---|---|---|---|
| Worker MCP (`src/mcp/worker.js`) | `FIREBASE_SERVICE_ACCOUNT` (cuenta dedicada, solo `roles/datastore.user`) | `wrangler secret put` | Crear nueva clave de cuenta de servicio en Google Cloud, actualizar el secret, borrar la clave antigua. |
| Worker MCP | `FIREBASE_PROJECT_ID` | `wrangler.json` (no es secreto) | n/a |
| Adaptador stdio local (`zenith-mcp/index.js`) | `ZENITH_MCP_URL`, `ZENITH_MCP_TOKEN` (token personal, no administrativo) | Config local del cliente MCP | Revocar el token en Ajustes y generar uno nuevo. |
| Tokens MCP de usuario | `mcp_tokens/{hash}` | Firestore (solo hash SHA-256) | Revocar desde Ajustes y generar uno nuevo. |
| Conexiones OAuth (ChatGPT, etc.) | `mcp_oauth_grants`, `mcp_tokens` (`kind: oauth`) | Firestore (solo hashes) | *Apps conectadas → Desconectar*; los access tokens caducan en 1 h. |
| Herramientas locales (`.agent/mcp_config.json`) | `CONTEXT7_API_KEY` | Copia local de `.agent/mcp_config.example.json` (ignorada por git) | Regenerar en el panel de Context7. |
| Despliegue | `FIREBASE_SERVICE_ACCOUNT_ZENITHFIT_GYM` | Secrets de GitHub Actions | Regenerar la cuenta de servicio y actualizar el secret. |

Plantilla de variables: `.env.example`.

## Si se filtra un secreto
1. Revocarlo en el proveedor (quitarlo del repo no basta: queda en el historial).
2. Sustituirlo por uno nuevo en el almacén de secretos correspondiente.
3. Si hace falta, reescribir el historial y añadir la huella del hallazgo a `.gitleaks.toml` solo tras la revocación.
