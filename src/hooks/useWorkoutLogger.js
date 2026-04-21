import { useState, useEffect, useMemo } from 'react';
import { db, auth } from '../firebase';
import { collection, query, where, onSnapshot, orderBy, limit } from 'firebase/firestore';

export const useWorkoutLogger = (editData, config, routineData, isEditingRoutine) => {
  const [exercises, setExercises] = useState([]);
  const [isRestored, setIsRestored] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [duration, setDuration] = useState('');
  const [notes, setNotes] = useState('');
  const [customExercises, setCustomExercises] = useState([]);
  const [historyMap, setHistoryMap] = useState({});

  const actualEditData = editData || (isEditingRoutine ? routineData : null);

  const displayDate = useMemo(() => {
    if (isEditingRoutine) return routineData?.name || 'RUTINA';
    if (actualEditData && actualEditData.name && !actualEditData.createdAt) return actualEditData.name;
    const date = actualEditData?.createdAt ? (actualEditData.createdAt instanceof Date ? actualEditData.createdAt : actualEditData.createdAt.toDate()) : new Date();
    return date.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase();
  }, [actualEditData, isEditingRoutine, routineData]);

  useEffect(() => {
    if (!auth.currentUser) return;
    
    const qCustom = query(collection(db, 'custom_exercises'), where('userId', '==', auth.currentUser.uid));
    const unsubCustom = onSnapshot(qCustom, (snap) => {
        setCustomExercises(snap.docs.map(doc => doc.data()));
    }, (err) => console.error(err));

    let unsubHistory = () => {};
    if (!actualEditData && !isEditingRoutine) {
        const qHistory = query(
            collection(db, 'workouts'),
            where('userId', '==', auth.currentUser.uid),
            orderBy('createdAt', 'desc'),
            limit(10)
        );
        unsubHistory = onSnapshot(qHistory, (snapHistory) => {
            const map = {};
            snapHistory.docs.forEach(doc => {
                const data = doc.data();
                if (data.exercises) {
                    data.exercises.forEach(ex => {
                        if (!map[ex.name]) {
                            map[ex.name] = { date: data.createdAt, sets: ex.sets };
                        }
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
            setExercises(actualEditData.exercises.map((ex, i) => ({
                id: Date.now() + i,
                ...ex,
                sets: Array.isArray(ex.sets) ? ex.sets : []
            })));
        }
        if (actualEditData.duration) setDuration(actualEditData.duration.toString());
        if (actualEditData.notes) setNotes(actualEditData.notes);
        setIsRestored(true);
    } else if (routineData && !isEditingRoutine) {
        const draft = localStorage.getItem('zenith_workout_draft');
        if (draft) {
            try {
                const parsed = JSON.parse(draft);
                if (!isEditingRoutine && parsed.exercises?.length > 0) {
                    setExercises(parsed.exercises);
                    if (parsed.duration) setDuration(parsed.duration);
                    if (parsed.notes) setNotes(parsed.notes);
                    setIsRestored(true);
                    return;
                }
            } catch (e) {
                console.error("Error restoring draft", e);
            }
        }

        if (routineData.exercises) {
            setExercises(routineData.exercises.map((ex, i) => ({
                id: Date.now() + i,
                ...ex,
                sets: (Array.isArray(ex.sets) && ex.sets.length > 0) 
                    ? ex.sets.map(s => ({ ...s, weight: s.weight || '', reps: s.reps || '', rpe: '', targetRpe: s.rpe || '', setType: s.setType || 'R' })) 
                    : [{ weight: '', reps: '', rpe: '', targetRpe: '', setType: 'R' }]
            })));
        }
        setIsRestored(true);
    } else {
        const draft = localStorage.getItem('zenith_workout_draft');
        if (draft) {
            try {
                const parsed = JSON.parse(draft);
                if (parsed.exercises?.length > 0) {
                    setExercises(parsed.exercises);
                    if (parsed.duration) setDuration(parsed.duration);
                    if (parsed.notes) setNotes(parsed.notes);
                }
            } catch (e) {
                console.error("Error restoring draft", e);
            }
        }
        setIsRestored(true);
    }
  }, [actualEditData, routineData, isEditingRoutine]);

  useEffect(() => {
    if (!isRestored || isEditingRoutine) return;

    const saveDraft = () => {
        if (exercises.length > 0) {
            const draft = {
                exercises,
                duration,
                notes,
                lastUpdated: Date.now()
            };
            localStorage.setItem('zenith_workout_draft', JSON.stringify(draft));
        } else {
            localStorage.removeItem('zenith_workout_draft');
        }
    };

    const timeoutId = setTimeout(saveDraft, 1000);
    return () => clearTimeout(timeoutId);
  }, [exercises, duration, notes, isRestored, isEditingRoutine]);

  return {
    exercises, setExercises,
    duration, setDuration,
    notes, setNotes,
    isSaving, setIsSaving,
    customExercises, setCustomExercises,
    historyMap,
    displayDate,
    actualEditData
  };
};
