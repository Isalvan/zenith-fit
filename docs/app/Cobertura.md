# Zenith Fit · Matriz de cobertura

**Alcance de la entrega** · Frontend local con React 19 y TypeScript. Las referencias de sección corresponden a [Zenith-Fit.md](Zenith-Fit.md) y a su [anexo](Zenith-Fit-catalogos.md), incluidos en el código fuente. La galería contiene las vistas y sus estados. La [guía de desarrollo](../DESARROLLO.md) explica cómo reproducir las comprobaciones.

**Cómo leer la matriz** · *Local* significa que se puede operar y calcular en el navegador. *Simulado* significa que la pantalla y sus efectos de demostración se ejecutan sin proveedor externo. La columna de evidencia identifica la prueba más cercana o el módulo donde revisar una regla. Una prueba de recorrido solo verifica los pasos y aserciones que contiene.

## Prioridad de uso en el gimnasio

| Referencia | Capacidad y comprobación manual | Alcance | Evidencia |
|---|---|---|---|
| §1, §3 | Inicio ofrece rutina, sesión libre, cardio y JSON puntual. Al empezar se separan plantilla y ejecución. El borrador muestra hora y número de ejercicios. | Local | `Home.tsx`, flujos libre y json |
| §3 | La propuesta más antigua se calcula desde el lunes y permite elegir la de hoy. Completar una rutina repetida cubre una aparición. | Local | `metrics.ts`, prueba de pendientes en `core.test.ts` |
| §3, §9 | Inicio muestra meta, sesiones, racha, carga, series de esfuerzo alto, consistencia, volumen y distribución por grupo. Da acceso a la protección, logros y resumen del mes anterior cuando corresponde. | Local | Inicio, gráfico y `weekStats` |
| §5 | Empezar con rutina, JSON, sesión libre o borrador. Usar Paso a paso, Todos o Resumen. Cambiar orden, saltar de ejercicio, sustituir material, quitar o añadir ejercicios y series. | Local | `logger.tsx`, pruebas fuerza, libre, esfuerzo y móvil |
| §5 | Registrar kg, repeticiones y esfuerzo, avanzar con Intro, ver última sesión y récord, copiar datos previos con confirmación. Los objetivos se muestran separados del registro y RIR equivale a 10 − RPE. | Local | Flujos fuerza y esfuerzo |
| §5 | Abrir el número de serie para cambiar entre calentamiento, efectiva y fallo o corregir hora. Las descendentes admiten hasta 14 reducciones y excluyen W. Una reducción parcial identifica la fila que impide guardar. | Local | `log-core.ts`, captura Reducción incompleta |
| §5 | Calcular discos por lado y aproximaciones desde la carga de trabajo. La propuesta suma 2,5 kg si alcanza las repeticiones previstas con RPE ≤ 8. En otro caso suma una repetición. Sin historial previo no se anuncia una marca superada. | Local | Pruebas discos, progresión y marca en `core.test.ts` |
| §5 | El descanso prioriza el ejercicio, el tipo de la rutina y la biblioteca. Las bases son 60, 150 y 120 s para calentamiento, descendentes y demás. Admite 15–600 s, ajustes de 15 s, ocultar, terminar y aviso en pantalla. | Local y aviso simulado | Prueba del orden de descansos, captura Temporizador y marca |
| §5, §12 | Guardar horas, fecha y notas. Volver a abrir, terminar o confirmar descarte. Se normalizan las series y se calcula volumen. Un éxito limpia el borrador, un error permite reintentar y un envío pendiente conserva su identificador. | Local y cuenta simulada | Flujos libre, fuerza, fallo y reintento |
| §6 | Elegir entre ocho modalidades. Duración obligatoria de 1 a 1.440 min. Límites opcionales de 500 km, 10.000 kcal, 30–250 lpm y 200.000 pasos. Editar y reutilizar métricas. El cardio cuenta para carga y sus propios logros. | Local | Extremos inclusivos en `core.test.ts`, cardio-cola y prueba móvil |

