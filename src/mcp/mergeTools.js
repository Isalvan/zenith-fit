import { buildMergedWorkoutData, resolveSetConflict } from '../utils/mergeHelpers.js';
import { getWorkoutDate } from '../utils/workoutDate.js';
import { getExerciseGroupingKey, canonicalizeExerciseSnapshot } from '../utils/exerciseResolution.js';
import { sanitizeString } from '../utils/sanitizer.js';
import { fail, id, idSchema, expectedSchema, requestSchema, requestDocumentId, replay, object, text, owned, conditional, response, versionText, userText, toolDefinition } from './librarySupport.js';

export function mergeTools(securityNotice) {
  return [toolDefinition('merge_workouts', 'Fusiona dos entrenos propios con la propuesta automática del modal: agrupa ejercicios, alinea series efectivas y elige mayor volumen (empate: A). Conserva los originales por defecto. Confirma con el usuario antes de usar deleteOriginals=true. Si un borrado falla, devuelve el fusionado y el estado explícito de cada original, con copias completas de los borrados.', {
    workoutIds: { type: 'array', items: idSchema, minItems: 2, maxItems: 2, uniqueItems: true },
    requestId: requestSchema,
    deleteOriginals: { type: 'boolean', default: false }, name: { type: 'string', minLength: 1, maxLength: 200 },
    expectedUpdatedAt: { type: 'object', description: 'Mapa workoutId → updatedAt leído de cada original.', additionalProperties: expectedSchema },
    dateChoice: { type: 'string', enum: ['A', 'B', 'custom'], default: 'A' }, customDate: { type: 'string', description: 'Fecha ISO o YYYY-MM-DD para dateChoice=custom.' },
    startTimeChoice: { type: 'string', enum: ['A', 'B'], default: 'A' }, endTimeChoice: { type: 'string', enum: ['A', 'B'], default: 'B' },
    notesChoice: { type: 'string', enum: ['A', 'B', 'both', 'custom'], default: 'both' }, customNotes: { type: 'string', maxLength: 5000 }
  }, ['workoutIds'], securityNotice, false, true)];
}

