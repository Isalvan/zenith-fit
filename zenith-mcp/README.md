# ZenithFit MCP Server (Cloudflare Workers & ChatGPT Connect)

Servidor Model Context Protocol (MCP) para ZenithFit adaptado a **Cloudflare Workers Free** y compatible con **ChatGPT Custom Actions / Developer Mode**, Claude Desktop y clientes MCP estándar.

Permite consultar entrenamientos, registrar rutinas, analizar volumen y evolución sin necesidad de tener un ordenador encendido y sin costes de hosting o servicios de pago.

---

## Herramientas disponibles

El servidor MCP ofrece herramientas organizadas en 7 grupos funcionales y el prompt `disenar_mesociclo`. Las herramientas de escritura requieren un token con scope `write` y están estrictamente protegidas:





### Entrenos

| Herramienta | Tipo | Para qué sirve | Parámetros principales |
|---|---|---|---|
| `get_fitness_history` | Lectura | Obtiene el historial de entrenamientos con desglose completo de series, dropsets, cardio, tiempos y notas, aplicando límites defensivos y filtros de fecha. | `limit` (opcional, 1..100, default 20), `startDate` (opcional, ISO o YYYY-MM-DD), `endDate` (opcional, ISO o YYYY-MM-DD), `cursor` (opcional, ID del último entreno para paginación estable). |
| `find_sets` | Lectura | Busca series por ID o nombre parcial, ignorando tildes y mayúsculas. Incluye drops con `dropIndex`; devuelve fecha efectiva, `dateId` de Madrid, peso, reps, RPE, `workoutId` e índices. Orden descendente por fecha e ID, e índices ascendentes para desempatar. | `exercise` (obligatorio), `minWeight`, `minReps` (opcionales, ≥ 0), `setType` (`W`, `R`, `F`), `from`, `to` (opcionales, YYYY-MM-DD inclusivo en Madrid o ISO con zona), `limit` (1..100, default 50), `cursor` (opaco, `nextCursor` de la respuesta). |
| `get_muscle_volume` | Lectura | Series efectivas y volumen kg × reps por músculo y semana (lunes a domingo). Excluye W y series sin reps completadas; un dropset cuenta una serie y suma sus drops. Prioriza `muscle` histórico, después biblioteca base/personalizada y finalmente OTROS. | `weeks` (opcional, 1..26, default 4; incluye semana actual parcial). |
| `log_workout` | Escritura | Guarda un nuevo entrenamiento de fuerza (requiere lista `exercises` no vacía) o de cardio (requiere `cardioStats`). | `sessionType` (opcional: `strength` o `cardio`, default `strength`), `exercises` (requerido en fuerza, hasta 50 ejercicios con series), `cardioStats` (requerido en cardio: `type`, `duration`, y opcionales `distance`, `calories`, `heartRate`, `steps`), `name` (opcional), `date` (opcional, YYYY-MM-DD o ISO), `startTime`/`endTime` (opcionales, HH:mm), `notes` (opcional), `requestId` (opcional, evita duplicados). |
| `update_workout` | Escritura | Edita la cabecera y el contenido de un entrenamiento mediante reemplazo completo de `exercises` o mediante una lista atómica de `operations` (nunca ambos a la vez). | `workoutId` (obligatorio), `expectedUpdatedAt` (opcional), cabecera (`name`, `date`, `startTime`, `endTime`, `notes`, `cardioStats`), y bien `exercises` (reemplazo completo) o bien `operations` (lista de operaciones: `replace_exercise`, `update_set`, `add_set`, `remove_set`, `add_exercise`, `remove_exercise`, `move_exercise`, `update_drop`). |
| `delete_workout` | Escritura | Borra un entrenamiento propio previa confirmación del usuario y devuelve una copia completa del documento eliminado para poder recrearlo. | `workoutId` (obligatorio), `expectedUpdatedAt` (opcional). |
| `merge_workouts` | Escritura | Fusiona dos entrenamientos propios combinando y alineando series y ejercicios por volumen, conservando los originales por defecto o eliminándolos previa confirmación. | `workoutIds` (obligatorio, array de 2 IDs), `deleteOriginals` (opcional, default false), `name` (opcional), `expectedUpdatedAt` (opcional, mapa de `workoutId` a `updatedAt`), `dateChoice` (`A`, `B`, `custom`), `customDate` (opcional), `startTimeChoice` (`A`, `B`), `endTimeChoice` (`A`, `B`), `notesChoice` (`A`, `B`, `both`, `custom`), `customNotes` (opcional). |