## Organización e historial

| Referencia | Capacidad y comprobación manual | Alcance | Evidencia |
|---|---|---|---|
| §4, anexo | Biblioteca con 419 entradas que conservan las 35 identidades originales, filtros, búsqueda y creación propia desde Ajustes o Entreno. Nombre único de hasta 60 caracteres, músculo, material y descansos. Identidad por id y nombre normalizado para históricos. | Local | `catalog.ts`, `library.tsx`, pruebas propio y catálogo |
| §4 | Crear, duplicar, editar y eliminar rutinas. Ordenar posiciones, configurar series, objetivos, descansos y hasta cuatro alternativas. Consultar duración estimada y real. | Local | `plan-editor.tsx`, flujo rutinas |
| §3, §4, §10 | Ejemplo, diccionario, portapapeles, importación de rutinas y reemplazo de un destino. Validar formato, resolver ejercicios y crear propios. La sesión puntual no se incorpora al inventario. | Local | `plan-json.tsx`, `plan-logic.test.ts` |
| §4 | De 1 a 12 semanas, días de descanso, descarga, rotación automática o manual y reinicio. Guardar, activar o eliminar plantillas semanales. | Local | `routines.tsx`, pruebas de planificación |
| §4 | Conservar el número de días aplica el cambio esta semana. Si cambia, se guarda una propuesta que puede descartarse y se activa el lunes. | Local | `plan-logic.test.ts`, activación en `core.test.ts` |
| §7 | Alternar calendario y lista, filtrar, cargar más y abrir detalle. Ver descansos derivados, reducciones, notas, fecha efectiva y duración al cruzar medianoche. Editar o confirmar eliminación. | Local | `History.tsx`, flujos fuerza e historial móvil |
| §7 | Al editar en dos pestañas se comparan las versiones base, local y compartida. Se mantiene la serie local en conflicto, se conservan cambios compatibles y se recalcula el volumen. | Dos pestañas del mismo origen | Flujo conflicto y prueba de `merge3` |
| §7 | Fusionar dos sesiones de fuerza, revisar ejercicios y series, elegir procedencia de fechas, horas y notas. Se conservan originales salvo elección expresa. | Local | Flujo proteger, captura Fusión |
| §7, §9 | Proteger fecha con uno de cinco motivos, zona de lesión y notas. Actualizar o eliminar. Las futuras esperan su fecha. La fuerza prevalece sobre la protección. | Local | Pruebas de protecciones y racha |
| §8 | Registrar peso, recuperar el último o el antiguo si existe, editar, borrar y detectar fecha ocupada. Objetivo, variación, media de siete días, extremos, periodos y agrupaciones diaria, semanal y mensual. | Local | `Weight.tsx`, flujos peso y vacío |

## Progreso, informes y datos

