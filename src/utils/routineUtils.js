/**
 * Utility functions for multi-week routine planning in ZenithFit
 */

/**
 * Normalizes a weekly plan object from Firestore to ensure it has multi-week support structure.
 * Handles backward compatibility for older single-week plans.
 */
export function normalizeWeeklyPlan(planData) {
  if (!planData) {
    return {
      weeksCount: 1,
      startDate: new Date().toISOString().split('T')[0],
      manualActiveWeek: null,
      weeks: {
        0: { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null }
      }
    };
  }

  // Handle legacy single-week plan (where day keys 0..6 were stored at root)
  if (!planData.weeks) {
    const oldDays = {
      0: planData[0] ?? null,
      1: planData[1] ?? null,
      2: planData[2] ?? null,
      3: planData[3] ?? null,
      4: planData[4] ?? null,
      5: planData[5] ?? null,
      6: planData[6] ?? null,
    };
    return {
      weeksCount: 1,
      startDate: planData.startDate || new Date().toISOString().split('T')[0],
      manualActiveWeek: null,
      weeks: { 0: oldDays }
    };
  }

  const weeksCount = planData.weeksCount || Object.keys(planData.weeks).length || 1;
  const weeks = {};

  for (let i = 0; i < weeksCount; i++) {
    weeks[i] = planData.weeks[i] || { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null };
  }

  return {
    weeksCount,
    startDate: planData.startDate || new Date().toISOString().split('T')[0],
    manualActiveWeek: typeof planData.manualActiveWeek === 'number' ? planData.manualActiveWeek : null,
    weeks
  };
}

/**
 * Calculates the active week index (0 to weeksCount - 1) for a given date.
 */
export function getCurrentCycleWeek(planData, date = new Date()) {
  const normalized = normalizeWeeklyPlan(planData);
  const weeksCount = normalized.weeksCount;

  if (weeksCount <= 1) return 0;

  if (typeof normalized.manualActiveWeek === 'number' && normalized.manualActiveWeek >= 0) {
    return normalized.manualActiveWeek % weeksCount;
  }

  let startDate = normalized.startDate ? new Date(normalized.startDate) : null;
  if (!startDate || isNaN(startDate.getTime())) {
    return 0;
  }

  const getMonday = (d) => {
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    const monday = new Date(d);
    monday.setDate(diff);
    monday.setHours(0, 0, 0, 0);
    return monday;
  };

  const startMonday = getMonday(startDate);
  const targetMonday = getMonday(date);

  // Comparar días de calendario evita perder una hora al cambiar al horario de verano.
  const calendarDay = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const diffMs = calendarDay(targetMonday) - calendarDay(startMonday);
  const diffWeeks = Math.floor(diffMs / (7 * 24 * 60 * 60 * 1000));

  if (diffWeeks < 0) {
    return ((diffWeeks % weeksCount) + weeksCount) % weeksCount;
  }

  return diffWeeks % weeksCount;
}

/**
 * Gets the assigned routine ID for a given date.
 */
export function getAssignedRoutineIdForDate(planData, date = new Date()) {
  const normalized = normalizeWeeklyPlan(planData);
  const activeWeekIndex = getCurrentCycleWeek(normalized, date);
  const dayOfWeek = date.getDay(); // 0 = Sunday, 1 = Monday, etc.
  const weekSchedule = normalized.weeks[activeWeekIndex] || {};
  return weekSchedule[dayOfWeek] || null;
}
