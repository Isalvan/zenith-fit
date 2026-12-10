/**
 * Arranque del modo sin conexión (solo modo API): carga todos los tipos de la cola
 * de envíos y empieza a reintentarla sola.
 */
import '../repos/workouts';
import '../repos/bodyWeight';
import '../repos/routines';
import '../repos/settings';
import '../repos/streakProtections';
import '../repos/customExercises';
import { getApiUser } from '../api/session';
import { startOutboxSync } from './outbox';

export function startOfflineSync() {
  startOutboxSync(() => getApiUser()?.uid ?? null);
}
