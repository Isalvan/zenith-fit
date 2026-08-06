import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ArrowRight, ArrowLeft, GitMerge, Check, Trash2, Calendar, Clock, FileText, Dumbbell, Activity, Plus, Sparkles, AlertTriangle } from 'lucide-react';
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
  const [startTimeChoice, setStartTimeChoice] = useState('A'); // 'A', 'B'
  const [endTimeChoice, setEndTimeChoice] = useState('B'); // 'A', 'B'
  const [notesChoice, setNotesChoice] = useState('both'); // 'A', 'B', 'both', 'none'
  const [customNotes, setCustomNotes] = useState('');
  const [deleteOriginals, setDeleteOriginals] = useState(false);

  // Consolidated exercises state
  const [mergedExercises, setMergedExercises] = useState([]);
  const [proposalStats, setProposalStats] = useState({ filledA: 0, filledB: 0, conflicts: 0 });

  // Union of all exercise names preserving sequence order
  const allExNames = useMemo(() => {
    const list = [];
    (workoutA?.exercises || []).forEach(ex => {
      const nameKey = ex.name.toUpperCase();
      if (!list.includes(nameKey)) list.push(nameKey);
    });
    (workoutB?.exercises || []).forEach(ex => {
      const nameKey = ex.name.toUpperCase();
      if (!list.includes(nameKey)) list.push(nameKey);
    });
    return list;
  }, [workoutA, workoutB]);

  // Intelligent Auto-Merge Proposal Algorithm
  const generateSmartProposal = () => {
    if (!workoutA && !workoutB) return;

    let countA = 0;
    let countB = 0;
    let countConflicts = 0;

    const proposedList = [];

    allExNames.forEach(nameKey => {
      const exA = workoutA?.exercises?.find(e => e.name.toUpperCase() === nameKey);
      const exB = workoutB?.exercises?.find(e => e.name.toUpperCase() === nameKey);

      const muscle = exA?.muscle || exB?.muscle || 'OTROS';
      const type = exA?.type || exB?.type || 'FUERZA';

      const rawSetsA = exA?.sets || [];
      const rawSetsB = exB?.sets || [];

      // Filter non-zero effective sets for smart alignment so 0kg placeholders don't shift indices
      const effectiveA = rawSetsA.filter(s => (Number(s.weight) || 0) > 0 || (Number(s.reps) || 0) > 0);
      const effectiveB = rawSetsB.filter(s => (Number(s.weight) || 0) > 0 || (Number(s.reps) || 0) > 0);

      const setsA = effectiveA.length > 0 ? effectiveA : rawSetsA;
      const setsB = effectiveB.length > 0 ? effectiveB : rawSetsB;
      const maxSets = Math.max(setsA.length, setsB.length);

      const resolvedSets = [];

      for (let i = 0; i < maxSets; i++) {
        const sA = setsA[i];
        const sB = setsB[i];

        const valA = (Number(sA?.weight) || 0) * (Number(sA?.reps) || 0);
        const valB = (Number(sB?.weight) || 0) * (Number(sB?.reps) || 0);

        if (sA && !sB) {
          resolvedSets.push({ ...sA, _source: 'A' });
          if (valA > 0) countA++;
        } else if (sB && !sA) {
          resolvedSets.push({ ...sB, _source: 'B' });
          if (valB > 0) countB++;
        } else if (sA && sB) {
          if (valA > 0 && valB === 0) {
            resolvedSets.push({ ...sA, _source: 'A' });
            countA++;
          } else if (valB > 0 && valA === 0) {
            resolvedSets.push({ ...sB, _source: 'B' });
            countB++;
          } else if (valA > 0 && valB > 0) {
            // Both filled!
            const dropsEqual = JSON.stringify(sA.drops || []) === JSON.stringify(sB.drops || []);
            if (sA.weight === sB.weight && sA.reps === sB.reps && dropsEqual) {
              resolvedSets.push({ ...sA, _source: 'A' });
              countA++;
            } else {
              // Conflict: choose higher volume / weight, and flag conflict
              countConflicts++;
              const chosen = valA >= valB ? { ...sA, _source: 'A' } : { ...sB, _source: 'B' };
              chosen._hasConflict = true;
              chosen._conflictDesc = `A: ${sA.weight}kg×${sA.reps} (${sA.drops?.length || 0} drops) vs B: ${sB.weight}kg×${sB.reps} (${sB.drops?.length || 0} drops)`;
              resolvedSets.push(chosen);
              if (valA >= valB) countA++; else countB++;
            }
          } else {
            // Both empty
            resolvedSets.push({ ...sA, _source: 'A' });
          }
        }
      }

      if (resolvedSets.length > 0) {
        proposedList.push({
          id: Date.now() + Math.random(),
          name: exA?.name || exB?.name || nameKey,
          muscle,
          type,
          sets: resolvedSets
        });
      }
    });

    setMergedExercises(proposedList);
    setProposalStats({ filledA: countA, filledB: countB, conflicts: countConflicts });
  };

  useEffect(() => {
    if (workoutA || workoutB) {
      generateSmartProposal();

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

  const isSetIncluded = (exName, setObj, source) => {
    const targetEx = mergedExercises.find(e => e.name.toUpperCase() === exName.toUpperCase());
    if (!targetEx) return false;
    return targetEx.sets.some(s =>
      Number(s.weight) === Number(setObj.weight) &&
      Number(s.reps) === Number(setObj.reps) &&
      (s._source === source || (!s._source && Number(s.weight) > 0))
    );
  };

  const toggleSet = (exName, setObj, source) => {
    const included = isSetIncluded(exName, setObj, source);
    if (included) {
      setMergedExercises(prev => {
        return prev.map(ex => {
          if (ex.name.toUpperCase() !== exName.toUpperCase()) return ex;
          const updatedSets = ex.sets.filter(s =>
            !(Number(s.weight) === Number(setObj.weight) && Number(s.reps) === Number(setObj.reps) && (s._source === source || !s._source))
          );
          return { ...ex, sets: updatedSets };
        }).filter(ex => ex.sets.length > 0);
      });
      toast(`Deseleccionada serie ${setObj.weight || 0}kg × ${setObj.reps || 0}`, 'info');
    } else {
      transferSet(exName, setObj, source);
      toast(`Añadida serie ${setObj.weight || 0}kg × ${setObj.reps || 0}`, 'info');
    }
  };

  // Transfer an entire exercise from A or B into Merged
  const transferExercise = (ex, source) => {
    setMergedExercises((prev) => {
      const existingIdx = prev.findIndex(e => e.name.toUpperCase() === ex.name.toUpperCase());
      if (existingIdx >= 0) {
        const updated = [...prev];
        const newSets = (ex.sets || []).map(s => ({ ...s, _source: source }));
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
          sets: (ex.sets || []).map(s => ({ ...s, _source: source }))
        }];
      }
    });
    toast(`Añadido "${ex.name}" a la fusión desde ${source}`, 'info');
  };

  // Transfer a single set from A or B into Merged exercise
  const transferSet = (exName, setObj, source) => {
    setMergedExercises((prev) => {
      const existingIdx = prev.findIndex(e => e.name.toUpperCase() === exName.toUpperCase());
      if (existingIdx >= 0) {
        const updated = [...prev];
        updated[existingIdx] = {
          ...updated[existingIdx],
          sets: [...updated[existingIdx].sets, { ...setObj, _source: source }]
        };
        return updated;
      } else {
        return [...prev, {
          id: Date.now() + Math.random(),
          name: exName,
          muscle: 'OTROS',
          type: 'FUERZA',
          sets: [{ ...setObj, _source: source }]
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
    let startTime = startTimeChoice === 'B' ? (workoutB.startTime || null) : (workoutA.startTime || null);
    let endTime = endTimeChoice === 'A' ? (workoutA.endTime || workoutB.endTime || null) : (workoutB.endTime || workoutA.endTime || null);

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
          setKind: s.setKind || (Array.isArray(s.drops) && s.drops.length > 0 ? 'dropset' : 'normal'),
          weight: Number(s.weight) || 0,
          reps: Number(s.reps) || 0,
          rpe: Number(s.rpe) || 0,
          setType: s.setType || 'R',
          timestamp: s.timestamp || null,
          drops: Array.isArray(s.drops) ? s.drops.map(d => ({
            id: d.id,
            weight: Number(d.weight) || 0,
            reps: Number(d.reps) || 0,
            rpe: Number(d.rpe) || 0,
            targetRpe: d.targetRpe || null
          })) : []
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
                    MATRIX DIFF
                  </Badge>
                </div>
                <p className="text-[0.65rem] font-bold text-white/40 uppercase tracking-widest">
                  Matriz simétrica de metadatos, ejercicios y series
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  generateSmartProposal();
                  toast("Propuesta inteligente recalculada", 'success');
                }}
                icon={Sparkles}
                className="text-[0.65rem] py-2 px-3 bg-accent/10 border-accent/30 text-accent hover:bg-accent hover:text-black font-black uppercase"
              >
                REPROPONER FUSIÓN INTELIGENTE
              </Button>
              <button
                onClick={onClose}
                className="p-2.5 rounded-full bg-white/5 hover:bg-white/10 text-white/40 hover:text-white transition-colors cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>
          </div>

          {/* Body Diff Container */}
          <div className="flex-1 overflow-y-auto py-4 space-y-6 custom-scrollbar">
            {/* Proposal summary banner */}
            <div className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                <Sparkles size={16} className="text-accent" />
                <span className="font-bold text-white/80 uppercase">
                  Propuesta Automática Generada:
                </span>
                <span className="text-white/50">
                  ({proposalStats.filledA} series de A, {proposalStats.filledB} series de B)
                </span>
              </div>
              {proposalStats.conflicts > 0 && (
                <div className="flex items-center gap-1.5 text-orange-400 font-bold bg-orange-500/10 px-2.5 py-1 rounded-xl border border-orange-500/20">
                  <AlertTriangle size={14} />
                  <span>{proposalStats.conflicts} conflicto(s) detectado(s)</span>
                </div>
              )}
            </div>

            {/* SYMMETRIC SPLIT VIEW COLUMNS */}
            <div className="space-y-6">
              {/* METADATA PICKER MATRIX (COLUMN A vs COLUMN B) */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Metadata Column A */}
                <div className="p-4 rounded-3xl bg-white/[0.02] border border-white/10 space-y-3">
                  <div className="flex items-center justify-between pb-2 border-b border-white/10">
                    <div>
                      <span className="text-[0.55rem] font-black text-white/30 uppercase tracking-widest block">Metadatos A (Izquierda)</span>
                      <h3 className="text-base font-black text-white uppercase">{workoutA.name}</h3>
                    </div>
                    <Button
                      variant="secondary"
                      onClick={() => (workoutA.exercises || []).forEach(ex => transferExercise(ex, 'A'))}
                      icon={ArrowRight}
                      className="text-[0.6rem] py-1.5 px-3 border-accent/30 text-accent hover:bg-accent/10"
                    >
                      TODO A RESULTADO
                    </Button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {/* Fecha A */}
                    <div
                      onClick={() => setDateChoice('A')}
                      className={`p-2.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
                        dateChoice === 'A' ? 'bg-accent/20 border-accent text-accent font-black shadow-[0_0_12px_rgba(var(--accent-rgb),0.2)]' : 'bg-white/5 border-white/5 text-white/60 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 truncate">
                        <Calendar size={13} className="shrink-0" />
                        <span className="truncate">Fecha: {formatDateStr(workoutA)}</span>
                      </div>
                      {dateChoice === 'A' && <Check size={13} strokeWidth={3} className="shrink-0 ml-1" />}
                    </div>

                    {/* Hora Entrada A */}
                    <div
                      onClick={() => setStartTimeChoice('A')}
                      className={`p-2.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
                        startTimeChoice === 'A' ? 'bg-accent/20 border-accent text-accent font-black shadow-[0_0_12px_rgba(var(--accent-rgb),0.2)]' : 'bg-white/5 border-white/5 text-white/60 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 truncate">
                        <Clock size={13} className="shrink-0" />
                        <span className="truncate">Entrada A: {workoutA.startTime || '--:--'}</span>
                      </div>
                      {startTimeChoice === 'A' && <Check size={13} strokeWidth={3} className="shrink-0 ml-1" />}
                    </div>

                    {/* Hora Salida A */}
                    <div
                      onClick={() => setEndTimeChoice('A')}
                      className={`p-2.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
                        endTimeChoice === 'A' ? 'bg-accent/20 border-accent text-accent font-black shadow-[0_0_12px_rgba(var(--accent-rgb),0.2)]' : 'bg-white/5 border-white/5 text-white/60 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 truncate">
                        <Clock size={13} className="shrink-0" />
                        <span className="truncate">Salida A: {workoutA.endTime || '--:--'}</span>
                      </div>
                      {endTimeChoice === 'A' && <Check size={13} strokeWidth={3} className="shrink-0 ml-1" />}
                    </div>

                    {/* Notas A */}
                    <div
                      onClick={() => setNotesChoice('A')}
                      className={`p-2.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
                        notesChoice === 'A' ? 'bg-accent/20 border-accent text-accent font-black shadow-[0_0_12px_rgba(var(--accent-rgb),0.2)]' : 'bg-white/5 border-white/5 text-white/60 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 truncate">
                        <FileText size={13} className="shrink-0" />
                        <span className="truncate">Notas A: {workoutA.notes || 'Sin notas'}</span>
                      </div>
                      {notesChoice === 'A' && <Check size={13} strokeWidth={3} className="shrink-0 ml-1" />}
                    </div>
                  </div>
                </div>

                {/* Metadata Column B */}
                <div className="p-4 rounded-3xl bg-white/[0.02] border border-white/10 space-y-3">
                  <div className="flex items-center justify-between pb-2 border-b border-white/10">
                    <div>
                      <span className="text-[0.55rem] font-black text-white/30 uppercase tracking-widest block">Metadatos B (Derecha)</span>
                      <h3 className="text-base font-black text-white uppercase">{workoutB.name}</h3>
                    </div>
                    <Button
                      variant="secondary"
                      onClick={() => (workoutB.exercises || []).forEach(ex => transferExercise(ex, 'B'))}
                      icon={ArrowLeft}
                      className="text-[0.6rem] py-1.5 px-3 border-accent/30 text-accent hover:bg-accent/10"
                    >
                      TODO B A RESULTADO
                    </Button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {/* Fecha B */}
                    <div
                      onClick={() => setDateChoice('B')}
                      className={`p-2.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
                        dateChoice === 'B' ? 'bg-purple-500/20 border-purple-400 text-purple-300 font-black shadow-[0_0_12px_rgba(168,85,247,0.2)]' : 'bg-white/5 border-white/5 text-white/60 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 truncate">
                        <Calendar size={13} className="shrink-0" />
                        <span className="truncate">Fecha: {formatDateStr(workoutB)}</span>
                      </div>
                      {dateChoice === 'B' && <Check size={13} strokeWidth={3} className="shrink-0 ml-1" />}
                    </div>

                    {/* Hora Entrada B */}
                    <div
                      onClick={() => setStartTimeChoice('B')}
                      className={`p-2.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
                        startTimeChoice === 'B' ? 'bg-purple-500/20 border-purple-400 text-purple-300 font-black shadow-[0_0_12px_rgba(168,85,247,0.2)]' : 'bg-white/5 border-white/5 text-white/60 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 truncate">
                        <Clock size={13} className="shrink-0" />
                        <span className="truncate">Entrada B: {workoutB.startTime || '--:--'}</span>
                      </div>
                      {startTimeChoice === 'B' && <Check size={13} strokeWidth={3} className="shrink-0 ml-1" />}
                    </div>

                    {/* Hora Salida B */}
                    <div
                      onClick={() => setEndTimeChoice('B')}
                      className={`p-2.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
                        endTimeChoice === 'B' ? 'bg-purple-500/20 border-purple-400 text-purple-300 font-black shadow-[0_0_12px_rgba(168,85,247,0.2)]' : 'bg-white/5 border-white/5 text-white/60 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 truncate">
                        <Clock size={13} className="shrink-0" />
                        <span className="truncate">Salida B: {workoutB.endTime || '--:--'}</span>
                      </div>
                      {endTimeChoice === 'B' && <Check size={13} strokeWidth={3} className="shrink-0 ml-1" />}
                    </div>

                    {/* Notas B */}
                    <div
                      onClick={() => setNotesChoice('B')}
                      className={`p-2.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
                        notesChoice === 'B' ? 'bg-purple-500/20 border-purple-400 text-purple-300 font-black shadow-[0_0_12px_rgba(168,85,247,0.2)]' : 'bg-white/5 border-white/5 text-white/60 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 truncate">
                        <FileText size={13} className="shrink-0" />
                        <span className="truncate">Notas B: {workoutB.notes || 'Sin notas'}</span>
                      </div>
                      {notesChoice === 'B' && <Check size={13} strokeWidth={3} className="shrink-0 ml-1" />}
                    </div>
                  </div>
                </div>
              </div>

              {/* SYMMETRIC EXERCISES MATRIX ROW BY ROW */}
              <div className="space-y-4">
                <div className="text-[0.6rem] font-black text-white/40 uppercase tracking-widest border-b border-white/10 pb-2">
                  Matriz Simétrica de Ejercicios ({allExNames.length} Ejercicios Totales)
                </div>

                {allExNames.map((nameKey, exRowIdx) => {
                  const exA = workoutA?.exercises?.find(e => e.name.toUpperCase() === nameKey);
                  const exB = workoutB?.exercises?.find(e => e.name.toUpperCase() === nameKey);

                  return (
                    <div key={exRowIdx} className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
                      {/* Exercise Card A */}
                      {exA ? (
                        <div className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/10 space-y-2 flex flex-col justify-between">
                          <div>
                            <div className="flex items-center justify-between mb-2">
                              <span className="font-bold text-xs uppercase text-white">{exA.name}</span>
                              <button
                                onClick={() => transferExercise(exA, 'A')}
                                className="px-2.5 py-1 bg-accent/10 text-accent hover:bg-accent hover:text-black rounded-lg text-[0.6rem] font-black uppercase transition-all flex items-center gap-1 cursor-pointer"
                                title="Añadir este ejercicio completo"
                              >
                                <Plus size={12} /> Ejercicio
                              </button>
                            </div>
                            <div className="space-y-1">
                              {(exA.sets || []).map((s, sIdx) => {
                                const isRelleno = (Number(s.weight) || 0) > 0 || (Number(s.reps) || 0) > 0;
                                const selected = isSetIncluded(exA.name, s, 'A');
                                return (
                                  <div
                                    key={sIdx}
                                    onClick={() => toggleSet(exA.name, s, 'A')}
                                    className={`flex items-center justify-between text-[0.7rem] p-1.5 rounded-lg border cursor-pointer transition-all ${
                                      selected
                                        ? 'bg-accent/20 border-accent text-accent font-bold shadow-[0_0_12px_rgba(var(--accent-rgb),0.2)]'
                                        : isRelleno ? 'bg-white/[0.04] border-accent/20 text-white hover:border-accent/40' : 'bg-white/[0.01] border-white/5 text-white/30 hover:border-white/20'
                                    }`}
                                  >
                                    <span>S{sIdx+1}: {s.weight || 0}kg × {s.reps || 0} reps {s.rpe ? `(RPE ${s.rpe})` : ''}</span>
                                    <button
                                      className={`p-1 rounded cursor-pointer ${selected ? 'text-black bg-accent' : 'text-accent hover:bg-accent/20'}`}
                                      title={selected ? "Deseleccionar serie" : "Seleccionar serie"}
                                    >
                                      {selected ? <Check size={12} strokeWidth={3} /> : <ArrowRight size={14} />}
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      ) : (
                        /* Empty Placeholder Card A */
                        <div className="p-4 rounded-2xl border border-dashed border-white/10 bg-white/[0.01] flex flex-col items-center justify-center min-h-[100px] text-center space-y-1">
                          <span className="font-bold text-xs uppercase text-white/30">{nameKey}</span>
                          <span className="text-[0.6rem] text-white/20 font-bold uppercase tracking-widest">
                            [ Sin datos en Sesión A ]
                          </span>
                        </div>
                      )}

                      {/* Exercise Card B */}
                      {exB ? (
                        <div className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/10 space-y-2 flex flex-col justify-between">
                          <div>
                            <div className="flex items-center justify-between mb-2">
                              <span className="font-bold text-xs uppercase text-white">{exB.name}</span>
                              <button
                                onClick={() => transferExercise(exB, 'B')}
                                className="px-2.5 py-1 bg-accent/10 text-accent hover:bg-accent hover:text-black rounded-lg text-[0.6rem] font-black uppercase transition-all flex items-center gap-1 cursor-pointer"
                                title="Añadir este ejercicio completo"
                              >
                                <Plus size={12} /> Ejercicio
                              </button>
                            </div>
                            <div className="space-y-1">
                              {(exB.sets || []).map((s, sIdx) => {
                                const isRelleno = (Number(s.weight) || 0) > 0 || (Number(s.reps) || 0) > 0;
                                const selected = isSetIncluded(exB.name, s, 'B');
                                return (
                                  <div
                                    key={sIdx}
                                    onClick={() => toggleSet(exB.name, s, 'B')}
                                    className={`flex items-center justify-between text-[0.7rem] p-1.5 rounded-lg border cursor-pointer transition-all ${
                                      selected
                                        ? 'bg-purple-500/20 border-purple-400 text-purple-300 font-bold shadow-[0_0_12px_rgba(168,85,247,0.2)]'
                                        : isRelleno ? 'bg-white/[0.04] border-accent/20 text-white hover:border-accent/40' : 'bg-white/[0.01] border-white/5 text-white/30 hover:border-white/20'
                                    }`}
                                  >
                                    <span>S{sIdx+1}: {s.weight || 0}kg × {s.reps || 0} reps {s.rpe ? `(RPE ${s.rpe})` : ''}</span>
                                    <button
                                      className={`p-1 rounded cursor-pointer ${selected ? 'text-black bg-purple-400' : 'text-accent hover:bg-accent/20'}`}
                                      title={selected ? "Deseleccionar serie" : "Seleccionar serie"}
                                    >
                                      {selected ? <Check size={12} strokeWidth={3} /> : <ArrowLeft size={14} />}
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      ) : (
                        /* Empty Placeholder Card B */
                        <div className="p-4 rounded-2xl border border-dashed border-white/10 bg-white/[0.01] flex flex-col items-center justify-center min-h-[100px] text-center space-y-1">
                          <span className="font-bold text-xs uppercase text-white/30">{nameKey}</span>
                          <span className="text-[0.6rem] text-white/20 font-bold uppercase tracking-widest">
                            [ Sin datos en Sesión B ]
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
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
                      {ex.sets.map((s, setIdx) => {
                        const isConflictActive = s._hasConflict && ex.sets.length <= 2;
                        return (
                          <div key={setIdx} className={`flex items-center justify-between p-2.5 rounded-xl border text-xs ${isConflictActive ? 'bg-orange-500/10 border-orange-500/30 text-white' : 'bg-white/5 border-white/5 text-white/90'}`}>
                            <div className="flex flex-col">
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold">
                                  #{setIdx + 1}: {s.weight || 0}kg × {s.reps || 0}
                                </span>
                                {s._source && (
                                  <span className={`text-[0.55rem] font-black px-1.5 py-0.5 rounded ${s._source === 'A' ? 'bg-blue-500/20 text-blue-400' : 'bg-purple-500/20 text-purple-400'}`}>
                                    {s._source}
                                  </span>
                                )}
                              </div>
                              {isConflictActive && (
                                <span className="text-[0.55rem] font-bold text-orange-400 mt-0.5">
                                  Conflicto resuelto (Propuesta {s._source})
                                </span>
                              )}
                            </div>
                            <button
                              onClick={() => removeMergedSet(exIdx, setIdx)}
                              className="text-white/20 hover:text-red-400 p-1 cursor-pointer ml-2"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}

                {mergedExercises.length === 0 && (
                  <div className="py-8 text-center border border-dashed border-white/10 rounded-2xl text-white/30 text-xs font-bold uppercase tracking-widest">
                    Utiliza los botones de las columnas o pulsa "REPROPONER FUSIÓN INTELIGENTE"
                  </div>
                )}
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
