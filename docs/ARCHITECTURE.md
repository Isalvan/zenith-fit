# Arquitectura

## Visión general

Zenith Fit es, en su flujo principal, una aplicación cliente que accede directamente a Firebase. No existe un backend de aplicación tradicional para las operaciones normales.

```text
Navegador / PWA
  ├─ React: vistas y estado local
  ├─ Firebase Auth: identidad
  ├─ Firestore SDK: lecturas, escrituras y caché local
  └─ Firebase Hosting: entrega del build estático

MCP experimental
  └─ Firebase Admin: acceso privilegiado (solo propietario; pendiente de rediseño)
```

## Frontend

`src/App.jsx` coordina las vistas mediante estado local y renderizado condicional. No se utiliza React Router en el código actual.

| Área | Componentes principales |
| --- | --- |
| Inicio | `Dashboard.jsx` |
| Fuerza | `WorkoutLogger.jsx`, `workout-logger/*` |
| Cardio | `CardioLogger.jsx` |
| Historial | `HistoryView.jsx` |
| Rutinas | `RoutinesView.jsx` |
| Estadísticas | `StatsView.jsx`, `stats/*` |
| Peso | `WeightView.jsx`, `weight/*` |
| Perfil y datos | `ProfileView.jsx`, `settings/*`, `ExportView.jsx` |
| Navegación | `layout/Navigation.jsx`, `layout/BentoMenu.jsx` |

El estado remoto se consulta principalmente con listeners de Firestore. Los borradores de entrenamiento y parte de la experiencia offline utilizan almacenamiento persistente del navegador.

## Firebase

`src/firebase.js` inicializa:

- Firebase Authentication y Google Sign-In.
- Firestore con long polling forzado.
- Caché persistente y coordinación entre pestañas.

Las reglas de `firestore.rules` son la frontera de autorización del cliente. Los componentes de React no deben considerarse un control de seguridad.

## PWA

`vite.config.js` genera el manifiesto y service worker. Workbox precachea los recursos del build y mantiene caches separadas para Google Fonts. Firestore administra su propia persistencia de datos.

## MCP

`zenith-mcp/index.js` es un proceso Node.js por stdio. Utiliza Firebase Admin, busca al usuario mediante un token MCP y ofrece herramientas de lectura y escritura.

Firebase Admin omite las reglas de Firestore. Por ello, el MCP actual no es una extensión segura del modelo cliente y no debe distribuirse. La arquitectura objetivo es:

```text
Cliente MCP
  └─ HTTPS + credencial de usuario limitada
       └─ Backend confiable
            ├─ verifica identidad y scopes
            ├─ deriva el UID del token
            ├─ aplica autorización y límites
            └─ usa credenciales de carga de trabajo, no JSON distribuidos
```

## Decisiones relevantes

- Firestore es la fuente de verdad remota.
- Los documentos deben estar ligados al UID autenticado.
- Los datos importados se consideran no confiables.
- Las credenciales administrativas solo pueden existir en infraestructura controlada.
- Los cambios de esquema deben actualizar código, reglas, tests y `docs/DATA_MODEL.md` en el mismo PR.

## Deuda conocida

Consulta [`ROADMAP.md`](ROADMAP.md) y las issues de seguridad abiertas. En particular: backend MCP, autorización de rutinas, validación estricta de esquemas, App Check, límites, CI y cabeceras HTTP.
