import { calculate1RM, getEligiblePREntries, normalizeSet } from './setMetrics';

/* Reglas puras de la tarjeta de ejercicio: última vez, diferencia, sugerencia, PR, discos y avance de foco */

const hasVal = (v) => v !== '' && v !== null && v !== undefined;
const round2 = (n) => Math.round(n * 100) / 100;

/** Número con coma decimal: 2.5 -> "2,5" */
export const fmtNum = (n) => String(round2(Number(n) || 0)).replace('.', ',');

/** Mejor serie efectiva (sin calentamientos): más peso y, a igual peso, más reps. */
export function getBestEffectiveSet(sets) {
  let best = null;
  (sets || []).forEach((s) => {
    if (!s || s.setType === 'W') return;
    const weight = Number(s.weight) || 0;
    const reps = Number(s.reps) || 0;
    if (weight <= 0 || reps <= 0) return;
    if (!best || weight > best.weight || (weight === best.weight && reps > best.reps)) {
      best = { weight, reps, rpe: hasVal(s.rpe) ? Number(s.rpe) : null };
    }
  });
  return best;
}

/* #39: ¿hay algo escrito en las series? */
export function hasEnteredValues(sets) {
  return (sets || []).some(
    (s) => hasVal(s.weight) || hasVal(s.reps) || (s.drops || []).some((d) => hasVal(d.weight) || hasVal(d.reps))
  );
}

/** #39: series nuevas copiando peso, reps y tipo de la última sesión (el RPE no). */
export function buildSetsFromLast(lastSets) {
  return (lastSets || [])
    .filter((s) => s && (hasVal(s.weight) || hasVal(s.reps)))
    .map((s) => {
      const drops = (s.drops || []).map((d) => ({ weight: d.weight ?? '', reps: d.reps ?? '', rpe: '' }));
      return normalizeSet({
        id: undefined,
        setKind: drops.length > 0 ? 'dropset' : 'normal',
        setType: s.setType || 'R',
        weight: s.weight ?? '',
        reps: s.reps ?? '',
        rpe: '',
        timestamp: null,
        drops
      });
    });
}

/** #40: diferencia entre la mejor serie de hoy y la de la última sesión. */
export function compareWithLast(todaySets, lastSets) {
  const today = getBestEffectiveSet(todaySets);
  const last = getBestEffectiveSet(lastSets);
  if (!today || !last) return null;

  const dW = round2(today.weight - last.weight);
  if (dW !== 0) {
    return { tone: dW > 0 ? 'up' : 'down', text: `${dW > 0 ? '+' : '−'}${fmtNum(Math.abs(dW))} kg` };
  }
  const dR = today.reps - last.reps;
  if (dR !== 0) {
    const abs = Math.abs(dR);
    return { tone: dR > 0 ? 'up' : 'down', text: `${dR > 0 ? '+' : '−'}${abs} ${abs === 1 ? 'rep' : 'reps'}` };
  }
  return { tone: 'eq', text: '=' };
}

/**
 * #58: propuesta para la siguiente serie.
 * Tope de reps (objetivo o 10) con RPE <= 8: +2,5 kg con las mismas reps; si no, mismo peso y +1 rep.
 * Con escala RIR el RPE equivalente es 10 - RIR.
 */
export function suggestNextLoad(lastSets, { targetReps, effortScale = 'RPE' } = {}) {
  const best = getBestEffectiveSet(lastSets);
  if (!best) return null;

  const cap = Number(targetReps) > 0 ? Number(targetReps) : 10;
  const rpe = best.rpe === null ? null : (effortScale === 'RIR' ? 10 - best.rpe : best.rpe);
  const reason = `la última vez ${fmtNum(best.weight)} × ${best.reps}${best.rpe !== null ? ` a ${effortScale} ${fmtNum(best.rpe)}` : ''}`;

  if (best.reps >= cap && rpe !== null && rpe <= 8) {
    return { weight: round2(best.weight + 2.5), reps: best.reps, reason };
  }
  return { weight: best.weight, reps: best.reps + 1, reason };
}

/** #58: rellena la primera serie efectiva vacía con la propuesta; si no hay, añade una al final. */
export function applySuggestion(sets, suggestion) {
  const list = sets || [];
  const emptyIdx = list.findIndex((s) => s.setType !== 'W' && !hasVal(s.weight) && !hasVal(s.reps));
  const fill = { weight: suggestion.weight, reps: suggestion.reps };
  if (emptyIdx >= 0) {
    return list.map((s, i) => (i === emptyIdx ? normalizeSet({ ...s, ...fill }) : s));
  }
  return [...list, normalizeSet({ setKind: 'normal', setType: 'R', weight: fill.weight, reps: fill.reps, rpe: '', drops: [] })];
}