### Ejercicios

| Herramienta | Tipo | Para qué sirve | Parámetros principales |
|---|---|---|---|
| `get_exercise_catalog` | Lectura | Consulta el catálogo unificado de ejercicios base y personalizados del usuario con nombres canónicos, grupo muscular, tipo y alternativas. | `category` (opcional, filtro por grupo muscular), `search` (opcional, término de búsqueda). |
| `create_custom_exercise` | Escritura | Crea un ejercicio personalizado en la biblioteca del usuario, rechazando nombres duplicados al normalizar tildes, espacios y mayúsculas. | `name` (obligatorio, 1..60 caracteres), `muscle` (obligatorio: `PECHO`, `ESPALDA`, `PIERNAS`, `HOMBROS`, `BRAZOS`, `CORE`, `OTROS`), `type` (obligatorio: `BARRA`, `MANCUERNA`, `MÁQUINA`, `CABLE`, `PESO CORPORAL`, `KETTLEBELL`, `BANDA`), `requestId` (opcional, evita duplicados). |
| `update_custom_exercise` | Escritura | Edita los metadatos de un ejercicio en la biblioteca personalizada mediante `exerciseDocId` sin modificar las copias históricas en entrenos o rutinas. | `exerciseDocId` (obligatorio), `expectedUpdatedAt` (opcional), `name` (opcional), `muscle` (opcional), `type` (opcional). |
| `delete_custom_exercise` | Escritura | Borra un ejercicio personalizado de la biblioteca previa confirmación del usuario, conservando copias y referencias en entrenos y rutinas, y devuelve una copia completa. | `exerciseDocId` (obligatorio), `expectedUpdatedAt` (opcional). |

### Rutinas y plan semanal

| Herramienta | Tipo | Para qué sirve | Parámetros principales |
|---|---|---|---|
| `get_routines` | Lectura | Obtiene las rutinas guardadas del usuario con la lista detallada de ejercicios, alternativas, series y dropsets. | Ninguno. |
| `create_routine` | Escritura | Crea una nueva rutina de entrenamiento validando y sanitizando rigurosamente sus ejercicios y series. | `name` (obligatorio, 1..100 caracteres), `exercises` (obligatorio, lista de ejercicios con series), `requestId` (opcional, evita duplicados). |
| `update_routine` | Escritura | Actualiza una rutina existente comprobando atómicamente la propiedad y versión del documento. | `routineId` (obligatorio), `name` (obligatorio), `exercises` (obligatorio), `expectedUpdatedAt` (opcional). |
| `delete_routine` | Escritura | Borra una rutina propia previa confirmación del usuario, conservando sus referencias en el plan semanal y plantillas, y devuelve una copia completa. | `routineId` (obligatorio), `expectedUpdatedAt` (opcional). |
| `get_weekly_plan` | Lectura | Lee el plan semanal activo (días 0..6, donde 0 es domingo) y las plantillas guardadas con sus IDs, versiones y nombres de rutinas asignadas. | Ninguno. |
| `update_weekly_plan` | Escritura | Actualiza el ciclo de entrenamiento de 1 a 12 semanas, la fecha de inicio o las asignaciones de rutinas por día (reemplazando el mapa completo). | `weeksCount` (opcional, 1..12), `weeks` (opcional, mapa de semanas 0..11 a días 0..6 con `routineId` o `null` para descanso), `startDate` (opcional, YYYY-MM-DD), `manualActiveWeek` (opcional, 0..11 o `null`), `expectedUpdatedAt` (opcional). |
| `save_weekly_template` | Escritura | Guarda como plantilla reutilizable una copia del plan semanal actual con nombre, semanas y asignaciones. | `name` (obligatorio, 1..200 caracteres), `requestId` (opcional, evita duplicados), `expectedUpdatedAt` (opcional). |
| `apply_weekly_template` | Escritura | Activa una plantilla propia reemplazando el plan activo, reiniciando el ciclo desde hoy y restableciendo la semana activa previa confirmación del usuario. | `templateId` (obligatorio), `expectedUpdatedAt` (opcional, del plan actual), `expectedTemplateUpdatedAt` (opcional, de la plantilla). |
| `delete_weekly_template` | Escritura | Borra una plantilla propia previa confirmación del usuario sin modificar el plan activo y devuelve una copia completa de la plantilla eliminada. | `templateId` (obligatorio), `expectedUpdatedAt` (opcional). |

