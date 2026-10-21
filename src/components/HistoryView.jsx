import React, { useState, useMemo } from 'react';
import { toSentenceCase } from '../utils/formatText';
import { db, auth } from '../firebase';
import { collection, deleteDoc, doc, writeBatch } from 'firebase/firestore';
import { useWorkouts } from '../context/WorkoutsContext';
import { Trash2, Clock, AlertTriangle, GitMerge, Check, ShieldCheck, LayoutGrid, List as ListIcon, ChevronRight, Dumbbell, Activity } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useToast } from './ui/Toast';

// UI Components
import { Card } from './ui/Card';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import WorkoutLogger from './WorkoutLogger';
import { getExerciseVolume } from '../utils/setMetrics';
import { useStreakProtections, REASON_LABELS } from '../hooks/useStreakProtections';
import ProtectStreakModal from './streak/ProtectStreakModal';

// Modular Components
import DeleteConfirmOverlay from './history/DeleteConfirmOverlay';
import WorkoutDetailModal from './history/WorkoutDetailModal';
import WorkoutMergeModal from './history/WorkoutMergeModal';
import WorkoutHeatmap from './history/WorkoutHeatmap';
import { getWorkoutDayId, getWorkoutEffectiveDate, formatMadridDate, toMadridDateId } from './history/historyDates';

// Entrenos que se pintan de golpe; el resto se carga con «Cargar más».
const PAGE_SIZE = 30;

