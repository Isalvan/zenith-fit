import React, { useState } from 'react';
import { Info, GripVertical, Trash2, History, X, Plus, Trophy, Clock, RefreshCw, Layers } from 'lucide-react';
import { motion, AnimatePresence, Reorder, useDragControls } from 'framer-motion';
import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';
import { Input } from '../ui/Input';
import { Button } from '../ui/Button';
import { getEligiblePREntries, getSetEntries } from '../../utils/setMetrics';
import { createEmptyDrop } from '../../utils/dropSet';

export const BestSetReference = ({ exerciseName, historyData }) => {
  const [viewMode, setViewMode] = useState('historical'); // 'historical' | 'last_workout'

  if (!historyData || !historyData.allWorkouts || historyData.allWorkouts.length === 0) {
    return (
      <div className="mb-4 flex items-center gap-2 text-white/20 text-[0.6rem] font-bold tracking-widest uppercase bg-white/[0.02] p-2 rounded-xl w-fit border border-white/5">
        <Trophy size={12} className="text-white/20" />
        <span>Sin registros previos</span>
      </div>
    );
  }

  // 1. Mejor serie histórica compitiendo entrada a entrada (main + drops)
  let bestHistorical = { weight: 0, reps: 0, label: 'Principal' };
  historyData.allWorkouts.forEach(w => {
    (w.sets || []).forEach(s => {
      const eligibleEntries = getEligiblePREntries(s);
      eligibleEntries.forEach(entry => {
        if (entry.weight > bestHistorical.weight || (entry.weight === bestHistorical.weight && entry.reps > bestHistorical.reps)) {
          bestHistorical = { weight: entry.weight, reps: entry.reps, label: entry.label };
        }
      });
    });
  });

  // 2. Mejor serie del último entrenamiento compitiendo entrada a entrada
  const lastWorkout = historyData.allWorkouts[0];
  let bestLastWorkout = { weight: 0, reps: 0, label: 'Principal' };
  if (lastWorkout && lastWorkout.sets) {
    lastWorkout.sets.forEach(s => {
      const eligibleEntries = getEligiblePREntries(s);
      eligibleEntries.forEach(entry => {
        if (entry.weight > bestLastWorkout.weight || (entry.weight === bestLastWorkout.weight && entry.reps > bestLastWorkout.reps)) {
          bestLastWorkout = { weight: entry.weight, reps: entry.reps, label: entry.label };
        }
      });
    });
  }

  const toggleMode = (e) => {
    e.stopPropagation();
    setViewMode(prev => prev === 'historical' ? 'last_workout' : 'historical');
  };

  const isHistorical = viewMode === 'historical';
  const currentSetDisplay = isHistorical ? bestHistorical : bestLastWorkout;
  const hasValue = currentSetDisplay.weight > 0;

  return (
    <button
      type="button"
      onClick={toggleMode}
      className={`mb-4 flex items-center gap-2 px-3 py-1.5 rounded-xl border text-[0.6rem] font-black tracking-wider uppercase transition-all cursor-pointer active:scale-95 select-none ${
        isHistorical
          ? 'bg-amber-500/10 border-amber-500/30 text-amber-400 hover:bg-amber-500/20'
          : 'bg-accent/10 border-accent/30 text-accent hover:bg-accent/20'
      }`}
      title="Pulsa para cambiar entre Récord Histórico y Último Entrenamiento"
    >
      {isHistorical ? <Trophy size={13} className="text-amber-400 shrink-0" /> : <Clock size={13} className="text-accent shrink-0" />}
      <span className="text-white/50">{isHistorical ? 'Récord Histórico:' : 'Último Entreno:'}</span>
      <span className="font-extrabold text-white">
        {hasValue ? `${currentSetDisplay.weight}kg × ${currentSetDisplay.reps}${currentSetDisplay.label !== 'Principal' ? ` (${currentSetDisplay.label})` : ''}` : 'Sin datos'}
      </span>
      <span className="ml-1 text-[0.55rem] text-white/30 lowercase italic">(toca para cambiar)</span>
    </button>
  );
};

