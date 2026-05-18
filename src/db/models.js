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
 * Routines Collection:
 * - id: string
 * - userId: string
 * - name: string
 * - createdAt: timestamp
 * - exercises: Array<{
 *     name: string,
 *     muscle: string,
 *     type: string,
 *     sets: Array<{
 *       weight: number | string,
 *       reps: number | string,
 *       rpe: number | string,
 *       setType: string
 *     }>
 *   }>
 * 
 * Weekly Plans Collection:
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
 * - id: string
 * - userId: string
 * - date: timestamp
 * - title: string (e.g., "Push Day")
 * - startTime: string (HH:mm, training entry time)
 * - endTime: string (HH:mm, training exit time)
 * - totalVolume: number
 * - exercises: Array<{
 *     name: string,
 *     muscleGroup: string,
 *     sets: Array<{
 *       weight: number,
 *       reps: number,
 *       rpe: number,
 *       isPr: boolean
 *     }>
 *   }>
 * 
 * PersonalBests Collection (Subcollection or separate):
 * - userId: string
 * - exerciseName: string
 * - maxWeight: number
 * - maxVolume: number
 * - date: timestamp
 *
 * Weight Logs Collection (subcollection per user):
 * Path: weight_logs/{uid}/entries/{YYYY-MM-DD}
 * - date: string (YYYY-MM-DD, also doc id — one entry per day, upsert)
 * - weight: number (kg, float with 1 decimal)
 * - note: string (optional)
 * - createdAt: timestamp
 * - updatedAt: timestamp
 */

export const COLLECTIONS = {
  USERS: 'users',
  ROUTINES: 'routines',
  WEEKLY_PLANS: 'weekly_plans',
  WORKOUTS: 'workouts',
  PBS: 'personalBests',
  WEIGHT_LOGS: 'weight_logs'
};
