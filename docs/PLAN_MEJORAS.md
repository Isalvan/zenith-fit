# ZenithFit: plan de mejoras acordado (2026-10-21)

Este documento recoge las decisiones tomadas sobre el listado de [IDEAS_MEJORAS.md](IDEAS_MEJORAS.md). Los números son los de ese listado.

- **Ya hechos:** #3 a #7.
- **Descartados:** #41, 42, 44 (ya existe), 49, 51, 54, 55, 56, 59, 61, 64, 66, 68, 71, 72, 74, 76, 78, 81, 82, 83, 85, 88, 89, 90, 91, 93, 97, 98 y 99.

## Estado (2026-10-22)

Hecho: 69 de los 70 puntos aprobados, en la rama `feat/mcp-entrenos`.

- **Pendiente de tu decisión:** #52, modo una mano. La maqueta está en `docs/maquetas/modo-una-mano.html`.
- **Corrección de numeración:** en este documento, «#62» aparecía como fuerza relativa, que en realidad es el #63. El #62 aprobado era «músculos olvidados». Los dos están hechos.
- **Decisiones tomadas sin respuesta explícita:**
  - #37: copia semanal con un workflow de GitHub, como artefacto de 90 días.
  - #35: bloqueo por dispositivo, desactivado por defecto.
- **Sin verificar:**
  - los tests de reglas de Firestore, que necesitan Java 21 (los pasa el CI);
  - el uso real con sesión iniciada;
  - la biometría en un móvil.

## Definiciones

### Registro del entreno

- **#31 Borrador del entreno activo.** Editar un entreno pasado no puede tocar el borrador del entreno en curso: hoy los dos comparten `zenith_workout_draft`. La edición tendrá su propio borrador, o ninguno, y al volver al entreno activo sigue todo como estaba.
- **#39 «↺ Última vez».** Botón en la cabecera de cada ejercicio que rellena todas sus series con las de la última sesión de ese ejercicio. No rellena nada automáticamente.
- **#40 Diferencia con la sesión anterior.** Una sola etiqueta pequeña en la cabecera del ejercicio («+2,5 kg», «+1 rep», «=») frente a la última vez. Nada por serie. Si recarga la pantalla, se quita.
- **#46 Descanso por tipo de serie.** Se configuran tres valores, calentamiento (W), normal (R) y fallo (F), en dos sitios:
  - en la rutina;
  - en el ejercicio de la biblioteca.

  Prioridad: descanso del ejercicio dentro de la rutina (ya existe) → valores de la rutina → valores del ejercicio en la biblioteca → valores actuales (60 s W, 120 s R, 150 s dropset). Un dropset usa el valor de su tipo (R o F) cuando hay configuración.
- **#50 Celebración de PR.** Al rellenar peso y reps que baten tu mejor marca de ese ejercicio: animación de 1-2 s a pantalla completa con destello dorado, vibración y «NUEVO PR · 100 kg × 5 · +2,5 kg». La serie se queda marcada con una corona.
- **#52 Modo una mano.** Primero, una maqueta para valorarlo. No se toca la app hasta verla.
- **#53 Calculadora de discos y series de aproximación.** Calcula los discos por lado de la barra y sugiere una rampa de calentamiento.
- **#43, 45, 47, 48 y 57:** tal y como están en el listado.

### Progreso y planificación

- **Requisito previo: el entreno guarda su rutina.** A partir de ahora cada entreno guarda `routineId` (y el nombre). Para los antiguos se deduce comparando sus ejercicios con los de cada rutina. Lo necesitan #69 y #73.
- **#58 Sugerencia de carga, con botón.**
  - Si en la última sesión llegaste al tope de reps con RPE ≤ 8: +2,5 kg.
  - Si no: mismo peso y una rep más.
- **#60** PRs por rango de reps. **#62** Fuerza relativa (1RM ÷ peso corporal y DOTS en los básicos).
- **#65 Carga y fatiga.** Sesiones × duración × RPE de esta semana frente a la media de las 4 anteriores. Indicador en el dashboard:
  - por encima de 1,5×: aviso de sobrecarga;
  - por debajo de 0,8×: aviso de que estás bajando el ritmo.