const best1RM = (workouts) => {
  let best = null;
  (workouts || []).forEach((w) => {
    (w.sets || []).forEach((s) => {
      getEligiblePREntries(s).forEach((e) => {
        const rm = calculate1RM(e.weight, e.reps);
        if (!best || rm > best.rm) best = { rm, weight: e.weight, reps: e.reps };
      });
    });
  });
  return best;
};

/**
 * #50: ¿la serie `idx` bate la mejor marca histórica (1RM estimado, sin calentamientos)?
 * También debe superar a las series anteriores de hoy, para que solo corone la primera que la bate.
 * Sin historial no hay récord que batir.
 */
export function getPRInfo(historyWorkouts, sets, idx) {
  const set = sets?.[idx];
  if (!set || set.setType === 'W') return null;
  const weight = Number(set.weight) || 0;
  const reps = Number(set.reps) || 0;
  const rm = calculate1RM(weight, reps);
  if (rm <= 0) return null;

  const hist = best1RM(historyWorkouts);
  if (!hist) return null;
  const earlier = best1RM([{ sets: (sets || []).slice(0, idx) }]);
  const previous = earlier && earlier.rm > hist.rm ? earlier : hist;
  if (rm <= previous.rm) return null;

  const dW = round2(weight - previous.weight);
  const dR = reps - previous.reps;
  let delta = '';
  if (dW > 0) delta = `+${fmtNum(dW)} kg`;
  else if (dR > 0) delta = `+${dR} ${dR === 1 ? 'rep' : 'reps'}`;
  return { weight, reps, oneRM: rm, delta, text: `NUEVO PR · ${fmtNum(weight)} kg × ${reps}${delta ? ` · ${delta}` : ''}` };
}

export const DEFAULT_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];

/** #53: discos por lado para un peso objetivo. */
export function calculatePlates(target, bar = 20, plates = DEFAULT_PLATES) {
  const toCents = (n) => Math.round((Number(n) || 0) * 100);
  const t = toCents(target);
  const b = toCents(bar);
  if (t <= 0 || t < b) return { perSide: [], achieved: b / 100, exact: false, belowBar: true };

  let left = Math.floor((t - b) / 2);
  const perSide = [];
  [...plates].sort((x, y) => y - x).forEach((p) => {
    const pc = toCents(p);
    if (pc <= 0) return;
    const count = Math.floor(left / pc);
    if (count > 0) {
      perSide.push({ plate: p, count });
      left -= count * pc;
    }
  });
  const achieved = (t - left * 2) / 100;
  return { perSide, achieved, exact: left === 0, belowBar: false };
}

const roundTo = (n, step) => Math.round(n / step) * step;

/** #53: rampa de aproximación (barra × 10, 40 % × 5, 60 % × 3, 80 % × 1) como series W. */
export function buildWarmupRamp(target, bar = 20) {
  const t = Number(target) || 0;
  const b = Number(bar) || 0;
  if (t <= b) return [];
  const steps = [
    [b, 10],
    [t * 0.4, 5],
    [t * 0.6, 3],
    [t * 0.8, 1]
  ];
  const seen = new Set();
  const ramp = [];
  steps.forEach(([w, reps], i) => {
    const weight = i === 0 ? b : Math.max(b, roundTo(w, 2.5));
    if (weight >= t || seen.has(weight)) return;
    seen.add(weight);
    ramp.push({ setKind: 'normal', setType: 'W', weight, reps, rpe: '', drops: [] });
  });
  return ramp;
}

/**
 * #43: a qué campo pasa el foco con Intro: peso -> reps -> RPE -> peso de la serie siguiente.
 * Devuelve { id } o { addSet: true, id } si hay que crear una serie nueva antes de enfocar.
 */
export function getNextFocus(exerciseId, idx, field, totalSets, isEditingRoutine = false) {
  const first = (i) => (isEditingRoutine ? `input-rpe-${exerciseId}-${i}` : `input-weight-${exerciseId}-${i}`);
  if (field === 'weight') return { id: `input-reps-${exerciseId}-${idx}` };
  if (field === 'reps' && !isEditingRoutine) return { id: `input-rpe-${exerciseId}-${idx}` };
  if (idx < totalSets - 1) return { id: first(idx + 1) };
  return { addSet: true, id: first(idx + 1) };
}
