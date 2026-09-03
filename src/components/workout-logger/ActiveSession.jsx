import React, { useState, useEffect, useMemo } from 'react';
import { ChevronRight, Save, Dumbbell, CheckCircle2, ChevronLeft, List, LogIn, LogOut, MessageSquare, Zap, Layers, Plus } from 'lucide-react';
import { AnimatePresence } from 'framer-motion';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Badge } from '../ui/Badge';
import { BestSetReference } from './ExerciseCard';
import { normalizeSet, getValOrFallback } from '../../utils/setMetrics';
import { getExerciseGroupingKey } from '../../utils/exerciseResolution';

const ActiveSession = ({
    exercises,
    onUpdateSet,
    onComplete,
    onAddSet,
    onAddDrop,
    onUpdateDrop,
    onExitFocus,
    startTime,
    setStartTime,
    endTime,
    setEndTime,
    notes,
    setNotes,
    onInjectWarmup,
    historyMap,
    onSelectExerciseOption
}) => {
  const [selectedExIdx, setSelectedExIdx] = useState(null);
  const [activeEntryIdx, setActiveEntryIdx] = useState(0);
  const [isViewingSummary, setIsViewingSummary] = useState(false);
  const [showAddMenu, setShowAddMenu] = useState(false);

  // Scroll to top when advancing
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [selectedExIdx, activeEntryIdx, isViewingSummary]);

  const currentEx = (exercises && selectedExIdx !== null) ? exercises[selectedExIdx] : null;
  const historyData = (currentEx && historyMap)
    ? (historyMap[getExerciseGroupingKey(currentEx)] || historyMap[currentEx.name ? currentEx.name.trim().toUpperCase() : ''] || historyMap[currentEx.name])
    : null;

  // Flatten entries for current exercise (Main set 1, D1 of set 1, D2 of set 1, Main set 2...)
  const exerciseEntries = useMemo(() => {
    if (!currentEx || !Array.isArray(currentEx.sets)) return [];
    const entries = [];
    currentEx.sets.forEach((set, setIdx) => {
      const norm = normalizeSet(set);
      entries.push({
        setIdx,
        dropIdx: null,
        dropId: null,
        isDrop: false,
        label: `SERIE ${setIdx + 1}`,
        typeLabel: norm.setType === 'W' ? 'Calentamiento' : norm.setType === 'F' ? 'Al Fallo' : 'Efectiva',
        targetRpe: getValOrFallback(norm.targetRpe, getValOrFallback(norm.rpe, null)),
        weight: norm.weight,
        reps: norm.reps,
        rpe: norm.rpe,
        timestamp: norm.timestamp,
        set: norm
      });

      if (norm.setKind === 'dropset' && Array.isArray(norm.drops)) {
        norm.drops.forEach((d, dropIdx) => {
          entries.push({
            setIdx,
            dropIdx,
            dropId: d.id,
            isDrop: true,
            label: `SERIE ${setIdx + 1} • D${dropIdx + 1}`,
            typeLabel: `Drop ${dropIdx + 1}`,
            targetRpe: getValOrFallback(d.targetRpe, getValOrFallback(d.rpe, null)),
            weight: d.weight,
            reps: d.reps,
            rpe: d.rpe,
            drop: d,
            set: norm
          });
        });
      }
    });
    return entries;
  }, [currentEx]);

  const totalEntries = exerciseEntries.length;
  const isLastEntryOfEx = activeEntryIdx === totalEntries - 1;
  const currentEntry = exerciseEntries[activeEntryIdx] || exerciseEntries[0];

  // Next entry label for navigation button
  const nextEntryLabel = useMemo(() => {
    if (isLastEntryOfEx) return 'TERMINAR EJERCICIO';
    const next = exerciseEntries[activeEntryIdx + 1];
    if (next) {
      if (next.isDrop) {
        return `SIGUIENTE: D${next.dropIdx + 1}`;
      } else {
        return `SIGUIENTE SERIE (${next.setIdx + 1})`;
      }
    }
    return 'SIGUIENTE';
  }, [exerciseEntries, activeEntryIdx, isLastEntryOfEx]);

  if (!exercises || exercises.length === 0) return null;

  const handleNext = () => {
    if (!isLastEntryOfEx) {
      // Si la serie actual tiene datos de peso/reps y la siguiente serie está vacía, autocopiar
      const current = currentEntry;
      const next = exerciseEntries[activeEntryIdx + 1];
      if (current && next && !next.isDrop && !current.isDrop) {
        if (current.weight && !next.weight) {
          onUpdateSet(currentEx.id, next.setIdx, 'weight', current.weight);
        }
        if (current.reps && !next.reps) {
          onUpdateSet(currentEx.id, next.setIdx, 'reps', current.reps);
        }
      }
      setActiveEntryIdx(activeEntryIdx + 1);
    } else {
      // Terminar ejercicio actual
      setSelectedExIdx(null);
      setActiveEntryIdx(0);
    }
  };

  const handlePrev = () => {
    if (activeEntryIdx > 0) {
      setActiveEntryIdx(activeEntryIdx - 1);
    } else {
      setSelectedExIdx(null);
      setActiveEntryIdx(0);
    }
  };

  const getExerciseStatus = (ex) => {
    if (!ex.sets || ex.sets.length === 0) return { completed: 0, total: 0, isDone: false };
    let completed = 0;
    ex.sets.forEach(s => {
      const norm = normalizeSet(s);
      const mainDone = norm.weight !== '' && norm.reps !== '';
      const dropsDone = norm.drops.every(d => d.weight !== '' && d.reps !== '');
      if (mainDone && dropsDone) completed++;
    });
    return { completed, total: ex.sets.length, isDone: completed === ex.sets.length };
  };

  const setTypeLabels = {
    'W': { label: 'Calentamiento', color: 'text-white/40 bg-white/5 border-white/10' },
    'R': { label: 'Efectiva', color: 'text-accent bg-accent/10 border-accent/20' },
    'F': { label: 'Al Fallo', color: 'text-red-500 bg-red-500/10 border-red-500/20' }
  };

  // 1. SUMMARY VIEW
  if (isViewingSummary) {
    return (
        <div className="flex flex-col h-full max-w-md mx-auto pt-8 px-4 pb-24 text-left">
            <div className="text-center mb-12">
                <div className="w-20 h-20 bg-accent/10 rounded-full flex items-center justify-center text-accent mx-auto mb-6 shadow-[0_0_40px_rgba(var(--accent-rgb),0.2)]">
                    <CheckCircle2 size={40} />
                </div>
                <h2 className="text-4xl font-display font-black uppercase tracking-tighter mb-2">Resumen Final</h2>
                <p className="text-white/30 text-[0.6rem] font-bold uppercase tracking-[0.3em]">Casi hemos terminado</p>
            </div>

            <div className="space-y-6 mb-12">
                <div className="grid grid-cols-2 gap-4">
                    <div className="bg-white/[0.02] border border-white/5 p-6 rounded-[2rem]">
                        <div className="flex items-center gap-3 mb-4 text-accent">
                            <LogIn size={16} />
                            <span className="text-[0.6rem] font-black uppercase tracking-widest">Entrada</span>
                        </div>
                        <Input
                            type="time"
                            value={startTime}
                            onChange={(e) => setStartTime(e.target.value)}
                            className="bg-transparent border-none text-3xl font-display font-black p-0 h-auto focus:ring-0"
                        />
                    </div>
                    <div className="bg-white/[0.02] border border-white/5 p-6 rounded-[2rem]">
                        <div className="flex items-center gap-3 mb-4 text-white/40">
                            <LogOut size={16} />
                            <span className="text-[0.6rem] font-black uppercase tracking-widest">Salida</span>
                        </div>
                        <Input
                            type="time"
                            value={endTime}
                            onChange={(e) => setEndTime(e.target.value)}
                            placeholder="Ahora"
                            className="bg-transparent border-none text-3xl font-display font-black p-0 h-auto focus:ring-0"
                        />
                    </div>
                </div>

                <div className="bg-white/[0.02] border border-white/5 p-6 rounded-[2rem]">
                    <div className="flex items-center gap-3 mb-4 text-white/40">
                        <MessageSquare size={16} />
                        <span className="text-[0.65rem] font-black uppercase tracking-widest">Notas del entrenamiento</span>
                    </div>
                    <textarea
                        className="w-full bg-transparent border-none text-sm font-medium text-white/60 placeholder:text-white/10 focus:ring-0 min-h-[120px] resize-none"
                        placeholder="¿Cómo te has sentido hoy?"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                    />
                </div>
            </div>

            <div className="flex gap-4">
                <Button variant="secondary" onClick={() => setIsViewingSummary(false)} className="flex-1 py-6 rounded-2xl">Volver</Button>
                <Button onClick={onComplete} className="flex-1 py-6 bg-accent text-black font-black rounded-2xl" icon={Save}>Guardar</Button>
            </div>
        </div>
    );
  }

  // 2. FOCUS VIEW (Individual Entry)
  if (selectedExIdx !== null && currentEntry) {
    const setConfig = setTypeLabels[currentEntry.set.setType || 'R'];
    const progressPct = ((activeEntryIdx + 1) / totalEntries) * 100;
    const isDrop = currentEntry.isDrop;

    return (
        <div className="flex flex-col h-full max-w-md mx-auto relative pt-4 pb-24 text-left">
          <div className="flex items-center justify-between mb-8 px-2">
            <button onClick={() => { setSelectedExIdx(null); setActiveEntryIdx(0); }} className="text-white/40 hover:text-white p-2 text-xs font-black uppercase tracking-widest flex items-center gap-1">
              <ChevronLeft size={16} /> Lista
            </button>
            <div className="text-[0.6rem] font-black tracking-[0.2em] text-accent uppercase">
              {currentEntry.label} (PASO {activeEntryIdx + 1} / {totalEntries})
            </div>
          </div>

          <div className="w-full h-1 bg-white/5 rounded-full mb-8 overflow-hidden">
            <motion.div
                className="h-full bg-accent shadow-[0_0_10px_rgba(var(--accent-rgb),0.8)]"
                initial={{ width: 0 }}
                animate={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="text-center mb-10 px-2">
            <Badge variant="muted" className="mb-4 text-[0.55rem] tracking-widest">{currentEx.muscle} • {currentEx.type}</Badge>
            <h2 className="text-3xl md:text-4xl font-display font-black uppercase tracking-tight leading-tight text-white mb-3">
              {currentEx.name}
            </h2>
            {currentEx.alternatives && currentEx.alternatives.length > 0 && (
              <div className="mt-3 flex items-center justify-center gap-2 flex-wrap mb-3">
                <span className="text-[0.55rem] font-black text-white/30 uppercase tracking-widest">Opción:</span>
                <button
                  type="button"
                  onClick={() => onSelectExerciseOption && onSelectExerciseOption(currentEx.id, {
                    exerciseId: currentEx.mainExerciseId || currentEx.exerciseId,
                    name: currentEx.mainName || currentEx.name,
                    muscle: currentEx.mainMuscle || currentEx.muscle,
                    type: currentEx.mainType || currentEx.type
                  })}
                  className={`px-2.5 py-1 rounded-lg text-[0.6rem] uppercase transition-all cursor-pointer ${
                    !currentEx.selectedAltIndex && currentEx.selectedAltIndex !== 0
                      ? 'bg-accent text-black font-black shadow-[0_0_15px_rgba(var(--accent-rgb),0.3)]'
                      : 'bg-white/5 text-white/50 hover:text-white font-bold'
                  }`}
                >
                  ★ {currentEx.mainName || currentEx.name}
                </button>
                {currentEx.alternatives.map((alt, altIdx) => (
                  <button
                    key={altIdx}
                    type="button"
                    onClick={() => onSelectExerciseOption && onSelectExerciseOption(currentEx.id, alt, altIdx)}
                    className={`px-2.5 py-1 rounded-lg text-[0.6rem] uppercase transition-all cursor-pointer ${
                      currentEx.selectedAltIndex === altIdx
                        ? 'bg-accent text-black font-black shadow-[0_0_15px_rgba(var(--accent-rgb),0.3)]'
                        : 'bg-white/5 text-white/50 hover:text-white font-bold'
                    }`}
                  >
                    {alt.name}
                  </button>
                ))}
              </div>
            )}
            <div className="flex justify-center">
              <BestSetReference exerciseName={currentEx.name} historyData={historyData} />
            </div>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={`${selectedExIdx}-${activeEntryIdx}`}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.2 }}
            >
              <Card className={`p-6 md:p-8 border-accent/20 bg-gradient-to-b ${isDrop ? 'from-amber-500/10' : 'from-white/[0.05]'} to-transparent shadow-xl relative overflow-hidden`}>
                <div className="absolute top-0 right-0 p-4 opacity-10 pointer-events-none">
                  <Dumbbell size={80} />
                </div>

                <div className="flex justify-between items-center mb-8 relative z-10">
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[0.6rem] font-black text-white/40 uppercase tracking-widest">Tipo</span>
                    <div className={`px-3 py-1.5 rounded-lg border text-[0.65rem] font-black uppercase tracking-widest w-fit ${isDrop ? 'text-amber-500 bg-amber-500/10 border-amber-500/20' : setConfig.color}`}>
                      {isDrop ? currentEntry.typeLabel : setConfig.label}
                    </div>
                  </div>
                  {!isDrop && activeEntryIdx === 0 && historyData && currentEntry.weight === '' && (
                    <button
                        onClick={() => onInjectWarmup(currentEx.id)}
                        className="flex items-center gap-2 px-4 py-2 bg-accent/10 border border-accent/20 text-accent rounded-xl active:scale-95 transition-all animate-pulse hover:animate-none"
                    >
                        <Zap size={14} fill="currentColor" />
                        <span className="text-[0.6rem] font-black uppercase tracking-widest">Sugerir Calentamiento</span>
                    </button>
                  )}
                  {/* Muestra el objetivo correspondiente a CADA entrada (principal o drop) */}
                  <div className="flex flex-col gap-1 items-end">
                    <span className="text-[0.6rem] font-black text-white/40 uppercase tracking-widest">Target {localStorage.getItem('zenith_effort_scale') || 'RPE'}</span>
                    <div className="text-xl font-display font-black text-accent">{getValOrFallback(currentEntry.targetRpe, '-')}</div>
                  </div>
                </div>

                <div className="space-y-6 relative z-10">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="bg-black/50 p-4 rounded-2xl border border-white/10 focus-within:border-accent/50 transition-colors">
                      <label className="block text-[0.55rem] font-black text-white/40 uppercase tracking-widest mb-2 text-center">Peso (KG)</label>
                      <Input
                        type="tel"
                        inputMode="decimal"
                        pattern="[0-9.,]*"
                        autoFocus
                        placeholder="0"
                        className="text-center text-3xl font-display font-black bg-transparent border-none focus:ring-0 p-0 h-12"
                        value={isDrop ? (currentEntry.drop.weight ?? '') : (currentEntry.set.weight ?? '')}
                        onChange={(e) => {
                          if (isDrop) onUpdateDrop(currentEx.id, currentEntry.setIdx, currentEntry.dropId, 'weight', e.target.value);
                          else onUpdateSet(currentEx.id, currentEntry.setIdx, 'weight', e.target.value);
                        }}
                        onKeyDown={(e) => e.key === 'Enter' && document.getElementById('focus-reps').focus()}
                      />
                    </div>
                    <div className="bg-black/50 p-4 rounded-2xl border border-white/10 focus-within:border-accent/50 transition-colors">
                      <label className="block text-[0.55rem] font-black text-white/40 uppercase tracking-widest mb-2 text-center">Reps</label>
                      <Input
                        id="focus-reps"
                        type="tel"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        placeholder="0"
                        className="text-center text-3xl font-display font-black bg-transparent border-none focus:ring-0 p-0 h-12"
                        value={isDrop ? (currentEntry.drop.reps ?? '') : (currentEntry.set.reps ?? '')}
                        onChange={(e) => {
                          if (isDrop) onUpdateDrop(currentEx.id, currentEntry.setIdx, currentEntry.dropId, 'reps', e.target.value);
                          else onUpdateSet(currentEx.id, currentEntry.setIdx, 'reps', e.target.value);
                        }}
                        onKeyDown={(e) => e.key === 'Enter' && document.getElementById('focus-rpe').focus()}
                      />
                    </div>
                  </div>

                  <div className="bg-black/50 p-4 rounded-2xl border border-white/10 focus-within:border-accent/50 transition-colors">
                    <label className="block text-[0.55rem] font-black text-white/40 uppercase tracking-widest mb-2 text-center">Tu {localStorage.getItem('zenith_effort_scale') || 'RPE'} Real</label>
                    <Input
                      id="focus-rpe"
                      type="tel"
                      inputMode="decimal"
                      pattern="[0-9.,]*"
                      placeholder={localStorage.getItem('zenith_effort_scale') === 'RIR' ? "Ej: 2" : "Ej: 8"}
                      className="text-center text-2xl font-display font-black bg-transparent border-none focus:ring-0 p-0 h-10 text-accent"
                      value={isDrop ? (currentEntry.drop.rpe ?? '') : (currentEntry.set.rpe ?? '')}
                      onChange={(e) => {
                        if (isDrop) onUpdateDrop(currentEx.id, currentEntry.setIdx, currentEntry.dropId, 'rpe', e.target.value);
                        else onUpdateSet(currentEx.id, currentEntry.setIdx, 'rpe', e.target.value);
                      }}
                      onKeyDown={(e) => e.key === 'Enter' && handleNext()}
                    />
                  </div>

                  {/* Única Hora Global de la Serie */}
                  <div className="bg-black/30 p-3 rounded-2xl border border-white/5 flex items-center justify-between px-4">
                    <span className="text-[0.55rem] font-black text-white/40 uppercase tracking-widest">Hora Global Serie</span>
                    <input
                      type="text"
                      placeholder="HH:mm:ss"
                      value={currentEntry.set.timestamp || ''}
                      onChange={(e) => onUpdateSet(currentEx.id, currentEntry.setIdx, 'timestamp', e.target.value)}
                      className="text-right text-xs font-mono font-bold text-accent bg-transparent border-none outline-none focus:text-white transition-colors"
                    />
                  </div>
                </div>
              </Card>
            </motion.div>
          </AnimatePresence>

          <div className="mt-8 flex flex-col gap-3">
            <div className="flex gap-3">
              <Button variant="secondary" onClick={handlePrev} className="aspect-square p-0 flex items-center justify-center flex-shrink-0 opacity-50 hover:opacity-100">
                <ChevronLeft size={24} />
              </Button>
              <Button onClick={handleNext} className="flex-1 py-6 bg-accent text-black font-black text-sm uppercase tracking-widest rounded-3xl shadow-[0_10px_30px_rgba(var(--accent-rgb),0.3)] active:scale-95 transition-transform">
                {nextEntryLabel} <ChevronRight size={18} className="ml-2 inline" />
              </Button>
            </div>

            {/* Opciones Adicionales de Serie en Focus Mode */}
            <div className="flex gap-2">
              {(!currentEntry.set.drops || currentEntry.set.drops.length < 14) && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    onAddDrop(currentEx.id, currentEntry.setIdx);
                  }}
                  className="flex-1 py-3 text-amber-500/60 hover:text-amber-500 border border-dashed border-amber-500/20 rounded-2xl text-[0.65rem] uppercase tracking-widest"
                >
                  + Añadir Drop a esta serie
                </Button>
              )}
            </div>

            {/* Mini Menú para añadir nueva serie Normal / Dropset */}
            <div className="mt-2">
              {!showAddMenu ? (
                <Button
                  variant="ghost"
                  onClick={() => setShowAddMenu(true)}
                  className="w-full border border-dashed border-white/10 hover:border-accent/40 rounded-2xl py-3 text-[0.65rem] uppercase tracking-widest text-white/40"
                  icon={Plus}
                >
                  + Nueva serie
                </Button>
              ) : (
                <div className="flex items-center gap-2 p-2 bg-white/[0.03] border border-white/10 rounded-2xl">
                  <button
                    type="button"
                    onClick={() => {
                      onAddSet(currentEx.id, 'normal');
                      setShowAddMenu(false);
                    }}
                    className="flex-1 py-2 px-3 rounded-xl bg-white/5 hover:bg-accent hover:text-black text-[0.65rem] font-black uppercase tracking-widest text-white transition-all"
                  >
                    Serie Normal
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onAddSet(currentEx.id, 'dropset');
                      setShowAddMenu(false);
                    }}
                    className="flex-1 py-2 px-3 rounded-xl bg-amber-500/10 hover:bg-amber-500 hover:text-black text-[0.65rem] font-black uppercase tracking-widest text-amber-400 transition-all flex items-center justify-center gap-1"
                  >
                    <Layers size={12} /> Dropset
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddMenu(false)}
                    className="p-2 text-white/40 hover:text-white text-xs"
                  >
                    ✕
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
    );
  }

  // 3. SELECTION VIEW (Main List)
  return (
    <div className="flex flex-col h-full max-w-md mx-auto pt-4 px-2 pb-32 text-left">
        <div className="flex items-center justify-between mb-10">
            <button onClick={onExitFocus} className="text-white/40 hover:text-white p-2 text-[0.65rem] font-black uppercase tracking-widest flex items-center gap-2">
                <ChevronLeft size={16} /> Salir
            </button>
            <Badge variant="primary" className="text-[0.6rem] font-black tracking-widest">EN CURSO</Badge>
        </div>

        <div className="mb-10 text-center">
            <h2 className="text-4xl font-display font-black uppercase tracking-tighter mb-4 leading-none italic">ELIGE TU<br/>PROXIMO PASO</h2>
            <p className="text-white/20 text-[0.65rem] font-bold uppercase tracking-[0.3em]">Selecciona el ejercicio disponible</p>
        </div>

        <div className="space-y-4">
            {exercises.map((ex, idx) => {
                const status = getExerciseStatus(ex);
                return (
                    <Card
                        key={idx}
                        onClick={() => {
                            if (status.isDone) {
                                onExitFocus();
                            } else {
                                setSelectedExIdx(idx);
                                setActiveEntryIdx(0);
                            }
                        }}
                        className={`p-6 border-white/5 cursor-pointer transition-all active:scale-[0.98] group relative overflow-hidden ${status.isDone ? 'bg-black/40 border-white/5 opacity-40 grayscale' : 'bg-white/[0.02] hover:border-accent/40'}`}
                    >
                        {status.isDone && (
                            <div className="absolute top-0 right-0 p-3 text-white/40">
                                <CheckCircle2 size={16} />
                            </div>
                        )}
                        <div className="flex items-center gap-5">
                            <div className={`w-12 h-12 rounded-xl flex items-center justify-center font-display font-black text-xl italic ${status.isDone ? 'bg-white/5 text-white/20' : 'bg-white/5 text-white/20 group-hover:bg-accent group-hover:text-black transition-colors'}`}>
                                {idx + 1}
                            </div>
                            <div className="flex-1">
                                <h3 className={`text-lg font-bold uppercase tracking-tight leading-tight mb-1 transition-colors ${status.isDone ? 'text-white/40 line-through' : 'text-white group-hover:text-accent'}`}>
                                    {ex.name}
                                </h3>
                                <div className="flex items-center gap-3">
                                    <span className={`text-[0.55rem] font-black uppercase tracking-[0.15em] ${status.isDone ? 'text-white/20 line-through' : 'text-white/30'}`}>{ex.muscle}</span>
                                    <div className="h-1 w-1 bg-white/10 rounded-full" />
                                    <span className={`text-[0.55rem] font-black uppercase tracking-[0.15em] ${status.isDone ? 'text-white/30' : 'text-accent'}`}>
                                        {status.completed} / {status.total} SERIES
                                    </span>
                                </div>
                            </div>
                            <ChevronRight size={20} className={`transition-colors ${status.isDone ? 'text-white/10' : 'text-white/10 group-hover:text-accent'}`} />
                        </div>
                    </Card>
                );
            })}
        </div>

        <div className="fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] left-4 right-4 p-2 bg-black/80 backdrop-blur-2xl border border-white/10 rounded-[2rem] shadow-[0_10px_40px_rgba(0,0,0,0.5)] md:relative md:bg-transparent md:border-none md:p-0 md:shadow-none z-[100] md:z-auto">
            <div className="flex gap-2 max-w-[850px] mx-auto">
                <Button variant="secondary" onClick={onExitFocus} className="w-16 py-4 rounded-2xl md:rounded-3xl border-transparent md:border-white/10 hover:border-white/20" icon={List}>
                </Button>
                <Button onClick={() => setIsViewingSummary(true)} className="flex-1 py-4 rounded-2xl md:rounded-3xl font-black bg-accent text-black shadow-[0_10px_30px_rgba(var(--accent-rgb),0.2)] md:shadow-none" icon={CheckCircle2}>
                    <span className="text-[0.65rem] md:text-xs font-black tracking-widest uppercase">FINALIZAR</span>
                </Button>
            </div>
        </div>
    </div>
  );
};

export default ActiveSession;
