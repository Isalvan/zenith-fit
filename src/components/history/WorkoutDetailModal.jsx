import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Calendar, Clock, Dumbbell, Activity, Edit3, Trash2, Route, Flame, Heart, Footprints } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Card } from '../ui/Card';
import { getExerciseVolume, getSetVolume, getSetCompletionTimestamp } from "../../utils/setMetrics";

const WorkoutDetailModal = ({ isOpen, workout, onClose, onEdit, onDelete }) => {
  if (!isOpen || !workout) return null;

  const isCardio = workout.sessionType === 'cardio';
  const formattedDate = workout.createdAt
    ? (workout.createdAt instanceof Date ? workout.createdAt : workout.createdAt.toDate?.() || new Date())
        .toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
        .toUpperCase()
    : 'FECHA DESCONOCIDA';

  const totalVolume = isCardio ? 0 : workout.exercises?.reduce((acc, ex) => 
    acc + getExerciseVolume(ex), 0);

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 sm:p-6 overflow-y-auto bg-black/80 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          className="relative w-full max-w-2xl bg-[#0F0F12] border border-white/10 rounded-[2rem] p-6 md:p-8 shadow-[0_25px_70px_rgba(0,0,0,0.9)] max-h-[90vh] flex flex-col overflow-hidden text-left"
        >
          {/* Header */}
          <div className="flex items-start justify-between pb-6 border-b border-white/10 gap-4">
            <div className="space-y-2 min-w-0">
              <div className="flex items-center gap-2">
                <Calendar size={14} className="text-accent" />
                <span className="text-[0.6rem] font-black text-white/40 uppercase tracking-[0.2em]">
                  {formattedDate}
                </span>
                <Badge variant={isCardio ? 'warning' : 'primary'} className="text-[0.55rem] font-black uppercase">
                  {isCardio ? 'Cardio' : 'Fuerza'}
                </Badge>
              </div>
              <h2 className="text-2xl md:text-3xl font-display font-black uppercase tracking-tight text-white leading-tight truncate">
                {workout.name}
              </h2>
            </div>
            <button
              onClick={onClose}
              className="p-2.5 rounded-full bg-white/5 hover:bg-white/10 text-white/40 hover:text-white transition-colors shrink-0 cursor-pointer"
              aria-label="Cerrar"
            >
              <X size={20} />
            </button>
          </div>

          {/* Body Content */}
          <div className="flex-1 overflow-y-auto py-6 space-y-6 pr-1 custom-scrollbar">
            {/* Quick summary cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {isCardio ? (
                <>
                  <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/5">
                    <span className="text-[0.55rem] font-black text-white/30 uppercase tracking-widest block mb-1">Duración</span>
                    <span className="text-xl font-black text-white italic">{workout.cardioStats?.duration || 0} min</span>
                  </div>
                  {workout.cardioStats?.distance && (
                    <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/5">
                      <span className="text-[0.55rem] font-black text-white/30 uppercase tracking-widest block mb-1">Distancia</span>
                      <span className="text-xl font-black text-accent italic">{workout.cardioStats.distance} KM</span>
                    </div>
                  )}
                  {workout.cardioStats?.calories && (
                    <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/5">
                      <span className="text-[0.55rem] font-black text-white/30 uppercase tracking-widest block mb-1">Calorías</span>
                      <span className="text-xl font-black text-accent italic">{workout.cardioStats.calories} KCAL</span>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/5">
                    <span className="text-[0.55rem] font-black text-white/30 uppercase tracking-widest block mb-1">Ejercicios</span>
                    <span className="text-xl font-black text-white italic">{workout.exercises?.length || 0}</span>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/5">
                    <span className="text-[0.55rem] font-black text-white/30 uppercase tracking-widest block mb-1">Carga Total</span>
                    <span className="text-xl font-black text-accent italic">{(totalVolume / 1000).toFixed(1)} TON</span>
                  </div>
                  {workout.startTime && workout.endTime && (
                    <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/5">
                      <span className="text-[0.55rem] font-black text-white/30 uppercase tracking-widest block mb-1">Horario</span>
                      <span className="text-sm font-black text-white/70 italic">{workout.startTime} - {workout.endTime}</span>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Cardio Stats breakdown */}
            {isCardio && workout.cardioStats && (
              <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/5 space-y-3">
                <h3 className="text-xs font-black text-white/40 uppercase tracking-widest">Métricas de Cardio</h3>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  {workout.cardioStats.type && <div><span className="text-white/30">Tipo:</span> <span className="font-bold text-white">{workout.cardioStats.type}</span></div>}
                  {workout.cardioStats.heartRate && <div><span className="text-white/30">Pulsaciones:</span> <span className="font-bold text-white">{workout.cardioStats.heartRate} ppm</span></div>}
                  {workout.cardioStats.steps && <div><span className="text-white/30">Pasos:</span> <span className="font-bold text-white">{workout.cardioStats.steps}</span></div>}
                </div>
              </div>
            )}

            {/* Exercise List Breakdown for Strength Workouts */}
            {!isCardio && workout.exercises && workout.exercises.length > 0 && (
              <div className="space-y-4">
                <h3 className="text-xs font-black text-white/40 uppercase tracking-widest">Desglose de Ejercicios y Descansos</h3>
                <div className="space-y-4">
                  {workout.exercises.map((ex, exIdx) => {
                    // Hora de finalización del ejercicio (último timestamp válido)
                    let lastSetTime = null;
                    if (ex.sets && ex.sets.length > 0) {
                      const lastSet = ex.sets[ex.sets.length - 1];
                      lastSetTime = getSetCompletionTimestamp(lastSet);
                    }

                    // Tiempo hasta el comienzo del siguiente ejercicio
                    let restToNextExStr = null;
                    if (lastSetTime && exIdx < workout.exercises.length - 1) {
                      const nextExSetsWithTime = (workout.exercises[exIdx + 1].sets || []).filter(s => s.timestamp);
                      if (nextExSetsWithTime.length > 0) {
                        const firstNextTime = nextExSetsWithTime[0].timestamp;
                        const [h1, m1, s1] = lastSetTime.split(':').map(Number);
                        const [h2, m2, s2] = firstNextTime.split(':').map(Number);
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
                      <div key={exIdx} className="space-y-2">
                        <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/5 space-y-3">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="font-black text-sm uppercase tracking-tight text-white">{ex.name}</span>
                              {lastSetTime && (
                                <span className="text-[0.6rem] font-bold text-accent/80 bg-accent/10 px-2 py-0.5 rounded-md flex items-center gap-1">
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
                              const setTypeLabel = set.setType === 'W' ? 'Calentamiento' : set.setType === 'F' ? 'Fallo' : 'Efectiva';
                              const setTypeColor = set.setType === 'W' ? 'text-white/30' : set.setType === 'F' ? 'text-red-400' : 'text-accent';

                              // Calcular descanso respecto a la serie anterior
                              let setRestStr = null;
                              if (setIdx > 0) {
                                const prevSetTimestamp = getSetCompletionTimestamp(ex.sets[setIdx - 1]);
                                if (set.timestamp && prevSetTimestamp) {
                                  const [h1, m1, s1] = prevSetTimestamp.split(':').map(Number);
                                  const [h2, m2, s2] = set.timestamp.split(':').map(Number);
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
                                      {set.timestamp && (
                                        <span className="text-[0.6rem] font-medium text-white/30">
                                          {set.timestamp}
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-4">
                                      <span className="font-bold text-white">{set.weight || 0} kg</span>
                                      <span className="text-white/40">×</span>
                                      <span className="font-bold text-white">{set.reps || 0} reps</span>
                                      {(set.rpe !== undefined && set.rpe !== null && set.rpe !== '') && (
                                        <span className="text-[0.6rem] font-black text-accent bg-accent/10 px-2 py-0.5 rounded-md">
                                          {(set.effortScale || workout.effortScale || 'RPE')} {set.rpe}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  
                                  {/* Renderizado de Drops */}
                                  {Array.isArray(set.drops) && set.drops.length > 0 && (
                                    <div className="ml-4 pl-2 border-l border-amber-500/20 space-y-1 mt-1">
                                      {set.drops.map((drop, dropIdx) => (
                                        <div key={drop.id} className="flex items-center justify-between text-xs py-1 px-2.5 rounded-lg bg-amber-500/[0.02]">
                                          <div className="flex items-center gap-2">
                                            <span className="font-black text-[0.6rem] text-amber-500/80">
                                              ↳ D{dropIdx + 1}
                                            </span>
                                            {drop.timestamp && (
                                              <span className="text-[0.55rem] font-medium text-white/20">
                                                {drop.timestamp}
                                              </span>
                                            )}
                                          </div>
                                          <div className="flex items-center gap-4">
                                            <span className="font-bold text-white/80">{drop.weight || 0} kg</span>
                                            <span className="text-white/30">×</span>
                                            <span className="font-bold text-white/80">{drop.reps || 0} reps</span>
                                            {(drop.rpe !== undefined && drop.rpe !== null && drop.rpe !== '') && (
                                              <span className="text-[0.55rem] font-black text-amber-500/70 bg-amber-500/10 px-2 py-0.5 rounded-md">
                                                {(set.effortScale || workout.effortScale || 'RPE')} {drop.rpe}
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
              </div>
            )}

            {/* Notes */}
            {workout.notes && (
              <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/5 space-y-1">
                <span className="text-[0.55rem] font-black text-white/30 uppercase tracking-widest block">Notas</span>
                <p className="text-xs text-white/80 whitespace-pre-wrap">{workout.notes}</p>
              </div>
            )}
          </div>

          {/* Footer Action Buttons */}
          <div className="pt-4 border-t border-white/10 grid grid-cols-2 gap-3 shrink-0">
            <button
              onClick={() => { onClose(); onEdit(workout); }}
              className="py-3.5 px-4 bg-accent text-black rounded-xl font-black text-xs uppercase tracking-widest hover:bg-accent/90 transition-colors flex items-center justify-center gap-2 active:scale-95 shadow-[0_10px_25px_rgba(var(--accent-rgb),0.3)] cursor-pointer"
            >
              <Edit3 size={16} /> EDITAR ENTRENAMIENTO
            </button>
            <button
              onClick={() => { onClose(); onDelete(workout.id); }}
              className="py-3.5 px-4 bg-red-500/10 text-red-500 hover:bg-red-500/20 rounded-xl font-black text-xs uppercase tracking-widest transition-colors flex items-center justify-center gap-2 active:scale-95 cursor-pointer"
            >
              <Trash2 size={16} /> ELIMINAR
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default WorkoutDetailModal;