| Referencia | Capacidad y comprobación manual | Alcance | Evidencia |
|---|---|---|---|
| §9 | Meta según días disponibles, objetivo semanal, mensual antiguo o cuatro. Consistencia limitada a 100 %. Racha por fechas distintas de fuerza y semanas de Madrid con protecciones. | Local | `metrics.ts`, pruebas de meta, semanas y fechas |
| §9 | Carga en minutos por esfuerzo, reservas de 60 min y RPE 7, comparación con cuatro semanas, límites de 0,8 y 1,5. Tonelaje por entrada incluidas reducciones. | Local | `metrics.ts`, `model.ts` |
| §9 | Fuerza por ejercicio, evolución de carga, volumen y máximo de Brzycki limitado a 30 repeticiones. Récords de 1–3, 4–8 y 9+ con desempate. | Local | `stat-logic.ts`, `stat-logic.test.ts` |
| §9 | Cardio por modalidad o total, evolución y sesiones recientes. Cuerpo muestra días sin estímulo, diferencia de cadenas, básicos relativos al peso más cercano y DOTS con coeficientes masculinos. | Local | Flujo estadisticas y pruebas de fuerza relativa |
| §9 | Resumen en seis etapas para meses cerrados con actividad. Avanzar, volver, pausar, repetir y cerrar. Acceso en Inicio durante los primeros siete días. | Local | Flujo resumen y capturas del mes |
| §9, anexo | 33 logros de seis familias con cuatro niveles cada uno, novedades, secretos y árbol de diez nodos con requisitos encadenados. Actualización tras guardar fuerza. | Local | `stat-logic.test.ts`, capturas Logros y Árbol |
| §10 | Cinco plantillas de informe, secciones, periodos por sección, detalle, filtros y adherencia que incluye cardio. Guardar, duplicar, renombrar, eliminar y restaurar configuraciones. | Local | `report-builder-view.tsx`, `report-builder.test.ts` |
| §10 | Validación, previsualización limitada a 6.000 caracteres, tamaño, tokens, copia y descarga íntegra en Markdown o JSON. El informe «Backup completo» sirve para lectura. | Local | Flujo informe y descargas de Chrome |
| §10, §12 | Descargar copia versionada o importar por fichero o texto. Comparar identificadores, mostrar recuento y confirmar incorporación de ausentes. Conservar el plan existente y evitar duplicados. | Local | `report-backup.test.ts`, flujo copia |
| §12 | La copia contiene workouts, routines, weekly_plans, weekly_templates, custom_exercises, weight_logs y streak_protections. Quedan fuera ajustes, versiones, estado de logros, credenciales, cola y datos del dispositivo. | Local | `report-backup.ts` |

## Acceso, privacidad y recuperación

| Referencia | Capacidad y comprobación manual | Alcance | Evidencia |
|---|---|---|---|
| §2 | Entrada pública, volver, verificación de cuenta y lista permitida, error y reintento, recordar dispositivo, recuperar borrador y mantener filtros de secciones visitadas. | Acceso simulado | `Access.tsx`, `main.tsx`, flujo acceso |
| §2 | Perfil con altura, nacimiento, días, cinco objetivos, limitaciones, notas y RPE/RIR. Gestión del peso por fecha. Cancelar salida o cerrar conservando o limpiando datos del dispositivo. | Local | `Settings.tsx`, pruebas de perfil, ajustes y borrado local |
| §2 | PIN repetido de 4–8 cifras, verificación al abrir o tras cinco minutos, espera progresiva desde el quinto fallo, desactivar con verificación y salida por olvido. | PIN local, biometría simulada si el navegador es compatible | Flujo acceso, prueba móvil de bloqueo |
| §11 | Días y hora, permiso y prueba de envío con recuentos. Preferencia separada para fin de descanso e indicación de instalación en iPhone. | Envío simulado | Prueba móvil de recordatorios |
| §11 | Solicitud de cliente, autenticación, lectura por defecto, escritura opcional de rutinas, denegación, listado y revocación. Acceso por Ajustes o ruta de consentimiento. | MCP simulado | Flujo consentimiento, prueba de denegación |
| §11 | Credencial visible al crear, hash, permisos y caducidad de 90 días. Revocar y ver última actividad detectada de Strava en Perfil. | Credenciales y Strava simulados | `Access.tsx`, `Settings.tsx` |
| §12 | La cuenta y la caché se representan en el mismo navegador. Cola al desconectar o agotar cuatro segundos, comprobación al reconectar y cada minuto. Tras cinco intentos o rechazo permanente queda copia para reintento manual. | Cuenta simulada | `repository.ts`, flujos cardio-cola y reintento |
| §12 | Carga, cuenta vacía, fallo al abrir sección, recuperación, confirmación y actualización aplazada si hay borrador. En Ajustes → Sincronización y demo se pueden forzar escenarios. | Local y fallos simulados | Flujos vacío, error-seccion y fallo |

