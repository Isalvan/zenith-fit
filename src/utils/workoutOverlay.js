import { forgetConfirmedWorkouts } from './workoutPersistence';
import { getExerciseVolume } from './setMetrics';

const sameWorkout = (workout, id) => workout.id === id || (workout.clientId && workout.clientId === id);

/**
 * Modo API: a lo que trae el backend (o la caché del dispositivo) se le suman los entrenos
 * guardados en este dispositivo que aún no han subido, y las ediciones pendientes.
 */
export function overlayLocalWorkouts(list, backups) {
  let result = list;
  const known = [];
  backups.forEach((backup) => {
    if (backup.operation === 'edit') {
      result = result.map((workout) => (sameWorkout(workout, backup.id)
        ? { ...workout, ...backup.data, id: workout.id, date: workout.date, createdAt: workout.createdAt, hasPendingWrites: true }
        : workout));
      return;
    }
    if (result.some((workout) => sameWorkout(workout, backup.id))) {
      if (!backup.pending) known.push(backup.id);
      return;
    }
    const date = new Date(backup.dateMs);
    const exercises = backup.data?.exercises || [];
    result = [...result, {
      status: 'completed',
      sessionType: backup.kind === 'cardio' ? 'cardio' : 'strength',
      totalVolume: exercises.reduce((sum, ex) => sum + getExerciseVolume(ex), 0),
      ...backup.data,
      id: backup.id,
      clientId: backup.id,
      date,
      createdAt: date,
      hasPendingWrites: Boolean(backup.pending),
    }];
  });
  if (known.length) forgetConfirmedWorkouts(known);
  return result;
}
