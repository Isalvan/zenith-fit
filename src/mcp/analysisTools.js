import { toValidDate } from './formatter.js';
import { toMadridDateId, startOfWeekMondayId, addDaysToDateId, isValidDateId, startOfZonedDate } from '../utils/dateUtils.js';
import { getAssignedRoutineIdForDate, getCurrentCycleWeek } from '../utils/routineUtils.js';
import { derivePenaltyView, countsTowardQuota } from '../utils/penaltyView.js';
import { normalizeExerciseString, resolveExercise } from '../utils/exerciseResolution.js';
import { getSetEntries, getSetVolume, isValidCompletedReps } from '../utils/setMetrics.js';
import { fail, id, object, queryCustomExercises, response, toolDefinition, userText, whereUser } from './librarySupport.js';

const dateSchema = { type: 'string', description: 'YYYY-MM-DD (calendario Europe/Madrid) o instante ISO con zona.' };
export function analysisTools(notice) {
  return [
    toolDefinition('get_penalty_forecast', 'Previsión de la semana actual en Europe/Madrid: plan, cobertura, pendientes, margen, déficit e importe. Solo consulta; no ejecuta multas. Los campos nuevos del worker pueden no estar disponibles.', {}, [], notice, true),
    toolDefinition('get_muscle_volume', 'Series efectivas y volumen kg × reps por músculo y semana de lunes a domingo. Incluye la semana actual parcial; excluye W. Un dropset cuenta como una serie y suma el volumen de sus drops.', { weeks: { type: 'integer', minimum: 1, maximum: 26, default: 4 } }, [], notice, true),
    toolDefinition('find_sets', 'Busca por nombre parcial o ID de ejercicio, sin tildes ni mayúsculas. Ordena por fecha efectiva descendente con paginación estable. Incluye entradas de drops identificadas por dropIndex.', {
      exercise: { type: 'string', minLength: 1, maxLength: 100 }, minWeight: { type: 'number', minimum: 0 }, minReps: { type: 'number', minimum: 0 },
      setType: { type: 'string', enum: ['W', 'R', 'F'] }, from: dateSchema, to: dateSchema,
      limit: { type: 'integer', minimum: 1, maximum: 100, default: 50 }, cursor: { type: 'string', maxLength: 1000 }
    }, ['exercise'], notice, true)
  ];
}

// No filtrar por createdAt: los entrenos pueden registrarse a posteriori.
async function workoutsFor(db, userId) {
  const workouts = await db.runQuery({ collectionId: 'workouts', where: whereUser(userId) });
  if (workouts.some(w => w.userId !== userId)) throw fail('Historial ajeno rechazado.', 403);
  return workouts.filter(w => toValidDate(w.date ?? w.createdAt));
}
const workoutDay = w => toMadridDateId(w.date ?? w.createdAt);
const amount = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
function result(title, data) {
  const lines = Object.entries(data).flatMap(([key, value]) => Array.isArray(value)
    ? value.map(item => `${key}: ${userText(JSON.stringify(item))}`)
    : [`${key}: ${userText(JSON.stringify(value))}`]);
  return response(`${title}\n${lines.join('\n')}`, data);
}
function dateBound(value, end = false) {
  if (value === undefined) return null;
  if (typeof value !== 'string') throw fail('Fecha inválida.');
  if (isValidDateId(value)) return startOfZonedDate(end ? addDaysToDateId(value, 1) : value).getTime() - (end ? 1 : 0);
  if (!isValidDateId(value.slice(0, 10)) || !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) || !toValidDate(value)) throw fail('Fecha inválida: usa YYYY-MM-DD o ISO con zona.');
  return toValidDate(value).getTime();
}

