# Catálogo de Logros y Sistema de Progresión de ZenithFit (Documento de Diseño)

> **Estado:** Propuesta de diseño para revisión del usuario antes de implementación.  
> **Ámbito:** Uso personal exclusivo (un único atleta, sin rankings sociales ni comparativas).  
> **Cálculo:** 100% determinista, calculado directamente desde el historial de datos persistidos en Firestore (`workouts`, `weight_logs`, `penalty_status`, `streak_protections`, `weekly_plans`).  
> **Filosofía:** Récords inmutables y trazables; ningún contador se reinicia arbitrariamente en caché ni se apoya en datos simulados.

---

## 1. Fundamentos y Reglas del Sistema

1. **Fecha efectiva y zona horaria:** Toda sesión se evalúa con su fecha efectiva `workouts.date ?? workouts.createdAt` bajo la zona horaria de negocio `Europe/Madrid`. Las semanas operan de lunes a domingo.
2. **Sin estados volátiles:** Los logros se recalculan escaneando el historial completo de entrenamientos y estados. Si se borra la caché o se sincroniza desde otro dispositivo, el progreso permanece intacto.
3. **Estructura de 4 Niveles:**
   - **Nivel I (Bronce / Iniciado):** Primer hito de consolidación.
   - **Nivel II (Plata / Veterano):** Exige regularidad y constancia sostenida.
   - **Nivel III (Oro / Élite):** Rendimiento avanzado de levantador experimentado.
   - **Nivel IV (Zenith / Leyenda):** Hito extraordinario de dedicación a largo plazo.
4. **Respeto a las series efectivas:** Para marcas de fuerza, se filtran exclusivamente series normales o al fallo (`setType: 'R'` o `setType: 'F'`), descartando series de calentamiento (`setType: 'W'`).

---

## 2. Catálogo de Logros (37 Logros por Familias)

```mermaid
graph TD
    subgraph Familias de Logros
        F1[1. Constancia y Hábitos - 6]
        F2[2. Fuerza por Ejercicio - 7]
        F3[3. Volumen y Carga - 5]
        F4[4. Cardio y Resistencia - 5]
        F5[5. Multas y Finanzas - 5]
        F6[6. Récords PRs - 4]
        F7[7. Curiosos y Secretos - 5]
    end
```

---

### Familia 1: Constancia y Hábitos (6 logros)

#### 1. `disciplina_de_acero`
- **Nombre:** Disciplina de Acero
- **Descripción:** Total de sesiones de entrenamiento (fuerza o cardio) completadas en tu trayectoria en ZenithFit.
- **Niveles:**
  - **I (Bronce):** 25 sesiones
  - **II (Plata):** 75 sesiones
  - **III (Oro):** 150 sesiones
  - **IV (Zenith):** 300 sesiones
- **Cómo se calcula:**
  - Cuenta el número de documentos en la colección `workouts` donde `sessionType in ['strength', 'cardio']` asociados al usuario.
  - **Campos de `models.js`:** `workouts.id`, `workouts.sessionType`, `workouts.userId`.
- **Estado de datos:** Datos existentes.

#### 2. `fuego_semanal`
- **Nombre:** Fuego Semanal
- **Descripción:** Racha histórica de semanas consecutivas cumpliendo el plan de entrenamiento sin incurrir en ninguna multa.
- **Niveles:**
  - **I (Bronce):** 4 semanas consecutivas (1 mes invicto)
  - **II (Plata):** 12 semanas consecutivas (1 trimestre invicto)
  - **III (Oro):** 26 semanas consecutivas (medio año invicto)
  - **IV (Zenith):** 52 semanas consecutivas (1 año completo invicto)
- **Cómo se calcula:**
  - Se analizan las semanas naturales (lunes a domingo en `Europe/Madrid`) desde `penalty_status.planEffectiveFrom`.
  - Para cada semana, se consulta `penalty_status/{uid}/days/{YYYY-MM-DD}`. Una semana es limpia si ningún día tiene `status === 'MULTADO'` (los días protegidos por enfermedad, vacaciones o días de gracia tienen `status === 'PROTEGIDO'` y computan como válidos).
  - Se calcula la mayor secuencia consecutiva de semanas limpias.
  - **Campos de `models.js`:** `penalty_status.planEffectiveFrom`, `penalty_status/{uid}/days/{YYYY-MM-DD}.status`.
- **Estado de datos:** Datos existentes.

#### 3. `arquitecto_del_habito`
- **Nombre:** Arquitecto del Hábito
- **Descripción:** Semanas acumuladas cumpliendo o superando el número exacto de sesiones fijadas en tu plan semanal.
- **Niveles:**
  - **I (Bronce):** 10 semanas cumplidas
  - **II (Plata):** 25 semanas cumplidas
  - **III (Oro):** 50 semanas cumplidas
  - **IV (Zenith):** 100 semanas cumplidas
- **Cómo se calcula:**
  - Para cada semana del historial, se calcula el objetivo contando los días con rutina asignada en `weekly_plans` (claves `0` a `6` distintas de `null`).
  - Se cuentan las sesiones únicas de `workouts` en esa semana según fecha efectiva (`date ?? createdAt`).
  - Si `sesiones_realizadas >= sesiones_planeadas`, suma +1 semana al total acumulado.
  - **Campos de `models.js`:** `weekly_plans` (`0`..`6`), `workouts.date`, `workouts.createdAt`.
- **Estado de datos:** Datos existentes.

#### 4. `madrugon_espartano`
- **Nombre:** Madrugón Espartano
- **Descripción:** Sesiones de entrenamiento iniciadas y registradas a primera hora de la mañana (antes de las 08:30).
- **Niveles:**
  - **I (Bronce):** 5 sesiones matutinas
  - **II (Plata):** 20 sesiones matutinas
  - **III (Oro):** 50 sesiones matutinas
  - **IV (Zenith):** 100 sesiones matutinas
- **Cómo se calcula:**
  - Se filtran los entrenamientos de `workouts` donde el campo `startTime` existe y es `<= "08:30"`.
  - **Campos de `models.js`:** `workouts.startTime`, `workouts.date`.
- **Estado de datos:** Datos existentes.

