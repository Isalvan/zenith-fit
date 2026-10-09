/**
 * Presentation helpers shared by every renderer.
 *
 * They only reshape/format the intermediate report model for output:
 * they never query data and never recompute metrics (trends, PRs, progressions...).
 */

const INTERNAL_ID_KEYS = new Set(['id_sesion', 'id']);
const AI_ONLY_DROP_KEYS = new Set(['esfuerzo_rpe', 'mesociclo_relativo', 'densidad_volumen_kg_min']);

/**
 * Rounds a number for display only (source value is never mutated).
 * Avoids floating point artifacts such as 30409.399999999998.
 */
export function roundForOutput(value, decimals = 2) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return value;
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function isEmptyValue(value) {
  if (value === null || value === undefined || value === '') return true;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'object' && !(value instanceof Date)) return Object.keys(value).length === 0;
  return false;
}

function cloneAndClean(value, { dropEmpty, dropIds, dropKeys }) {
  if (Array.isArray(value)) {
    const items = value.map(v => cloneAndClean(v, { dropEmpty, dropIds, dropKeys }));
    return dropEmpty ? items.filter(v => !isEmptyValue(v)) : items;
  }
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out = {};
    for (const key of Object.keys(value)) {
      if (dropIds && INTERNAL_ID_KEYS.has(key)) continue;
      if (dropKeys.has(key)) continue;
      const cleaned = cloneAndClean(value[key], { dropEmpty, dropIds, dropKeys });
      if (dropEmpty && isEmptyValue(cleaned)) continue;
      out[key] = cleaned;
    }
    return out;
  }
  if (value instanceof Date) return value.toISOString();
  return roundForOutput(value);
}

/**
 * Hoists an identical `escala_esfuerzo` from every set/drop into the session context,
 * so it is not repeated on every row.
 */
function hoistEffortScale(session) {
  if (!session || !Array.isArray(session.ejercicios)) return session;
  const scales = new Set();
  const collect = (node) => {
    if (node && typeof node === 'object') {
      if (typeof node.escala_esfuerzo === 'string') scales.add(node.escala_esfuerzo);
      Object.values(node).forEach(v => Array.isArray(v) && v.forEach(collect));
    }
  };
  session.ejercicios.forEach(ex => (ex.series || []).forEach(collect));
  if (scales.size !== 1) return session;

  const strip = (node) => {
    if (node && typeof node === 'object') {
      delete node.escala_esfuerzo;
      Object.values(node).forEach(v => Array.isArray(v) && v.forEach(strip));
    }
  };
  session.ejercicios.forEach(ex => (ex.series || []).forEach(strip));
  session.contexto = { ...(session.contexto || {}), escala_esfuerzo: [...scales][0] };
  return session;
}

/**
 * Returns a deep, presentation-ready copy of the report.
 *
 * @param {Object} report - model produced by buildReport()
 * @param {Object} [options]
 * @param {boolean} [options.optimizedForAI] - defaults to report.meta.optimizedForAI
 * @param {boolean} [options.includeIds=false] - keep internal ids even in AI mode
 */
export function prepareReportForOutput(report, options = {}) {
  const optimizedForAI = options.optimizedForAI ?? !!report?.meta?.optimizedForAI;
  const includeIds = options.includeIds === true;

  const clean = cloneAndClean(report || {}, {
    dropEmpty: optimizedForAI,
    dropIds: optimizedForAI && !includeIds,
    dropKeys: optimizedForAI ? AI_ONLY_DROP_KEYS : new Set()
  });

  if (optimizedForAI) {
    // Athlete notification settings are irrelevant for analysis.
    if (clean.atleta) {
      delete clean.atleta.notificationEnabled;
      delete clean.atleta.notificationTime;
      delete clean.atleta.notificationDays;
      if (isEmptyValue(clean.atleta)) delete clean.atleta;
    }
    const sessions = clean.secciones?.entrenamientos?.sesiones_detalle;
    if (Array.isArray(sessions)) sessions.forEach(hoistEffortScale);
  }

  clean.secciones = clean.secciones || {};
  return clean;
}