### Peso

| Herramienta | Tipo | Para qué sirve | Parámetros principales |
|---|---|---|---|
| `get_weight_history` | Lectura | Obtiene el historial de mediciones de peso corporal registradas por el usuario, ordenadas cronológicamente de forma descendente con notas. | `limit` (opcional, 1..100, default 30). |
| `log_weight` | Escritura | Registra peso en kg redondeado a una décima para una fecha concreta (por defecto hoy en Europe/Madrid), sobrescribiendo la entrada si ya existe ese día. | `weight` (obligatorio, > 0 y <= 1000 kg), `date` (opcional, YYYY-MM-DD, no admite fechas futuras), `note` (opcional, hasta 1000 caracteres), `expectedUpdatedAt` (opcional). |
| `update_weight_entry` | Escritura | Edita un registro de pesaje propio existente para una fecha determinada conservando los campos no enviados. | `date` (obligatorio, YYYY-MM-DD), `weight` (opcional), `note` (opcional), `expectedUpdatedAt` (opcional). |
| `delete_weight_entry` | Escritura | Borra un registro de pesaje previa confirmación del usuario y devuelve una copia completa del pesaje eliminado. | `date` (obligatorio, YYYY-MM-DD), `expectedUpdatedAt` (opcional). |

### Perfil

| Herramienta | Tipo | Para qué sirve | Parámetros principales |
|---|---|---|---|
| `get_user_profile` | Lectura | Obtiene el perfil físico del usuario (edad calculada, peso báscula vs peso ajustes, altura, disponibilidad, lesiones y objetivos). | Ninguno. |
| `update_user_profile` | Escritura | Edita datos físicos y de entrenamiento del perfil (al enviar `availableDays` se debe enviar también `weeklyTarget` igual a su longitud). | `expectedUpdatedAt` (opcional), `height`, `weight`, `targetWeight`, `birthDate`, `goal` (`''`, `Hipertrofia`, `Fuerza`, `Perdida de Grasa`, `Mantenimiento`, `Rendimiento`), `availableDays` (array de enteros 0..6), `weeklyTarget` (0..7), `injuries`, `description`, `effortScale` (`RPE`, `RIR`), `unit`. |

### Racha y penalización

| Herramienta | Tipo | Para qué sirve | Parámetros principales |
|---|---|---|---|
| `get_streak_protections` | Lectura | Obtiene el estado de la racha canónica actual y los días protegidos activos justificados (enfermedad, viajes, descanso). | Ninguno. |
| `add_streak_protection` | Escritura | Crea una entrada por día en un rango inclusivo de hasta 31 días, atómicamente y con timestamps del servidor; si alguna existe devuelve 409 sin altas parciales. Conviene confirmar porque afecta a racha y multas. Ante lesión, propone adaptar las rutinas y confirma antes de cambiarlas. | `date` (inicio obligatorio, YYYY-MM-DD), `endDate` (opcional; default `date`), `reason` (`sick`, `vacation`, `personal`, `other`, `injury`), `zone` (opcional, solo lesión, 1..100 caracteres), `notes` (opcional, hasta 500 caracteres). |
| `update_streak_protection` | Escritura | Edita el motivo, notas o zona; omitir `notes` o `zone` los elimina. Ante lesión, propone adaptar las rutinas afectadas y confirma antes de cambiarlas. | `date` y `reason` obligatorios, `zone` (opcional, solo `injury`, 1..100 caracteres), `notes` (opcional), `expectedUpdatedAt` (opcional). |
| `delete_streak_protection` | Escritura | Borra una protección de racha y devuelve su copia completa previa confirmación del usuario (altera la racha y las penalizaciones). | `date` (obligatorio, YYYY-MM-DD), `expectedUpdatedAt` (opcional). |
| `get_penalty_status` | Lectura | Consulta el estado de penalizaciones, el balance semanal y los últimos días evaluados por el worker (solo lectura; nunca escribe penalizaciones). | `limit` (opcional, 1..180, default 180). |
| `get_penalty_forecast` | Lectura | Previsión de la semana actual: fechas programadas, cubiertas por entreno/protección, pendientes, días restantes, déficit inevitable e importe en juego. Respeta `startDate` alineada al lunes, `weeksCount` y `manualActiveWeek`. Usa `nextPenaltyAmount` si existe; si falta, multa base × `currentMultiplier` disponible (o base sola). Expone gracia y semanas limpias si el worker las publica, o `null` si se desconocen. | Ninguno. |

