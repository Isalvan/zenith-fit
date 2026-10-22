import { normalizeWeeklyPlan } from '../utils/routineUtils.js';
import { BASELINE_MONDAY, baselineWeeklyPlan, currentWeeklyPlan, decideWeeklyPlanChange, pendingPlanNotice } from '../utils/weeklyPlanVersions.js';
import { toMadridDateId } from '../utils/dateUtils.js';
import { fail, id, idSchema, expectedSchema, requestSchema, object, text, owned, expected, conditional,
  whereUser, requestDocumentId, replay, response, versionText, userText, toolDefinition } from './librarySupport.js';

const daySchema = { type: 'object', properties: { ...Object.fromEntries(Array.from({ length: 7 }, (_, n) => [n, { anyOf: [idSchema, { type: 'null' }] }])), deload: { type: 'boolean' } }, additionalProperties: false };
const planFields = {
  weeksCount: { type: 'integer', minimum: 1, maximum: 12 },
  weeks: { type: 'object', description: 'Mapa de semanas 0..11 a días 0..6 (0 domingo). Cada día: routineId o null (descanso). Se reemplaza el mapa completo.',
    patternProperties: { '^([0-9]|1[01])$': daySchema }, additionalProperties: false },
  startDate: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
  manualActiveWeek: { type: ['integer', 'null'], minimum: 0, maximum: 11 }
};
export function planTools(securityNotice) {
  return [
    toolDefinition('get_weekly_plan', 'Lee el plan semanal (0 domingo, 1 lunes) y las plantillas con IDs, updatedAt y nombres de rutinas. Las referencias borradas se indican sin resolver.', {}, [], securityNotice, true),
    toolDefinition('update_weekly_plan', 'Actualiza el ciclo de 1 a 12 semanas. weeks reemplaza las asignaciones; null es descanso. Valida propiedad de cada rutina.', { ...planFields, expectedUpdatedAt: expectedSchema }, [], securityNotice),
    toolDefinition('save_weekly_template', 'Guarda como plantilla una copia del plan actual con nombre, semanas y asignaciones, igual que la app. requestId evita duplicados.', { name: { type: 'string', minLength: 1, maxLength: 200 }, requestId: requestSchema, expectedUpdatedAt: expectedSchema }, ['name'], securityNotice),
    toolDefinition('apply_weekly_template', 'Activa una plantilla propia reemplazando el plan, reiniciando el ciclo desde hoy y manualActiveWeek a null. Confirma con el usuario antes de reemplazarlo.', { templateId: idSchema, expectedUpdatedAt: expectedSchema, expectedTemplateUpdatedAt: expectedSchema }, ['templateId'], securityNotice, false, true),
    toolDefinition('delete_weekly_template', 'Borra una plantilla propia sin modificar el plan activo. Confirma con el usuario antes de borrar. Devuelve copia completa.', { templateId: idSchema, expectedUpdatedAt: expectedSchema }, ['templateId'], securityNotice, false, true)
  ];
}
const today = () => toMadridDateId(new Date());
async function planSnapshot(db, userId, expectedUpdatedAt) {
  id(userId);
  const snap = await db.getDocumentWithMeta(`weekly_plans/${userId}`);
  if (snap?.data) {
    if (snap.data.userId != null && snap.data.userId !== userId) throw fail('El plan no pertenece al usuario autenticado.', 403);
    if (!snap.updateTime) throw fail('No se pudo obtener la versión del plan.', 409);
  }
  expected(snap?.data, expectedUpdatedAt);
  return snap;
}
async function validatePlan(db, value, userId, validateReferences = true) {
  const count = value.weeksCount;
  if (!Number.isInteger(count) || count < 1 || count > 12) throw fail('weeksCount debe ser un entero entre 1 y 12.');
  if (!object(value.weeks) || Object.keys(value.weeks).length > 12) throw fail('weeks debe ser un mapa de hasta 12 semanas.');
  if (typeof value.startDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.startDate)
    || !Number.isFinite(Date.parse(value.startDate)) || new Date(value.startDate).toISOString().slice(0, 10) !== value.startDate) throw fail('startDate debe ser una fecha YYYY-MM-DD válida.');
  if (value.manualActiveWeek !== null && (!Number.isInteger(value.manualActiveWeek) || value.manualActiveWeek < 0 || value.manualActiveWeek >= count)) throw fail('manualActiveWeek debe ser null o un índice dentro del ciclo.');
  const routineIds = new Set();
  const weeks = {};
  for (const [week, days] of Object.entries(value.weeks)) {
    if (!/^(?:[0-9]|1[01])$/.test(week) || !object(days)) throw fail('Semana no válida (0..11).');
    if (Object.keys(days).some(day => !/^[0-6]$/.test(day) && day !== 'deload')) throw fail('Día no válido (0..6; 0 domingo).');
    if ('deload' in days && typeof days.deload !== 'boolean') throw fail('deload debe ser booleano.');
    weeks[week] = {};
    if ('deload' in days) weeks[week].deload = days.deload;
    for (let d = 0; d < 7; d++) {
      const routineId = days[d] ?? null;
      if (routineId !== null) { id(routineId); routineIds.add(routineId); }
      weeks[week][d] = routineId;
    }
  }
  for (let w = 0; w < count; w++) weeks[w] ??= Object.fromEntries(Array.from({ length: 7 }, (_, d) => [d, null]));
  for (const routineId of routineIds) {
    if (validateReferences) await owned(db, `routines/${routineId}`, userId);
    else {
      const routine = await db.getDocument(`routines/${routineId}`);
      if (routine && routine.userId !== userId) throw fail('La rutina no pertenece al usuario autenticado.', 403);
    }
  }
  return { weeksCount: count, weeks, startDate: value.startDate, manualActiveWeek: value.manualActiveWeek };
}
async function writePlan(db, userId, snap, data) {
  const decision = decideWeeklyPlanChange(snap?.data, data);
  const changes = { ...decision.document, updatedAt: new Date() };
  const path = `weekly_plans/${userId}`;
  const baseline = await db.getDocumentWithMeta(`${path}/versions/${BASELINE_MONDAY}`);
  const operations = [{ path, data: changes, preconditions: snap?.data ? { updateTime: snap.updateTime } : { exists: false } }];
  await validatePlan(db, decision.current, userId, false);
  const history = baseline?.data ? [] : await db.runQuery({ parent: path, collectionId: 'versions', limit: 1 });
  if (!baseline?.data && !history.length) {
    const initial = baselineWeeklyPlan(snap?.data);
    await validatePlan(db, initial, userId, false);
    operations.push({ path: `${path}/versions/${BASELINE_MONDAY}`,
      data: { ...initial, createdAt: new Date() }, preconditions: { exists: false } });
  }
  const oldPending = snap?.data?.pendingPlan;
  if (oldPending && oldPending.effectiveFrom > today() && oldPending.effectiveFrom !== decision.effectiveFrom) {
    operations.push({ path: `${path}/versions/${oldPending.effectiveFrom}`, data: null });
  }
  operations.push({ path: `${path}/versions/${decision.effectiveFrom}`, data: { ...decision.plan, createdAt: new Date() } });
  await conditional(() => db.commitPlanWrites(operations));
  return { ...changes, id: userId };
}
async function resolvedDays(db, plan, userId) {
  const names = new Map();
  const weeks = {};
  for (const [week, days] of Object.entries(plan.weeks)) {
    weeks[week] = {};
    for (let d = 0; d < 7; d++) {
      const routineId = days[d] || null;
      if (routineId && !names.has(routineId)) {
        id(routineId);
        const routine = await db.getDocument(`routines/${routineId}`);
        names.set(routineId, routine?.userId === userId ? routine.name : null);
      }
      weeks[week][d] = { routineId, routineName: names.get(routineId) || null };
    }
  }
  return weeks;
}
function planResponse(plan, message, extra = {}) {
  const lines = Object.entries(plan.weeks).flatMap(([week, days]) => Object.entries(days).filter(([day]) => day !== 'deload').map(([day, routineId]) => `Semana ${week}, día ${day}: ${routineId ? userText(routineId) : 'descanso'}`));
  return response(`${message}; ${versionText(plan)}\n${pendingPlanNotice(plan.pendingPlan) || ''}\n${lines.join('\n')}`, { plan, ...extra });
}
export async function callPlanTool(db, name, args, userId) {
  if (name === 'delete_weekly_template') {
    const path = `weekly_templates/${id(args.templateId)}`;
    const snap = await owned(db, path, userId, args.expectedUpdatedAt);
    await conditional(() => db.deleteDocument(path, { updateTime: snap.updateTime }));
    return response(`Plantilla borrada: ${userText(snap.data.name)}; ${versionText(snap.data, args.templateId)}. El plan activo se conserva.`, { template: snap.data, deleted: snap.data });
  }
  // Un reintento de guardado devuelve la plantilla original aunque haya cambiado el plan.
  const documentId = name === 'save_weekly_template' ? await requestDocumentId(userId, args.requestId) : null;
  if (documentId) {
    const previous = await replay(db, 'weekly_templates', documentId, userId);
    if (previous) return response(`Plantilla ya guardada: ${userText(previous.name)}; ${versionText(previous, documentId)}`, { template: previous, idempotentReplay: true });
  }
  const snap = await planSnapshot(db, userId, args.expectedUpdatedAt);
  const current = currentWeeklyPlan(snap?.data);
  const pendingPlan = snap?.data?.pendingPlan?.effectiveFrom > today() ? snap.data.pendingPlan : null;
  const editable = pendingPlan ? normalizeWeeklyPlan(pendingPlan.plan) : current;
  if (name === 'get_weekly_plan') {
    const templates = await db.runQuery({ collectionId: 'weekly_templates', where: whereUser(userId) });
    const assignments = await resolvedDays(db, current, userId);
    const plan = { ...current, pendingPlan, id: userId, updatedAt: snap?.data?.updatedAt || null };
    const lines = Object.entries(assignments).flatMap(([week, days]) => Object.entries(days).map(([day, assigned]) => `Semana ${week}, día ${day}: ${assigned.routineId ? `${userText(assigned.routineId)} — ${userText(assigned.routineName || 'rutina no disponible')}` : 'descanso'}`));
    return response(`Plan semanal; ${versionText(plan)}\n${pendingPlanNotice(pendingPlan) || ''}\n${lines.join('\n')}\nPlantillas:\n${templates.map(t => `${userText(t.name)}; ${versionText(t)}`).join('\n')}`, { plan, assignments, templates });
  }
  if (name === 'update_weekly_plan') {
    const updates = Object.fromEntries(Object.keys(planFields).filter(key => args[key] !== undefined).map(key => [key, args[key]]));
    if (!Object.keys(updates).length) throw fail('Indica al menos un campo del plan.');
    const data = await validatePlan(db, { ...editable, ...updates }, userId);
    return planResponse(await writePlan(db, userId, snap, data), 'Plan actualizado');
  }
  if (name === 'save_weekly_template') {
    const templateName = text(args.name, 200);
    const plan = await validatePlan(db, editable, userId, false);
    const now = new Date();
    const data = { userId, name: templateName, weeksCount: plan.weeksCount, weeks: plan.weeks, createdAt: now, updatedAt: now };
    let created;
    try { created = await db.createDocument('weekly_templates', data, documentId); }
    catch (err) {
      if (err.code !== 'ALREADY_EXISTS' || !documentId) throw err;
      const previous = await replay(db, 'weekly_templates', documentId, userId);
      if (!previous) throw fail('Conflicto con requestId.', 409);
      return response(`Plantilla ya guardada: ${userText(previous.name)}; ${versionText(previous, documentId)}`, { template: previous, idempotentReplay: true });
    }
    return response(`Plantilla guardada: ${userText(created.name)}; ${versionText(created)}`, { template: created, idempotentReplay: false });
  }
  if (name === 'apply_weekly_template') {
    const template = await owned(db, `weekly_templates/${id(args.templateId)}`, userId, args.expectedTemplateUpdatedAt);
    const source = template.data.weeks ? { ...template.data, startDate: today(), manualActiveWeek: null } : template.data.plan;
    if (!source) throw fail('La plantilla no contiene semanas ni un plan compatible.');
    const data = await validatePlan(db, { ...normalizeWeeklyPlan(source), startDate: today(), manualActiveWeek: null }, userId, false);
    const plan = await writePlan(db, userId, snap, data);
    return planResponse(plan, `Plantilla aplicada: ${userText(template.data.name)}`, { previousPlan: snap?.data || null });
  }
  throw fail('Herramienta de planificación desconocida.');
}