## Diez casos de la sección 13

| Caso | Verificación realizada con datos de prueba |
|---|---|
| Cuenta fuera de lista | Denegación visible en Chrome |
| Rutina repetida | Prueba de aparición más antigua |
| Plan con número distinto de días | Aplicación diferida, descarte y comparación con el original |
| Descendente interrumpida | Recarga, persistencia, bloqueo y corrección |
| Sin conexión y reconexión | Comprobación de un único registro con el mismo identificador tras recargar |
| Edición simultánea | Dos pestañas con serie conflictiva y nota compatible |
| Proteger y entrenar el mismo día | Prueba de precedencia sin doble beneficio |
| Mover peso a fecha ocupada | Botón de guardado bloqueado y registro previo intacto |
| Segunda importación de copia | Prueba de incorporación por identificador y reimportación |
| Consentimiento limitado y revocación | Lectura, comprobación del permiso y eliminación de la concesión |

## Ajustes posteriores a la especificación

- El inicio personal está vacío y permite crear la primera rutina al entrar. La cuenta de ejemplo sigue disponible en otra pestaña desde el avatar. Se conservan claves de almacenamiento separadas. El acceso es de demostración en ambos casos.
- La biblioteca ofrece 415 ejercicios ilustrados, 796 imágenes y cuatro variantes que identifican el movimiento de referencia. Incluye favoritos, recientes, términos en inglés, material y selección múltiple en orden. Crear ejercicios propios está en Propios y en búsquedas vacías.
- En Logros se conservan seis familias, 33 retos y cuatro niveles. La escala recreativa sustituye la original. Volumen por sesión pasa a 2.500, 4.500, 7.000 y 10.000 kg. Se ajustan los umbrales de fuerza, cardio y constancia. Los retos secretos de fallo y reducciones se sustituyen por registrar esfuerzo y repetir una rutina. El reto de sesión corta ya no exige 12 series. Los cambios recalculan los niveles sobre el historial existente.
- El árbol mantiene diez nodos. Constancia ya no exige pesajes y Cardio no depende de calorías ni de frecuencia cardíaca. La cima mantiene dos ramas completas y cuatro logros de nivel IV. Los requisitos de cada nodo se consultan al pulsarlo.
- El menú del avatar permite fijar Claro, Oscuro o Sistema. La navegación de escritorio se ha comprobado entre 801 y 2560 px.

## Criterios adoptados y alcance de las pruebas

- La primera asignación de un plan vacío entra en vigor inmediatamente. El logro de descarga interpreta la cuota reducida como la mitad de los días programados, redondeada al alza. La marca de descarga mantiene los pesos.
- Para aproximaciones se ofrecen la barra y el 50 %, 70 % y 85 % de la carga de trabajo, redondeando a 2,5 kg y omitiendo cargas duplicadas o iguales o superiores a la efectiva.
- Se emplean datos ficticios relativos a la fecha local de Madrid. La presentación de un registro antiguo se resuelve con los campos que describe la especificación. La compatibilidad con archivos privados queda pendiente de muestras.
- Chrome con Playwright comprueba 21 vistas a 320 × 667, 390 × 844, 768 × 1024, 1280 × 800 y 1440 × 1000. Se comprueba desbordamiento, errores de página y la posición de los elementos. La inspección visual complementa esas mediciones.
- Se incluyen 69 pruebas unitarias, 21 comprobaciones táctiles a 320 px y 20 recorridos a 390 y 1440 px. Axe revisa 21 vistas a cada uno de esos dos últimos anchos con reglas automáticas WCAG 2.0 y 2.1 A/AA. La prueba automática no acredita conformidad completa.
- Los límites y comprobaciones futuras están detallados en [PENDIENTE.md](PENDIENTE.md). No se abrieron cuentas reales ni se conectaron servicios externos.
