<div align="center">

# Zenith Fit

**Registro de entrenamientos de fuerza y cardio, con progreso, logros y planificación semanal.**

Web instalable (PWA) y app Android · Funciona sin conexión · En español

![Inicio de Zenith Fit en escritorio](docs/capturas/escritorio-home.webp)

</div>

Zenith Fit es una app personal para apuntar cada serie en el gimnasio sin perder tiempo y ver cómo evoluciona tu fuerza. Es un proyecto propio dentro del ecosistema Aether: la app es privada (solo entran cuentas autorizadas) y el código es abierto.

> Todas las capturas son de la **cuenta de ejemplo** (`?demo`), con datos ficticios.

## Qué hace

- **Sesiones paso a paso.** Rutina del día, series con kilos, repeticiones y RPE, referencia de la última vez, récord estimado, descanso y cambio de ejercicio al vuelo.
- **Rutinas y ciclo semanal.** Diseñador de rutinas, ciclos de varias semanas con semanas de descarga, plantillas reutilizables e importación y exportación en JSON.
- **Biblioteca de 419 ejercicios** con ilustraciones, filtros por músculo y material, favoritos y ejercicios propios.
- **Progreso.** 1RM estimado, carga máxima y volumen por ejercicio, cardio, cuerpo y resúmenes mensuales.
- **Logros.** 33 logros con niveles (constancia, fuerza por ejercicio, cardio…) y racha protegible por descanso, enfermedad o vacaciones.
- **Peso corporal** con objetivo, tendencia y mediciones.
- **Salud.** La app Android sube el resumen de Health Connect: sueño, pasos, pulso y pesajes del reloj o la báscula.
- **Sin conexión.** Todo se guarda primero en el dispositivo y se sincroniza al volver la red, con resolución de conflictos.
- **Asistentes de IA (MCP).** Claude o ChatGPT pueden consultar y registrar entrenos mediante OAuth o tokens personales revocables.

## Capturas

### Escritorio

| Sesión en curso | Progreso |
|---|---|
| ![Sesión de fuerza en curso](docs/capturas/escritorio-strength.webp) | ![Estadísticas por ejercicio](docs/capturas/escritorio-stats.webp) |
| **Logros** | **Rutinas** |
| ![Colección de logros](docs/capturas/escritorio-achievements.webp) | ![Lista de rutinas](docs/capturas/escritorio-routines.webp) |
| **Planificación semanal** | **Biblioteca de ejercicios** |
| ![Ciclo semanal](docs/capturas/escritorio-plan.webp) | ![Biblioteca con ilustraciones](docs/capturas/escritorio-library.webp) |
| **Historial** | **Peso corporal** |
| ![Historial de sesiones](docs/capturas/escritorio-history.webp) | ![Evolución del peso](docs/capturas/escritorio-weight.webp) |

### Móvil

<p align="center">
  <img src="docs/capturas/movil-home.webp" width="24%" alt="Inicio en móvil">
  <img src="docs/capturas/movil-strength.webp" width="24%" alt="Sesión en móvil">
  <img src="docs/capturas/movil-stats.webp" width="24%" alt="Estadísticas en móvil">
  <img src="docs/capturas/movil-achievements.webp" width="24%" alt="Logros en móvil">
</p>

## Arquitectura

```
App web (PWA) / Android (Capacitor)
        │  copia local + cola de cambios (offline)
        ▼
aether-backend (Laravel) ── /api/v1/zenith, Reverb (tiempo real), MCP
```

La versión actual es **React 19 + TypeScript + Vite**, con la cuenta en [aether-backend](https://github.com/Isalvan/aether-backend) y la app Android empaquetada con Capacitor. Sin dependencias de UI externas: CSS propio, iconos Lucide y fuentes de Fontsource.

### Dónde está cada cosa

Este repositorio está en plena migración:

| Rama | Contenido |
|---|---|
| `main` | Versión original sobre **Firebase** (React 19 + JS, Firestore, Worker MCP en Cloudflare). Es la que describe el código de esta rama. |
| [`claude/project-thread-04bl4z`](https://github.com/Isalvan/zenith-fit/tree/claude/project-thread-04bl4z) | Versión nueva de las capturas, sobre aether-backend ([PR #107](https://github.com/Isalvan/zenith-fit/pull/107)). Es la que está en producción. |

## Probarla en local

Con Node.js 22, la versión nueva arranca en modo demo sin backend:

```sh
git checkout claude/project-thread-04bl4z
npm ci
npm run dev          # abre http://localhost:5173/?demo
```

La versión de Firebase (`main`) usa los mismos comandos y necesita un proyecto de Firebase con Firestore y acceso con Google (`src/firebase.js`). El acceso se limita a los correos del documento `config/access.allowedEmails` de Firestore y de la variable `VITE_ALLOWED_EMAILS`.

| Comando (`main`) | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo con Vite |
| `npm run build` | Compila a `dist/` |
| `npm run lint` | ESLint |
| `npm test` | Pruebas con Vitest |
| `npm run test:mcp` | Pruebas del servidor MCP |
| `npm run test:rules` | Reglas de Firestore contra el emulador |

La CI (`.github/workflows/ci.yml`) pasa lint, pruebas, build, reglas de Firestore y Gitleaks en cada PR.

## Documentación

- [docs/SECRETS.md](docs/SECRETS.md): gestión de secretos.
- [docs/APP_CHECK.md](docs/APP_CHECK.md): App Check y medidas contra abuso.
- [docs/WEB_PUSH.md](docs/WEB_PUSH.md): recordatorios Web Push.
- [zenith-mcp/README.md](zenith-mcp/README.md): servidor MCP y adaptador stdio.

## Créditos

Ilustraciones de ejercicios de [Open Exercise Illustrations](https://github.com/hitmanrepo/open-exercise-illustrations) (CC0). Las fotos de la cuenta de ejemplo están generadas con IA y los nombres y datos son ficticios.

## Licencia

[MIT](LICENSE) © Alvaro (Isalvan)
