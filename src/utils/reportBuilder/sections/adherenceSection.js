/**
 * Resolver for 'adherencia_asistencia' section.
 */

import { filterByRange, parseItemDate } from '../rangeResolver.js';

export function resolveAdherenceSection(sectionConfig = {}, rawData = {}) {
  const rawWorkouts = Array.isArray(rawData.workouts) ? rawData.workouts : [];
  const rangeConfig = sectionConfig.range || 'all';
  const filters = sectionConfig.filters || {};

  const weeklyTarget = Number(filters.weeklyTarget || rawData.athleteConfig?.weeklyTarget || 4);

  const rangeWorkouts = filterByRange(rawWorkouts, rangeConfig);

  const activeDates = new Set();
  const dayOfWeekCounts = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  const dayNames = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

  let minTimestamp = Infinity;
  let maxTimestamp = -Infinity;

  rangeWorkouts.forEach(w => {
    const d = parseItemDate(w);
    if (!d) return;

    const ts = d.getTime();
    if (ts < minTimestamp) minTimestamp = ts;
    if (ts > maxTimestamp) maxTimestamp = ts;

    const isoDate = d.toISOString().split('T')[0];
    activeDates.add(isoDate);

    const dow = d.getDay();
    dayOfWeekCounts[dow] = (dayOfWeekCounts[dow] || 0) + 1;
  });

  const totalSessions = rangeWorkouts.length;
  const activeDaysCount = activeDates.size;

  let totalWeeks = 1;
  if (minTimestamp !== Infinity && maxTimestamp !== -Infinity) {
    const diffDays = Math.max(1, Math.ceil((maxTimestamp - minTimestamp) / (1000 * 60 * 60 * 24)));
    totalWeeks = Math.max(1, Number((diffDays / 7).toFixed(1)));
  }

  const avgSessionsPerWeek = Number((totalSessions / totalWeeks).toFixed(1));
  const compliancePercentage = Math.min(100, Math.round((avgSessionsPerWeek / weeklyTarget) * 100));

  const distribucion_dias = {};
  dayNames.forEach((name, idx) => {
    distribucion_dias[name] = dayOfWeekCounts[idx];
  });

  return {
    total_sesiones: totalSessions,
    dias_activos: activeDaysCount,
    semanas_evaluadas: totalWeeks,
    objetivo_semanal_sesiones: weeklyTarget,
    promedio_sesiones_semana: avgSessionsPerWeek,
    porcentaje_cumplimiento_objetivo: compliancePercentage,
    distribucion_dias_semana: distribucion_dias
  };
}
