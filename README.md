# Zenith Fit

Zenith Fit es una aplicación web instalable para registrar entrenamientos de fuerza y cardio, organizar rutinas, seguir peso y progreso, y consultar estadísticas personales. El cliente está construido con React y Vite; Firebase proporciona autenticación, Firestore y hosting.

> [!WARNING]
> El servidor `zenith-mcp` es experimental. Su implementación actual utiliza Firebase Admin y no debe distribuirse a usuarios finales ni configurarse con cuentas de servicio compartidas. Consulta [`zenith-mcp/README.md`](zenith-mcp/README.md) y la [documentación de seguridad](docs/SECURITY.md).

## Funcionalidades

- Inicio de sesión con Google.
- Registro de entrenamientos de fuerza y cardio.
- Rutinas, planificación semanal y ejercicios personalizados.
- Historial, estadísticas, peso corporal y logros.
- Exportación e importación de datos en JSON.
- PWA con caché de recursos y persistencia local de Firestore.
- Notificaciones locales de entrenamiento.
- MCP experimental para consultas asistidas por IA.

## Stack

| Área | Tecnología |
| --- | --- |
| Interfaz | React 19, Vite 8, Tailwind CSS 4 |
| Componentes | Framer Motion, Lucide React |
| Gráficos | Recharts |
| Plataforma | Firebase Authentication, Firestore y Hosting |
| PWA | `vite-plugin-pwa` / Workbox |
| MCP | Node.js, Model Context Protocol SDK, Firebase Admin |

## Inicio rápido

### Requisitos

- Node.js compatible con Vite 8; se recomienda una versión LTS reciente.
- npm.
- Un proyecto Firebase para desarrollo.
- Firebase CLI solo para emuladores o despliegues.

### Instalación

```bash
git clone https://github.com/Isalvan/zenith-fit.git
cd zenith-fit
npm ci
npm run dev
```

La aplicación estará disponible en la URL indicada por Vite. No expongas el servidor de desarrollo a redes no confiables.

### Comandos

| Comando | Uso |
| --- | --- |
| `npm run dev` | Servidor local de Vite |
| `npm run build` | Genera `dist/` |
| `npm run preview` | Previsualiza el build |
| `npm run lint` | Ejecuta ESLint |
| `npm run deploy:rules` | Despliega únicamente las reglas de Firestore |

Actualmente no existe una suite automatizada completa. Consulta el [roadmap](docs/ROADMAP.md) antes de interpretar un build correcto como validación integral.

## Configuración de Firebase

El proyecto de Firebase configurado en `.firebaserc` es `zenithfit-gym`. La configuración web del SDK no es una contraseña, pero debe limitarse a las APIs necesarias y protegerse mediante reglas, App Check y controles de gasto.

Para trabajar con otro proyecto:

1. Crea un proyecto Firebase de desarrollo.
2. Habilita únicamente los proveedores de autenticación necesarios.
3. Actualiza de forma local la configuración del SDK.
4. Prueba `firestore.rules` con Emulator Suite.
5. No reutilices datos ni credenciales de producción.

Consulta [Desarrollo](docs/DEVELOPMENT.md) y [Despliegue](docs/DEPLOYMENT.md).

## Arquitectura y datos

- [Arquitectura](docs/ARCHITECTURE.md)
- [Modelo de datos](docs/DATA_MODEL.md)
- [Desarrollo local](docs/DEVELOPMENT.md)
- [Despliegue](docs/DEPLOYMENT.md)
- [Seguridad](docs/SECURITY.md)
- [Privacidad](docs/PRIVACY.md)
- [Roadmap](docs/ROADMAP.md)

## Seguridad

No abras una issue pública con secretos, tokens, datos personales o pasos de explotación. Sigue el proceso descrito en [`SECURITY.md`](SECURITY.md).

La auditoría de julio de 2026 identificó trabajo bloqueante antes de considerar el MCP apto para un escenario multiusuario. Las prioridades y dependencias se mantienen en las issues etiquetadas por título como `P0`, `P1`, `P2` y `P3`.

## Contribución y soporte

- [Guía de contribución](CONTRIBUTING.md)
- [Soporte](SUPPORT.md)
- [Código de conducta](CODE_OF_CONDUCT.md)
- [Historial de cambios](CHANGELOG.md)

## Licencia

El repositorio no publica actualmente un archivo de licencia. No asumas permisos de redistribución o reutilización fuera de los concedidos expresamente por el propietario.
