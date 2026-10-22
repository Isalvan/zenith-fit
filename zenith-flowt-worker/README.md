# Zenith-Flowt Worker 🤖💸

## Copia semanal de ZenithFit

El workflow `.github/workflows/zenith-backup.yml` crea cada domingo a las 03:00 UTC
un artefacto privado del repositorio con el JSON compatible con **Ajustes →
Importar copia JSON**. También se puede ejecutar manualmente desde **Actions →
ZenithFit weekly backup → Run workflow**. El artefacto se conserva durante 90 días.

Para recuperar los datos, abre la ejecución en GitHub Actions, descarga el
artefacto `zenith-backup-…` y, en ZenithFit, ve a **Ajustes → Importar copia
JSON** y selecciona el fichero descargado. La importación usa el UID de la
sesión actual.

La copia sigue el formato y las siete colecciones que define
`src/utils/backupJson.js`; los timestamps se guardan como cadenas ISO 8601 UTC.
Ese contrato de la app no incluye el espejo `penalty_status` ni historial de
versiones del plan, por lo que no se incluyen en esta copia importable.

Servicio en Python para la auditoría automatizada e integración estricta entre **ZenithFit** (seguimiento deportivo) y **Flowt** (gestión financiera).

## 🎯 Propósito

El worker verifica si el usuario ha cumplido con su plan semanal de entrenamiento en **ZenithFit**. Si el usuario incumple un entrenamiento dentro de su ventana límite (hasta el día siguiente a las 23:59:59.999999 en la zona horaria `Europe/Madrid`), el worker aplica automáticamente una **multa financiera** transfiriendo un importe desde la hucha de uso diario hacia una hucha de ahorro o penalización en **Flowt**.

## 🚀 Características Principales y Garantías de Seguridad

- **Zona Horaria Estricta (`Europe/Madrid`):** Plazos, fechas y búsquedas se evalúan en hora local española (`Europe/Madrid`), adaptándose dinámicamente al horario de invierno (UTC+1) y verano (UTC+2). Requiere el paquete `tzdata` y no utiliza zonas fijas aproximadas.
- **Reserva Global de Entrenamientos (`penalty_workout_claims`):** Cada entrenamiento utilizado se registra atómicamente en la colección `penalty_workout_claims` mediante un ID determinista SHA-256 (`sha256(user_id:workout_id)`). Un mismo entrenamiento jamás puede ser reutilizado para dos días diferentes.
- **Idempotencia Real & Transacciones Atómicas:** 
  - La aplicación de multas y el registro de días cumplidos leen el documento de auditoría `{user_id}_{date_str}` y la reserva dentro de la transacción de Firestore antes de realizar escrituras.
  - El movimiento generado tiene un ID determinista SHA-256 (`zenith_penalty_{user_id}_{date_str}`).
  - Múltiples ejecuciones simultáneas detectan idempotencia y no duplican movimientos.
- **Validación de Autodefensa & Propietarios:** Comprueba que ambas huchas pertenezcan exactamente al usuario evaluado (`id_propietario == user_id`), rechaza huchas sin propietario, prohíbe origen y destino idénticos y valida importes estrictos (finitos, positivos y <= máximo).
- **Modo parche sin validación de saldo:** El worker temporal no intenta reconstruir
  el saldo de Flowt ni bloquea una multa por fondos insuficientes. Inserta la
  transferencia y deja que Flowt la refleje mediante sus movimientos.
- **Transferencia interna compatible con Flowt:** Cada multa crea atómicamente
  un `gasto` en la hucha origen y un `ingreso` en la destino, ambos marcados
  `es_interno: true` y unidos por un `transfer_id` determinista.
- **Ejecución por Fases Estrictas (Fail-Closed):**
  - **Fase 1:** Carga y Validación.
  - **Fase 2:** Evaluación Pura.
  - **Fase 3:** Reconciliación de Backfills antiguos.
  - **Fase 4:** Registro de Días Completados.
  - **Fase 5:** Aplicación de Multas (**solo se ejecuta si las fases 3 y 4 finalizaron sin ningún error**).
