<div align="center">

# Zenith Fit

**Entrenamientos de fuerza y cardio, con progreso, logros y planificación semanal.**

Web instalable (PWA) y app Android · Funciona sin conexión · En español

![Inicio de Zenith Fit en escritorio](docs/capturas/escritorio-home.webp)

</div>

Zenith Fit sirve para apuntar cada serie en el gimnasio sin perder tiempo y ver cómo evoluciona tu fuerza. Es un proyecto personal dentro del ecosistema Aether. El código es abierto, pero en la app publicada solo se entra con invitación.

> Las capturas son de la cuenta de ejemplo, con datos ficticios. Puedes abrirla en tu ordenador siguiendo [estos pasos](#probarla-en-local), sin cuenta ni servidor.

## Qué hace

- **Sesiones paso a paso.** Rutina del día y series con kilos, repeticiones y RPE. A mano quedan lo que hiciste la última vez, tu récord estimado y el descanso.
- **Rutinas y ciclo semanal.** Ciclos de hasta 12 semanas con semanas de descarga, plantillas reutilizables e importación y exportación en JSON.
- **Biblioteca de 419 ejercicios** con ilustraciones, filtros por músculo y material, favoritos y ejercicios propios.
- **Progreso.** 1RM estimado, carga máxima y volumen por ejercicio, además de cardio, medidas y resúmenes mensuales.
- **Logros.** 33 logros con niveles y una racha que puedes proteger los días que no entrenas.
- **Peso corporal** con objetivo y tendencia.
- **Salud.** La app Android sube los datos de Health Connect, como el sueño, los pasos o el pulso.
- **Sin conexión.** Los cambios se guardan primero en el dispositivo y se envían al volver la red.
- **Asistentes de IA.** Claude o ChatGPT pueden consultar y registrar entrenos mediante MCP.

## Capturas

| Sesión en curso | Progreso |
|---|---|
| ![Sesión de fuerza en curso](docs/capturas/escritorio-strength.webp) | ![Estadísticas por ejercicio](docs/capturas/escritorio-stats.webp) |
| **Logros** | **Rutinas** |
| ![Colección de logros](docs/capturas/escritorio-achievements.webp) | ![Lista de rutinas](docs/capturas/escritorio-routines.webp) |
| **Planificación semanal** | **Biblioteca de ejercicios** |
| ![Ciclo semanal](docs/capturas/escritorio-plan.webp) | ![Biblioteca con ilustraciones](docs/capturas/escritorio-library.webp) |
| **Historial** | **Peso corporal** |
| ![Historial de sesiones](docs/capturas/escritorio-history.webp) | ![Evolución del peso](docs/capturas/escritorio-weight.webp) |

<p align="center">
  <img src="docs/capturas/movil-home.webp" width="24%" alt="Inicio en móvil">
  <img src="docs/capturas/movil-strength.webp" width="24%" alt="Sesión en móvil">
  <img src="docs/capturas/movil-stats.webp" width="24%" alt="Estadísticas en móvil">
  <img src="docs/capturas/movil-achievements.webp" width="24%" alt="Logros en móvil">
</p>

## Cómo está hecha

La app usa React 19, TypeScript estricto y Vite, con CSS propio. En Android se empaqueta con Capacitor. Los datos de cada cuenta viven en [aether-backend](https://github.com/Isalvan/aether-backend), un servidor en Laravel que comparten las apps de Aether.

Cada cambio se guarda en el dispositivo y entra en una cola que se envía al servidor en cuanto hay red. Si otro dispositivo cambia algo, llega en tiempo real por Reverb.

| Rama | Contenido |
|---|---|
| `main` | La versión publicada. Cada cambio que entra se despliega solo. |
| `firebase` | La versión anterior, sobre Firebase. Solo recibe arreglos. |

## Probarla en local

Necesitas Node.js 22.12 o posterior.

```sh
npm ci
npm run dev
```

Abre `http://localhost:5173/?demo` para entrar en la cuenta de ejemplo. Todo se queda en tu navegador.

Para las comprobaciones básicas:

```sh
npm run lint
npm test
npm run build
```

## Documentación

- [Desarrollo](docs/DESARROLLO.md): variables, conexión con el backend, sincronización, estructura del código y pruebas.
- [Android](docs/ANDROID.md): compilar la app y permisos de salud.
- [Especificación](docs/app/Zenith-Fit.md) y [sistema visual](docs/app/Diseno.md).

## Créditos

Las ilustraciones de los ejercicios son de [Open Exercise Illustrations](https://github.com/hitmanrepo/open-exercise-illustrations) (CC0). Las fotos están generadas con IA. Las licencias de fuentes, iconos y librerías están en [`licencias/`](licencias/).

## Licencia

[MIT](LICENSE)
