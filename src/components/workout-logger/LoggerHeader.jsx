import React from 'react';
import { motion } from 'framer-motion';
import { ChevronLeft, Focus, Calendar, ClipboardList } from 'lucide-react';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';

const LoggerHeader = ({ 
  onBack, 
  actualEditData, 
  isEditingRoutine, 
  exercises, 
  setIsFocusMode, 
  displayDate 
}) => {
  return (
    <>
      <div className="flex items-center justify-between mb-6 md:mb-12">
        <Button variant="ghost" onClick={onBack} className="px-3 md:px-0 text-white/40 hover:text-white" icon={ChevronLeft}>
            <span className="text-[0.65rem] font-black tracking-widest uppercase">{actualEditData || isEditingRoutine ? 'CANCELAR' : 'VOLVER'}</span>
        </Button>
        <div className="flex items-center gap-2">
            {!isEditingRoutine && exercises.length > 0 && (
                <button 
                    onClick={() => setIsFocusMode(true)}
                    className="md:hidden p-1.5 px-3 bg-accent/10 text-accent rounded-lg border border-accent/20 flex items-center gap-1.5 active:scale-95 transition-transform"
                >
                    <Focus size={12} />
                    <span className="text-[0.55rem] font-black tracking-widest uppercase">Focus</span>
                </button>
            )}
            <div className="flex flex-col items-end md:hidden">
                <Badge variant="muted" className="text-[0.5rem] font-black tracking-[0.15em] border-accent/20 text-accent/80">
                    {isEditingRoutine ? 'EDITANDO RUTINA' : (actualEditData ? 'MODO EDICIÓN' : 'ENTRENAMIENTO')}
                </Badge>
            </div>
        </div>
      </div>

      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mb-8 md:mb-16 text-center relative">
        <div className="hidden md:flex items-center justify-center gap-2 mb-4">
            {isEditingRoutine ? <ClipboardList size={14} className="text-accent" /> : <Calendar size={14} className="text-accent" />}
            <Badge variant="muted" className="text-[0.55rem] md:text-xs tracking-widest">{isEditingRoutine ? 'EDITANDO PLANTILLA' : (actualEditData ? 'MODO EDICIÓN' : 'NUEVO PROTOCOLO')}</Badge>
        </div>
        <h1 className="text-4xl md:text-7xl font-display font-black bg-zenith-gradient bg-clip-text text-transparent uppercase tracking-tighter py-1 leading-[0.9] min-h-[1.1em]">
            {displayDate}
        </h1>
        <p className="md:hidden text-[0.6rem] font-bold text-white/20 tracking-[0.3em] uppercase mt-3 italic">{isEditingRoutine ? 'Edición de Rutina' : 'Registro de actividad'}</p>
      </motion.div>
    </>
  );
};

export default LoggerHeader;
