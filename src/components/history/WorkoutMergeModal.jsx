import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ArrowRight, ArrowLeft, GitMerge, Check, Trash2, Calendar, Clock, FileText, Dumbbell, Activity, Plus } from 'lucide-react';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { useToast } from '../ui/Toast';

const WorkoutMergeModal = ({ isOpen, workoutA, workoutB, onClose, onMergeComplete }) => {
  const toast = useToast();
  const [isSaving, setIsSaving] = useState(false);

  // Configuration for merged metadata
  const [dateChoice, setDateChoice] = useState('A'); // 'A', 'B', 'custom'
  const [customDate, setCustomDate] = useState('');
  const [timeChoice, setTimeChoice] = useState('combined'); // 'A', 'B', 'combined'
  const [notesChoice, setNotesChoice] = useState('both'); // 'A', 'B', 'both', 'none'
  const [customNotes, setCustomNotes] = useState('');
  const [deleteOriginals, setDeleteOriginals] = useState(false);

  // Consolidated exercises state
  const [mergedExercises, setMergedExercises] = useState([]);

  useEffect(() => {
    if (workoutA || workoutB) {
      // Initialize with exercises from Workout A + Workout B combined
      const initialExercises = [];
      
      const addEx = (exList) => {
        (exList || []).forEach((ex) => {
          const existing = initialExercises.find(e => e.name.toUpperCase() === ex.name.toUpperCase());
          if (existing) {
            // Append sets
            const newSets = (ex.sets || []).map(s => ({ ...s }));
            existing.sets = [...existing.sets, ...newSets];
          } else {
            initialExercises.push({
              id: Date.now() + Math.random(),
              name: ex.name,
              muscle: ex.muscle || 'OTROS',
              type: ex.type || 'FUERZA',
              sets: (ex.sets || []).map(s => ({ ...s }))
            });
          }
        });
      };

      if (workoutA?.exercises) addEx(workoutA.exercises);
      if (workoutB?.exercises) addEx(workoutB.exercises);

      setMergedExercises(initialExercises);

      // Default custom date
      const dateA = workoutA?.createdAt ? (workoutA.createdAt instanceof Date ? workoutA.createdAt : workoutA.createdAt.toDate?.() || new Date()) : new Date();
      setCustomDate(dateA.toISOString().split('T')[0]);
    }
  }, [workoutA, workoutB, isOpen]);

  if (!isOpen || !workoutA || !workoutB) return null;

  const formatDateStr = (w) => {
    if (!w?.createdAt) return 'Sin fecha';
    const date = w.createdAt instanceof Date ? w.createdAt : w.createdAt.toDate?.() || new Date();
    return date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  // Transfer an entire exercise from A or B into Merged
  const transferExercise = (ex, source) => {
    setMergedExercises((prev) => {
      const existingIdx = prev.findIndex(e => e.name.toUpperCase() === ex.name.toUpperCase());
      if (existingIdx >= 0) {
        const updated = [...prev];
        const newSets = (ex.sets || []).map(s => ({ ...s }));
        updated[existingIdx] = {
          ...updated[existingIdx],
          sets: [...updated[existingIdx].sets, ...newSets]
        };
        return updated;
      } else {
        return [...prev, {
          id: Date.now() + Math.random(),
          name: ex.name,
          muscle: ex.muscle || 'OTROS',
          type: ex.type || 'FUERZA',
          sets: (ex.sets || []).map(s => ({ ...s }))
        }];
      }
    });
    toast(`Añadido "${ex.name}" a la fusión`, 'info');
  };

  // Transfer a single set from A or B into Merged exercise
  const transferSet = (exName, setObj) => {
    setMergedExercises((prev) => {
      const existingIdx = prev.findIndex(e => e.name.toUpperCase() === exName.toUpperCase());
      if (existingIdx >= 0) {
        const updated = [...prev];
        updated[existingIdx] = {
          ...updated[existingIdx],
          sets: [...updated[existingIdx].sets, { ...setObj }]
        };
        return updated;
      } else {
        return [...prev, {
          id: Date.now() + Math.random(),
          name: exName,
          muscle: 'OTROS',
          type: 'FUERZA',
          sets: [{ ...setObj }]
        }];
      }
    });
  };

  const removeMergedSet = (exIdx, setIdx) => {
    setMergedExercises((prev) => {
      const updated = [...prev];
      const targetEx = { ...updated[exIdx] };
      targetEx.sets = targetEx.sets.filter((_, i) => i !== setIdx);
      if (targetEx.sets.length === 0) {
        return updated.filter((_, i) => i !== exIdx);
      }
      updated[exIdx] = targetEx;
      return updated;
    });
  };

  const removeMergedExercise = (exIdx) => {
    setMergedExercises((prev) => prev.filter((_, i) => i !== exIdx));
  };

  const handleSaveMerge = async () => {
    if (mergedExercises.length === 0 && workoutA.sessionType !== 'cardio' && workoutB.sessionType !== 'cardio') {
      return toast("La sesión fusionada debe tener al menos un ejercicio", 'warning');
    }

    setIsSaving(true);

    // Compute Date
    let finalDate;
    if (dateChoice === 'A') {
      finalDate = workoutA.createdAt instanceof Date ? workoutA.createdAt : workoutA.createdAt.toDate?.() || new Date();
    } else if (dateChoice === 'B') {
      finalDate = workoutB.createdAt instanceof Date ? workoutB.createdAt : workoutB.createdAt.toDate?.() || new Date();
    } else {
      finalDate = new Date(customDate);
    }

    // Compute Start/End Time
    let startTime = workoutA.startTime || null;
    let endTime = workoutB.endTime || workoutA.endTime || null;
    if (timeChoice === 'A') {
      startTime = workoutA.startTime;
      endTime = workoutA.endTime;
    } else if (timeChoice === 'B') {
      startTime = workoutB.startTime;
      endTime = workoutB.endTime;
    }

    // Compute Notes
    let notes = '';
    if (notesChoice === 'A') notes = workoutA.notes || '';
    else if (notesChoice === 'B') notes = workoutB.notes || '';
    else if (notesChoice === 'both') {
      const parts = [workoutA.notes, workoutB.notes].filter(Boolean);
      notes = parts.join(' | ');
    } else if (notesChoice === 'custom') {
      notes = customNotes;
    }

    const mergedData = {
      name: `${workoutA.name} + ${workoutB.name}`,
      sessionType: workoutA.sessionType === 'cardio' && workoutB.sessionType === 'cardio' ? 'cardio' : 'strength',
      startTime,
      endTime,
      notes: notes || null,
      createdAt: finalDate,
      exercises: mergedExercises.map(ex => ({
        name: ex.name,
        muscle: ex.muscle,
        type: ex.type,
        sets: ex.sets.map(s => ({
          weight: Number(s.weight) || 0,
          reps: Number(s.reps) || 0,
          rpe: Number(s.rpe) || 0,
          setType: s.setType || 'R'
        }))
      })),
      ...(workoutA.sessionType === 'cardio' || workoutB.sessionType === 'cardio' ? {
        cardioStats: {
          duration: (workoutA.cardioStats?.duration || 0) + (workoutB.cardioStats?.duration || 0),
          distance: (workoutA.cardioStats?.distance || 0) + (workoutB.cardioStats?.distance || 0),
          calories: (workoutA.cardioStats?.calories || 0) + (workoutB.cardioStats?.calories || 0),
        }
      } : {})
    };

    try {
      await onMergeComplete(mergedData, {
        deleteIds: deleteOriginals ? [workoutA.id, workoutB.id] : []
      });
      onClose();
    } catch (err) {
      console.error("Error al guardar fusión:", err);
      toast("No se pudo guardar la sesión fusionada.", 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[250] flex items-center justify-center p-2 sm:p-4 overflow-y-auto bg-black/90 backdrop-blur-xl">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          className="relative w-full max-w-6xl bg-[#09090B] border border-accent/30 rounded-[2rem] p-4 md:p-8 shadow-[0_30px_90px_rgba(0,0,0,0.95)] max-h-[94vh] flex flex-col overflow-hidden text-left"
        >
          {/* Header */}
          <div className="flex items-center justify-between pb-4 border-b border-white/10 shrink-0">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-accent/10 rounded-2xl text-accent border border-accent/20">
                <GitMerge size={22} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-xl md:text-2xl font-display font-black uppercase tracking-tight text-white">
                    FUSIÓN DE SESIONES
                  </h2>
                  <Badge variant="primary" className="text-[0.55rem] font-black uppercase bg-accent/20 text-accent">
                    ESTILO VS CODE
                  </Badge>
                </div>
                <p className="text-[0.65rem] font-bold text-white/40 uppercase tracking-widest">
                  Compara y combina series entre entrenamientos
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-2.5 rounded-full bg-white/5 hover:bg-white/10 text-white/40 hover:text-white transition-colors cursor-pointer"
            >
              <X size={20} />
            </button>
          </div>

          {/* Body Diff Container */}
          <div className="flex-1 overflow-y-auto py-4 space-y-6 custom-scrollbar">
            {/* Split View Columns */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Column A */}
              <div className="p-4 rounded-3xl bg-white/[0.02] border border-white/5 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-white/10">
                  <div>
                    <span className="text-[0.55rem] font-black text-white/30 uppercase tracking-widest block">Origen A (Izquierda)</span>
                    <h3 className="text-lg font-black text-white uppercase">{workoutA.name}</h3>
                    <span className="text-xs text-accent font-bold">{formatDateStr(workoutA)}</span>
                  </div>
                  <Button
                    variant="secondary"
                    onClick={() => (workoutA.exercises || []).forEach(ex => transferExercise(ex, 'A'))}
                    icon={ArrowRight}
                    className="text-[0.6rem] py-2 px-3 border-accent/30 text-accent hover:bg-accent/10"
                  >
                    TOTO A RESULTADO
                  </Button>
                </div>

                <div className="space-y-3">
                  {(workoutA.exercises || []).map((ex, exIdx) => (
                    <div key={exIdx} className="p-3 rounded-2xl bg-white/[0.02] border border-white/5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-xs uppercase text-white">{ex.name}</span>
                        <button
                          onClick={() => transferExercise(ex, 'A')}
                          className="px-2.5 py-1 bg-accent/10 text-accent hover:bg-accent hover:text-black rounded-lg text-[0.6rem] font-black uppercase transition-all flex items-center gap-1 cursor-pointer"
                          title="Añadir este ejercicio completo"
                        >
                          <Plus size={12} /> Ejercicio
                        </button>
                      </div>
                      <div className="space-y-1">
                        {(ex.sets || []).map((s, sIdx) => (
                          <div key={sIdx} className="flex items-center justify-between text-[0.7rem] p-1.5 rounded-lg bg-white/[0.02] text-white/70">
                            <span>S{sIdx+1}: {s.weight || 0}kg × {s.reps || 0} reps {s.rpe ? `(RPE ${s.rpe})` : ''}</span>
                            <button
                              onClick={() => transferSet(ex.name, s)}
                              className="p-1 text-accent hover:bg-accent/20 rounded cursor-pointer"
                              title="Copiar esta serie"
                            >
                              <ArrowRight size={14} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Column B */}
              <div className="p-4 rounded-3xl bg-white/[0.02] border border-white/5 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-white/10">
                  <div>
                    <span className="text-[0.55rem] font-black text-white/30 uppercase tracking-widest block">Origen B (Derecha)</span>
                    <h3 className="text-lg font-black text-white uppercase">{workoutB.name}</h3>
                    <span className="text-xs text-accent font-bold">{formatDateStr(workoutB)}</span>
                  </div>
                  <Button
                    variant="secondary"
                    onClick={() => (workoutB.exercises || []).forEach(ex => transferExercise(ex, 'B'))}
                    icon={ArrowLeft}
                    className="text-[0.6rem] py-2 px-3 border-accent/30 text-accent hover:bg-accent/10"
                  >
                    TODO B A RESULTADO
                  </Button>
                </div>

                <div className="space-y-3">
                  {(workoutB.exercises || []).map((ex, exIdx) => (
                    <div key={exIdx} className="p-3 rounded-2xl bg-white/[0.02] border border-white/5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-xs uppercase text-white">{ex.name}</span>
                        <button
                          onClick={() => transferExercise(ex, 'B')}
                          className="px-2.5 py-1 bg-accent/10 text-accent hover:bg-accent hover:text-black rounded-lg text-[0.6rem] font-black uppercase transition-all flex items-center gap-1 cursor-pointer"
                          title="Añadir este ejercicio completo"
                        >
                          <Plus size={12} /> Ejercicio
                        </button>
                      </div>
                      <div className="space-y-1">
                        {(ex.sets || []).map((s, sIdx) => (
                          <div key={sIdx} className="flex items-center justify-between text-[0.7rem] p-1.5 rounded-lg bg-white/[0.02] text-white/70">
                            <span>S{sIdx+1}: {s.weight || 0}kg × {s.reps || 0} reps {s.rpe ? `(RPE ${s.rpe})` : ''}</span>
                            <button
                              onClick={() => transferSet(ex.name, s)}
                              className="p-1 text-accent hover:bg-accent/20 rounded cursor-pointer"
                              title="Copiar esta serie"
                            >
                              <ArrowLeft size={14} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Middle / Resulting Merged Preview */}
            <div className="p-5 rounded-3xl bg-accent/[0.03] border border-accent/20 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-accent/20">
                <div>
                  <Badge variant="primary" className="text-[0.55rem] font-black uppercase mb-1">RESULTADO DE FUSIÓN</Badge>
                  <h3 className="text-xl font-display font-black uppercase text-white">
                    {mergedExercises.length} Ejercicio(s) • {mergedExercises.reduce((a, c) => a + (c.sets?.length || 0), 0)} Series en total
                  </h3>
                </div>
                <Button
                  variant="ghost"
                  onClick={() => setMergedExercises([])}
                  className="text-xs text-red-400 hover:bg-red-500/10 self-start sm:self-auto"
                >
                  Vaciar Resultado
                </Button>
              </div>

              {/* Merged Exercises List */}
              <div className="space-y-3">
                {mergedExercises.map((ex, exIdx) => (
                  <div key={exIdx} className="p-3.5 rounded-2xl bg-black/60 border border-white/10 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-black text-sm uppercase text-accent">{ex.name}</span>
                        <Badge variant="muted" className="text-[0.5rem]">{ex.muscle}</Badge>
                      </div>
                      <button
                        onClick={() => removeMergedExercise(exIdx)}
                        className="text-red-400/60 hover:text-red-400 p-1 cursor-pointer"
                        title="Eliminar este ejercicio del resultado"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                      {ex.sets.map((s, setIdx) => (
                        <div key={setIdx} className="flex items-center justify-between p-2 rounded-xl bg-white/5 border border-white/5 text-xs">
                          <span className="font-bold text-white/90">
                            #{setIdx + 1}: {s.weight || 0}kg × {s.reps || 0}
                            {s.rpe ? <span className="text-accent text-[0.65rem] ml-1">@ RPE {s.rpe}</span> : ''}
                          </span>
                          <button
                            onClick={() => removeMergedSet(exIdx, setIdx)}
                            className="text-white/20 hover:text-red-400 p-1 cursor-pointer"
                          >
                            <X size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}

                {mergedExercises.length === 0 && (
                  <div className="py-8 text-center border border-dashed border-white/10 rounded-2xl text-white/30 text-xs font-bold uppercase tracking-widest">
                    Utiliza los botones de las columnas para añadir series a la fusión
                  </div>
                )}
              </div>

              {/* Metadata Resolution Picker */}
              <div className="pt-4 border-t border-white/10 grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Date Picker */}
                <div className="space-y-2">
                  <label className="text-[0.6rem] font-black uppercase text-white/40 tracking-widest flex items-center gap-1.5">
                    <Calendar size={12} className="text-accent" /> Fecha Resultante
                  </label>
                  <div className="flex gap-1.5 flex-wrap">
                    <button
                      onClick={() => setDateChoice('A')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase transition-all cursor-pointer ${dateChoice === 'A' ? 'bg-accent text-black' : 'bg-white/5 text-white/40'}`}
                    >
                      Fecha A
                    </button>
                    <button
                      onClick={() => setDateChoice('B')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase transition-all cursor-pointer ${dateChoice === 'B' ? 'bg-accent text-black' : 'bg-white/5 text-white/40'}`}
                    >
                      Fecha B
                    </button>
                    <button
                      onClick={() => setDateChoice('custom')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase transition-all cursor-pointer ${dateChoice === 'custom' ? 'bg-accent text-black' : 'bg-white/5 text-white/40'}`}
                    >
                      Elegir...
                    </button>
                  </div>
                  {dateChoice === 'custom' && (
                    <input
                      type="date"
                      value={customDate}
                      onChange={(e) => setCustomDate(e.target.value)}
                      className="w-full mt-2 p-2 bg-black border border-white/20 rounded-xl text-white text-xs font-bold"
                    />
                  )}
                </div>

                {/* Times Picker */}
                <div className="space-y-2">
                  <label className="text-[0.6rem] font-black uppercase text-white/40 tracking-widest flex items-center gap-1.5">
                    <Clock size={12} className="text-accent" /> Horario Resultante
                  </label>
                  <div className="flex gap-1.5 flex-wrap">
                    <button
                      onClick={() => setTimeChoice('combined')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase transition-all cursor-pointer ${timeChoice === 'combined' ? 'bg-accent text-black' : 'bg-white/5 text-white/40'}`}
                    >
                      Combinado (A → B)
                    </button>
                    <button
                      onClick={() => setTimeChoice('A')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase transition-all cursor-pointer ${timeChoice === 'A' ? 'bg-accent text-black' : 'bg-white/5 text-white/40'}`}
                    >
                      Horario A
                    </button>
                    <button
                      onClick={() => setTimeChoice('B')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase transition-all cursor-pointer ${timeChoice === 'B' ? 'bg-accent text-black' : 'bg-white/5 text-white/40'}`}
                    >
                      Horario B
                    </button>
                  </div>
                </div>

                {/* Notes Picker */}
                <div className="space-y-2">
                  <label className="text-[0.6rem] font-black uppercase text-white/40 tracking-widest flex items-center gap-1.5">
                    <FileText size={12} className="text-accent" /> Notas Resultantes
                  </label>
                  <div className="flex gap-1.5 flex-wrap">
                    <button
                      onClick={() => setNotesChoice('both')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase transition-all cursor-pointer ${notesChoice === 'both' ? 'bg-accent text-black' : 'bg-white/5 text-white/40'}`}
                    >
                      Combinar A + B
                    </button>
                    <button
                      onClick={() => setNotesChoice('A')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase transition-all cursor-pointer ${notesChoice === 'A' ? 'bg-accent text-black' : 'bg-white/5 text-white/40'}`}
                    >
                      Notas A
                    </button>
                    <button
                      onClick={() => setNotesChoice('B')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase transition-all cursor-pointer ${notesChoice === 'B' ? 'bg-accent text-black' : 'bg-white/5 text-white/40'}`}
                    >
                      Notas B
                    </button>
                  </div>
                </div>
              </div>

              {/* Option to delete originals */}
              <div className="pt-3 border-t border-white/10 flex items-center gap-3">
                <input
                  type="checkbox"
                  id="deleteOriginals"
                  checked={deleteOriginals}
                  onChange={(e) => setDeleteOriginals(e.target.checked)}
                  className="w-4 h-4 accent-accent rounded cursor-pointer"
                />
                <label htmlFor="deleteOriginals" className="text-xs font-bold text-white/70 uppercase cursor-pointer select-none">
                  Eliminar los dos entrenamientos originales tras guardar la fusión
                </label>
              </div>
            </div>
          </div>

          {/* Footer Action */}
          <div className="pt-4 border-t border-white/10 flex justify-end gap-3 shrink-0">
            <Button variant="ghost" onClick={onClose} className="px-6 py-4 text-xs font-black uppercase text-white/40">
              CANCELAR
            </Button>
            <Button
              onClick={handleSaveMerge}
              disabled={isSaving}
              className="px-8 py-4 bg-accent text-black font-black text-xs uppercase tracking-widest shadow-[0_10px_30px_rgba(var(--accent-rgb),0.3)]"
              icon={Check}
            >
              {isSaving ? 'GUARDANDO...' : 'GUARDAR SESIÓN FUSIONADA'}
            </Button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default WorkoutMergeModal;
