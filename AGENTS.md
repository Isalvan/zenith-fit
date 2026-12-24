# Zenith Fit

Entrenamientos y salud. Instrucciones para cualquier agente; lo que pida Alvaro en la tarea manda.

## Lo vigente
- `main` es la versión del VPS (`zenith.aetherhub.es`): React 19 y TypeScript sobre aether-backend. **Cada push a `main` publica en producción**, y solo se entra con PR.
- La versión de Firebase vive en la rama `firebase` y solo recibe arreglos. No hagas `firebase deploy` desde `main`.
- Los logros son los nuevos, calculados igual aquí (`src/stat-logic.ts`) y en el backend. Si cambias uno, cambia el otro.
- Las recompensas del árbol (temas, títulos, ventajas) no se hacen.
- Las multas viven en el backend, no aquí.
- El APK que se publica lo compila GitHub (`android-apk.yml`) y la app instalada se actualiza sola desde él. Las de prueba, en el PC de Alvaro. Nunca en el VPS.
- Los errores se avisan a Sentry solo desde la versión publicada, sin importes, correos ni datos de salud (AETHER-ERRORES-1 y 2).

## Cómo se programa aquí
- Funciona sin conexión: cada cambio va a la cola de `src/api/sync.ts` y la app genera los identificadores. Si una sesión o rutina cambió también en otro sitio, se pregunta con cuál quedarse (ZENITH-SIN-CONEXION-1); en lo demás gana el dispositivo.
- La lógica va en archivos sin React (`*-logic.ts`, `*-core.ts`, `metrics.ts`) y con su test al lado.
- El aspecto se rige por `docs/app/Diseno.md` (acento naranja `#FF552E`, fondos claros). El estilo oscuro con cian de la app antigua ya no vale.
- La demo (`?demo`) tiene que seguir funcionando sin servidor.

Comprobar: `npm run lint`, `npm test`, `npm run build`. Si tocas pantallas, `npm run test:e2e`. Detalle de la app en [docs/DESARROLLO.md](docs/DESARROLLO.md) y `docs/app/`, solo la parte que toque.

## Antes de programar
- Haz lo que se pide y nada más. Mira cómo está resuelto ya en el repo antes de añadir una dependencia, una capa o una abstracción.
- El porqué de las decisiones está en el repo privado `Isalvan/aether-vault`. Entra por su `INDICE.md`, sigue al índice de este proyecto (`indice/zenith-fit.md`) y abre solo la nota que necesites. En el PC y el VPS está clonado junto a los demás repos; en la nube, añádelo a la sesión.
- En dinero, login o datos, pregunta antes a Alvaro qué tiene que pasar en cada situación, con ejemplos. Sus respuestas se apuntan en el vault y cada una tiene un test con su código en el nombre (`ZENITH-…-1`). Se escribe el test antes que el código, tiene que fallar primero, y no se borra ni se cambia sin que él cambie la regla.

## Al terminar
- Deja una línea `Decisiones:` en tu último mensaje y en la descripción de la PR, con lo que haya decidido Alvaro, o `Decisiones: ninguna`. Sin ella, la PR sale en rojo.
- Una decisión nueva se apunta en el vault (su `AGENTS.md` dice cómo). Si cambia una regla de este archivo, cámbiala también aquí.
- Conversación, documentación, commits y PRs en español. Commits a nombre de Alvaro, sin `Co-Authored-By`.
- Di qué has probado de verdad y qué no.
