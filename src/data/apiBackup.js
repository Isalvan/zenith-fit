/**
 * Copia JSON con la fuente API. Usa el mismo formato que la copia de Firebase
 * (backupJson.js), así una copia sirve en las dos fuentes.
 *
 * Exportar lee todo por los repositorios. Importar añade lo que no existe, sin
 * sobrescribir: los entrenos viajan con su id como client_id (repetir la importación
 * no los duplica) y las rutinas nuevas reciben id del backend, así que el plan y las
 * plantillas se traducen a los ids nuevos. Como el backend no guarda el id de origen de
 * una rutina, al reimportar se reconocen por id o, si no, por nombre (igual que las
 * plantillas y los ejercicios propios).
 */
import { createApiWorkout, loadApiWorkouts } from './repos/workouts';
import { createRoutine, listRoutines } from './repos/routines';
import { createTemplate, getPlan, listTemplates, savePlan } from './repos/plan';
import { createCustomExercise, listCustomExercises } from './repos/customExercises';
import { listBodyWeight, upsertBodyWeight } from './repos/bodyWeight';
import { createProtection, listProtections } from './repos/streakProtections';
import { BACKUP_COLLECTIONS } from '../utils/backupJson';

const omit = (value, key) => Object.fromEntries(Object.entries(value).filter(([k]) => k !== key));
const nameKey = (name) => String(name || '').trim().toLocaleLowerCase('es');

/** Colecciones con la forma de Firestore, listas para buildBackup. */
export async function exportApiRecords(uid) {
  const [workouts, routines, plan, templates, customExercises, weightLogs, protections] = await Promise.all([
    loadApiWorkouts(), listRoutines(uid), getPlan(uid), listTemplates(uid),
    listCustomExercises(uid), listBodyWeight(uid), listProtections(uid),
  ]);
  return {
    workouts,
    routines,
    weekly_plans: plan ? [{ id: uid, ...plan }] : [],
    weekly_templates: templates,
    custom_exercises: customExercises.map((ex) => ({ id: ex.docId || ex.id, exerciseId: ex.exerciseId, name: ex.name, muscle: ex.muscle, type: ex.type, ...(ex.rest ? { rest: ex.rest } : {}) })),
    weight_logs: weightLogs.map((entry) => omit(entry, 'backendId')),
    streak_protections: protections.map((entry) => omit(entry, 'backendId')),
  };
}

/**
 * Qué hay ya en la cuenta, por colección (ids y, para los entrenos, también su client_id).
 * `routineIds` traduce el id de cada rutina de la copia que ya existe al id que tiene en el backend.
 */
export async function existingApiIds(uid, parsed) {
  const current = await exportApiRecords(uid);
  const existing = Object.fromEntries(BACKUP_COLLECTIONS.map((name) => [name, new Set()]));
  const ids = (name) => new Set(current[name].map((item) => item.id));
  const workoutIds = new Set(current.workouts.flatMap((w) => [w.id, w.clientId].filter(Boolean)));
  const exerciseNames = new Set(current.custom_exercises.map((ex) => nameKey(ex.name)));
  const templateNames = new Set(current.weekly_templates.map((t) => nameKey(t.name)));
  parsed.workouts.forEach((w) => { if (workoutIds.has(w.id) || (w.clientId && workoutIds.has(w.clientId))) existing.workouts.add(w.id); });
  const routineById = new Set(current.routines.map((r) => r.id));
  const routineByName = new Map();
  current.routines.forEach((r) => { if (!routineByName.has(nameKey(r.name))) routineByName.set(nameKey(r.name), r.id); });
  const routineIds = new Map();
  parsed.routines.forEach((r) => {
    const match = routineById.has(r.id) ? r.id : routineByName.get(nameKey(r.name));
    if (match) { existing.routines.add(r.id); routineIds.set(r.id, match); }
  });
  parsed.custom_exercises.forEach((ex) => { if (exerciseNames.has(nameKey(ex.name))) existing.custom_exercises.add(ex.id); });
  parsed.weekly_templates.forEach((t) => { if (templateNames.has(nameKey(t.name))) existing.weekly_templates.add(t.id); });
  const weightIds = ids('weight_logs');
  parsed.weight_logs.forEach((e) => { if (weightIds.has(e.id)) existing.weight_logs.add(e.id); });
  const protectionIds = ids('streak_protections');
  parsed.streak_protections.forEach((p) => { if (protectionIds.has(p.id)) existing.streak_protections.add(p.id); });
  if (current.weekly_plans.length) parsed.weekly_plans.forEach((p) => existing.weekly_plans.add(p.id));
  return Object.assign(existing, { routineIds });
}

const mapWeeks = (weeks, routineIds) => Object.fromEntries(Object.entries(weeks || {}).map(([index, week]) => {
  const out = {};
  Object.entries(week || {}).forEach(([day, value]) => {
    out[day] = day === 'deload' ? value : (value ? routineIds.get(value) ?? null : null);
  });
  return [index, out];
}));

/**
 * Añade los documentos nuevos (resultado de selectNewBackupDocuments). Devuelve cuántos se añadieron.
 * `existingRoutineIds`: el `routineIds` de existingApiIds (id de la copia → id en el backend).
 */
export async function importApiDocuments(uid, documents, existingRoutineIds = new Map()) {
  let added = 0;
  for (const ex of documents.custom_exercises) {
    await createCustomExercise(uid, { name: ex.name, muscle: ex.muscle, type: ex.type, ...(ex.rest ? { rest: ex.rest } : {}) });
    added++;
  }
  const routineIds = new Map(existingRoutineIds instanceof Map ? existingRoutineIds : existingRoutineIds.map((id) => [id, id]));
  for (const routine of documents.routines) {
    const { id } = await createRoutine(uid, routine);
    if (id) routineIds.set(routine.id, id);
    added++;
  }
  for (const workout of documents.workouts) {
    const { id, clientId, ...data } = workout;
    const date = data.date instanceof Date ? data.date : new Date(data.date || data.createdAt || Date.now());
    const routineId = data.routineId && routineIds.get(data.routineId);
    await createApiWorkout({ ...data, ...(routineId ? { routineId } : {}) }, date, clientId || id);
    added++;
  }
  for (const entry of documents.weight_logs) {
    await upsertBodyWeight(uid, { id: entry.date || entry.id, weight: entry.weight, note: entry.note, time: entry.time, isNew: true });
    added++;
  }
  for (const protection of documents.streak_protections) {
    await createProtection(uid, { dateId: protection.date || protection.id, reason: protection.reason, notes: protection.notes, zone: protection.zone });
    added++;
  }
  for (const template of documents.weekly_templates) {
    // Plantillas antiguas de una semana guardaban los días en `plan`.
    const weeks = template.weeks || (template.plan ? { 0: template.plan } : {});
    await createTemplate(uid, { name: template.name, weeksCount: template.weeksCount || Object.keys(weeks).length || 1, weeks: mapWeeks(weeks, routineIds) });
    added++;
  }
  const plan = documents.weekly_plans[0];
  if (plan?.weeks) {
    await savePlan(uid, { weeksCount: plan.weeksCount, startDate: plan.startDate, manualActiveWeek: plan.manualActiveWeek ?? null, weeks: mapWeeks(plan.weeks, routineIds) });
    added++;
  }
  return added;
}