- **Clasificación Estricta de Entrenamientos (`WorkoutValidity`):** Clasifica los documentos en `VALID`, `INVALID` o `AMBIGUOUS`. Ante cualquier documento ambiguo en el rango evaluado, la ejecución se detiene sin realizar escrituras ni multas.
- **Modo Simulación (`--dry-run`):** Realiza comprobaciones pre-flight completas en modo lectura sin ejecutar ninguna escritura (`0` escrituras).
- **Empaquetado Seguro (`scripts/package_project.py`):** Script para empaquetar el proyecto en un archivo ZIP excluyendo obligatoriamente credenciales (`credentials/*.json`), configuraciones locales (`config.json`), entornos virtuales y cachés.

## 🏗️ Arquitectura de Archivos

```text
zenith-flowt-worker/
├── config.json              # Configuración local (excluida de git y zip)
├── configure.py             # Asistente CLI para configurar credenciales e IDs
├── main.py                  # Punto de entrada principal por fases
├── requirements.txt         # Dependencias Python (firebase-admin, tzdata, pytest)
├── scripts/
│   └── package_project.py   # Script de empaquetado seguro sin secretos
├── credentials/             # Claves de servicio de Firebase (no versionadas)
│   └── README.md
├── src/
│   ├── config.py            # Carga y validación estricta de config.json
│   ├── evaluator.py         # Algoritmo de evaluación, clasificación y zona horaria Madrid
│   ├── exceptions.py        # Excepciones de dominio (AuditConflictError, InsufficientBalanceError, etc.)
│   ├── firebase_client.py   # Conexión dual con las bases de datos Firestore
│   ├── flowt_service.py     # Transacciones e idempotencia en colecciones de Flowt
│   ├── types.py             # Tipos y Enums explícitos (OperationStatus, WorkoutValidity)
│   └── zenith_service.py    # Lectura del plan semanal activo y de los entrenamientos en ZenithFit
└── tests/                   # Suite completa de pruebas automatizadas
    ├── fake_firestore.py    # Fake de Firestore con transacciones staged reales
    ├── test_evaluator.py
    ├── test_flowt_service.py
    ├── test_integration.py
    └── test_regression.py   # Pruebas de regresión para los 17 escenarios confirmados
```

## 🛠️ Instalación y Uso

> **Importante:** Zenith y Flowt pueden asignar UID distintos al mismo correo
> porque usan proyectos Firebase Authentication separados. El worker configura
> y utiliza `zenith_user_id` para leer planes/entrenamientos y `flowt_user_id`
> para leer huchas, auditorías y aplicar movimientos.

### 1. Entorno de Python
```bash
python -m venv .venv
# En Windows:
.venv\Scripts\activate
# En Linux/macOS:
source .venv/bin/activate

pip install -r requirements.txt
```

### 2. Pruebas Automatizadas
```bash
python -m pytest
```

### 3. Configuración
Ejecuta el configurador interactivo:
```bash
python configure.py
```

### 4. Empaquetado Seguro (Sin Secretos)
```bash
python scripts/package_project.py
```

### 5. Ejecución

#### Modo Simulación (Sin modificar datos)
```bash
python main.py --dry-run
```

#### Simulación con diagnóstico detallado
```bash
python main.py --dry-run --verbose
```

El modo verbose muestra el formato y semanas del plan, el rango efectivo,
entrenamientos leídos, auditorías existentes, ventanas abiertas y el resultado
de cada decisión. Los planes multisemana se rotan desde `startDate` para evaluar
cada fecha con la semana que realmente le correspondía.

#### Ejecución Real (Aplica multas y registra auditoría)
```bash
python main.py
```

## 📄 Reglas de Negocio

1. **Plazo de cumplimiento:** Un entrenamiento programado para el día `D` se puede realizar desde las 00:00:00 del día `D` hasta las 23:59:59.999999 del día `D+1` en `Europe/Madrid`.
2. **Asignación 1-a-1:** Cada entrenamiento realizado satisface un único día programado, priorizando el día pendiente más antiguo.
3. **Planes Históricos:** La opción `plan_effective_from` (por defecto `2026-07-27`) limita el análisis para no reevaluar retroactivamente días pasados. Modificar el plan de entrenamiento requiere actualizar esta fecha en la configuración.