export const RPETooltip = ({ effortScale = 'RPE' }) => {
  const isRIR = effortScale === 'RIR';
  const rpeItems = [
    { val: '10', title: 'AL LÍMITE', color: 'text-red-500', desc: 'Fallo total (0 RIR)' },
    { val: '8-9', title: 'MUY DURO', color: 'text-orange-500', desc: '1-2 reps reserva' },
    { val: '5-7', title: 'MODERADO', color: 'text-accent', desc: '3-5 reps reserva' },
    { val: '1-4', title: 'SUAVE', color: 'text-white/40', desc: 'Calentamiento' }
  ];
  const rirItems = [
    { val: '0', title: 'AL LÍMITE', color: 'text-red-500', desc: 'Fallo total (RPE 10)' },
    { val: '1-2', title: 'MUY DURO', color: 'text-orange-500', desc: 'RPE 8-9' },
    { val: '3-5', title: 'MODERADO', color: 'text-accent', desc: 'RPE 5-7' },
    { val: '6+', title: 'SUAVE', color: 'text-white/40', desc: 'Calentamiento' }
  ];
  const items = isRIR ? rirItems : rpeItems;

  return (
    <div className="absolute bottom-full left-0 mb-4 w-64 md:w-72 bg-black border-2 border-accent/40 p-4 md:p-5 rounded-2xl shadow-[0_20px_80px_rgba(0,0,0,1)] z-[100] text-left ring-1 ring-white/10 opacity-[0.98]">
      <div className="flex items-center gap-2 mb-4">
          <div className="p-1.5 bg-accent/20 rounded-lg text-accent">
              <Info size={14} />
          </div>
          <p className="text-[0.7rem] font-black text-white tracking-[0.2em] uppercase">
            {isRIR ? '¿Cuántas reps te quedaban? (RIR)' : '¿Cuánto te ha costado? (RPE)'}
          </p>
      </div>
      <div className="space-y-1.5">
        {items.map((item) => (
          <div key={item.val} className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.07] border border-white/5">
            <div className="flex items-center gap-3">
              <span className={`font-black text-xs ${item.color} w-6`}>{item.val}</span>
              <span className="text-[0.6rem] font-bold text-white uppercase">{item.title}</span>
            </div>
            <span className="text-[0.55rem] text-white/20 italic">{item.desc}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const SetTypeBadge = ({ type, isDropset, onClick }) => {
  const configs = {
    'W': { label: 'W', color: 'text-white/40 bg-white/5 border-white/10', title: 'Calentamiento' },
    'R': { label: 'R', color: 'text-accent bg-accent/10 border-accent/20', title: 'Serie Efectiva' },
    'F': { label: 'F', color: 'text-red-500 bg-red-500/10 border-red-500/20', title: 'Al Fallo' }
  };
  const config = configs[type] || configs['R'];

  return (
    <button
      onClick={onClick}
      className={`w-8 h-8 md:w-10 md:h-10 flex items-center justify-center rounded-xl border text-[0.65rem] font-black transition-colors cursor-pointer active:scale-95 ${config.color}`}
      title={config.title}
    >
      {config.label}
    </button>
  );
};

export const ExerciseCard = ({
  exercise,
  onAddSet,
  onUpdateSet,
  onRemoveSet,
  onAddDrop,
  onUpdateDrop,
  onRemoveDrop,
  onRemoveExercise,
  dragControls,
  historyData,
  isEditingRoutine,
  onInjectWarmup,
  onOpenAlternativesModal,
  onSelectExerciseOption
}) => {
  const [showRPEInfo, setShowRPEInfo] = useState(false);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const effortScale = localStorage.getItem('zenith_effort_scale') || 'RPE';
  const labelScale = isEditingRoutine ? `${effortScale} Obj.` : effortScale;

  const cycleSetType = (idx, currentType, setKind) => {
    // Si es dropset, NO permite 'W'. Cicla sólo entre 'R' y 'F'.
    let nextType;
    if (setKind === 'dropset') {
      nextType = currentType === 'R' ? 'F' : 'R';
    } else {
      nextType = { 'W': 'R', 'R': 'F', 'F': 'W' }[currentType] || 'R';
    }

    onUpdateSet(exercise.id, idx, 'setType', nextType);
  };

  const toggleSetKind = (idx, set) => {
    const isDropset = set.setKind === 'dropset' || (Array.isArray(set.drops) && set.drops.length > 0);
    if (isDropset) {
      // Convertir a normal
      onUpdateSet(exercise.id, idx, {
        setKind: 'normal',
        drops: []
      });
    } else {
      // Convertir a dropset
      const newType = set.setType === 'W' ? 'R' : set.setType || 'R';
      onUpdateSet(exercise.id, idx, {
        setKind: 'dropset',
        setType: newType,
        drops: Array.isArray(set.drops) && set.drops.length > 0 ? set.drops : [createEmptyDrop()]
      });
    }
  };

  const handleKeyDown = (e, field, idx) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      let nextId = '';
      if (field === 'weight') {
        nextId = `input-reps-${exercise.id}-${idx}`;
      } else if (field === 'reps' || field === 'rpe') {
        if (idx < exercise.sets.length - 1) {
          nextId = isEditingRoutine ? `input-rpe-${exercise.id}-${idx + 1}` : `input-weight-${exercise.id}-${idx + 1}`;
        } else {
          onAddSet(exercise.id, 'normal');
          setTimeout(() => {
              const el = document.getElementById(isEditingRoutine ? `input-rpe-${exercise.id}-${idx + 1}` : `input-weight-${exercise.id}-${idx + 1}`);
              if (el) el.focus();
          }, 50);
          return;
        }
      }
      if (nextId) {
        const nextEl = document.getElementById(nextId);
        if (nextEl) nextEl.focus();
      }
    }
  };

  const gridColsClass = isEditingRoutine
    ? "md:grid-cols-[40px_1fr_80px_40px]"
    : "md:grid-cols-[40px_1fr_1fr_1fr_80px_40px]";

  return (
    <Card className="border-l-2 border-accent group text-left relative pl-10 md:pl-12 select-none overflow-hidden mb-4 md:mb-6">
      {/* Zona de Arrastre */}
      <div
        className="absolute left-0 top-0 bottom-0 w-8 md:w-10 flex items-center justify-center cursor-grab active:cursor-grabbing hover:bg-white/5 transition-colors border-r border-white/5 touch-none"
        onPointerDown={(e) => dragControls.start(e)}
      >
        <GripVertical size={16} className="text-white/10 group-hover:text-accent/40 transition-colors" />
      </div>

      <div className="flex justify-between items-start mb-2 pr-2">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-lg md:text-xl font-bold tracking-tight group-hover:text-accent transition-colors uppercase leading-tight">
              {exercise.name}
            </h3>
            {exercise.alternatives && exercise.alternatives.length > 0 && (
              <span className="text-[0.55rem] font-extrabold text-accent bg-accent/10 px-2 py-0.5 rounded-full border border-accent/20">
                +{exercise.alternatives.length} Alt
              </span>
            )}
          </div>
          <div className="flex gap-2 mt-2">
            <Badge variant="primary" className="text-[0.5rem] md:text-[0.6rem]">{exercise.muscle}</Badge>
            <Badge variant="muted" className="text-[0.5rem] md:text-[0.6rem]">{exercise.type}</Badge>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {onOpenAlternativesModal && (
            <button
              onClick={() => onOpenAlternativesModal(exercise.id)}
              className="p-2 text-white/40 hover:text-accent hover:bg-accent/10 rounded-xl transition-all"
              title="Cambiar versión del ejercicio"
            >
              <RefreshCw size={14} />
            </button>
          )}
          <button
            onClick={() => onRemoveExercise(exercise.id)}
            className="p-2 text-red-500/40 hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-all cursor-pointer shrink-0"
          >
            <Trash2 size={18} />
          </button>
        </div>
      </div>

      {/* Selector de Alternativas durante el Entrenamiento */}
      {exercise.alternatives && exercise.alternatives.length > 0 && (
        <div className="mb-3 p-2 bg-white/[0.02] border border-white/5 rounded-xl flex items-center gap-2 overflow-x-auto custom-scrollbar">
          <span className="text-[0.55rem] font-black text-white/30 uppercase tracking-widest shrink-0">Opciones:</span>
          {/* Opción Principal */}
          <button
            type="button"
            onClick={() => onSelectExerciseOption && onSelectExerciseOption(exercise.id, { name: exercise.mainName || exercise.name, muscle: exercise.mainMuscle || exercise.muscle, type: exercise.mainType || exercise.type })}
            className={`px-2.5 py-1 rounded-lg text-[0.6rem] font-extrabold uppercase transition-all shrink-0 cursor-pointer ${
              !exercise.selectedAltIndex && exercise.selectedAltIndex !== 0
                ? 'bg-accent text-black font-black shadow-[0_0_15px_rgba(var(--accent-rgb),0.3)]'
                : 'bg-white/5 text-white/50 hover:text-white'
            }`}
          >
            ★ {exercise.mainName || exercise.name}
          </button>
          {/* Opciones Alternativas */}
          {exercise.alternatives.map((alt, altIdx) => (
            <button
              key={altIdx}
              type="button"
              onClick={() => onSelectExerciseOption && onSelectExerciseOption(exercise.id, alt, altIdx)}
              className={`px-2.5 py-1 rounded-lg text-[0.6rem] font-bold uppercase transition-all shrink-0 cursor-pointer ${
                exercise.selectedAltIndex === altIdx
                  ? 'bg-accent text-black font-black shadow-[0_0_15px_rgba(var(--accent-rgb),0.3)]'
                  : 'bg-white/5 text-white/50 hover:text-white'
              }`}
            >
              {alt.name}
            </button>
          ))}
        </div>
      )}

      {/* Referencia Récord: Mejor Serie Histórica / Último Entrenamiento */}
      {!isEditingRoutine && (
        <BestSetReference exerciseName={exercise.name} historyData={historyData} />
      )}
      {isEditingRoutine && <div className="mb-4"></div>}

      {/* Cabeceras - Adaptativas */}
      <div className={`flex items-center md:grid ${gridColsClass} gap-2 md:gap-4 mb-2 md:mb-3 text-[0.55rem] md:text-[0.6rem] font-black tracking-widest uppercase text-center px-2 md:px-0`}>
        <span className="w-8 md:w-10 shrink-0 text-white/30">Tipo</span>
        {!isEditingRoutine && (
          <>
            <span className="flex-1 md:flex-none text-white/30">KG</span>
            <span className="flex-1 md:flex-none text-white/30">Reps</span>
          </>
        )}
        <div className="relative flex-1">
          <button
            onMouseEnter={() => setShowRPEInfo(true)}
            onMouseLeave={() => setShowRPEInfo(false)}
            onClick={() => setShowRPEInfo(!showRPEInfo)}
            className="flex items-center justify-center gap-1 text-white/30 hover:text-accent transition-colors cursor-help group/rpe w-full"
          >
            <span className="truncate">{labelScale}</span>
            <Info size={10} className="group-hover/rpe:scale-110 transition-transform shrink-0" />
          </button>
          <AnimatePresence>
            {showRPEInfo && (
              <motion.div
                initial={{ opacity: 0, y: 10, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.95 }}
                className="absolute bottom-full left-1/2 -translate-x-1/2 md:left-0 md:translate-x-0 z-[100] pointer-events-none mb-2"
              >
                <RPETooltip effortScale={effortScale} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <span className="hidden md:block text-white/30">Hora Global</span>
        <span className="hidden md:block"></span> {/* Spacer para el botón borrar */}
      </div>

      {/* Listado de Series */}
      <div className="space-y-3 md:space-y-2">
        <AnimatePresence initial={false}>
          {exercise.sets.map((set, idx) => {
            const isDropset = set.setKind === 'dropset' || (Array.isArray(set.drops) && set.drops.length > 0);
            return (
              <React.Fragment key={set.id || idx}>
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, x: 20 }}
                className={`flex items-center md:grid ${gridColsClass} gap-2 md:gap-4 bg-white/[0.03] md:bg-transparent p-3 md:p-0 rounded-2xl border ${isDropset ? 'border-amber-500/20 bg-amber-500/[0.02]' : 'border-white/5'} md:border-none relative mb-3 md:mb-0`}
              >
                  {/* Tipo de Serie */}
                  <div className="flex items-center gap-1 shrink-0 w-12 md:w-14">
                      <SetTypeBadge
                        type={set.setType || 'R'}
                        isDropset={isDropset}
                        onClick={() => cycleSetType(idx, set.setType || 'R', isDropset ? 'dropset' : 'normal')}
                      />
                      <button
                        type="button"
                        onClick={() => toggleSetKind(idx, set)}
                        className={`p-1 rounded-lg text-[0.55rem] font-black border uppercase transition-colors ${
                          isDropset ? 'bg-amber-500/20 border-amber-500/40 text-amber-400' : 'bg-white/5 border-white/10 text-white/30 hover:text-white'
                        }`}
                        title={isDropset ? 'Cambiar a serie normal' : 'Convertir a Dropset'}
                      >
                        <Layers size={10} />
                      </button>
                  </div>

                  {!isEditingRoutine && (
                    <>
                      {/* Peso (KG) */}
                      <div className="flex-1 md:flex-none min-w-0">
                          <Input
                              id={`input-weight-${exercise.id}-${idx}`}
                              type="number"
                              inputMode="decimal"
                              placeholder="0"
                              value={set.weight}
                              onChange={(e) => onUpdateSet(exercise.id, idx, 'weight', e.target.value)}
                              onKeyDown={(e) => handleKeyDown(e, 'weight', idx)}
                              className="select-text h-11 md:h-10 text-base md:text-sm text-center px-1 font-bold bg-white/[0.03] md:bg-transparent"
                          />
                      </div>

                      {/* Repeticiones */}
                      <div className="flex-1 md:flex-none min-w-0">
                          <Input
                              id={`input-reps-${exercise.id}-${idx}`}
                              type="number"
                              inputMode="numeric"
                              placeholder="0"
                              value={set.reps}
                              onChange={(e) => onUpdateSet(exercise.id, idx, 'reps', e.target.value)}
                              onKeyDown={(e) => handleKeyDown(e, 'reps', idx)}
                              className="select-text h-11 md:h-10 text-base md:text-sm text-center px-1 font-bold bg-white/[0.03] md:bg-transparent"
                          />
                      </div>
                    </>
                  )}

                  {/* RPE */}
                  <div className="flex-1 md:flex-none min-w-0">
                      <Input
                          id={`input-rpe-${exercise.id}-${idx}`}
                          type="number"
                          inputMode="decimal"
                          placeholder={isEditingRoutine ? "Obj" : "-"}
                          value={isEditingRoutine ? (set.targetRpe || set.rpe) : set.rpe}
                          onChange={(e) => onUpdateSet(exercise.id, idx, isEditingRoutine ? 'targetRpe' : 'rpe', e.target.value)}
                          onKeyDown={(e) => handleKeyDown(e, 'rpe', idx)}
                          className={`select-text h-11 md:h-10 ${isEditingRoutine ? 'text-base bg-white/[0.03]' : 'text-sm border-accent/10 bg-transparent'} text-center px-1 font-bold md:bg-transparent focus:border-accent/40 w-full`}
                      />
                  </div>

                  {/* Número de Serie o Hora Global (Timestamp) */}
                  <div className="hidden md:flex flex-col items-center justify-center">
                    {!isEditingRoutine ? (
                      <input
                        type="text"
                        placeholder="HH:mm:ss"
                        value={set.timestamp || ''}
                        onChange={(e) => onUpdateSet(exercise.id, idx, 'timestamp', e.target.value)}
                        className="text-center text-[0.65rem] font-bold text-white/50 bg-white/[0.03] hover:bg-white/[0.08] focus:bg-white/10 py-1 px-1.5 rounded-lg border border-white/5 w-full outline-none transition-colors"
                        title="Hora global de finalización (HH:mm:ss). Se registra al completar la última entrada."
                      />
                    ) : (
                      <div className="text-center text-[0.7rem] font-black text-white/30 uppercase tracking-widest bg-white/5 py-2 rounded-xl border border-white/5 w-full">
                          #{idx + 1}
                      </div>
                    )}
                  </div>

                  {/* Botón Borrar */}
                  <button
                      onClick={() => onRemoveSet(exercise.id, idx)}
                      className="flex justify-center items-center w-10 h-10 text-white/10 hover:text-red-500 hover:bg-red-500/10 rounded-xl transition-all cursor-pointer group/del shrink-0 active:scale-95"
                  >
                      <X size={18} className="group-hover/del:scale-125 transition-transform" />
                  </button>
              </motion.div>

              {/* INTERFAZ DE DROPS (disponible también en rutinas!) */}
              {isDropset && (
                <div className="pl-6 md:pl-10 mt-1 mb-3">
                  {/* Contenedor de Drops Existentes */}
                  <AnimatePresence initial={false}>
                    {Array.isArray(set.drops) && set.drops.length > 0 && (
                      <div className="space-y-2 border-l-2 border-amber-500/30 pl-2 ml-2 md:ml-4 py-1">
                        {set.drops.map((drop, dropIdx) => (
                          <motion.div
                            key={drop.id}
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, x: -10 }}
                            className={`flex items-center md:grid ${gridColsClass} gap-2 md:gap-4`}
                          >
                            {/* Label Drop */}
                            <div className="flex justify-center shrink-0 w-8 md:w-10">
                              <Badge variant="muted" className="text-[0.6rem] bg-amber-500/10 text-amber-500 border-amber-500/20 px-1 py-1">
                                D{dropIdx + 1}
                              </Badge>
                            </div>

                            {!isEditingRoutine && (
                              <>
                                <div className="flex-1 md:flex-none min-w-0">
                                  <Input
                                      type="number"
                                      inputMode="decimal"
                                      placeholder="0"
                                      value={drop.weight}
                                      onChange={(e) => onUpdateDrop(exercise.id, idx, drop.id, 'weight', e.target.value)}
                                      className="select-text h-10 md:h-9 text-sm text-center px-1 font-bold bg-white/[0.03] md:bg-transparent border-amber-500/10 focus:border-amber-500/40"
                                  />
                                </div>

                                <div className="flex-1 md:flex-none min-w-0">
                                  <Input
                                      type="number"
                                      inputMode="numeric"
                                      placeholder="0"
                                      value={drop.reps}
                                      onChange={(e) => onUpdateDrop(exercise.id, idx, drop.id, 'reps', e.target.value)}
                                      className="select-text h-10 md:h-9 text-sm text-center px-1 font-bold bg-white/[0.03] md:bg-transparent border-amber-500/10 focus:border-amber-500/40"
                                  />
                                </div>
                              </>
                            )}

                            {/* RPE Objetivo / Real de cada drop */}
                            <div className="flex-1 md:flex-none min-w-0">
                              <Input
                                  type="number"
                                  inputMode="decimal"
                                  placeholder={isEditingRoutine ? "Obj" : "-"}
                                  value={isEditingRoutine ? (drop.targetRpe || drop.rpe) : drop.rpe}
                                  onChange={(e) => onUpdateDrop(exercise.id, idx, drop.id, isEditingRoutine ? 'targetRpe' : 'rpe', e.target.value)}
                                  className="select-text h-10 md:h-9 text-sm text-center px-1 font-bold bg-white/[0.03] md:bg-transparent border-amber-500/10 focus:border-amber-500/40 w-full"
                              />
                            </div>

                            {/* Sin timestamp propio por drop (la hora global reside en la serie principal) */}
                            <div className="hidden md:flex flex-col items-center justify-center text-[0.6rem] text-white/20 italic">
                              (Hora global)
                            </div>

                            <button
                                onClick={() => onRemoveDrop(exercise.id, idx, drop.id)}
                                className="flex justify-center items-center w-8 h-8 text-white/20 hover:text-red-400 hover:bg-red-500/10 rounded-xl transition-all shrink-0 active:scale-95"
                            >
                                <X size={14} />
                            </button>
                          </motion.div>
                        ))}
                      </div>
                    )}
                  </AnimatePresence>

                  {/* Acciones de Dropset */}
                  <div className="flex ml-4 md:ml-6 mt-1">
                    {Array.isArray(set.drops) && set.drops.length < 14 && (
                      <button
                        type="button"
                        onClick={() => onAddDrop(exercise.id, idx)}
                        className="text-[0.6rem] font-black tracking-widest uppercase text-amber-500/60 hover:text-amber-500 bg-amber-500/5 hover:bg-amber-500/10 px-2.5 py-1 rounded-md transition-colors flex items-center gap-1"
                      >
                        <Plus size={10} /> Añadir Drop (D{(set.drops?.length || 0) + 1})
                      </button>
                    )}
                  </div>
                </div>
              )}
              </React.Fragment>
            );
          })}
        </AnimatePresence>
      </div>

      {/* Botón Añadir Serie con Mini Menú (Normal / Dropset) */}
      <div className="relative mt-4">
        {!showAddMenu ? (
          <Button
            variant="ghost"
            onClick={() => setShowAddMenu(true)}
            className="w-full border border-dashed border-white/10 hover:border-accent/40 rounded-2xl py-3.5 md:py-3 active:bg-accent/5 transition-colors"
            icon={Plus}
          >
            Añadir serie
          </Button>
        ) : (
          <div className="flex items-center gap-2 p-2 bg-white/[0.03] border border-white/10 rounded-2xl animate-in fade-in zoom-in duration-150">
            <button
              type="button"
              onClick={() => {
                onAddSet(exercise.id, 'normal');
                setShowAddMenu(false);
              }}
              className="flex-1 py-3 px-4 rounded-xl bg-white/5 hover:bg-accent hover:text-black border border-white/10 text-xs font-black uppercase tracking-widest text-white transition-all cursor-pointer"
            >
              Serie Normal
            </button>
            <button
              type="button"
              onClick={() => {
                onAddSet(exercise.id, 'dropset');
                setShowAddMenu(false);
              }}
              className="flex-1 py-3 px-4 rounded-xl bg-amber-500/10 hover:bg-amber-500 hover:text-black border border-amber-500/30 text-xs font-black uppercase tracking-widest text-amber-400 transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <Layers size={14} /> Dropset (Principal + D1)
            </button>
            <button
              type="button"
              onClick={() => setShowAddMenu(false)}
              className="p-3 rounded-xl bg-white/5 text-white/40 hover:text-white text-xs font-bold uppercase"
            >
              ✕
            </button>
          </div>
        )}
      </div>
    </Card>
  );
};

export const DraggableExercise = ({ exercise, onAddSet, onUpdateSet, onRemoveSet, onAddDrop, onUpdateDrop, onRemoveDrop, onRemoveExercise, historyData, isEditingRoutine, onInjectWarmup, onOpenAlternativesModal, onSelectExerciseOption }) => {
    const dragControls = useDragControls();

    return (
        <Reorder.Item
            value={exercise}
            id={exercise.id}
            dragListener={false}
            dragControls={dragControls}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="mb-4 md:mb-6 list-none select-none"
        >
            <ExerciseCard
                exercise={exercise}
                onAddSet={onAddSet}
                onUpdateSet={onUpdateSet}
                onRemoveSet={onRemoveSet}
                onAddDrop={onAddDrop}
                onUpdateDrop={onUpdateDrop}
                onRemoveDrop={onRemoveDrop}
                onRemoveExercise={onRemoveExercise}
                dragControls={dragControls}
                historyData={historyData}
                isEditingRoutine={isEditingRoutine}
                onInjectWarmup={onInjectWarmup}
                onOpenAlternativesModal={onOpenAlternativesModal}
                onSelectExerciseOption={onSelectExerciseOption}
            />
        </Reorder.Item>
    );
};
