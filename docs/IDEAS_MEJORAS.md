# ZenithFit: listado de mejoras e ideas (2026-10-21)

Este listado reúne las propuestas de 6 agentes de 3 proveedores, cada uno con un nivel de contexto distinto. Salieron 126 ideas en bruto. Tras juntar las repetidas y quitar lo que ya existe (media móvil del peso, exportación CSV, notificación push de descanso), quedan 100.

| Etiqueta | Agente | Contexto |
|---|---|---|
| **SOL** | Codex · gpt-6.1-sol (medium) | Repo entero, auditoría técnica |
| **LUNA** | Codex · gpt-6-luna (medium) | Limitado: solo `src/components` y `App.jsx` |
| **FLASH** | Antigravity · Gemini 3.8 Flash (high) | Solo README y `docs/` |
| **ARGON** | Antigravity · Gemini 4 Argon (medium) | Ninguno: un párrafo de descripción |
| **SONNET** | Subagente Claude Sonnet 5.5 | Repo entero: offline, datos, a11y, fechas |
| **HAIKU** | Subagente Claude Haiku 5.5 | Ninguno: inspirado en Strong, Hevy, Beeminder… |

Esfuerzo: S / M / L. Impacto: ★ bajo · ★★ medio · ★★★ alto. ✔ = comprobado a mano en el código.

---

## A. Bugs y correcciones (26)

