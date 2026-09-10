# Reporte de Auditoría de Seguridad y Gestión de Dependencias

**Fecha:** Marzo 2025
**Proyecto:** ZenithFit & Zenith-MCP
**Prioridad:** P0 (Resuelto)

---

## 1. Resumen Ejecutivo

Se ha completado la auditoría y depuración de dependencias vulnerables en la aplicación principal (`zenithfit`) y el servidor MCP (`zenith-mcp`).

- **Aplicación (Producción - `npm audit --omit=dev`):** 0 vulnerabilidades (0 Críticas, 0 Altas, 0 Moderadas).
- **Aplicación (Árbol Completo de Desarrollo):** 0 Críticas, 0 Altas, 8 Moderadas (transitivas de Herramientas de Desarrollo / `firebase-tools`).
- **Servidor MCP (`zenith-mcp`):** 0 Críticas, 0 Altas, 8 Moderadas (transitivas de SDKs de `firebase-admin`).

---

## 2. Acciones Realizadas

### A. Aplicación (`package.json`)
1. **Eliminación de dependencias directas no utilizadas:**
   - `html-to-image`: Sin uso en el código fuente.
   - `react-is`: Sin uso en el código fuente.
   - `react-router-dom`: Sin uso en el código fuente (el enrutamiento se gestiona mediante vistas condicionales en React 19).
   - `react-virtualized-auto-sizer`: Sin uso en el código fuente.

2. **Actualización de dependencias directas:**
   - `firebase`: Actualizado a `^12.19.0`.
   - `vite`: Actualizado a `^8.3.0`.
   - `firebase-tools`: Actualizado a `^15.30.0`.

3. **Inclusión de overrides dirigidos:**
   - Override para `vite` en `vite-plugin-pwa` para mantener consistencia con Vite v8.

### B. Servidor MCP (`zenith-mcp/package.json`)
1. **Actualización de dependencias directas:**
   - `@modelcontextprotocol/sdk`: Actualizado a `^1.30.0`.
   - `firebase-admin`: Actualizado a `^13.10.0`.

2. **Auditoría del protocolo stdio:**
   - Verificado el funcionamiento sin vulnerabilidades críticas ni altas en el árbol de runtime.

### C. Integración en CI (`.github/workflows`)
Se han actualizado las acciones de GitHub (`firebase-hosting-pull-request.yml` y `firebase-hosting-merge.yml`) para incluir los pasos de verificación de auditoría en cada Pull Request y despliegue:
- `npm audit --omit=dev` (Aplicación)
- `cd zenith-mcp && npm audit` (MCP)

---

## 3. Análisis de Alcance y Vulnerabilidades Moderadas Restantes

Las vulnerabilidades restantes son exclusivamente de severidad **Moderada** y corresponden a paquetes transitivos en herramientas de desarrollo o SDKs de Firebase. No afectan al paquete final de producción (bundle web) ni contienen rutas explotables en el servidor MCP.

### A. Herramientas de Desarrollo (Aplicación Root)
1. **`@opentelemetry/core` (<2.8.0)**
   - **Ruta de dependencia:** `firebase-tools` -> `@google-cloud/pubsub` -> `@opentelemetry/core`.
   - **Alcance / Exposición:** Solo en `devDependencies` (`firebase-tools` CLI local y emuladores). No forma parte de los assets servidos al cliente final.
   - **Plan de actualización:** Se actualizará automáticamente cuando `firebase-tools` publique un parche menor de sus dependencias internas.

2. **`csv-parse` (<7.0.2)**
   - **Ruta de dependencia:** `firebase-tools` -> `csv-parse`.
   - **Alcance / Exposición:** Exclusivamente en `firebase-tools` CLI.
   - **Plan de actualización:** Controlado por el ciclo de actualización de `firebase-tools`.

3. **`qs` (2.2.5 - 6.15.3)**
   - **Ruta de dependencia:** Herramientas transitivas de desarrollo.
   - **Alcance / Exposición:** Exclusivamente entorno local / dev server.
   - **Plan de actualización:** Bumps automáticos de herramientas dev.

4. **`stream-json` (<=3.4.0)**
   - **Ruta de dependencia:** `firebase-tools` -> `stream-json`.
   - **Alcance / Exposición:** Herramienta interna de CLI de Firebase.
   - **Plan de actualización:** Pendiente de release upstream por parte de Firebase CLI.

### B. SDK de Servidor (`zenith-mcp`)
1. **`uuid` (<11.1.1)**
   - **Ruta de dependencia:** `firebase-admin` -> `@google-cloud/firestore` / `@google-cloud/storage` / `google-gax` -> `gaxios` / `teeny-request` -> `uuid`.
   - **Alcance / Exposición:** Afecta a llamados con buffer explícito en `uuid.v3`/`v5`/`v6`. `zenith-mcp` no realiza llamadas directas a estas APIs de `uuid`.
   - **Plan de actualización:** Para actualizar a la versión corregida de `uuid` se requiere la actualización mayor a `firebase-admin@14`. Se planificará la migración a `firebase-admin` v14 tras validar los breaking changes en el entorno MCP.
