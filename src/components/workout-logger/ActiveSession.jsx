import React, { useState, useEffect } from 'react';
import { ChevronRight, Save, Dumbbell, Info, CheckCircle2, ChevronLeft, FastForward } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Badge } from '../ui/Badge';

const ActiveSession = ({ exercises, onUpdateSet, onComplete, onAddSet, onExitFocus }) => {
  const [currentExIdx, setCurrentExIdx] = useState(0);
  const [currentSetIdx, setCurrentSetIdx] = useState(0);
  const [isFinished, setIsFinished] = useState(false);

  // Auto-scroll to top when advancing
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [currentExIdx, currentSetIdx]);

  if (!exercises || exercises.length === 0) return null;

  const currentEx = exercises[currentExIdx];
  const currentSet = currentEx?.sets[currentSetIdx];
  const totalSetsInEx = currentEx?.sets.length || 0;

  const isLastSet = currentSetIdx === totalSetsInEx - 1;
  const isLastEx = currentExIdx === exercises.length - 1;

  const handleNext = () => {
    if (isLastSet) {
      if (!isLastEx) {
        setCurrentExIdx(currentExIdx + 1);
        setCurrentSetIdx(0);
      } else {
        setIsFinished(true);
      }
    } else {
      setCurrentSetIdx(currentSetIdx + 1);
    }
  };

  const handlePrev = () => {
    if (currentSetIdx > 0) {
      setCurrentSetIdx(currentSetIdx - 1);
    } else if (currentExIdx > 0) {
      setCurrentExIdx(currentExIdx - 1);
      setCurrentSetIdx(exercises[currentExIdx - 1].sets.length - 1);
    }
  };

  if (isFinished) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center space-y-6 animate-in fade-in zoom-in duration-500">
        <div className="w-24 h-24 bg-accent/20 rounded-full flex items-center justify-center text-accent mb-4 shadow-[0_0_50px_rgba(var(--accent-rgb),0.4)]">
          <CheckCircle2 size={48} />
        </div>
        <h2 className="text-4xl font-display font-black uppercase tracking-tighter">¡ENTRENO COMPLETADO!</h2>
        <p className="text-white/40 font-bold uppercase tracking-widest text-sm">Todas las series finalizadas</p>
        <div className="flex gap-4 w-full max-w-xs mt-8">
            <Button variant="secondary" onClick={() => setIsFinished(false)} className="flex-1">Revisar</Button>
            <Button onClick={onComplete} className="flex-1 bg-accent text-black font-black" icon={Save}>Guardar</Button>
        </div>
      </div>
    );
  }

  const progressPct = (((currentExIdx) / exercises.length) + ((currentSetIdx) / (totalSetsInEx * exercises.length))) * 100;

  const setTypeLabels = {
    'W': { label: 'Calentamiento', color: 'text-white/40 bg-white/5 border-white/10' },
    'R': { label: 'Efectiva', color: 'text-accent bg-accent/10 border-accent/20' },
    'F': { label: 'Al Fallo', color: 'text-red-500 bg-red-500/10 border-red-500/20' }
  };
  const setConfig = setTypeLabels[currentSet?.setType || 'R'];

  return (
    <div className="flex flex-col h-full max-w-md mx-auto relative pt-4 pb-24">
      {/* Header / Progress */}
      <div className="flex items-center justify-between mb-8 px-2">
        <button onClick={onExitFocus} className="text-white/40 hover:text-white p-2 text-xs font-black uppercase tracking-widest flex items-center gap-1">
          <ChevronLeft size={16} /> Salir
        </button>
        <div className="text-[0.6rem] font-black tracking-[0.2em] text-accent uppercase">
          {currentExIdx + 1} / {exercises.length}
        </div>
      </div>

      <div className="w-full h-1 bg-white/5 rounded-full mb-8 overflow-hidden">
        <motion.div 
            className="h-full bg-accent shadow-[0_0_10px_rgba(var(--accent-rgb),0.8)]"
            initial={{ width: 0 }}
            animate={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Exercise Info */}
      <div className="text-center mb-10 px-2">
        <Badge variant="muted" className="mb-4 text-[0.55rem] tracking-widest">{currentEx.muscle} • {currentEx.type}</Badge>
        <h2 className="text-3xl md:text-4xl font-display font-black uppercase tracking-tight leading-tight text-white mb-2">
          {currentEx.name}
        </h2>
        <p className="text-xs font-black text-white/30 uppercase tracking-[0.2em]">
          Serie {currentSetIdx + 1} de {totalSetsInEx}
        </p>
      </div>

      {/* Inputs Card */}
      <AnimatePresence mode="wait">
        <motion.div
          key={`${currentExIdx}-${currentSetIdx}`}
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -20 }}
          transition={{ duration: 0.2 }}
        >
          <Card className="p-6 md:p-8 border-accent/20 bg-gradient-to-b from-white/[0.05] to-transparent shadow-xl relative overflow-hidden">
            <div className="absolute top-0 right-0 p-4 opacity-10 pointer-events-none">
              <Dumbbell size={80} />
            </div>

            <div className="flex justify-between items-center mb-8 relative z-10">
              <div className="flex flex-col gap-1.5">
                <span className="text-[0.6rem] font-black text-white/40 uppercase tracking-widest">Tipo</span>
                <div className={`px-3 py-1.5 rounded-lg border text-[0.65rem] font-black uppercase tracking-widest w-fit ${setConfig.color}`}>
                  {setConfig.label}
                </div>
              </div>
              <div className="flex flex-col gap-1 items-end">
                <span className="text-[0.6rem] font-black text-white/40 uppercase tracking-widest">Target RPE</span>
                <div className="text-xl font-display font-black text-accent">{currentSet?.targetRpe || '-'}</div>
              </div>
            </div>

            <div className="space-y-6 relative z-10">
              {/* KG & Reps */}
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
                    value={currentSet?.weight || ''}
                    onChange={(e) => onUpdateSet(currentEx.id, currentSetIdx, 'weight', e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && document.getElementById('focus-reps').focus()}
                  />
                </div>
                <div className="bg-black/50 p-4 rounded-2xl border border-white/10 focus-within:border-accent/50 transition-colors">
                  <label className="block text-[0.55rem] font-black text-white/40 uppercase tracking-widest mb-2 text-center">Repeticiones</label>
                  <Input 
                    id="focus-reps"
                    type="tel" 
                    inputMode="numeric"
                    pattern="[0-9]*"
                    placeholder="0" 
                    className="text-center text-3xl font-display font-black bg-transparent border-none focus:ring-0 p-0 h-12"
                    value={currentSet?.reps || ''}
                    onChange={(e) => onUpdateSet(currentEx.id, currentSetIdx, 'reps', e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && document.getElementById('focus-rpe').focus()}
                  />
                </div>
              </div>

              {/* Actual RPE */}
              <div className="bg-black/50 p-4 rounded-2xl border border-white/10 focus-within:border-accent/50 transition-colors">
                <label className="block text-[0.55rem] font-black text-white/40 uppercase tracking-widest mb-2 text-center">Tu RPE Real</label>
                <Input 
                  id="focus-rpe"
                  type="tel" 
                  inputMode="decimal"
                  pattern="[0-9.,]*"
                  placeholder="Ej: 8" 
                  className="text-center text-2xl font-display font-black bg-transparent border-none focus:ring-0 p-0 h-10 text-accent"
                  value={currentSet?.rpe || ''}
                  onChange={(e) => onUpdateSet(currentEx.id, currentSetIdx, 'rpe', e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleNext()}
                />
              </div>
            </div>
          </Card>
        </motion.div>
      </AnimatePresence>

      {/* Controls */}
      <div className="mt-8 flex gap-3">
        <Button 
          variant="secondary" 
          onClick={handlePrev} 
          disabled={currentExIdx === 0 && currentSetIdx === 0}
          className="aspect-square p-0 flex items-center justify-center flex-shrink-0 opacity-50 hover:opacity-100 disabled:opacity-20"
        >
          <ChevronLeft size={24} />
        </Button>
        <Button 
          onClick={handleNext} 
          className="flex-1 py-6 bg-accent text-black font-black text-sm uppercase tracking-widest rounded-3xl shadow-[0_10px_30px_rgba(var(--accent-rgb),0.3)] active:scale-95 transition-transform"
        >
          {isLastSet && isLastEx ? 'FINALIZAR' : 'SIGUIENTE'} <ChevronRight size={18} className="ml-2 inline" />
        </Button>
      </div>
      
      {isLastSet && !isLastEx && (
         <p className="text-center text-white/20 text-[0.6rem] font-bold uppercase tracking-widest mt-4">
             Siguiente Ejercicio: {exercises[currentExIdx + 1]?.name}
         </p>
      )}
    </div>
  );
};

export default ActiveSession;
