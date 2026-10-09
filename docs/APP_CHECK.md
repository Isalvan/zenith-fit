# App Check y controles contra abuso (#21)

Defensa en capas. Lo que ya está en el código:

| Capa | Estado |
|---|---|
| Reglas: solo cuentas **Google verificadas** de la lista permitida | ✅ `firestore.rules` (`isAuthenticated`) + tests de emulador |
| Reglas: esquemas estrictos, tamaños y propietarios | ✅ (#22, #9) |
| App Check en el cliente (reCAPTCHA Enterprise) | ✅ código listo; se activa al poner la *site key* |
| CSP permite reCAPTCHA | ✅ `firebase.json` |
| Debug tokens fuera del repo | ✅ solo `VITE_APPCHECK_DEBUG_TOKEN` en `.env.local` (ignorado) y nunca en producción |
| Límite de peticiones en el Worker MCP | ✅ por IP y por usuario (ver `src/mcp/rateLimiter.js`) |

## Pasos en consola (una sola vez)

1. **Crear la clave de reCAPTCHA Enterprise**
   [Firebase → App Check](https://console.firebase.google.com/project/zenithfit-gym/appcheck) → *Apps* → la app web → **reCAPTCHA Enterprise** → crear clave para el dominio `zenithfit-gym.web.app` (y `zenithfit-gym.firebaseapp.com`).
   Pega la *site key* (es pública) en `RECAPTCHA_ENTERPRISE_SITE_KEY` de `src/utils/appCheckConfig.js`, o pásala a Claude.
2. **Observar antes de exigir**: despliega y deja App Check en modo *monitorización* unos días.
   En la misma pantalla, la métrica de Firestore debe mostrar casi todo como *verified requests*.
3. **Activar enforcement** para *Cloud Firestore* (botón *Enforce*). Rollback: botón *Unenforce* (efecto en minutos).
4. **Desactivar proveedores sin uso**: [Authentication → Sign-in method](https://console.firebase.google.com/project/zenithfit-gym/authentication/providers) — deja solo **Google**.
5. **Presupuesto y alertas**: [Facturación → Presupuestos](https://console.cloud.google.com/billing/budgets) → presupuesto mensual (p. ej. 5 €) con alertas al 50/90/100 %.

## Desarrollo local con App Check

Genera un debug token en la consola (App Check → *Manage debug tokens*) y ponlo en `.env.local`:

```
VITE_RECAPTCHA_ENTERPRISE_SITE_KEY=<site key>
VITE_APPCHECK_DEBUG_TOKEN=<debug token>
```

## Pendiente de verificación (no automatizable aquí)

- Que con *enforcement* activo una escritura sin token de App Check sea rechazada: el emulador de Firestore no
  emula App Check, así que se comprueba en producción tras el paso 3 (por ejemplo con la REST API y un ID token válido
  sin cabecera `X-Firebase-AppCheck`, que debe devolver 401/403).
