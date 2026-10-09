import React, { useState, useEffect, useMemo } from 'react';
import { Plus, Save, ChevronLeft, Dumbbell, Calendar, ClipboardList, Focus } from 'lucide-react';
import { motion, AnimatePresence, Reorder } from 'framer-motion';
import { EXERCISES as STATIC_EXERCISES } from '../db/exercises';
import { getExerciseDisplayName } from '../db/exerciseVisuals';
import { db, auth } from '../firebase';
import { collection, addDoc, serverTimestamp, doc, updateDoc, onSnapshot, query, where, orderBy } from 'firebase/firestore';
import { checkAchievements } from '../utils/achievementTracker';
import { normalizeSet, getValOrFallback } from '../utils/setMetrics';
import { createNewDropset, addDropToSet, removeDropFromSet, hasPartialDrop } from '../utils/dropSet';
import { useToast } from './ui/Toast';
import { canonicalizeExerciseSnapshot, getExerciseGroupingKey, deduplicateCustomExercises, applySelectedExerciseOption } from '../utils/exerciseResolution';

// UI Components
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import { Badge } from './ui/Badge';

// Modular Logger Components
import { DraggableExercise } from './workout-logger/ExerciseCard';
import ExerciseLibrary from './workout-logger/ExerciseLibrary';
import CreateExerciseModal from './workout-logger/CreateExerciseModal';
import SessionSummary from './workout-logger/SessionSummary';
import ActiveSession from './workout-logger/ActiveSession';

