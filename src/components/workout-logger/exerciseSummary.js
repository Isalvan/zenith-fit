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

/** Resumen para retomar un borrador: minutos, series hechas/totales y siguiente ejercicio pendiente. */
export const getResumeSummary = (exercises, startedAt, now = Date.now()) => {
  const list = exercises || [];
  let done = 0;
  let total = 0;
  list.forEach((exercise) => {
    (exercise.sets || []).forEach((set) => {
      total += 1;
      if (isSetFilled(set)) done += 1;
    });
  });
  const next = list.find((exercise) => !getExerciseSummary(exercise, false).isDone);
  const started = Number(startedAt);
  const minutes = Number.isFinite(started) && started > 0 ? Math.max(0, Math.floor((now - started) / 60000)) : null;
  return { minutes, done, total, nextName: next?.name || null };
};
