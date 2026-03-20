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
 * Workouts Collection:
 * - id: string
 * - userId: string
 * - date: timestamp
 * - title: string (e.g., "Push Day")
 * - duration: number (minutes)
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
 */

export const COLLECTIONS = {
  USERS: 'users',
  WORKOUTS: 'workouts',
  PBS: 'personalBests'
};