export async function callAnalysisTool(db, name, args, userId) {
  id(userId);
  const definition = analysisTools('').find(t => t.name === name);
  if (!definition || !object(args) || Object.keys(args).some(k => !(k in definition.inputSchema.properties))) throw fail('Argumentos no permitidos.');
  if (name === 'get_penalty_forecast') {
    const [status, plan, protections, workouts] = await Promise.all([
      db.getDocument(`penalty_status/${userId}`), db.getDocument(`weekly_plans/${userId}`),
      db.runQuery({ parent: `streak_protections/${userId}`, collectionId: 'entries' }), workoutsFor(db, userId)
    ]);
    const view = derivePenaltyView({ status: status ? { ...status, timezone: 'Europe/Madrid' } : null, weeklyPlan: plan, protections, workouts });
    const today = toMadridDateId(new Date());
    const week = view.week;
    const days = Array.from({ length: 7 }, (_, i) => addDaysToDateId(week.startId, i));
    const trained = new Set(workouts.filter(countsTowardQuota).map(workoutDay));
    const protectedDays = new Set(protections.map(p => p.date));
    const scheduledDays = days.filter(d => getAssignedRoutineIdForDate(plan, d));
    const coveredDays = days.filter(d => trained.has(d) || protectedDays.has(d)).map(date => ({ date, workout: trained.has(date), protection: protectedDays.has(date) }));
    const multiplier = amount(status?.currentMultiplier);
    const baseAmount = amount(status?.penaltyAmount);
    const nextPenaltyAmount = amount(status?.nextPenaltyAmount) ?? (baseAmount === null ? null : baseAmount * (multiplier ?? 1));
    return result('Previsión semanal de penalización (solo lectura).', {
      configured: view.configured, active: view.active, today, timeZone: 'Europe/Madrid', flexibleWeekly: view.flexibleWeekly,
      weekStart: week.startId, weekEnd: week.endId, activeCycleWeek: getCurrentCycleWeek(plan), scheduledDays, coveredDays,
      pendingDays: scheduledDays.filter(d => !trained.has(d) && !protectedDays.has(d)),
      remainingDates: days.filter(d => d >= today), scheduledCount: week.quota, workoutsCount: week.done,
      protectionsCount: week.protectedCount, pendingCount: week.needed, daysLeft: week.remainingDays,
      inevitableDeficit: week.deficit > 0, deficit: week.deficit, baseAmount, currentMultiplier: multiplier,
      nextPenaltyAmount, amountAtRisk: nextPenaltyAmount === null ? null : nextPenaltyAmount * week.needed, currency: 'EUR',
      graceDaysLeftThisMonth: amount(status?.graceDaysLeftThisMonth), cleanWeeksStreak: amount(status?.cleanWeeksStreak),
      ...(view.strict ? { strict: view.strict } : {})
    });
  }
  if (name === 'get_muscle_volume') {
    const count = args.weeks ?? 4;
    if (!Number.isInteger(count) || count < 1 || count > 26) throw fail('weeks debe estar entre 1 y 26.');
    const [workouts, custom] = await Promise.all([workoutsFor(db, userId), queryCustomExercises(db, userId)]);
    const current = startOfWeekMondayId(new Date());
    const weeks = Array.from({ length: count }, (_, i) => {
      const weekStart = addDaysToDateId(current, -7 * (count - 1 - i));
      return { weekStart, weekEnd: addDaysToDateId(weekStart, 6), partial: weekStart === current, muscles: {} };
    });
    for (const workout of workouts) {
      const week = weeks.find(w => workoutDay(workout) >= w.weekStart && workoutDay(workout) <= w.weekEnd);
      if (!week || workoutDay(workout) > toMadridDateId(new Date())) continue;
      for (const exercise of workout.exercises || []) {
        const resolved = resolveExercise(exercise);
        const customExercise = custom.find(ex => (resolved.exerciseId && [ex.exerciseId, ex.id].includes(resolved.exerciseId))
          || (exercise.name && normalizeExerciseString(ex.name) === normalizeExerciseString(exercise.name)));
        const muscle = exercise.muscle || (resolved.isBase ? resolved.muscle : customExercise?.muscle) || 'OTROS';
        for (const set of exercise.sets || []) {
          if (!set || set.setType === 'W' || !getSetEntries(set).some(e => isValidCompletedReps(e.reps))) continue;
          const stats = Object.hasOwn(week.muscles, muscle) ? week.muscles[muscle] : { effectiveSets: 0, volume: 0 };
          stats.effectiveSets++;
          stats.volume += getSetVolume(set);
          Object.defineProperty(week.muscles, muscle, { value: stats, enumerable: true, configurable: true, writable: true });
        }
      }
    }
    return result('Volumen por músculo y semana; semana actual parcial.', { weeks, weeksCount: count, timeZone: 'Europe/Madrid', volumeUnit: 'kg × reps' });
  }
  const exercise = normalizeExerciseString(args.exercise);
  if (!exercise || typeof args.exercise !== 'string' || args.exercise.length > 100) throw fail('exercise es obligatorio (1..100 caracteres).');
  for (const key of ['minWeight', 'minReps']) if (args[key] !== undefined && (typeof args[key] !== 'number' || !Number.isFinite(args[key]) || args[key] < 0)) throw fail(`${key} debe ser un número positivo o cero.`);
  if (args.setType !== undefined && !['W', 'R', 'F'].includes(args.setType)) throw fail('setType inválido.');
  const limit = args.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw fail('limit debe estar entre 1 y 100.');
  const from = dateBound(args.from), to = dateBound(args.to, true);
  if (from !== null && to !== null && from > to) throw fail('from no puede ser posterior a to.');
  const sets = [];
  for (const workout of await workoutsFor(db, userId)) {
    const date = toValidDate(workout.date ?? workout.createdAt).toISOString();
    if ((from !== null && Date.parse(date) < from) || (to !== null && Date.parse(date) > to)) continue;
    for (const [exerciseIndex, ex] of (workout.exercises || []).entries()) {
      const resolved = resolveExercise(ex);
      if (![ex.exerciseId, ex.id, resolved.exerciseId].some(v => v && normalizeExerciseString(v) === exercise)
        && ![ex.name, resolved.name].some(v => v && normalizeExerciseString(v).includes(exercise))) continue;
      for (const [setIndex, set] of (ex.sets || []).entries()) for (const entry of getSetEntries(set)) {
        if ((args.minWeight !== undefined && entry.weight < args.minWeight) || (args.minReps !== undefined && entry.reps < args.minReps)
          || (args.setType && (set.setType || 'R') !== args.setType)) continue;
        sets.push({ date, dateId: workoutDay(workout), workoutId: workout.id, exerciseId: ex.exerciseId || resolved.exerciseId,
          name: ex.name || resolved.name, exerciseIndex, setIndex, dropIndex: entry.dropIndex, setType: set.setType || 'R', weight: entry.weight, reps: entry.reps, rpe: entry.rpe });
      }
    }
  }
  const key = s => JSON.stringify([s.date, s.workoutId, s.exerciseIndex, s.setIndex, s.dropIndex]);
  sets.sort((a, b) => b.date.localeCompare(a.date) || b.workoutId.localeCompare(a.workoutId) || a.exerciseIndex - b.exerciseIndex || a.setIndex - b.setIndex || (a.dropIndex ?? -1) - (b.dropIndex ?? -1));
  let start = 0;
  if (args.cursor !== undefined) {
    if (typeof args.cursor !== 'string' || args.cursor.length > 1000) throw fail('Cursor inválido.');
    const index = sets.findIndex(s => key(s) === args.cursor);
    if (index < 0) throw fail('Cursor inválido o serie modificada; reinicia la consulta.');
    start = index + 1;
  }
  const page = sets.slice(start, start + limit), hasMore = sets.length > start + limit;
  return result('Series encontradas por fecha efectiva descendente.', { sets: page, hasMore, nextCursor: hasMore ? key(page[page.length - 1]) : null });
}
