import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Search, Sparkles, Plus } from 'lucide-react';
import { Input } from '../ui/Input';

const ExerciseLibrary = ({ 
  isOpen, 
  onClose, 
  searchQuery, 
  setSearchQuery, 
  fullLibrary, 
  onAddExercise, 
  onCreateNew 
}) => {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div 
          initial={{ opacity: 0, y: '100%' }} 
          animate={{ opacity: 1, y: 0 }} 
          exit={{ opacity: 0, y: '100%' }} 
          transition={{ type: 'spring', damping: 25, stiffness: 200 }}
          className="fixed inset-0 z-[200] h-[100dvh] overflow-hidden glass-card p-0 border-accent/40 shadow-[0_-20px_80px_rgba(0,0,0,0.9)] flex flex-col rounded-t-[2.5rem] md:rounded-3xl md:h-[700px] md:top-1/2 md:left-1/2 md:-translate-x-1/2 md:-translate-y-1/2 md:w-full md:max-w-xl md:inset-auto"
        >
          <div className="p-6 md:p-6 bg-accent/5 border-b border-white/5 flex flex-col gap-4 sticky top-0 bg-[#0A0A0B]/95 backdrop-blur-md z-10">
            <div className="flex justify-between items-center">
              <div className="flex flex-col">
                <span className="text-[0.65rem] font-black uppercase tracking-[0.2em] text-accent">Biblioteca</span>
                <span className="text-[0.55rem] text-white/30 uppercase font-bold md:hidden">Selecciona para añadir</span>
              </div>
              <div className="flex gap-2">
                <button 
                  onClick={onCreateNew} 
                  className="text-[0.6rem] font-black bg-accent text-black px-4 py-2 rounded-xl hover:bg-white transition-colors cursor-pointer flex items-center gap-2 uppercase"
                >
                  <Sparkles size={12} /> CREAR
                </button>
                <button 
                  onClick={onClose} 
                  className="p-2 text-white/40 bg-white/5 rounded-xl active:bg-white/10"
                >
                  <X size={20} />
                </button>
              </div>
            </div>
            {/* BUSCADOR */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" size={16} />
              <Input 
                placeholder="Buscar ejercicio..." 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10 h-10 md:h-12 bg-black/50 border-white/10"
              />
            </div>
          </div>
          
          <div className="p-6 md:p-6 overflow-y-auto flex-1 custom-scrollbar">
            {Object.keys(fullLibrary).length === 0 ? (
              <div className="text-center text-white/30 py-10 text-sm font-bold uppercase tracking-widest">
                No se encontraron resultados
              </div>
            ) : (
              Object.entries(fullLibrary).map(([category, list]) => (
                <div key={category} className="mb-8 last:mb-0">
                  <p className="text-[0.65rem] font-black text-white/20 mb-4 tracking-[0.25em] uppercase border-b border-white/5 pb-2 text-left">{category}</p>
                  <div className="grid grid-cols-1 gap-1.5">
                    {list.map(ex => (
                      <button 
                        key={ex.id} 
                        onClick={() => onAddExercise(ex)} 
                        className="text-left px-4 py-4 md:py-3 text-base md:text-sm text-white/60 hover:text-white hover:bg-white/10 rounded-2xl transition-all cursor-pointer flex justify-between items-center group active:bg-accent/10 border border-transparent active:border-accent/20"
                      >
                        <span className="uppercase font-bold tracking-tight">{ex.name}</span>
                        <Plus size={18} className="text-accent md:opacity-0 group-hover:opacity-100" />
                      </button>
                    ))}
                  </div>
                </div>
              ))
            )}
            <div className="h-20 md:hidden" /> {/* Spacer for safe area */}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default ExerciseLibrary;
