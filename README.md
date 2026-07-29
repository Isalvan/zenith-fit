# ZenithFit 🏋️‍♂️⚡

ZenithFit es una aplicación web de seguimiento deportivo y registro de entrenamiento de alto rendimiento. Diseñada con una estética oscura y futurista, prioriza la velocidad, la usabilidad sin conexión y la visualización clara de progresos y récords personales (PBs).

## 🚀 Características

- **Registro de Entrenamiento Interactivo (Logger):** Creación rápida de sesiones, ejercicios, series, RPE y descansos.
- **Seguimiento de Récords Personales (PBs):** Detección y cálculo automático de máximos históricos por peso y volumen.
- **Panel de Estadísticas (Recharts):** Gráficos interactivos de evolución de carga, volumen total y frecuencia.
- **Integración Automática con Strava:** Sincronización diaria programada de actividades tipo cardio vía GitHub Actions.
- **Soporte Offline Robusto:** Uso de caché local persistente de Firestore (`persistentLocalCache`).
- **Diseño Zenith:** Estética glassmorphic, acentos neón (`#00EEFF`) y animaciones fluidas con Framer Motion.

## 🏗️ Arquitectura y Tecnologías

- **Frontend:** React 19, Vite, Tailwind CSS 4, Framer Motion, Lucide React, Recharts.
- **Backend / Persistencia:** Firebase Firestore & Firebase Authentication (Google Sign-In).
- **Integraciones:** Strava v3 API (script automatizado en `.github/scripts/sync_strava.js`).
- **Despliegue:** Firebase Hosting.

## 🛠️ Requisitos e Instalación

### Requisitos
- Node.js 18+ y npm.
- Proyecto en Firebase con Auth (Google Auth) y Firestore activados.

### Instalación Local
1. Instala dependencias:
   ```bash
   npm install
   ```
2. Configura las variables de entorno o archivo de configuración de Firebase en `src/firebase.js`.
3. Inicia el entorno de desarrollo:
   ```bash
   npm run dev
   ```

## 📜 Scripts Disponibles

| Comando | Descripción |
|---|---|
| `npm run dev` | Inicia el servidor local de desarrollo |
| `npm run build` | Genera el bundle optimizado para producción |
| `npm run lint` | Valida el código mediante ESLint |
| `npm run preview` | Previsualiza la compilación localmente |

## 🔄 Integración con Strava (GitHub Actions)

El repositorio incluye un workflow en `.github/workflows/strava-sync.yml` que:
1. Se ejecuta automáticamente cada noche a las 23:00 UTC (o bajo demanda mediante `workflow_dispatch`).
2. Obtiene un token de acceso fresco usando `STRAVA_REFRESH_TOKEN`, `STRAVA_CLIENT_ID` y `STRAVA_CLIENT_SECRET`.
3. Descarga las actividades deportivas recientes y las escribe de forma idempotente en Firestore (`strava_${activity.id}`).
4. Muestra en el perfil del usuario la etiqueta **"Strava Sync: Activo (vía GitHub Actions)"**.

## 📄 Documentación Adicional

- [GEMINI.md](GEMINI.md): Contexto detallado de desarrollo, reglas de diseño y memoria de arquitectura.
- [task.md](task.md): Historial de tareas e integración de componentes.
