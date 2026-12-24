# App Android de Zenith (Capacitor + Health Connect)

La app Android envuelve la misma build web (`dist/`) con Capacitor 8 y trabaja contra aether-backend. Añade lo que la web no puede hacer:

| Función | Dónde |
|---|---|
| Login nativo con Google (Credential Manager → ID token → `POST /api/v1/auth/google/id-token`) | `src/native/googleSignIn.ts`, `src/api/session.ts` |
| Gesto atrás (cierra la ventana abierta antes de volver o salir) | `src/native/shell.ts` |
| Aviso de fin de descanso como notificación local (sin red) | `src/native/restAlarm.ts`, `src/api/push.ts` |
| Health Connect: resumen diario de salud, pesajes y entrenos del reloj | `src/health/connect.ts`, `src/health/daily.js` |
| Pantalla **Progreso → Salud** (también en la web, solo lectura) | `src/health/Health.tsx` |

Paquete: `com.isalvan.zenithfit`. Dominio servido dentro del APK: `zenith.aetherhub.es` (`server.hostname` de `capacitor.config.json`): así las cookies de sesión de `api.aetherhub.es` son del mismo sitio.

## Qué lee de Health Connect

Solo lectura: pasos, distancia, calorías activas, pulso (medio, mínimo y máximo), pulso en reposo, VFC, oxígeno en sangre, frecuencia respiratoria, VO2 máx., sueño (con fases), peso y entrenos.

- Un resumen por día (día de Madrid) en `PUT /api/v1/zenith/health/days` (fusión por día; tabla `zenith_health_days`). La noche cuenta para el día en que te despiertas.
- Sincroniza al abrir la app y al volver a ella (como mucho cada 15 min), y con el botón **Sincronizar**. Siempre repite los 3 últimos días porque el reloj sube datos con retraso. La primera vez trae 30 días, o 365 si concedes el permiso de historial.
- Peso: solo se apunta si ese día no hay ya un pesaje en Zenith (nunca pisa los manuales). Viaja como cualquier pesaje de la app.
- Entrenos de cardio del reloj: aparecen en **Salud** con un botón **Añadir**; se guardan como cardio con `client_id = hc-…`, así no se duplican. Los de fuerza no se ofrecen (Zenith los registra serie a serie).
- Política de privacidad que enseña Health Connect: `public/privacypolicy.html`.

## Build para el móvil

En el `.env` del PC (o en el entorno del build):

```
VITE_API_BASE_URL=https://api.aetherhub.es
VITE_REVERB_APP_KEY=…   # el mismo de la web
VITE_REVERB_HOST=api.aetherhub.es
VITE_REVERB_PORT=443
VITE_REVERB_SCHEME=https
```

En el servidor (los pone Alvaro):

- `GOOGLE_ID_TOKEN_AUDIENCES` del backend debe incluir el *client ID web* del proyecto de Firebase de Zenith (el `aud` del token que da Android).
- `zenith.aetherhub.es` en `SANCTUM_STATEFUL_DOMAINS` y en CORS del backend (ya lo está para la web).

## Puesta en marcha (una vez)

1. **Firebase → Configuración del proyecto → Añadir app Android** con el paquete `com.isalvan.zenithfit`. Registra el SHA-1 de la clave de firma (y el de la clave debug si vas a probar builds debug). Descarga `google-services.json`.
2. **Clave de firma** (guárdala fuera del repo, p. ej. `%USERPROFILE%\.zenith-android\`):
   `keytool -genkeypair -v -keystore zenith.jks -alias zenith -keyalg RSA -keysize 2048 -validity 10000`
   SHA-1: `keytool -list -v -keystore zenith.jks -alias zenith`
3. **Secretos del repo** (Settings → Secrets and variables → Actions) para que CI publique el APK:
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

`.github/workflows/android-apk.yml`: en PR que toquen la app solo compila; en `main` (con los secretos) publica el APK firmado y su `version.json` en la pre-release `android` del repo. El APK publicado tiene que firmarse con la misma clave que el instalado; si no, Android no deja actualizar encima.

## Actualizaciones sin cable

`AutoUpdate.java` mira ese `version.json`. Si hay una versión nueva, la instala sola con el móvil en reposo (Android 12 o posterior) y, al abrir la app, ofrece hacerlo ya. La primera vez pide permiso para instalar apps. Las APK hechas a mano (versionCode 1) no se actualizan.