### Récords y logros

| Herramienta | Tipo | Para qué sirve | Parámetros principales |
|---|---|---|---|
| `get_personal_records` | Lectura | Consulta los récords personales (peso máximo y 1RM estimado) por ejercicio sobre el historial hasta 1000 entrenos, excluyendo calentamientos e incluyendo dropsets. | `exercise` (opcional, ID canónico o parte del nombre), `muscle` (opcional, grupo muscular). |
| `get_achievements` | Lectura | Consulta los logros desbloqueados por el usuario y su progreso actual según las estadísticas persistidas de la aplicación. | Ninguno. |

## Calendario, resultados y prompts

Las consultas nuevas usan `date ?? createdAt` como fecha efectiva, Europe/Madrid y semanas de lunes a domingo, incluidos los cambios de hora. Recorren el historial propio completo sin restringir por `createdAt`; `get_muscle_volume` devuelve también semanas vacías. Las respuestas MCP contienen `structuredContent` y las tres consultas están anotadas con `readOnlyHint: true`.

En la previsión, `scheduledDays` y `pendingDays` describen asignaciones por fecha; `pendingCount` es el saldo de cuota flexible calculado como la app (sesiones de fuerza y protecciones de la semana), por lo que no tiene por qué coincidir con la longitud de `pendingDays`. El cardio no cubre cuota. `amountAtRisk` es saldo pendiente × importe unitario; los días de gracia se informan por separado, sin inventar reglas si el worker no los publica. Se expone `strict` cuando el worker usa el modo estricto, con sus plazos. La previsión no ejecuta ni altera multas.

`prompts/list` anuncia `disenar_mesociclo` y `prompts/get` lo recupera sin argumentos. Guía la lectura de volumen, duración/frecuencia reales, perfil, protecciones y plan; propone un bloque de 4 a 6 semanas con progresión y descarga final. Exige confirmación del usuario antes de usar las herramientas existentes de rutinas y plan para guardarlo.

## Garantías de escritura

Todas las escrituras ejecutadas a través del servidor MCP aplican salvaguardas estrictas para mantener la consistencia de los datos y asegurar la sincronización bidireccional con la aplicación web:

1. **Comprobación de propiedad (Anti-IDOR)**: Cada operación de escritura o acceso comprueba atómicamente que el documento pertenezca al `userId` autenticado. Si el documento pertenece a otro usuario se rechaza con código `403` (prohibido) y si no existe se responde con `404`, impidiendo modificar o suplantar recursos ajenos. Los campos de identidad (`id`, `userId` y `createdAt`) son estrictamente inmutables.
2. **Control de concurrencia y versiones (`expectedUpdatedAt`)**: Las herramientas de actualización y borrado permiten enviar `expectedUpdatedAt` con la marca temporal leída previamente. Si el documento fue alterado en Firestore tras esa lectura, la petición se rechaza con código `409` (conflicto) para evitar sobreescrituras accidentales. Asimismo, las escrituras en Firestore se realizan bajo la precondición `updateTime`, lo que impide sobreescribir cambios concurrentes o recrear documentos fantasma.
3. **Idempotencia en reintentos (`requestId`)**: Las herramientas de creación (`log_workout`, `create_routine`, `create_custom_exercise` y `save_weekly_template`) admiten un parámetro opcional `requestId` (8 a 64 caracteres `[A-Za-z0-9_-]`). Con él, el identificador del documento generado se calcula de forma determinista mediante hash SHA-256; si la petición se reintenta por problemas de red o tiempo de espera, no se duplica el recurso y se devuelve el ya creado indicando `idempotentReplay: true`.
4. **Borrados con confirmación previa y copia de seguridad**: Las herramientas destructivas marcadas con `destructiveHint: true` (`delete_workout`, `delete_custom_exercise`, `delete_routine`, `delete_weekly_template`, `delete_weight_entry`, `delete_streak_protection`, `apply_weekly_template`, y `merge_workouts` cuando `deleteOriginals=true`) requieren que el cliente o asistente confirme explícitamente la acción con el usuario antes de proceder. Toda operación de borrado devuelve una copia íntegra del documento eliminado en la respuesta estructurada para permitir su recuperación o recreación.
5. **Conformidad con el esquema de `firestore.rules`**: Cada escritura replica fielmente la lógica de negocio de la aplicación y respeta al detalle el esquema y las restricciones `hasOnly` impuestas por `firestore.rules`. Ninguna herramienta inyecta campos no permitidos ni omite campos requeridos, garantizando que los datos creados o modificados por el MCP puedan ser consultados y editados con normalidad desde la interfaz de usuario de ZenithFit.
6. **Edición granular y conservación de series en `update_workout`**: En `update_workout`, las modificaciones se pueden estructurar mediante una lista ordenada de `operations` atómicas con índices base 0 idénticos a los que expone el historial (`exerciseIndex`, `setIndex`, `dropIndex`). Las operaciones soportadas son `replace_exercise`, `update_set`, `add_set`, `remove_set`, `add_exercise`, `remove_exercise`, `move_exercise` y `update_drop`. La operación `replace_exercise` sustituye la identidad del ejercicio preservando intactas todas sus series asociadas.