// Propuesta pura del modal WorkoutMergeModal.jsx:39-99. La fusión de series y
// construcción del documento permanecen en mergeHelpers.js.
function proposal(a, b) {
  const keys = [...new Set([...(a.exercises || []), ...(b.exercises || [])].map(getExerciseGroupingKey))];
  let conflicts = 0;
  const exercises = keys.map(key => {
    const exA = a.exercises?.find(ex => getExerciseGroupingKey(ex) === key);
    const exB = b.exercises?.find(ex => getExerciseGroupingKey(ex) === key);
    const base = canonicalizeExerciseSnapshot(exA || exB);
    const effective = ex => {
      const raw = ex?.sets || [];
      const filtered = raw.filter(s => Number(s.weight) > 0 || Number(s.reps) > 0);
      return filtered.length ? filtered : raw;
    };
    const setsA = effective(exA), setsB = effective(exB);
    const sets = Array.from({ length: Math.max(setsA.length, setsB.length) }, (_, i) => {
      const result = resolveSetConflict(setsA[i], setsB[i]);
      if (result.isConflict) conflicts++;
      return result.chosen;
    });
    return { ...(base.exerciseId ? { exerciseId: base.exerciseId } : {}), name: base.name || 'EJERCICIO',
      muscle: exA?.muscle || exB?.muscle || base.muscle || 'OTROS', type: exA?.type || exB?.type || base.type || 'FUERZA', sets };
  }).filter(ex => ex.sets.length);
  return { exercises, conflicts };
}
export async function callMergeTool(db, name, args, userId) {
  if (name !== 'merge_workouts') throw fail('Herramienta de fusión desconocida.');
  const documentId = await requestDocumentId(userId, args.requestId);
  const replayResponse = workout => response(`Entreno ya fusionado: ${userText(workout.name)}; ${versionText(workout)}. No se repiten los borrados.`,
    { workout, idempotentReplay: true });
  // Leer antes que los originales: pueden haber sido borrados por el primer intento.
  const previous = await replay(db, 'workouts', documentId, userId);
  if (previous) return replayResponse(previous);
  if (!Array.isArray(args.workoutIds) || args.workoutIds.length !== 2 || args.workoutIds[0] === args.workoutIds[1]) throw fail('Selecciona exactamente dos entrenos distintos.');
  args.workoutIds.forEach(id);
  if (args.deleteOriginals !== undefined && typeof args.deleteOriginals !== 'boolean') throw fail('deleteOriginals debe ser booleano.');
  if (args.expectedUpdatedAt !== undefined && !object(args.expectedUpdatedAt)) throw fail('expectedUpdatedAt debe ser un mapa workoutId → updatedAt.');
  if (Object.keys(args.expectedUpdatedAt || {}).some(key => !args.workoutIds.includes(key))) throw fail('expectedUpdatedAt contiene un ID ajeno a la selección.');
  const snapshots = [];
  for (const workoutId of args.workoutIds) snapshots.push(await owned(db, `workouts/${workoutId}`, userId, args.expectedUpdatedAt?.[workoutId]));
  const [a, b] = snapshots.map(snap => ({ ...snap.data, createdAt: getWorkoutDate(snap.data) }));
  for (const [key, allowed] of [['dateChoice', ['A', 'B', 'custom']], ['startTimeChoice', ['A', 'B']], ['endTimeChoice', ['A', 'B']], ['notesChoice', ['A', 'B', 'both', 'custom']]]) {
    if (args[key] !== undefined && !allowed.includes(args[key])) throw fail(`${key} no válido.`);
  }
  if (args.dateChoice === 'custom' && (typeof args.customDate !== 'string' || !Number.isFinite(Date.parse(args.customDate)))) throw fail('customDate no válida.');
  if (args.customNotes !== undefined && (typeof args.customNotes !== 'string' || args.customNotes.length > 5000)) throw fail('customNotes debe tener hasta 5000 caracteres.');
  const proposed = proposal(a, b);
  if (!proposed.exercises.length && a.sessionType !== 'cardio' && b.sessionType !== 'cardio') throw fail('No hay ejercicios para fusionar.');
  const merged = buildMergedWorkoutData({ workoutA: a, workoutB: b, mergedExercises: proposed.exercises, options: args });
  if (merged.exercises.length > 50) throw fail('El fusionado supera 50 ejercicios.');
  if (merged.notes?.length > 5000) throw fail('Las notas fusionadas superan 5000 caracteres; elige notesChoice.');
  if (!Number.isFinite(merged.date.getTime())) throw fail('La fecha del entreno no es válida.');
  const data = { ...merged, name: text(args.name ?? merged.name, 200), notes: merged.notes ? sanitizeString(merged.notes, 5000) : null,
    userId, createdAt: merged.createdAt, date: merged.date, updatedAt: new Date() };
  data.exercises = data.exercises.map(ex => ({ ...ex, name: sanitizeString(ex.name, 100), muscle: sanitizeString(ex.muscle, 50), type: sanitizeString(ex.type, 50) }));
  let created;
  try { created = await db.createDocument('workouts', data, documentId); }
  catch (err) {
    if (!documentId || err.code !== 'ALREADY_EXISTS') throw err;
    const existing = await replay(db, 'workouts', documentId, userId);
    if (!existing) throw fail('Conflicto con requestId.', 409);
    return replayResponse(existing);
  }
  const originals = [];
  for (const [i, workoutId] of args.workoutIds.entries()) {
    const original = snapshots[i];
    if (!args.deleteOriginals) { originals.push({ workoutId, status: 'conservado' }); continue; }
    try {
      await conditional(() => db.deleteDocument(`workouts/${workoutId}`, { updateTime: original.updateTime }));
      originals.push({ workoutId, status: 'borrado', deleted: original.data });
    } catch (err) {
      originals.push({ workoutId, status: 'borrado_fallido', statusCode: err.statusCode || 502,
        reason: err.statusCode === 409 ? 'El original cambió; no se ha borrado.' : err.statusCode === 404 ? 'El original ya no existe.' : 'No se pudo confirmar el borrado; consulta el original antes de reintentar.' });
    }
  }
  const partial = originals.some(original => original.status === 'borrado_fallido');
  return response(`Entreno fusionado creado: ${userText(created.name)}; ${versionText(created)}. Conflictos resueltos: ${proposed.conflicts}.\n${partial ? 'ATENCIÓN: el fusionado existe, pero no se completaron todos los borrados. No repitas la fusión.\n' : ''}${originals.map(o => `${userText(o.workoutId)}: ${o.status}${o.reason ? ` — ${o.reason}` : ''}`).join('\n')}`,
    { workout: created, idempotentReplay: false, conflicts: proposed.conflicts, originals, partial, deleted: originals.filter(o => o.deleted).map(o => o.deleted) });
}
