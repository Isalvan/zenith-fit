import React, { useState, useEffect } from 'react';
import { db, auth } from '../firebase';
import { collection, query, where, getDocs, orderBy, deleteDoc, doc } from 'firebase/firestore';
import { Trash2, Edit3, Calendar, Dumbbell, ChevronRight, AlertCircle, Clock, X, Check } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import { Badge } from './ui/Badge';
import WorkoutLogger from './WorkoutLogger';

const HistoryView = () => {
  const [workouts, setWorkouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingWorkout, setEditingWorkout] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState(null);

  const fetchWorkouts = async () => {
    if (!auth.currentUser) return;
    setLoading(true);
    try {
      const q = query(
        collection(db, 'workouts'),
        where('userId', '==', auth.currentUser.uid),
        orderBy('createdAt', 'desc')
      );
      const querySnapshot = await getDocs(q);
      setWorkouts(querySnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data(),
        createdAt: doc.data().createdAt?.toDate() || new Date()
      })));
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWorkouts();
  }, []);

  const handleDelete = async (id) => {
    try {
      await deleteDoc(doc(db, 'workouts', id));
      setWorkouts(workouts.filter(w => w.id !== id));
      setDeleteConfirm(null);
    } catch (err) {
      console.error("Error al eliminar:", err);
      alert("No se pudo eliminar el entrenamiento.");
    }
  };

  if (editingWorkout) {
    return (
      <WorkoutLogger 
        editData={editingWorkout} 
        onBack={() => {
          setEditingWorkout(null);
          fetchWorkouts();
        }} 
      />
    );
  }

  return (
    <div className="max-w-[1000px] mx-auto px-4 md:px-[5%] py-8 md:py-12 select-none">
      <motion.div 
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-8 md:mb-12 text-center md:text-left"
      >
        <div className="flex items-center justify-center md:justify-start gap-2 mb-4">
            <Clock size={14} className="text-accent" />
            <Badge variant="muted" className="text-[0.55rem] md:text-xs tracking-[0.2em]">ARCHIVO DE SESIONES</Badge>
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
        <div className="space-y-4 md:space-y-6">
          <AnimatePresence>
            {workouts.map((workout, idx) => {
              const totalVolume = workout.exercises?.reduce((acc, ex) => 
                acc + (ex.sets?.reduce((sAcc, s) => sAcc + (Number(s.weight) * Number(s.reps) || 0), 0) || 0), 0);
              
              const isConfirming = deleteConfirm === workout.id;

              return (
                <motion.div
                  key={workout.id}
                  layout
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ delay: idx * 0.05 }}
                  className="relative"
                >
                  <Card className={`p-0 overflow-hidden group transition-all duration-500 rounded-3xl md:rounded-2xl border-white/5 ${isConfirming ? 'border-red-500/50 scale-[0.98] blur-[2px] grayscale opacity-40' : 'hover:border-accent/30'}`}>
                    <div className="flex flex-col md:flex-row">
                      {/* Info principal */}
                      <div className="flex-1 p-6 md:p-8 border-r border-white/5 bg-white/[0.01]">
                        <div className="flex items-center gap-3 mb-4">
                          <div className="p-2 bg-accent/10 rounded-lg">
                            <Calendar size={12} className="text-accent" />
                          </div>
                          <span className="text-[0.6rem] font-black text-white/30 uppercase tracking-[0.2em]">
                            {workout.createdAt.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase()}
                          </span>
                        </div>
                        <h3 className="text-2xl md:text-3xl font-display font-black uppercase tracking-tight group-hover:text-accent transition-colors leading-none mb-6">
                          {workout.name}
                        </h3>
                        <div className="grid grid-cols-2 gap-4 md:flex md:gap-10">
                          <div className="flex flex-col gap-1">
                            <span className="text-[0.55rem] font-black text-white/20 uppercase tracking-[0.2em]">Ejercicios</span>
                            <div className="flex items-baseline gap-1">
                                <span className="text-xl font-black text-white italic">{workout.exercises?.length || 0}</span>
                                <span className="text-[0.6rem] font-bold text-white/20 uppercase">mov</span>
                            </div>
                          </div>
                          <div className="flex flex-col gap-1">
                            <span className="text-[0.55rem] font-black text-white/20 uppercase tracking-[0.2em]">Carga Total</span>
                            <div className="flex items-baseline gap-1">
                                <span className="text-xl font-black text-accent italic">{(totalVolume / 1000).toFixed(1)}</span>
                                <span className="text-[0.6rem] font-bold text-accent/40 uppercase tracking-widest font-display">TON</span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Acciones */}
                      <div className="flex md:flex-col items-stretch justify-center p-3 md:p-4 gap-2 bg-white/[0.03] md:w-36 border-t md:border-t-0 md:border-l border-white/5">
                        <button 
                            onClick={() => setEditingWorkout(workout)}
                            className="flex-1 md:flex-none p-4 md:p-4 text-white/40 hover:text-white hover:bg-white/10 rounded-2xl md:rounded-xl transition-all flex items-center justify-center cursor-pointer bg-white/5 md:bg-transparent active:scale-95"
                            title="Editar sesión"
                        >
                            <Edit3 size={20} className="md:size-[18px]" />
                            <span className="md:hidden text-[0.6rem] font-black uppercase ml-3 tracking-widest">Revisar</span>
                        </button>
                        <button 
                            onClick={() => setDeleteConfirm(workout.id)}
                            className="flex-1 md:flex-none p-4 md:p-4 text-red-500/20 hover:text-red-500 hover:bg-red-500/10 rounded-2xl md:rounded-xl transition-all flex items-center justify-center cursor-pointer bg-red-500/5 md:bg-transparent active:scale-95"
                            title="Eliminar sesión"
                        >
                            <Trash2 size={20} className="md:size-[18px]" />
                            <span className="md:hidden text-[0.6rem] font-black uppercase ml-3 tracking-widest text-red-500/60">Borrar</span>
                        </button>
                      </div>
                    </div>
                  </Card>

                  {/* Overlay de Confirmación de Borrado - Rediseñado para Móvil */}
                  <AnimatePresence>
                    {isConfirming && (
                      <motion.div 
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.9 }}
                        className="absolute inset-0 z-20 flex items-center justify-center p-4 md:p-6"
                      >
                        <div className="flex flex-col items-center gap-6 text-center w-full max-w-sm bg-[#0A0A0B] p-8 md:p-10 rounded-[2rem] border border-red-500/20 shadow-[0_20px_60px_rgba(0,0,0,0.8)]">
                          <div className="p-4 bg-red-500 shadow-[0_0_40px_rgba(239,68,68,0.4)] rounded-2xl text-black">
                            <AlertCircle size={32} strokeWidth={3} />
                          </div>
                          <div className="space-y-2">
                            <p className="text-xl md:text-2xl font-display font-black text-white uppercase tracking-tight leading-none">¿Eliminar sesión?</p>
                            <p className="text-[0.65rem] md:text-xs font-bold text-white/40 uppercase tracking-widest">Esta acción es irreversible</p>
                          </div>
                          <div className="flex flex-col gap-3 w-full mt-2">
                            <button 
                              onClick={() => handleDelete(workout.id)}
                              className="w-full py-4 md:py-5 bg-red-500 text-black rounded-2xl font-black text-[0.7rem] md:text-xs uppercase tracking-widest hover:bg-red-400 transition-colors cursor-pointer flex items-center justify-center gap-3 shadow-[0_10px_30px_rgba(239,68,68,0.3)] active:scale-95"
                            >
                              <Trash2 size={18} /> CONFIRMAR BORRADO
                            </button>
                            <button 
                              onClick={() => setDeleteConfirm(null)}
                              className="w-full py-4 md:py-5 bg-white/5 text-white/60 rounded-2xl font-black text-[0.7rem] md:text-xs uppercase tracking-widest hover:bg-white/10 hover:text-white transition-colors cursor-pointer flex items-center justify-center gap-3 active:scale-95"
                            >
                              <X size={18} /> CANCELAR
                            </button>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
};

export default HistoryView;