Ejemplo de actualización granular mediante operaciones en `update_workout`:

```json
{
  "workoutId": "ID_DEL_ENTRENO",
  "operations": [
    { "op": "replace_exercise", "exerciseIndex": 0, "exerciseId": "flat-db-press" },
    { "op": "update_set", "exerciseIndex": 0, "setIndex": 1, "reps": 10, "rpe": 8 }
  ]
}
```

---

## 🌟 Arquitectura y Mejoras de Seguridad

1. **Sin cuentas de servicio distribuidas en clientes**:
   - La credencial administrativa de Firebase Service Account reside exclusivamente como un secreto encriptado en Cloudflare Workers (`FIREBASE_SERVICE_ACCOUNT`).
   - El cliente de ChatGPT o Claude únicamente utiliza un `Bearer Token` (`zf_sk_...`) con permisos limitados (scopes `read` o `read`+`write`).
2. **Hash criptográfico de tokens**:
   - El backend nunca almacena tokens en texto claro. Almacena únicamente el hash `SHA-256` en la colección `mcp_tokens/{hash}` con fecha de expiración y revocación.
3. **Control de concurrencia y autorización estricta (Anti-IDOR)**:
   - `update_routine` verifica existencia y propietario de forma atómica antes de actualizar; rechaza con `403` IDs ajenos y con `404` IDs inexistentes (sin crear documentos fantasma).
   - Los campos `userId` y `createdAt` son estrictamente inmutables.
4. **Paginación y límites defensivos**:
   - `get_fitness_history` aplica límites (default 20, máximo 100), ordenación determinista por fecha e ID, y validación estricta de filtros temporales (`startDate <= endDate`).

---

## 🛠️ Despliegue en Cloudflare Workers (Plan Gratuito)

