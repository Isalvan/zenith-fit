/**
 * ZENITHFIT DATA MODELS (Firestore)
 *
 * Users Collection:
 * - uid: string (Firebase Auth UID)
 * - email: string
 * - displayName: string
 * - createdAt: timestamp
 * - settings: {
 *     unit: 'kg' | 'lb',
 *     theme: 'dark'
 *   }
 *
 * Custom Exercises Collection (custom_exercises):
 * - userId, exerciseId, name, muscle, type
 * - rest?: { W?: number, R?: number, F?: number } (descanso por tipo de serie; de 15 a 600 s; lo usa el temporizador si la rutina no define el suyo)
 *
 * Routines Collection:
 * - id: string
 * - userId: string
 * - name: string
 * - createdAt: timestamp
 * - rest?: { W?: number, R?: number, F?: number } (descanso en segundos por tipo de serie: calentamiento, normal y fallo; de 15 a 600)
 * - exercises: Array<{
 *     exerciseId?: string (ID canónico estable del catálogo o custom persistido),
 *     name: string (snapshot legible en el momento del guardado),
 *     muscle: string,
 *     type: string,
 *     mainExerciseId?: string (en ejercicios con opciones/alternativas),
 *     mainName?: string,
 *     mainMuscle?: string,
 *     mainType?: string,
 *     alternatives?: Array<{
 *       exerciseId?: string,
 *       name: string,
 *       muscle: string,
 *       type: string
 *     }>,
 *     sets: Array<{
 *       id: string,
 *       setKind: 'normal' | 'dropset',
 *       setType: 'W' | 'R' | 'F' (dropset no admite W),
 *       weight: number | string,
 *       reps: number | string,
 *       rpe: number | string,
 *       targetRpe: number | string,
 *       drops: Array<{
 *         id: string,
 *         weight: number | string,
 *         reps: number | string,
 *         rpe: number | string,
 *         targetRpe: number | string
 *       }> (máx 14 drops por serie, sin timestamp)
 *     }>
 *   }>
 *
 * Weekly Plans Collection:
 * - weeks: mapa de semanas 0..11; días 0..6 = routineId|null, deload?: boolean
 * - weeksCount: 1..12, startDate: YYYY-MM-DD, manualActiveWeek: number|null
 * - pendingPlan?: { plan: { weeks, weeksCount, startDate, manualActiveWeek }, effectiveFrom: lunes YYYY-MM-DD }
 * - versions/{effectiveFrom}: copia completa de los cuatro campos del plan + createdAt
 * - id: string (Firebase Auth UID)
 * - 0: string | null (routineId for Sunday)
 * - 1: string | null (routineId for Monday)
 * - 2: string | null (routineId for Tuesday)
 * - 3: string | null (routineId for Wednesday)
 * - 4: string | null (routineId for Thursday)
 * - 5: string | null (routineId for Friday)
 * - 6: string | null (routineId for Saturday)
 *
 * Workouts Collection:
 * Máximo 50 ejercicios y 30 series por ejercicio en las reglas.
 * - id: string
 * - userId: string
 * - date: timestamp (hora real de la sesión, la pone el cliente; fecha efectiva = date ?? createdAt)
 * - title: string (e.g., "Push Day" or "Cardio: Running")
 * - routineId?: string (rutina de origen, 1 a 200 caracteres)
 * - routineName?: string (nombre de la rutina al iniciar, 1 a 200 caracteres)
 * - sessionType: 'strength' | 'cardio' (default 'strength')
 * - startTime: string (HH:mm, training entry time)
 * - endTime: string (HH:mm, training exit time)
 * - totalVolume: number (optional, only strength)
 * - exercises: Array<{
 *     exerciseId?: string (ID canónico estable del catálogo base o custom persistido),
 *     name: string (snapshot legible en el momento del registro),
 *     muscle: string,
 *     type: string,
 *     sets: Array<{
 *       id: string,
 *       setKind: 'normal' | 'dropset',
 *       setType: 'W' | 'R' | 'F' (dropset no admite W),
 *       weight: number,
 *       reps: number,
 *       rpe: number | null,
 *       targetRpe: number | null,
 *       effortScale: string,
 *       timestamp: string (hora global del bloque en la serie principal, registrada al completar reps de la última entrada),
 *       drops: Array<{
 *         id: string,
 *         weight: number,
 *         reps: number,
 *         rpe: number | null,
 *         targetRpe: number | null
 *       }> (máx 14 drops, SIN timestamp propio por drop)
 *     }>
 *   }> (optional, only strength)
 * - cardioStats: {
 *     type: string,
 *     duration: number, // in minutes
 *     distance: number, // in km
 *     calories: number,
 *     heartRate: number,
 *     steps: number
 *   } (optional, only cardio)
 *
 * Weight Logs Collection (subcollection per user):
 * Path: weight_logs/{uid}/entries/{YYYY-MM-DD}
 * - date: string (YYYY-MM-DD, also doc id — one entry per day, upsert)
 * - weight: number (kg, float with 1 decimal)
 * - note: string (optional)
 * - createdAt: timestamp
 * - updatedAt: timestamp
 *
 * Penalty Status Collection (espejo del worker, solo lectura del cliente):
 * Path: penalty_status/{uid}
 * - userId: string, evaluatedAt: timestamp, updatedAt: timestamp
 * - timezone: string, penaltyAmount: number, currency: 'EUR', flexibleWeekly: boolean
 * - planEffectiveFrom: string (YYYY-MM-DD)
 * - lastRun: { ok: boolean, at: timestamp, message: string|null,
 *     counts: { completed: number, protected: number, penalized: number, refunded: number } }
 * Path: penalty_status/{uid}/days/{YYYY-MM-DD}
 * - date: string, status: 'MULTADO' | 'COMPLETADO' | 'PROTEGIDO'
 * - amount: number, refundedAmount: number|null, reason: string|null
 * - workoutId: string|null, updatedAt: timestamp
 * - PROTEGIDO con refundedAmount > 0 indica una multa revertida.
 *
 * Streak Protections Collection (subcollection per user):
 * Path: streak_protections/{uid}/entries/{YYYY-MM-DD}
 * - id: string (YYYY-MM-DD, matches date and doc id)
 * - userId: string (Firebase Auth UID)
 * - date: string (YYYY-MM-DD local date)
 * - reason: 'sick' | 'vacation' | 'personal' | 'other' | 'injury'
 * - zone?: string (1..100 caracteres; solo para injury)
 * - notes: string (optional, max 500 chars)
 * - createdAt: timestamp
 * - updatedAt: timestamp
 */

export const COLLECTIONS = {
  USERS: 'users',
  ROUTINES: 'routines',
  WEEKLY_PLANS: 'weekly_plans',
  WEEKLY_TEMPLATES: 'weekly_templates',
  WORKOUTS: 'workouts',
  WEIGHT_LOGS: 'weight_logs',
  STREAK_PROTECTIONS: 'streak_protections',
  PENALTY_STATUS: 'penalty_status',
  MCP_TOKENS: 'mcp_tokens'
};