const WorkoutLogger = ({ onBack, editData = null, config = null }) => {
  const toast = useToast();
  const [exercises, setExercises] = useState([]);
  const [isRestored, setIsRestored] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showLibrary, setShowLibrary] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [targetExerciseForAlt, setTargetExerciseForAlt] = useState(null);
  const [isCreatingExercise, setIsCreatingExercise] = useState(false);

  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [notes, setNotes] = useState('');

  const nowHHmm = () => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  const nowHHmmss = () => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
  };

  const [customExercises, setCustomExercises] = useState([]);
  const [newEx, setNewEx] = useState({ name: '', muscle: 'PECHO', type: 'MANCUERNA' });
  const [historyMap, setHistoryMap] = useState({});

  const isEditingRoutine = config?.isEditingRoutine || false;
  const routineData = config?.routine || null;
  const actualEditData = editData || config?.editData || (isEditingRoutine ? routineData : null);

  const [isFocusMode, setIsFocusMode] = useState(!!routineData && !isEditingRoutine);

  const displayDate = useMemo(() => {
    if (isEditingRoutine) return routineData?.name || 'Rutina';
    if (actualEditData?.name) return actualEditData.name;
    const date = actualEditData?.createdAt ? (actualEditData.createdAt instanceof Date ? actualEditData.createdAt : actualEditData.createdAt.toDate()) : new Date();
    return date.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase();
  }, [actualEditData, isEditingRoutine, routineData]);

  useEffect(() => {
    if (!auth.currentUser) return;

    // Fetch Custom Exercises
    const qCustom = query(collection(db, 'custom_exercises'), where('userId', '==', auth.currentUser.uid));
    const unsubCustom = onSnapshot(qCustom, (snap) => {
        setCustomExercises(snap.docs.map(customDoc => {
            const data = customDoc.data();
            return { ...data, docId: customDoc.id, exerciseId: data.exerciseId || data.id || customDoc.id };
        }));
    }, (err) => console.error(err));

    // Fetch History for Best Set references
    let unsubHistory = () => {};
    if (!actualEditData && !isEditingRoutine) {
        const qHistory = query(
            collection(db, 'workouts'),
            where('userId', '==', auth.currentUser.uid),
            orderBy('createdAt', 'desc')
        );
        unsubHistory = onSnapshot(qHistory, (snapHistory) => {
            const map = {};
            snapHistory.docs.forEach(doc => {
                const data = doc.data();
                if (data.exercises) {
                    data.exercises.forEach(ex => {
                        if (!ex.name && !ex.exerciseId) return;
                        const keyName = ex.name ? ex.name.trim().toUpperCase() : '';
                        const groupingKey = getExerciseGroupingKey(ex);

                        const targetKeys = new Set([groupingKey]);
                        if (keyName) targetKeys.add(keyName);

                        targetKeys.forEach(k => {
                            if (!map[k]) {
                                map[k] = {
                                    date: data.createdAt,
                                    sets: ex.sets || [],
                                    allWorkouts: []
                                };
                            }
                            map[k].allWorkouts.push({
                                date: data.createdAt,
                                sets: ex.sets || []
                            });
                        });
                    });
                }
            });
            setHistoryMap(map);
        }, (err) => console.error(err));
    }

    return () => {
        unsubCustom();
        unsubHistory();
    };
  }, [actualEditData, isEditingRoutine]);

  useEffect(() => {
    if (actualEditData) {
        if (actualEditData.exercises) {
            // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate form once from edit payload
            setExercises(actualEditData.exercises.map((ex, i) => ({
                id: Date.now() + i,
                ...ex,
                sets: Array.isArray(ex.sets) ? ex.sets.map(normalizeSet) : []
            })));
        }
        if (actualEditData.startTime) setStartTime(actualEditData.startTime);
        if (actualEditData.endTime) setEndTime(actualEditData.endTime);
        if (actualEditData.notes) setNotes(actualEditData.notes);
        setIsRestored(true);
    } else if (routineData && !isEditingRoutine) {
        const draft = localStorage.getItem('zenith_workout_draft');
        let draftRestored = false;
        if (draft) {
            try {
                const parsed = JSON.parse(draft);
                if (!isEditingRoutine && parsed.exercises && parsed.exercises.length > 0) {
                    setExercises(parsed.exercises.map(ex => ({
                      ...ex,
                      sets: Array.isArray(ex.sets) ? ex.sets.map(normalizeSet) : []
                    })));
                    setStartTime(parsed.startTime || nowHHmm());
                    if (parsed.endTime) setEndTime(parsed.endTime);
                    if (parsed.notes) setNotes(parsed.notes);
                    setIsRestored(true);
                    draftRestored = true;
                    if (parsed.scrollPosition !== undefined) {
                        setTimeout(() => window.scrollTo(0, parsed.scrollPosition), 100);
                    }
                }
            } catch (e) {
                console.error("Error restoring draft", e);
            }
        }

        if (!draftRestored) {
            setStartTime(nowHHmm());

            if (routineData.exercises && routineData.exercises.length > 0) {
                setExercises(routineData.exercises.map((ex, i) => ({
                    id: Date.now() + i,
                    ...ex,
                    sets: (Array.isArray(ex.sets) && ex.sets.length > 0)
                        ? ex.sets.map(s => {
                            const norm = normalizeSet(s);
                            return {
                              ...norm,
                              weight: s.weight || '',
                              reps: s.reps || '',
                              rpe: '',
                              targetRpe: getValOrFallback(s.targetRpe, getValOrFallback(s.rpe, '')),
                              drops: norm.drops.map(d => ({
                                ...d,
                                weight: d.weight || '',
                                reps: d.reps || '',
                                rpe: '',
                                targetRpe: getValOrFallback(d.targetRpe, getValOrFallback(d.rpe, ''))
                              }))
                            };
                          })
                        : [{ setKind: 'normal', weight: '', reps: '', rpe: '', targetRpe: '', setType: 'R', drops: [] }]
                })));
            }
            setIsRestored(true);
        }
    } else {
        const draft = localStorage.getItem('zenith_workout_draft');
        let restoredStart = '';
        let restoredScroll = undefined;
        if (draft) {
            try {
                const parsed = JSON.parse(draft);
                if (parsed.exercises && parsed.exercises.length > 0) {
                    setExercises(parsed.exercises.map(ex => ({
                      ...ex,
                      sets: Array.isArray(ex.sets) ? ex.sets.map(normalizeSet) : []
                    })));
                    if (parsed.startTime) {
                        setStartTime(parsed.startTime);
                        restoredStart = parsed.startTime;
                    }
                    if (parsed.endTime) setEndTime(parsed.endTime);
                    if (parsed.notes) setNotes(parsed.notes);
                    if (parsed.scrollPosition !== undefined) restoredScroll = parsed.scrollPosition;
                }
            } catch (e) {
                console.error("Error restoring draft", e);
            }
        }
        if (!isEditingRoutine && !restoredStart) {
            setStartTime(nowHHmm());
        }
        setIsRestored(true);
        if (restoredScroll !== undefined) {
            setTimeout(() => window.scrollTo(0, restoredScroll), 100);
        }
    }
  }, [actualEditData, routineData, isEditingRoutine]);

  // Auto-save draft
  useEffect(() => {
    if (!isRestored || isEditingRoutine) return;

    const saveDraft = () => {
        if (exercises.length > 0) {
            const draft = {
                exercises,
                startTime,
                endTime,
                notes,
                scrollPosition: window.scrollY,
                lastUpdated: Date.now()
            };
            localStorage.setItem('zenith_workout_draft', JSON.stringify(draft));
        } else {
            localStorage.removeItem('zenith_workout_draft');
        }
    };

    const timeoutId = setTimeout(saveDraft, 1000);
    return () => clearTimeout(timeoutId);
  }, [exercises, startTime, endTime, notes, isRestored, isEditingRoutine]);

  // Visibility save
  useEffect(() => {
    if (isEditingRoutine) return;

    const handleVisibilityChange = () => {
        if (document.visibilityState === 'hidden' && exercises.length > 0) {
            const draft = {
                exercises,
                startTime,
                endTime,
                notes,
                scrollPosition: window.scrollY,
                lastUpdated: Date.now()
            };
            localStorage.setItem('zenith_workout_draft', JSON.stringify(draft));
        }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [exercises, startTime, endTime, notes, isEditingRoutine]);

  const fullLibrary = useMemo(() => {
    const lib = {};
    Object.keys(STATIC_EXERCISES).forEach(key => {
        lib[key] = [...STATIC_EXERCISES[key]];
    });
    const uniqueCustom = deduplicateCustomExercises(customExercises);
    uniqueCustom.forEach(ex => {
        const muscle = ex.muscle || 'OTROS';
        if (!lib[muscle]) lib[muscle] = [];
        if (!lib[muscle].find(e => getExerciseGroupingKey(e) === getExerciseGroupingKey(ex))) {
            lib[muscle].push(ex);
        }
    });

    if (!searchQuery) return lib;

    const filteredLib = {};
    const queryLower = searchQuery.toLowerCase();

    Object.entries(lib).forEach(([category, list]) => {
        const filteredList = list.filter(ex => getExerciseDisplayName(ex).toLowerCase().includes(queryLower));
        if (filteredList.length > 0) {
            filteredLib[category] = filteredList;
        }
    });
    return filteredLib;
  }, [customExercises, searchQuery]);

  const createExercise = async () => {
    const trimmedName = newEx.name.trim();
    if (!trimmedName) return toast("Ponle un nombre al ejercicio", 'warning');
    if (trimmedName.length > 60) return toast("El nombre es demasiado largo (máx. 60 caracteres)", 'warning');
    const normalizedName = trimmedName.toUpperCase();
    const candidate = { ...newEx, name: normalizedName };
    const candidateKey = getExerciseGroupingKey(candidate);
    const alreadyExists = [...customExercises, ...Object.values(STATIC_EXERCISES).flat()]
      .some(e => getExerciseGroupingKey(e) === candidateKey);
    if (alreadyExists) return toast("Ya existe un ejercicio con ese nombre", 'warning');
    const customExerciseId = `custom-${Date.now()}`;
    const exercise = { ...candidate, exerciseId: customExerciseId, id: customExerciseId, userId: auth.currentUser.uid };
    try {
        const createdDoc = await addDoc(collection(db, 'custom_exercises'), exercise);
        setCustomExercises(prev => [...prev, { ...exercise, docId: createdDoc.id }]);
        setIsCreatingExercise(false);
        setNewEx({ name: '', muscle: 'PECHO', type: 'MANCUERNA' });
        toast("Ejercicio creado", 'success');
    } catch (err) {
        console.error(err);
        toast("No se pudo crear el ejercicio", 'error');
    }
  };

  const addExerciseFromLibrary = (exercise) => {
    const canonicalExercise = canonicalizeExerciseSnapshot(exercise);
    if (targetExerciseForAlt) {
      setExercises(exercises.map(ex => {
        if (ex.id === targetExerciseForAlt) {
          const mainName = ex.mainName || ex.name;
          const mainMuscle = ex.mainMuscle || ex.muscle;
          const mainType = ex.mainType || ex.type;
          const mainExerciseId = ex.mainExerciseId || ex.exerciseId;
          const currentAlts = ex.alternatives || [];

          const matchesMain = mainName === canonicalExercise.name || (mainExerciseId && canonicalExercise.exerciseId && mainExerciseId === canonicalExercise.exerciseId);
          const matchesAlt = currentAlts.some(a => a.name === canonicalExercise.name || (a.exerciseId && canonicalExercise.exerciseId && a.exerciseId === canonicalExercise.exerciseId));

          if (matchesMain || matchesAlt) {
            toast("Este ejercicio ya está configurado en el hueco.", 'warning');
            return ex;
          }

          if (1 + currentAlts.length >= 5) {
            toast("Máximo 5 ejercicios por hueco.", 'warning');
            return ex;
          }

          const altEntry = {
            name: canonicalExercise.name,
            muscle: canonicalExercise.muscle,
            type: canonicalExercise.type || 'FUERZA'
          };
          if (canonicalExercise.exerciseId) {
            altEntry.exerciseId = canonicalExercise.exerciseId;
          }

          return {
            ...ex,
            mainName,
            mainMuscle,
            mainType,
            ...(mainExerciseId ? { mainExerciseId } : {}),
            alternatives: [...currentAlts, altEntry]
          };
        }
        return ex;
      }));
      setTargetExerciseForAlt(null);
    } else {
      const newExEntry = {
        id: Date.now(),
        name: canonicalExercise.name,
        muscle: canonicalExercise.muscle,
        type: canonicalExercise.type || 'FUERZA',
        mainName: canonicalExercise.name,
        mainMuscle: canonicalExercise.muscle,
        mainType: canonicalExercise.type || 'FUERZA',
        alternatives: [],
        sets: [{ setKind: 'normal', weight: '', reps: '', rpe: '', targetRpe: '', setType: 'R', drops: [] }]
      };
      if (canonicalExercise.exerciseId) {
        newExEntry.exerciseId = canonicalExercise.exerciseId;
        newExEntry.mainExerciseId = canonicalExercise.exerciseId;
      }
      setExercises([...exercises, newExEntry]);
    }
    setShowLibrary(false);
    setSearchQuery('');
  };

  // Añadir serie explícitamente como Normal o Dropset
  const addSet = (exerciseId, setKind = 'normal') => {
    setExercises(exercises.map(ex => {
      if (ex.id === exerciseId) {
        let newSet;
        if (setKind === 'dropset') {
          newSet = createNewDropset();
        } else {
          newSet = {
            id: crypto.randomUUID(),
            setKind: 'normal',
            setType: 'R',
            weight: '',
            reps: '',
            rpe: '',
            targetRpe: '',
            timestamp: null,
            drops: []
          };
        }
        return { ...ex, sets: [...ex.sets, newSet] };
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
              const currentNorm = normalizeSet(set);
              const updated = typeof fieldOrObj === 'object'
                ? { ...currentNorm, ...fieldOrObj }
                : { ...currentNorm, [fieldOrObj]: value };

              // Restricción: Dropset no puede ser W
              if (updated.setKind === 'dropset' && updated.setType === 'W') {
                updated.setType = 'R';
              }

              // Auto-asignación de hora global: sólo con repeticiones válidas y > 0 en la última entrada
              if (!isEditingRoutine) {
                const repVal = typeof fieldOrObj === 'object' ? fieldOrObj.reps : (fieldOrObj === 'reps' ? value : undefined);
                const numReps = Number(repVal);
                const isValidReps = repVal !== undefined && repVal !== '' && repVal !== null && !isNaN(numReps) && numReps > 0;
                if (isValidReps) {
                  if (!Array.isArray(updated.drops) || updated.drops.length === 0) {
                    updated.timestamp = nowHHmmss();
                  }
                }
              }

              return normalizeSet(updated);
            }
            return set;
          })}
        : ex
    ));
  };

  const addDrop = (exerciseId, setIndex) => {
    setExercises(exercises.map(ex =>
      ex.id === exerciseId
        ? { ...ex, sets: ex.sets.map((set, idx) => {
            if (idx === setIndex) {
              return addDropToSet(set);
            }
            return set;
          })}
        : ex
    ));
  };

  const updateDrop = (exerciseId, setIndex, dropId, field, value) => {
    setExercises(exercises.map(ex =>
      ex.id === exerciseId
        ? { ...ex, sets: ex.sets.map((set, idx) => {
            if (idx === setIndex && Array.isArray(set.drops)) {
              const currentNorm = normalizeSet(set);
              const dropIdx = currentNorm.drops.findIndex(d => d.id === dropId);

              const updatedDrops = currentNorm.drops.map(drop => {
                if (drop.id === dropId) {
                  return { ...drop, [field]: value };
                }
                return drop;
              });

              const updatedSet = { ...currentNorm, drops: updatedDrops };

              // Auto-asignación de hora global: sólo con repeticiones válidas y > 0 en la última entrada del bloque
              const numReps = Number(value);
              const isValidReps = value !== '' && value !== null && value !== undefined && !isNaN(numReps) && numReps > 0;
              if (!isEditingRoutine && field === 'reps' && isValidReps) {
                if (dropIdx === currentNorm.drops.length - 1) {
                  updatedSet.timestamp = nowHHmmss();
                }
              }

              return updatedSet;
            }
            return set;
          })}
        : ex
    ));
  };

  const removeDrop = (exerciseId, setIndex, dropId) => {
    setExercises(exercises.map(ex =>
      ex.id === exerciseId
        ? { ...ex, sets: ex.sets.map((set, idx) => {
            if (idx === setIndex && Array.isArray(set.drops)) {
              return removeDropFromSet(set, dropId);
            }
            return set;
          })}
        : ex
    ));
  };

  const removeExercise = (id) => {
    setExercises(exercises.filter(ex => ex.id !== id));
  };

  const handleOpenAlternativesModal = (exerciseId) => {
    const ex = exercises.find(e => e.id === exerciseId);
    if (!ex) return;
    const totalCount = 1 + (ex.alternatives ? ex.alternatives.length : 0);
    if (totalCount >= 5) {
      return toast("Alcanzado el máximo de 5 ejercicios por hueco (1 principal + 4 alternativas)", 'warning');
    }
    setTargetExerciseForAlt(exerciseId);
    setShowLibrary(true);
  };

  const handleSelectExerciseOption = (exerciseId, selectedOpt, altIndex = null) => {
    setExercises(exercises.map(ex => {
      if (ex.id === exerciseId) {
        return applySelectedExerciseOption(ex, selectedOpt, altIndex);
      }
      return ex;
    }));
  };

  const handleInjectWarmup = (exerciseId) => {
    setExercises(exercises.map(ex => {
      if (ex.id === exerciseId) {
        const historyData = historyMap[getExerciseGroupingKey(ex)]
          || historyMap[ex.name ? ex.name.trim().toUpperCase() : '']
          || historyMap[ex.name];
        const targetSet = ex.sets.find(s => Number(s.weight) > 0) || historyData?.sets?.[0];
        const targetWeight = Number(targetSet?.weight) || 0;

        if (targetWeight <= 0) {
          toast("Indica el peso de tu primera serie efectiva para calcular el calentamiento.", 'warning');
          return ex;
        }

        const warmups = [
          { setKind: 'normal', weight: Math.round(targetWeight * 0.4 / 1.25) * 1.25, reps: 10, setType: 'W', rpe: '', drops: [] },
          { setKind: 'normal', weight: Math.round(targetWeight * 0.6 / 1.25) * 1.25, reps: 6, setType: 'W', rpe: '', drops: [] },
          { setKind: 'normal', weight: Math.round(targetWeight * 0.8 / 1.25) * 1.25, reps: 2, setType: 'W', rpe: '', drops: [] }
        ];

        return { ...ex, sets: [...warmups, ...ex.sets] };
      }
      return ex;
    }));
  };

  const saveWorkout = async () => {
    if (!auth.currentUser || exercises.length === 0 || isSaving) return;

    // Validar drops parciales
    for (let i = 0; i < exercises.length; i++) {
      const ex = exercises[i];
      for (let j = 0; j < ex.sets.length; j++) {
        if (hasPartialDrop(ex.sets[j])) {
          toast(`Error: Drop incompleto en ${ex.name || 'ejercicio'}, serie ${j + 1}.`, 'error');
          return;
        }
      }
    }

    setIsSaving(true);

    const finalEndTime = isEditingRoutine ? null : (endTime || nowHHmm());
    if (!isEditingRoutine && !endTime) {
      setEndTime(finalEndTime);
    }

    const activeEffortScale = localStorage.getItem('zenith_effort_scale') || 'RPE';

    const dataToSave = {
      userId: auth.currentUser.uid,
      name: isEditingRoutine ? routineData.name : displayDate,
      startTime: isEditingRoutine ? null : (startTime || null),
      endTime: finalEndTime,
      notes: isEditingRoutine ? null : (notes || null),
      effortScale: activeEffortScale,
      exercises: exercises.map(ex => {
        const canonicalEx = canonicalizeExerciseSnapshot(ex);
        return {
          ...(canonicalEx.exerciseId ? { exerciseId: canonicalEx.exerciseId } : {}),
          name: canonicalEx.name,
          muscle: canonicalEx.muscle,
          type: canonicalEx.type,
          ...(isEditingRoutine ? {
            ...(canonicalEx.mainExerciseId ? { mainExerciseId: canonicalEx.mainExerciseId } : {}),
            mainName: canonicalEx.mainName || canonicalEx.name,
            mainMuscle: canonicalEx.mainMuscle || canonicalEx.muscle,
            mainType: canonicalEx.mainType || canonicalEx.type,
            alternatives: (canonicalEx.alternatives || []).map(alt => ({
              ...(alt.exerciseId ? { exerciseId: alt.exerciseId } : {}),
              name: alt.name,
              muscle: alt.muscle,
              type: alt.type || 'FUERZA'
            }))
          } : {}),
          sets: ex.sets.map(s => {
            const norm = normalizeSet(s);
            return {
              setKind: norm.setKind,
              setType: norm.setType,
              weight: isEditingRoutine ? norm.weight : (Number(norm.weight) || 0),
              reps: isEditingRoutine ? norm.reps : (Number(norm.reps) || 0),
              rpe: isEditingRoutine ? norm.rpe : (norm.rpe !== '' && norm.rpe !== null && norm.rpe !== undefined ? Number(norm.rpe) : null),
              targetRpe: getValOrFallback(norm.targetRpe, null),
              effortScale: activeEffortScale,
              timestamp: norm.timestamp || null,
              drops: (norm.drops || []).map(d => ({
                id: d.id,
                weight: isEditingRoutine ? d.weight : (Number(d.weight) || 0),
                reps: isEditingRoutine ? d.reps : (Number(d.reps) || 0),
                rpe: isEditingRoutine ? d.rpe : (d.rpe !== '' && d.rpe !== null && d.rpe !== undefined ? Number(d.rpe) : null),
                targetRpe: getValOrFallback(d.targetRpe, null),
              }))
            };
          })
        };
      }),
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
      toast("No se pudo guardar el entrenamiento. Comprueba tu conexión.", 'error');
    }
  };

  if (isFocusMode && !isEditingRoutine) {
    return (
      <ActiveSession
        exercises={exercises}
        onUpdateSet={updateSet}
        onAddSet={addSet}
        onAddDrop={addDrop}
        onUpdateDrop={updateDrop}
        onRemoveDrop={removeDrop}
        onComplete={saveWorkout}
        onExitFocus={() => setIsFocusMode(false)}
        startTime={startTime}
        setStartTime={setStartTime}
        endTime={endTime}
        setEndTime={setEndTime}
        notes={notes}
        setNotes={setNotes}
        onInjectWarmup={handleInjectWarmup}
        historyMap={historyMap}
        onSelectExerciseOption={handleSelectExerciseOption}
      />
    );
  }

  return (
    <div className="max-w-[850px] mx-auto px-4 md:px-[5%] py-4 md:py-12 select-none">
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
                        onAddDrop={addDrop}
                        onUpdateDrop={updateDrop}
                        onRemoveDrop={removeDrop}
                        onRemoveExercise={removeExercise}
                        historyData={historyMap[getExerciseGroupingKey(ex)] || historyMap[ex.name ? ex.name.trim().toUpperCase() : '']}
                        isEditingRoutine={isEditingRoutine}
                        onInjectWarmup={handleInjectWarmup}
                        onOpenAlternativesModal={handleOpenAlternativesModal}
                        onSelectExerciseOption={handleSelectExerciseOption}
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
            startTime={startTime}
            setStartTime={setStartTime}
            endTime={endTime}
            setEndTime={setEndTime}
            notes={notes}
            setNotes={setNotes}
          />
        )}

        {/* Botones Flotantes o Fijos en móvil */}
        <div className="fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] left-4 right-4 p-2 bg-black/80 backdrop-blur-2xl border border-white/10 rounded-[2rem] shadow-[0_10px_40px_rgba(0,0,0,0.5)] md:relative md:bg-transparent md:border-none md:p-0 md:shadow-none z-[100] md:z-auto">
            <div className="grid grid-cols-2 gap-2 max-w-[850px] mx-auto">
              <Button variant="secondary" className="w-full py-4 rounded-2xl md:rounded-3xl border-transparent md:border-white/10 hover:border-white/20 transition-all" onClick={() => setShowLibrary(true)} icon={Plus}>
                <span className="text-[0.65rem] md:text-xs font-black tracking-widest uppercase">Ejercicio</span>
              </Button>

              <Button onClick={saveWorkout} disabled={isSaving || (exercises.length === 0 && !actualEditData && !isEditingRoutine)} className="py-4 rounded-2xl md:rounded-3xl font-black bg-accent text-black shadow-[0_10px_30px_rgba(var(--accent-rgb),0.2)] md:shadow-none transition-all" icon={Save}>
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