| # | Idea | Detalle | Esf. | Imp. | Fuente |
|---|---|---|---|---|---|
| 1 | ✔ Racha calculada con `createdAt` | `streakCalculator.js:73` agrupa por `createdAt`, no por `date ?? createdAt`. Los entrenos registrados con retraso caen en otro día o semana. | S | ★★★ | SONNET |
| 2 | ✔ Logros que se pierden | `achievementTracker.js` usa PRs simulados (comentario «Mocked logic») y `syncRetroactiveAchievements` resetea `unlocked_ids` y contadores. | M | ★★★ | SONNET, SOL |
| 3 | ✔ Inyección en el workflow del worker | `zenith-flowt-worker.yml:98` interpola `inputs.lookback` dentro del script shell, que corre con credenciales de Flowt. Hay que pasarlo por env y validarlo como entero. | S | ★★★ | SOL |
| 4 | ✔ Deploy sin esperar al CI | `firebase-hosting-merge.yml` no tiene `needs:` ni fija la versión de Node. Puede publicar un commit que no pasa los tests. | M | ★★★ | SOL |
| 5 | ✔ El worker puede leer una plantilla equivocada | `zenith_service.py:118` hace `limit(10)` sin ordenar y lee `tpl.plan`, mientras `RoutinesView` guarda `weeks` en la raíz. | M | ★★★ | SOL |
| 6 | Multas de 0 € | `validate_amount()` acepta `0.001`, que se redondea a 0. Hay que validar el mínimo después de redondear y usar `Decimal`. | S | ★★★ | SOL |
| 7 | Semana del ciclo distinta en app y worker | `routineUtils.js` cuenta desde el lunes y admite `manualActiveWeek`; `evaluator.py` usa bloques de 7 días desde `startDate`. Necesitan una semántica común y tests compartidos. | M | ★★★ | SOL |
| 8 | Guardar rutina desde el logger falla | `WorkoutLogger.jsx` envía `startTime`, `notes` y `effortScale`, y `isValidRoutineData()` los rechaza. | M | ★★★ | SOL |
| 9 | Zona horaria del dispositivo frente a Madrid | El dashboard, la racha y las stats usan la hora local; el worker y el MCP, Europe/Madrid. Hace falta un `toZonedDateId` común. | M | ★★★ | SONNET |
| 10 | `getMonday` duplicado y frágil | Está repetido en `useDashboardMetrics` y `streakCalculator`, con `setDate` que falla en los cambios de hora. Conviene una sola función, con tests de octubre y marzo. | S | ★★ | SONNET |
| 11 | La recuperación offline borra copias | `recoverPendingWorkouts` descarta la copia ante cualquier fallo de `setDoc`. Hay que distinguir los errores transitorios de `permission-denied`. | M | ★★★ | SONNET, SOL |
| 12 | «Datos sincronizados» sin comprobarlo | `OfflineBanner` solo mira el evento `online`. Además, el cleanup va dentro del listener y `wasOffline` está en las dependencias del efecto. | S | ★★ | SONNET, SOL |
| 13 | La PWA se recarga a mitad de entreno | `autoUpdate` + `skipWaiting` + `clientsClaim` en `vite.config.js`. Hay que aplazar la actualización mientras exista un borrador. | M | ★★★ | SONNET, SOL |
| 14 | El plan muestra éxito aunque falle | `savePlanToFirestore()` captura el error y no lo propaga. | S | ★★★ | SOL |
| 15 | Fusión de sesiones no atómica | `handleCompleteMerge()` crea la sesión nueva y luego borra las originales una a una. | M | ★★★ | SOL |
| 16 | La fusión por MCP no es idempotente | `mergeTools.js` no usa el `requestId` que sí llevan las demás escrituras: un reintento duplica la sesión. | M | ★★★ | SOL |
| 17 | El historial del MCP ordena por `createdAt` | `get_fitness_history` filtra y pagina por `createdAt` y se salta las sesiones registradas a posteriori. | L | ★★★ | SOL |
| 18 | Las cadenas ISO se convierten en timestamp | `nativeToFirestoreValue()` convierte cualquier texto con forma de fecha ISO, incluidas las notas. | M | ★★ | SOL |
| 19 | Un campo `id` pisa el id del documento | `documentToNative()` devuelve `{ id, ...data }`, así que un campo `id` guardado sustituye al real. | M | ★★★ | SOL |
| 20 | El proxy stdio puede colgarse | `zenith-mcp/proxy.cjs` cancela el timeout al recibir las cabeceras, antes de leer el cuerpo. | S | ★★ | SOL |
| 21 | Editar un pesaje reescribe `createdAt` | `upsertEntry()` en `useWeightLog.js`. | S | ★★ | SOL |
| 22 | El espejo de multas falla en silencio | `run_worker()` captura el error de `update_penalty_mirror()` y el proceso termina en verde. | M | ★★★ | SOL |
| 23 | Cardio sin validación de rangos | `CardioLogger` hace `Number()` sin comprobar finitud ni negativos. | S | ★★ | SOL |
| 24 | Un error parece historial vacío | `HistoryView` ignora el `error` del contexto: falta un estado de fallo con botón de reintento. | S | ★★ | SOL |
| 25 | 1RM redondeado a entero | `calculate1RM` hace `Math.round`, así que las mejoras de 1,25 kg no se ven. | S | ★★ | SONNET |
| 26 | Las reglas de Firestore validan poco | `date` sin tipo, `sets` sin validar y pesajes de 0 kg permitidos. | S | ★★★ | SONNET, SOL |

## B. Datos, rendimiento, seguridad e infraestructura (12)

