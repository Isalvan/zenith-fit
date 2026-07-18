# Contexto del proyecto para asistentes

Zenith Fit es una PWA de seguimiento de entrenamiento construida con React 19, Vite 8 y Firebase. Este archivo orienta a asistentes de desarrollo; la documentación canónica vive en [`README.md`](README.md) y [`docs/`](docs/).

## Prioridades

1. Proteger datos y aislamiento entre usuarios.
2. No introducir ni reproducir secretos.
3. Mantener compatibilidad con la persistencia local y la PWA.
4. Evitar fuentes de verdad duplicadas en Firestore.
5. Actualizar reglas, tests y documentación junto con cualquier cambio de esquema.

## Arquitectura resumida

- `src/App.jsx`: composición de vistas mediante estado local.
- `src/firebase.js`: Authentication y Firestore con caché persistente.
- `src/components/`: interfaz y flujos de producto.
- `firestore.rules`: autorización del acceso cliente.
- `zenith-mcp/`: integración experimental con Firebase Admin.
- `docs/ARCHITECTURE.md`: descripción completa.

## Comandos

```bash
npm ci
npm run dev
npm run lint
npm run build
```

El proyecto no dispone aún de una suite automatizada completa. No describir un cambio como validado únicamente porque compile.

## Reglas de seguridad

- El frontend no es una frontera de autorización.
- Derivar el UID desde la identidad autenticada.
- Impedir cambios de propietario.
- Tratar imports, nombres y notas como contenido no confiable.
- No distribuir cuentas de servicio para el MCP.
- No guardar bearer tokens en documentos legibles por el cliente.
- No ejecutar `npm audit fix --force` sin revisar breaking changes.
- Consultar [`docs/SECURITY.md`](docs/SECURITY.md) y las issues P0/P1 antes de cambios relacionados.

## Modelo de datos

Consulta [`docs/DATA_MODEL.md`](docs/DATA_MODEL.md). Si el código contradice ese documento, investiga la implementación y actualiza ambos; no inventes una tercera estructura.

## Interfaz

- Tema oscuro, acento cian y componentes responsivos.
- Mantener targets táctiles y navegación por teclado.
- No introducir claims de seguridad o biometría que el producto no implemente.
- Utilizar los componentes de `src/components/ui/` antes de crear variantes nuevas.

## Herramientas de `.agent/`

La carpeta `.agent/` contiene material auxiliar y genérico. No es fuente de verdad del producto, no se ejecuta en producción y puede mencionar capacidades que Zenith Fit no usa. Las decisiones vigentes están en `docs/` y GitHub Issues.

## Información obsoleta eliminada

No atribuir a Zenith Fit arquitectura, cronjobs o integraciones de otros proyectos. En particular, una antigua memoria sobre “LootRadar” no pertenecía a este repositorio.
