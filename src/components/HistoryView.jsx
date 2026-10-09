import React, { useState, useEffect, useMemo, useRef } from 'react';
import { db, auth } from '../firebase';
import { collection, query, where, onSnapshot, orderBy, deleteDoc, doc, addDoc } from 'firebase/firestore';
import { Trash2, Edit3, Calendar, Clock, X, GitMerge, Check, ShieldCheck, LayoutGrid, List as ListIcon } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { List } from 'react-window';
import { useToast } from './ui/Toast';

// UI Components
import { Card } from './ui/Card';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import WorkoutLogger from './WorkoutLogger';
import { getExerciseVolume } from '../utils/setMetrics';
import { toDateId } from '../utils/dateUtils';
import { useStreakProtections, REASON_LABELS } from '../hooks/useStreakProtections';
import ProtectStreakModal from './streak/ProtectStreakModal';

// Modular Components
import DeleteConfirmOverlay from './history/DeleteConfirmOverlay';
import WorkoutDetailModal from './history/WorkoutDetailModal';
import WorkoutMergeModal from './history/WorkoutMergeModal';
import WorkoutHeatmap from './history/WorkoutHeatmap';

const HistoryView = ({ onEditCardio, onEditWorkout }) => {
  const toast = useToast();
  const [workouts, setWorkouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [selectedWorkout, setSelectedWorkout] = useState(null);
  
  // Merge Mode state
  const [isMergeMode, setIsMergeMode] = useState(false);
  const [selectedMergeIds, setSelectedMergeIds] = useState([]);
  const [showMergeModal, setShowMergeModal] = useState(false);

  // View Mode: 'list' | 'heatmap'
  const [viewMode, setViewMode] = useState('list');

  // Protections state
  const { protections, protectionsMap, addProtection, updateProtection, deleteProtection } = useStreakProtections();
  const [protectModalOpen, setProtectModalOpen] = useState(false);
  const [editingProtectionDate, setEditingProtectionDate] = useState(null);
  const [protectionToDelete, setProtectionToDelete] = useState(null);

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
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading flag set before subscribing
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

  const toggleMergeSelect = (workoutId) => {
    if (selectedMergeIds.includes(workoutId)) {
      setSelectedMergeIds(selectedMergeIds.filter(id => id !== workoutId));
    } else {
      if (selectedMergeIds.length >= 2) {
        toast("Solo puedes seleccionar 2 sesiones para fusionar", 'warning');
        return;
      }
      const updated = [...selectedMergeIds, workoutId];
      setSelectedMergeIds(updated);
      if (updated.length === 2) {
        setShowMergeModal(true);
      }
    }
  };

  const handleCompleteMerge = async (mergedData, { deleteIds }) => {
    if (!auth.currentUser) return;
    try {
      mergedData.userId = auth.currentUser.uid;
      await addDoc(collection(db, 'workouts'), mergedData);

      if (deleteIds && deleteIds.length > 0) {
        for (const delId of deleteIds) {
          await deleteDoc(doc(db, 'workouts', delId));
        }
      }

      toast("¡Sesión fusionada guardada con éxito!", 'success');
      setIsMergeMode(false);
      setSelectedMergeIds([]);
      setShowMergeModal(false);
    } catch (err) {
      console.error("Error guardando fusión:", err);
      toast("Error al guardar la fusión", 'error');
    }
  };

  const workoutA = workouts.find(w => w.id === selectedMergeIds[0]);
  const workoutB = workouts.find(w => w.id === selectedMergeIds[1]);

  // Combined timeline of workouts and protections sorted descending by date
  const combinedTimeline = useMemo(() => {
    const items = [];
    workouts.forEach(w => {
      items.push({
        type: 'workout',
        id: w.id,
        dateObj: w.createdAt,
        dateStr: toDateId(w.createdAt),
        data: w
      });
    });

    protections.forEach(p => {
      const [y, m, d] = (p.date || '').split('-').map(Number);
      const dateObj = y && m && d ? new Date(y, m - 1, d, 12, 0, 0) : new Date();
      items.push({
        type: 'protection',
        id: `prot-${p.id || p.date}`,
        dateObj,
        dateStr: p.date,
        data: p
      });
    });

    return items.sort((a, b) => b.dateObj.getTime() - a.dateObj.getTime());
  }, [workouts, protections]);

  return (
    <div className="max-w-[1000px] mx-auto px-4 md:px-[5%] py-8 md:py-12 select-none text-left">
      <motion.div 
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-8 md:mb-12 text-center md:text-left"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div className="flex items-center gap-2">
            <Clock size={14} className="text-accent" />
            <Badge variant="muted" className="text-[0.55rem] md:text-xs tracking-[0.2em] uppercase font-black">Archivo de Sesiones</Badge>
          </div>
          
          <div className="flex flex-wrap items-center gap-3">
            {/* Selector de modo de vista */}
            <div className="flex items-center p-1 bg-white/5 border border-white/10 rounded-2xl">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-accent text-black shadow-[0_0_15px_rgba(var(--accent-rgb),0.3)]'
                    : 'text-white/40 hover:text-white'
                }`}
              >
                <ListIcon size={14} />
                <span>Lista</span>
              </button>

              <button
                type="button"
                onClick={() => setViewMode('heatmap')}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                  viewMode === 'heatmap'
                    ? 'bg-accent text-black shadow-[0_0_15px_rgba(var(--accent-rgb),0.3)]'
                    : 'text-white/40 hover:text-white'
                }`}
              >
                <LayoutGrid size={14} />
                <span>Heatmap</span>
              </button>
            </div>

            <Button
              variant="secondary"
              onClick={() => {
                setEditingProtectionDate(null);
                setProtectModalOpen(true);
              }}
              icon={ShieldCheck}
              className="text-xs font-black uppercase tracking-wider"
            >
              PROTEGER DÍA
            </Button>

            <Button
              variant={isMergeMode ? 'primary' : 'secondary'}
              onClick={() => {
                setIsMergeMode(!isMergeMode);
                setSelectedMergeIds([]);
              }}
              icon={GitMerge}
              className="text-xs font-black uppercase tracking-wider"
            >
              {isMergeMode ? 'CANCELAR FUSIÓN' : 'MODO FUSIÓN (DIFF)'}
            </Button>
          </div>
        </div>

        <h1 className="text-4xl md:text-7xl font-display font-black leading-[0.85] tracking-tighter bg-zenith-gradient bg-clip-text text-transparent uppercase py-1">
          HISTORIAL DE<br/>ENTRENAMIENTO.
        </h1>

        {isMergeMode && (
          <p className="mt-3 text-xs font-bold uppercase tracking-widest text-accent bg-accent/10 p-3 rounded-2xl border border-accent/20">
            Selecciona 2 entrenamientos de la lista para combinarlos en una nueva sesión estilo VS Code merge. ({selectedMergeIds.length}/2 seleccionados)
          </p>
        )}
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
      ) : viewMode === 'heatmap' ? (
        <div className="space-y-8">
          <WorkoutHeatmap
            workouts={workouts}
            protections={protections}
            onSelectWorkout={(workout) => setSelectedWorkout(workout)}
            onSelectProtection={(date) => {
              setEditingProtectionDate(date);
              setProtectModalOpen(true);
            }}
          />
        </div>
      ) : combinedTimeline.length === 0 ? (
        <Card className="py-24 md:py-32 text-center border-dashed border-white/5 bg-white/[0.01]">
            <div className="flex flex-col items-center gap-6 text-white/10">
              <Clock size={56} className="opacity-20" />
              <div className="space-y-2">
                <p className="text-[0.7rem] md:text-xs font-black tracking-[0.3em] uppercase px-4 text-white/40">Sin registros previos</p>
                <p className="text-[0.55rem] font-bold text-white/10 uppercase tracking-widest">Tu progreso comienza con la primera sesión o día protegido</p>
              </div>
            </div>
        </Card>
      ) : (
        <div className="h-[70vh] w-full" ref={containerRef}>
          {listSize.height > 0 && (
            <List
              height={listSize.height}
              width={listSize.width}
              rowCount={combinedTimeline.length}
              rowHeight={listSize.width < 768 ? 320 : 200}
              className="no-scrollbar"
              rowProps={{}}
              rowComponent={({ index, style }) => {
                const item = combinedTimeline[index];

                // RENDER PROTECTED DAY ITEM
                if (item.type === 'protection') {
                  const protection = item.data;
                  const isConfirmingDelete = protectionToDelete === protection.date;
                  const reasonLabel = REASON_LABELS[protection.reason] || protection.reason || 'Día Protegido';
                  const todayId = toDateId(new Date());
                  const isFuture = protection.date > todayId;
                  const hasStrengthWorkout = workouts.some(
                    (workout) => workout.sessionType !== 'cardio' && toDateId(workout.createdAt) === protection.date
                  );
                  const protectionStatus = hasStrengthWorkout
                    ? 'Sin efecto: entrenaste ese día'
                    : isFuture
                      ? 'Protección programada'
                      : 'Racha preservada (día neutral)';

                  return (
                    <div style={{ ...style, paddingBottom: '16px' }}>
                      <motion.div
                        layout
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: (index % 10) * 0.05 }}
                        className="relative h-full"
                      >
                        <Card
                          className={`p-0 group transition-all duration-500 rounded-3xl md:rounded-2xl border-accent/30 bg-accent/[0.03] h-full ${
                            isConfirmingDelete ? 'border-red-500/50 scale-[0.98] blur-[2px] opacity-40' : 'hover:border-accent/50'
                          }`}
                        >
                          <div className="flex flex-col md:flex-row h-full">
                            {/* Info Principal */}
                            <div className="flex-1 p-6 md:p-8 md:border-r border-white/5 bg-white/[0.01] text-left flex flex-col justify-between">
                              <div>
                                <div className="flex items-center justify-between gap-3 mb-4">
                                  <div className="flex items-center gap-3">
                                    <div className="p-2 bg-accent/20 rounded-lg text-accent">
                                      <ShieldCheck size={14} />
                                    </div>
                                    <span className="text-[0.6rem] font-black text-white/40 uppercase tracking-[0.2em]">
                                      {item.dateObj.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase()}
                                    </span>
                                  </div>
                                  <Badge variant="primary" className="text-[0.55rem] font-black bg-accent/20 text-accent border-accent/40">
                                    DÍA PROTEGIDO
                                  </Badge>
                                </div>

                                <div className="flex items-start justify-between">
                                  <div>
                                    <h3 className="text-2xl md:text-3xl font-display font-black uppercase tracking-tight text-white group-hover:text-accent transition-colors leading-none pr-4">
                                      {reasonLabel}
                                    </h3>
                                    <p className="text-xs text-accent font-bold uppercase tracking-wider mt-1.5">
                                      {protectionStatus}
                                    </p>
                                  </div>

                                  {/* Mobile actions */}
                                  <div className="flex md:hidden gap-2 shrink-0 mt-1">
                                    <button
                                      onClick={() => {
                                        setEditingProtectionDate(protection.date);
                                        setProtectModalOpen(true);
                                      }}
                                      className="p-3 bg-white/5 text-white/60 hover:text-white rounded-xl active:scale-95 cursor-pointer"
                                      aria-label="Editar protección"
                                    >
                                      <Edit3 size={16} />
                                    </button>
                                    <button
                                      onClick={() => setProtectionToDelete(protection.date)}
                                      className="p-3 bg-red-500/10 text-red-500/70 hover:text-red-500 rounded-xl active:scale-95 cursor-pointer"
                                      aria-label="Eliminar protección"
                                    >
                                      <Trash2 size={16} />
                                    </button>
                                  </div>
                                </div>
                              </div>

                              {protection.notes && (
                                <div className="mt-4 p-3 rounded-xl bg-white/[0.02] border border-white/5 text-xs text-white/70 italic break-words line-clamp-3" title={protection.notes}>
                                  "{protection.notes}"
                                </div>
                              )}
                            </div>

                            {/* Desktop actions */}
                            <div className="hidden md:flex md:flex-col items-stretch justify-center p-4 gap-2 bg-white/[0.02] md:w-36 border-l border-white/5">
                              <button
                                onClick={() => {
                                  setEditingProtectionDate(protection.date);
                                  setProtectModalOpen(true);
                                }}
                                className="p-4 text-white/40 hover:text-white hover:bg-white/10 rounded-xl transition-all flex items-center justify-center cursor-pointer bg-transparent active:scale-95"
                                aria-label="Editar día protegido"
                              >
                                <Edit3 size={18} />
                              </button>
                              <button
                                onClick={() => setProtectionToDelete(protection.date)}
                                className="p-4 text-red-500/30 hover:text-red-500 hover:bg-red-500/10 rounded-xl transition-all flex items-center justify-center cursor-pointer bg-transparent active:scale-95"
                                aria-label="Eliminar día protegido"
                              >
                                <Trash2 size={18} />
                              </button>
                            </div>
                          </div>
                        </Card>

                        <DeleteConfirmOverlay
                          isVisible={isConfirmingDelete}
                          onConfirm={async () => {
                            try {
                              await deleteProtection(protection.date);
                              setProtectionToDelete(null);
                              toast('Protección eliminada', 'success');
                            } catch (err) {
                              console.error('Error deleting streak protection:', err);
                              setProtectionToDelete(null);
                              toast('No se pudo eliminar la protección', 'error');
                            }
                          }}
                          onCancel={() => setProtectionToDelete(null)}
                        />
                      </motion.div>
                    </div>
                  );
                }

                // RENDER WORKOUT ITEM
                const workout = item.data;
                const isCardio = workout.sessionType === 'cardio';
                const totalVolume = isCardio ? 0 : workout.exercises?.reduce((acc, ex) => 
                  acc + getExerciseVolume(ex), 0);
                
                const isConfirming = deleteConfirm === workout.id;
                const isSelectedForMerge = selectedMergeIds.includes(workout.id);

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
                        onClick={() => {
                          if (isMergeMode) {
                            toggleMergeSelect(workout.id);
                          } else {
                            setSelectedWorkout(workout);
                          }
                        }}
                        className={`p-0 group transition-all duration-500 rounded-3xl md:rounded-2xl border-white/5 h-full cursor-pointer ${
                          isSelectedForMerge 
                            ? 'border-accent bg-accent/10 shadow-[0_0_30px_rgba(var(--accent-rgb),0.3)]' 
                            : isConfirming ? 'border-red-500/50 scale-[0.98] blur-[2px] grayscale opacity-40' : 'hover:border-accent/30 active:scale-[0.99]'
                        }`}
                      >
                        <div className="flex flex-col md:flex-row h-full">
                          {/* Info principal */}
                          <div className="flex-1 p-6 md:p-8 md:border-r border-white/5 bg-white/[0.01] text-left">
                            <div className="flex items-center justify-between gap-3 mb-4">
                              <div className="flex items-center gap-3">
                                <div className="p-2 bg-accent/10 rounded-lg">
                                  <Calendar size={12} className="text-accent" />
                                </div>
                                <span className="text-[0.6rem] font-black text-white/30 uppercase tracking-[0.2em]">
                                  {workout.createdAt.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase()}
                                </span>
                              </div>
                              {isMergeMode && (
                                <div className={`w-6 h-6 rounded-full border flex items-center justify-center transition-colors ${isSelectedForMerge ? 'bg-accent border-accent text-black' : 'border-white/20 text-transparent'}`}>
                                  <Check size={14} strokeWidth={3} />
                                </div>
                              )}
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

      {isMergeMode && selectedMergeIds.length > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[100] flex items-center gap-3 bg-black/90 border border-accent/40 px-6 py-3.5 rounded-full shadow-[0_20px_50px_rgba(0,0,0,0.8)] backdrop-blur-xl">
          <span className="text-xs font-black uppercase text-white">
            {selectedMergeIds.length}/2 Sesión(es) Seleccionada(s)
          </span>
          {selectedMergeIds.length === 2 && (
            <Button
              onClick={() => setShowMergeModal(true)}
              className="text-xs py-2 px-4 bg-accent text-black font-black uppercase shadow-[0_0_20px_rgba(var(--accent-rgb),0.3)]"
              icon={GitMerge}
            >
              FUSIONAR AHORA
            </Button>
          )}
          <button
            onClick={() => setSelectedMergeIds([])}
            className="text-[0.65rem] font-bold text-white/40 hover:text-white uppercase px-2 py-1 cursor-pointer"
          >
            DESSELECCIONAR TODO
          </button>
        </div>
      )}

      <WorkoutMergeModal
        isOpen={showMergeModal}
        workoutA={workoutA}
        workoutB={workoutB}
        onClose={() => {
          setShowMergeModal(false);
        }}
        onMergeComplete={handleCompleteMerge}
      />

      <ProtectStreakModal
        isOpen={protectModalOpen}
        onClose={() => {
          setProtectModalOpen(false);
          setEditingProtectionDate(null);
        }}
        initialDate={editingProtectionDate}
        existingProtectionsMap={protectionsMap}
        onSave={async ({ date, reason, notes, isEditing }) => {
          if (isEditing) {
            await updateProtection({ date, reason, notes });
          } else {
            await addProtection({ date, reason, notes });
          }
        }}
        onDelete={async (date) => {
          await deleteProtection(date);
        }}
      />
    </div>
  );
};

export default HistoryView;