| # | Idea | Detalle | Esf. | Imp. | Fuente |
|---|---|---|---|---|---|
| 27 | Colección `personalBests` huérfana | Está en las reglas y en los modelos, pero nadie la usa. O se elimina o se materializa en un solo sitio. | M | ★★ | SONNET |
| 28 | Índice `userId + date` y paginación | Hoy solo hay índices sobre `createdAt`. | M | ★★ | SONNET |
| 29 | Historial acotado y virtualizado | `WorkoutsContext` se suscribe a todo y reordena en cada snapshot; `HistoryView` lo pinta entero. | L | ★★ | SONNET, SOL |
| 30 | `navigator.storage.persist()` | Evita que iOS o Chrome borren la caché offline. | S | ★★ | SONNET |
| 31 | `schemaVersion` en las copias locales | Las copias pendientes y el borrador de `localStorage` no llevan versión, así que un cambio de modelo puede romper su recuperación. | S | ★★ | SONNET |
| 32 | Tests de concurrencia de multas | Con el emulador de Firestore: multas simultáneas, reservas y devoluciones. | M | ★★★ | SOL |
| 33 | Versiones del plan con fecha de vigencia | El worker audita cada día con el plan que existía ese día. | L | ★★★ | SOL |
| 34 | Reglas atadas a tu `uid` | En vez de la lista de correos, y con un esquema explícito en `users/{uid}`. | S | ★ | SONNET |
| 35 | Bloqueo con PIN o biometría | Para abrir la app o tocar algo relacionado con el dinero. | M | ★★ | HAIKU |
| 36 | Importar y restaurar desde JSON | El complemento de la exportación: valida el esquema y no duplica. | M | ★★ | FLASH |
| 37 | Copia de seguridad automática periódica | Un JSON completo semanal a Drive o al correo. | M | ★★ | HAIKU |
| 38 | Sincronización por serie con resolución de conflictos | Ediciones offline largas sin pisar lo que se haya hecho por MCP. | L | ★★ | ARGON |

## C. Registro del entreno en el gimnasio (19)

| # | Idea | Detalle | Esf. | Imp. | Fuente |
|---|---|---|---|---|---|
| 39 | Autorrellenar desde la última sesión | Copia peso y reps a la serie con un toque (hoy solo se muestra una referencia). | M | ★★★ | LUNA, FLASH |
| 40 | Diferencia con la sesión anterior | Muestra en cada ejercicio si hubo +kg, +reps o +volumen. | M | ★★★ | LUNA, FLASH |
| 41 | Repetir o duplicar la última serie | Un botón y solo se ajusta lo que cambie. | S | ★★★ | LUNA, HAIKU |
| 42 | Marcar la serie como hecha | Check grande; las pendientes y las hechas se distinguen a simple vista. | M | ★★★ | LUNA |
| 43 | Teclado numérico y avance automático | Peso → reps → RPE → siguiente serie. | S | ★★★ | LUNA |
| 44 | Añadir ejercicio sin salir de la sesión | Acceso directo a la biblioteca desde `ActiveSession`. | M | ★★★ | LUNA |
| 45 | Buscar y saltar a un ejercicio | Útil en sesiones largas. | M | ★★ | LUNA |
| 46 | Descanso configurable por ejercicio y ajustable en marcha | Arranca solo tras cada serie, con botones de ±15 s en `RestTimerBar`. | S | ★★★ | HAIKU, LUNA |
| 47 | Reanudar el borrador con un resumen | Tiempo transcurrido y series que faltan. | M | ★★★ | LUNA |
| 48 | Indicador de «guardado hace X s» | Muestra si el borrador tiene cambios sin persistir. | S | ★★★ | LUNA |
| 49 | Resumen final con series pendientes | Permite volver a ellas antes de guardar. | M | ★★★ | LUNA |
| 50 | Aviso de PR en directo | Al teclear un valor que supera tu marca. | M | ★★★ | LUNA |
| 51 | Pantalla siempre encendida | Wake Lock mientras hay una sesión activa. | S | ★★ | HAIKU |
| 52 | Modo una mano | Controles en la mitad inferior, botones grandes y alto contraste. | M | ★★★ | FLASH, LUNA, ARGON |
| 53 | Calculadora de discos y series de aproximación | Discos por lado y una rampa de calentamiento sugerida. | S | ★★★ | FLASH |
| 54 | Temporizadores EMOM, Tabata y AMRAP | Para bloques accesorios, con aviso sonoro y vibración. | S | ★★ | FLASH |
| 55 | Metrónomo de tempo | Vibración para marcar la excéntrica y la concéntrica (p. ej. 3-1-1). | M | ★ | ARGON |
| 56 | Carrera contra tu yo pasado | Ritmo en vivo de tu mejor sesión de esa misma rutina. | M | ★★ | ARGON |
| 57 | Editar cardio desde el historial | Abre `CardioLogger` con los datos de la sesión. | M | ★★ | LUNA |