const formatRowDate = (date) => {
  const sameYear = formatMadridDate(date, { year: 'numeric' }) === formatMadridDate(new Date(), { year: 'numeric' });
  const text = formatMadridDate(date, { weekday: 'long', day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
  return text.charAt(0).toUpperCase() + text.slice(1);
};

const HistoryView = ({ onEditCardio, onEditWorkout }) => {
  const toast = useToast();
  const { workouts, loading, error } = useWorkouts();
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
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
      // Todo o nada: la sesión fusionada y el borrado de las originales van en un solo lote.
      const batch = writeBatch(db);
      batch.set(doc(collection(db, 'workouts')), { ...mergedData, userId: auth.currentUser.uid });
      (deleteIds || []).forEach((delId) => batch.delete(doc(db, 'workouts', delId)));
      await batch.commit();

      toast("¡Sesión fusionada guardada con éxito!", 'success');
      setIsMergeMode(false);
      setSelectedMergeIds([]);
      setShowMergeModal(false);
    } catch (err) {
      console.error("Error guardando fusión:", err);
      // Se propaga: el modal avisa del error y no se cierra como si hubiera ido bien.
      throw err;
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
        dateObj: getWorkoutEffectiveDate(w),
        dateStr: getWorkoutDayId(w),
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
    <div className="max-w-[900px] mx-auto px-4 md:px-8 pt-5 md:pt-10 pb-8 select-none text-left">
      <div className="reveal mb-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <h1 className="text-2xl md:text-4xl font-display font-bold tracking-tight text-white">Historial</h1>

          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface border border-line w-full sm:w-auto" role="tablist">
            {[
              { id: 'list', label: 'Lista', icon: ListIcon },
              { id: 'heatmap', label: 'Calendario', icon: LayoutGrid },
            ].map((mode) => (
              <button
                key={mode.id}
                type="button"
                role="tab"
                aria-selected={viewMode === mode.id}
                onClick={() => setViewMode(mode.id)}
                className={`h-9 px-3 rounded-lg text-sm font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  viewMode === mode.id ? 'bg-surface-3 text-white' : 'text-ink-2'
                }`}
              >
                {mode.icon && <mode.icon size={14} />}
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingProtectionDate(null);
              setProtectModalOpen(true);
            }}
            className="h-11 rounded-xl bg-surface-2 hover:bg-surface-3 text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <ShieldCheck size={16} className="text-streak" />
            Proteger día
          </button>
          <button
            type="button"
            onClick={() => {
              setIsMergeMode(!isMergeMode);
              setSelectedMergeIds([]);
            }}
            className={`h-11 rounded-xl text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              isMergeMode ? 'bg-accent text-black' : 'bg-surface-2 hover:bg-surface-3'
            }`}
          >
            <GitMerge size={16} />
            {isMergeMode ? 'Cancelar fusión' : 'Fusionar'}
          </button>
        </div>

        {isMergeMode && (
          <p className="mt-3 text-sm text-accent bg-accent/10 p-3 rounded-xl">
            Elige 2 sesiones de la lista para combinarlas en una. ({selectedMergeIds.length}/2)
          </p>
        )}
      </div>

      {loading ? (
        <div className="py-14 text-center text-white/10 text-xs font-semibold">
          <div className="w-6 h-6 border-2 border-accent/20 border-t-accent rounded-full animate-spin mx-auto mb-4" />
          Sincronizando archivo...
        </div>
      ) : error ? (
        <Card role="alert" className="py-10 px-4 text-center border-dashed border-line bg-surface">
          <div className="flex flex-col items-center gap-4">
            <AlertTriangle size={40} className="text-red-400" />
            <div className="space-y-1">
              <p className="text-sm font-semibold">No se pudo cargar el historial</p>
              <p className="text-xs text-ink-2">Tus entrenos siguen guardados. Comprueba la conexión e inténtalo de nuevo.</p>
            </div>
            <Button onClick={() => window.location.reload()}>Reintentar</Button>
          </div>
        </Card>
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
        <Card className="py-14 text-center border-dashed border-line bg-surface">
            <div className="flex flex-col items-center gap-6 text-white/10">
              <Clock size={56} className="opacity-20" />
              <div className="space-y-2">
                <p className="text-xs font-semibold px-4 text-ink-2">Sin registros previos</p>
                <p className="text-xs font-bold text-white/10 ">Tu progreso comienza con la primera sesión o día protegido</p>
              </div>
            </div>
        </Card>
      ) : (
        <div className="reveal flex flex-col gap-2 w-full" style={{ '--i': 1 }}>
          {combinedTimeline.slice(0, visibleCount).map((item) => {
            // RENDER PROTECTED DAY ITEM
            if (item.type === 'protection') {
              const protection = item.data;
              const baseReason = REASON_LABELS[protection.reason] || protection.reason || 'Día Protegido';
              const reasonLabel = protection.zone ? `${baseReason} (${protection.zone})` : baseReason;
              const todayId = toMadridDateId(new Date());
              const isFuture = protection.date > todayId;
              const hasStrengthWorkout = workouts.some(
                (workout) => workout.sessionType !== 'cardio' && getWorkoutDayId(workout) === protection.date
              );
              const protectionStatus = hasStrengthWorkout
                ? 'Sin efecto: entrenaste ese día'
                : isFuture
                  ? 'Protección programada'
                  : 'Racha preservada (día neutral)';

              return (
                <div key={item.id} className="h-[84px]">
                  <div className="h-full bg-surface border border-line rounded-2xl flex items-center gap-3 pl-4 pr-1">
                    <div className="w-10 h-10 rounded-xl bg-streak/10 text-streak flex items-center justify-center shrink-0">
                      <ShieldCheck size={20} />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingProtectionDate(protection.date);
                        setProtectModalOpen(true);
                      }}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                      title={protection.notes || protectionStatus}
                    >
                      <p className="text-base font-semibold truncate">{formatRowDate(item.dateObj)}</p>
                      <p className="text-sm text-ink-2 truncate">Día protegido · {reasonLabel} · {protectionStatus}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setProtectionToDelete(protection.date)}
                      className="h-11 w-11 rounded-xl flex items-center justify-center text-ink-3 hover:text-red-400 cursor-pointer shrink-0"
                      aria-label="Eliminar día protegido"
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                </div>
              );
            }

            // RENDER WORKOUT ITEM
            const workout = item.data;
            const isCardio = workout.sessionType === 'cardio';
            const totalVolume = isCardio ? 0 : workout.exercises?.reduce((acc, ex) => 
              acc + getExerciseVolume(ex), 0);
            
            const isSelectedForMerge = selectedMergeIds.includes(workout.id);

            const exerciseCount = workout.exercises?.length || 0;
            const autoName = formatMadridDate(item.dateObj, { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase();
            const customName = workout.name && workout.name !== autoName ? toSentenceCase(workout.name) : null;
            const stats = isCardio
              ? [
                  'Cardio',
                  workout.cardioStats?.duration ? `${workout.cardioStats.duration} min` : null,
                  workout.cardioStats?.distance ? `${workout.cardioStats.distance} km` : (workout.cardioStats?.calories ? `${workout.cardioStats.calories} kcal` : null),
                ]
              : [
                  customName,
                  `${exerciseCount} ${exerciseCount === 1 ? 'ejercicio' : 'ejercicios'}`,
                  `${(totalVolume / 1000).toFixed(1)} t`,
                ];

            return (
              <div key={item.id} className="h-[84px]">
                <button
                  type="button"
                  onClick={() => {
                    if (isMergeMode) {
                      toggleMergeSelect(workout.id);
                    } else {
                      setSelectedWorkout(workout);
                    }
                  }}
                  className={`w-full h-full bg-surface border rounded-2xl flex items-center gap-3 pl-4 pr-3 text-left cursor-pointer transition-colors hover:bg-surface-2 ${
                    isSelectedForMerge ? 'border-accent bg-accent/10' : 'border-line'
                  }`}
                >
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${isCardio ? 'bg-orange-500/10 text-orange-400' : 'bg-accent/10 text-accent'}`}>
                    {isCardio ? <Activity size={20} /> : <Dumbbell size={20} />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-base font-semibold truncate">{formatRowDate(item.dateObj)}</p>
                    <p className="num text-sm text-ink-2 truncate">{stats.filter(Boolean).join(' · ')}</p>
                  </div>
                  {isMergeMode ? (
                    <span className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 ${isSelectedForMerge ? 'bg-accent border-accent text-black' : 'border-ink-3 text-transparent'}`}>
                      <Check size={14} strokeWidth={3} />
                    </span>
                  ) : (
                    <ChevronRight size={18} className="text-ink-3 shrink-0" />
                  )}
                </button>
              </div>
            );
          })}
          {combinedTimeline.length > visibleCount && (
            <button
              type="button"
              onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
              className="h-11 rounded-xl bg-surface-2 hover:bg-surface-3 text-sm font-medium cursor-pointer transition-colors"
            >
              Cargar más ({combinedTimeline.length - visibleCount} restantes)
            </button>
          )}
        </div>
      )}

      {/* Confirmaciones de borrado: a pantalla completa, fuera de las filas */}
      <DeleteConfirmOverlay
        isVisible={!!deleteConfirm}
        onConfirm={() => handleDelete(deleteConfirm)}
        onCancel={() => setDeleteConfirm(null)}
      />
      <DeleteConfirmOverlay
        isVisible={!!protectionToDelete}
        title="¿Eliminar protección?"
        onConfirm={async () => {
          try {
            await deleteProtection(protectionToDelete);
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
        <div className="fixed bottom-[calc(5rem+var(--safe-bottom))] md:bottom-6 left-1/2 -translate-x-1/2 z-[100] flex items-center gap-3 bg-black/90 border border-accent/40 px-6 py-3.5 rounded-full shadow-[0_20px_50px_rgba(0,0,0,0.8)] backdrop-blur-xl">
          <span className="text-xs font-semibold text-white">
            {selectedMergeIds.length}/2 Sesión(es) Seleccionada(s)
          </span>
          {selectedMergeIds.length === 2 && (
            <Button
              onClick={() => setShowMergeModal(true)}
              className="text-xs py-2 px-4 bg-accent text-black font-semibold "
              icon={GitMerge}
            >
              FUSIONAR AHORA
            </Button>
          )}
          <button
            onClick={() => setSelectedMergeIds([])}
            className="text-xs font-bold text-ink-2 hover:text-white px-2 py-1 cursor-pointer"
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
        onSave={async ({ date, reason, notes, zone, isEditing }) => {
          if (isEditing) {
            await updateProtection({ date, reason, notes, zone });
          } else {
            await addProtection({ date, reason, notes, zone });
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
