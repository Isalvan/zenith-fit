export const hasVal = (v) => v !== '' && v !== null && v !== undefined;

export const isSetFilled = (set) =>
  hasVal(set.weight) && hasVal(set.reps) && (set.drops || []).every((d) => hasVal(d.weight) && hasVal(d.reps));

/** Resumen de una línea para el ejercicio plegado. */
export const getExerciseSummary = (exercise, isEditingRoutine) => {
  const sets = exercise.sets || [];
  const total = sets.length;
  const plural = total === 1 ? 'serie' : 'series';
  if (isEditingRoutine) return { text: `${total} ${plural}`, isDone: false };

  const filled = sets.filter(isSetFilled);
  if (total > 0 && filled.length === total) {
    const best = filled.reduce((acc, s) => (Number(s.weight) > Number(acc.weight) ? s : acc), filled[0]);
    return { text: `${total} ${plural} · mejor ${best.weight} × ${best.reps}`, isDone: true };
  }
  if (filled.length > 0) return { text: `${filled.length} de ${total} series`, isDone: false };
  return { text: `${total} ${plural} por hacer`, isDone: false };
};
