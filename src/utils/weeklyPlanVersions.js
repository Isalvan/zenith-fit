import { normalizeWeeklyPlan, getCurrentCycleWeek } from './routineUtils.js';
import { startOfWeekMondayId, addDaysToDateId, toMadridDateId } from './dateUtils.js';

// La primera edición conserva el comportamiento histórico para las semanas anteriores.
export const BASELINE_MONDAY = '1970-01-05';

export function baselineWeeklyPlan(data) {
  return normalizeWeeklyPlan(data?.weeks ? data : { ...data, startDate: data?.startDate || BASELINE_MONDAY });
}

export function currentWeeklyPlan(data, now = new Date()) {
  const pending = data?.pendingPlan;
  return normalizeWeeklyPlan(pending && pending.effectiveFrom <= toMadridDateId(now) ? pending.plan : data);
}

export function scheduledDaysInWeek(plan, now = new Date()) {
  const normalized = normalizeWeeklyPlan(plan);
  const week = normalized.weeks[getCurrentCycleWeek(normalized, now)] || {};
  return Array.from({ length: 7 }, (_, day) => week[day]).filter(Boolean).length;
}

export function decideWeeklyPlanChange(data, proposed, now = new Date()) {
  const current = currentWeeklyPlan(data, now);
  const plan = normalizeWeeklyPlan(proposed);
  const monday = startOfWeekMondayId(now);
  const deferred = scheduledDaysInWeek(current, now) !== scheduledDaysInWeek(plan, now);
  const effectiveFrom = deferred ? addDaysToDateId(monday, 7) : monday;
  return { current, plan, deferred, effectiveFrom,
    document: deferred ? { ...current, pendingPlan: { plan, effectiveFrom } } : plan };
}

export function pendingPlanNotice(pending) {
  if (!pending) return null;
  const [, month, day] = pending.effectiveFrom.split('-');
  return `Cambios desde el lunes ${day}/${month}`;
}
