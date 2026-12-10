import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Plus, ChevronLeft, Dumbbell, Focus, ArrowUpDown, NotebookPen, GripVertical, Check } from 'lucide-react';
import { Reorder, useDragControls } from 'framer-motion';
import { EXERCISES as STATIC_EXERCISES } from '../db/exercises';
import { getExerciseDisplayName } from '../db/exerciseVisuals';
import { authSession } from '../data/session';
import { isApiMode } from '../data/source';
import { subscribeSettings } from '../data/repos/settings';
import { subscribeCustomExercises, createCustomExerciseWithRef } from '../data/repos/customExercises';
import { updateRoutineWrite } from '../data/repos/routines';
import { useWorkouts } from '../context/WorkoutsContext';
import { newWorkoutId, resolveSessionDate, saveNewWorkout, saveWorkoutEdit, settleOrQueue, saveWorkoutDraft, clearWorkoutDraft } from '../utils/workoutPersistence';
import { captureWorkoutBase, workoutConflictMessage } from '../utils/workoutMerge3';
import { checkAchievements } from '../utils/achievementTracker';
import { normalizeSet, getValOrFallback } from '../utils/setMetrics';
import { createNewDropset, addDropToSet, removeDropFromSet, hasPartialDrop } from '../utils/dropSet';
import { useToast } from './ui/Toast';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { canonicalizeExerciseSnapshot, getExerciseGroupingKey, deduplicateCustomExercises, applySelectedExerciseOption } from '../utils/exerciseResolution';

import { toSentenceCase } from '../utils/formatText';
import { getWorkoutDate } from '../utils/workoutDate';
import { normalizeRestConfig, parseRestInputs } from '../utils/restTimer';

// Modular Logger Components
import { ExerciseCard } from './workout-logger/ExerciseCard';
import { getExerciseSummary, isSetFilled } from './workout-logger/exerciseSummary';
import useRestTimer from '../hooks/useRestTimer';
import { useRestPush } from '../hooks/useRestPush';
import RestTimerBar from './workout-logger/RestTimerBar';
import ExerciseLibrary from './workout-logger/ExerciseLibrary';
import CreateExerciseModal from './workout-logger/CreateExerciseModal';
import SessionSummary from './workout-logger/SessionSummary';
import ActiveSession from './workout-logger/ActiveSession';
import RestFields from './workout-logger/RestFields';
import ResumeCard from './workout-logger/ResumeCard';
import DraftSavedIndicator from './workout-logger/DraftSavedIndicator';

/* Fila compacta del modo reordenar: se arrastra desde el asa de la derecha */
const ReorderRow = ({ exercise, index, summary }) => {
  const dragControls = useDragControls();
  return (
    <Reorder.Item
      value={exercise}
      id={exercise.id}
      dragListener={false}
      dragControls={dragControls}
      className="list-none select-none bg-surface border border-line rounded-2xl flex items-center gap-3 pl-4 pr-1 h-16"
    >
      <span className="num text-sm text-ink-3 w-5 text-center">{index + 1}</span>
      <div className="flex-1 min-w-0">
        <p className="text-base font-semibold truncate">{toSentenceCase(exercise.name)}</p>
        <p className="text-sm text-ink-2 truncate">{summary}</p>
      </div>
      <button
        type="button"
        onPointerDown={(e) => dragControls.start(e)}
        className="h-14 w-14 flex items-center justify-center text-ink-2 cursor-grab active:cursor-grabbing touch-none"
        aria-label={`Mover ${toSentenceCase(exercise.name)}`}
      >
        <GripVertical size={22} />
      </button>
    </Reorder.Item>
  );
};

// Un borrador con alguna serie ya apuntada merece la tarjeta de «Retomando».
const hasFilledSets = (list) => (list || []).some(ex => (ex.sets || []).some(set => isSetFilled(normalizeSet(set))));

const minutesSince = (hhmm) => {
  if (!/^\d{2}:\d{2}$/.test(hhmm || '')) return null;
  const [h, m] = hhmm.split(':').map(Number);
  const now = new Date();
  let diff = now.getHours() * 60 + now.getMinutes() - (h * 60 + m);
  if (diff < 0) diff += 24 * 60;
  return diff;
};