- **#67 Wrapped mensual.** El día 1 aparece en el dashboard una tarjeta que abre diapositivas a pantalla completa, al estilo de las stories. Contenido: tonelaje, sesiones, ejercicio estrella, PRs del mes, racha, dinero perdido o ahorrado y comparación con el mes anterior.
- **#69 Rutina pendiente.** El dashboard sugiere la rutina pendiente más antigua de la semana (lunes a domingo), con un botón para cambiar a la de hoy. Si hay varias pendientes, se indica.
- **#70 Semana de descarga.** Una semana del plan se puede marcar como descarga. El worker la da por cumplida con menos sesiones; el número exacto se define al desarrollarlo.
- **#73 Duración de la rutina.**
  - Estimada: series × (≈ 40 s de trabajo + el descanso de #46).
  - Real: la media de las últimas 5 sesiones de esa rutina (salida − entrada).

### Multas y dinero

- **#33 + #75 Plan congelado.** Si un cambio del plan modifica el número de días con entreno de una semana, entra en vigor el lunes siguiente. Los demás cambios (qué rutina va cada día) se aplican al momento. Para eso el plan guarda versiones con fecha de vigencia, y el worker audita cada semana con la versión que estaba vigente.
- **#77 Multa escalonada.**
  - Cada semana fallida seguida multiplica la multa por 1,2 (10 → 12 → 14,40 → 17,28 €…).
  - Tope: el doble de la multa base.
  - Una semana limpia la devuelve al importe base.
- **#79 Recompensa.** Al cumplir 4 semanas seguidas limpias, se transfieren 20 € en sentido inverso al de las multas (de la hucha de ahorro a la de gasto) y el contador vuelve a cero. Las semanas cubiertas con protecciones cuentan como limpias.
- **#80** Contador de semanas limpias y de dinero protegido en el dashboard.
- **#84 Días de gracia.** Hay 2 al mes, que no se acumulan. Cubren un día del plan sin dar motivo.

### IA y MCP

- **#86** `get_penalty_forecast`.
- **#87** `get_muscle_volume`.
- **#92** Diseñador de mesociclos.
- **#94 Baja por lesión.** Protección de tipo «lesión», con la zona afectada y las fechas. Congela la multa y el asistente adapta la rutina.
- **#95** Consultas por ejercicio y umbral.

### Logros

- **#2 + #96 Rehacer los logros.** Catálogo nuevo de 30-40 logros por niveles. Familias: constancia, fuerza por ejercicio, volumen, cardio, multas y dinero, PRs, y curiosos. Se calculan siempre desde el historial (nunca se pierden) y sobre ellos se monta el árbol de habilidades. El catálogo se revisa antes de programarlo.

### Resto

Los demás puntos marcados con «sí» (#1, 8-26, 27 eliminando `personalBests`, 28-30, 32, 34-38 y 100) se hacen tal y como los describe el listado.

## Orden de desarrollo

| Fase | Contenido | Por qué en este orden |
|---|---|---|
| 0. Cimientos | #9 y #10 (fechas en Madrid y un solo `startOfWeek`), #1, `routineId` en los entrenos, #31, #27, #26, #28 | El resto se apoya en las fechas y en saber de qué rutina viene cada entreno |
| 1. Fiabilidad | #11, 12, 13, 14, 15, 21, 23, 24, 25, 29, 30, 100 | Que no se pierda ni se muestre mal nada |
| 2. MCP | #16-20, después #86, 87, 94, 95 y 92 | Primero los arreglos, luego las herramientas nuevas |
| 3. Worker y multas | #22, 32, 33 + 75, 84, 77, 79, 80 | Las versiones del plan van antes que las reglas nuevas de dinero |
| 4. Gimnasio | #46, 39, 40, 43, 45, 47, 48, 50, 53, 57; maqueta de #52 | Mejoras visibles al entrenar |
| 5. Progreso | #69, 73, 58, 60, 62, 65, 70, 67 | Necesitan `routineId` y la duración |
| 6. Logros | Catálogo nuevo (#2 + #96) y árbol | Se revisa el catálogo antes de programarlo |
| 7. Seguridad e infra | #34, 35, 36, 37, 38 | Sin urgencia en una app personal |
