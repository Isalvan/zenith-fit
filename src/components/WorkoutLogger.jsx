import React, { useState, useEffect, useMemo } from 'react';
import { Plus, Save, Dumbbell } from 'lucide-react';
import { motion, AnimatePresence, Reorder } from 'framer-motion';
import { EXERCISES as STATIC_EXERCISES } from '../db/exercises';
import { db, auth } from '../firebase';
import { collection, addDoc, serverTimestamp, doc, updateDoc } from 'firebase/firestore';
import { checkAchievements } from '../utils/achievementTracker';

// Hooks
import { useWorkoutLogger } from '../hooks/useWorkoutLogger';

// UI Components
import { Card } from './ui/Card';
import { Button } from './ui/Button';

// Modular Logger Components
import { DraggableExercise } from './workout-logger/ExerciseCard';
import ExerciseLibrary from './workout-logger/ExerciseLibrary';
import CreateExerciseModal from './workout-logger/CreateExerciseModal';
import SessionSummary from './workout-logger/SessionSummary';
import ActiveSession from './workout-logger/ActiveSession';
import LoggerHeader from './workout-logger/LoggerHeader';

const WorkoutLogger = ({ onBack, editData = null, config = null }) => {
  const isEditingRoutine = config?.isEditingRoutine || false;
  const routineData = config?.routine || null;

  const {
    exercises, setExercises,
    duration, setDuration,
    notes, setNotes,
    isSaving, setIsSaving,
    customExercises,
    historyMap,
    displayDate,
    actualEditData
  } = useWorkoutLogger(editData, config, routineData, isEditingRoutine);

  const [showLibrary, setShowLibrary] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isCreatingExercise, setIsCreatingExercise] = useState(false);
  const [newEx, setNewEx] = useState({ name: '', muscle: 'PECHO', type: 'MANCUERNA' });
  const [isFocusMode, setIsFocusMode] = useState(!!routineData && !isEditingRoutine);

  useEffect(() => {
    if (isEditingRoutine) return;

    const handleVisibilityChange = () => {
        if (document.visibilityState === 'hidden' && exercises.length > 0) {
            const draft = {
                exercises,
                duration,
                notes,
                lastUpdated: Date.now()
            };
            localStorage.setItem('zenith_workout_draft', JSON.stringify(draft));
        }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [exercises, duration, notes, isEditingRoutine]);

  const fullLibrary = useMemo(() => {
    const lib = {};
    Object.keys(STATIC_EXERCISES).forEach(key => {
        lib[key] = [...STATIC_EXERCISES[key]];
    });
    customExercises.forEach(ex => {
        if (!lib[ex.muscle]) lib[ex.muscle] = [];
        if (!lib[ex.muscle].find(e => e.name === ex.name)) {
            lib[ex.muscle].push(ex);
        }
    });

    if (!searchQuery) return lib;

    const filteredLib = {};
    const queryLower = searchQuery.toLowerCase();
    
    Object.entries(lib).forEach(([category, list]) => {
        const filteredList = list.filter(ex => ex.name.toLowerCase().includes(queryLower));
        if (filteredList.length > 0) {
            filteredLib[category] = filteredList;
        }
    });
    return filteredLib;
  }, [customExercises, searchQuery]);

  const createExercise = () => {
    if (!newEx.name) return alert("Ponle un nombre al ejercicio");
    const exercise = { ...newEx, name: newEx.name.toUpperCase(), id: `custom-${Date.now()}`, userId: auth.currentUser.uid };
    try {
        addDoc(collection(db, 'custom_exercises'), exercise).catch(console.error);
        setIsCreatingExercise(false);
        setNewEx({ name: '', muscle: 'PECHO', type: 'MANCUERNA' });
    } catch (err) {
        console.error(err);
    }
  };

  const addExerciseFromLibrary = (exercise) => {
    setExercises([...exercises, { 
      id: Date.now(), 
      name: exercise.name,
      muscle: exercise.muscle,
      type: exercise.type || 'FUERZA',
      sets: [{ weight: '', reps: '', rpe: '', targetRpe: '', setType: 'R' }] 
    }]);
    setShowLibrary(false);
    setSearchQuery('');
  };

  const addSet = (exerciseId) => {
    setExercises(exercises.map(ex => {
      if (ex.id === exerciseId) {
        const lastSet = ex.sets.length > 0 ? ex.sets[ex.sets.length - 1] : { weight: '', reps: '', rpe: '', targetRpe: '', setType: 'R' };
        return { ...ex, sets: [...ex.sets, { ...lastSet, weight: lastSet.weight, reps: lastSet.reps }] };
      }
      return ex;
    }));
  };

  const removeSet = (exerciseId, setIndex) => {
    setExercises(exercises.map(ex => 
      ex.id === exerciseId 
        ? { ...ex, sets: ex.sets.filter((_, i) => i !== setIndex) }
        : ex
    ));
  };

  const updateSet = (exerciseId, setIndex, fieldOrObj, value) => {
    setExercises(exercises.map(ex => 
      ex.id === exerciseId 
        ? { ...ex, sets: ex.sets.map((set, idx) => {
            if (idx === setIndex) {
              return typeof fieldOrObj === 'object' ? { ...set, ...fieldOrObj } : { ...set, [fieldOrObj]: value };
            }
            return set;
          })}
        : ex
    ));
  };

  const removeExercise = (id) => {
    setExercises(exercises.filter(ex => ex.id !== id));
  };

  const handleInjectWarmup = (exerciseId) => {
    setExercises(exercises.map(ex => {
      if (ex.id === exerciseId) {
        const targetSet = ex.sets.find(s => Number(s.weight) > 0) || (historyMap[ex.name]?.sets[0]);
        const targetWeight = Number(targetSet?.weight) || 0;

        if (targetWeight <= 0) {
          alert("Indica el peso de tu primera serie efectiva para calcular el calentamiento.");
          return ex;
        }

        const warmups = [
          { weight: Math.round(targetWeight * 0.4 / 1.25) * 1.25, reps: 10, setType: 'W', rpe: '' },
          { weight: Math.round(targetWeight * 0.6 / 1.25) * 1.25, reps: 6, setType: 'W', rpe: '' },
          { weight: Math.round(targetWeight * 0.8 / 1.25) * 1.25, reps: 2, setType: 'W', rpe: '' }
        ];

        return { ...ex, sets: [...warmups, ...ex.sets] };
      }
      return ex;
    }));
  };

  const saveWorkout = async () => {
    if (!auth.currentUser || exercises.length === 0 || isSaving) return;
    setIsSaving(true);
    
    const dataToSave = {
      userId: auth.currentUser.uid,
      name: isEditingRoutine ? routineData.name : displayDate,
      duration: isEditingRoutine ? null : (Number(duration) || null),
      notes: isEditingRoutine ? null : (notes || null),
      exercises: exercises.map(ex => ({
        name: ex.name,
        muscle: ex.muscle,
        type: ex.type,
        sets: ex.sets.map(s => ({
          weight: isEditingRoutine ? s.weight : (Number(s.weight) || 0),
          reps: isEditingRoutine ? s.reps : (Number(s.reps) || 0),
          rpe: isEditingRoutine ? s.rpe : (Number(s.rpe) || 0),
          setType: s.setType || 'R'
        }))
      })),
      updatedAt: serverTimestamp()
    };

    try {
      if (isEditingRoutine) {
          await updateDoc(doc(db, 'routines', routineData.id), dataToSave);
      } else if (actualEditData?.id) {
          await updateDoc(doc(db, 'workouts', actualEditData.id), dataToSave);
      } else {
          dataToSave.createdAt = serverTimestamp();
          await addDoc(collection(db, 'workouts'), dataToSave);
          if (!isEditingRoutine) {
              await checkAchievements(auth.currentUser.uid, dataToSave);
          }
      }
      localStorage.removeItem('zenith_workout_draft');
      setIsSaving(false);
      setExercises([]);
      if (onBack) onBack();
    } catch (err) {
      console.error(err);
      setIsSaving(false);
    }
  };

  if (isFocusMode && !isEditingRoutine) {
    return (
      <ActiveSession 
        exercises={exercises}
        onUpdateSet={updateSet}
        onAddSet={addSet}
        onComplete={saveWorkout}
        onExitFocus={() => setIsFocusMode(false)}
        duration={duration}
        setDuration={setDuration}
        notes={notes}
        setNotes={setNotes}
        onInjectWarmup={handleInjectWarmup}
        historyMap={historyMap}
      />
    );
  }

  return (
    <div className="max-w-[850px] mx-auto px-4 md:px-[5%] py-4 md:py-12 select-none">
      <LoggerHeader 
        onBack={onBack}
        actualEditData={actualEditData}
        isEditingRoutine={isEditingRoutine}
        exercises={exercises}
        setIsFocusMode={setIsFocusMode}
        displayDate={displayDate}
      />

      <div className="flex flex-col pb-24 md:pb-0">
        <Reorder.Group axis="y" values={exercises} onReorder={setExercises}>
            <AnimatePresence mode="popLayout">
                {exercises.map((ex) => (
                    <DraggableExercise
                        key={ex.id}
                        exercise={ex}
                        onAddSet={addSet}
                        onUpdateSet={updateSet}
                        onRemoveSet={removeSet}
                        onRemoveExercise={removeExercise}
                        historyData={historyMap[ex.name]}
                        isEditingRoutine={isEditingRoutine}
                        onInjectWarmup={handleInjectWarmup}
                    />
                ))}
            </AnimatePresence>
        </Reorder.Group>

        {exercises.length === 0 && (
          <Card className="py-24 md:py-32 text-center border-dashed border-white/5 mb-8 bg-white/[0.01]">
            <div className="flex flex-col items-center gap-6 text-white/10">
              <Dumbbell size={56} className="md:size-64 opacity-20" />
              <div className="space-y-2">
                <p className="text-[0.7rem] md:text-xs font-black tracking-[0.3em] uppercase px-4 text-white/40">{isEditingRoutine ? 'Rutina vacía' : 'Protocolo vacío'}</p>
                <p className="text-[0.55rem] font-bold text-white/10 uppercase tracking-widest">Añade un ejercicio para comenzar</p>
              </div>
            </div>
          </Card>
        )}

        {exercises.length > 0 && !isEditingRoutine && (
          <SessionSummary 
            duration={duration} 
            setDuration={setDuration} 
            notes={notes} 
            setNotes={setNotes} 
          />
        )}

        <div className="fixed bottom-0 left-0 right-0 p-4 bg-black/80 backdrop-blur-xl border-t border-white/5 md:relative md:bg-transparent md:border-none md:p-0 z-[100] md:z-auto">
            <div className="grid grid-cols-2 gap-3 max-w-[850px] mx-auto">
              <Button variant="secondary" className="w-full py-4 md:py-6 rounded-2xl md:rounded-3xl border-white/10" onClick={() => setShowLibrary(true)} icon={Plus}>
                <span className="text-[0.65rem] md:text-xs font-black tracking-widest uppercase">Ejercicio</span>
              </Button>
              
              <Button onClick={saveWorkout} disabled={isSaving || (exercises.length === 0 && !actualEditData && !isEditingRoutine)} className="py-4 md:py-6 rounded-2xl md:rounded-3xl font-black bg-accent text-black shadow-[0_10px_40px_rgba(var(--accent-rgb),0.2)]" icon={Save}>
                <span className="text-[0.65rem] md:text-xs font-black tracking-widest uppercase">{isSaving ? '...' : (actualEditData || isEditingRoutine ? 'ACTUALIZAR' : 'GUARDAR')}</span>
              </Button>
            </div>
        </div>
      </div>

      <ExerciseLibrary 
        isOpen={showLibrary}
        onClose={() => setShowLibrary(false)}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        fullLibrary={fullLibrary}
        onAddExercise={addExerciseFromLibrary}
        onCreateNew={() => setIsCreatingExercise(true)}
      />

      <CreateExerciseModal 
        isOpen={isCreatingExercise}
        onClose={() => setIsCreatingExercise(false)}
        newEx={newEx}
        setNewEx={setNewEx}
        onCreate={createExercise}
      />
    </div>
  );
};

export default WorkoutLogger;