## D. Progreso y análisis (11)

| # | Idea | Detalle | Esf. | Imp. | Fuente |
|---|---|---|---|---|---|
| 58 | Sugerencia de carga | Doble progresión o ajuste por RPE: «hoy 82,5 × 8». | M | ★★★ | HAIKU, ARGON |
| 59 | Tabla de porcentajes del 1RM | Del 50 al 100 %, para planificar series. | S | ★★ | HAIKU |
| 60 | PRs por rango de repeticiones | Mejor marca en 1-3, 4-8 y 9+ reps, con su fecha. | M | ★★ | SONNET |
| 61 | Series efectivas por músculo y semana | Frente a la semana anterior y a rangos orientativos, sin contar los calentamientos. | M | ★★★ | SONNET, HAIKU, FLASH |
| 62 | Músculos olvidados | La silueta se va enfriando en los grupos sin estímulo desde hace más de 10 días. | M | ★★ | ARGON |
| 63 | Fuerza relativa | 1RM ÷ peso corporal y DOTS en los tres básicos. | S | ★★ | FLASH, ARGON |
| 64 | Peso corporal frente a fuerza | ¿Estás ganando fuerza o solo kilos? | S | ★★★ | ARGON |
| 65 | Carga y fatiga acumuladas | sRPE × duración con ratio agudo/crónico, y un aviso si se dispara. | M | ★★ | HAIKU, ARGON |
| 66 | Resumen semanal automático | Push el domingo: sesiones, volumen, cumplimiento y euros en juego. | S | ★★★ | HAIKU |
| 67 | Resumen mensual tipo Wrapped | Tonelaje, ejercicio favorito y dinero que te has ahorrado. | M | ★★ | FLASH |
| 68 | Comparar dos periodos | Este mesociclo frente al anterior: volumen, PRs y frecuencia. | M | ★★ | Síntesis |

## E. Planificación (7)

| # | Idea | Detalle | Esf. | Imp. | Fuente |
|---|---|---|---|---|---|
| 69 | Siguiente día automático | Sugiere la rutina que toca según la última completada. | S | ★★ | HAIKU |
| 70 | Mesociclos con semana de descarga | Bloques de 4 a 6 semanas; la descarga no cuenta como déficit en el worker. | L | ★★★ | HAIKU, FLASH |
| 71 | «Hoy solo tengo X minutos» | Comprime la rutina en superseries para cumplir el día y no pagar la multa. | M | ★★★ | ARGON |
| 72 | Intercambiar o mover días de la semana | Con un toque y viendo el efecto en la multa. | S | ★★ | FLASH, LUNA |
| 73 | Duración estimada de la rutina | Antes de empezarla. | M | ★★ | LUNA |
| 74 | Aviso de solapamiento muscular | Mismo grupo principal en días consecutivos. | M | ★★ | FLASH |
| 75 | Plan congelado el lunes | Los cambios a mitad de semana se aplican la siguiente, para no rebajar el compromiso. | S | ★★★ | HAIKU |

## F. Multas y compromiso (10)

