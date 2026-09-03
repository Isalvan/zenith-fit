import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Search, Sparkles, Plus, Dumbbell } from 'lucide-react';
import { Input } from '../ui/Input';
import { getExerciseDisplayName, getExerciseVisual } from '../../db/exerciseVisuals';
import { getExerciseGroupingKey } from '../../utils/exerciseResolution';

const ExercisePreview = ({ exercise }) => {
  const media = getExerciseVisual(exercise);
  const [loadError, setLoadError] = useState(false);

  if (!media || loadError) {
    return (
      <div className="h-28 bg-white/[0.03] flex items-center justify-center text-white/10">
        <Dumbbell size={32} />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 h-28 bg-black/80 overflow-hidden">
      {[
        ['INICIO', media.start],
        ['FINAL', media.end]
      ].map(([label, src]) => (
        <div key={label} className="relative overflow-hidden first:border-r first:border-black/10">
          <img
            src={src}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setLoadError(true)}
            className="h-full w-full object-contain p-2 transition-transform duration-300 group-hover:scale-105"
          />
          <span className="absolute bottom-1 left-1 rounded-md bg-black/70 px-1.5 py-0.5 text-[0.45rem] font-black tracking-wider text-white/70">
            {label}
          </span>
        </div>
      ))}
    </div>
  );
};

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
          className="fixed inset-0 z-[200] h-[100dvh] overflow-hidden glass-card p-0 border-accent/40 shadow-[0_-20px_80px_rgba(0,0,0,0.9)] flex flex-col rounded-t-[2.5rem] md:rounded-3xl md:h-[760px] md:top-1/2 md:left-1/2 md:-translate-x-1/2 md:-translate-y-1/2 md:w-full md:max-w-2xl md:inset-auto"
        >
          <div className="p-6 bg-accent/5 border-b border-white/5 flex flex-col gap-4 sticky top-0 bg-[#0A0A0B]/95 backdrop-blur-md z-10">
            <div className="flex justify-between items-center">
              <div className="flex flex-col">
                <span className="text-[0.65rem] font-black uppercase tracking-[0.2em] text-accent">Biblioteca</span>
                <span className="text-[0.55rem] text-white/30 uppercase font-bold">Pulsa una tarjeta para añadir</span>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={onCreateNew}
                  className="text-[0.6rem] font-black bg-accent text-black px-4 py-2 rounded-xl hover:bg-white transition-colors cursor-pointer flex items-center gap-2 uppercase"
                >
                  <Sparkles size={12} /> CREAR
                </button>
                <button onClick={onClose} className="p-2 text-white/40 bg-white/5 rounded-xl active:bg-white/10">
                  <X size={20} />
                </button>
              </div>
            </div>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" size={16} />
              <Input
                placeholder="Buscar ejercicio..."
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                className="pl-10 h-10 md:h-12 bg-black/50 border-white/10"
              />
            </div>
          </div>

          <div className="p-4 md:p-6 overflow-y-auto flex-1 custom-scrollbar">
            {Object.keys(fullLibrary).length === 0 ? (
              <div className="text-center text-white/30 py-10 text-sm font-bold uppercase tracking-widest">
                No se encontraron resultados
              </div>
            ) : (
              Object.entries(fullLibrary).map(([category, list]) => (
                <section key={category} className="mb-8 last:mb-0">
                  <p className="text-[0.65rem] font-black text-white/20 mb-4 tracking-[0.25em] uppercase border-b border-white/5 pb-2 text-left">
                    {category}
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    {list.map((exercise) => (
                      <button
                        key={exercise.exerciseId || exercise.id || getExerciseGroupingKey(exercise)}
                        onClick={() => onAddExercise(exercise)}
                        className="group min-w-0 overflow-hidden rounded-2xl border border-white/[0.06] bg-white/[0.025] text-left transition-all hover:border-accent/30 hover:bg-white/[0.06] active:scale-[0.98] active:border-accent/50"
                      >
                        <ExercisePreview exercise={exercise} />
                        <div className="flex min-h-[76px] items-center justify-between gap-2 p-3">
                          <div className="min-w-0">
                            <span className="line-clamp-2 text-[0.68rem] md:text-xs font-black uppercase leading-tight text-white/80">
                              {getExerciseDisplayName(exercise)}
                            </span>
                            <span className="mt-1 block truncate text-[0.5rem] font-bold uppercase tracking-wider text-white/25">
                              {exercise.type}
                            </span>
                          </div>
                          <span className="shrink-0 rounded-xl bg-accent/10 p-2 text-accent">
                            <Plus size={16} />
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              ))
            )}
            <p className="mt-8 pb-2 text-center text-[0.48rem] font-bold uppercase tracking-wider text-white/15">
              Ilustraciones de Workout Guide · CC BY-SA 4.0
            </p>
            <div className="h-20 md:hidden" />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default ExerciseLibrary;
