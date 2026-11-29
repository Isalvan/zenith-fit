export const BACKUP_VERSION = 1;
export const BACKUP_COLLECTIONS = ['workouts', 'routines', 'weekly_plans', 'weekly_templates', 'custom_exercises', 'weight_logs', 'streak_protections'];

const fields = {
  workouts: ['id', 'userId', 'name', 'title', 'date', 'sessionType', 'startTime', 'endTime', 'notes', 'effortScale', 'totalVolume', 'exercises', 'cardioStats', 'routineId', 'routineName', 'createdAt', 'updatedAt'],
  routines: ['id', 'userId', 'name', 'exercises', 'rest', 'mcpModified', 'createdAt', 'updatedAt'],
  weekly_plans: ['0', '1', '2', '3', '4', '5', '6', 'id', 'userId', 'updatedAt', 'createdAt', 'weeksCount', 'startDate', 'manualActiveWeek', 'weeks'],
  weekly_templates: ['id', 'userId', 'name', 'days', 'plan', 'weeksCount', 'weeks', 'createdAt', 'updatedAt'],
  custom_exercises: ['id', 'userId', 'exerciseId', 'name', 'muscle', 'type', 'rest', 'createdAt', 'updatedAt'],
  weight_logs: ['id', 'date', 'weight', 'note', 'time', 'createdAt', 'updatedAt'],
  streak_protections: ['id', 'userId', 'date', 'reason', 'zone', 'notes', 'createdAt', 'updatedAt']
};

const toJson = (value) => {
  if (value?.toDate instanceof Function) return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(toJson);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, toJson(item)]));
  return value;
};

export function buildBackup(collections) {
  return { format: 'zenithfit-backup', version: BACKUP_VERSION, exportedAt: new Date().toISOString(), collections: Object.fromEntries(BACKUP_COLLECTIONS.map(name => [name, (collections[name] || []).map(({ id, ...data }) => ({ id, ...toJson(data) }))])) };
}

export function parseBackup(input, userId) {
  let backup;
  try { backup = typeof input === 'string' ? JSON.parse(input) : input; } catch { throw new Error('El archivo no contiene JSON válido.'); }
  if (!backup || backup.format !== 'zenithfit-backup' || backup.version !== BACKUP_VERSION || !backup.collections || typeof backup.collections !== 'object') throw new Error('El formato o la versión de la copia no son compatibles.');
  const result = {};
  for (const collection of BACKUP_COLLECTIONS) {
    const entries = backup.collections[collection] ?? [];
    if (!Array.isArray(entries)) throw new Error(`La colección ${collection} no es válida.`);
    const ids = new Set();
    result[collection] = entries.map(entry => {
      if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string' || !entry.id || ids.has(entry.id)) throw new Error(`Hay un documento inválido en ${collection}.`);
      ids.add(entry.id);
      const doc = Object.fromEntries(Object.entries(entry).filter(([key]) => fields[collection].includes(key)));
      doc.id = entry.id;
      if ('userId' in doc) doc.userId = userId;
      for (const key of ['createdAt', 'updatedAt', 'date']) if (typeof doc[key] === 'string' && /^\d{4}-\d\d-\d\dT/.test(doc[key])) doc[key] = new Date(doc[key]);
      if (collection === 'workouts' && doc.userId !== userId) doc.userId = userId;
      if (['routines', 'custom_exercises', 'weekly_templates', 'streak_protections', 'workouts'].includes(collection) && !doc.userId) doc.userId = userId;
      return doc;
    });
  }
  return result;
}

export function selectNewBackupDocuments(collections, existingIds) {
  return Object.fromEntries(BACKUP_COLLECTIONS.map(name => [name, (collections[name] || []).filter(item => !existingIds[name]?.has(item.id))]));
}
