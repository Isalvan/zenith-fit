import { getWorkoutDate } from '../../utils/workoutDate';
import { MADRID_TIME_ZONE, toMadridDateId } from '../../utils/dateUtils';

export { toMadridDateId };

// Fecha efectiva del entreno: `date` si existe y es válida, si no `createdAt`.
export const getWorkoutEffectiveDate = (workout) => getWorkoutDate(workout);

export const getWorkoutDayId = (workout) => toMadridDateId(getWorkoutEffectiveDate(workout));

// Texto de fecha en hora de Madrid, para que el día mostrado coincida con el agrupado.
export const formatMadridDate = (date, options) => date.toLocaleDateString('es-ES', { timeZone: MADRID_TIME_ZONE, ...options });
