import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Calendar, Clock, Dumbbell, Activity, Edit3, Trash2, Route, Flame, Heart, Footprints } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Card } from '../ui/Card';
import { getExerciseVolume, getSetVolume, getSetCompletionTimestamp, normalizeSet } from "../../utils/setMetrics";

const WorkoutDetailModal = ({ isOpen, workout, onClose, onEdit, onDelete }) => {
  if (!isOpen || !workout) return null;

  const isCardio = workout.sessionType === 'cardio';

  const dateObj = workout.createdAt ? (workout.createdAt instanceof Date ? workout.createdAt : workout.createdAt.toDate?.() || new Date()) : new Date();
  const formattedDate = dateObj.toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).toUpperCase();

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
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="relative w-full max-w-2xl bg-black border border-white/10 rounded-[2.5rem] p-6 md:p-8 shadow-[0_20px_60px_rgba(0,0,0,0.8)] max-h-[90vh] flex flex-col overflow-hidden text-left"
        >
          {/* Header */}
          <div className="flex items-center justify-between pb-4 border-b border-white/10 shrink-0">
            <div>
              <div className="flex items-center gap-2">
                <Badge variant="primary" className="text-[0.6rem]">
                  {isCardio ? 'CARDIO' : 'FUERZA'}
                </Badge>
                <span className="text-[0.65rem] font-bold text-white/40 uppercase tracking-widest">
                  {formattedDate}
                </span>
              </div>
              <h2 className="text-2xl md:text-3xl font-display font-black uppercase tracking-tight text-white mt-1">
                {workout.name || (isCardio ? 'Sesión Cardio' : 'Entrenamiento')}
              </h2>
            </div>

            <div className="flex items-center gap-2">
              {onEdit && (
                <button
                  onClick={() => {
                    onClose();
                    onEdit(workout);
                  }}
                  className="p-2.5 rounded-full bg-white/5 hover:bg-white/10 text-white/60 hover:text-white transition-colors cursor-pointer"
                  title="Editar entrenamiento"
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
                  className="p-2.5 rounded-full bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-colors cursor-pointer"
                  title="Eliminar entrenamiento"
                >
                  <Trash2 size={18} />
                </button>
              )}
              <button
                onClick={onClose}
                className="p-2.5 rounded-full bg-white/5 hover:bg-white/10 text-white/40 hover:text-white transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 my-4 py-3 px-4 rounded-2xl bg-white/[0.02] border border-white/5 shrink-0 text-xs font-bold uppercase tracking-wider">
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
              <div className="flex items-center gap-2 text-white/50 col-span-2 md:col-span-1">
                <span>{workout.startTime} {workout.endTime ? `➔ ${workout.endTime}` : ''}</span>
              </div>
            )}
          </div>

          {workout.notes && (
            <div className="mb-4 p-3 rounded-xl bg-white/[0.02] border border-white/5 text-xs text-white/70 italic shrink-0">
              "{workout.notes}"
            </div>
          )}

          {/* Content Body */}
          <div className="flex-1 overflow-y-auto pr-1 space-y-4 custom-scrollbar">
            {isCardio ? (
              <div className="space-y-4">
                <Card className="p-5 border-white/5 bg-white/[0.01] space-y-3">
                  <h3 className="font-display font-bold uppercase text-accent text-sm tracking-wider">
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
                    <div key={exIdx} className="p-4 rounded-2xl bg-white/[0.02] border border-white/5 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="font-black text-sm uppercase text-white tracking-wide">
                            {ex.name}
                          </span>
                          {firstSetTime && (
                            <span className="text-[0.6rem] font-medium text-white/40 bg-white/5 px-2 py-0.5 rounded-md flex items-center gap-1">
                              <Clock size={10} /> Inicio: {firstSetTime}
                            </span>
                          )}
                          {lastSetTime && lastSetTime !== firstSetTime && (
                            <span className="text-[0.6rem] font-medium text-accent/80 bg-accent/10 px-2 py-0.5 rounded-md flex items-center gap-1">
                              <Clock size={10} /> Fin: {lastSetTime}
                            </span>
                          )}
                        </div>
                        <div className="flex gap-1.5">
                          {ex.muscle && <Badge variant="primary" className="text-[0.5rem]">{ex.muscle}</Badge>}
                          {ex.type && <Badge variant="muted" className="text-[0.5rem]">{ex.type}</Badge>}
                        </div>
                      </div>

                      <div className="space-y-1.5 border-t border-white/5 pt-2">
                        {ex.sets && ex.sets.map((set, setIdx) => {
                          const norm = normalizeSet(set);
                          const isDropset = norm.setKind === 'dropset' || (Array.isArray(norm.drops) && norm.drops.length > 0);
                          const setTypeLabel = norm.setType === 'W' ? 'Calentamiento' : norm.setType === 'F' ? 'Fallo' : (isDropset ? 'Dropset' : 'Efectiva');
                          const setTypeColor = norm.setType === 'W' ? 'text-white/30' : norm.setType === 'F' ? 'text-red-400' : (isDropset ? 'text-amber-400' : 'text-accent');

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
                                <div className="text-[0.55rem] font-black text-accent/60 uppercase tracking-widest text-center py-0.5 bg-accent/[0.03] rounded-md border border-accent/10 w-fit mx-auto px-2 flex items-center gap-1">
                                  <Clock size={10} /> Descanso: {setRestStr}
                                </div>
                              )}
                              <div className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-lg bg-white/[0.02]">
                                <div className="flex items-center gap-2">
                                  <span className={`font-black text-[0.65rem] ${setTypeColor}`}>
                                    Serie {setIdx + 1} ({setTypeLabel})
                                  </span>
                                  {norm.timestamp && (
                                    <span className="text-[0.6rem] font-medium text-white/30" title="Hora global de finalización de la serie">
                                      {norm.timestamp}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-4">
                                  <span className="font-bold text-white">{norm.weight || 0} kg</span>
                                  <span className="text-white/40">×</span>
                                  <span className="font-bold text-white">{norm.reps || 0} reps</span>
                                  {(norm.rpe !== undefined && norm.rpe !== null && norm.rpe !== '') && (
                                    <span className="text-[0.6rem] font-black text-accent bg-accent/10 px-2 py-0.5 rounded-md">
                                      {(norm.effortScale || workout.effortScale || 'RPE')} {norm.rpe}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {/* Renderizado de Drops (sin timestamps independientes por drop) */}
                              {isDropset && norm.drops && norm.drops.length > 0 && (
                                <div className="ml-4 pl-2 border-l-2 border-amber-500/30 space-y-1 mt-1">
                                  {norm.drops.map((drop, dropIdx) => (
                                    <div key={drop.id || dropIdx} className="flex items-center justify-between text-xs py-1 px-2.5 rounded-lg bg-amber-500/[0.02]">
                                      <div className="flex items-center gap-2">
                                        <span className="font-black text-[0.6rem] text-amber-500/90">
                                          ↳ D{dropIdx + 1}
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-4">
                                        <span className="font-bold text-white/80">{drop.weight || 0} kg</span>
                                        <span className="text-white/30">×</span>
                                        <span className="font-bold text-white/80">{drop.reps || 0} reps</span>
                                        {(drop.rpe !== undefined && drop.rpe !== null && drop.rpe !== '') && (
                                          <span className="text-[0.55rem] font-black text-amber-500/70 bg-amber-500/10 px-2 py-0.5 rounded-md">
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
                        <div className="text-[0.6rem] font-black text-amber-400/90 uppercase tracking-widest text-center py-1 bg-amber-500/10 rounded-xl border border-amber-500/20 my-2 flex items-center justify-center gap-1.5">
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
