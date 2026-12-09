# App Android de Zenith (Capacitor + Health Connect)

La app Android envuelve la misma build web (`dist/`) con Capacitor 8. Añade lo que la web no puede hacer:

| Función | Dónde |
|---|---|
| Login nativo con Google (Credential Manager → SDK web de Firebase) | `src/native/googleSignIn.js` |
| Gesto atrás (cierra ventanas antes de salir) | `src/native/shell.js` |
| Health Connect: resumen diario de salud y entrenos del reloj | `src/native/healthConnect.js`, `src/utils/healthDaily.js` |
| Pantalla **Progreso → Salud** (también en la web, solo lectura) | `src/components/HealthView.jsx` |

Paquete: `com.isalvan.zenithfit`. Dominio servido dentro del APK: `zenithfit-gym.web.app` (mismo Origin que la web).

## Qué lee de Health Connect

Solo lectura: pasos, distancia, calorías activas, pulso (medio, mínimo y máximo), pulso en reposo, VFC, oxígeno en sangre, frecuencia respiratoria, VO2 máx., sueño (con fases), peso y entrenos.

- Se guarda un documento por día en `health_daily/{uid}/days/{YYYY-MM-DD}` (día de Madrid). La noche cuenta para el día en que te despiertas.
- Sincroniza al abrir la app y al volver a ella (como mucho cada 15 min), y con el botón **Sincronizar**. Siempre repite los 3 últimos días porque el reloj sube datos con retraso.
- La primera vez trae 30 días, o 365 si concedes el permiso de historial.
- Peso: solo se apunta si ese día no hay ya un pesaje en Zenith (nunca pisa los manuales).
- Entrenos de cardio del reloj: aparecen en **Salud** con un botón **Añadir**; se guardan como cardio con id `hc-…`, así no se duplican. Los de fuerza no se ofrecen (Zenith los registra serie a serie).
- Política de privacidad que enseña Health Connect: `public/privacypolicy.html`.

## Modo API (aether-backend en el VPS)

Con la fuente de datos en `api` (`?source=api` o `VITE_DATA_SOURCE=api`), todo pasa por `src/data/repos/health.js`:

- Resumen diario → `PUT /api/v1/zenith/health/days` (hasta 400 días por petición, fusión por día) y lectura con `GET /api/v1/zenith/health/days`; tabla `zenith_health_days`. Los cambios llegan a otros dispositivos por tiempo real (recurso `health`).
- Peso → `PUT /api/v1/zenith/body-weight/{fecha}`, solo si ese día no hay pesaje.
- Entrenos del reloj → `POST /api/v1/zenith/workouts/cardio` con `client_id = hc-…`: reenviar no duplica.
- Login: en la app no hay redirección; Android da un ID token y se envía a `POST /api/v1/auth/google/id-token`.
- Lo ya guardado en Firestore pasa al backend con `zenith:import` (colección opcional `health_days`).

Requisitos para la app en modo API (en el servidor, los pone Alvaro):

- `GOOGLE_ID_TOKEN_AUDIENCES` del backend debe incluir el *client ID web* del proyecto de Firebase de Zenith (el `aud` del token que da Android).
- Compilar con `VITE_API_BASE_URL` absoluta (p. ej. `https://api.aetherhub.es`) y `VITE_DATA_SOURCE=api`.
- Cookies de sesión: el WebView sirve la app desde `server.hostname` de `capacitor.config.json`. Para que las cookies de Sanctum sean del mismo sitio que la API, ese host debe ser un subdominio de `aetherhub.es` (p. ej. `zenith.aetherhub.es`) e ir en `SANCTUM_STATEFUL_DOMAINS` y CORS del backend. Con `zenithfit-gym.web.app` la sesión no se guardaría.

## Puesta en marcha (una vez)

1. **Reglas de Firestore**: `npm run deploy:rules` (añaden `health_daily`). Sin esto la sincronización falla con permiso denegado.
2. **Firebase → Configuración del proyecto → Añadir app Android** con el paquete `com.isalvan.zenithfit`. Registra el SHA-1 de la clave de firma (y el de la clave debug si vas a probar builds debug). Descarga `google-services.json`.
3. **Clave de firma** (guárdala fuera del repo, p. ej. `%USERPROFILE%\.zenith-android\`):
   `keytool -genkeypair -v -keystore zenith.jks -alias zenith -keyalg RSA -keysize 2048 -validity 10000`
   SHA-1: `keytool -list -v -keystore zenith.jks -alias zenith`
4. **Secretos del repo** (Settings → Secrets and variables → Actions) para que CI publique el APK:
   - `GOOGLE_SERVICES_JSON`: contenido de `google-services.json`
   - `ANDROID_KEYSTORE_BASE64`: `zenith.jks` en base64
   - `ANDROID_KEYSTORE_PASSWORD`: su contraseña (también la de la clave)

## Compilar en el PC

```bash
npm ci
npm run build
npx cap sync android
# copia google-services.json en android/app/
cd android
./gradlew assembleDebug            # o, firmada:
ZENITH_KEYSTORE_FILE=/ruta/zenith.jks ZENITH_KEYSTORE_PASSWORD=... ./gradlew assembleRelease
```

Requisitos: JDK 21 y Android SDK 36. Android 8 (API 26) o superior; Health Connect viene de serie desde Android 14 y en versiones anteriores se instala desde Google Play.

> No se compila en el VPS: los builds de Android se hacen en el PC o en GitHub Actions.

## CI

`.github/workflows/android-apk.yml` (está en `docs/android-apk.workflow.yml` hasta que se mueva a su sitio desde una cuenta con permiso de workflows): en PR que toquen la app solo compila; en `main` (con los secretos) publica el APK firmado en la pre-release `android` del repo.