#### 5. `bascula_implacable`
- **Nombre:** Báscula Implacable
- **Descripción:** Racha de días consecutivos registrando tu peso corporal en ZenithFit.
- **Niveles:**
  - **I (Bronce):** 7 días consecutivos
  - **II (Plata):** 30 días consecutivos (1 mes completo)
  - **III (Oro):** 90 días consecutivos (1 trimestre)
  - **IV (Zenith):** 180 días consecutivos (medio año continuo)
- **Cómo se calcula:**
  - Se ordenan por fecha las entradas de la subcolección `weight_logs/{uid}/entries/{YYYY-MM-DD}`.
  - Se calcula la máxima cadena de días contiguos (`fecha_n - fecha_(n-1) === 1 día`).
  - **Campos de `models.js`:** `weight_logs/{uid}/entries/{YYYY-MM-DD}.date`, `weight_logs/{uid}/entries/{YYYY-MM-DD}.weight`.
- **Estado de datos:** Datos existentes.

#### 6. `maestro_de_la_descarga`
- **Nombre:** Maestro de la Descarga
- **Descripción:** Completar con éxito semanas de descarga programadas para consolidar la supercompensación y prevenir lesiones.
- **Niveles:**
  - **I (Bronce):** 1 semana de descarga completada
  - **II (Plata):** 3 semanas de descarga completadas
  - **III (Oro):** 6 semanas de descarga completadas
  - **IV (Zenith):** 12 semanas de descarga completadas
- **Cómo se calcula:**
  - Se cuentan las semanas auditadas donde la semana estaba formalmente catalogada como semana de descarga y el atleta cumplió el umbral reducido sin incurrir en penalizaciones.
  - **Campos de `models.js`:** `penalty_status/{uid}/days/{YYYY-MM-DD}.status`.