const WorkoutLogger = ({ onBack, editData = null, config = null }) => {
  const toast = useToast();
  const [showDiscard, setShowDiscard] = useState(false);
  const discarded = useRef(false);
  const [expandedIds, setExpandedIds] = useState(() => new Set());
  const [hasAutoExpanded, setHasAutoExpanded] = useState(false);
  const [isReordering, setIsReordering] = useState(false);
  const [showSession, setShowSession] = useState(false);
  const [, setClockTick] = useState(0);
  const [exercises, setExercises] = useState([]);
  const [isRestored, setIsRestored] = useState(false);
  const [session, setSession] = useState(() => ({ workoutId: newWorkoutId(), startedAt: Date.now() }));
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
  const [newEx, setNewEx] = useState({ name: '', muscle: 'PECHO', type: 'MANCUERNA', restInputs: {} });
  const { workouts: pastWorkouts } = useWorkouts();

  const isEditingRoutine = config?.isEditingRoutine || false;
  const routineData = config?.routine || null;
  // Descansos por tipo: los de la rutina activa y los del ejercicio personalizado de la biblioteca.
  const libraryRestByKey = useMemo(() => {
    const map = new Map();
    customExercises.forEach(custom => {
      if (custom.rest) map.set(getExerciseGroupingKey(custom), custom.rest);
    });
    return map;
  }, [customExercises]);
  const getLibraryRest = (exercise) => libraryRestByKey.get(getExerciseGroupingKey(exercise));
  // Descanso de la rutina guardado en el borrador, para reanudar sin pasar por la rutina.
  const [draftRoutineRest, setDraftRoutineRest] = useState(null);
  const activeRoutineRest = routineData?.rest ?? draftRoutineRest ?? null;
  const rest = useRestTimer(exercises, {
    enabled: !isEditingRoutine,
    routineRest: isEditingRoutine ? null : activeRoutineRest,
    getLibraryRest
  });
  const [restPushEnabled, setRestPushEnabled] = useState(false);
  const [restPushReady, setRestPushReady] = useState(false);
  const cancelRestAlarm = useRestPush(rest, {
    restPushEnabled, enabled: !isEditingRoutine, ready: isRestored && restPushReady
  });
  useEffect(() => {
    if (!authSession.currentUser || isEditingRoutine) return;
    return subscribeSettings(authSession.currentUser.uid, data => {
      setRestPushEnabled(data?.restPushEnabled === true);
      setRestPushReady(true);
    }, () => console.warn('No se pudo leer el ajuste de descanso.'));
  }, [isEditingRoutine]);
  const actualEditData = editData || config?.editData || (isEditingRoutine ? routineData : null);
  const apiMode = isApiMode();
  const workoutEffortScale = apiMode && !isEditingRoutine ? actualEditData?.effortScale : undefined;
  const editBase = useRef(null);
  // Solo el entreno en curso es dueño del borrador compartido.
  const ownsActiveDraft = !actualEditData && !isEditingRoutine;
  const [routineOrigin, setRoutineOrigin] = useState({});

  const [isFocusMode, setIsFocusMode] = useState(false);
  // Descansos por tipo de la rutina que se edita (textos de los campos)
  const [routineRestInputs, setRoutineRestInputs] = useState(() => normalizeRestConfig(config?.routine?.rest));
  // Estado del borrador: instante del último guardado y si falló la escritura
  const [draftStatus, setDraftStatus] = useState({ savedAt: null, failed: false });
  const [showResume, setShowResume] = useState(false);

  const displayDate = useMemo(() => {
    if (isEditingRoutine) return routineData?.name || 'Rutina';
    if (actualEditData?.name) return actualEditData.name;
    const date = actualEditData?.createdAt ? (actualEditData.createdAt instanceof Date ? actualEditData.createdAt : actualEditData.createdAt.toDate()) : new Date();
    return date.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase();
  }, [actualEditData, isEditingRoutine, routineData]);

  useEffect(() => {
    if (!authSession.currentUser) return;

    // Ejercicios propios
    return subscribeCustomExercises(authSession.currentUser.uid, setCustomExercises, (err) => console.error(err));
  }, []);

  // Referencias de la mejor serie: salen del historial compartido, del más reciente al más antiguo
  const historyMap = useMemo(() => {
    const map = {};
    if (actualEditData || isEditingRoutine) return map;
    // Orden por fecha efectiva (date ?? createdAt), del más reciente al más antiguo
    const ordered = [...pastWorkouts].sort((a, b) => getWorkoutDate(b).getTime() - getWorkoutDate(a).getTime());
    ordered.forEach(workout => {
        const effectiveDate = getWorkoutDate(workout);
        (workout.exercises || []).forEach(ex => {
            if (!ex.name && !ex.exerciseId) return;
            const keyName = ex.name ? ex.name.trim().toUpperCase() : '';
            const targetKeys = new Set([getExerciseGroupingKey(ex)]);
            if (keyName) targetKeys.add(keyName);

            targetKeys.forEach(k => {
                if (!map[k]) {
                    map[k] = { date: effectiveDate, sets: ex.sets || [], allWorkouts: [] };
                }
                map[k].allWorkouts.push({ date: effectiveDate, sets: ex.sets || [] });
            });
        });
    });
    return map;
  }, [pastWorkouts, actualEditData, isEditingRoutine]);

  useEffect(() => {
    if (actualEditData) {
        editBase.current = captureWorkoutBase(actualEditData);
        // eslint-disable-next-line react-hooks/set-state-in-effect -- hidratar el origen junto al formulario
        setRoutineOrigin({
            ...(actualEditData.routineId ? { routineId: actualEditData.routineId } : {}),
            ...(actualEditData.routineName ? { routineName: actualEditData.routineName } : {})
        });
        if (actualEditData.exercises) {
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
        setRoutineOrigin({
            ...(routineData.id ? { routineId: routineData.id } : {}),
            ...(routineData.name ? { routineName: routineData.name } : {})
        });
        const draft = localStorage.getItem('zenith_workout_draft');
        let draftRestored = false;
        if (draft) {
            try {
                const parsed = JSON.parse(draft);
                setSession({ workoutId: parsed.workoutId || newWorkoutId(), startedAt: parsed.startedAt ?? parsed.lastUpdated ?? Date.now() });
                if (!isEditingRoutine && parsed.exercises && parsed.exercises.length > 0) {
                    setRoutineOrigin({
                        ...(parsed.routineId ? { routineId: parsed.routineId } : {}),
                        ...(parsed.routineName ? { routineName: parsed.routineName } : {})
                    });
                    setDraftRoutineRest(parsed.routineRest ?? null);
                    setExercises(parsed.exercises.map(ex => ({
                      ...ex,
                      sets: Array.isArray(ex.sets) ? ex.sets.map(normalizeSet) : []
                    })));
                    setStartTime(parsed.startTime || nowHHmm());
                    if (parsed.endTime) setEndTime(parsed.endTime);
                    if (parsed.notes) setNotes(parsed.notes);
                    setIsRestored(true);
                    draftRestored = true;
                    if (hasFilledSets(parsed.exercises)) setShowResume(true);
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
                setSession({ workoutId: parsed.workoutId || newWorkoutId(), startedAt: parsed.startedAt ?? parsed.lastUpdated ?? Date.now() });
                if (parsed.exercises && parsed.exercises.length > 0) {
                    setRoutineOrigin({
                        ...(parsed.routineId ? { routineId: parsed.routineId } : {}),
                        ...(parsed.routineName ? { routineName: parsed.routineName } : {})
                    });
                    setDraftRoutineRest(parsed.routineRest ?? null);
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
                    if (hasFilledSets(parsed.exercises)) setShowResume(true);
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

  // Al cargar, deja abierto solo el primer ejercicio pendiente
  if (isRestored && !hasAutoExpanded && exercises.length > 0) {
    const firstPending = exercises.find(ex => !getExerciseSummary(ex, isEditingRoutine).isDone) || exercises[0];
    setExpandedIds(new Set([firstPending.id]));
    setHasAutoExpanded(true);
  }

  // Refresca el tiempo transcurrido de la cabecera
  useEffect(() => {
    const interval = window.setInterval(() => setClockTick(t => t + 1), 30000);
    return () => window.clearInterval(interval);
  }, []);

  const toggleExpanded = (id) => {
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Auto-save draft
  useEffect(() => {
    if (!isRestored || !ownsActiveDraft || discarded.current) return;

    const saveDraft = () => {
        if (exercises.length > 0) {
            const draft = {
                ...session,
                ...routineOrigin,
                routineRest: activeRoutineRest,
                exercises,
                startTime,
                endTime,
                notes,
                scrollPosition: window.scrollY,
                lastUpdated: Date.now()
            };
            try {
                saveWorkoutDraft(draft);
                setDraftStatus({ savedAt: draft.lastUpdated, failed: false });
            } catch (e) {
                console.warn('No se pudo guardar el borrador', e);
                setDraftStatus(prev => ({ ...prev, failed: true }));
            }
        } else {
            clearWorkoutDraft();
            setDraftStatus({ savedAt: null, failed: false });
        }
    };

    saveDraft();
  }, [exercises, startTime, endTime, notes, isRestored, ownsActiveDraft, session, routineOrigin, activeRoutineRest]);

  // Visibility save
  useEffect(() => {
    if (!isRestored || !ownsActiveDraft) return;

    const handleVisibilityChange = () => {
        if (!discarded.current && document.visibilityState === 'hidden' && exercises.length > 0) {
            const draft = {
                ...session,
                ...routineOrigin,
                routineRest: activeRoutineRest,
                exercises,
                startTime,
                endTime,
                notes,
                scrollPosition: window.scrollY,
                lastUpdated: Date.now()
            };
            saveWorkoutDraft(draft);
        }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [exercises, startTime, endTime, notes, isRestored, ownsActiveDraft, session, routineOrigin, activeRoutineRest]);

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
    const { restInputs, ...newFields } = newEx;
    const { rest: restConfig, error: restError } = parseRestInputs(restInputs);
    if (restError) return toast(restError, 'warning');
    const candidate = { ...newFields, name: normalizedName };
    const candidateKey = getExerciseGroupingKey(candidate);
    const alreadyExists = [...customExercises, ...Object.values(STATIC_EXERCISES).flat()]
      .some(e => getExerciseGroupingKey(e) === candidateKey);
    if (alreadyExists) return toast("Ya existe un ejercicio con ese nombre", 'warning');
    const customExerciseId = `custom-${Date.now()}`;
    const exercise = { ...candidate, ...(restConfig ? { rest: restConfig } : {}), exerciseId: customExerciseId, id: customExerciseId, userId: authSession.currentUser.uid };
    try {
        const created = createCustomExerciseWithRef(authSession.currentUser.uid, exercise);
        // Con la API, el id lo asigna el backend; con Firestore, el documento ya tiene id antes de escribir.
        const result = await settleOrQueue(created.write);
        const ids = created.ref ? { docId: created.docId } : { docId: result.docId, exerciseId: result.exerciseId, id: result.exerciseId };
        setCustomExercises(prev => [...prev, { ...exercise, ...ids }]);
        setIsCreatingExercise(false);
        setNewEx({ name: '', muscle: 'PECHO', type: 'MANCUERNA', restInputs: {} });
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
      setExpandedIds(prev => new Set(prev).add(newExEntry.id));
      setHasAutoExpanded(true);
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

  // Sustituye todas las series de un ejercicio de una vez (última vez, sugerencia, calentamiento)
  const replaceSets = (exerciseId, sets) => {
    setExercises(prev => prev.map(ex => (ex.id === exerciseId ? { ...ex, sets } : ex)));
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

              const fields = typeof fieldOrObj === 'object' ? Object.keys(fieldOrObj) : [fieldOrObj];
              const normalized = normalizeSet(updated);
              updateRestCompletion(normalized, fields.includes('reps'));
              return normalized;
            }
            return set;
          })}
        : ex
    ));
  };

  // El descanso arranca al meter las reps; el peso se puede ir apuntando durante el descanso.
  // Si se borran las reps, la serie pierde su sello y sigue contando el descanso anterior.
  const updateRestCompletion = (set, touchesReps) => {
    if (isEditingRoutine) return;
    if (isSetFilled(set)) {
      if (touchesReps || !set.completedAt) set.completedAt = Date.now();
    } else {
      delete set.completedAt;
    }
  };

  const addDrop = (exerciseId, setIndex) => {
    setExercises(exercises.map(ex =>
      ex.id === exerciseId
        ? { ...ex, sets: ex.sets.map((set, idx) => {
            if (idx === setIndex) {
              const updated = addDropToSet(set);
              updateRestCompletion(updated, false);
              return updated;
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

              updateRestCompletion(updatedSet, field === 'reps');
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
    if (!authSession.currentUser || exercises.length === 0 || isSaving) return;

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

    let routineRest = null;
    if (isEditingRoutine) {
      const parsedRest = parseRestInputs(routineRestInputs);
      if (parsedRest.error) return toast(parsedRest.error, 'warning');
      routineRest = parsedRest.rest;
    }

    setIsSaving(true);

    const finalEndTime = isEditingRoutine ? null : (endTime || nowHHmm());
    if (!isEditingRoutine && !endTime) {
      setEndTime(finalEndTime);
    }

    const activeEffortScale = workoutEffortScale || localStorage.getItem('zenith_effort_scale') || 'RPE';
    const effortToSave = (value) => {
      if (isEditingRoutine) return value;
      const effort = getValOrFallback(value);
      if (effort === null) return null;
      return Number(apiMode && typeof effort === 'string' ? effort.replace(',', '.') : effort);
    };

    const dataToSave = {
      userId: authSession.currentUser.uid,
      ...(!isEditingRoutine ? routineOrigin : {}),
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
              rpe: effortToSave(norm.rpe),
              targetRpe: getValOrFallback(norm.targetRpe, null),
              effortScale: activeEffortScale,
              timestamp: norm.timestamp || null,
              completedAt: norm.completedAt ?? null,
              drops: (norm.drops || []).map(d => ({
                id: d.id,
                weight: isEditingRoutine ? d.weight : (Number(d.weight) || 0),
                reps: isEditingRoutine ? d.reps : (Number(d.reps) || 0),
                rpe: effortToSave(d.rpe),
                targetRpe: getValOrFallback(d.targetRpe, null),
              }))
            };
          })
        };
      })
    };

    try {
      let result;
      if (isEditingRoutine) {
          // La rutina solo guarda sus campos (las reglas rechazan los de una sesión) y su descanso por tipo
          const { userId, name, exercises: routineExercises } = dataToSave;
          result = await settleOrQueue(updateRoutineWrite(userId, routineData.id, { name, exercises: routineExercises, rest: routineRest }));
          if (result && typeof result === 'object') {
            result.warnings?.forEach(w => toast(w, 'warning'));
            result = 'synced';
          }
      } else if (actualEditData?.id) {
          result = await saveWorkoutEdit({
              id: actualEditData.id, userId: dataToSave.userId, data: dataToSave,
              base: editBase.current,
              onConflicts: count => toast(workoutConflictMessage(count), 'warning'),
          });
      } else {
          const draft = { ...session, ...routineOrigin, routineRest: activeRoutineRest, exercises, startTime, endTime: finalEndTime, notes, scrollPosition: window.scrollY, lastUpdated: Date.now() };
          saveWorkoutDraft(draft);
          result = await saveNewWorkout({
              id: session.workoutId,
              userId: dataToSave.userId,
              kind: 'strength',
              data: dataToSave,
              sessionDate: resolveSessionDate(session.startedAt),
              draft,
              onConfirmed: () => checkAchievements(dataToSave.userId, dataToSave),
          });
      }
      if (result === 'queued') toast('Guardado en el dispositivo. Se sincronizará al recuperar la conexión.', 'info');
      if (!isEditingRoutine) void cancelRestAlarm();
      setIsRestored(false);
      if (ownsActiveDraft) clearWorkoutDraft();
      setIsSaving(false);
      setExercises([]);
      if (onBack) onBack();
    } catch (err) {
      console.error(err);
      setIsSaving(false);
      toast("No se pudo guardar el entrenamiento. Comprueba tu conexión.", 'error');
    }
  };

  // Pie del descanso: siempre presente al registrar un entreno, en reposo hasta completar una serie
  const restBar = isEditingRoutine || isReordering ? null : (
    <RestTimerBar idle={!rest.active} {...rest} onAdjust={rest.adjust} onDismiss={rest.dismiss} />
  );

  if (isFocusMode && !isEditingRoutine) {
    return (
      <ActiveSession
        restBar={restBar}
        effortScale={workoutEffortScale}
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

  const isEditing = !!actualEditData || isEditingRoutine;
  const rawElapsed = !isEditing ? minutesSince(startTime) : null;
  // Un borrador antiguo daría una duración absurda: no se muestra a partir de 6 horas
  const elapsed = rawElapsed !== null && rawElapsed < 360 ? rawElapsed : null;
  const subtitle = isEditingRoutine
    ? 'Editando rutina'
    : actualEditData
      ? 'Editando entreno'
      : [routineData?.name && toSentenceCase(routineData.name), startTime, elapsed !== null && `${elapsed} min`].filter(Boolean).join(' · ');
  const showDraftStatus = !isEditing && (draftStatus.savedAt || draftStatus.failed);
  const saveLabel = isSaving ? 'Guardando…' : (isEditing ? 'Actualizar' : 'Guardar');
  const iconButton = "h-10 w-10 rounded-xl flex items-center justify-center text-ink-2 hover:bg-surface-2 cursor-pointer transition-colors";

  return (
    <div className="max-w-[720px] mx-auto select-none">
      {/* Cabecera fija */}
      <header className="sticky top-0 z-[90] bg-background/95 backdrop-blur-md border-b border-line px-2 h-14 flex items-center gap-1">
        {isReordering ? (
          <>
            <span className="w-10" />
            <p className="flex-1 text-center text-base font-semibold">Reordenar ejercicios</p>
            <button type="button" onClick={() => setIsReordering(false)} className="h-10 px-3 text-sm font-semibold text-accent cursor-pointer">
              Hecho
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={onBack} className={iconButton} aria-label={isEditing ? 'Cancelar' : 'Volver'}>
              <ChevronLeft size={22} />
            </button>
            <div className="flex-1 min-w-0 text-center">
              <p className="text-[0.9375rem] font-semibold truncate leading-tight">{toSentenceCase(displayDate)}</p>
              {(subtitle || showDraftStatus) && (
                <p className="num text-xs text-ink-2 truncate">
                  {subtitle}
                  {subtitle && showDraftStatus && ' · '}
                  {showDraftStatus && <DraftSavedIndicator savedAt={draftStatus.savedAt} unsaved={draftStatus.failed} />}
                </p>
              )}
            </div>
            {!isEditingRoutine && exercises.length > 0 && (
              <button type="button" onClick={() => setIsFocusMode(true)} className={`${iconButton} md:hidden`} aria-label="Modo focus" title="Modo focus">
                <Focus size={20} />
              </button>
            )}
            {exercises.length > 1 && (
              <button type="button" onClick={() => setIsReordering(true)} className={iconButton} aria-label="Reordenar ejercicios" title="Reordenar ejercicios">
                <ArrowUpDown size={20} />
              </button>
            )}
            {!isEditingRoutine && (
              <button
                type="button"
                onClick={() => setShowSession(!showSession)}
                className={`${iconButton} ${showSession || notes ? 'text-accent' : ''}`}
                aria-label="Horas y notas"
                aria-expanded={showSession}
                title="Horas y notas"
              >
                <NotebookPen size={20} />
              </button>
            )}
          </>
        )}
      </header>

      {!isEditing && exercises.length > 0 && (
        <div className="px-3 flex justify-end">
          <button type="button" disabled={isSaving} onClick={() => setShowDiscard(true)} className="min-h-11 px-3 text-sm font-medium text-red-400 cursor-pointer disabled:opacity-40">
            Descartar entreno
          </button>
        </div>
      )}
      <ConfirmDialog
        isOpen={showDiscard}
        title="¿Descartar entreno?"
        message="Se borrará el borrador de este entreno. Esta acción no se puede deshacer."
        confirmLabel="Descartar entreno"
        tone="danger"
        onCancel={() => setShowDiscard(false)}
        onConfirm={() => {
          discarded.current = true;
          void cancelRestAlarm();
          if (ownsActiveDraft) clearWorkoutDraft();
          setShowDiscard(false);
          setIsRestored(false);
          setExercises([]);
          onBack?.();
        }}
      />

      <div className={`px-3 md:px-0 pt-3 ${restBar ? 'pb-[calc(10rem+var(--safe-bottom))]' : 'pb-[calc(6rem+var(--safe-bottom))]'} md:pb-8`}>
        {showResume && ownsActiveDraft && !isReordering && exercises.length > 0 && (
          <ResumeCard
            exercises={exercises}
            startedAt={session.startedAt}
            onContinue={() => setShowResume(false)}
            onDiscard={() => setShowDiscard(true)}
          />
        )}

        {isEditingRoutine && !isReordering && (
          <div className="mb-3 rounded-2xl bg-surface border border-line p-3">
            <RestFields
              title="Descanso de la rutina (s, opcional)"
              value={routineRestInputs}
              onChange={setRoutineRestInputs}
            />
          </div>
        )}

        {showSession && !isEditingRoutine && !isReordering && (
          <SessionSummary
            startTime={startTime}
            setStartTime={setStartTime}
            endTime={endTime}
            setEndTime={setEndTime}
            notes={notes}
            setNotes={setNotes}
          />
        )}

        {isReordering ? (
          <Reorder.Group axis="y" values={exercises} onReorder={setExercises} className="space-y-2">
            {exercises.map((ex, idx) => (
              <ReorderRow key={ex.id} exercise={ex} index={idx} summary={getExerciseSummary(ex, isEditingRoutine).text} />
            ))}
          </Reorder.Group>
        ) : (
          <div className="space-y-2">
            {exercises.map((ex) => (
              <ExerciseCard
                key={ex.id}
                effortScale={workoutEffortScale}
                exercise={ex}
                isExpanded={expandedIds.has(ex.id)}
                onToggle={() => toggleExpanded(ex.id)}
                onAddSet={addSet}
                onUpdateSet={updateSet}
                onReplaceSets={replaceSets}
                onRemoveSet={removeSet}
                onAddDrop={addDrop}
                onUpdateDrop={updateDrop}
                onRemoveDrop={removeDrop}
                onRemoveExercise={removeExercise}
                onRequestReorder={exercises.length > 1 ? () => setIsReordering(true) : undefined}
                historyData={historyMap[getExerciseGroupingKey(ex)] || historyMap[ex.name ? ex.name.trim().toUpperCase() : '']}
                isEditingRoutine={isEditingRoutine}
                onInjectWarmup={handleInjectWarmup}
                onOpenAlternativesModal={handleOpenAlternativesModal}
                onSelectExerciseOption={handleSelectExerciseOption}
              />
            ))}
          </div>
        )}

        {exercises.length === 0 && (
          <div className="py-16 px-6 text-center">
            <div className="w-14 h-14 rounded-2xl bg-surface mx-auto flex items-center justify-center text-ink-3 mb-4">
              <Dumbbell size={26} />
            </div>
            <p className="text-lg font-semibold">{isEditingRoutine ? 'Rutina sin ejercicios' : 'Empieza tu entreno'}</p>
            <p className="text-sm text-ink-2 mt-1">Añade el primer ejercicio para registrar series.</p>
          </div>
        )}

        {/* Acciones: ancladas abajo en móvil, en línea en escritorio */}
        <div className="bottom-dock md:static md:bg-transparent md:border-0 md:backdrop-blur-none md:mt-4">
          {restBar && <div className="px-3 pt-3 md:px-0 md:pt-0 md:pb-3 max-w-[720px] mx-auto">{restBar}</div>}
          <div className={`grid grid-cols-2 gap-2 p-3 md:p-0 max-w-[720px] mx-auto ${restBar ? 'pt-2' : ''}`}>
            {isReordering ? (
              <button
                type="button"
                onClick={() => setIsReordering(false)}
                className="col-span-2 h-12 rounded-xl bg-accent text-black text-base font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Check size={18} /> Hecho
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setShowLibrary(true)}
                  className="h-12 rounded-xl bg-surface-2 hover:bg-surface-3 text-base font-medium flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Plus size={18} /> Ejercicio
                </button>
                <button
                  type="button"
                  onClick={saveWorkout}
                  disabled={isSaving || (exercises.length === 0 && !actualEditData && !isEditingRoutine)}
                  className="h-12 rounded-xl bg-accent text-black text-base font-semibold flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {saveLabel}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      <ExerciseLibrary
        isOpen={showLibrary}
        onClose={() => setShowLibrary(false)}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        fullLibrary={fullLibrary}
        muscleGroups={[...new Set([...Object.keys(STATIC_EXERCISES), ...customExercises.map(ex => ex.muscle || 'OTROS')])]}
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