| # | Idea | Detalle | Esf. | Imp. | Fuente |
|---|---|---|---|---|---|
| 76 | Aviso de riesgo y previsión de multa | Push cuando el déficit está a punto de ser inevitable, con el importe exacto. | S | ★★★ | LUNA, FLASH, HAIKU |
| 77 | Multa escalonada por reincidencia | ×1,5 por cada semana fallida seguida; se reinicia tras 2 semanas limpias. | S | ★★★ | ARGON, FLASH |
| 78 | Recuperar la multa con esfuerzo | Devuelve hasta el 50 % si en 48 h completas un reto extra. | M | ★★★ | ARGON |
| 79 | Recompensa inversa | Transferencia a la hucha de ocio tras 4 semanas sin faltas. | M | ★★★ | FLASH |
| 80 | Semanas limpias y dinero protegido | Contador en el dashboard. | S | ★★ | FLASH |
| 81 | Retos mensuales con fianza | Un objetivo concreto con un importe extra en juego. | M | ★★★ | FLASH |
| 82 | Anti entrenos fantasma | Una sesión con un volumen ridículo frente a tu media no cubre el día, salvo en semana de descarga. | M | ★★★ | ARGON |
| 83 | Indulto por PR | Batir un récord histórico congela la próxima multa. | S | ★★ | ARGON |
| 84 | Días de gracia limitados | X al mes, o comprados por adelantado a precio variable según tu historial. | M | ★★★ | HAIKU, ARGON |
| 85 | Presupuesto de caprichos ligado al tonelaje | Si no llegas al mínimo semanal, Flowt retiene parte del gasto libre del fin de semana. | L | ★★ | ARGON |

## G. IA y MCP (10)

| # | Idea | Detalle | Esf. | Imp. | Fuente |
|---|---|---|---|---|---|
| 86 | Herramienta `get_penalty_forecast` | El asistente sabe si esta semana vas a pagar. | S | ★★★ | FLASH |
| 87 | Herramienta `get_muscle_volume` | Series por músculo y semana, para ajustar el plan. | M | ★★★ | FLASH |
| 88 | Registro por voz en texto libre | «Banca 3×8 con 90 al fallo y 15 min de remo»: el asistente lo estructura y lo guarda. | S | ★★★ | ARGON |
| 89 | Prompts MCP predefinidos | Revisión semanal, preparación del entreno y análisis de estancamiento. | S | ★★ | Síntesis |
| 90 | Informe mensual sin filtros | Cruza entrenos, peso y multas: estancamientos, sesgos y dinero perdido. | S | ★★ | ARGON |
| 91 | Ajuste en directo según el RPE | Reescribe los objetivos de los ejercicios que quedan si el RPE se desvía. | M | ★★★ | ARGON |
| 92 | Diseñador de mesociclos | Rehace las próximas 4 semanas según tus puntos débiles y el tiempo real que tardas. | M | ★★★ | ARGON |
| 93 | El PR del día | Antes de ir, sugiere en qué ejercicio buscar récord según el descanso, la fatiga y el peso. | S | ★★ | ARGON |
| 94 | Baja médica auditable | El asistente registra una protección por lesión, con su motivo, que adapta la rutina y congela la multa. | M | ★★★ | ARGON |
| 95 | Consultas en lenguaje natural sobre el historial | «¿Cuándo hice más de 100 kg en sentadilla?»: necesita búsquedas por ejercicio y umbral. | M | ★★ | HAIKU |

## H. Motivación, accesibilidad y offline (5)

| # | Idea | Detalle | Esf. | Imp. | Fuente |
|---|---|---|---|---|---|
| 96 | Árbol de habilidades | Los logros desbloquean temas visuales, títulos y algún día de gracia. | M | ★★ | ARGON |
| 97 | `aria-live` en toasts y banners | Para que el lector de pantalla anuncie el guardado o el error. | S | ★★ | SONNET |
| 98 | Etiquetas en las vistas sin a11y | `AchievementsView`, `WeightView`, `CardioLogger`, `ExportView` y `Auth`. | M | ★★ | SONNET |
| 99 | Heatmap accesible | `aria-label` por celda, navegación con teclado y algo más que el color. | M | ★★ | SONNET |
| 100 | Contador de pendientes y sincronización manual | Insignia con el número de entrenos en cola y un botón para «sincronizar ahora». | S | ★★★ | FLASH, SONNET |

---

## Por dónde empezaría

1. **Riesgo de dinero o seguridad:** #3, #4, #5, #6 y #7. Son pequeños y el worker mueve dinero real.
2. **Datos que se pierden o se calculan mal:** #1, #2, #9, #11 y #13.
3. **Victorias rápidas en el gimnasio:** #39, #41, #43, #46 y #76.