- **Estado de datos:** **Requiere dato nuevo:** Campo `isDeload: boolean` en la semana activa de `weekly_plans` o en un snapshot semanal de auditoría (contemplado en el punto #70 de `docs/PLAN_MEJORAS.md`).

---

### Familia 2: Fuerza por Ejercicio (7 logros)

> **Regla de oro de fuerza:** Solo computan repeticiones completas (`reps >= 1`) ejecutadas en series de trabajo regulares o al fallo (`sets[].setType in ['R', 'F']`). Se excluyen series de calentamiento/aproximación (`'W'`).

#### 7. `trono_de_banca`
- **Nombre:** Trono de Banca
- **Descripción:** Carga máxima levantada en Press de Banca plano con barra en serie efectiva.
- **Niveles:**
  - **I (Bronce):** 70 kg
  - **II (Plata):** 90 kg
  - **III (Oro):** 110 kg
  - **IV (Zenith):** 130 kg
- **Cómo se calcula:**
  - En `workouts` (`sessionType: 'strength'`), se buscan ejercicios donde `exerciseId === 'bench_press'` o `name` contenga "Press de banca" o "Bench Press".
  - Se obtiene el valor máximo de `weight` en las series donde `setType in ['R', 'F']` y `reps >= 1`.
  - **Campos de `models.js`:** `workouts.exercises[].exerciseId`, `workouts.exercises[].name`, `workouts.exercises[].sets[].weight`, `workouts.exercises[].sets[].reps`, `workouts.exercises[].sets[].setType`.
- **Estado de datos:** Datos existentes.

#### 8. `pilar_de_la_tierra`
- **Nombre:** Pilar de la Tierra (Sentadilla)
- **Descripción:** Carga máxima levantada en Sentadilla trasera o delantera con barra en serie efectiva.
- **Niveles:**
  - **I (Bronce):** 90 kg
  - **II (Plata):** 120 kg
  - **III (Oro):** 150 kg
  - **IV (Zenith):** 180 kg
- **Cómo se calcula:**
  - En `workouts`, buscar ejercicios con `exerciseId === 'barbell_squat'` o `name` conteniendo "Sentadilla" o "Squat".
  - Máximo de `sets[].weight` con `setType in ['R', 'F']` y `reps >= 1`.
  - **Campos de `models.js`:** `workouts.exercises[].name`, `workouts.exercises[].sets[].weight`, `workouts.exercises[].sets[].reps`, `workouts.exercises[].sets[].setType`.
- **Estado de datos:** Datos existentes.

#### 9. `levantamiento_ancestral`
- **Nombre:** Levantamiento Ancestral (Peso Muerto)
- **Descripción:** Carga máxima levantada en Peso Muerto (convencional, sumo o rumano) en serie efectiva.
- **Niveles:**
  - **I (Bronce):** 110 kg
  - **II (Plata):** 140 kg
  - **III (Oro):** 180 kg
  - **IV (Zenith):** 220 kg
- **Cómo se calcula:**
  - Filtrar ejercicios con `exerciseId === 'deadlift'` o `name` con "Peso Muerto" o "Deadlift".
  - Máximo de `sets[].weight` con `setType in ['R', 'F']` y `reps >= 1`.
  - **Campos de `models.js`:** `workouts.exercises[].name`, `workouts.exercises[].sets[].weight`, `workouts.exercises[].sets[].reps`, `workouts.exercises[].sets[].setType`.
- **Estado de datos:** Datos existentes.

#### 10. `boveda_celeste`
- **Nombre:** Bóveda Celeste (Press Militar)
- **Descripción:** Carga máxima en Press Militar de pie con barra (Overhead Press).
- **Niveles:**
  - **I (Bronce):** 45 kg
  - **II (Plata):** 60 kg
  - **III (Oro):** 75 kg
  - **IV (Zenith):** 90 kg
- **Cómo se calcula:**
  - Filtrar ejercicios con `exerciseId === 'overhead_press'` o `name` con "Press Militar", "Overhead Press" o "Press de Hombros con Barra".
  - Máximo de `sets[].weight` con `setType in ['R', 'F']` y `reps >= 1`.
  - **Campos de `models.js`:** `workouts.exercises[].name`, `workouts.exercises[].sets[].weight`, `workouts.exercises[].sets[].reps`, `workouts.exercises[].sets[].setType`.
- **Estado de datos:** Datos existentes.

#### 11. `gravedad_cero`
- **Nombre:** Gravedad Cero (Dominadas)
- **Descripción:** Rendimiento en dominadas en una sola serie (repeticiones con peso corporal o lastre máximo añadido).
- **Niveles:**
  - **I (Bronce):** 8 reps corporales o +10 kg de lastre
  - **II (Plata):** 15 reps corporales o +20 kg de lastre
  - **III (Oro):** 20 reps corporales o +35 kg de lastre
  - **IV (Zenith):** 25 reps corporales o +50 kg de lastre
- **Cómo se calcula:**
  - Filtrar ejercicios con `exerciseId === 'pull_up'` o `name` con "Dominadas" o "Pull-up".
  - Se evalúa por serie efectiva (`setType in ['R', 'F']`):
    - Modalidad volumen: máximo de `sets[].reps` cuando `weight === 0`.
    - Modalidad lastre: máximo de `sets[].weight` cuando `weight > 0` y `reps >= 3`.
  - Cumplir cualquiera de los dos desbloquea el nivel.
  - **Campos de `models.js`:** `workouts.exercises[].name`, `workouts.exercises[].sets[].weight`, `workouts.exercises[].sets[].reps`, `workouts.exercises[].sets[].setType`.
- **Estado de datos:** Datos existentes.

#### 12. `traccion_pesada`
- **Nombre:** Tracción Pesada (Remo con Barra)
- **Descripción:** Carga máxima levantada en Remo con Barra (Pendlay o 45°) en serie efectiva (`reps >= 3`).
- **Niveles:**
  - **I (Bronce):** 60 kg
  - **II (Plata):** 80 kg
  - **III (Oro):** 100 kg
  - **IV (Zenith):** 120 kg
- **Cómo se calcula:**
  - Filtrar ejercicios con `name` conteniendo "Remo con barra" o "Barbell Row".
  - Máximo de `sets[].weight` con `setType in ['R', 'F']` y `reps >= 3`.
  - **Campos de `models.js`:** `workouts.exercises[].name`, `workouts.exercises[].sets[].weight`, `workouts.exercises[].sets[].reps`, `workouts.exercises[].sets[].setType`.
- **Estado de datos:** Datos existentes.

#### 13. `bastion_de_fondos`
- **Nombre:** Bastión de Fondos (Dips)
- **Descripción:** Fondos en paralelas en una sola serie efectiva (repeticiones corporales o lastre añadido).
- **Niveles:**
  - **I (Bronce):** 12 reps corporales o +15 kg de lastre
  - **II (Plata):** 20 reps corporales o +30 kg de lastre
  - **III (Oro):** 25 reps corporales o +45 kg de lastre
  - **IV (Zenith):** 30 reps corporales o +60 kg de lastre
- **Cómo se calcula:**
  - Filtrar ejercicios con `name` con "Fondos" o "Dips".
  - Máximo de `sets[].reps` (si `weight === 0`) o máximo de `sets[].weight` (si `reps >= 3`) con `setType in ['R', 'F']`.
  - **Campos de `models.js`:** `workouts.exercises[].name`, `workouts.exercises[].sets[].weight`, `workouts.exercises[].sets[].reps`, `workouts.exercises[].sets[].setType`.
- **Estado de datos:** Datos existentes.

---

### Familia 3: Volumen y Carga de Trabajo (5 logros)

#### 14. `leviatan_del_volumen`
- **Nombre:** Leviatán del Volumen
- **Descripción:** Volumen total (tonelaje) movido en una sola sesión de fuerza.
- **Niveles:**
  - **I (Bronce):** 5.000 kg (5 t)
  - **II (Plata):** 10.000 kg (10 t)
  - **III (Oro):** 18.000 kg (18 t)
  - **IV (Zenith):** 28.000 kg (28 t)
- **Cómo se calcula:**
  - Para cada sesión de `workouts` (`sessionType: 'strength'`), se suma para todas las series efectivas y dropsets: `sum(sets.weight * sets.reps + drops.weight * drops.reps)` (o el campo persistido `workouts.totalVolume`).
  - Se toma el valor máximo alcanzado en una sola sesión histórica.
  - **Campos de `models.js`:** `workouts.totalVolume`, `workouts.exercises[].sets[].weight`, `workouts.exercises[].sets[].reps`, `workouts.exercises[].sets[].drops`.
- **Estado de datos:** Datos existentes.

#### 15. `forja_milenaria`
- **Nombre:** Forja Milenaria
- **Descripción:** Total de series completadas a lo largo de toda tu historia de entrenamiento en ZenithFit.
- **Niveles:**
  - **I (Bronce):** 250 series
  - **II (Plata):** 1.000 series
  - **III (Oro):** 3.000 series
  - **IV (Zenith):** 7.500 series
- **Cómo se calcula:**
  - Se recorren todos los `workouts` de fuerza y se suma la longitud del array `sets` de cada ejercicio: `sum(workouts.exercises[].sets.length)`.
  - **Campos de `models.js`:** `workouts.exercises[].sets`.
- **Estado de datos:** Datos existentes.

#### 16. `tonelaje_titanico`
- **Nombre:** Tonelaje Titánico
- **Descripción:** Volumen total acumulado de por vida en ZenithFit (en toneladas métricas).
- **Niveles:**
  - **I (Bronce):** 100 toneladas (100.000 kg)
  - **II (Plata):** 500 toneladas (500.000 kg)
  - **III (Oro):** 1.500 toneladas (1.500.000 kg)
  - **IV (Zenith):** 3.500 toneladas (3.500.000 kg)
- **Cómo se calcula:**
  - Sumatorio global del volumen de todas las sesiones de fuerza registradas en el historial de `workouts`.
  - **Campos de `models.js`:** `workouts.totalVolume` o cálculo por serie con `sets[].weight` y `sets[].reps`.
- **Estado de datos:** Datos existentes.

#### 17. `semana_de_acero`
- **Nombre:** Semana de Acero
- **Descripción:** Volumen total acumulado movido en una sola semana natural (lunes a domingo).
- **Niveles:**
  - **I (Bronce):** 25.000 kg en una semana
  - **II (Plata):** 45.000 kg en una semana
  - **III (Oro):** 70.000 kg en una semana
  - **IV (Zenith):** 100.000 kg en una semana
- **Cómo se calcula:**
  - Se agrupan los entrenamientos de `workouts` por semana (lunes-domingo según hora local Madrid) y se suma el volumen de sus sesiones.
  - Se obtiene el valor máximo semanal del historial.
  - **Campos de `models.js`:** `workouts.date`, `workouts.createdAt`, `workouts.exercises[].sets`.
- **Estado de datos:** Datos existentes.

#### 18. `densidad_implacable`
- **Nombre:** Densidad Implacable
- **Descripción:** Completar una sesión de fuerza de alto volumen con un gran número de series completadas en el mismo entrenamiento.
- **Niveles:**
  - **I (Bronce):** 18 series en una sesión
  - **II (Plata):** 24 series en una sesión
  - **III (Oro):** 30 series en una sesión
  - **IV (Zenith):** 36 series en una sesión
- **Cómo se calcula:**
  - En cada documento `workouts`, sumar el total de `sets` de todos sus ejercicios: `sum(exercise.sets.length)`.
  - Se toma el valor máximo en una sola sesión.
  - **Campos de `models.js`:** `workouts.exercises[].sets`.
- **Estado de datos:** Datos existentes.

---

### Familia 4: Cardio y Resistencia (5 logros)

#### 19. `devorador_de_asfalto`
- **Nombre:** Devorador de Asfalto
- **Descripción:** Distancia máxima recorrida en una sola sesión de cardio.
- **Niveles:**
  - **I (Bronce):** 5 km
  - **II (Plata):** 10 km
  - **III (Oro):** 21 km (Media Maratón)
  - **IV (Zenith):** 42 km (Maratón)
- **Cómo se calcula:**
  - En `workouts` donde `sessionType === 'cardio'`, se consulta el campo `cardioStats.distance`.
  - Se obtiene el valor máximo registrado.
  - **Campos de `models.js`:** `workouts.sessionType`, `workouts.cardioStats.distance`.
- **Estado de datos:** Datos existentes.

#### 20. `resistencia_zenith`
- **Nombre:** Resistencia Zenith
- **Descripción:** Tiempo total acumulado en sesiones de cardio en tu historial.
- **Niveles:**
  - **I (Bronce):** 300 minutos (5 horas)
  - **II (Plata):** 1.200 minutos (20 horas)
  - **III (Oro):** 3.000 minutos (50 horas)
  - **IV (Zenith):** 6.000 minutos (100 horas)
- **Cómo se calcula:**
  - Sumatorio del campo `cardioStats.duration` para todos los `workouts` de tipo `cardio`.
  - **Campos de `models.js`:** `workouts.sessionType`, `workouts.cardioStats.duration`.
- **Estado de datos:** Datos existentes.

#### 21. `combustion_activa`
- **Nombre:** Combustión Activa
- **Descripción:** Calorías quemadas en una sola sesión de cardio.
- **Niveles:**
  - **I (Bronce):** 300 kcal
  - **II (Plata):** 600 kcal
  - **III (Oro):** 1.000 kcal
  - **IV (Zenith):** 1.500 kcal
- **Cómo se calcula:**
  - Máximo valor de `workouts.cardioStats.calories` registrado en una sesión individual.
  - **Campos de `models.js`:** `workouts.sessionType`, `workouts.cardioStats.calories`.
- **Estado de datos:** Datos existentes.

#### 22. `cadencia_infinita`
- **Nombre:** Cadencia Infinita
- **Descripción:** Pasos totales acumulados en sesiones de cardio registradas.
- **Niveles:**
  - **I (Bronce):** 50.000 pasos
  - **II (Plata):** 200.000 pasos
  - **III (Oro):** 500.000 pasos
  - **IV (Zenith):** 1.000.000 de pasos
- **Cómo se calcula:**
  - Sumatorio de `workouts.cardioStats.steps` en los entrenamientos de cardio donde el campo esté informado (`steps > 0`).
  - **Campos de `models.js`:** `workouts.sessionType`, `workouts.cardioStats.steps`.
- **Estado de datos:** Datos existentes.

#### 23. `zona_aerobica_prolongada`
- **Nombre:** Zona Aeróbica Prolongada
- **Descripción:** Sesión de cardio sostenida de larga duración con monitorización cardíaca real.
- **Niveles:**
  - **I (Bronce):** 45 minutos (con `heartRate >= 110` bpm)
  - **II (Plata):** 75 minutos (con `heartRate >= 110` bpm)
  - **III (Oro):** 105 minutos (con `heartRate >= 110` bpm)
  - **IV (Zenith):** 150 minutos (con `heartRate >= 110` bpm)
- **Cómo se calcula:**
  - Filtrar `workouts` de cardio donde `cardioStats.heartRate >= 110` y evaluar el valor máximo de `cardioStats.duration`.
  - **Campos de `models.js`:** `workouts.sessionType`, `workouts.cardioStats.duration`, `workouts.cardioStats.heartRate`.
- **Estado de datos:** Datos existentes.

---

### Familia 5: Multas y Disciplina Financiera (5 logros)

> **Contexto del plan:** ZenithFit penaliza cada día de entreno incumplido con multas reales en euros auditadas por el worker diario (`penalty_status`). Además, rigen multas escalonadas (×1,2 tras semanas fallidas), recompensas de 20 € tras 4 semanas limpias y 2 días de gracia mensuales sin justificar.

#### 24. `billetera_blindada`
- **Nombre:** Billetera Blindada
- **Descripción:** Semanas consecutivas sin generar ni un solo euro en multas.
- **Niveles:**
  - **I (Bronce):** 4 semanas consecutivas limpias
  - **II (Plata):** 12 semanas consecutivas limpias
  - **III (Oro):** 24 semanas consecutivas limpias
  - **IV (Zenith):** 52 semanas consecutivas limpias (1 año sin multas)
- **Cómo se calcula:**
  - Se analizan las semanas naturales de `penalty_status/{uid}/days/{YYYY-MM-DD}`.
  - Una semana cuenta como limpia si la suma neta de penalizaciones (`amount - (refundedAmount || 0)`) es exactamente `0 €`.
  - Se cuenta la racha máxima de semanas consecutivas a 0 €.
  - **Campos de `models.js`:** `penalty_status/{uid}/days/{YYYY-MM-DD}.amount`, `refundedAmount`, `status`.
- **Estado de datos:** Datos existentes.

#### 25. `capital_salvado`
- **Nombre:** Capital Salvado
- **Descripción:** Dinero total protegido al cumplir con los entrenamientos planificados frente a la multa fijada.
- **Niveles:**
  - **I (Bronce):** 100 € protegidos (10 sesiones salvadas a 10 € base)
  - **II (Plata):** 300 € protegidos (30 sesiones salvadas)
  - **III (Oro):** 600 € protegidos (60 sesiones salvadas)
  - **IV (Zenith):** 1.200 € protegidos (120 sesiones salvadas)
- **Cómo se calcula:**
  - En `penalty_status/{uid}/days/{YYYY-MM-DD}`, se cuentan todos los días con `status === 'COMPLETADO'` o `status === 'PROTEGIDO'`.
  - Se multiplica el conteo por el valor de la multa base del usuario (`penalty_status.penaltyAmount`, por defecto 10 €).
  - **Campos de `models.js`:** `penalty_status.penaltyAmount`, `penalty_status/{uid}/days/{YYYY-MM-DD}.status`.
- **Estado de datos:** Datos existentes.

#### 26. `recompensa_suprema`
- **Nombre:** Recompensa Suprema
- **Descripción:** Recompensas de 20 € desbloqueadas por bloques de 4 semanas limpias (regla #79 de `PLAN_MEJORAS.md`).
- **Niveles:**
  - **I (Bronce):** 1 recompensa (20 € ganados / 4 semanas limpias)
  - **II (Plata):** 3 recompensas (60 € ganados / 12 semanas limpias)
  - **III (Oro):** 6 recompensas (120 € ganados / 24 semanas limpias)
  - **IV (Zenith):** 12 recompensas (240 € ganados / 48 semanas limpias)
- **Cómo se calcula:**
  - Se cuentan los ciclos completados de 4 semanas consecutivas limpias según el historial de `penalty_status/{uid}/days`.
  - **Campos de `models.js`:** `penalty_status/{uid}/days/{YYYY-MM-DD}.status`.
- **Estado de datos:** Datos existentes derivados del historial de auditoría. *(Opcionalmente se registrará en un futuro subdocumento o array `rewards` al implementar #79).*

#### 27. `escudo_tactico`
- **Nombre:** Escudo Táctico
- **Descripción:** Salvar días de entreno en situaciones justificadas (enfermedad, vacaciones, días de gracia) sin incurrir en penalizaciones.
- **Niveles:**
  - **I (Bronce):** 2 días protegidos
  - **II (Plata):** 6 días protegidos
  - **III (Oro):** 12 días protegidos
  - **IV (Zenith):** 24 días protegidos
- **Cómo se calcula:**
  - Total de entradas en `streak_protections/{uid}/entries/{YYYY-MM-DD}` (`reason in ['sick', 'vacation', 'personal', 'other']`) que corresponden a un día del plan marcado con `status === 'PROTEGIDO'` en `penalty_status/{uid}/days`.
  - **Campos de `models.js`:** `streak_protections/{uid}/entries/{YYYY-MM-DD}.reason`, `penalty_status/{uid}/days/{YYYY-MM-DD}.status`.
- **Estado de datos:** Datos existentes.

#### 28. `redencion_de_hierro`
- **Nombre:** Redención de Hierro
- **Descripción:** Cortar una racha de penalización escalonada logrando una semana limpia completa de reinicio.
- **Niveles:**
  - **I (Bronce):** 1 redención completada
  - **II (Plata):** 3 redenciones completadas
  - **III (Oro):** 5 redenciones completadas
- **Cómo se calcula:**
  - Se identifica en `penalty_status/{uid}/days` una semana que finalizó con `status === 'MULTADO'`, seguida inmediatamente por una semana donde todas las sesiones planificadas fueron cumplidas (`COMPLETADO` o `PROTEGIDO`) con 0 € de multa, devolviendo la multa escalonada a su base según la regla #77 de `PLAN_MEJORAS.md`.
  - **Campos de `models.js`:** `penalty_status/{uid}/days/{YYYY-MM-DD}.status`, `date`.
- **Estado de datos:** Datos existentes.

---

### Familia 6: Récords Personales (PRs) y Superación (4 logros)

> **Cálculo de PRs:** Tras descartar la colección estática `personalBests` (decisión #27 de `PLAN_MEJORAS.md`), los PRs se determinan procesando cronológicamente el historial completo de entrenamientos.

#### 29. `cazador_de_records`
- **Nombre:** Cazador de Récords
- **Descripción:** Total de récords personales superados a lo largo de tu trayectoria en cualquier ejercicio.
- **Niveles:**
  - **I (Bronce):** 5 PRs batidos
  - **II (Plata):** 25 PRs batidos
  - **III (Oro):** 75 PRs batidos
  - **IV (Zenith):** 150 PRs batidos
- **Cómo se calcula:**
  - Se ordenan cronológicamente todos los `workouts` por fecha efectiva (`date ?? createdAt`).
  - Para cada ejercicio (`exerciseId` o `name`), se mantiene el mejor peso registrado para cada número de repeticiones (o 1RM estimado con fórmula Brzycki: `weight * (36 / (37 - reps))`).
  - Cada vez que una serie posterior supera la mejor marca previa histórica de ese ejercicio y repeticiones, suma +1 PR.
  - **Campos de `models.js`:** `workouts.date`, `workouts.createdAt`, `workouts.exercises[].exerciseId`, `workouts.exercises[].name`, `workouts.exercises[].sets[].weight`, `workouts.exercises[].sets[].reps`, `workouts.exercises[].sets[].setType`.
- **Estado de datos:** Datos existentes.

#### 30. `tormenta_de_prs`
- **Nombre:** Tormenta de PRs
- **Descripción:** Batir múltiples marcas personales en una única sesión de entrenamiento.
- **Niveles:**
  - **I (Bronce):** 2 PRs en la misma sesión
  - **II (Plata):** 3 PRs en la misma sesión
  - **III (Oro):** 4 PRs en la misma sesión
  - **IV (Zenith):** 5 o más PRs en una sola sesión
- **Cómo se calcula:**
  - Durante el escaneo cronológico de `workouts`, se cuenta cuántas series superaron el récord histórico previo dentro del mismo documento de `workout`.
  - Se evalúa el valor máximo alcanzado en una sola sesión.
  - **Campos de `models.js`:** `workouts.id`, `workouts.exercises[].sets`.
- **Estado de datos:** Datos existentes.

#### 31. `progresion_exponencial`
- **Nombre:** Progresión Exponencial
- **Descripción:** Incrementar tu 1RM estimado en un ejercicio básico en al menos un porcentaje notable respecto a tu primera sesión registrada.
- **Niveles:**
  - **I (Bronce):** +15% de incremento en 1RM en algún ejercicio básico
  - **II (Plata):** +30% de incremento en 1RM
  - **III (Oro):** +50% de incremento en 1RM
  - **IV (Zenith):** +75% de incremento en 1RM
- **Cómo se calcula:**
  - Para los ejercicios básicos (Banca, Sentadilla, Peso Muerto o Militar):
    - Se calcula el 1RM de la primera sesión histórica: `1RM_base = weight * (36 / (37 - reps))`.
    - Se compara con el mejor 1RM posterior: `mejora = ((1RM_max - 1RM_base) / 1RM_base) * 100`.
  - Se evalúa si el porcentaje máximo entre los ejercicios supera el umbral.
  - **Campos de `models.js`:** `workouts.date`, `workouts.exercises[].name`, `workouts.exercises[].sets[].weight`, `workouts.exercises[].sets[].reps`, `workouts.exercises[].sets[].setType`.
- **Estado de datos:** Datos existentes.

#### 32. `fuerza_relativa_titan`
- **Nombre:** Fuerza Relativa Titán
- **Descripción:** Carga levantada en un ejercicio básico en proporción directa a tu peso corporal (Peso levantado ÷ Peso corporal).
- **Niveles:**
  - **I (Bronce):** Sentadilla 1.25× peso corporal | Banca 1.0× | Peso Muerto 1.5×
  - **II (Plata):** Sentadilla 1.5× peso corporal | Banca 1.25× | Peso Muerto 1.8×
  - **III (Oro):** Sentadilla 1.8× peso corporal | Banca 1.5× | Peso Muerto 2.2×
  - **IV (Zenith):** Sentadilla 2.0× peso corporal | Banca 1.75× | Peso Muerto 2.5×
- **Cómo se calcula:**
  - Para el mejor levantamiento efectivo (`setType: 'R'/'F'`) de cada básico, se busca el pesaje en `weight_logs/{uid}/entries/{YYYY-MM-DD}` más cercano a la fecha de la sesión (`workouts.date`).
  - `ratio = maxWeight / bodyWeight`.
  - **Campos de `models.js`:** `workouts.exercises[].sets[].weight`, `workouts.date`, `weight_logs/{uid}/entries/{YYYY-MM-DD}.weight`, `weight_logs/{uid}/entries/{YYYY-MM-DD}.date`.
- **Estado de datos:** Datos existentes (cruzando `workouts` y `weight_logs`).

---

### Familia 7: Curiosos y Secretos (5 logros)

#### 33. `guardia_nocturna`
- **Nombre:** Guardia Nocturna
- **Descripción:** Entrenamientos de fuerza o cardio iniciados y registrados a altas horas de la noche (a partir de las 21:00).
- **Niveles:**
  - **I (Bronce):** 5 sesiones nocturnas
  - **II (Plata):** 15 sesiones nocturnas
  - **III (Oro):** 30 sesiones nocturnas
  - **IV (Zenith):** 60 sesiones nocturnas
- **Cómo se calcula:**
  - Se filtran documentos de `workouts` donde `startTime >= "21:00"` (hora local Madrid).
  - Se cuenta el total acumulado de sesiones que cumplen la condición.
  - **Campos de `models.js`:** `workouts.startTime`, `workouts.date`.
- **Estado de datos:** Datos existentes.

#### 34. `guerrero_del_fin_de_semana`
- **Nombre:** Guerrero del Fin de Semana
- **Descripción:** Entrenamientos completados durante el fin de semana (sábado o domingo).
- **Niveles:**
  - **I (Bronce):** 5 entrenos en fin de semana
  - **II (Plata):** 15 entrenos en fin de semana
  - **III (Oro):** 35 entrenos en fin de semana
  - **IV (Zenith):** 70 entrenos en fin de semana
- **Cómo se calcula:**
  - Para cada `workout`, se extrae el día de la semana de la fecha efectiva (`date ?? createdAt`) en horario Madrid.
  - Si el día es sábado (`day === 6`) o domingo (`day === 0`), suma +1 al acumulado.
  - **Campos de `models.js`:** `workouts.date`, `workouts.createdAt`.
- **Estado de datos:** Datos existentes.

#### 35. `vacio_muscular`
- **Nombre:** Vacío Muscular (Dropset Extremo)
- **Descripción:** Serie llevada al límite absoluto mediante dropsets profundos con múltiples bajadas de carga consecutivas.
- **Niveles:**
  - **I (Bronce):** Serie completada con al menos 2 drops (3 pesos distintos)
  - **II (Plata):** Serie completada con al menos 3 drops (4 pesos distintos)
  - **III (Oro):** Serie completada con al menos 4 drops (5 pesos distintos)
  - **IV (Zenith):** 10 series acumuladas con al menos 3 drops en tu historial
- **Cómo se calcula:**
  - Se examinan los elementos en `workouts.exercises[].sets` donde `setKind === 'dropset'` y el array `drops` contenga registros.
  - La profundidad del dropset es `sets[].drops.length`.
  - Se evalúa la profundidad máxima y el recuento de series con profundidad `>= 3`.
  - **Campos de `models.js`:** `workouts.exercises[].sets[].setKind`, `workouts.exercises[].sets[].drops`.
- **Estado de datos:** Datos existentes.

#### 36. `al_limite_del_fallo`
- **Nombre:** Al Límite del Fallo
- **Descripción:** Series efectivas llevadas al fallo muscular absoluto registradas formalmente como tipo `'F'` o RPE 10.
- **Niveles:**
  - **I (Bronce):** 10 series al fallo
  - **II (Plata):** 50 series al fallo
  - **III (Oro):** 150 series al fallo
  - **IV (Zenith):** 300 series al fallo
- **Cómo se calcula:**
  - En `workouts.exercises[].sets`, se cuentan todas las series donde `setType === 'F'` o `rpe === 10`.
  - **Campos de `models.js`:** `workouts.exercises[].sets[].setType`, `workouts.exercises[].sets[].rpe`.
- **Estado de datos:** Datos existentes.

#### 37. `sesion_relampago`
- **Nombre:** Sesión Relámpago
- **Descripción:** Completar una sesión de fuerza de alta intensidad con al menos 12 series efectivas en menos de 45 minutos de tiempo total.
- **Niveles:**
  - **I (Bronce):** 1 sesión relámpago
  - **II (Plata):** 5 sesiones relámpago
  - **III (Oro):** 15 sesiones relámpago
  - **IV (Zenith):** 30 sesiones relámpago
- **Cómo se calcula:**
  - En `workouts` donde `sessionType === 'strength'`, se calcula la duración en minutos entre `startTime` y `endTime`.
  - Condición: `duracion <= 45` y `conteo de sets con setType in ['R', 'F'] >= 12`.
  - **Campos de `models.js`:** `workouts.sessionType`, `workouts.startTime`, `workouts.endTime`, `workouts.exercises[].sets[].setType`.
- **Estado de datos:** Datos existentes.

---

## 3. Matriz Resumen de Logros

| ID | Nombre | Familia | Niveles | Estado de Datos |
|---|---|---|---|---|
| `disciplina_de_acero` | Disciplina de Acero | Constancia | 25 / 75 / 150 / 300 sesiones | Existente |
| `fuego_semanal` | Fuego Semanal | Constancia | 4 / 12 / 26 / 52 semanas | Existente |
| `arquitecto_del_habito` | Arquitecto del Hábito | Constancia | 10 / 25 / 50 / 100 semanas | Existente |
| `madrugon_espartano` | Madrugón Espartano | Constancia | 5 / 20 / 50 / 100 sesiones | Existente |
| `bascula_implacable` | Báscula Implacable | Constancia | 7 / 30 / 90 / 180 días | Existente |
| `maestro_de_la_descarga` | Maestro de la Descarga | Constancia | 1 / 3 / 6 / 12 semanas | **Requiere dato nuevo (`isDeload`)** |
| `trono_de_banca` | Trono de Banca | Fuerza Básicos | 70 / 90 / 110 / 130 kg | Existente |
| `pilar_de_la_tierra` | Pilar de la Tierra | Fuerza Básicos | 90 / 120 / 150 / 180 kg | Existente |
| `levantamiento_ancestral` | Levantamiento Ancestral | Fuerza Básicos | 110 / 140 / 180 / 220 kg | Existente |
| `boveda_celeste` | Bóveda Celeste | Fuerza Básicos | 45 / 60 / 75 / 90 kg | Existente |
| `gravedad_cero` | Gravedad Cero | Fuerza Básicos | 8/15/20/25 reps o +10/+20/+35/+50 kg | Existente |
| `traccion_pesada` | Tracción Pesada | Fuerza Accesorios | 60 / 80 / 100 / 120 kg | Existente |
| `bastion_de_fondos` | Bastión de Fondos | Fuerza Accesorios | 12/20/25/30 reps o +15/+30/+45/+60 kg | Existente |
| `leviatan_del_volumen` | Leviatán del Volumen | Volumen | 5 / 10 / 18 / 28 toneladas | Existente |
| `forja_milenaria` | Forja Milenaria | Volumen | 250 / 1.000 / 3.000 / 7.500 series | Existente |
| `tonelaje_titanico` | Tonelaje Titánico | Volumen | 100 / 500 / 1.500 / 3.500 toneladas | Existente |
| `semana_de_acero` | Semana de Acero | Volumen | 25k / 45k / 70k / 100k kg | Existente |
| `densidad_implacable` | Densidad Implacable | Volumen | 18 / 24 / 30 / 36 series/sesión | Existente |
| `devorador_de_asfalto` | Devorador de Asfalto | Cardio | 5 / 10 / 21 / 42 km | Existente |
| `resistencia_zenith` | Resistencia Zenith | Cardio | 5 / 20 / 50 / 100 horas | Existente |
| `combustion_activa` | Combustión Activa | Cardio | 300 / 600 / 1.000 / 1.500 kcal | Existente |
| `cadencia_infinita` | Cadencia Infinita | Cardio | 50k / 200k / 500k / 1M pasos | Existente |
| `zona_aerobica_prolongada` | Zona Aeróbica Prolongada | Cardio | 45 / 75 / 105 / 150 min (bpm >= 110) | Existente |
| `billetera_blindada` | Billetera Blindada | Finanzas/Multas | 4 / 12 / 24 / 52 semanas | Existente |
| `capital_salvado` | Capital Salvado | Finanzas/Multas | 100 / 300 / 600 / 1.200 € | Existente |
| `recompensa_suprema` | Recompensa Suprema | Finanzas/Multas | 1 / 3 / 6 / 12 recompensas (20-240 €) | Existente |
| `escudo_tactico` | Escudo Táctico | Finanzas/Multas | 2 / 6 / 12 / 24 días | Existente |
| `redencion_de_hierro` | Redención de Hierro | Finanzas/Multas | 1 / 3 / 5 redenciones | Existente |
| `cazador_de_records` | Cazador de Récords | PRs | 5 / 25 / 75 / 150 PRs | Existente |
| `tormenta_de_prs` | Tormenta de PRs | PRs | 2 / 3 / 4 / 5 PRs/sesión | Existente |
| `progresion_exponencial` | Progresión Exponencial | PRs | +15% / +30% / +50% / +75% 1RM | Existente |
| `fuerza_relativa_titan` | Fuerza Relativa Titán | PRs | Ratios 1.0× - 2.5× peso corporal | Existente |
| `guardia_nocturna` | Guardia Nocturna | Curiosos | 5 / 15 / 30 / 60 sesiones | Existente |
| `guerrero_del_fin_de_semana` | Guerrero del Fin de Semana | Curiosos | 5 / 15 / 35 / 70 sesiones | Existente |
| `vacio_muscular` | Vacío Muscular | Curiosos | 2 / 3 / 4 drops o 10 series con 3+ drops | Existente |
| `al_limite_del_fallo` | Al Límite del Fallo | Curiosos | 10 / 50 / 150 / 300 series | Existente |
| `sesion_relampago` | Sesión Relámpago | Curiosos | 1 / 5 / 15 / 30 sesiones | Existente |

---

## 4. Propuesta de Árbol de Habilidades (Skill Tree)

El árbol de habilidades introduce una meta-progresión personal. Se compone de tres ramas principales y un nodo maestro en la cúspide. Los nodos se desbloquean al alcanzar los niveles requeridos en los logros correspondientes.

```mermaid
graph TD
    classDef titan fill:#1e1e24,stroke:#00EEFF,stroke-width:2px,color:#fff;
    classDef guardian fill:#1e1e24,stroke:#eab308,stroke-width:2px,color:#fff;
    classDef motor fill:#1e1e24,stroke:#22c55e,stroke-width:2px,color:#fff;
    classDef apex fill:#0a0a0f,stroke:#f59e0b,stroke-width:3px,color:#fff;

    T1["Rama Titán: Iniciado del Hierro"]:::titan --> T2["Rama Titán: Forjador"]:::titan --> T3["Rama Titán: Coloso Zenith"]:::titan
    G1["Rama Centinela: Guardián de Racha"]:::guardian --> G2["Rama Centinela: Inflexible"]:::guardian --> G3["Rama Centinela: Billetera de Titanio (+1 Gracia)"]:::guardian
    M1["Rama Motor: Ritmo Constante"]:::motor --> M2["Rama Motor: Híbrido"]:::motor --> M3["Rama Motor: Espartano"]:::motor

    T3 --> APEX["Cúspide: Maestro Zenith Prime"]:::apex
    G3 --> APEX
    M3 --> APEX
```

### 4.1. Rama Titán (Fuerza y Volumen)
Especializada en la maestría con la barra y la acumulación de tonelaje.

- **Nodo T1: Iniciado del Hierro**
  - **Requisito de desbloqueo:** `disciplina_de_acero` (Nivel I) + `leviatan_del_volumen` (Nivel I).
  - **Recompensa:** Título honorífico **«Iniciado del Hierro»** en el perfil + Tema visual **«Obsidiana Cyan»** (estética clásica Zenith).
- **Nodo T2: Forjador de Metales**
  - **Requisito de desbloqueo:** Al menos dos básicos (`trono_de_banca`, `pilar_de_la_tierra` o `levantamiento_ancestral`) en Nivel II + `forja_milenaria` (Nivel II).
  - **Recompensa:** Título **«Forjador de Metales»** + Badge metálico reflectante en la tarjeta de estadísticas del dashboard.
- **Nodo T3: Coloso Zenith**
  - **Requisito de desbloqueo:** Cualquier básico en Nivel IV (Zenith) + `tonelaje_titanico` (Nivel III).
  - **Recompensa:** Título **«Coloso Zenith»** + Tema visual exclusivo **«Forja Carmesí & Acero»** (rojo carmesí y carbón mate, alta densidad).

---

### 4.2. Rama Centinela (Constancia, Finanzas y Disciplina)
Especializada en el cumplimiento riguroso del plan semanal y la protección del dinero frente a las multas.

- **Nodo G1: Guardián de la Racha**
  - **Requisito de desbloqueo:** `fuego_semanal` (Nivel I) + `billetera_blindada` (Nivel I).
  - **Recompensa:** Título **«Guardián de la Racha»** + Indicador visual de llama activa en el dock inferior de navegación.
- **Nodo G2: El Inflexible**
  - **Requisito de desbloqueo:** `arquitecto_del_habito` (Nivel II) + `capital_salvado` (Nivel II) + `bascula_implacable` (Nivel II).
  - **Recompensa:** Título **«El Inflexible»** + Tema visual **«Monocromo Táctico»** (escala de grises grafito de alto contraste OLED).
- **Nodo G3: Billetera de Titanio (Ventaja Funcional)**
  - **Requisito de desbloqueo:** `recompensa_suprema` (Nivel II) + `billetera_blindada` (Nivel III) + `fuego_semanal` (Nivel III).
  - **Recompensa:** 
    1. **+1 Día de Gracia extra al mes como máximo** (pasando de los 2 días base de la regla #84 a un tope estricto de 3 días mensuales no acumulables).
    2. Título supremo de disciplina: **«Billetera de Titanio»**.

---

### 4.3. Rama Motor (Cardio y Resistencia)
Especializada en capacidad aeróbica, quema energética y distancia.

- **Nodo M1: Ritmo Constante**
  - **Requisito de desbloqueo:** `devorador_de_asfalto` (Nivel I) + `resistencia_zenith` (Nivel I).
  - **Recompensa:** Título **«Ritmo Constante»** + Marcador de ritmo cardíaco destacado en el logger de cardio.
- **Nodo M2: Motor Híbrido**
  - **Requisito de desbloqueo:** `devorador_de_asfalto` (Nivel II) + `combustion_activa` (Nivel II) + `zona_aerobica_prolongada` (Nivel II).
  - **Recompensa:** Título **«Motor Híbrido»** + Tema visual **«Ciber-Verde Neón»**.
- **Nodo M3: Espartano Incansable**
  - **Requisito de desbloqueo:** `devorador_de_asfalto` (Nivel III - 21 km) + `resistencia_zenith` (Nivel III).
  - **Recompensa:** Título **«Espartano Incansable»** + Icono de corona en el resumen de cardio.

---

### 4.4. Cúspide: Trono Zenith (Nodo Maestro)
- **Requisito de desbloqueo:** 
  - Haber desbloqueado el Nodo 3 en al menos dos de las ramas (por ejemplo, Titán + Centinela).
  - Contar con al menos 4 logros individuales alcanzados en Nivel IV (Zenith).
- **Recompensas:**
  - Título definitivo: **«Zenith Prime»**.
  - Tema visual legendario: **«Zenith Void & Gold»** (fondo negro absoluto OLED, microcuadrícula técnica y acentos en oro pulido con sutil resplandor).
  - Animación de partículas doradas en la tarjeta de bienvenida del dashboard.