### 1. Requisitos Previos
- Cuenta gratuita en [Cloudflare](https://dash.cloudflare.com/)
- Node.js 18+ instalado
- CLI de Wrangler (incluido como devDependency):
  ```bash
  npx wrangler login
  ```

### 2. Configurar Secretos en Cloudflare Workers
Carga el JSON de la cuenta de servicio de Firebase como secreto encriptado (no se expone en código ni en Git):

```bash
npx wrangler secret put FIREBASE_SERVICE_ACCOUNT
# Pega el contenido JSON de tu cuenta de servicio de Firebase y presiona Enter
```

*(Opcional si tu proyecto no es `zenithfit-gym`)*:
```bash
npx wrangler secret put FIREBASE_PROJECT_ID
```

### 3. Desplegar
```bash
npx wrangler deploy
```
Obtendrás una URL del tipo:
`https://zenith-mcp.<tu-subdominio>.workers.dev/mcp`

Puedes verificar el estado en:
`https://zenith-mcp.<tu-subdominio>.workers.dev/health`

---

## 🔐 Mínimo privilegio de la cuenta de servicio del Worker

La única credencial administrativa vive como secreto del Worker (`FIREBASE_SERVICE_ACCOUNT`), nunca en clientes.

1. Crea una cuenta de servicio **dedicada** al Worker (no reutilices la de Hosting ni la de `firebase-adminsdk`).
2. Dale solo el rol **Cloud Datastore User** (`roles/datastore.user`). No necesita ningún otro.
3. Crea una clave JSON, cárgala con `npx wrangler secret put FIREBASE_SERVICE_ACCOUNT` y **borra el archivo local**.
4. Rotación: crea una clave nueva, actualiza el secreto, despliega y elimina la clave antigua en
   [IAM → Cuentas de servicio](https://console.cloud.google.com/iam-admin/serviceaccounts?project=zenithfit-gym).

Cualquier clave de cuenta de servicio que se haya descargado antes para el servidor local (`zenith-mcp` con
`firebase-admin`) **debe revocarse** en esa misma pantalla: el adaptador local ya no la usa.

---

## 🤖 Conexión con ChatGPT (OAuth 2.1)

No hay que copiar ninguna clave:

1. En ChatGPT: **Ajustes → Conectores → Añadir conector MCP** con la URL
   `https://zenith-mcp.<tu-subdominio>.workers.dev/mcp` y autenticación **OAuth**.
2. ChatGPT abre ZenithFit (`/mcp-authorize`). Si no tienes sesión, inicias sesión con Google.
3. Verás qué aplicación pide acceso y a qué dominio volverás. Pulsa **Permitir**.
   La escritura (crear y editar rutinas) es opcional y hay que marcarla.
4. Para desconectarla: **Ajustes → Zenith AI Sync → Apps conectadas → Desconectar** (efecto inmediato).

Cómo funciona:

| Pieza | Detalle |
|---|---|
| Descubrimiento | `/mcp` responde `401` con `WWW-Authenticate: Bearer resource_metadata=…`; metadatos en `/.well-known/oauth-protected-resource` (RFC 9728) y `/.well-known/oauth-authorization-server` (RFC 8414) |
| Registro de clientes | Dinámico (`POST /register`, RFC 7591), solo clientes públicos con redirect `https` |
| Autorización | `GET /authorize` con PKCE S256 obligatorio → solicitud pendiente en Firestore → consentimiento en la app (las reglas verifican que eres tú: Google, email verificado, cuenta permitida) → `GET /authorize/complete` emite el código. El ID token nunca sale de la app. |
| Tokens | Access token de 1 h y refresh token que **rota en cada uso** (la conexión caduca tras 30 días sin usarse); reutilizar uno antiguo revoca la conexión. Solo se guardan hashes SHA-256. |

Mantenimiento recomendado: en Firestore → *TTL* crea políticas sobre el campo `expiresAt` de
`mcp_oauth_requests`, `mcp_oauth_codes` y `mcp_tokens` para que los documentos caducados se borren solos.

Variables opcionales del Worker: `APP_URL` (por defecto `https://zenithfit-gym.web.app`) y `PUBLIC_ORIGIN`
(si el Worker se sirve detrás de un dominio propio).

---

## 💻 Clientes MCP locales (Claude Desktop, etc.)

`zenith-mcp/index.js` es un **adaptador stdio sin dependencias**: reenvía cada mensaje al Worker por HTTPS con tu
token personal. No accede a Firebase ni necesita cuentas de servicio.

```json
{
  "mcpServers": {
    "zenith": {
      "command": "node",
      "args": ["/ruta/a/zenith-fit/zenith-mcp/index.js"],
      "env": {
        "ZENITH_MCP_URL": "https://zenith-mcp.<tu-subdominio>.workers.dev/mcp",
        "ZENITH_MCP_TOKEN": "zf_sk_..."
      }
    }
  }
}
```

Requiere Node.js 18+. Si revocas el token en ZenithFit, el adaptador deja de funcionar inmediatamente.

---

## 🧪 Pruebas Locales y Verificación

Ejecutar la suite completa de pruebas de protocolo, autorización, transporte y adaptador stdio:
```bash
npx vitest run src/mcp/__tests__/
```

Validar el empaquetado y tamaño del Worker para Cloudflare:
```bash
npx wrangler deploy --dry-run
```