## Espejo en ZenithFit

Al terminar las fases (también si fallan), el worker intenta actualizar el Firestore
de Zenith, siempre que la fase 1 haya cargado configuración y ambos clientes.
Un fallo se registra en stderr con `❌ No se pudo actualizar el espejo en Zenith: ...`
y termina con código distinto de cero. El éxito se anuncia solo después del espejo.
Se ejecuta después de las operaciones financieras: un fallo del espejo no deshace
ni reintenta transferencias, reservas ni devoluciones ya realizadas.
En `--dry-run` solo imprime qué actualizaría y realiza **cero escrituras**.

Para reparar el espejo sin mover dinero:

```bash
py -3.14 main.py --mirror-only
```

`--mirror-only` carga la configuración y recalcula la evaluación, pero omite todas
las fases de escritura de Flowt (backfills, devoluciones, protecciones, completados
y multas). Copia las auditorías actuales de Flowt; no aplica las operaciones
pendientes de la evaluación. Los contadores de `lastRun` describen esa evaluación,
no operaciones ejecutadas por este modo. Admite `--dry-run`, `--lookback`,
`--ignore-min-date` y `--verbose`. Si la evaluación falla, intenta reflejar el error
y conserva el código 1.

Códigos de salida:

| Código | Significado |
| --- | --- |
| `0` | Fases y espejo completados (o simulación sin errores). |
| `1` | Fallo de configuración, conexión, lectura, evaluación u operación de Flowt; tiene prioridad aunque también falle el espejo. |
| `2` | Fases completadas, pero falló la lectura final de auditorías o la escritura del espejo. Reintentar con `--mirror-only`. |

Las excepciones inesperadas de las fases se propagan y terminan con error; el
intento de espejo no las oculta. Un error de argumentos de la CLI también usa `2`
por convención de argparse; se distingue por el mensaje de uso.

Contrato de `penalty_status/{zenith_user_id}`:

```text
userId: str (= zenith_user_id)
evaluatedAt: datetime UTC con zona horaria (inicio de esta ejecución)
updatedAt: SERVER_TIMESTAMP
timezone: "Europe/Madrid"
penaltyAmount: float
currency: "EUR"
flexibleWeekly: bool
planEffectiveFrom: "YYYY-MM-DD"
lastRun: {
  ok: bool,
  at: datetime UTC con zona horaria (= evaluatedAt),
  message: str | None (None si ok; fallo en español, máximo 300 caracteres),
  counts: { completed: int, protected: int, penalized: int, refunded: int }
}
```

Los contadores representan el resumen de evaluación de esta ejecución, no el
total histórico ni una confirmación de operaciones aplicadas si una fase falla.
Si la evaluación falla antes de producir un resumen válido, todos son cero.

Contrato de `penalty_status/{zenith_user_id}/days/{YYYY-MM-DD}`:

```text
date: "YYYY-MM-DD"
status: "MULTADO" | "COMPLETADO" | "PROTEGIDO"
amount: float (= penalty_amount de auditoría; 0.0 si no hubo multa)
refundedAmount: float | None (= reverted_penalty_amount, si existe)
reason: str | None (= protection_reason, si existe)
workoutId: str | None (= matched_workout_id, si existe)
updatedAt: SERVER_TIMESTAMP
```

Las auditorías se releen de Flowt al final. La carga inicial copia todas; las
siguientes actualizan fechas desde hoy en Madrid menos `max(lookback_days, 35)`
(inclusive), sin borrar días antiguos. Los lotes tienen como máximo 400 escrituras
y el estado se publica al final para permitir reintentar una carga inicial incompleta.
Solo se copian los campos del contrato: nunca `flowt_user_id`, `movement_id`,
`movement_ids`, `source_hucha_id`, `target_hucha_id` ni `reverted_movements`.

## Reglas V2: gracia, escalado y recompensa

Configuración local (claves en minúsculas) o por entorno/GitHub Actions `vars`:

