import { EXERCISES } from '../db/exercises.js';
import { normalizeExerciseString, isBaseExerciseId } from '../utils/exerciseResolution.js';
import { planTools, callPlanTool } from './planTools.js';
import { mergeTools, callMergeTool } from './mergeTools.js';
import { fail, id, idSchema, expectedSchema, requestSchema, text, owned, conditional, queryCustomExercises,
  requestDocumentId, replay, response, versionText, userText, toolDefinition } from './librarySupport.js';
export { queryCustomExercises, userText } from './librarySupport.js';

const muscles = ['PECHO', 'ESPALDA', 'PIERNAS', 'HOMBROS', 'BRAZOS', 'CORE', 'OTROS'];
const types = ['BARRA', 'MANCUERNA', 'MÁQUINA', 'CABLE', 'PESO CORPORAL', 'KETTLEBELL', 'BANDA'];
const fields = { name: { type: 'string', minLength: 1, maxLength: 60 }, muscle: { type: 'string', enum: muscles }, type: { type: 'string', enum: types } };
const target = { exerciseDocId: idSchema, expectedUpdatedAt: expectedSchema };
export function exerciseTools(securityNotice) {
  return [
    toolDefinition('create_custom_exercise', 'Crea un ejercicio personalizado. Rechaza nombres duplicados normalizando tildes, espacios y mayúsculas. requestId evita duplicados en reintentos.', { ...fields, requestId: requestSchema }, ['name', 'muscle', 'type'], securityNotice),
    toolDefinition('update_custom_exercise', 'Edita solo la biblioteca personalizada. Los entrenos y rutinas guardados conservan su copia del nombre; el cambio no se propaga. Usa exerciseDocId, distinto de exerciseId.', { ...target, ...fields }, ['exerciseDocId'], securityNotice),
    toolDefinition('delete_custom_exercise', 'Borra un ejercicio personalizado. Confirma con el usuario antes de borrar. Los entrenos y rutinas conservan sus copias y referencias; no se modifican. Devuelve copia completa.', target, ['exerciseDocId'], securityNotice, false, true),
    toolDefinition('delete_routine', 'Borra una rutina. Confirma con el usuario antes de borrar. Como en la app, no limpia referencias del plan semanal ni de plantillas. Devuelve copia completa.', { routineId: idSchema, expectedUpdatedAt: expectedSchema }, ['routineId'], securityNotice, false, true),
    ...planTools(securityNotice), ...mergeTools(securityNotice)
  ];
}
function cleanFields(args) {
  const out = {};
  if (args.name !== undefined) out.name = text(args.name, 60).toUpperCase();
  for (const [key, allowed] of [['muscle', muscles], ['type', types]]) {
    if (args[key] !== undefined) {
      if (!allowed.includes(args[key])) throw fail(`${key} no válido. Valores: ${allowed.join(', ')}.`);
      out[key] = args[key];
    }
  }
  return out;
}
async function duplicate(db, userId, name, exclude) {
  const normalized = normalizeExerciseString(name);
  const customs = await queryCustomExercises(db, userId);
  if (Object.values(EXERCISES).flat().some(ex => normalizeExerciseString(ex.name) === normalized)
    || customs.some(ex => ex.exerciseDocId !== exclude && normalizeExerciseString(ex.name) === normalized)) throw fail('Ya existe un ejercicio con ese nombre.', 409);
}
const exerciseResponse = (data, exerciseDocId, action, extra = {}) => response(`Ejercicio ${action}: ${userText(data.name)}; ${versionText(data, exerciseDocId)}; exerciseId: ${userText(data.exerciseId || data.id || exerciseDocId)}. Los entrenos y rutinas guardados conservan sus copias y referencias.`,
  { exercise: { ...data, exerciseDocId, exerciseId: data.exerciseId || data.id || exerciseDocId }, ...extra });
export async function callExerciseTool(db, name, args, userId) {
  if (name === 'merge_workouts') return callMergeTool(db, name, args, userId);
  if (!['create_custom_exercise', 'update_custom_exercise', 'delete_custom_exercise', 'delete_routine'].includes(name)) return callPlanTool(db, name, args, userId);
  if (name === 'delete_routine') {
    const path = `routines/${id(args.routineId)}`;
    const snap = await owned(db, path, userId, args.expectedUpdatedAt);
    await conditional(() => db.deleteDocument(path, { updateTime: snap.updateTime }));
    return response(`Rutina borrada: ${userText(snap.data.name)}; ${versionText(snap.data, args.routineId)}. Las referencias del plan semanal y plantillas se conservan.`, { routine: snap.data, deleted: snap.data });
  }
  if (name === 'create_custom_exercise') {
    const fields = cleanFields(args);
    if (!fields.name || !fields.muscle || !fields.type) throw fail('name, muscle y type son obligatorios.');
    const documentId = await requestDocumentId(userId, args.requestId);
    const previous = await replay(db, 'custom_exercises', documentId, userId);
    if (previous) return exerciseResponse(previous, documentId, 'ya creado', { idempotentReplay: true });
    await duplicate(db, userId, fields.name);
    const now = new Date().toISOString();
    const data = { ...fields, userId, exerciseId: `custom-${Date.now()}`, createdAt: now, updatedAt: now };
    let created;
    try { created = await db.createDocument('custom_exercises', data, documentId); }
    catch (err) {
      if (err.code !== 'ALREADY_EXISTS' || !documentId) throw err;
      const previous = await replay(db, 'custom_exercises', documentId, userId);
      if (!previous) throw fail('Conflicto con requestId.', 409);
      return exerciseResponse(previous, documentId, 'ya creado', { idempotentReplay: true });
    }
    return exerciseResponse(created, created.id, 'creado', { idempotentReplay: false });
  }
  const exerciseDocId = id(args.exerciseDocId);
  if (isBaseExerciseId(exerciseDocId)) throw fail('Los ejercicios base no se pueden editar ni borrar. Usa el exerciseDocId de un ejercicio personalizado.', 400);
  const path = `custom_exercises/${exerciseDocId}`;
  const snap = await owned(db, path, userId, args.expectedUpdatedAt);
  if (name === 'delete_custom_exercise') {
    await conditional(() => db.deleteDocument(path, { updateTime: snap.updateTime }));
    return exerciseResponse(snap.data, exerciseDocId, 'borrado', { deleted: snap.data });
  }
  const changes = cleanFields(args);
  if (!Object.keys(changes).length) throw fail('Indica name, muscle o type para editar.');
  await duplicate(db, userId, changes.name || snap.data.name, exerciseDocId);
  changes.updatedAt = new Date().toISOString();
  await conditional(() => db.patchDocument(path, changes, Object.keys(changes), { updateTime: snap.updateTime }));
  return exerciseResponse({ ...snap.data, ...changes }, exerciseDocId, 'actualizado');
}
