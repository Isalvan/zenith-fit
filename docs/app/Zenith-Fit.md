# Zenith Fit · Especificación funcional del frontend

**16 de diciembre de 2026** · [Código analizado en main, revisión 6d56e4c](https://github.com/Isalvan/zenith-fit/tree/6d56e4c/src)

Zenith Fit permite decidir qué entrenar, registrar lo realizado y ajustar las próximas sesiones con el historial. La unidad de planificación es la rutina. La de seguimiento es la sesión guardada. Un pesaje, un día protegido y una sesión de cardio tienen efectos distintos sobre el progreso.

**Alcance.** Lectura del código de la aplicación web, sus componentes, modelos y cálculos. Las necesidades se deducen de las acciones disponibles. No se realizaron entrevistas, operaciones con cuentas reales ni pruebas de los servicios desplegados. Los nombres de archivo son relativos a `src/`. [El anexo](Zenith-Fit-catalogos.md) recoge los ejercicios incluidos, los umbrales de logros y los requisitos de progresión.

## 1. Qué necesita resolver la persona que entrena

| Necesidad inferida | Recorrido | Resultado comprobable |
|---|---|---|
| Empezar sin preparar un programa | Acceso → Inicio → Libre → añadir ejercicio y series → finalizar | Sesión en historial o copia pendiente de envío |
| Seguir un ciclo con semanas distintas | Rutinas → crear y editar → asignar por día → Inicio | Rutina prevista, próxima modificación y pendientes diferenciadas |
| Adaptarse si falta material o tiempo | Elegir alternativa, cambiar orden, salir y retomar | Trabajo realizado conservado sin reescribir la plantilla |
| Progresar con referencias propias | Consultar última sesión y récord → ajustar carga → registrar esfuerzo | Series comparables y evolución por ejercicio |
| Combinar fuerza y actividad aeróbica | Registrar cada modalidad → revisar historial y estadísticas | Métricas separadas por modalidad |
| Mantener la continuidad ante una ausencia | Proteger fecha → indicar motivo → revisar semana | Objetivo de racha ajustado sin inventar una sesión |
| Corregir errores o duplicados | Historial → detalle → editar, eliminar o fusionar | Registro corregido y cálculos derivados actualizados |
| Relacionar peso y rendimiento | Peso → registrar → Estadísticas → fuerza relativa | Evolución corporal y marcas relativas cuando hay datos |
| Compartir solo lo necesario | Ajustes → informe filtrado o autorización externa | Archivo, texto copiado o permiso revocable |
| Conservar el control del dispositivo | Configurar persistencia y bloqueo → sincronizar → salir | Elección explícita de qué queda localmente |

## 2. Acceso, identidad y privacidad

- La entrada pública permite pasar al acceso mediante Google y volver. El frontend comprueba cuenta verificada y pertenencia a la lista permitida. Una cuenta de Google por sí sola no garantiza entrada. El usuario elige si recordar el dispositivo. Hay estados de comprobación, denegación, error y reintento.
- Tras autenticarse se abre Inicio o se recupera el registro de fuerza si hay un borrador con ejercicios. Una petición a `/mcp-authorize` sigue el flujo de consentimiento. Las demás secciones se seleccionan dentro de la aplicación. Volver a una sección ya visitada conserva estado como filtros durante la sesión.
- **Perfil.** Altura en cm, fecha de nacimiento, días disponibles, objetivo principal, lesiones o limitaciones, notas para la IA y escala de esfuerzo. Las metas son hipertrofia, fuerza, pérdida de grasa, mantenimiento o rendimiento. Se guardan los cambios y se informa de errores. La preferencia RPE/RIR también se conserva localmente. El peso se gestiona por fecha en su propio registro.
- **Bloqueo opcional por dispositivo.** Crear y repetir un PIN de 4 a 8 cifras, añadir biometría si el dispositivo la admite y desbloquear al abrir o regresar tras cinco minutos en segundo plano. Si falla la biometría se admite PIN. Desde el quinto fallo se aplica espera progresiva. Desactivar requiere verificación. Olvidar el PIN implica cerrar la sesión. El bloqueo local no cifra el historial.
- **Salida.** Cancelar, cerrar conservando caché o cerrar borrando datos locales, incluidos borradores y preferencias locales. En un equipo compartido conviene sincronizar antes de borrar. La limpieza local no elimina los registros remotos de la cuenta.

Fuentes · `App.jsx`, `hooks/useAuth.js`, `components/{Auth,ProfileView}.jsx`, `components/lock/`, `utils/logoutUtils.js`.

## 3. Inicio y elección del entrenamiento

1. Si existe un borrador, consultar hora de inicio y número de ejercicios y continuar. Un entrenamiento en curso se distingue de uno finalizado que espera sincronización.
2. Con planificación, comprobar qué toca hoy y qué quedó sin hacer desde el lunes. Se propone la rutina pendiente más antigua y se puede elegir la de hoy. Si se repite una rutina, cada ejecución cubre una aparición, empezando por la primera pendiente.
3. Iniciar la rutina, entrenar libremente, registrar cardio o pegar un JSON para una sola sesión. La importación puntual admite ejemplo y portapapeles. No incorpora una rutina permanente al inventario.
4. Consultar sesiones de la semana, meta, racha, carga, series efectivas, consistencia, volumen por sesión y distribución por grupo muscular en los últimos 30 días. Desde Inicio también se puede proteger un día, consultar logros y abrir el resumen mensual cuando procede.

Fuentes · `components/Dashboard.jsx`, `utils/pendingRoutine.js`, `hooks/useDashboardMetrics.js`, `components/workout-logger/SingleUseImportModal.jsx`.

## 4. Biblioteca, rutinas y planificación

**Biblioteca.** Buscar por nombre en el catálogo global y los ejercicios propios. En Ajustes se pueden crear, editar y eliminar los propios. También se pueden crear desde el registro. Se guarda nombre, grupo muscular, tipo o material y descansos opcionales. El alta desde el registro exige nombre único de hasta 60 caracteres. La resolución combina identificador estable y nombre normalizado para reconocer registros antiguos. Las sesiones conservan datos del ejercicio tal como se guardó.

**Rutina reutilizable.** Dar nombre, abrir el editor, añadir y ordenar ejercicios, definir series, objetivos de peso, repeticiones y esfuerzo, configurar descansos y guardar. Cada posición admite un principal y hasta cuatro alternativas distintas. Se puede consultar la duración estimada y la media real cuando existe historial, iniciar, volver a editar o confirmar la eliminación. Editar una plantilla y registrar una ejecución son operaciones separadas.

**Intercambio JSON.** Consultar ejemplo y diccionario, copiar la exportación o pegar datos. Elegir entre incorporar rutinas y sustituir los ejercicios de una rutina concreta. La importación resuelve coincidencias con la biblioteca y puede crear ejercicios propios. El reemplazo requiere destino y ejercicios válidos. Un error de formato o una carga sin ejercicios aprovechables debe corregirse antes de continuar.

**Ciclo semanal.**

1. Elegir entre 1 y 12 semanas. Para cada día, asignar una rutina o descanso. Se puede marcar una semana de descarga. La marca identifica el periodo y por sí sola no acredita una reducción automática de pesos.
2. Usar la rotación desde la fecha de inicio, fijar una semana manualmente o reiniciar el ciclo automático desde hoy.
3. Al modificar el plan, se compara el **número de días programados** en la semana actual. Si cambia, la nueva versión queda pendiente para el próximo lunes y se puede descartar. Si se mantiene, el cambio tiene efecto esa semana. Al llegar la fecha se activa la versión pendiente.
4. Guardar una planificación con nombre, consultar plantillas, confirmar la activación de otra o eliminar una guardada. La plantilla semanal contiene asignaciones a rutinas. Eliminar una plantilla y eliminar un entrenamiento son acciones independientes.

Ejemplo práctico. Mover la sesión del martes al jueves conserva tres días programados y permite aplicar el cambio esta semana. Añadir un cuarto día deja la modificación para el lunes siguiente.

Fuentes · `components/RoutinesView.jsx`, `components/settings/LibraryManager.jsx`, `utils/{exerciseResolution,routineDuration,weeklyPlanVersions}.js`, `db/models.js`.

## 5. Registrar fuerza

**Preparar.** Abrir una sesión libre, desde rutina, desde JSON puntual o retomar un borrador. El registro conserva identificador, inicio y origen de rutina cuando corresponde. Se pueden anotar entrada, salida y notas generales. El usuario puede trabajar con todos los ejercicios o avanzar paso a paso, volver a una serie anterior y consultar el resumen.

**Durante cada ejercicio.**

- Buscar o crear el ejercicio, cambiar entre opciones previstas, retirar ejercicios, cambiar su orden y añadir o borrar series. Consultar el último entrenamiento o el récord. Se pueden reutilizar los datos anteriores y confirmar el reemplazo si ya hay valores.
- Registrar kilos, repeticiones y esfuerzo. RPE expresa la intensidad percibida y RIR las repeticiones en reserva. La equivalencia usada es RPE = 10 − RIR. El objetivo previsto queda separado del esfuerzo registrado. Intro permite avanzar entre peso, repeticiones, esfuerzo y siguiente serie.
- Clasificar la serie como calentamiento (W), efectiva ordinaria (R) o fallo (F). Una serie descendente admite una entrada inicial y hasta 14 reducciones con sus propios valores. No admite W. Completar las repeticiones de la última entrada fija la hora del conjunto. Se puede corregir la hora y retirar reducciones. Una reducción parcialmente rellenada bloquea el guardado e identifica el ejercicio y la serie.
- Consultar el reparto de discos por lado según carga y barra, calcular calentamientos a partir del primer peso efectivo e incorporarlos. Sin carga de referencia se pide introducirla.
- Solicitar una propuesta de progresión. Si la referencia alcanza las repeticiones objetivo (10 por defecto) con RPE de hasta 8, propone 2,5 kg más con las mismas repeticiones. En otro caso propone mantener el peso y sumar una repetición. El usuario decide qué registra.
- Una marca durante el entreno requiere superar el mejor máximo estimado anterior y las series previas de esa sesión. Se excluyen calentamientos. Sin historia previa no se anuncia una marca superada.

**Descanso.** El temporizador toma primero la duración explícita del ejercicio en la rutina, después la del tipo de serie en la rutina, luego la de biblioteca y finalmente el valor base. Los valores base son 60 s para calentamiento, 150 s para descendentes y 120 s para el resto. Los campos configurables por tipo admiten enteros de 15 a 600 s. Se pueden sumar o restar 15 s, ocultar el contador y recibir aviso al terminar si está habilitado.

**Interrumpir, terminar o descartar.** Los cambios de una sesión nueva se guardan en el dispositivo durante la entrada y al pasar a segundo plano. Al volver se recuperan ejercicios, horas, notas y contexto. Editar el historial o una rutina no sustituye el borrador activo. Para finalizar una sesión nueva hace falta al menos un ejercicio. Se completa la hora de salida si falta, se normalizan los ejercicios y se calcula el volumen. El guardado distingue confirmación, espera de sincronización y error. Al terminar se cancela el aviso y se limpia el borrador de esa sesión. Descartar requiere confirmación y elimina el trabajo en curso.

Fuentes · `components/WorkoutLogger.jsx`, `components/workout-logger/`, `utils/{exerciseAssist,setMetrics,dropSet,restTimer}.js`, `hooks/useRestTimer.js`.

## 6. Registrar cardio

Inicio → Cardio → elegir modalidad → introducir duración y métricas disponibles → añadir notas → guardar. Se admite cinta, correr, ciclismo, bici estática, remo, elíptica, caminar u otro. El historial abre el mismo formulario con los datos anteriores para corregirlos.

| Dato | Regla del formulario |
|---|---|
| Modalidad y duración | Obligatorias. De 1 a 1.440 minutos |
| Distancia | Opcional, 0 a 500 km |
| Energía | Opcional, 0 a 10.000 kcal |
| Frecuencia cardíaca | Opcional, 30 a 250 lpm |
| Pasos | Opcional, 0 a 200.000 |
| Notas | Texto libre sobre la sesión |

Los valores fuera de rango impiden guardar. El formulario puede dejar un envío pendiente al terminar. No se encontró recuperación automática de un formulario de cardio a medio rellenar. El cardio alimenta su propio análisis, la carga y logros aplicables. Se excluye del recuento semanal de fuerza y de la racha.

Fuente · `components/CardioLogger.jsx`.

## 7. Historial, corrección y continuidad

**Consultar.** Explorar por calendario o por lista cronológica descendente, cargar más entradas y abrir una sesión. El detalle de fuerza recupera ejercicios, series, reducciones, marcas de tiempo, descansos deducibles entre series y ejercicios, notas y horas. Una salida anterior a la entrada se interpreta como cruce de medianoche para la duración. El detalle de cardio utiliza sus métricas disponibles. La fecha deportiva tiene prioridad sobre la fecha de creación cuando existe.

**Corregir.** Editar abre el registro de la modalidad correspondiente. Eliminar requiere confirmación. Si otra instancia modificó la misma sesión de fuerza, se comparan la versión inicial, la local y la remota. Se combinan cambios compatibles, se conserva la versión local de las series en conflicto y se avisa del recuento. Se recalcula el volumen.

**Fusionar dos registros.** Seleccionar dos sesiones, revisar la propuesta de ejercicios y series, recalcularla o ajustar manualmente las entradas de cada origen. Elegir fecha de una sesión o personalizada, procedencia de las horas y combinación de notas. Conservar ambos originales es la opción inicial. Se puede pedir eliminarlos al guardar el resultado en una operación conjunta. Se exige al menos un ejercicio. Aunque la selección se hace sobre el historial, este proceso no constituye una suma de métricas de cardio.

**Proteger una ausencia.** Desde Inicio o Historial elegir una fecha y un motivo obligatorio entre lesión, enfermedad, vacaciones, personal u otro. Añadir hasta 500 caracteres de notas y, para lesión, zona opcional de hasta 100. Una fecha ya protegida permite actualizar o eliminar la protección. Una protección futura solo computa al llegar el día. Si se entrena fuerza ese día, prevalece el entrenamiento.

Fuentes · `components/HistoryView.jsx`, `components/history/`, `components/streak/ProtectStreakModal.jsx`, `utils/{workoutDate,workoutMerge3,mergeHelpers}.js`.

## 8. Peso corporal

- Crear el primer pesaje, recuperar el peso antiguo del perfil si existe o reutilizar el último valor. Registrar kg positivos, fecha hasta hoy, hora y nota opcionales. Se puede actualizar el registro de hoy, editar el historial y eliminar entradas. Al mover un pesaje a una fecha ocupada se avisa del conflicto.
- Establecer, cambiar o retirar el peso objetivo. El perfil ayuda a interpretar si interesa subir o bajar. Consultar último peso, antigüedad, diferencia frente al anterior y al primer pesaje del mes, media de siete días, extremos históricos y número de registros.
- Elegir siete días, uno o tres meses, un año o todo el histórico. Consultar mediciones individuales o medias semanales y mensuales. Sin mediciones se ofrece el primer registro. Para calcular fuerza relativa se busca la medición más cercana a la sesión.

Fuentes · `components/WeightView.jsx`, `components/weight/`, `hooks/useWeightLog.js`.

## 9. Cómo interpretar el progreso

| Indicador | Cálculo y consecuencia |
|---|---|
| Meta de Inicio | Número de días disponibles del perfil cuando existe, después objetivo semanal guardado, después objetivo mensual antiguo dividido entre cuatro y redondeado. En ausencia de datos se usan cuatro |
| Consistencia | Sesiones semanales de fuerza ÷ meta, con tope del 100 %. Las series de esfuerzo alto se cuentan aparte con umbral RPE 8 |
| Racha | Días distintos de fuerza acumulados en semanas consecutivas válidas, de lunes a domingo según Madrid. Cada protección aplicable reduce la exigencia semanal hasta un mínimo de cero. Una semana íntegramente justificada conserva la cadena sin sumar días. La semana en curso mantiene la cadena previa mientras aún pueda cumplirse |
| Carga | Minutos por esfuerzo medio de la sesión. Si faltan valores se usan 60 minutos o RPE 7, respectivamente. Se compara la suma semanal con la media de las cuatro semanas anteriores. Por debajo de 0,8 veces se considera descenso y por encima de 1,5, carga alta. Sin base positiva no se asigna relación |
| Volumen | Acumulación de kilos por repeticiones de las entradas, incluidas las reducciones. Se consulta por sesión, ejercicio y grupo muscular |
| Estímulo muscular | Días desde el último estímulo por grupo, grupos con al menos siete días sin estímulo registrado y diferencias entre cadenas anterior y posterior |
| Fuerza máxima estimada | Fórmula de Brzycki, peso × 36 ÷ (37 − repeticiones), limitando el cálculo a 30 repeticiones y redondeando a un decimal. Una repetición equivale al peso levantado |
| Récord por rango | Mayor peso para 1–3, 4–8 o 9+ repeticiones. En empate se priorizan más repeticiones y luego la fecha más antigua |
| Fuerza relativa | Mejor máximo estimado por sesión de sentadilla, banca y peso muerto dividido por peso corporal cercano. También se calcula DOTS con los coeficientes masculinos fijados en el código |

**Por qué pueden diferir las cifras.** Con meta de cuatro, dos sesiones el lunes y una el miércoles dan 75 % de consistencia y dos días de fuerza. Proteger el viernes reduce a tres los días exigidos para la racha cuando llega esa fecha. Falta entrenar un día distinto. El plan, la disponibilidad y los entrenamientos realmente completados son datos independientes.

**Estadísticas.** En fuerza se busca y selecciona ejercicio para consultar carga máxima, máximo estimado, récords por rango, volumen acumulado y evolución por sesión. En cardio se filtra por modalidad o por todas, se consultan duración, distancia, calorías, pasos cuando procede, evolución y sesiones recientes. Una métrica opcional ausente puede contribuir como cero a los totales.

**Resumen mensual.** Durante los primeros siete días se ofrece el mes anterior desde Inicio. Estadísticas permite reabrir meses cerrados con actividad. Se recogen sesiones, tiempo, tonelaje, ejercicio de mayor volumen, marcas frente al histórico anterior, semanas, protecciones y racha. Se puede avanzar, retroceder, pausar, repetir y cerrar.

**Logros.** Consultar conseguidos, progreso por niveles, novedades y requisitos encadenados. Las seis familias cubren constancia, fuerza, volumen, cardio, récords y retos especiales. El árbol exige combinar niveles y cumplir requisitos previos. Los logros se calculan con registros de la cuenta. El alta confirmada de fuerza también dispara la comprobación de hitos. [Ver criterios y umbrales](Zenith-Fit-catalogos.md).

Fuentes · `components/{StatsView,AchievementsView}.jsx`, `components/stats/`, `utils/{trainingLoad,streakCalculator,muscleFreshness,strengthMetrics,monthlyWrapped}.js`, `utils/achievements/`.

## 10. Informes, copias e intercambio

| Finalidad | Entrada y resultado |
|---|---|
| Entrenar una vez | JSON puntual → sesión editable |
| Reutilizar un programa | JSON de rutinas → altas o sustitución de ejercicios |
| Analizar o compartir | Constructor de informes → texto copiado o archivo Markdown/JSON |
| Recuperar documentos | Copia JSON versionada de Zenith Fit → incorporación de documentos ausentes |

**Preparar un informe.**

1. Partir del seguimiento semanal para ChatGPT, solo peso, últimos entrenamientos, progresión de ejercicios o «Backup completo». Seleccionar secciones de peso, entrenamientos, récords, progresión por ejercicio y adherencia.
2. Ajustar el periodo por sección. Se ofrecen 7, 30 o 90 días, semana o mes actual o anterior, últimos N, intervalo personalizado o todo. Elegir resumen, análisis, detalle completo o personalizado.
3. Según la sección, filtrar por ejercicios, músculos, tipos de serie, intensidad mínima/máxima, sesiones con récord o con notas. Revisar errores, secciones vacías, tamaño y estimación de tokens. La previsualización se acorta a 6.000 caracteres cuando procede. La descarga conserva el contenido completo.
4. Copiar o descargar cuando el informe sea válido. Guardar configuraciones locales, duplicarlas, renombrar las propias, eliminar y restaurar predefinidas. Generar un informe para ChatGPT no lo envía automáticamente.

**Adherencia del informe.** Cuenta sesiones y fechas activas del intervalo, agrupa por día de la semana y utiliza la meta de informe o configuración, con cuatro como reserva. El cálculo admite cardio y usa fechas ISO para distinguir días. Puede diferir de la racha de fuerza de Inicio incluso con los mismos registros.

**Recuperar una copia.** En Ajustes, descargar el JSON de seguridad. Para importarlo se comprueban formato, versión, colecciones e identificadores, se comparan los documentos existentes y se presenta un recuento antes de confirmar. Solo se añaden identificadores ausentes. Si ya existe un plan de la cuenta se conserva. Importar de nuevo el mismo archivo no revierte ediciones posteriores. El informe llamado «Backup completo» pertenece al constructor de informes. Para restaurar se requiere el formato de copia de seguridad.

Fuentes · `components/ExportView.jsx`, `components/settings/ReportBuilder.jsx`, `utils/backupJson.js`, `utils/reportBuilder/`.

## 11. Recordatorios e integraciones

- **Avisos de entrenamiento.** Activar notificaciones, conceder permiso al navegador, elegir días y hora, guardar y poder enviar una prueba. La prueba informa de envíos, fallos y suscripciones caducadas retiradas. El fin de descanso tiene activación independiente. La entrega requiere navegador compatible, suscripción y servicio de envío configurado. En iPhone, la aplicación indica añadirla al inicio del dispositivo.
- **ChatGPT y otras aplicaciones MCP.** Iniciar la conexión desde el cliente externo, autenticarse en Zenith Fit y revisar la solicitud. Se puede denegar o permitir lectura de perfil, entrenamientos, rutinas, peso y récords. Si se solicita escritura, el consentimiento ofrece añadir creación y modificación de rutinas. Consultar aplicaciones conectadas y permisos y confirmar la desconexión desde Ajustes.
- **Cliente con token.** Generar una credencial de lectura por defecto o confirmar escritura. Copiarla en el momento de creación, única ocasión en que se entrega completa. Se registra su hash, permisos y caducidad de 90 días. Se pueden consultar y revocar credenciales. Los permisos descritos corresponden al consentimiento del frontend. La autorización efectiva del servidor queda fuera del análisis.
- **Strava.** Perfil busca sesiones reconocibles por origen, identificador o nombre e informa de la fecha de la última actividad detectada. La recepción ocurre fuera de este flujo. Una fecha antigua no permite distinguir inactividad de un fallo de importación.

Fuentes · `components/settings/UserProfileSettings.jsx`, `components/McpAuthorize.jsx`, `components/ProfileView.jsx`, `mcp/tokenUtils.js`, `hooks/useRestPush.js`.

## 12. Inventario de datos y recuperación

Las siete primeras filas corresponden a las colecciones incluidas en la copia. La exportación recoge el documento principal del plan. No recorre el histórico de versiones.

| Entidad | Datos principales y relaciones | Copia JSON |
|---|---|---|
| workouts | Identificador, propietario, fecha efectiva y creación, modalidad, origen, horas, notas, referencia de rutina, ejercicios y series con volumen o métricas de cardio | Sí |
| routines | Propietario, nombre, creación, posiciones ordenadas, ejercicios, alternativas, series objetivo y descansos | Sí |
| weekly_plans | Cuenta, semanas, días con referencia a rutina o descanso, descarga, inicio, semana manual y cambio pendiente con fecha de vigencia | Sí |
| weekly_templates | Propietario, nombre y planificación reutilizable | Sí |
| custom_exercises | Propietario, identidad canónica, nombre, músculo, material y descansos | Sí |
| weight_logs | Entradas de la cuenta por fecha, kg, hora y nota | Sí |
| streak_protections | Cuenta, fecha, motivo, zona y notas | Sí |
| user_settings | Perfil, objetivos, peso objetivo, días, escala y preferencias de avisos | No |
| Versiones y logros | Planes por fecha de vigencia, estado de logros y novedades vistas | No |
| Identidad y accesos | Cuenta de Google, sesión, autorizaciones, hashes de tokens y suscripciones de aviso | No |
| Dispositivo | Caché, borrador, escrituras pendientes, copias con errores, preferencias de informes y bloqueo local | No |

**Ciclo de persistencia.** El contexto de entrenamientos escucha los registros de la cuenta en Firestore. La caché permite reutilizar información ya leída. Una operación sin confirmación tras cuatro segundos puede quedar en cola. El mecanismo de recuperación comprueba pendientes al recuperar conexión y cada minuto. Tras cinco intentos o un error permanente, conserva la copia local para reintento manual. Esta recuperación se aplica a los entrenamientos respaldados por ese mecanismo. No garantiza que toda acción de perfil, biblioteca o informes funcione sin red.

| Situación | Qué puede hacer el usuario | Qué queda por confirmar |
|---|---|---|
| Se interrumpe una sesión de fuerza | Reabrir en el mismo dispositivo y revisar el borrador | Si falló el autoguardado, los últimos cambios podrían faltar |
| Aparece un envío pendiente | Recuperar conexión o usar «Sincronizar ahora» | Que el servidor haya recibido la sesión |
| Queda una copia sin sincronizar | Usar «Reintentar subida» y conservar los datos locales | Que la causa del rechazo se haya resuelto |
| Hay una actualización con borrador activo | Terminar o descartar antes de actualizar | Recarga de la nueva versión |
| Falla la carga de una sección | La aplicación intenta recuperar el módulo y permite recargar ante el error | Disponibilidad de la aplicación y la red |
| Se cambia de dispositivo | Acceder con la misma cuenta y revisar los registros sincronizados | Los borradores y ajustes locales no viajan con la cuenta |

Fuentes · `firebase.js`, `context/WorkoutsContext.jsx`, `utils/workoutPersistence.js`, `hooks/usePendingWorkoutRecovery.js`, `components/ui/{OfflineBanner,ServiceWorkerUpdate}.jsx`, `components/ErrorBoundary.jsx`.

## 13. Casos para validar en una instalación real

Estos casos se deducen del código y quedan pendientes de prueba con servicios activos.

| Acción de prueba | Resultado esperado |
|---|---|
| Acceder con una cuenta ajena a la lista permitida | Se interrumpe el acceso a los datos privados |
| Repetir una rutina dos días y completarla una vez | Se cubre primero la aparición más antigua |
| Cambiar el número de días y descartar el plan pendiente | Sigue vigente la programación anterior |
| Interrumpir una serie descendente y volver | Se recupera el borrador y se impide guardar una reducción incompleta |
| Finalizar sin conexión, reconectar y volver a abrir | Se conserva una sola sesión con el identificador original |
| Editar una misma serie desde dos lugares | Se informa del conflicto y prevalece la edición local al fusionar |
| Proteger un día y después entrenar fuerza ese día | Se cuenta el entrenamiento una vez y se evita el doble beneficio |
| Mover un pesaje a una fecha ocupada | Se indica conflicto y se mantiene el registro existente |
| Importar dos veces la misma copia | La segunda operación no añade los documentos ya recuperados |
| Denegar escritura y revocar después la conexión | El consentimiento queda limitado a lectura y la aplicación deja de tener una concesión activa tras revocarla |
