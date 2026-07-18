# Desarrollo local

## Preparación

```bash
npm ci
npm run dev
```

Utiliza un proyecto Firebase de desarrollo separado siempre que el cambio implique reglas, datos, autenticación o pruebas destructivas.

## Flujo recomendado

1. Crea una rama desde `main`.
2. Instala exactamente el lockfile con `npm ci`.
3. Implementa un cambio acotado.
4. Ejecuta lint y build.
5. Prueba manualmente el flujo afectado.
6. Si cambian datos o autorización, añade pruebas de Emulator Suite.
7. Actualiza documentación y criterios de aceptación.

```bash
npm run lint
npm run build
```

## Estructura

```text
src/
├─ components/       vistas y componentes
├─ db/               catálogo y modelos auxiliares
├─ hooks/            autenticación, métricas y datos
├─ utils/            lógica transversal
├─ firebase.js       inicialización Firebase
└─ App.jsx           composición de vistas

zenith-mcp/          servidor MCP conectado al backend autenticado
docs/                documentación canónica
.agent/              herramientas auxiliares para agentes
.github/             plantillas y configuración comunitaria
```

## Convenciones

- JavaScript y JSX con módulos ES en el frontend.
- Componentes funcionales y hooks.
- No llamar hooks condicionalmente.
- No confiar en validaciones del cliente para autorización.
- No registrar tokens, documentos sensibles ni credenciales.
- Mantener IDs estables para entidades; no utilizar nombres visibles como identidad persistente.
- Evitar nuevas dependencias si la plataforma o las existentes ya cubren el caso.
- No utilizar `dangerouslySetInnerHTML` para datos de usuario.

## Firestore

Para cualquier colección nueva:

1. Documenta ruta, propietario y esquema.
2. Añade reglas de creación, lectura, actualización y borrado.
3. Impide cambiar el propietario.
4. Rechaza campos desconocidos, tipos erróneos y tamaños excesivos.
5. Añade índices solo cuando una consulta real lo requiera.
6. Prueba usuario propietario, otro usuario y usuario anónimo.

## Datos locales

Zenith Fit usa IndexedDB mediante Firestore y `localStorage` para borradores. Todo cambio debe contemplar:

- Separación entre usuarios del mismo navegador.
- Caducidad y versión del esquema.
- Limpieza al completar, descartar o solicitar borrado local.
- Compatibilidad entre pestañas.
- Fallos de cuota o JSON corrupto.

## Dependencias

Antes de añadir una dependencia:

- Comprueba si ya existe una alternativa instalada.
- Revisa mantenimiento, licencia y advisories.
- Confirma que realmente se importa.
- Ejecuta `npm audit` en el proyecto afectado.
- No apliques `npm audit fix --force` sin revisar cambios incompatibles.

El frontend y `zenith-mcp` tienen lockfiles separados.

## Agentes auxiliares

La carpeta `.agent/` contiene material de soporte para herramientas de desarrollo. No es una dependencia de producción ni una fuente de verdad de la arquitectura. Las decisiones de proyecto viven en este directorio `docs/`.
