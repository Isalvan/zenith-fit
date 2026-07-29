import React, { useState, useEffect, useMemo, useRef } from 'react';
import { db, auth } from '../firebase';
import { collection, query, where, onSnapshot, orderBy, deleteDoc, doc } from 'firebase/firestore';
import { Trash2, Edit3, Calendar, Clock, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { List } from 'react-window';
import { useToast } from './ui/Toast';

// UI Components
import { Card } from './ui/Card';
import { Badge } from './ui/Badge';
import WorkoutLogger from './WorkoutLogger';

// Modular Components
import DeleteConfirmOverlay from './history/DeleteConfirmOverlay';
import WorkoutDetailModal from './history/WorkoutDetailModal';

const HistoryView = ({ onEditCardio, onEditWorkout }) => {
  const toast = useToast();
  const [workouts, setWorkouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [selectedWorkout, setSelectedWorkout] = useState(null);
  const [listSize, setListSize] = useState({ height: 0, width: 0 });
  const containerRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) {
        setListSize({
          height: entry.contentRect.height,
          width: entry.contentRect.width
        });
      }
    });

    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [loading]);

  useEffect(() => {
    if (!auth.currentUser) return;
    setLoading(true);
    const q = query(
      collection(db, 'workouts'),
      where('userId', '==', auth.currentUser.uid),
      orderBy('createdAt', 'desc')
    );
    const unsubscribe = onSnapshot(q, (querySnapshot) => {
      setWorkouts(querySnapshot.docs.map(d => ({
        id: d.id,
        ...d.data(),
        createdAt: d.data().createdAt?.toDate() || new Date()
      })));
      setLoading(false);
    }, (err) => {
      console.error(err);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const handleDelete = async (id) => {
    try {
      await deleteDoc(doc(db, 'workouts', id));
      setDeleteConfirm(null);
      if (selectedWorkout?.id === id) setSelectedWorkout(null);
      toast("Sesión eliminada", 'success');
    } catch (err) {
      console.error("Error al eliminar:", err);
      toast("No se pudo eliminar el entrenamiento.", 'error');
    }
  };

  const handleEdit = (workout) => {
    if (workout.sessionType === 'cardio' && onEditCardio) {
      onEditCardio(workout);
    } else if (onEditWorkout) {
      onEditWorkout(workout);
    }
  };


  return (
    <div className="max-w-[1000px] mx-auto px-4 md:px-[5%] py-8 md:py-12 select-none text-left">
      <motion.div 
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-8 md:mb-12 text-center md:text-left"
      >
        <div className="flex items-center justify-center md:justify-start gap-2 mb-4">
            <Clock size={14} className="text-accent" />
            <Badge variant="muted" className="text-[0.55rem] md:text-xs tracking-[0.2em] uppercase font-black">Archivo de Sesiones</Badge>
        </div>
        <h1 className="text-4xl md:text-7xl font-display font-black leading-[0.85] tracking-tighter bg-zenith-gradient bg-clip-text text-transparent uppercase py-1">
          HISTORIAL DE<br/>ENTRENAMIENTO.
        </h1>
      </motion.div>

      {loading ? (
        <div className="py-24 md:py-32 text-center text-white/10 uppercase tracking-[0.3em] text-[0.6rem] font-black">
          <motion.div 
            animate={{ rotate: 360 }} 
            transition={{ duration: 1.5, repeat: Infinity, ease: "linear" }} 
            className="w-10 h-10 border-2 border-accent/20 border-t-accent rounded-full mx-auto mb-6 shadow-[0_0_20px_rgba(var(--accent-rgb),0.2)]" 
          />
          Sincronizando archivo...
        </div>
      ) : workouts.length === 0 ? (
        <Card className="py-24 md:py-32 text-center border-dashed border-white/5 bg-white/[0.01]">
            <div className="flex flex-col items-center gap-6 text-white/10">
              <Clock size={56} className="opacity-20" />
              <div className="space-y-2">
                <p className="text-[0.7rem] md:text-xs font-black tracking-[0.3em] uppercase px-4 text-white/40">Sin registros previos</p>
                <p className="text-[0.55rem] font-bold text-white/10 uppercase tracking-widest">Tu progreso comienza con la primera sesión</p>
              </div>
            </div>
        </Card>
      ) : (
        <div className="h-[70vh] w-full" ref={containerRef}>
          {listSize.height > 0 && (
            <List
              height={listSize.height}
              width={listSize.width}
              rowCount={workouts.length}
              rowHeight={listSize.width < 768 ? 320 : 200}
              className="no-scrollbar"
              rowProps={{}}
              rowComponent={({ index, style }) => {
                const workout = workouts[index];
                const isCardio = workout.sessionType === 'cardio';
                const totalVolume = isCardio ? 0 : workout.exercises?.reduce((acc, ex) => 
                  acc + (ex.sets?.reduce((sAcc, s) => sAcc + (Number(s.weight) * Number(s.reps) || 0), 0) || 0), 0);
                
                const isConfirming = deleteConfirm === workout.id;

                return (
                  <div style={{ ...style, paddingBottom: '16px' }}>
                    <motion.div
                      layout
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: index % 10 * 0.05 }}
                      className="relative h-full"
                    >
                      <Card 
                        onClick={() => setSelectedWorkout(workout)}
                        className={`p-0 group transition-all duration-500 rounded-3xl md:rounded-2xl border-white/5 h-full cursor-pointer ${isConfirming ? 'border-red-500/50 scale-[0.98] blur-[2px] grayscale opacity-40' : 'hover:border-accent/30 active:scale-[0.99]'}`}
                      >
                        <div className="flex flex-col md:flex-row h-full">
                          {/* Info principal */}
                          <div className="flex-1 p-6 md:p-8 md:border-r border-white/5 bg-white/[0.01] text-left">
                            <div className="flex items-center gap-3 mb-4">
                              <div className="p-2 bg-accent/10 rounded-lg">
                                <Calendar size={12} className="text-accent" />
                              </div>
                              <span className="text-[0.6rem] font-black text-white/30 uppercase tracking-[0.2em]">
                                {workout.createdAt.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase()}
                              </span>
                            </div>
                            
                            <div className="flex items-start justify-between mb-6">
                              <h3 className="text-2xl md:text-3xl font-display font-black uppercase tracking-tight group-hover:text-accent transition-colors leading-none pr-4">
                                {workout.name}
                              </h3>
                              
                              {/* Acciones Mobile */}
                              <div className="flex md:hidden gap-2 shrink-0 mt-1">
                                <button
                                    onClick={(e) => { e.stopPropagation(); handleEdit(workout); }}
                                    className="p-3 bg-white/5 text-white/40 hover:text-white rounded-xl active:scale-95 cursor-pointer"
                                    aria-label="Editar"
                                >
                                    <Edit3 size={16} />
                                </button>
                                <button
                                    onClick={(e) => { e.stopPropagation(); setDeleteConfirm(workout.id); }}
                                    className="p-3 bg-red-500/10 text-red-500/60 hover:text-red-500 rounded-xl active:scale-95 cursor-pointer"
                                    aria-label="Borrar"
                                >
                                    <Trash2 size={16} />
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-4 md:flex md:gap-10">
                              {isCardio ? (
                                <>
                                  <div className="flex flex-col gap-1 text-left">
                                    <span className="text-[0.55rem] font-black text-white/20 uppercase tracking-[0.2em]">Duración</span>
                                    <div className="flex items-baseline gap-1">
                                        <span className="text-xl font-black text-white italic">{workout.cardioStats?.duration || 0}</span>
                                        <span className="text-[0.6rem] font-bold text-white/20 uppercase tracking-tighter">min</span>
                                    </div>
                                  </div>
                                  {workout.cardioStats?.distance ? (
                                    <div className="flex flex-col gap-1 text-left">
                                      <span className="text-[0.55rem] font-black text-white/20 uppercase tracking-[0.2em]">Distancia</span>
                                      <div className="flex items-baseline gap-1">
                                          <span className="text-xl font-black text-accent italic">{workout.cardioStats.distance}</span>
                                          <span className="text-[0.6rem] font-bold text-accent/40 uppercase tracking-widest font-display">KM</span>
                                      </div>
                                    </div>
                                  ) : workout.cardioStats?.calories ? (
                                    <div className="flex flex-col gap-1 text-left">
                                      <span className="text-[0.55rem] font-black text-white/20 uppercase tracking-[0.2em]">Calorías</span>
                                      <div className="flex items-baseline gap-1">
                                          <span className="text-xl font-black text-accent italic">{workout.cardioStats.calories}</span>
                                          <span className="text-[0.6rem] font-bold text-accent/40 uppercase tracking-widest font-display">KCAL</span>
                                      </div>
                                    </div>
                                  ) : null}
                                </>
                              ) : (
                                <>
                                  <div className="flex flex-col gap-1 text-left">
                                    <span className="text-[0.55rem] font-black text-white/20 uppercase tracking-[0.2em]">Ejercicios</span>
                                    <div className="flex items-baseline gap-1">
                                        <span className="text-xl font-black text-white italic">{workout.exercises?.length || 0}</span>
                                        <span className="text-[0.6rem] font-bold text-white/20 uppercase tracking-tighter">mov</span>
                                    </div>
                                  </div>
                                  <div className="flex flex-col gap-1 text-left">
                                    <span className="text-[0.55rem] font-black text-white/20 uppercase tracking-[0.2em]">Carga Total</span>
                                    <div className="flex items-baseline gap-1">
                                        <span className="text-xl font-black text-accent italic">{(totalVolume / 1000).toFixed(1)}</span>
                                        <span className="text-[0.6rem] font-bold text-accent/40 uppercase tracking-widest font-display">TON</span>
                                    </div>
                                  </div>
                                </>
                              )}
                            </div>
                          </div>

                          {/* Acciones Desktop */}
                          <div className="hidden md:flex md:flex-col items-stretch justify-center p-4 gap-2 bg-white/[0.03] md:w-36 border-l border-white/5">
                            <button
                                onClick={(e) => { e.stopPropagation(); handleEdit(workout); }}
                                className="p-4 text-white/40 hover:text-white hover:bg-white/10 rounded-xl transition-all flex items-center justify-center cursor-pointer bg-transparent active:scale-95"
                                aria-label={`Editar sesión: ${workout.name}`}
                            >
                                <Edit3 size={18} />
                            </button>
                            <button
                                onClick={(e) => { e.stopPropagation(); setDeleteConfirm(workout.id); }}
                                className="p-4 text-red-500/20 hover:text-red-500 hover:bg-red-500/10 rounded-xl transition-all flex items-center justify-center cursor-pointer bg-transparent active:scale-95"
                                aria-label={`Eliminar sesión: ${workout.name}`}
                            >
                                <Trash2 size={18} />
                            </button>
                          </div>
                        </div>
                      </Card>

                      <DeleteConfirmOverlay 
                        isVisible={isConfirming}
                        onConfirm={() => handleDelete(workout.id)}
                        onCancel={() => setDeleteConfirm(null)}
                      />
                    </motion.div>
                  </div>
                );
              }}
            />
          )}
        </div>
      )}

      <WorkoutDetailModal
        isOpen={!!selectedWorkout}
        workout={selectedWorkout}
        onClose={() => setSelectedWorkout(null)}
        onEdit={handleEdit}
        onDelete={(id) => {
          setSelectedWorkout(null);
          setDeleteConfirm(id);
        }}
      />
    </div>
  );
};

export default HistoryView;
