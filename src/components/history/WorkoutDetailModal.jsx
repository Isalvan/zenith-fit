import React from 'react';
import { sheetMotion } from '../ui/motionPresets';
import { toSentenceCase } from '../../utils/formatText';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Calendar, Clock, Dumbbell, Activity, Edit3, Trash2, Route, Flame, Heart, Footprints } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Card } from '../ui/Card';
import { getWorkoutEffectiveDate, formatMadridDate } from './historyDates';
import { getExerciseVolume, getSetCompletionTimestamp, normalizeSet } from "../../utils/setMetrics";
import { useWorkoutVitals } from '../../hooks/useWorkoutVitals';
import WorkoutVitalsCard from './WorkoutVitalsCard';

const WorkoutDetailModal = ({ isOpen, workout, onClose, onEdit, onDelete }) => {
  const vitals = useWorkoutVitals(isOpen ? workout?.id : null);
  if (!isOpen || !workout) return null;
  const exerciseHr = new Map((vitals?.exercises || []).map((e) => [e.index, e]));

  const isCardio = workout.sessionType === 'cardio';

  const dateObj = getWorkoutEffectiveDate(workout);
  const formattedDate = formatMadridDate(dateObj, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).toUpperCase();
  // Sin nombre propio el entreno se llama como su fecha: el título es la fecha y no se repite debajo.
  const autoName = formatMadridDate(dateObj, { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase();
  const customName = workout.name && workout.name.toUpperCase() !== autoName ? workout.name : null;
  const dateTitle = formatMadridDate(dateObj, { weekday: 'long', day: 'numeric', month: 'long' });
  const title = customName || (dateTitle.charAt(0).toUpperCase() + dateTitle.slice(1));

  // Calcular duración total
  const calculatedDuration = (() => {
    if (workout.startTime && workout.endTime) {
      const [sh, sm] = workout.startTime.split(':').map(Number);
      const [eh, em] = workout.endTime.split(':').map(Number);
      let diff = (eh * 60 + em) - (sh * 60 + sm);
      if (diff < 0) diff += 24 * 60;
      return `${diff} min`;
    }
    return workout.duration ? `${workout.duration} min` : isCardio && workout.cardioStats?.duration ? `${workout.cardioStats.duration} min` : null;
  })();

  const totalVolume = isCardio ? 0 : (workout.exercises?.reduce((acc, ex) => acc + getExerciseVolume(ex), 0) || 0);

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[200] flex items-center justify-center p-3 md:p-4 overflow-y-auto bg-black/80 backdrop-blur-md">
        <motion.div
          {...sheetMotion}
          className="relative w-full max-w-2xl bg-black border border-line rounded-2xl px-4 pb-4 md:px-6 md:pb-6 shadow-[0_20px_60px_rgba(0,0,0,0.8)] max-h-[90dvh] overflow-y-auto overscroll-contain custom-scrollbar text-left"
        >
          {/* Header: fijo arriba mientras se desplaza la ficha (un solo scroll) */}
          <div className="sticky top-0 z-10 -mx-4 md:-mx-6 px-4 md:px-6 pt-4 md:pt-6 pb-4 bg-black border-b border-line flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Badge variant="primary" className="text-xs">
                  {isCardio ? 'CARDIO' : 'FUERZA'}
                </Badge>
                {customName && (
                  <span className="text-xs font-bold text-ink-2">
                    {formattedDate}
                  </span>
                )}
              </div>
              <h2 className="text-xl md:text-3xl font-display font-semibold tracking-tight text-white mt-1 break-words">
                {title}
              </h2>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {onEdit && (
                <button
                  onClick={() => {
                    onClose();
                    onEdit(workout);
                  }}
                  className="p-2 md:p-2.5 rounded-full bg-surface-2 hover:bg-surface-3 text-white/60 hover:text-white transition-colors cursor-pointer"
                  title="Editar entrenamiento"
                  aria-label="Editar entrenamiento"
                >
                  <Edit3 size={18} />
                </button>
              )}
              {onDelete && (
                <button
                  onClick={() => {
                    onClose();
                    onDelete(workout.id);
                  }}
                  className="p-2 md:p-2.5 rounded-full bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-colors cursor-pointer"
                  title="Eliminar entrenamiento"
                  aria-label="Eliminar entrenamiento"
                >
                  <Trash2 size={18} />
                </button>
              )}
              <button
                onClick={onClose}
                aria-label="Cerrar"
                className="p-2 md:p-2.5 rounded-full bg-surface-2 hover:bg-surface-3 text-ink-2 hover:text-white transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 my-4 py-3 px-4 rounded-2xl bg-surface border border-line text-xs font-bold">
            {calculatedDuration && (
              <div className="flex items-center gap-2 text-accent">
                <Clock size={16} />
                <span>{calculatedDuration}</span>
              </div>
            )}
            {!isCardio && (
              <div className="flex items-center gap-2 text-white/80">
                <Dumbbell size={16} className="text-accent" />
                <span>{totalVolume} kg vol.</span>
              </div>
            )}
            {workout.startTime && (
              <div className="flex items-center gap-2 text-ink-2 col-span-2 md:col-span-1">
                <span>{workout.startTime} {workout.endTime ? `➔ ${workout.endTime}` : ''}</span>
              </div>
            )}
          </div>

          {workout.notes && (
            <div className="mb-4 p-3 rounded-xl bg-surface border border-line text-xs text-white/70 break-words">
              "{workout.notes}"
            </div>
          )}

          {/* Content Body */}
          <div className="space-y-4">
            <WorkoutVitalsCard vitals={vitals} />
            {isCardio ? (
              <div className="space-y-4">
                <Card className="p-5 border-line bg-surface space-y-3">
                  <h3 className="font-display font-bold text-accent text-sm ">
                    Estadísticas de Cardio
                  </h3>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    {workout.cardioStats?.type && (
                      <div className="flex items-center gap-2 text-white/70">
                        <Activity size={14} className="text-accent" />
                        <span>Tipo: <strong className="text-white">{workout.cardioStats.type}</strong></span>
                      </div>
                    )}
                    {workout.cardioStats?.distance > 0 && (
                      <div className="flex items-center gap-2 text-white/70">
                        <Route size={14} className="text-accent" />
                        <span>Distancia: <strong className="text-white">{workout.cardioStats.distance} km</strong></span>
                      </div>
                    )}
                    {workout.cardioStats?.calories > 0 && (
                      <div className="flex items-center gap-2 text-white/70">
                        <Flame size={14} className="text-orange-400" />
                        <span>Calorías: <strong className="text-white">{workout.cardioStats.calories} kcal</strong></span>
                      </div>
                    )}
                    {workout.cardioStats?.heartRate > 0 && (
                      <div className="flex items-center gap-2 text-white/70">
                        <Heart size={14} className="text-red-400" />
                        <span>FC Media: <strong className="text-white">{workout.cardioStats.heartRate} ppm</strong></span>
                      </div>
                    )}
                    {workout.cardioStats?.steps > 0 && (
                      <div className="flex items-center gap-2 text-white/70">
                        <Footprints size={14} className="text-accent" />
                        <span>Pasos: <strong className="text-white">{workout.cardioStats.steps}</strong></span>
                      </div>
                    )}
                  </div>
                </Card>
              </div>
            ) : (
              <div className="space-y-4">
                {workout.exercises?.map((ex, exIdx) => {
                  const firstSetTime = ex.sets?.find(s => s.timestamp)?.timestamp;
                  const lastSetTime = getSetCompletionTimestamp(ex.sets?.[ex.sets.length - 1]);

                  let restToNextExStr = null;
                  if (exIdx < workout.exercises.length - 1) {
                    const nextExFirstTime = workout.exercises[exIdx + 1].sets?.find(s => s.timestamp)?.timestamp;
                    if (lastSetTime && nextExFirstTime) {
                      const [h1, m1, s1] = lastSetTime.split(':').map(Number);
                      const [h2, m2, s2] = nextExFirstTime.split(':').map(Number);
                      const sec1 = h1 * 3600 + m1 * 60 + (s1 || 0);
                      const sec2 = h2 * 3600 + m2 * 60 + (s2 || 0);
                      let diffSec = sec2 - sec1;
                      if (diffSec > 0) {
                        const mins = Math.floor(diffSec / 60);
                        const secs = diffSec % 60;
                        restToNextExStr = mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
                      }
                    }
                  }

                  return (
                    <div key={exIdx} className="p-4 rounded-2xl bg-surface border border-line space-y-3">
                      <div className="space-y-2">
                        <p className="font-semibold text-sm text-white break-words">
                          {toSentenceCase(ex.name)}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {firstSetTime && (
                            <span className="num text-xs font-medium text-ink-2 bg-surface-2 px-2 py-0.5 rounded-md flex items-center gap-1 whitespace-nowrap">
                              <Clock size={10} /> Inicio {firstSetTime}
                            </span>
                          )}
                          {lastSetTime && lastSetTime !== firstSetTime && (
                            <span className="num text-xs font-medium text-accent/80 bg-accent/10 px-2 py-0.5 rounded-md flex items-center gap-1 whitespace-nowrap">
                              <Clock size={10} /> Fin {lastSetTime}
                            </span>
                          )}
                          {exerciseHr.get(exIdx)?.name === String(ex.name || '').slice(0, 200) && (
                            <span className="num text-xs font-medium text-red-300 bg-red-500/10 px-2 py-0.5 rounded-md flex items-center gap-1 whitespace-nowrap" title="Pulso medio y máximo durante este ejercicio">
                              <Heart size={10} /> {exerciseHr.get(exIdx).avg} lpm · máx. {exerciseHr.get(exIdx).max}
                            </span>
                          )}
                          {ex.muscle && <Badge variant="primary" className="text-xs">{toSentenceCase(ex.muscle)}</Badge>}
                          {ex.type && <Badge variant="muted" className="text-xs">{ex.type}</Badge>}
                        </div>
                      </div>

                      <div className="space-y-1.5 border-t border-line pt-2">
                        {ex.sets && ex.sets.map((set, setIdx) => {
                          const norm = normalizeSet(set);
                          const isDropset = norm.setKind === 'dropset' || (Array.isArray(norm.drops) && norm.drops.length > 0);
                          const setTypeLabel = norm.setType === 'W' ? 'Calentamiento' : norm.setType === 'F' ? 'Fallo' : (isDropset ? 'Dropset' : 'Efectiva');
                          const setTypeColor = norm.setType === 'W' ? 'text-ink-2' : norm.setType === 'F' ? 'text-red-400' : (isDropset ? 'text-amber-400' : 'text-accent');

                          let setRestStr = null;
                          if (setIdx > 0) {
                            const prevSetTimestamp = getSetCompletionTimestamp(ex.sets[setIdx - 1]);
                            if (norm.timestamp && prevSetTimestamp) {
                              const [h1, m1, s1] = prevSetTimestamp.split(':').map(Number);
                              const [h2, m2, s2] = norm.timestamp.split(':').map(Number);
                              const sec1 = h1 * 3600 + m1 * 60 + (s1 || 0);
                              const sec2 = h2 * 3600 + m2 * 60 + (s2 || 0);
                              let diffSec = sec2 - sec1;
                              if (diffSec > 0) {
                                const mins = Math.floor(diffSec / 60);
                                const secs = diffSec % 60;
                                setRestStr = mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
                              }
                            }
                          }

                          return (
                            <div key={setIdx} className="flex flex-col gap-1">
                              {setRestStr && (
                                <div className="text-xs font-semibold text-accent/60 text-center py-0.5 bg-accent/[0.03] rounded-md border border-accent/10 w-fit mx-auto px-2 flex items-center gap-1">
                                  <Clock size={10} /> Descanso: {setRestStr}
                                </div>
                              )}
                              {/* En el móvil la serie ocupa dos líneas: qué serie y cuándo, y debajo peso × reps */}
                              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs py-1.5 px-2.5 rounded-lg bg-surface">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className={`font-semibold text-xs whitespace-nowrap ${setTypeColor}`}>
                                    Serie {setIdx + 1} · {setTypeLabel}
                                  </span>
                                  {norm.timestamp && (
                                    <span className="num text-xs font-medium text-ink-3 whitespace-nowrap" title="Hora global de finalización de la serie">
                                      {norm.timestamp}
                                    </span>
                                  )}
                                </div>
                                <div className="num flex items-center gap-2 ml-auto whitespace-nowrap">
                                  <span className="font-bold text-white">{norm.weight || 0} kg</span>
                                  <span className="text-ink-2">×</span>
                                  <span className="font-bold text-white">{norm.reps || 0} reps</span>
                                  {(norm.rpe !== undefined && norm.rpe !== null && norm.rpe !== '') && (
                                    <span className="text-xs font-semibold text-accent bg-accent/10 px-2 py-0.5 rounded-md">
                                      {(norm.effortScale || workout.effortScale || 'RPE')} {norm.rpe}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {/* Renderizado de Drops (sin timestamps independientes por drop) */}
                              {isDropset && norm.drops && norm.drops.length > 0 && (
                                <div className="ml-4 pl-2 border-l-2 border-amber-500/30 space-y-1 mt-1">
                                  {norm.drops.map((drop, dropIdx) => (
                                    <div key={drop.id || dropIdx} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs py-1 px-2.5 rounded-lg bg-amber-500/[0.02]">
                                      <div className="flex items-center gap-2">
                                        <span className="font-semibold text-xs text-amber-500/90">
                                          ↳ D{dropIdx + 1}
                                        </span>
                                      </div>
                                      <div className="num flex items-center gap-2 ml-auto whitespace-nowrap">
                                        <span className="font-bold text-white/80">{drop.weight || 0} kg</span>
                                        <span className="text-ink-2">×</span>
                                        <span className="font-bold text-white/80">{drop.reps || 0} reps</span>
                                        {(drop.rpe !== undefined && drop.rpe !== null && drop.rpe !== '') && (
                                          <span className="text-xs font-semibold text-amber-500/70 bg-amber-500/10 px-2 py-0.5 rounded-md">
                                            {(norm.effortScale || workout.effortScale || 'RPE')} {drop.rpe}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      {restToNextExStr && (
                        <div className="text-xs font-semibold text-amber-400/90 text-center py-1 px-2 bg-amber-500/10 rounded-xl border border-amber-500/20 my-2 flex items-center justify-center gap-1.5">
                          <Clock size={12} /> Transición al siguiente ejercicio: {restToNextExStr}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default WorkoutDetailModal;