| Entorno | Clave local | Predeterminado |
| --- | --- | --- |
| `RULES_V2_FROM` | `rules_v2_from` | `2026-10-26` |
| `GRACE_DAYS_PER_MONTH` | `grace_days_per_month` | `2` |
| `ESCALATION_FACTOR` | `escalation_factor` | `1.2` |
| `ESCALATION_CAP` | `escalation_cap` | `2` |
| `REWARD_AMOUNT` | `reward_amount` | `20` |
| `REWARD_WEEKS` | `reward_weeks` | `4` |

La fecha debe ser ISO válida; gracia es un entero no negativo y semanas un entero
positivo. Factor y tope son finitos y al menos 1. La recompensa y la multa máxima
escalada deben respetar `MAX_PENALTY_AMOUNT`. Un valor V2 inválido bloquea la
ejecución, también si viene del entorno.

- Los primeros dos candidatos a multa de cada mes natural de Madrid se registran
  como `GRACIA`, cronológicamente, sin movimientos. No se acumulan. Las auditorías
  existentes se conservan, incluidas las multas ya cobradas. Gracia cuenta como
  día cubierto para la cuota semanal.
- Solo cuentan semanas completas desde `RULES_V2_FROM`, de lunes a domingo. Si
  se configura una fecha a mitad de semana, los días desde esa fecha admiten
  gracia, pero las rachas empiezan el lunes siguiente. Una semana se cierra cuando
  pasa su domingo. Para declararla limpia se exige además que todos sus días
  programados tengan auditoría confirmada: el plazo del domingo puede seguir
  abierto el lunes. Las semanas sin días son neutras y se saltan.
- Una semana con multa neta positiva incrementa la racha fallida; una limpia
  la reinicia. Cada multa nueva vale base × `min(1.2^k, 2)`, redondeada por
  `validate_amount`: con base 10 €, 10 → 12 → 14,40 → 17,28 → 20 €. Los días
  de una misma semana usan el mismo multiplicador.
- Cuatro semanas limpias consecutivas transfieren 20 € de ahorro a gasto. El
  contador se reinicia después de la transferencia. La auditoría se guarda en
  Flowt, `penalty_reward_logs/{flowt_uid}_reward-{lunes}` con `reward_id`,
  `week_start`, `qualifying_weeks` e `amount`, además de los datos financieros.
  Las semanas ya recompensadas no se reutilizan aunque una protección posterior
  cambie el historial: no se recalculan ni duplican recompensas pagadas.

Las decisiones V2 y sus movimientos se confirman en una única transacción que
lee todas las auditorías del calendario (también documentos ausentes), las
recompensas deterministas, los movimientos y los propietarios de ambas huchas
antes de escribir. Reintentos concurrentes recalculan sobre esas lecturas. No se
transfiere ante semanas anteriores sin resolver, movimientos huérfanos, importes
inválidos o más de 400 escrituras pendientes. La evaluación amplía la lectura
desde la activación V2 para no saltar candidatos por un `--lookback` corto.
`--dry-run` simula también completados/protecciones/devoluciones pendientes sin
escribir; `--mirror-only` no aplica gracias, multas, devoluciones ni recompensas.

El espejo añade al estado `cleanWeeksStreak`, `rewardWeeks`, `rewardAmount`,
`graceDaysLeftThisMonth`, `currentMultiplier`, `nextPenaltyAmount`, `rewardsTotal`
y `protectedAmountYear`. El último es el número de días auditados del año de Madrid
cubiertos por entreno, protección o gracia, multiplicado por la multa base. Las
auditorías son la evidencia de que esos días estuvieron programados, incluso
después de cambiar el plan. Los contadores se calculan sobre el historial completo.

En `days/{YYYY-MM-DD}` se admite `status: 'GRACIA'`, importe cero. Cada recompensa
se copia a **la misma subcolección** `days/reward-{lunes}`, con `date: {lunes}`,
`status: 'RECOMPENSA'`, `amount` y los demás campos públicos del contrato. Así
puede coexistir con un día normal de la misma fecha y la suscripción existente de
la app recibe ambos eventos sin una recarga ni permisos nuevos. Las recompensas
se vuelven a copiar completas para reparar espejos fallidos. La fecha mostrada de
la recompensa identifica el lunes de la cuarta semana limpia, no el día de pago.
