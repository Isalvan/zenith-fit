# Arquitectura

## Visión general

Zenith Fit combina una PWA React con Firebase para los flujos interactivos y un backend autenticado para las capacidades MCP y las operaciones que requieren controles adicionales.

```text
Navegador / PWA
  ├─ React: vistas y estado local
  ├─ Firebase Auth: identidad
  ├─ App Check: atestación del cliente
  ├─ Firestore SDK: datos y caché local
  └─ Firebase Hosting: entrega del build

Cliente MCP
  └─ HTTPS + token revocable con scopes
       └─ Backend confiable
            ├─ verifica identidad y permisos
            ├─ deriva el UID
            ├─ aplica autorización y límites
            └─ accede a Firestore con identidad de carga de trabajo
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

El estado remoto se consulta principalmente con listeners de Firestore. Los borradores de entrenamiento y la experiencia offline utilizan almacenamiento persistente del navegador con separación por usuario, versión y caducidad.

## Firebase

`src/firebase.js` inicializa Authentication, App Check y Firestore. Las reglas aplican propiedad, campos permitidos, tipos, rangos y límites. Las operaciones sensibles se prueban con identidades de propietario, otro usuario y usuario anónimo.

La configuración web de Firebase identifica el proyecto y puede aparecer en el bundle. La protección reside en Authentication, App Check, Firestore Rules, restricciones de API, cuotas y monitorización.

## PWA

`vite.config.js` genera el manifiesto y el service worker. Workbox precachea los recursos del build y mantiene caches separadas para Google Fonts. Firestore administra su propia persistencia de datos.

## MCP

`zenith-mcp` se comunica con un backend HTTPS. El cliente no recibe credenciales IAM ni cuentas de servicio. Los tokens se almacenan en el servidor mediante hash, tienen caducidad, pueden revocarse y limitan capacidades mediante scopes.

El backend:

1. Verifica la credencial.
2. Obtiene el UID del contexto autenticado.
3. Comprueba el propietario del recurso.
4. Aplica validación, límites y rate limiting.
5. Solicita confirmación para escrituras cuando corresponde.
6. Registra eventos de seguridad sin tokens ni datos sensibles.

## Decisiones de diseño

- Firestore es la fuente de verdad remota.
- El UID procede siempre de una identidad verificada.
- Los propietarios de documentos son inmutables.
- Los datos importados y los textos del usuario se consideran no confiables.
- Las credenciales administrativas solo existen en infraestructura controlada.
- Los cambios de esquema actualizan código, reglas, tests y `docs/DATA_MODEL.md` en el mismo PR.
- Estadísticas y récords derivados deben ser transaccionales o reconstruibles de forma idempotente.

## Referencias

- [Modelo de datos](DATA_MODEL.md)
- [Desarrollo](DEVELOPMENT.md)
- [Despliegue](DEPLOYMENT.md)
- [Seguridad](SECURITY.md)
- [Privacidad](PRIVACY.md)
